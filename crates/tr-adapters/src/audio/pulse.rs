//! Audio del sistema en Linux: monitor del dispositivo de salida de PulseAudio (o PipeWire, que
//! habla el mismo protocolo), un flujo de una aplicación o la fuente de entrada por defecto (el
//! micrófono). Cliente en Rust puro: no enlaza `libpulse` ni `libasound`.
//!
//! Se pide al servidor un flujo de grabación ya en mono, `f32` a 16 kHz, así que la mezcla y el
//! remuestreo los hace él. Los datos solo pasan por memoria hacia el callback.

use std::ffi::CString;
use std::io::{BufReader, Read};
use std::net::Shutdown;
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::thread::{self, JoinHandle};

use pulseaudio::protocol::{self, Command};
use tr_core::ports::ChunkCallback;
use tr_core::types::SAMPLE_RATE;
use tr_core::{AppAudio, AudioCapture, AudioSource, AudioSourceLister, CoreError, Result};

use super::chunker::{CHUNK_SAMPLES, Chunker};
use super::mic_error::{microphone_open_error, no_microphone};
use super::pulse_source::{SinkInputMeta, group_by_program, prop_string, resolve_input};

fn capture_error(message: impl Into<String>) -> CoreError {
    CoreError::Capture(message.into())
}

/// Un fragmento por trozo de audio (`f32` = 4 bytes por muestra): latencia de ~100 ms.
const FRAGMENT_BYTES: u32 = (CHUNK_SAMPLES * 4) as u32;

/// Tamaño de la cookie de autenticación de PulseAudio.
const COOKIE_BYTES: usize = 256;

type Connection = (BufReader<UnixStream>, u16);

fn connect(socket: Option<PathBuf>) -> Result<Connection> {
    let path = socket
        .or_else(pulseaudio::socket_path_from_env)
        .ok_or_else(|| {
            capture_error("PulseAudio/PipeWire is not available (no sound server socket found)")
        })?;
    let stream = UnixStream::connect(&path)
        .map_err(|e| capture_error(format!("could not connect to the sound server: {e}")))?;
    let mut sock = BufReader::new(stream);

    // El protocolo exige una cookie de exactamente 256 bytes; sin archivo de cookie (servidores con
    // acceso anónimo, como WSLg) se envía una nula y el servidor decide.
    let mut cookie = pulseaudio::cookie_path_from_env()
        .and_then(|path| std::fs::read(path).ok())
        .unwrap_or_default();
    if cookie.len() != COOKIE_BYTES {
        cookie = vec![0; COOKIE_BYTES];
    }
    let auth = protocol::AuthParams {
        version: protocol::MAX_VERSION,
        supports_shm: false,
        supports_memfd: false,
        cookie,
    };
    let fail = |what: &str, e: protocol::ProtocolError| {
        capture_error(format!("sound server {what} failed: {e}"))
    };
    protocol::write_command_message(
        sock.get_mut(),
        0,
        &Command::Auth(auth),
        protocol::MAX_VERSION,
    )
    .map_err(|e| fail("authentication", e))?;
    let (_, reply) =
        protocol::read_reply_message::<protocol::AuthReply>(&mut sock, protocol::MAX_VERSION)
            .map_err(|e| fail("authentication", e))?;
    let version = protocol::MAX_VERSION.min(reply.version);

    let mut props = protocol::Props::new();
    props.set(
        protocol::Prop::ApplicationName,
        CString::new("translate").unwrap_or_default(),
    );
    protocol::write_command_message(sock.get_mut(), 1, &Command::SetClientName(props), version)
        .map_err(|e| fail("setup", e))?;
    protocol::read_reply_message::<protocol::SetClientNameReply>(&mut sock, version)
        .map_err(|e| fail("setup", e))?;
    Ok((sock, version))
}

fn server_info(sock: &mut BufReader<UnixStream>, version: u16) -> Result<protocol::ServerInfo> {
    let fail =
        |e: protocol::ProtocolError| capture_error(format!("sound server query failed: {e}"));
    protocol::write_command_message(sock.get_mut(), 2, &Command::GetServerInfo, version)
        .map_err(fail)?;
    let (_, info) =
        protocol::read_reply_message::<protocol::ServerInfo>(sock, version).map_err(fail)?;
    Ok(info)
}

/// Nombre del monitor del dispositivo de salida por defecto (`<salida>.monitor`).
fn default_monitor(sock: &mut BufReader<UnixStream>, version: u16) -> Result<CString> {
    let sink = server_info(sock, version)?
        .default_sink_name
        .ok_or_else(|| capture_error("the sound server has no default output device"))?;
    let mut name = sink.into_bytes();
    name.extend_from_slice(b".monitor");
    CString::new(name).map_err(|_| capture_error("invalid output device name"))
}

