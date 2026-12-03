# translate

**Traductor de pantalla y audio, local y privado, para escritorio.**

Selecciona una región de la pantalla y `translate` la lee (OCR), la traduce y muestra el resultado sobre el original. Si en la región no hay texto, escucha el audio del sistema (voz a texto), lo traduce y lo muestra como subtítulos. Todo se ejecuta en tu equipo.

![Rust](https://img.shields.io/badge/Rust-1.95+-orange?logo=rust)
![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)
![Plataformas](https://img.shields.io/badge/plataformas-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
![Licencia](https://img.shields.io/badge/licencia-MIT-green)

## Índice

- [Por qué existe](#por-qué-existe)
- [Características](#características)
- [Instalación](#instalación)
- [Cómo se usa](#cómo-se-usa)
- [Privacidad verificable](#privacidad-verificable)
- [Modelos y descargas](#modelos-y-descargas)
- [Huella de recursos](#huella-de-recursos)
- [Límites conocidos](#límites-conocidos)
- [Estado por plataforma](#estado-por-plataforma)
- [Cómo funciona](#cómo-funciona)
- [Desarrollar](#desarrollar)
- [Solución de problemas](#solución-de-problemas)
- [Hoja de ruta](#hoja-de-ruta)
- [Contribuir](#contribuir)
- [Agradecimientos](#agradecimientos)
- [Licencia](#licencia)

## Por qué existe

Mucho de lo que queremos entender en otro idioma no se puede copiar ni pegar: el texto de un juego, los subtítulos incrustados en un vídeo, una aplicación sin traducción o una llamada. Las herramientas que lo resuelven suelen enviar capturas de pantalla o audio a un servidor.

`translate` hace el mismo trabajo sin que nada salga del equipo. Los modelos se descargan una vez y después todo (OCR, voz a texto y traducción) corre en la CPU local. Una aplicación que lee tu pantalla y escucha tu audio tiene que poder demostrarlo, no solo prometerlo: por eso cada garantía de este README apunta al archivo que la implementa o a la medición que la respalda.

## Características

- **Texto en pantalla**: selector de región → captura → OCR → traducción → overlay sobre el original.
- **Audio del sistema o de una aplicación**: captura del audio de salida (todo el sistema o un programa concreto) → reconocimiento de voz (Whisper) → traducción → subtítulos.
- **Modo automático**: si la región no tiene texto, pasa solo a audio y vuelve al texto cuando reaparece. También puedes forzar «Solo texto» o «Solo audio».
- **Hasta dos idiomas de destino a la vez**, o ninguno, para ver solo el original.
- **Transcripción en vivo (módulo aparte)**: ventana propia que pasa la voz a texto en el idioma original, sin traducir, desde el audio del sistema, una aplicación o el **micrófono**. Historial con hora y párrafos, copiar y limpiar. El micrófono solo se abre al pulsar Iniciar y se indica mientras está en uso. Una sesión a la vez: iniciar una transcripción detiene la traducción, y al revés.
- **Guardar la transcripción (opcional, apagado por defecto)**: cada línea final, con original y traducciones, se añade a un `.txt` y, si quieres, a un `.srt` en la carpeta que elijas.
- **Gestión de modelos**: descarga con reanudación y verificación SHA-256, inventario y borrado desde Ajustes.
- **Ajustes completos**: pares de idiomas, atajos, colores, líneas y posición del overlay, umbral de voz y rendimiento.
- **Multiplataforma**: Windows, macOS (Intel y Apple Silicon) y Linux.

### Idiomas

| Función | Idiomas |
|---|---|
| OCR y voz a texto | en, es, fr, de, pt, it, ja, zh |
| Traducción | `de→en`, `en→de`, `en→es`, `en→fr`, `en→it`, `es→en`, `es→fr`, `fr→en`, `fr→es`, `it→en` |

La lista vigente está en [crates/tr-models/models.json](crates/tr-models/models.json). Los idiomas sin par de traducción (pt, ja, zh) sirven como origen para transcribir o para ver el texto original.

## Instalación

Descarga el instalador de tu sistema desde la página de [Releases](../../releases). Todavía no hay ninguna versión publicada; mientras tanto, se compila desde el código ([Desarrollar](#desarrollar)).

| Sistema | Archivo | Cómo instalar |
|---|---|---|
| Windows (x64) | `Translate-<versión>-win-x64.exe` | Ejecutar el instalador |
| macOS (Apple Silicon) | `Translate-<versión>-mac-arm64.dmg` | Abrir el `.dmg` y arrastrar a Aplicaciones |
| macOS (Intel) | `Translate-<versión>-mac-x64.dmg` | Igual que arriba |
| Linux (x64) | `.AppImage` o `.deb` | `chmod +x Translate-*.AppImage && ./Translate-*.AppImage`, o `sudo apt install ./Translate-*.deb` |

Los modelos no vienen incluidos: se descargan la primera vez que los necesitas, desde Ajustes ([Modelos y descargas](#modelos-y-descargas)).

> **Aviso:** mientras las versiones no estén firmadas, Windows mostrará SmartScreen («Más información» → «Ejecutar de todas formas») y macOS bloqueará la primera apertura (clic derecho → «Abrir»). Ver [docs/release.md](docs/release.md).

## Cómo se usa

1. **Elige el idioma** en la pestaña Idiomas y descarga sus modelos.
2. **Elige la región** de la pantalla con el texto (no hace falta en «Solo audio»).
3. **Pulsa Iniciar** en la pestaña Inicio o usa el atajo. La pestaña Inicio muestra el estado, el modo, la fuente de audio y el nivel del audio.

Con «Cambiar posición» eliges dónde aparecen los subtítulos dibujando un recuadro. Si está en la mitad de abajo de la pantalla, la traducción se apoya en su borde inferior y crece hacia arriba, como un subtítulo normal; «Ver posición» lo vuelve a marcar. Así se ve la traducción justo debajo del subtítulo original de un vídeo:

![Subtítulo original en inglés «What is this guy doing?» con su traducción «¿Qué está haciendo este tipo?» justo debajo](docs/images/ejemplo-subtitulos.png)

### Atajos

Valores por defecto ([app/src/shared/settings.ts](app/src/shared/settings.ts)). Se cambian en Ajustes > Atajos; si otra aplicación ya usa uno, la app lo avisa.

| Atajo | Acción |
|---|---|
| `Ctrl+Shift+T` (`Cmd+Shift+T` en macOS) | Elegir región |
| `Ctrl+Shift+P` | Pausar o reanudar |
| `Ctrl+Shift+M` | Cambiar de modo (automático, solo texto, solo audio) |
| `Ctrl+Shift+L` | Abrir la ventana de Transcripción |

### Qué pasa cuando…

| Situación | Qué hace la app |
|---|---|
| **La región tiene texto** | Lo lee, espera a que sea igual en dos capturas seguidas (para no traducir subtítulos a medias) y muestra la traducción encima. Si la pantalla no cambia, no vuelve a leerla. |
| **La región se queda sin texto** | En modo automático, tras 3 s sin texto (configurable), pasa a traducir el audio. Sigue vigilando la región y vuelve al texto en cuanto reaparece. En «Solo texto» nunca pasa a audio. |
| **Faltan modelos** | Iniciar no falla en silencio: explica qué falta y cuánto pesa, y lleva a la pestaña Idiomas para descargarlo. El botón Iniciar sigue disponible. |
| **No hay red** | Si los modelos necesarios ya están descargados, todo funciona igual. La red solo se usa para descargar modelos. |
| **Eliges una aplicación como fuente y se cierra** | La sesión queda «esperando a <programa>» y se reanuda cuando vuelve a sonar. |

Los contratos completos están en [openspec/specs/text-audio-fallback](openspec/specs/text-audio-fallback/spec.md) y [openspec/specs/model-management](openspec/specs/model-management/spec.md).

## Privacidad verificable

Lo que se captura, se reconoce y se traduce se queda en la memoria de tu equipo. Esto es lo que toca el disco y lo que no:

| Dato | Dónde vive |
|---|---|
| Capturas de pantalla y audio (sistema, aplicación o micrófono) | Solo en RAM, mientras se procesan. Nunca a disco ni a logs. |
| Texto reconocido y traducciones | Solo en RAM (overlay, subtítulos y el historial de la ventana de Transcripción, acotado a 2000 líneas). Nunca a logs. |
| Transcripción guardada | **Solo si la activas** (apagado por defecto), en la carpeta que eliges tú, como `.txt` y opcionalmente `.srt`. |
| Modelos | En la carpeta de modelos, descargados de su origen con verificación SHA-256. |
| Preferencias | En la carpeta de configuración de la aplicación. |

Detalles del guardado de la transcripción ([ADR 0011](docs/adr/0011-guardar-transcripcion.md)):

- Se activa en Ajustes > General o desde la bandeja, y solo con una carpeta válida elegida con el diálogo del sistema.
- Mientras guarda, el overlay y la bandeja lo indican. Se puede apagar en cualquier momento, también a mitad de sesión.
- Solo se escriben las líneas finales, nunca los parciales, y no se sobrescribe ningún archivo existente.
- Si la escritura falla (carpeta borrada, disco lleno), avisa sin mostrar el contenido y deja de guardar; la traducción sigue.
- Las preferencias de transcripción no se exportan ni se importan. «Restablecer» apaga el guardado.

Otras garantías:

- **Micrófono**: solo se abre al pulsar Iniciar en la ventana de Transcripción y se indica mientras está en uso. No hay escucha previa del micrófono.
- **Red**: solo para descargar modelos. Después funciona sin conexión; los adaptadores de nube son opcionales y avisan antes de usarse.

Cómo se comprueba en el código, para que no dependa de la buena voluntad:

- Lints del workspace en `deny` para `print_stdout`, `print_stderr` y `dbg_macro` ([Cargo.toml](Cargo.toml)).
- [clippy.toml](clippy.toml) prohíbe las APIs de escritura de archivos (`std::fs::write`, `File::create`, `OpenOptions::open`…) fuera de `tr-models`.
- El test [no_content_leaks](crates/tr-core/tests/no_content_leaks.rs) revisa el código de producción de todos los crates (salvo `tr-models`) y falla si aparece una API de escritura a disco o de impresión. Además ejecuta el pipeline con un texto testigo y comprueba que no crea archivos y que ni el `Debug` de los datos ni los errores muestran el contenido.
- En la app, [transcript-no-write.test.ts](app/src/main/transcript-no-write.test.ts) comprueba que con el guardado apagado no se crea ningún archivo y que solo `settings-store.ts`, `settings-ipc.ts` (exportar) y `transcript-writer.ts` escriben a disco.

Para comprobarlo tú: `cargo test -p tr-core --test no_content_leaks` y `cd app && pnpm test`.

## Modelos y descargas

Tamaños en MB (10⁶ bytes), sumando los archivos de cada modelo. Fuente: [crates/tr-models/models.json](crates/tr-models/models.json), que también guarda el SHA-256 de cada archivo y fija la revisión exacta de su origen.

| Modelo | Uso | Tamaño | Origen |
|---|---|---|---|
| `ocr-ppocrv6-small` | OCR, todos los idiomas | 31,1 MB | [GreatV/oar-ocr](https://github.com/GreatV/oar-ocr) (PP-OCRv6 de PaddleOCR) |
| `stt-whisper-base` | Voz a texto, todos los idiomas | 77,9 MB | [Xenova/whisper-base](https://huggingface.co/Xenova/whisper-base) |
| `stt-whisper-tiny` | Voz a texto ligera (alternativa, no se usa por defecto) | 41,9 MB | [Xenova/whisper-tiny](https://huggingface.co/Xenova/whisper-tiny) |
| `mt-opus-de-en` | Traducción alemán → inglés | 108,2 MB | [Xenova/opus-mt-de-en](https://huggingface.co/Xenova/opus-mt-de-en) |
| `mt-opus-en-de` | Traducción inglés → alemán | 108,2 MB | [Xenova/opus-mt-en-de](https://huggingface.co/Xenova/opus-mt-en-de) |
| `mt-opus-en-es` | Traducción inglés → español | 115,6 MB | [Xenova/opus-mt-en-es](https://huggingface.co/Xenova/opus-mt-en-es) |
| `mt-opus-en-fr` | Traducción inglés → francés | 109,7 MB | [Xenova/opus-mt-en-fr](https://huggingface.co/Xenova/opus-mt-en-fr) |
| `mt-opus-en-it` | Traducción inglés → italiano | 131,9 MB | [Xenova/opus-mt-en-it](https://huggingface.co/Xenova/opus-mt-en-it) |
| `mt-opus-es-en` | Traducción español → inglés | 115,7 MB | [Xenova/opus-mt-es-en](https://huggingface.co/Xenova/opus-mt-es-en) |
| `mt-opus-es-fr` | Traducción español → francés | 126,5 MB | [Xenova/opus-mt-es-fr](https://huggingface.co/Xenova/opus-mt-es-fr) |
| `mt-opus-fr-en` | Traducción francés → inglés | 109,7 MB | [Xenova/opus-mt-fr-en](https://huggingface.co/Xenova/opus-mt-fr-en) |
| `mt-opus-fr-es` | Traducción francés → español | 126,5 MB | [Xenova/opus-mt-fr-es](https://huggingface.co/Xenova/opus-mt-fr-es) |
| `mt-opus-it-en` | Traducción italiano → inglés | 132,3 MB | [Xenova/opus-mt-it-en](https://huggingface.co/Xenova/opus-mt-it-en) |

Cuánto se descarga según el uso, con el par por defecto inglés → español:

| Uso | Modelos | Descarga |
|---|---|---|
| Solo texto | OCR + par | 146,8 MB |
| Solo audio | Voz + par | 193,6 MB |
| Automático | OCR + voz + par | 224,7 MB |
| Transcribir (sin traducir) | Voz | 77,9 MB |

Cada par adicional suma su modelo de traducción. Cada descarga se verifica con SHA-256 antes de usarse, se puede cancelar y reanudar, y los modelos se pueden borrar desde Ajustes.

## Huella de recursos

Medido el 2026-10-28 en WSL2 Ubuntu 24.04, 12 núcleos lógicos, 16 GiB de RAM, solo CPU, con los modelos int8 por defecto. Cada cifra es la mediana de 3 ejecuciones. En otra máquina las cifras absolutas cambian; el método para repetirlas está en la fuente.

| Medida | Valor | Presupuesto |
|---|---|---|
| Texto: frame con texto → traducción en pantalla | ~400 ms | ≤ 600 ms |
| RAM pico, modo texto (OCR + traducción) | ~830 MiB | ≤ 1 GiB |
| RAM pico, voz + traducción | ~1360 MiB | ≤ 1,5 GiB |
| CPU en reposo (pantalla sin cambios) | ~1 % de un núcleo | ≤ 2 % |
| Disco, modo automático con un par | 224,7 MB de modelos | — |

Fuente, tabla completa y método: [docs/perf/hito-5.md](docs/perf/hito-5.md). Decisiones: [ADR 0006](docs/adr/0006-rendimiento.md).

## Límites conocidos

- **Solo CPU.** No usa GPU. Las cifras de [Huella de recursos](#huella-de-recursos) son con CPU, y la GPU queda como mejora futura solo si la CPU no alcanza el presupuesto ([ADR 0009](docs/adr/0009-subtitulos-multiples.md)).
- **Captura de pantalla lenta en Linux.** `xcap` tarda ~187 ms por captura en X11, sea la región grande o pequeña, porque reconecta con el servidor en cada llamada ([ADR 0006](docs/adr/0006-rendimiento.md), [docs/perf/hito-5.md](docs/perf/hito-5.md)).
- **Wayland.** Muchos compositores no permiten capturar la pantalla; hay que usar una sesión X11 ([xcap_screen.rs](crates/tr-adapters/src/screen/xcap_screen.rs)).
- **Letra pequeña.** La detección del OCR trabaja con la captura reducida a 960 px de lado como máximo; bajar ese valor acelera, pero puede perder letra pequeña ([ADR 0006](docs/adr/0006-rendimiento.md)). La calidad con fuentes decorativas o fondos ruidosos (juegos, series) no está medida ([ADR 0003](docs/adr/0003-ocr-translation-engines.md)).
- **Voz con música o varias voces.** Su calidad no está medida ([ADR 0004](docs/adr/0004-audio-stt.md)).
- **Audio de una sola aplicación.** Disponible en Windows 10 2004 o posterior ([ADR 0008](docs/adr/0008-audio-por-aplicacion.md)) y en Linux con PulseAudio o PipeWire. En macOS solo está «Todo el sistema». En modo automático, el paso de texto a audio usa todo el sistema aunque hayas elegido una aplicación ([lista de validación, punto 3.6](docs/validation/windows-audio-fuentes.md)).
- **macOS** necesita macOS 14.6 o posterior y el permiso de captura de audio del sistema para traducir audio ([cpal_loopback.rs](crates/tr-adapters/src/audio/cpal_loopback.rs)).

## Estado por plataforma

| Plataforma | CI ([ci.yml](.github/workflows/ci.yml)) | Probado con la app real |
|---|---|---|
| Linux x64 | Pasa: compilación, tests, pruebas de humo bajo Xvfb y el paquete | Motores, modelos y audio reales en WSL2 con Xvfb y WSLg ([docs/perf/hito-5.md](docs/perf/hito-5.md)) |
| Windows x64 | Configurado; hoy falla en el paso de Rust | Tests y pruebas de humo en Windows nativo ([docs/validation/windows-transcripcion.md](docs/validation/windows-transcripcion.md)); las listas manuales de [docs/validation/](docs/validation/) están pendientes de ejecutar |
| macOS | Configurado; el runner `macos-14` ya no está disponible | Sin probar en un Mac real ([docs/validation/macos-audio-fuentes.md](docs/validation/macos-audio-fuentes.md)) |

## Cómo funciona

### Flujo del pipeline

```
 Texto en pantalla                                   Audio
 ─────────────────                                   ─────
 captura de la región                                captura (sistema, aplicación o micrófono)
        │                                                   │  trozos de 100 ms, mono 16 kHz
 ¿igual que el frame anterior? ── sí ──► se omite           │
        │ no                                          detector de voz (umbral)
       OCR                                                  │
        │                                             voz a texto (Whisper)
 ¿igual en dos frames seguidos? ── no ──► espera            │
        │ sí                                                │
        └──────────────────────┬────────────────────────────┘
                               ▼
              traducción a 0, 1 o 2 destinos en paralelo
              (caché en memoria para texto repetido)
                               │
                               ▼
              evento: original + traducciones
                               │
                               ▼
              overlay / subtítulos / transcripción

 Modo automático: tras N s sin texto en la región pasa a audio y vuelve al texto cuando reaparece.
```

Contratos: [region-pipeline](openspec/specs/region-pipeline/spec.md), [audio-pipeline](openspec/specs/audio-pipeline/spec.md) y [text-audio-fallback](openspec/specs/text-audio-fallback/spec.md).

### Arquitectura

```
┌──────────────────────── Electron (TypeScript) ────────────────────────┐
│  Selector · Overlay · Ajustes (Preact) · Transcripción · Bandeja      │
│                         │  IPC                                        │
│              utility process  ──  napi-rs (tr-bindings)               │
└─────────────────────────┼─────────────────────────────────────────────┘
                          ▼
   tr-engine   pipeline, modos auto/text/audio, hilos y canales
      │
   tr-core     solo traits y tipos (sin motores)  ◄── fakes en tr-core::testing
      │
   tr-adapters OCR · traducción · STT · captura de pantalla y audio
   tr-models   manifiesto, descarga, inventario y borrado de modelos
```

- **Núcleo en Rust**, con hilos y canales, sin `tokio`.
- **Patrón adapter**: `tr-core` solo conoce traits; añadir un motor no modifica el núcleo.
- **UI nunca bloqueada**: el trabajo pesado corre en Rust, en un utility process de Electron (migrable a sidecar sin tocar el núcleo).
- **UI ligera**: electron-vite multipágina; selector y overlay en TS plano + CSS, Ajustes con Preact.

Detalle en [ADR 0002](docs/adr/0002-architecture.md); los motores elegidos y sus alternativas, en [ADR 0003](docs/adr/0003-ocr-translation-engines.md) y [ADR 0004](docs/adr/0004-audio-stt.md).

| Pieza | Elección |
|---|---|
| Runtime ML | ONNX Runtime vía `ort` |
| OCR | PaddleOCR PP-OCRv6 small (`oar-ocr`) |
| Traducción | Opus-MT (Marian) int8 con caché KV y *beam search* configurable |
| Voz a texto | Whisper base int8 (tiny como alternativa ligera) |
| Captura de pantalla | `xcap` |
| Captura de audio | WASAPI / CoreAudio / PulseAudio-PipeWire (salida, por aplicación y micrófono) |

### Mapa de crates

| Crate | Qué hace | Spec principal |
|---|---|---|
| [tr-core](crates/tr-core) | Traits (puertos), tipos, pipelines y fakes para tests; sin motores | [core-ports](openspec/specs/core-ports/spec.md) |
| [tr-adapters](crates/tr-adapters) | Un adaptador por motor: OCR, traducción, voz, captura de pantalla y de audio | [ocr-recognition](openspec/specs/ocr-recognition/spec.md), [text-translation](openspec/specs/text-translation/spec.md), [speech-recognition](openspec/specs/speech-recognition/spec.md), [screen-capture](openspec/specs/screen-capture/spec.md), [system-audio-capture](openspec/specs/system-audio-capture/spec.md) |
| [tr-models](crates/tr-models) | Manifiesto, descarga verificada, inventario y borrado de modelos; el único que escribe en disco | [model-management](openspec/specs/model-management/spec.md) |
| [tr-engine](crates/tr-engine) | Compone los adaptadores y ejecuta los modos texto, audio y automático | [engine-composition](openspec/specs/engine-composition/spec.md) |
| [tr-bindings](crates/tr-bindings) | Puente napi-rs hacia Node/Electron | [js-bridge](openspec/specs/js-bridge/spec.md) |
| [app](app) | Aplicación Electron: ventanas, bandeja, atajos y ajustes | [desktop-shell](openspec/specs/desktop-shell/spec.md), [settings-window](openspec/specs/settings-window/spec.md) |

## Desarrollar

### Requisitos

- Rust 1.95+ (`rust-version` del workspace) y toolchain C (`build-essential` en Linux).
- Node.js 22.12+ y pnpm.
- Linux: PulseAudio o PipeWire para el audio; `libgbm` para la captura de pantalla.

### Puesta en marcha

```bash
# 1. Módulo nativo (napi-rs)
pnpm install --frozen-lockfile        # una vez, en la raíz (workspace)
cd crates/tr-bindings && pnpm run build

# 2. App
cd ../../app
pnpm run dev
```

Para descargar los modelos a mano, por ejemplo para pruebas, e indicarlos con `TR_MODELS_DIR=<carpeta>`:

```bash
cargo run --release -p tr-models --example fetch -- ~/.cache/translate-test-models en es all
```

### Pruebas y calidad

```bash
# Rust: formato, lints y tests
cargo fmt --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace

# Módulo nativo y app
cd crates/tr-bindings && pnpm run build:debug && pnpm test
cd app && pnpm run typecheck && pnpm test

# Pruebas con motores y modelos reales
TR_MODELS_DIR=~/.cache/translate-test-models scripts/with-xvfb.sh \
  cargo test --release --workspace -- --include-ignored

# Prueba E2E: ventana → selector → OCR → traducción → overlay
cd app && TR_MODELS_DIR=~/.cache/translate-test-models pnpm run smoke:e2e
```

### Empaquetado y releases

`electron-builder` + GitHub Actions generan:

| Plataforma | Artefactos |
|---|---|
| win-x64 | instalador NSIS `.exe` |
| mac-arm64 / mac-x64 | `.dmg` y `.zip` |
| linux-x64 | `.AppImage` y `.deb` |

Un tag `vX.Y.Z` que coincida con `app/package.json` crea una release en borrador. Firma, notarización y pasos manuales en [docs/release.md](docs/release.md).

### Estructura del repositorio

```
crates/           núcleo Rust (core, adapters, models, engine, bindings)
app/              aplicación Electron + TypeScript
docs/adr/         decisiones de arquitectura
docs/perf/        mediciones de rendimiento
docs/validation/  listas de validación manual (Windows/macOS)
openspec/         especificaciones y cambios (Spec-Driven Development)
scripts/          utilidades de CI, empaquetado y pruebas
```

## Solución de problemas

| Problema | Causa | Solución |
|---|---|---|
| Linux: «could not capture the screen… use an X11 session» | Sesión Wayland: muchos compositores no permiten capturar la pantalla ([xcap_screen.rs](crates/tr-adapters/src/screen/xcap_screen.rs)) | Iniciar sesión en X11. En WSL, las pruebas usan Xvfb con `scripts/with-xvfb.sh` ([CONTRIBUTING.md](CONTRIBUTING.md)) |
| Linux: «PulseAudio/PipeWire is not available» | No hay servidor de sonido o no se encuentra su socket ([pulse.rs](crates/tr-adapters/src/audio/pulse.rs)) | Instalar y arrancar PulseAudio o PipeWire. En WSL, `PULSE_SERVER=unix:/mnt/wslg/PulseServer` ([CLAUDE.md](CLAUDE.md), sección Entorno) |
| Linux: falla el enlazado con `-lgbm` al compilar | `xcap` enlaza `libgbm` ([CLAUDE.md](CLAUDE.md), sección Entorno) | Instalar `libgbm-dev` (lo hace el paso «Dependencias del sistema» de [ci.yml](.github/workflows/ci.yml)) |
| Linux: Electron no arranca por `libnss3` o `libasound` | Faltan librerías de Electron ([CLAUDE.md](CLAUDE.md), sección Entorno) | `sudo apt install libnss3 libasound2t64` |
| macOS: no llega audio del sistema | Falta el permiso de captura de audio, o macOS anterior a 14.6 ([cpal_loopback.rs](crates/tr-adapters/src/audio/cpal_loopback.rs)) | Conceder el permiso en Privacidad y seguridad; actualizar macOS |
| La barra de nivel no pasa la marca del umbral | El audio llega demasiado bajo: lo que queda bajo el umbral se trata como silencio ([lista de validación, puntos 1.2 y 1.5](docs/validation/windows-audio-fuentes.md)) | Subir el volumen de la fuente, elegir la aplicación concreta en lugar de «Todo el sistema» o bajar el umbral de voz en Inicio |

## Hoja de ruta

| Hito | Contenido | Estado |
|---|---|---|
| 1 | Esqueleto: traits, fakes, pipeline, Electron mínimo + napi-rs | ✅ |
| 2 | Texto en pantalla | ✅ |
| 3 | Audio del sistema | ✅ |
| 4 | Fallback texto → audio | ✅ |
| 5 | Pulido: ajustes, modelos, caché, rendimiento | ✅ |
| 6 | Empaquetado y CI | ✅ |

Después de los hitos: audio por aplicación, transcripción en vivo y guardado de la transcripción. Los cambios en curso están en [openspec/changes/](openspec/changes/).

## Contribuir

El proyecto sigue Spec-Driven Development con [OpenSpec](https://github.com/Fission-AI/OpenSpec): se acuerda por escrito qué se construye (`openspec/changes/`) antes de escribir código, un cambio por vez y con tests antes de avanzar.

Reglas que no se negocian:

1. Todo en RAM: ningún contenido (captura, audio, texto, traducción) a disco ni a logs. Única excepción: la transcripción, solo si el usuario la activa ([ADR 0011](docs/adr/0011-guardar-transcripcion.md)).
2. Local por defecto; la nube es opcional y con aviso.
3. `tr-core` solo conoce traits; cada motor es un adaptador.
4. Lo pesado en Rust; la UI nunca se bloquea.
5. Verificar versión, mantenimiento y licencia de cada crate antes de añadirlo.

**¿Quieres añadir un idioma o un motor?** Un par de idiomas nuevo solo toca el manifiesto [crates/tr-models/models.json](crates/tr-models/models.json) (más un test); un motor nuevo es un adaptador en `tr-adapters` que se compone en `tr-engine`, sin tocar `tr-core`. Las recetas paso a paso, validadas contra el código, están en [CONTRIBUTING.md](CONTRIBUTING.md#receta-agregar-un-par-de-idiomas).

Flujo completo, comandos de verificación y convenciones en [CONTRIBUTING.md](CONTRIBUTING.md).

## Agradecimientos

`translate` se apoya en modelos y librerías abiertos. Licencias comprobadas en su origen el 2026-11-30:

| Proyecto | Uso | Licencia |
|---|---|---|
| [Opus-MT](https://huggingface.co/Helsinki-NLP) (Helsinki-NLP), convertido a ONNX por [Xenova](https://huggingface.co/Xenova) | Traducción | Apache-2.0; **`en-de` es CC-BY-4.0** ([Helsinki-NLP/opus-mt-en-de](https://huggingface.co/Helsinki-NLP/opus-mt-en-de)) |
| [Whisper](https://github.com/openai/whisper) (OpenAI), convertido por Xenova | Voz a texto | Código MIT; modelos `whisper-base`/`whisper-tiny` Apache-2.0 |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) PP-OCRv6 | OCR | Apache-2.0 |
| [oar-ocr](https://github.com/GreatV/oar-ocr) | OCR en Rust y modelos ONNX | Apache-2.0 |
| [ort](https://crates.io/crates/ort) | ONNX Runtime para Rust | MIT o Apache-2.0 |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Motor de inferencia | Sin verificar (el repositorio no respondió al comprobarlo) |
| [xcap](https://crates.io/crates/xcap) | Captura de pantalla | Apache-2.0 |
| [cpal](https://crates.io/crates/cpal) | Audio en Windows y macOS | Apache-2.0 |
| [wasapi](https://crates.io/crates/wasapi) | Audio por aplicación en Windows | MIT |
| [pulseaudio](https://crates.io/crates/pulseaudio) | Audio en Linux | MIT |
| [napi-rs](https://crates.io/crates/napi) | Puente Rust ↔ Node | MIT |

## Licencia

MIT. Ver [LICENSE](LICENSE). Los modelos que se descargan tienen sus propias licencias (ver [Agradecimientos](#agradecimientos)).
