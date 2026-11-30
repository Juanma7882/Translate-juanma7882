# Spec Delta

## MODIFIED Requirements

### Requirement: Ventanas de producto
La aplicación SHALL ofrecer las ventanas de producto (selector de región, overlay, ajustes y transcripción), cada una aislada del sistema de archivos y de Node, comunicándose con el proceso principal solo mediante una interfaz mínima y tipada.

#### Scenario: Aislamiento de las ventanas
- **WHEN** se abre cualquier ventana de producto
- **THEN** su código de interfaz no tiene acceso directo a Node ni al sistema de archivos y solo usa la interfaz expuesta por el proceso principal

#### Scenario: Una sola ventana de transcripción
- **WHEN** se pide abrir la ventana de Transcripción estando ya abierta
- **THEN** pasa al frente la existente y no se crea otra
