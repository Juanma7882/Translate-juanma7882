// Ventana de Transcripción (TS plano, sin framework): el historial crece añadiendo nodos al final, y qué se
// ve en cada estado lo decide `transcriptionView` (función pura, probada aparte). Todo el texto vive solo
// en memoria de esta ventana y se descarta al cerrarla.

import type { AudioSourcesInfo, TranscriptionApi, TranscriptionLanguage } from '../../shared/ipc.ts'
import type { TranscriptionSettings } from '../../shared/settings.ts'
import { clock, TranscriptHistory } from '../../shared/transcript-history.ts'
import type { HistoryInput, HistoryLine } from '../../shared/transcript-history.ts'
import { IDLE_TRANSCRIPTION, transcriptionView } from '../../shared/transcript-view-model.ts'
import type { TranscriptionState } from '../../shared/transcript-view-model.ts'
import { keyCommand, nearBottom, sourceFromValue, sourceValue } from './behavior.ts'

const api = window.trTranscription as TranscriptionApi

const FONT_MIN = 14
const FONT_MAX = 32
const FONT_STEP = 2

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

const el = {
  source: $<HTMLSelectElement>('source'),
  lang: $<HTMLSelectElement>('lang'),
  fontDown: $<HTMLButtonElement>('font-down'),
  fontUp: $<HTMLButtonElement>('font-up'),
  pin: $<HTMLButtonElement>('pin'),
  status: $('status'),
  mic: $('mic'),
  meter: $('meter-fill'),
  banner: $('banner'),
  bannerText: $('banner-text'),
  bannerAction: $<HTMLButtonElement>('banner-action'),
  toast: $('toast'),
  dropped: $('dropped'),
  summary: $('summary'),
  log: $('log'),
  empty: $('empty'),
  partial: $('partial'),
  toEnd: $<HTMLButtonElement>('to-end'),
  confirm: $('confirm'),
  confirmText: $('confirm-text'),
  confirmButtons: $('confirm-buttons'),
  primary: $<HTMLButtonElement>('primary'),
  stop: $<HTMLButtonElement>('stop'),
  copy: $<HTMLButtonElement>('copy'),
  clear: $<HTMLButtonElement>('clear'),
  saving: $('saving'),
}

const history = new TranscriptHistory()
let state: TranscriptionState = { ...IDLE_TRANSCRIPTION }
let settings: TranscriptionSettings | null = null
let languages: TranscriptionLanguage[] = []
let savingEnabled = false
let follow = true
let tick: number | null = null
let toastTimer: number | null = null

// ------------------------------------------------------------------------------- pintado

function langName(code: string): string {
  return languages.find((l) => l.code === code)?.name ?? code
}

function render(): void {
  const view = transcriptionView({ state, lines: history.lines.length, langName: langName(settings?.from ?? ''), now: Date.now() })
  el.status.textContent = view.status
  el.status.classList.toggle('live', view.live)
  el.mic.hidden = !view.micInUse
  if (!view.live) el.meter.style.width = '0'

  el.banner.hidden = view.banner === null
  if (view.banner) {
    el.banner.dataset['kind'] = view.banner.kind
    el.bannerText.textContent = view.banner.text
    el.bannerAction.hidden = view.banner.action === null
    if (view.banner.action) {
      el.bannerAction.textContent = view.banner.action.label
      el.bannerAction.dataset['command'] = view.banner.action.command
    }
  }

  el.primary.textContent = view.primary.label
  el.primary.dataset['action'] = view.primary.action
  el.primary.disabled = !view.primary.enabled
  el.stop.hidden = !view.showStop
  el.source.disabled = view.pickersLocked
  el.lang.disabled = view.pickersLocked

  el.summary.hidden = view.summary === null
  el.summary.textContent = view.summary ?? ''
  el.empty.hidden = view.emptyHint === null
  el.empty.textContent = view.emptyHint ?? ''

  el.dropped.hidden = history.dropped === 0
  el.dropped.textContent = `Se descartaron ${history.dropped} líneas anteriores (copia o activa el guardado para conservarlas)`
  el.copy.disabled = history.lines.length === 0
  el.clear.disabled = history.lines.length === 0 && history.partial === null

  // La duración avanza sola mientras hay sesión.
  const ticking = state.phase === 'running' || state.phase === 'paused'
  if (ticking && tick === null) tick = window.setInterval(render, 1000)
  if (!ticking && tick !== null) {
    window.clearInterval(tick)
    tick = null
  }
}

