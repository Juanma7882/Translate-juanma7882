# translation-overlay Specification

## Purpose
Mostrar el texto original y su traducción encima de la aplicación del usuario, sin tapar la región traducida ni interferir con el mouse o el teclado.

## Requirements

### Requirement: Original y traducción visibles
El overlay SHALL mostrar a la vez los subtítulos elegidos (uno o dos), cada uno en su propia línea: el texto original, si su subtítulo está activo, y la traducción de cada destino, y SHALL actualizarlas cuando llega un nuevo evento. Cada línea SHALL identificar su idioma, de forma accesible, y SHALL mostrar además una etiqueta corta del idioma cuando hay dos subtítulos. Si todavía no hay ninguna traducción (por ejemplo, en un subtítulo parcial), el overlay SHALL mostrar el texto original aunque su subtítulo esté desactivado.

#### Scenario: Nueva traducción
- **WHEN** llega un evento de traducción con original y una traducción
- **THEN** el overlay muestra el original y la traducción de ese evento

#### Scenario: Dos subtítulos
- **WHEN** llega un evento con original y traducción al español, con los dos subtítulos activos
- **THEN** el overlay muestra dos líneas, primero el original y después el español, cada una con su etiqueta de idioma

#### Scenario: Dos traducciones
- **WHEN** llega un evento con traducciones al español y al francés, con el original desactivado
- **THEN** el overlay muestra dos líneas, en el orden de los destinos, cada una con su etiqueta de idioma

#### Scenario: Solo el original
- **WHEN** llega un evento sin traducciones y el subtítulo original está activo
- **THEN** el overlay muestra únicamente el texto original

#### Scenario: Subtítulo original desactivado
- **WHEN** llega un evento con traducciones y el subtítulo original está desactivado
- **THEN** el overlay muestra solo las traducciones

#### Scenario: Parcial sin traducir
- **WHEN** llega un subtítulo parcial sin traducciones y el subtítulo original está desactivado
- **THEN** el overlay muestra el texto parcial como provisional hasta que llegue el final

#### Scenario: Sin texto
- **WHEN** pasa un tiempo configurable sin traducciones nuevas y no está activo el ajuste "Mantener la traducción mientras el texto no cambie" en modo texto
- **THEN** el overlay oculta el texto

#### Scenario: Sin texto con la traducción mantenida
- **WHEN** el ajuste "Mantener la traducción mientras el texto no cambie" está activo, el modo es texto y pasa el tiempo configurable sin traducciones nuevas
- **THEN** el overlay no oculta el texto mientras la región conserve el mismo texto

### Requirement: Transparente, encima y sin estorbar
El overlay SHALL ser transparente, permanecer encima de las demás ventanas, no aceptar foco y dejar pasar los clics y el teclado a la aplicación que tiene debajo.

#### Scenario: Clic sobre el overlay
- **WHEN** el usuario hace clic sobre la zona del overlay
- **THEN** el clic llega a la aplicación que está debajo

### Requirement: No leerse a sí mismo
El overlay SHALL ubicarse por defecto fuera de la región traducida y, donde el sistema lo permite, SHALL excluirse de las capturas de pantalla, para que el OCR no lea su propio texto.

#### Scenario: Posición por defecto
- **WHEN** se muestra el overlay por primera vez para una región
- **THEN** su ventana no se superpone con la región traducida

#### Scenario: Sistema sin exclusión de captura
- **WHEN** el sistema no permite excluir ventanas de la captura
- **THEN** el overlay mantiene su posición fuera de la región y la interfaz lo advierte si el usuario la superpone

### Requirement: Apariencia configurable
El usuario SHALL poder configurar posición, tamaño, opacidad y fuente del overlay, y los cambios SHALL verse sin reiniciar.

#### Scenario: Cambiar la opacidad
- **WHEN** el usuario cambia la opacidad en los ajustes
- **THEN** el overlay refleja el nuevo valor de inmediato

### Requirement: Subtítulos de audio
El overlay SHALL poder mostrar subtítulos de audio con el mismo estilo, diferenciando visualmente los parciales de los finales.

#### Scenario: Subtítulo parcial
- **WHEN** llega un subtítulo parcial
- **THEN** se muestra con estilo de provisional y lo reemplaza el final siguiente

### Requirement: Contenido solo en pantalla
El overlay MUST NOT guardar el texto mostrado en disco ni en registros.

#### Scenario: Sesión de uso
- **WHEN** el overlay muestra traducciones durante una sesión
- **THEN** no se escribe ningún texto mostrado a disco ni a registros

### Requirement: Indicador de modo
El overlay SHALL mostrar el modo activo (texto, audio o pausa) como una etiqueta discreta, visible mientras hay texto y durante unos segundos tras cada cambio de modo. Al cambiar de modo el texto anterior SHALL borrarse.

#### Scenario: Paso a audio
- **WHEN** el modo activo pasa de texto a audio
- **THEN** la etiqueta muestra "Audio" y el último texto traducido ya no se ve

