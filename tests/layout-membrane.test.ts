// Enzymer som sitter i en membran (src/derive/layout.ts, src/cell/proteins.ts) og veiene som
// bruker dem: oksidativ fosforylering, ATP-syntese, frikopling og de to skytlene.
//
// Første del bruker en liten oppdiktet vei for å teste mekanismen: tegnet på membranen,
// pilene tvers gjennom, delte trinn mellom stiplede kopier, og reglene i kontrollen.
// Andre del kjører mot den ekte layouten: hvert tegn står på membranen sin, ingenting
// ligger over cristae, ringen eller PDH-trinnet, protonpilene krysser membranen slik
// innholdet sier, og stasjonene ligger i rommet sitt.
import { describe, expect, test } from 'vitest'
import { computeFar } from '../src/derive/far'
import { cellArtFor, nearestOn, projectOn } from '../src/cell/build'
import { headReach } from '../src/derive/arrows'
import * as G from '../src/cell/geom'
import { PROTEIN_GLYPHS } from '../src/cell/proteins'
import {
  arcFrame,
  type Box,
  boxesOverlap,
  computeLayout,
  crossings,
  flowLabelPlacement,
  isStraight,
  LINK_BADGE_AT,
  linkBadgePoint,
  type MapLayout,
  pathAnchor,
  pathLength,
  type PlacedEdge,
} from '../src/derive/layout'
import { wrapEnzymeName, enzymeText } from '../src/map/labels'
import { NEAR_LABEL_SCALE } from '../src/map/lod'
import {
  arcParticipants,
  buildEdgeViews,
  buildLeadViews,
  buildLinkViews,
  FAINT_RETURN_FACTOR,
  proteinBoxes,
  quizStations,
  targetOf,
} from '../src/map/view'
import {
  enzymeReactionIndex,
  pathwaySteps,
  reactionsOfEnzyme,
  substratesOf,
  productsOf,
} from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { errorsOf, formatProblem } from '../src/model/problem'
import { MembraneProteinKind, ProteinGlyph } from '../src/model/schema'

/* ---------- oppdiktet innhold ---------- */

const BASE: RawFiles = {
  'content/compartments.yaml': `
- { id: outside, name: { nb: utsiden, en: outside }, kind: space }
- { id: inside, name: { nb: innsiden, en: inside }, kind: space }
- id: wall
  name: { nb: veggen, en: wall }
  kind: membrane
  separates: [outside, inside]
`,
  'content/metabolites.yaml': `
- { id: a, name: { nb: a, en: a, abbr: A }, kind: main }
- { id: b, name: { nb: b, en: b }, kind: main }
- { id: c, name: { nb: c, en: c }, kind: main }
- { id: ion, name: { nb: ion, en: ion }, kind: ion }
- { id: helper, name: { nb: hjelper, en: helper }, kind: currency }
- id: carrier-empty
  name: { nb: tom bærer, en: empty carrier }
  kind: electron-carrier
  pairedWith: carrier-full
- id: carrier-full
  name: { nb: full bærer, en: full carrier }
  kind: electron-carrier
  pairedWith: carrier-empty
`,
  'content/enzymes.yaml': `
- { id: pump-enzyme, name: { nb: pumpe, en: pump }, kind: enzyme, review: { status: draft } }
- { id: bc-enzyme, name: { nb: bc-ase, en: bc-ase }, kind: enzyme, review: { status: draft } }
`,
  'content/reactions.yaml': `
- id: pump
  name: { nb: a til full bærer, en: a to full carrier }
  enzyme: pump-enzyme
  compartment: wall
  participants:
    - { m: a, side: in, role: main, at: inside }
    - { m: carrier-empty, side: in, role: co, at: wall }
    - { m: ion, side: in, role: co, n: 5, at: inside }
    - { m: helper, side: in, role: co, at: wall }
    - { m: carrier-full, side: out, role: main, at: wall }
    - { m: ion, side: out, role: co, n: 4, at: outside }
    - { m: helper, side: out, role: co, at: wall }
  reversible: false
  drivenBy:
    - { m: c, from: outside, to: inside }
  core: { oneLiner: Pumper ioner. }
  review: { status: draft }
- id: bc
  name: { nb: b til c, en: b to c }
  enzyme: bc-enzyme
  compartment: inside
  participants:
    - { m: b, side: in, role: main }
    - { m: c, side: out, role: main }
  reversible: true
  core: { oneLiner: Et trinn i rommet. }
  review: { status: draft }
`,
  'content/pathways.yaml': `
- id: chain
  name: { nb: kjeden, en: chain }
  status: active
  topology: branched
  compartments: [inside, wall, outside]
  steps:
    - { reaction: pump }
    - { reaction: bc }
  net: { a: -1, b: -1, c: 1, carrier-full: 1, carrier-empty: -1, ion: -1 }
  review: { status: draft }
- id: home
  name: { nb: hjemme, en: home }
  status: active
  compartments: [inside]
  steps:
    - { reaction: bc }
  net: { b: -1, c: 1 }
  review: { status: draft }
`,
  'layout/world.yaml': `
size: [2000, 2000]
compartments:
  outside: { rect: [0, 0, 2000, 1000] }
  inside: { rect: [0, 1000, 2000, 1000] }
  wall: { rect: [0, 1000, 2000, 1000] }
zones:
  - { pathway: chain, rect: [0, 0, 2000, 2000] }
  - { pathway: home, rect: [1200, 1200, 600, 600], within: chain }
`,
  'layout/home.yaml': `
pathway: home
origin: [1400, 1400]
template: { kind: linear, angle: 0, spacing: 300 }
chain: [b, c]
`,
}

const CHAIN = `
pathway: chain
origin: [400, 1000]
template: { kind: free }
nodes:
  a@inside: { at: [0, 300], short: true }
  carrier-full@wall: { at: [400, 0] }
ghosts:
  - { node: b, at: [0, 600] }
  - { node: c, at: [300, 600], short: true }
shared: [bc]
edges:
  pump:
    via: [[0, 0]]
    corner: 0
    arcAt: 0.2
    protein: { glyph: complex-i, at: [60, 0], mark: I, badge: false, label: S }
`

function build(extra: RawFiles = {}) {
  const result = buildFromFiles({ ...BASE, 'layout/chain.yaml': CHAIN, ...extra })
  return { ...result, map: computeLayout(result.graph) }
}

function edgeOf(map: MapLayout, reaction: string): PlacedEdge {
  const edge = map.edges.find((e) => e.reaction === reaction)
  if (!edge) throw new Error(`kanten «${reaction}» er ikke tegnet`)
  return edge
}

