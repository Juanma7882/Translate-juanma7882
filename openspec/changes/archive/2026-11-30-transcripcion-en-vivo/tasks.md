# Tasks

## 0. Antes de empezar

- [x] 0.1 Archivar `audio-fuentes-y-controles` y `guardar-transcripcion` (o confirmar que siguen sin archivar y por qué) y verificar con `openspec list --specs` que `js-bridge` contiene ya los escenarios de fuentes y escucha previa sobre los que parte el delta de este cambio
  - Nota (2026-11-19): siguen sin archivar: `audio-fuentes-y-controles` (7 tareas abiertas, sobre todo validación manual en Windows) y `guardar-transcripcion` (falta 6.3, lista de Windows). No se archivan a medias; el delta de `js-bridge` de este cambio ya incluye sus escenarios.

## 1. Núcleo: fuente micrófono

- [x] 1.1 Añadir `AudioSource::Microphone` en `tr-core/src/types.rs`; la implementación por defecto de `start_source` lo rechaza con `CoreError::Capture`; verificar con un test en `tr-core` que una captura sin soporte devuelve el error y no llama al callback
- [x] 1.2 Hacer que `FakeAudio` (`tr-core::testing`) acepte `Microphone` y verificar con un test de `AudioPipeline` con `targets` vacío y fuente micrófono que solo se emiten `Subtitle` sin traducciones (parcial y final)

## 2. Adaptador de micrófono

- [x] 2.1 Extraer `Pipe` (mono + `Resampler` + `Chunker`) de `cpal_loopback.rs` a un módulo común sin cambiar el comportamiento; verificar con `cargo test -p tr-adapters` y que los tests del remuestreo siguen pasando
  - Nota: en vez de un módulo aparte, `cpal_loopback.rs` pasó a un `CpalCapture` parametrizado por `Endpoint` (salida/entrada) con `CpalLoopback` y `CpalMicrophone` encima; mismo efecto sin duplicar `Pipe`.
- [x] 2.2 Implementar `audio::Microphone` en Windows/macOS con `cpal::default_input_device()` (hilo propio, `START_TIMEOUT`, `stop` idempotente) y traducir los errores a «no hay micrófono» o «permiso de micrófono denegado: …»; verificar con `cargo check --target x86_64-pc-windows-gnu -p tr-adapters` y tests de la traducción de errores
  - Verificado con `cargo check` y `cargo clippy -D warnings` para `x86_64-pc-windows-gnu`; la traducción de errores vive en `audio/mic_error.rs` (puro, con tests). La prueba con un micrófono real en Windows queda en la lista manual (7.3).
- [x] 2.3 Implementar `audio::Microphone` en Linux reutilizando el cliente de `pulse.rs` con `default_source_name` (error «no hay micrófono» si falta o es un `.monitor`); verificar con un test `#[ignore]` real (`PULSE_SERVER=unix:/mnt/wslg/PulseServer`) que arranca, recibe trozos, se detiene y se reinicia
  - `tests/audio_mic_linux.rs`, verificado en WSLg (`RDPSource`).
- [x] 2.4 Verificar que `no_content_leaks`, `cargo clippy --workspace --all-targets -- -D warnings` y `disallowed-methods` pasan con el adaptador nuevo

## 3. Motor y puente

- [x] 3.1 En `tr-engine::real`, componer `Microphone` cuando la fuente es `Microphone` y la captura de plataforma en el resto; el engine `fake` usa `FakeAudio`; verificar con un test de `Engine::start_audio(from, [], Microphone)` sobre el engine de demostración
- [x] 3.2 `Engine::start_audio_monitor(Microphone)` devuelve `InvalidArgument` sin abrir captura; verificar con un test que la fuente falsa no recibe `start`
- [x] 3.3 Confirmar con un test en `tr-models` que `required_for_audio(from, [])` devuelve solo el modelo de voz (ajustarlo si no), y que `audio_parts` con destinos vacíos no exige modelos de traducción
  - Ya cubierto por el test existente de `tr-models` (`manifest.rs`, sin destinos → solo `stt-whisper-base`).
- [x] 3.4 `tr-bindings`: aceptar `kind: 'microphone'` en `AudioSourceInput` y actualizar `api.d.ts`/`index.d.ts`; verificar con `pnpm run build:debug && pnpm test` y un test de Node: micrófono sin destinos con motores falsos emite subtítulos sin traducciones, y `startAudioMonitor({ kind: 'microphone' })` rechaza
  - La CLI de napi falla en `/mnt/c` (renombrados atómicos en NTFS); se instalaron a mano el `index.d.ts` y el `.node` que dejó preparados. `test/audio-sources.test.js` usaba `{ kind: 'microphone' }` como fuente inválida: ahora es `speakers`.

## 4. App: ajustes y modelo del historial

