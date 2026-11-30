import assert from 'node:assert/strict'
import { test } from 'node:test'

import { trayTemplate, trayTooltip } from './tray-menu.ts'
import type { TrayActions } from './tray-menu.ts'

function actions(calls: string[]): TrayActions {
  const record = (name: string) => () => void calls.push(name)
  return {
    chooseRegion: record('choose'),
    translateLast: record('last'),
    togglePause: record('pause'),
    setMode: record('mode'),
    setTranscript: record('transcript'),
    openTranscription: record('transcription'),
    stop: record('stop'),
    openSettings: record('settings'),
    quit: record('quit'),
  }
}

const item = (template: ReturnType<typeof trayTemplate>, prefix: string) => template.find((i) => i.label?.startsWith(prefix))!

test('en reposo solo se puede elegir, traducir la última región, abrir ajustes y salir', () => {
  const template = trayTemplate({ running: false, paused: false, mode: null, phase: 'idle' as const }, true, actions([]))
  assert.equal(item(template, 'Pausar').enabled, false)
  assert.equal(item(template, 'Detener').enabled, false)
  assert.equal(item(template, 'Traducir').enabled, true)
  assert.equal(item(trayTemplate({ running: false, paused: false, mode: null, phase: 'idle' as const }, false, actions([])), 'Traducir').enabled, false)
})

test('en marcha se puede pausar y detener; en pausa el elemento pasa a "Reanudar"', () => {
  const running = trayTemplate({ running: true, paused: false, mode: 'text' as const, phase: 'running' as const }, true, actions([]))
  assert.equal(item(running, 'Pausar').enabled, true)
  assert.equal(item(running, 'Traducir').enabled, false)
  const paused = trayTemplate({ running: true, paused: true, mode: 'text' as const, phase: 'paused' as const }, true, actions([]))
  assert.ok(item(paused, 'Reanudar'))
  assert.ok(!paused.some((i) => i.label === 'Pausar'))
})

test('cada elemento invoca su acción', () => {
  const calls: string[] = []
  const template = trayTemplate({ running: true, paused: false, mode: 'text' as const, phase: 'running' as const }, true, actions(calls))
  for (const prefix of ['Elegir', 'Traducir', 'Pausar', 'Detener', 'Ajustes', 'Salir']) {
    ;(item(template, prefix).click as () => void)()
  }
  assert.deepEqual(calls, ['choose', 'last', 'pause', 'stop', 'settings', 'quit'])
})

test('la descripción de la bandeja refleja el estado', () => {
  assert.match(trayTooltip({ running: false, paused: false, mode: null, phase: 'idle' as const }), /reposo/)
  assert.match(trayTooltip({ running: true, paused: false, mode: 'text' as const, phase: 'running' as const }), /traduciendo/)
  assert.match(trayTooltip({ running: true, paused: true, mode: 'text' as const, phase: 'paused' as const }), /pausa/)
})

test('el submenú "Modo" marca el modo elegido y cada opción lo cambia', () => {
  const modes: string[] = []
  const calls = actions([])
  calls.setMode = (mode) => void modes.push(mode)
  const template = trayTemplate({ running: false, paused: false, mode: null, phase: 'idle' as const }, true, calls, 'text')
  const submenu = item(template, 'Modo').submenu as Electron.MenuItemConstructorOptions[]
  assert.deepEqual(submenu.map((i) => [i.label, i.checked]), [['Automático', false], ['Solo texto', true], ['Solo audio', false]])
  for (const option of submenu) (option.click as () => void)()
  assert.deepEqual(modes, ['auto', 'text', 'audio'])
})

test('en modo audio se puede traducir sin región guardada', () => {
  const idle = { running: false, paused: false, mode: null, phase: 'idle' as const }
  assert.equal(item(trayTemplate(idle, false, actions([]), 'audio'), 'Traducir').enabled, true)
  assert.equal(item(trayTemplate(idle, false, actions([]), 'auto'), 'Traducir').enabled, false)
})

