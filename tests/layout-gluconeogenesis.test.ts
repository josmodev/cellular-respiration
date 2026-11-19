// Glukoneogenesen på kartet (moduluke 14): de tre omgåelsene i returløpet øst for
// glykolysen, trinnet i ER-lumen, veien ut av mitokondriet, inngangene for laktat, alanin
// og glyserol, og reguleringen av fruktose-2,6-bisfosfat vest for glykolysen.
//
// Første del tester det som er nytt i mekanikken med en liten oppdiktet vei: delte trinn
// mellom en stasjon og en kopi (`sharedJoins`), lånte kopier (`ghostsFrom`),
// strukturformler ved kopier, områder som hører til en annen vei (`partOf`), og
// pilretningen når en vei er valgt. Andre del kjører mot den ekte layouten.
import { describe, expect, test } from 'vitest'
import { cellArtFor, projectOn } from '../src/cell/build'
import * as G from '../src/cell/geom'
import {
  type Box,
  boxesOverlap,
  computeLayout,
  cofactorBoxes,
  enzymeBlockBox,
  ghostViewKey,
  type MapLayout,
  pathAnchor,
  pathLength,
  type PlacedEdge,
  type PlacedGhost,
  portLabelBox,
  stationBox,
  stationLabelBox,
  STRUCTURE,
  structureCaptionBox,
} from '../src/derive/layout'
import { stationTexts, stationTextWidth } from '../src/map/labels'
import { layoutFileYaml } from '../src/map/layoutMode'
import {
  ATOM_LABEL_SCALE,
  COMPACT_LIMIT,
  labelScale,
  MID_LABEL_SCALE,
  NEAR_LABEL_SCALE,
} from '../src/map/lod'
import {
  arcClearanceOf,
  buildEdgeViews,
  buildLinkViews,
  buildPortViews,
  buildStationViews,
  buildZoneViews,
  edgeTouches,
  emphasisNodes,
  FAINT_RETURN_FACTOR,
  selectionDrawings,
  shownCards,
  structureEmphasis,
  targetOf,
} from '../src/map/view'
import { pathwayEdgeStates, pathwayFlows, weekEdgeStates, weekMarks } from '../src/map/week'
import { farScale } from '../src/map/lod'
import { activePathways, pathwaySteps } from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { errorsOf, formatProblem } from '../src/model/problem'
import { PathwayLayout } from '../src/model/schema'
import { parse } from 'yaml'

/* ---------- oppdiktet innhold ---------- */

const BASE: RawFiles = {
  'content/compartments.yaml': `
- { id: room, name: { nb: rommet, en: room }, kind: space }
`,
  'content/metabolites.yaml': `
- { id: a, name: { nb: a, en: a, abbr: A }, kind: main }
- { id: b, name: { nb: b, en: b }, kind: main }
- { id: c, name: { nb: c, en: c }, kind: main }
- { id: d, name: { nb: d, en: d }, kind: main }
`,
  'content/enzymes.yaml': `
- { id: ab-enzyme, name: { nb: ab-ase, en: ab-ase }, kind: enzyme, review: { status: draft } }
- { id: bc-enzyme, name: { nb: bc-ase, en: bc-ase }, kind: enzyme, review: { status: draft } }
- { id: cb-enzyme, name: { nb: cb-ase, en: cb-ase }, kind: enzyme, review: { status: draft } }
- { id: dc-enzyme, name: { nb: dc-ase, en: dc-ase }, kind: enzyme, review: { status: draft } }
`,
  'content/reactions.yaml': `
- id: ab
  name: { nb: a til b, en: a to b }
  enzyme: ab-enzyme
  compartment: room
  participants: [{ m: a, side: in, role: main }, { m: b, side: out, role: main }]
  reversible: true
  core: { oneLiner: Et reversibelt trinn. }
  review: { status: draft }
- id: bc
  name: { nb: b til c, en: b to c }
  enzyme: bc-enzyme
  compartment: room
  participants: [{ m: b, side: in, role: main }, { m: c, side: out, role: main }]
  reversible: false
  core: { oneLiner: Et irreversibelt trinn. }
  review: { status: draft }
- id: cb
  name: { nb: c til b, en: c to b }
  enzyme: cb-enzyme
  compartment: room
  participants: [{ m: c, side: in, role: main }, { m: b, side: out, role: main }]
  reversible: false
  core: { oneLiner: Omgåelsen av trinnet over. }
  review: { status: draft }
- id: dc
  name: { nb: d til c, en: d to c }
  enzyme: dc-enzyme
  compartment: room
  participants: [{ m: d, side: in, role: main }, { m: c, side: out, role: main }]
  reversible: true
  core: { oneLiner: En inngang. }
  review: { status: draft }
`,
  'content/pathways.yaml': `
- id: back
  name: { nb: tilbake, en: back }
  status: active
  compartments: [room]
  steps:
    - { reaction: cb, times: 2 }
    - { reaction: ab, dir: reverse, times: 2 }
  net: { c: -2, a: 2 }
  review: { status: draft }
- id: side
  name: { nb: fra siden, en: from the side }
  status: active
  compartments: [room]
  steps:
    - { reaction: dc }
    - { reaction: cb }
    - { reaction: ab, dir: reverse }
  net: { d: -1, a: 1 }
  review: { status: draft }
- id: down
  name: { nb: ned, en: down }
  status: active
  compartments: [room]
  steps:
    - { reaction: ab }
    - { reaction: bc }
  net: { a: -1, c: 1 }
  review: { status: draft }
`,
  'layout/world.yaml': `
size: [2000, 2000]
compartments:
  room: { rect: [0, 0, 2000, 2000] }
zones:
  - { pathway: down, rect: [0, 0, 600, 2000] }
  - { pathway: back, rect: [700, 0, 300, 2000] }
  - { pathway: back, rect: [1500, 0, 300, 300], partOf: back }
  - { pathway: side, rect: [1100, 0, 300, 2000], partOf: back }
`,
  'layout/down.yaml': `
pathway: down
origin: [200, 200]
template: { kind: linear, angle: 90, spacing: 400 }
chain: [a, b, c]
`,
  // «back» står først i innholdet, men trinnet ab er glykolysens («down»): det står under
  // shared. Omgåelsen cb går mellom veiens egne kopier av c og b.
  'layout/back.yaml': `
pathway: back
origin: [800, 200]
template: { kind: free }
ghosts:
  - { node: c, at: [0, 800], structure: { side: E } }
  - { node: b, at: [0, 400], short: true, labelOffset: [2, 3] }
shared: [ab]
sharedJoins: [ab]
`,
  // «side» har ingen kopi av c: den låner kopien til «back».
  'layout/side.yaml': `
pathway: side
origin: [1200, 200]
template: { kind: free }
ghostsFrom: back
nodes:
  d: { at: [0, 800] }
shared: [ab]
edges:
  dc: { crowd: false }
`,
}

function build(extra: RawFiles = {}) {
  const result = buildFromFiles({ ...BASE, ...extra })
  return { ...result, map: computeLayout(result.graph) }
}

const codes = (extra: RawFiles) =>
  errorsOf(build(extra).problems).map((p) => `${p.code} ${p.entity ?? ''} ${p.path ?? ''}`)

function edgeOf(map: MapLayout, reaction: string): PlacedEdge {
  const edge = map.edges.find((e) => e.reaction === reaction)
  if (!edge) throw new Error(`kanten «${reaction}» er ikke tegnet`)
  return edge
}

