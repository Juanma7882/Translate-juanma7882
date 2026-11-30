// Preload de la ventana de Transcripción: recibe estado, subtítulos fechados, niveles y avisos, y envía
// órdenes y preferencias. Lo único con contenido que puede enviar es el texto de «Copiar todo», que main
// lleva al portapapeles. Importa de `shared/` únicamente tipos (ver `selector.ts`).

import { contextBridge, ipcRenderer } from 'electron'

import type { AudioLevel, AudioSourcesInfo, Channel, Notice, TranscriptionApi, TranscriptionInit } from '../shared/ipc.ts'
import type { TranscriptionSettings } from '../shared/settings.ts'
import type { HistoryInput } from '../shared/transcript-history.ts'
import type { TranscriptionState } from '../shared/transcript-view-model.ts'

const INIT = 'transcription:init' satisfies typeof Channel.transcriptionInit
const STATE = 'transcription:state' satisfies typeof Channel.transcriptionState
const LINE = 'transcription:line' satisfies typeof Channel.transcriptionLine
const LEVEL = 'transcription:level' satisfies typeof Channel.transcriptionLevel
const NOTICE = 'transcription:notice' satisfies typeof Channel.transcriptionNotice
const SETTINGS = 'transcription:settings' satisfies typeof Channel.transcriptionSettings
const SAVING = 'transcription:saving' satisfies typeof Channel.transcriptionSaving
const START = 'transcription:start' satisfies typeof Channel.transcriptionStart
const PAUSE = 'transcription:pause' satisfies typeof Channel.transcriptionPause
const RESUME = 'transcription:resume' satisfies typeof Channel.transcriptionResume
const STOP = 'transcription:stop' satisfies typeof Channel.transcriptionStop
const UPDATE = 'transcription:update' satisfies typeof Channel.transcriptionUpdate
const SOURCES = 'transcription:sources' satisfies typeof Channel.transcriptionSources
const COPY = 'transcription:copy' satisfies typeof Channel.transcriptionCopy
const OPEN_LANGUAGES = 'transcription:open-languages' satisfies typeof Channel.transcriptionOpenLanguages
const CLOSE_REQUEST = 'transcription:close-request' satisfies typeof Channel.transcriptionCloseRequest
const CLOSE = 'transcription:close' satisfies typeof Channel.transcriptionClose

const api: TranscriptionApi = {
  init: () => ipcRenderer.invoke(INIT) as Promise<TranscriptionInit>,
  onState(listener) {
    ipcRenderer.on(STATE, (_event, state: TranscriptionState) => listener(state))
  },
  onLine(listener) {
    ipcRenderer.on(LINE, (_event, line: HistoryInput) => listener(line))
  },
  onLevel(listener) {
    ipcRenderer.on(LEVEL, (_event, level: AudioLevel) => listener(level))
  },
  onNotice(listener) {
    ipcRenderer.on(NOTICE, (_event, notice: Notice) => listener(notice))
  },
  onSettings(listener) {
    ipcRenderer.on(SETTINGS, (_event, settings: TranscriptionSettings) => listener(settings))
  },
  onSaving(listener) {
    ipcRenderer.on(SAVING, (_event, saving: boolean, enabled: boolean) => listener(saving === true, enabled === true))
  },
  start: () => ipcRenderer.invoke(START) as Promise<void>,
  pause: () => ipcRenderer.invoke(PAUSE) as Promise<void>,
  resume: () => ipcRenderer.invoke(RESUME) as Promise<void>,
  stop: () => ipcRenderer.invoke(STOP) as Promise<void>,
  update: (patch) => ipcRenderer.invoke(UPDATE, patch) as Promise<{ ok: boolean }>,
  listSources: () => ipcRenderer.invoke(SOURCES) as Promise<AudioSourcesInfo>,
  copy: (text) => ipcRenderer.invoke(COPY, text) as Promise<void>,
  openLanguages: () => ipcRenderer.invoke(OPEN_LANGUAGES) as Promise<void>,
  onCloseRequest(listener) {
    ipcRenderer.on(CLOSE_REQUEST, () => listener())
  },
  close: () => ipcRenderer.invoke(CLOSE) as Promise<void>,
}

contextBridge.exposeInMainWorld('trTranscription', api)
