# Tasks

## 1. Datos de partida (solo lectura)

- [x] 1.1 Leer `app/src/main/shortcuts.ts` y los valores por defecto de `settings-store.ts`; anotar atajos y modos reales. Verificación: lista de atajos con la línea de código de cada uno.
  - Los valores por defecto viven en `app/src/shared/settings.ts` (no en `settings-store.ts`): `selectRegion` L161, `togglePause` L162, `toggleMode` L163, `toggleTranscription` L164 (todos `CommandOrControl+Shift+…`); etiquetas en `shortcuts.ts` L14-19; modo por defecto `auto` (L136) y `fallbackSeconds: 3` (L137).
- [x] 1.2 Leer `crates/tr-models/models.json` y extraer id, tamaño total y origen de cada modelo. Verificación: tabla provisional cuyos totales coinciden con la suma de `size` por modelo.
  - 13 modelos; tamaños calculados como suma de `size` de sus archivos (MB = 10⁶ bytes), más el total por modo para `en→es`.
- [x] 1.3 Comprobar la licencia de cada modelo y librería principal (PP-OCRv6, Opus-MT, Whisper, `ort`, `oar-ocr`, `xcap`) en su origen. Verificación: licencia y URL anotadas para cada uno; si alguna no se puede confirmar, queda marcada «sin verificar».
  - Comprobado el 2026-11-30 en las APIs de Hugging Face, crates.io y GitHub. Las conversiones de Xenova de Opus-MT no declaran licencia: se tomó la de cada `Helsinki-NLP/opus-mt-<par>` (9 Apache-2.0, **`en-de` CC-BY-4.0**). ONNX Runtime queda «sin verificar» (el repositorio respondió 404).
- [x] 1.4 Leer cómo `tr-models` y `tr-engine` registran pares de idiomas y adaptadores. Verificación: pasos de la receta reproducibles sobre un par existente de `models.json`.
  - El manifiesto se embebe con `include_str!` y de él salen pares e idiomas (`ocr_languages`, `stt_languages`); los nombres de idioma vienen de `Intl.DisplayNames`. Reproducido `mt-opus-en-es` desde su revisión fijada: los `.onnx` coinciden en tamaño y SHA-256 con la API de árbol de Hugging Face, y `source.spm`, `vocab.json` y `config.json` (sin LFS) coinciden tras descargarlos y hashearlos. Motores: trait de `tr-core::ports` + feature en `tr-adapters` + función por pieza en `tr-engine/src/real.rs`.

## 2. Archivos nuevos

- [x] 2.1 Crear `LICENSE` (MIT, 2026, titular según `app/package.json`). Verificación: el archivo existe y su nombre de licencia coincide con `license` en `Cargo.toml`.
  - Titular «juan» (sin el correo, por ser un archivo público).
- [x] 2.2 Crear `CONTRIBUTING.md` con el flujo OpenSpec (explore, propose, apply, archive), las reglas no negociables y los comandos de verificación de `CLAUDE.md`. Verificación: cada comando citado existe en `CLAUDE.md` o `app/package.json`.
  - Incluye también las dos recetas (par de idiomas y motor), que el README enlaza.

## 3. Secciones de confianza en el README

- [x] 3.1 Añadir «Por qué existe» y «Límites conocidos». Verificación: cada límite cita un ADR o una medición de `docs/perf/hito-5.md`.
  - Dos límites citan código en lugar de un ADR, porque es donde está documentado: Wayland (`xcap_screen.rs`) y macOS 14.6 (`cpal_loopback.rs`).
- [x] 3.2 Añadir «Privacidad verificable» con los mecanismos y la ruta de cada uno (`clippy.toml`, lints del workspace, test `no_content_leaks`). Verificación: cada ruta enlazada existe y el test `no_content_leaks` aparece al buscarlo con `cargo test --workspace -- --list`.
  - `cargo test -p tr-core --test no_content_leaks -- --list` lista sus 6 tests.
