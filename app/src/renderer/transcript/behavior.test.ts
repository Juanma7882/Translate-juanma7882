import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { keyCommand, nearBottom, sourceFromValue, sourceValue } from './behavior.ts'
import type { KeyInput } from './behavior.ts'

const key = (patch: Partial<KeyInput>): KeyInput => ({
  key: ' ',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  targetTag: 'BODY',
  hasSelection: false,
  ...patch,
})

describe('autodesplazamiento', () => {
  test('sigue el texto si se está a menos de 48 px del final', () => {
    assert.equal(nearBottom(560, 400, 1000), true)
    assert.equal(nearBottom(553, 400, 1000), true)
    assert.equal(nearBottom(552, 400, 1000), false)
    assert.equal(nearBottom(100, 400, 1000), false, 'el usuario subió a leer')
  })
})

describe('teclado de la ventana', () => {
  test('Espacio es la acción principal fuera de los controles', () => {
    assert.equal(keyCommand(key({})), 'primary')
    assert.equal(keyCommand(key({ targetTag: 'SELECT' })), null, 'con el foco en un selector no se roba')
    assert.equal(keyCommand(key({ targetTag: 'BUTTON' })), null, 'el botón enfocado se activa solo')
    assert.equal(keyCommand(key({ hasSelection: true })), null)
  })

  test('Fin va al final', () => {
    assert.equal(keyCommand(key({ key: 'End' })), 'end')
    assert.equal(keyCommand(key({ key: 'End', targetTag: 'SELECT' })), null)
  })

  test('Ctrl/Cmd+Shift+C copia todo', () => {
    assert.equal(keyCommand(key({ key: 'C', ctrlKey: true, shiftKey: true })), 'copy')
    assert.equal(keyCommand(key({ key: 'c', metaKey: true, shiftKey: true })), 'copy')
    assert.equal(keyCommand(key({ key: 'c', ctrlKey: true })), null, 'Ctrl+C normal copia la selección')
  })

  test('Ctrl/Cmd con = y - cambian el tamaño de letra', () => {
    assert.equal(keyCommand(key({ key: '=', ctrlKey: true })), 'font-up')
    assert.equal(keyCommand(key({ key: '+', metaKey: true })), 'font-up')
    assert.equal(keyCommand(key({ key: '-', ctrlKey: true })), 'font-down')
  })

  test('otras teclas se dejan al navegador', () => {
    assert.equal(keyCommand(key({ key: 'a' })), null)
    assert.equal(keyCommand(key({ key: ' ', altKey: true })), null)
  })
})

describe('valor de la fuente en el selector', () => {
  test('ida y vuelta de las tres fuentes', () => {
    for (const source of [{ kind: 'system' }, { kind: 'microphone' }, { kind: 'app', program: 'zoom.exe' }] as const) {
      assert.deepEqual(sourceFromValue(sourceValue(source)), source)
    }
    assert.deepEqual(sourceFromValue('app:'), { kind: 'system' })
    assert.deepEqual(sourceFromValue('otra cosa'), { kind: 'system' })
  })
})
