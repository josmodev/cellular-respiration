// Designsystemets tokens i src/app.css (design/SPEC.md del 1): typeskala, fargetrinn,
// fargeroller og toner i lyst og mørkt tema, avstand, radius og skygger, og at de gamle
// navnene peker på de nye.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

// Alle egendefinerte egenskaper i :root-blokkene (ikke temablokkene og utskriften).
const tokens = new Map<string, string>()
for (const [, body] of css.matchAll(/(?:^|\n):root\s*\{([^}]*)\}/g)) {
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    tokens.set(name, value.replace(/\s+/g, ' ').trim())
  }
}

type Theme = 'light' | 'dark'

/** Verdien i et tema, med var() og light-dark() løst opp. */
function resolve(name: string, theme: Theme, depth = 0): string {
  expect(depth, `sirkel i ${name}`).toBeLessThan(10)
  const raw = tokens.get(name)
  expect(raw, `${name} finnes`).toBeDefined()
  return resolveValue(raw!, theme, depth)
}

function resolveValue(value: string, theme: Theme, depth: number): string {
  const ld = /^light-dark\((.*)\)$/.exec(value)
  if (ld) {
    // Del på kommaet på øverste nivå.
    let level = 0
    let split = -1
    for (let i = 0; i < ld[1].length; i++) {
      const c = ld[1][i]
      if (c === '(') level++
      else if (c === ')') level--
      else if (c === ',' && level === 0) split = i
    }
    const part = theme === 'light' ? ld[1].slice(0, split) : ld[1].slice(split + 1)
    return resolveValue(part.trim(), theme, depth + 1)
  }
  const v = /^var\((--[\w-]+)\)$/.exec(value)
  if (v) return resolve(v[1], theme, depth + 1)
  return value
}

const HUES = ['primary', 'green', 'red', 'amber', 'magenta', 'violet', 'orange', 'ochre', 'blue']
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]
const HEX = /^#[0-9a-f]{6}$/

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('typeskala', () => {
  const SCALE: [string, string, string][] = [
    ['xs', '0.75rem', '16px'],
    ['sm', '0.875rem', '20px'],
    ['base', '1rem', '24px'],
    ['lg', '1.125rem', '26px'],
    ['xl', '1.25rem', '26px'],
    ['2xl', '1.5rem', '28px'],
    ['3xl', '1.875rem', '34px'],
    ['4xl', '2.25rem', '40px'],
    ['5xl', '3rem', '48px'],
    ['6xl', '6.5rem', '104px'],
  ]

  test('hver størrelse har sin linjehøyde, i hele piksler ved 16 px rot', () => {
    for (const [step, size, line] of SCALE) {
      expect(tokens.get(`--fs-${step}`), step).toBe(size)
      // I rem, som størrelsen, så linjehøyden følger brukerens skriftinnstilling.
      expect(tokens.get(`--lh-${step}`), step).toBe(`${parseFloat(line) / 16}rem`)
      expect(Number.isInteger(parseFloat(line)), step).toBe(true)
    }
  })

  test('fra brødteksten og opp synker linjehøyden relativt når størrelsen øker', () => {
    const ratios = SCALE.slice(2).map(
      ([, size, line]) => parseFloat(line) / (parseFloat(size) * 16),
    )
    for (let i = 1; i < ratios.length; i++) {
      expect(ratios[i]).toBeLessThanOrEqual(ratios[i - 1] + 1e-9)
    }
  })

  test('vekter og bokstavavstand', () => {
    expect(tokens.get('--weight-regular')).toBe('400')
    expect(tokens.get('--weight-semibold')).toBe('600')
    expect(tokens.get('--weight-bold')).toBe('700')
    expect(tokens.get('--tracking-tight')).toBe('-0.01em')
    expect(tokens.get('--tracking-caps')).toBe('0.06em')
  })

  test('grensesnittet er 16 px', () => {
    expect(css).toMatch(/body \{[^}]*font-size: var\(--fs-base\);/)
  })
})

describe('fargetrinn', () => {
  test('ti trinn for hver farge, like i begge temaer', () => {
    for (const hue of [...HUES, 'neutral']) {
      for (const step of STEPS) {
        const value = tokens.get(`--${hue}-${step}`)
        expect(value, `--${hue}-${step}`).toMatch(HEX)
      }
    }
  })

  test('nøytral har de ekstra trinnene', () => {
    expect(tokens.get('--neutral-0')).toBe('#fffefb')
    expect(tokens.get('--neutral-850')).toBe('#302040')
    expect(tokens.get('--neutral-950')).toBe('#180d24')
    expect(tokens.get('--neutral-975')).toBe('#120919')
  })

  test('trinnene blir mørkere fra 50 til 900', () => {
    for (const hue of [...HUES, 'neutral']) {
      const lum = STEPS.map((step) => luminance(tokens.get(`--${hue}-${step}`)!))
      for (let i = 1; i < lum.length; i++) expect(lum[i], `${hue}`).toBeLessThan(lum[i - 1])
    }
  })
})

