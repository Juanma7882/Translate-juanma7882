import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { applyPatch, defaultSettings, parseSettings } from './settings.ts'
import { exportSettings, importSettings } from './settings-transfer.ts'

describe('ajustes del módulo Transcripción', () => {
  test('por defecto: todo el sistema, letra 18, sin fijar encima y atajo Ctrl+Shift+L', () => {
    const settings = defaultSettings()
    assert.deepEqual(settings.transcription, { from: 'en', source: { kind: 'system' }, fontSize: 18, alwaysOnTop: false })
    assert.equal(settings.shortcuts.toggleTranscription, 'CommandOrControl+Shift+L')
  })

  test('un archivo antiguo sin la sección ni el atajo toma los valores por defecto sin avisos', () => {
    const { transcription: _t, shortcuts, ...old } = defaultSettings()
    const { toggleTranscription: _s, ...oldShortcuts } = shortcuts
    const { settings, warnings } = parseSettings({ ...old, shortcuts: oldShortcuts })
    assert.deepEqual(warnings, [])
    assert.deepEqual(settings.transcription, defaultSettings().transcription)
    assert.equal(settings.shortcuts.toggleTranscription, 'CommandOrControl+Shift+L')
  })

  test('acepta el micrófono y una aplicación por nombre de programa', () => {
    const mic = applyPatch(defaultSettings(), { transcription: { source: { kind: 'microphone' } } })
    assert.ok(mic.ok)
    assert.deepEqual(mic.settings.transcription.source, { kind: 'microphone' })
    const app = applyPatch(mic.settings, { transcription: { source: { kind: 'app', program: 'firefox.exe' } } })
    assert.ok(app.ok)
    assert.deepEqual(app.settings.transcription.source, { kind: 'app', program: 'firefox.exe' })
  })

  test('una fuente inválida vuelve a «todo el sistema» con aviso', () => {
    const { settings, warnings } = parseSettings({ ...defaultSettings(), transcription: { source: { kind: 'microphone', id: 3 } } })
    assert.deepEqual(settings.transcription.source, { kind: 'system' })
    assert.ok(warnings.includes('invalid transcription.source'))
    const viaPatch = applyPatch(defaultSettings(), { transcription: { source: { kind: 'app', program: 'C:\\x.exe' } } })
    assert.equal(viaPatch.ok, false)
  })

  test('el tamaño de letra fuera de 14 a 32 vuelve a 18', () => {
    for (const fontSize of [10, 40, 17.5]) {
      const { settings, warnings } = parseSettings({ ...defaultSettings(), transcription: { fontSize } })
      assert.equal(settings.transcription.fontSize, 18)
      assert.ok(warnings.includes('invalid transcription.fontSize'), String(fontSize))
    }
  })

  test('el idioma de la transcripción es independiente del de la traducción', () => {
    const result = applyPatch(defaultSettings(), { transcription: { from: 'es' } })
    assert.ok(result.ok)
    assert.equal(result.settings.transcription.from, 'es')
    assert.equal(result.settings.from, 'en')
    assert.deepEqual(result.settings.targets, ['es'])
  })

  test('se exporta (sin identificadores de proceso) y se importa', () => {
    const changed = applyPatch(defaultSettings(), {
      transcription: { from: 'es', source: { kind: 'app', program: 'zoom.exe' }, fontSize: 24, alwaysOnTop: true },
    })
    assert.ok(changed.ok)
    const exported = exportSettings(changed.settings)
    assert.deepEqual(exported.settings.transcription, { from: 'es', source: { kind: 'app', program: 'zoom.exe' }, fontSize: 24, alwaysOnTop: true })
    const imported = importSettings(JSON.stringify(exported), defaultSettings())
    assert.ok(imported.ok)
    assert.deepEqual(imported.settings.transcription, changed.settings.transcription)
  })
})
