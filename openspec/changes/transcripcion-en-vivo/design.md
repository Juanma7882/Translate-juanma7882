# Design

## Context

Motivación en `proposal.md`; comportamiento en `specs/`. Lo que ya existe y condiciona el enfoque:

- `tr-core::audio::AudioProcessor` ya transcribe sin traducir cuando `targets` está vacío: emite `Event::Subtitle` con parciales y finales y `translations` vacío. `Engine::start_audio(from, [], source)` ya lo admite (`validate_targets` acepta la lista vacía y `audio_parts` no pide modelos de traducción).
- La fuente se pasa como `AudioSource` (`System` | `Process`) y el motor envuelve la captura en `SourcedCapture`, que llama a `AudioCapture::start_source`. La implementación por defecto de `start_source` rechaza lo que la plataforma no admite.
- Las capturas actuales (`CpalLoopback`, `PulseLoopback`, `WindowsAudio`) ya resuelven formato → mono 16 kHz con `Resampler` + `Chunker`.
- El motor tiene una única sesión activa (`Engine.active`) y una escucha previa (`LevelMonitor`) que cede ante ella.
- En la app, `AppController` gestiona la única sesión de traducción y ya pausa el modo audio deteniendo la captura y reanuda volviendo a iniciarla. `TranscriptWriter` escribe las líneas finales que recibe.
- Las ventanas se crean con `WindowManager.open(kind)`, un preload autocontenido por ventana y un renderer por entrada de electron-vite.

## Goals / Non-Goals

**Goals:**
- Reutilizar el pipeline de audio entero (VAD, ventanas con solape, deduplicación, parcial/final): el módulo nuevo no reimplementa nada del núcleo.
- Mantener las garantías del núcleo (`no_content_leaks`, lints, `#![forbid(unsafe_code)]`) sin excepciones nuevas.
- Que el módulo de la app sea separable: su controlador, su ventana y su estado no se mezclan con los de la traducción.

**Non-Goals:**
- Ejecutar transcripción y traducción a la vez (dos capturas y dos Whisper): ver decisión 4.
- Elegir un micrófono concreto o mezclar fuentes.
- Cambiar el umbral del detector de voz para el micrófono (el ajuste `voiceThreshold` existente aplica igual).
- Pulir la transcripción con IA o grabar el audio: solo se dejan las costuras (decisión 12).
- Buscar dentro del historial.

## Decisions

### 1. Transcribir = `startAudioSubtitles(from, [], source)`; sin pipeline ni comando nuevo
El módulo usa el comando existente con la lista de destinos vacía. Los eventos son los `onSubtitle` de siempre.
- *Alternativa*: un `TranscriptionPipeline` en `tr-core` o un comando `startTranscription`. Duplicaría el VAD y el troceo, o sería un alias sin comportamiento propio. Se descarta.

### 2. `AudioSource::Microphone` en `tr-core` y adaptador propio `Microphone` en `tr-adapters`
`tr-core` solo gana la variante, y `start_source` sigue rechazando por defecto lo no admitido. El micrófono es un adaptador aparte (`tr_adapters::audio::Microphone`, tras `audio-loopback`):
- Windows/macOS: `cpal` con `default_input_device()`, reutilizando `Pipe`/`Chunker`/`Resampler` (se extraen de `cpal_loopback.rs` a un módulo común).
- Linux: el mismo cliente de `pulseaudio`, grabando de `default_source_name` en vez de `<default_sink>.monitor`. Si la fuente por defecto es un `.monitor`, se avisa: no hay micrófono.
- La composición (`tr-engine::real`) elige `Microphone` cuando la fuente es `Microphone` y la captura de plataforma en los otros casos. El engine de demostración usa `FakeAudio`.
- *Alternativa*: que cada captura de loopback admita `Microphone` en su `start_source`. Mezcla dos dispositivos en un adaptador y complica los `cfg`. Se descarta.

### 3. Sin escucha previa del micrófono
`Engine::start_audio_monitor(Microphone)` devuelve `InvalidArgument` sin abrir nada. El medidor de la ventana solo se mueve durante la sesión. Así el micrófono no se abre en silencio, que es la expectativa de privacidad de un micrófono, a diferencia del audio de salida.

