// Una sola sesión de audio o pantalla a la vez (design §4): la traducción y la transcripción comparten
// el motor, que mantiene una única captura y un único reconocimiento de voz.
//
// Quien va a arrancar reclama el motor (`claim`); si lo tenía el otro, se le pide que se detenga y
// se espera a que termine. Los eventos del motor solo los atiende el dueño actual (`accepts`), así
// los subtítulos de una sesión nunca se cuelan en la otra.

export type SessionOwner = 'translation' | 'transcription'

export class SessionArbiter {
  private current: SessionOwner | null = null
  /** Mientras el dueño anterior se detiene nadie atiende eventos: son restos de su sesión. */
  private switching = false
  private readonly yielders = new Map<SessionOwner, () => Promise<void>>()

  /** Cómo detener la sesión de `owner` cuando otro reclama el motor. */
  register(owner: SessionOwner, yieldSession: () => Promise<void>): void {
    this.yielders.set(owner, yieldSession)
  }

  get owner(): SessionOwner | null {
    return this.current
  }

  /**
   * Reclama el motor para `owner`. Si lo tenía el otro, lo detiene antes de volver y devuelve quién
   * era (para avisar al usuario); si estaba libre o ya era suyo, `null`.
   */
  async claim(owner: SessionOwner): Promise<SessionOwner | null> {
    const previous = this.current
    if (previous === null || previous === owner) {
      this.current = owner
      return null
    }
    this.current = null
    this.switching = true
    try {
      await this.yielders.get(previous)?.()
    } finally {
      this.switching = false
    }
    this.current = owner
    return previous
  }

  /** `owner` terminó su sesión: el motor queda libre. Sin efecto si ya no era el dueño. */
  release(owner: SessionOwner): void {
    if (this.current === owner) this.current = null
  }

  /**
   * ¿Debe `owner` atender los eventos del motor ahora? Con el motor libre solo la traducción los
   * recibe, como antes de existir el módulo (avisos de error fuera de sesión, por ejemplo).
   */
  accepts(owner: SessionOwner): boolean {
    if (this.switching) return false
    if (this.current === null) return owner === 'translation'
    return this.current === owner
  }
}
