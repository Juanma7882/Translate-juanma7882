// Prueba de humo del módulo Transcripción (TR_SMOKE=transcript), con motores de demostración y un
// manifiesto de modelos de juguete: abrir la ventana, aviso de modelo, transcribir sin traducir, pausar,
// reanudar, copiar, limpiar, detener, una sesión a la vez, guardado y cierre con confirmación.
// Imprime solo resultados (nunca contenido). Con `TR_SMOKE_SHOT=<carpeta>` guarda una captura de la ventana.

import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { clipboard } from 'electron'
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron'

import { AppShell } from './app-shell.ts'
import type { TrayLike } from './app-shell.ts'
import type { EngineHost } from './engine-host.ts'
import type { DisplaySource } from './region-picker.ts'
import { scriptedFiles } from './settings-ipc.ts'
import { SettingsStore } from './settings-store.ts'
import { startFixture } from './smoke-settings.ts'
import type { WindowManager } from './windows.ts'

function ok(step: string): void {
  console.log(`[smoke] ok: ${step}`)
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(message)
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(condition: () => boolean | Promise<boolean>, what: string, ms = 15_000): Promise<void> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (await condition()) return
    await sleep(25)
  }
  throw new Error(`timed out waiting for ${what}`)
}

class FakeTray implements TrayLike {
  template: MenuItemConstructorOptions[] = []
  tooltip = ''
  update(template: MenuItemConstructorOptions[], tooltip: string): void {
    this.template = template
    this.tooltip = tooltip
  }
  destroy(): void {}
  click(prefix: string): void {
    const item = this.template.find((i) => i.label?.startsWith(prefix))
    if (!item || item.enabled === false) throw new Error(`el elemento "${prefix}" no está disponible en el menú`)
    ;(item.click as () => void)()
  }
}

const noShortcuts = { register: () => true, unregister: () => undefined }