describe('et enzym i en membran', () => {
  const { graph, problems, map } = build()
  const pump = edgeOf(map, 'pump')
  const protein = pump.protein
  if (!protein) throw new Error('pumpen har ikke noe tegn')

  test('innholdet er uten feil', () => {
    expect(errorsOf(problems).map(formatProblem)).toEqual([])
  })

  test('tegnet står der layouten sier, med utsiden opp når membranen ikke er tegnet', () => {
    // Uten celletegning (layout/cell.yaml) finnes ingen tegnet membran å feste tegnet til.
    expect([protein.x, protein.y]).toEqual([460, 1000])
    expect(protein.out).toEqual({ x: 0, y: -1 })
    expect(protein.membrane).toBe('wall')
    expect(protein.transform).toBe('matrix(1.0000 0.0000 0.0000 -1.0000 460 1000)')
    const [x1, y1, x2, y2] = PROTEIN_GLYPHS['complex-i'].box
    // Lokal y peker ut (opp), så boksen er speilvendt i høyden.
    expect(protein.box).toEqual({ x: 460 + x1, y: 1000 - y2, w: x2 - x1, h: y2 - y1 })
    expect(protein.parts).toHaveLength(PROTEIN_GLYPHS['complex-i'].parts.length)
    for (const part of protein.parts) {
      expect(part.x).toBeGreaterThanOrEqual(protein.box.x)
      expect(part.y + part.h).toBeLessThanOrEqual(protein.box.y + protein.box.h)
    }
  })

  test('merket står i tegnet, og tegnet står i stedet for trinnummeret', () => {
    expect(protein.mark?.text).toBe('I')
    expect(protein.badge).toBe(false)
    const view = buildEdgeViews(graph, map).find((v) => v.reaction.id === 'pump')
    expect(view?.showBadge).toBe(false)
    expect(view?.protein?.shapes).toBe(PROTEIN_GLYPHS['complex-i'].shapes)
    expect(view?.complex).toBeNull()
  })

  test('sporet går gjennom tegnet, og trinnet er forankret der sporet er nærmest', () => {
    // corner: 0 gir et skarpt knekk (ingen kurve), som ligger skjult inne i tegnet.
    expect(pump.d).toBe('M 400 1300 L 400 1000 L 800 1000')
    expect(pump.mid.y).toBe(1000)
    expect(pump.mid.x).toBeGreaterThanOrEqual(400)
    expect(Math.abs(pump.mid.x - protein.x)).toBeLessThanOrEqual(3)
  })

  test('et sidestoff som brukes på én side og dannes på den andre, krysser membranen', () => {
    const step = pathwaySteps(graph, 'chain')[0]
    expect(crossings(step.reaction, step.coSubstrates, step.coProducts)).toEqual([
      { metabolite: 'ion', nIn: 5, nOut: 4, from: 'inside', to: 'outside' },
      // drivenBy: det som strømmer gjennom enzymet uten å stå i ligningen, uten antall.
      { metabolite: 'c', nIn: null, nOut: null, from: 'outside', to: 'inside' },
    ])
    expect(protein.flows.map((f) => f.metabolite)).toEqual(['ion', 'c'])
    const [ion, driven] = protein.flows
    // Fra innsiden (under membranen, y nedover) til utsiden (over).
    expect(ion.tail.y).toBeGreaterThan(protein.y)
    expect(ion.head.y).toBeLessThan(protein.y)
    expect(ion.angle).toBe(-90)
    expect(driven.tail.y).toBeLessThan(protein.y)
    expect(driven.head.y).toBeGreaterThan(protein.y)
    // Den første går i tegnets egen bane, den neste ved siden av.
    const lane = PROTEIN_GLYPHS['complex-i'].lanes[0]
    expect(ion.tail.x).toBe(protein.x + lane.x)
    expect(driven.tail.x).toBe(protein.x + lane.x + 24)
  })

  test('tekstene ved pilen: antall i hver ende når de er ulike, ellers én', () => {
    const view = buildEdgeViews(graph, map).find((v) => v.reaction.id === 'pump')
    const flows = view?.protein?.flows ?? []
    expect(flows.map((f) => [f.tailText, f.headText])).toEqual([
      ['5 ion', '4 ion'],
      ['c', ''],
    ])
    expect(flows[0].label).toBe('5 ion fra innsiden, 4 ion til utsiden')
    expect(flows[1].label).toBe('c fra utsiden til innsiden')
    // Teksten står i forlengelsen av pilen: over hodet på en pil som peker opp.
    expect(flowLabelPlacement(flows[0].flow, 'head').dy).toBeLessThan(0)
    expect(flowLabelPlacement(flows[0].flow, 'tail').dy).toBeGreaterThan(0)
    expect(flowLabelPlacement(flows[0].flow, 'head').anchor).toBe('middle')
  })

  test('ved kofaktorbuen står bare det som ikke fraktes gjennom og ikke er bærerens andre form', () => {
    const step = pathwaySteps(graph, 'chain')[0]
    // Uten tegn i membranen: alt står ved buen, men en bærer som står uendret på begge
    // sider (hjelperen), står én gang.
    const plain = arcParticipants(graph, step, false)
    expect(plain.used.map((p) => p.m)).toEqual(['carrier-empty', 'ion', 'helper'])
    expect(plain.made.map((p) => p.m)).toEqual(['ion'])
    // Med tegn: ionet er en pil gjennom tegnet, og den tomme bæreren er den andre formen
    // av hovedproduktet (stasjonen står for begge).
    const drawn = arcParticipants(graph, step, true)
    expect(drawn.used.map((p) => p.m)).toEqual(['helper'])
    expect(drawn.made).toEqual([])
    const view = buildEdgeViews(graph, map).find((v) => v.reaction.id === 'pump')
    expect([view?.inText, view?.outText]).toEqual(['hjelper', ''])
  })

  test('arcAt flytter kofaktorbuen bort fra tegnet, og navnet står ved tegnet', () => {
    expect(pump.arcAt).toMatchObject({ x: 400, y: 1160 })
    expect(arcFrame(pump).mid).toBe(pump.arcAt)
    const view = buildEdgeViews(graph, map).find((v) => v.reaction.id === 'pump')
    expect(view?.arcAnchor).toBe(pump.arcAt)
    // label: S = midt under tegnet.
    expect(view?.blockAt).toEqual({
      x: protein.box.x + protein.box.w / 2,
      y: protein.box.y + protein.box.h,
    })
    expect(protein.labelNormal).toEqual({ x: 0, y: 1 })
  })

  test('flip speilvender tegnet langs membranen', () => {
    const flipped = build({
      'layout/chain.yaml': CHAIN.replace('label: S }', 'label: S, flip: true }'),
    })
    const other = edgeOf(flipped.map, 'pump').protein
    const lane = PROTEIN_GLYPHS['complex-i'].lanes[0]
    expect(other?.flows[0].tail.x).toBe(460 - lane.x)
    expect(other?.transform).toBe('matrix(-1.0000 0.0000 0.0000 -1.0000 460 1000)')
  })

  test('short: forkortelsen står ved stasjonen i stedet for navnet', () => {
    expect(map.nodes.get('a@inside')?.short).toBe(true)
    expect(map.nodes.get('carrier-full@wall')?.short).toBe(false)
    expect(map.ghosts.map((g) => [g.key, g.short])).toEqual([
      ['b', false],
      ['c', true],
    ])
  })
})

describe('et trinn veien deler med en annen vei', () => {
  const { graph, map } = build()

  test('trinnet tegnes av den andre veien, og kopiene får en prikket strek mellom seg', () => {
    // «chain» står først i innholdet og ville ellers tegnet trinnet mellom kopiene sine.
    const bc = edgeOf(map, 'bc')
    expect(bc.pathway).toBe('home')
    expect([bc.from, bc.to]).toEqual(['b', 'c'])
    expect(bc.start).toMatchObject({ x: 1400, y: 1400 })
    expect(map.links).toEqual([
      {
        badge: true,
        reaction: 'bc',
        owner: 'chain',
        number: 2,
        x1: 400,
        y1: 1600,
        x2: 700,
        y2: 1600,
      },
    ])
    const [link] = buildLinkViews(graph, map)
    expect(link.angle).toBe(0)
    expect(link.label).toBe('Trinn 2 i kjeden: b til c. Tegnet i hjemme.')
  })

  test('en kant som ender i en kopi, regner ikke kopien som en av stasjonene sine', () => {
    const own = build({
      'layout/chain.yaml': CHAIN.replace('shared: [bc]\n', ''),
      'layout/home.yaml': 'pathway: home\norigin: [0, 0]\ntemplate: { kind: free }\nshared: [bc]\n',
      'layout/elsewhere.yaml': '',
    })
    // Nå tegner «chain» trinnet selv, mellom kopiene sine. Stasjonene b og c finnes ikke
    // (ingen plasserer dem), så kontrollen melder kopiene. Geometrien er likevel den samme.
    const bc = own.map.edges.find((e) => e.reaction === 'bc')
    expect(bc?.pathway).toBe('chain')
    expect(bc?.nodes).toEqual([])
    expect(bc?.box).toEqual({ x: 400, y: 1600, w: 300, h: 0 })
  })

  test('noden i riktig kompartment går foran en kopi med bare stoffets navn', () => {
    // En kopi av «a» (uten kompartment i nøkkelen) skal ikke ta over for «a@inside».
    const { map: withCopy } = build({
      'layout/chain.yaml': CHAIN.replace(
        'ghosts:\n',
        'ghosts:\n  - { node: a@inside, at: [900, 900] }\n',
      ).replace('a@inside: { at: [0, 300], short: true }', 'a@inside: { at: [0, 300] }'),
    })
    // Kopien har samme nøkkel og går foran noden (veiens egen kopi først) ...
    expect(edgeOf(withCopy, 'pump').start).toMatchObject({ x: 1300, y: 1900 })
    // ... mens den plasserte noden «carrier-full@wall» brukes der det ikke finnes en kopi.
    expect(edgeOf(withCopy, 'pump').end).toMatchObject({ x: 800, y: 1000 })
  })
})