- [x] 4.1 Añadir `transcription: { from, source, fontSize, alwaysOnTop }` y `shortcuts.toggleTranscription` (`CommandOrControl+Shift+L`) a `shared/settings.ts` (tipos, defecto, `parseSettings`, `applyPatch`, `fontSize` acotado 14–32, export sin `id` de aplicación); verificar con `settings-transcription.test.ts` (clave ausente → defecto, fuente inválida → `system`, tamaño fuera de rango → 18, export/import)
  - `settings-transcript.test.ts` buscaba la palabra `transcript` en todo el JSON exportado: ahora busca la clave exacta `"transcript"` (el módulo `transcription` sí se exporta). `settings-store.test.ts` amplía su lista blanca.
- [x] 4.2 Crear `shared/transcript-history.ts`: líneas finales con `id` estable, `start` en ms y `text`; parcial reemplazable; marca de párrafo si el hueco con la anterior es ≥ 5 s; `MAX_LINES = 2000` con contador de descartadas; `clear`; `toText` (solo finales con hora y párrafos); `snapshot()` → `{ lang, startedAt, lines }` (costura para «Pulir»). Verificar con `transcript-history.test.ts`: dos parciales + final → una línea, ids únicos y crecientes, párrafo con hueco de 8 s y sin él con 2 s, tope, limpiar con un parcial en curso, copiar sin el parcial, `snapshot` igual tras copiar
- [x] 4.3 Crear `shared/transcript-view-model.ts`, función pura `(estado, historial, ajustes, modelos) → vista`: aviso visible según la prioridad de la tabla del diseño, botón principal y su etiqueta, Detener visible solo con sesión, fuente/idioma bloqueados al transcribir o en pausa, resumen «Sesión terminada · N líneas · M min», «Micrófono en uso». Verificar con `transcript-view-model.test.ts`, un caso por fila de la tabla de estados

## 5. App: proceso principal

- [x] 5.1 Crear `main/session-arbiter.ts` (`claim(owner)` detiene al dueño anterior y enruta `subtitle`/`audioLevel`/`error` solo al actual) y adaptar `AppController` para reclamar la sesión al iniciar; verificar con `session-arbiter.test.ts` y que `app-controller*.test.ts` siguen pasando
  - `AppController` recibe el árbitro como dependencia opcional (sin él se comporta igual que antes). `ModelsService` no reconfigura el motor con ninguna de las dos sesiones abiertas.
- [x] 5.2 Crear `main/transcription-controller.ts` (estados reposo/transcribiendo/pausa/error; iniciar resuelve la fuente, comprueba modelos `audio` sin destinos y llama `startAudio(from, [], source)`; pausa = `stop`, reanudar = `startAudio`; detener; avisos de exclusión mutua); verificar con `transcription-controller.test.ts` con un `EngineHost` falso (incluye: iniciar durante una traducción la detiene y avisa; aplicación desaparecida → aviso sin iniciar)
- [x] 5.3 Conectar `TranscriptWriter` a los finales del controlador de transcripción (misma sesión de archivos entre pausa y reanudación, nueva al detener); verificar con un test sobre carpeta temporal y que `transcript-no-write.test.ts` sigue en verde (sin escrituras con el guardado apagado)
  - `transcription-saving.test.ts` (escritor real sobre carpeta temporal). El escritor no necesitó cambios.
- [x] 5.4 macOS: pedir `systemPreferences.askForMediaAccess('microphone')` antes de iniciar con micrófono (inyectado para poder probarlo) y reescribir `NSMicrophoneUsageDescription` en `electron-builder.yml`; verificar con un test de que un permiso negado avisa y no llama al motor
  - El permiso se pide desde `electron-shell.ts` (`systemPreferences.askForMediaAccess`, solo en macOS). El entitlement `device.audio-input` ya estaba. Sin probar en un Mac.
- [x] 5.5 IPC de la ventana en `shared/ipc.ts` (`transcription:state`, `:subtitle`, `:level`, `:start`, `:pause`, `:resume`, `:stop`, `:copy`, `:set-source`, `:set-lang`, `:open-languages`) y `main/transcription-ipc.ts` (`copy` con `clipboard.writeText`); verificar con `transcription-ipc.test.ts`
  - Además `settings:show-tab` (abrir Ajustes en Idiomas) y `transcription:open` (desde Inicio). El cableado con Electron va en `main/transcription-window.ts`.

## 6. App: ventana y accesos

- [x] 6.1 Añadir `WindowKind` `transcript` a `WindowManager` (con marco, redimensionable, 520×640, mínimo 380×420, título «Transcripción · Traductor», instancia única, `alwaysOnTop` según ajustes) y las entradas de preload y renderer en `electron.vite.config.ts`; interceptar `close` en main: con líneas y sin guardado pide confirmación a la ventana, si no cierra y detiene la sesión. Verificar con `pnpm run build`, un test de que abrirla dos veces devuelve la misma ventana y otro de que cancelar el cierre la mantiene abierta
  - Instancia única y aislamiento verificados con `TR_SMOKE=windows` en Windows; el cierre cancelado, con `TR_SMOKE=transcript`. `smoke-windows.ts` tenía las listas de API desactualizadas desde `guardar-transcripcion` (`onSaving`, `pickTranscriptDir`): corregidas.
