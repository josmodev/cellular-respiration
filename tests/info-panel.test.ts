// Informasjonspanelet (design/SPEC.md 3): rammen (hode, faner, sammenleggbare seksjoner),
// innholdet per type og at ingenting faglig er fjernet. Rendres på tjenersiden
// (svelte/server) med det ekte innholdet. Høyden på hodet måles i nettleseren (rapporten for
// etappe B); her låses det som bestemmer den: status først, høyst to faglige merker og «+N».
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import { ledgerEntries, reactionLedger } from '../src/derive/energy'
import DetailPanel from '../src/map/DetailPanel.svelte'
import { FLAG_LABELS, formatSigned, PANEL_UI, UI } from '../src/map/nb'
import {
  additionParts,
  firstSentence,
  hasAddition,
  panelStatus,
  sectionFlags,
  sentences,
  splitLead,
} from '../src/map/panel/info'
import ReactionDetail from '../src/map/panel/ReactionDetail.svelte'
import { resetSections, setSectionOpen } from '../src/map/panel/sections.svelte'
import { consumersOf, producersOf, regulatedBy } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { getStructure } from '../src/structure'
import { nameTerm } from '../src/model/names'
import type { Review } from '../src/model/schema'
import { app, type EntityRef } from '../src/store/app.svelte'

const { graph } = loadGraph()

afterEach(() => {
  for (const group of ['enzymes', 'metabolites', 'routes', 'structures'] as const) {
    app.setHidden(group, false)
  }
  app.resetRevealed()
  app.select(null)
  resetSections()
})

function panel(ref: EntityRef): string {
  app.select(ref)
  return render(DetailPanel, { props: { graph } }).body
}

/** Teksten uten markup, med HTML-entiteter tilbake til tegn. */
function text(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
}

/** Står teksten fra innholdet i panelet (uten hensyn til mellomrom)? */
function has(html: string, content: string): boolean {
  return text(html).includes(content.replace(/\s+/g, ' ').trim())
}

/** Det første elementet med klassen, med innhold. */
function block(html: string, cls: string): string {
  const at = html.indexOf(`class="${cls}`)
  expect(at, cls).toBeGreaterThan(-1)
  const tag = /^<(\w+)/.exec(html.slice(html.lastIndexOf('<', at)))![1]
  let depth = 0
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g')
  re.lastIndex = html.lastIndexOf('<', at)
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1
    if (depth === 0) return html.slice(html.lastIndexOf('<', at), m.index + m[0].length)
  }
  return html.slice(at)
}

const reaction = (id: string) => graph.reactions.get(id)!

/* ---------- kutt etter hel setning ---------- */

describe('kutt etter hel setning (student 10)', () => {
  test('setningene deles bare ved punktum og stor bokstav, ikke ved «ca. 106» eller «s. 8»', () => {
    expect(sentences('Første setning. Andre her. Tredje.')).toEqual([
      'Første setning.',
      'Andre her.',
      'Tredje.',
    ])
    expect(sentences('Det gir ca. 106 ATP, se s. 8 og f.eks. glukose. Så kommer «neste».')).toEqual(
      ['Det gir ca. 106 ATP, se s. 8 og f.eks. glukose.', 'Så kommer «neste».'],
    )
    expect(firstSentence('β-oksidasjon går i runder. Hver runde gir NADH.')).toBe(
      'β-oksidasjon går i runder.',
    )
  })

  test('så mange hele setninger som får plass; alltid minst én; ingen rest når alt får plass', () => {
    const long = `${'a'.repeat(150)}. ${'B'.repeat(40)}. ${'C'.repeat(40)}.`
    const { head, rest } = splitLead(long, 200)
    expect(head.endsWith('.')).toBe(true)
    expect(`${head} ${rest}`).toBe(long)
    expect(head.length).toBeLessThanOrEqual(200)
    expect(splitLead('Kort. Tekst.', 200)).toEqual({ head: 'Kort. Tekst.', rest: '' })
    const first = `${'x'.repeat(300)}. Neste.`
    expect(splitLead(first, 200)).toEqual({ head: `${'x'.repeat(300)}.`, rest: 'Neste.' })
    expect(splitLead('Én. To.', 0)).toEqual({ head: 'Én.', rest: 'To.' })
  })

  test('ingressen for hver reaksjon kuttes aldri midt i en setning', () => {
    for (const r of graph.reactions.values()) {
      const { head, rest } = splitLead(r.core.oneLiner, 200)
      if (!rest) continue
      expect(/[.!?»)]$/.test(head), r.id).toBe(true)
      expect(`${head} ${rest}`.replace(/\s+/g, ' ')).toBe(
        r.core.oneLiner.trim().replace(/\s+/g, ' '),
      )
    }
  })
})

