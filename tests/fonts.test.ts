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

  test('lisenstekstene følger med i bygget (public/licenses/), like kildene', () => {
    const sources = [
      ...files('src/assets/fonts').filter((f) => /LICENSE-.*\.txt$/.test(f)),
      'src/assets/icons/LICENSE-lucide.txt',
    ]
    expect(files('public/licenses').sort()).toEqual(
      sources.map((f) => `public/licenses/${f.split('/').pop()}`).sort(),
    )
    for (const f of sources) expect(read(`public/licenses/${f.split('/').pop()}`), f).toBe(read(f))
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

/** Stabelen med `var(--x)` slått opp, slik nettleseren ser den. */
function resolvedStack(name: string): string[] {
  return stack(name).flatMap((family) => {
    const m = /^var\(--([\w-]+)\)$/.exec(family)
    return m ? resolvedStack(m[1]) : [family]
  })
}

/** Kartets SVG-stilark (tekst i kartet). panel.css, ip.css, journey.css og rail.css er HTML. */
const MAP_SHEETS = [
  'src/map/map.css',
  'src/map/far.css',
  'src/map/complex.css',
  'src/map/pathwayName.css',
  'src/map/journey/journeyMap.css',
]

/** Svelte-filene under src/map som er HTML ved siden av kartet, med sine egne fonter. */
const MAP_HTML_DIRS = ['src/map/panel/', 'src/map/rail/']

/** Hver `font-family:` og `font:` i et stilark (ikke egendefinerte egenskaper som --x-font:). */
const fontDecls = (css: string): { prop: string; value: string }[] =>
  [...stripCss(css).matchAll(/(?<![\w-])(font(?:-family)?)\s*:\s*([^;{}]+)/g)].map(
    ([, prop, value]) => ({ prop, value: value.trim() }),
  )

/** Lovlig i kartet: arve, eller kartfonten (for `font:` med stil, vekt og størrelse foran). */
function mapFontOk(prop: string, value: string): boolean {
  if (value === 'inherit' || value === 'var(--font-map)') return true
  if (prop !== 'font') return false
  const lead = String.raw`(?:normal|italic|oblique|small-caps|bold|bolder|lighter|\d{3}|[\d.]+(?:px|em|rem|%)(?:\/[\d.]+(?:px|em|rem|%)?)?)`
  return new RegExp(String.raw`^(?:${lead}\s+)+var\(--font-map\)$`).test(value)
}

describe('kartet bruker grensesnittfonten, strukturformlene sin egen', () => {
  // Stabelen er den samme som --font-ui, så tegntestene for --font-ui over gjelder kartet.
  test('kartets SVG-tekst bruker --font-map, som er --font-ui (SPEC trinn 8a)', () => {
    const map = read('src/map/map.css')
    expect(map).toMatch(/\.mk-svg \{[^}]*font-family: var\(--font-map\);/)
    expect(appCss).toMatch(/--font-map:\s*var\(--font-ui\);/)
    expect(resolvedStack('font-map')).toEqual(stack('font-ui'))
  })

  test('kartets stilark setter bare inherit eller var(--font-map) som font', () => {
    const wrong = MAP_SHEETS.flatMap((file) =>
      fontDecls(read(file))
        .filter(({ prop, value }) => !mapFontOk(prop, value))
        .map(({ prop, value }) => `${file}: ${prop}: ${value}`),
    )
    expect(wrong).toEqual([])
    expect(fontDecls(read('src/map/map.css')).length).toBeGreaterThan(0)
  })

  test('kartets komponenter setter ingen annen font (strukturformlene ligger i src/structure)', () => {
    const wrong: string[] = []
    for (const file of files('src/map')) {
      if (file.endsWith('.ts')) {
        // Fonten settes i stilarkene, ikke fra kode (style.fontFamily, setAttribute('font-family')).
        const strings = new Set<string>()
        tsStrings(read(file), strings)
        const hits = [...strings].filter((text) => /(?<![\w-])font(?:-family)?(?![\w-])/.test(text))
        if (/\bfontFamily\b/.test(read(file))) hits.push('fontFamily')
        wrong.push(...hits.map((hit) => `${file}: ${hit}`))
        continue
      }
      if (!file.endsWith('.svelte')) continue
      const source = read(file)
      let markup = source.replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
      const styles = [...markup.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(
        ([, body]) => body,
      )
      markup = markup.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '')
      // Attributter (font-family="…", font="…"), style:font-family og style="font-…".
      for (const [hit] of markup.matchAll(
        /(?<![\w-])(?:style:)?font(?:-family)?\s*=|style\s*=\s*["'{][^"'}]*(?<![\w-])font(?:-family)?\s*:/g,
      )) {
        wrong.push(`${file}: ${hit}`)
      }
      if (MAP_HTML_DIRS.some((dir) => file.startsWith(dir))) continue
      for (const body of styles) {
        for (const { prop, value } of fontDecls(body)) {
          if (!mapFontOk(prop, value)) wrong.push(`${file}: ${prop}: ${value}`)
        }
      }
    }
    expect(wrong).toEqual([])
  })

  test('x-høyden i kartet justeres, men ikke i strukturformlene', () => {
    const map = stripCss(read('src/map/map.css'))
    expect(map).toMatch(/\.mk-svg \{[^}]*font-size-adjust: ex-height [\d.]+;/)
    expect(map).toMatch(/\.mk-svg \.structure \{[^}]*font-size-adjust: none;/)
  })

  test('strukturformlene bruker Helvetica-stabelen breddetabellen er laget for', () => {
    expect(read('src/structure/StructureG.svelte')).toContain('var(--font-structure')
    expect(stack('font-structure')).toEqual(['Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'])
  })
})

// ---------- serifen bare i titler på minst 18 px, i vekt 600 og upright ----------

interface CssRule {
  selectors: string[]
  decls: Map<string, string>
}

/** Reglene i et stilark, med @media-blokkene flatet ut (bare de innerste blokkene). */
function cssRules(css: string): CssRule[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
    selectors: sel
      .split(',')
      .map((part) => part.trim().replace(/\s+/g, ' '))
      .filter(Boolean),
    decls: new Map(
      body
        .split(';')
        .map((d) => d.split(':'))
        .filter((kv) => kv.length >= 2)
        .map(([k, ...v]) => [k.trim(), v.join(':').trim()]),
    ),
  }))
}