describe('en vei som går tilbake langs en annen', () => {
  const { graph, problems, map } = build()

  test('fiksturen er gyldig', () => {
    expect(problems.map(formatProblem)).toEqual([])
    expect(map.skipped).toEqual([])
  })

  test('det delte trinnet tegnes én gang, av veien som ikke har det under shared', () => {
    const ab = map.edges.filter((e) => e.reaction === 'ab')
    expect(ab).toHaveLength(1)
    // «back» står først i innholdet og bruker trinnet baklengs. Pilen er likevel «down» sin.
    expect([ab[0].pathway, ab[0].dir, ab[0].number]).toEqual(['down', 'forward', 1])
    expect([ab[0].from, ab[0].to]).toEqual(['a', 'b'])
  })

  test('sharedJoins: streken går fra veiens kopi til stasjonen selv', () => {
    // b er en kopi, a er stasjonen til «down». Uten sharedJoins måtte begge være kopier.
    expect(map.links).toEqual([
      { reaction: 'ab', owner: 'back', number: 2, x1: 800, y1: 600, x2: 200, y2: 200, badge: true },
    ])
    expect(buildLinkViews(graph, map)[0].label).toBe('Trinn 2 i tilbake: a til b. Tegnet i ned.')
    const plain = build({
      'layout/back.yaml': BASE['layout/back.yaml'].replace('sharedJoins: [ab]\n', ''),
    })
    expect(plain.map.links).toEqual([])
    // sharedJoins er alltid også shared.
    expect(
      codes({ 'layout/back.yaml': BASE['layout/back.yaml'].replace('shared: [ab]\n', '') }),
    ).toEqual(expect.arrayContaining(['layout-shared layout:back sharedJoins[0]']))
  })

  test('omgåelsen går mellom to kopier, og de står med tegnenøklene sine', () => {
    const cb = edgeOf(map, 'cb')
    expect(cb.pathway).toBe('back')
    expect(cb.nodes).toEqual([])
    expect(cb.ghostEnds).toEqual(['ghost:back:0:c', 'ghost:back:1:b'])
    expect([cb.start, cb.end].map((p) => [p.x, p.y])).toEqual([
      [800, 1000],
      [800, 600],
    ])
    const [c, b] = map.ghosts.filter((g) => g.owner === 'back')
    expect(ghostViewKey(c)).toBe('ghost:back:0:c')
    expect([c.withStructure, b.withStructure]).toEqual([true, false])
    expect([c.structureSide, b.labelOffset, b.short]).toEqual(['E', [2, 3], true])
    // Stasjonene i «down» er ikke endene av omgåelsen.
    const stations = buildStationViews(graph, map)
    const ends = stations.filter((s) => edgeTouches(cb, s))
    expect(ends.map((s) => s.key)).toEqual(['ghost:back:0:c', 'ghost:back:1:b'])
    expect([...emphasisNodes([{ reaction: { id: 'cb' }, edge: cb }], ['cb'])]).toEqual([
      'ghost:back:0:c',
      'ghost:back:1:b',
    ])
  })

  test('ghostsFrom: varianten låner kopiene til veien den hører til', () => {
    const dc = edgeOf(map, 'dc')
    expect(dc.pathway).toBe('side')
    // d er variantens egen stasjon, c er kopien til «back».
    expect(dc.nodes).toEqual(['d'])
    expect(dc.ghostEnds).toEqual(['ghost:back:0:c'])
    expect([dc.end.x, dc.end.y]).toEqual([800, 1000])
    // Uten ghostsFrom går trinnet til stasjonen i «down».
    const own = build({
      'layout/side.yaml': BASE['layout/side.yaml'].replace('ghostsFrom: back\n', ''),
    })
    expect(edgeOf(own.map, 'dc').nodes).toEqual(['d', 'c'])
    expect(
      codes({ 'layout/side.yaml': BASE['layout/side.yaml'].replace('back', 'nowhere') }),
    ).toEqual(['unknown-reference layout:side ghostsFrom'])
    expect(codes({ 'layout/side.yaml': BASE['layout/side.yaml'].replace('back', 'side') })).toEqual(
      ['unknown-reference layout:side ghostsFrom'],
    )
  })

  test('«×n» står på veiens første egne trinn som går flere ganger, ikke på et delt', () => {
    // cb er første trinn i «back» og går to ganger. I «side» går alt én gang.
    expect(map.edges.filter((e) => e.showTimes).map((e) => e.reaction)).toEqual(['cb'])
    expect(edgeOf(map, 'cb').times).toBe(2)
  })

  test('crowd: false holder et nytt hode utenfor tellingen i en trang stasjon', () => {
    // I kopien av c møtes hodet fra dc (reversibelt). I stasjonen b i «down» møtes ab og
    // ingen andre. Uten crowd: false ville tre hoder i samme punkt gjort alle mindre.
    const crowded = build({
      'layout/side.yaml': BASE['layout/side.yaml'].replace('dc: { crowd: false }', 'dc: {}'),
    })
    expect(edgeOf(map, 'dc').crowds).toBe(false)
    expect(edgeOf(crowded.map, 'dc').crowds).toBe(true)
    const views = buildEdgeViews(graph, map)
    expect(views.flatMap((v) => v.heads).every((h) => h.factor === 1)).toBe(true)
  })

  test('partOf: et område som hører til en annen vei, eller er et ekstra område for veien selv', () => {
    const zones = buildZoneViews(graph, map)
    expect(zones.map((z) => [z.pathway.id, z.card])).toEqual([
      ['down', true],
      ['back', true],
      ['back', false],
      ['side', false],
    ])
    expect(shownCards(zones, farScale(0.1)).map((card) => zones[card.index].pathway.id)).toEqual([
      'down',
      'back',
    ])
    expect(map.zones.map((z) => z.partOf)).toEqual([undefined, undefined, 'back', 'back'])
    // Kartet flyr til hovedområdet: det står først.
    expect(map.zones.find((z) => z.pathway === 'back')?.box.x).toBe(700)
    const world = BASE['layout/world.yaml']
    expect(
      codes({
        'layout/world.yaml': world.replace(
          'partOf: back }\n  - { pathway: side',
          'partOf: nowhere }\n  - { pathway: side',
        ),
      }),
    ).toEqual(expect.arrayContaining(['zone-within world:world zones[2].partOf']))
    // Et område har enten within eller partOf.
    expect(
      codes({
        'layout/world.yaml': world.replace(
          '{ pathway: side, rect: [1100, 0, 300, 2000], partOf: back }',
          '{ pathway: side, rect: [750, 100, 100, 100], partOf: back, within: back }',
        ),
      }),
    ).toEqual(['zone-within world:world zones[3].partOf'])
  })

  test('layoutmodus skriver de nye feltene tilbake', () => {
    for (const id of ['back', 'side']) {
      const layout = graph.layout.pathways.get(id)
      if (!layout) throw new Error(`${id} mangler`)
      expect(PathwayLayout.parse(parse(layoutFileYaml(layout, {}))), id).toEqual(layout)
    }
  })
})

describe('pilretningen når en vei er valgt', () => {
  const { graph, map } = build()

  test('veiens egne trinn går i veiens retning, og resten tones ned', () => {
    // «back» bruker ab baklengs: pilen er tegnet a → b, og veien går b → a.
    expect(pathwayFlows(graph, map, ['back'])).toEqual(
      new Map([
        ['cb', 'forward'],
        ['ab', 'reverse'],
      ]),
    )
    const back = pathwayEdgeStates(graph, map, 'back')
    expect(back.get('ab')).toEqual({ flow: 'reverse' })
    expect(back.has('cb')).toBe(false)
    expect(back.get('bc')).toEqual({ dimmed: true })
    expect(back.get('dc')).toEqual({ dimmed: true })
    // Veien som tegnet pilene: ingen snus, og omgåelsen tones ned.
    const down = pathwayEdgeStates(graph, map, 'down')
    expect(down.has('ab')).toBe(false)
    expect(down.get('cb')).toEqual({ dimmed: true })
    // Ingenting valgt, eller en vei som ikke finnes: ingen tilstander.
    expect(pathwayEdgeStates(graph, map, null).size).toBe(0)
    expect(pathwayEdgeStates(graph, map, 'nowhere').size).toBe(0)
  })

  test('to veier som går hver sin vei på samme trinn, gir ingen nettoretning', () => {
    expect(pathwayFlows(graph, map, ['back', 'down']).get('ab')).toBe('none')
    expect(pathwayFlows(graph, map, ['back', 'side']).get('ab')).toBe('reverse')
  })

  test('pilen får det store hodet i veiens retning', () => {
    const views = buildEdgeViews(graph, map, pathwayEdgeStates(graph, map, 'back'))
    const ab = views.find((v) => v.reaction.id === 'ab')
    expect(ab?.flow).toBe('reverse')
    expect(ab?.dimmed).toBe(false)
    // Hodet ved produktet (b) er nå det lille, og det store står ved substratet (a).
    expect(ab?.heads.map((h) => h.kind)).toEqual(['return', 'forward'])
    expect(views.find((v) => v.reaction.id === 'bc')?.dimmed).toBe(true)
  })

  test('en vei som ikke er tegnet, toner ikke ned kartet', () => {
    const drafted = build({
      'content/pathways.yaml': BASE['content/pathways.yaml'].replace(
        '- id: side\n  name: { nb: fra siden, en: from the side }\n  status: active',
        '- id: side\n  name: { nb: fra siden, en: from the side }\n  status: drafted',
      ),
      'layout/side.yaml': '',
      'layout/world.yaml': BASE['layout/world.yaml'].replace(
        '  - { pathway: side, rect: [1100, 0, 300, 2000], partOf: back }\n',
        '',
      ),
    })
    expect(pathwayEdgeStates(drafted.graph, drafted.map, 'side').size).toBe(0)
  })
})

/* ---------- det ekte kartet ---------- */