- [x] 3.3 Añadir la tabla de modelos y descargas (tarea 1.2) con la fuente indicada. Verificación: los tamaños coinciden con `models.json`.
- [x] 3.4 Añadir «Huella de recursos» con resumen, fecha y hardware, y enlace a `docs/perf/hito-5.md`. Verificación: cada cifra aparece en ese documento.
  - Fecha: último cambio de `docs/perf/hito-5.md` (2026-10-28). Las cifras se redondean desde sus rangos (394-407 ms → ~400 ms; 0,9-1,0 % → ~1 %); el disco sale de la tabla de modelos.

## 4. Uso y diagramas

- [x] 4.1 Añadir «Cómo se usa» con los atajos de la tarea 1.1 y los escenarios «qué pasa cuando…» (con texto, sin texto, sin modelos, sin red). Verificación: cada escenario cubre un comportamiento de `openspec/specs/text-audio-fallback` o `model-management`.
  - Con texto: `region-pipeline` (estabilización, frames sin cambios). Sin texto: `text-audio-fallback`. Sin modelos: `session-controls` del cambio de audio y `model-management`. Sin red: `model-management` («Funcionamiento sin red»).
- [x] 4.2 Añadir el diagrama del flujo del pipeline en ASCII. Verificación: sus etapas coinciden con `openspec/specs/region-pipeline`.
  - Captura → omitir frame igual → OCR → estabilizar (dos frames) → traducir a 0-2 destinos en paralelo con caché → evento.
- [x] 4.3 Añadir el mapa de crates con una línea y un enlace a la spec de cada uno. Verificación: todos los enlaces resuelven a archivos existentes.

## 5. Contribuir, plataformas y ayuda

- [x] 5.1 Añadir la receta «Añadir un idioma o un motor» según la tarea 1.4, enlazada a `CONTRIBUTING.md`. Verificación: seguir los pasos sobre un par existente reproduce su entrada en `models.json`; si no coincide, ajustar o quitar la receta.
  - Resumen en el README; los pasos completos en `CONTRIBUTING.md` (verificación en la nota de 1.4).
- [x] 5.2 Añadir «Estado por plataforma» a partir de `docs/validation/` y del CI. Verificación: cada marca de «probado» apunta a un documento o job de CI.
  - Las listas manuales no tienen ejecuciones registradas, así que no se marcan como probadas. El CI de `main` está en rojo en Windows (paso de Rust) y en macOS (runner `macos-14` retirado), y se dice así.
- [x] 5.3 Añadir «Solución de problemas» (audio con PulseAudio/PipeWire, Wayland/WSLg, `libgbm`) tomando los datos de `CLAUDE.md` y los ADR. Verificación: cada problema cita su causa y solución en un archivo del repo.
- [x] 5.4 Añadir «Agradecimientos» con las licencias de la tarea 1.3 y actualizar el índice del README. Verificación: todo encabezado nuevo aparece en el índice con ancla válida.

## 6. Elementos que dependen de publicar

- [x] 6.1 Generar capturas o GIF de selector, overlay y subtítulos en `docs/media/` y referenciarlas. Verificación: las imágenes existen y se ven en la vista previa del README. Si no hay capturas, omitir la sección.
  - Sección omitida: no hay capturas. Hacerlas sobre el escritorio real del usuario puede exponer contenido privado; conviene que las haga el usuario con una escena preparada.
- [ ] 6.2 Añadir la insignia de CI y comprobar el enlace a Releases tras subir el repo y publicar `v0.1.0`. Verificación: la insignia muestra estado y el enlace abre la release.
  - Bloqueada (2026-11-30): el repo es público, pero no hay ninguna release y el CI de `main` falla en Windows y macOS. El README avisa de que aún no hay versión publicada.

## 7. Cierre

- [x] 7.1 Revisar el README completo (enlaces relativos, anclas del índice, tablas) y ejecutar `openspec validate readme-completo`. Verificación: sin enlaces rotos y validación sin errores.
  - Script de comprobación: 98 enlaces relativos de `README.md` y `CONTRIBUTING.md`, 0 rotos, todas las anclas válidas. El script detecta enlaces y anclas rotos a propósito. `openspec validate readme-completo`: válido.
- [x] 7.2 Commit de los cambios de documentación. Verificación: `git status` limpio salvo los archivos ajenos ya modificados.
