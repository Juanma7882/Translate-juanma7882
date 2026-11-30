import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { AudioSourcesInfo } from '../../shared/ipc.ts'
import { sourceOptions } from './home.ts'
import { REFRESH_MS, startSourcePoll } from './source-poll.ts'
import type { SourcePollDeps } from './source-poll.ts'

const apps = (...names: string[]): AudioSourcesInfo => ({ supported: true, apps: names.map((name, i) => ({ id: i + 1, name })) })

/** Reloj y visibilidad manuales: `tick()` dispara el intervalo y `show()`/`hide()` la visibilidad. */
function rig(responses: Array<AudioSourcesInfo | Error | Promise<AudioSourcesInfo>>) {
  let tickFn: (() => void) | null = null
  let visibilityFn: (() => void) | null = null
  let hidden = false
  let cleared = false
  let calls = 0
  const lists: AudioSourcesInfo[] = []
  let failures = 0
  const deps: SourcePollDeps = {
    list: async () => {
      calls++
      const next = responses.shift() ?? apps()
      if (next instanceof Error) throw next
      return next
    },
    onList: (info) => lists.push(info),
    onFailure: () => failures++,
    isHidden: () => hidden,
    setInterval: (fn, ms) => {
      assert.equal(ms, REFRESH_MS)
      tickFn = fn
      return 'timer'
    },
    clearInterval: (handle) => {
      assert.equal(handle, 'timer')
      cleared = true
    },
    onVisibilityChange: (fn) => {
      visibilityFn = fn
      return () => {
        visibilityFn = null
      }
    },
  }
  const poll = startSourcePoll(deps)
  const settle = () => new Promise((r) => setImmediate(r))
  return {
    poll,
    lists,
    get calls() {
      return calls
    },
    get failures() {
      return failures
    },
    get cleared() {
      return cleared
    },
    get listening() {
      return visibilityFn !== null
    },
    tick: async () => {
      tickFn?.()
      await settle()
    },
    hide: () => {
      hidden = true
    },
    show: async () => {
      hidden = false
      visibilityFn?.()
      await settle()
    },
    settle,
  }
}

test('consulta al arrancar y en cada intervalo: una aplicación que empieza a sonar aparece', async () => {
  const r = rig([apps(), apps('firefox.exe')])
  await r.settle()
  assert.deepEqual(r.lists.at(-1), apps())
  await r.tick()
  const { options } = sourceOptions(r.lists.at(-1)!, { kind: 'system' })
  assert.deepEqual(
    options.map((o) => o.label),
    ['Todo el sistema', 'firefox.exe'],
  )
})

test('la que se cierra desaparece de la lista, salvo que sea la elegida', async () => {
  const r = rig([apps('firefox.exe', 'discord.exe'), apps('discord.exe')])
  await r.settle()
  await r.tick()
  const latest = r.lists.at(-1)!
  assert.deepEqual(
    sourceOptions(latest, { kind: 'system' }).options.map((o) => o.value),
    ['system', 'app:discord.exe'],
  )
  assert.deepEqual(
    sourceOptions(latest, { kind: 'app', program: 'firefox.exe' }).options.map((o) => o.label),
    ['Todo el sistema', 'discord.exe', 'firefox.exe (no está sonando)'],
  )
})

test('con la ventana oculta no consulta y al volver a verse consulta enseguida', async () => {
  const r = rig([apps('a.exe'), apps('b.exe')])
  await r.settle()
  r.hide()
  await r.tick()
  assert.equal(r.calls, 1)
  await r.show()
  assert.equal(r.calls, 2)
  assert.deepEqual(r.lists.at(-1), apps('b.exe'))
})

test('no solapa consultas: un intervalo con otra en curso se salta', async () => {
  let release: (v: AudioSourcesInfo) => void = () => undefined
  const slow = new Promise<AudioSourcesInfo>((resolve) => (release = resolve))
  const r = rig([slow, apps('x.exe')])
  await r.tick()
  await r.tick()
  assert.equal(r.calls, 1)
  release(apps('slow.exe'))
  await r.settle()
  await r.tick()
  assert.equal(r.calls, 2)
})

test('un fallo avisa sin borrar la última lista y el siguiente acierto la renueva', async () => {
  const r = rig([apps('a.exe'), new Error('boom'), apps('b.exe')])
  await r.settle()
  await r.tick()
  assert.equal(r.failures, 1)
  assert.equal(r.lists.length, 1)
  await r.tick()
  assert.equal(r.lists.length, 2)
})

test('stop limpia el intervalo y la visibilidad, y descarta la respuesta en curso', async () => {
  let release: (v: AudioSourcesInfo) => void = () => undefined
  const pending = new Promise<AudioSourcesInfo>((resolve) => (release = resolve))
  const r = rig([pending])
  r.poll.stop()
  assert.ok(r.cleared)
  assert.ok(!r.listening)
  release(apps('late.exe'))
  await r.settle()
  assert.equal(r.lists.length, 0)
  await r.poll.refresh()
  assert.equal(r.calls, 1, 'tras stop no se consulta más')
  r.poll.stop()
})