describe('glukoneogenesen på det ekte kartet', () => {
  const { graph, problems } = loadGraph()
  const map = computeLayout(graph)
  const views = buildEdgeViews(graph, map)
  const stations = buildStationViews(graph, map)
  const cell = graph.layout.cell
  const world = graph.layout.world
  const art = cellArtFor(graph)?.art
  if (!cell || !world || !art) throw new Error('celletegningen mangler')
  const T = cell.membrane.thickness

  const FAMILY = [
    'gluconeogenesis',
    'gluconeogenesis-from-lactate',
    'gluconeogenesis-from-alanine',
    'gluconeogenesis-from-glycerol',
  ]
  const DRAWN = [...FAMILY, 'f26bp-regulation']
  /** De sju reversible trinnene glukoneogenesen deler med glykolysen. */
  const SHARED = [
    'phosphoglucose-isomerase',
    'aldolase',
    'triose-phosphate-isomerase',
    'gapdh',
    'phosphoglycerate-kinase',
    'phosphoglycerate-mutase',
    'enolase',
  ]
  /** De tre irreversible trinnene i glykolysen, som glukoneogenesen går utenom. */
  const BYPASSED = ['hexokinase', 'pfk1', 'pyruvate-kinase']

  const edge = (id: string) => {
    const found = map.edges.find((e) => e.reaction === id)
    if (!found) throw new Error(`${id} er ikke tegnet`)
    return found
  }
  const view = (id: string) => {
    const found = views.find((v) => v.reaction.id === id)
    if (!found) throw new Error(`${id} er ikke tegnet`)
    return found
  }
  const node = (key: string) => {
    const found = map.nodes.get(key)
    if (!found) throw new Error(`${key} er ikke plassert`)
    return found
  }
  const copy = (owner: string, key: string): PlacedGhost => {
    const found = map.ghosts.find((g) => g.owner === owner && g.key === key)
    if (!found) throw new Error(`${owner} har ingen kopi av ${key}`)
    return found
  }
  const zoneOf = (pathway: string) => {
    const found = map.zones.find((z) => z.pathway === pathway)
    if (!found) throw new Error(`${pathway} har ikke noe område`)
    return found
  }
  const insideBox = (p: { x: number; y: number }, box: Box, pad = 0) =>
    p.x >= box.x - pad &&
    p.x <= box.x + box.w + pad &&
    p.y >= box.y - pad &&
    p.y <= box.y + box.h + pad

  const outer = art.groups['mito-outer'].find((m) => !m.mini)
  const inner = art.groups['mito-inner'].find((m) => !m.mini)
  if (!outer || !inner) throw new Error('det store mitokondriet mangler')
  /** Rommet et punkt ligger i, etter den tegnede cellen. */
  const roomOf = (p: { x: number; y: number }): string => {
    const at: G.Point = [p.x, p.y]
    if (art.groups.er.some((m) => G.inside(at, m.pts))) return 'er-lumen'
    if (!G.inside(at, art.groups.plasma[0].pts)) return 'extracellular'
    if (G.inside(at, inner.pts)) return 'matrix'
    if (G.inside(at, outer.pts)) return 'ims'
    return 'cytosol'
  }
  /** Punkter langs en plassert bane, omtrent hver tiende enhet. */
  const along = (d: string): { x: number; y: number }[] => {
    const total = pathLength(d)
    const count = Math.max(2, Math.ceil(total / 10))
    return Array.from({ length: count + 1 }, (_, i) => pathAnchor(d, (total * i) / count))
  }

  test('innhold og layout er uten feil, og veiene er tegnet', () => {
    expect(problems.map(formatProblem)).toEqual([])
    expect(map.skipped).toEqual([])
    for (const id of DRAWN) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
      // Hvert trinn er tegnet nøyaktig én gang, i denne veien eller i en det deles med.
      for (const step of pathwaySteps(graph, id)) {
        expect(
          map.edges.filter((e) => e.reaction === step.reaction.id),
          `${id}: ${step.reaction.id}`,
        ).toHaveLength(1)
      }
    }
    // Cori-syklusen går mellom to organer og tegnes ikke i levercellen.
    expect(graph.pathways.get('cori-cycle')?.status).toBe('drafted')
    expect(graph.layout.pathways.has('cori-cycle')).toBe(false)
    expect(map.zones.some((z) => z.pathway === 'cori-cycle')).toBe(false)
    // Alt innholdet er utkast.
    for (const id of [...DRAWN, 'cori-cycle']) {
      expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
      for (const { reaction } of pathwaySteps(graph, id)) {
        expect(reaction.review.status, reaction.id).toBe('draft')
        expect(reaction.structureChange?.review.status ?? 'draft', reaction.id).toBe('draft')
      }
    }
  })

  describe('de sju felles trinnene er glykolysens egne piler', () => {
    test('ingen av dem er tegnet en gang til', () => {
      for (const id of SHARED) {
        const drawn = map.edges.filter((e) => e.reaction === id)
        expect(drawn, id).toHaveLength(1)
        expect([drawn[0].pathway, drawn[0].dir], id).toEqual(['glycolysis', 'forward'])
        // Glukoneogenesen bruker trinnet, og ingen av veiene i familien har en strek for det
        // (bortsett fra aldolase, som knytter kopien av dihydroksyacetonfosfat til returløpet).
        expect(
          pathwaySteps(graph, 'gluconeogenesis').some((s) => s.reaction.id === id),
          id,
        ).toBe(true)
      }
      expect(map.links.filter((l) => SHARED.includes(l.reaction)).map((l) => l.reaction)).toEqual([
        'aldolase',
      ])
      // Sju felles og tre omgåelser: det er hele veien fra fosfoenolpyruvat til glukose.
      const steps = pathwaySteps(graph, 'gluconeogenesis').map((s) => s.reaction.id)
      expect(steps.slice(5)).toEqual([
        'enolase',
        'phosphoglycerate-mutase',
        'phosphoglycerate-kinase',
        'gapdh',
        'triose-phosphate-isomerase',
        'aldolase',
        'fbpase1',
        'phosphoglucose-isomerase',
        'glucose-6-phosphatase',
      ])
      expect(new Set(SHARED)).toEqual(new Set(steps.filter((id) => SHARED.includes(id))))
    })

    test('glykolysen står der den sto, og ser ut som før når ingenting er valgt', () => {
      const chain = graph.layout.pathways.get('glycolysis')?.chain ?? []
      expect(chain).toHaveLength(10)
      chain.forEach((key, i) => {
        expect([node(key).x, node(key).y, node(key).owner], key).toEqual([
          1800,
          640 + 240 * i,
          'glycolysis',
        ])
      })
      expect([node('dihydroxyacetone-phosphate').x, node('dihydroxyacetone-phosphate').y]).toEqual([
        1480, 1600,
      ])
      // De ti trinnene er de samme rette strekene, tegnet for glykolysen.
      const own = map.edges.filter((e) => e.pathway === 'glycolysis')
      expect(own.map((e) => [e.reaction, e.number])).toEqual(
        pathwaySteps(graph, 'glycolysis').map((s) => [s.reaction.id, s.number]),
      )
      for (const e of own) {
        if (e.reaction === 'triose-phosphate-isomerase') continue
        expect(e.d, e.reaction).toBe(`M 1800 ${e.start.y} L 1800 ${e.end.y}`)
      }
      // Uten valg er ingen pil snudd eller tonet ned, og hodene har samme størrelse som før:
      // de tre som møtes i glyseraldehyd-3-fosfat er de eneste trange.
      const g3p = node('glyceraldehyde-3-phosphate')
      for (const v of views) {
        expect([v.flow, v.dimmed], v.reaction.id).toEqual(['forward', false])
        for (const head of v.heads) {
          const crowded = head.x === g3p.x && head.y === g3p.y
          // Hodet tilbake mot suksinat under kompleks II er lite og blekt (returnHead: faint).
          expect(head.factor, v.reaction.id).toBe(
            crowded ? 0.85 : head.faint ? FAINT_RETURN_FACTOR : 1,
          )
        }
      }
      // Stubbene fra glykolysen er de samme, bortsett fra den til reguleringen av
      // fruktose-2,6-bisfosfat: der går det nå ekte linjer.
      expect(
        map.ports
          .filter((p) => p.owner === 'glycolysis')
          .map((p) => [p.from, p.toPathway, p.x2, p.y2]),
      ).toEqual([
        ['glucose', 'membrane-transport', 1800, 470],
        ['glucose-6-phosphate', 'glycogen-metabolism', 1440, 880],
        ['glucose-6-phosphate', 'pentose-phosphate-pathway', 2260, 880],
        ['dihydroxyacetone-phosphate', 'lipid-synthesis', 1160, 1600],
        ['dihydroxyacetone-phosphate', 'fructose-metabolism', 1330, 1720],
        ['1-3-bisphosphoglycerate', '2-3-bpg-shunt', 1440, 1840],
        ['3-phosphoglycerate', 'amino-acid-metabolism', 1440, 2080],
      ])
    })

    test('valgt glukoneogenese: de felles trinnene peker oppover, og de tre irreversible tones ned', () => {
      const states = pathwayEdgeStates(graph, map, 'gluconeogenesis')
      const focused = buildEdgeViews(graph, map, states)
      const of = (id: string) => {
        const found = focused.find((v) => v.reaction.id === id)
        if (!found) throw new Error(`${id} er ikke tegnet`)
        return found
      }
      for (const id of SHARED) {
        const v = of(id)
        expect([v.flow, v.dimmed], id).toEqual(['reverse', false])
        // Det store hodet står ved substratet slik pilen er tegnet: det er stasjonen lengst
        // opp (eller, for triosefosfatisomerase, dihydroksyacetonfosfat).
        const big = v.heads.find((h) => h.kind === 'forward' || h.kind === 'doubleForward')
        expect(big, id).toBeDefined()
        expect([big?.x, big?.y], id).toEqual([v.edge.start.x, v.edge.start.y])
        if (id !== 'triose-phosphate-isomerase') expect(v.edge.start.y).toBeLessThan(v.edge.end.y)
      }
      for (const id of BYPASSED) expect(of(id).dimmed, id).toBe(true)
      // Veiens egne trinn og de delte i mitokondriet er fremhevet.
      for (const id of [
        'fbpase1',
        'glucose-6-phosphatase',
        'pep-carboxykinase',
        'malate-export',
        'pyruvate-carboxylase',
      ]) {
        expect([of(id).flow, of(id).dimmed], id).toEqual(['forward', false])
      }
      // Malat → oksaloacetat: baklengs på ringen (trinn 8) og i malat-aspartat-skyttelen.
      expect(of('malate-dehydrogenase').flow).toBe('reverse')
      expect(of('malate-dehydrogenase-cytosolic').flow).toBe('reverse')
      // Alt annet på kartet er nedtonet.
      const own = new Set(pathwaySteps(graph, 'gluconeogenesis').map((s) => s.reaction.id))
      for (const v of focused) expect(v.dimmed, v.reaction.id).toBe(!own.has(v.reaction.id))
      // Glykolysen valgt: ingen pil snus, og omgåelsene tones ned.
      const glycolysis = pathwayEdgeStates(graph, map, 'glycolysis')
      expect([...glycolysis.values()].every((state) => state.dimmed)).toBe(true)
      expect(glycolysis.get('fbpase1')).toEqual({ dimmed: true })
      for (const id of [...SHARED, ...BYPASSED]) expect(glycolysis.has(id), id).toBe(false)
      // Cori-syklusen er ikke tegnet: å velge den toner ikke ned noe.
      expect(pathwayEdgeStates(graph, map, 'cori-cycle').size).toBe(0)
    })

    test('moduluke 14: de felles trinnene er fremhevet og peker oppover', () => {
      const marks = weekMarks(graph, map, { week: 14, mode: 'only' })
      const states = weekEdgeStates(map, marks)
      for (const id of SHARED.filter((s) => s !== 'triose-phosphate-isomerase')) {
        expect(states.get(id), id).toEqual({ flow: 'reverse' })
      }
      for (const id of BYPASSED) expect(states.get(id), id).toEqual({ dimmed: true })
      for (const id of ['fbpase1', 'glucose-6-phosphatase', 'pep-carboxykinase', 'pfk2']) {
        expect(states.has(id), id).toBe(false)
      }
      // Stasjonene i glykolysen lyser med pilene, bortsett fra glukose i cytosol: dit går
      // bare heksokinase, og glukoneogenesens glukose står i ER-lumen.
      expect(marks?.nodes.has('fructose-6-phosphate')).toBe(true)
      expect(marks?.nodes.has('glucose@er-lumen')).toBe(true)
      expect(marks?.nodes.has('glucose')).toBe(false)
      // Til og med moduluke 14 er begge veiene med: da går pilene som de er tegnet.
      const upto = weekEdgeStates(map, weekMarks(graph, map, { week: 14, mode: 'upto' }))
      for (const id of [...SHARED, ...BYPASSED]) expect(upto.has(id), id).toBe(false)
    })
  })

  describe('returløpet: omgåelse 2 og 3', () => {
    const lane = zoneOf('gluconeogenesis')

    test('området er returløpet øst for glykolysen, med et ekstra område på det glatte ER-et', () => {
      expect(lane.box).toEqual({ x: 2420, y: 520, w: 460, h: 2400 })
      expect(lane.partOf).toBeUndefined()
      const extra = map.zones.filter((z) => z.pathway === 'gluconeogenesis' && z !== lane)
      expect(extra.map((z) => [z.box, z.partOf, z.card])).toEqual([
        [{ x: 3040, y: 1300, w: 520, h: 330 }, 'gluconeogenesis', false],
      ])
      // Variantene har ikke egne veikort: kortet til glukoneogenesen er inngangen.
      const zones = buildZoneViews(graph, map)
      const cards = zones.filter((z) => z.card).map((z) => z.pathway.id)
      expect(cards).toEqual(expect.arrayContaining(['gluconeogenesis', 'f26bp-regulation']))
      for (const id of FAMILY.slice(1)) expect(cards, id).not.toContain(id)
      expect(zones.filter((z) => z.pathway.id === 'gluconeogenesis').map((z) => z.card)).toEqual([
        true,
        false,
      ])
      // Kartet flyr til det som er tegnet for veien.
      expect(targetOf(graph, map, { kind: 'pathway', id: 'gluconeogenesis' })?.area).toBe(true)
    })

    test('FBPase-1 går oppover mellom kopier i samme høyde som stasjonene i glykolysen', () => {
      const fbp = edge('fbpase1')
      expect([fbp.pathway, fbp.number, fbp.dir]).toEqual(['gluconeogenesis', 12, 'forward'])
      const from = copy('gluconeogenesis', 'fructose-1-6-bisphosphate')
      const to = copy('gluconeogenesis', 'fructose-6-phosphate')
      expect([fbp.start.x, fbp.start.y]).toEqual([from.x, from.y])
      expect([fbp.end.x, fbp.end.y]).toEqual([to.x, to.y])
      // Rett opp, parallelt med PFK-1 og like lang.
      expect(fbp.d).toBe(`M ${from.x} ${from.y} L ${to.x} ${to.y}`)
      expect(from.x).toBe(to.x)
      expect([from.y, to.y]).toEqual([
        node('fructose-1-6-bisphosphate').y,
        node('fructose-6-phosphate').y,
      ])
      const pfk = edge('pfk1')
      expect([pfk.start.y, pfk.end.y]).toEqual([fbp.end.y, fbp.start.y])
      expect(fbp.nodes).toEqual([])
      expect(fbp.ghostEnds).toEqual([ghostViewKey(from), ghostViewKey(to)])
      // Irreversibelt og det viktigste kontrollenzymet: ett hode ved fruktose-6-fosfat, og
      // romben som på PFK-1.
      const v = view('fbpase1')
      expect([v.irreversible, v.rateLimiting, view('pfk1').rateLimiting]).toEqual([
        true,
        true,
        true,
      ])
      expect(v.heads.map((h) => [h.x, h.y, h.kind])).toEqual([[to.x, to.y, 'irreversible']])
      // Enzymnavnet og reguleringsmerkene står mot glykolysen, mellom de to sporene.
      expect(fbp.normal.x).toBe(-1)
      const block = v.block ? enzymeBlockBox(fbp, v.block, NEAR_LABEL_SCALE) : null
      if (!block) throw new Error('FBPase-1 har ikke noe enzymnavn')
      expect(block.x + block.w).toBeLessThan(fbp.mid.x)
      expect(block.x).toBeGreaterThan(pfk.mid.x)
    })

    test('reguleringen av FBPase-1 er speilbildet av PFK-1', () => {
      const chips = (id: string) =>
        Object.fromEntries(view(id).chips.map((chip) => [chip.by, chip.effect]))
      const fbp = chips('fbpase1')
      const pfk = chips('pfk1')
      expect(fbp).toEqual({
        amp: 'inhibits',
        'fructose-2-6-bisphosphate': 'inhibits',
        citrate: 'activates',
        glucagon: 'activates',
        insulin: 'inhibits',
      })
      // De samme stoffene virker motsatt på PFK-1 (resiprok regulering).
      for (const [by, effect] of Object.entries(fbp)) {
        expect(pfk[by], by).toBe(effect === 'inhibits' ? 'activates' : 'inhibits')
      }
      // Hormonene virker via fruktose-2,6-bisfosfat: merkene deres er stiplet.
      const indirect = view('fbpase1')
        .chips.filter((chip) => chip.indirect)
        .map((chip) => chip.by)
      expect(indirect.sort()).toEqual(['glucagon', 'insulin'])
      // Merket for fruktose-2,6-bisfosfat peker nå på en stasjon på kartet, på begge enzymene.
      for (const id of ['fbpase1', 'pfk1']) {
        const chip = view(id).chips.find((c) => c.by === 'fructose-2-6-bisphosphate')
        expect(chip?.station, id).toBe(true)
      }
    })

    test('alt i returløpet står øst for navnene i glykolysen, også når de er på sitt største', () => {
      // Helt ute i nivået «vei» er navnene størst. Kopiene står da uten navn.
      const names = [...map.nodes.values()]
        .filter((n) => n.owner === 'glycolysis')
        .map((n) => {
          const metabolite = graph.metabolites.get(n.metabolite)
          if (!metabolite) throw new Error(n.metabolite)
          return stationLabelBox(n, stationTexts(metabolite, n.short).name, MID_LABEL_SCALE)
        })
      const reach = Math.max(...names.map((box) => box.x + box.w))
      const copies = map.ghosts.filter(
        (g) => FAMILY.includes(g.owner) && g.x < 2880 && g.y < 2500 && g.y > 1000,
      )
      expect(copies.map((g) => g.key).sort()).toEqual([
        'dihydroxyacetone-phosphate',
        'fructose-1-6-bisphosphate',
        'fructose-6-phosphate',
        'glycerol-3-phosphate',
      ])
      for (const ghost of copies) {
        const dot = stationBox(ghost, MID_LABEL_SCALE)
        expect(dot.x, ghost.key).toBeGreaterThan(reach + 2 * MID_LABEL_SCALE)
        expect(insideBox(ghost, lane.box), ghost.key).toBe(true)
      }
      for (const box of names) {
        for (const ghost of map.ghosts.filter((g) => FAMILY.includes(g.owner))) {
          expect(
            boxesOverlap(stationBox(ghost, MID_LABEL_SCALE), box, 2 * MID_LABEL_SCALE),
            ghost.key,
          ).toBe(false)
        }
      }
    })

    test('glukose-6-fosfatase står i ER-lumen, i den utvidede cisternen i det glatte ER-et', () => {
      const g6pase = edge('glucose-6-phosphatase')
      expect([g6pase.pathway, g6pase.number]).toEqual(['gluconeogenesis', 14])
      expect(g6pase.nodes).toEqual(['glucose-6-phosphate@er-lumen', 'glucose@er-lumen'])
      expect(graph.reactions.get('glucose-6-phosphatase')?.compartment).toBe('er-lumen')
      const g6p = node('glucose-6-phosphate@er-lumen')
      const glucose = node('glucose@er-lumen')
      for (const station of [g6p, glucose]) {
        expect(station.owner).toBe('gluconeogenesis')
        expect(station.compartment).toBe('er-lumen')
        // Inne i den tegnede cisternen, og et stykke fra membranen.
        expect(roomOf(station), station.key).toBe('er-lumen')
        const hit = projectOn(art, 'er', [station.x, station.y])
        if (!hit) throw new Error('ER er ikke tegnet')
        expect(Math.hypot(hit.p[0] - station.x, hit.p[1] - station.y)).toBeGreaterThan(T)
      }
      // Hele sporet ligger i lumen: trinnet krysser ikke ER-membranen.
      for (const p of along(g6pase.d)) expect(roomOf(p)).toBe('er-lumen')
      expect(g6pase.start.y).toBe(g6pase.end.y)
      // ER-lumen har fått en form i verden, og området er det ekstra området for veien.
      const rect = world.compartments['er-lumen']?.rect
      if (!rect) throw new Error('ER-lumen har ingen form')
      const extra = map.zones.find((z) => z.pathway === 'gluconeogenesis' && z.partOf)
      if (!extra) throw new Error('det ekstra området mangler')
      for (const station of [g6p, glucose]) {
        expect(insideBox(station, { x: rect[0], y: rect[1], w: rect[2], h: rect[3] })).toBe(true)
        expect(insideBox(station, extra.box)).toBe(true)
      }
      expect(cell.proposedZones.some((z) => z.id === 'er-g6pase')).toBe(false)
      // Fargen bak teksten ved trinnet er cisternens.
      expect(view('glucose-6-phosphatase').halo).toBe(
        'var(--compartment-er-lumen, var(--compartment-cytosol))',
      )
    })

    test('glukose-6-fosfat går inn i ER fra cytosol, og glukosen går videre til blodet', () => {
      // Transporten er ikke med i innholdet: den står som ledestrek og stubb, ikke som trinn.
      const leads = map.leads.filter((l) => l.owner === 'gluconeogenesis')
      expect(leads).toHaveLength(1)
      const [lead] = leads
      const from = copy('gluconeogenesis', 'glucose-6-phosphate')
      expect(lead.to).toBe('glucose-6-phosphate@er-lumen')
      expect(roomOf(from)).toBe('cytosol')
      expect([lead.points[0].x, lead.points[0].y]).toEqual([from.x, from.y])
      expect(roomOf(lead.end)).toBe('er-lumen')
      // Streken krysser ER-membranen én gang.
      const rooms = lead.points.map(roomOf)
      expect(rooms.filter((room, i) => i > 0 && room !== rooms[i - 1])).toEqual(['er-lumen'])
      // Stubben fra glukose fører ut av cisternen, til Cori-syklusen (blodet og muskelen).
      const out = map.ports.filter((p) => p.from === 'glucose@er-lumen')
      expect(out.map((p) => [p.toPathway, p.dir, p.label])).toEqual([
        ['cori-cycle', 'out', 'til blodet og muskel'],
      ])
      expect(roomOf({ x: out[0].x2, y: out[0].y2 })).toBe('cytosol')
    })
  })

  describe('omgåelse 1: gjennom mitokondriet', () => {
    test('pyruvatkarboksylase er tegnet én gang, som anaplerose', () => {
      const pc = map.edges.filter((e) => e.reaction === 'pyruvate-carboxylase')
      expect(pc.map((e) => [e.pathway, e.from, e.to])).toEqual([
        ['anaplerosis', 'pyruvate@matrix', 'oxaloacetate'],
      ])
      for (const id of FAMILY.slice(0, 3)) {
        expect(graph.layout.pathways.get(id)?.shared, id).toContain('pyruvate-carboxylase')
      }
      // Ingen prikket strek for den: pilen går fra stasjonen selv.
      expect(map.links.some((l) => l.reaction === 'pyruvate-carboxylase')).toBe(false)
    })

    test('de to malatdehydrogenasene er tegnet der de hører hjemme, og står her som streker', () => {
      expect(edge('malate-dehydrogenase').pathway).toBe('tca-cycle')
      expect(edge('malate-dehydrogenase-cytosolic').pathway).toBe('malate-aspartate-shuttle')
      const links = map.links.filter((l) => l.owner === 'gluconeogenesis')
      expect(links.map((l) => [l.reaction, l.number, l.badge])).toEqual([
        ['malate-dehydrogenase', 2, true],
        ['malate-dehydrogenase-cytosolic', 4, true],
        ['aldolase', 11, true],
      ])
      // Trinn 2, i matriks: fra kopien av oksaloacetat til kopien av malat.
      const oaa = copy('gluconeogenesis', 'oxaloacetate')
      const malate = copy('gluconeogenesis', 'malate')
      expect([links[0].x1, links[0].y1, links[0].x2, links[0].y2]).toEqual([
        oaa.x,
        oaa.y,
        malate.x,
        malate.y,
      ])
      expect([roomOf(oaa), roomOf(malate)]).toEqual(['matrix', 'matrix'])
      // Trinn 4, i cytosol: fra stasjonen i malat-aspartat-skyttelen til kopien av
      // oksaloacetat (sharedJoins).
      const real = node('malate@cytosol')
      const oaaCytosol = copy('gluconeogenesis', 'oxaloacetate@cytosol')
      expect(real.owner).toBe('malate-aspartate-shuttle')
      expect([links[1].x1, links[1].y1, links[1].x2, links[1].y2]).toEqual([
        real.x,
        real.y,
        oaaCytosol.x,
        oaaCytosol.y,
      ])
      expect([roomOf(real), roomOf(oaaCytosol)]).toEqual(['cytosol', 'cytosol'])
      const labels = buildLinkViews(graph, map).filter((l) => l.owner === 'gluconeogenesis')
      expect(labels[0].label).toContain('Tegnet i sitronsyresyklusen.')
      expect(labels[1].label).toContain('Tegnet i malat-aspartat-skyttelen.')
      // Navnet på malat i cytosol står ikke i veien for streken, som går rett vestover.
      expect(real.label).toBe('SW')
      expect(links[1].y1).toBe(links[1].y2)
    })

    test('malat fraktes ut gjennom den indre membranen, til malat i cytosol', () => {
      const out = edge('malate-export')
      expect([out.pathway, out.number, out.times]).toEqual(['gluconeogenesis', 3, 2])
      expect(out.nodes).toEqual(['malate@cytosol'])
      expect(out.ghostEnds).toEqual([ghostViewKey(copy('gluconeogenesis', 'malate'))])
      expect([roomOf(out.start), roomOf(out.end)]).toEqual(['matrix', 'cytosol'])
      // Transportøren er tegnet i den indre membranen, og sporet går gjennom den.
      const carrier = out.protein
      if (!carrier) throw new Error('transportøren er ikke tegnet')
      expect([carrier.glyph, carrier.membrane, carrier.badge]).toEqual(['carrier', 'imm', true])
      const hit = projectOn(art, 'mito-inner', [carrier.x, carrier.y])
      if (!hit) throw new Error('den indre membranen er ikke tegnet')
      expect(Math.hypot(hit.p[0] - carrier.x, hit.p[1] - carrier.y)).toBeLessThan(1)
      const rooms = along(out.d).map(roomOf)
      expect(rooms.filter((room, i) => i === 0 || room !== rooms[i - 1])).toEqual([
        'matrix',
        'ims',
        'cytosol',
      ])
      // Den står under transportøren i malat-aspartat-skyttelen, uten å dekke den, og over
      // linjen der pyruvat går inn.
      const antiporter = edge('malate-alpha-ketoglutarate-antiporter').protein
      if (!antiporter) throw new Error('transportøren i skyttelen er ikke tegnet')
      expect(boxesOverlap(carrier.box, antiporter.box, 20)).toBe(false)
      expect(carrier.box.y).toBeGreaterThan(antiporter.box.y + antiporter.box.h)
      expect(carrier.box.y + carrier.box.h).toBeLessThan(edge('pyruvate-carrier').start.y - 60)
      // Hodet kommer inn til malat nedenfra og telles ikke med i trengselen der.
      expect(out.crowds).toBe(false)
      expect(out.end.angle).toBe(-90)
      for (const id of [
        'malate-dehydrogenase-cytosolic',
        'malate-alpha-ketoglutarate-antiporter',
      ]) {
        expect(
          view(id).heads.every((h) => h.factor === 1),
          id,
        ).toBe(true)
      }
      // «×2» står her: det er veiens første egne trinn som går to ganger per glukose.
      expect(out.showTimes).toBe(true)
    })

    test('PEP-karboksykinase går til en kopi av fosfoenolpyruvat i samme høyde som stasjonen', () => {
      const pepck = edge('pep-carboxykinase')
      expect([pepck.pathway, pepck.number]).toEqual(['gluconeogenesis', 5])
      const from = copy('gluconeogenesis', 'oxaloacetate@cytosol')
      const to = copy('gluconeogenesis', 'phosphoenolpyruvate')
      expect([pepck.start.x, pepck.start.y, pepck.end.x, pepck.end.y]).toEqual([
        from.x,
        from.y,
        to.x,
        to.y,
      ])
      expect(to.y).toBe(node('phosphoenolpyruvate').y)
      expect(from.y).toBe(node('malate@cytosol').y)
      // Sporet går vestover, mot glykolysen, og holder seg i cytosol.
      expect(to.x).toBeLessThan(from.x)
      for (const p of along(pepck.d)) expect(roomOf(p)).toBe('cytosol')
      // Rekkefølgen i veien er den i forelesningens figur.
      expect(
        pathwaySteps(graph, 'gluconeogenesis')
          .slice(0, 5)
          .map((s) => [s.reaction.id, s.step.dir]),
      ).toEqual([
        ['pyruvate-carboxylase', 'forward'],
        ['malate-dehydrogenase', 'reverse'],
        ['malate-export', 'forward'],
        ['malate-dehydrogenase-cytosolic', 'reverse'],
        ['pep-carboxykinase', 'forward'],
      ])
    })

    test('laktatveien: PEP-karboksykinase i matriks, og fosfoenolpyruvat fraktes ut', () => {
      const pepck = edge('pep-carboxykinase-mitochondrial')
      const out = edge('pep-export')
      expect([pepck.pathway, out.pathway]).toEqual([
        'gluconeogenesis-from-lactate',
        'gluconeogenesis-from-lactate',
      ])
      const pep = node('phosphoenolpyruvate@matrix')
      expect(pep.owner).toBe('gluconeogenesis-from-lactate')
      expect(roomOf(pep)).toBe('matrix')
      expect(insideBox(pep, zoneOf('gluconeogenesis-from-lactate').box)).toBe(true)
      for (const p of along(pepck.d)) expect(roomOf(p)).toBe('matrix')
      // Samme enzym som i cytosol: ett enzym, to reaksjoner.
      expect(graph.reactions.get('pep-carboxykinase-mitochondrial')?.enzyme).toBe(
        graph.reactions.get('pep-carboxykinase')?.enzyme,
      )
      // Sporet ligger under linjen til pyruvatkarboksylase og går vestover.
      const pc = edge('pyruvate-carboxylase')
      expect(pepck.start.y).toBeGreaterThan(pc.end.y + 100)
      expect(pepck.end.x).toBeLessThan(pepck.start.x)
      // Transporten krysser den indre membranen gjennom en transportør og ender i cytosol.
      const carrier = out.protein
      if (!carrier) throw new Error('transportøren er ikke tegnet')
      expect(carrier.membrane).toBe('imm')
      const rooms = along(out.d).map(roomOf)
      expect(rooms.filter((room, i) => i === 0 || room !== rooms[i - 1])).toEqual([
        'matrix',
        'ims',
        'cytosol',
      ])
      // Laktatdehydrogenase er den samme pilen som i anaerob glykolyse, baklengs.
      expect(edge('lactate-dehydrogenase').pathway).toBe('anaerobic-glycolysis')
      expect(
        pathwayEdgeStates(graph, map, 'gluconeogenesis-from-lactate').get('lactate-dehydrogenase'),
      ).toEqual({ flow: 'reverse' })
      // Ingen av sporene ligger over cristae, ringen eller området til β-oksidasjonen.
      const beta = zoneOf('beta-oxidation').box
      for (const e of [pepck, out]) {
        for (const p of along(e.d)) expect(insideBox(p, beta), e.reaction).toBe(false)
      }
    })

    test('transportørene dekker ikke hverandre eller pyruvatbæreren', () => {
      const carriers = ['malate-export', 'pep-export', 'malate-alpha-ketoglutarate-antiporter'].map(
        (id) => ({ id, box: edge(id).protein?.box }),
      )
      for (let i = 0; i < carriers.length; i++) {
        for (let j = i + 1; j < carriers.length; j++) {
          const [a, b] = [carriers[i].box, carriers[j].box]
          if (!a || !b) throw new Error('en transportør mangler')
          expect(boxesOverlap(a, b, 20), `${carriers[i].id} × ${carriers[j].id}`).toBe(false)
        }
      }
      const line = edge('pyruvate-carrier').start.y
      for (const { id, box } of carriers) {
        if (!box) continue
        expect(line < box.y - 40 || line > box.y + box.h + 40, id).toBe(true)
      }
    })
  })

  describe('inngangene: laktat, alanin og glyserol', () => {
    test('alanin kommer inn til pyruvat nedenfra, uten at pilhodene der endrer seg', () => {
      const alt = edge('alanine-aminotransferase')
      expect([alt.pathway, alt.number]).toEqual(['gluconeogenesis-from-alanine', 1])
      expect(alt.nodes).toEqual(['alanine', 'pyruvate'])
      const alanine = node('alanine')
      const pyruvate = node('pyruvate')
      expect(alanine.owner).toBe('gluconeogenesis-from-alanine')
      expect(pyruvate.owner).toBe('glycolysis')
      expect(alanine.y).toBeGreaterThan(pyruvate.y + 200)
      expect(Math.abs(alanine.x - pyruvate.x)).toBeLessThanOrEqual(40)
      expect(insideBox(alanine, zoneOf('gluconeogenesis-from-alanine').box)).toBe(true)
      // Inn rett nedenfra: på den siden står ingen andre hoder.
      expect(alt.end.angle).toBe(-90)
      expect(alt.crowds).toBe(false)
      for (const id of ['pyruvate-kinase', 'lactate-dehydrogenase']) {
        expect(
          view(id).heads.every((h) => h.factor === 1),
          id,
        ).toBe(true)
      }
      // Laktat står der den sto, i området til anaerob glykolyse, som er blitt smalere.
      expect([node('lactate').x, node('lactate').y]).toEqual([1480, 3040])
      expect(insideBox(node('lactate'), zoneOf('anaerobic-glycolysis').box)).toBe(true)
      expect(
        boxesOverlap(
          zoneOf('anaerobic-glycolysis').box,
          zoneOf('gluconeogenesis-from-alanine').box,
        ),
      ).toBe(false)
      // Kortet til anaerob glykolyse står der det sto.
      expect(zoneOf('anaerobic-glycolysis').labelAt).toEqual({ x: 1650, y: 3070 })
    })

    test('glyserol kommer inn ved dihydroksyacetonfosfat, i returløpet', () => {
      const kinase = edge('glycerol-kinase')
      expect([kinase.pathway, kinase.number]).toEqual(['gluconeogenesis-from-glycerol', 1])
      const glycerol = node('glycerol')
      const g3p = copy('gluconeogenesis-from-glycerol', 'glycerol-3-phosphate')
      const dhap = copy('gluconeogenesis', 'dihydroxyacetone-phosphate')
      expect(kinase.nodes).toEqual(['glycerol'])
      expect(kinase.ghostEnds).toEqual([ghostViewKey(g3p)])
      // Rett oppover: glyserol → glyserol-3-fosfat → dihydroksyacetonfosfat → videre opp.
      expect([glycerol.x, g3p.x, dhap.x]).toEqual([dhap.x, dhap.x, dhap.x])
      expect(glycerol.y).toBeGreaterThan(g3p.y)
      expect(g3p.y).toBeGreaterThan(dhap.y)
      expect(dhap.y).toBe(node('dihydroxyacetone-phosphate').y)
      expect(dhap.y).toBeGreaterThan(copy('gluconeogenesis', 'fructose-1-6-bisphosphate').y)
      // Glyserol-3-fosfat-dehydrogenase er tegnet i skyttelen. Her står den som en strek
      // til kopien av dihydroksyacetonfosfat, som glukoneogenesen eier (ghostsFrom).
      expect(edge('glycerol-3-phosphate-dehydrogenase-cytosolic').pathway).toBe(
        'glycerol-3-phosphate-shuttle',
      )
      expect(graph.layout.pathways.get('gluconeogenesis-from-glycerol')?.ghostsFrom).toBe(
        'gluconeogenesis',
      )
      expect(
        map.links
          .filter((l) => l.owner === 'gluconeogenesis-from-glycerol')
          .map((l) => [l.reaction, l.number, l.x1, l.y1, l.x2, l.y2]),
      ).toEqual([['glycerol-3-phosphate-dehydrogenase-cytosolic', 2, g3p.x, g3p.y, dhap.x, dhap.y]])
      // Aldolase knytter kopien videre til fruktose-1,6-bisfosfat.
      const aldolase = map.links.find((l) => l.reaction === 'aldolase')
      const f16bp = copy('gluconeogenesis', 'fructose-1-6-bisphosphate')
      expect([aldolase?.x1, aldolase?.y1, aldolase?.x2, aldolase?.y2]).toEqual([
        dhap.x,
        dhap.y,
        f16bp.x,
        f16bp.y,
      ])
      // Området ligger inne i returløpet.
      const zone = zoneOf('gluconeogenesis-from-glycerol')
      expect(zone.within).toBe('gluconeogenesis')
      expect(insideBox(glycerol, zone.box)).toBe(true)
      // Glyserol trenger bare omgåelse 2 og 3.
      const steps = pathwaySteps(graph, 'gluconeogenesis-from-glycerol').map((s) => s.reaction.id)
      expect(steps).toContain('fbpase1')
      expect(steps).toContain('glucose-6-phosphatase')
      expect(steps).not.toContain('pep-carboxykinase')
    })

    test('Cori-syklusen er et stubbpar, ikke to organer i én celle', () => {
      const ports = buildPortViews(graph, map).filter((p) => p.port.toPathway === 'cori-cycle')
      expect(ports.map((p) => [p.port.from, p.port.dir, p.port.label]).sort()).toEqual([
        ['glucose@er-lumen', 'out', 'til blodet og muskel'],
        ['lactate', 'in', 'fra muskel'],
      ])
      // Alanin har det samme fra glukose-alanin-syklusen.
      expect(
        map.ports.filter((p) => p.from === 'alanine').map((p) => [p.toPathway, p.dir, p.label]),
      ).toEqual([['glucose-alanine-cycle', 'in', 'fra muskel']])
      // Stubben fra laktat sto som «til glukoneogenesen» til veien ble tegnet.
      expect(map.ports.some((p) => p.from === 'lactate' && p.toPathway === 'gluconeogenesis')).toBe(
        false,
      )
      // Muskelens halvdel er ikke tegnet: heksokinase og de andre trinnene i Cori-syklusen
      // er glykolysens piler i levercellen, og veien selv har verken layout eller område.
      expect(activePathways(graph).some((p) => p.id === 'cori-cycle')).toBe(false)
    })
  })

  describe('reguleringen av fruktose-2,6-bisfosfat', () => {
    const zone = zoneOf('f26bp-regulation')

    test('ett bifunksjonelt enzym, to piler mellom fruktose-6-fosfat og fruktose-2,6-bisfosfat', () => {
      const up = edge('pfk2')
      const down = edge('fbpase2')
      expect([up.pathway, up.number, down.pathway, down.number]).toEqual([
        'f26bp-regulation',
        1,
        'f26bp-regulation',
        2,
      ])
      // Begge går mellom stasjonen i glykolysen og den nye stasjonen, hver sin vei.
      expect([up.from, up.to]).toEqual(['fructose-6-phosphate', 'fructose-2-6-bisphosphate'])
      expect([down.from, down.to]).toEqual(['fructose-2-6-bisphosphate', 'fructose-6-phosphate'])
      expect(view('pfk2').enzyme?.id).toBe('pfk2-fbpase2-enzyme')
      expect(view('fbpase2').enzyme?.id).toBe('pfk2-fbpase2-enzyme')
      expect([view('pfk2').irreversible, view('fbpase2').irreversible]).toEqual([true, true])
      const f26bp = node('fructose-2-6-bisphosphate')
      expect(f26bp.owner).toBe('f26bp-regulation')
      expect(zone.box).toEqual({ x: 320, y: 1040, w: 900, h: 190 })
      expect(insideBox(f26bp, zone.box)).toBe(true)
      expect(f26bp.y).toBe(node('fructose-6-phosphate').y)
      // PFK-2 går øverst og FBPase-2 nederst: et «øye» som aldri krysser seg selv.
      const upper = along(up.d)
      const lower = along(down.d)
      for (const p of upper) expect(p.y).toBeLessThanOrEqual(f26bp.y + 0.01)
      for (const p of lower) expect(p.y).toBeGreaterThanOrEqual(f26bp.y - 0.01)
      expect(Math.min(...upper.map((p) => p.y))).toBeLessThan(f26bp.y - 60)
      expect(Math.max(...lower.map((p) => p.y))).toBeGreaterThan(f26bp.y + 60)
      // Stubben fra fruktose-6-fosfat er borte: sporene går der den gikk.
      expect(map.ports.some((p) => p.toPathway === 'f26bp-regulation')).toBe(false)
      // To hoder i fruktose-6-fosfat (isomerasen og FBPase-2): ikke trangt.
      const f6p = node('fructose-6-phosphate')
      const heads = views.flatMap((v) => v.heads).filter((h) => h.x === f6p.x && h.y === f6p.y)
      expect(heads).toHaveLength(2)
    })

    test('hormonbryteren står som reguleringsmerker på de to halvdelene', () => {
      const chips = (id: string) =>
        Object.fromEntries(view(id).chips.map((chip) => [chip.by, chip.effect]))
      // Insulin (høyt blodsukker): PFK-2 på, FBPase-2 av. Glukagon: omvendt.
      expect(chips('pfk2')).toEqual({ insulin: 'activates', glucagon: 'inhibits' })
      expect(chips('fbpase2')).toEqual({ glucagon: 'activates', insulin: 'inhibits' })
      for (const id of ['pfk2', 'fbpase2']) {
        for (const r of graph.reactions.get(id)?.regulation ?? []) {
          expect(r.mechanism, id).toBe('covalent')
        }
      }
      // Fruktose-2,6-bisfosfat aktiverer PFK-1 og hemmer FBPase-1.
      const effect = (id: string) =>
        view(id).chips.find((chip) => chip.by === 'fructose-2-6-bisphosphate')?.effect
      expect([effect('pfk1'), effect('fbpase1')]).toEqual(['activates', 'inhibits'])
    })

    test('sporene går klar av navn og merker i glykolysen på nivået «reaksjon»', () => {
      const scale = NEAR_LABEL_SCALE
      const boxes: { what: string; box: Box }[] = []
      for (const v of views.filter((candidate) => candidate.edge.pathway === 'glycolysis')) {
        if (v.block)
          boxes.push({
            what: `enzym ${v.reaction.id}`,
            box: enzymeBlockBox(v.edge, v.block, scale),
          })
        cofactorBoxes(v.edge, v.inText, v.outText, scale, arcClearanceOf(v)).forEach((box, i) =>
          boxes.push({ what: `kofaktor ${v.reaction.id} ${i}`, box }),
        )
      }
      for (const port of map.ports.filter((p) => p.owner === 'glycolysis')) {
        boxes.push({ what: `stubb ${port.toPathway}`, box: portLabelBox(port, scale) })
      }
      for (const e of [edge('pfk2'), edge('fbpase2')]) {
        for (const p of along(e.d)) {
          for (const { what, box } of boxes) {
            expect(insideBox(p, box, 5 * scale), `${e.reaction} × ${what}`).toBe(false)
          }
        }
      }
    })
  })

  describe('kopiene i returløpet: navn og strukturformler', () => {
    const family = map.ghosts.filter((g) => FAMILY.includes(g.owner))
    /** Det som har en tekst eller et tegn fra andre veier, på et nivå. */
    const others = (scale: number, near: boolean): { what: string; box: Box }[] => {
      const out: { what: string; box: Box }[] = []
      for (const n of map.nodes.values()) {
        const metabolite = graph.metabolites.get(n.metabolite)
        if (!metabolite) continue
        const { name, abbr } = stationTexts(metabolite, n.short)
        out.push({ what: `stasjon ${n.key}`, box: stationBox(n, scale) })
        out.push({
          what: `navn ${n.key}`,
          box: stationLabelBox(n, near && abbr ? `${name} ${abbr}` : name, scale),
        })
      }
      for (const port of map.ports) {
        out.push({ what: `stubb ${port.from} → ${port.toPathway}`, box: portLabelBox(port, scale) })
      }
      if (!near) return out
      for (const v of views) {
        if (v.block)
          out.push({ what: `enzym ${v.reaction.id}`, box: enzymeBlockBox(v.edge, v.block, scale) })
        cofactorBoxes(v.edge, v.inText, v.outText, scale, arcClearanceOf(v)).forEach((box, i) =>
          out.push({ what: `kofaktor ${v.reaction.id} ${i}`, box }),
        )
      }
      return out
    }

    test('hver kopi er av en stasjon som finnes, og står i rommet stoffet er i', () => {
      expect(family.map((g) => `${g.owner}: ${g.key}`).sort()).toEqual([
        'gluconeogenesis-from-glycerol: glycerol-3-phosphate',
        'gluconeogenesis-from-lactate: oxaloacetate',
        'gluconeogenesis-from-lactate: phosphoenolpyruvate',
        'gluconeogenesis: dihydroxyacetone-phosphate',
        'gluconeogenesis: fructose-1-6-bisphosphate',
        'gluconeogenesis: fructose-6-phosphate',
        'gluconeogenesis: glucose-6-phosphate',
        'gluconeogenesis: malate',
        'gluconeogenesis: oxaloacetate',
        'gluconeogenesis: oxaloacetate@cytosol',
        'gluconeogenesis: phosphoenolpyruvate',
      ])
      for (const ghost of family) {
        expect(map.nodes.has(ghost.key), ghost.key).toBe(true)
        // Kopiene av stasjonene på ringen står i matriks, resten i cytosol.
        const matrix = ghost.key === 'malate' || ghost.key === 'oxaloacetate'
        expect(roomOf(ghost), `${ghost.owner}: ${ghost.key}`).toBe(matrix ? 'matrix' : 'cytosol')
      }
    })

    test.each([
      ['vei, vanlig trinn', labelScale(COMPACT_LIMIT[0]), false],
      ['reaksjon', NEAR_LABEL_SCALE, true],
    ] as const)('navnene ved kopiene dekker ikke noe annet (%s)', (_, scale, near) => {
      const found: string[] = []
      const taken = others(scale, near)
      for (const ghost of family) {
        const metabolite = graph.metabolites.get(ghost.metabolite)
        if (!metabolite) continue
        const name = stationLabelBox(ghost, stationTexts(metabolite, ghost.short).name, scale)
        for (const part of [stationBox(ghost, scale), name]) {
          for (const { what, box } of taken) {
            if (boxesOverlap(part, box, 2 * scale))
              found.push(`${ghost.owner}: ${ghost.key} × ${what}`)
          }
        }
      }
      expect([...new Set(found)]).toEqual([])
    })

    test('strukturformler står ved kopiene der en omgåelse går mellom to kopier', () => {
      const drawn = stations.filter((s) => s.ghost && s.structure)
      expect(drawn.map((s) => s.key).sort()).toEqual(
        [
          copy('gluconeogenesis', 'fructose-1-6-bisphosphate'),
          copy('gluconeogenesis', 'fructose-6-phosphate'),
          copy('gluconeogenesis', 'oxaloacetate@cytosol'),
          copy('gluconeogenesis', 'phosphoenolpyruvate'),
          copy('gluconeogenesis-from-glycerol', 'glycerol-3-phosphate'),
        ]
          .map(ghostViewKey)
          .sort(),
      )
      // Kopiene i skytlene og i elektrontransportkjeden er som før: uten tegning.
      for (const s of stations.filter((candidate) => candidate.ghost)) {
        if (!FAMILY.includes(s.node.owner)) expect(s.structure, s.key).toBeNull()
      }
    })

    test('et valgt trinn uthever kopiene det går mellom, ikke stasjonene de er kopier av', () => {
      const lit = emphasisNodes(views, ['fbpase1'])
      const from = copy('gluconeogenesis', 'fructose-1-6-bisphosphate')
      const to = copy('gluconeogenesis', 'fructose-6-phosphate')
      expect([...lit].sort()).toEqual([ghostViewKey(from), ghostViewKey(to)].sort())
      expect(lit.has('fructose-6-phosphate')).toBe(false)
      // PFK-1 uthever stasjonene i glykolysen, ikke kopiene.
      const pfk = emphasisNodes(views, ['pfk1'])
      expect([...pfk].sort()).toEqual(['fructose-1-6-bisphosphate', 'fructose-6-phosphate'])
      // Tegningene som hører til trinnet er de ved kopiene.
      const drawings = selectionDrawings(stations, view('fbpase1'), {
        kind: 'reaction',
        id: 'fbpase1',
      })
      expect(drawings.map((s) => s.key).sort()).toEqual(
        [ghostViewKey(from), ghostViewKey(to)].sort(),
      )
      expect(
        selectionDrawings(stations, view('pfk1'), { kind: 'reaction', id: 'pfk1' }).map(
          (s) => s.key,
        ),
      ).toEqual(['fructose-6-phosphate', 'fructose-1-6-bisphosphate'])
      // En valgt metabolitt viser tegningen ved stasjonen, ikke ved en kopi.
      expect(
        selectionDrawings(stations, undefined, {
          kind: 'metabolite',
          id: 'fructose-6-phosphate',
        }).map((s) => s.key),
      ).toEqual(['fructose-6-phosphate'])
      // Fosfatgruppen som spaltes av, er uthevet.
      const emphasis = structureEmphasis(graph, ['fbpase1'])
      expect(emphasis?.tags.get('fructose-1-6-bisphosphate')).toEqual(['o1', 'phosphate-1'])
      expect(emphasis?.tags.get('fructose-6-phosphate')).toEqual(['o1'])
    })

    test('uthevingene i de nye trinnene bruker tagger som finnes, og sier hva de bygger på', () => {
      for (const id of [
        'fbpase1',
        'glucose-6-phosphatase',
        'pep-carboxykinase',
        'pep-carboxykinase-mitochondrial',
        'pfk2',
        'fbpase2',
        'glycerol-kinase',
        'alanine-aminotransferase',
      ]) {
        const change = graph.reactions.get(id)?.structureChange
        expect(change, id).toBeDefined()
        expect(change?.review.status, id).toBe('draft')
        // Enten en side i forelesningen, eller merket som tillegg.
        const note = change?.review.note ?? ''
        expect(
          (change?.review.sources.length ?? 0) > 0 || note.includes('Ikke fra forelesning'),
          id,
        ).toBe(true)
        expect(note, id).toMatch(/Ikke fra forelesning|forelesningens figur/i)
      }
      // CO₂-gruppen pyruvatkarboksylase satte på, er den PEP-karboksykinase tar av igjen.
      expect(structureEmphasis(graph, ['pep-carboxykinase'])?.tags.get('oxaloacetate')).toEqual(
        graph.reactions.get('pyruvate-carboxylase')?.structureChange?.highlight.oxaloacetate,
      )
    })

    test('tegningene ved kopiene dekker ikke spor, streker eller hverandre', () => {
      const scale = ATOM_LABEL_SCALE
      const drawn = stations.flatMap((s) => {
        if (!s.structure || !FAMILY.includes(s.node.owner)) return []
        const { box } = s.structure.placement
        const width = stationTextWidth(s.metabolite, true, s.node.short)
        return [
          {
            what: s.key,
            boxes: [
              { ...box, y: box.y - STRUCTURE.captionBand, h: box.h + STRUCTURE.captionBand },
              structureCaptionBox(s.structure.placement, width, scale),
            ],
          },
        ]
      })
      expect(drawn.length).toBeGreaterThanOrEqual(9)
      const lines = [
        ...map.edges.flatMap((e) => [
          { what: e.reaction, points: along(e.d) },
          ...e.branches.map((b) => ({ what: `${e.reaction} → ${b.node}`, points: along(b.d) })),
        ]),
        ...map.links.map((l) => ({
          what: `strek ${l.owner} ${l.reaction}`,
          points: along(`M ${l.x1} ${l.y1} L ${l.x2} ${l.y2}`),
        })),
        ...map.leads.map((l) => ({ what: `ledestrek ${l.owner}`, points: l.points })),
        ...map.ports.map((p) => ({
          what: `stubb ${p.from} → ${p.toPathway}`,
          points: along(`M ${p.x1} ${p.y1} L ${p.x2} ${p.y2}`),
        })),
      ]
      const found: string[] = []
      for (const { what, boxes } of drawn) {
        for (const line of lines) {
          if (boxes.some((box) => line.points.some((p) => insideBox(p, box, 5 * scale)))) {
            found.push(`${what} × ${line.what}`)
          }
        }
      }
      for (let i = 0; i < drawn.length; i++) {
        for (let j = i + 1; j < drawn.length; j++) {
          if (
            drawn[i].boxes.some((a) => drawn[j].boxes.some((b) => boxesOverlap(a, b, 2 * scale)))
          ) {
            found.push(`${drawn[i].what} × ${drawn[j].what}`)
          }
        }
      }
      // Og ikke tegningene ved stasjonene i andre veier.
      const elsewhere = stations.flatMap((s) =>
        s.structure && !FAMILY.includes(s.node.owner)
          ? [{ what: s.key, box: s.structure.placement.box }]
          : [],
      )
      for (const { what, boxes } of drawn) {
        for (const other of elsewhere) {
          if (boxes.some((box) => boxesOverlap(box, other.box, 2 * scale))) {
            found.push(`${what} × ${other.what}`)
          }
        }
      }
      expect(found).toEqual([])
    })
  })

  test('nivået «celle»: kortene til glukoneogenesen og reguleringen flytter ingen av de andre', () => {
    const zones = buildZoneViews(graph, map)
    const moved = (k: number) =>
      new Map(shownCards(zones, farScale(k)).map((c) => [zones[c.index].pathway.id, c.dy]))
    // 1440 × 900 og 1280 × 720 viser hele cellen i disse skalaene.
    for (const k of [0.137, 0.126]) {
      const shifts = moved(k)
      for (const id of [
        'gluconeogenesis',
        'f26bp-regulation',
        'glycolysis',
        'tca-cycle',
        'oxphos',
      ]) {
        expect(shifts.get(id), `${id} ved ${k}`).toBe(0)
      }
      expect(shifts.get('malate-aspartate-shuttle'), `skyttelen ved ${k}`).toBe(0)
    }
  })
})