/**
 * Tokenene for størrelse og vekt i src/app.css (`--fs-2xl: 1.5rem`, `--weight-semibold:
 * 600`), så en regel som skriver `var(--fs-2xl)` sjekkes med verdien tokenet har.
 */
const TYPE_TOKENS = new Map(
  [...read('src/app.css').matchAll(/(--(?:fs|weight)-[\w-]+):\s*([^;]+);/g)].map((m) => [
    m[1],
    m[2].trim(),
  ]),
)

/** `var(--fs-2xl)` → `1.5rem`; annet står som det er. */
function token(value: string): string {
  const m = /^var\((--(?:fs|weight)-[\w-]+)\)$/.exec(value.trim())
  return (m && TYPE_TOKENS.get(m[1])) ?? value
}

/** px for en lengde; em og % regnes mot forelderens størrelse. */
function toPx(value: string, parent: number): number | null {
  const m = /^([\d.]+)(px|rem|em|%)$/.exec(token(value))
  if (!m) return null
  const n = Number(m[1])
  return { px: n, rem: n * 16, em: n * parent, '%': (n / 100) * parent }[m[2]]!
}

const DISPLAY_FONT = /var\(--font-(atlas|display)\b/

function stylesheets(): [string, string][] {
  return files('src')
    .filter((f) => f.endsWith('.css') || f.endsWith('.svelte'))
    .map((f): [string, string] => {
      const text = read(f)
      if (f.endsWith('.css')) return [f, text]
      return [f, [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')]
    })
}

/** Brudd på regelen i ett stilark: serif-regler og alt som overstyrer eller arver fra dem. */
function serifProblems(file: string, css: string): string[] {
  const rules = cssRules(css)
  const problems: string[] = []
  for (const rule of rules) {
    const font = rule.decls.get('font')
    const family = rule.decls.get('font-family')
    if (!(font && DISPLAY_FONT.test(font)) && !(family && DISPLAY_FONT.test(family))) continue
    let size: number | null = null
    if (font) {
      const m = /^(\d+)\s+([\d.]+(?:px|rem|em|%))(?:\/[\d.]+)?\s/.exec(font)
      if (!m || m[1] !== '600' || /italic/.test(font))
        problems.push(`${file} ${rule.selectors}: ${font}`)
      size = m ? toPx(m[2], 16) : null
    }
    if (rule.decls.has('font-size')) size = toPx(rule.decls.get('font-size')!, 16)
    if (size === null || size < 18) problems.push(`${file} ${rule.selectors}: under 18 px`)
    if (rule.decls.has('font-weight') && token(rule.decls.get('font-weight')!) !== '600')
      problems.push(`${file} ${rule.selectors}: vekt ${rule.decls.get('font-weight')}`)
    if (/italic/.test(rule.decls.get('font-style') ?? ''))
      problems.push(`${file} ${rule.selectors}: kursiv`)

    // Samme velger (f.eks. i en @media-blokk), samme element med en klasse til eller i en
    // annen sammenheng (`.t.lang`, `.ark .t`), eller etterkommere i samme stilark.
    for (const sel of rule.selectors) {
      for (const other of rules) {
        if (other === rule) continue
        for (const o of other.selectors) {
          const last = o.split(/\s+/).pop() ?? ''
          const same =
            o === sel ||
            (!sel.includes(' ') &&
              new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[.:[])`).test(last))
          const child = o.startsWith(`${sel} `)
          if (!same && !child) continue
          const ownFont = other.decls.get('font') ?? other.decls.get('font-family') ?? ''
          if (ownFont && !DISPLAY_FONT.test(ownFont)) continue // har byttet bort serifen
          if (other.decls.get('display') === 'none') continue
          const where = `${file} ${o}`
          const s = other.decls.get('font-size')
          const px = s ? toPx(s, size ?? 16) : null
          if (px !== null && px < 18) problems.push(`${where}: ${s} arver serifen under 18 px`)
          if (/italic/.test(other.decls.get('font-style') ?? ''))
            problems.push(`${where}: kursiv i serifen`)
          const w = other.decls.get('font-weight')
          if (w && token(w) !== '600') problems.push(`${where}: vekt ${w} i serifen`)
          // strong og b ber om «bolder» (900 fra 600); serifen har bare 600.
          if (child && /(^|\s)(strong|b)$/.test(o) && token(w ?? '') !== '600')
            problems.push(`${where}: strong/b uten font-weight: 600`)
          // i og em blir kunstig skråstilt, med mindre en regel for dem bytter til --font-ui.
          if (
            child &&
            /(^|\s)(i|em)$/.test(o) &&
            !rules.some(
              (r) =>
                r.selectors.includes(o) &&
                /var\(--font-ui\)/.test(r.decls.get('font-family') ?? r.decls.get('font') ?? ''),
            )
          )
            problems.push(`${where}: kursiv i serifen`)
        }
      }
    }
  }
  return problems
}

describe('serifen bare i store titler', () => {
  test('hver serif-regel er 600, upright og minst 18 px, også i overstyringer og etterkommere', () => {
    const all = stylesheets().flatMap(([file, css]) => serifProblems(file, css))
    expect(all).toEqual([])
  })

  test('kontrollen fanger overstyringer under 18 px, kursiv og strong', () => {
    const css = `
      .t { font: 600 1.2rem/1.2 var(--font-atlas); }
      .t i { font-size: 0.85rem; font-weight: 400; }
      .t strong { font-size: 1.6rem; }
      @media (max-width: 600px) { .t { font-size: 1.05rem; } }
      .u { font: 600 1.25rem/1.3 var(--font-atlas); }
      .u span { font-family: var(--font-ui); font-size: 1rem; }
      .u strong { font-size: 1.6rem; font-weight: 600; }
      .v { font: 600 1.2rem/1.2 var(--font-atlas); }
      .v em { color: red; }`
    const found = serifProblems('x.css', css).join('\n')
    expect(found).toContain('.t i: 0.85rem')
    expect(found).toContain('.t i: vekt 400')
    expect(found).toContain('.t strong: strong/b')
    expect(found).toContain('x.css .t: 1.05rem')
    expect(found).toContain('.v em: kursiv i serifen')
    expect(found).not.toContain('.u')
  })

  test('kontrollen leser tokenene for størrelse og vekt i app.css', () => {
    const css = `
      .a { font-family: var(--font-display); font-size: var(--fs-2xl); font-weight: var(--weight-semibold); }
      .b { font-family: var(--font-display); font-size: var(--fs-sm); }
      .c { font-family: var(--font-display); font-size: var(--fs-xl); font-weight: var(--weight-bold); }
      .a.d { font-size: var(--fs-xs); }
      .ark .a { font-size: var(--fs-sm); }
      .ab { font-size: var(--fs-xs); }`
    const found = serifProblems('x.css', css).join('\n')
    expect(found).not.toMatch(/x\.css \.a: /)
    expect(found).toContain('x.css .b: under 18 px')
    expect(found).toContain('x.css .c: vekt var(--weight-bold)')
    expect(found).toContain('.a.d: var(--fs-xs) arver serifen under 18 px')
    expect(found).toContain('.ark .a: var(--fs-sm) arver serifen under 18 px')
    expect(found).not.toContain('.ab')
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
