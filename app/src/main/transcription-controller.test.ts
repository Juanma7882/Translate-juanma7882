// Módulo Transcripción: arranque sin destinos, una sesión a la vez, pausa, errores y permisos.

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'

import type { Notice } from '../shared/ipc.ts'
import type { Command } from '../shared/protocol.ts'
import { defaultSettings } from '../shared/settings.ts'
import type { HistoryInput } from '../shared/transcript-history.ts'
import type { EngineHost } from './engine-host.ts'
import { SessionArbiter } from './session-arbiter.ts'
import type { SettingsStore } from './settings-store.ts'
import { TranscriptionController, TRANSLATION_STOPPED_NOTICE, transcriptionErrorText } from './transcription-controller.ts'

class FakeHost extends EventEmitter {
  isReady = true
  sent: Command[] = []
  failStartWith: string | null = null
  sources: unknown = { supported: true, apps: [{ id: 42, name: 'Zoom.exe' }] }
  whenReady = () => Promise.resolve()
  send = async (command: Command) => {
    this.sent.push(command)
    if (command.type === 'startAudio' && this.failStartWith) throw new Error(this.failStartWith)
    return command.type === 'listAudioSources' ? this.sources : undefined
  }
}

function fakeSettings() {
  const current = defaultSettings()
  current.transcription.from = 'es'
  return {
    value: current,
    get: () => structuredClone(current),
  }
}

function setup(options: { arbiter?: SessionArbiter; askMicrophone?: () => Promise<boolean>; modelReady?: boolean } = {}) {
  const host = new FakeHost()
  const settings = fakeSettings()
  const arbiter = options.arbiter ?? new SessionArbiter()
  let clock = 1_000_000
  const controller = new TranscriptionController({
    host: host as unknown as EngineHost,
    settings: settings as unknown as SettingsStore,
    arbiter,
    configure: () => Promise.resolve(),
    modelReady: () => Promise.resolve(options.modelReady ?? true),
    askMicrophone: options.askMicrophone,
    now: () => clock,
  })
  const notices: Notice[] = []
  const lines: HistoryInput[] = []
  controller.on('notice', (n) => notices.push(n))
  controller.on('line', (l) => lines.push(l))
  return {
    host,
    settings,
    arbiter,
    controller,
    notices,
    lines,
    advance: (ms: number) => void (clock += ms),
  }
}

const starts = (host: FakeHost) => host.sent.filter((c) => c.type === 'startAudio')
const subtitle = (original: string, isFinal: boolean) => ({ name: 'subtitle', payload: { original, translations: [], isFinal, timestampMs: 0 } })

test('iniciar transcribe la fuente elegida en su idioma y sin ningún destino', async () => {
  const { host, controller } = setup()
  await controller.refreshModel()
  await controller.start()
  assert.deepEqual(starts(host), [{ type: 'startAudio', from: 'es', to: [], source: { kind: 'system' } }])
  assert.equal(controller.state.phase, 'running')
  assert.equal(controller.state.microphone, false)
})

test('con el micrófono como fuente se indica «en uso» mientras transcribe', async () => {
  const { host, controller, settings } = setup()
  settings.value.transcription.source = { kind: 'microphone' }
  await controller.start()
  assert.deepEqual(starts(host)[0], { type: 'startAudio', from: 'es', to: [], source: { kind: 'microphone' } })
  assert.equal(controller.state.microphone, true)
  await controller.pause()
  assert.equal(controller.state.microphone, false, 'en pausa el micrófono está cerrado')
})

test('si el sistema niega el micrófono, avisa y no llama al motor', async () => {
  const { host, controller, settings, notices } = setup({ askMicrophone: () => Promise.resolve(false) })
  settings.value.transcription.source = { kind: 'microphone' }
  await controller.start()
  assert.equal(starts(host).length, 0)
  assert.match(notices[0]!.message, /micrófono/)
  assert.equal(controller.state.phase, 'idle')
})

test('una aplicación que no suena: aviso y la sesión no inicia', async () => {
  const { host, controller, settings, notices, arbiter } = setup()
  settings.value.transcription.source = { kind: 'app', program: 'firefox.exe' }
  await controller.start()
  assert.equal(starts(host).length, 0)
  assert.match(notices[0]!.message, /firefox\.exe no está reproduciendo audio/)
  assert.equal(arbiter.owner, null, 'no se queda con el motor')
})

test('una aplicación que suena se busca por nombre de programa sin distinguir mayúsculas', async () => {
  const { host, controller, settings } = setup()
  settings.value.transcription.source = { kind: 'app', program: 'zoom.exe' }
  await controller.start()
  assert.deepEqual(starts(host)[0]?.type === 'startAudio' && starts(host)[0]!.source, { kind: 'app', id: 42, name: 'Zoom.exe' })
})

test('sin el modelo de voz no inicia y explica qué falta', async () => {
  const { host, controller, notices } = setup({ modelReady: false })
  await controller.refreshModel()
  assert.equal(controller.state.modelReady, false)
  await controller.start()
  assert.equal(starts(host).length, 0)
  assert.match(notices[0]!.message, /modelo de voz/)
})

