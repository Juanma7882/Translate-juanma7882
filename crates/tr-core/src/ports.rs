//! Puertos: lo único que el núcleo conoce de los motores.
//!
//! Los datos circulan como valores en memoria, nunca como rutas de archivo.

use std::time::Duration;

use crate::error::{CoreError, Result};
use crate::types::{
    AppAudio, AudioChunk, AudioSource, Event, Frame, Lang, Region, Segment, TextBlock,
};

pub trait ScreenCapture: Send {
    fn grab(&mut self, region: &Region) -> Result<Frame>;
}

pub trait OcrEngine: Send {
    fn recognize(&mut self, frame: &Frame, lang: &Lang) -> Result<Vec<TextBlock>>;
}

/// Callback invocado desde el hilo de captura con cada trozo de audio.
pub type ChunkCallback = Box<dyn FnMut(AudioChunk) + Send>;

pub trait AudioCapture: Send {
    /// Captura el audio de todo el sistema.
    fn start(&mut self, on_chunk: ChunkCallback) -> Result<()>;

    /// Captura de la fuente elegida. Por defecto solo admite el sistema; las plataformas con
    /// captura por aplicación lo sustituyen, y el micrófono lo atiende su propio adaptador.
    fn start_source(&mut self, source: &AudioSource, on_chunk: ChunkCallback) -> Result<()> {
        match source {
            AudioSource::System => self.start(on_chunk),
            AudioSource::Process { .. } => Err(CoreError::Capture(
                "capturing a single application is not supported on this platform".into(),
            )),
            AudioSource::Microphone => Err(microphone_not_supported()),
        }
    }

    fn stop(&mut self);
}

/// Error de una captura que no sabe abrir el micrófono (el micrófono tiene su propio adaptador).
pub fn microphone_not_supported() -> CoreError {
    CoreError::Capture("this audio capture cannot open the microphone".into())
}

/// Enumera las aplicaciones que reproducen audio, sin abrir ninguna captura.
pub trait AudioSourceLister: Send {
    /// `Err(Capture)` con el motivo si la plataforma no puede listar aplicaciones.
    fn list(&self) -> Result<Vec<AppAudio>>;
}

pub trait SpeechToText: Send {
    /// Procesa un trozo y devuelve los segmentos nuevos (parciales o finales).
    fn push(&mut self, chunk: &AudioChunk) -> Result<Vec<Segment>>;

    /// Como [`push`](Self::push), pero informa si tras la ventana hay silencio (`closes_utterance`):
    /// el motor puede usarlo para cerrar la frase con un segmento final. Por defecto se ignora.
    fn push_window(&mut self, chunk: &AudioChunk, closes_utterance: bool) -> Result<Vec<Segment>> {
        let _ = closes_utterance;
        self.push(chunk)
    }

    /// La intervención terminó sin una ventana de cierre con audio nuevo (la última ya se envió):
    /// devuelve lo que quedara pendiente como segmento final. Por defecto no hay nada pendiente.
    fn end_utterance(&mut self) -> Result<Vec<Segment>> {
        Ok(Vec::new())
    }
}

pub trait Translator: Send + Sync {
    fn translate(&self, text: &str, from: &Lang, to: &Lang) -> Result<String>;
}

/// Destino de los eventos. `emit` no debe bloquear.
pub trait EventSink: Send + Sync {
    fn emit(&self, event: Event);
}

/// Reloj monótono inyectable. `now` es el tiempo transcurrido desde un origen arbitrario.
pub trait Clock: Send + Sync {
    fn now(&self) -> Duration;
    fn sleep(&self, duration: Duration);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    /// Captura que solo sabe abrir el sistema (usa la implementación por defecto de `start_source`).
    struct SystemOnly {
        starts: usize,
    }

    impl AudioCapture for SystemOnly {
        fn start(&mut self, _on_chunk: ChunkCallback) -> Result<()> {
            self.starts += 1;
            Ok(())
        }

        fn stop(&mut self) {}
    }

    #[test]
    fn una_captura_sin_soporte_de_microfono_lo_rechaza_sin_arrancar() {
        let mut capture = SystemOnly { starts: 0 };
        let calls = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&calls);
        let result = capture.start_source(
            &AudioSource::Microphone,
            Box::new(move |_| {
                counted.fetch_add(1, Ordering::SeqCst);
            }),
        );
        assert!(matches!(result, Err(CoreError::Capture(_))));
        assert_eq!(
            capture.starts, 0,
            "no debe abrir el sistema en lugar del micrófono"
        );
        assert_eq!(calls.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn el_sistema_sigue_usando_start() {
        let mut capture = SystemOnly { starts: 0 };
        capture
            .start_source(&AudioSource::System, Box::new(|_| {}))
            .unwrap();
        assert_eq!(capture.starts, 1);
    }
}
