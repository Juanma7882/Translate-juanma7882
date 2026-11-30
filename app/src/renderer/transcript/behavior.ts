// Comportamiento de la ventana de Transcripción que no necesita DOM: teclado y autodesplazamiento.

/** Distancia al final (px) por debajo de la cual se sigue el texto nuevo automáticamente. */
export const FOLLOW_THRESHOLD_PX = 48

/** ¿Está la vista lo bastante cerca del final como para seguir bajando con cada línea nueva? */
export function nearBottom(scrollTop: number, clientHeight: number, scrollHeight: number): boolean {
  return scrollHeight - scrollTop - clientHeight < FOLLOW_THRESHOLD_PX
}

export type KeyCommand = 'primary' | 'end' | 'copy' | 'font-up' | 'font-down'

export interface KeyInput {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  /** Etiqueta del elemento con el foco (`SELECT`, `BUTTON`…). */
  targetTag: string
  /** Hay texto seleccionado en la ventana. */
  hasSelection: boolean
}

/** Qué hace una tecla en la ventana; `null` si no es un atajo propio (se deja al navegador). */
export function keyCommand(input: KeyInput): KeyCommand | null {
  const mod = input.ctrlKey || input.metaKey
  if (mod && input.shiftKey && !input.altKey && input.key.toLowerCase() === 'c') return 'copy'
  if (mod && !input.shiftKey && !input.altKey && (input.key === '=' || input.key === '+')) return 'font-up'
  if (mod && !input.shiftKey && !input.altKey && input.key === '-') return 'font-down'
  if (mod || input.altKey) return null
  // `Espacio` en un control lo activa a él (botón) o lo abre (selector): no se roba.
  const inControl = ['SELECT', 'BUTTON', 'INPUT', 'TEXTAREA'].includes(input.targetTag)
  if (input.key === ' ' && !inControl && !input.hasSelection) return 'primary'
  if (input.key === 'End' && !inControl) return 'end'
  return null
}

/** Codifica la fuente para un `<select>` y la vuelve a leer. */
export type SourceValue = 'system' | 'microphone' | `app:${string}`

export function sourceValue(source: { kind: 'system' } | { kind: 'microphone' } | { kind: 'app'; program: string }): SourceValue {
  return source.kind === 'app' ? `app:${source.program}` : source.kind
}

export function sourceFromValue(value: string): { kind: 'system' } | { kind: 'microphone' } | { kind: 'app'; program: string } {
  if (value === 'microphone') return { kind: 'microphone' }
  if (value.startsWith('app:') && value.length > 4) return { kind: 'app', program: value.slice(4) }
  return { kind: 'system' }
}
