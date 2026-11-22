// Designsystemet i bruk (design/SPEC.md 1 og 4.2 trinn 7): utenfor tokenfilen src/app.css
// skrives skriftstørrelse, linjehøyde, bokstavavstand, vekt, farge, radius og skygge bare
// med tokenene derfra. Kontrollen leser hvert stilark i src/ (.css og <style> i .svelte) og
// hver style-binding i markeringen (style="…", style:x="…" og style:x={…}). Avstand
// (margin, padding, gap) med rå lengder telles, med et tak som bare kan senkes.
//
// Unntak, med grunn:
// - Kartets SVG-tekst (map.css, far.css og komponentene som tegner kartet) beholder sine
//   størrelser og vekter til kartetrinnet (SPEC 4.2 trinn 8): breddene i src/derive og
//   layouttestene er målt mot dem. Fargene der går likevel gjennom tokenene.
// - Strukturformlene (src/structure/) har egen stabel og breddetabell (SPEC 2.4).
// - Banearkets utskrift setter pt-størrelser og overstyrer fargetokenene med hex, slik
//   design-tokens.test.ts krever. Delene av en likning i banearket (forkortelse, sted, pil,
//   blanke ruter) er relative (em), så de følger cellen både på skjerm og på papir.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const root = new URL('../', import.meta.url)
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8')
const files = readdirSync(new URL('src/', root), { recursive: true, encoding: 'utf8' })
  .map((f) => `src/${f.replaceAll('\\', '/')}`)
  .filter((f) => /\.(css|svelte)$/.test(f))

const TOKEN_FILES = new Set(['src/app.css', 'src/fonts.css'])
/** Kartets SVG-tekst: størrelse og vekt er unntatt, fargene er det ikke. */
const MAP_SVG = [
  /^src\/map\/(map|far|complex|pathwayName)\.css$/,
  /^src\/map\/journey\/journeyMap\.css$/,
  /^src\/map\/(Map\w+|Route\w+|Cell\w+|LipidLayer|FarNameText|FamilyGlyph)\.svelte$/,
  /^src\/map\/journey\/(JourneyMarker|JourneyStageMarks|JourneyTextTag|JourneyTrail|StartFlag|JourneyFlags)\.svelte$/,
]
const STRUCTURE = /^src\/structure\//
/** Banearket: relative størrelser for likningsdelene (se over). */
const RELATIVE_SIZE_OK = new Set(['src/views/SheetView.svelte'])
/**
 * style:x={…} med farge fra data: fargeforklaringen i proteinviseren viser fargene som 3D-
 * visningen faktisk bruker (fra Mol*), så de kan ikke være tokener.
 */
const DATA_COLOR_OK = new Set(['src/protein/ProteinViewer.svelte'])
/**
 * Rå lengder i margin, padding og gap utenfor kartets SVG (målt da kontrollen kom). Taket kan
 * bare senkes: ny avstand skrives med --space-*.
 */
const RAW_SPACING_CAP = 99

interface Rule {
  selector: string
  decls: [string, string][]
  print: boolean
}

/** Stilarket i en fil: hele .css-filen eller <style>-blokkene i en .svelte-fil. */
function styleOf(file: string): string {
  const text = read(file)
  if (file.endsWith('.css')) return text
  return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')
}

/** Reglene (de innerste blokkene), med hver deklarasjon og om de står i @media print. */
function rules(css: string): Rule[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  // Hvor @media print-blokkene begynner og slutter.
  const printSpans: [number, number][] = []
  for (const m of clean.matchAll(/@media print\s*\{/g)) {
    let depth = 0
    for (let i = m.index + m[0].length - 1; i < clean.length; i++) {
      if (clean[i] === '{') depth++
      else if (clean[i] === '}' && --depth === 0) {
        printSpans.push([m.index, i])
        break
      }
    }
  }
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim().replace(/\s+/g, ' '),
    print: printSpans.some(([a, b]) => m.index > a && m.index < b),
    decls: m[2]
      .split(';')
      .map((d) => {
        const i = d.indexOf(':')
        return i < 0 ? null : ([d.slice(0, i).trim(), d.slice(i + 1).trim()] as [string, string])
      })
      .filter((d): d is [string, string] => d !== null && d[0] !== ''),
  }))
}

