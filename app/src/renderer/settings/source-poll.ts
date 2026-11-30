// Refresco en vivo de la lista de aplicaciones con audio mientras la pestaña Inicio está a la vista.
// Sin DOM ni temporizadores propios: el reloj y la visibilidad se inyectan para poder probarlo.

import type { AudioSourcesInfo } from '../../shared/ipc.ts'

/** Cada cuánto se refresca la lista de aplicaciones mientras la pestaña está a la vista. */
export const REFRESH_MS = 3000

export interface SourcePollDeps {
  list: () => Promise<AudioSourcesInfo>
  /** Lista nueva. */
  onList: (info: AudioSourcesInfo) => void
  /** La consulta falló; la última lista conocida sigue valiendo. */
  onFailure: () => void
  isHidden: () => boolean
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (handle: unknown) => void
  /** Se llama cuando la ventana cambia de visibilidad; devuelve cómo dejar de escuchar. */
  onVisibilityChange: (fn: () => void) => () => void
  intervalMs?: number
}

export interface SourcePoll {
  /** Consulta ya (si no hay otra en curso y la ventana se ve). Resuelve cuando termina. */
  refresh(): Promise<void>
  stop(): void
}

/**
 * Consulta al arrancar, cada `intervalMs` y al volver a ser visible la ventana. Nunca solapa dos consultas,
 * no consulta con la ventana oculta y, tras `stop`, no entrega más resultados (ni de una consulta en curso).
 */
export function startSourcePoll(deps: SourcePollDeps): SourcePoll {
  let alive = true
  let busy = false
  const refresh = async () => {
    if (!alive || busy || deps.isHidden()) return
    busy = true
    try {
      const info = await deps.list()
      if (alive) deps.onList(info)
    } catch {
      if (alive) deps.onFailure()
    } finally {
      busy = false
    }
  }
  const timer = deps.setInterval(() => void refresh(), deps.intervalMs ?? REFRESH_MS)
  const unlisten = deps.onVisibilityChange(() => void refresh())
  void refresh()
  return {
    refresh,
    stop() {
      if (!alive) return
      alive = false
      deps.clearInterval(timer)
      unlisten()
    },
  }
}
