import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { clock, PARAGRAPH_GAP_MS, TranscriptHistory } from './transcript-history.ts'

describe('historial de la transcripción', () => {
  test('dos parciales y el final de una frase dejan una sola línea fija y ningún parcial', () => {
    const history = new TranscriptHistory()
    assert.equal(history.apply({ text: 'hola', final: false, at: 1000 }).partial, 'hola')
    assert.equal(history.apply({ text: 'hola a', final: false, at: 1500 }).partial, 'hola a')
    const change = history.apply({ text: 'hola a todos', final: true, at: 2000 })
    assert.equal(change.partial, null)
    assert.deepEqual(change.added, { id: 1, start: 1000, text: 'hola a todos', paragraph: false })
    assert.equal(history.lines.length, 1)
    assert.equal(history.partial, null)
  })

  test('los identificadores son únicos y crecientes, también después de limpiar', () => {
    const history = new TranscriptHistory()
    history.apply({ text: 'uno', final: true, at: 0 })
    history.apply({ text: 'dos', final: true, at: 100 })
    history.clear()
    history.apply({ text: 'tres', final: true, at: 200 })
    assert.deepEqual(history.lines.map((l) => l.id), [3])
  })

  test('un silencio de 8 s empieza un párrafo y uno de 2 s no', () => {
    const history = new TranscriptHistory()
    history.apply({ text: 'primera', final: true, at: 1000 })
    history.apply({ text: 'segunda', final: false, at: 3000 })
    history.apply({ text: 'segunda frase', final: true, at: 3500 })
    history.apply({ text: 'tercera', final: false, at: 3500 + 8000 })
    history.apply({ text: 'tercera frase', final: true, at: 12_000 })
    assert.deepEqual(history.lines.map((l) => l.paragraph), [false, false, true])
    assert.ok(8000 >= PARAGRAPH_GAP_MS)
  })

  test('al pasar el tope se descartan las más antiguas y se cuentan', () => {
    const history = new TranscriptHistory(3)
    for (let i = 1; i <= 5; i++) history.apply({ text: `línea ${i}`, final: true, at: i * 100 })
    assert.deepEqual(history.lines.map((l) => l.text), ['línea 3', 'línea 4', 'línea 5'])
    assert.equal(history.dropped, 2)
    history.clear()
    assert.equal(history.dropped, 0)
  })

  test('limpiar con un parcial en curso también lo quita', () => {
    const history = new TranscriptHistory()
    history.apply({ text: 'algo', final: true, at: 0 })
    history.apply({ text: 'a medias', final: false, at: 500 })
    history.clear()
    assert.equal(history.lines.length, 0)
    assert.equal(history.partial, null)
    // La frase siguiente empieza de cero (no hereda el inicio del parcial descartado).
    assert.equal(history.apply({ text: 'nueva', final: true, at: 9000 }).added?.start, 9000)
  })

  test('copiar lleva solo los finales, con hora y párrafos, nunca el parcial', () => {
    const history = new TranscriptHistory()
    history.apply({ text: 'Buenos días.', final: true, at: 4000 })
    history.apply({ text: 'Hoy vemos derivadas.', final: true, at: 7000 })
    history.apply({ text: 'La derivada', final: false, at: 26_000 })
    history.apply({ text: 'La derivada se define así.', final: true, at: 27_000 })
    history.apply({ text: 'cuando h tiende', final: false, at: 31_000 })
    assert.equal(history.toText(), '00:00:04  Buenos días.\n00:00:07  Hoy vemos derivadas.\n\n00:00:26  La derivada se define así.')
  })

  test('snapshot da la misma forma que se copia, sin compartir referencias', () => {
    const history = new TranscriptHistory()
    history.apply({ text: 'hola', final: true, at: 0 })
    const snap = history.snapshot('es')
    assert.deepEqual(snap, { lang: 'es', lines: [{ id: 1, start: 0, text: 'hola', paragraph: false }] })
    snap.lines[0]!.text = 'cambiado'
    assert.equal(history.lines[0]!.text, 'hola')
    history.toText()
    assert.deepEqual(history.snapshot('es').lines[0]!.text, 'hola')
  })

  test('un final vacío cierra la frase sin añadir línea', () => {
    const history = new TranscriptHistory()
    history.apply({ text: 'eh', final: false, at: 0 })
    const change = history.apply({ text: '   ', final: true, at: 100 })
    assert.equal(change.added, null)
    assert.equal(history.partial, null)
  })

  test('clock formatea horas, minutos y segundos', () => {
    assert.equal(clock(0), '00:00:00')
    assert.equal(clock(751_999), '00:12:31')
    assert.equal(clock(3_600_000 + 61_000), '01:01:01')
  })
})
