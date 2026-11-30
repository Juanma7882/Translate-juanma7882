// Controlador del módulo Transcripción: voz a texto en el idioma original, sin traducir (design §1, §4, §6).
//
// Usa la misma orden que la traducción por audio, pero sin destinos: `startAudio(from, [], source)`.
// Comparte el motor con la traducción a través del `SessionArbiter` (una sesión a la vez). Pausar
// detiene la captura y reanudar la vuelve a abrir: la sesión (su hora y sus archivos de guardado)
// sigue siendo la misma hasta Detener.
//
// Las órdenes pasan por una cola, como en `AppController`, para que no se pisen.

import { EventEmitter } from 'node:events'

import type { AppState, AudioLevel, Notice, OverlayText } from '../shared/ipc.ts'
import type { AudioSourceRequest, EngineEvent } from '../shared/protocol.ts'
import type { TranscriptionSource } from '../shared/settings.ts'
import type { HistoryInput } from '../shared/transcript-history.ts'
import { IDLE_TRANSCRIPTION } from '../shared/transcript-view-model.ts'
import type { TranscriptionState } from '../shared/transcript-view-model.ts'
import type { EngineHost } from './engine-host.ts'
import type { SessionArbiter } from './session-arbiter.ts'
import type { SettingsStore } from './settings-store.ts'
import type { SessionSource } from './transcript-session.ts'

export interface TranscriptionDeps {
  host: EngineHost
  settings: SettingsStore
  arbiter: SessionArbiter
  /** Configura el motor con los ajustes actuales (detiene lo que tuviera en marcha). */
  configure: () => Promise<void>
  /** ¿Está descargado el modelo de voz de `from`? */
  modelReady: (from: string) => Promise<boolean>
  /** Pide permiso de micrófono al sistema (macOS); sin él se asume concedido. */
  askMicrophone?: () => Promise<boolean>
  /** Reloj en ms de época (inyectable en pruebas). */
  now?: () => number
}

interface TranscriptionEvents {
  state: [TranscriptionState]
  /** Subtítulo fechado desde el inicio de la sesión, para el historial de la ventana. */
  line: [HistoryInput]
  level: [AudioLevel]
  notice: [Notice]
}

/** Aviso al detener la traducción para empezar a transcribir. */
export const TRANSLATION_STOPPED_NOTICE: Notice = { level: 'info', message: 'Se detuvo la traducción para transcribir' }

/** Motivo legible (en español) de un error del motor durante la transcripción. Nunca lleva contenido. */
export function transcriptionErrorText(category: string, message: string): string {
  if (/microphone access was denied/i.test(message)) return 'Se denegó el acceso al micrófono: permítelo en la configuración de privacidad del sistema'
  if (/there is no microphone/i.test(message)) return 'No hay ningún micrófono disponible'
  if (/missing models/i.test(message)) return 'Falta el modelo de voz de este idioma: descárgalo en Ajustes > Idiomas'
  const label = category === 'capture' ? 'No se pudo capturar el audio' : category === 'stt' ? 'No se pudo transcribir el audio' : 'Error del motor'
  return `${label}: ${message}`
}

type Resolved = { ok: true; source: AudioSourceRequest } | { ok: false; reason: string }

/** Lo que `bindTranscript` necesita: estado de sesión y texto, como el de `AppController`. */
class TranscriptionSessionSource extends EventEmitter<{ state: [AppState]; text: [OverlayText] }> {
  private readonly read: () => AppState

  constructor(read: () => AppState) {
    super()
    this.read = read
  }

  get state(): AppState {
    return this.read()
  }
}

export class TranscriptionController extends EventEmitter<TranscriptionEvents> {
  private readonly deps: TranscriptionDeps
  private readonly now: () => number
  private current: TranscriptionState = { ...IDLE_TRANSCRIPTION }
  /** Fuente con la que se abrió la sesión (la de los ajustes puede cambiar al terminarla). */
  private sessionSource: TranscriptionSource | null = null
  private sessionFrom = ''
  private chain: Promise<unknown> = Promise.resolve()