### 4. Una sesión a la vez, coordinada por un `SessionArbiter` en main
`TranscriptionController` (nuevo, `app/src/main/transcription-controller.ts`) y `AppController` comparten el `EngineHost` mediante un árbitro pequeño: `claim(owner)` detiene al dueño anterior (que pasa a reposo y emite su aviso) y enruta los eventos `subtitle`/`audioLevel`/`error` del motor solo al dueño actual.
- *Por qué no en paralelo*: el motor tiene una sesión activa y un Whisper base ya ocupa buena parte de la CPU (ADR 0004/0006). Dos sesiones duplicarían el coste y obligarían a cambiar `Engine`.
- *Alternativa*: meter la transcripción como un cuarto modo de `AppController`. Ese controlador ya mezcla región, fallback, espera de fuente y reinicio (522 líneas) y la transcripción no usa región ni overlay. Se descarta para que el módulo quede separado.

### 5. Historial en el renderer, con un modelo puro compartido
`app/src/shared/transcript-history.ts` (sin DOM, probado con `node --test`): `apply(event)` reemplaza el parcial o fija el final, `MAX_LINES = 2000` con un contador de descartadas, `clear()` y `toText()` (solo finales, una por línea con su hora). La ventana lo usa y lo pinta. El historial muere con la ventana, como pide la spec.
- Copiar: el renderer envía el texto por IPC (`transcription:copy`) y main usa `clipboard.writeText`. Es más fiable que `navigator.clipboard` en un renderer con sandbox y solo pasa con un clic del usuario.
- *Alternativa*: guardar el historial en main. Sobreviviría a recargar el renderer, pero en main quedaría contenido sin dueño visible. Se descarta.

### 6. Pausa = detener la captura; la sesión de guardado sigue
Igual que el modo audio actual: Pausar envía `stop` al motor y Reanudar vuelve a `startAudio` con la misma fuente. `TranscriptionController` mantiene abierta su `TranscriptSession` (mismos archivos) hasta Detener o cerrar la ventana. `TranscriptWriter` se suscribe también a los finales de este controlador.

### 7. Ventana `transcript`: TS plano + CSS, con un modelo de vista puro
La ventana no usa Preact. El historial crece añadiendo nodos al final, y con DOM directo eso es barato: no hay que reconciliar 2000 filas en cada parcial. La lógica de qué se ve y qué está habilitado vive en `shared/transcript-view-model.ts`, una función pura `(estado, historial, ajustes) → vista` probada con `node --test`. El renderer solo pinta lo que devuelve. Lleva su preload autocontenido (`src/preload/transcript.ts`, solo `import type` y `satisfies typeof Channel.x`), su entrada en `electron.vite.config.ts` y el mismo endurecimiento de `WindowManager`: con marco, redimensionable, 520×640 (mínimo 380×420), título «Transcripción · Traductor». Reutiliza los tokens de color de Ajustes (`--bg`, `--surface`, `--text`, `--muted`, `--accent`, `--error`, `--warning`), que ya cumplen AA en claro y oscuro.
- *Alternativa*: Preact, como Ajustes. Pesaría poco, pero obliga a lista con claves o virtualización desde el primer día. Se reconsidera si la ventana crece (búsqueda, versión pulida en pestañas).

### 11. Interfaz de la ventana

Tres franjas fijas, de arriba abajo: barra de sesión, historial (se desplaza) y barra de acciones.

```
┌─ Transcripción · Traductor ─────────────────────────────────┐
│ Fuente [Micrófono        ▾]  Idioma [Español ▾]  A−  A+  📌 │  barra de sesión
│ ● Transcribiendo · 00:12:31          🎙 Micrófono en uso    │  línea de estado
│ ▕▇▇▇▇▅▃▁         ┆                              ▏            │  medidor + marca del umbral
├─────────────────────────────────────────────────────────────┤
│ 00:00:04  Buenos días, hoy vamos a ver derivadas.           │
│ 00:00:11  El primer tema es la definición formal.           │
│                                                             │  ← separación (≥ 5 s de silencio)
│ 00:00:26  La derivada se define como el límite…             │
│ 00:00:31  cuando h tiende a cero                            │  ← parcial: --muted, cursiva
│                                         [ ↓ Ir al final ]   │  flotante, solo si subió
├─────────────────────────────────────────────────────────────┤
│ [ ⏸ Pausar ]  [ ■ Detener ]          [ Copiar todo ] [ Limpiar ] │
│ 💾 Guardando en …/2026-11-19_10-02.txt                       │  solo con guardado activo
└─────────────────────────────────────────────────────────────┘
```

