# ADR 0012 — Transcripción en vivo como módulo aparte

- Estado: aceptado
- Fecha: 2026-11-19
- Cambio OpenSpec: `transcripcion-en-vivo` (specs `live-transcription` y `microphone-capture`; deltas de `js-bridge` y `desktop-shell`)

## Contexto

El reconocimiento de voz solo existía como paso intermedio de la traducción: el texto aparecía unos segundos en el overlay y desaparecía, y siempre salía del audio de salida. Hacía falta poder leer la transcripción completa mientras ocurre, sin traducir y también desde el micrófono (clases, reuniones, dictado).

## Decisiones

1. **Transcribir = `startAudioSubtitles(from, [], source)`.** `AudioProcessor` ya transcribía sin destinos. No hay pipeline ni comando nuevo en el núcleo: el módulo reutiliza el VAD, las ventanas con solape, la deduplicación y los parciales/finales.
2. **Micrófono como adaptador propio.** `tr-core` solo gana `AudioSource::Microphone`; la implementación por defecto de `start_source` lo rechaza. `tr-adapters::audio::Microphone` es `CpalMicrophone` (entrada por defecto de `cpal`) en Windows/macOS y `PulseMicrophone` (fuente por defecto de PulseAudio/PipeWire, nunca un `.monitor`) en Linux. `tr-engine` lo compone con un enrutador (`MicRouted`) junto a la captura de plataforma. Las capturas de loopback no cambian.
3. **Sin escucha previa del micrófono.** `start_audio_monitor(Microphone)` devuelve `InvalidArgument` sin abrir nada: el micrófono solo se abre al pulsar Iniciar, y la ventana y la bandeja lo indican mientras está abierto.
4. **Una sesión a la vez (`SessionArbiter` en main).** El motor tiene una única sesión activa y un Whisper base ya ocupa buena parte de la CPU (ADR 0004/0006). Quien arranca reclama el motor; si lo tenía el otro, se le pide que se detenga y se avisa al usuario. Los eventos del motor solo los atiende el dueño actual. `ModelsService` no reconfigura el motor (lo que detendría la sesión) mientras haya una traducción **o** una transcripción abiertas.
5. **Módulo separado en la app.** `TranscriptionController` es independiente de `AppController` (que ya mezcla región, fallback y espera de fuente). Su ventana (`transcript`, TS plano + CSS) pinta con un modelo de vista puro (`shared/transcript-view-model.ts`) y un historial puro (`shared/transcript-history.ts`, tope de 2000 líneas). El historial vive solo en la memoria de la ventana.
6. **Hora de las líneas desde main.** La hora relativa de cada línea la pone el proceso principal (tiempo desde el inicio de la sesión, pausas incluidas), no el reloj del motor: coincide con el `.txt`/`.srt` del guardado (ADR 0011) y con el audio grabado (`grabar-audio-sesion`).

## Punto de extensión: pulir con IA

Las líneas llevan identidad estable y hora, y el historial entrega `snapshot()`. Una acción «Pulir» futura sobre una sesión terminada puede:

- **pulir el texto** (puntuación, párrafos, muletillas): solo necesita el texto, no toca la regla nº 1;
- **re-transcribir desde el audio**: necesita conservar el audio, cosa que resuelve el cambio `grabar-audio-sesion` (ADR 0013).

Ninguna se implementa aquí. Un adaptador de nube sería opcional y con aviso (regla nº 2).

## Alternativas descartadas

- **`TranscriptionPipeline` o comando `startTranscription` en el núcleo**: duplicaría el VAD y el troceo, o sería un alias sin comportamiento propio.
- **Que cada captura de loopback admita el micrófono**: mezcla dos dispositivos en un adaptador y complica los `cfg`.
- **Transcripción como cuarto modo de `AppController`**: no usa región ni overlay y acoplaría el módulo a la traducción.
- **Transcribir y traducir en paralelo**: dos capturas y dos Whisper; doble CPU y cambios en `Engine`.

## Consecuencias

- Iniciar una transcripción detiene la traducción en marcha (y al revés), con un aviso.
- El umbral del VAD (0,01) está pensado para audio de salida; con un micrófono bajo o ruidoso se ajusta con `voiceThreshold`. Se mide en la validación manual.
- Pendiente de validar en Windows y macOS con un micrófono real (`docs/validation/windows-transcripcion-en-vivo.md`): en WSL solo se probó la fuente de entrada de WSLg.