  constructor(deps: TranscriptionDeps) {
    super()
    this.deps = deps
    this.now = deps.now ?? Date.now
    deps.host.on('event', (event) => {
      if (deps.arbiter.accepts('transcription')) this.onEngineEvent(event)
    })
    deps.host.on('crashed', () => {
      if (deps.arbiter.owner !== 'transcription') return
      deps.arbiter.release('transcription')
      this.fail('El motor se detuvo inesperadamente. Pulsa Reintentar para seguir en la misma sesión')
    })
    // Si la traducción reclama el motor, la transcripción termina (conserva su historial en la ventana).
    deps.arbiter.register('transcription', () => this.stop())
  }

  get state(): TranscriptionState {
    return { ...this.current }
  }

  /** Hay una sesión abierta (con hora y archivos propios), aunque esté en pausa o con error. */
  get inSession(): boolean {
    return this.current.startedAt !== null && this.current.phase !== 'ended' && this.current.phase !== 'idle'
  }

  /** Vuelve a consultar si el modelo de voz del idioma elegido está descargado. */
  async refreshModel(): Promise<void> {
    const from = this.deps.settings.get().transcription.from
    let ready: boolean | null
    try {
      ready = await this.deps.modelReady(from)
    } catch {
      ready = null
    }
    if (from === this.deps.settings.get().transcription.from) this.setState({ ...this.current, modelReady: ready })
  }

  /** Iniciar o «Nueva sesión»: solo hace algo sin una sesión abierta. */
  start(): Promise<void> {
    return this.enqueue(async () => {
      if (this.inSession) return
      const { from, source } = this.deps.settings.get().transcription
      if (this.current.modelReady === false) {
        this.emit('notice', { level: 'warning', message: transcriptionErrorText('model', 'missing models') })
        return
      }
      const resolved = await this.resolve(source)
      if (!resolved.ok) {
        this.emit('notice', { level: 'warning', message: resolved.reason })
        return
      }
      if ((await this.deps.arbiter.claim('transcription')) === 'translation') this.emit('notice', TRANSLATION_STOPPED_NOTICE)
      this.sessionSource = source
      this.sessionFrom = from
      const startedAt = this.now()
      this.setState({ ...this.current, phase: 'starting', startedAt, endedAt: null, error: null, microphone: false })
      await this.open(resolved.source)
    })
  }

  pause(): Promise<void> {
    return this.enqueue(async () => {
      if (this.current.phase !== 'running') return
      this.setState({ ...this.current, phase: 'paused', microphone: false })
      await this.deps.host.send({ type: 'stop' }).catch(() => undefined)
    })
  }

  /** Reanudar tras una pausa, o Reintentar tras un error: sigue la misma sesión. */
  resume(): Promise<void> {
    return this.enqueue(async () => {
      if (this.current.phase !== 'paused' && this.current.phase !== 'error') return
      if (this.current.startedAt === null || this.sessionSource === null) return
      const resolved = await this.resolve(this.sessionSource)
      if (!resolved.ok) {
        this.fail(resolved.reason)
        return
      }
      if ((await this.deps.arbiter.claim('transcription')) === 'translation') this.emit('notice', TRANSLATION_STOPPED_NOTICE)
      this.setState({ ...this.current, phase: 'starting', error: null })
      await this.open(resolved.source)
    })
  }