**Barra de sesión.**
- Fuente: un `<select>` con tres grupos, «Todo el sistema», «Micrófono» y las aplicaciones con audio (se refrescan al abrir el desplegable).
- Idioma: el `<select>` de los idiomas del manifiesto que tienen modelo de voz.
- `A−`/`A+`: 14 a 32 px, de 2 en 2, por defecto 18.
- 📌: «Siempre visible» (`alwaysOnTop`). Es útil para leer encima de un vídeo o de las diapositivas.
- Fuente e idioma se bloquean mientras la sesión transcribe o está en pausa. `A−`/`A+` y 📌 nunca se bloquean.

**Línea de estado y avisos.** Un único espacio de avisos entre la línea de estado y el historial: nunca hay dos a la vez, y gana el más prioritario.

| Estado | Línea de estado | Aviso | Botón principal |
|---|---|---|---|
| Sin modelo | — | «Falta el modelo de voz de Español» + «Abrir Idiomas» | Iniciar (deshabilitado) |
| Reposo, vacío | «En reposo» | Estado vacío centrado en el historial: «Elige fuente e idioma y pulsa Iniciar» | ▶ Iniciar |
| Transcribiendo | ● (accent) «Transcribiendo · HH:MM:SS» + 🎙 si es micrófono | — | ⏸ Pausar |
| En pausa | ⏸ «En pausa · HH:MM:SS» | «En pausa: lo que se diga ahora no se transcribe» (warning) | ▶ Reanudar |
| Error | ⚠ «Error» | Motivo + «Reintentar» (error) | ▶ Reintentar |
| Terminada | «Sesión terminada · N líneas · M min» | — | ▶ Nueva sesión |
| Aviso de exclusión | — | «Se detuvo la traducción para transcribir» (5 s) | — |

Detener solo se muestra cuando hay sesión (transcribiendo, pausa o error).

**Historial.**
- `role="log"` con `aria-live="polite"`. Las finales se anuncian; el parcial lleva `aria-hidden="true"` y se anuncia cuando pasa a final.
- La hora va en una columna fija con números tabulares (`font-variant-numeric: tabular-nums`) y el texto sangra bajo sí mismo.
- Desplazamiento automático: mientras el usuario esté a menos de 48 px del final, cada línea nueva baja la vista. Si subió, aparece «↓ Ir al final» (también con la tecla `Fin`).
- Al pasar el tope: una franja fija arriba, «Se descartaron N líneas anteriores (copia o activa el guardado para conservarlas)».
- El texto se puede seleccionar (`user-select: text`).

**Barra de acciones.**
- «Copiar todo» confirma con «Copiado ✓» durante 2 s en el propio botón.
- «Limpiar» abre una confirmación dentro de la ventana, no un diálogo nativo: «¿Borrar 214 líneas? [Cancelar] [Borrar]».
- La fila de guardado muestra solo el nombre del archivo, no la ruta completa (ADR 0011). Si la escritura falla, la fila pasa a error con el motivo.

**Cerrar.** Con líneas y sin guardado, main intercepta `close` y la ventana muestra «Cerrar descarta la transcripción. [Copiar y cerrar] [Cerrar] [Cancelar]». Con el guardado activo cierra sin preguntar.

**Teclado.** `Espacio` = acción principal (salvo con el foco en un `<select>` o en el texto seleccionado), `Fin` = ir al final, `Ctrl/Cmd+Shift+C` = copiar todo, `Ctrl/Cmd+=`/`−` = tamaño de letra. El orden de tabulación es: barra de sesión → historial → acciones.

**Entradas al módulo.**
- Bandeja: «Transcripción…», debajo de «Traducir la última región». Con sesión activa pasa a «Transcripción (transcribiendo)» o «Transcripción (🎙 micrófono)».
- Inicio: tarjeta secundaria «Transcribir sin traducir» con un botón que abre la ventana. No inicia nada, como pide la spec.
- Atajos: fila «Abrir transcripción» en la pestaña Atajos.

### 12. Punto de extensión para pulir con IA (no se implementa aquí)

Queda prevista una acción **«Pulir»** sobre una sesión terminada, que mejore el texto después de transcribirlo. Este cambio no la construye, pero deja tres costuras para que añadirla no obligue a rehacer nada:

