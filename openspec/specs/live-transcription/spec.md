# live-transcription Specification

## Purpose
Transcribir voz a texto en tiempo real, en el idioma original y sin traducir, en una ventana propia que conserva el historial de la sesión mientras ocurre, desde el audio del sistema, de una aplicación o del micrófono.

## Requirements

### Requirement: Sesión de transcripción sin traducción
La aplicación SHALL ofrecer una sesión de transcripción que reconoce la voz de la fuente elegida en el idioma elegido y produce solo el texto original, sin ninguna traducción, aunque haya idiomas de destino configurados para la traducción.

#### Scenario: Transcribir con destinos configurados
- **WHEN** el usuario tiene `es → en` configurado para traducir e inicia una transcripción en español
- **THEN** la ventana de Transcripción muestra el texto en español y no se ejecuta ninguna traducción

#### Scenario: Idioma de la transcripción
- **WHEN** el usuario elige un idioma en la ventana de Transcripción
- **THEN** la sesión reconoce la voz en ese idioma y la elección se recuerda para la próxima vez, sin cambiar el idioma de la traducción

### Requirement: Fuente de la transcripción
La ventana de Transcripción SHALL permitir elegir como fuente todo el sistema, una aplicación con audio o el micrófono predeterminado, y SHALL recordar la elección. Si la fuente elegida no está disponible al iniciar, SHALL avisar con el motivo y no iniciar.

#### Scenario: Elegir el micrófono
- **WHEN** el usuario elige «Micrófono» e inicia
- **THEN** se transcribe lo que capta el micrófono predeterminado

#### Scenario: Aplicación que ya no suena
- **WHEN** la fuente es una aplicación que dejó de reproducir audio y el usuario pulsa Iniciar
- **THEN** la ventana avisa que la aplicación no está disponible y la sesión no inicia

### Requirement: Ventana con historial
La ventana de Transcripción SHALL mostrar las líneas finales en orden, cada una con su hora relativa al inicio de la sesión, y el parcial en curso al final, diferenciado visualmente; el parcial SHALL reemplazarse al llegar el siguiente parcial o su final. SHALL desplazarse sola hasta la última línea salvo que el usuario haya desplazado hacia arriba, en cuyo caso SHALL ofrecer volver al final.

#### Scenario: Parcial y final
- **WHEN** llegan dos parciales y luego el final de una misma frase
- **THEN** al final solo queda una línea fija con el texto final y ningún parcial

#### Scenario: El usuario lee más arriba
- **WHEN** el usuario desplazó hacia arriba y llega una línea nueva
- **THEN** la vista no se mueve y aparece la opción «Ir al final», que al pulsarla lleva a la última línea y reanuda el desplazamiento automático

### Requirement: Controles de la sesión
La ventana SHALL ofrecer Iniciar, Pausar/Reanudar y Detener, con el estado visible (en reposo, transcribiendo, en pausa, error), y un medidor del nivel de audio mientras la sesión transcribe. Pausar SHALL dejar de capturar sin borrar el historial; Reanudar SHALL continuar en el mismo historial y en los mismos archivos de guardado.

#### Scenario: Pausar y reanudar
- **WHEN** el usuario pausa, habla y luego reanuda
- **THEN** lo dicho durante la pausa no aparece, el historial previo sigue y las líneas nuevas se añaden debajo

#### Scenario: Detener
- **WHEN** el usuario pulsa Detener
- **THEN** la captura se cierra, el historial sigue visible y un nuevo Iniciar empieza una sesión nueva

### Requirement: Una sesión a la vez
La aplicación SHALL tener como máximo una sesión de audio o pantalla en marcha. Iniciar una transcripción con una traducción en marcha SHALL detener la traducción, e iniciar una traducción con una transcripción en marcha SHALL detener la transcripción; en ambos casos SHALL avisarse al usuario.

#### Scenario: Transcribir durante una traducción
- **WHEN** hay una traducción de región en marcha y el usuario inicia una transcripción
- **THEN** la traducción se detiene, el overlay se oculta, la transcripción arranca y se muestra un aviso

#### Scenario: Traducir durante una transcripción
- **WHEN** hay una transcripción en marcha y el usuario inicia una traducción desde la bandeja o el atajo
- **THEN** la transcripción se detiene conservando su historial en la ventana y se muestra un aviso

### Requirement: Acceso al módulo
La ventana de Transcripción SHALL poder abrirse desde la bandeja, desde la pestaña Inicio y con un atajo global configurable en Ajustes. Abrirla SHALL NOT iniciar ninguna captura por sí solo.

#### Scenario: Abrir con el atajo
- **WHEN** el usuario pulsa el atajo de Transcripción
- **THEN** la ventana se abre (o pasa al frente si ya estaba abierta) en reposo

#### Scenario: Atajo en conflicto
- **WHEN** el atajo de Transcripción coincide con otro atajo de la aplicación o el sistema no lo admite
- **THEN** se avisa como con los demás atajos y la ventana sigue disponible desde la bandeja

### Requirement: Historial solo en memoria y acotado
El historial MUST vivir solo en memoria y MUST NOT escribirse a disco ni a registros, salvo por el guardado de transcripción activado por el usuario. SHALL conservar como máximo un número fijo de líneas finales; al superarlo SHALL descartar las más antiguas e indicarlo en la ventana. Cerrar la ventana SHALL detener la sesión y descartar el historial.

#### Scenario: Tope de líneas
- **WHEN** la sesión supera el máximo de líneas
- **THEN** las más antiguas desaparecen de la ventana y se indica que se descartaron líneas anteriores

#### Scenario: Cerrar la ventana
- **WHEN** el usuario cierra la ventana con una sesión en marcha
- **THEN** la captura se detiene y al volver a abrirla el historial está vacío