describe('samlet kontrollstatus (teknisk 5)', () => {
  const draft: Review = { status: 'draft', sources: [] }
  const checked: Review = {
    status: 'checked',
    sources: [{ source: 'x' }],
    checkedOn: '2026-11-01',
  }
  test('utkast, kontrollert og delvis kontrollert', () => {
    expect(panelStatus([draft])).toBe('draft')
    expect(panelStatus([checked, checked])).toBe('checked')
    expect(panelStatus([checked, draft])).toBe('partial')
    expect(panelStatus([])).toBe('draft')
  })
})

/* ---------- hodet ---------- */

describe('hodet', () => {
  const cases: [string, EntityRef][] = [
    ['trinn', { kind: 'reaction', id: 'pfk1' }],
    ['enzym', { kind: 'enzyme', id: 'pyruvate-dehydrogenase-enzyme' }],
    ['stoff', { kind: 'metabolite', id: 'acetyl-coa' }],
    ['vei', { kind: 'pathway', id: 'beta-oxidation' }],
    ['planlagt vei', { kind: 'pathway', id: 'galactose-metabolism' }],
    ['kompartment', { kind: 'compartment', id: 'matrix' }],
  ]

  for (const [what, ref] of cases) {
    test(`${what}: status står først, med tekst; høyst to faglige merker før «+N»`, () => {
      const body = panel(ref)
      const head = block(body, 'ip-head')
      const tags = block(head, 'ip-tags')
      const items = tags.split('<li').slice(1)
      expect(items[0]).toMatch(/ip-badge tone-(amber|green)/)
      expect(text(items[0])).toMatch(
        new RegExp(`${PANEL_UI.statusDraft}|${PANEL_UI.statusChecked}`),
      )
      const keyBadges = items.slice(1).filter((li) => /class="ip-badge tone-/.test(li))
      expect(keyBadges.length, what).toBeLessThanOrEqual(2)
      // Tittelen kan få fokus etter navigasjon, og den kompakte linjen finnes (skjult).
      expect(head).toMatch(/<h2 class="ip-title[^"]*" tabindex="-1"/)
      expect(body).toContain('class="ip-compact"')
      expect(body).toMatch(/class="ip-compact[^"]*" aria-hidden="true"/)
      // Lukk står i hodet; den gamle egne lukkeknappen og fokusraden er borte.
      expect(head).toContain(`aria-label="${UI.close}"`)
      expect(body).not.toContain('dp-close')
      expect(body).not.toContain('dp-focus')
    })
  }

  test('PFK-1: tre faglige merker gir to synlige og «+1», og alle står i siden', () => {
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const tags = block(block(body, 'ip-head'), 'ip-tags')
    expect(tags).toContain(`aria-label="${PANEL_UI.moreTags(1)}"`)
    expect(text(tags)).toContain('Irreversibel')
    expect(text(tags)).toContain('Hastighetsbegrensende')
    // Fagtermen i parentes er ikke borte: den står for skjermlesere og i verktøytipset.
    expect(tags).toContain(`title="${FLAG_LABELS['rate-limiting'].replace(/^h/, 'H')}"`)
    // Overlinjen viser den første veien og «+N» for resten.
    expect(text(block(body, 'ip-over'))).toMatch(/Trinn 3 · glykolysen \+1/)
    // Moduluken er en bryter, og stedet står som tekst.
    expect(tags).toMatch(/class="ip-meta ip-week[^"]*" aria-pressed="false"/)
    expect(text(tags)).toContain('moduluke 13')
    expect(text(tags)).toContain(graph.compartments.get('cytosol')!.name.nb)
  })

  test('engelsk term og forkortelse står i undertittelen', () => {
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const enzyme = graph.enzymes.get(reaction('pfk1').enzyme!)!
    expect(text(block(body, 'ip-sub'))).toContain(nameTerm(enzyme.name))
    expect(text(block(body, 'ip-sub'))).toContain(reaction('pfk1').name.nb)
  })

  test('lange navn får den mindre tittelen', () => {
    const body = panel({ kind: 'reaction', id: 'dnp-uncoupling' })
    expect(reaction('dnp-uncoupling').name.nb.length).toBeGreaterThan(28)
    expect(body).toMatch(/class="ip-title ip-title-long"/)
  })

  test('«Ikke fra forelesning» følger reversibilitetsmerket og står alltid synlig', () => {
    for (const id of ['complex-ii', 'isocitrate-dehydrogenase']) {
      expect(reaction(id).reversibleInLecture).toBe(false)
      const tags = block(block(panel({ kind: 'reaction', id }), 'ip-head'), 'ip-tags')
      const first = tags.split('<li').slice(1)[1]
      expect(text(first), id).toContain(UI.notFromLecture)
    }
  })

  test('veinavn skjult: overlinjen viser bare trinnummeret', () => {
    app.setHidden('routes', true)
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    expect(text(block(body, 'ip-over'))).not.toContain('glykolysen')
    expect(text(block(body, 'ip-over'))).toContain('Trinn 3')
  })
})

/* ---------- faner ---------- */

describe('fanene', () => {
  test('roller, id-er og koblinger mellom fane og fanepanel', () => {
    for (const ref of [
      { kind: 'reaction', id: 'pfk1' },
      { kind: 'metabolite', id: 'acetyl-coa' },
      { kind: 'pathway', id: 'glycolysis' },
    ] as EntityRef[]) {
      const body = panel(ref)
      const list = block(body, 'ip-tabs')
      expect(list).toContain('role="tablist"')
      const tabs = [...list.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((m) => m[0])
      expect(tabs.length).toBeGreaterThanOrEqual(2)
      expect(tabs.filter((t) => t.includes('aria-selected="true"'))).toHaveLength(1)
      for (const tab of tabs) {
        const id = /\sid="([^"]+)"/.exec(tab)![1]
        const controls = /aria-controls="([^"]+)"/.exec(tab)![1]
        // Roving tabindex: bare den valgte fanen er i tabulatorrekkefølgen.
        expect(tab).toContain(
          tab.includes('aria-selected="true"') ? 'tabindex="0"' : 'tabindex="-1"',
        )
        const pane = new RegExp(`<div[^>]*role="tabpanel"[^>]*id="${controls}"[^>]*>`).exec(body)
        expect(pane, controls).not.toBeNull()
        expect(pane![0]).toContain(`aria-labelledby="${id}"`)
      }
      expect(text(list)).toContain(PANEL_UI.overview)
      expect(text(list)).toContain(PANEL_UI.sources)
    }
  })

  test('antallet ved Regulering og Kilder er antallet reguleringer og kilder', () => {
    const r = reaction('pfk1')
    const enzyme = graph.enzymes.get(r.enzyme!)!
    const sources =
      r.review.sources.length +
      enzyme.review.sources.length +
      (r.structureChange?.review.sources.length ?? 0)
    const list = text(block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-tabs'))
    expect(list).toContain(`${PANEL_UI.regulation} ${r.regulation.length}`)
    expect(list).toContain(`${PANEL_UI.sources} ${sources}`)
    // Skjermleseren får et skilletegn mellom navnet og antallet.
    const tabs = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-tabs')
    expect(tabs).toContain(`aria-label="${PANEL_UI.regulation}, ${r.regulation.length}"`)
    expect(tabs).toContain(`aria-label="${PANEL_UI.sources}, ${sources}"`)
  })

  test('en fane uten innhold vises ikke (veien uten reguleringssammendrag)', () => {
    const without = [...graph.pathways.values()].find(
      (p) => p.status === 'active' && !p.regulationSummary,
    )!
    expect(text(block(panel({ kind: 'pathway', id: without.id }), 'ip-tabs'))).not.toContain(
      PANEL_UI.regulation,
    )
  })

  test('et stoff uten noe til Oversikt åpner på Regulering, ellers på Oversikt', () => {
    let checked = 0
    for (const m of graph.metabolites.values()) {
      if (regulatedBy(graph, m.id).length === 0) continue
      const core =
        !!getStructure(m.id) ||
        !!m.note ||
        m.carbons !== undefined ||
        producersOf(graph, m.id).length + consumersOf(graph, m.id).length > 0 ||
        m.junctions.length > 0 ||
        m.cannotCross.length > 0
      const body = panel({ kind: 'metabolite', id: m.id })
      const selected = /<button[^>]*aria-selected="true"[^>]*>([\s\S]*?)<\/button>/.exec(body)![1]
      expect(text(selected), m.id).toContain(core ? PANEL_UI.overview : PANEL_UI.regulation)
      if (!core) expect(text(block(body, 'ip-tabs')), m.id).not.toContain(PANEL_UI.overview)
      checked++
    }
    expect(checked).toBeGreaterThan(5)
  })
})

