// Tester for ringen (malen `cycle`), veien inn i mitokondriet og tegnet for et
// multienzymkompleks.
//
// Første del bruker en liten oppdiktet syklus for å teste malen og de nye delene av
// src/derive/layout.ts. Andre del kjører mot den ekte layouten: sitronsyresyklusen som
// ring i matriks, pyruvat over membranene, PDH-komplekset og pyruvatkarboksylase.
import { describe, expect, test } from 'vitest'
import {
  type Box,
  boxesOverlap,
  cofactorArc,
  cofactorBoxes,
  computeLayout,
  enzymeBlock,
  enzymeBlockBox,
  GLYPH,
  type MapLayout,
  type PlacedEdge,
  type PlacedNode,
  portLabelBox,
  stationBox,
  stationLabelBox,
  STRUCTURE,
  structurePlacement,
} from '../src/derive/layout'
import { cellArtFor } from '../src/cell/build'
import { layoutStructure, structureAtomPoint } from '../src/structure'
import { pathwaySteps } from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { errorsOf, formatProblem } from '../src/model/problem'
import { COMPLEX, complexBox, complexGlyph, complexText } from '../src/map/complex'
import { blockRing, chipTextWidth, chipWidth, stationTexts } from '../src/map/labels'
import {
  ATOM_LABEL_SCALE,
  ATOM_MIN_LABEL_SCALE,
  compartmentScale,
  farScale,
  MID_LABEL_SCALE,
  NEAR_LABEL_SCALE,
} from '../src/map/lod'
import {
  buildPathwayNames,
  PATHWAY_NAME,
  pathwayNameBox,
  spinCentreY,
  spinPaths,
} from '../src/map/pathwayNames'
import {
  buildEdgeViews,
  buildStationViews,
  buildZoneViews,
  cardMetrics,
  cardTitleLines,
  mainEquation,
  selectionDrawings,
  shownCards,
  targetOf,
} from '../src/map/view'

/* ---------- felles hjelpere ---------- */

/** Punkter langs en SVG-path med M, L og C (det computeLayout lager). */
function samplePath(d: string, perSegment = 48): { x: number; y: number }[] {
  const tokens = d.split(/\s+/)
  const points: { x: number; y: number }[] = []
  let at = { x: 0, y: 0 }
  let i = 0
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    const command = tokens[i++]
    if (command === 'M') {
      at = { x: num(), y: num() }
      points.push(at)
    } else if (command === 'L') {
      const to = { x: num(), y: num() }
      for (let s = 1; s <= perSegment; s++) {
        const t = s / perSegment
        points.push({ x: at.x + (to.x - at.x) * t, y: at.y + (to.y - at.y) * t })
      }
      at = to
    } else if (command === 'C') {
      const c1 = { x: num(), y: num() }
      const c2 = { x: num(), y: num() }
      const to = { x: num(), y: num() }
      for (let s = 1; s <= perSegment; s++) {
        const t = s / perSegment
        const u = 1 - t
        points.push({
          x: u * u * u * at.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * to.x,
          y: u * u * u * at.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * to.y,
        })
      }
      at = to
    } else {
      throw new Error(`ukjent kommando «${command}» i path`)
    }
  }
  return points
}

function edgeOf(map: MapLayout, reaction: string): PlacedEdge {
  const edge = map.edges.find((e) => e.reaction === reaction)
  if (!edge) throw new Error(`kanten «${reaction}» er ikke tegnet`)
  return edge
}

function nodeOf(map: MapLayout, key: string): PlacedNode {
  const node = map.nodes.get(key)
  if (!node) throw new Error(`noden «${key}» er ikke plassert`)
  return node
}

const corners = (box: Box) => [
  { x: box.x, y: box.y },
  { x: box.x + box.w, y: box.y },
  { x: box.x, y: box.y + box.h },
  { x: box.x + box.w, y: box.y + box.h },
]

/* ---------- oppdiktet syklus ---------- */

const reaction = (id: string, from: string, to: string, extra = '') => `
- id: ${id}
  name: { nb: ${from} til ${to}, en: ${from} to ${to} }
  enzyme: ${id}-enzyme
  compartment: room
  participants:
    - { m: ${from}, side: in, role: main }
    - { m: ${to}, side: out, role: main }${extra}
  reversible: true
  core: { oneLiner: Et trinn. }
  review: { status: draft }
`

const enzyme = (id: string) =>
  `- { id: ${id}-enzyme, name: { nb: ${id}-ase, en: ${id}-ase }, kind: enzyme, review: { status: draft } }\n`

const ROUND: RawFiles = {
  'content/compartments.yaml': `
- id: room
  name: { nb: rommet, en: room }
  kind: space
`,
  'content/metabolites.yaml': `
- { id: a, name: { nb: a, en: a }, kind: main }
- { id: b, name: { nb: b, en: b }, kind: main }
- { id: c, name: { nb: c, en: c }, kind: main }
- { id: d, name: { nb: d, en: d }, kind: main }
- { id: x, name: { nb: x, en: x }, kind: main }
`,
  'content/enzymes.yaml': ['ab', 'bc', 'cd', 'da'].map(enzyme).join(''),
  'content/reactions.yaml':
    // x er et ekstra hovedsubstrat som løper inn i ringen ved b.
    reaction('ab', 'a', 'b', '\n    - { m: x, side: in, role: main }') +
    reaction('bc', 'b', 'c') +
    reaction('cd', 'c', 'd') +
    reaction('da', 'd', 'a'),
  'content/pathways.yaml': `
- id: round
  name: { nb: runden, en: the round }
  status: active
  compartments: [room]
  steps:
    - { reaction: ab }
    - { reaction: bc }
    - { reaction: cd }
    - { reaction: da }
  net: { x: -1 }
  review: { status: draft }
`,
  'layout/world.yaml': `
size: [2000, 2000]
compartments:
  room: { rect: [0, 0, 2000, 2000] }
zones:
  - { pathway: round, rect: [500, 500, 1000, 1000] }
`,
}

const CYCLE = `
pathway: round
origin: [1000, 1000]
template: { kind: cycle, radius: 200 }
chain: [a, b, c, d]
nodes:
  x: { at: [-400, -200] }
`

function build(layoutFile: string) {
  const result = buildFromFiles({ ...ROUND, 'layout/round.yaml': layoutFile })
  expect(errorsOf(result.problems).map(formatProblem)).toEqual([])
  return { graph: result.graph, map: computeLayout(result.graph) }
}

describe('malen cycle: kantene følger ringen', () => {
  test('to naboer på ringen bindes sammen av en bue langs sirkelen', () => {
    const { map } = build(CYCLE)
    const edge = edgeOf(map, 'ab') // fra toppen (−90°) til høyre (0°), med klokken
    expect(edge.ring).toEqual({ x: 1000, y: 1000, r: 200 })
    expect(edge.d.startsWith('M 1000 800 C ')).toBe(true)
    expect(edge.d).not.toContain(' L ')
    for (const p of samplePath(edge.d)) {
      expect(Math.hypot(p.x - 1000, p.y - 1000)).toBeCloseTo(200, 0)
    }
    // Sporet forlater toppen mot høyre og ankommer høyre side på vei ned.
    expect(edge.start.angle).toBeCloseTo(0)
    expect(edge.end.angle).toBeCloseTo(90)
    // Et trinn uten grener har trinnummeret midt på buen, 45° fra hver stasjon.
    const plain = edgeOf(map, 'bc') // fra høyre (0°) til bunnen (90°)
    expect(plain.branches).toHaveLength(0)
    expect(plain.mid.x).toBeCloseTo(1000 + 200 * Math.SQRT1_2, 1)
    expect(plain.mid.y).toBeCloseTo(1000 + 200 * Math.SQRT1_2, 1)
    expect(plain.mid.angle).toBeCloseTo(135)
  })

  test('et trinn med en gren har trinnummeret på den felles delen av buen', () => {
    const { map } = build(CYCLE)
    const edge = edgeOf(map, 'ab')
    const [branch] = edge.branches
    // Grenen fra x svinger inn på buen og følger den til b. Merket står på buen etter
    // sammenløpet (pilsystemets regel for trinn med to hovedsubstrater).
    expect(Math.hypot(edge.mid.x - 1000, edge.mid.y - 1000)).toBeCloseTo(200, 0)
    expect(branch.shared).toBeGreaterThan(0)
    const fromEnd = (p: { x: number; y: number }) => Math.hypot(p.x - 1200, p.y - 1000)
    expect(fromEnd(edge.mid)).toBeLessThan(branch.shared)
    // Den felles delen av grenen ligger på sirkelen.
    const points = samplePath(branch.d)
    const last = points.slice(-12)
    for (const p of last) expect(Math.hypot(p.x - 1000, p.y - 1000)).toBeCloseTo(200, 0)
  })

  test('forkBadge flytter trinnummeret lenger inn på den felles delen', () => {
    const base = edgeOf(build(CYCLE + 'edges:\n  ab: { forkAt: 200 }\n').map, 'ab')
    const moved = edgeOf(build(CYCLE + 'edges:\n  ab: { forkAt: 200, forkBadge: 80 }\n').map, 'ab')
    const fromEnd = (p: { x: number; y: number }) => Math.hypot(p.x - 1200, p.y - 1000)
    expect(fromEnd(moved.mid)).toBeLessThan(fromEnd(base.mid) - 30)
    // Grenen selv er den samme: bare merket flytter seg.
    expect(moved.branches[0].d).toBe(base.branches[0].d)
    // Aldri lenger fra delingen enn halvveis på den felles delen.
    const far = edgeOf(build(CYCLE + 'edges:\n  ab: { forkAt: 200, forkBadge: 500 }\n').map, 'ab')
    const half = edgeOf(build(CYCLE + 'edges:\n  ab: { forkAt: 200, forkBadge: 100 }\n').map, 'ab')
    expect(far.mid).toEqual(half.mid)
  })

  test('siste node bindes til første: ringen lukkes', () => {
    const { map } = build(CYCLE)
    const edge = edgeOf(map, 'da')
    expect(edge).toMatchObject({ from: 'd', to: 'a', number: 4 })
    expect(edge.ring).toBeDefined()
    expect(edge.mid.x).toBeCloseTo(1000 - 200 * Math.SQRT1_2, 1)
    expect(edge.mid.y).toBeCloseTo(1000 - 200 * Math.SQRT1_2, 1)
  })

  test('side: right er innsiden når ringen går med klokken, og utsiden mot klokken', () => {
    const inward = (map: MapLayout, id: string) => {
      const edge = edgeOf(map, id)
      return (1000 - edge.mid.x) * edge.normal.x + (1000 - edge.mid.y) * edge.normal.y
    }
    const clockwise = build(CYCLE).map
    for (const id of ['ab', 'bc', 'cd', 'da']) expect(inward(clockwise, id)).toBeGreaterThan(0.99)
    expect(blockRing(edgeOf(clockwise, 'ab'))?.inside).toBe(true)

    const counter = build(CYCLE.replace('radius: 200', 'radius: 200, clockwise: false')).map
    expect(inward(counter, 'ab')).toBeLessThan(-0.99)
    expect(blockRing(edgeOf(counter, 'ab'))?.inside).toBe(false)
    // Fortsatt den korteste veien rundt: fra toppen til venstre side.
    expect(edgeOf(counter, 'ab').mid.x).toBeLessThan(1000)

    const flipped = build(CYCLE + 'edges:\n  ab: { side: left }\n').map
    expect(inward(flipped, 'ab')).toBeLessThan(-0.99)
  })

  test('et ekstra hovedsubstrat utenfor ringen løper inn i produktstasjonen langs buen', () => {
    const { map } = build(CYCLE)
    const edge = edgeOf(map, 'ab')
    // Sporet følger kjeden (a → b). x er grenen.
    expect(edge).toMatchObject({ from: 'a', to: 'b' })
    expect(edge.branches).toHaveLength(1)
    expect(edge.branches[0]).toMatchObject({ node: 'x', role: 'substrate' })
    const points = samplePath(edge.branches[0].d)
    expect(points[points.length - 1]).toEqual({ x: 1200, y: 1000 })
  })

  test('en node som er flyttet av sirkelen, får rette streker', () => {
    const { graph, map } = build(CYCLE + '  b: { offset: [40, 0] }\n')
    expect(edgeOf(map, 'ab').ring).toBeUndefined()
    expect(edgeOf(map, 'ab').d).toBe('M 1000 800 L 1240 1000')
    expect(edgeOf(map, 'cd').ring).toBeDefined()
    // Det samme gjelder en node som dras i layoutmodus.
    const dragged = computeLayout(graph, { c: [1000, 1300] })
    expect(edgeOf(dragged, 'cd').ring).toBeUndefined()
    expect(edgeOf(dragged, 'da').ring).toBeDefined()
  })

  test('layouten kan fortsatt be om en annen rute for en kant på ringen', () => {
    const arc = build(CYCLE + 'edges:\n  ab: { route: arc }\n').map
    expect(edgeOf(arc, 'ab').ring).toBeUndefined()
    const via = build(CYCLE + 'edges:\n  ab: { via: [[300, -300]] }\n').map
    expect(edgeOf(via, 'ab').ring).toBeUndefined()
    expect(edgeOf(via, 'ab').d).toContain(' L ')
  })

  test('lead ligger midt mellom substratstasjonen og trinnummeret', () => {
    const { map } = build(CYCLE)
    // b står til høyre (0°) og trinnummeret 45° lenger rundt: lead står 22,5° fra b.
    const edge = edgeOf(map, 'bc')
    expect(edge.lead.x).toBeCloseTo(1000 + 200 * Math.cos(Math.PI / 8), 1)
    expect(edge.lead.y).toBeCloseTo(1000 + 200 * Math.sin(Math.PI / 8), 1)
  })
})

