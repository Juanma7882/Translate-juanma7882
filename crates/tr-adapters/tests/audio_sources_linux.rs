//! Fuentes por aplicación en Linux (PulseAudio/PipeWire). Necesitan un servidor de sonido (en WSL,
//! WSLg: `PULSE_SERVER=unix:/mnt/wslg/PulseServer`):
//! `cargo test -p tr-adapters --test audio_sources_linux -- --ignored --test-threads=1`.
//!
//! No hace falta que nada esté sonando: los tests crean sus propias «aplicaciones» con el mismo
//! cliente de PulseAudio (un flujo de reproducción por aplicación, con su nombre de programa).

#![cfg(all(feature = "audio-loopback", target_os = "linux"))]

use std::ffi::CString;
use std::io::BufReader;
use std::net::Shutdown;
use std::os::unix::net::UnixStream;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use pulseaudio::protocol;
use tr_adapters::audio::{CHUNK_SAMPLES, PulseLoopback, PulseSourceLister};
use tr_core::{AppAudio, AudioCapture, AudioChunk, AudioSource, AudioSourceLister};

const RATE: u32 = 16_000;

/// Una «aplicación» que reproduce un tono (o silencio) por la salida por defecto hasta que se suelta.
struct FakePlayer {
    socket: UnixStream,
    handle: Option<JoinHandle<()>>,
}

impl FakePlayer {
    /// `amplitude` 0 reproduce silencio; el programa se anuncia como `application.process.binary`.
    fn start(program: &str, amplitude: f32) -> Self {
        let path = pulseaudio::socket_path_from_env().expect("no hay servidor de sonido");
        let mut sock = BufReader::new(UnixStream::connect(path).expect("conectar"));
        let auth = protocol::AuthParams {
            version: protocol::MAX_VERSION,
            supports_shm: false,
            supports_memfd: false,
            cookie: vec![0; 256],
        };
        protocol::write_command_message(
            sock.get_mut(),
            0,
            &protocol::Command::Auth(auth),
            protocol::MAX_VERSION,
        )
        .unwrap();
        let (_, reply) =
            protocol::read_reply_message::<protocol::AuthReply>(&mut sock, protocol::MAX_VERSION)
                .unwrap();
        let version = protocol::MAX_VERSION.min(reply.version);
        let mut props = protocol::Props::new();
        props.set(
            protocol::Prop::ApplicationName,
            CString::new(program).unwrap(),
        );
        props.set(
            protocol::Prop::ApplicationProcessBinary,
            CString::new(program).unwrap(),
        );
        protocol::write_command_message(
            sock.get_mut(),
            1,
            &protocol::Command::SetClientName(props),
            version,
        )
        .unwrap();
        protocol::read_reply_message::<protocol::SetClientNameReply>(&mut sock, version).unwrap();
        protocol::write_command_message(
            sock.get_mut(),
            2,
            &protocol::Command::CreatePlaybackStream(protocol::PlaybackStreamParams {
                sample_spec: protocol::SampleSpec {
                    format: protocol::SampleFormat::Float32Le,
                    channels: 1,
                    sample_rate: RATE,
                },
                channel_map: protocol::ChannelMap::mono(),
                cvolume: Some(protocol::ChannelVolume::norm(1)),
                sink_name: Some(protocol::DEFAULT_SINK.to_owned()),
                ..Default::default()
            }),
            version,
        )
        .unwrap();
        let (_, stream) =
            protocol::read_reply_message::<protocol::CreatePlaybackStreamReply>(&mut sock, version)
                .expect("crear el flujo de reproducción");
        let socket = sock.get_ref().try_clone().unwrap();
        let handle = std::thread::spawn(move || {
            let mut phase = 0u64;
            let mut block = |bytes: u32| -> Vec<u8> {
                (0..bytes / 4)
                    .flat_map(|_| {
                        let t = phase as f32 / RATE as f32;
                        phase += 1;
                        (amplitude * (2.0 * std::f32::consts::PI * 440.0 * t).sin()).to_le_bytes()
                    })
                    .collect()
            };
            let first = block(stream.requested_bytes);
            if protocol::write_memblock(sock.get_mut(), stream.channel, &first, 0).is_err() {
                return;
            }
            // El servidor marca el ritmo: pide bytes y se le envían. Termina al cerrarse el socket.
            while let Ok((_, msg)) = protocol::read_command_message(&mut sock, version) {
                if let protocol::Command::Request(protocol::Request { channel, length }) = msg {
                    let data = block(length);
                    if protocol::write_memblock(sock.get_mut(), channel, &data, 0).is_err() {
                        return;
                    }
                }
            }
        });
        Self {
            socket,
            handle: Some(handle),
        }
    }
}

