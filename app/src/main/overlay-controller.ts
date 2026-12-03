// Overlay de traducción: ventana transparente, siempre encima y sin estorbar al ratón ni al teclado.
//
// Se ubica fuera de la región traducida (para que el OCR no lea su propio texto) y, donde el
// sistema lo permite, se excluye de las capturas de pantalla. Apariencia y posición se actualizan
// en vivo cuando cambian los ajustes.

import { EventEmitter } from 'node:events'

import type { BrowserWindow } from 'electron'

import { toDesktopDip } from '../shared/geometry.ts'
import type { DipRect, OverlayMode, OverlayStyle, OverlayText } from '../shared/ipc.ts'
import { Channel } from '../shared/ipc.ts'
import { effectiveHideAfterMs, linesPerTrack, linesToFit, overlayHeight, trackPlan } from '../shared/overlay-layout.ts'
import { anchorY, boxAt, clampToAreas, fitManualRect, placeOutside } from '../shared/overlay-placement.ts'
import type { SavedRegion } from '../shared/settings.ts'
import type { DisplaySource } from './region-picker.ts'
import type { SettingsStore } from './settings-store.ts'
import type { WindowManager } from './windows.ts'

/** Propiedades que hacen del overlay una capa que no se interpone: encima, sin foco, atravesable. */
export function hardenOverlay(window: BrowserWindow): void {
  window.setAlwaysOnTop(true, 'screen-saver')
  window.setFocusable(false)
  window.setIgnoreMouseEvents(true, { forward: true })
  // Excluye la ventana de las capturas (Windows y macOS); en Linux no tiene efecto.
  window.setContentProtection(true)
  // Visible también sobre aplicaciones a pantalla completa (macOS).
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
}

interface OverlayEvents {
  /** `true` si el overlay tapa la región traducida (el OCR podría leer su propio texto). */
  overlap: [boolean]
  /** El modo "mover" se activó (`true`) o terminó (`false`). */
  moving: [boolean]
}

export class OverlayController extends EventEmitter<OverlayEvents> {
  private readonly windows: WindowManager
  private readonly settings: SettingsStore
  private readonly displays: DisplaySource
  private region: SavedRegion | null = null
  /** Alto útil de la pantalla del overlay (para reducir las líneas si dos subtítulos no caben) y líneas enviadas al renderer. */
  private workHeight: number | null = null
  /**
   * En posición manual, alto disponible desde el borde superior del overlay hasta el final de la
   * pantalla: si no caben todas las líneas se muestran menos, en vez de mover el overlay de donde
   * lo dejó el usuario (p. ej. justo debajo de una región baja). `null` en posición automática.
   */
  private manualRoom: number | null = null
  /** La caja va pegada al borde inferior de la ventana (ver `OverlayStyle.anchorBottom`). */
  private anchorBottom = false
  private sentLines = -1
  private overlapping = false
  private moveMode = false
  /** Posición durante un arrastre (fracciones acumuladas; la ventana usa enteros). */
  private dragAt: { x: number; y: number } | null = null
  private openedForMove = false
  /** La sesión está en modo texto (no audio ni reposo): ahí rige «mantener la traducción». */
  private textMode = false

  constructor(windows: WindowManager, settings: SettingsStore, displays: DisplaySource) {
    super()
    this.windows = windows
    this.settings = settings
    this.displays = displays
    settings.onChange(() => {
      this.applyStyle()
      // Durante un arrastre la ventana la mueve el usuario, no los ajustes.
      if (!this.moveMode) this.place()
    })
  }

  get overlapsRegion(): boolean {
    return this.overlapping
  }

  private get window(): BrowserWindow | undefined {
    return this.windows.get('overlay')
  }

  /** Abre el overlay para `region` (o `null` si todavía no hay región). */
  async open(region: SavedRegion | null): Promise<BrowserWindow> {
    this.region = region
    const window = await this.windows.openOverlay({ show: false })
    // En Windows, la exclusión de las capturas y el modo «atravesable» no surten efecto si se aplican
    // con la ventana oculta: el overlay saldría en la captura y el OCR leería su propio texto. Se muestra
    // primero (la página está vacía y transparente) y se endurece después.
    if (!window.isVisible()) window.showInactive()
    hardenOverlay(window)
    if (this.moveMode) window.setIgnoreMouseEvents(false)
    this.applyStyle()
    this.place()
    return window
  }

