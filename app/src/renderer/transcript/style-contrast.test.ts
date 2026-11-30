// La ventana de Transcripción debe cumplir contraste AA en sus pares texto/fondo, en claro y oscuro.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

import { contrastRatio, MIN_CONTRAST } from '../../shared/contrast.ts'

const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')

function tokens(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1]!, m[2]!]))
}

const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
const light = tokens(css.slice(css.indexOf(':root'), darkStart))
const dark = { ...light, ...tokens(css.slice(darkStart, css.indexOf('* {', darkStart))) }

/** (texto, fondo, descripción) que la ventana usa de verdad. */
const PAIRS: [string, string, string][] = [
  ['text', 'bg', 'líneas del historial'],
  ['text', 'surface', 'texto en botones y selectores'],
  ['muted', 'bg', 'hora de cada línea, parcial y avisos secundarios'],
  ['muted', 'surface', 'etiquetas sobre superficie'],
  ['accent-text', 'accent', 'botón principal e «Ir al final»'],
  ['accent', 'bg', 'indicador de transcribiendo'],
  ['danger', 'bg', '«Micrófono en uso» y botón de borrar'],
  ['error', 'bg', 'aviso de error'],
  ['warning', 'bg', 'aviso de pausa y de modelo'],
  ['focus', 'bg', 'anillo de foco'],
]

for (const [name, theme] of [
  ['claro', light],
  ['oscuro', dark],
] as const) {
  describe(`ventana de Transcripción, tema ${name}`, () => {
    for (const [fg, bg, what] of PAIRS) {
      test(`${what} (${fg} sobre ${bg})`, () => {
        assert.ok(theme[fg] && theme[bg], `faltan los tokens ${fg}/${bg}`)
        assert.ok(contrastRatio(theme[fg]!, theme[bg]!) >= MIN_CONTRAST, `${theme[fg]} sobre ${theme[bg]}`)
      })
    }
  })
}
