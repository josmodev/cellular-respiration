// Søket i kartet (src/derive/search.ts, panelet «Søk» i skinnen): normalisering, rangering,
// stoffer som står flere steder, og at søket er slått av der det ville røpe svar. Bygger på
// det ekte innholdet, så testene sier noe om kartet studenten faktisk ser.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { computeLayout } from '../src/derive/layout'
import {
  buildSearchIndex,
  matchedAlso,
  normalize,
  search,
  SEARCH_LIMIT,
  SEARCH_MAX_PER_METABOLITE,
  type SearchHit,
} from '../src/derive/search'
import { blockedTools, maskBlocked, openTool, searchBlocked } from '../src/map/rail/blocked'
import LayerPanel from '../src/map/rail/LayerPanel.svelte'
import MapRail from '../src/map/rail/MapRail.svelte'
import { RAIL_UI } from '../src/map/rail/text'
import { loadGraph } from '../src/model/load'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const { graph } = loadGraph()
const map = computeLayout(graph)
const index = buildSearchIndex(graph, map)

const ids = (hits: readonly SearchHit[]) => hits.map((h) => `${h.entry.kind}:${h.entry.id}`)

describe('normalisering', () => {
  test('små bokstaver; mellomrom, bindestrek, apostrof og + faller bort', () => {
    expect(normalize('Acetyl-CoA')).toBe('acetylcoa')
    expect(normalize('acetyl coa')).toBe('acetylcoa')
    expect(normalize("3'-AMP")).toBe('3amp')
    expect(normalize('fruktose-1,6-bisfosfat')).toBe('fruktose16bisfosfat')
  })

  test('senket og hevet skrift blir vanlige tegn', () => {
    expect(normalize('CO₂')).toBe('co2')
    expect(normalize('FADH₂')).toBe('fadh2')
    expect(normalize('NAD⁺')).toBe(normalize('nad+'))
    expect(normalize('NAD⁺')).toBe('nad')
    expect(normalize('Mg²⁺')).toBe('mg2')
  })

  test('greske bokstaver treffer som tegn og skrevet ut, på norsk og engelsk', () => {
    expect(normalize('α-ketoglutarat')).toBe(normalize('alfa-ketoglutarat'))
    expect(normalize('α-ketoglutarate')).toBe(normalize('alpha-ketoglutarate'))
    expect(normalize('β-oksidasjon')).toBe(normalize('beta-oksidasjon'))
    expect(normalize('γ')).toBe('gamma')
    expect(normalize('trans-Δ²-enoyl-CoA')).toBe('transdelta2enoylcoa')
  })

  test('æ, ø og å beholdes, andre aksenter faller bort', () => {
    expect(normalize('Ærø Å')).toBe('ærøå')
    expect(normalize('café')).toBe('cafe')
    expect(normalize('naïve')).toBe('naive')
  })

  test('tom streng, eller bare tegn som faller bort, gir ingen treff', () => {
    expect(search(index, '')).toEqual([])
    expect(search(index, '   ')).toEqual([])
    expect(search(index, '-')).toEqual([])
    expect(search(index, 'xyz')).toEqual([])
  })
})

