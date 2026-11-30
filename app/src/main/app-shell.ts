// Ensamblaje de la aplicación de producto: bandeja, atajos, overlay, ajustes, transcripción y flujo de primer uso.
//
// Todo lo que toca al sistema (bandeja, atajos globales, notificaciones, salir) entra por
// `ShellDeps`, de modo que las pruebas de humo pueden sustituirlo y ejercitar el resto de verdad.

import type { MenuItemConstructorOptions } from 'electron'

import type { AppState, Notice } from '../shared/ipc.ts'
import { scopeForMode } from '../shared/mode.ts'
import { AppController } from './app-controller.ts'
import type { EngineHost } from './engine-host.ts'
import { ModelsService } from './models-service.ts'
import { OverlayController } from './overlay-controller.ts'
import { OverlayPicker } from './overlay-picker.ts'
import { RegionPicker } from './region-picker.ts'
import type { DisplaySource } from './region-picker.ts'
import { registerOverlayIpc } from './overlay-ipc.ts'
import { SessionArbiter } from './session-arbiter.ts'
import { registerSettingsIpc } from './settings-ipc.ts'
import type { FilePrompts } from './settings-ipc.ts'
import type { SettingsStore } from './settings-store.ts'
import { ShortcutManager } from './shortcuts.ts'
import type { GlobalShortcutLike } from './shortcuts.ts'
import { noticeForTranscriptFailure } from './notices.ts'
import { bindTranscript } from './transcript-session.ts'
import { TranscriptWriter } from './transcript-writer.ts'
import { TranscriptionController } from './transcription-controller.ts'
import { TranscriptionWindow } from './transcription-window.ts'
import { trayTemplate, trayTooltip } from './tray-menu.ts'
import type { TrayActions } from './tray-menu.ts'
import type { WindowManager } from './windows.ts'
import type { EngineOptions } from 'tr-bindings'

export interface TrayLike {
  update(template: MenuItemConstructorOptions[], tooltip: string): void
  destroy(): void
}

export interface ShellDeps {
  host: EngineHost
  windows: WindowManager
  settings: SettingsStore
  displays: DisplaySource
  tray: TrayLike
  shortcuts: GlobalShortcutLike
  /** Muestra un aviso fuera de las ventanas (notificación del sistema). */
  notify: (notice: Notice) => void
  quit: () => void
  /** Diálogos para elegir carpetas y archivos (importar, exportar, carpeta de modelos). */
  files: FilePrompts
  /** Opciones extra del motor (manifiesto alternativo, carpeta de modelos…). */
  engineOverrides?: () => EngineOptions
  /** `false` evita abrir la ventana principal al arrancar (pruebas de humo). */
  openOnStart?: boolean
  /** Pide permiso de micrófono al sistema (macOS). Sin él se asume concedido. */
  askMicrophone?: () => Promise<boolean>
  /** Cuánto se espera para repetir el mismo aviso. */
  noticeCooldownMs?: number
}

export class AppShell {
  readonly controller: AppController
  readonly overlay: OverlayController
  readonly models: ModelsService
  /** Guardado opcional de la transcripción (ADR 0011). */
  readonly transcript: TranscriptWriter
  /** Módulo Transcripción: voz a texto sin traducir, en su propia ventana. */
  readonly transcription: TranscriptionController
  readonly transcriptionWindow: TranscriptionWindow
  private readonly unbindTranscript: () => void
  private readonly unbindTranscription: () => void
  private disposeTranscriptionIpc: (() => void) | null = null
  /** Región pendiente de iniciar cuando termine la descarga de modelos (flujo de primer uso). */
  private awaitingModels = false
  private overlayOpen = false
  private readonly recentNotices = new Map<string, number>()
  private readonly shortcutManager: ShortcutManager
  private disposeIpc: (() => void) | null = null
  private disposeOverlayIpc: (() => void) | null = null
  private readonly deps: ShellDeps

