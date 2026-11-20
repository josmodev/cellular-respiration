// Knappen «Fokus» i skinnen: listen over veiene (focusMenu), om veien i fokus står i bildet
// (focusCamera), tastatursnarveien og at fokus viker for kartquizen og reisen.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import {
  focusablePathways,
  focusMarks,
  focusMenu,
  focusScope,
  pickedFocus,
} from '../src/derive/focus'
import { computeLayout } from '../src/derive/layout'
import { focusCamera } from '../src/map/focus'
import { blockedTools, openTool } from '../src/map/rail/blocked'
import FocusPanel from '../src/map/rail/FocusPanel.svelte'
import { RAIL_UI } from '../src/map/rail/text'
import { loadGraph } from '../src/model/load'
import { loadQuiz } from '../src/quiz/load'
import { familyQueryFor, parseFocusQuery, withFocusQuery, withWeekQuery } from '../src/store/route'

const { graph } = loadGraph()
const map = computeLayout(graph)
const areas = loadQuiz().content.areas
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

describe('listen i panelet «Fokus»', () => {
  const groups = focusMenu(graph, map, areas)
  const listed = groups.flatMap((group) => group.pathways)

  test('hver vei som kan ha fokus, står nøyaktig én gang', () => {
    const focusable = focusablePathways(graph, map)
    expect(new Set(listed).size).toBe(listed.length)
    expect(new Set(listed)).toEqual(focusable)
  })

  test('gruppene er områdene i «Øv» i filrekkefølge, uten tomme grupper, og resten sist', () => {
    for (const group of groups) expect(group.pathways.length).toBeGreaterThan(0)
    const named = groups.filter((group) => group.area !== null)
    const order = areas.map((area) => area.id)
    const positions = named.map((group) => order.indexOf(group.area ?? ''))
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
    for (const group of named) {
      const area = areas.find((candidate) => candidate.id === group.area)
      expect(group.name).toBe(area?.name.nb)
      // Veiene står i den rekkefølgen området har dem.
      const inArea = area?.pathways.filter((id) => group.pathways.includes(id)) ?? []
      expect(group.pathways).toEqual(inArea)
    }
    const rest = groups.filter((group) => group.area === null)
    expect(rest.length).toBeLessThanOrEqual(1)
    if (rest.length === 1) {
      expect(groups.at(-1)).toBe(rest[0])
      expect(rest[0].name).toBeNull()
    }
  })

  test('glykolysen står i området sitt, og navnene kommer fra innholdet', () => {
    const home = groups.find((group) => group.pathways.includes('glycolysis'))
    const area = areas.find((candidate) => candidate.pathways.includes('glycolysis'))
    expect(home?.area).toBe(area?.id ?? null)
    // Gruppenavnet er områdets navn i «Øv», og radene viser veinavnene fra innholdet.
    expect(home?.name).toBe(area?.name.nb ?? null)
    const { body } = render(FocusPanel, {
      props: {
        groups,
        nameOf: (id: string) => graph.pathways.get(id)?.name.nb ?? id,
        current: null,
        onpick: () => {},
      },
    })
    for (const group of groups) {
      for (const id of group.pathways) expect(body).toContain(graph.pathways.get(id)?.name.nb)
    }
  })

  test('uten områder står alle veiene i én restgruppe, i innholdsrekkefølge', () => {
    const plain = focusMenu(graph, map, [])
    expect(plain).toHaveLength(1)
    expect(plain[0].area).toBeNull()
    const order = [...graph.pathways.keys()]
    const at = plain[0].pathways.map((id) => order.indexOf(id))
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })

  test('en vei som står i to områder, står bare i det første', () => {
    const twice = [
      { id: 'a', name: { nb: 'A' }, pathways: ['glycolysis'] },
      { id: 'b', name: { nb: 'B' }, pathways: ['glycolysis', 'tca-cycle'] },
    ]
    const menu = focusMenu(graph, map, twice)
    expect(menu[0]).toEqual({ area: 'a', name: 'A', pathways: ['glycolysis'] })
    expect(menu[1]).toEqual({ area: 'b', name: 'B', pathways: ['tca-cycle'] })
  })
})

