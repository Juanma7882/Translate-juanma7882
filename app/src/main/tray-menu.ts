// Menú de la bandeja del sistema: una plantilla pura (sin Electron) para poder probarla.

import type { MenuItemConstructorOptions } from 'electron'

import type { AppState } from '../shared/ipc.ts'
import { ACTIVE_LABELS, MODE_LABELS, MODES, needsRegion } from '../shared/mode.ts'
import type { Mode } from '../shared/mode.ts'

export interface TrayActions {
  chooseRegion(): void
  translateLast(): void
  togglePause(): void
  stop(): void
  setMode(mode: Mode): void
  /** Activa o desactiva el guardado de la transcripción. */
  setTranscript(enabled: boolean): void
  /** Abre la ventana de Transcripción (no inicia nada). */
  openTranscription(): void
  openSettings(): void
  quit(): void
}

/** Estado del guardado de la transcripción para la bandeja. */
export interface TrayTranscript {
  enabled: boolean
  /** Sin carpeta elegida no se puede activar. */
  hasDir: boolean
  /** Se está guardando ahora (archivos abiertos). */
  saving: boolean
}

const NO_TRANSCRIPT: TrayTranscript = { enabled: false, hasDir: false, saving: false }

/** Estado del módulo Transcripción para la bandeja. */
export interface TrayTranscription {
  /** Hay una sesión de transcripción transcribiendo. */
  active: boolean
  /** Con el micrófono abierto. */
  microphone: boolean
}

const NO_TRANSCRIPTION: TrayTranscription = { active: false, microphone: false }

function transcriptionLabel(t: TrayTranscription): string {
  if (t.microphone) return 'Transcripción (micrófono en uso)…'
  return t.active ? 'Transcripción (transcribiendo)…' : 'Transcripción…'
}

/** `mode` es el modo elegido en los ajustes (el activo, si lo hay, está en `state.mode`). */
export function trayTemplate(
  state: AppState,
  hasRegion: boolean,
  actions: TrayActions,
  mode: Mode = 'auto',
  transcript: TrayTranscript = NO_TRANSCRIPT,
  transcription: TrayTranscription = NO_TRANSCRIPTION,
): MenuItemConstructorOptions[] {
  return [
    { label: 'Elegir región…', click: () => actions.chooseRegion() },
    {
      label: 'Traducir la última región',
      // En modo audio no hace falta región.
      enabled: (hasRegion || !needsRegion(mode)) && !state.running && state.phase !== 'starting',
      click: () => actions.translateLast(),
    },
    { label: transcriptionLabel(transcription), click: () => actions.openTranscription() },
    { label: state.paused ? 'Reanudar' : 'Pausar', enabled: state.running, click: () => actions.togglePause() },
    { label: 'Detener', enabled: state.running, click: () => actions.stop() },
    { type: 'separator' },
    {
      label: 'Modo',
      submenu: MODES.map((m) => ({ label: MODE_LABELS[m], type: 'radio' as const, checked: m === mode, click: () => actions.setMode(m) })),
    },
    {
      label: transcript.saving ? 'Guardar transcripción (guardando)' : transcript.hasDir ? 'Guardar transcripción' : 'Guardar transcripción (elige carpeta en Ajustes)',
      type: 'checkbox',
      checked: transcript.enabled,
      // Sin carpeta solo se puede desactivar (nunca debería estar activo sin ella).
      enabled: transcript.hasDir || transcript.enabled,
      click: () => actions.setTranscript(!transcript.enabled),
    },
    { label: 'Ajustes…', click: () => actions.openSettings() },
    { type: 'separator' },
    { label: 'Salir', click: () => actions.quit() },
  ]
}

export function trayTooltip(state: AppState, saving = false, transcription: TrayTranscription = NO_TRANSCRIPTION): string {
  const session = transcription.active ? `Traductor · transcribiendo${transcription.microphone ? ' (micrófono en uso)' : ''}` : sessionTooltip(state)
  return `${session}${saving ? ' · guardando transcripción' : ''}`
}

function sessionTooltip(state: AppState): string {
  if (state.phase === 'starting') return 'Traductor · iniciando'
  if (state.phase === 'waiting') return 'Traductor · en espera de la aplicación'
  if (!state.running) return 'Traductor · en reposo'
  const active = state.mode ? ` · ${ACTIVE_LABELS[state.mode].toLowerCase()}` : ''
  return state.paused ? `Traductor · en pausa${active}` : `Traductor · traduciendo${active}`
}