#### Scenario: Sin contenido persistente
- **WHEN** cambia el modo
- **THEN** la etiqueta solo contiene el nombre del modo, nunca texto capturado

### Requirement: Colores del overlay
El overlay SHALL aplicar el color de texto y el de fondo configurados, y la configuración MUST garantizar un contraste de al menos 4,5:1 entre ambos.

#### Scenario: Colores personalizados
- **WHEN** el usuario elige texto amarillo sobre fondo negro
- **THEN** el overlay se muestra con esos colores

### Requirement: Límite de líneas
El overlay SHALL limitar la traducción visible al número de líneas configurado (1 a 6) y ajustar la altura de la ventana.

#### Scenario: Una sola línea
- **WHEN** el límite es 1 y la traducción ocupa tres líneas
- **THEN** se muestra una línea truncada con puntos suspensivos

### Requirement: Posición manual arrastrable
El overlay SHALL poder colocarse manualmente arrastrándolo en un modo de movimiento temporal, en el que SHALL mostrar una cruz que, mantenida pulsada, permite arrastrarlo; SHALL guardar la posición y volver a ser atravesable por el ratón y sin foco al terminar. La posición manual SHALL guardar qué borde de la caja es la referencia: el superior (el texto crece hacia abajo) o el inferior (crece hacia arriba); un recuadro elegido en la mitad inferior de la pantalla SHALL usar el inferior, y mover el overlay SHALL conservar la referencia. El alto del recuadro elegido SHALL guardarse tal como se dibujó, aunque sea menor que una línea, y SHALL usarse para marcarlo en el selector y en «Ver posición». La posición SHALL respetarse mientras quepa al menos una línea: si no caben todas las líneas configuradas, el overlay SHALL mostrar menos (sin bajar de una) en vez de moverse, y el ajuste guardado no se modifica. Al soltarlo, la posición guardada SHALL ser la que se muestra (entera en un monitor).

#### Scenario: Mover el overlay
- **WHEN** el usuario activa "Mover overlay", mantiene pulsada la cruz y arrastra
- **THEN** el overlay sigue al puntero, la posición se guarda como manual y el overlay vuelve a ignorar el ratón al terminar

#### Scenario: Justo debajo de una región baja
- **WHEN** la región está en la parte baja de la pantalla y el usuario suelta el overlay justo debajo de ella, donde no caben todas las líneas
- **THEN** el overlay se queda donde lo soltó, dentro de la pantalla, mostrando menos líneas, y no tapa la región

#### Scenario: Subtítulos al pie de la pantalla
- **WHEN** el usuario elige para los subtítulos un recuadro en la parte de abajo de la pantalla, aunque sea más bajo que una línea
- **THEN** el texto aparece pegado al borde inferior del recuadro, creciendo hacia arriba, y al volver a abrir el selector o «Ver posición» el recuadro se muestra en ese mismo sitio y con el alto que se dibujó

#### Scenario: Recuadro más bajo que una línea
- **WHEN** el usuario dibuja un recuadro de subtítulos más bajo que lo que ocupa una línea de texto
- **THEN** el recuadro se guarda con el alto dibujado y así se marca al mostrarlo; el texto ocupa solo lo que necesita desde el borde de referencia

#### Scenario: Mover subtítulos anclados abajo
- **WHEN** los subtítulos están anclados abajo y el usuario los mueve con la cruz
- **THEN** el texto sigue pegado abajo y se guarda el nuevo borde inferior

#### Scenario: Soltado entre dos monitores
- **WHEN** el usuario suelta el overlay a caballo entre dos monitores
- **THEN** el overlay queda entero en uno de ellos y la posición guardada coincide con la que se ve

### Requirement: Límite de líneas por subtítulo
El límite de líneas configurado SHALL aplicarse a cada subtítulo por separado, y la altura de la ventana SHALL ajustarse al total de líneas mostradas. Si con dos subtítulos el total de líneas no cabe en el alto disponible de la pantalla, el overlay SHALL reducir automáticamente las líneas de cada subtítulo, sin bajar de una, de modo que ambos subtítulos permanezcan visibles dentro de la pantalla; el ajuste guardado por el usuario no se modifica.

#### Scenario: Dos subtítulos con límite de una línea
- **WHEN** el límite es 1 y hay dos subtítulos con textos de tres líneas cada uno
- **THEN** cada subtítulo muestra una línea truncada con puntos suspensivos y la ventana ocupa la altura de los dos

#### Scenario: Dos subtítulos de dos líneas caben por defecto
- **WHEN** la fuente es de 28 píxeles, el límite es de 2 líneas y hay dos subtítulos de varias líneas en una pantalla de 1080 píxeles de alto
- **THEN** se ven las cuatro líneas completas, sin cortes, dentro de la pantalla

#### Scenario: No caben las líneas pedidas
- **WHEN** la fuente es de 96 píxeles, el límite es de 6 líneas, hay dos subtítulos largos y la pantalla es de 768 píxeles de alto
- **THEN** cada subtítulo muestra menos líneas (al menos una), ambos permanecen visibles dentro de la pantalla y el ajuste guardado sigue siendo 6
