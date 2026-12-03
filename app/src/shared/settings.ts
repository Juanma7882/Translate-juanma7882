// Ajustes del usuario: tipos, valores por defecto y validación escrita a mano (sin dependencias).
//
// Solo contienen preferencias, la última región elegida y carpetas: nunca contenido capturado ni traducido.
// Los mensajes de aviso nombran el campo, no su valor.

import { hasEnoughContrast } from './contrast.ts'
import type { AudioSourceChoice } from './ipc.ts'
import { MODES } from './mode.ts'
import type { Mode } from './mode.ts'

export const SETTINGS_VERSION = 1

/** Región en píxeles físicos, relativa al monitor `monitor` (0 = principal): lo que entiende el motor. */
export interface SavedRegion {
  x: number
  y: number
  width: number
  height: number
  monitor: number
}

export interface OverlaySettings {
  /** 0.1 a 1. */
  opacity: number
  /** En píxeles, 10 a 96. */
  fontSize: number
  fontFamily: string
  /** Ancho de la ventana en píxeles, 200 a 3000. */
  width: number
  /** `auto`: fuera de la región; `manual`: en (`x`, `y`) de la pantalla. */
  placement: 'auto' | 'manual'
  x: number
  y: number
  /**
   * En posición manual, qué borde de la caja marca `y`: `top`, el superior (el texto crece hacia abajo);
   * `bottom`, el inferior (crece hacia arriba, como los subtítulos al pie de la pantalla).
   */
  anchor: 'top' | 'bottom'
  /**
   * Alto del recuadro elegido para los subtítulos (0 = sin elegir). Solo marca el recuadro en el
   * selector y en «Ver posición»: el texto ocupa lo que necesita desde el borde de `anchor`.
   */
  height: number
  /** Milisegundos sin traducciones nuevas antes de ocultar el texto (0 = no ocultar). */
  hideAfterMs: number
  /**
   * En modo texto, mantiene la traducción mientras el texto de la región no cambie (no la oculta por
   * `hideAfterMs`) y al reanudar tras una pausa no vuelve a traducir un texto que no cambió.
   */
  keepWhileUnchanged: boolean
  showOriginal: boolean
  /** Color del texto, `#rrggbb`. */
  textColor: string
  /** Color de fondo, `#rrggbb` (la opacidad se aplica aparte). Con el texto, contraste mínimo 4,5:1. */
  backgroundColor: string
  /** Líneas de traducción visibles, 1 a 6. */
  maxLines: number
}

/** Parámetros de rendimiento; `0` = automático (el motor usa su valor por defecto). */
export interface PerformanceSettings {
  /** Hilos de cada sesión de ONNX Runtime, 0 (auto) o 1 a 64. */
  intraThreads: number
  /** Anchura del haz de traducción, 0 (por defecto) o 1 a 8. */
  beamWidth: number
  /** Entradas de la caché de traducciones, 0 (por defecto) o 16 a 1 000 000. */
  cacheCapacity: number
  /** Lado máximo de detección del OCR en píxeles, 0 (por defecto, 960) o 160 a 4000. */
  ocrMaxSide: number
  /** Prioriza la RAM sobre la latencia. */
  lowMemory: boolean
}

/** Guardado opcional de la transcripción (ADR 0011). Desactivado por defecto; activarlo exige carpeta. */
export interface TranscriptSettings {
  enabled: boolean
  /** Carpeta absoluta donde se escriben los archivos; `null` si aún no se eligió. */
  dir: string | null
  /** Además del `.txt`, escribe un `.srt`. */
  srt: boolean
}

/** Fuente del módulo Transcripción: las de la traducción más el micrófono predeterminado. */
export type TranscriptionSource = AudioSourceChoice | { kind: 'microphone' }

export const MIN_TRANSCRIPTION_FONT = 14
export const MAX_TRANSCRIPTION_FONT = 32
export const DEFAULT_TRANSCRIPTION_FONT = 18