test('iniciar con una traducción en marcha la detiene y avisa', async () => {
  const arbiter = new SessionArbiter()
  let translationStopped = 0
  arbiter.register('translation', async () => void translationStopped++)
  await arbiter.claim('translation')
  const { controller, notices } = setup({ arbiter })
  await controller.start()
  assert.equal(translationStopped, 1)
  assert.deepEqual(notices, [TRANSLATION_STOPPED_NOTICE])
  assert.equal(arbiter.owner, 'transcription')
})

test('si la traducción reclama el motor, la transcripción termina conservando su hora', async () => {
  const { controller, arbiter, host } = setup()
  await controller.start()
  assert.equal(await arbiter.claim('translation'), 'transcription')
  assert.equal(controller.state.phase, 'ended')
  assert.notEqual(controller.state.startedAt, null)
  assert.equal(host.sent.at(-1)?.type, 'stop')
})

test('las líneas llevan la hora desde el inicio de la sesión, pausa incluida', async () => {
  const { host, controller, lines, advance } = setup()
  await controller.start()
  advance(4000)
  host.emit('event', subtitle('hola', true))
  await controller.pause()
  advance(60_000)
  host.emit('event', subtitle('durante la pausa', true))
  await controller.resume()
  advance(1000)
  host.emit('event', subtitle('después', false))
  assert.deepEqual(lines, [
    { text: 'hola', final: true, at: 4000 },
    { text: 'después', final: false, at: 65_000 },
  ])
  assert.equal(starts(host).length, 2, 'reanudar vuelve a abrir la captura')
})

test('los subtítulos de una traducción no entran en el historial', async () => {
  const { host, controller, lines, arbiter } = setup()
  await controller.start()
  await arbiter.claim('translation')
  host.emit('event', subtitle('de la traducción', true))
  assert.deepEqual(lines, [])
  assert.equal(controller.state.phase, 'ended')
})

test('un error de captura deja la sesión en error; Reintentar sigue la misma sesión', async () => {
  const { host, controller, arbiter } = setup()
  await controller.start()
  const startedAt = controller.state.startedAt
  host.emit('event', { name: 'error', payload: { category: 'capture', message: 'there is no microphone (no default audio input device)' } })
  assert.equal(controller.state.phase, 'error')
  assert.equal(controller.state.error, 'No hay ningún micrófono disponible')
  assert.equal(arbiter.owner, null)
  await controller.resume()
  assert.equal(controller.state.phase, 'running')
  assert.equal(controller.state.startedAt, startedAt)
})

test('si el motor rechaza el arranque, la sesión queda en error con el motivo', async () => {
  const { host, controller, arbiter } = setup()
  host.failStartWith = 'microphone access was denied: allow this app to use the microphone in the system privacy settings'
  await controller.start()
  assert.equal(controller.state.phase, 'error')
  assert.match(controller.state.error ?? '', /Se denegó el acceso al micrófono/)
  assert.equal(arbiter.owner, null)
})

test('una caída del motor durante la sesión la deja en error', async () => {
  const { host, controller } = setup()
  await controller.start()
  host.emit('crashed', { exitCode: 1, restartInMs: 250 })
  assert.equal(controller.state.phase, 'error')
})

test('detener termina la sesión, libera el motor y es idempotente', async () => {
  const { host, controller, arbiter, advance } = setup()
  await controller.start()
  advance(90_000)
  await controller.stop()
  await controller.stop()
  assert.equal(controller.state.phase, 'ended')
  assert.equal(controller.state.endedAt! - controller.state.startedAt!, 90_000)
  assert.equal(arbiter.owner, null)
  assert.equal(host.sent.filter((c) => c.type === 'stop').length, 1)
})

test('cerrar la ventana vuelve a reposo', async () => {
  const { controller } = setup()
  await controller.start()
  await controller.reset()
  assert.equal(controller.state.phase, 'idle')
  assert.equal(controller.state.startedAt, null)
})

test('para el escritor, la sesión dura de Iniciar a Detener y solo lleva el original', async () => {
  const { host, controller } = setup()
  const source = controller.asTranscriptSource()
  const states: boolean[] = []
  const texts: unknown[] = []
  source.on('state', (s) => states.push(s.running))
  source.on('text', (t) => texts.push(t))
  await controller.start()
  host.emit('event', subtitle('hola', true))
  await controller.pause()
  assert.equal(source.state.running, true, 'pausar no termina la sesión de guardado')
  await controller.stop()
  assert.equal(states.at(-1), false)
  assert.deepEqual(texts, [{ original: 'hola', lang: 'es', translations: [], final: true }])
})

test('transcriptionErrorText traduce los motivos conocidos y conserva el resto', () => {
  assert.equal(transcriptionErrorText('capture', 'device busy'), 'No se pudo capturar el audio: device busy')
  assert.match(transcriptionErrorText('model', 'missing models: stt-whisper-base'), /modelo de voz/)
})