const RAW_COLOR =
  /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(white|black|red|green|blue|gray|grey|orange|yellow|purple|pink|silver|gold|navy|teal)\b/i
const withoutVars = (value: string): string =>
  value.replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, '')

/** En «strek»: skygge uten uskarphet, i en tokenfarge (understrek, innvendig ring, skille). */
function lineShadow(part: string): boolean {
  const m =
    /^(inset\s+)?(-?[\d.]+(?:px)?)\s+(-?[\d.]+(?:px)?)\s+0(?:px)?(\s+-?[\d.]+(?:px)?)?\s+(var\(--[\w-]+(?:,\s*var\(--[\w-]+\))?\)|currentColor)$/.exec(
      part.trim(),
    )
  return m !== null
}

/** Delene av en kommaliste på øverste nivå (ikke kommaene inne i var()). */
function topLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++
    else if (value[i] === ')') depth--
    else if (value[i] === ',' && depth === 0) {
      parts.push(value.slice(start, i))
      start = i + 1
    }
  }
  parts.push(value.slice(start))
  return parts
}

/** Alle brudd i ett stilark. */
function problems(file: string, css: string): string[] {
  const out: string[] = []
  const mapSvg = MAP_SVG.some((r) => r.test(file))
  for (const rule of rules(css)) {
    if (/@font-face/.test(rule.selector)) continue
    const at = `${file} ${rule.selector}`
    const get = (name: string) => rule.decls.findLast(([k]) => k === name)?.[1]
    for (const [k, v] of rule.decls) {
      // Farger: aldri rå verdier. Masker (alfa) og utskriftens tokenverdier er unntatt.
      if (!/^(-webkit-)?mask(-image)?$/.test(k) && RAW_COLOR.test(withoutVars(v))) {
        const printToken = rule.print && k.startsWith('--')
        if (!printToken) out.push(`${at}: farge ${k}: ${v}`)
      }
      if (k.startsWith('--')) continue
      if (k === 'box-shadow') {
        const ok =
          v === 'none' || /^var\(--shadow-[1-5]\)$/.test(v) || topLevel(v).every(lineShadow)
        if (!ok) out.push(`${at}: skygge ${v}`)
      }
      if (k === 'border-radius' || /^border-(top|bottom)-(left|right)-radius$/.test(k)) {
        if (!v.split(/\s+/).every((x) => x === '0' || /^var\(--radius-(sm|md|lg|full)\)$/.test(x)))
          out.push(`${at}: radius ${v}`)
      }
      if (mapSvg) continue
      if (k === 'font' && v !== 'inherit') out.push(`${at}: font: ${v} (bruk enkeltegenskapene)`)
      if (
        k === 'font-weight' &&
        !/^(var\(--weight-(regular|semibold|bold)\)|inherit|normal)$/.test(v)
      )
        out.push(`${at}: vekt ${v}`)
      if (k === 'font-size') {
        const relative = /^[\d.]+em$/.test(v) && RELATIVE_SIZE_OK.has(file)
        const printSize = rule.print && /^[\d.]+(pt|em)$/.test(v)
        if (!/^var\(--fs-[\w-]+\)$/.test(v) && v !== 'inherit' && !relative && !printSize)
          out.push(`${at}: størrelse ${v}`)
      }
    }
    if (mapSvg) continue
    // Størrelse og linjehøyde settes som par fra tabellen (SPEC 1.1). Linjehøyde 1 er lov
    // for ett tegn eller én linje i en boks med fast høyde.
    const size = /^var\(--fs-([\w-]+)\)$/.exec(get('font-size') ?? '')
    if (size) {
      const lh = get('line-height')
      if (lh !== `var(--lh-${size[1]})` && lh !== '1')
        out.push(`${at}: --fs-${size[1]} uten --lh-${size[1]} (har ${lh ?? 'ingen'})`)
    }
    // Linjehøyde uten størrelse i samme regel: et token, 1 eller arvet. Banearkets likninger
    // (relative størrelser) kan bruke et tall uten enhet, som følger størrelsen.
    const lone = get('line-height')
    if (lone !== undefined && get('font-size') === undefined) {
      const ok =
        /^var\(--lh-[\w-]+\)$/.test(lone) ||
        ['1', 'inherit', 'normal'].includes(lone) ||
        (RELATIVE_SIZE_OK.has(file) && /^[\d.]+$/.test(lone))
      if (!ok) out.push(`${at}: linjehøyde ${lone} uten størrelse`)
    }
    const tracking = get('letter-spacing')
    if (
      tracking !== undefined &&
      !/^var\(--tracking-[\w-]+\)$/.test(tracking) &&
      !['0', 'normal', 'inherit'].includes(tracking)
    )
      out.push(`${at}: bokstavavstand ${tracking}`)
  }
  return out
}