describe('kameraet når fokus slås på fra skinnen (focusCamera)', () => {
  const marks = focusMarks(graph, map, new Set(['glycolysis']))
  const points = [...marks.nodes].map((key) => map.nodes.get(key)).filter((n) => n !== undefined)
  const node = points[0]
  const rect = { x0: 0, y0: 0, x1: 800, y1: 600 }
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const mid = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  }
  /** Visningen med verdenspunktet (x, y) midt i flaten ved skala k. */
  const at = (x: number, y: number, k: number, r = rect) => ({
    x: (r.x0 + r.x1) / 2 - x * k,
    y: (r.y0 + r.y1) / 2 - y * k,
    k,
  })

  test('hele veien i bildet: kartet blir stående', () => {
    expect(points.length).toBeGreaterThan(2)
    const k = 0.05
    expect(focusCamera(map, marks, at(mid.x, mid.y, k), rect, true)).toEqual({ move: 'stay' })
    expect(focusCamera(map, marks, at(mid.x, mid.y, k), rect, false)).toEqual({ move: 'stay' })
  })

  test('kartet langt unna veien: tilpass lenger ute, panorer på samme skala lenger inne', () => {
    const k = 1.5
    const far = at(mid.x - 100000, mid.y, k)
    expect(focusCamera(map, marks, far, rect, false)).toEqual({ move: 'fit' })
    const plan = focusCamera(map, marks, far, rect, true)
    expect(plan.move).toBe('pan')
    if (plan.move !== 'pan') return
    // Målet er en stasjon i fokus (eller midten av veien), aldri et sted uten veien.
    const target = at(plan.x, plan.y, k)
    const shown = points.filter((p) => {
      const sx = p.x * k + target.x
      const sy = p.y * k + target.y
      return sx >= rect.x0 && sx <= rect.x1 && sy >= rect.y0 && sy <= rect.y1
    })
    expect(shown.length).toBeGreaterThan(0)
  })

  test('bare én stasjon av mange i bildet: kartet flytter seg', () => {
    if (!node) return
    const k = 3
    // Stasjonen står i hjørnet av flaten, så de andre faller utenfor.
    const corner = { x: 10 - node.x * k, y: 10 - node.y * k, k }
    expect(focusCamera(map, marks, corner, rect, false)).toEqual({ move: 'fit' })
    expect(focusCamera(map, marks, corner, rect, true).move).toBe('pan')
  })

  test('får hele veien plass på skalaen, panoreres den til midten', () => {
    const k = 0.05
    const away = at(mid.x - 100000, mid.y, k)
    expect(focusCamera(map, marks, away, rect, true)).toEqual({ move: 'pan', x: mid.x, y: mid.y })
  })

  test('den frie flaten teller: en stasjon under panelet er ikke i bildet', () => {
    if (!node) return
    const k = 1
    // Stasjonen står ved x = 100 på skjermen, men den frie flaten starter ved 300.
    const view = { x: 100 - node.x * k, y: 300 - node.y * k, k }
    const single = { ...marks, nodes: new Set([[...marks.nodes][0]]) }
    expect(focusCamera(map, single, view, { ...rect, x0: 300 }, false)).toEqual({ move: 'fit' })
    expect(focusCamera(map, single, view, rect, false)).toEqual({ move: 'stay' })
  })

  test('uten fokus: kartet blir stående', () => {
    expect(focusCamera(map, null, { x: 0, y: 0, k: 1 }, rect, true)).toEqual({ move: 'stay' })
  })
})

describe('fokus i adressen sammen med moduluke og tema', () => {
  test('et valg i panelet skrives som ?fokus=, og moduluke og tema står urørt', () => {
    const route = { view: 'map', reaction: null } as const
    const start = familyQueryFor(
      withWeekQuery('#/kart', { week: 14, mode: 'only' }),
      route,
      'lipid',
    )
    const picked = withFocusQuery(start, { pathway: 'beta-oxidation', area: false })
    expect(picked).toContain('moduluke=14')
    expect(picked).toContain('tema=lipid')
    expect(parseFocusQuery(picked)).toEqual({ pathway: 'beta-oxidation', area: false })
    // «Ingen» fjerner fokus og lar resten stå.
    const none = withFocusQuery(picked, null)
    expect(parseFocusQuery(none)).toBeNull()
    expect(none).toContain('moduluke=14')
    expect(none).toContain('tema=lipid')
  })
})

