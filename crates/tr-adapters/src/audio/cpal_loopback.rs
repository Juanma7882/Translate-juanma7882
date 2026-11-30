//! Audio del sistema y del micrófono en Windows y macOS con `cpal`.
//!
//! - Micrófono: el dispositivo de **entrada** por defecto, con el mismo paso a mono 16 kHz.
//! - Windows: abrir el dispositivo de **salida** por defecto como entrada activa el modo loopback
//!   de WASAPI, que entrega lo mismo que suena por los altavoces.
//! - macOS: `cpal` crea un "tap" del dispositivo de salida (requiere macOS 14.6 o posterior y el
//!   permiso de captura de audio del sistema).
//!
//! El flujo de `cpal` no se puede mover entre hilos en todas las plataformas, así que vive en un
//! hilo propio desde su creación hasta `stop`. El audio solo pasa por memoria hacia el callback.

use std::sync::mpsc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Sample, SampleFormat, SizedSample, Stream, StreamConfig};
use tr_core::ports::ChunkCallback;
use tr_core::{AudioCapture, AudioSource, CoreError, Result};

use super::chunker::Chunker;
use super::mic_error::{microphone_open_error, no_microphone};
use super::resample::{Resampler, to_mono};

/// Espera máxima a que el hilo de captura abra el dispositivo.
const START_TIMEOUT: Duration = Duration::from_secs(10);

fn capture_error(message: impl Into<String>) -> CoreError {
    CoreError::Capture(message.into())
}

/// Del formato del dispositivo a trozos de 16 kHz mono.
struct Pipe {
    channels: usize,
    resampler: Resampler,
    chunker: Chunker,
}

impl Pipe {
    fn push(&mut self, interleaved: &[f32]) {
        let mono = to_mono(interleaved, self.channels);
        let resampled = self.resampler.process(&mono);
        self.chunker.push(&resampled);
    }
}

/// Qué dispositivo abre la captura.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Endpoint {
    /// La salida por defecto en modo loopback (lo que suena por los altavoces).
    Output,
    /// La entrada por defecto (el micrófono).
    Input,
}

impl Endpoint {
    fn open_error(self, detail: String) -> CoreError {
        match self {
            Endpoint::Output => capture_error(format!(
                "could not open the output device for capture: {detail}"
            )),
            Endpoint::Input => microphone_open_error(&detail),
        }
    }
}

fn input_stream<T>(
    device: &cpal::Device,
    config: StreamConfig,
    mut pipe: Pipe,
    endpoint: Endpoint,
) -> Result<Stream>
where
    T: SizedSample,
    f32: cpal::FromSample<T>,
{
    device
        .build_input_stream(
            config,
            move |data: &[T], _: &cpal::InputCallbackInfo| {
                let samples: Vec<f32> = data.iter().map(|&s| f32::from_sample(s)).collect();
                pipe.push(&samples);
            },
            // Los errores del flujo no llevan contenido, pero tampoco hay dónde registrarlos.
            |_error: cpal::Error| {},
            None,
        )
        .map_err(|e| endpoint.open_error(e.to_string()))
}

fn build(endpoint: Endpoint, on_chunk: ChunkCallback) -> Result<Stream> {
    let host = cpal::default_host();
    let (device, supported) = match endpoint {
        Endpoint::Output => {
            let device = host
                .default_output_device()
                .ok_or_else(|| capture_error("there is no default audio output device"))?;
            let supported = device.default_output_config().map_err(|e| {
                capture_error(format!("could not read the output device format: {e}"))
            })?;
            (device, supported)
        }
        Endpoint::Input => {
            let device = host.default_input_device().ok_or_else(no_microphone)?;
            let supported = device
                .default_input_config()
                .map_err(|e| microphone_open_error(&e.to_string()))?;
            (device, supported)
        }
    };
    let format = supported.sample_format();
    let config: StreamConfig = supported.into();
    let pipe = Pipe {
        channels: usize::from(config.channels.max(1)),
        resampler: Resampler::new(config.sample_rate),
        chunker: Chunker::new(on_chunk),
    };
    match format {
        SampleFormat::F32 => input_stream::<f32>(&device, config, pipe, endpoint),
        SampleFormat::I16 => input_stream::<i16>(&device, config, pipe, endpoint),
        SampleFormat::I32 => input_stream::<i32>(&device, config, pipe, endpoint),
        SampleFormat::U16 => input_stream::<u16>(&device, config, pipe, endpoint),
        other => Err(capture_error(format!(
            "unsupported audio sample format {other:?}"
        ))),
    }
}

