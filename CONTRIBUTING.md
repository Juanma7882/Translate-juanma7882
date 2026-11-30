# Contribuir a translate

Gracias por el interés. Este documento explica cómo se trabaja en el proyecto, qué reglas no se negocian y cómo comprobar un cambio antes de proponerlo.

## Cómo se trabaja: Spec-Driven Development con OpenSpec

Antes de escribir código se acuerda por escrito qué se va a construir. Cada cambio vive en `openspec/changes/<nombre>/` con su propuesta, su diseño, las specs que modifica y una lista de tareas.

| Paso | Comando | Qué produce |
|---|---|---|
| Explorar | `/opsx:explore` | Preguntas y opciones, sin escribir nada todavía |
| Proponer | `/opsx:propose` | `proposal.md`, `design.md`, `tasks.md` y los deltas de `specs/` |
| Implementar | `/opsx:apply` | Código y tests, marcando las tareas a medida que se cumplen |
| Archivar | `/opsx:archive` | Los deltas se fusionan en `openspec/specs/` y el cambio pasa a `openspec/changes/archive/` |

Sin el asistente, lo mismo con la CLI: `openspec list`, `openspec status --change <nombre>`, `openspec validate <nombre> --strict` y `openspec archive <nombre>`.

Además:

- **Un hito o cambio por vez, con tests antes de avanzar.**
- Las decisiones con alternativas descartadas van en un ADR en [docs/adr/](docs/adr/).
- Lo que solo se puede comprobar con la app real (diálogos nativos, audio, bandeja) va en una lista de validación manual en [docs/validation/](docs/validation/).
- Una tarea que pide una prueba manual no se marca como hecha hasta haberla ejecutado.

## Reglas que no se negocian

1. **Todo en RAM.** Nunca se escriben a disco capturas, audio, texto ni traducciones; solo modelos y configuración. Única excepción: la transcripción, solo si el usuario activa «Guardar transcripción» y en la carpeta que eligió ([ADR 0011](docs/adr/0011-guardar-transcripcion.md)). Los puertos pasan buffers, no rutas.
2. **Local por defecto.** Los adaptadores de nube son opcionales y avisan al usuario.
3. **Patrón adapter.** `tr-core` solo conoce traits; cada motor es un adaptador. Agregar un motor no modifica `tr-core`.
4. **Lo pesado, en Rust.** La UI de Electron nunca se bloquea.
5. **Verificar cada crate antes de agregarlo:** versión, mantenimiento y licencia.
6. **Un hito por vez, con tests antes de avanzar.**

Convenciones que las hacen cumplir:

- Lints `print_stdout`, `print_stderr` y `dbg_macro` en `deny` ([Cargo.toml](Cargo.toml)) y `disallowed-methods` para la escritura de archivos ([clippy.toml](clippy.toml)).
- El test [no_content_leaks](crates/tr-core/tests/no_content_leaks.rs) falla si aparece una API de escritura o de impresión en el código de producción.
- `#![forbid(unsafe_code)]` en `tr-core` y `tr-engine`.
- Los preloads de Electron (sandbox) son un único archivo autocontenido: solo `import type` y `satisfies typeof Channel.x`.
- Los fakes viven en `tr-core::testing`; el motor con motores de demostración, en `tr-engine::fake`.

## Comprobar un cambio

```bash
# Rust: formato, lints y tests
cargo fmt --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace

# Módulo nativo y tests de Node
cd crates/tr-bindings && pnpm run build:debug && pnpm test

# App: tipos y tests unitarios
cd app && pnpm run typecheck && pnpm test

# Pruebas de humo (motores de demostración)
cd app && pnpm run build && TR_SMOKE=<1|windows|selector|flow|overlay|settings|shell> electron . --no-sandbox

# Con motores y modelos reales (captura sobre Xvfb en Linux)
TR_MODELS_DIR=~/.cache/translate-test-models scripts/with-xvfb.sh cargo test --release --workspace -- --include-ignored
```

Los modelos para las pruebas reales se descargan con:

```bash
cargo run --release -p tr-models --example fetch -- ~/.cache/translate-test-models en es all
```

## Receta: agregar un par de idiomas

Los pares, idiomas y modelos salen de un único manifiesto, [crates/tr-models/models.json](crates/tr-models/models.json), que se compila dentro del binario (`include_str!`). El motor y la interfaz leen de ahí qué idiomas hay. Por eso agregar un par no toca `tr-core` ni `tr-engine`.

Validado reproduciendo la entrada existente `mt-opus-en-es` desde su origen: los cinco archivos coinciden en tamaño y SHA-256.

1. **Buscar el modelo** `Xenova/opus-mt-<origen>-<destino>` en Hugging Face (la conversión a ONNX del `Helsinki-NLP/opus-mt-<origen>-<destino>` original) y **anotar el commit** de la revisión. Las URL fijan el commit, nunca `main`.
2. **Agregar el modelo** en `models`, con id `mt-opus-<origen>-<destino>` y estos cinco archivos:

   | `name` | Archivo en el repositorio del modelo |
   |---|---|
   | `encoder.onnx` | `onnx/encoder_model_quantized.onnx` |
   | `decoder.onnx` | `onnx/decoder_model_merged_quantized.onnx` |
   | `source.spm` | `source.spm` |
   | `vocab.json` | `vocab.json` |
   | `config.json` | `config.json` |

   Cada archivo lleva `url` (`https://huggingface.co/<repo>/resolve/<commit>/<archivo>`), `sha256` y `size`. Para los `.onnx` (LFS), la API `https://huggingface.co/api/models/<repo>/tree/<commit>/onnx` devuelve ambos datos. Los otros tres no están en LFS: hay que descargarlos y calcular el SHA-256.
3. **Registrar el par** en `translate`: `"<origen>-<destino>": "mt-opus-<origen>-<destino>"`.
4. **Si el idioma es nuevo**, agregarlo también en `ocr` y `stt`, apuntando a `ocr-ppocrv6-small` y `stt-whisper-base`, siempre que PP-OCRv6 y Whisper lo soporten. El nombre que ve el usuario sale de `Intl.DisplayNames`, así que la interfaz no necesita cambios.
5. **Comprobar la licencia** del modelo original y agregarla a «Agradecimientos» del README. No todos son Apache-2.0: `en-de` es CC-BY-4.0.
6. **Probar:** agregar una frase en `PHRASES` de [crates/tr-engine/tests/real_pairs.rs](crates/tr-engine/tests/real_pairs.rs), descargar con `cargo run --release -p tr-models --example fetch -- <carpeta> <origen> <destino>` y correr `TR_MODELS_DIR=<carpeta> cargo test --release -p tr-engine --test real_pairs -- --ignored`. Los tests de `tr-models` (`cargo test -p tr-models`) validan la forma del manifiesto.

## Receta: agregar un motor

Un motor nuevo (otro OCR, traductor, STT o captura) es un adaptador:

1. **Implementar el trait** de [crates/tr-core/src/ports.rs](crates/tr-core/src/ports.rs) que corresponda (`OcrEngine`, `Translator`, `SpeechToText`, `ScreenCapture`, `AudioCapture`) en `crates/tr-adapters`, detrás de una feature propia en su `Cargo.toml` (como `ocr-paddle` o `translate-opus`).
2. **Componerlo** en [crates/tr-engine/src/real.rs](crates/tr-engine/src/real.rs): cada pieza tiene una función (`ocr()`, `translator()`, `stt()`, `audio()`, `screen()`) con una versión por feature. `tr-core` no cambia.
3. **Si necesita modelos**, agregarlos al manifiesto como en la receta anterior.
4. **Probar** con un test `#[ignore]` real en `crates/tr-adapters/tests/` y comprobar que `no_content_leaks`, `clippy` y los lints siguen en verde.
5. **Registrar la decisión** en un ADR si hubo alternativas.

Antes de agregar la dependencia del motor, aplicar la regla 5: versión, mantenimiento y licencia.
