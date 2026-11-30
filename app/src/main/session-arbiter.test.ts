import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { SessionArbiter } from './session-arbiter.ts'

describe('una sesión a la vez', () => {
  test('con el motor libre, reclamar no detiene a nadie', async () => {
    const arbiter = new SessionArbiter()
    let stopped = 0
    arbiter.register('translation', async () => void stopped++)
    assert.equal(await arbiter.claim('transcription'), null)
    assert.equal(arbiter.owner, 'transcription')
    assert.equal(stopped, 0)
  })

  test('reclamar con el otro en marcha lo detiene antes de volver y dice quién era', async () => {
    const arbiter = new SessionArbiter()
    const order: string[] = []
    arbiter.register('translation', async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
      order.push('traducción detenida')
    })
    await arbiter.claim('translation')
    assert.equal(await arbiter.claim('transcription'), 'translation')
    order.push('transcripción arranca')
    assert.deepEqual(order, ['traducción detenida', 'transcripción arranca'])
    assert.equal(arbiter.owner, 'transcription')
  })

  test('volver a reclamar lo propio no detiene nada', async () => {
    const arbiter = new SessionArbiter()
    let stopped = 0
    arbiter.register('transcription', async () => void stopped++)
    await arbiter.claim('transcription')
    assert.equal(await arbiter.claim('transcription'), null)
    assert.equal(stopped, 0)
  })

  test('los eventos van solo al dueño; nadie los atiende mientras el anterior se detiene', async () => {
    const arbiter = new SessionArbiter()
    const seen: [boolean, boolean][] = []
    arbiter.register('translation', async () => {
      seen.push([arbiter.accepts('translation'), arbiter.accepts('transcription')])
    })
    await arbiter.claim('translation')
    assert.equal(arbiter.accepts('translation'), true)
    assert.equal(arbiter.accepts('transcription'), false)
    await arbiter.claim('transcription')
    assert.deepEqual(seen, [[false, false]])
    assert.equal(arbiter.accepts('transcription'), true)
    assert.equal(arbiter.accepts('translation'), false)
  })

  test('liberar deja el motor libre y, sin dueño, los eventos siguen yendo a la traducción', async () => {
    const arbiter = new SessionArbiter()
    await arbiter.claim('transcription')
    arbiter.release('translation') // no era el dueño: sin efecto
    assert.equal(arbiter.owner, 'transcription')
    arbiter.release('transcription')
    assert.equal(arbiter.owner, null)
    assert.equal(arbiter.accepts('translation'), true)
    assert.equal(arbiter.accepts('transcription'), false)
  })

  test('si detener al anterior falla, el reclamo falla y los eventos vuelven a fluir', async () => {
    const arbiter = new SessionArbiter()
    arbiter.register('translation', async () => {
      throw new Error('el motor no respondió')
    })
    await arbiter.claim('translation')
    await assert.rejects(arbiter.claim('transcription'))
    assert.equal(arbiter.accepts('translation'), true, 'no queda bloqueado en «cambiando»')
  })
})
