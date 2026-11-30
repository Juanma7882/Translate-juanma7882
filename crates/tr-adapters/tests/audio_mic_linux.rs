//! Micrófono en Linux (fuente de entrada por defecto de PulseAudio/PipeWire). Necesita un servidor
//! de sonido con una entrada (en WSL, WSLg expone `RDPSource`: `PULSE_SERVER=unix:/mnt/wslg/PulseServer`):
//! `cargo test -p tr-adapters --test audio_mic_linux -- --ignored --test-threads=1`.
//!
//! Solo comprueba que llegan trozos con el formato y el ritmo correctos; el contenido no se mira.

#![cfg(all(feature = "audio-loopback", target_os = "linux"))]

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tr_adapters::audio::{CHUNK_SAMPLES, Microphone};
use tr_core::{AudioCapture, AudioChunk, AudioSource};

fn wait_for(timeout: Duration, done: impl Fn() -> bool) -> bool {
    let end = Instant::now() + timeout;
    while Instant::now() < end {
        if done() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    done()
}

fn collect(mic: &mut Microphone) -> Arc<Mutex<Vec<AudioChunk>>> {
    let chunks = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&chunks);
    mic.start_source(
        &AudioSource::Microphone,
        Box::new(move |chunk| sink.lock().unwrap().push(chunk)),
    )
    .expect("abrir el micrófono");
    chunks
}

#[test]
#[ignore = "necesita un servidor PulseAudio/PipeWire con una fuente de entrada"]
fn el_microfono_entrega_trozos_se_detiene_y_se_reinicia() {
    let mut mic = Microphone::new();
    let chunks = collect(&mut mic);
    assert!(
        wait_for(Duration::from_secs(3), || chunks.lock().unwrap().len() >= 5),
        "deben llegar trozos del micrófono"
    );
    mic.stop();
    mic.stop(); // idempotente
    let after_stop = chunks.lock().unwrap().len();
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(
        chunks.lock().unwrap().len(),
        after_stop,
        "sin trozos tras stop"
    );
    {
        let got = chunks.lock().unwrap();
        assert!(got.iter().all(|c| c.samples.len() == CHUNK_SAMPLES));
        for pair in got.windows(2) {
            assert_eq!(
                pair[1].start,
                pair[0].start + pair[0].duration(),
                "instantes consecutivos"
            );
        }
    }

    let again = collect(&mut mic);
    assert!(wait_for(Duration::from_secs(3), || !again
        .lock()
        .unwrap()
        .is_empty()));
    mic.stop();
}

#[test]
#[ignore = "necesita un servidor PulseAudio/PipeWire"]
fn el_microfono_no_abre_otras_fuentes() {
    let mut mic = Microphone::new();
    let result = mic.start_source(&AudioSource::System, Box::new(|_| {}));
    assert!(result.is_err());
}