function lineNode(line: HistoryLine): HTMLElement {
  const node = document.createElement('p')
  node.className = line.paragraph ? 'line paragraph' : 'line'
  node.dataset['id'] = String(line.id)
  const time = document.createElement('time')
  time.textContent = clock(line.start)
  const text = document.createElement('span')
  text.textContent = line.text
  node.append(time, text)
  return node
}

function scrollToEnd(): void {
  el.log.scrollTop = el.log.scrollHeight
  follow = true
  el.toEnd.hidden = true
}

function onLine(input: HistoryInput): void {
  const wasNear = nearBottom(el.log.scrollTop, el.log.clientHeight, el.log.scrollHeight)
  const change = history.apply(input)
  if (change.added) el.log.insertBefore(lineNode(change.added), el.partial)
  for (let i = 0; i < change.droppedNow; i++) el.log.querySelector('.line')?.remove()
  el.partial.hidden = change.partial === null
  el.partial.replaceChildren()
  if (change.partial !== null) {
    const time = document.createElement('span')
    const text = document.createElement('span')
    text.textContent = change.partial
    el.partial.append(time, text)
  }
  if (wasNear && follow) scrollToEnd()
  else if (change.added) el.toEnd.hidden = false
  render()
}

function clearHistory(): void {
  history.clear()
  for (const node of [...el.log.querySelectorAll('.line')]) node.remove()
  el.partial.hidden = true
  el.toEnd.hidden = true
  render()
}

function showToast(message: string): void {
  el.toast.textContent = message
  el.toast.hidden = false
  if (toastTimer !== null) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    el.toast.hidden = true
  }, 5000)
}

/** Confirmación dentro de la ventana (no un diálogo nativo). `choices`: etiqueta, acción y si es destructiva. */
function confirm(text: string, choices: [label: string, run: () => void, danger?: boolean][]): void {
  el.confirmText.textContent = text
  el.confirmButtons.replaceChildren(
    ...choices.map(([label, run, danger]) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      if (danger) button.className = 'danger'
      button.addEventListener('click', () => {
        el.confirm.hidden = true
        run()
      })
      return button
    }),
  )
  el.confirm.hidden = false
  ;(el.confirmButtons.firstElementChild as HTMLButtonElement | null)?.focus()
}

// ------------------------------------------------------------------------------- controles

function applySettings(next: TranscriptionSettings): void {
  settings = next
  document.documentElement.style.setProperty('--history-font', `${next.fontSize}px`)
  el.pin.setAttribute('aria-pressed', String(next.alwaysOnTop))
  el.fontDown.disabled = next.fontSize <= FONT_MIN
  el.fontUp.disabled = next.fontSize >= FONT_MAX
  el.lang.value = next.from
  if (![...el.source.options].some((o) => o.value === sourceValue(next.source))) fillSources(null)
  el.source.value = sourceValue(next.source)
  render()
}

/** Opciones de fuente: todo el sistema, micrófono y las aplicaciones que suenan (más la elegida aunque no suene). */
function fillSources(info: AudioSourcesInfo | null): void {
  const options: [string, string][] = [
    ['system', 'Todo el sistema'],
    ['microphone', 'Micrófono'],
  ]
  const apps = info?.supported ? info.apps.map((a) => a.name) : []
  const chosen = settings?.source.kind === 'app' ? settings.source.program : null
  for (const name of new Set([...apps, ...(chosen ? [chosen] : [])])) {
    const playing = apps.some((a) => a.toLowerCase() === name.toLowerCase())
    options.push([sourceValue({ kind: 'app', program: name }), playing ? name : `${name} (no suena ahora)`])
  }
  el.source.replaceChildren(
    ...options.map(([value, label]) => {
      const option = document.createElement('option')
      option.value = value
      option.textContent = label
      return option
    }),
  )
  if (settings) el.source.value = sourceValue(settings.source)
}

async function refreshSources(): Promise<void> {
  try {
    fillSources(await api.listSources())
  } catch {
    // Sin lista de aplicaciones siguen disponibles el sistema y el micrófono.
  }
}

