// Fontene (design/SPEC.md del 2): hvert ikke-ASCII-tegn som kan vises, får forventet font i
// hver stabel. Tegnene hentes fra verdiene i YAML-filene under content/, layout/ og
// structures/ (ikke kommentarene) og fra strenger, maltekst og stilark i src/ (ikke
// kommentarer og regulære uttrykk). Hvilken font som tegner et tegn, avgjøres som i
// nettleseren: første familie i stabelen der tegnet er innenfor unicode-range og finnes i
// filens tegntabell.
import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, test } from 'vitest'
import { parseAllDocuments } from 'yaml'
import { preloadHref, PRELOAD_FONT } from '../scripts/preloadFont'
import { woff2Codepoints } from './woff2'

const root = new URL('../', import.meta.url)
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8')
const files = (dir: string): string[] =>
  readdirSync(new URL(`${dir}/`, root), { recursive: true, encoding: 'utf8' }).map(
    (file) => `${dir}/${file.replaceAll('\\', '/')}`,
  )

const appCss = read('src/app.css')
const fontsCss = read('src/fonts.css')

// ---------- fontene slik fonts.css beskriver dem ----------

interface Face {
  family: string
  style: 'normal' | 'italic'
  file: string | null // null: local(), en systemfont uten fil i appen
  range: [number, number][] | null
  codepoints: Set<number> | null
}

function parseRange(value: string): [number, number][] {
  return value.split(',').map((part) => {
    const [a, b] = part.trim().replace(/^U\+/i, '').split('-')
    return [parseInt(a, 16), parseInt(b ?? a, 16)]
  })
}

const faces: Face[] = [...fontsCss.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
  const family = /font-family:\s*'([^']+)'/.exec(body)![1]
  const file = /url\('\.\/([^']+)'\)/.exec(body)?.[1] ?? null
  const range = /unicode-range:\s*([^;]+);/.exec(body)?.[1]
  return {
    family,
    style: /font-style:\s*italic/.test(body) ? 'italic' : 'normal',
    file: file ? `src/${file}` : null,
    range: range ? parseRange(range) : null,
    codepoints: file ? woff2Codepoints(readFileSync(new URL(`src/${file}`, root))) : null,
  }
})

function stack(name: string): string[] {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(appCss)![1]
  return value.split(',').map((family) => family.trim().replace(/^'|'$/g, ''))
}

/** Familien som tegner tegnet, eller null når det faller til en systemfont. */
function resolve(families: string[], cp: number, style: 'normal' | 'italic'): string | null {
  for (const family of families) {
    const candidates = faces.filter((face) => face.family === family)
    if (candidates.length === 0) return null // system-ui, Georgia osv.
    const face = candidates.find((f) => f.style === style) ?? candidates[0]
    if (!face.codepoints) return null
    if (face.range && !face.range.some(([a, b]) => cp >= a && cp <= b)) continue
    if (face.codepoints.has(cp)) return family
  }
  return null
}

// ---------- tegnene som kan vises ----------

function yamlStrings(source: string, out: Set<string>): void {
  const walk = (value: unknown): void => {
    if (typeof value === 'string') out.add(value)
    else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        out.add(key)
        walk(inner)
      }
    }
  }
  for (const doc of parseAllDocuments(source)) walk(doc.toJS())
}

/** Strenger og maler i TypeScript, uten kommentarer og regulære uttrykk. */
function tsStrings(source: string, out: Set<string>): void {
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, false)
  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      out.add(node.text)
    }
    node.forEachChild(visit)
  }
  visit(file)
}

const stripCss = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')

function svelteStrings(source: string, out: Set<string>): void {
  let markup = source
  for (const [whole, body] of source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    tsStrings(body, out)
    markup = markup.replace(whole, '')
  }
  for (const [whole, body] of source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    out.add(stripCss(body))
    markup = markup.replace(whole, '')
  }
  out.add(markup.replace(/<!--[\s\S]*?-->/g, ''))
}

const shown = new Set<string>()
for (const dir of ['content', 'layout', 'structures']) {
  for (const path of files(dir).filter((p) => /\.ya?ml$/.test(p))) yamlStrings(read(path), shown)
}
for (const path of files('src')) {
  if (path.endsWith('.ts')) tsStrings(read(path), shown)
  else if (path.endsWith('.svelte')) svelteStrings(read(path), shown)
  else if (path.endsWith('.css')) shown.add(stripCss(read(path)))
}

// Kombinerende tegn står bare i regulære uttrykk og normalisering av søketekst.
const EXEMPT = new Set([0x0300, 0x036f])

const codepoints = [
  ...new Set(
    [...shown]
      .join('')
      .split('')
      .flatMap((s) => [...s])
      .map((c) => c.codePointAt(0)!),
  ),
]
  .filter((cp) => cp > 0x7f && !EXEMPT.has(cp))
  .sort((a, b) => a - b)

const show = (cps: number[]): string =>
  cps.map((cp) => `${String.fromCodePoint(cp)} U+${cp.toString(16).toUpperCase()}`).join(', ')

// Forventet font per tegn (SPEC 2.2). Alt som ikke står her, skal komme fra hovedfonten
// i stabelen: Source Sans 3 i grensesnittet og MK Display (STIX Two Text) i titler.
const UI_EXPECT: Record<string, string> = {
  'MK Symbols': '↺⇄⇌⊣Ⓟ◷★',
  'MK Sub': 'ᵢ',
}
const DISPLAY_EXPECT: Record<string, string> = {
  'MK Symbols': '←↑→↓↺⇄⇌≈≤≥⊣Ⓟ◌◷★',
  'MK Sub': 'ᵢ',
  // Godtatt (SPEC 2.2): i titler faller disse tilbake til Source Sans.
  'Source Sans 3': '►◄✓✗',
}