describe('indeksen', () => {
  test('bare det som er tegnet: veier med tegnede trinn, trinnene, enzymene og stoffene', () => {
    const drawn = new Set(map.edges.map((e) => e.reaction))
    for (const p of map.pendants) drawn.add(p.reaction)
    for (const entry of index) {
      if (entry.kind === 'reaction') expect(drawn.has(entry.id)).toBe(true)
      if (entry.kind === 'enzyme')
        expect([...drawn].some((r) => graph.reactions.get(r)?.enzyme === entry.id)).toBe(true)
      if (entry.kind === 'pathway') {
        const steps = graph.pathways.get(entry.id)?.steps ?? []
        expect(steps.some((s) => drawn.has(s.reaction))).toBe(true)
      }
      if (entry.kind === 'metabolite' && entry.node) {
        expect(map.nodes.get(entry.node)?.metabolite).toBe(entry.id)
      }
    }
    // Alle tegnede trinn er med.
    const reactions = new Set(index.filter((e) => e.kind === 'reaction').map((e) => e.id))
    expect(reactions).toEqual(drawn)
    // En vei som ikke er tegnet (planlagt), er ikke med.
    const planned = [...graph.pathways.values()].find((p) => p.status === 'planned')
    if (planned) expect(index.some((e) => e.kind === 'pathway' && e.id === planned.id)).toBe(false)
  })

  test('et stoff som står i flere veier, gir én rad per vei, med stasjonen der', () => {
    const rows = index.filter((e) => e.kind === 'metabolite' && e.id === 'pyruvate')
    expect(rows.length).toBe(2)
    expect(new Set(rows.map((r) => r.pathway)).size).toBe(rows.length)
    for (const row of rows) {
      const node = map.nodes.get(row.node!)
      expect(node?.owner).toBe(row.pathway)
      expect(row.pathwayName).toBe(graph.pathways.get(row.pathway!)?.name.nb)
    }
  })

  test('aldri mer enn tre rader for samme stoff', () => {
    const per = new Map<string, number>()
    for (const e of index) if (e.kind === 'metabolite') per.set(e.id, (per.get(e.id) ?? 0) + 1)
    expect(Math.max(...per.values())).toBeLessThanOrEqual(SEARCH_MAX_PER_METABOLITE)
  })

  test('valutastoffer, ioner og elektronbærere gir én rad', () => {
    const oneRow = [...graph.metabolites.values()].filter((m) =>
      ['currency', 'ion', 'electron-carrier'].includes(m.kind),
    )
    expect(oneRow.length).toBeGreaterThan(0)
    for (const m of oneRow) {
      expect(index.filter((e) => e.kind === 'metabolite' && e.id === m.id).length).toBeLessThan(2)
    }
    // CO₂ står ikke som stasjon, men som sidebue ved tegnede trinn: én rad uten stasjon.
    const co2 = index.filter((e) => e.kind === 'metabolite' && e.id === 'carbon-dioxide')
    expect(co2).toHaveLength(1)
    expect(co2[0].node).toBeUndefined()
    expect(co2[0].steps).toBeGreaterThan(1)
  })
})

