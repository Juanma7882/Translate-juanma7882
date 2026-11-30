// Historial de la ventana de Transcripción: lógica pura (sin DOM) para probarla con `node --test`.
//
// Las líneas finales son fijas y llevan identidad estable y hora relativa al inicio de la sesión; el
// parcial en curso se reemplaza hasta que llega su final. Todo vive en memoria y con un tope de
// líneas. `snapshot()` es la forma que comparten «Copiar todo» y un futuro «Pulir» (design §12).

/** Máximo de líneas finales que se conservan; al pasarlo se descartan las más antiguas. */
export const MAX_LINES = 2000

/** Silencio mínimo entre dos frases para empezar un párrafo nuevo. */
export const PARAGRAPH_GAP_MS = 5000

export interface HistoryLine {
  /** Estable y creciente durante toda la vida del historial (no se reutiliza tras limpiar). */
  id: number
  /** Milisegundos desde el inicio de la sesión en que empezó la frase. */
  start: number
  text: string
  /** Empieza un párrafo: antes hubo al menos `PARAGRAPH_GAP_MS` sin habla. */
  paragraph: boolean
}

export interface HistorySnapshot {
  lang: string
  lines: HistoryLine[]
}

/** Un subtítulo del motor ya fechado por el proceso principal. */
export interface HistoryInput {
  text: string
  final: boolean
  /** Milisegundos desde el inicio de la sesión en que llegó. */
  at: number
}

/** Lo que cambió tras `apply`, para que la vista pinte solo eso. */
export interface HistoryChange {
  /** Línea final nueva, si la hay. */
  added: HistoryLine | null
  /** Cuántas líneas se descartaron por el principio para respetar el tope. */
  droppedNow: number
  /** Parcial que se ve ahora (`null`: ninguno). */
  partial: string | null
}

export class TranscriptHistory {
  private readonly maxLines: number
  private items: HistoryLine[] = []
  private nextId = 1
  private partialText: string | null = null
  /** Cuándo empezó la frase en curso (primer parcial o el propio final). */
  private utteranceStart: number | null = null
  /** Cuándo llegó el último final: mide el silencio hasta la frase siguiente. */
  private lastFinalAt: number | null = null
  private droppedTotal = 0

  constructor(maxLines = MAX_LINES) {
    this.maxLines = maxLines
  }

  get lines(): readonly HistoryLine[] {
    return this.items
  }

  get partial(): string | null {
    return this.partialText
  }

  /** Líneas descartadas por el tope desde la última limpieza. */
  get dropped(): number {
    return this.droppedTotal
  }

  apply(input: HistoryInput): HistoryChange {
    const text = input.text.trim()
    if (this.utteranceStart === null) this.utteranceStart = input.at
    if (!input.final) {
      if (text.length > 0) this.partialText = text
      return { added: null, droppedNow: 0, partial: this.partialText }
    }
    const start = this.utteranceStart
    this.partialText = null
    this.utteranceStart = null
    if (text.length === 0) return { added: null, droppedNow: 0, partial: null }
    const paragraph = this.lastFinalAt !== null && start - this.lastFinalAt >= PARAGRAPH_GAP_MS
    this.lastFinalAt = input.at
    const line: HistoryLine = { id: this.nextId++, start, text, paragraph }
    this.items.push(line)
    const droppedNow = Math.max(0, this.items.length - this.maxLines)
    if (droppedNow > 0) {
      this.items.splice(0, droppedNow)
      this.droppedTotal += droppedNow
    }
    return { added: line, droppedNow, partial: null }
  }

  /** Vacía el historial (también el parcial) sin reiniciar los identificadores. */
  clear(): void {
    this.items = []
    this.partialText = null
    this.utteranceStart = null
    this.lastFinalAt = null
    this.droppedTotal = 0
  }

  /** Texto para el portapapeles: solo las líneas finales, con su hora y párrafos separados. */
  toText(): string {
    return this.items.map((line, i) => `${i > 0 && line.paragraph ? '\n' : ''}${clock(line.start)}  ${line.text}`).join('\n')
  }

  snapshot(lang: string): HistorySnapshot {
    return { lang, lines: this.items.map((line) => ({ ...line })) }
  }
}

/** `HH:MM:SS` a partir de milisegundos. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
}