/* ---------- sammenleggbare seksjoner ---------- */

describe('sammenleggbare seksjoner', () => {
  test('h3 > button med aria-expanded og aria-controls; tekst står i siden for Ctrl+F', () => {
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const sections = [...body.matchAll(/<section class="ip-sec[^"]*" data-section="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(sections).toEqual(expect.arrayContaining(['structures', 'explanation', 'cofactors']))
    const explanation = body.slice(body.indexOf('data-section="explanation"'))
    const button = /<h3 class="ip-sec-head"><button[^>]*>/.exec(explanation)![0]
    expect(button).toContain('aria-expanded="false"')
    const controls = /aria-controls="([^"]+)"/.exec(button)![1]
    expect(explanation).toMatch(new RegExp(`id="${controls}"[^>]*hidden="until-found"`))
    expect(has(explanation, reaction('pfk1').explanation!)).toBe(true)
    // Figurene tegnes først når seksjonen åpnes.
    const structures = block(body, 'ip-sec" data-section="structures')
    expect(structures).not.toContain('structure-svg')
  })

  test('utdraget er regnet ut fra innholdet', () => {
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const explanation = block(body, 'ip-sec" data-section="explanation')
    expect(text(block(explanation, 'ip-sec-summary'))).toBe(
      ` ${firstSentence(reaction('pfk1').explanation!)} `.replace(/\s+/g, ' '),
    )
    expect(
      text(block(block(body, 'ip-sec" data-section="structures'), 'ip-sec-summary')),
    ).toContain('F6P → F1,6BP')
  })

  test('åpen seksjon huskes per type og tegner figurene', () => {
    setSectionOpen('structures', true)
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const structures = block(body, 'ip-sec ip-sec-open" data-section="structures')
    expect(structures).toContain('aria-expanded="true"')
    expect(structures).toContain('structure-svg')
  })

  test('under «Skjul navn» viser utdraget av forklaringen ikke teksten', () => {
    app.setHidden('enzymes', true)
    app.reveal('enzymes', reaction('pfk1').enzyme!)
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const explanation = block(body, 'ip-sec" data-section="explanation')
    expect(text(explanation)).toContain(PANEL_UI.textHidden)
    expect(has(explanation, reaction('pfk1').explanation!)).toBe(false)
    expect(text(explanation)).toContain(UI.showAnyway)
  })
})