describe('rangering', () => {
  const KIND = { pathway: 0, enzyme: 1, reaction: 1, metabolite: 2 } as const
  const collator = new Intl.Collator('nb')

  test.each(['pfk', 'atp', 'glukose', 'hmg', 'citrate', 'urea', 'koa', 'a'])(
    '«%s»: nivå, så type, så alfabetisk',
    (query) => {
      const hits = search(index, query)
      expect(hits.length).toBeLessThanOrEqual(SEARCH_LIMIT)
      for (let i = 1; i < hits.length; i++) {
        const [a, b] = [hits[i - 1], hits[i]]
        const order =
          a.tier - b.tier ||
          KIND[a.entry.kind] - KIND[b.entry.kind] ||
          collator.compare(a.entry.name.nb, b.entry.name.nb) ||
          collator.compare(a.entry.pathwayName ?? '', b.entry.pathwayName ?? '')
        expect(order).toBeLessThanOrEqual(0)
      }
    },
  )

  test('høyst tolv treff', () => {
    expect(search(index, 'a')).toHaveLength(SEARCH_LIMIT)
  })

  test('eksakt treff først, også på forkortelse og engelsk navn', () => {
    const pfk = search(index, 'pfk')
    expect(pfk[0].tier).toBe(0)
    expect(pfk[0].entry.kind).toBe('enzyme')
    // «PFK» er et alias for fosfofruktokinase-1 (PFK-1): det står i parentes.
    expect(['abbr', 'alias']).toContain(pfk[0].field)
    expect(matchedAlso(pfk[0])).toBe(pfk[0].text)

    const citrate = search(index, 'citrate')
    expect(citrate[0].entry.id).toBe('citrate')
    expect(citrate[0].field).toBe('en')
    expect(matchedAlso(citrate[0])).toBe('citrate')
  })

  test('eksakt slår type: stoffet pyruvat står over veien som begynner med det', () => {
    const hits = search(index, 'pyruvat')
    expect(hits[0].entry.kind).toBe('metabolite')
    expect(hits[0].tier).toBe(0)
    expect(hits.findIndex((h) => h.entry.kind === 'pathway')).toBeGreaterThan(0)
  })

  test('starter med, et ord starter med, inneholder', () => {
    // «fosfofrukto» starter navnet på PFK-1.
    const pfk1 = search(index, 'fosfofrukto')[0]
    expect(pfk1.tier).toBe(1)
    expect(pfk1.entry.kind).toBe('enzyme')
    // «β-oks» starter et ord i veien β-oksidasjon av fettsyrer (som tegn og skrevet ut).
    const beta = search(index, 'β-oks')
    expect(ids(beta)).toContain('pathway:beta-oxidation')
    expect(ids(search(index, 'beta-oks'))).toEqual(ids(beta))
    // «alfa-keto» finner α-ketoglutarat.
    expect(ids(search(index, 'alfa-keto'))).toContain('metabolite:alpha-ketoglutarate')
    expect(ids(search(index, 'alpha keto'))).toContain('metabolite:alpha-ketoglutarate')
    // Et ord inne i navnet: «HMG» i «cytosolisk HMG-CoA-syntase».
    const hmg = search(index, 'hmg')
    expect(hmg.some((h) => h.tier === 2 || h.tier === 1)).toBe(true)
    expect(hmg.every((h) => h.tier <= 2)).toBe(true)
  })

  test('«inneholder» leter inne i ett ord, ikke over mellomrom', () => {
    // «kinases that phosphorylate» har «atp» bare over mellomrommet.
    const atp = search(index, 'atp', 100)
    expect(atp.some((h) => h.text === 'kinases that phosphorylate mevalonate')).toBe(false)
  })

  test('CO₂, NAD⁺ og NADH finnes med vanlige tegn', () => {
    expect(ids(search(index, 'co2'))[0]).toBe('metabolite:carbon-dioxide')
    expect(ids(search(index, 'nad+'))[0]).toBe('metabolite:nad')
    expect(ids(search(index, 'nad'))[0]).toBe('metabolite:nad')
    expect(ids(search(index, 'NADH'))[0]).toBe('metabolite:nadh')
  })

  test('stoffet som står flere steder, gir flere treff med hver sin vei', () => {
    const rows = search(index, 'pyruvat').filter((h) => h.entry.id === 'pyruvate')
    expect(rows.length).toBe(2)
    expect(rows[0].entry.pathwayName).not.toBe(rows[1].entry.pathwayName)
    expect(collator.compare(rows[0].entry.pathwayName!, rows[1].entry.pathwayName!)).toBeLessThan(0)
  })

  test('parentesen viser det som traff, bare når det ikke er det norske navnet', () => {
    const atp = search(index, 'atp')[0]
    expect(atp.entry.id).toBe('atp')
    expect(matchedAlso(atp)).toBeNull()
    const sitrat = search(index, 'sitrat')[0]
    expect(sitrat.field).toBe('nb')
    expect(matchedAlso(sitrat)).toBeNull()
  })
})