/// Fuente de entrada por defecto, si es un micrófono de verdad y no el monitor de una salida.
pub(crate) fn microphone_source(default_source: Option<&[u8]>) -> Result<CString> {
    let name = default_source
        .filter(|name| !name.is_empty() && !name.ends_with(b".monitor"))
        .ok_or_else(no_microphone)?;
    CString::new(name).map_err(|_| microphone_open_error("invalid input device name"))
}

/// Qué graba el flujo.
enum Target<'a> {
    /// El monitor de la salida por defecto (todo el sistema).
    Monitor,
    /// Solo ese sink-input (`direct_on_input`), por identificador y nombre de programa.
    Input(u32, &'a str),
    /// La fuente de entrada por defecto (el micrófono).
    Microphone,
}

/// Sink-inputs (flujos de reproducción de las aplicaciones) que hay ahora en el servidor.
fn sink_inputs(sock: &mut BufReader<UnixStream>, version: u16) -> Result<Vec<SinkInputMeta>> {
    let fail = |e: protocol::ProtocolError| {
        capture_error(format!(
            "could not list the applications playing audio: {e}"
        ))
    };
    protocol::write_command_message(sock.get_mut(), 4, &Command::GetSinkInputInfoList, version)
        .map_err(fail)?;
    let (_, list) =
        protocol::read_reply_message::<protocol::SinkInputInfoList>(sock, version).map_err(fail)?;
    Ok(list
        .iter()
        .map(|input| SinkInputMeta {
            index: input.index,
            binary: prop_string(input.props.get(protocol::Prop::ApplicationProcessBinary)),
            app_name: prop_string(input.props.get(protocol::Prop::ApplicationName)),
            stream_name: input.name.to_string_lossy().into_owned(),
            corked: input.corked,
        })
        .collect())
}

/// Abre el flujo de grabación de `target` y devuelve la conexión lista para leer datos.
fn open_stream(socket: Option<PathBuf>, target: &Target<'_>) -> Result<Connection> {
    let (mut sock, version) = connect(socket)?;
    let (source_name, direct_on_input_index) = match target {
        Target::Monitor => (Some(default_monitor(&mut sock, version)?), None),
        Target::Input(id, name) => {
            let inputs = sink_inputs(&mut sock, version)?;
            (None, Some(resolve_input(&inputs, *id, name)?))
        }
        Target::Microphone => {
            let info = server_info(&mut sock, version)?;
            let source = info.default_source_name.as_ref().map(|n| n.as_bytes());
            (Some(microphone_source(source)?), None)
        }
    };
    let fail =
        |e: protocol::ProtocolError| capture_error(format!("sound server stream failed: {e}"));

    protocol::write_command_message(
        sock.get_mut(),
        3,
        &Command::CreateRecordStream(protocol::RecordStreamParams {
            sample_spec: protocol::SampleSpec {
                format: protocol::SampleFormat::Float32Le,
                channels: 1,
                sample_rate: SAMPLE_RATE,
            },
            channel_map: protocol::ChannelMap::mono(),
            source_name,
            direct_on_input_index,
            buffer_attr: protocol::stream::BufferAttr {
                fragment_size: FRAGMENT_BYTES,
                ..Default::default()
            },
            flags: protocol::stream::StreamFlags {
                adjust_latency: true,
                ..Default::default()
            },
            cvolume: Some(protocol::ChannelVolume::norm(1)),
            ..Default::default()
        }),
        version,
    )
    .map_err(fail)?;
    protocol::read_reply_message::<protocol::CreateRecordStreamReply>(&mut sock, version)
        .map_err(|e| capture_error(format!("could not open the audio stream: {e}")))?;
    Ok((sock, version))
}

fn read_loop(mut sock: BufReader<UnixStream>, version: u16, mut chunker: Chunker) {
    let mut bytes: Vec<u8> = Vec::new();
    let mut carry: Vec<u8> = Vec::new();
    loop {
        let Ok(descriptor) = protocol::read_descriptor(&mut sock) else {
            return;
        };
        // El canal -1 son mensajes de control (eventos del servidor): se leen y se ignoran.
        if descriptor.channel == u32::MAX {
            if Command::read_tag_prefixed(&mut sock, version).is_err() {
                return;
            }
            continue;
        }
        bytes.resize(descriptor.length as usize, 0);
        if sock.read_exact(&mut bytes).is_err() {
            return;
        }
        carry.extend_from_slice(&bytes);
        let usable = carry.len() / 4 * 4;
        let samples: Vec<f32> = carry[..usable]
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect();
        carry.drain(..usable);
        chunker.push(&samples);
    }
}

struct Worker {
    /// Copia del socket para interrumpir la lectura bloqueada al detener.
    socket: UnixStream,
    handle: JoinHandle<()>,
}

/// Captura del monitor del dispositivo de salida por defecto.
#[derive(Default)]
pub struct PulseLoopback {
    /// Socket del servidor; `None` lo toma del entorno (`PULSE_SERVER`, `XDG_RUNTIME_DIR`).
    socket: Option<PathBuf>,
    worker: Option<Worker>,
}