struct Worker {
    /// Soltar el emisor (o enviar) despierta al hilo y le hace cerrar el flujo.
    stop: mpsc::SyncSender<()>,
    handle: JoinHandle<()>,
}

/// Flujo de `cpal` en un hilo propio, de la salida (loopback) o de la entrada (micrófono).
struct CpalCapture {
    endpoint: Endpoint,
    worker: Option<Worker>,
}

impl CpalCapture {
    fn new(endpoint: Endpoint) -> Self {
        Self {
            endpoint,
            worker: None,
        }
    }

    fn start(&mut self, on_chunk: ChunkCallback) -> Result<()> {
        if self.worker.is_some() {
            return Err(capture_error("audio capture is already running"));
        }
        let (ready_tx, ready_rx) = mpsc::sync_channel::<Result<()>>(1);
        let (stop_tx, stop_rx) = mpsc::sync_channel::<()>(0);
        let endpoint = self.endpoint;
        let handle = thread::spawn(move || {
            let stream = match build(endpoint, on_chunk) {
                Ok(stream) => stream,
                Err(error) => {
                    let _ = ready_tx.send(Err(error));
                    return;
                }
            };
            if let Err(e) = stream.play() {
                let _ = ready_tx.send(Err(capture_error(format!(
                    "could not start the audio capture: {e}"
                ))));
                return;
            }
            let _ = ready_tx.send(Ok(()));
            let _ = stop_rx.recv();
            drop(stream);
        });
        match ready_rx.recv_timeout(START_TIMEOUT) {
            Ok(Ok(())) => {
                self.worker = Some(Worker {
                    stop: stop_tx,
                    handle,
                });
                Ok(())
            }
            Ok(Err(error)) => {
                let _ = handle.join();
                Err(error)
            }
            Err(_) => {
                drop(stop_tx);
                Err(capture_error(match endpoint {
                    Endpoint::Output => "timed out opening the audio output device",
                    Endpoint::Input => "timed out opening the microphone",
                }))
            }
        }
    }

    fn stop(&mut self) {
        if let Some(worker) = self.worker.take() {
            drop(worker.stop);
            let _ = worker.handle.join();
        }
    }
}

impl Drop for CpalCapture {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Captura del audio que suena por el dispositivo de salida por defecto.
pub struct CpalLoopback(CpalCapture);

impl Default for CpalLoopback {
    fn default() -> Self {
        Self(CpalCapture::new(Endpoint::Output))
    }
}

impl CpalLoopback {
    pub fn new() -> Self {
        Self::default()
    }
}

impl AudioCapture for CpalLoopback {
    fn start(&mut self, on_chunk: ChunkCallback) -> Result<()> {
        self.0.start(on_chunk)
    }

    fn stop(&mut self) {
        self.0.stop();
    }
}

/// Captura del micrófono por defecto. Solo admite [`AudioSource::Microphone`] (o `start`).
pub struct CpalMicrophone(CpalCapture);

impl Default for CpalMicrophone {
    fn default() -> Self {
        Self(CpalCapture::new(Endpoint::Input))
    }
}

impl CpalMicrophone {
    pub fn new() -> Self {
        Self::default()
    }
}

impl AudioCapture for CpalMicrophone {
    fn start(&mut self, on_chunk: ChunkCallback) -> Result<()> {
        self.0.start(on_chunk)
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