describe('fargeroller i lyst og mørkt tema', () => {
  // [rolle, trinn i lyst, trinn i mørkt] etter SPEC 1.2.
  const ROLES: [string, string, string][] = [
    ['c-surface', 'neutral-0', 'neutral-900'],
    ['c-surface-page', 'neutral-50', 'neutral-950'],
    ['c-surface-sunken', 'neutral-100', 'neutral-975'],
    ['c-surface-raised', 'neutral-0', 'neutral-850'],
    ['c-text', 'neutral-900', 'neutral-100'],
    ['c-text-2', 'neutral-600', 'neutral-300'],
    ['c-text-3', 'neutral-500', 'neutral-400'],
    ['c-rule', 'neutral-200', 'neutral-800'],
    ['c-control', 'neutral-500', 'neutral-400'],
    ['c-action', 'primary-600', 'primary-300'],
    ['c-action-text', '#ffffff', 'neutral-950'],
    ['c-link', 'primary-700', 'primary-300'],
    ['c-focus', 'blue-500', 'blue-300'],
    ['c-must-bg', 'primary-50', 'primary-900'],
    ['c-must-line', 'primary-500', 'primary-400'],
    ['c-must-label', 'primary-700', 'primary-200'],
    ['c-must-icon', 'primary-600', 'primary-300'],
    ['c-switch-off', 'neutral-500', 'neutral-400'],
    ['c-switch-knob', 'neutral-0', 'neutral-950'],
    ['c-handle', 'neutral-400', 'neutral-500'],
  ]
  const hexOf = (ref: string) => (ref.startsWith('#') ? ref : tokens.get(`--${ref}`)!)

  test.each(ROLES)('--%s', (role, light, dark) => {
    expect(resolve(`--${role}`, 'light')).toBe(hexOf(light))
    expect(resolve(`--${role}`, 'dark')).toBe(hexOf(dark))
  })

  test('--c-surface-overlay er flaten med 94 % dekning', () => {
    expect(tokens.get('--c-surface-overlay')).toBe(
      'light-dark(rgb(255 254 251 / 94%), rgb(36 21 50 / 94%))',
    )
    expect(resolve('--c-surface', 'light')).toBe('#fffefb')
    expect(resolve('--c-surface', 'dark')).toBe('#241532')
  })

  test('toner for hver farge: flate, merketekst, tekst, ikon og strek', () => {
    const TONE: Record<string, [number, number]> = {
      bg: [100, 900],
      fg: [800, 200],
      ink: [700, 300],
      icon: [600, 400],
      line: [500, 400],
    }
    for (const hue of HUES) {
      for (const [part, [light, dark]] of Object.entries(TONE)) {
        expect(resolve(`--${hue}-${part}`, 'light'), `${hue}-${part}`).toBe(
          tokens.get(`--${hue}-${light}`),
        )
        expect(resolve(`--${hue}-${part}`, 'dark'), `${hue}-${part}`).toBe(
          tokens.get(`--${hue}-${dark}`),
        )
      }
    }
  })

  test('kontrast: tekst, merker og fokusring', () => {
    for (const theme of ['light', 'dark'] as const) {
      const surface = resolve('--c-surface', theme)
      const sunken = resolve('--c-surface-sunken', theme)
      for (const bg of [surface, sunken]) {
        expect(contrast(resolve('--c-text', theme), bg), theme).toBeGreaterThanOrEqual(12.8)
        expect(contrast(resolve('--c-text-2', theme), bg), theme).toBeGreaterThanOrEqual(5.6)
        expect(contrast(resolve('--c-text-3', theme), bg), theme).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrast(resolve('--c-focus', theme), surface), theme).toBeGreaterThanOrEqual(3)
      expect(
        contrast(resolve('--c-action-text', theme), resolve('--c-action', theme)),
        theme,
      ).toBeGreaterThanOrEqual(4.5)
      for (const hue of HUES) {
        const label = `${hue} ${theme}`
        expect(
          contrast(resolve(`--${hue}-fg`, theme), resolve(`--${hue}-bg`, theme)),
          label,
        ).toBeGreaterThanOrEqual(8)
        expect(contrast(resolve(`--${hue}-ink`, theme), surface), label).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('avstand, radius og skygger', () => {
  test('avstandsskalaen', () => {
    const SPACE: Record<string, string> = {
      '0-5': '2px',
      '1': '4px',
      '1-5': '6px',
      '2': '8px',
      '3': '12px',
      '4': '16px',
      '6': '24px',
      '8': '32px',
      '12': '48px',
      '16': '64px',
    }
    for (const [step, value] of Object.entries(SPACE)) {
      expect(tokens.get(`--space-${step}`), step).toBe(value)
    }
  })

  test('radius', () => {
    expect(tokens.get('--radius-sm')).toBe('4px')
    expect(tokens.get('--radius-md')).toBe('8px')
    expect(tokens.get('--radius-lg')).toBe('12px')
    expect(tokens.get('--radius-full')).toBe('999px')
  })

  test('fem skyggenivåer, med egen verdi i mørkt tema', () => {
    for (const level of [1, 2, 3, 4, 5]) {
      const value = tokens.get(`--shadow-${level}`)
      expect(value, `--shadow-${level}`).toMatch(/light-dark\(rgb\(16 23 30 \/ \d+%\), rgb\(0 0 0/)
    }
  })
})

describe('de gamle navnene peker på de nye', () => {
  const ALIASES: [string, string][] = [
    ['bg', 'c-surface-page'],
    ['surface', 'c-surface'],
    ['surface-2', 'c-surface-sunken'],
    ['text', 'c-text'],
    ['text-muted', 'c-text-2'],
    ['border', 'c-rule'],
    ['accent', 'c-action'],
    ['accent-contrast', 'c-action-text'],
    ['focus-ring', 'c-focus'],
    ['paper', 'c-surface-overlay'],
    ['paper-solid', 'c-surface'],
    ['paper-2', 'c-surface-sunken'],
    ['paper-rule', 'c-rule'],
    ['ink', 'c-text'],
    ['ink-soft', 'c-text-3'],
  ]

  test.each(ALIASES)('--%s', (old, role) => {
    expect(tokens.get(`--${old}`)).toBe(`var(--${role})`)
  })

  test('kartets rom og blodbåndet er fortsatt bokstavelig hex (map-mastery-testene)', () => {
    for (const name of ['map-bg', 'compartment-cytosol', 'compartment-matrix', 'blood']) {
      expect(tokens.get(`--${name}`)).toMatch(/^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/)
    }
  })

  test('utskriften av banearket overstyrer også de nye navnene', () => {
    const sheet = readFileSync(new URL('../src/views/SheetView.svelte', import.meta.url), 'utf8')
    const print = sheet.slice(sheet.indexOf('@media print'))
    for (const name of [
      'c-surface',
      'c-surface-page',
      'c-surface-sunken',
      'c-text',
      'c-text-2',
      'c-rule',
    ]) {
      expect(print, name).toMatch(new RegExp(`--${name}: #[0-9a-f]{3,6};`))
    }
  })
})

describe('kartets egne farger', () => {
  // Plomme og fersken, som cellen. Kartets SVG leser de vanlige navnene, og
  // .mk-svg setter dem til disse.
  const MAP_COLOURS: [string, string, string][] = [
    ['--ink', '--map-ink', 'light-dark(#33233f, #eadfe8)'],
    ['--ink-soft', '--map-ink-soft', 'light-dark(#77667f, #a390ac)'],
    ['--text-muted', '--map-text-muted', 'light-dark(#655670, #bba9c1)'],
    ['--surface', '--map-surface', 'light-dark(#ffffff, #241532)'],
    ['--surface-2', '--map-surface-2', 'light-dark(#f3eaee, #302040)'],
    ['--paper-solid', '--map-paper-solid', 'light-dark(#fdf7f4, #1d1129)'],
    ['--border', '--map-border', 'light-dark(#dccdd6, #443254)'],
  ]

  test('kartets SVG får sine egne farger', () => {
    const map = readFileSync(new URL('../src/map/map.css', import.meta.url), 'utf8')
    const svg = /\.mk-svg \{([^}]*)\}/.exec(map)?.[1] ?? ''
    for (const [name, frozen, value] of MAP_COLOURS) {
      expect(tokens.get(frozen), frozen).toBe(value)
      expect(svg, name).toContain(`${name}: var(${frozen});`)
    }
    // Mørk tekst oppå sporfargen, som før (#2a1c00).
    expect(tokens.get('--trail-on')).toBe('#2a1c00')
  })
})

describe('fargene i «Lyset»', () => {
  test.each(['light', 'dark'] as const)('er lesbare i %s tema', (theme) => {
    const on = (name: string, bg: string) => contrast(resolve(name, theme), resolve(bg, theme))
    for (const bg of ['--map-bg', '--compartment-cytosol', '--light-panel']) {
      for (const name of ['--light-ink', '--light-muted', '--light-on']) {
        expect(on(name, bg), `${name} på ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    for (const name of ['--light-right', '--light-wrong']) {
      expect(on(name, '--light-panel'), name).toBeGreaterThanOrEqual(4.5)
      expect(on('--light-on-text', name), `tekst på ${name}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(on('--light-on-text', '--light-on')).toBeGreaterThanOrEqual(4.5)
    // Streker og merker i cellen.
    for (const name of ['--light-glow', '--light-halo', '--trip-mark']) {
      expect(on(name, '--compartment-cytosol'), name).toBeGreaterThanOrEqual(3)
    }
  })
})