describe('via: knekkpunktene avrundes', () => {
  const FREE = `
pathway: round
origin: [600, 600]
template: { kind: free }
chain: [a, b, c, d]
nodes:
  a: { at: [0, 0] }
  b: { at: [400, 300] }
  c: { at: [400, 600] }
  d: { at: [0, 600] }
  x: { at: [-200, 0] }
edges:
  ab: { via: [[0, 300]] }
`
  test('et knekkpunkt blir et avrundet hjørne med radius 60', () => {
    const edge = edgeOf(build(FREE).map, 'ab')
    expect(edge.d).toBe('M 600 600 L 600 840 C 600 900 600 900 660 900 L 1000 900')
    expect(edge.start.angle).toBe(90)
    expect(edge.end.angle).toBe(0)
  })

  test('radien krympes når et av strekkene er kort', () => {
    const edge = edgeOf(build(FREE.replace('via: [[0, 300]]', 'via: [[0, 40]]')).map, 'ab')
    // Første strekk er bare 40 langt, så hjørnet får halve lengden som radius.
    expect(edge.d.startsWith('M 600 600 L 600 620 C 600 640 600 640 ')).toBe(true)
  })

  test('uten via er kanten én rett strek, som før', () => {
    const edge = edgeOf(build(FREE.replace('edges:\n  ab: { via: [[0, 300]] }\n', '')).map, 'ab')
    expect(edge.d).toBe('M 600 600 L 1000 900')
  })
})

describe('enzymnavnet og kofaktorbuen på en ring', () => {
  test('på innsiden skyves blokken langs normalen til hjørnene går klar av buen', () => {
    const radius = 260
    for (const degrees of [-90, -45, 0, 30, 112.5, 180]) {
      // Kantens midtpunkt ligger på ringen i denne vinkelen, og normalen peker mot sentrum.
      const a = (degrees * Math.PI) / 180
      const mid = { x: radius * Math.cos(a), y: radius * Math.sin(a) }
      const normal = { x: -Math.cos(a), y: -Math.sin(a) }
      const block = enzymeBlock(normal, [90, 140], [70, 60, 90], GLYPH.enzymeGap, {
        radius,
        inside: true,
      })
      // Målt langs normalen står hjørnene enzymeGap innenfor buen. Rett inn mot sentrum
      // er avstanden litt mindre, fordi buen krummer.
      for (const corner of corners(block)) {
        const distance = Math.hypot(mid.x + corner.x, mid.y + corner.y)
        expect(distance, `${degrees}°`).toBeLessThanOrEqual(radius - GLYPH.enzymeGap * 0.75)
      }
      // Midten av blokken ligger rett inn fra trinnummeret.
      const cx = block.x + block.w / 2
      const cy = block.y + block.h / 2
      expect(cx * normal.y - cy * normal.x, `${degrees}°`).toBeCloseTo(0)
      expect(cx * normal.x + cy * normal.y, `${degrees}°`).toBeGreaterThan(0)
    }
  })

  test('på utsiden holder det at blokken går klar av tangenten', () => {
    const normal = { x: Math.SQRT1_2, y: -Math.SQRT1_2 }
    const outside = enzymeBlock(normal, [100], [], GLYPH.enzymeGap, { radius: 260, inside: false })
    const inside = enzymeBlock(normal, [100], [], GLYPH.enzymeGap, { radius: 260, inside: true })
    const reach = (b: { x: number; y: number; w: number; h: number }) =>
      (b.x + b.w / 2) * normal.x + (b.y + b.h / 2) * normal.y
    expect(reach(outside)).toBeLessThan(reach(inside))
    // Nærmeste hjørne står enzymeGap fra tangenten.
    const nearest = Math.min(...corners(outside).map((c) => c.x * normal.x + c.y * normal.y))
    expect(nearest).toBeCloseTo(GLYPH.enzymeGap)
  })

  test('uten ring er plasseringen den samme som før', () => {
    expect(enzymeBlock({ x: 0, y: 1 }, [60], [])).toEqual(
      enzymeBlock({ x: 0, y: 1 }, [60], [], undefined),
    )
    expect(enzymeBlock({ x: 0, y: 1 }, [60], [])).toMatchObject({ x: -30, y: GLYPH.enzymeGap })
  })

  test('vannrett spor: tekstene ved kofaktorbuen står ut til hver sin side', () => {
    // Mot høyre, med buen over sporet: det som brukes står til venstre, det som dannes
    // til høyre, begge over endene av buen (pilsystemets kofaktorbue).
    const east = cofactorArc({ mid: { x: 0, y: 0, angle: 0 }, normal: { x: 0, y: 1 } })
    expect(east.inLabel.anchor).toBe('end')
    expect(east.outLabel.anchor).toBe('start')
    expect(east.inLabel.dx).toBeLessThan(0)
    expect(east.outLabel.dx).toBeGreaterThan(0)
    expect(east.inLabel.dy).toBeLessThan(east.start.y)
    expect(east.outLabel.dy).toBeLessThan(east.end.y)
    // Mot venstre byttes sidene, så tekstene fortsatt står ut til hver sin side.
    const west = cofactorArc({ mid: { x: 0, y: 0, angle: 180 }, normal: { x: 0, y: -1 } })
    expect(west.inLabel.anchor).toBe('start')
    expect(west.outLabel.anchor).toBe('end')
    expect(west.inLabel.dx).toBeGreaterThan(0)
    expect(west.outLabel.dx).toBeLessThan(0)
  })

  test('loddrett og skrått spor: tekstene står på utsiden av buen', () => {
    const down = cofactorArc({ mid: { x: 0, y: 0, angle: 90 }, normal: { x: -1, y: 0 } })
    expect(down.inLabel).toMatchObject({ anchor: 'start', dy: down.start.y })
    expect(down.outLabel.anchor).toBe('start')
    // På ringen står sporene på skrå. Tekstene står da også ut til hver sin side.
    const slanted = cofactorArc({ mid: { x: 0, y: 0, angle: 30 }, normal: { x: -0.5, y: 0.866 } })
    expect(slanted.inLabel.anchor).toBe('end')
    expect(slanted.outLabel.anchor).toBe('start')
  })
})