describe('en ledestrek til stasjonen der et produkt går videre', () => {
  const LEADS = `leads:
  - { from: bc, to: carrier-full@wall, label: true, labelAt: 0.5 }
  - { from: c, to: carrier-full@wall, via: [[300, 300]], corner: 0 }
  - { from: [100, 100], to: carrier-full@wall }
`
  const { graph, map, problems } = build({ 'layout/chain.yaml': CHAIN + LEADS })

  test('starter ved trinnummeret på et delt trinn, i en stiplet kopi eller i et punkt', () => {
    expect(errorsOf(problems).map(formatProblem)).toEqual([])
    expect(map.leads.map((l) => [l.owner, l.to, l.metabolite])).toEqual([
      ['chain', 'carrier-full@wall', 'carrier-full'],
      ['chain', 'carrier-full@wall', 'carrier-full'],
      ['chain', 'carrier-full@wall', 'carrier-full'],
    ])
    const [fromStep, fromCopy, fromPoint] = map.leads
    // Trinnummeret står en knapp tredel inn på streken mellom kopiene (b i 400, c i 700).
    const badge = linkBadgePoint(map.links[0])
    expect(badge).toEqual({ x: 400 + 300 * LINK_BADGE_AT, y: 1600 })
    expect(buildLinkViews(graph, map)[0]).toMatchObject({ number: 2, mid: badge })
    expect(fromStep.points[0]).toEqual(badge)
    expect(fromCopy.points[0]).toEqual({ x: 700, y: 1600 })
    expect(fromPoint.points[0]).toEqual({ x: 500, y: 1100 })
    // Alle ender i stasjonen, og banen er skrevet derfra og bakover (prikkene telles fra den).
    for (const lead of map.leads) {
      expect(lead.end).toMatchObject({ x: 800, y: 1000 })
      expect(lead.points[lead.points.length - 1]).toEqual({ x: 800, y: 1000 })
      expect(lead.d.startsWith('M 800 1000')).toBe(true)
    }
    // Knekkpunktet (lokalt 300, 300) ligger på streken fra kopien.
    expect(fromCopy.d).toContain('L 700 1300')
    expect(isStraight(fromPoint.d)).toBe(true)
  })

  test('navnet står på streken bare der layouten ber om det', () => {
    const [named, plain] = buildLeadViews(graph, map)
    expect(named.text).toBe('full bærer')
    expect(named.lead.labelAt).not.toBeNull()
    expect(plain.text).toBe('')
    expect(plain.lead.labelAt).toBeNull()
  })

  test('kontrollen: starten og stasjonen finnes, og stoffet dannes i veien', () => {
    const codes = (leads: string) =>
      errorsOf(build({ 'layout/chain.yaml': CHAIN + leads }).problems).map(
        (p) => `${p.code} ${p.path}`,
      )
    expect(codes('leads:\n  - { from: nope, to: carrier-full@wall }\n')).toEqual([
      'layout-lead leads[0]',
    ])
    expect(codes('leads:\n  - { from: c, to: nowhere }\n')).toEqual(['layout-lead leads[0]'])
    // a brukes i veien, men dannes ikke der: en ledestrek viser hvor et produkt går videre.
    expect(codes('leads:\n  - { from: c, to: a@inside }\n')).toEqual(['layout-lead leads[0]'])
  })
})

describe('kontrollen av de nye feltene', () => {
  const codes = (extra: RawFiles) =>
    errorsOf(build(extra).problems).map((p) => `${p.code} ${p.entity} ${p.path}`)

  test('drivenBy: kjente id-er, to ulike rom, og ikke noe som alt står i ligningen', () => {
    const reactions = BASE['content/reactions.yaml']
    expect(
      codes({
        'content/reactions.yaml': reactions.replace(
          '{ m: c, from: outside, to: inside }',
          '{ m: c, from: outside, to: outside }',
        ),
      }),
    ).toEqual(['driven-by reaction:pump drivenBy[0]'])
    expect(
      codes({
        'content/reactions.yaml': reactions.replace(
          '{ m: c, from: outside, to: inside }',
          '{ m: ion, from: outside, to: inside }',
        ),
      }),
    ).toEqual(['driven-by reaction:pump drivenBy[0]'])
    expect(
      codes({
        'content/reactions.yaml': reactions.replace(
          '{ m: c, from: outside, to: inside }',
          '{ m: nothing, from: outside, to: nowhere }',
        ),
      }),
    ).toEqual([
      'unknown-reference reaction:pump drivenBy[0].m',
      'unknown-reference reaction:pump drivenBy[0].to',
    ])
  })

  test('protein bare for enzymer som sitter i en membran, og arcAt bare sammen med protein', () => {
    expect(
      codes({
        'layout/home.yaml':
          BASE['layout/home.yaml'] + 'edges:\n  bc: { protein: { glyph: carrier, at: [0, 0] } }\n',
      }),
    ).toEqual(['layout-protein layout:home edges.bc.protein'])
    expect(
      codes({ 'layout/home.yaml': BASE['layout/home.yaml'] + 'edges:\n  bc: { arcAt: 0.2 }\n' }),
    ).toEqual(['layout-protein layout:home edges.bc.arcAt'])
    // Et trinn uten enzym har ikke noe annet enn buen ved trinnummeret, og kan flytte den.
    const free = build({
      'content/reactions.yaml': BASE['content/reactions.yaml'].replace(
        'enzyme: bc-enzyme',
        'enzyme: null',
      ),
      'layout/home.yaml': BASE['layout/home.yaml'] + 'edges:\n  bc: { arcAt: 0.2 }\n',
    })
    expect(errorsOf(free.problems).map((p) => p.code)).not.toContain('layout-protein')
    const bc = edgeOf(free.map, 'bc')
    expect(bc.arcAt).toMatchObject({ x: 1400 + 0.2 * 300, y: 1400 })
    expect(arcFrame(bc).mid).toEqual(bc.arcAt)
  })

  test('shared: et trinn i veien som en annen tegnet vei tegner, og ikke også under edges', () => {
    expect(codes({ 'layout/chain.yaml': CHAIN.replace('shared: [bc]', 'shared: [pump]') })).toEqual(
      expect.arrayContaining(['layout-shared layout:chain shared[0]']),
    )
    expect(
      codes({ 'layout/chain.yaml': CHAIN.replace('shared: [bc]', 'shared: [finnes-ikke]') }),
    ).toEqual(['layout-shared layout:chain shared[0]'])
    // Begge veiene overlater trinnet til den andre: da tegner ingen det.
    expect(codes({ 'layout/home.yaml': BASE['layout/home.yaml'] + 'shared: [bc]\n' })).toEqual(
      expect.arrayContaining([
        'layout-shared layout:chain shared[0]',
        'layout-shared layout:home shared[0]',
      ]),
    )
  })

  test('within: delområdet ligger helt inne i området til veien det er en del av', () => {
    const world = BASE['layout/world.yaml']
    expect(
      codes({
        'layout/world.yaml': world.replace('[1200, 1200, 600, 600]', '[1200, 1200, 900, 600]'),
      }),
    ).toEqual(['zone-within world:world zones[1].within'])
    expect(
      codes({ 'layout/world.yaml': world.replace('within: chain', 'within: nowhere') }),
    ).toEqual(['zone-within world:world zones[1].within'])
    const { graph, map } = build()
    // Delområdet har ikke egen linje og eget navn i nivået «celle»: den større veien står for det.
    expect(map.zones.map((z) => [z.pathway, z.within])).toEqual([
      ['chain', undefined],
      ['home', 'chain'],
    ])
    expect(computeFar(graph, map).routes.map((r) => [r.pathway, r.members])).toEqual([
      ['chain', ['chain', 'home']],
    ])
  })
})

describe('lange enzymnavn uten forkortelse brytes', () => {
  test('ved mellomrom og etter bindestrek, og et tall blir ikke stående alene', () => {
    expect(wrapEnzymeName('aldolase')).toEqual(['aldolase'])
    expect(wrapEnzymeName('fosfoglyseratmutase')).toEqual(['fosfoglyseratmutase'])
    expect(wrapEnzymeName('cytosolisk glyserol-3-fosfat-dehydrogenase')).toEqual([
      'cytosolisk',
      'glyserol-3-fosfat-',
      'dehydrogenase',
    ])
    expect(wrapEnzymeName('malat-α-ketoglutarat-transportøren')).toEqual([
      'malat-α-ketoglutarat-',
      'transportøren',
    ])
    expect(wrapEnzymeName('cytosolisk malatdehydrogenase')).toEqual([
      'cytosolisk',
      'malatdehydrogenase',
    ])
  })

  test('et navn med forkortelse står som før: forkortelsen øverst, hele navnet under', () => {
    const { graph } = loadGraph()
    const gapdh = graph.enzymes.get('gapdh-enzyme')
    if (!gapdh) throw new Error('GAPDH mangler')
    expect(enzymeText(gapdh)).toEqual({ lines: [gapdh.name.abbr, gapdh.name.nb], name: 1 })
    // Ingen av enzymene som var tegnet før, har et navn som er langt nok til å brytes.
    const before = [
      'glycolysis',
      'anaerobic-glycolysis',
      'pyruvate-oxidation',
      'tca-cycle',
      'anaplerosis',
    ]
    for (const id of before) {
      for (const step of pathwaySteps(graph, id)) {
        if (step.enzyme) expect(enzymeText(step.enzyme).name, step.enzyme.id).toBe(1)
      }
    }
  })
})

/* ---------- det ekte kartet ---------- */

