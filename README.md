# translate

**Traductor de pantalla y audio, local y privado, para escritorio.**

Selecciona una región de la pantalla y `translate` la lee (OCR), la traduce y muestra el resultado sobre el original. Si en la región no hay texto, escucha el audio del sistema (voz a texto), lo traduce y lo muestra como subtítulos. Todo se ejecuta en tu equipo.

![Rust](https://img.shields.io/badge/Rust-1.95+-orange?logo=rust)
![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)
![Plataformas](https://img.shields.io/badge/plataformas-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
![Licencia](https://img.shields.io/badge/licencia-MIT-green)

## Índice

- [Características](#características)
- [Privacidad](#privacidad)
- [Motores](#motores)
- [Arquitectura](#arquitectura)
- [Instalación](#instalación)
- [Requisitos para desarrollar](#requisitos-para-desarrollar)
- [Puesta en marcha](#puesta-en-marcha)
- [Pruebas y calidad](#pruebas-y-calidad)
- [Empaquetado y releases](#empaquetado-y-releases)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Hoja de ruta](#hoja-de-ruta)
- [Contribuir](#contribuir)
- [Licencia](#licencia)

## Características

- **Texto en pantalla**: selector de región → captura → OCR → traducción → overlay sobre el original.
- **Audio del sistema**: captura del audio de salida → reconocimiento de voz (Whisper) → traducción → subtítulos.
- **Modo automático**: si la región no tiene texto, pasa solo a audio. También puedes forzar `text` o `audio` en Ajustes.
- **Transcripción en vivo (módulo aparte)**: ventana propia que pasa la voz a texto en el idioma original, sin traducir, desde el audio del sistema, una aplicación o el **micrófono**. Historial con hora, párrafos, copiar y limpiar; se abre desde la bandeja, Inicio o `Ctrl+Shift+L`. El micrófono solo se abre al pulsar Iniciar y se indica mientras está en uso. Una sesión a la vez: iniciar una transcripción detiene la traducción (y al revés).
- **Privacidad por diseño**: capturas, audio, texto y traducciones viven solo en RAM; nunca se escriben a disco ni a logs. A disco solo van los modelos y la configuración, y la transcripción únicamente si la activas tú.
- **Guardar transcripción (opcional, apagado por defecto)**: en Ajustes > General o desde la bandeja. Con una carpeta elegida, cada línea final (original y traducciones, de audio y de texto en pantalla) se añade en el momento a un `.txt` y, si quieres, a un `.srt` por sesión. Mientras guarda, el overlay y la bandeja lo indican. No se exporta con las preferencias.
- **Local por defecto**: sin red tras descargar los modelos. Los adaptadores de nube son opcionales y avisan al usuario.
- **Gestión de modelos**: descarga con reanudación, verificación SHA-256, inventario y borrado desde Ajustes.
- **Ajustes completos**: pares de idiomas, atajos, colores, líneas y modo mover del overlay, rendimiento.
- **Multiplataforma**: Windows, macOS (Intel y Apple Silicon) y Linux.

### Idiomas

| Función | Idiomas |
|---|---|
| OCR y voz a texto | en, es, fr, de, pt, it, ja, zh |
| Traducción | pares Opus-MT del manifiesto (`en↔es`, `en↔fr`, `en↔de`, `en↔it`, `es↔fr`, …) |

La lista vigente está en [crates/tr-models/models.json](crates/tr-models/models.json).

## Privacidad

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

## Motores

| Pieza | Elección |
|---|---|
| Runtime ML | ONNX Runtime vía `ort` |
| OCR | PaddleOCR PP-OCRv6 small (`oar-ocr`) |
| Traducción | Opus-MT (Marian) int8 con caché KV y *beam search* configurable |
| Voz a texto | Whisper base int8 (tiny como alternativa ligera) |
| Captura de pantalla | `xcap` |
| Captura de audio | WASAPI / CoreAudio / PulseAudio-PipeWire (salida, por aplicación y micrófono) |

Las decisiones y las alternativas descartadas están en los [ADR](docs/adr/).

## Arquitectura

```
┌──────────────────────── Electron (TypeScript) ────────────────────────┐
│  Selector · Overlay · Ajustes (Preact) · Bandeja · Atajos             │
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

- **Núcleo en Rust**: workspace con `tr-core`, `tr-adapters`, `tr-models`, `tr-engine` y `tr-bindings`. Hilos y canales, sin `tokio`.
- **Patrón adapter**: `tr-core` solo conoce traits; añadir un motor no modifica el núcleo.
- **UI nunca bloqueada**: el trabajo pesado corre en Rust, en un utility process de Electron (migrable a sidecar sin tocar el núcleo).
- **UI ligera**: electron-vite multipágina; selector y overlay en TS plano + CSS, Ajustes con Preact.

Detalle en [docs/adr/0002-architecture.md](docs/adr/0002-architecture.md).

## Instalación

Descarga el instalador de tu sistema desde la página de [Releases](../../releases):

| Sistema | Archivo | Cómo instalar |
|---|---|---|
| Windows (x64) | `Translate-<versión>-win-x64.exe` | Ejecutar el instalador |
| macOS (Apple Silicon) | `Translate-<versión>-mac-arm64.dmg` | Abrir el `.dmg` y arrastrar a Aplicaciones |
| macOS (Intel) | `Translate-<versión>-mac-x64.dmg` | Igual que arriba |
| Linux (x64) | `.AppImage` o `.deb` | `chmod +x Translate-*.AppImage && ./Translate-*.AppImage`, o `sudo apt install ./Translate-*.deb` |

Los modelos no vienen incluidos: se descargan la primera vez que los necesitas, desde Ajustes.

> **Aviso:** mientras las versiones no estén firmadas, Windows mostrará SmartScreen («Más información» → «Ejecutar de todas formas») y macOS bloqueará la primera apertura (clic derecho → «Abrir»). Ver [docs/release.md](docs/release.md).

## Requisitos para desarrollar

- Rust 1.95+ (`rust-version` del workspace) y toolchain C (`build-essential` en Linux).
- Node.js 22.12+.
- Linux: PulseAudio o PipeWire para el audio; `libgbm` para la captura.

## Puesta en marcha

```bash
# 1. Módulo nativo (napi-rs)
pnpm install --frozen-lockfile        # una vez, en la raíz (workspace)
cd crates/tr-bindings && pnpm run build

# 2. App
cd ../../app
pnpm run dev
```

Los modelos no vienen empaquetados: se descargan en el primer uso desde Ajustes. Para descargarlos a mano, por ejemplo para pruebas:

```bash
cargo run --release -p tr-models --example fetch -- ~/.cache/translate-test-models en es all
```

y se indican con `TR_MODELS_DIR=<carpeta>`.

## Pruebas y calidad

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

Mediciones de rendimiento y presupuestos: [docs/perf/hito-5.md](docs/perf/hito-5.md).

## Empaquetado y releases

`electron-builder` + GitHub Actions generan:

| Plataforma | Artefactos |
|---|---|
| win-x64 | instalador NSIS `.exe` |
| mac-arm64 / mac-x64 | `.dmg` y `.zip` |
| linux-x64 | `.AppImage` y `.deb` |

Un tag `vX.Y.Z` que coincida con `app/package.json` crea una release en borrador. Firma, notarización y pasos manuales en [docs/release.md](docs/release.md).

## Estructura del repositorio

```
crates/        núcleo Rust (core, adapters, models, engine, bindings)
app/           aplicación Electron + TypeScript
docs/adr/      decisiones de arquitectura
docs/perf/     mediciones de rendimiento
docs/validation/  listas de validación manual por hito (Windows/macOS)
openspec/      especificaciones y cambios (Spec-Driven Development)
scripts/       utilidades de CI, empaquetado y pruebas
```

## Hoja de ruta

| Hito | Contenido | Estado |
|---|---|---|
| 1 | Esqueleto: traits, fakes, pipeline, Electron mínimo + napi-rs | ✅ |
| 2 | Texto en pantalla | ✅ |
| 3 | Audio del sistema | ✅ |
| 4 | Fallback texto → audio | ✅ |
| 5 | Pulido: ajustes, modelos, caché, rendimiento | ✅ |
| 6 | Empaquetado y CI | ✅ |

## Contribuir

El proyecto sigue Spec-Driven Development con [OpenSpec](https://github.com/Fission-AI/OpenSpec): se acuerda por escrito qué se construye (`openspec/changes/`) antes de escribir código, un hito por vez y con tests antes de avanzar.

Reglas que no se negocian:

1. Todo en RAM: ningún contenido (captura, audio, texto, traducción) a disco ni a logs. Única excepción: la transcripción, solo si el usuario la activa (ADR 0011).
2. Local por defecto; la nube es opcional y con aviso.
3. `core` solo conoce traits; cada motor es un adaptador.
4. Lo pesado en Rust; la UI nunca se bloquea.
5. Verificar versión y mantenimiento de cada crate antes de añadirlo.

## Licencia

MIT, según `Cargo.toml`.
