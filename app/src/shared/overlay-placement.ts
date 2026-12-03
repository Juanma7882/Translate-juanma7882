// Dónde poner el overlay para que no tape la región traducida (y el OCR no lea su propio texto).

import type { DipRect } from './ipc.ts'

export interface Placement {
  x: number
  y: number
  /** `true` si no hubo forma de evitar que el overlay tape parte de la región. */
  overlaps: boolean
}

/** Separación por defecto entre la región y el overlay, en DIP. */
export const DEFAULT_GAP = 12

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), Math.max(min, max))

function intersects(a: DipRect, b: DipRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/**
 * Posición de un overlay de `size` para `region` dentro de `workArea` (todo en DIP del escritorio).
 * Se prefiere debajo de la región, después encima y, si la región ocupa casi toda la pantalla,
 * el lado con más espacio. Siempre queda centrado sobre la región y dentro del área de trabajo.
 */
export function placeOutside(
  region: DipRect,
  workArea: DipRect,
  size: { width: number; height: number },
  gap = DEFAULT_GAP,
): Placement {
  const x = clamp(region.x + region.width / 2 - size.width / 2, workArea.x, workArea.x + workArea.width - size.width)
  const belowY = region.y + region.height + gap
  const aboveY = region.y - gap - size.height
  const bottom = workArea.y + workArea.height
  const fitsBelow = belowY + size.height <= bottom
  const fitsAbove = aboveY >= workArea.y

  let y: number
  if (fitsBelow) y = belowY
  else if (fitsAbove) y = aboveY
  else {
    // No cabe a ningún lado: el lado con más espacio, pegado al borde del área de trabajo.
    const spaceBelow = bottom - (region.y + region.height)
    const spaceAbove = region.y - workArea.y
    y = spaceBelow >= spaceAbove ? bottom - size.height : workArea.y
  }
  y = clamp(y, workArea.y, bottom - size.height)
  return { x, y, overlaps: intersects({ x, y, ...size }, region) }
}

const overlapArea = (a: DipRect, b: DipRect): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

const distanceTo = (area: DipRect, p: { x: number; y: number }): number =>
  Math.hypot(Math.max(area.x - p.x, 0, p.x - (area.x + area.width)), Math.max(area.y - p.y, 0, p.y - (area.y + area.height)))

/**
 * Recuadro de los subtítulos en posición manual tal como se ve: dentro del área de trabajo de su
 * monitor (el que contiene su esquina superior izquierda; si ninguno, el que más comparte con él o el
 * más cercano). Así un recuadro guardado cerca del borde, o en un monitor que ya no existe, sigue
 * entero a la vista. `null` si no hay monitores.
 */
export function fitManualRect<T extends { workArea: DipRect }>(rect: DipRect, displays: readonly T[]): { display: T; rect: DipRect } | null {
  if (displays.length === 0) return null
  const corner = { x: rect.x, y: rect.y }
  const display =
    displays.find((d) => distanceTo(d.workArea, corner) === 0 && corner.x < d.workArea.x + d.workArea.width && corner.y < d.workArea.y + d.workArea.height) ??
    displays.reduce((best, d) => {
      const [a, b] = [overlapArea(rect, d.workArea), overlapArea(rect, best.workArea)]
      if (a !== b) return a > b ? d : best
      return distanceTo(d.workArea, corner) < distanceTo(best.workArea, corner) ? d : best
    })
  const work = display.workArea
  const width = Math.min(rect.width, work.width)
  const height = Math.min(rect.height, work.height)
  return {
    display,
    rect: { x: clamp(rect.x, work.x, work.x + work.width - width), y: clamp(rect.y, work.y, work.y + work.height - height), width, height },
  }
}

/** Qué borde de la caja de subtítulos marca la `y` guardada de una posición manual. */
export type Anchor = 'top' | 'bottom'

/**
 * Ancla de un recuadro elegido para los subtítulos: en la mitad inferior de la pantalla, el borde de
 * abajo (el texto crece hacia arriba, como un subtítulo); en la superior, el de arriba.
 */
export function anchorFor(rect: DipRect, area: DipRect): Anchor {
  return rect.y + rect.height / 2 > area.y + area.height / 2 ? 'bottom' : 'top'
}

/** La `y` que se guarda para `rect` con `anchor`: su borde superior o el inferior. */
export function anchorY(rect: DipRect, anchor: Anchor): number {
  return anchor === 'bottom' ? rect.y + rect.height : rect.y
}

/** Recuadro de una caja de `height` cuya posición guardada es (`x`, `y`) con `anchor`. */
export function boxAt(x: number, y: number, width: number, height: number, anchor: Anchor): DipRect {
  return { x, y: anchor === 'bottom' ? y - height : y, width, height }
}

/** Visible mínimo (en DIP) de un overlay arrastrado: siempre queda un trozo al alcance del ratón. */
export const MIN_VISIBLE = 48

/**
 * Mantiene un overlay arrastrado dentro del escritorio (la caja que envuelve a todas las áreas de
 * trabajo): el borde superior nunca sale de la pantalla, siempre quedan `MIN_VISIBLE` píxeles
 * visibles a los lados y `minBottom` por abajo (el overlay pasa el alto de una línea para que, al
 * soltarlo, quepa donde quedó sin saltar).
 */
export function clampToAreas(rect: DipRect, areas: readonly DipRect[], minVisible = MIN_VISIBLE, minBottom = minVisible): { x: number; y: number } {
  if (areas.length === 0) return { x: rect.x, y: rect.y }
  const left = Math.min(...areas.map((a) => a.x))
  const top = Math.min(...areas.map((a) => a.y))
  const right = Math.max(...areas.map((a) => a.x + a.width))
  const bottom = Math.max(...areas.map((a) => a.y + a.height))
  return {
    x: clamp(rect.x, left - rect.width + minVisible, right - minVisible),
    y: clamp(rect.y, top, bottom - minBottom),
  }
}