describe('tegnet for et multienzymkompleks', () => {
  const name = (abbr: string) => ({ nb: `${abbr}-navn`, en: `${abbr} name`, abbr, aliases: [] })
  const complex = {
    id: 'big-enzyme',
    name: name('BIG'),
    kind: 'multienzyme-complex' as const,
    genes: [],
    cofactors: [],
    isozymes: [],
    review: { status: 'draft' as const, sources: [] },
    subunits: [
      {
        id: 'e1',
        name: name('E1'),
        sharedWith: [],
        cofactors: [{ name: name('TPP'), role: 'prosthetic-group' as const, structures: [] }],
      },
      {
        id: 'e2',
        name: name('E2'),
        sharedWith: [],
        cofactors: [
          {
            name: { nb: 'liponsyre', en: 'lipoic acid', aliases: [] },
            role: 'coenzyme' as const,
            structures: [],
          },
          { name: name('CoA'), role: 'cosubstrate' as const, structures: [] },
        ],
      },
    ],
  }
  const straight = {
    start: { x: 0, y: 0, angle: 0 },
    mid: { x: 600, y: 0, angle: 0 },
    lead: { x: 300, y: 0, angle: 0 },
    normal: { x: 0, y: 1 },
  }

  test('én celle per delenzym, bred nok til forkortelsen og til koenzymene', () => {
    const glyph = complexGlyph(straight, complex)
    if (!glyph) throw new Error('mangler tegn')
    expect(glyph.units.map((u) => u.label)).toEqual(['E1', 'E2'])
    expect(glyph.units.map((u) => u.cofactors)).toEqual([['TPP'], ['liponsyre', 'CoA']])
    expect(complexText(glyph)).toBe('E1 (TPP), E2 (liponsyre, CoA)')
    // Cellene ligger kant i kant og er midtstilt om ankerpunktet.
    expect(glyph.units[0].x).toBeCloseTo(-glyph.w / 2)
    expect(glyph.units[1].x).toBeCloseTo(glyph.units[0].x + glyph.units[0].w)
    expect(glyph.units[1].w).toBeGreaterThan(glyph.units[0].w)
    expect(glyph.h).toBe(COMPLEX.height)
  })

  test('koenzymene står på motsatt side av enzymnavnet, ovenfra og ned som i innholdet', () => {
    // Enzymnavnet under sporet (normalen peker ned): koenzymene over kapselen.
    const above = complexGlyph(straight, complex)
    if (!above) throw new Error('mangler tegn')
    expect(above.below).toBe(false)
    const [lipo, coa] = above.units[1].cofactorY
    expect(lipo).toBeLessThan(coa)
    expect(coa).toBeLessThan(-COMPLEX.height / 2)
    // Ett koenzym står inntil kapselen, i høyde med det nederste i nabocellen.
    expect(above.units[0].cofactorY).toEqual([coa])
    expect(above.box.y).toBeLessThan(-COMPLEX.height / 2)
    expect(above.box.y + above.box.h).toBeCloseTo(COMPLEX.height / 2)

    const below = complexGlyph({ ...straight, normal: { x: 0, y: -1 } }, complex)
    if (!below) throw new Error('mangler tegn')
    expect(below.below).toBe(true)
    expect(below.units[1].cofactorY[0]).toBeGreaterThan(COMPLEX.height / 2)
    expect(below.units[1].cofactorY[0]).toBeLessThan(below.units[1].cofactorY[1])
    expect(below.box.y).toBeCloseTo(-COMPLEX.height / 2)
  })

  test('tegnes ikke på en ring, uten delenzymer eller når det ikke er plass', () => {
    expect(complexGlyph({ ...straight, ring: { x: 0, y: 300, r: 300 } }, complex)).toBeNull()
    expect(complexGlyph(straight, { ...complex, subunits: [] })).toBeNull()
    expect(complexGlyph(straight, { ...complex, kind: 'enzyme' })).toBeNull()
    expect(complexGlyph(straight, null)).toBeNull()
    expect(complexGlyph({ ...straight, mid: { x: 150, y: 0, angle: 0 } }, complex)).toBeNull()
  })

  test('boksen i verdenskoordinater følger ankerpunktet og etikettskalaen', () => {
    const glyph = complexGlyph(straight, complex)
    if (!glyph) throw new Error('mangler tegn')
    const box = complexBox(straight, glyph, 2)
    expect(box.x).toBeCloseTo(300 - glyph.w)
    expect(box.w).toBeCloseTo(glyph.w * 2)
    expect(box.y + box.h).toBeCloseTo(COMPLEX.height)
  })
})

/* ---------- den ekte layouten ---------- */