function expected(table: Record<string, string>, main: string, cp: number): string {
  const char = String.fromCodePoint(cp)
  return Object.entries(table).find(([, chars]) => chars.includes(char))?.[0] ?? main
}

describe('fontfilene', () => {
  test('fonts.css og stablene i app.css henger sammen', () => {
    const families = new Set(faces.map((f) => f.family))
    expect([...families].sort()).toEqual([
      'MK Display',
      'MK Sans Fallback',
      'MK Sub',
      'MK Symbols',
      'Source Sans 3',
    ])
    expect(stack('font-ui').slice(0, 3)).toEqual(['Source Sans 3', 'MK Sub', 'MK Symbols'])
    expect(stack('font-display').slice(0, 4)).toEqual([
      'MK Display',
      'MK Symbols',
      'Source Sans 3',
      'MK Sub',
    ])
    expect(appCss).toMatch(/--font-mono:\s*var\(--font-ui\);/)
    for (const face of faces) {
      if (face.file) expect(face.codepoints!.size, face.file).toBeGreaterThan(0)
    }
  })

  test('hver fil lastes med font-display: swap, og bare symbolfilene har unicode-range', () => {
    for (const [, body] of fontsCss.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      if (!body.includes('url(')) continue
      expect(body).toContain('font-display: swap')
    }
    const ranged = faces.filter((f) => f.range).map((f) => f.family)
    expect(ranged.sort()).toEqual(['MK Sub', 'MK Symbols'])
  })

  test('symbolfilene har hvert tegn i sin unicode-range', () => {
    for (const face of faces.filter((f) => f.range && f.codepoints)) {
      const missing = face.range!.flatMap(([a, b]) =>
        Array.from({ length: b - a + 1 }, (_, i) => a + i).filter(
          (cp) => !face.codepoints!.has(cp),
        ),
      )
      expect(show(missing), face.family).toBe('')
    }
  })

  test('lisensteksten ligger ved siden av fontene og ikonene', () => {
    const fontDir = files('src/assets/fonts')
    for (const license of [
      'LICENSE-source-sans.txt',
      'LICENSE-stix-two.txt',
      'LICENSE-noto-sans.txt',
    ]) {
      expect(fontDir).toContain(`src/assets/fonts/${license}`)
      expect(read(`src/assets/fonts/${license}`)).toContain('SIL OPEN FONT LICENSE Version 1.1')
    }
    expect(read('src/assets/icons/LICENSE-lucide.txt')).toContain('ISC License')
  })
})

describe('tegnene i innholdet og koden', () => {
  test('finner tegnene som må dekkes', () => {
    if (process.env.FONT_CHARS) console.log(show(codepoints))
    // Stikkprøver: norske bokstaver, gresk, hevet og senket skrift, piler og fagtegn.
    for (const char of 'æøåØÅαβγΔ₂⁺⁻→⇌⇄⊣ᵢ−–«»') {
      expect(codepoints, char).toContain(char.codePointAt(0))
    }
    // Kommentarer og regulære uttrykk telles ikke.
    for (const char of '⌊⌋②╱│') expect(codepoints, char).not.toContain(char.codePointAt(0))
  })

  for (const style of ['normal', 'italic'] as const) {
    test(`--font-ui (${style}): hvert tegn får forventet font`, () => {
      const families = stack('font-ui')
      const wrong = codepoints.filter(
        (cp) => resolve(families, cp, style) !== expected(UI_EXPECT, 'Source Sans 3', cp),
      )
      expect(
        wrong.map((cp) => `${show([cp])}: ${resolve(families, cp, style) ?? 'systemfont'}`),
      ).toEqual([])
    })
  }

  test('--font-display: hvert tegn får forventet font', () => {
    const families = stack('font-display')
    const wrong = codepoints.filter(
      (cp) => resolve(families, cp, 'normal') !== expected(DISPLAY_EXPECT, 'MK Display', cp),
    )
    expect(
      wrong.map((cp) => `${show([cp])}: ${resolve(families, cp, 'normal') ?? 'systemfont'}`),
    ).toEqual([])
  })
})

describe('kartet og strukturformlene beholder sin font', () => {
  test('kartets SVG-tekst bruker --font-map, som er systemfonten', () => {
    const map = read('src/map/map.css')
    expect(map).toMatch(/\.mk-svg \{[^}]*font-family: var\(--font-map\);/)
    expect(map).not.toContain('var(--font-ui)')
    expect(stack('font-map')[0]).toBe('system-ui')
  })

  test('strukturformlene bruker Helvetica-stabelen breddetabellen er laget for', () => {
    expect(read('src/structure/StructureG.svelte')).toContain('var(--font-structure')
    expect(stack('font-structure')).toEqual(['Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'])
  })
})

describe('forhåndslasting', () => {
  test('bare grensesnittfonten, med kildestien i utviklingsserveren', () => {
    expect(preloadHref(undefined)).toBe(`/${PRELOAD_FONT}`)
    expect(faces.some((f) => f.file === PRELOAD_FONT)).toBe(true)
  })

  test('med hash-navnet ved bygging, relativt til index.html', () => {
    const bundle = {
      a: { type: 'chunk', fileName: 'assets/index-abc.js' },
      b: { type: 'asset', fileName: 'assets/mk-display-600-x1.woff2', originalFileNames: [] },
      c: {
        type: 'asset',
        fileName: 'assets/SourceSans3VF-Upright.ttf-Q9.woff2',
        originalFileNames: [PRELOAD_FONT],
      },
    }
    expect(preloadHref(bundle)).toBe('./assets/SourceSans3VF-Upright.ttf-Q9.woff2')
    expect(preloadHref({ a: bundle.a })).toBeNull()
  })
})