  /** Detener: la captura se cierra y la sesión termina; el historial sigue en la ventana. Idempotente. */
  stop(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.inSession) return
      this.deps.arbiter.release('transcription')
      this.setState({ ...this.current, phase: 'ended', endedAt: this.now(), microphone: false })
      if (this.deps.host.isReady) await this.deps.host.send({ type: 'stop' }).catch(() => undefined)
    })
  }

  /** Cerrar la ventana: detiene y vuelve a reposo (el historial se descarta con la ventana). */
  async reset(): Promise<void> {
    await this.stop()
    await this.enqueue(async () => {
      this.sessionSource = null
      this.setState({ ...IDLE_TRANSCRIPTION, modelReady: this.current.modelReady })
    })
  }

  /** Vista para el escritor de la transcripción: una sesión dura de Iniciar a Detener (pausa y error incluidos). */
  asTranscriptSource(): SessionSource {
    const source = new TranscriptionSessionSource(() => ({
      running: this.inSession,
      paused: this.current.phase === 'paused',
      mode: 'audio',
      phase: 'running',
    }))
    this.on('state', () => source.emit('state', source.state))
    this.on('line', (line) => source.emit('text', { original: line.text, lang: this.sessionFrom, translations: [], final: line.final }))
    return source
  }

  // ------------------------------------------------------------------------------- interno

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task)
    this.chain = run.catch(() => undefined)
    return run
  }

  /** Abre la captura de la sesión; si falla, la sesión queda en error y suelta el motor. */
  private async open(source: AudioSourceRequest): Promise<void> {
    try {
      await this.deps.host.whenReady()
      await this.deps.configure()
      await this.deps.host.send({ type: 'startAudio', from: this.sessionFrom, to: [], source })
    } catch (error) {
      this.deps.arbiter.release('transcription')
      const message = error instanceof Error ? error.message : String(error)
      this.fail(transcriptionErrorText('capture', message))
      return
    }
    this.setState({ ...this.current, phase: 'running', microphone: source.kind === 'microphone' })
  }

  private fail(reason: string): void {
    this.setState({ ...this.current, phase: 'error', error: reason, microphone: false })
  }

  /** De la fuente elegida a la que entiende el motor; una aplicación se busca entre las que suenan. */
  private async resolve(source: TranscriptionSource): Promise<Resolved> {
    if (source.kind === 'system') return { ok: true, source: { kind: 'system' } }
    if (source.kind === 'microphone') {
      const granted = this.deps.askMicrophone ? await this.deps.askMicrophone().catch(() => false) : true
      return granted
        ? { ok: true, source: { kind: 'microphone' } }
        : { ok: false, reason: 'Se denegó el acceso al micrófono: permítelo en la configuración de privacidad del sistema' }
    }
    let info
    try {
      info = await this.deps.host.send({ type: 'listAudioSources' })
    } catch {
      return { ok: false, reason: 'No se pudo consultar las aplicaciones con audio' }
    }
    if (!info.supported) return { ok: false, reason: `Esta plataforma no permite capturar el audio de una aplicación (${info.reason})` }
    const wanted = source.program.toLowerCase()
    const app = info.apps.find((a) => a.name.toLowerCase() === wanted)
    return app ? { ok: true, source: { kind: 'app', id: app.id, name: app.name } } : { ok: false, reason: `${source.program} no está reproduciendo audio` }
  }

  private onEngineEvent(event: EngineEvent): void {
    if (this.current.startedAt === null) return
    switch (event.name) {
      case 'subtitle':
        if (this.current.phase !== 'running') return
        this.emit('line', { text: event.payload.original, final: event.payload.isFinal, at: this.now() - this.current.startedAt })
        return
      case 'audioLevel':
        if (this.current.phase === 'running') this.emit('level', event.payload)
        return
      case 'error': {
        if (this.current.phase !== 'running' && this.current.phase !== 'starting') return
        const reason = transcriptionErrorText(event.payload.category, event.payload.message)
        if (event.payload.category === 'capture') {
          // Sin captura no hay sesión que seguir: queda en error hasta Reintentar o Detener.
          this.deps.arbiter.release('transcription')
          this.fail(reason)
          void this.deps.host.send({ type: 'stop' }).catch(() => undefined)
        } else {
          this.emit('notice', { level: 'error', message: reason })
        }
        return
      }
      default:
        return
    }
  }

  private setState(next: TranscriptionState): void {
    const c = this.current
    const same = (Object.keys(next) as (keyof TranscriptionState)[]).every((key) => next[key] === c[key])
    if (same) return
    this.current = next
    this.emit('state', this.state)
  }
}
