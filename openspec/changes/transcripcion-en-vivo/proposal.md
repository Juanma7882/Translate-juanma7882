# Proposal

## Why

Hoy la voz solo se reconoce como paso intermedio para traducir: el texto aparece unos segundos en el overlay y desaparece, siempre del audio de salida. Quien quiere seguir una clase, una reunión o su propio dictado necesita leer la transcripción completa mientras ocurre, sin traducir y también desde el micrófono. El motor ya sabe transcribir sin destinos (`AudioProcessor` con `targets` vacío); lo que falta es un módulo propio que lo aproveche.

## What Changes

- **Módulo «Transcripción»**: ventana nueva e independiente del overlay, con su propia sesión, que transcribe voz a texto en el idioma original **sin traducir**.
  - Historial desplazable: líneas finales fijas con su hora relativa, el parcial en curso atenuado al final, desplazamiento automático salvo que el usuario haya subido (botón «Ir al final»).
  - Controles en la ventana: fuente, idioma, Iniciar, Pausar/Reanudar, Detener, medidor de nivel, «Copiar todo» y «Limpiar».
  - Se abre desde la bandeja («Transcripción…»), desde Inicio y con un atajo nuevo configurable (por defecto `CommandOrControl+Shift+L`).
  - El historial vive solo en RAM, con un tope de líneas; cerrar la ventana detiene la sesión y lo descarta.
- **Fuente micrófono**: captura del dispositivo de entrada por defecto (WASAPI/CoreAudio vía `cpal`, fuente por defecto de PulseAudio/PipeWire en Linux), además de las fuentes que ya existen (todo el sistema, una aplicación). Sin escucha previa del micrófono: solo se abre al pulsar Iniciar, y la ventana y la bandeja indican que está abierto.
- **Una sesión a la vez**: iniciar una transcripción detiene la sesión de traducción en marcha (y viceversa) con un aviso; el motor mantiene una única captura y un único Whisper.
- **Guardado**: con «Guardar transcripción» activo, las líneas finales del módulo se escriben como ya se hace con los subtítulos (`.txt` y `.srt` por sesión).
- **Modelos**: solo hace falta el modelo de voz del idioma elegido; si falta, la ventana lo explica y enlaza a la pestaña Idiomas.
- **Puente JS**: `startAudioSubtitles` acepta la fuente `microphone`.

- **Preparado para pulir con IA después**: las líneas llevan identidad y tiempos y la sesión terminada tiene su propio estado, para que una acción «Pulir» futura (texto o re-transcripción desde audio) se agregue sin rehacer el módulo. No se implementa aquí.

No cambia (fuera de alcance): pulir con IA, grabar el audio de la sesión (cambio aparte: `grabar-audio-sesion`), buscar en el historial, traducir dentro del módulo, transcribir y traducir a la vez, mezclar micrófono y sistema, elegir un micrófono distinto del predeterminado, diarización (quién habla), exportar a otros formatos.

## Capabilities

### New Capabilities
- `live-transcription`: sesión de transcripción sin traducción, ventana con historial y controles, exclusión mutua con la traducción, tope de memoria, copiar/limpiar, integración con el guardado y con la gestión de modelos.
- `microphone-capture`: captura en memoria del micrófono por defecto, normalizada a mono 16 kHz, con errores accionables (sin dispositivo, permiso denegado) y sin escucha previa.

### Modified Capabilities
- `js-bridge`: el comando `startAudioSubtitles` admite la fuente `microphone`.
- `desktop-shell`: las ventanas de producto incluyen la ventana de Transcripción, con el mismo aislamiento.

## Impact

- **Núcleo Rust**: `tr-core` gana la variante `AudioSource::Microphone` (solo un tipo; el núcleo sigue sin conocer motores). `tr-adapters` gana el adaptador de micrófono por plataforma tras la feature `audio-loopback`. `tr-engine` compone ese adaptador cuando la fuente es el micrófono. `tr-bindings` acepta `kind: 'microphone'`.
- **App**: `WindowKind` `transcript` con preload y renderer propios (TS plano + CSS, como el overlay); `AppController` distingue sesión de traducción y de transcripción y enruta los subtítulos a la ventana; IPC nuevo para la ventana; atajo y entrada de bandeja; botón en Inicio; ajustes `transcription` (fuente e idioma recordados).
- **Dependencias**: ninguna nueva (`cpal` y `pulseaudio` ya están).
- **Plataformas**: macOS ya declara `NSMicrophoneUsageDescription` (hay que reescribir el texto); Windows exige que el micrófono esté permitido en Privacidad. Validación manual en `docs/validation/`.
- **Depende de** `audio-fuentes-y-controles` y `guardar-transcripcion`: su código ya está, pero sus specs no se archivaron. Conviene archivarlos antes de aplicar este cambio.