/** Preferencias del módulo Transcripción (independientes de las de la traducción). */
export interface TranscriptionSettings {
  /** Idioma que se reconoce. */
  from: string
  source: TranscriptionSource
  /** Tamaño de letra del historial en píxeles, 14 a 32. */
  fontSize: number
  /** La ventana queda encima de las demás. */
  alwaysOnTop: boolean
}

export interface Shortcuts {
  selectRegion: string
  togglePause: string
  toggleMode: string
  /** Abre (o trae al frente) la ventana de Transcripción. */
  toggleTranscription: string
}

/** Máximo de subtítulos a la vez (el original cuenta como uno) y, por tanto, de idiomas de destino. */
export const MAX_SUBTITLES = 2

export interface Settings {
  version: typeof SETTINGS_VERSION
  /** Idioma del contenido (el que leen el OCR y el reconocimiento de voz). */
  from: string
  /**
   * Idiomas de destino, en el orden en que se muestran (0 a 2, distintos entre sí y de `from`).
   * Junto con `overlay.showOriginal` (el subtítulo original) suman entre 1 y 2 subtítulos.
   */
  targets: string[]
  engines: 'fake' | 'real'
  /** `auto`: texto y, si no hay, audio; `text` o `audio` fuerzan un modo. */
  mode: Mode
  /** Segundos sin texto en la región antes de pasar a audio (modo `auto`), 1 a 60. */
  fallbackSeconds: number
  /** Fuente del audio: todo el sistema o una aplicación (por nombre de programa, nunca por PID). */
  audioSource: AudioSourceChoice
  /** Nivel RMS (0 a 1) a partir del cual el audio cuenta como voz: 0 (por defecto del motor) o 0,001 a 0,5. */
  voiceThreshold: number
  /** Carpeta de modelos; `null` usa la de datos del usuario. */
  modelsDir: string | null
  lastRegion: SavedRegion | null
  overlay: OverlaySettings
  shortcuts: Shortcuts
  performance: PerformanceSettings
  transcript: TranscriptSettings
  transcription: TranscriptionSettings
}

export function defaultSettings(): Settings {
  return {
    version: SETTINGS_VERSION,
    from: 'en',
    targets: ['es'],
    engines: 'real',
    mode: 'auto',
    fallbackSeconds: 3,
    audioSource: { kind: 'system' },
    voiceThreshold: 0,
    modelsDir: null,
    lastRegion: null,
    overlay: {
      opacity: 0.85,
      fontSize: 28,
      fontFamily: 'Arial, sans-serif',
      width: 900,
      placement: 'auto',
      x: 0,
      y: 0,
      anchor: 'top',
      height: 0,
      hideAfterMs: 4000,
      keepWhileUnchanged: false,
      showOriginal: true,
      textColor: '#ffffff',
      backgroundColor: '#0c0c10',
      maxLines: 2,
    },
    performance: { intraThreads: 0, beamWidth: 0, cacheCapacity: 0, ocrMaxSide: 0, lowMemory: false },
    transcript: { enabled: false, dir: null, srt: true },
    transcription: { from: 'en', source: { kind: 'system' }, fontSize: DEFAULT_TRANSCRIPTION_FONT, alwaysOnTop: false },
    shortcuts: {
      selectRegion: 'CommandOrControl+Shift+T',
      togglePause: 'CommandOrControl+Shift+P',
      toggleMode: 'CommandOrControl+Shift+M',
      toggleTranscription: 'CommandOrControl+Shift+L',
    },
  }
}

export interface ParseResult {
  settings: Settings
  warnings: string[]
}

type Dict = Record<string, unknown>

const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value)

