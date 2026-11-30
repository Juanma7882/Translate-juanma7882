# Spec Delta

## MODIFIED Requirements

### Requirement: Comandos
La API SHALL ofrecer `startRegionTranslation(rect, from, to)`, `startAudioSubtitles(from, to, source?)`, `listAudioSources()`, `startAudioMonitor(source?)`, `stopAudioMonitor()` y `stop()`, donde `to` es una lista de cero a dos idiomas de destino. `source` es "todo el sistema" (por defecto), el identificador de una aplicación obtenido de `listAudioSources()` o el micrófono predeterminado. `startAudioMonitor` abre la fuente solo para medir su nivel y devuelve `false`, sin abrir nada, si hay una sesión en marcha; con el micrófono como fuente falla sin abrirlo.

#### Scenario: Iniciar y detener
- **WHEN** JS invoca `startRegionTranslation` y luego `stop`
- **THEN** el motor arranca, emite eventos mientras corre y deja de emitirlos tras `stop`

#### Scenario: Argumentos inválidos
- **WHEN** JS invoca un comando con una región vacía o idiomas no soportados
- **THEN** el comando falla con un error descriptivo y no inicia el motor

#### Scenario: Lista de destinos inválida
- **WHEN** JS invoca un comando con más de dos destinos, un destino repetido o un destino igual al origen
- **THEN** el comando falla con un error de argumento inválido y no inicia el motor

#### Scenario: Sin destinos
- **WHEN** JS invoca un comando con una lista de destinos vacía
- **THEN** el motor arranca y emite eventos con el texto original y ninguna traducción

#### Scenario: Audio de una aplicación
- **WHEN** JS invoca `startAudioSubtitles` con el identificador de una aplicación
- **THEN** el motor captura solo esa aplicación

#### Scenario: Audio del micrófono
- **WHEN** JS invoca `startAudioSubtitles` con la fuente micrófono y sin destinos
- **THEN** el motor captura el micrófono predeterminado y emite subtítulos con el texto original y ninguna traducción

#### Scenario: Fuente inválida
- **WHEN** JS invoca `startAudioSubtitles` con una fuente que no existe
- **THEN** el comando falla con un error descriptivo y no inicia el motor

#### Scenario: Listar fuentes
- **WHEN** JS invoca `listAudioSources`
- **THEN** recibe las aplicaciones con audio activo (nombre e identificador) o la indicación de que la plataforma no lo permite

#### Scenario: Escucha previa
- **WHEN** JS invoca `startAudioMonitor` sin ninguna sesión en marcha
- **THEN** los suscriptores a `onAudioLevel` reciben los niveles de la fuente, sin modelos descargados y sin que se emita ningún subtítulo ni traducción, hasta que JS invoca `stopAudioMonitor`

#### Scenario: Sin escucha previa del micrófono
- **WHEN** JS invoca `startAudioMonitor` con la fuente micrófono
- **THEN** el comando falla con un error de argumento inválido y el micrófono no se abre

#### Scenario: La escucha cede ante una sesión
- **WHEN** JS invoca `startRegionTranslation` o `startAudioSubtitles` con la escucha activa
- **THEN** la escucha se detiene antes de que arranque la sesión, y `startAudioMonitor` devuelve `false` mientras la sesión siga en marcha

#### Scenario: La escucha sobrevive a configure
- **WHEN** JS invoca `configure` con la escucha activa y sin sesión
- **THEN** la escucha sigue midiendo la fuente