impl PulseLoopback {
    pub fn new() -> Self {
        Self::default()
    }

    /// Con el socket de un servidor concreto (pruebas, o un servidor no estándar).
    pub fn with_socket(socket: impl Into<PathBuf>) -> Self {
        Self {
            socket: Some(socket.into()),
            worker: None,
        }
    }
}

impl PulseLoopback {
    fn start_target(&mut self, target: &Target<'_>, on_chunk: ChunkCallback) -> Result<()> {
        if self.worker.is_some() {
            return Err(capture_error("audio capture is already running"));
        }
        // La conexión se abre aquí para que un servidor ausente se informe al arrancar.
        let (sock, version) = open_stream(self.socket.clone(), target)?;
        let socket = sock
            .get_ref()
            .try_clone()
            .map_err(|e| capture_error(format!("could not share the sound connection: {e}")))?;
        let handle = thread::spawn(move || read_loop(sock, version, Chunker::new(on_chunk)));
        self.worker = Some(Worker { socket, handle });
        Ok(())
    }
}

impl AudioCapture for PulseLoopback {
    fn start(&mut self, on_chunk: ChunkCallback) -> Result<()> {
        self.start_target(&Target::Monitor, on_chunk)
    }

    fn start_source(&mut self, source: &AudioSource, on_chunk: ChunkCallback) -> Result<()> {
        match source {
            AudioSource::System => self.start_target(&Target::Monitor, on_chunk),
            AudioSource::Process { id, name } => {
                self.start_target(&Target::Input(*id, name.as_str()), on_chunk)
            }
            AudioSource::Microphone => Err(tr_core::ports::microphone_not_supported()),
        }
    }

    fn stop(&mut self) {
        if let Some(worker) = self.worker.take() {
            // Cerrar el socket desbloquea la lectura; al terminar el hilo suelta sus búferes.
            let _ = worker.socket.shutdown(Shutdown::Both);
            let _ = worker.handle.join();
        }
    }
}

impl Drop for PulseLoopback {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Captura de la fuente de entrada por defecto (el micrófono). Solo admite
/// [`AudioSource::Microphone`] (o `start`).
#[derive(Default)]
pub struct PulseMicrophone(PulseLoopback);

impl PulseMicrophone {
    pub fn new() -> Self {
        Self::default()
    }

    /// Con el socket de un servidor concreto (pruebas, o un servidor no estándar).
    pub fn with_socket(socket: impl Into<PathBuf>) -> Self {
        Self(PulseLoopback::with_socket(socket))
    }
}

impl AudioCapture for PulseMicrophone {
    fn start(&mut self, on_chunk: ChunkCallback) -> Result<()> {
        self.0.start_target(&Target::Microphone, on_chunk)
    }

    fn start_source(&mut self, source: &AudioSource, on_chunk: ChunkCallback) -> Result<()> {
        match source {
            AudioSource::Microphone => self.start(on_chunk),
            _ => Err(capture_error(
                "the microphone capture only opens the microphone",
            )),
        }
    }

    fn stop(&mut self) {
        self.0.stop();
    }
}

/// Lista las aplicaciones que reproducen audio (sink-inputs de PulseAudio/PipeWire), agrupadas por
/// programa. Abre una conexión corta por consulta; solo lee metadatos.
#[derive(Default)]
pub struct PulseSourceLister {
    socket: Option<PathBuf>,
}

impl PulseSourceLister {
    pub fn new() -> Self {
        Self::default()
    }

    /// Con el socket de un servidor concreto (pruebas, o un servidor no estándar).
    pub fn with_socket(socket: impl Into<PathBuf>) -> Self {
        Self {
            socket: Some(socket.into()),
        }
    }
}

impl AudioSourceLister for PulseSourceLister {
    fn list(&self) -> Result<Vec<AppAudio>> {
        let (mut sock, version) = connect(self.socket.clone())?;
        let inputs = sink_inputs(&mut sock, version)?;
        Ok(group_by_program(&inputs))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_fuente_por_defecto_es_el_microfono() {
        let name = microphone_source(Some(b"alsa_input.usb-mic.analog-stereo")).unwrap();
        assert_eq!(name.as_bytes(), b"alsa_input.usb-mic.analog-stereo");
    }

    #[test]
    fn un_monitor_por_defecto_no_cuenta_como_microfono() {
        let error = microphone_source(Some(b"alsa_output.pci.analog-stereo.monitor")).unwrap_err();
        assert!(matches!(error, CoreError::Capture(m) if m.contains("there is no microphone")));
    }

    #[test]
    fn sin_fuente_por_defecto_no_hay_microfono() {
        assert!(microphone_source(None).is_err());
        assert!(microphone_source(Some(b"")).is_err());
    }
}