const LANG_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/
const FONT_PATTERN = /^[\w ,'"-]{1,120}$/u
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const ACCELERATOR_PATTERN = /^[A-Za-z0-9]+(\+[A-Za-z0-9]+)*$/

/** Lee un campo validado; si no es válido usa el valor por defecto y lo anota. */
class Reader {
  readonly warnings: string[] = []

  number(source: Dict, key: string, label: string, fallback: number, min: number, max: number, integer = false): number {
    const value = source[key]
    const ok = typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value))
    if (value !== undefined && !ok) this.warnings.push(`invalid ${label}`)
    return ok ? value : fallback
  }

  boolean(source: Dict, key: string, label: string, fallback: boolean): boolean {
    const value = source[key]
    if (value !== undefined && typeof value !== 'boolean') this.warnings.push(`invalid ${label}`)
    return typeof value === 'boolean' ? value : fallback
  }

  pattern(source: Dict, key: string, label: string, fallback: string, pattern: RegExp): string {
    const value = source[key]
    const ok = typeof value === 'string' && pattern.test(value)
    if (value !== undefined && !ok) this.warnings.push(`invalid ${label}`)
    return ok ? value : fallback
  }

  oneOf<T extends string>(source: Dict, key: string, label: string, fallback: T, allowed: readonly T[]): T {
    const value = source[key]
    const ok = typeof value === 'string' && (allowed as readonly string[]).includes(value)
    if (value !== undefined && !ok) this.warnings.push(`invalid ${label}`)
    return ok ? (value as T) : fallback
  }

  section(source: Dict, key: string, label: string): Dict {
    const value = source[key]
    if (value !== undefined && !isDict(value)) this.warnings.push(`invalid ${label}`)
    return isDict(value) ? value : {}
  }
}

/** La caché es 0 (por defecto) o un entero entre 16 y 1 000 000. */
function readCache(reader: Reader, source: Dict): number {
  const value = source['cacheCapacity']
  if (value === 0) return 0
  return reader.number(source, 'cacheCapacity', 'performance.cacheCapacity', 0, 16, 1_000_000, true)
}

/** El lado de detección es 0 (por defecto) o un entero entre 160 y 4000. */
function readOcrSide(reader: Reader, source: Dict): number {
  if (source['ocrMaxSide'] === 0) return 0
  return reader.number(source, 'ocrMaxSide', 'performance.ocrMaxSide', 0, 160, 4000, true)
}

export const MIN_VOICE_THRESHOLD = 0.001
export const MAX_VOICE_THRESHOLD = 0.5

/** El umbral de voz es 0 (por defecto) o un nivel RMS entre 0,001 y 0,5. */
function readVoiceThreshold(reader: Reader, source: Dict): number {
  if (source['voiceThreshold'] === 0) return 0
  return reader.number(source, 'voiceThreshold', 'voiceThreshold', 0, MIN_VOICE_THRESHOLD, MAX_VOICE_THRESHOLD)
}

/** Longitud máxima del nombre de un programa. */
export const MAX_PROGRAM_LENGTH = 128
// eslint-disable-next-line no-control-regex
const FORBIDDEN_IN_PROGRAM = /[\\/:*?"<>|\u0000-\u001f\u007f]/u

/** Un nombre de programa (`firefox.exe`), no una ruta: sin separadores, unidades ni caracteres de control. */
export function isProgramName(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > MAX_PROGRAM_LENGTH) return false
  if (value !== value.trim() || value === '.' || value === '..') return false
  // Sin separadores de ruta ni caracteres reservados o de control.
  return !FORBIDDEN_IN_PROGRAM.test(value)
}

function readAudioSource(reader: Reader, value: unknown, label = 'audioSource'): AudioSourceChoice {
  if (value === undefined) return { kind: 'system' }
  if (isDict(value)) {
    const keys = Object.keys(value)
    if (value['kind'] === 'system' && keys.length === 1) return { kind: 'system' }
    if (value['kind'] === 'app' && keys.length === 2 && isProgramName(value['program'])) return { kind: 'app', program: value['program'] }
  }
  reader.warnings.push(`invalid ${label}`)
  return { kind: 'system' }
}

