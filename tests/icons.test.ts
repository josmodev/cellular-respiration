// Ikonene (design/SPEC.md 1.4): registeret i src/ui/icons.ts, filene i src/assets/icons/
// og den felles komponenten src/ui/Icon.svelte, rendret på tjenersiden.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import Icon from '../src/ui/Icon.svelte'
import {
  ICON_FILES,
  ICONS,
  LUCIDE_ICONS,
  MICRO,
  MICRO_ICONS,
  OWN_ICONS,
  parseIcon,
} from '../src/ui/icons'

const root = new URL('../', import.meta.url)
const read = (path: string): string => readFileSync(new URL(path, root), 'utf8')

describe('registeret', () => {
  test('hver fil er registrert, og hvert navn har en fil', () => {
    const named = [
      ...LUCIDE_ICONS.map((n) => `lucide/${n}`),
      ...OWN_ICONS.map((n) => `own/${n}`),
      ...MICRO_ICONS.map((n) => `micro/${n}`),
    ].sort()
    expect(ICON_FILES).toEqual(named)
  })

  test('Lucide-filene er uendret fra lucide-static 1.77.0 og har lisensen ved siden av', () => {
    for (const name of LUCIDE_ICONS) {
      const source = read(`src/assets/icons/lucide/${name}.svg`)
      expect(source.startsWith('<!-- @license lucide-static v1.77.0 - ISC -->'), name).toBe(true)
      expect(source).toContain('stroke-width="2"')
    }
    expect(read('src/assets/icons/LICENSE-lucide.txt')).toContain('ISC License')
  })

  test('24-rute for Lucide og egne fagtegn, 12-rute for mikrotegnene', () => {
    for (const drawing of Object.values(ICONS)) expect(drawing.grid).toBe(24)
    for (const drawing of Object.values(MICRO)) expect(drawing.grid).toBe(12)
    for (const drawing of [...Object.values(ICONS), ...Object.values(MICRO)]) {
      expect(drawing.nodes.length).toBeGreaterThan(0)
    }
  })

  test('egne tegn har strek i samme stil som Lucide', () => {
    for (const name of OWN_ICONS) {
      const source = read(`src/assets/icons/own/${name}.svg`)
      expect(source, name).toContain('stroke-width="1.75"')
      expect(source, name).toContain('stroke-linecap="round"')
    }
    for (const name of MICRO_ICONS) {
      expect(read(`src/assets/icons/micro/${name}.svg`), name).toContain('stroke-width="1.5"')
    }
  })

  test('mikrotegnene dekker statusene og metadataene i panelhodet', () => {
    for (const name of [
      'draft',
      'checked',
      'addition',
      'irreversible',
      'rate-limiting',
      'hub',
      'spiral',
      'module-week',
      'place',
    ]) {
      expect(MICRO_ICONS).toContain(name)
    }
  })

  test('tolkeren leser hvert attributt i kildefilene, også navn med tall (x1, y2)', () => {
    expect(
      parseIcon('<svg viewBox="0 0 24 24"><line x1="8" x2="16" y1="6" y2="6"/></svg>'),
    ).toEqual({
      grid: 24,
      nodes: [{ tag: 'line', attrs: { x1: '8', x2: '16', y1: '6', y2: '6' } }],
    })
    for (const file of ICON_FILES) {
      const source = read(`src/assets/icons/${file}.svg`).replace(/<!--[\s\S]*?-->/g, '')
      const body = /<svg\b[^>]*>([\s\S]*)<\/svg>/.exec(source)![1]
      // Antall attributter per element, talt med et mønster som godtar alle navn.
      const expected = [...body.matchAll(/<([a-z]+)\b([^>]*?)\/?>/g)].map(
        ([, tag, rest]) => `${tag}:${[...rest.matchAll(/\s([^\s=]+)="/g)].length}`,
      )
      const parsed = parseIcon(source).nodes.map((n) => `${n.tag}:${Object.keys(n.attrs).length}`)
      expect(parsed, file).toEqual(expected)
      for (const node of parseIcon(source).nodes) {
        expect(Object.keys(node.attrs).length, file).toBeGreaterThan(0)
      }
    }
  })

  test('tolkeren avviser det den ikke kan tegne', () => {
    expect(() => parseIcon('<p>nei</p>')).toThrow()
    expect(() => parseIcon('<svg viewBox="0 0 24 24"><text>x</text></svg>')).toThrow()
    expect(() => parseIcon('<svg viewBox="2 2 20 20"><path d="M0 0"/></svg>')).toThrow()
    expect(parseIcon('<svg viewBox="0 0 24 24"><!-- <text> --><path d="M1 1"/></svg>')).toEqual({
      grid: 24,
      nodes: [{ tag: 'path', attrs: { d: 'M1 1' } }],
    })
  })
})

describe('Icon.svelte', () => {
  test('pynt som standard: skjult for skjermleser, 16 px, strek 1,75', () => {
    const { body } = render(Icon, { props: { name: 'x' } })
    expect(body).toContain('aria-hidden="true"')
    expect(body).not.toContain('role="img"')
    expect(body).toMatch(/width="16"/)
    expect(body).toMatch(/height="16"/)
    expect(body).toContain('viewBox="0 0 24 24"')
    expect(body).toContain('stroke-width="1.75"')
    expect(body.match(/<path /g)).toHaveLength(2)
  })

  test('med etikett: et bilde med navn, ikke skjult', () => {
    const { body } = render(Icon, { props: { name: 'focus', size: 20, label: 'Fokuser' } })
    expect(body).toContain('role="img"')
    expect(body).toContain('aria-label="Fokuser"')
    expect(body).not.toContain('aria-hidden')
    expect(body).toMatch(/width="20"/)
  })

  test('mikrotegn: 12 px i 12-rute med strek 1,5, og fyll beholdes', () => {
    const { body } = render(Icon, { props: { micro: 'rate-limiting' } })
    expect(body).toMatch(/width="12"/)
    expect(body).toContain('viewBox="0 0 12 12"')
    expect(body).toContain('stroke-width="1.5"')
    expect(body).toContain('fill="currentColor"')
    const draft = render(Icon, { props: { micro: 'draft' } }).body
    expect(draft).toContain('stroke-dasharray="2.3 1.25"')
  })

  test('alle ikonene kan tegnes', () => {
    for (const name of [...LUCIDE_ICONS, ...OWN_ICONS]) {
      const { body } = render(Icon, { props: { name, size: 16 } })
      expect(body, name).toMatch(/<(path|circle|rect|line|polyline|polygon|ellipse) /)
    }
    for (const micro of MICRO_ICONS) {
      const { body } = render(Icon, { props: { micro } })
      expect(body, micro).toMatch(/<(path|circle|rect|line|polyline|polygon|ellipse) /)
    }
  })

  test('Lucide krympes aldri under 16 px: størrelsene er 16, 20 og 24', () => {
    const source = read('src/ui/Icon.svelte')
    expect(source).toContain('size?: 16 | 20 | 24')
  })
})
