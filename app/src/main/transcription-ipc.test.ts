import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'

import { Channel } from '../shared/ipc.ts'
import type { Command } from '../shared/protocol.ts'
import { applyPatch, defaultSettings } from '../shared/settings.ts'
import type { Settings } from '../shared/settings.ts'
import type { EngineHost } from './engine-host.ts'
import { SessionArbiter } from './session-arbiter.ts'
import { guardedHandle } from './session-ipc.ts'
import type { SettingsStore } from './settings-store.ts'
import { MAX_COPY_CHARS, registerTranscriptionIpc, TRANSCRIPTION_CHANNELS } from './transcription-ipc.ts'
import { TranscriptionController } from './transcription-controller.ts'

class FakeHost extends EventEmitter {
  isReady = true
  sent: Command[] = []
  whenReady = () => Promise.resolve()
  send = async (command: Command) => {
    this.sent.push(command)
    return undefined
  }
}

function setup() {
  const handlers = new Map<string, (event: { sender: unknown }, ...args: unknown[]) => unknown>()
  const registry = {
    handle: (channel: string, listener: (event: { sender: unknown }, ...args: unknown[]) => unknown) => void handlers.set(channel, listener),
    removeHandler: (channel: string) => void handlers.delete(channel),
  }
  const transcriptWindow = { id: 'transcript' }
  let current: Settings = defaultSettings()
  const listeners = new Set<(s: Settings) => void>()
  const settings = {
    get: () => structuredClone(current),
    update: (patch: unknown) => {
      const result = applyPatch(current, patch)
      if (result.ok) {
        current = result.settings
        for (const l of listeners) l(structuredClone(current))
      }
      return result
    },
    onChange: (l: (s: Settings) => void) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  } as unknown as SettingsStore
  const host = new FakeHost()
  const controller = new TranscriptionController({
    host: host as unknown as EngineHost,
    settings,
    arbiter: new SessionArbiter(),
    configure: () => Promise.resolve(),
    modelReady: () => Promise.resolve(true),
  })
  const sent: [string, unknown[]][] = []
  const clipboard: string[] = []
  let closed = 0
  const dispose = registerTranscriptionIpc({
    handle: guardedHandle(registry, () => transcriptWindow),
    removeHandler: registry.removeHandler,
    toWindow: (channel, ...payload) => void sent.push([channel, payload]),
    controller,
    settings,
    languages: () => Promise.resolve([{ code: 'es', name: 'español' }]),
    listSources: () => Promise.resolve({ supported: true, apps: [] }),
    saving: () => ({ saving: false, enabled: true }),
    onSaving: () => () => undefined,
    writeClipboard: (text) => void clipboard.push(text),
    openLanguages: () => Promise.resolve(),
    closeWindow: () => void closed++,
  })
  const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({ sender: transcriptWindow }, ...args)
  const invokeFrom = (sender: unknown, channel: string, ...args: unknown[]) => handlers.get(channel)!({ sender }, ...args)
  return { handlers, host, controller, sent, clipboard, invoke, invokeFrom, dispose, settings, closed: () => closed }
}

test('solo la ventana de Transcripción puede invocar sus canales', async () => {
  const t = setup()
  assert.throws(() => t.invokeFrom({ id: 'settings' }, Channel.transcriptionStart), /unauthorized sender/)
  assert.equal(t.host.sent.length, 0)
})

test('init entrega preferencias, idiomas, estado y guardado', async () => {
  const t = setup()
  const init = (await t.invoke(Channel.transcriptionInit)) as Record<string, unknown>
  assert.deepEqual(init['languages'], [{ code: 'es', name: 'español' }])
  assert.deepEqual(init['settings'], defaultSettings().transcription)
  assert.equal((init['state'] as { phase: string }).phase, 'idle')
  assert.equal(init['savingEnabled'], true)
})

test('cambiar preferencias se guarda y se avisa a la ventana; claves ajenas se rechazan', async () => {
  const t = setup()
  assert.deepEqual(await t.invoke(Channel.transcriptionUpdate, { fontSize: 24, alwaysOnTop: true }), { ok: true })
  assert.equal(t.settings.get().transcription.fontSize, 24)
  assert.ok(t.sent.some(([channel]) => channel === Channel.transcriptionSettings))
  assert.deepEqual(await t.invoke(Channel.transcriptionUpdate, { targets: ['fr'] }), { ok: false })
  assert.deepEqual(await t.invoke(Channel.transcriptionUpdate, { fontSize: 99 }), { ok: false })
})

test('con una sesión abierta no se cambian fuente ni idioma, pero sí la letra', async () => {
  const t = setup()
  await t.invoke(Channel.transcriptionStart)
  assert.deepEqual(await t.invoke(Channel.transcriptionUpdate, { source: { kind: 'microphone' } }), { ok: false })
  assert.deepEqual(await t.invoke(Channel.transcriptionUpdate, { from: 'es' }), { ok: false })
  assert.deepEqual(await t.invoke(Channel.transcriptionUpdate, { fontSize: 20 }), { ok: true })
})

test('copiar va al portapapeles y rechaza lo que no es texto o es enorme', async () => {
  const t = setup()
  await t.invoke(Channel.transcriptionCopy, '00:00:01  hola')
  assert.deepEqual(t.clipboard, ['00:00:01  hola'])
  await assert.rejects(async () => t.invoke(Channel.transcriptionCopy, 42))
  await assert.rejects(async () => t.invoke(Channel.transcriptionCopy, 'x'.repeat(MAX_COPY_CHARS + 1)))
  assert.equal(t.clipboard.length, 1)
})

test('el estado y los subtítulos del controlador llegan a la ventana', async () => {
  const t = setup()
  await t.invoke(Channel.transcriptionStart)
  t.host.emit('event', { name: 'subtitle', payload: { original: 'hola', translations: [], isFinal: true, timestampMs: 0 } })
  const channels = t.sent.map(([channel]) => channel)
  assert.ok(channels.includes(Channel.transcriptionState))
  assert.ok(channels.includes(Channel.transcriptionLine))
})

test('cerrar detiene la sesión, vuelve a reposo y cierra la ventana', async () => {
  const t = setup()
  await t.invoke(Channel.transcriptionStart)
  await t.invoke(Channel.transcriptionClose)
  assert.equal(t.controller.state.phase, 'idle')
  assert.equal(t.closed(), 1)
  assert.equal(t.host.sent.at(-1)?.type, 'stop')
})

test('retirar quita todos los canales', () => {
  const t = setup()
  t.dispose()
  for (const channel of TRANSCRIPTION_CHANNELS) assert.equal(t.handlers.has(channel), false, channel)
})