impl Drop for FakePlayer {
    fn drop(&mut self) {
        let _ = self.socket.shutdown(Shutdown::Both);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn listed(name: &str) -> Option<AppAudio> {
    PulseSourceLister::new()
        .list()
        .expect("listar sink-inputs")
        .into_iter()
        .find(|a| a.name == name)
}

/// Captura la aplicación durante ~1,5 s y devuelve el RMS máximo de sus trozos.
fn capture_peak_rms(app: &AppAudio) -> f32 {
    let chunks: Arc<Mutex<Vec<AudioChunk>>> = Arc::default();
    let sink = chunks.clone();
    let mut capture = PulseLoopback::new();
    capture
        .start_source(
            &AudioSource::Process {
                id: app.id,
                name: app.name.clone(),
            },
            Box::new(move |c| sink.lock().unwrap().push(c)),
        )
        .expect("abrir el flujo de la aplicación");
    assert!(
        wait_for(Duration::from_secs(5), || chunks.lock().unwrap().len()
            >= 15),
        "no llegó audio de {}",
        app.name
    );
    capture.stop();
    let chunks = chunks.lock().unwrap();
    assert!(chunks.iter().all(|c| c.samples.len() == CHUNK_SAMPLES));
    chunks
        .iter()
        .map(|c| (c.samples.iter().map(|s| s * s).sum::<f32>() / c.samples.len() as f32).sqrt())
        .fold(0.0, f32::max)
}

fn wait_for(timeout: Duration, mut done: impl FnMut() -> bool) -> bool {
    let end = Instant::now() + timeout;
    while Instant::now() < end {
        if done() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    done()
}

#[test]
#[ignore = "necesita un servidor PulseAudio/PipeWire"]
fn the_lister_answers_without_opening_a_capture() {
    let apps = PulseSourceLister::new().list().expect("listar sink-inputs");
    // Sin nada sonando la lista puede estar vacía; si hay algo, nombres no vacíos y sin duplicados.
    let mut names: Vec<_> = apps.iter().map(|a| a.name.clone()).collect();
    assert!(names.iter().all(|n| !n.is_empty()));
    names.sort();
    names.dedup();
    assert_eq!(names.len(), apps.len());
}

#[test]
#[ignore = "necesita un servidor PulseAudio/PipeWire"]
fn only_the_chosen_application_is_captured() {
    let _tone = FakePlayer::start("tr-test-tone", 0.5);
    let _quiet = FakePlayer::start("tr-test-quiet", 0.0);
    let (mut tone, mut quiet) = (None, None);
    assert!(
        wait_for(Duration::from_secs(5), || {
            tone = listed("tr-test-tone");
            quiet = listed("tr-test-quiet");
            tone.is_some() && quiet.is_some()
        }),
        "las dos aplicaciones deben aparecer en la lista"
    );
    let (tone, quiet) = (tone.unwrap(), quiet.unwrap());
    assert_ne!(tone.id, quiet.id);

    // El tono (amplitud 0,5, RMS ≈ 0,35) llega por su aplicación...
    let loud = capture_peak_rms(&tone);
    assert!(loud > 0.1, "RMS del tono capturado: {loud}");
    // ...y no se cuela en la captura de la otra, que solo reproduce silencio.
    let silent = capture_peak_rms(&quiet);
    assert!(
        silent < 0.01,
        "la captura de la aplicación silenciosa recogió {silent}"
    );
}

#[test]
#[ignore = "necesita un servidor PulseAudio/PipeWire"]
fn an_application_that_stops_playing_leaves_the_list() {
    let player = FakePlayer::start("tr-test-leaving", 0.2);
    assert!(
        wait_for(Duration::from_secs(5), || listed("tr-test-leaving")
            .is_some()),
        "debe aparecer al empezar a sonar"
    );
    drop(player);
    assert!(
        wait_for(Duration::from_secs(5), || listed("tr-test-leaving")
            .is_none()),
        "debe desaparecer al cerrarse"
    );
}

#[test]
#[ignore = "necesita un servidor PulseAudio/PipeWire"]
fn a_missing_application_fails_with_a_descriptive_error() {
    let mut capture = PulseLoopback::new();
    let err = capture
        .start_source(
            &AudioSource::Process {
                id: u32::MAX - 1,
                name: "no-such-program".into(),
            },
            Box::new(|_| {}),
        )
        .expect_err("no debe abrir una fuente inexistente");
    assert!(err.to_string().contains("no-such-program"), "{err}");
}
