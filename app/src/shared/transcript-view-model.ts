// Qué muestra la ventana de Transcripción en cada estado: función pura `(estado, historial) → vista`.
// El renderer solo pinta lo que devuelve; así cada fila de la tabla de estados (design §11) se prueba sin DOM.

import { clock } from './transcript-history.ts'

export type TranscriptionPhase = 'idle' | 'starting' | 'running' | 'paused' | 'error' | 'ended'

/** Estado del módulo que main envía a la ventana. Solo metadatos: nunca texto transcrito. */
export interface TranscriptionState {
  phase: TranscriptionPhase
  /** Instante (ms de época) en que empezó la sesión; `null` sin sesión. */
  startedAt: number | null
  /** Instante en que terminó (fase `ended`). */
  endedAt: number | null
  /** El micrófono está abierto ahora (sesión transcribiendo con fuente micrófono). */
  microphone: boolean
  /** Motivo del error (fase `error`). */
  error: string | null
  /** Estado del modelo de voz del idioma elegido: `null` mientras se consulta. */
  modelReady: boolean | null
}

export const IDLE_TRANSCRIPTION: TranscriptionState = {
  phase: 'idle',
  startedAt: null,
  endedAt: null,
  microphone: false,
  error: null,
  modelReady: null,
}

export type PrimaryAction = 'start' | 'pause' | 'resume' | 'retry'

export interface Banner {
  kind: 'models' | 'paused' | 'error'
  text: string
  /** Acción del botón del aviso, si tiene. */
  action: { label: string; command: 'openLanguages' | 'retry' } | null
}

export interface TranscriptionView {
  /** Texto de la línea de estado. */
  status: string
  /** Indicador activo (transcribiendo). */
  live: boolean
  micInUse: boolean
  banner: Banner | null
  primary: { label: string; action: PrimaryAction; enabled: boolean }
  showStop: boolean
  /** Fuente e idioma no se pueden cambiar con una sesión transcribiendo o en pausa. */
  pickersLocked: boolean
  /** Resumen de la sesión terminada. */
  summary: string | null
  /** Indicación inicial del historial vacío. */
  emptyHint: string | null
}

export interface ViewInput {
  state: TranscriptionState
  /** Líneas finales en el historial. */
  lines: number
  /** Nombre del idioma elegido, para el aviso de modelo («Español»). */
  langName: string
  /** Ahora, en ms de época (inyectado para probar). */
  now: number
}

/** Duración legible para el resumen: segundos bajo un minuto, minutos redondeados por encima. */
export function duration(ms: number): string {
  if (ms < 60_000) return `${Math.max(0, Math.round(ms / 1000))} s`
  return `${Math.round(ms / 60_000)} min`
}

export function transcriptionView({ state, lines, langName, now }: ViewInput): TranscriptionView {
  const elapsed = state.startedAt === null ? 0 : (state.endedAt ?? now) - state.startedAt
  const inSession = state.phase === 'starting' || state.phase === 'running' || state.phase === 'paused'
  const missingModel = state.modelReady === false

  let banner: Banner | null = null
  if (missingModel && !inSession) {
    banner = {
      kind: 'models',
      text: `Falta el modelo de voz de ${langName}`,
      action: { label: 'Abrir Idiomas', command: 'openLanguages' },
    }
  } else if (state.phase === 'error') {
    banner = { kind: 'error', text: state.error ?? 'No se pudo transcribir', action: { label: 'Reintentar', command: 'retry' } }
  } else if (state.phase === 'paused') {
    banner = { kind: 'paused', text: 'En pausa: lo que se diga ahora no se transcribe', action: null }
  }

  const primary = ((): TranscriptionView['primary'] => {
    switch (state.phase) {
      case 'running':
        return { label: 'Pausar', action: 'pause', enabled: true }
      case 'starting':
        return { label: 'Pausar', action: 'pause', enabled: false }
      case 'paused':
        return { label: 'Reanudar', action: 'resume', enabled: true }
      case 'error':
        return { label: 'Reintentar', action: 'retry', enabled: !missingModel }
      case 'ended':
        return { label: 'Nueva sesión', action: 'start', enabled: !missingModel }
      case 'idle':
        return { label: 'Iniciar', action: 'start', enabled: state.modelReady === true }
    }
  })()

  const status = ((): string => {
    switch (state.phase) {
      case 'idle':
        return 'En reposo'
      case 'starting':
        return 'Iniciando…'
      case 'running':
        return `Transcribiendo · ${clock(elapsed)}`
      case 'paused':
        return `En pausa · ${clock(elapsed)}`
      case 'error':
        return 'Error'
      case 'ended':
        return 'Sesión terminada'
    }
  })()

  return {
    status,
    live: state.phase === 'running',
    micInUse: state.microphone && state.phase === 'running',
    banner,
    primary,
    showStop: inSession || state.phase === 'error',
    pickersLocked: inSession,
    summary: state.phase === 'ended' ? `Sesión terminada · ${lines} ${lines === 1 ? 'línea' : 'líneas'} · ${duration(elapsed)}` : null,
    emptyHint: lines === 0 && state.phase === 'idle' && !missingModel ? 'Elige fuente e idioma y pulsa Iniciar' : null,
  }
}
