import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  nextChoice,
  parseChoice,
  resolveTheme,
  THEME_CHOICES,
  THEME_COLORS,
  THEME_LABELS,
  THEME_STORAGE_KEY,
  themeAttribute,
  type ThemeChoice,
} from '../src/store/theme'

const root = new URL('../', import.meta.url)
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8')

const indexHtml = read('index.html')
const appCss = read('src/app.css')

// Alle stilark i appen, som tekst. Preview.svelte er en egen side med egen temavelger.
const styleSources = new Map(
  readdirSync(new URL('src/', root), { recursive: true, encoding: 'utf8' })
    .map((file) => `src/${file.replaceAll('\\', '/')}`)
    .filter((path) => /\.(css|svelte)$/.test(path) && !path.endsWith('/Preview.svelte'))
    .map((path) => [path, read(path)] as const),
)

describe('fargetema', () => {
  it('følger systemet når ingenting er valgt', () => {
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('system', true)).toBe('dark')
  })

  it('lar et eksplisitt valg vinne over systemet', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('dark', true)).toBe('dark')
  })

  it('tolker lagrede verdier og faller tilbake til system', () => {
    expect(parseChoice('light')).toBe('light')
    expect(parseChoice('dark')).toBe('dark')
    expect(parseChoice('system')).toBe('system')
    for (const junk of [null, undefined, '', 'Dark', 'auto', 1, {}, '"dark"']) {
      expect(parseChoice(junk)).toBe('system')
    }
  })

  it('blar gjennom alle valgene og kommer tilbake til start', () => {
    for (const start of THEME_CHOICES) {
      const seen = new Set<ThemeChoice>()
      let choice = start
      for (let i = 0; i < THEME_CHOICES.length; i++) {
        seen.add(choice)
        choice = nextChoice(choice)
      }
      expect(seen.size).toBe(THEME_CHOICES.length)
      expect(choice).toBe(start)
    }
    expect(nextChoice('light')).toBe('dark')
    expect(nextChoice('dark')).toBe('system')
    expect(nextChoice('system')).toBe('light')
  })

  it('setter bare data-theme for eksplisitte valg', () => {
    expect(themeAttribute('system')).toBeNull()
    expect(themeAttribute('light')).toBe('light')
    expect(themeAttribute('dark')).toBe('dark')
  })

  it('har norsk navn på hvert valg', () => {
    expect(THEME_CHOICES.map((choice) => THEME_LABELS[choice])).toEqual(['Lyst', 'Mørkt', 'System'])
  })
})

// index.html setter temaet før appen lastes og kan ikke importere fra src/. Det som står
// der, må derfor holdes likt med src/store/theme.ts og src/app.css for hånd.
describe('fargetema før appen lastes', () => {
  it('leser samme lagringsnøkkel som appen', () => {
    expect(indexHtml).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`)
  })

  it('har samme farge på nettleserens ramme som topplinjen', () => {
    // Rollen --c-surface har fargen; det gamle navnet --surface peker på den.
    const surface = /--c-surface:\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/.exec(appCss)
    expect(surface?.slice(1)).toEqual([THEME_COLORS.light, THEME_COLORS.dark])
    expect(appCss).toMatch(/--surface:\s*var\(--c-surface\);/)

    for (const scheme of ['light', 'dark'] as const) {
      const meta = new RegExp(`content="${THEME_COLORS[scheme]}"\\s+data-scheme="${scheme}"`)
      expect(indexHtml).toMatch(meta)
    }
    expect(indexHtml).toContain(
      `choice === 'dark' ? '${THEME_COLORS.dark}' : '${THEME_COLORS.light}'`,
    )
  })

  it('tvinger color-scheme for et eksplisitt valg, i index.html og i app.css', () => {
    for (const source of [indexHtml, appCss]) {
      expect(source).toMatch(/:root\s*\{\s*color-scheme:\s*light dark;/)
      expect(source).toMatch(/:root\[data-theme='light'\]\s*\{\s*color-scheme:\s*light;/)
      expect(source).toMatch(/:root\[data-theme='dark'\]\s*\{\s*color-scheme:\s*dark;/)
    }
  })
})

describe('fargetema i stilarkene', () => {
  it('finner stilarkene', () => {
    const paths = [...styleSources.keys()]
    expect(paths).toContain('src/app.css')
    expect(paths).toContain('src/map/map.css')
    expect(paths).toContain('src/views/ThemeSwitch.svelte')
    expect(paths.some((path) => path.endsWith('Preview.svelte'))).toBe(false)
    for (const source of styleSources.values()) expect(source.length).toBeGreaterThan(0)
  })

  // En @media (prefers-color-scheme)-regel ville fulgt systemet også når brukeren har
  // valgt det motsatte i temavelgeren.
  it('følger aldri systemet utenom temavelgeren', () => {
    const offenders = [...styleSources]
      .filter(([, source]) => /@media[^{]*prefers-color-scheme/.test(source))
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })

  it('bruker light-dark() bare i tokenene i app.css', () => {
    const offenders = [...styleSources]
      .filter(([path, source]) => path !== 'src/app.css' && source.includes('light-dark('))
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })
})
