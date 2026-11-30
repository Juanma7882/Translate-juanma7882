// IPC de la ventana de Transcripción. Como `session-ipc.ts`, no importa `electron` en tiempo de ejecución:
// recibe el registro de canales ya protegido por el guardián de remitente (solo la ventana de Transcripción
// puede invocarlos), el portapapeles y las acciones de ventana por inyección.
//
// Hacia la ventana viajan estado, subtítulos fechados, niveles y avisos; desde ella, órdenes y preferencias.
// El único contenido que la ventana envía es el texto de «Copiar todo», que va directo al portapapeles.

import type { AudioSourcesInfo, Notice, TranscriptionInit, TranscriptionLanguage } from '../shared/ipc.ts'
import { Channel } from '../shared/ipc.ts'
import type { SettingsPatch, TranscriptionSettings } from '../shared/settings.ts'
import type { TranscriptionState } from '../shared/transcript-view-model.ts'
import type { SettingsStore } from './settings-store.ts'
import type { TranscriptionController } from './transcription-controller.ts'

/** Texto máximo que se acepta copiar (unas 2000 líneas largas). */
export const MAX_COPY_CHARS = 2_000_000

export interface TranscriptionIpcDeps {
  /** Registro de canales protegido (ver `guardedHandle`). */
  handle: <A extends unknown[], R>(channel: string, run: (...args: A) => R | Promise<R>) => void
  removeHandler: (channel: string) => void
  /** Envía a la ventana de Transcripción, si está abierta. */
  toWindow: (channel: string, ...payload: unknown[]) => void
  controller: TranscriptionController
  settings: SettingsStore
  /** Idiomas que sabe transcribir el reconocimiento de voz. */
  languages: () => Promise<TranscriptionLanguage[]>
  listSources: () => Promise<AudioSourcesInfo>
  /** Estado del guardado de la transcripción. */
  saving: () => { saving: boolean; enabled: boolean }
  onSaving: (listener: () => void) => () => void
  writeClipboard: (text: string) => void
  openLanguages: () => Promise<void>
  /** Cierra la ventana sin volver a preguntar. */
  closeWindow: () => void
}

export const TRANSCRIPTION_CHANNELS = [
  Channel.transcriptionInit,
  Channel.transcriptionStart,
  Channel.transcriptionPause,
  Channel.transcriptionResume,
  Channel.transcriptionStop,
  Channel.transcriptionUpdate,
  Channel.transcriptionSources,
  Channel.transcriptionCopy,
  Channel.transcriptionOpenLanguages,
  Channel.transcriptionClose,
] as const

const isDict = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Solo las claves conocidas del módulo; la validación fina la hace `SettingsStore`. */
function parsePatch(value: unknown): Partial<TranscriptionSettings> | null {
  if (!isDict(value)) return null
  const allowed = ['from', 'source', 'fontSize', 'alwaysOnTop']
  return Object.keys(value).every((key) => allowed.includes(key)) ? (value as Partial<TranscriptionSettings>) : null
}

export function registerTranscriptionIpc(deps: TranscriptionIpcDeps): () => void {
  const { handle, controller, settings } = deps

  handle(Channel.transcriptionInit, async (): Promise<TranscriptionInit> => {
    void controller.refreshModel()
    const { saving, enabled } = deps.saving()
    return { settings: settings.get().transcription, languages: await deps.languages(), state: controller.state, saving, savingEnabled: enabled }
  })
  handle(Channel.transcriptionStart, () => controller.start())
  handle(Channel.transcriptionPause, () => controller.pause())
  handle(Channel.transcriptionResume, () => controller.resume())
  handle(Channel.transcriptionStop, () => controller.stop())
  handle(Channel.transcriptionSources, () => deps.listSources())
  handle(Channel.transcriptionUpdate, (patch: unknown) => {
    const parsed = parsePatch(patch)
    // Con una sesión abierta la fuente y el idioma están bloqueados (la letra y «encima» no).
    if (!parsed || (controller.inSession && ('from' in parsed || 'source' in parsed))) return { ok: false }
    const result = settings.update({ transcription: parsed } as SettingsPatch)
    if (result.ok && 'from' in parsed) void controller.refreshModel()
    return { ok: result.ok }
  })
  handle(Channel.transcriptionCopy, (text: unknown) => {
    if (typeof text !== 'string' || text.length > MAX_COPY_CHARS) throw new Error('invalid copy')
    deps.writeClipboard(text)
  })
  handle(Channel.transcriptionOpenLanguages, () => deps.openLanguages())
  handle(Channel.transcriptionClose, async () => {
    await controller.reset()
    deps.closeWindow()
  })

  const onState = (state: TranscriptionState): void => deps.toWindow(Channel.transcriptionState, state)
  const onLine = (line: unknown): void => deps.toWindow(Channel.transcriptionLine, line)
  const onLevel = (level: unknown): void => deps.toWindow(Channel.transcriptionLevel, level)
  const onNotice = (notice: Notice): void => deps.toWindow(Channel.transcriptionNotice, notice)
  controller.on('state', onState)
  controller.on('line', onLine)
  controller.on('level', onLevel)
  controller.on('notice', onNotice)
  const offSettings = settings.onChange((s) => deps.toWindow(Channel.transcriptionSettings, s.transcription))
  const offSaving = deps.onSaving(() => {
    const { saving, enabled } = deps.saving()
    deps.toWindow(Channel.transcriptionSaving, saving, enabled)
  })

  return () => {
    for (const channel of TRANSCRIPTION_CHANNELS) deps.removeHandler(channel)
    controller.off('state', onState)
    controller.off('line', onLine)
    controller.off('level', onLevel)
    controller.off('notice', onNotice)
    offSettings()
    offSaving()
  }
}
