# Validación manual en Windows — Transcripción en vivo

Cambio OpenSpec `transcripcion-en-vivo` (specs `live-transcription` y `microphone-capture`, ADR 0012).

Verificado con pruebas automáticas:

- Núcleo, motor y puente: micrófono sin destinos, rechazo en la escucha previa y enrutado sistema/micrófono.
- En WSLg: captura real de la fuente de entrada (`audio_mic_linux`) y Whisper real sin modelos de traducción (`real_audio`).
- `cargo check`/`clippy` del adaptador de micrófono para `x86_64-pc-windows-gnu`.
- En Windows: los smokes `windows` (aislamiento de la ventana) y `transcript` (flujo completo con motores de demostración), `shell` y `settings`.

Esta lista cubre lo que solo se ve con la aplicación de verdad: micrófono real, permisos de privacidad de Windows, bandeja y atajos reales, y calidad con voz real. Marca cada punto y anota el resultado.

## Preparación

1. Construir y arrancar la aplicación como en `windows-hito-2.md`, con el módulo nativo **recompilado** (`cd crates/tr-bindings && pnpm run build`): el `.node` anterior no conoce la fuente `microphone`.
2. Descargar el modelo de voz del idioma a probar (Ajustes > Idiomas, o `fetch -- <carpeta> en es audio`).
3. Tener un micrófono conectado (y, para 3.x, unos auriculares, para que el micrófono no recoja los altavoces).

## 1. Abrir el módulo

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 1.1 | Bandeja > «Transcripción…» | Se abre la ventana «Transcripción · Traductor» en reposo; no se enciende el indicador de micrófono de Windows |
| 1.2 | `Ctrl+Shift+L` con la ventana cerrada y con la ventana detrás de otra | Se abre, o pasa al frente; nunca hay dos |
| 1.3 | Ajustes > Inicio > «Abrir Transcripción» | Igual que 1.1 |
| 1.4 | Ajustes > Atajos: poner en «Abrir transcripción» el mismo atajo que «Elegir región» | Aviso de atajo repetido; la ventana sigue disponible desde la bandeja |
| 1.5 | Con un idioma sin modelo de voz | Aviso «Falta el modelo de voz de …», Iniciar deshabilitado; «Abrir Idiomas» abre Ajustes en la pestaña Idiomas |

## 2. Micrófono

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 2.1 | Fuente «Micrófono», Iniciar y hablar | Se enciende el indicador de micrófono de Windows; «● Micrófono en uso» en la ventana y en la bandeja; el texto aparece en gris mientras se habla y queda fijo con su hora al hacer una pausa |
| 2.2 | Medidor mientras se habla bajo y fuerte | La barra sigue la voz; si con la voz normal casi no se mueve, anotar el nivel (umbral del VAD, ADR 0012) |
| 2.3 | Pausar, hablar, Reanudar | Lo dicho en pausa no aparece; el indicador de Windows se apaga durante la pausa |
| 2.4 | Configuración > Privacidad > Micrófono: desactivar el acceso de las aplicaciones de escritorio e Iniciar | Error «Se denegó el acceso al micrófono…» con Reintentar; no queda ningún hilo ni indicador encendido |
| 2.5 | Desconectar el micrófono (USB) en plena sesión | Error con el motivo y Reintentar; el historial se conserva |
| 2.6 | Sin ningún micrófono conectado, Iniciar | «No hay ningún micrófono disponible» |

## 3. Sistema y aplicación

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 3.1 | Fuente «Todo el sistema» con un vídeo con voz | Se transcribe en el idioma original, sin traducción |
| 3.2 | Fuente: una aplicación que suena (Firefox, Zoom…) | Solo se transcribe esa aplicación |
| 3.3 | Fuente: una aplicación que se cerró, Iniciar | Aviso «… no está reproduciendo audio»; no inicia |

## 4. Una sesión a la vez

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 4.1 | Con una traducción en marcha, Iniciar en Transcripción | La traducción se detiene, el overlay se oculta y aparece «Se detuvo la traducción para transcribir» |
| 4.2 | Con una transcripción en marcha, bandeja > «Traducir la última región» | La transcripción termina («Sesión terminada»), su historial sigue visible, aviso «Se detuvo la transcripción para traducir» |
| 4.3 | Durante una transcripción, abrir Ajustes y cambiar el rendimiento | La transcripción no se corta |

## 5. Historial y lectura

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 5.1 | Subir con la rueda mientras llegan líneas | La vista no se mueve; aparece «↓ Ir al final»; `Fin` también lleva al final |
| 5.2 | Callarse 8 s y seguir hablando | La línea nueva empieza un párrafo |
| 5.3 | «Copiar todo» y pegar en el Bloc de notas | Las líneas finales con su hora, sin el parcial; el botón dice «Copiado ✓» |
| 5.4 | «Limpiar» | Pide «¿Borrar N líneas?»; Cancelar no borra; Borrar vacía sin detener |
| 5.5 | `A−`/`A+`, «Siempre visible»; cerrar y volver a abrir | La letra y «encima de todo» se recuerdan |
| 5.6 | Solo con teclado: Tab por los controles, `Espacio` para pausar | Foco visible en cada control; `Espacio` no se dispara con el foco en un selector |
| 5.7 | Con el Narrador activo | Anuncia las líneas finales, no los parciales |
| 5.8 | Tema oscuro de Windows | Colores legibles (mismos que Ajustes) |

## 6. Guardado y cierre

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 6.1 | Con «Guardar transcripción» activo: transcribir, pausar, reanudar, Detener | Un `.txt` (y `.srt`) con todas las líneas, sin traducciones; «Guardando la transcripción» visible durante la sesión |
| 6.2 | «Nueva sesión» | Archivos nuevos |
| 6.3 | Con el guardado apagado y líneas en el historial, cerrar la ventana | Pide confirmar («Cerrar descarta la transcripción») con «Copiar y cerrar»; Cancelar mantiene todo |
| 6.4 | Con el guardado activo, cerrar | Cierra sin preguntar |
| 6.5 | Salir de la aplicación con la ventana abierta y una sesión en marcha | Sale sin preguntar y sin dejar el micrófono encendido |

## Resultado

| Fecha | Versión | Equipo | Resultado | Notas |
|---|---|---|---|---|
| | | | | |
