import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { duration, IDLE_TRANSCRIPTION, transcriptionView } from './transcript-view-model.ts'
import type { TranscriptionState } from './transcript-view-model.ts'

const NOW = 1_000_000_000
const state = (patch: Partial<TranscriptionState>): TranscriptionState => ({ ...IDLE_TRANSCRIPTION, modelReady: true, ...patch })
const view = (s: TranscriptionState, lines = 0) => transcriptionView({ state: s, lines, langName: 'Español', now: NOW })

describe('vista de la ventana de Transcripción (una prueba por fila de la tabla de estados)', () => {
  test('sin modelo: aviso con «Abrir Idiomas» e Iniciar deshabilitado', () => {
    const v = view(state({ modelReady: false }))
    assert.deepEqual(v.banner, { kind: 'models', text: 'Falta el modelo de voz de Español', action: { label: 'Abrir Idiomas', command: 'openLanguages' } })
    assert.deepEqual(v.primary, { label: 'Iniciar', action: 'start', enabled: false })
    assert.equal(v.emptyHint, null)
  })

  test('mientras se consulta el modelo, Iniciar espera deshabilitado y sin aviso', () => {
    const v = view(state({ modelReady: null }))
    assert.equal(v.banner, null)
    assert.equal(v.primary.enabled, false)
  })

  test('en reposo y vacío: indicación inicial, Iniciar habilitado, sin Detener', () => {
    const v = view(state({}))
    assert.equal(v.status, 'En reposo')
    assert.equal(v.emptyHint, 'Elige fuente e idioma y pulsa Iniciar')
    assert.deepEqual(v.primary, { label: 'Iniciar', action: 'start', enabled: true })
    assert.equal(v.showStop, false)
    assert.equal(v.pickersLocked, false)
  })

  test('transcribiendo: indicador activo, duración, Pausar, Detener y selectores bloqueados', () => {
    const v = view(state({ phase: 'running', startedAt: NOW - 751_000 }), 3)
    assert.equal(v.status, 'Transcribiendo · 00:12:31')
    assert.equal(v.live, true)
    assert.deepEqual(v.primary, { label: 'Pausar', action: 'pause', enabled: true })
    assert.equal(v.showStop, true)
    assert.equal(v.pickersLocked, true)
    assert.equal(v.banner, null)
  })

  test('con el micrófono abierto se indica «en uso»; en pausa ya no', () => {
    assert.equal(view(state({ phase: 'running', startedAt: NOW, microphone: true })).micInUse, true)
    assert.equal(view(state({ phase: 'paused', startedAt: NOW, microphone: true })).micInUse, false)
  })

  test('en pausa: aviso de que no se transcribe, Reanudar y selectores bloqueados', () => {
    const v = view(state({ phase: 'paused', startedAt: NOW - 5000 }))
    assert.equal(v.status, 'En pausa · 00:00:05')
    assert.deepEqual(v.banner, { kind: 'paused', text: 'En pausa: lo que se diga ahora no se transcribe', action: null })
    assert.deepEqual(v.primary, { label: 'Reanudar', action: 'resume', enabled: true })
    assert.equal(v.pickersLocked, true)
  })

  test('error: motivo con Reintentar, Detener visible y el historial se conserva', () => {
    const v = view(state({ phase: 'error', startedAt: NOW - 1000, error: 'Se desconectó el micrófono' }), 7)
    assert.deepEqual(v.banner, { kind: 'error', text: 'Se desconectó el micrófono', action: { label: 'Reintentar', command: 'retry' } })
    assert.deepEqual(v.primary, { label: 'Reintentar', action: 'retry', enabled: true })
    assert.equal(v.showStop, true)
    assert.equal(v.pickersLocked, false)
  })

  test('sesión terminada: resumen con líneas y duración y «Nueva sesión»', () => {
    const v = view(state({ phase: 'ended', startedAt: NOW - 200_000, endedAt: NOW - 20_000 }), 12)
    assert.equal(v.summary, 'Sesión terminada · 12 líneas · 3 min')
    assert.deepEqual(v.primary, { label: 'Nueva sesión', action: 'start', enabled: true })
    assert.equal(v.showStop, false)
    assert.equal(view(state({ phase: 'ended', startedAt: NOW - 30_000, endedAt: NOW }), 1).summary, 'Sesión terminada · 1 línea · 30 s')
  })

  test('iniciando: Pausar deshabilitado y selectores bloqueados', () => {
    const v = view(state({ phase: 'starting', startedAt: NOW }))
    assert.equal(v.status, 'Iniciando…')
    assert.equal(v.primary.enabled, false)
    assert.equal(v.pickersLocked, true)
  })

  test('el aviso de modelo no tapa una sesión en marcha', () => {
    assert.equal(view(state({ phase: 'running', startedAt: NOW, modelReady: false })).banner, null)
  })

  test('duration: segundos bajo un minuto, minutos redondeados', () => {
    assert.equal(duration(0), '0 s')
    assert.equal(duration(59_000), '59 s')
    assert.equal(duration(90_000), '2 min')
  })
})