- [x] 6.2 Escribir `preload/transcript.ts` autocontenido (`import type` + `satisfies typeof Channel.x`) y verificar con `pnpm run typecheck` y que `pnpm run build` no genera chunks compartidos entre preloads
- [x] 6.3 Maquetar `renderer/transcript/` (index.html con `__CSP__`, style.css con los tokens de Ajustes): las tres franjas (barra de sesión, historial `role="log"`, acciones), estado vacío, espacio único de avisos, columna de hora con `tabular-nums`, parcial en `--muted` cursiva con `aria-hidden`, separación de párrafo, fila de guardado con solo el nombre del archivo. Verificar con `style-contrast` aplicado a los pares nuevos (AA en claro y oscuro) y una captura en la prueba de humo
  - `renderer/transcript/style-contrast.test.ts`. La fila de guardado muestra «Guardando la transcripción» sin nombre de archivo (el escritor no lo expone); la captura se guarda con `TR_SMOKE_SHOT=<carpeta>`.
- [x] 6.4 Comportamiento del historial en el renderer: añadir nodos sin repintar todo, reemplazar el parcial, autodesplazamiento si se está a < 48 px del final, «↓ Ir al final» flotante, franja de líneas descartadas. Verificar con `transcript/view.test.ts` sobre un DOM mínimo (o con la lógica de «cerca del final» extraída y probada por separado)
  - La regla de «cerca del final» y el teclado están en `renderer/transcript/behavior.ts` (`behavior.test.ts`); el DOM se ejercita en el smoke.
- [x] 6.5 Controles: selectores de fuente (sistema / micrófono / aplicaciones refrescadas al abrir) e idioma; botón principal y Detener según el modelo de vista; `A−`/`A+` y 📌 persistidos; «Copiar todo» con «Copiado ✓»; «Limpiar» con confirmación en línea; «Abrir Idiomas» desde el aviso de modelo; teclado (`Espacio`, `Fin`, `Ctrl/Cmd+Shift+C`, `Ctrl/Cmd+=`/`−`) sin disparar con el foco en un `<select>`. Verificar con tests de los manejadores de teclado y con la prueba de humo 7.1
- [x] 6.6 Entradas al módulo: «Transcripción…» en la bandeja bajo «Traducir la última región» con su etiqueta de estado (transcribiendo / 🎙 micrófono); atajo `toggleTranscription` en `shortcuts.ts` (etiqueta «abrir transcripción», aviso de conflicto) y fila en la pestaña Atajos; tarjeta «Transcribir sin traducir» en Inicio que solo abre la ventana. Verificar con `tray-menu.test.ts`, `shortcuts.test.ts` y `home.test.ts`
  - La tarjeta de Inicio no tiene test unitario propio (cubierta por `tsc`, el `build` y la lista manual 1.3). `smoke-shell.ts` cuenta ahora 4 atajos.

## 7. Verificación de extremo a extremo y documentación

- [x] 7.1 Prueba de humo `TR_SMOKE=transcript` (motores falsos): abrir la ventana, iniciar con fuente sistema, recibir parciales y finales en el historial sin traducciones, pausar (aviso visible), reanudar, copiar, limpiar con confirmación, detener (resumen «Sesión terminada»), cerrar con confirmación y guardar una captura de la ventana; verificar que pasa bajo `scripts/with-xvfb.sh`
  - Pasa en Windows (`electron` de Windows sobre la carpeta; el `.node` compilado del repo es anterior, pero el smoke usa la fuente «sistema»). Usa el portapapeles real del sistema.
- [x] 7.2 Test real `#[ignore]` en `tr-engine` (`real_transcription`): frase reproducida por la salida → subtítulo final en el idioma original sin traducciones con solo el modelo de voz en `TR_MODELS_DIR`
  - En `tests/real_audio.rs` (`transcribir_sin_destinos_solo_necesita_el_modelo_de_voz`), con una carpeta que solo enlaza `stt-whisper-base`; pasa en WSLg. Se arregló de paso el otro test del archivo, que no compilaba desde 93e9bb4 (`translated` → `translations`).
- [x] 7.3 Escribir `docs/adr/0012-transcripcion-en-vivo.md` (decisiones 1–4 y el punto de extensión de la 12: pulir texto sin audio frente a re-transcribir, que exigiría enmendar la regla nº 1) y `docs/validation/windows-transcripcion-en-vivo.md` (micrófono con permiso y sin permiso, sin micrófono, aplicación, exclusión con traducción, guardado, tope de líneas, nivel del micrófono contra el umbral); actualizar README (características y estado) y la sección Entorno de `CLAUDE.md`; verificar que `openspec validate transcripcion-en-vivo --strict` pasa
  - La lista `docs/validation/windows-transcripcion-en-vivo.md` está escrita pero **sin ejecutar** en Windows ni macOS con un micrófono real.
- [x] 7.4 Pasar la batería completa: `cargo fmt --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace`, `crates/tr-bindings: pnpm test`, `app: pnpm run typecheck && pnpm test`
  - En WSL: 356 tests de Rust, 66 del puente, 514 de la app. El `build` de la app y los smokes corren con el Node/Electron de Windows (los `node_modules` son de Windows). `TR_SMOKE=shell` falló 1 de 4 veces en «el overlay se abre al traducir» (comprueba `isVisible()` sin esperar a que el overlay abra).