test('el tooltip incluye el modo activo', () => {
  assert.match(trayTooltip({ running: true, paused: false, mode: 'audio' as const, phase: 'running' as const }), /audio/)
  assert.match(trayTooltip({ running: true, paused: false, mode: 'text' as const, phase: 'running' as const }), /texto/)
  assert.match(trayTooltip({ running: true, paused: true, mode: 'audio' as const, phase: 'paused' as const }), /pausa.*audio/)
})

test('la casilla de transcripción refleja el ajuste, se deshabilita sin carpeta y alterna el valor', () => {
  const idle = { running: false, paused: false, mode: null, phase: 'idle' as const }
  const values: boolean[] = []
  const calls = actions([])
  calls.setTranscript = (enabled) => void values.push(enabled)

  const noDir = item(trayTemplate(idle, true, calls, 'auto', { enabled: false, hasDir: false, saving: false }), 'Guardar transcripción')
  assert.equal(noDir.type, 'checkbox')
  assert.equal(noDir.enabled, false)
  assert.match(noDir.label!, /elige carpeta/)

  const off = item(trayTemplate(idle, true, calls, 'auto', { enabled: false, hasDir: true, saving: false }), 'Guardar transcripción')
  assert.equal(off.enabled, true)
  assert.equal(off.checked, false)
  ;(off.click as () => void)()

  const running = { running: true, paused: false, mode: 'audio' as const, phase: 'running' as const }
  const on = item(trayTemplate(running, true, calls, 'auto', { enabled: true, hasDir: true, saving: true }), 'Guardar transcripción')
  assert.equal(on.checked, true)
  assert.match(on.label!, /guardando/)
  ;(on.click as () => void)()
  assert.deepEqual(values, [true, false])
})

test('el tooltip avisa mientras se guarda la transcripción', () => {
  const running = { running: true, paused: false, mode: 'audio' as const, phase: 'running' as const }
  assert.match(trayTooltip(running, true), /guardando transcripción/)
  assert.doesNotMatch(trayTooltip(running), /transcripción/)
})

test('al iniciar no se ofrece traducir otra vez y el tooltip lo dice; en espera nombra el estado', () => {
  const starting = { running: false, paused: false, mode: null, phase: 'starting' as const }
  assert.equal(item(trayTemplate(starting, true, actions([])), 'Traducir').enabled, false)
  assert.match(trayTooltip(starting), /iniciando/)
  const waiting = { running: true, paused: false, mode: 'audio' as const, phase: 'waiting' as const, waitingFor: 'firefox.exe' }
  assert.match(trayTooltip(waiting), /espera/)
  assert.equal(item(trayTemplate(waiting, true, actions([])), 'Detener').enabled, true)
})

test('«Transcripción…» abre la ventana e indica si transcribe o usa el micrófono', () => {
  const idle = { running: false, paused: false, mode: null, phase: 'idle' as const }
  const calls: string[] = []
  const closed = trayTemplate(idle, true, actions(calls))
  ;(item(closed, 'Transcripción…').click as () => void)()
  assert.deepEqual(calls, ['transcription'])
  assert.ok(item(trayTemplate(idle, true, actions([]), 'auto', undefined, { active: true, microphone: false }), 'Transcripción (transcribiendo)'))
  assert.ok(item(trayTemplate(idle, true, actions([]), 'auto', undefined, { active: true, microphone: true }), 'Transcripción (micrófono en uso)'))
})

test('el tooltip dice que se transcribe y si el micrófono está en uso', () => {
  const idle = { running: false, paused: false, mode: null, phase: 'idle' as const }
  assert.equal(trayTooltip(idle, false, { active: true, microphone: true }), 'Traductor · transcribiendo (micrófono en uso)')
  assert.equal(trayTooltip(idle, true, { active: true, microphone: false }), 'Traductor · transcribiendo · guardando transcripción')
  assert.equal(trayTooltip(idle), 'Traductor · en reposo')
})