describe('oksidativ fosforylering og skytlene på det ekte kartet', () => {
  const { graph, problems } = loadGraph()
  const map = computeLayout(graph)
  const views = buildEdgeViews(graph, map)
  const cell = graph.layout.cell
  const world = graph.layout.world
  const art = cellArtFor(graph)?.art
  if (!cell || !world || !art) throw new Error('celletegningen mangler')
  const T = cell.membrane.thickness

  const PATHWAYS = [
    'oxphos',
    'oxphos-succinate',
    'atp-synthesis',
    'uncoupling',
    'glycerol-3-phosphate-shuttle',
    'malate-aspartate-shuttle',
  ]
  const own = map.edges.filter((e) => PATHWAYS.includes(e.pathway))
  const proteins = own.flatMap((e) => (e.protein ? [{ edge: e, protein: e.protein }] : []))
  const edge = (id: string) => {
    const found = map.edges.find((e) => e.reaction === id)
    if (!found) throw new Error(`${id} er ikke tegnet`)
    return found
  }
  const proteinOf = (id: string) => {
    const found = edge(id).protein
    if (!found) throw new Error(`${id} har ikke noe tegn i membranen`)
    return found
  }

  const outer = art.groups['mito-outer'].find((m) => !m.mini)
  const inner = art.groups['mito-inner'].find((m) => !m.mini)
  if (!outer || !inner) throw new Error('det store mitokondriet mangler')
  /** Rommet et punkt ligger i, etter den tegnede cellen. */
  const roomOf = (p: G.Point): string => {
    if (!G.inside(p, art.groups.plasma[0].pts)) return 'extracellular'
    if (G.inside(p, inner.pts)) return 'matrix'
    if (G.inside(p, outer.pts)) return 'ims'
    return 'cytosol'
  }
  const onMembrane = (group: 'mito-inner' | 'mito-outer', p: G.Point): number => {
    const hit = projectOn(art, group, p)
    return hit ? Math.hypot(hit.p[0] - p[0], hit.p[1] - p[1]) : Infinity
  }

  test('innholdet og layouten er uten feil, og alle seks veiene er tegnet', () => {
    expect(problems.map(formatProblem)).toEqual([])
    expect(map.skipped).toEqual([])
    for (const id of PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
      for (const step of pathwaySteps(graph, id)) {
        // Hvert trinn er tegnet nøyaktig én gang, i denne veien eller i den det er delt med.
        expect(
          map.edges.filter((e) => e.reaction === step.reaction.id),
          step.reaction.id,
        ).toHaveLength(1)
      }
    }
  })

  test('plassholderne for kompleksene og GLUT er borte fra celletegningen', () => {
    // GLUT tegnes av glukoseopptaket (layout/membrane-transport.yaml).
    expect(cell.proteins.filter((p) => p.placeholder).map((p) => p.kind)).toEqual([])
    // Formen for plassholderen er fjernet fra skjemaet, så den kan ikke komme tilbake.
    expect(MembraneProteinKind.options).not.toContain('glut' as never)
    expect(art.proteins.filter((p) => p.membrane === 'mito-inner').map((p) => p.kind)).toEqual([
      'carrier',
      'carrier',
    ])
    expect(art.labels.map((l) => l.text)).not.toContain('ATP-syntase')
    // Formene veiene tegner med, er de som står i skjemaet.
    expect(Object.keys(PROTEIN_GLYPHS).sort()).toEqual([...ProteinGlyph.options].sort())
  })

  test('hvert enzym som sitter i den indre membranen, er tegnet i den', () => {
    const inMembrane = own.filter((e) => {
      const reaction = graph.reactions.get(e.reaction)
      return reaction?.compartment === 'imm' && reaction.enzyme !== null
    })
    expect(inMembrane.map((e) => e.reaction).sort()).toEqual(
      proteins.map((p) => p.edge.reaction).sort(),
    )
    expect(proteins.map((p) => [p.edge.reaction, p.protein.glyph]).sort()).toEqual([
      ['adp-atp-translocase', 'carrier'],
      ['atp-synthase', 'atp-synthase'],
      ['complex-i', 'complex-i'],
      ['complex-ii', 'complex-ii'],
      ['complex-iii', 'complex-iii'],
      ['complex-iv', 'complex-iv'],
      ['glutamate-aspartate-antiporter', 'carrier'],
      ['glycerol-3-phosphate-dehydrogenase-mitochondrial', 'peripheral'],
      ['malate-alpha-ketoglutarate-antiporter', 'carrier'],
      ['phosphate-translocase', 'carrier'],
      ['ucp1', 'channel'],
    ])
    // 2,4-dinitrofenol er ikke et protein: sporet går rett gjennom lipidlaget.
    expect(edge('dnp-uncoupling').protein).toBeUndefined()
    expect(graph.reactions.get('dnp-uncoupling')?.enzyme).toBeNull()
  })

  test('hvert tegn står på senterlinjen til den indre membranen, med utsiden mot intermembranrommet', () => {
    for (const { edge: e, protein } of proteins) {
      expect(protein.membrane, e.reaction).toBe('imm')
      expect(onMembrane('mito-inner', [protein.x, protein.y]), e.reaction).toBeLessThan(0.5)
      // Utsiden peker bort fra matriks: et stykke ut langs den er vi i intermembranrommet,
      // og like langt inn er vi i matriks.
      const reach = T / 2 + 6
      const out: G.Point = [protein.x + protein.out.x * reach, protein.y + protein.out.y * reach]
      const into: G.Point = [protein.x - protein.out.x * reach, protein.y - protein.out.y * reach]
      expect(roomOf(out), e.reaction).toBe('ims')
      expect(roomOf(into), e.reaction).toBe('matrix')
      // Tegnet er lagt etter membranen, eller etter sporet der det går tvers gjennom
      // (aldri mer enn 37° fra membranens normal).
      const hit = nearestOn(art, 'mito-inner', [protein.x, protein.y])
      if (!hit) throw new Error('fant ikke membranen')
      expect(protein.out.x * hit.n[0] + protein.out.y * hit.n[1], e.reaction).toBeGreaterThan(0.79)
    }
  })

  test('kjeden og ATP-syntesen står på den rette strekningen øverst, i riktig rekkefølge', () => {
    const order = [
      'complex-i',
      'complex-ii',
      'complex-iii',
      'complex-iv',
      'phosphate-translocase',
      'atp-synthase',
      'adp-atp-translocase',
      'ucp1',
    ]
    const xs = order.map((id) => proteinOf(id).x)
    expect([...xs].sort((a, b) => a - b)).toEqual(xs)
    for (const id of order) {
      const protein = proteinOf(id)
      // layout/cell.yaml: indre membran er rett på y = 2220 fra x 3560 til 5840.
      expect(protein.y, id).toBeCloseTo(2220, 3)
      expect(protein.out, id).toEqual({ x: 0, y: -1 })
      // Hele tegnet står på den rette strekningen.
      expect(protein.box.x, id).toBeGreaterThan(3560)
      expect(protein.box.x + protein.box.w, id).toBeLessThan(5840)
    }
    // De to bevegelige bærerne: koenzym Q i membranen mellom kompleks II og III, cytokrom c
    // på siden mot intermembranrommet mellom kompleks III og IV.
    const q = map.nodes.get('ubiquinol@imm')
    const cytc = map.nodes.get('cytochrome-c-reduced@ims')
    if (!q || !cytc) throw new Error('bærerne mangler')
    expect(q.y).toBe(2220)
    expect(q.x).toBeGreaterThan(proteinOf('complex-ii').x)
    expect(q.x).toBeLessThan(proteinOf('complex-iii').x)
    expect(cytc.y).toBeLessThan(2220 - T / 2)
    expect(2220 - cytc.y).toBeLessThanOrEqual(60)
    expect(cytc.x).toBeGreaterThan(proteinOf('complex-iii').x)
    expect(cytc.x).toBeLessThan(proteinOf('complex-iv').x)
  })

  test('elektronene går NADH → I → Q → III → cytokrom c → IV → vann, og suksinat → II → Q', () => {
    expect([edge('complex-i').from, edge('complex-i').to]).toEqual(['nadh@matrix', 'ubiquinol@imm'])
    expect([edge('complex-iii').from, edge('complex-iii').to]).toEqual([
      'ubiquinol@imm',
      'cytochrome-c-reduced@ims',
    ])
    expect([edge('complex-iv').from, edge('complex-iv').to]).toEqual([
      'cytochrome-c-reduced@ims',
      'water@matrix',
    ])
    // Oksygen løper inn på sporet til vann under kompleks IV.
    expect(edge('complex-iv').branches.map((b) => [b.node, b.role])).toEqual([
      ['oxygen@matrix', 'substrate'],
    ])
    // Kompleks II: sporet går mellom kopiene av suksinat og fumarat, og grenen til koenzym Q
    // er veien elektronene går.
    const two = edge('complex-ii')
    expect([two.from, two.to]).toEqual(['succinate', 'fumarate'])
    expect(two.branches.map((b) => [b.node, b.role])).toEqual([['ubiquinol@imm', 'product']])
    expect(two.nodes).toEqual(['ubiquinol@imm'])
    // Hvert spor går gjennom tegnet sitt: punktet på sporet nærmest tegnet ligger i boksen.
    for (const { edge: e, protein } of proteins) {
      const { x, y, w, h } = protein.box
      const pad = 2
      expect(
        e.mid.x >= x - pad &&
          e.mid.x <= x + w + pad &&
          e.mid.y >= y - pad &&
          e.mid.y <= y + h + pad,
        e.reaction,
      ).toBe(true)
    }
  })

  test('kompleks II: retningen suksinat → fumarat er umiskjennelig', () => {
    // Trinnet er reversibelt og har et hode i hver ende. Hodet tilbake mot suksinat er
    // lite og blekt (returnHead: faint), så ingen leser det som at komplekset lager både
    // suksinat og fumarat. Hodene i veiens retning (fumarat og koenzym Q) er som ellers.
    const two = edge('complex-ii')
    expect(two.faintReturn).toBe(true)
    expect(graph.reactions.get('complex-ii')?.reversible).toBe(true)
    const view = views.find((v) => v.reaction.id === 'complex-ii')
    if (!view) throw new Error('kompleks II er ikke tegnet')
    const at = (key: 'start' | 'end') =>
      view.heads.filter((h) => h.x === two[key].x && h.y === two[key].y)
    const [back] = at('start')
    const [onward] = at('end')
    expect([back.kind, back.faint, back.factor]).toEqual(['return', true, FAINT_RETURN_FACTOR])
    expect([onward.kind, onward.faint ?? false, onward.factor]).toEqual(['forward', false, 1])
    expect(FAINT_RETURN_FACTOR).toBeLessThan(0.8)
    // Skaftet kuttes etter det mindre hodet, så det ikke blir et hull mellom skaft og hode.
    expect(view.shafts[0].start.h).toBeCloseTo(headReach('return', FAINT_RETURN_FACTOR))
    // Ingen andre trinn på kartet har et blekt hode. (Argininosuksinatlyase, som figurene
    // tegner énveis, har det heller ikke: at forelesningen tegner et reversibelt trinn
    // énveis, står i panelet, som for de andre trinnene med reversibleInLecture: false.)
    expect(map.edges.filter((e) => e.faintReturn).map((e) => e.reaction)).toEqual(['complex-ii'])
    // Velges en vei der trinnet ikke har noen nettoretning, er de to hodene like, som ellers.
    const still = buildEdgeViews(
      graph,
      map,
      new Map([['complex-ii', { flow: 'none', dimmed: false }]]),
    ).find((v) => v.reaction.id === 'complex-ii')
    expect(still?.heads.some((h) => h.faint)).toBe(false)
  })

  test('ledestreken fra glyserol-3-fosfat-skyttelen kommer ned til koenzym Q rett ovenfra', () => {
    // Fra vest kommer hodet fra kompleks I, og fra sørvest grenen fra kompleks II. Ovenfra
    // står ledestreken alene, så de tre ikke hoper seg opp i samme hjørne av stasjonen.
    const q = map.nodes.get('ubiquinol@imm')
    const lead = map.leads.find((l) => l.owner === 'glycerol-3-phosphate-shuttle')
    if (!q || !lead) throw new Error('koenzym Q eller ledestreken mangler')
    expect([lead.end.x, lead.end.y]).toEqual([q.x, q.y])
    // Reiseretningen inn mot stasjonen er rett ned (y øker nedover).
    expect(((lead.end.angle % 360) + 360) % 360).toBeCloseTo(90, 0)
    const one = edge('complex-i')
    expect(one.end.y).toBe(q.y)
    expect(one.start.x).toBeLessThan(q.x)
  })

  test('kompleks II er samme enzym som trinn 6 på ringen: ett enzym, to reaksjoner', () => {
    const enzyme = graph.reactions.get('complex-ii')?.enzyme
    expect(enzyme).toBe('succinate-dehydrogenase-enzyme')
    expect(graph.reactions.get('succinate-dehydrogenase')?.enzyme).toBe(enzyme)
    // Velger man enzymet, er det begge kantene som lyser opp på kartet.
    expect(
      views
        .filter((v) => v.enzyme?.id === enzyme)
        .map((v) => v.reaction.id)
        .sort(),
    ).toEqual(['complex-ii', 'succinate-dehydrogenase'])
    // Kjemien er ikke tegnet en gang til: suksinat og fumarat står ved kompleks II som
    // stiplede kopier, og stasjonene på ringen er de eneste.
    const copies = map.ghosts.filter((g) => g.owner === 'oxphos-succinate').map((g) => g.key)
    expect(copies.sort()).toEqual(['fumarate', 'succinate'])
    expect([...map.nodes.values()].filter((n) => n.metabolite === 'succinate')).toHaveLength(1)
    expect(map.nodes.get('succinate')?.owner).toBe('tca-cycle')
    expect(edge('succinate-dehydrogenase').pathway).toBe('tca-cycle')
    // En lenke til enzymet åpner på trinn 6 i sitronsyresyklusen, der enzymet hører hjemme.
    const reactions = reactionsOfEnzyme(graph, 'succinate-dehydrogenase-enzyme')
    expect(reactions[enzymeReactionIndex(graph, reactions)].id).toBe('succinate-dehydrogenase')
    expect(reactions[enzymeReactionIndex(graph, reactions, 'complex-ii')].id).toBe('complex-ii')
    expect(
      targetOf(graph, map, { kind: 'enzyme', id: 'succinate-dehydrogenase-enzyme' }),
    ).toMatchObject({
      x: edge('succinate-dehydrogenase').mid.x,
      y: edge('succinate-dehydrogenase').mid.y,
    })
  })

  test('protonene flyttes slik ligningene i innholdet sier, og kompleks II flytter ingen', () => {
    // Tallene leses fra innholdet (forelesningens ligninger), ikke herfra.
    const proton = (id: string, side: 'in' | 'out', at: string) =>
      graph.reactions
        .get(id)
        ?.participants.find((p) => p.m === 'proton' && p.side === side && p.at === at)?.n
    for (const id of ['complex-i', 'complex-iii', 'complex-iv']) {
      const flows = proteinOf(id).flows
      expect(
        flows.map((f) => f.metabolite),
        id,
      ).toEqual(['proton'])
      expect([flows[0].from, flows[0].to], id).toEqual(['matrix', 'ims'])
      expect(flows[0].nIn, id).toBe(proton(id, 'in', 'matrix'))
      expect(flows[0].nOut, id).toBe(proton(id, 'out', 'ims'))
      expect(flows[0].nIn, id).toBeGreaterThan(0)
      expect(graph.reactions.get(id)?.flags, id).toContain('proton-pumping')
    }
    expect(proteinOf('complex-ii').flows).toEqual([])
    expect(graph.reactions.get('complex-ii')?.participants.some((p) => p.m === 'proton')).toBe(
      false,
    )
    // Tilbake gjennom ATP-syntasen: retningen står i innholdet (drivenBy), uten antall.
    const back = proteinOf('atp-synthase').flows
    expect(back).toHaveLength(1)
    expect(back[0]).toMatchObject({
      metabolite: 'proton',
      from: 'ims',
      to: 'matrix',
      nIn: null,
      nOut: null,
    })
    // Fosfattranslokasen tar med ett H⁺ inn, og ADP/ATP-translokasen bytter ADP inn mot ATP ut.
    expect(proteinOf('phosphate-translocase').flows).toMatchObject([
      { metabolite: 'proton', from: 'ims', to: 'matrix', nIn: 1, nOut: 1 },
    ])
    expect(proteinOf('adp-atp-translocase').flows).toMatchObject([
      { metabolite: 'adp', from: 'ims', to: 'matrix' },
    ])
    expect(proteinOf('malate-alpha-ketoglutarate-antiporter').flows).toMatchObject([
      { metabolite: 'alpha-ketoglutarate', from: 'matrix', to: 'cytosol' },
    ])
    expect(proteinOf('glutamate-aspartate-antiporter').flows).toMatchObject([
      { metabolite: 'glutamate', from: 'cytosol', to: 'matrix' },
    ])
    // Kanalen har ingen egen pil: selve sporet er H⁺ som går gjennom den.
    expect(proteinOf('ucp1').flows).toEqual([])
  })

  test('hver pil gjennom et tegn krysser membranen: halen på den ene siden, hodet på den andre', () => {
    const flows = proteins.flatMap(({ edge: e, protein }) =>
      protein.flows.map((flow) => ({ id: e.reaction, protein, flow })),
    )
    expect(flows.length).toBeGreaterThanOrEqual(8)
    for (const { id, protein, flow } of flows) {
      const side = (p: { x: number; y: number }) =>
        (p.x - protein.x) * protein.out.x + (p.y - protein.y) * protein.out.y
      // Positivt = utsiden (intermembranrommet), negativt = matriks. Begge ender står klar
      // av membranen.
      const inward = flow.to === 'matrix'
      expect(side(flow.tail) * (inward ? 1 : -1), id).toBeGreaterThan(T / 2 + 10)
      expect(side(flow.head) * (inward ? -1 : 1), id).toBeGreaterThan(T / 2 + 10)
      expect(roomOf([flow.tail.x, flow.tail.y]), id).toBe(inward ? 'ims' : 'matrix')
      expect(roomOf([flow.head.x, flow.head.y]), id).toBe(inward ? 'matrix' : 'ims')
      // Pilen går rett tvers gjennom: parallelt med tegnets akse.
      const length = Math.hypot(flow.head.x - flow.tail.x, flow.head.y - flow.tail.y)
      expect(Math.abs(side(flow.head) - side(flow.tail)), id).toBeCloseTo(length, 3)
    }
  })

  test('transport og frikopling krysser den indre membranen: endene står på hver sin side', () => {
    const across: [string, string, string][] = [
      ['phosphate-translocase', 'ims', 'matrix'],
      ['adp-atp-translocase', 'matrix', 'ims'],
      ['ucp1', 'ims', 'matrix'],
      ['dnp-uncoupling', 'ims', 'matrix'],
      ['glutamate-aspartate-antiporter', 'matrix', 'cytosol'],
      ['malate-alpha-ketoglutarate-antiporter', 'cytosol', 'matrix'],
    ]
    for (const [id, from, to] of across) {
      const e = edge(id)
      expect(roomOf([e.start.x, e.start.y]), id).toBe(from)
      expect(roomOf([e.end.x, e.end.y]), id).toBe(to)
      // Trinnet er forankret der sporet krysser den indre membranen.
      expect(onMembrane('mito-inner', [e.mid.x, e.mid.y]), id).toBeLessThan(T / 2 + 4)
    }
    // Frikoplingen går utenom ATP-syntasen: begge sporene starter i H⁺ i intermembranrommet
    // og ender i H⁺ i matriks, øst for ADP/ATP-translokasen.
    for (const id of ['ucp1', 'dnp-uncoupling']) {
      expect([edge(id).from, edge(id).to], id).toEqual(['proton@ims', 'proton@matrix'])
      expect(edge(id).mid.x, id).toBeGreaterThan(proteinOf('adp-atp-translocase').x + 100)
    }
  })

  test('stasjonene og de stiplede kopiene ligger i rommet innholdet sier', () => {
    const stations = [...map.nodes.values()].filter((n) => PATHWAYS.includes(n.owner))
    expect(stations.map((n) => n.key).sort()).toEqual([
      'adp@matrix',
      'aspartate@cytosol',
      'aspartate@matrix',
      'atp@ims',
      'atp@matrix',
      'cytochrome-c-reduced@ims',
      'glycerol-3-phosphate',
      'malate@cytosol',
      'nadh@matrix',
      'oxaloacetate@cytosol',
      'oxygen@matrix',
      'pi@ims',
      'pi@matrix',
      'proton@ims',
      'proton@matrix',
      'ubiquinol@imm',
      'water@matrix',
    ])
    for (const node of stations) {
      const wanted = node.compartment ?? 'cytosol'
      if (wanted === 'imm') {
        // Koenzym Q står i selve membranen.
        expect(onMembrane('mito-inner', [node.x, node.y]), node.key).toBeLessThan(0.5)
        continue
      }
      expect(roomOf([node.x, node.y]), node.key).toBe(wanted)
      // Ingen stasjon står oppå en membran: minst en stasjonsbredde til nærmeste.
      expect(onMembrane('mito-inner', [node.x, node.y]), node.key).toBeGreaterThan(T / 2 + 20)
      expect(onMembrane('mito-outer', [node.x, node.y]), node.key).toBeGreaterThan(T / 2 + 20)
    }
    const copies = map.ghosts.filter((g) => PATHWAYS.includes(g.owner))
    const rooms = Object.fromEntries(
      copies.map((g) => [`${g.owner}: ${g.key}`, roomOf([g.x, g.y])]),
    )
    expect(rooms).toMatchObject({
      'oxphos-succinate: succinate': 'matrix',
      'oxphos-succinate: fumarate': 'matrix',
      'malate-aspartate-shuttle: malate': 'matrix',
      'malate-aspartate-shuttle: oxaloacetate': 'matrix',
      'glycerol-3-phosphate-shuttle: dihydroxyacetone-phosphate': 'cytosol',
    })
    // Kopien av koenzym Q i glyserol-3-fosfat-skyttelen står i den indre membranen.
    const q = copies.find((g) => g.key === 'ubiquinol@imm')
    if (!q) throw new Error('kopien av koenzym Q mangler')
    expect(onMembrane('mito-inner', [q.x, q.y])).toBeLessThan(T / 2)
  })

  test('skytlene: glyserol-3-fosfat leverer til koenzym Q, og malat → oksaloacetat er trinn 8 på ringen', () => {
    // Elektronene fra glyserol-3-fosfat går rett til Q-lageret, utenom kompleks I.
    const g3p = edge('glycerol-3-phosphate-dehydrogenase-mitochondrial')
    expect(g3p.branches.map((b) => [b.node, b.role])).toEqual([['ubiquinol@imm', 'product']])
    expect(g3p.nodes).toEqual(['glycerol-3-phosphate'])
    // Trinn 3 i malat-aspartat-skyttelen tegnes bare på ringen, som trinn 8 der.
    const mdh = edge('malate-dehydrogenase')
    expect([mdh.pathway, mdh.number]).toEqual(['tca-cycle', 8])
    expect([mdh.from, mdh.to]).toEqual(['malate', 'oxaloacetate'])
    expect(mdh.ring).toBeDefined()
    expect(graph.layout.pathways.get('malate-aspartate-shuttle')?.shared).toEqual([
      'malate-dehydrogenase',
    ])
    const copy = (key: string) => {
      const found = map.ghosts.find((g) => g.owner === 'malate-aspartate-shuttle' && g.key === key)
      if (!found) throw new Error(`kopien av ${key} mangler`)
      return found
    }
    // Glukoneogenesen har sine egne delte trinn (tests/layout-gluconeogenesis.test.ts).
    const links = map.links.filter((l) => l.owner === 'malate-aspartate-shuttle')
    expect(links).toEqual([
      {
        reaction: 'malate-dehydrogenase',
        owner: 'malate-aspartate-shuttle',
        number: 3,
        x1: copy('malate').x,
        y1: copy('malate').y,
        x2: copy('oxaloacetate').x,
        y2: copy('oxaloacetate').y,
        badge: true,
      },
    ])
    expect(
      buildLinkViews(graph, map).find((l) => l.owner === 'malate-aspartate-shuttle')?.label,
    ).toContain('Tegnet i sitronsyresyklusen.')
    // Stasjonene på ringen er de eneste for malat og oksaloacetat i matriks.
    expect(map.nodes.get('malate')?.owner).toBe('tca-cycle')
    expect(map.nodes.get('oxaloacetate')?.owner).toBe('tca-cycle')
    // De seks trinnene i skyttelen i den rekkefølgen forelesningens figur har dem.
    expect(pathwaySteps(graph, 'malate-aspartate-shuttle').map((s) => s.reaction.id)).toEqual([
      'malate-dehydrogenase-cytosolic',
      'malate-alpha-ketoglutarate-antiporter',
      'malate-dehydrogenase',
      'aspartate-aminotransferase-mitochondrial',
      'glutamate-aspartate-antiporter',
      'aspartate-aminotransferase-cytosolic',
    ])
  })

  /**
   * Boksene tegnene fyller, med pilene tvers gjennom og tekstene ved dem. Bare veiene
   * her: transportørene i glukoneogenesen ligger lenger ned på vestveggen og har egne
   * tester (tests/layout-gluconeogenesis.test.ts).
   */
  const drawn = views.flatMap((v) =>
    v.protein && PATHWAYS.includes(v.edge.pathway)
      ? proteinBoxes(v.protein, NEAR_LABEL_SCALE).map((box) => ({ id: v.reaction.id, box }))
      : [],
  )
  const unionOf = (boxes: readonly Box[]): Box => {
    const x = Math.min(...boxes.map((b) => b.x))
    const y = Math.min(...boxes.map((b) => b.y))
    return {
      x,
      y,
      w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
      h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
    }
  }

  test('tegnene overlapper ikke hverandre', () => {
    const bodies = proteins.flatMap(({ edge: e, protein }) =>
      protein.parts.map((box) => ({ id: e.reaction, box })),
    )
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        if (bodies[i].id === bodies[j].id) continue
        expect(
          boxesOverlap(bodies[i].box, bodies[j].box, 8),
          `${bodies[i].id} × ${bodies[j].id}`,
        ).toBe(false)
      }
    }
  })

  test('ingenting ligger over cristae, ringen, PDH-trinnet eller mtDNA', () => {
    const all = unionOf(drawn.map((d) => d.box))
    // Cristae kommer nedenfra: den høyeste toppen ligger langt under alt som er tegnet her.
    const cristaTop = Math.min(...cell.mitochondrion.cristae.map((c) => c.at[1] - c.len))
    expect(all.y + all.h).toBeLessThan(cristaTop - 200)
    // Ringen: sentrum og radius fra layout/tca-cycle.yaml.
    const ring = graph.layout.pathways.get('tca-cycle')
    if (!ring || ring.template.kind !== 'cycle') throw new Error('ringen mangler')
    const [cx, cy] = ring.origin
    const stations = [...map.nodes.values()].filter((n) => PATHWAYS.includes(n.owner))
    const copies = map.ghosts.filter((g) => PATHWAYS.includes(g.owner))
    for (const p of [...stations, ...copies]) {
      expect(Math.hypot(p.x - cx, p.y - cy), p.key).toBeGreaterThan(ring.template.radius + 200)
    }
    for (const { id, box } of drawn) {
      const nearest = Math.hypot(
        Math.max(box.x - cx, 0, cx - (box.x + box.w)),
        Math.max(box.y - cy, 0, cy - (box.y + box.h)),
      )
      expect(nearest, id).toBeGreaterThan(ring.template.radius + 200)
    }
    // PDH-linjen (pyruvat inn i matriks og videre til acetyl-CoA) går vannrett. Alt som
    // er tegnet her, ligger over den.
    const pdh = edge('pyruvate-dehydrogenase')
    const carrier = edge('pyruvate-carrier')
    expect(pdh.start.y).toBe(carrier.start.y)
    for (const { id, box } of drawn) expect(box.y + box.h, id).toBeLessThan(pdh.start.y - 100)
    for (const p of [...stations, ...copies]) expect(p.y, p.key).toBeLessThan(pdh.start.y - 100)
    // mtDNA er en ellipse i matriks, øst for ATP-syntasen.
    const dna = cell.mitochondrion.mtDNA
    if (!dna) throw new Error('mtDNA mangler')
    const dnaBox = { x: dna.c[0] - dna.rx, y: dna.c[1] - dna.ry, w: 2 * dna.rx, h: 2 * dna.ry }
    for (const { id, box } of drawn) expect(boxesOverlap(box, dnaBox, 10), id).toBe(false)
    for (const p of stations) {
      const r = 14
      expect(boxesOverlap({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r }, dnaBox, 10), p.key).toBe(
        false,
      )
    }
  })

  test('ingen tegn ligger over navnene på organeller og rom', () => {
    // Navnene i celletegningen (organeller, deler og forklaringer) og kompartmentnavnene.
    const names = [
      ...art.labels.map((l) => ({ text: l.text, x: l.x, y: l.y })),
      ...Object.entries(world.compartments).flatMap(([id, shape]) =>
        shape.labelAt ? [{ text: id, x: shape.labelAt[0], y: shape.labelAt[1] }] : [],
      ),
    ]
    for (const name of names) {
      // Omtrent plassen navnet tar ved skala 1: 8 enheter per tegn og en linje i høyden.
      const half = (name.text.length * 8) / 2
      const box = { x: name.x - half, y: name.y - 9, w: 2 * half, h: 18 }
      for (const { id, box: body } of drawn) {
        expect(boxesOverlap(body, box), `${id} × ${name.text}`).toBe(false)
      }
    }
  })

  test('lipidene utelates under tegnene som går gjennom membranen, ikke under de perifere', () => {
    const through = proteins.filter(({ protein }) => PROTEIN_GLYPHS[protein.glyph].half > 0)
    expect(proteins.length - through.length).toBe(2) // kompleks II og enzymet i skyttelen
    const cuts = inner.proteins
    for (const { edge: e, protein } of through) {
      const cut = cuts.find((c) => Math.hypot(c.p[0] - protein.x, c.p[1] - protein.y) < 1)
      expect(cut, e.reaction).toBeDefined()
      expect(cut?.half, e.reaction).toBe(PROTEIN_GLYPHS[protein.glyph].half)
    }
    // De to bærerne celletegningen selv har i den indre membranen, er med som før, og de
    // to transportørene glukoneogenesen tegner der (malat og fosfoenolpyruvat ut), og
    // translokasen i karnitinskyttelen. Aktiveringen av fettsyrer og CPT-I sitter i den ytre
    // membranen, og CPT-II er perifert på matrikssiden. GLUT sitter i plasmamembranen.
    // Ureasyklusen frakter citrullin ut og ornitin inn gjennom den indre membranen, og
    // fettsyresyntesen sitrat ut.
    const others = map.edges.filter((e) => e.protein && !PATHWAYS.includes(e.pathway))
    expect(others.map((e) => e.reaction).sort()).toEqual([
      'acyl-coa-synthetase',
      'carnitine-acylcarnitine-translocase',
      'citrate-export',
      'citrulline-export',
      'cpt1',
      'cpt2',
      'glucose-uptake',
      'malate-export',
      'ornithine-import',
      'pep-export',
    ])
    const innerThrough = others.filter(
      (e) => e.protein?.membrane === 'imm' && PROTEIN_GLYPHS[e.protein.glyph].half > 0,
    )
    expect(innerThrough.map((e) => e.reaction).sort()).toEqual([
      'carnitine-acylcarnitine-translocase',
      'citrate-export',
      'citrulline-export',
      'malate-export',
      'ornithine-import',
      'pep-export',
    ])
    expect(cuts).toHaveLength(through.length + 2 + innerThrough.length)
  })

  test('merker, trinnummer og navn: romertall i kompleksene, trinnummer på transportørene', () => {
    expect(
      Object.fromEntries(
        proteins.map(({ edge: e, protein }) => [e.reaction, protein.mark?.text ?? null]),
      ),
    ).toMatchObject({
      'complex-i': 'I',
      'complex-ii': 'II',
      'complex-iii': 'III',
      'complex-iv': 'IV',
      'atp-synthase': null,
      ucp1: null,
    })
    const badge = (id: string) => views.find((v) => v.reaction.id === id)?.showBadge
    // UCP-1 har heller ikke trinnummer: de to trinnene i frikopling er to veier for det
    // samme, og kanalen selv er det man velger.
    for (const id of [
      'complex-i',
      'complex-ii',
      'complex-iii',
      'complex-iv',
      'atp-synthase',
      'ucp1',
    ]) {
      expect(badge(id), id).toBe(false)
    }
    for (const id of ['phosphate-translocase', 'adp-atp-translocase', 'dnp-uncoupling']) {
      expect(badge(id), id).toBe(true)
    }
    // Merket ligger inne i tegnet det hører til.
    for (const { edge: e, protein } of proteins) {
      if (!protein.mark) continue
      const { x, y, w, h } = protein.box
      expect(protein.mark.x > x && protein.mark.x < x + w, e.reaction).toBe(true)
      expect(protein.mark.y > y && protein.mark.y < y + h, e.reaction).toBe(true)
    }
    // Navnene på kompleksene kommer fra innholdet (forkortelsen på enzymet).
    const name = (id: string) => views.find((v) => v.reaction.id === id)?.lines[0]
    expect(['complex-i', 'complex-ii', 'complex-iii', 'complex-iv'].map(name)).toEqual([
      'kompleks I',
      'kompleks II',
      'kompleks III',
      'kompleks IV',
    ])
  })

  test('ved buene: NAD⁺ ved kompleks I, vann ved ATP-syntasen, og bærerens andre form står ikke', () => {
    const texts = (id: string) => {
      const view = views.find((v) => v.reaction.id === id)
      return [view?.inText, view?.outText]
    }
    expect(texts('complex-i')).toEqual(['', 'NAD⁺'])
    expect(texts('complex-ii')).toEqual(['', ''])
    expect(texts('complex-iii')).toEqual(['', ''])
    expect(texts('complex-iv')).toEqual(['', ''])
    expect(texts('atp-synthase')).toEqual(['', 'H₂O'])
    // 2,4-dinitrofenol brukes ikke opp: det står én gang, som noe som går inn i trinnet.
    expect(texts('dnp-uncoupling')).toEqual(['DNP', ''])
    // Trinnene som var tegnet før, har de samme tekstene ved buene som innholdet gir.
    const pdh = views.find((v) => v.reaction.id === 'pyruvate-dehydrogenase')
    const reaction = graph.reactions.get('pyruvate-dehydrogenase')
    if (!pdh || !reaction) throw new Error('PDH mangler')
    expect(pdh.inParts.map((p) => p.id)).toEqual(
      substratesOf(reaction, 'forward', 'co').map((p) => p.m),
    )
    expect(pdh.outParts.map((p) => p.id)).toEqual(
      productsOf(reaction, 'forward', 'co').map((p) => p.m),
    )
  })

  test('«Skjul navn»: elektronbærerne er stasjoner å gjette, kofaktorene er det ikke', () => {
    const stations = quizStations(graph, map)
    for (const id of ['ubiquinol', 'cytochrome-c-reduced', 'aspartate', 'glycerol-3-phosphate']) {
      expect(stations.has(id), id).toBe(true)
    }
    for (const id of ['atp', 'adp', 'nadh', 'pi', 'water', 'oxygen', 'proton']) {
      expect(stations.has(id), id).toBe(false)
    }
    // α-ketoglutarat og glutamat gjennom skyttelens transportører ville røpet en stasjon.
    const flow = (id: string) => views.find((v) => v.reaction.id === id)?.protein?.flows[0]
    expect(flow('malate-alpha-ketoglutarate-antiporter')?.station).toBe(true)
    expect(flow('complex-i')?.station).toBe(false)
    // 2,4-dinitrofenol utfører et trinn uten enzym og skjules sammen med enzymnavnene.
    // Kofaktorer ved et vanlig enzym gjør ikke det.
    const beside = (id: string) => views.find((v) => v.reaction.id === id)?.inParts ?? []
    expect(beside('dnp-uncoupling').map((p) => [p.id, p.actor])).toEqual([
      ['2-4-dinitrophenol', true],
    ])
    expect(beside('complex-i').every((p) => !p.actor)).toBe(true)
    expect(views.every((v) => v.reaction.enzyme === null || v.inParts.every((p) => !p.actor))).toBe(
      true,
    )
  })

  test('kompleks II: sporet fra suksinat til fumarat er en synlig bue under hodet', () => {
    const trunk = edge('complex-ii')
    const body = proteinOf('complex-ii')
    const copy = (key: string) => {
      const found = map.ghosts.find((g) => g.owner === 'oxphos-succinate' && g.key === key)
      if (!found) throw new Error(`kopien av ${key} mangler`)
      return found
    }
    // Fra kopien av suksinat til kopien av fumarat, på hver sin side av komplekset.
    expect(trunk.start).toMatchObject({ x: copy('succinate').x, y: copy('succinate').y })
    expect(trunk.end).toMatchObject({ x: copy('fumarate').x, y: copy('fumarate').y })
    expect(copy('succinate').x).toBeLessThan(body.x)
    expect(copy('fumarate').x).toBeGreaterThan(body.x)
    // Buen berører undersiden av hodet og ligger ellers fri: høyst en firedel av sporet er
    // skjult under tegnet (regnet med boksen rundt hodet, som er romsligere enn ellipsen).
    // Var mer skjult, ville de to endene lest som to piler ut av
    // komplekset, og retningen suksinat → fumarat ville ikke vært synlig.
    const length = pathLength(trunk.d)
    const samples = Array.from({ length: 101 }, (_, i) => pathAnchor(trunk.d, (length * i) / 100))
    const hidden = samples.filter((p) =>
      body.parts.some((b) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h),
    )
    expect(hidden.length).toBeGreaterThan(0)
    expect(hidden.length).toBeLessThanOrEqual(25)
    const top = Math.min(...samples.map((p) => p.y))
    expect(top).toBeGreaterThan(body.box.y + body.box.h - 20)
    // Grenen videre er elektronene: fra komplekset til koenzym Q i membranen.
    expect(trunk.branches.map((b) => [b.node, b.role])).toEqual([['ubiquinol@imm', 'product']])
  })

  test('frikopling: UCP-1 i en sløyfe gjennom kanalen, 2,4-dinitrofenol rett gjennom membranen', () => {
    const straightEnd = 5840 // den rette strekningen i layout/cell.yaml slutter her
    const top = map.nodes.get('proton@ims')
    const bottom = map.nodes.get('proton@matrix')
    if (!top || !bottom) throw new Error('H⁺-stasjonene mangler')
    expect(top.x).toBe(bottom.x)
    expect(top.x).toBeLessThanOrEqual(straightEnd)
    const dnp = edge('dnp-uncoupling')
    expect(isStraight(dnp.d)).toBe(true)
    expect(dnp.protein).toBeUndefined()
    // Navnet på bæreren står i intermembranrommet, der H⁺ tas opp (arcAt).
    expect(dnp.arcAt).toBeDefined()
    expect(roomOf([dnp.arcAt?.x ?? 0, dnp.arcAt?.y ?? 0])).toBe('ims')
    // Sløyfen gjennom UCP-1 går vest om det rette sporet, og alt den tegner er med i
    // boksen kartet tilpasses etter (extent), ikke bare stasjonene.
    const ucp = edge('ucp1')
    const channel = proteinOf('ucp1')
    expect(channel.x).toBeLessThan(top.x - 60)
    expect(ucp.box.w).toBe(0)
    expect(ucp.extent.x).toBeLessThanOrEqual(channel.box.x)
    expect(ucp.extent.x + ucp.extent.w).toBe(top.x)
    expect(ucp.extent.y).toBe(top.y)
    expect(ucp.extent.y + ucp.extent.h).toBe(bottom.y)
  })

  test('ledestrekene: QH₂ fra glyserol-3-fosfat-skyttelen går utenom kompleks I, NADH fra malat-aspartat-skyttelen går til NADH ved kompleks I', () => {
    const leadOf = (owner: string) => {
      const found = map.leads.find((l) => l.owner === owner)
      if (!found) throw new Error(`${owner} har ingen ledestrek`)
      return found
    }
    const inAnyBody = (p: { x: number; y: number }, margin = 4) =>
      proteins.some(({ protein }) =>
        protein.parts.some(
          (b) =>
            p.x > b.x - margin &&
            p.x < b.x + b.w + margin &&
            p.y > b.y - margin &&
            p.y < b.y + b.h + margin,
        ),
      )
    // Den tredje ledestreken er glukoneogenesens: glukose-6-fosfat inn i ER-lumen.
    expect(map.leads.filter((l) => PATHWAYS.includes(l.owner))).toHaveLength(2)

    // Glyserol-3-fosfat-skyttelen: fra den stiplede kopien av QH₂ til koenzym Q i kjeden.
    const q = leadOf('glycerol-3-phosphate-shuttle')
    const copy = map.ghosts.find(
      (g) => g.owner === 'glycerol-3-phosphate-shuttle' && g.key === 'ubiquinol@imm',
    )
    const station = map.nodes.get('ubiquinol@imm')
    if (!copy || !station) throw new Error('koenzym Q mangler')
    expect(q.to).toBe('ubiquinol@imm')
    expect(q.points[0]).toEqual({ x: copy.x, y: copy.y })
    expect(q.end).toMatchObject({ x: station.x, y: station.y })
    // Over kompleks I, i intermembranrommet: elektronene kommer inn ETTER kompleks I.
    const first = proteinOf('complex-i')
    const above = q.points.filter((p) => p.x >= first.box.x && p.x <= first.box.x + first.box.w)
    expect(above.length).toBeGreaterThan(5)
    for (const p of above) {
      expect(roomOf([p.x, p.y])).toBe('ims')
      expect(p.y).toBeLessThan(first.box.y - 10)
    }
    expect(q.points.filter((p) => inAnyBody(p))).toEqual([])
    // Kopien av QH₂ ligger vest for kompleks I, stasjonen øst for det.
    expect(copy.x).toBeLessThan(first.box.x)
    expect(station.x).toBeGreaterThan(first.box.x + first.box.w)
    expect(buildLeadViews(graph, map).find((v) => v.lead === q)?.text).toBe('')

    // Malat-aspartat-skyttelen: fra trinn 3 (tegnet på ringen) til NADH under kompleks I.
    const n = leadOf('malate-aspartate-shuttle')
    const link = map.links.find((l) => l.owner === 'malate-aspartate-shuttle')
    if (!link) throw new Error('det delte trinnet mangler')
    expect(n.to).toBe('nadh@matrix')
    expect(n.points[0]).toEqual(linkBadgePoint(link))
    expect(edge('complex-i').from).toBe('nadh@matrix')
    for (const p of n.points) expect(roomOf([p.x, p.y])).toBe('matrix')
    expect(n.points.filter((p) => inAnyBody(p))).toEqual([])
    expect(buildLeadViews(graph, map).find((v) => v.lead === n)?.text).toBe('NADH')
    // Streken kommer inn fra vest, og navnet på stasjonen står ikke i veien for den.
    expect(Math.abs(n.end.angle)).toBeLessThan(10)
    expect(map.nodes.get('nadh@matrix')?.label).not.toBe('W')
    // Trinnummeret på det delte trinnet går klar av alle tegnene.
    expect(inAnyBody(linkBadgePoint(link), 14)).toBe(false)
  })

  test('områdene: delene ligger inne i oksidativ fosforylering, og hver vei kan flys til', () => {
    const zone = (id: string) => {
      const found = map.zones.find((z) => z.pathway === id)
      if (!found) throw new Error(`${id} har ikke noe område`)
      return found
    }
    for (const id of ['oxphos-succinate', 'atp-synthesis', 'uncoupling']) {
      expect(zone(id).within, id).toBe('oxphos')
    }
    expect(zone('glycerol-3-phosphate-shuttle').within).toBe('malate-aspartate-shuttle')
    expect(zone('oxphos').within).toBeUndefined()
    expect(zone('malate-aspartate-shuttle').within).toBeUndefined()
    for (const id of PATHWAYS) {
      const target = targetOf(graph, map, { kind: 'pathway', id })
      expect(target?.area, id).toBe(true)
      expect(target && target.box.w + target.box.h, id).toBeGreaterThan(100)
      for (const step of pathwaySteps(graph, id)) {
        const at = targetOf(graph, map, { kind: 'reaction', id: step.reaction.id })
        expect(at, step.reaction.id).not.toBeNull()
      }
    }
    // Veiene som var tegnet før, står der de sto.
    const at = (key: string) => [map.nodes.get(key)?.x, map.nodes.get(key)?.y]
    expect(at('glucose')).toEqual([1800, 640])
    expect(at('pyruvate')).toEqual([1800, 2800])
    expect(at('pyruvate@matrix')).toEqual([3320, 2800])
    expect(at('acetyl-coa')).toEqual([4240, 2800])
    expect(at('citrate')).toEqual([4560, 2940])
    expect(edge('pyruvate-carrier').protein).toBeUndefined()
  })
})