/** Como `audioSource`, más el micrófono. Una fuente inválida vuelve a «todo el sistema». */
function readTranscription(reader: Reader, source: Dict, fallbackFrom: string): TranscriptionSettings {
  const raw = source['source']
  const isMic = isDict(raw) && raw['kind'] === 'microphone' && Object.keys(raw).length === 1
  return {
    from: reader.pattern(source, 'from', 'transcription.from', fallbackFrom, LANG_PATTERN),
    source: isMic ? { kind: 'microphone' } : readAudioSource(reader, raw, 'transcription.source'),
    fontSize: reader.number(source, 'fontSize', 'transcription.fontSize', DEFAULT_TRANSCRIPTION_FONT, MIN_TRANSCRIPTION_FONT, MAX_TRANSCRIPTION_FONT, true),
    alwaysOnTop: reader.boolean(source, 'alwaysOnTop', 'transcription.alwaysOnTop', false),
  }
}

/** Cuántos subtítulos hay activos: el original (si se muestra) más un subtítulo por destino. */
export function subtitleCount(settings: Pick<Settings, 'targets'> & { overlay: Pick<OverlaySettings, 'showOriginal'> }): number {
  return (settings.overlay.showOriginal ? 1 : 0) + settings.targets.length
}

/**
 * Lee los destinos. El formato anterior guardaba un único `to`: sin `targets` se interpreta como un
 * solo destino. Un valor inválido vuelve al destino por defecto.
 */
function readTargets(reader: Reader, raw: Dict, fallback: string[]): string[] {
  const value = raw['targets']
  if (value === undefined) {
    const legacy = raw['to']
    if (legacy === undefined) return fallback
    if (typeof legacy === 'string' && LANG_PATTERN.test(legacy)) return [legacy]
    reader.warnings.push('invalid to')
    return fallback
  }
  const valid = Array.isArray(value) && value.length <= MAX_SUBTITLES && value.every((code) => typeof code === 'string' && LANG_PATTERN.test(code)) && new Set(value).size === value.length
  if (!valid) {
    reader.warnings.push('invalid targets')
    return fallback
  }
  return value as string[]
}

function readRegion(reader: Reader, value: unknown): SavedRegion | null {
  if (value === null || value === undefined) return null
  if (!isDict(value)) {
    reader.warnings.push('invalid lastRegion')
    return null
  }
  const before = reader.warnings.length
  const region = {
    x: reader.number(value, 'x', 'lastRegion.x', 0, -100_000, 100_000, true),
    y: reader.number(value, 'y', 'lastRegion.y', 0, -100_000, 100_000, true),
    width: reader.number(value, 'width', 'lastRegion.width', 0, 1, 100_000, true),
    height: reader.number(value, 'height', 'lastRegion.height', 0, 1, 100_000, true),
    monitor: reader.number(value, 'monitor', 'lastRegion.monitor', 0, 0, 64, true),
  }
  // Una región a medias no sirve: o está completa y válida o se descarta.
  const complete = region.width > 0 && region.height > 0 && ['x', 'y', 'width', 'height', 'monitor'].every((k) => k in value)
  if (reader.warnings.length > before || !complete) {
    if (reader.warnings.length === before) reader.warnings.push('invalid lastRegion')
    return null
  }
  return region
}

/** Longitud máxima de una ruta de carpeta guardada. */
const MAX_DIR_LENGTH = 1024

/** Activar el guardado sin carpeta no tiene sentido: se rechaza (`transcript.enabled`) y queda desactivado. */
function readTranscript(reader: Reader, source: Dict): TranscriptSettings {
  const dirValue = source['dir']
  const dirOk = dirValue === null || (typeof dirValue === 'string' && dirValue.length > 0 && dirValue.length <= MAX_DIR_LENGTH)
  if (dirValue !== undefined && !dirOk) reader.warnings.push('invalid transcript.dir')
  const dir = dirOk && dirValue !== undefined ? (dirValue as string | null) : null
  let enabled = reader.boolean(source, 'enabled', 'transcript.enabled', false)
  if (enabled && dir === null) {
    reader.warnings.push('invalid transcript.enabled')
    enabled = false
  }
  return { enabled, dir, srt: reader.boolean(source, 'srt', 'transcript.srt', true) }
}

