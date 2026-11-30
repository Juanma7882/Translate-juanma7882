// La ventana de Transcripción en Electron: abrirla, su IPC protegido, «siempre visible» y el cierre con
// confirmación. La lógica vive en `TranscriptionController` y `transcription-ipc.ts`; aquí solo se une
// con `ipcMain`, el portapapeles y `WindowManager`.

import { clipboard, ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'

import { Channel } from '../shared/ipc.ts'
import type { TranscriptionLanguage } from '../shared/ipc.ts'
import type { ModelsService } from './models-service.ts'
import { guardedHandle } from './session-ipc.ts'
import type { SettingsStore } from './settings-store.ts'
import type { TranscriptWriter } from './transcript-writer.ts'
import { registerTranscriptionIpc } from './transcription-ipc.ts'
import type { TranscriptionController } from './transcription-controller.ts'
import type { WindowManager } from './windows.ts'

export interface TranscriptionWindowDeps {
  windows: WindowManager
  settings: SettingsStore
  models: ModelsService
  controller: TranscriptionController
  writer: TranscriptWriter
  /** Lista de aplicaciones con audio (vía el motor). */
  listSources: () => ReturnType<Parameters<typeof registerTranscriptionIpc>[0]['listSources']>
}

/** Nombre del idioma en español con mayúscula inicial (`es` -> «Español»). */
export function languageLabel(code: string): string {
  try {
    const name = new Intl.DisplayNames(['es'], { type: 'language' }).of(code) ?? code
    return name.charAt(0).toUpperCase() + name.slice(1)
  } catch {
    return code
  }
}

export class TranscriptionWindow {
  private readonly deps: TranscriptionWindowDeps
  /** `true` tras confirmar el cierre (o al salir de la aplicación): el siguiente `close` no se intercepta. */
  private allowClose = false
  private readonly watched = new WeakSet<BrowserWindow>()
  private dispose: (() => void) | null = null

  constructor(deps: TranscriptionWindowDeps) {
    this.deps = deps
  }

  /** Registra los canales. Devuelve una función que los retira. */
  register(): () => void {
    const { windows, settings, models, controller, writer } = this.deps
    const fromTranscript = guardedHandle(ipcMain as never, () => windows.get('transcript')?.webContents ?? null)
    const fromSettings = guardedHandle(ipcMain as never, () => windows.get('settings')?.webContents ?? null)

    const disposeIpc = registerTranscriptionIpc({
      handle: fromTranscript,
      removeHandler: (channel) => ipcMain.removeHandler(channel),
      toWindow: (channel, ...payload) => windows.get('transcript')?.webContents.send(channel, ...payload),
      controller,
      settings,
      languages: async (): Promise<TranscriptionLanguage[]> => {
        try {
          const catalog = await models.catalog()
          return catalog.sttLanguages.map((code) => ({ code, name: languageLabel(code) }))
        } catch {
          const from = settings.get().transcription.from
          return [{ code: from, name: languageLabel(from) }]
        }
      },
      listSources: this.deps.listSources,
      saving: () => ({ saving: writer.saving, enabled: settings.get().transcript.enabled }),
      onSaving: (listener) => {
        writer.on('saving', listener)
        const offSettings = settings.onChange(listener)
        return () => {
          writer.off('saving', listener)
          offSettings()
        }
      },
      writeClipboard: (text) => clipboard.writeText(text),
      openLanguages: async () => {
        const window = await windows.openSettings()
        window.webContents.send(Channel.settingsShowTab, 'languages')
      },
      closeWindow: () => {
        this.allowClose = true
        windows.get('transcript')?.close()
      },
    })
    // Inicio (Ajustes) abre la ventana; abrirla no inicia nada.
    fromSettings(Channel.transcriptionOpen, () => this.open())
    const offTop = settings.onChange((s) => windows.get('transcript')?.setAlwaysOnTop(s.transcription.alwaysOnTop))

    this.dispose = () => {
      disposeIpc()
      ipcMain.removeHandler(Channel.transcriptionOpen)
      offTop()
    }
    return this.dispose
  }

  /** Abre la ventana (o la trae al frente si ya estaba abierta) en reposo. */
  async open(): Promise<void> {
    const window = await this.deps.windows.openTranscript(this.deps.settings.get().transcription.alwaysOnTop)
    window.focus()
    if (this.watched.has(window)) return
    this.watched.add(window)
    this.allowClose = false
    // Cerrar con texto sin guardar se confirma en la propia ventana, que luego pide el cierre de verdad.
    window.on('close', (event) => {
      if (this.allowClose) return
      event.preventDefault()
      window.webContents.send(Channel.transcriptionCloseRequest)
    })
    window.on('closed', () => {
      this.allowClose = false
      void this.deps.controller.reset()
    })
  }

  /** Al salir de la aplicación no se pregunta nada: la sesión se detiene y la ventana se cierra. */
  quitting(): void {
    this.allowClose = true
  }
}