  /** Cambia la región de referencia (p. ej. tras elegir otra) y recoloca el overlay. */
  setRegion(region: SavedRegion | null): void {
    this.region = region
    this.place()
  }

  show(text: OverlayText): void {
    this.window?.webContents.send(Channel.overlayShow, text)
  }

  /** Indicador del modo activo; viaja solo el nombre del modo. */
  setMode(mode: OverlayMode): void {
    this.window?.webContents.send(Channel.overlayMode, mode)
  }

  clear(): void {
    this.window?.webContents.send(Channel.overlayClear)
  }

  /** Indicador de que la transcripción se está guardando (solo un booleano, nunca contenido). */
  setSaving(saving: boolean): void {
    this.window?.webContents.send(Channel.overlaySaving, saving)
  }

  /** Indica si la sesión está en modo texto; el tiempo de ocultado depende de ello (ver `effectiveHideAfterMs`). */
  setTextMode(active: boolean): void {
    if (this.textMode === active) return
    this.textMode = active
    this.applyStyle()
  }

  close(): void {
    this.moveMode = false
    this.dragAt = null
    this.windows.close('overlay')
  }

  get moving(): boolean {
    return this.moveMode
  }

  /**
   * Entra en el modo "mover": el overlay (abierto si hace falta) deja de ser atravesable y muestra
   * un asa para arrastrarlo. Solo así acepta el ratón; fuera de este modo ignora todo.
   */
  async beginMove(): Promise<void> {
    if (this.moveMode) return
    if (!this.window) {
      this.openedForMove = true
      await this.open(this.region)
    }
    const window = this.window
    if (!window) return
    this.moveMode = true
    this.dragAt = null
    window.setIgnoreMouseEvents(false)
    window.webContents.send(Channel.overlayMoveMode, true)
    this.emit('moving', true)
  }

  /** Desplaza la ventana `dx`, `dy` píxeles de interfaz; sin el modo "mover" activo no hace nada. */
  moveBy(dx: number, dy: number): void {
    const window = this.window
    if (!this.moveMode || !window || !Number.isFinite(dx) || !Number.isFinite(dy)) return
    const bounds = window.getBounds()
    const from = this.dragAt ?? { x: bounds.x, y: bounds.y }
    const areas = this.displays.all().map((d) => d.workArea)
    // Por abajo puede bajar mientras quepa una línea (al soltarlo se ajustan las líneas, no la
    // posición); con la caja pegada abajo, hasta que la ventana toque el borde inferior.
    const { overlay, targets } = this.settings.get()
    const oneLine = overlayHeight(overlay.fontSize, 1, trackPlan(targets, overlay.showOriginal))
    const minBottom = this.anchorBottom ? bounds.height : oneLine
    const next = clampToAreas({ x: from.x + dx, y: from.y + dy, width: bounds.width, height: bounds.height }, areas, undefined, minBottom)
    this.dragAt = next
    window.setBounds({ ...bounds, x: Math.round(next.x), y: Math.round(next.y) })
  }

  /** Termina el modo "mover" y guarda la posición como manual (si el usuario movió el overlay). */
  endMove(): void {
    if (!this.moveMode) return
    const window = this.window
    const moved = this.dragAt
    this.moveMode = false
    this.dragAt = null
    if (window) {
      window.setIgnoreMouseEvents(true, { forward: true })
      window.webContents.send(Channel.overlayMoveMode, false)
    }
    this.emit('moving', false)
    if (moved) {
      // Se guarda donde quedará de verdad: entero en un monitor (si quedó a caballo entre dos) y con
      // al menos una línea a la vista; así lo guardado y lo que se ve coinciden.
      const { overlay, targets } = this.settings.get()
      const oneLine = overlayHeight(overlay.fontSize, 1, trackPlan(targets, overlay.showOriginal))
      // Con la caja pegada abajo se guarda su borde inferior (el de la ventana), y el ancla se conserva.
      const bounds = window?.getBounds()
      const width = bounds?.width ?? overlay.width
      const anchor = this.anchorBottom ? 'bottom' : 'top'
      const box = boxAt(moved.x, anchorY({ x: moved.x, y: moved.y, width, height: bounds?.height ?? oneLine }, anchor), width, oneLine, anchor)
      const fitted = fitManualRect({ ...box, x: Math.round(box.x), y: Math.round(box.y) }, this.displays.all())?.rect ?? box
      this.settings.update({ overlay: { placement: 'manual', x: Math.round(fitted.x), y: Math.round(anchorY(fitted, anchor)), anchor } })
    }
  }