function changeFont(delta: number): void {
  if (!settings) return
  const fontSize = Math.min(FONT_MAX, Math.max(FONT_MIN, settings.fontSize + delta))
  if (fontSize !== settings.fontSize) void api.update({ fontSize })
}

function runPrimary(): void {
  if (el.primary.disabled) return
  const action = el.primary.dataset['action']
  if (action === 'pause') void api.pause()
  else if (action === 'resume' || action === 'retry') void api.resume()
  else if (action === 'start') {
    if (state.phase === 'ended') clearHistory()
    void api.start()
  }
}

async function copyAll(): Promise<void> {
  if (history.lines.length === 0) return
  await api.copy(history.toText())
  el.copy.textContent = 'Copiado ✓'
  window.setTimeout(() => {
    el.copy.textContent = 'Copiar todo'
  }, 2000)
}

el.source.addEventListener('mousedown', () => void refreshSources())
el.source.addEventListener('focus', () => void refreshSources())
el.source.addEventListener('change', () => void api.update({ source: sourceFromValue(el.source.value) }))
el.lang.addEventListener('change', () => void api.update({ from: el.lang.value }))
el.fontDown.addEventListener('click', () => changeFont(-FONT_STEP))
el.fontUp.addEventListener('click', () => changeFont(FONT_STEP))
el.pin.addEventListener('click', () => void api.update({ alwaysOnTop: !(settings?.alwaysOnTop ?? false) }))
el.primary.addEventListener('click', runPrimary)
el.stop.addEventListener('click', () => void api.stop())
el.copy.addEventListener('click', () => void copyAll())
el.clear.addEventListener('click', () => {
  const count = history.lines.length
  if (count === 0) return clearHistory()
  confirm(`¿Borrar ${count} ${count === 1 ? 'línea' : 'líneas'}?`, [
    ['Cancelar', () => el.clear.focus()],
    ['Borrar', clearHistory, true],
  ])
})
el.bannerAction.addEventListener('click', () => {
  if (el.bannerAction.dataset['command'] === 'openLanguages') void api.openLanguages()
  else void api.resume()
})
el.toEnd.addEventListener('click', scrollToEnd)
el.log.addEventListener('scroll', () => {
  follow = nearBottom(el.log.scrollTop, el.log.clientHeight, el.log.scrollHeight)
  if (follow) el.toEnd.hidden = true
})

document.addEventListener('keydown', (event) => {
  const command = keyCommand({
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    targetTag: (event.target as HTMLElement | null)?.tagName ?? '',
    hasSelection: (window.getSelection()?.toString() ?? '').length > 0,
  })
  if (command === null) return
  event.preventDefault()
  if (command === 'primary') runPrimary()
  else if (command === 'end') scrollToEnd()
  else if (command === 'copy') void copyAll()
  else changeFont(command === 'font-up' ? FONT_STEP : -FONT_STEP)
})

// Cerrar con texto sin guardar pide confirmación; con el guardado activo o sin líneas, cierra directamente.
api.onCloseRequest(() => {
  if (history.lines.length === 0 || savingEnabled) return void api.close()
  confirm('Cerrar descarta la transcripción.', [
    [
      'Copiar y cerrar',
      () => {
        void copyAll().then(() => api.close())
      },
    ],
    ['Cerrar', () => void api.close(), true],
    ['Cancelar', () => el.primary.focus()],
  ])
})

// ------------------------------------------------------------------------------- eventos

api.onState((next) => {
  state = next
  render()
})
api.onLine(onLine)
api.onLevel((level) => {
  if (state.phase === 'running') el.meter.style.width = `${Math.round(Math.min(1, level.peak) * 100)}%`
})
api.onNotice((notice) => showToast(notice.message))
api.onSettings(applySettings)
api.onSaving((saving, enabled) => {
  savingEnabled = enabled
  el.saving.hidden = !saving
})

void api.init().then((init) => {
  languages = init.languages
  el.lang.replaceChildren(
    ...languages.map(({ code, name }) => {
      const option = document.createElement('option')
      option.value = code
      option.textContent = name
      return option
    }),
  )
  state = init.state
  savingEnabled = init.savingEnabled
  el.saving.hidden = !init.saving
  fillSources(null)
  applySettings(init.settings)
  void refreshSources()
})