/** Rå lengder (px, rem, em) i margin, padding og gap, utenfor kartets SVG. */
function rawSpacing(file: string, css: string): string[] {
  if (MAP_SVG.some((r) => r.test(file))) return []
  const out: string[] = []
  for (const rule of rules(css)) {
    for (const [k, v] of rule.decls) {
      if (!/^(margin|padding|gap|row-gap|column-gap)(-|$)/.test(k)) continue
      for (const part of withoutVars(v).split(/\s+/))
        if (/^-?[\d.]+(px|rem|em)$/.test(part)) out.push(`${file} ${rule.selector}: ${k} ${part}`)
    }
  }
  return out
}

/** Farger og størrelser satt direkte i markeringen (style="…" og style:egenskap). */
function markupProblems(file: string): string[] {
  if (!file.endsWith('.svelte')) return []
  const text = read(file).replace(/<style[^>]*>[\s\S]*?<\/style>/g, '')
  const out: string[] = []
  for (const m of text.matchAll(/style(?::([\w-]+))?="([^"]*)"/g)) {
    const value = withoutVars(m[2]).replace(/\{[^}]*\}/g, '')
    if (
      RAW_COLOR.test(value) ||
      /font-size|font-weight|line-height|letter-spacing|box-shadow|border-radius/.test(m[1] ?? m[2])
    )
      out.push(`${file}: style ${m[0]}`)
  }
  // style:x={…}: verdien er et uttrykk og kan ikke leses, så egenskapene for typografi,
  // radius og skygge er ikke lov her. Farger (fyll, strek, bakgrunn) er lov i kartets SVG,
  // der de regnes ut fra tokenene, og der fargen kommer fra data (DATA_COLOR_OK).
  const mapSvg = MAP_SVG.some((r) => r.test(file))
  for (const m of text.matchAll(/style:([a-z][\w-]*)=\{/g)) {
    const prop = m[1]
    const type = /^(font-size|font-weight|line-height|letter-spacing|box-shadow|border-radius)$/
    const color = /^(color|background(-color)?|fill|stroke|border(-\w+)?-color|outline-color)$/
    if ((type.test(prop) || color.test(prop)) && !mapSvg && !DATA_COLOR_OK.has(file))
      out.push(`${file}: style:${prop}={…}`)
  }
  return out
}

const checked = files.filter((f) => !TOKEN_FILES.has(f) && !STRUCTURE.test(f))

