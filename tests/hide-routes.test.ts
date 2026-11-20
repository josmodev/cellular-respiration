// «Skjul navn» → Veinavn fra nivået «vei» og innover (steg 3, rest b og c): stubbene,
// merkene ved fokus og skjermleseretikettene røper ikke veinavnene, og etappene av
// hovedlinjen krever like mange klikk.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { computeFar } from '../src/derive/far'
import { computeLayout } from '../src/derive/layout'
import { linkReveal } from '../src/map/farView'
import { focusTagText } from '../src/map/focus'
import { FOCUS_UI } from '../src/map/nb'
import { buildLinkViews } from '../src/map/view'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const map = computeLayout(graph)
const far = computeFar(graph, map)
const canvas = readFileSync(new URL('../src/map/MapCanvas.svelte', import.meta.url), 'utf8')

describe('stubbene i nivået «vei»', () => {
  test('teksten («til glykolysen») er en strek når veinavnet er skjult, og avsløres med et klikk', () => {
    const port = canvas.slice(
      canvas.indexOf('{#each ports as p'),
      canvas.indexOf('{/each}', canvas.indexOf('{#each ports as p')),
    )
    expect(port).toContain("app.isHidden('routes', p.port.toPathway)")
    expect(port).toContain('data-reveal={blank ? p.port.toPathway : undefined}')
    expect(port).toContain("data-reveal-group={blank ? 'routes' : undefined}")
    expect(port).toContain('class="mk-port-blank"')
    // Etiketten til skjermlesere nevner heller ikke veien.
    expect(port).toMatch(/aria-label=\{blank\s+\? blankAria\(UI\.hiddenRoute, app\.clickReveals\)/)
    // Hver stubb som fører til en vei med navn, er berørt.
    expect(map.ports.length).toBeGreaterThan(5)
  })
})

describe('stilen til stubbene (src/map/map.css)', () => {
  /** Reglene i en CSS-fil: selektorlisten (uten kommentarer) og deklarasjonene. */
  function rules(css: string): { selectors: string[]; body: string }[] {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
    return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selectors: m[1]
        .split(',')
        .map((sel) => sel.trim())
        .filter(Boolean),
      body: m[2],
    }))
  }
  const css = rules(readFileSync(new URL('../src/map/map.css', import.meta.url), 'utf8'))

  test('streken for et skjult navn er en regel for seg, ikke en del av hover-regelen', () => {
    const blank = css.find((rule) => rule.selectors.includes('.mk-port-blank'))!
    expect(blank.selectors).toEqual(['.mk-port-blank'])
  })

  test('stubben får markeringsfargen ved hover og valgt, uten å endre strekbredden', () => {
    for (const part of ['dots', 'chevron', 'pill']) {
      for (const state of [':hover', '.mk-selected']) {
        const selector = `.mk-port${state} .mk-port-${part}`
        const owning = css.filter((rule) => rule.selectors.includes(selector))
        expect(owning.length, selector).toBeGreaterThan(0)
        for (const rule of owning) {
          expect(rule.body, selector).not.toMatch(/stroke-width/)
          expect(rule.body, selector).not.toMatch(/var\(--text-muted\)/)
        }
        expect(
          owning.some((rule) => /stroke:\s*var\(--selection\)/.test(rule.body)),
          selector,
        ).toBe(true)
      }
    }
  })
})

describe('merkene ved fokus («fra β-oksidasjon»)', () => {
  test('står som «fra skjult vei» når veinavnet er skjult, som merket i statuslinjen', () => {
    expect(focusTagText('in', FOCUS_UI.hiddenName)).toBe('fra skjult vei')
    expect(focusTagText('out', FOCUS_UI.hiddenName)).toBe('til skjult vei')
    const inputs = canvas.slice(
      canvas.indexOf('const focusTagInputs'),
      canvas.indexOf('const FOCUS_SCALE_STEP'),
    )
    expect(inputs).toContain("app.isHidden('routes', tag.pathway) ? FOCUS_UI.hiddenName : known")
    const tags = canvas.slice(canvas.indexOf('{#each placedFocusTags as placed'))
    expect(tags).toMatch(
      /app\.isHidden\('routes', placed\.tag\.pathway\)\s+\? FOCUS_UI\.hiddenName/,
    )
  })
})

describe('trinnene en vei deler med en annen vei', () => {
  test('etiketten uten veinavn nevner ingen vei', () => {
    const views = buildLinkViews(graph, map)
    expect(views.length).toBeGreaterThan(0)
    const names = [...graph.pathways.values()].map((p) => p.name.nb)
    for (const view of views) {
      expect(view.plainLabel).toMatch(/^Trinn \d+: /)
      for (const name of names) expect(view.plainLabel, view.reaction).not.toContain(name)
    }
    expect(canvas).toMatch(/app\.hidden\.routes\s*\?\s*link\.plainLabel\s*:\s*link\.label/)
  })

  test('uten navn på reaksjonen («Trinn n»): skjulte navn, og mens spørsmålet venter', () => {
    const names = [...graph.reactions.values()].map((r) => r.name.nb)
    for (const view of buildLinkViews(graph, map)) {
      expect(view.stepLabel).toMatch(/^Trinn \d+$/)
      for (const name of names) expect(view.stepLabel).not.toContain(name)
    }
    expect(canvas).toMatch(/maskedReaction === link\.reaction \|\|[\s\S]{0,80}\? link\.stepLabel/)
  })
})

describe('etappene av hovedlinjen med skjulte veinavn (rest c)', () => {
  const linkOf = (id: string) => far.links.find((link) => link.id === id)!

  test('ATP ut og elektronene: første klikk avslører det klikket nummer to velger', () => {
    for (const id of ['atp-out', 'carriers', 'glut']) {
      const revealed = new Set<string>()
      const hidden = (pathway: string) => !revealed.has(pathway)
      const link = linkOf(id)
      const ids = linkReveal(link, far.routes, hidden)
      // Første klikk: avslører veien etappen velger (link.route), og eieren.
      expect(ids, id).toContain(link.route)
      for (const reveal of ids!) revealed.add(reveal)
      // Andre klikk: ingenting igjen å avsløre, så klikket velger veien, og panelet har
      // ikke noe skjult navn å holde tilbake.
      expect(linkReveal(link, far.routes, hidden), id).toBeNull()
      expect(hidden(link.route)).toBe(false)
    }
    // ATP ut hører til ATP-syntesen, som står i oksidativ fosforylering.
    expect(linkReveal(linkOf('atp-out'), far.routes, () => true)).toEqual([
      'atp-synthesis',
      'oxphos',
    ])
    expect(linkReveal(linkOf('carriers'), far.routes, () => true)).toEqual(['oxphos'])
  })

  test('klikket avslører alle veiene på etappen (data-reveal-also)', () => {
    const link = readFileSync(new URL('../src/map/RouteLink.svelte', import.meta.url), 'utf8')
    expect(link).toContain('data-reveal-also=')
    expect(canvas).toContain("hidden.getAttribute('data-reveal-also')")
  })
})