1. **Líneas con identidad.** Cada línea final del historial lleva `id` estable, `start` (ms desde el inicio de la sesión) y `text`, y el historial expone `snapshot(): { lang, startedAt, lines[] }`. «Copiar todo», el guardado y un futuro «Pulir» consumen la misma forma. Una versión pulida puede referirse a las líneas por `id` y mostrarse al lado del original («Original | Pulida») sin perder la correspondencia de tiempos.
2. **Estado «Sesión terminada» como lugar de la acción.** El botón irá en la línea de resumen («Sesión terminada · N líneas · M min · [✨ Pulir]»). Hoy esa línea existe sin botón: no se pinta ningún control deshabilitado de una función que no existe.
3. **Un puerto nuevo en `tr-core`, el día que se haga.** Hay dos niveles posibles, en este orden:
   - **Pulir el texto** (`TranscriptPolisher: fn polish(lines, lang) -> Vec<PolishedLine>`): puntuación, párrafos, muletillas, errores evidentes. Solo necesita el texto, así que **no exige grabar audio** ni tocar la regla nº 1. Puede tener un adaptador local (un LLM pequeño en ONNX, como el resto de motores) y uno de nube opcional con aviso al usuario (regla nº 2).
   - **Re-transcribir desde el audio** (Whisper más grande u otro motor sobre el audio completo, sin el límite de las ventanas de 2 s). Exige **conservar el audio de la sesión**. Mantenerlo en RAM cuesta ~115 MB por hora en i16 a 16 kHz. Escribirlo a disco choca con la regla nº 1. **Decidido**: el cambio `grabar-audio-sesion` lo resuelve (FLAC 16 kHz mono, opcional, solo en Transcripción, ADR 0013), así que una re-transcripción futura leerá ese `.flac`, alineado con las horas del `.srt`.- *Por qué no ahora*: el modelo, el lugar donde corre (local o nube) y si se graba audio son decisiones de producto con impacto en privacidad. Las costuras 1 y 2 no cuestan casi nada; el puerto solo se define cuando haya un primer adaptador real.

### 8. Ajustes y atajo
`Settings.transcription = { from, source, fontSize, alwaysOnTop }` (fuente `system` | `app` | `microphone`, por defecto `system`; `fontSize` 14–32, por defecto 18; `alwaysOnTop` por defecto `false`) y `shortcuts.toggleTranscription = 'CommandOrControl+Shift+L'` (no choca con T/P/M). Valores por defecto al leer ajustes antiguos, sin subir `SETTINGS_VERSION` si el lector ya rellena campos que faltan (se verifica en la tarea). Se exportan, porque no tienen contenido; la fuente `app` se exporta sin `id`, como `audioSource`.

### 9. Permiso del micrófono
- macOS: antes de iniciar con el micrófono, main llama a `systemPreferences.askForMediaAccess('microphone')`. Si lo niegan, avisa sin llamar al motor. Se reescribe `NSMicrophoneUsageDescription` para mencionar la transcripción.
- Windows: `cpal` falla al abrir el dispositivo si la privacidad lo bloquea. El adaptador traduce el error a «permiso de micrófono denegado: revisa Configuración > Privacidad > Micrófono».
- Linux: sin modelo de permisos. Sin fuente de entrada → «no hay micrófono».

### 10. Modelos: ámbito de voz sin destinos
La ventana consulta `modelStatus(from, [], 'audio')`. Hay que confirmar con un test que `required_for_audio(from, [])` devuelve solo el modelo de voz. Si no, se ajusta en `tr-models`, sin cambiar la API.

## Risks / Trade-offs

- [El umbral del VAD (0,01) está pensado para audio de salida; un micrófono bajo o ruidoso puede quedar por debajo o activarlo siempre] → el medidor marca el umbral y `voiceThreshold` ya es configurable; se mide en la validación manual y, si hace falta, se propone un umbral por fuente en otro cambio.
- [Whisper con ruido de sala y reverberación transcribe peor que con loopback] → se documenta en límites conocidos; `whisper-base` sigue siendo el modelo.
- [El delta de `js-bridge` parte de la versión de «Comandos» de `audio-fuentes-y-controles`, aún sin archivar] → archivar `audio-fuentes-y-controles` (y `guardar-transcripcion`) antes de archivar este cambio; el delta ya incluye sus escenarios para no perderlos.
- [Detener la traducción al iniciar la transcripción puede sorprender] → aviso explícito; la acción es reversible con un clic.
- [Atribución de TCC en macOS: la captura corre en el utility process] → se pide el permiso desde main antes de iniciar; se valida en macOS con la lista manual.
- [2000 líneas en el DOM] → del orden de horas de habla y unos cientos de KB. Si el pintado se resiente, se virtualiza la lista sin cambiar la spec.

## Migration Plan

Sin migración de datos: los ajustes nuevos toman sus valores por defecto. Para quitar el módulo basta con retirar la entrada de bandeja, el atajo y la ventana; el núcleo solo gana una variante y un adaptador aislado.