  constructor(deps: ShellDeps) {
    this.deps = deps
    const { host, windows, settings, displays } = deps

    // Una sesión a la vez: la traducción y la transcripción comparten el motor.
    const arbiter = new SessionArbiter()
    // Reconfigurar el motor detiene lo que tenga en marcha: con cualquiera de las dos sesiones abierta no se hace.
    this.models = new ModelsService(host, settings, () => this.controller.state.running || this.transcription.inSession, deps.engineOverrides)
    this.controller = new AppController({
      host,
      windows,
      settings,
      picker: new RegionPicker(windows, displays, () => settings.get().lastRegion),
      overlayPicker: (region, current) => new OverlayPicker(windows, displays, region, current),
      configure: () => this.models.configure(),
      arbiter,
    })
    this.transcription = new TranscriptionController({
      host,
      settings,
      arbiter,
      configure: () => this.models.configure(),
      modelReady: async (from) => (await this.models.status(from, [], 'audio')).every((s) => s.state === 'ready'),
      askMicrophone: deps.askMicrophone,
    })
    this.overlay = new OverlayController(windows, settings, displays)
    this.shortcutManager = new ShortcutManager(deps.shortcuts, (notice) => this.announce(notice))

    this.controller.on('text', (text) => this.overlay.show(text))
    // La región se quedó sin texto: solo con «mantener la traducción» el overlay espera este aviso para retirarla.
    this.controller.on('clearText', () => {
      if (settings.get().overlay.keepWhileUnchanged) this.overlay.clear()
    })
    this.controller.on('state', (state) => {
      this.syncMode(state)
      void this.syncOverlay(state.running)
      this.refreshTray()
    })
    this.controller.on('notice', (notice) => this.onNotice(notice))
    this.transcript = new TranscriptWriter({ settings })
    this.unbindTranscript = bindTranscript(this.controller, this.transcript)
    // Las sesiones del módulo Transcripción también se guardan (nunca a la vez que una traducción).
    this.unbindTranscription = bindTranscript(this.transcription.asTranscriptSource(), this.transcript)
    this.transcription.on('state', () => this.refreshTray())
    this.transcriptionWindow = new TranscriptionWindow({
      windows,
      settings,
      models: this.models,
      controller: this.transcription,
      writer: this.transcript,
      listSources: () => host.send({ type: 'listAudioSources' }),
    })
    this.transcript.on('saving', (saving) => {
      this.overlay.setSaving(saving)
      this.refreshTray()
    })
    this.transcript.on('failed', () => this.controller.notify(noticeForTranscriptFailure()))
    settings.onChange((s) => {
      this.overlay.setRegion(s.lastRegion)
      this.applyShortcuts()
      this.refreshTray()
    })
    // Al terminar una descarga que se pidió por faltar modelos, se retoma lo que se quería hacer.
    this.models.onDownloaded(() => {
      if (this.awaitingModels) void this.retryWhenReady()
      // La ventana de Transcripción deja de avisar si ya está el modelo de voz.
      void this.transcription.refreshModel()
    })
  }

  /** Retoma lo pendiente solo cuando están listos los modelos del ámbito del modo (auto: texto y audio). */
  private async retryWhenReady(): Promise<void> {
    const { from, targets, mode } = this.deps.settings.get()
    try {
      const statuses = await this.models.status(from, targets, scopeForMode(mode))
      if (statuses.some((s) => s.state !== 'ready')) return // sigue faltando algo: se espera otra descarga
    } catch {
      // Si no se puede consultar, se intenta igual: el arranque informará de lo que falte.
    }
    if (!this.awaitingModels) return
    this.awaitingModels = false
    void this.controller.startSaved()
  }

  /** Último estado enviado al overlay, para borrar el texto solo cuando cambia de verdad el modo. */
  private shownMode: AppState['mode'] = null

  private syncMode(state: AppState): void {
    this.overlay.setTextMode(state.running && state.mode === 'text')
    if (!state.running) {
      this.shownMode = null
      return
    }
    if (state.mode !== this.shownMode) {
      const changed = this.shownMode !== null
      this.shownMode = state.mode
      // El texto anterior no corresponde al modo nuevo.
      if (changed) this.overlay.clear()
    }
    if (state.mode) this.overlay.setMode(state.paused ? 'paused' : state.mode)
  }