#### Scenario: Cerrar con historial sin guardar
- **WHEN** el usuario cierra la ventana con líneas en el historial y el guardado desactivado
- **THEN** se le pide confirmar que se descartará la transcripción, con la opción de copiarla antes; si cancela, la ventana sigue abierta con el historial intacto

#### Scenario: Sin guardado
- **WHEN** «Guardar transcripción» está desactivado y se transcribe una sesión
- **THEN** no se crea ni modifica ningún archivo con contenido

### Requirement: Copiar y limpiar
La ventana SHALL ofrecer «Copiar todo», que copia al portapapeles las líneas finales visibles en orden (sin el parcial), y «Limpiar», que vacía el historial sin detener la sesión.

#### Scenario: Copiar todo
- **WHEN** el usuario pulsa «Copiar todo» con tres líneas finales y un parcial
- **THEN** el portapapeles contiene las tres líneas en orden y no el parcial

#### Scenario: Limpiar con la sesión en marcha
- **WHEN** el usuario pulsa «Limpiar» y confirma mientras transcribe
- **THEN** el historial queda vacío y las líneas siguientes se siguen mostrando

#### Scenario: Confirmar antes de limpiar
- **WHEN** el usuario pulsa «Limpiar» con líneas en el historial
- **THEN** se pide confirmación indicando cuántas líneas se borrarán, y cancelar no borra nada

### Requirement: Estados visibles de la ventana
La ventana SHALL mostrar en todo momento en qué estado está y qué puede hacer el usuario:
- Sin modelo: aviso con enlace a Idiomas e Iniciar deshabilitado.
- En reposo sin historial: una indicación de elegir fuente e idioma y pulsar Iniciar.
- Transcribiendo: indicador activo, duración de la sesión y, con el micrófono, «Micrófono en uso».
- En pausa: aviso de que lo que se diga no se transcribe.
- Error: el motivo y una acción para reintentar.
- Sesión terminada: un resumen con el número de líneas y la duración.

Mientras hay una sesión transcribiendo o en pausa, la fuente y el idioma SHALL estar bloqueados.

#### Scenario: Bloqueo de fuente e idioma
- **WHEN** hay una sesión transcribiendo o en pausa
- **THEN** los selectores de fuente e idioma están deshabilitados y vuelven a habilitarse al detener

#### Scenario: Error de captura
- **WHEN** la captura falla durante la sesión (p. ej. se desconecta el micrófono)
- **THEN** la ventana muestra el motivo y un botón Reintentar, y el historial previo se conserva

#### Scenario: Sesión terminada
- **WHEN** el usuario detiene una sesión con 12 líneas que duró 3 minutos
- **THEN** la ventana muestra «Sesión terminada · 12 líneas · 3 min» sobre el historial

### Requirement: Lectura cómoda
La ventana SHALL permitir agrandar y reducir el tamaño de letra del historial y mantener la ventana siempre visible encima de las demás; ambas preferencias SHALL recordarse. Un silencio de 5 segundos o más entre dos líneas finales SHALL mostrarse como una separación de párrafo. El texto del historial SHALL poder seleccionarse y copiarse con el ratón.

#### Scenario: Tamaño de letra
- **WHEN** el usuario agranda la letra y vuelve a abrir la ventana otro día
- **THEN** el historial se muestra con el tamaño elegido

#### Scenario: Pausa larga en el habla
- **WHEN** entre dos líneas finales pasan 8 segundos sin habla
- **THEN** la segunda empieza un párrafo nuevo

### Requirement: Teclado y accesibilidad
Todos los controles SHALL poder usarse con el teclado, con foco visible y etiquetas de texto (no solo iconos). Dentro de la ventana, `Espacio` SHALL iniciar, pausar o reanudar (salvo con el foco en un selector), `Fin` SHALL ir al final y `Ctrl/Cmd+Shift+C` SHALL copiar todo. Los lectores de pantalla SHALL anunciar solo las líneas finales nuevas, no los parciales. Los colores SHALL cumplir contraste WCAG AA en tema claro y oscuro.

#### Scenario: Pausar con el teclado
- **WHEN** la ventana tiene el foco fuera de un selector, hay una sesión transcribiendo y el usuario pulsa `Espacio`
- **THEN** la sesión pasa a pausa

#### Scenario: Lector de pantalla
- **WHEN** llegan tres parciales y un final con un lector de pantalla activo
- **THEN** solo se anuncia el texto final

### Requirement: Guardado de la transcripción
Con «Guardar transcripción» activo, cada línea final de la sesión de transcripción SHALL escribirse en el momento en los archivos de la sesión con las mismas reglas que los subtítulos (formatos, indicador, errores y privacidad), sin traducciones. Pausar y reanudar SHALL seguir en los mismos archivos; una sesión nueva SHALL usar archivos nuevos.

#### Scenario: Guardar mientras se transcribe
- **WHEN** el guardado está activo y la transcripción produce una línea final
- **THEN** la línea se añade al `.txt` (y al `.srt` si está activado) con su hora relativa y sin traducciones

### Requirement: Modelos necesarios
La transcripción SHALL requerir solo el modelo de reconocimiento de voz del idioma elegido. Si falta, la ventana SHALL deshabilitar Iniciar, explicar qué falta y llevar a la pestaña Idiomas de Ajustes.

#### Scenario: Falta el modelo de voz
- **WHEN** el modelo de voz no está descargado y el usuario abre la ventana
- **THEN** Iniciar está deshabilitado con una explicación y un enlace que abre Ajustes en Idiomas

#### Scenario: Sin modelos de traducción
- **WHEN** solo está descargado el modelo de voz
- **THEN** la transcripción se puede iniciar