export async function runTranscriptSmoke(host: EngineHost, windows: WindowManager, displays: DisplaySource): Promise<void> {
  const fixture = await startFixture()
  const modelsDir = mkdtempSync(join(tmpdir(), 'tr-transcript-models-'))
  const saveDir = mkdtempSync(join(tmpdir(), 'tr-transcript-files-'))
  const settings = new SettingsStore(join(mkdtempSync(join(tmpdir(), 'tr-transcript-')), 'settings.json'))
  settings.load()
  expect(settings.update({ engines: 'fake', mode: 'audio', transcript: { enabled: true, dir: saveDir }, transcription: { from: 'en' } }).ok, 'ajustes iniciales')

  const tray = new FakeTray()
  const shell = new AppShell({
    host,
    windows,
    settings,
    displays,
    tray,
    shortcuts: noShortcuts,
    notify: () => undefined,
    quit: () => undefined,
    files: scriptedFiles(),
    openOnStart: false,
    engineOverrides: () => ({ modelsDir, manifestPath: fixture.manifestPath }),
  })
  shell.start()
  await host.whenReady()

  try {
    // ------------------------------------------------------------------- abrir y modelo de voz
    tray.click('Transcripción…')
    await waitFor(() => windows.get('transcript') !== undefined, 'the transcription window')
    const window = windows.get('transcript') as BrowserWindow
    const js = <T>(code: string): Promise<T> => window.webContents.executeJavaScript(code) as Promise<T>
    const text = (id: string) => js<string>(`document.getElementById('${id}').textContent`)
    const hidden = (id: string) => js<boolean>(`document.getElementById('${id}').hidden`)
    const click = (id: string) => js<void>(`document.getElementById('${id}').click()`)
    const lines = () => js<number>(`document.querySelectorAll('#log .line').length`)

    await waitFor(async () => (await text('status')) === 'En reposo', 'the idle status')
    expect(shell.transcription.state.phase === 'idle', 'abrir la ventana no inicia nada')
    await waitFor(async () => !(await hidden('banner')), 'the missing model banner')
    expect((await text('banner-text')).includes('Falta el modelo de voz'), 'el aviso explica qué falta')
    expect(await js<boolean>(`document.getElementById('primary').disabled`), 'Iniciar deshabilitado sin modelo')
    ok('la ventana se abre en reposo y avisa del modelo de voz que falta')

    await shell.models.download('en', [], 'audio')
    await waitFor(async () => (await hidden('banner')) && !(await js<boolean>(`document.getElementById('primary').disabled`)), 'start to be enabled after the download')
    ok('tras descargar el modelo de voz se puede iniciar')

    // ------------------------------------------------------------------- transcribir sin traducir
    await click('primary')
    await waitFor(() => shell.transcription.state.phase === 'running', 'the session to run')
    await waitFor(async () => (await lines()) >= 2, 'two final lines', 20_000)
    expect(await js<boolean>(`document.getElementById('source').disabled && document.getElementById('lang').disabled`), 'fuente e idioma bloqueados')
    expect((await text('status')).startsWith('Transcribiendo · 00:00:'), 'la duración avanza')
    expect(await js<boolean>(`[...document.querySelectorAll('#log .line time')].every((t) => /^\\d\\d:\\d\\d:\\d\\d$/.test(t.textContent))`), 'cada línea lleva su hora')
    ok('transcribe en el historial, con hora y sin traducir')

    await click('primary')
    await waitFor(() => shell.transcription.state.phase === 'paused', 'pause')
    await waitFor(async () => (await text('banner-text')).startsWith('En pausa'), 'the paused banner')
    const before = await lines()
    await sleep(1500)
    expect((await lines()) === before, 'en pausa no llegan líneas')
    await click('primary')
    await waitFor(() => shell.transcription.state.phase === 'running', 'resume')
    await waitFor(async () => (await lines()) > before, 'new lines after resuming', 20_000)
    ok('pausar detiene el texto (con aviso) y reanudar sigue en el mismo historial')

    await click('copy')
    await waitFor(async () => (await clipboard.readText()).length > 0, 'the clipboard')
    expect(/^00:00:\d\d {2}\S/.test(await clipboard.readText()), 'el portapapeles lleva las líneas con su hora')
    expect((await text('copy')) === 'Copiado ✓', 'el botón confirma la copia')
    ok('«Copiar todo» lleva las líneas finales al portapapeles')

    await click('clear')
    await waitFor(async () => !(await hidden('confirm')), 'the clear confirmation')
    expect(/^¿Borrar \d+ líneas?\?$/.test(await text('confirm-text')), 'la confirmación dice cuántas líneas')
    await js<void>(`[...document.querySelectorAll('#confirm-buttons button')].find((b) => b.textContent === 'Borrar').click()`)
    await waitFor(async () => (await lines()) === 0, 'an empty history')
    expect(shell.transcription.state.phase === 'running', 'limpiar no detiene la sesión')
    ok('«Limpiar» pide confirmación y vacía el historial sin detener')

    await waitFor(async () => (await lines()) >= 1, 'a line after clearing', 20_000)
    await click('stop')
    await waitFor(() => shell.transcription.state.phase === 'ended', 'the session to end')
    await waitFor(async () => !(await hidden('summary')), 'the summary')
    expect(/^Sesión terminada · \d+ líneas? · \d+ s$/.test(await text('summary')), 'el resumen dice líneas y duración')
    expect((await text('primary')) === 'Nueva sesión', 'el botón principal ofrece una sesión nueva')
    const txt = readdirSync(saveDir).filter((f) => f.endsWith('.txt'))
    expect(txt.length === 1, `una sesión, un .txt (hay ${txt.length})`)
    ok('detener muestra el resumen y la sesión quedó guardada en su .txt')

    // ------------------------------------------------------------------- una sesión a la vez
    await click('primary')
    await waitFor(() => shell.transcription.state.phase === 'running', 'a new session')
    expect(await shell.controller.start(null), 'la traducción arranca')
    await waitFor(() => shell.transcription.state.phase === 'ended', 'the transcription to yield')
    expect(shell.controller.state.running, 'la traducción queda en marcha')
    await shell.controller.stop()
    ok('traducir durante una transcripción la detiene y conserva su historial')

    if (process.env['TR_SMOKE_SHOT']) {
      const image = await window.webContents.capturePage()
      writeFileSync(join(process.env['TR_SMOKE_SHOT'], 'transcripcion.png'), image.toPNG())
      ok('captura guardada')
    }

    // ------------------------------------------------------------------- cerrar con confirmación
    expect(settings.update({ transcript: { enabled: false } }).ok, 'apagar el guardado')
    await click('primary')
    await waitFor(async () => (await lines()) >= 1, 'a line to lose', 20_000)
    window.close()
    await waitFor(async () => !(await hidden('confirm')), 'the close confirmation')
    expect((await text('confirm-text')).includes('descarta'), 'avisa de que se descarta la transcripción')
    expect(windows.get('transcript') !== undefined, 'no se cierra sin confirmar')
    await js<void>(`[...document.querySelectorAll('#confirm-buttons button')].find((b) => b.textContent === 'Cerrar').click()`)
    await waitFor(() => windows.get('transcript') === undefined, 'the window to close')
    await waitFor(() => shell.transcription.state.phase === 'idle', 'the module to go idle')
    ok('cerrar con texto sin guardar pide confirmación y luego detiene y descarta')
  } finally {
    shell.dispose()
    fixture.server.close()
  }
}