  /** `true` si el overlay se abrió solo para moverlo (hay que cerrarlo al terminar si no hay sesión). */
  consumeOpenedForMove(): boolean {
    const value = this.openedForMove
    this.openedForMove = false
    return value
  }

  /**
   * Líneas con que se dibuja cada subtítulo: las del ajuste, o menos si con dos subtítulos no caben en
   * la pantalla (ver `linesPerTrack`). El ajuste guardado no cambia.
   */
  private effectiveLines(workHeight: number): number {
    const { overlay, targets } = this.settings.get()
    const plan = trackPlan(targets, overlay.showOriginal)
    const lines = linesPerTrack(overlay.fontSize, overlay.maxLines, plan, workHeight)
    return this.manualRoom === null ? lines : linesToFit(overlay.fontSize, lines, plan, this.manualRoom)
  }

  private applyStyle(): void {
    const { opacity, fontSize, fontFamily, showOriginal, hideAfterMs, keepWhileUnchanged, textColor, backgroundColor, maxLines } = this.settings.get().overlay
    const lines = this.workHeight === null ? maxLines : this.effectiveLines(this.workHeight)
    this.sentLines = lines
    const style: OverlayStyle = {
      opacity,
      fontSize,
      fontFamily,
      showOriginal,
      hideAfterMs: effectiveHideAfterMs(hideAfterMs, keepWhileUnchanged, this.textMode),
      textColor,
      backgroundColor,
      maxLines: lines,
      anchorBottom: this.anchorBottom,
    }
    this.window?.webContents.send(Channel.overlayStyle, style)
  }

  private place(): void {
    const window = this.window
    if (!window) return
    const overlay = this.settings.get().overlay
    const all = this.displays.all()
    const desktop = this.region ? toDesktopDip(this.region, all) : null
    const display = desktop?.display ?? all.find((d) => d.isPrimary) ?? all[0]
    if (!display) return

    const { targets } = this.settings.get()
    const plan = trackPlan(targets, overlay.showOriginal)
    let work = display.workArea
    let width = Math.min(overlay.width, work.width)
    // Posición manual: dentro de la pantalla aunque se guardara cerca del borde (o en un monitor que ya
    // no está), pero solo hace falta que quepa una línea; debajo, las que entren (ver `manualRoom`).
    // Con ancla abajo, `y` es el borde inferior de la caja: la ventana termina ahí y el texto, pegado
    // abajo, crece hacia arriba (subtítulos al pie de la pantalla).
    let manual: DipRect | null = null
    this.manualRoom = null
    let anchorBottom = false
    if (overlay.placement === 'manual') {
      const oneLine = overlayHeight(overlay.fontSize, 1, plan)
      const fitted = fitManualRect(boxAt(overlay.x, overlay.y, width, oneLine, overlay.anchor), all)
      if (fitted) {
        work = fitted.display.workArea
        manual = fitted.rect
        width = manual.width
        anchorBottom = overlay.anchor === 'bottom'
        this.manualRoom = anchorBottom ? manual.y + manual.height - work.y : work.y + work.height - manual.y
      }
    }
    this.workHeight = work.height
    const lines = this.effectiveLines(work.height)
    const height = Math.min(overlayHeight(overlay.fontSize, lines, plan), work.height)
    if (lines !== this.sentLines || anchorBottom !== this.anchorBottom) {
      this.anchorBottom = anchorBottom
      this.applyStyle()
    }
    let x: number
    let y: number
    let overlaps = false

    if (manual) {
      x = manual.x
      y = anchorBottom ? manual.y + manual.height - height : manual.y
      if (desktop) overlaps = intersects({ x, y, width, height }, desktop.rect)
    } else if (desktop) {
      ;({ x, y, overlaps } = placeOutside(desktop.rect, work, { width, height }))
    } else {
      // Sin región todavía: abajo y centrado en el monitor principal.
      x = work.x + (work.width - width) / 2
      y = work.y + work.height - height - 48
    }

    window.setBounds({ x: Math.round(x), y: Math.round(y), width, height })
    if (overlaps !== this.overlapping) {
      this.overlapping = overlaps
      this.emit('overlap', overlaps)
    }
  }
}

function intersects(a: DipRect, b: DipRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}