/** Valida cualquier cosa leída del disco o recibida por IPC; cada campo inválido vuelve a su valor por defecto. */
export function parseSettings(raw: unknown): ParseResult {
  const defaults = defaultSettings()
  if (!isDict(raw)) return { settings: defaults, warnings: ['settings are not an object'] }
  if (raw.version !== SETTINGS_VERSION) return { settings: defaults, warnings: ['unknown settings version'] }

  const reader = new Reader()
  const overlaySource = reader.section(raw, 'overlay', 'overlay')
  const shortcutSource = reader.section(raw, 'shortcuts', 'shortcuts')
  const performanceSource = reader.section(raw, 'performance', 'performance')
  const transcriptSource = reader.section(raw, 'transcript', 'transcript')
  const transcriptionSource = reader.section(raw, 'transcription', 'transcription')
  const d = defaults.overlay
  const modelsDirValue = raw.modelsDir
  const modelsDirOk = modelsDirValue === null || (typeof modelsDirValue === 'string' && modelsDirValue.length > 0 && modelsDirValue.length <= 1024)
  if (modelsDirValue !== undefined && !modelsDirOk) reader.warnings.push('invalid modelsDir')

  const settings: Settings = {
    version: SETTINGS_VERSION,
    from: reader.pattern(raw, 'from', 'from', defaults.from, LANG_PATTERN),
    targets: readTargets(reader, raw, defaults.targets),
    engines: reader.oneOf(raw, 'engines', 'engines', defaults.engines, ['fake', 'real']),
    mode: reader.oneOf(raw, 'mode', 'mode', defaults.mode, MODES),
    fallbackSeconds: reader.number(raw, 'fallbackSeconds', 'fallbackSeconds', defaults.fallbackSeconds, 1, 60, true),
    audioSource: readAudioSource(reader, raw.audioSource),
    voiceThreshold: readVoiceThreshold(reader, raw),
    modelsDir: modelsDirOk && modelsDirValue !== undefined ? (modelsDirValue as string | null) : defaults.modelsDir,
    lastRegion: readRegion(reader, raw.lastRegion),
    overlay: {
      opacity: reader.number(overlaySource, 'opacity', 'overlay.opacity', d.opacity, 0.1, 1),
      fontSize: reader.number(overlaySource, 'fontSize', 'overlay.fontSize', d.fontSize, 10, 96),
      fontFamily: reader.pattern(overlaySource, 'fontFamily', 'overlay.fontFamily', d.fontFamily, FONT_PATTERN),
      width: reader.number(overlaySource, 'width', 'overlay.width', d.width, 200, 3000, true),
      placement: reader.oneOf(overlaySource, 'placement', 'overlay.placement', d.placement, ['auto', 'manual']),
      x: reader.number(overlaySource, 'x', 'overlay.x', d.x, -100_000, 100_000, true),
      y: reader.number(overlaySource, 'y', 'overlay.y', d.y, -100_000, 100_000, true),
      anchor: reader.oneOf(overlaySource, 'anchor', 'overlay.anchor', d.anchor, ['top', 'bottom']),
      height: reader.number(overlaySource, 'height', 'overlay.height', d.height, 0, 10_000, true),
      hideAfterMs: reader.number(overlaySource, 'hideAfterMs', 'overlay.hideAfterMs', d.hideAfterMs, 0, 600_000, true),
      keepWhileUnchanged: reader.boolean(overlaySource, 'keepWhileUnchanged', 'overlay.keepWhileUnchanged', d.keepWhileUnchanged),
      showOriginal: reader.boolean(overlaySource, 'showOriginal', 'overlay.showOriginal', d.showOriginal),
      textColor: reader.pattern(overlaySource, 'textColor', 'overlay.textColor', d.textColor, COLOR_PATTERN).toLowerCase(),
      backgroundColor: reader.pattern(overlaySource, 'backgroundColor', 'overlay.backgroundColor', d.backgroundColor, COLOR_PATTERN).toLowerCase(),
      maxLines: reader.number(overlaySource, 'maxLines', 'overlay.maxLines', d.maxLines, 1, 6, true),
    },
    performance: {
      intraThreads: reader.number(performanceSource, 'intraThreads', 'performance.intraThreads', 0, 0, 64, true),
      beamWidth: reader.number(performanceSource, 'beamWidth', 'performance.beamWidth', 0, 0, 8, true),
      cacheCapacity: readCache(reader, performanceSource),
      ocrMaxSide: readOcrSide(reader, performanceSource),
      lowMemory: reader.boolean(performanceSource, 'lowMemory', 'performance.lowMemory', false),
    },
    transcript: readTranscript(reader, transcriptSource),
    transcription: readTranscription(reader, transcriptionSource, defaults.transcription.from),
    shortcuts: {
      selectRegion: reader.pattern(shortcutSource, 'selectRegion', 'shortcuts.selectRegion', defaults.shortcuts.selectRegion, ACCELERATOR_PATTERN),
      togglePause: reader.pattern(shortcutSource, 'togglePause', 'shortcuts.togglePause', defaults.shortcuts.togglePause, ACCELERATOR_PATTERN),
      toggleMode: reader.pattern(shortcutSource, 'toggleMode', 'shortcuts.toggleMode', defaults.shortcuts.toggleMode, ACCELERATOR_PATTERN),
      toggleTranscription: reader.pattern(
        shortcutSource,
        'toggleTranscription',
        'shortcuts.toggleTranscription',
        defaults.shortcuts.toggleTranscription,
        ACCELERATOR_PATTERN,
      ),
    },
  }
  if (!hasEnoughContrast(settings.overlay.textColor, settings.overlay.backgroundColor)) {
    reader.warnings.push('invalid overlay.contrast')
    settings.overlay.textColor = d.textColor
    settings.overlay.backgroundColor = d.backgroundColor
  }
  // Los idiomas no pueden coincidir: es una combinación sin sentido.
  if (settings.targets.includes(settings.from)) {
    reader.warnings.push('from and to must differ')
    settings.from = defaults.from
    settings.targets = defaults.targets
  }
  // Entre 1 y 2 subtítulos: sin ninguno se muestra el original; con exceso se conservan el original
  // y los primeros destinos que quepan.
  const count = subtitleCount(settings)
  if (count < 1) {
    reader.warnings.push('invalid subtitles')
    settings.overlay.showOriginal = true
  } else if (count > MAX_SUBTITLES) {
    reader.warnings.push('invalid subtitles')
    settings.targets = settings.targets.slice(0, MAX_SUBTITLES - (settings.overlay.showOriginal ? 1 : 0))
  }
  return { settings, warnings: reader.warnings }
}

export type SettingsPatch = {
  [K in Exclude<keyof Settings, 'audioSource' | 'targets'>]?: Settings[K] extends object | null ? Partial<NonNullable<Settings[K]>> | null : Settings[K]
} & { audioSource?: AudioSourceChoice; targets?: string[] }

export type UpdateResult = { ok: true; settings: Settings } | { ok: false; errors: string[] }

/** Aplica un parche sobre los ajustes actuales; si algún campo es inválido no cambia nada. */
export function applyPatch(current: Settings, patch: unknown): UpdateResult {
  if (!isDict(patch)) return { ok: false, errors: ['the patch is not an object'] }
  const merged: Dict = { ...current }
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in current) || key === 'version') return { ok: false, errors: [`unknown setting ${key}`] }
    const existing = (current as unknown as Dict)[key]
    // `audioSource` es una unión: se sustituye entera para no arrastrar `program` al pasar a `system`.
    merged[key] = key !== 'audioSource' && isDict(existing) && isDict(value) ? { ...existing, ...value } : value
  }
  const { settings, warnings } = parseSettings(merged)
  return warnings.length > 0 ? { ok: false, errors: warnings } : { ok: true, settings }
}
