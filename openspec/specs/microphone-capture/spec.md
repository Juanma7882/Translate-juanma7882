# microphone-capture Specification

## Purpose
Capturar en memoria el audio del micrófono predeterminado del sistema, en el mismo formato que el audio del sistema, para poder transcribir lo que se dice en la sala o se dicta.

## Requirements

### Requirement: Captura del micrófono predeterminado
El sistema SHALL capturar el dispositivo de entrada predeterminado y entregarlo como trozos mono f32 a 16 kHz de 100 ms con instantes de inicio consecutivos, mezclando a mono y remuestreando con el mismo filtro antialias que la captura del sistema.

#### Scenario: Alguien habla al micrófono
- **WHEN** la captura del micrófono está activa y alguien habla
- **THEN** el callback recibe trozos con esa voz

#### Scenario: Micrófono a 44,1 kHz estéreo
- **WHEN** el dispositivo de entrada entrega 44,1 kHz estéreo
- **THEN** los trozos salen a 16 kHz mono y un tono de 1 kHz conserva su frecuencia y nivel

### Requirement: Errores accionables
Si no hay dispositivo de entrada o el sistema niega el acceso, el arranque SHALL fallar con un error de captura que diga cuál de los dos casos ocurre y qué puede hacer el usuario, sin dejar hilos abiertos.

#### Scenario: Sin micrófono
- **WHEN** no hay ningún dispositivo de entrada
- **THEN** el arranque falla con un error que dice que no hay micrófono

#### Scenario: Permiso denegado
- **WHEN** el sistema operativo niega a la aplicación el acceso al micrófono
- **THEN** el arranque falla con un error que indica revisar el permiso de micrófono en la configuración de privacidad del sistema

### Requirement: Detención y reinicio
Detener la captura del micrófono SHALL liberar el dispositivo, esperar al hilo de captura y ser idempotente; tras detenerla no se entregan trozos y puede reiniciarse.

#### Scenario: Detener y volver a arrancar
- **WHEN** se detiene la captura del micrófono y se arranca de nuevo
- **THEN** vuelve a entregar trozos y el sistema deja de mostrar el micrófono en uso entre medias

### Requirement: Sin escucha previa del micrófono
El micrófono MUST abrirse solo cuando el usuario inicia una sesión con esa fuente; la medición de nivel previa a iniciar MUST NOT abrir el micrófono. Mientras está abierto, la ventana de Transcripción y la bandeja SHALL indicarlo.

#### Scenario: Ventana abierta en reposo
- **WHEN** la fuente elegida es el micrófono y la ventana de Transcripción está abierta sin sesión
- **THEN** el micrófono no está abierto y el medidor no muestra nivel

#### Scenario: Indicador
- **WHEN** hay una sesión con el micrófono en marcha
- **THEN** la ventana y la bandeja muestran que el micrófono está en uso

### Requirement: Micrófono solo en memoria
El audio del micrófono MUST NOT escribirse a disco ni a registros.

#### Scenario: Análisis de escritura e impresión
- **WHEN** se ejecutan los análisis de APIs de escritura y de impresión y el test de fugas de contenido
- **THEN** el adaptador del micrófono no las usa