describe('layout/: fra pyruvat til sitronsyresyklusen', () => {
  const { graph } = loadGraph()
  const map = computeLayout(graph)
  const world = graph.layout.world
  const edgeViews = buildEdgeViews(graph, map)
  const stationViews = buildStationViews(graph, map)

  const tca = graph.layout.pathways.get('tca-cycle')
  if (!tca || tca.template.kind !== 'cycle') throw new Error('tca-cycle skal bruke malen cycle')
  const ring = { x: tca.origin[0], y: tca.origin[1], r: tca.template.radius }
  const ringNodes = tca.chain.map((key) => nodeOf(map, key))
  const ringEdges = map.edges.filter((e) => e.pathway === 'tca-cycle')
  const fromCentre = (p: { x: number; y: number }) => Math.hypot(p.x - ring.x, p.y - ring.y)
  const degrees = (p: { x: number; y: number }) =>
    (Math.atan2(p.y - ring.y, p.x - ring.x) * 180) / Math.PI
  const zoneOf = (pathway: string): Box => {
    const zone = map.zones.find((z) => z.pathway === pathway)
    if (!zone) throw new Error(`${pathway} har ikke noe område`)
    return zone.box
  }
  const viewOf = (reactionId: string) => {
    const view = edgeViews.find((v) => v.reaction.id === reactionId)
    if (!view) throw new Error(`${reactionId} er ikke tegnet`)
    return view
  }

  /** Etikettskalaene fra der enzymnavnene kommer frem og helt inn. */
  const SCALES = [NEAR_LABEL_SCALE, 1.2, 1, ATOM_LABEL_SCALE, 0.72, ATOM_MIN_LABEL_SCALE]

  /** Alle strekene på kartet: spor, grener og stubber. */
  function lines(): { what: string; points: { x: number; y: number }[] }[] {
    const out: { what: string; points: { x: number; y: number }[] }[] = []
    for (const edge of map.edges) {
      out.push({ what: `sporet ${edge.reaction}`, points: samplePath(edge.d) })
      for (const branch of edge.branches) {
        out.push({ what: `grenen ${edge.reaction} → ${branch.node}`, points: samplePath(branch.d) })
      }
    }
    for (const port of map.ports) {
      out.push({
        what: `stubben ${port.from} → ${port.toPathway}`,
        points: samplePath(`M ${port.x1} ${port.y1} L ${port.x2} ${port.y2}`),
      })
    }
    return out
  }

  describe('ringen', () => {
    test('åtte stasjoner jevnt fordelt på sirkelen, med klokken', () => {
      expect(tca.chain).toHaveLength(8)
      expect(tca.template.kind === 'cycle' && tca.template.clockwise).toBe(true)
      ringNodes.forEach((node, i) => {
        expect(fromCentre(node), node.key).toBeCloseTo(ring.r, 2)
        const next = ringNodes[(i + 1) % ringNodes.length]
        // Med y nedover er økende vinkel med klokken.
        const step = (degrees(next) - degrees(node) + 360) % 360
        expect(step, `${node.key} → ${next.key}`).toBeCloseTo(45, 2)
      })
      // Jevn avstand: alle nabopar står like langt fra hverandre.
      const gaps = ringNodes.map((node, i) => {
        const next = ringNodes[(i + 1) % ringNodes.length]
        return Math.hypot(next.x - node.x, next.y - node.y)
      })
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.01)
    })

    test('sentrum og radius står på rutenettet, og ringen har luft til kanten av området', () => {
      expect(ring.x % map.grid).toBe(0)
      expect(ring.y % map.grid).toBe(0)
      expect(ring.r % map.grid).toBe(0)
      const zone = zoneOf('tca-cycle')
      // Mitokondriets omriss og høyden på matriks kan endre seg. Området ligger fast.
      const margin = 100
      expect(ring.x - ring.r).toBeGreaterThanOrEqual(zone.x + margin)
      expect(ring.x + ring.r).toBeLessThanOrEqual(zone.x + zone.w - margin)
      expect(ring.y - ring.r).toBeGreaterThanOrEqual(zone.y + margin)
      expect(ring.y + ring.r).toBeLessThanOrEqual(zone.y + zone.h - margin)
    })

    test('sitrat står øverst, og oksaloacetat like før, slik lærebøkene tegner ringen', () => {
      const top = ringNodes.reduce((best, node) => (node.y < best.y ? node : best))
      expect(top.key).toBe('citrate')
      expect(top.x).toBeCloseTo(ring.x)
      expect(tca.chain[0]).toBe('oxaloacetate')
      expect(degrees(nodeOf(map, 'oxaloacetate'))).toBeCloseTo(-135)
    })

    test('hovedstoffene i ringen er de åtte mellomproduktene, i veiens rekkefølge', () => {
      // Hvert trinn går fra én stasjon i kjeden til den neste, og siste trinn lukker ringen.
      const steps = pathwaySteps(graph, 'tca-cycle')
      expect(steps).toHaveLength(8)
      steps.forEach((step, i) => {
        const edge = edgeOf(map, step.reaction.id)
        expect([edge.from, edge.to], step.reaction.id).toEqual([
          tca.chain[i],
          tca.chain[(i + 1) % tca.chain.length],
        ])
        expect(edge.number).toBe(i + 1)
      })
    })

    test('alle åtte trinn er buer på sirkelen, uten rette streker', () => {
      expect(ringEdges).toHaveLength(8)
      for (const edge of ringEdges) {
        expect(edge.ring, edge.reaction).toEqual(ring)
        expect(edge.d, edge.reaction).not.toContain(' L ')
        for (const p of samplePath(edge.d)) {
          expect(Math.abs(fromCentre(p) - ring.r), edge.reaction).toBeLessThan(0.5)
        }
        expect(fromCentre(edge.mid), edge.reaction).toBeCloseTo(ring.r, 0)
      }
    })

    test('trinnumrene 1–8 står i rekkefølge rundt ringen, med klokken', () => {
      const ordered = [...ringEdges].sort((a, b) => a.number - b.number)
      expect(ordered.map((e) => e.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      ordered.forEach((edge, i) => {
        const next = ordered[(i + 1) % ordered.length]
        const step = (degrees(next.mid) - degrees(edge.mid) + 360) % 360
        expect(step, `${edge.reaction} → ${next.reaction}`).toBeGreaterThan(20)
        expect(step, `${edge.reaction} → ${next.reaction}`).toBeLessThan(70)
      })
    })

    test('merket for hastighetsbegrensende trinn følger flagget i innholdet', () => {
      const flagged = pathwaySteps(graph, 'tca-cycle')
        .filter((s) => s.reaction.flags.includes('rate-limiting'))
        .map((s) => s.reaction.id)
      expect(flagged.length).toBeGreaterThan(0)
      for (const edge of ringEdges) {
        expect(viewOf(edge.reaction).rateLimiting, edge.reaction).toBe(
          flagged.includes(edge.reaction),
        )
      }
    })

    test('enzymnavn og reguleringsmerker står inne i ringen, på alle zoomnivåer', () => {
      for (const scale of SCALES) {
        for (const edge of ringEdges) {
          const view = viewOf(edge.reaction)
          expect(view.block, edge.reaction).not.toBeNull()
          if (!view.block) continue
          expect(blockRing(edge)?.inside, edge.reaction).toBe(true)
          for (const corner of corners(enzymeBlockBox(edge, view.block, scale))) {
            // Minst halve avstanden mellom spor og navn er fri helt ut til hjørnene.
            expect(fromCentre(corner), `${edge.reaction} ved ${scale}`).toBeLessThan(
              ring.r - (GLYPH.enzymeGap / 2) * scale,
            )
          }
        }
      }
    })

    test('hvert regulert trinn viser regulatorene sine, og bare de', () => {
      for (const step of pathwaySteps(graph, 'tca-cycle')) {
        const view = viewOf(step.reaction.id)
        expect(view.chips.map((c) => c.by).sort(), step.reaction.id).toEqual(
          step.reaction.regulation.map((r) => r.by).sort(),
        )
      }
      const regulated = ringEdges.filter((e) => viewOf(e.reaction).chips.length > 0)
      expect(regulated.map((e) => e.number).sort()).toEqual([1, 3, 4])
    })

    test('kofaktorbuene og tekstene deres står utenfor ringen, på alle zoomnivåer', () => {
      const withCofactors = ringEdges.filter((e) => viewOf(e.reaction).arc !== null)
      // Alle trinn unntatt isomeriseringen (sitrat → isositrat) har sidestoffer.
      expect(withCofactors).toHaveLength(7)
      for (const scale of SCALES) {
        for (const edge of withCofactors) {
          const view = viewOf(edge.reaction)
          const arc = cofactorArc(edge)
          for (const p of [arc.start, arc.touch, arc.end]) {
            const point = { x: edge.mid.x + p.x * scale, y: edge.mid.y + p.y * scale }
            expect(fromCentre(point), edge.reaction).toBeGreaterThan(ring.r)
          }
          for (const box of cofactorBoxes(edge, view.inText, view.outText, scale)) {
            for (const corner of corners(box)) {
              expect(fromCentre(corner), `${edge.reaction} ved ${scale}`).toBeGreaterThan(ring.r)
            }
          }
        }
      }
    })

    test('kofaktorene rundt ringen er de innholdet har: 3 NADH, FADH₂, GTP og 2 CO₂', () => {
      const made = ringEdges.map((e) => viewOf(e.reaction).outText).join(' | ')
      expect(made.match(/NADH/g)).toHaveLength(3)
      expect(made.match(/CO₂/g)).toHaveLength(2)
      expect(made.match(/FADH₂/g)).toHaveLength(1)
      expect(made.match(/GTP/g)).toHaveLength(1)
    })

    test('stasjonsnavnene står utenfor ringen', () => {
      for (const scale of [MID_LABEL_SCALE, ...SCALES]) {
        for (const node of ringNodes) {
          const metabolite = graph.metabolites.get(node.metabolite)
          if (!metabolite) throw new Error(node.metabolite)
          const box = stationLabelBox(node, stationTexts(metabolite).name, scale)
          for (const corner of corners(box)) {
            expect(fromCentre(corner), `${node.key} ved ${scale}`).toBeGreaterThan(ring.r)
          }
        }
      }
    })

    test('knutepunktene på ringen har en stubb ut til en annen vei', () => {
      const hubs = [...ringNodes, nodeOf(map, 'acetyl-coa')].filter((n) => n.hub)
      expect(hubs.map((n) => n.key).sort()).toEqual([
        'acetyl-coa',
        'alpha-ketoglutarate',
        'citrate',
        'oxaloacetate',
        'succinyl-coa',
      ])
      for (const hub of hubs) {
        const ports = map.ports.filter((p) => p.from === hub.key)
        // Acetyl-CoA har ekte forbindelser i stedet for stubber: tiolasen i ketogenesen går
        // ut fra stasjonen, og acetyl-CoA fra β-oksidasjonen kommer inn som ledestrek.
        if (hub.key === 'acetyl-coa') {
          expect(ports, hub.key).toEqual([])
          expect(
            map.edges.some((e) => e.from === 'acetyl-coa' && e.pathway === 'ketogenesis'),
          ).toBe(true)
          expect(map.leads.some((l) => l.to === 'acetyl-coa' && l.owner === 'beta-oxidation')).toBe(
            true,
          )
          continue
        }
        expect(ports.length, hub.key).toBeGreaterThan(0)
        // Stubben peker på en forgrening innholdet har lagt inn på stoffet.
        const junctions = graph.metabolites.get(hub.metabolite)?.junctions.map((j) => j.pathway)
        for (const port of ports) expect(junctions, hub.key).toContain(port.toPathway)
      }
    })

    test('stubbene peker utover og krysser aldri ringen', () => {
      const ports = map.ports.filter((p) => p.owner === 'tca-cycle')
      // Stubbene «til ketogenese» og «fra β-oksidasjon» er erstattet av ekte forbindelser.
      expect(ports.length).toBeGreaterThanOrEqual(4)
      for (const port of ports) {
        const what = `${port.from} → ${port.toPathway}`
        const points = samplePath(`M ${port.x1} ${port.y1} L ${port.x2} ${port.y2}`)
        for (const p of points) expect(fromCentre(p), what).toBeGreaterThanOrEqual(ring.r - 0.5)
        // Enden ligger godt utenfor ringen, lenger ut enn stasjonen den går fra.
        const end = { x: port.x2, y: port.y2 }
        expect(fromCentre(end), what).toBeGreaterThan(ring.r + 100)
        expect(fromCentre(end), what).toBeGreaterThan(fromCentre({ x: port.x1, y: port.y1 }) + 100)
      }
    })

    test('ingen stubb krysser et spor, en gren eller en annen stubb', () => {
      const found: string[] = []
      const all = lines()
      for (const port of map.ports.filter((p) => p.owner === 'tca-cycle')) {
        const what = `stubben ${port.from} → ${port.toPathway}`
        // Nær stasjonen møtes strekene med vilje.
        const own = samplePath(`M ${port.x1} ${port.y1} L ${port.x2} ${port.y2}`).filter(
          (p) => Math.hypot(p.x - port.x1, p.y - port.y1) > 80,
        )
        for (const line of all) {
          if (line.what === what) continue
          const near = own.some((p) =>
            line.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 24),
          )
          if (near) found.push(`${what} × ${line.what}`)
        }
      }
      expect(found).toEqual([])
    })

    test('acetyl-CoA løper inn på ringen før sitrat, utenfor ringen hele veien', () => {
      const edge = edgeOf(map, 'citrate-synthase')
      expect(edge).toMatchObject({ from: 'oxaloacetate', to: 'citrate' })
      expect(edge.branches).toHaveLength(1)
      const [branch] = edge.branches
      expect(branch).toMatchObject({ node: 'acetyl-coa', role: 'substrate' })
      const points = samplePath(branch.d)
      for (const p of points) expect(fromCentre(p)).toBeGreaterThanOrEqual(ring.r - 0.5)
      // Grenen ankommer sitrat i ringens retning (vannrett mot øst øverst på ringen).
      const last = points[points.length - 1]
      const before = points[points.length - 2]
      expect(last).toEqual({ x: nodeOf(map, 'citrate').x, y: nodeOf(map, 'citrate').y })
      expect(before.x).toBeLessThan(last.x)
      expect(Math.abs(before.y - last.y)).toBeLessThan(0.5)
      // Grenen svinger mykt inn (en kurve, ikke en rett strek) og deler så spor med ringen.
      expect(branch.d.split(' C ').length - 1).toBeGreaterThanOrEqual(2)
      expect(branch.d).not.toContain(' L ')
      expect(branch.shared).toBeGreaterThan(150)
      // Trinnummeret står på den felles delen: på ringen, etter sammenløpet og før sitrat.
      const citrate = nodeOf(map, 'citrate')
      const toCitrate = Math.hypot(edge.mid.x - citrate.x, edge.mid.y - citrate.y)
      expect(fromCentre(edge.mid)).toBeCloseTo(ring.r, 0)
      expect(toCitrate).toBeLessThan(branch.shared - 40)
      expect(toCitrate).toBeGreaterThan(100)
      // Den delen av grenen som er dens egen, går klar av trinnummeret.
      const own = points.filter((p) => fromCentre(p) > ring.r + 2)
      const clearance = Math.min(...own.map((p) => Math.hypot(p.x - edge.mid.x, p.y - edge.mid.y)))
      expect(clearance).toBeGreaterThan((GLYPH.badgeRadius + 4) * NEAR_LABEL_SCALE)
    })

    test('det er plass til en strukturformel utenfor ringen ved hver stasjon', () => {
      // Strukturformlene skrives i et eget spor. En tegning i vanlig størrelse (opptil
      // sju og en halv bindingslengde bred og seks høy, mot fem og en halv for den høyeste
      // i glykolysen) skal få plass på siden layouten har valgt, inne i veiens område og
      // uten å dekke ringen, en strek eller noe annet.
      const width = 7.5 * STRUCTURE.bond
      const height = 6 * STRUCTURE.bond
      const zone = zoneOf('tca-cycle')
      const strokes = lines()
      const found: string[] = []
      const placed: { key: string; box: Box }[] = []
      for (const node of [...ringNodes, nodeOf(map, 'acetyl-coa')]) {
        // En tegning som er plassert etter ett atom (structure.atom), står der molekylet
        // selv bestemmer. Da regnes det med plassen den ekte tegningen fyller.
        const real = stationViews.find((s) => s.key === node.key)?.structure?.placement.box
        const { box } =
          node.structureAtom && real ? { box: real } : structurePlacement(node, width, height)
        const full = { ...box, y: box.y - STRUCTURE.captionBand, h: box.h + STRUCTURE.captionBand }
        placed.push({ key: node.key, box: full })
        if (
          full.x < zone.x ||
          full.y < zone.y ||
          full.x + full.w > zone.x + zone.w ||
          full.y + full.h > zone.y + zone.h
        ) {
          found.push(`${node.key}: utenfor området`)
        }
        if (corners(full).some((c) => fromCentre(c) < ring.r + 4)) {
          found.push(`${node.key}: inne i ringen`)
        }
        for (const stroke of strokes) {
          const pad = 4
          const hit = stroke.points.some(
            (p) =>
              p.x > full.x - pad &&
              p.x < full.x + full.w + pad &&
              p.y > full.y - pad &&
              p.y < full.y + full.h + pad,
          )
          if (hit) found.push(`${node.key}: over ${stroke.what}`)
        }
        for (const scale of [ATOM_LABEL_SCALE, ATOM_MIN_LABEL_SCALE]) {
          for (const edge of map.edges) {
            const view = viewOf(edge.reaction)
            const boxes = [
              ...(view.block ? [enzymeBlockBox(edge, view.block, scale)] : []),
              ...cofactorBoxes(edge, view.inText, view.outText, scale),
            ]
            if (boxes.some((b) => boxesOverlap(b, full, 2 * scale))) {
              found.push(`${node.key}: over tekstene til ${edge.reaction} ved ${scale}`)
            }
          }
          for (const port of map.ports) {
            if (boxesOverlap(portLabelBox(port, scale), full, 2 * scale)) {
              found.push(`${node.key}: over teksten til stubben ${port.from} → ${port.toPathway}`)
            }
          }
        }
      }
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          if (boxesOverlap(placed[i].box, placed[j].box, 4)) {
            found.push(`${placed[i].key} × ${placed[j].key}`)
          }
        }
      }
      expect([...new Set(found)]).toEqual([])
    })
  })

  describe('strukturformlene ved stasjonene', () => {
    /** Stasjonene fra pyruvat i matriks og rundt ringen, med tegningen slik kartet plasserer den. */
    const drawn = stationViews.filter(
      (s): s is typeof s & { structure: NonNullable<typeof s.structure> } =>
        s.structure !== null &&
        (s.key === 'pyruvate@matrix' || s.key === 'acetyl-coa' || tca.chain.includes(s.key)),
    )
    /** Tegningen med båndet til navnet over. */
    const fullBox = (s: (typeof drawn)[number]): Box => {
      const { box } = s.structure.placement
      return { ...box, y: box.y - STRUCTURE.captionBand, h: box.h + STRUCTURE.captionBand }
    }
    /** Der et atom står på kartet (verdenskoordinater). */
    const atomAt = (key: string, atomId: string) => {
      const station = drawn.find((s) => s.key === key)
      if (!station) throw new Error(`${key} har ingen tegning på kartet`)
      const point = structureAtomPoint(station.structure.data, atomId, STRUCTURE.bond)
      if (!point) throw new Error(`${key} har ikke atomet ${atomId}`)
      return { x: station.structure.origin.x + point.x, y: station.structure.origin.y + point.y }
    }

    test('hver stasjon fra pyruvat i matriks og rundt ringen har en tegning', () => {
      expect(drawn.map((s) => s.key).sort()).toEqual(
        ['pyruvate@matrix', 'acetyl-coa', ...tca.chain].sort(),
      )
    })

    test('acetyl-CoA og suksinyl-CoA tegnes forkortet til «CoA», resten helt ut', () => {
      for (const station of drawn) {
        const large = station.key === 'acetyl-coa' || station.key === 'succinyl-coa'
        expect(station.structure.form.abbreviation, station.key).toBe(large ? 2 : 0)
        if (!large) continue
        const geometry = layoutStructure(station.structure.data, {
          scale: STRUCTURE.bond,
          ...station.structure.form,
        })
        expect(geometry.boxes.map((box) => box.label)).toEqual(['CoA'])
        // Tioesteren står tegnet atom for atom ved siden av boksen.
        const elements = geometry.texts.filter((t) => t.kind === 'element').map((t) => t.text)
        expect(elements).toContain('S')
      }
    })

    test('tegningene står utenfor ringen, inne i veiens område', () => {
      const zones = [zoneOf('tca-cycle'), zoneOf('pyruvate-oxidation')]
      for (const station of drawn) {
        const box = fullBox(station)
        expect(
          Math.min(...corners(box).map(fromCentre)),
          `${station.key} går inn i ringen`,
        ).toBeGreaterThan(ring.r + 4)
        const inside = zones.some(
          (zone) =>
            box.x >= zone.x &&
            box.y >= zone.y &&
            box.x + box.w <= zone.x + zone.w &&
            box.y + box.h <= zone.y + zone.h,
        )
        expect(inside, `${station.key} står utenfor området`).toBe(true)
      }
    })

    test('ingen tegning ligger over en membran eller en crista', () => {
      const art = cellArtFor(graph)?.art
      if (!art) throw new Error('celletegningen lar seg ikke bygge')
      // Midtlinjene til membranene i det store mitokondriet, cristae medregnet. Båndet er
      // art.thickness bredt, så tegningen skal ha minst det halve i klaring, pluss litt luft.
      const pad = art.thickness / 2 + 6
      const found: string[] = []
      for (const group of ['mito-inner', 'mito-outer'] as const) {
        for (const membrane of art.groups[group]) {
          if (membrane.mini) continue
          for (const station of drawn) {
            const box = fullBox(station)
            const hit = membrane.pts.some(
              ([x, y]) =>
                x > box.x - pad &&
                x < box.x + box.w + pad &&
                y > box.y - pad &&
                y < box.y + box.h + pad,
            )
            if (hit) found.push(`${station.key} × ${group}`)
          }
        }
      }
      expect(found).toEqual([])
    })

    test('pyruvat, acetyl-CoA og sitrat står på rad: atomene som er de samme, ligger i samme høyde', () => {
      // Atomparene kommer fra structureChange.align på reaksjonene, ikke fra layouten.
      const pdh = graph.reactions.get('pyruvate-dehydrogenase')?.structureChange?.align
      if (!pdh) throw new Error('PDH-trinnet mangler align')
      const carbonyl = atomAt('pyruvate@matrix', pdh.pyruvate)
      const acetyl = atomAt('acetyl-coa', pdh['acetyl-coa'])
      expect(pdh).toEqual({ pyruvate: 'C2', 'acetyl-coa': 'C1Y' })
      expect(acetyl.y).toBeCloseTo(carbonyl.y, 1)
      // Metylgruppen følger med: C3 i pyruvat og C2Y i acetyl-CoA.
      expect(atomAt('acetyl-coa', 'C2Y').y).toBeCloseTo(atomAt('pyruvate@matrix', 'C3').y, 1)
      // Karbonylkarbonet i acetyl-CoA blir C5 i sitrat, og metylkarbonet C4 (linjen i align
      // går gjennom C4).
      const synthase = graph.reactions.get('citrate-synthase')?.structureChange?.align
      expect(synthase).toMatchObject({ 'acetyl-coa': 'C2Y', citrate: 'C4' })
      expect(atomAt('citrate', 'C4').y).toBeCloseTo(atomAt('acetyl-coa', 'C2Y').y, 1)
      expect(atomAt('citrate', 'C5').y).toBeCloseTo(acetyl.y, 1)
      // Layouten plasserer de tre etter hvert sitt atom, og de står over linjen fra pyruvat.
      for (const key of ['pyruvate@matrix', 'acetyl-coa', 'citrate']) {
        expect(nodeOf(map, key).structureAtom, key).toBeDefined()
      }
      expect(carbonyl.y).toBeLessThan(nodeOf(map, 'pyruvate@matrix').y - 2 * STRUCTURE.bond)
    })

    test('en tegning plassert etter et atom har atomet nøyaktig der layouten sier', () => {
      for (const station of drawn) {
        const anchor = station.node.structureAtom
        if (!anchor) continue
        const at = atomAt(station.key, anchor.id)
        expect(at.x).toBeCloseTo(station.node.x + anchor.dx, 6)
        expect(at.y).toBeCloseTo(station.node.y + anchor.dy, 6)
        // Boksen som er holdt av, rommer atomet, og navnet står rett over boksen.
        const { box, caption } = station.structure.placement
        expect(at.x).toBeGreaterThan(box.x)
        expect(at.x).toBeLessThan(box.x + box.w)
        expect(at.y).toBeGreaterThan(box.y)
        expect(at.y).toBeLessThan(box.y + box.h)
        expect(caption.y).toBeLessThan(box.y)
      }
    })
  })

  describe('mellom ytterpunktene av zoomnivåene', () => {
    // tests/layout.test.ts sjekker overlapp der etikettene er størst og minst på hvert
    // nivå. Rundt ringen henger tekstene på punkter som ligger tett, og to bokser kan gå
    // klar av hverandre i begge ender og likevel møtes midt imellom. Her sjekkes derfor
    // også skalaene imellom, for alt som hører til veiene i mitokondriet.
    const mine = new Set(['pyruvate-oxidation', 'tca-cycle', 'anaplerosis'])

    function boxes(scale: number): { what: string; box: Box; mine: boolean }[] {
      const out: { what: string; box: Box; mine: boolean }[] = []
      for (const node of map.nodes.values()) {
        const metabolite = graph.metabolites.get(node.metabolite)
        if (!metabolite) continue
        const { name, abbr } = stationTexts(metabolite)
        const own = mine.has(node.owner)
        out.push({ what: `stasjon ${node.key}`, box: stationBox(node, scale), mine: own })
        // Stasjoner med strukturformel har navnet over tegningen på innerste nivå. Det
        // dekkes av tests/layout.test.ts. Her regnes navnet ved stasjonen, med forkortelsen.
        const text = abbr ? `${name} ${abbr}` : name
        out.push({ what: `navn ${node.key}`, box: stationLabelBox(node, text, scale), mine: own })
      }
      for (const port of map.ports) {
        out.push({
          what: `stubb ${port.from} → ${port.toPathway}`,
          box: portLabelBox(port, scale),
          mine: mine.has(port.owner),
        })
      }
      for (const view of edgeViews) {
        const { edge } = view
        const own = mine.has(edge.pathway)
        const r = GLYPH.badgeRadius * scale
        out.push({
          what: `trinnummer ${edge.reaction}`,
          box: { x: edge.mid.x - r, y: edge.mid.y - r, w: 2 * r, h: 2 * r },
          mine: own,
        })
        if (view.block) {
          out.push({
            what: `enzym ${edge.reaction}`,
            box: enzymeBlockBox(edge, view.block, scale),
            mine: own,
          })
        }
        cofactorBoxes(edge, view.inText, view.outText, scale).forEach((box, i) =>
          out.push({ what: `kofaktor ${edge.reaction} ${i}`, box, mine: own }),
        )
        if (view.complex) {
          out.push({
            what: `kompleks ${edge.reaction}`,
            box: complexBox(edge, view.complex, scale),
            mine: own,
          })
        }
      }
      return out
    }

    test.each([1.3, 1.2, 1.1, 1, 0.9, 0.76, 0.72, 0.68])(
      'etikettskala %s: ingenting ved ringen, PDH eller anaplerosen overlapper',
      (scale) => {
        const all = boxes(scale)
        const found: string[] = []
        for (let i = 0; i < all.length; i++) {
          for (let j = i + 1; j < all.length; j++) {
            if (!all[i].mine && !all[j].mine) continue
            if (boxesOverlap(all[i].box, all[j].box, 2 * scale)) {
              found.push(`${all[i].what} × ${all[j].what}`)
            }
          }
        }
        expect(found).toEqual([])
      },
    )
  })

  describe('tekstene dekker ingen strek', () => {
    test.each(SCALES)('etikettskala %s: navn, enzymnavn, kofaktorer og stubbtekster', (scale) => {
      const mine = new Set(['pyruvate-oxidation', 'tca-cycle', 'anaplerosis'])
      const texts: { what: string; box: Box; own?: string }[] = []
      for (const node of map.nodes.values()) {
        const metabolite = graph.metabolites.get(node.metabolite)
        if (!metabolite || !mine.has(node.owner)) continue
        const { name, abbr } = stationTexts(metabolite)
        const text = abbr ? `${name} ${abbr}` : name
        texts.push({ what: `navn ${node.key}`, box: stationLabelBox(node, text, scale) })
      }
      for (const port of map.ports) {
        if (!mine.has(port.owner)) continue
        const what = `stubben ${port.from} → ${port.toPathway}`
        texts.push({ what: `teksten til ${what}`, box: portLabelBox(port, scale), own: what })
      }
      for (const view of edgeViews) {
        const { edge } = view
        if (!mine.has(edge.pathway)) continue
        if (view.block) {
          texts.push({
            what: `enzym ${edge.reaction}`,
            box: enzymeBlockBox(edge, view.block, scale),
          })
        }
        cofactorBoxes(edge, view.inText, view.outText, scale).forEach((box, i) =>
          texts.push({ what: `kofaktor ${edge.reaction} ${i}`, box }),
        )
      }
      const found: string[] = []
      // En strek er opptil 3,4 etikettenheter bred. Litt luft i tillegg.
      const pad = 4 * scale
      for (const line of lines()) {
        for (const text of texts) {
          if (text.own === line.what) continue
          const { x, y, w, h } = text.box
          const hit = line.points.some(
            (p) => p.x > x - pad && p.x < x + w + pad && p.y > y - pad && p.y < y + h + pad,
          )
          if (hit) found.push(`${text.what} ligger over ${line.what}`)
        }
      }
      expect(found).toEqual([])
    })
  })

  describe('nivået «vei»: navn og stubbtekster dekker ingen strek', () => {
    test('der etikettene er størst (hele veien i vinduet)', () => {
      const scale = MID_LABEL_SCALE
      const mine = new Set(['pyruvate-oxidation', 'tca-cycle', 'anaplerosis'])
      const texts: { what: string; box: Box; own?: string }[] = []
      for (const node of map.nodes.values()) {
        const metabolite = graph.metabolites.get(node.metabolite)
        if (!metabolite || !mine.has(node.owner)) continue
        // Forkortelsen vises ikke på dette nivået.
        const box = stationLabelBox(node, stationTexts(metabolite).name, scale)
        texts.push({ what: `navn ${node.key}`, box })
      }
      for (const port of map.ports) {
        if (!mine.has(port.owner)) continue
        const what = `stubben ${port.from} → ${port.toPathway}`
        texts.push({ what: `teksten til ${what}`, box: portLabelBox(port, scale), own: what })
      }
      const found: string[] = []
      const pad = 2 * scale
      for (const line of lines()) {
        for (const text of texts) {
          if (text.own === line.what) continue
          const { x, y, w, h } = text.box
          const hit = line.points.some(
            (p) => p.x > x - pad && p.x < x + w + pad && p.y > y - pad && p.y < y + h + pad,
          )
          if (hit) found.push(`${text.what} ligger over ${line.what}`)
        }
      }
      expect(found).toEqual([])
    })
  })

  describe('veinavnene på kartet', () => {
    const names = buildPathwayNames(graph)
    const nameOf = (pathway: string) => {
      const name = names.find((n) => n.pathway === pathway)
      if (!name) throw new Error(`${pathway} har ikke noe navn på kartet`)
      return name
    }

    test('sitronsyresyklusen har navnet midt i ringen, med en rundpil som går med klokken', () => {
      const name = nameOf('tca-cycle')
      expect(name).toMatchObject({ x: ring.x, y: ring.y, text: 'sitronsyresyklusen' })
      expect(name.spin).toEqual({ clockwise: true })
    })

    test('veiene som møtes ved pyruvat i matriks, har hvert sitt navn', () => {
      // Tre trinn nummer 1 står tett her (bæreren, pyruvatkarboksylase og sitratsyntase).
      // Navnene sier hvilken vei hvert av dem hører til.
      expect(nameOf('pyruvate-oxidation').text).toBe('oksidativ dekarboksylering av pyruvat')
      expect(nameOf('anaplerosis').text).toBe('anaplerose')
      expect(nameOf('pyruvate-oxidation').spin).toBeNull()
    })

    test('rundpilen er en bue med klokken, og snur når syklusen går mot klokken', () => {
      const r = PATHWAY_NAME.spinRadius
      expect(spinPaths(true).arc).toMatch(new RegExp(`A ${r} ${r} 0 1 1 `))
      expect(spinPaths(false).arc).toMatch(new RegExp(`A ${r} ${r} 0 1 0 `))
      // Rundpilen står over teksten, ikke oppå den.
      expect(spinCentreY() + r).toBeLessThan(-PATHWAY_NAME.line / 2)
    })

    test('navnene dekker ingen strek, stasjon, trinnummer eller annen tekst i nivået «vei»', () => {
      for (const scale of [MID_LABEL_SCALE, 2.5, NEAR_LABEL_SCALE]) {
        const others: { what: string; box: Box }[] = []
        for (const station of stationViews) {
          if (station.ghost) continue
          others.push({ what: `stasjonen ${station.key}`, box: stationBox(station.node, scale) })
          others.push({
            what: `navnet ${station.key}`,
            box: stationLabelBox(station.node, station.name, scale),
          })
        }
        for (const port of map.ports) {
          others.push({
            what: `teksten til stubben ${port.from} → ${port.toPathway}`,
            box: portLabelBox(port, scale),
          })
        }
        for (const edge of map.edges) {
          const r = GLYPH.badgeRadius * scale
          others.push({
            what: `trinnummeret ${edge.reaction}`,
            box: { x: edge.mid.x - r, y: edge.mid.y - r, w: 2 * r, h: 2 * r },
          })
        }
        const found: string[] = []
        for (const name of names) {
          const box = pathwayNameBox(name, scale)
          for (const other of others) {
            if (boxesOverlap(box, other.box)) found.push(`${name.pathway} dekker ${other.what}`)
          }
          for (const line of lines()) {
            const hit = line.points.some(
              (q) => q.x > box.x && q.x < box.x + box.w && q.y > box.y && q.y < box.y + box.h,
            )
            if (hit) found.push(`${name.pathway} ligger over ${line.what}`)
          }
          for (let i = names.indexOf(name) + 1; i < names.length; i++) {
            if (boxesOverlap(box, pathwayNameBox(names[i], scale))) {
              found.push(`${name.pathway} dekker ${names[i].pathway}`)
            }
          }
        }
        expect(found, `ved ${scale}`).toEqual([])
      }
    })

    test('lenger inne står bare rundpilen igjen, klar av enzymnavnene inne i ringen', () => {
      const name = nameOf('tca-cycle')
      for (const scale of SCALES) {
        const box = pathwayNameBox(name, scale, false)
        for (const edge of ringEdges) {
          const view = viewOf(edge.reaction)
          if (!view.block) continue
          expect(
            boxesOverlap(box, enzymeBlockBox(edge, view.block, scale)),
            `${edge.reaction} ved ${scale}`,
          ).toBe(false)
        }
      }
    })
  })

  describe('reguleringsmerkene', () => {
    test('bredden følger teksten: store bokstaver er bredere enn små', () => {
      expect(chipTextWidth('NADH')).toBeGreaterThan(chipTextWidth('nadh'))
      expect(chipTextWidth('sitrat')).toBeLessThan(chipTextWidth('NADH') * 1.1)
      expect(chipWidth('suksinyl-CoA')).toBeGreaterThan(chipWidth('sitrat') + 25)
      // Et merke er aldri smalere enn skiven med tegnet og luften rundt.
      expect(chipWidth('')).toBe(GLYPH.chipTextX + 9)
    })

    test('merkene i en rad står med luft mellom seg', () => {
      for (const view of edgeViews) {
        const rows = new Map<number, typeof view.chips>()
        for (const chip of view.chips) rows.set(chip.y, [...(rows.get(chip.y) ?? []), chip])
        for (const row of rows.values()) {
          const sorted = [...row].sort((a, b) => a.x - b.x)
          for (let i = 1; i < sorted.length; i++) {
            const gap = sorted[i].x - (sorted[i - 1].x + sorted[i - 1].w)
            expect(gap, view.reaction.id).toBeGreaterThanOrEqual(GLYPH.chipGap - 0.01)
          }
        }
      }
    })
  })

  describe('pyruvat inn i mitokondriet', () => {
    const matrixBox = world?.compartments.matrix?.rect
    if (!matrixBox) throw new Error('matriks mangler form')
    // Membranene slik de er TEGNET (layout/cell.yaml), ikke de logiske boksene i world.yaml.
    const art = cellArtFor(graph)?.art
    if (!art) throw new Error('celletegningen lar seg ikke bygge')
    /** x der midtlinjen til en av membranene i det store mitokondriet krysser høyden y, vest for ringen. */
    const crossing = (group: 'mito-outer' | 'mito-inner', y: number): number => {
      const membrane = art.groups[group].find((m) => !m.mini)
      if (!membrane) throw new Error(`${group} mangler`)
      const xs: number[] = []
      membrane.pts.forEach((a, i) => {
        const b = membrane.pts[(i + 1) % membrane.pts.length]
        if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) {
          xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
        }
      })
      return Math.min(...xs.filter((x) => x < ring.x))
    }
    const lineY = nodeOf(map, 'pyruvate@matrix').y
    const outerX = crossing('mito-outer', lineY)
    const innerX = crossing('mito-inner', lineY)

    test('linjen går fra pyruvat i cytosol, over begge membranene, til pyruvat i matriks', () => {
      const edge = edgeOf(map, 'pyruvate-carrier')
      expect(edge).toMatchObject({ from: 'pyruvate', to: 'pyruvate@matrix', number: 1 })
      expect(edge.pathway).toBe('pyruvate-oxidation')
      const from = nodeOf(map, 'pyruvate')
      const to = nodeOf(map, 'pyruvate@matrix')
      // Én rett, vannrett strek.
      expect(edge.d).toBe(`M ${from.x} ${from.y} L ${to.x} ${to.y}`)
      expect(from.y).toBe(to.y)
      // Starter utenfor den tegnede ytre membranen og ender innenfor den indre.
      expect(outerX).toBeLessThan(innerX)
      expect(from.x).toBeLessThan(outerX - 100)
      expect(to.x).toBeGreaterThan(innerX + 100)
      expect(to.y).toBeGreaterThan(matrixBox[1])
      expect(to.y).toBeLessThan(matrixBox[1] + matrixBox[3])
      // Pilhodet og stasjonen i matriks står godt klar av membranen.
      const head = viewOf('pyruvate-carrier').heads[0]
      for (const scale of SCALES) {
        const reach = head.offset * scale + 40 * scale
        expect(to.x - reach, `ved ${scale}`).toBeGreaterThan(innerX + art.thickness / 2)
      }
    })

    test('trinnummeret for bæreren står på den tegnede indre membranen', () => {
      const edge = edgeOf(map, 'pyruvate-carrier')
      // Midt på membranbåndet, slik det er tegnet i layout/cell.yaml.
      expect(Math.abs(edge.mid.x - innerX)).toBeLessThan(3)
      expect(graph.reactions.get('pyruvate-carrier')?.compartment).toBe('imm')
      // Trinnet frakter pyruvat over membranen og tegnes derfor på den.
      expect(viewOf('pyruvate-carrier').onMembrane).toBe(true)
      // H⁺ følger med inn: buen starter på utsiden av membranen og ender på innsiden.
      const arc = cofactorArc(edge)
      expect(edge.mid.x + arc.start.x).toBeLessThan(innerX)
      expect(edge.mid.x + arc.end.x).toBeGreaterThan(innerX)
      expect(viewOf('pyruvate-carrier')).toMatchObject({ inText: 'H⁺', outText: 'H⁺' })
    })

    test('pyruvat har to stasjoner, og hver vei bruker den i sitt kompartment', () => {
      const cytosol = nodeOf(map, 'pyruvate')
      const matrix = nodeOf(map, 'pyruvate@matrix')
      expect(matrix).toMatchObject({ metabolite: 'pyruvate', compartment: 'matrix' })
      expect(matrix.owner).toBe('pyruvate-oxidation')
      expect(edgeOf(map, 'pyruvate-kinase').to).toBe('pyruvate')
      expect(edgeOf(map, 'lactate-dehydrogenase').from).toBe('pyruvate')
      expect(edgeOf(map, 'pyruvate-dehydrogenase').from).toBe('pyruvate@matrix')
      expect(edgeOf(map, 'pyruvate-carboxylase').from).toBe('pyruvate@matrix')
      expect(Math.hypot(cytosol.x - matrix.x, cytosol.y - matrix.y)).toBeGreaterThan(1000)
    })

    test('en metabolitt med to stasjoner vises på den nærmeste', () => {
      const ref = { kind: 'metabolite', id: 'pyruvate' } as const
      const cytosol = nodeOf(map, 'pyruvate')
      const matrix = nodeOf(map, 'pyruvate@matrix')
      // Uten utgangspunkt: stasjonen som har metabolittens id som nøkkel.
      expect(targetOf(graph, map, ref)).toMatchObject({ x: cytosol.x, y: cytosol.y })
      expect(targetOf(graph, map, ref, { x: ring.x, y: ring.y })).toMatchObject({
        x: matrix.x,
        y: matrix.y,
      })
      expect(targetOf(graph, map, ref, { x: 0, y: 0 })).toMatchObject({ x: cytosol.x })
      // Strukturformelen som hører til valget, er den ved samme stasjon.
      const near = (point: { x: number; y: number }) =>
        selectionDrawings(stationViews, undefined, ref, point).map((s) => s.node.key)
      expect(near({ x: ring.x, y: ring.y })).toEqual(['pyruvate@matrix'])
      expect(near({ x: 0, y: 0 })).toEqual(['pyruvate'])
      expect(selectionDrawings(stationViews, undefined, ref).map((s) => s.node.key)).toEqual([
        'pyruvate',
      ])
    })

    test('ingen stubb står igjen der veien den peker på, nå er tegnet fra samme stasjon', () => {
      for (const port of map.ports) {
        // En stubb fra veiens egen stiplede kopi står med vilje: kopien er langt fra
        // stasjonen (fruktose-6-fosfat fra pentosefosfatveien «til glykolysen»).
        if (map.ghosts.some((g) => g.owner === port.owner && g.key === port.from)) continue
        const drawn = map.edges.some(
          (e) => e.pathway === port.toPathway && e.nodes.includes(port.from),
        )
        expect(drawn, `${port.from} → ${port.toPathway}`).toBe(false)
      }
      expect(map.ports.filter((p) => p.toPathway === 'pyruvate-oxidation')).toEqual([])
    })
  })

  describe('PDH-komplekset og pyruvatkarboksylase', () => {
    test('PDH er ett trinn fra stasjon til stasjon, på linje med pyruvat fra cytosol', () => {
      const edge = edgeOf(map, 'pyruvate-dehydrogenase')
      expect(edge).toMatchObject({ from: 'pyruvate@matrix', to: 'acetyl-coa', number: 2 })
      expect(edge.branches).toEqual([])
      const from = nodeOf(map, 'pyruvate@matrix')
      const to = nodeOf(map, 'acetyl-coa')
      expect(edge.d).toBe(`M ${from.x} ${from.y} L ${to.x} ${to.y}`)
      expect(from.y).toBe(nodeOf(map, 'pyruvate').y)
      expect(to.y).toBe(from.y)
      expect(viewOf('pyruvate-dehydrogenase').irreversible).toBe(true)
    })

    test('tegnet for komplekset viser E1, E2 og E3 med de fem koenzymene fra innholdet', () => {
      const view = viewOf('pyruvate-dehydrogenase')
      const glyph = view.complex
      if (!glyph) throw new Error('PDH-komplekset har ikke noe tegn')
      const pdh = graph.enzymes.get('pyruvate-dehydrogenase-enzyme')
      expect(glyph.units.map((u) => u.label)).toEqual(pdh?.subunits.map((s) => s.name.abbr))
      expect(glyph.units.map((u) => u.label)).toEqual(['E1', 'E2', 'E3'])
      expect(glyph.units.flatMap((u) => u.cofactors)).toHaveLength(5)
      expect(glyph.units.map((u) => u.cofactors.length)).toEqual(
        pdh?.subunits.map((s) => s.cofactors.length),
      )
      // Koenzymene står på motsatt side av enzymnavnet.
      expect(glyph.below).toBe(view.edge.normal.y < 0)
    })

    test('tegnet står på sporet mellom pyruvat og trinnummeret, klar av begge', () => {
      const view = viewOf('pyruvate-dehydrogenase')
      const { edge } = view
      if (!view.complex) throw new Error('PDH-komplekset har ikke noe tegn')
      expect(edge.lead.y).toBe(edge.mid.y)
      expect(edge.lead.x).toBeCloseTo((edge.start.x + edge.mid.x) / 2)
      for (const scale of SCALES) {
        const box = complexBox(edge, view.complex, scale)
        const station = stationBox(nodeOf(map, edge.from), scale)
        expect(box.x, `ved ${scale}`).toBeGreaterThan(station.x + station.w + 8 * scale)
        // Kofaktorbuen ved trinnummeret starter arcHalfWide før midten på et vannrett spor.
        expect(box.x + box.w, `ved ${scale}`).toBeLessThan(
          edge.mid.x - (GLYPH.arcHalfWide + 8) * scale,
        )
      }
    })

    test('bare komplekser med delenzymer og plass får tegnet', () => {
      const drawn = edgeViews.filter((v) => v.complex !== null).map((v) => v.reaction.id)
      expect(drawn).toEqual(['pyruvate-dehydrogenase'])
      // α-ketoglutaratdehydrogenase er også et kompleks, men ligger på ringen.
      const akgdh = viewOf('alpha-ketoglutarate-dehydrogenase')
      expect(akgdh.enzyme?.kind).toBe('multienzyme-complex')
      expect(complexGlyph(akgdh.edge, akgdh.enzyme)).toBeNull()
    })

    test('pyruvatkarboksylase går fra pyruvat i matriks til oksaloacetat, vest for ringen', () => {
      const edge = edgeOf(map, 'pyruvate-carboxylase')
      expect(edge).toMatchObject({ from: 'pyruvate@matrix', to: 'oxaloacetate' })
      expect(edge.pathway).toBe('anaplerosis')
      const points = samplePath(edge.d)
      // Rett ned fra pyruvat, og vannrett inn til oksaloacetat fra vest.
      expect(edge.start.angle).toBe(90)
      expect(edge.end.angle).toBeCloseTo(0, 1)
      // Sporet holder seg utenfor ringen, og under PDH-linjen etter hjørnet.
      for (const p of points) expect(fromCentre(p)).toBeGreaterThanOrEqual(ring.r - 0.5)
      // Den vannrette delen ligger i korridoren som er holdt av til veien.
      const zone = zoneOf('anaplerosis')
      expect(edge.mid.y).toBeGreaterThan(zone.y)
      expect(edge.mid.y).toBeLessThan(zone.y + zone.h)
      expect(edge.mid.x).toBeGreaterThan(zone.x)
      expect(edge.mid.x).toBeLessThan(zone.x + zone.w)
    })
  })

  describe('nivået «celle»', () => {
    const zones = buildZoneViews(graph, map)

    test('de tre nye veiene er aktive og har kort med navn og nettoligning', () => {
      const card = (id: string) => {
        const zone = zones.find((z) => z.pathway.id === id)
        if (!zone) throw new Error(`${id} har ikke noe område`)
        return { planned: zone.planned, title: zone.title, sub: zone.sub }
      }
      expect(card('pyruvate-oxidation')).toEqual({
        planned: false,
        title: 'oksidativ dekarboksylering av pyruvat',
        sub: 'pyruvat → acetyl-CoA',
      })
      expect(card('tca-cycle')).toEqual({
        planned: false,
        title: 'sitronsyresyklusen',
        sub: 'acetyl-CoA → 2 CO₂',
      })
      expect(card('anaplerosis').sub).toBe('pyruvat → oksaloacetat')
    })

    test('et langt veinavn brytes over to linjer på kortet, et kort står på én', () => {
      expect(cardTitleLines('sitronsyresyklusen')).toEqual(['sitronsyresyklusen'])
      expect(cardTitleLines('oksidativ dekarboksylering av pyruvat')).toEqual([
        'oksidativ dekarboksylering',
        'av pyruvat',
      ])
      // Uten mellomrom er det ingenting å bryte ved.
      expect(cardTitleLines('a'.repeat(40))).toHaveLength(1)
      // Kort med én linje har samme mål som før. To linjer gjør kortet én linje høyere.
      expect(cardMetrics(1, true)).toEqual({ height: 46, titleY: [-8], subY: 10 })
      expect(cardMetrics(1, false)).toMatchObject({ height: 30, titleY: [0] })
      expect(cardMetrics(2, true).height).toBe(63)
      const pdh = zones.find((z) => z.pathway.id === 'pyruvate-oxidation')
      const tca = zones.find((z) => z.pathway.id === 'tca-cycle')
      expect(pdh?.titleLines).toHaveLength(2)
      expect(tca?.titleLines).toHaveLength(1)
      // Bredden følger den lengste linjen, ikke hele navnet.
      expect(pdh?.cardWidth).toBeLessThan(260)
    })

    test('hele cellen på en bærbar skjerm: kortene til alle de store veiene vises', () => {
      // 1280 × 720 viser hele cellen i skala 0,126 (se fitWorld i MapCanvas).
      const shown = (k: number) =>
        shownCards(zones, farScale(k)).map((card) => zones[card.index].pathway.id)
      for (const k of [0.126, 0.163, 0.2]) {
        expect(shown(k), `skala ${k}`).toEqual(
          expect.arrayContaining(['glycolysis', 'pyruvate-oxidation', 'tca-cycle']),
        )
      }
      // Kortene som vises, ligger aldri oppå hverandre.
      for (const k of [0.05, 0.08, 0.126, 0.163, 0.21]) {
        const boxes = shownCards(zones, farScale(k)).map((card) => card.box)
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            expect(boxesOverlap(boxes[i], boxes[j]), `skala ${k}`).toBe(false)
          }
        }
      }
    })

    test('hver bygget vei har alltid et kort, også når kortene må flyttes fra hverandre', () => {
      // Et delområde av en større vei (within i world.yaml) har ikke eget kort: kortet til
      // den større veien er inngangen (oksidativ fosforylering, og malat-aspartat-skyttelen
      // for hjørnet med de to skytlene).
      const built = zones
        .filter((zone) => zone.card)
        .map((zone) => zone.pathway.id)
        .sort()
      // Det samme gjelder variantene av glukoneogenesen og det ekstra området for trinnet
      // i ER-lumen (partOf): kortet til glukoneogenesen er inngangen.
      const parts = zones.filter((zone) => zone.pathway.status === 'active' && !zone.card)
      expect(parts.map((zone) => zone.pathway.id).sort()).toEqual([
        // Acetonet ligger i området til ketogenesen (within), og aktiveringen og
        // karnitinskyttelen hører til β-oksidasjonen (partOf).
        'acetone-formation',
        'atp-synthesis',
        'carnitine-shuttle',
        'fatty-acid-activation',
        'gluconeogenesis',
        'gluconeogenesis-from-alanine',
        'gluconeogenesis-from-glycerol',
        'gluconeogenesis-from-lactate',
        'glycerol-3-phosphate-shuttle',
        // Glykogenmetabolismen: syntesen, avgreningen og leverens vei ligger i området til
        // glykogenolysen (within), og glykogenolysen har et ekstra område (partOf).
        'glycogen-debranching',
        'glycogenesis',
        'glycogenolysis',
        'glycogenolysis-liver',
        'oxphos-succinate',
        // Pentosefosfatveien: de to fasene ligger i området til hele veien (within).
        'pentose-phosphate-non-oxidative-phase',
        'pentose-phosphate-oxidative-phase',
        'uncoupling',
      ])
      expect(built).toEqual(expect.arrayContaining(['gluconeogenesis', 'f26bp-regulation']))
      expect(built).toEqual(expect.arrayContaining(['malate-aspartate-shuttle', 'oxphos']))
      expect(built).toEqual(
        expect.arrayContaining(['anaplerosis', 'glycolysis', 'pyruvate-oxidation', 'tca-cycle']),
      )
      // 1280 × 720 viser hele cellen i skala 0,126, og en telefon i 0,051. Kortet er
      // inngangen til veien, så ingen av dem får falle bort.
      for (const k of [0.051, 0.08, 0.126, 0.163, 0.2]) {
        const cards = shownCards(zones, farScale(k))
        const shown = cards.map((card) => zones[card.index].pathway.id).sort()
        expect(shown, `skala ${k}`).toEqual(built)
        for (let i = 0; i < cards.length; i++) {
          for (let j = i + 1; j < cards.length; j++) {
            expect(boxesOverlap(cards[i].box, cards[j].box), `skala ${k}`).toBe(false)
          }
        }
      }
    })

    test('ligger to kort oppå hverandre, står det for veien med flest trinn på plassen sin', () => {
      const moved = (k: number) =>
        new Map(shownCards(zones, farScale(k)).map((c) => [zones[c.index].pathway.id, c.dy]))
      // Anaplerosen har ett trinn og ligger tett inntil PDH og sitronsyresyklusen.
      const laptop = moved(0.126)
      expect(laptop.get('tca-cycle')).toBe(0)
      expect(laptop.get('pyruvate-oxidation')).toBe(0)
      expect(laptop.get('glycolysis')).toBe(0)
      // Kortet flyttes ned, ikke opp over navnet på matriks.
      expect(laptop.get('anaplerosis')).toBeGreaterThan(0)
      // På en smal skjerm er kortene store i forhold til cellen. Da flyttes også PDH.
      const phone = moved(0.051)
      expect(phone.get('tca-cycle')).toBe(0)
      expect(phone.get('pyruvate-oxidation')).toBeGreaterThan(0)
    })

    test('kortet til en vei dekker ikke navnet på matriks når hele cellen vises', () => {
      const at = world?.compartments.matrix?.labelAt
      if (!at) throw new Error('matriks har ikke noe navn på kartet')
      for (const k of [0.126, 0.163]) {
        // Kompartmentnavnet er omtrent 12 piksler høyt og står venstrestilt i labelAt.
        const scale = compartmentScale(k)
        const label = { x: at[0], y: at[1] - 7 * scale, w: 170 * scale, h: 14 * scale }
        for (const card of shownCards(zones, farScale(k))) {
          expect(boxesOverlap(card.box, label), zones[card.index].pathway.id).toBe(false)
        }
      }
    })

    test('en syklus uten hovedprodukt viser stoffene karbonet ender i', () => {
      // Ringen går i null, så det eneste hovedstoffet i regnskapet er acetyl-CoA.
      expect(mainEquation(graph, 'tca-cycle')).toBe('acetyl-CoA → 2 CO₂')
      // Veier som har hovedstoffer på begge sider, står som før.
      expect(mainEquation(graph, 'glycolysis')).toBe('glukose → 2 pyruvat')
      expect(mainEquation(graph, 'pyruvate-oxidation')).toBe('pyruvat → acetyl-CoA')
    })

    test('områdene til de nye veiene ligger i riktig kompartment', () => {
      const matrix = world?.compartments.matrix?.rect
      const outer = world?.compartments.omm?.rect
      if (!matrix || !outer) throw new Error('mitokondriet mangler form')
      const inside = (box: Box, rect: readonly number[]) =>
        box.x >= rect[0] &&
        box.y >= rect[1] &&
        box.x + box.w <= rect[0] + rect[2] &&
        box.y + box.h <= rect[1] + rect[3]
      for (const id of ['tca-cycle', 'pyruvate-oxidation', 'anaplerosis', 'ketogenesis']) {
        expect(inside(zoneOf(id), matrix), id).toBe(true)
      }
      // Fettsyresyntesen skjer i cytosol: området ligger utenfor mitokondriet.
      const fat = zoneOf('fatty-acid-synthesis')
      expect(fat.y + fat.h).toBeLessThan(outer[1])
    })
  })
})