describe('designsystemet i bruk: bare tokener utenfor app.css', () => {
  test('stilarkene i src/ bruker tokenene for størrelse, vekt, farge, radius og skygge', () => {
    expect(checked.length).toBeGreaterThan(80)
    expect(checked.flatMap((f) => problems(f, styleOf(f)))).toEqual([])
  })

  test('markeringen setter ingen rå farger eller størrelser', () => {
    expect(checked.flatMap(markupProblems)).toEqual([])
  })

  test('rå avstand (margin, padding, gap) blir ikke flere', () => {
    const raw = checked.flatMap((f) => rawSpacing(f, styleOf(f)))
    expect(raw.length).toBeLessThanOrEqual(RAW_SPACING_CAP)
  })

  test('de gamle enkelttokenene for radius og skygge er borte', () => {
    const app = read('src/app.css')
    expect(app).not.toMatch(/--radius:\s/)
    expect(app).not.toMatch(/--shadow:\s/)
    expect(app).not.toMatch(/--paper-shadow:\s/)
  })

  test('kontrollen fanger det den skal', () => {
    const css = `
      .a { font-size: 13px; font-weight: 650; color: #333; }
      .b { font: 600 1rem/1.2 var(--font-ui); }
      .c { font-size: var(--fs-sm); }
      .d { font-size: var(--fs-sm); line-height: var(--lh-base); }
      .e { border-radius: 50%; box-shadow: 0 2px 8px rgb(0 0 0 / 20%); }
      .f { box-shadow: 0 4px 12px var(--ink); background: rgba(0, 0, 0, 0.1); }
      .g { border: 1px solid white; }
      .i { line-height: 1.4; }
      .j { line-height: 30px; letter-spacing: -0.02em; }
      @media print { .h { font-size: 9pt; --c-text: #111; color: #222; } }`
    const found = problems('src/x.css', css).join('\n')
    for (const s of [
      '.a: størrelse 13px',
      '.a: vekt 650',
      '.a: farge color: #333',
      '.b: font: 600',
      '.c: --fs-sm uten --lh-sm (har ingen)',
      '.d: --fs-sm uten --lh-sm (har var(--lh-base))',
      '.e: radius 50%',
      '.e: skygge 0 2px 8px',
      '.f: skygge 0 4px 12px var(--ink)',
      '.f: farge background',
      '.g: farge border',
      '.h: farge color: #222',
      '.i: linjehøyde 1.4 uten størrelse',
      '.j: linjehøyde 30px uten størrelse',
      '.j: bokstavavstand -0.02em',
    ])
      expect(found).toContain(s)
    expect(found).not.toContain('9pt')
    expect(found).not.toContain('--c-text: #111')
  })

  test('kontrollen godtar tokenene, streker i tokenfarge og kartets egne størrelser', () => {
    const css = `
      .a { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--weight-semibold); }
      .b { font-size: var(--fs-xs); line-height: 1; color: var(--c-text-2); }
      .c { border-radius: var(--radius-md) var(--radius-md) 0 0; box-shadow: var(--shadow-3); }
      .d { box-shadow: inset 0 -2px 0 var(--accent), 0 0 0 1px var(--c-rule); }
      .e { mask-image: linear-gradient(#000, transparent); }
      .f { line-height: var(--lh-sm); letter-spacing: var(--tracking-caps); }
      .g { line-height: 1; letter-spacing: 0; }`
    expect(problems('src/x.css', css)).toEqual([])
    expect(problems('src/views/SheetView.svelte', `.equation { line-height: 1.5; }`)).toEqual([])
    expect(rawSpacing('src/x.css', `.a { margin: 3px var(--space-2) 0.5em; gap: 0; }`)).toEqual([
      'src/x.css .a: margin 3px',
      'src/x.css .a: margin 0.5em',
    ])
    const map = `.mk-station-name { font-size: 13.5px; font-weight: 620; fill: var(--station-text); }`
    expect(problems('src/map/map.css', map)).toEqual([])
    expect(problems('src/map/map.css', `.x text { fill: #fff; }`).join()).toContain('farge')
  })
})