describe('sperring', () => {
  const free = { quiz: false, mask: false, locked: null, journey: false, names: false } as const

  test('fritt når ingenting skjuler eller spør etter navnene', () => {
    expect(searchBlocked(free)).toBeNull()
  })

  test('slått av under en økt, en maske, et eksamenssett, dagens repetisjon og en reise', () => {
    expect(searchBlocked({ ...free, quiz: true })).toBe(RAIL_UI.searchInQuiz)
    expect(searchBlocked({ ...free, mask: true })).toBe(RAIL_UI.searchInMask)
    expect(searchBlocked({ ...free, locked: 'set' })).toBe(RAIL_UI.searchLocked.set)
    expect(searchBlocked({ ...free, locked: 'review' })).toBe(RAIL_UI.searchLocked.review)
    expect(searchBlocked({ ...free, journey: true })).toBe(RAIL_UI.searchInJourney)
  })

  test('slått av når en navnegruppe er skjult med «Skjul navn»', () => {
    expect(searchBlocked({ ...free, names: true })).toBe(RAIL_UI.searchNamesHidden)
    // Økten går foran: grunnen nevner øvingen.
    expect(searchBlocked({ ...free, names: true, quiz: true })).toBe(RAIL_UI.searchInQuiz)
  })

  test('et åpent søk lukkes når det slås av', () => {
    const off = { ...blockedTools({ quiz: true, journey: false }), search: RAIL_UI.searchInQuiz }
    expect(openTool('search', off)).toBeNull()
    expect(openTool('search', maskBlocked({}, false))).toBe('search')
  })

  test('MapView kobler sperringen til knappen, hurtigtastene og «Lag» på telefon', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('searchBlocked({')
    expect(view).toMatch(
      /names: app\.hidden\.metabolites \|\| app\.hidden\.enzymes \|\| app\.hidden\.routes/,
    )
    expect(view).toMatch(/case 's':\s*case 'S':\s*case '\/':[\s\S]*?if \(blocked\.search\) return/)
    expect(view).toContain('searchOff={blocked.search ?? null}')
  })

  test('den sperrede knappen i skinnen har grunnen som tittel', () => {
    const noop = () => {}
    const body = render(MapRail, {
      props: {
        open: null,
        ontool: noop,
        onzoom: noop,
        onfit: noop,
        oncell: noop,
        disabled: { search: RAIL_UI.searchNamesHidden },
      },
    }).body
    const button = body.match(/<button[^>]*aria-controls="mk-rail-search"[^>]*>/)?.[0] ?? ''
    expect(button).toContain('aria-disabled="true"')
    expect(button).toContain(`title="${RAIL_UI.searchNamesHidden}"`)
  })

  test('knappen i «Lag» (telefon) er av med grunnen under', () => {
    const body = render(LayerPanel, {
      props: {
        families: undefined,
        hasStructures: false,
        atAtom: false,
        narrow: true,
        onstructures: () => {},
        onsearch: () => {},
        searchOff: RAIL_UI.searchInJourney,
      },
    }).body
    expect(body).toContain(RAIL_UI.searchOpen)
    expect(body).toContain('aria-disabled="true"')
    expect(body).toContain(RAIL_UI.searchInJourney)
  })
})

describe('panelet', () => {
  test('feltet er en combobox som styrer listen, og treffene er valg', () => {
    const panel = read('src/map/rail/SearchPanel.svelte')
    expect(panel).toContain('role="combobox"')
    expect(panel).toContain('aria-controls="mk-search-list"')
    expect(panel).toContain('aria-activedescendant=')
    expect(panel).toContain('role="listbox"')
    expect(panel).toContain('role="option"')
  })

  test('et valg går gjennom app.flyTo, som en dyplenke', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toMatch(
      /function pickSearch[\s\S]*?closeTool\(\)\s*app\.flyTo\(\{ kind, id \}, node\)/,
    )
  })

  test('ingen faste tekster i komponenten: de står i text.ts', () => {
    const panel = read('src/map/rail/SearchPanel.svelte')
    const markup = panel.slice(panel.indexOf('</script>'), panel.indexOf('<style>'))
    expect(markup).not.toMatch(/[æøåÆØÅ]/)
    expect(markup).not.toMatch(/placeholder="|aria-label="/)
    expect(panel).toContain("from './text'")
  })
})