  start(): void {
    this.disposeIpc = registerSettingsIpc({
      windows: this.deps.windows,
      settings: this.deps.settings,
      models: this.models,
      host: this.deps.host,
      controller: this.controller,
      files: this.deps.files,
    })
    this.disposeOverlayIpc = registerOverlayIpc({ windows: this.deps.windows, overlay: this.overlay, isRunning: () => this.controller.state.running })
    this.disposeTranscriptionIpc = this.transcriptionWindow.register()
    this.deps.host.start()
    this.applyShortcuts()
    this.refreshTray()
    // Ventana visible al arrancar, con o sin modelos: desde ella se descargan los idiomas.
    if (this.deps.openOnStart !== false) void this.deps.windows.openSettings()
  }

  dispose(): void {
    this.transcriptionWindow.quitting()
    void this.transcription.stop()
    this.unbindTranscript()
    this.unbindTranscription()
    this.disposeTranscriptionIpc?.()
    void this.transcript.dispose()
    this.shortcutManager.dispose()
    this.disposeIpc?.()
    this.disposeOverlayIpc?.()
    this.deps.tray.destroy()
    this.overlay.close()
  }

  /** Acciones de la bandeja y de los atajos. */
  readonly actions: TrayActions = {
    chooseRegion: () => void this.controller.chooseRegion(),
    translateLast: () => void this.controller.startSaved(),
    togglePause: () => void this.controller.togglePause(),
    setMode: (mode) => this.controller.setMode(mode),
    setTranscript: (enabled) => {
      const saved = this.deps.settings.update({ transcript: { enabled } })
      if (!saved.ok) this.announce({ level: 'warning', message: 'Elige primero en Ajustes > General la carpeta donde guardar la transcripción' })
    },
    stop: () => void this.controller.stop(),
    openTranscription: () => void this.transcriptionWindow.open(),
    openSettings: () => void this.deps.windows.openSettings(),
    quit: () => this.deps.quit(),
  }

  /** Aviso al usuario: ventana de Ajustes (si está abierta) y notificación del sistema, sin repetirlo. */
  announce(notice: Notice): void {
    const now = Date.now()
    const last = this.recentNotices.get(notice.message)
    if (last !== undefined && now - last < (this.deps.noticeCooldownMs ?? 10_000)) return
    this.recentNotices.set(notice.message, now)
    this.deps.notify(notice)
  }

  private onNotice(notice: Notice): void {
    this.announce(notice)
    if (notice.code === 'models-missing') {
      // Primer uso: se lleva al usuario a Ajustes, donde ve el tamaño y puede descargar.
      this.awaitingModels = true
      void this.deps.windows.openSettings()
    }
  }

  private async syncOverlay(running: boolean): Promise<void> {
    if (running && !this.overlayOpen) {
      this.overlayOpen = true
      await this.overlay.open(this.deps.settings.get().lastRegion)
      const { mode, paused } = this.controller.state
      if (mode) this.overlay.setMode(paused ? 'paused' : mode)
      this.overlay.setSaving(this.transcript.saving)
    } else if (!running && this.overlayOpen) {
      this.overlayOpen = false
      this.overlay.close()
    }
  }

  private applyShortcuts(): void {
    this.shortcutManager.apply(this.deps.settings.get().shortcuts, {
      selectRegion: () => this.actions.chooseRegion(),
      togglePause: () => this.actions.togglePause(),
      toggleMode: () => this.controller.cycleMode(),
      toggleTranscription: () => this.actions.openTranscription(),
    })
  }

  private refreshTray(): void {
    const state = this.controller.state
    const settings = this.deps.settings.get()
    const transcript = { enabled: settings.transcript.enabled, hasDir: settings.transcript.dir !== null, saving: this.transcript.saving }
    const live = this.transcription.state
    const transcription = { active: live.phase === 'running', microphone: live.microphone }
    this.deps.tray.update(
      trayTemplate(state, settings.lastRegion !== null, this.actions, settings.mode, transcript, transcription),
      trayTooltip(state, transcript.saving, transcription),
    )
  }
}