describe('knappen «Fokus» i skinnen', () => {
  const view = read('src/views/MapView.svelte')

  test('har tittel med snarveien V, og egen grunn i kartquizen og under en reise', () => {
    expect(RAIL_UI.tools.focus.label).toBe('Fokus')
    expect(RAIL_UI.tools.focus.title).toMatch(/\(V\)$/)
    expect(blockedTools({ quiz: true, journey: false }).focus).toBe(RAIL_UI.focusInQuiz)
    expect(blockedTools({ quiz: false, journey: true })).toEqual({
      focus: RAIL_UI.focusInJourney,
    })
    expect(blockedTools({ quiz: false, journey: false })).toEqual({})
  })

  test('et åpent panel lukkes når verktøyet slås av, og andre paneler blir stående', () => {
    const trip = blockedTools({ quiz: false, journey: true })
    expect(openTool('focus', trip)).toBeNull()
    expect(openTool('week', trip)).toBe('week')
    expect(openTool('hide', trip)).toBe('hide')
    expect(openTool(null, trip)).toBeNull()
    const quiz = blockedTools({ quiz: true, journey: false })
    expect(openTool('hide', quiz)).toBeNull()
    expect(openTool('follow', quiz)).toBeNull()
    expect(openTool('focus', quiz)).toBeNull()
    expect(openTool('layers', quiz)).toBe('layers')
    expect(openTool('focus', blockedTools({ quiz: false, journey: false }))).toBe('focus')
  })

  test('MapView lukker panelet, sperrer V og avviser valg når fokus er slått av', () => {
    // Panelet lukkes av en effekt som følger `blocked`, og et valg som likevel kommer
    // (panelet står åpent i samme øyeblikk som reisen starter), slår ikke gjennom.
    expect(view).toMatch(/tool = openTool\(tool, off\)/)
    expect(view).toMatch(/async function pickFocus[^]*?if \(blocked\.focus\) return/)
  })

  test('V åpner panelet, men ikke i kartquizen eller under en reise', () => {
    expect(view).toMatch(
      /case 'v':\s*case 'V':[^]*?if \(blocked\.focus\) return\s*void toggleTool\('focus'\)/,
    )
    // Snarveien er ikke tatt fra før.
    const cases = [...view.matchAll(/case '([a-zA-Z])':/g)].map((m) => m[1].toLowerCase())
    expect(cases.filter((key) => key === 'v')).toHaveLength(2)
  })

  test('har gul ring mens fokus er på, og reisen (eller en økt) har ringen når den pågår', () => {
    const live = view.match(/live=\{([^}]*)\}/)?.[1].replace(/\s+/g, ' ')
    expect(live).toBe(
      "journey.active ? ['follow'] : practice.active ? ['practice'] : focus ? ['focus'] : []",
    )
  })

  test('på telefon lukker både et valg og «Ingen» panelet', () => {
    expect(view).toMatch(
      /async function pickFocus[^]*?if \(narrow\) closeTool\(\)\s*if \(pathway === null\)/,
    )
  })

  const groups = focusMenu(graph, map, areas)
  const nameOf = (id: string) => graph.pathways.get(id)?.name.nb ?? id
  const pressed = (html: string) =>
    [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^]*?)<\/button>/g)].map((m) =>
      m[1].replace(/<[^>]+>/g, '').trim(),
    )

  test('panelet merker valget med aria-pressed og har «Ingen»', () => {
    const none = render(FocusPanel, { props: { groups, nameOf, current: null, onpick: () => {} } })
    expect(pressed(none.body)).toEqual([RAIL_UI.focusNone])
    const tca = render(FocusPanel, {
      props: { groups, nameOf, current: 'tca-cycle', onpick: () => {} },
    })
    expect(pressed(tca.body)).toEqual([nameOf('tca-cycle')])
  })

  test('med veinavnene skjult merker panelet ikke veien i fokus, men sier at den er skjult', () => {
    const { body } = render(FocusPanel, {
      props: { groups, nameOf, current: 'tca-cycle', masked: true, onpick: () => {} },
    })
    expect(pressed(body)).toEqual([])
    expect(body).toContain(RAIL_UI.focusHiddenPick)
    // MapView sender med om navnet er skjult, slik merket i statuslinjen gjør.
    expect(view).toContain("masked={focus ? app.isHidden('routes', focus.anchor) : false}")
  })

  test('et valg beholder utvidelsen til området når veien står i det, som et klikk på kartet', () => {
    const wide = focusScope(graph, map, { pathway: 'glycolysis', area: true }, areas)
    expect(wide?.wide).toBe(true)
    const inArea = wide?.area?.pathways ?? []
    expect(inArea).toContain('glycolysis')
    for (const id of inArea) expect(pickedFocus(wide, id)).toEqual({ pathway: id, area: true })
    const outside = [...focusablePathways(graph, map)].find((id) => !inArea.includes(id))
    expect(outside).toBeDefined()
    expect(pickedFocus(wide, outside!)).toEqual({ pathway: outside, area: false })
    const narrow = focusScope(graph, map, { pathway: 'glycolysis', area: false }, areas)
    expect(pickedFocus(narrow, 'glycolysis')).toEqual({ pathway: 'glycolysis', area: false })
    expect(pickedFocus(null, 'glycolysis')).toEqual({ pathway: 'glycolysis', area: false })
    expect(view).toContain('app.setFocus(pickedFocus(focus, pathway))')
    expect(read('src/map/MapCanvas.svelte')).toContain('app.setFocus(pickedFocus(focus, id))')
  })

  test('på telefon står «Tegn» ikke i linjen, men åpnes fra «Lag»', () => {
    const rail = read('src/map/rail/MapRail.svelte')
    expect(rail).toMatch(/class:wide-only=\{tool === 'legend'\}/)
    expect(view).toContain("onlegend={() => void toggleTool('legend')}")
    expect(read('src/map/rail/LayerPanel.svelte')).toContain('RAIL_UI.legendOpen')
  })
})
