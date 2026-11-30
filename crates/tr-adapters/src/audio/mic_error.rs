//! Errores del micrófono con un motivo que el usuario pueda resolver. Lógica pura, sin cfg de
//! plataforma, para poder probarla en cualquier sistema.

use tr_core::CoreError;

/// No hay ningún dispositivo de entrada.
pub fn no_microphone() -> CoreError {
    CoreError::Capture("there is no microphone (no default audio input device)".into())
}

/// Error al abrir el micrófono: distingue el permiso denegado por el sistema del resto.
pub fn microphone_open_error(detail: &str) -> CoreError {
    let lower = detail.to_lowercase();
    // WASAPI devuelve E_ACCESSDENIED (0x80070005) cuando la privacidad de Windows bloquea el
    // micrófono; CoreAudio y los demás backends lo describen como permiso denegado.
    let denied = [
        "denied",
        "0x80070005",
        "permission",
        "not authorized",
        "not permitted",
    ]
    .iter()
    .any(|needle| lower.contains(needle));
    if denied {
        CoreError::Capture(
            "microphone access was denied: allow this app to use the microphone in the system \
             privacy settings"
                .into(),
        )
    } else {
        CoreError::Capture(format!("could not open the microphone: {detail}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(error: CoreError) -> String {
        match error {
            CoreError::Capture(message) => message,
            other => panic!("error inesperado: {other:?}"),
        }
    }

    #[test]
    fn el_acceso_denegado_de_windows_pide_revisar_la_privacidad() {
        let text = message(microphone_open_error(
            "A backend-specific error has occurred: Access is denied. (0x80070005)",
        ));
        assert!(text.contains("denied") && text.contains("privacy settings"));
    }

    #[test]
    fn el_permiso_denegado_de_macos_tambien() {
        let text = message(microphone_open_error("The user has not authorized access"));
        assert!(text.contains("privacy settings"));
    }

    #[test]
    fn otro_fallo_conserva_el_detalle() {
        let text = message(microphone_open_error("device busy"));
        assert_eq!(text, "could not open the microphone: device busy");
    }

    #[test]
    fn sin_dispositivo_dice_que_no_hay_microfono() {
        assert!(message(no_microphone()).contains("there is no microphone"));
    }
}
