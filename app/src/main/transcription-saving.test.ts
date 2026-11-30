// El guardado de la transcripción (ADR 0011) con las sesiones del módulo Transcripción: misma sesión
// de archivos entre pausa y reanudación, archivos nuevos en cada sesión y solo el texto original.

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import type { Command } from '../shared/protocol.ts'
import { applyPatch, defaultSettings } from '../shared/settings.ts'
import type { Settings } from '../shared/settings.ts'
import type { EngineHost } from './engine-host.ts'
import { SessionArbiter } from './session-arbiter.ts'
import type { SettingsStore } from './settings-store.ts'
import { bindTranscript } from './transcript-session.ts'
import { TranscriptWriter } from './transcript-writer.ts'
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

function setup(enabled: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'tr-transcription-'))
  const result = applyPatch(defaultSettings(), { transcript: { enabled, dir }, transcription: { from: 'es' } })
  assert.ok(result.ok)
  const current: Settings = result.settings
  const settings = { get: () => structuredClone(current), onChange: () => () => undefined }
  const host = new FakeHost()
  let now = 0
  const controller = new TranscriptionController({
    host: host as unknown as EngineHost,
    settings: settings as unknown as SettingsStore,
    arbiter: new SessionArbiter(),
    configure: () => Promise.resolve(),
    modelReady: () => Promise.resolve(true),
    now: () => now,
  })
  const writer = new TranscriptWriter({ settings, now: () => now, clock: () => new Date(2026, 10, 19, 10, 2, 0) })
  bindTranscript(controller.asTranscriptSource(), writer)
  const say = (text: string, at: number) => {
    now = at
    host.emit('event', { name: 'subtitle', payload: { original: text, translations: [], isFinal: true, timestampMs: 0 } })
  }
  return { dir, controller, writer, say, files: () => readdirSync(dir).sort(), read: (name: string) => readFileSync(join(dir, name), 'utf8') }
}

const BASE = 'transcripcion-2026-11-19_10-02-00'

test('pausar y reanudar sigue en los mismos archivos; detener y volver a iniciar crea otros', async () => {
  const t = setup(true)
  await t.controller.start()
  t.say('Buenos días', 1000)
  await t.controller.pause()
  await t.controller.resume()
  t.say('Hoy vemos derivadas', 5000)
  await t.controller.stop()
  await t.writer.sessionEnded()
  assert.deepEqual(t.files(), [`${BASE}.srt`, `${BASE}.txt`])
  const txt = t.read(`${BASE}.txt`)
  assert.match(txt, /\[00:00:01\] \[es\] Buenos días\n\n\[00:00:05\] \[es\] Hoy vemos derivadas/)
  assert.doesNotMatch(txt, /\[en\]/, 'sin traducciones')

  await t.controller.start()
  t.say('Segunda sesión', 9000)
  await t.controller.stop()
  await t.writer.sessionEnded()
  assert.equal(t.files().filter((f) => f.endsWith('.txt')).length, 2)
})

test('con el guardado apagado no se crea ningún archivo', async () => {
  const t = setup(false)
  await t.controller.start()
  t.say('nada a disco', 1000)
  await t.controller.stop()
  await t.writer.sessionEnded()
  assert.deepEqual(t.files(), [])
})