/* ---------- Oversikt ---------- */

describe('Oversikt for et trinn', () => {
  test('rekkefølgen: ingress, likning, tall, regulering, Må kunne, seksjoner', () => {
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const order = ['ip-lead', 'ip-eq"', 'ip-tiles', 'ip-regstrip', 'ip-must', 'ip-secs'].map(
      (cls) => body.indexOf(`class="${cls}`),
    )
    expect(order.every((at) => at > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  test('Må kunne: tre punkter vises, resten bak «Vis alle (N)»', () => {
    const r = reaction('pfk1')
    expect(r.core.mustKnow.length).toBeGreaterThan(3)
    const must = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-must')
    const items = [...must.matchAll(/<li([^>]*)>/g)].map((m) => m[1])
    expect(items).toHaveLength(r.core.mustKnow.length)
    expect(items.filter((attrs) => !attrs.includes('hidden'))).toHaveLength(3)
    for (const point of r.core.mustKnow) expect(has(must, point)).toBe(true)
    expect(must).toMatch(/aria-expanded="false" aria-controls="[^"]+-list"/)
    expect(text(must)).toContain(PANEL_UI.showAll(r.core.mustKnow.length))
  })

  test('flisene er regnet ut fra støkiometrien', () => {
    const r = reaction('pfk1')
    const tiles = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-tiles')
    const entries = ledgerEntries(graph, reactionLedger(r)).filter(
      (e) => e.metabolite?.kind !== 'main',
    )
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries.slice(0, 4)) {
      expect(text(tiles)).toContain(formatSigned(entry.amount))
    }
    // Bare bærere i to former får farge (ATP/ADP), og alltid med fortegnet.
    expect(tiles).toMatch(/ip-tile[^"]*ip-cost/)
  })

  test('reguleringen i kort form: pluss og minus, navnene som på kartet, «indirekte»', () => {
    const strip = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-regstrip')
    expect(strip).toContain(`aria-label="${PANEL_UI.activators}"`)
    expect(strip).toContain(`aria-label="${PANEL_UI.inhibitors}"`)
    expect(text(strip)).toMatch(/AMP/)
    expect(text(strip)).toContain(`(${PANEL_UI.indirect})`)
  })

  test('skjult regulator: linjen viser antallet, ikke navnene', () => {
    app.setHidden('metabolites', true)
    for (const p of reaction('pfk1').participants) {
      if (p.role === 'main') app.reveal('metabolites', p.m)
    }
    const strip = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-regstrip')
    const inhibitors = reaction('pfk1').regulation.filter((r) => r.effect === 'inhibits')
    expect(text(strip)).toContain(PANEL_UI.namesHidden(inhibitors.length))
    expect(text(strip)).not.toContain('sitrat')
  })
})

/* ---------- ingenting fjernes ---------- */

describe('alt som stod i panelet før, står fortsatt i panelet', () => {
  function openAll(): void {
    for (const type of ['structures', 'structure', 'cofactors', 'subunits', 'protein']) {
      setSectionOpen(type, true)
    }
  }

  test('PFK-1: ingress, Må kunne, forklaring, enzymnotat, kofaktorer, reguleringen, isoenzymer, kilder', () => {
    openAll()
    const r = reaction('pfk1')
    const enzyme = graph.enzymes.get(r.enzyme!)!
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const content = [
      r.core.oneLiner,
      ...r.core.mustKnow,
      ...(r.core.mnemonic ? [r.core.mnemonic] : []),
      r.explanation!,
      ...(enzyme.note ? [enzyme.note] : []),
      ...enzyme.cofactors.flatMap((c) => [c.name.nb, ...(c.note ? [c.note] : [])]),
      ...r.regulation.flatMap((reg) => [reg.note, ...(reg.via ? [reg.via] : [])]),
      ...enzyme.isozymes.map((i) => i.properties),
      ...[r.review, enzyme.review].flatMap((rev) => [
        ...(rev.note ? [rev.note] : []),
        ...rev.sources.flatMap((s) => (s.loc ? [s.loc] : [])),
      ]),
      r.name.nb,
      r.name.en,
    ]
    for (const item of content) expect(has(body, item), item.slice(0, 50)).toBe(true)
  })

  test('acetyl-CoA: merknad, alias, dannes av og brukes av, forgreninger, regulering, kilder', () => {
    openAll()
    const m = graph.metabolites.get('acetyl-coa')!
    const body = panel({ kind: 'metabolite', id: 'acetyl-coa' })
    const content = [
      m.note!,
      ...m.name.aliases,
      ...m.junctions.map((j) => j.note),
      ...m.cannotCross.map((id) => graph.compartments.get(id)!.name.nb),
      ...[...graph.reactions.values()].flatMap((r) =>
        r.regulation.filter((reg) => reg.by === 'acetyl-coa').map((reg) => reg.note),
      ),
      ...(m.review.note ? [m.review.note] : []),
      ...m.review.sources.flatMap((s) => (s.loc ? [s.loc] : [])),
    ]
    for (const item of content) expect(has(body, item), item.slice(0, 50)).toBe(true)
  })

  test('β-oksidasjon: sammendrag, regulering, trinnene, moduluken og kildene', () => {
    const p = graph.pathways.get('beta-oxidation')!
    const body = panel({ kind: 'pathway', id: 'beta-oxidation' })
    const content = [
      p.summary!,
      p.regulationSummary!,
      ...p.name.aliases,
      ...(p.review.note ? [p.review.note] : []),
      ...p.review.sources.flatMap((s) => (s.loc ? [s.loc] : [])),
      ...(p.moduleWeeks?.note ? [p.moduleWeeks.note] : []),
    ]
    for (const item of content) expect(has(body, item), item.slice(0, 50)).toBe(true)
    expect(body).toContain(`href="#/ark/beta-oxidation"`)
  })

  test('kildene: kort navn, hele henvisningen, type, moduluke og stedet ordrett', () => {
    const r = reaction('pfk1')
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    for (const ref of r.review.sources) {
      const source = graph.sources.get(ref.source)!
      expect(has(body, (source.short ?? source.citation).replace(/[.\s]+$/, ''))).toBe(true)
      // Hele henvisningen (foreleser, semester) står som tekst, ikke bare i et verktøytips.
      expect(has(body, source.citation)).toBe(true)
      if (ref.loc) expect(has(body, ref.loc)).toBe(true)
      const kind = PANEL_UI.sourceKind[source.kind]
      expect(
        has(
          body,
          source.moduleWeek === undefined
            ? kind
            : `${kind} · ${PANEL_UI.moduleWeek(source.moduleWeek)}`,
        ),
      ).toBe(true)
    }
  })
})

describe('enzymet med flere trinn', () => {
  test('bryteren «Katalyserer» står under hodet, og trinnet som vises er trykket inn', () => {
    app.select({ kind: 'enzyme', id: 'succinate-dehydrogenase-enzyme' }, 'succinate-dehydrogenase')
    const body = render(DetailPanel, { props: { graph } }).body
    const at = body.indexOf('ip-switch')
    expect(at).toBeGreaterThan(body.indexOf('ip-head'))
    expect(at).toBeLessThan(body.indexOf('ip-tabs'))
  })
})

describe('ReactionDetail alene (reisekortet bruker det ikke)', () => {
  test('rendres uten fokus og uten bryter', () => {
    const body = render(ReactionDetail, { props: { graph, reaction: reaction('fumarase') } }).body
    expect(body).toContain('ip-head')
    expect(body).not.toContain('ip-focus')
  })
})

/* ---------- rettelsene etter kontrollen av etappe B ---------- */

describe('forbehold «ikke fra forelesning» (CLAUDE.md: «Merk det som tillegg»)', () => {
  test('PFK-1: forbeholdene i merknadene står i Oversikt med merket «tillegg»', () => {
    const r = reaction('pfk1')
    const enzyme = graph.enzymes.get(r.enzyme!)!
    const parts = additionParts([r.review.note, enzyme.review.note, r.structureChange?.review.note])
    expect(parts.length).toBeGreaterThan(0)
    const overview = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-pane')
    const addition = block(overview, 'ip-addition')
    expect(text(addition)).toContain(PANEL_UI.addition)
    for (const part of parts) expect(has(addition, part)).toBe(true)
    // Før seksjonene, så det står før det man må åpne.
    expect(overview.indexOf('class="ip-addition')).toBeLessThan(overview.indexOf('class="ip-secs'))
  })

  test('en lukket seksjon med et forbehold har merket «tillegg» på raden', () => {
    const r = reaction('pfk1')
    const enzyme = graph.enzymes.get(r.enzyme!)!
    expect(hasAddition(enzyme.cofactors.map((c) => c.note))).toBe(true)
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const head = block(block(body, 'ip-sec" data-section="cofactors'), 'ip-sec-head')
    expect(text(head)).toContain(PANEL_UI.addition)
    // Og ingen merker uten grunnlag: en seksjon uten forbehold har ikke merket.
    const explanation = block(block(body, 'ip-sec" data-section="explanation'), 'ip-sec-head')
    expect(text(explanation).includes(PANEL_UI.addition)).toBe(
      hasAddition([r.explanation, enzyme.note]),
    )
  })

  test('kompartmentet: merknaden står åpent, ikke i den lukkede kildeseksjonen', () => {
    const compartment = graph.compartments.get('er-membrane')!
    expect(compartment.review.note).toBeTruthy()
    const body = panel({ kind: 'compartment', id: 'er-membrane' })
    const sources = block(body, 'ip-sec" data-section="sources')
    expect(has(sources, compartment.review.note!)).toBe(false)
    const note = block(body, 'ip-note')
    expect(has(note, compartment.review.note!)).toBe(true)
    expect(text(note)).toContain(PANEL_UI.addition)
    expect(body.indexOf('class="ip-note')).toBeLessThan(body.indexOf('data-section="sources"'))
  })

  test('planlagt vei: moduluken (også «ukjent») står åpent', () => {
    const planned = [...graph.pathways.values()].find((p) => p.status === 'planned')!
    const body = panel({ kind: 'pathway', id: planned.id })
    const sources = block(body, 'ip-sec" data-section="sources')
    expect(sources).not.toContain('ip-weekinfo')
    expect(body).toContain('class="ip-weekinfo')
  })

  test('planlagt vei med sammendrag: sammendraget står i panelet, utkastmerket består', () => {
    const withSummary = [...graph.pathways.values()].filter(
      (p) => p.status === 'planned' && p.summary,
    )
    expect(withSummary.map((p) => p.id)).toContain('fatty-acid-elongation-desaturation')
    for (const pathway of withSummary) {
      const body = panel({ kind: 'pathway', id: pathway.id })
      // Første del vises uten klikk; resten ligger i siden bak «Les mer».
      expect(has(body, splitLead(pathway.summary!, 260).head)).toBe(true)
      expect(has(body, pathway.summary!)).toBe(true)
      expect(has(body, UI.planned)).toBe(true)
      expect(pathway.review.status).toBe('draft')
      expect(text(body)).toMatch(/utkast/i)
    }
  })

  test('planlagt vei uten sammendrag: «planlagt» er fortsatt ingressen', () => {
    const bare = [...graph.pathways.values()].find((p) => p.status === 'planned' && !p.summary)!
    const body = panel({ kind: 'pathway', id: bare.id })
    expect(body).toMatch(new RegExp(`class="ip-lead"[^>]*>${UI.planned.slice(0, 20)}`))
  })

  test('reguleringsnotatet kuttes ikke: et forbehold i en senere setning står synlig', () => {
    const ucp1 = reaction('ucp1')
    const regulation = ucp1.regulation.find((r) => /ikke fra forelesning/i.test(r.note))!
    expect(sentences(regulation.note).length).toBeGreaterThan(1)
    const pane = block(
      (() => {
        const body = panel({ kind: 'reaction', id: 'ucp1' })
        const at = body.indexOf('-panel-regulation"')
        expect(at).toBeGreaterThan(-1)
        return body.slice(at)
      })(),
      'ip-reg-note',
    )
    // Hele notatet står synlig i avsnittet (ingenting bak «mer» unntatt «Slik virker det»).
    const shown = pane.replace(/<span class="ip-rest"[^>]*hidden[\s\S]*?<\/span>/g, '')
    expect(has(shown, regulation.note)).toBe(true)
  })
})

describe('statusmerket på en seksjon (blandet status)', () => {
  test('bare der seksjonen avviker fra hodet, og med riktig merke', () => {
    expect(sectionFlags('draft', 'draft')).toEqual({ draft: false, checked: false })
    expect(sectionFlags('checked', 'checked')).toEqual({ draft: false, checked: false })
    expect(sectionFlags('draft', 'checked')).toEqual({ draft: true, checked: false })
    expect(sectionFlags('draft', 'partial')).toEqual({ draft: true, checked: false })
    // Kontrollert seksjon under et hode som ikke er kontrollert: «kontrollert», aldri «utkast».
    expect(sectionFlags('checked', 'draft')).toEqual({ draft: false, checked: true })
    expect(sectionFlags('checked', 'partial')).toEqual({ draft: false, checked: true })
  })
})

describe('nøkkeltall og seksjoner', () => {
  test('ΔG°′ står i en bred flis med enheten, og tallet kuttes ikke', () => {
    const body = panel({ kind: 'reaction', id: 'pyruvate-dehydrogenase' })
    const tiles = block(body, 'ip-tiles')
    const wide = /<li class="ip-tile[^"]*ip-tile-wide[^"]*">[\s\S]*?<\/li>/.exec(tiles)
    expect(wide).not.toBeNull()
    expect(text(wide![0])).toContain(formatSigned(reaction('pyruvate-dehydrogenase').deltaG0!))
    expect(text(wide![0])).toContain(PANEL_UI.kjPerMol)
  })

  test('kofaktorene står som tekst i siden (Ctrl+F); bare figurene venter på åpning', () => {
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    const cofactors = block(body, 'ip-sec" data-section="cofactors')
    expect(cofactors).toContain('hidden="until-found"')
    const enzyme = graph.enzymes.get(reaction('pfk1').enzyme!)!
    for (const c of enzyme.cofactors) if (c.note) expect(has(cofactors, c.note)).toBe(true)
  })

  test('delenzymene: åpen huskes som for de andre seksjonene', () => {
    setSectionOpen('subunits', true)
    const body = panel({ kind: 'enzyme', id: 'pyruvate-dehydrogenase-enzyme' })
    const subunits = block(body, 'ip-sec ip-sec-open" data-section="subunits')
    expect(subunits).toContain('aria-expanded="true"')
  })

  test('stoffet: strukturformelen står rett etter ingressen, før flisene og listene', () => {
    const body = panel({ kind: 'metabolite', id: 'nadh' })
    const at = (needle: string) => body.indexOf(needle)
    expect(at('data-section="structure"')).toBeGreaterThan(at('class="ip-lead'))
    expect(at('data-section="structure"')).toBeLessThan(at('class="ip-tiles'))
    expect(at('data-section="structure"')).toBeLessThan(at(UI.producedBy))
  })

  test('«+N» i hodet er en bryter med aria-expanded, ikke en knapp som forsvinner', () => {
    const head = block(panel({ kind: 'reaction', id: 'pfk1' }), 'ip-head')
    expect(head).toMatch(/class="ip-badge ip-badge-more"[^>]*aria-expanded="false"/)
  })
})
