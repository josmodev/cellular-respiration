// Tester for kartets plassering (src/derive/layout.ts) og zoomnivåene (src/map/lod.ts).
//
// Første del bruker små oppdiktede veier for å teste malene. Andre del kjører mot den
// ekte layouten under layout/ og sjekker at alt har en posisjon og at ingenting
// overlapper på nivåene der det vises.
import { describe, expect, test } from 'vitest'
import { cellArtFor, nearestOn } from '../src/cell/build'
import {
  arcClearance,
  type Box,
  boxesOverlap,
  cofactorArc,
  cofactorArcBox,
  cofactorBoxes,
  computeLayout,
  enzymeBlock,
  enzymeBlockBox,
  enzymeGap,
  GLYPH,
  isStraight,
  type MapLayout,
  type PlacedEdge,
  portLabelBox,
  stationBox,
  stationLabelBox,
  stationLabelPlacement,
  STRUCTURE,
  structureCaptionBox,
  structurePlacement,
  timesBox,
  unionBox,
} from '../src/derive/layout'
import { activePathways, pathwayMetabolites, pathwaySteps } from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { errorsOf, formatProblem } from '../src/model/problem'
import { layoutFileYaml, layoutYaml } from '../src/map/layoutMode'
import { complexBox, complexGlyph } from '../src/map/complex'
import {
  blockLines,
  blockRing,
  chipLabel,
  chipWidth,
  enzymeLineWidths,
  participantsText,
  stationTexts,
  stationTextWidth,
} from '../src/map/labels'
import {
  ARROW_STEPS,
  type ArrowStep,
  HEAD_KINDS,
  headPixels,
  visibleRange,
} from '../src/derive/arrows'
import {
  ATOM_LABEL_SCALE,
  ATOM_MIN_LABEL_SCALE,
  COMPACT_LIMIT,
  initialLod,
  initialStructureLod,
  LABEL_MAX_K,
  LABEL_MIN_K,
  labelScale,
  type Lod,
  LOD_LIMITS,
  LODS,
  MAX_ZOOM,
  MID_LABEL_SCALE,
  NEAR_LABEL_SCALE,
  nextLod,
  nextStructureLod,
  STRUCTURE_MAX_SIZE,
  structurePixels,
  STRUCTURES_MIN_K,
} from '../src/map/lod'
import {
  arcClearanceOf,
  arcParticipants,
  badgeBox,
  chipRegulations,
  pendantBoxes,
  buildEdgeViews,
  buildStationViews,
  drawingBox,
  edgeLabelsBox,
  proteinBoxes,
  headTriangle,
  selectionDrawings,
  stationStructure,
  structureEmphasis,
  MAP_STRUCTURE_MAX,
  mapStructureForm,
  structureReservedBox,
} from '../src/map/view'
import {
  loadStructures,
  STRUCTURE_FULL_PHOSPHATE_SIZE,
  STRUCTURE_MIN_SIZE,
  STRUCTURE_NUMBERS_SIZE,
  structureBox,
  structureDetail,
} from '../src/structure'

/* ---------- oppdiktet innhold for maltestene ---------- */

const BASE: RawFiles = {
  'content/compartments.yaml': `
- id: room
  name: { nb: rommet, en: room }
  kind: space
`,
  'content/metabolites.yaml': `
- { id: a, name: { nb: a, en: a }, kind: main }
- { id: b, name: { nb: b, en: b }, kind: main, hub: true }
- { id: c, name: { nb: c, en: c }, kind: main }
- { id: d, name: { nb: d, en: d }, kind: main }
`,
  'content/enzymes.yaml': `
- { id: ab-enzyme, name: { nb: ab-ase, en: ab-ase }, kind: enzyme, review: { status: draft } }
`,
  'content/reactions.yaml': `
- id: ab
  name: { nb: a til b, en: a to b }
  enzyme: ab-enzyme
  compartment: room
  participants:
    - { m: a, side: in, role: main }
    - { m: b, side: out, role: main }
  reversible: false
  core: { oneLiner: Første trinn. }
  review: { status: draft }
- id: bcd
  name: { nb: b til c og d, en: b to c and d }
  enzyme: null
  compartment: room
  participants:
    - { m: b, side: in, role: main }
    - { m: c, side: out, role: main }
    - { m: d, side: out, role: main }
  reversible: true
  core: { oneLiner: Andre trinn. }
  review: { status: draft }
`,
  'content/pathways.yaml': `
- id: down
  name: { nb: nedover, en: downward }
  status: active
  compartments: [room]
  steps:
    - { reaction: ab }
    - { reaction: bcd, times: 2 }
  net: { a: -1, b: -1, c: 2, d: 2 }
  review: { status: draft }
- id: elsewhere
  name: { nb: et annet sted, en: elsewhere }
  status: planned
  review: { status: draft }
`,
  'layout/world.yaml': `
size: [2000, 2000]
compartments:
  room: { rect: [0, 0, 2000, 2000] }
zones:
  - { pathway: elsewhere, rect: [1000, 0, 500, 500] }
`,
}

const LINEAR = `
pathway: down
origin: [400, 200]
template: { kind: linear, spacing: 200 }
chain: [a, b, c]
nodes:
  d: { beside: c, offset: [-300, 0], label: W }
ports:
  - { from: c, toPathway: elsewhere, at: [300, 400], label: til et annet sted }
`

function build(layoutFile: string, extra: RawFiles = {}) {
  const result = buildFromFiles({ ...BASE, 'layout/down.yaml': layoutFile, ...extra })
  expect(errorsOf(result.problems).map(formatProblem)).toEqual([])
  return { graph: result.graph, map: computeLayout(result.graph) }
}

function at(map: MapLayout, key: string): [number, number] {
  const node = map.nodes.get(key)
  if (!node) throw new Error(`noden «${key}» er ikke plassert`)
  return [node.x, node.y]
}

function edgeOf(map: MapLayout, reaction: string): PlacedEdge {
  const edge = map.edges.find((e) => e.reaction === reaction)
  if (!edge) throw new Error(`kanten «${reaction}» er ikke tegnet`)
  return edge
}

describe('maler', () => {
  test('linear: node i ligger i × spacing langs vinkelen, regnet fra origin', () => {
    const { map } = build(LINEAR)
    expect(at(map, 'a')).toEqual([400, 200])
    expect(at(map, 'b')).toEqual([400, 400])
    expect(at(map, 'c')).toEqual([400, 600])

    const sideways = build(LINEAR.replace('spacing: 200', 'angle: 0, spacing: 200')).map
    expect(at(sideways, 'b')).toEqual([600, 200])
    expect(at(sideways, 'c')).toEqual([800, 200])
  })

  test('beside og offset plasserer en sidenode ut fra en annen node', () => {
    const { map } = build(LINEAR)
    expect(at(map, 'd')).toEqual([100, 600])
    expect(map.nodes.get('d')?.label).toBe('W')
  })

  test('at erstatter malens posisjon, og offset legges til', () => {
    const { map } = build(LINEAR.replace('nodes:', 'nodes:\n  b: { at: [50, 60], offset: [1, 2] }'))
    expect(at(map, 'b')).toEqual([451, 262])
  })

  test('cycle: nodene fordeles jevnt på en sirkel fra startvinkelen', () => {
    const { map } = build(`
pathway: down
origin: [1000, 1000]
template: { kind: cycle, radius: 100 }
chain: [a, b, c, d]
`)
    expect(at(map, 'a')).toEqual([1000, 900]) // −90° = rett opp
    expect(at(map, 'b')).toEqual([1100, 1000]) // med klokken
    expect(at(map, 'c')).toEqual([1000, 1100])
    expect(at(map, 'd')).toEqual([900, 1000])
  })

  test('free: nodene står der at sier', () => {
    const { map } = build(`
pathway: down
origin: [100, 100]
template: { kind: free }
chain: [a, b, c]
nodes:
  a: { at: [0, 0] }
  b: { at: [200, 0] }
  c: { at: [200, 200] }
  d: { at: [400, 200] }
`)
    expect(at(map, 'c')).toEqual([300, 300])
    expect(at(map, 'd')).toEqual([500, 300])
  })

  test('knutepunkt (hub) hentes fra innholdet', () => {
    const { map } = build(LINEAR)
    expect(map.nodes.get('b')?.hub).toBe(true)
    expect(map.nodes.get('a')?.hub).toBe(false)
  })
})

describe('kanter', () => {
  test('en kant går fra substratnoden til produktnoden, med retning og midtpunkt', () => {
    const { map } = build(LINEAR)
    const edge = edgeOf(map, 'ab')
    expect(edge).toMatchObject({ from: 'a', to: 'b', number: 1, times: 1, showTimes: false })
    expect(edge.d).toBe('M 400 200 L 400 400')
    expect(edge.mid).toEqual({ x: 400, y: 300, angle: 90 })
    expect(edge.start.angle).toBe(90)
    expect(edge.end.angle).toBe(90)
  })

  test('side: right er høyre sett i reiseretningen (vest for en kant som går ned)', () => {
    const { map } = build(LINEAR)
    expect(edgeOf(map, 'ab').normal).toEqual({ x: -1, y: 0 })
    const flipped = build(LINEAR + 'edges:\n  ab: { side: left }\n').map
    expect(edgeOf(flipped, 'ab').normal).toEqual({ x: 1, y: 0 })
  })

  test('enzymeAt flytter midtpunktet langs kanten', () => {
    const { map } = build(LINEAR + 'edges:\n  ab: { enzymeAt: 0.25 }\n')
    expect(edgeOf(map, 'ab').mid).toMatchObject({ x: 400, y: 250 })
  })

  test('to hovedprodukter: sporet følger kjeden, og det andre produktet får en gren', () => {
    const { map } = build(LINEAR)
    const edge = edgeOf(map, 'bcd')
    expect(edge).toMatchObject({ from: 'b', to: 'c', times: 2, showTimes: true })
    expect(edge.branches).toHaveLength(1)
    const [branch] = edge.branches
    expect(branch).toMatchObject({ node: 'd', role: 'product' })
    // Grenen følger sporet fra substratstasjonen, deler seg fra det i sporets retning og
    // ender i noden, 135 enheter inn på sporet (standardverdien for forkAt).
    expect(branch.shared).toBe(135)
    expect(branch.d.startsWith('M 400 400 L 400 535 C 400 ')).toBe(true)
    expect(branch.d.endsWith(' 100 600')).toBe(true)
    expect(branch.length).toBeGreaterThan(135 + Math.hypot(300, 65))
    expect(branch.at).toMatchObject({ x: 100, y: 600 })
    // d ligger langt til siden, så grenen kommer inn på skrå: nedover og mot vest.
    expect(branch.at.angle).toBeGreaterThan(90)
    expect(branch.at.angle).toBeLessThanOrEqual(125)
    // Trinnummeret står på den felles delen, like før delingen.
    expect(edge.mid).toEqual({ x: 400, y: 505, angle: 90 })
    expect(edge.length).toBe(200)
    expect(edge.nodes).toEqual(['b', 'c', 'd'])
    expect(edge.box).toEqual({ x: 100, y: 400, w: 300, h: 200 })
  })

  test('route: arc gir en myk kurve som forlater og ankommer langs hovedretningen', () => {
    const { map } = build(`
pathway: down
origin: [400, 200]
template: { kind: linear, spacing: 200 }
chain: [a, b]
nodes:
  c: { at: [-200, 500] }
  d: { at: [200, 500] }
edges:
  bcd: { route: arc }
`)
    const edge = edgeOf(map, 'bcd')
    expect(edge.d).toBe('M 400 400 C 400 550 200 550 200 700')
    expect(edge.start.angle).toBe(90)
    expect(edge.end.angle).toBe(90)
  })

  test('en reaksjon som brukes i to veier tegnes én gang, for den første veien', () => {
    const pathways =
      BASE['content/pathways.yaml'] +
      `
- id: again
  name: { nb: en gang til, en: again }
  status: active
  compartments: [room]
  steps:
    - { reaction: ab }
  net: { a: -1, b: 1 }
  review: { status: draft }
`
    const { map } = build(LINEAR, {
      'content/pathways.yaml': pathways,
      'layout/again.yaml': 'pathway: again\norigin: [0, 0]\ntemplate: { kind: free }\n',
    })
    expect(map.edges.map((e) => e.reaction)).toEqual(['ab', 'bcd'])
    expect(edgeOf(map, 'ab').pathway).toBe('down')
  })

  test('stubber, områder og kompartmenter følger med ut', () => {
    const { map } = build(LINEAR)
    expect(map.ports).toEqual([
      {
        owner: 'down',
        from: 'c',
        toPathway: 'elsewhere',
        x1: 400,
        y1: 600,
        x2: 700,
        y2: 600,
        label: 'til et annet sted',
        dir: 'out',
      },
    ])
    expect(map.zones).toEqual([
      {
        pathway: 'elsewhere',
        box: { x: 1000, y: 0, w: 500, h: 500 },
      },
    ])
    expect(map.compartments.map((c) => c.id)).toEqual(['room'])
    expect(map.size).toEqual([2000, 2000])
    expect(map.box).toEqual({ x: 100, y: 200, w: 300, h: 400 })
  })

  test('layoutmodus: en flyttet node tar med seg nodene som står beside den', () => {
    const { graph } = build(LINEAR)
    const moved = computeLayout(graph, { c: [600, 900] })
    expect(at(moved, 'c')).toEqual([600, 900])
    expect(at(moved, 'd')).toEqual([300, 900])
    expect(at(moved, 'a')).toEqual([400, 200])
    expect(edgeOf(moved, 'bcd').d).toBe('M 400 400 L 600 900')
  })
})

describe('layoutmodus', () => {
  test('YAML-en for en flyttet node kan leses inn igjen som en gyldig layoutfil', () => {
    const { graph } = build(LINEAR + 'edges:\n  ab: { side: left }\n')
    const layout = graph.layout.pathways.get('down')
    if (!layout) throw new Error('mangler layout')
    const yaml = layoutFileYaml(layout, { c: [600, 900] })
    // Lokale koordinater: verdensposisjonen minus origin [400, 200].
    expect(yaml).toContain('c: {at: [200, 700]}')
    expect(yaml).toContain('d: {beside: c, offset: [-300, 0], label: W}')
    expect(yaml).toContain('ab: {side: left}')

    const again = buildFromFiles({ ...BASE, 'layout/down.yaml': yaml })
    expect(errorsOf(again.problems).map(formatProblem)).toEqual([])
    const map = computeLayout(again.graph)
    expect(at(map, 'c')).toEqual([600, 900])
    expect(at(map, 'd')).toEqual([300, 900])
    expect(map.ports).toHaveLength(1)
  })

  test('bare filene med flyttede noder tas med', () => {
    const { graph } = build(LINEAR)
    expect(layoutYaml(graph, {})).toBe('')
    expect(layoutYaml(graph, { a: [0, 0] }).startsWith('# layout/down.yaml\n')).toBe(true)
  })
})

describe('etiketter og tegn', () => {
  test('stasjonsnavnet står på den siden layouten sier', () => {
    const node = { hub: false }
    expect(stationLabelPlacement({ ...node, label: 'E' })).toMatchObject({ anchor: 'start', dy: 0 })
    expect(stationLabelPlacement({ ...node, label: 'W' })).toMatchObject({ anchor: 'end', dy: 0 })
    expect(stationLabelPlacement({ ...node, label: 'N' }).dy).toBeLessThan(0)
    expect(stationLabelPlacement({ ...node, label: 'S' }).dy).toBeGreaterThan(0)
    expect(stationLabelPlacement({ ...node, label: 'SE' })).toMatchObject({ anchor: 'start' })
    expect(stationLabelPlacement({ ...node, label: 'NW' })).toMatchObject({ anchor: 'end' })
    // Et knutepunkt er større, så navnet står lenger ut.
    expect(stationLabelPlacement({ hub: true, label: 'E' }).dx).toBeGreaterThan(
      stationLabelPlacement({ hub: false, label: 'E' }).dx,
    )
  })

  test('enzymblokken ligger til siden for en loddrett kant og over/under en vannrett', () => {
    const west = enzymeBlock({ x: -1, y: 0 }, [60, 100], [])
    expect(west.anchor).toBe('end')
    expect(west.x + west.w).toBe(-GLYPH.enzymeGap)
    expect(west.y).toBe(-west.h / 2)

    const east = enzymeBlock({ x: 1, y: 0 }, [60], [])
    expect(east).toMatchObject({ anchor: 'start', x: GLYPH.enzymeGap })

    const below = enzymeBlock({ x: 0, y: 1 }, [60], [])
    expect(below).toMatchObject({ anchor: 'middle', x: -30, y: GLYPH.enzymeGap })
    const above = enzymeBlock({ x: 0, y: -1 }, [60], [])
    expect(above.y + above.h).toBe(-GLYPH.enzymeGap)
  })

  test('reguleringsmerkene brytes i rader som ikke blir bredere enn grensen', () => {
    const block = enzymeBlock({ x: -1, y: 0 }, [60], [80, 80, 80, 80, 80])
    expect(block.chipRows.map((row) => row.length)).toEqual([2, 2, 1])
    for (const row of block.chipRows) {
      const width = row[row.length - 1].x + row[row.length - 1].w - row[0].x
      expect(width).toBeLessThanOrEqual(GLYPH.chipRowWidth)
      // høyrestilt mot kanten
      expect(row[row.length - 1].x + row[row.length - 1].w).toBe(-GLYPH.enzymeGap)
    }
    expect(block.chipRows.flat().map((c) => c.index)).toEqual([0, 1, 2, 3, 4])
  })

  test('kofaktorbuen står på motsatt side av enzymnavnet og legger seg inntil trinnummeret', () => {
    // Kant som går nedover, med enzymnavnet på vestsiden: buen står på østsiden.
    const arc = cofactorArc({ mid: { x: 0, y: 0, angle: 90 }, normal: { x: -1, y: 0 } })
    const inner = GLYPH.badgeRadius + GLYPH.arcGap
    expect(arc.touch).toEqual({ x: inner, y: 0 })
    expect(arc.start).toEqual({ x: inner + GLYPH.arcOut, y: -GLYPH.arcHalf }) // inn ovenfra
    expect(arc.end.y).toBe(GLYPH.arcHalf) // ut nedover
    expect(arc.end.x).toBeGreaterThan(arc.start.x) // pilspissen stikker litt lenger ut
    expect(arc.inLabel.anchor).toBe('start')
    expect(arc.outLabel.anchor).toBe('start')
    expect(arc.inLabel.dx).toBeGreaterThan(arc.start.x)
    // Hele buen går gjennom tangeringspunktet. Halvdelene starter eller slutter der.
    expect(arc.d.both).toContain(`${inner} 0`)
    expect(arc.d.both.startsWith(`M ${arc.start.x} ${arc.start.y} C`)).toBe(true)
    expect(arc.d.out.startsWith(`M ${inner} 0 C`)).toBe(true)
    expect(arc.d.in.startsWith(`M ${arc.start.x} ${arc.start.y} C`)).toBe(true)
    // Pilspissen ut peker bort fra sporet. «Bare inn» ender ved trinnummeret, mindre.
    expect(arc.head.out).toEqual({ ...arc.end, angle: 0 })
    expect(arc.head.in.angle).toBe(90)
    expect(arc.head.inScale).toBeLessThan(1)
  })

  test('kofaktorbuen gir plass til romben og er bredere over og under en vannrett kant', () => {
    const edge = { mid: { x: 0, y: 0, angle: 90 }, normal: { x: -1, y: 0 } }
    const plain = cofactorArc(edge, arcClearance(false))
    const rate = cofactorArc(edge, arcClearance(true))
    expect(arcClearance(true)).toBeGreaterThan(arcClearance(false))
    expect(rate.touch.x - plain.touch.x).toBeCloseTo(arcClearance(true) - arcClearance(false))
    // Kant mot vest med enzymnavnet over: buen henger under, og tekstene står under endene.
    const lying = cofactorArc({ mid: { x: 0, y: 0, angle: 180 }, normal: { x: 0, y: -1 } })
    expect(lying.start.x).toBe(GLYPH.arcHalfWide) // oppstrøms er mot øst
    expect(lying.end.x).toBe(-GLYPH.arcHalfWide)
    expect(lying.touch).toEqual({ x: 0, y: GLYPH.badgeRadius + GLYPH.arcGap })
    expect(lying.head.out.angle).toBe(90)
    expect(lying.inLabel.anchor).toBe('start')
    expect(lying.outLabel.anchor).toBe('end')
    expect(lying.inLabel.dy).toBeGreaterThan(lying.start.y)
  })
})

describe('zoomnivåer', () => {
  test('nivået følger skalaen', () => {
    expect(initialLod(0.1)).toBe('far')
    expect(initialLod(0.4)).toBe('mid')
    expect(initialLod(1)).toBe('near')
    expect(initialLod(MAX_ZOOM)).toBe('atom')
  })

  test('nivåene står i rekkefølge, og grensene stiger uten å overlappe', () => {
    expect(LODS).toEqual(['far', 'mid', 'near', 'atom'])
    const steps = [LOD_LIMITS.farMid, LOD_LIMITS.midNear, LOD_LIMITS.nearAtom]
    for (const [below, above] of steps) expect(below).toBeLessThan(above)
    for (let i = 1; i < steps.length; i++) expect(steps[i - 1][1]).toBeLessThan(steps[i][0])
    expect(LOD_LIMITS.nearAtom[1]).toBeLessThan(MAX_ZOOM)
  })

  test('hysterese: nivået endres ikke når skalaen svinger innenfor båndet', () => {
    for (const [limits, coarse, fine] of [
      [LOD_LIMITS.farMid, 'far', 'mid'],
      [LOD_LIMITS.midNear, 'mid', 'near'],
      [LOD_LIMITS.nearAtom, 'near', 'atom'],
    ] as const) {
      const [below, above] = limits
      const inside = [below + 0.001, (below + above) / 2, above - 0.001]
      for (const start of [coarse, fine] as Lod[]) {
        let lod = start
        for (let i = 0; i < 20; i++) {
          lod = nextLod(lod, inside[i % inside.length])
          expect(lod).toBe(start)
        }
      }
      // Utenfor båndet skifter det, og det skifter ikke tilbake før man er over på andre siden.
      expect(nextLod(coarse, above + 0.01)).toBe(fine)
      expect(nextLod(fine, below - 0.01)).toBe(coarse)
      expect(nextLod(nextLod(coarse, above + 0.01), above - 0.001)).toBe(fine)
    }
  })

  test('et stort hopp i skala går rett til riktig nivå', () => {
    expect(nextLod('far', 1)).toBe('near')
    expect(nextLod('far', MAX_ZOOM)).toBe('atom')
    expect(nextLod('near', 0.05)).toBe('far')
    expect(nextLod('atom', 0.05)).toBe('far')
    expect(nextLod('atom', 0.4)).toBe('mid')
    expect(nextLod('atom', 1)).toBe('near')
  })

  test('zoomknappene (× 1,4 per trykk) når innerste nivå fra en reaksjon i fokus', () => {
    // focusOn viser en reaksjon på skala 1. Derfra skal ett trykk gi strukturformlene,
    // og neste trykk stoppe helt inne.
    let lod: Lod = initialLod(1)
    expect(lod).toBe('near')
    let k = 1
    k = Math.min(k * 1.4, MAX_ZOOM)
    lod = nextLod(lod, k)
    expect(lod).toBe('atom')
    k = Math.min(k * 1.4, MAX_ZOOM)
    expect(k).toBe(MAX_ZOOM)
    expect(nextLod(lod, k)).toBe('atom')
    // og ut igjen
    expect(nextLod('atom', MAX_ZOOM / 1.4)).toBe('atom')
    expect(nextLod('atom', MAX_ZOOM / 1.4 / 1.4)).toBe('near')
  })

  test('etikettskalaen er sammenhengende og holder teksten like stor på skjermen i midten', () => {
    for (const k of [LABEL_MIN_K, 0.5, 1, LABEL_MAX_K]) {
      expect(labelScale(k) * k).toBeCloseTo(1)
    }
    expect(labelScale(0.1)).toBeCloseTo(MID_LABEL_SCALE)
    expect(labelScale(LABEL_MAX_K + 1e-9)).toBeCloseTo(labelScale(LABEL_MAX_K))
    // Langt inne vokser teksten på skjermen, men saktere enn kartet.
    expect(labelScale(4) * 4).toBeGreaterThan(1)
    expect(labelScale(4)).toBeLessThan(labelScale(LABEL_MAX_K))
  })
})

describe('strukturformler: nivået «atom» og detaljene i tegningene', () => {
  const [leave, enter] = LOD_LIMITS.nearAtom

  test('nivået «atom» finnes bare der tegningene er lesbare', () => {
    // Går man ut av nivået, er tegningene akkurat på grensen for å tegnes i det hele tatt.
    expect(structurePixels(leave)).toBeCloseTo(STRUCTURE_MIN_SIZE)
    expect(structureDetail(structurePixels(leave)).draw).toBe(true)
    // Kommer man inn i nivået, tegnes fosfatgruppene med alle atomene.
    expect(structurePixels(enter)).toBeCloseTo(STRUCTURE_FULL_PHOSPHATE_SIZE)
    expect(initialStructureLod(enter + 0.001).compactPhosphate).toBe(false)
  })

  test('zoomet helt inn er alt lesbart, også karbonnumrene', () => {
    expect(structurePixels(MAX_ZOOM)).toBeCloseTo(STRUCTURE_MAX_SIZE)
    expect(STRUCTURE_MAX_SIZE).toBeGreaterThanOrEqual(STRUCTURE_NUMBERS_SIZE)
    expect(STRUCTURE_MAX_SIZE).toBeLessThanOrEqual(36)
    expect(initialStructureLod(MAX_ZOOM)).toEqual({ compactPhosphate: false, showNumbers: true })
  })

  test('på vei inn følger detaljene grensene fra structureDetail()', () => {
    const coarse = { compactPhosphate: true, showNumbers: false }
    for (const px of [20, 21.9, 22, 24, 27.9, 28, 32]) {
      const k = px / STRUCTURE.bond
      const fresh = structureDetail(structurePixels(k))
      expect(nextStructureLod(coarse, k), `${px} px`).toEqual({
        compactPhosphate: fresh.compactPhosphate,
        showNumbers: fresh.showNumbers,
      })
    }
  })

  test('hysterese: på vei ut holder detaljene seg litt forbi grensen, og blinker ikke', () => {
    const fine = { compactPhosphate: false, showNumbers: true }
    const at = (px: number) => px / STRUCTURE.bond
    // Like under grensene står alt som før …
    expect(nextStructureLod(fine, at(STRUCTURE_NUMBERS_SIZE - 0.5)).showNumbers).toBe(true)
    expect(nextStructureLod(fine, at(STRUCTURE_FULL_PHOSPHATE_SIZE - 0.5)).compactPhosphate).toBe(
      false,
    )
    // … og et godt stykke under er de borte.
    expect(nextStructureLod(fine, at(STRUCTURE_NUMBERS_SIZE - 2)).showNumbers).toBe(false)
    expect(nextStructureLod(fine, at(STRUCTURE_FULL_PHOSPHATE_SIZE - 2)).compactPhosphate).toBe(
      true,
    )
    // Svinger skalaen rundt en grense, skifter tegningen høyst én gang.
    for (const [limit, detail] of [
      [STRUCTURE_FULL_PHOSPHATE_SIZE, 'compactPhosphate'],
      [STRUCTURE_NUMBERS_SIZE, 'showNumbers'],
    ] as const) {
      for (const start of [fine, { compactPhosphate: true, showNumbers: false }]) {
        let state = start
        let changes = 0
        for (let i = 0; i < 20; i++) {
          const next = nextStructureLod(state, at(limit + (i % 2 === 0 ? -0.3 : 0.3)))
          if (next[detail] !== state[detail]) changes += 1
          state = next
        }
        expect(changes, `${detail} ved ${limit} px`).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('plassering av strukturformler', () => {
  const node = (side: string, offset: [number, number] = [0, 0]) =>
    ({ x: 1000, y: 500, structureSide: side, structureOffset: offset }) as Parameters<
      typeof structurePlacement
    >[0]
  const W = 120
  const H = 80

  test('E og W: ved siden av stasjonen, midtstilt i høyden, med navnet over', () => {
    const east = structurePlacement(node('E'), W, H)
    expect(east.box).toEqual({ x: 1000 + STRUCTURE.gap, y: 500 - H / 2, w: W, h: H })
    expect(east.captionAnchor).toBe('start')
    expect(east.caption).toEqual({ x: east.box.x, y: east.box.y - STRUCTURE.captionGap })

    const west = structurePlacement(node('W'), W, H)
    expect(west.box.x + west.box.w).toBe(1000 - STRUCTURE.gap)
    expect(west.box.y).toBe(500 - H / 2)
    expect(west.captionAnchor).toBe('end')
    expect(west.caption.x).toBe(west.box.x + west.box.w)
  })

  test('N og S: midtstilt i bredden. Under stasjonen er det holdt av plass til navnet', () => {
    const north = structurePlacement(node('N'), W, H)
    expect(north.box.x).toBe(1000 - W / 2)
    expect(north.box.y + north.box.h).toBe(500 - STRUCTURE.gap)
    expect(north.captionAnchor).toBe('middle')
    expect(north.caption.x).toBe(1000)

    const south = structurePlacement(node('S'), W, H)
    expect(south.box.y).toBe(500 + STRUCTURE.rise + STRUCTURE.captionBand)
    expect(south.caption.y).toBeGreaterThan(500)
  })

  test('på skrå går tegningen klar av en stubb som går rett ut til siden', () => {
    for (const side of ['NE', 'SE', 'SW', 'NW']) {
      const placed = structurePlacement(node(side), W, H)
      const caption = structureCaptionBox(placed, 150, ATOM_LABEL_SCALE)
      // Verken tegningen eller navnet krysser den vannrette linjen gjennom stasjonen.
      const top = Math.min(placed.box.y, caption.y)
      const bottom = placed.box.y + placed.box.h
      expect(top > 500 || bottom < 500, side).toBe(true)
      // Og de står på riktig side i bredden.
      if (side.endsWith('E')) expect(placed.box.x).toBe(1000 + STRUCTURE.gap)
      else expect(placed.box.x + placed.box.w).toBe(1000 - STRUCTURE.gap)
    }
  })

  test('navnet på sitt største får plass i båndet som er holdt av over tegningen', () => {
    const placed = structurePlacement(node('S'), W, H)
    for (const height of [undefined, GLYPH.hiddenHeight]) {
      const caption = structureCaptionBox(placed, 150, ATOM_LABEL_SCALE, height)
      expect(caption.y + caption.h).toBeCloseTo(placed.box.y - STRUCTURE.captionGap)
      expect(caption.y).toBeGreaterThanOrEqual(placed.box.y - STRUCTURE.captionBand)
    }
  })

  test('offset flytter tegning og navn sammen', () => {
    const base = structurePlacement(node('E'), W, H)
    const moved = structurePlacement(node('E', [30, -12]), W, H)
    expect(moved.box.x - base.box.x).toBe(30)
    expect(moved.box.y - base.box.y).toBe(-12)
    expect(moved.caption.x - base.caption.x).toBe(30)
    expect(moved.caption.y - base.caption.y).toBe(-12)
  })

  test('uten innføring i layouten står tegningen på samme side som navnet', () => {
    const { map } = build(LINEAR)
    expect(map.nodes.get('a')?.structureSide).toBe('E')
    expect(map.nodes.get('d')?.structureSide).toBe('W')
    expect(map.nodes.get('d')?.structureOffset).toEqual([0, 0])
  })

  test('layouten kan velge side og forskyvning per node', () => {
    const { map } = build(
      LINEAR.replace(
        'd: { beside: c, offset: [-300, 0], label: W }',
        `d: { beside: c, offset: [-300, 0], label: W, structure: { side: SW, offset: [10, 20] } }
  b: { structure: { side: W } }`,
      ),
    )
    expect(map.nodes.get('d')?.structureSide).toBe('SW')
    expect(map.nodes.get('d')?.structureOffset).toEqual([10, 20])
    expect(map.nodes.get('b')?.structureSide).toBe('W')
    expect(map.nodes.get('b')?.label).toBe('E')
  })

  test('layoutmodus tar vare på plasseringen av strukturformelen', () => {
    const layout = LINEAR.replace(
      'd: { beside: c, offset: [-300, 0], label: W }',
      'd: { beside: c, offset: [-300, 0], label: W, structure: { side: SW, offset: [10, 20] } }',
    )
    const { graph } = build(layout)
    const file = graph.layout.pathways.get('down')
    if (!file) throw new Error('mangler layout')
    const untouched = layoutFileYaml(file, {})
    expect(untouched).toContain('structure: {side: SW, offset: [10, 20]}')
    const moved = layoutFileYaml(file, { d: [200, 700] })
    expect(moved).toContain('structure: {side: SW, offset: [10, 20]}')
    // En flyttet node beholder også siden mens den dras.
    const dragged = computeLayout(graph, { d: [200, 700] })
    expect(dragged.nodes.get('d')?.structureSide).toBe('SW')
  })

  test('molekyler uten forkortelser tegnes helt ut på kartet, store molekyler forkortet', () => {
    const { structures } = loadStructures()
    for (const structure of Object.values(structures)) {
      const form = mapStructureForm(structure)
      if (structure.abbreviations.length === 0) {
        expect(form, structure.id).toEqual({ abbreviation: 0, compactCarboxylate: false })
      }
    }
    // Koenzym A-delen er slått sammen til én boks ved stasjonene på kartet.
    for (const id of ['acetyl-coa', 'succinyl-coa']) {
      const form = mapStructureForm(structures[id])
      expect(form.abbreviation, id).toBeGreaterThan(0)
      const reserved = structureReservedBox(structures[id], form)
      expect(reserved.width, id).toBeLessThanOrEqual(MAP_STRUCTURE_MAX.width + 1.5)
      expect(reserved.height, id).toBeLessThanOrEqual(MAP_STRUCTURE_MAX.height + 1.5)
      const full = structureReservedBox(structures[id], {
        abbreviation: 0,
        compactCarboxylate: false,
      })
      expect(reserved.width, id).toBeLessThan(full.width)
    }
  })

  test('boksen som holdes av, rommer tegningen på alle detaljnivåer', () => {
    for (const structure of Object.values(loadStructures().structures)) {
      // Kartet tegner store molekyler forkortet (mapStructureForm), og holder av plass til det.
      const form = mapStructureForm(structure)
      const reserved = structureReservedBox(structure, form)
      for (const compactPhosphate of [false, true]) {
        for (const showNumbers of [false, true]) {
          for (const numbering of ['own', 'origin'] as const) {
            const box = structureBox(structure, {
              compactPhosphate,
              showNumbers,
              numbering,
              ...form,
            })
            expect(box.x, structure.id).toBeGreaterThanOrEqual(reserved.x - 1e-9)
            expect(box.y, structure.id).toBeGreaterThanOrEqual(reserved.y - 1e-9)
            expect(box.x + box.width, structure.id).toBeLessThanOrEqual(
              reserved.x + reserved.width + 1e-9,
            )
            expect(box.y + box.height, structure.id).toBeLessThanOrEqual(
              reserved.y + reserved.height + 1e-9,
            )
          }
        }
      }
    }
  })
})

/* ---------- den ekte layouten ---------- */

describe('layout/ (det ekte kartet)', () => {
  const { graph, problems } = loadGraph()
  const map = computeLayout(graph)
  const world = graph.layout.world

  const edgeViews = buildEdgeViews(graph, map)
  const cell = graph.layout.cell
  const art = cellArtFor(graph)?.art ?? null

  type Level = 'mid' | 'near' | 'atom'
  const LEVEL_SCALE: Record<Level, number> = {
    mid: MID_LABEL_SCALE,
    near: NEAR_LABEL_SCALE,
    atom: ATOM_LABEL_SCALE,
  }

  /**
   * Størrelsestrinnet pilene tegnes i ved en etikettskala. Helt ute i nivået «vei» er det
   * det minste trinnet. På hysteresens nedre grense kan det også være det vanlige.
   */
  const stepAt = (level: Level, scale: number): ArrowStep =>
    level !== 'mid' ? level : scale > labelScale(COMPACT_LIMIT[0]) ? 'compact' : 'mid'
  /** Største etikettskala på det vanlige trinnet i nivået «vei». */
  const MID_STEP_SCALE = labelScale(COMPACT_LIMIT[0])

  /**
   * Alt som har en tekst eller et tegn på et gitt nivå, som navngitte bokser. `scale` er
   * etikettskalaen (størst i ytterkanten av nivået, om ikke annet er oppgitt).
   */
  function boxes(
    level: Level,
    scale = LEVEL_SCALE[level],
    step = stepAt(level, scale),
  ): { what: string; box: Box }[] {
    const out: { what: string; box: Box }[] = []
    for (const node of map.nodes.values()) {
      const metabolite = graph.metabolites.get(node.metabolite)
      if (!metabolite) continue
      // Forkortelsen vises ikke på nivået «vei». Med `short: mid` står den der i stedet for navnet.
      const { name, abbr } = stationTexts(metabolite, node.short, level)
      const text = level !== 'mid' && abbr ? `${name} ${abbr}` : name
      out.push({ what: `stasjon ${node.key}`, box: stationBox(node, scale) })
      // På innerste nivå står navnet over strukturformelen, for stasjoner som har en.
      const structure = level === 'atom' ? stationStructure(node) : null
      if (structure) {
        const width = stationTextWidth(metabolite, true, node.short)
        out.push({ what: `strukturformel ${node.key}`, box: structure.placement.box })
        out.push({
          what: `navn ${node.key}`,
          box: structureCaptionBox(structure.placement, width, scale),
        })
        // Den blanke etiketten som står der når navnet er skjult, er høyere og kan være bredere.
        out.push({
          what: `blank etikett ${node.key}`,
          box: structureCaptionBox(
            structure.placement,
            GLYPH.hiddenWidth,
            scale,
            GLYPH.hiddenHeight,
          ),
        })
      } else if (!(step === 'compact' && node.glyph === 'granule')) {
        // Helt ute i nivået «vei» står glykogenkornet uten navn (map.css).
        out.push({ what: `navn ${node.key}`, box: stationLabelBox(node, text, scale) })
      }
    }
    for (const [i, port] of map.ports.entries()) {
      // To stubber som ender i samme punkt med samme tekst, er tegnet som én (begge
      // ketonlegemene ut av leveren): teksten står bare én gang.
      const merged = map.ports
        .slice(0, i)
        .some((p) => p.x2 === port.x2 && p.y2 === port.y2 && p.label === port.label)
      if (merged) continue
      out.push({ what: `stubb ${port.from} → ${port.toPathway}`, box: portLabelBox(port, scale) })
    }
    for (const edge of map.edges) {
      const pathwayStep = pathwaySteps(graph, edge.pathway).find(
        (s) => s.reaction.id === edge.reaction,
      )
      if (!pathwayStep) continue
      const rate = pathwayStep.reaction.flags.includes('rate-limiting')
      // Trinnummeret slik det tegnes på dette trinnet: størrelse, plass, eller skjult.
      const view = edgeViews.find((v) => v.reaction.id === edge.reaction)
      if (!view) throw new Error(`${edge.reaction} er ikke tegnet`)
      // Et enzym i en membran: tegnet på membranen og pilene tvers gjennom vises fra nivået
      // «vei», tekstene i endene av pilene fra nivået «reaksjon». Der tegnet står i stedet
      // for trinnummeret, er det ikke noe trinnummer.
      if (view.protein) {
        proteinBoxes(view.protein, scale, level !== 'mid').forEach((box, i) =>
          out.push({ what: `membranprotein ${edge.reaction} ${i}`, box }),
        )
      }
      if (view.showBadge) {
        out.push({ what: `trinnummer ${edge.reaction}`, box: badgeBox(view, step, scale) })
      }
      if (level === 'mid') continue
      if (edge.protein) {
        // Navnet står ved tegnet, og bare sidestoffene som ikke fraktes gjennom det,
        // står ved buen: begge deler regnes ut av kartet (view.ts).
        if (view.block) {
          out.push({ what: `enzym ${edge.reaction}`, box: enzymeBlockBox(edge, view.block, scale) })
        }
        cofactorBoxes(edge, view.inText, view.outText, scale, arcClearanceOf(view)).forEach(
          (box, i) => out.push({ what: `kofaktor ${edge.reaction} ${i}`, box }),
        )
        continue
      }
      if (pathwayStep.enzyme) {
        // Navnet, og karbonregnskapet under det der layouten ber om det (`carbons`).
        const text = blockLines(graph, edge, pathwayStep)
        const chips = chipRegulations(map, pathwayStep.reaction).map((r) =>
          chipWidth(chipLabel(graph, r)),
        )
        const block = enzymeBlock(
          edge.normal,
          enzymeLineWidths(text.lines, text.name),
          chips,
          enzymeGap(rate),
          blockRing(edge),
          text.name,
        )
        out.push({ what: `enzym ${edge.reaction}`, box: enzymeBlockBox(edge, block, scale) })
      }
      const glyph = complexGlyph(edge, pathwayStep.enzyme)
      if (glyph)
        out.push({ what: `kompleks ${edge.reaction}`, box: complexBox(edge, glyph, scale) })
      const beside = arcParticipants(graph, pathwayStep, false)
      const inText = participantsText(graph, beside.used)
      const outText = participantsText(graph, beside.made)
      cofactorBoxes(edge, inText, outText, scale, arcClearanceOf(view)).forEach((box, i) =>
        out.push({ what: `kofaktor ${edge.reaction} ${i}`, box }),
      )
      // Et trinn som henger på buen (pyrofosfatase), står på linjen under teksten.
      pendantBoxes(view, scale).forEach((box, i) =>
        out.push({ what: `vedheng ${edge.reaction} ${i}`, box }),
      )
    }
    return out
  }

  /**
   * Det et membranprotein står oppå med vilje: stasjonene trinnet selv går mellom (koenzym
   * Q sitter i membranen ved kompleks II) og sitt eget trinnummer. Pilene tvers gjennom
   * tegnet hører til samme tegn som kroppen.
   */
  const ownParts = (a: string, b: string): boolean => {
    const protein = /^membranprotein (\S+) /.exec(a)
    if (!protein) return false
    const reaction = protein[1]
    if (b.startsWith(`membranprotein ${reaction} `) || b === `trinnummer ${reaction}`) return true
    const station = /^stasjon (.+)$/.exec(b)
    const edge = map.edges.find((e) => e.reaction === reaction)
    return station !== null && (edge?.nodes.includes(station[1]) ?? false)
  }

  /** Navnet og den blanke etiketten til samme stasjon står på samme sted, aldri samtidig. */
  const sameStation = (a: string, b: string) =>
    /^(navn|blank etikett) /.test(a) &&
    /^(navn|blank etikett) /.test(b) &&
    a.replace(/^(navn|blank etikett) /, '') === b.replace(/^(navn|blank etikett) /, '')

  function overlaps(
    level: Level,
    scale = LEVEL_SCALE[level],
    step = stepAt(level, scale),
  ): string[] {
    const all = boxes(level, scale, step)
    const found: string[] = []
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (sameStation(all[i].what, all[j].what)) continue
        if (ownParts(all[i].what, all[j].what) || ownParts(all[j].what, all[i].what)) continue
        // Luft på minst to etikettenheter mellom alt.
        if (boxesOverlap(all[i].box, all[j].box, 2 * scale)) {
          found.push(`${all[i].what} × ${all[j].what}`)
        }
      }
    }
    return found
  }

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

  /** Alle strekene på kartet: spor, grener og stubber, som navngitte punktlister. */
  function lines(): { what: string; points: { x: number; y: number }[] }[] {
    const out: { what: string; points: { x: number; y: number }[] }[] = []
    for (const edge of map.edges) {
      out.push({ what: `sporet ${edge.reaction}`, points: samplePath(edge.d) })
      for (const branch of edge.branches) {
        out.push({ what: `grenen ${edge.reaction} → ${branch.node}`, points: samplePath(branch.d) })
      }
    }
    for (const port of map.ports) {
      const d = `M ${port.x1} ${port.y1} L ${port.x2} ${port.y2}`
      out.push({ what: `stubben ${port.from} → ${port.toPathway}`, points: samplePath(d) })
    }
    return out
  }

  /** Kofaktorbuene (selve buen) og «×n»-merkene, som ikke har egne bokser i boxes(). */
  function decorations(scale: number): { what: string; box: Box }[] {
    const out: { what: string; box: Box }[] = []
    for (const edge of map.edges) {
      const step = pathwaySteps(graph, edge.pathway).find((s) => s.reaction.id === edge.reaction)
      if (!step) continue
      const view = edgeViews.find((v) => v.reaction.id === edge.reaction)
      if (view?.arc) {
        out.push({
          what: `kofaktorbue ${edge.reaction}`,
          box: cofactorArcBox(edge, scale, arcClearanceOf(view)),
        })
      }
      if (edge.showTimes) {
        out.push({ what: `×n-merke ${edge.reaction}`, box: timesBox(edge, scale) })
      }
    }
    return out
  }

  /** Sant for en node som en `cycle`-mal plasserer på ringen (uten egen `at`). */
  const onRing = (key: string): boolean =>
    [...graph.layout.pathways.values()].some(
      (layout) =>
        layout.template.kind === 'cycle' && layout.chain.includes(key) && !layout.nodes[key]?.at,
    )

  test('innhold og layout er uten feil og advarsler (ingen vei mangler layout)', () => {
    expect(problems.map(formatProblem)).toEqual([])
  })

  test('verden finnes, og hvert kompartment en aktiv vei bruker, har en form', () => {
    expect(world).not.toBeNull()
    const shaped = new Set(map.compartments.map((c) => c.id))
    // Formene hører til kompartmenter som finnes.
    expect([...shaped].filter((id) => !graph.compartments.has(id))).toEqual([])
    // Kompartmenter uten form (ER) er lov så lenge bare veier som ikke er tegnet ennå
    // (status drafted) bruker dem. Alt en aktiv vei bruker, må kunne tegnes.
    const needed = new Set<string>()
    for (const pathway of activePathways(graph)) {
      for (const id of pathway.compartments) needed.add(id)
      for (const { reaction } of pathwaySteps(graph, pathway.id)) {
        needed.add(reaction.compartment)
        for (const p of reaction.participants) if (p.at) needed.add(p.at)
      }
    }
    expect([...needed].filter((id) => !shaped.has(id))).toEqual([])
    // De sju opprinnelige kompartmentene er alle tegnet.
    expect([...shaped]).toEqual(
      expect.arrayContaining([
        'cytosol',
        'extracellular',
        'imm',
        'ims',
        'matrix',
        'omm',
        'plasma-membrane',
      ]),
    )
  })

  test('hver vei har et reservert område, også de planlagte', () => {
    // Unntak: veier som er skrevet men ikke tegnet ennå (status drafted) trenger ikke et
    // reservert område. Har de ett (fordi de tok over en planlagt vei), beholder de det.
    const zoned = new Set(map.zones.map((z) => z.pathway))
    const missing = [...graph.pathways.values()]
      .filter((p) => p.status !== 'drafted' && !zoned.has(p.id))
      .map((p) => p.id)
    expect(missing).toEqual([])
  })

  test('de reserverte områdene ligger inne i verden og overlapper ikke hverandre', () => {
    const [w, h] = map.size
    const [x0, y0] = map.origin
    for (const zone of map.zones) {
      expect(zone.box.x, zone.pathway).toBeGreaterThanOrEqual(x0)
      expect(zone.box.y, zone.pathway).toBeGreaterThanOrEqual(y0)
      expect(zone.box.x + zone.box.w, zone.pathway).toBeLessThanOrEqual(x0 + w)
      expect(zone.box.y + zone.box.h, zone.pathway).toBeLessThanOrEqual(y0 + h)
    }
    const found: string[] = []
    for (let i = 0; i < map.zones.length; i++) {
      for (let j = i + 1; j < map.zones.length; j++) {
        if (!boxesOverlap(map.zones[i].box, map.zones[j].box)) continue
        // Et delområde (`within`) ligger helt inne i området til veien det er en del av.
        const [a, b] = [map.zones[i], map.zones[j]]
        const contains = (inner: typeof a, outer: typeof a) =>
          inner.box.x >= outer.box.x &&
          inner.box.y >= outer.box.y &&
          inner.box.x + inner.box.w <= outer.box.x + outer.box.w &&
          inner.box.y + inner.box.h <= outer.box.y + outer.box.h
        const inside = (inner: typeof a, outer: typeof a) =>
          inner.within === outer.pathway && contains(inner, outer)
        // To delområder av samme vei (veiene i glykogenmetabolismen) kan dele plass, så
        // lenge begge ligger inne i området til den veien.
        const parent = map.zones.find((z) => z.pathway === a.within && !z.within && !z.partOf)
        const siblings =
          a.within !== undefined &&
          a.within === b.within &&
          parent !== undefined &&
          contains(a, parent) &&
          contains(b, parent)
        if (!inside(a, b) && !inside(b, a) && !siblings) found.push(`${a.pathway} × ${b.pathway}`)
      }
    }
    expect(found).toEqual([])
  })

  test('hvert hovedstoff i hver aktive vei har en posisjon', () => {
    // Et trinn som henger på kofaktorbuen til et annet (pyrofosfatase under PPᵢ), har
    // ingen stasjoner: hovedstoffene står som tekst ved buen.
    const pendants = new Set(map.pendants.map((p) => p.reaction))
    for (const pathway of activePathways(graph)) {
      const drawnMains = new Set(
        pathwaySteps(graph, pathway.id)
          .filter((s) => !pendants.has(s.reaction.id))
          .flatMap((s) => s.reaction.participants.filter((p) => p.role === 'main').map((p) => p.m)),
      )
      for (const id of pathwayMetabolites(graph, pathway.id, 'main')) {
        if (!drawnMains.has(id)) continue
        // En stasjon for stoffet (nøkkelen kan bære kompartmentet: `nadh@matrix`), eller
        // veiens egen stiplede kopi av en stasjon som står i en annen vei.
        const node =
          [...map.nodes.values()].find((n) => n.metabolite === id) ??
          map.ghosts.find((g) => g.owner === pathway.id && g.metabolite === id)
        expect(node, `${pathway.id}: ${id}`).toBeDefined()
        expect(Number.isFinite(node?.x) && Number.isFinite(node?.y), id).toBe(true)
      }
    }
  })

  test('hver reaksjon i hver aktive vei er tegnet nøyaktig én gang', () => {
    expect(map.skipped).toEqual([])
    const wanted = new Set(activePathways(graph).flatMap((p) => p.steps.map((s) => s.reaction)))
    // Et vedheng har ingen bane: det henger på kofaktorbuen i hver vei som ber om det
    // (pyrofosfatase under PPᵢ i glykogensyntesen og i aktiveringen av fettsyrer), og
    // telles én gang.
    expect(
      [...map.edges.map((e) => e.reaction), ...new Set(map.pendants.map((p) => p.reaction))].sort(),
    ).toEqual([...wanted].sort())
    // Hver vei har sitt vedheng bare én gang.
    const pendantKeys = map.pendants.map((p) => `${p.pathway}:${p.reaction}`)
    expect(new Set(pendantKeys).size).toBe(pendantKeys.length)
  })

  test('stasjonene står på rutenettet og inne i sitt reserverte område', () => {
    for (const node of map.nodes.values()) {
      // Nodene på en ring plasseres av malen og står på sirkelen, ikke på rutenettet.
      // De har sine egne tester i tests/layout-ring.test.ts.
      if (!onRing(node.key)) {
        expect(Math.abs(node.x % map.grid), `${node.key} x`).toBe(0)
        expect(Math.abs(node.y % map.grid), `${node.key} y`).toBe(0)
      }
      // En vei kan ha et ekstra område (`partOf` veien selv): trinnet i ER-lumen hører
      // til glukoneogenesen, men ligger ikke i returløpet. Stasjonen står i ett av dem.
      const zones = map.zones.filter((z) => z.pathway === node.owner)
      expect(zones.length, node.owner).toBeGreaterThan(0)
      const inside = zones.some(
        ({ box }) =>
          node.x >= box.x && node.x <= box.x + box.w && node.y >= box.y && node.y <= box.y + box.h,
      )
      expect(inside, node.key).toBe(true)
    }
  })

  test('stasjonene ligger inne i kompartmentet reaksjonene deres går i', () => {
    for (const edge of map.edges) {
      const reaction = graph.reactions.get(edge.reaction)
      if (!reaction) continue
      for (const key of edge.nodes) {
        const node = map.nodes.get(key)
        if (!node) continue
        // Et hovedstoff med eget kompartment (`at`, ved transport) sjekkes mot det. Har
        // noden ikke kompartmentet i nøkkelen, er den lånt fra en annen vei (pyruvat i
        // cytosol står for pyruvat på vei inn gjennom intermembranrommet) og sjekkes ikke.
        const { metabolite } = node
        const own: string | undefined = reaction.participants.find(
          (p) => p.role === 'main' && p.m === metabolite,
        )?.at
        if (own && node.compartment === undefined) continue
        const compartment = node.compartment ?? own ?? reaction.compartment
        // En stasjon i en membran (koenzym Q) står på den tegnede membranen, ikke i et rom.
        const group = graph.layout.cell?.compartments[compartment]
        if (graph.compartments.get(compartment)?.kind === 'membrane' && art && group && cell) {
          const hit = nearestOn(art, group, [node.x, node.y])
          const distance = hit ? Math.hypot(hit.p[0] - node.x, hit.p[1] - node.y) : Infinity
          expect(distance, `${key} på ${compartment}`).toBeLessThanOrEqual(
            cell.membrane.thickness / 2,
          )
          continue
        }
        const shape = world?.compartments[compartment]
        if (!shape?.rect) continue
        // ER-lumen er tegnet to steder (also).
        const inside = [shape.rect, ...(shape.also ?? [])].some(
          ([x, y, w, h]) => node.x > x && node.x < x + w && node.y > y && node.y < y + h,
        )
        expect(inside, `${key} i ${compartment}`).toBe(true)
      }
    }
  })

  test('ingen stasjoner overlapper, heller ikke når tegnene er på sitt største', () => {
    const nodes = [...map.nodes.values()]
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const distance = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y)
        // minst tre stasjonsbredder mellom to stasjoner
        expect(distance, `${nodes[i].key} × ${nodes[j].key}`).toBeGreaterThan(
          6 * GLYPH.hubRadius * MID_LABEL_SCALE,
        )
      }
    }
  })

  test('hver kant har ankerpunkter for trinnummer, enzymnavn og kofaktorbue', () => {
    for (const edge of map.edges) {
      for (const anchor of [edge.start, edge.mid, edge.end]) {
        expect(Number.isFinite(anchor.x + anchor.y + anchor.angle), edge.reaction).toBe(true)
      }
      expect(Math.hypot(edge.normal.x, edge.normal.y), edge.reaction).toBeCloseTo(1)
      expect(edge.d.startsWith('M '), edge.reaction).toBe(true)
      // Trinnummeret står et stykke unna begge stasjonene. Et enzym i en membran uten
      // trinnummer (badge: false) er unntatt: der står tegnet, og stasjonen kan stå tett inntil
      // (acylkarnitin i det smale intermembranrommet ved translokasen).
      if (edge.protein && !edge.protein.badge) continue
      for (const key of [edge.from, edge.to]) {
        const node = map.nodes.get(key)
        if (!node) continue
        expect(Math.hypot(edge.mid.x - node.x, edge.mid.y - node.y)).toBeGreaterThan(80)
      }
    }
  })

  test('stubbene peker på veier som finnes og går ut fra en stasjon', () => {
    expect(map.ports.length).toBeGreaterThan(0)
    for (const port of map.ports) {
      expect(graph.pathways.has(port.toPathway), port.toPathway).toBe(true)
      // En stubb fra en av veiens egne kopier går fra en av dem.
      const own = map.ghosts.filter((g) => g.owner === port.owner && g.key === port.from)
      const starts = own.length > 0 ? own : [map.nodes.get(port.from)]
      expect(starts.map((n) => [n?.x, n?.y])).toContainEqual([port.x1, port.y1])
      expect(Math.hypot(port.x2 - port.x1, port.y2 - port.y1)).toBeGreaterThan(150)
    }
  })

  test('nivået «vei»: stasjoner, navn, trinnummer og stubber overlapper ikke', () => {
    // Helt ute, på det minste trinnet: trinnumrene står ved siden av sporet.
    expect(stepAt('mid', MID_LABEL_SCALE)).toBe('compact')
    expect(overlaps('mid')).toEqual([])
    // Og der det vanlige trinnet er på sitt trangeste, med større merker.
    expect(overlaps('mid', MID_STEP_SCALE, 'mid')).toEqual([])
  })

  type Pt = { x: number; y: number }

  /** Sant når en trekant og en boks (utvidet med `margin`) har et felles punkt. */
  function triangleHitsBox(triangle: readonly Pt[], box: Box, margin: number): boolean {
    const corners: Pt[] = [
      { x: box.x - margin, y: box.y - margin },
      { x: box.x + box.w + margin, y: box.y - margin },
      { x: box.x + box.w + margin, y: box.y + box.h + margin },
      { x: box.x - margin, y: box.y + box.h + margin },
    ]
    // Skilleakse: de to formene er adskilt hvis de ikke overlapper langs én av aksene.
    const axes: Pt[] = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      ...triangle.map((p, i) => {
        const q = triangle[(i + 1) % triangle.length]
        return { x: -(q.y - p.y), y: q.x - p.x }
      }),
    ]
    return axes.every((axis) => {
      const project = (points: readonly Pt[]) => points.map((p) => p.x * axis.x + p.y * axis.y)
      const a = project(triangle)
      const b = project(corners)
      return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a)
    })
  }

  /**
   * Pilhodene mot tekst, merker og tegninger. Et hode peker på en stasjon og møter andre
   * hoder der, så stasjoner og hoder er ikke med. Hodet regnes som trekanten mellom
   * spissen og mothakene, med én etikettenhet luft rundt.
   */
  function headOverlaps(level: Level, scale: number, step = stepAt(level, scale)): string[] {
    const others = boxes(level, scale, step).filter((b) => !/^stasjon /.test(b.what))
    const found: string[] = []
    for (const view of edgeViews) {
      view.heads.forEach((head, i) => {
        const triangle = headTriangle(head, step, scale)
        for (const other of others) {
          const badge = /^trinnummer (.+)$/.exec(other.what)
          let hit: boolean
          if (level === 'mid' && badge) {
            // I nivået «vei» står romben tett mot hodet på sporet med vilje. De vanlige
            // trinnumrene står ved siden av sporet og er runde: de måles som sirkler.
            const rate = edgeViews.find((v) => v.reaction.id === badge[1])?.rateLimiting
            const centre = { x: other.box.x + other.box.w / 2, y: other.box.y + other.box.h / 2 }
            hit = !rate && triangleHitsCircle(triangle, centre, other.box.w / 2 + scale)
          } else {
            hit = triangleHitsBox(triangle, other.box, scale)
          }
          // Pilen kommer ut av sitt eget enzym i membranen: hodet får stå inntil tegnet
          // den hører til (koenzym Q ligger rett ved kompleks II).
          if (other.what.startsWith(`membranprotein ${view.reaction.id} `)) continue
          if (hit) found.push(`pilhode ${view.reaction.id} ${i} × ${other.what}`)
        }
      })
    }
    return found
  }

  /** Sant når en trekant og en sirkel har et felles punkt. */
  function triangleHitsCircle(triangle: readonly Pt[], centre: Pt, radius: number): boolean {
    let inside = true
    let orientation = 0
    for (let i = 0; i < triangle.length; i++) {
      const p = triangle[i]
      const q = triangle[(i + 1) % triangle.length]
      const ex = q.x - p.x
      const ey = q.y - p.y
      const cross = ex * (centre.y - p.y) - ey * (centre.x - p.x)
      if (cross !== 0) {
        if (orientation === 0) orientation = Math.sign(cross)
        else if (Math.sign(cross) !== orientation) inside = false
      }
      const t = Math.max(
        0,
        Math.min(1, ((centre.x - p.x) * ex + (centre.y - p.y) * ey) / (ex * ex + ey * ey)),
      )
      if (Math.hypot(centre.x - (p.x + t * ex), centre.y - (p.y + t * ey)) < radius) return true
    }
    return inside
  }

  test('trekant mot sirkel: treffer når sirkelen når en kant eller ligger inni', () => {
    const triangle = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ]
    expect(triangleHitsCircle(triangle, { x: 2, y: 2 }, 0.5)).toBe(true)
    expect(triangleHitsCircle(triangle, { x: 5, y: -3 }, 2.9)).toBe(false)
    expect(triangleHitsCircle(triangle, { x: 5, y: -3 }, 3.1)).toBe(true)
    // Utenfor den skrå kanten: boksen rundt sirkelen overlapper, sirkelen gjør det ikke.
    expect(triangleHitsCircle(triangle, { x: 8, y: 8 }, 4)).toBe(false)
    expect(triangleHitsCircle(triangle, { x: 8, y: 8 }, 4.5)).toBe(true)
  })

  test('trekant mot boks: treffer bare når de faktisk overlapper', () => {
    const box = { x: 0, y: 0, w: 10, h: 10 }
    const far = [
      { x: 20, y: 0 },
      { x: 30, y: 0 },
      { x: 25, y: 10 },
    ]
    expect(triangleHitsBox(far, box, 0)).toBe(false)
    expect(triangleHitsBox(far, box, 11)).toBe(true)
    // Boksene rundt overlapper, men den skrå kanten går klar av hjørnet.
    const slanted = [
      { x: 11, y: 30 },
      { x: 30, y: 11 },
      { x: 30, y: 30 },
    ]
    expect(triangleHitsBox(slanted, box, 0)).toBe(false)
    expect(triangleHitsBox(slanted, { x: 0, y: 0, w: 22, h: 22 }, 0)).toBe(true)
  })

  test.each([
    ['vei, helt ute', 'mid', MID_LABEL_SCALE, 'compact'],
    ['vei, vanlig trinn', 'mid', MID_STEP_SCALE, 'mid'],
    ['reaksjon', 'near', NEAR_LABEL_SCALE, 'near'],
    ['atom, på vei inn', 'atom', ATOM_LABEL_SCALE, 'atom'],
    ['atom, zoomet helt inn', 'atom', ATOM_MIN_LABEL_SCALE, 'atom'],
  ] as const)(
    'pilhodene dekker ikke navn, merker, stubber eller tegninger (%s)',
    (_, level, scale, step) => {
      expect(headOverlaps(level, scale, step)).toEqual([])
    },
  )

  test('pilhodene er større enn før på alle trinn, og de får plass mellom stasjonene', () => {
    // Før var hodene 13 × 13 piksler (irreversibelt) og 10 × 10 (reversibelt).
    for (const step of ARROW_STEPS) {
      for (const kind of HEAD_KINDS) {
        const { length, width } = headPixels(kind, step)
        const before = kind.toLowerCase().includes('irreversible') ? 13 : 10
        expect(length, `${kind} ${step}`).toBeGreaterThan(before)
        expect(width, `${kind} ${step}`).toBeGreaterThan(before)
      }
    }
    // På hvert trinn, der etikettene er størst, er det synlig skaft igjen mellom hodene.
    const worst: [ArrowStep, number][] = [
      ['compact', MID_LABEL_SCALE],
      ['mid', MID_STEP_SCALE],
      ['near', NEAR_LABEL_SCALE],
      ['atom', ATOM_LABEL_SCALE],
    ]
    for (const [step, scale] of worst) {
      for (const view of edgeViews) {
        for (const shaft of view.shafts) {
          const [from, to] = visibleRange(shaft.length, shaft.start, shaft.end, step, scale)
          expect((to - from) / scale, `${view.reaction.id} ${step}`).toBeGreaterThan(6)
        }
      }
    }
  })

  test('nivået «reaksjon»: heller ikke enzymnavn, reguleringsmerker og kofaktorer', () => {
    expect(overlaps('near')).toEqual([])
  })

  describe('nivået «atom»: strukturformlene', () => {
    // Etikettene er størst på vei inn i nivået og minst når man har zoomet helt inn.
    // Tegningene står i verdensenheter og er like store hele veien.
    const scales = [
      ['på vei inn', ATOM_LABEL_SCALE],
      ['zoomet helt inn', ATOM_MIN_LABEL_SCALE],
    ] as const
    const drawings = [...map.nodes.values()].flatMap((node) => {
      const structure = stationStructure(node)
      return structure ? [{ node, structure }] : []
    })

    test('hver stasjon i de aktive veiene har en strukturformel', () => {
      const drawn = new Set(drawings.map((d) => d.node.key))
      // Unntak: elektronbærerne i membranen, oksygen og H⁺ er ikke tegnet som
      // strukturformler (ingen filer under structures/). Stasjonene står da med navnet sitt.
      // Glykogen er en polymer: kornet er tegnet som figur, ikke som strukturformel.
      // Glukose-1-fosfat og UDP-glukose har ingen tegning ennå (ingen filer under structures/).
      // Det samme gjelder mellomproduktene i β-oksidasjonen, acylkarnitin og ketonlegemene
      // (moduluke 14). HMG-CoA har en. Fettsyren og acyl-CoA har tegning, med kjeden som
      // plassholderen R, og det har acyl-ACP og glyserolipidene i lipidsyntesen, lipolysen og
      // glyserofosfolipidene (moduluke 15, R₁, R₂, R₃) og serin også, og treonin og
      // α-ketobutyrat (direkte deaminering, moduluke 15). Hele kolesterolsyntesen (moduluke
      // 15) har tegning, fra acetoacetyl-CoA til kolesterol, og kolesterolesteren (med
      // fettsyrekjeden som R) og 7α-hydroksykolesterol også. Acetoacetyl-CoA har tegning
      // både i cytosol og i ketogenesen; acetoacetat har ingen.
      // Nysyntesen av puriner (moduluke 16) har bare tegning av AMP, og nedbrytningen
      // av puriner har ingen. Det har heller ingen av de nye stasjonene i de fem andre
      // nukleotidveiene.
      // Gener, RNA og komplekser (modulukene 16–18) er makromolekyler uten strukturformel.
      const gene = new Set(
        (graph.layout.world?.zones ?? [])
          .filter((zone) => zone.family === 'gene')
          .map((zone) => zone.pathway),
      )
      const missing = [...map.nodes.values()].filter(
        (node) => !drawn.has(node.key) && !gene.has(node.owner),
      )
      expect(missing.map((node) => node.key).sort()).toEqual([
        '5-phosphoribosylamine',
        'acetoacetate',
        'acetone',
        'adenine',
        'adenosine',
        'adenylosuccinate',
        'beta-hydroxyacyl-coa',
        'beta-hydroxybutyrate',
        'beta-ketoacyl-coa',
        'carbamoyl-aspartate',
        'cdp',
        'cytochrome-c-reduced@ims',
        'deoxyribonucleoside-diphosphate',
        'dihydrofolate',
        'dihydroorotate',
        'dtmp',
        'dump',
        'enoyl-coa',
        'fatty-acyl-carnitine@ims',
        'fatty-acyl-carnitine@matrix',
        'glucose-1-phosphate',
        'glycogen',
        'gmp',
        'guanine',
        'guanosine',
        'hypoxanthine',
        'imp',
        'inosine',
        'omp',
        'orotate',
        'oxygen@matrix',
        'proton@ims',
        'proton@matrix',
        'prpp',
        'ribonucleoside-diphosphate',
        'tetrahydrofolate',
        'thioredoxin-oxidized',
        'thioredoxin-reduced',
        'ubiquinol@imm',
        'udp',
        'udp-glucose',
        'ump',
        'uric-acid',
        'utp',
        'xanthine',
        'xmp',
      ])
    })

    test.each(scales)('%s: tegninger, navn og alt annet overlapper ikke', (_, scale) => {
      expect(overlaps('atom', scale)).toEqual([])
    })

    test.each(scales)('%s: tegninger og navn dekker ikke spor, grener og stubber', (_, scale) => {
      const covering = boxes('atom', scale).filter((b) =>
        /^(strukturformel|navn|blank etikett) /.test(b.what),
      )
      const found: string[] = []
      for (const line of lines()) {
        for (const { what, box } of covering) {
          // Luft rundt: en strek er opptil 7,6 etikettenheter bred (dobbeltspor).
          const pad = 5 * scale
          const hit = line.points.some(
            (p) =>
              p.x > box.x - pad &&
              p.x < box.x + box.w + pad &&
              p.y > box.y - pad &&
              p.y < box.y + box.h + pad,
          )
          if (hit) found.push(`${what} ligger over ${line.what}`)
        }
      }
      expect(found).toEqual([])
    })

    test.each(scales)('%s: tegninger og navn dekker ikke kofaktorbuer og ×n-merker', (_, scale) => {
      const covering = boxes('atom', scale).filter((b) =>
        /^(strukturformel|navn|blank etikett) /.test(b.what),
      )
      const found: string[] = []
      for (const decoration of decorations(scale)) {
        for (const { what, box } of covering) {
          if (boxesOverlap(decoration.box, box, 2 * scale)) {
            found.push(`${what} × ${decoration.what}`)
          }
        }
      }
      expect(found).toEqual([])
    })

    test('en valgt reaksjon uthever taggene sine på tegningene av hovedstoffene', () => {
      const one = structureEmphasis(graph, ['hexokinase'])
      expect([...(one?.tags.keys() ?? [])].sort()).toEqual(['glucose', 'glucose-6-phosphate'])
      expect(one?.tags.get('glucose')).toEqual(
        graph.reactions.get('hexokinase')?.structureChange?.highlight.glucose,
      )
      expect(one?.originNumbering.size).toBe(0)
      // Spaltingen viser heksosens karbonnumre på alle de tre hovedstoffene.
      const split = structureEmphasis(graph, ['aldolase'])
      expect([...(split?.originNumbering ?? [])].sort()).toEqual([
        'dihydroxyacetone-phosphate',
        'fructose-1-6-bisphosphate',
        'glyceraldehyde-3-phosphate',
      ])
      // Flere reaksjoner (et enzym som katalyserer flere trinn) slås sammen uten duplikater.
      const both = structureEmphasis(graph, [
        'hexokinase',
        'phosphoglucose-isomerase',
        'hexokinase',
      ])
      const merged = both?.tags.get('glucose-6-phosphate') ?? []
      expect(new Set(merged).size).toBe(merged.length)
      expect(merged).toEqual(expect.arrayContaining(['phosphate-6', 'c1', 'c2']))
      // Ingenting valgt, eller en reaksjon som ikke finnes: ingen utheving.
      expect(structureEmphasis(graph, [])).toBeNull()
      expect(structureEmphasis(graph, ['finnes-ikke'])).toBeNull()
    })

    test('tegningene ligger inne i veiens reserverte område', () => {
      for (const { node, structure } of drawings) {
        // Området stasjonen står i: hovedområdet til veien, eller et ekstra område for den.
        const zone = map.zones.find(
          (z) =>
            z.pathway === node.owner &&
            node.x >= z.box.x &&
            node.x <= z.box.x + z.box.w &&
            node.y >= z.box.y &&
            node.y <= z.box.y + z.box.h,
        )
        if (!zone) throw new Error(`${node.owner} har ikke noe område rundt ${node.key}`)
        const { box } = structure.placement
        const top = box.y - STRUCTURE.captionBand
        expect(box.x, node.key).toBeGreaterThanOrEqual(zone.box.x)
        expect(top, node.key).toBeGreaterThanOrEqual(zone.box.y)
        expect(box.x + box.w, node.key).toBeLessThanOrEqual(zone.box.x + zone.box.w)
        expect(box.y + box.h, node.key).toBeLessThanOrEqual(zone.box.y + zone.box.h)
      }
    })

    test('substrat og produkt får plass i samme vindu når man har zoomet helt inn', () => {
      // 1440 × 900 med topplinje og knapperad: rundt 780 piksler fri høyde i kartet, og
      // rundt 1400 i bredden.
      const free = 780
      const wide = 1400
      for (const edge of map.edges) {
        // Ren transport (samme stoff på begge sider av en membran) har to like tegninger
        // og ingenting å sammenligne: der viser kartet den ene enden (zoomToStructures).
        const reaction = graph.reactions.get(edge.reaction)
        const mains = new Set(
          reaction?.participants.filter((p) => p.role === 'main').map((p) => p.m),
        )
        if (mains.size === 1) continue
        // Et trinn som er lengre enn vinduet (sporet fra oksaloacetat ned langs
        // mitokondriet til malat), kan ikke vises med begge ender: der viser kartet
        // tegningen i den enden som ligger nærmest trinnummeret (zoomToStructures).
        if (!edge.ring && edge.length * MAX_ZOOM > wide) continue
        const boxesOf = edge.nodes.flatMap((key) => {
          const found = drawings.find((d) => d.node.key === key)
          if (!found) return []
          const { box } = found.structure.placement
          return [{ ...box, y: box.y - STRUCTURE.captionBand, h: box.h + STRUCTURE.captionBand }]
        })
        // Uten tegninger i noen av endene (de generiske mellomproduktene i β-oksidasjonen)
        // er det ingenting å få plass til.
        if (boxesOf.length === 0) continue
        const top = Math.min(...boxesOf.map((b) => b.y))
        const bottom = Math.max(...boxesOf.map((b) => b.y + b.h))
        const left = Math.min(...boxesOf.map((b) => b.x))
        const right = Math.max(...boxesOf.map((b) => b.x + b.w))
        if (edge.ring) {
          // På ringen står tegningene utenfor sirkelen, på hver sin side av buen mellom
          // stasjonene, og er dermed lenger fra hverandre enn på en rett linje. Der zoomer
          // knappen «Strukturformler» akkurat så langt ut at begge får plass
          // (zoomToStructures i MapCanvas). Det må gå uten å forlate innerste nivå, og uten
          // at tegningene blir mindre enn lesbare.
          const k = Math.min(free / (bottom - top), wide / (right - left), MAX_ZOOM)
          expect(k, edge.reaction).toBeGreaterThanOrEqual(STRUCTURES_MIN_K)
          expect(structurePixels(k), edge.reaction).toBeGreaterThanOrEqual(STRUCTURE_MIN_SIZE)
        } else {
          expect((bottom - top) * MAX_ZOOM, edge.reaction).toBeLessThanOrEqual(free)
        }
      }
    })

    describe('tegningene til det som er valgt', () => {
      const stations = buildStationViews(graph, map)
      const edgeViewOf = (reactionId: string) => {
        const found = edgeViews.find((e) => e.reaction.id === reactionId)
        if (!found) throw new Error(`${reactionId} er ikke tegnet`)
        return found
      }

      test('en reaksjon gir tegningene av hovedstoffene, en metabolitt sin egen', () => {
        const split = selectionDrawings(stations, edgeViewOf('aldolase'), {
          kind: 'reaction',
          id: 'aldolase',
        })
        expect(split.map((s) => s.metabolite.id).sort()).toEqual([
          'dihydroxyacetone-phosphate',
          'fructose-1-6-bisphosphate',
          'glyceraldehyde-3-phosphate',
        ])
        const own = selectionDrawings(stations, undefined, { kind: 'metabolite', id: 'pyruvate' })
        expect(own.map((s) => s.metabolite.id)).toEqual(['pyruvate'])
        expect(
          selectionDrawings(stations, undefined, { kind: 'pathway', id: 'glycolysis' }),
        ).toEqual([])
      })

      test('en metabolitt finnes også når nodenøkkelen bærer kompartmentet', () => {
        // pyruvate@matrix: nøkkelen er ikke metabolitt-id-en, men tegningen er den samme.
        const moved = stations.map((s) =>
          s.metabolite.id === 'pyruvate' && !s.ghost
            ? { ...s, key: 'pyruvate@matrix', node: { ...s.node, key: 'pyruvate@matrix' } }
            : s,
        )
        const own = selectionDrawings(moved, undefined, { kind: 'metabolite', id: 'pyruvate' })
        expect(own.map((s) => s.node.key)).toEqual(['pyruvate@matrix'])
      })

      test('boksen til en tegning rommer tegningen, navnet over og stasjonen', () => {
        for (const station of selectionDrawings(stations, edgeViewOf('hexokinase'), {
          kind: 'reaction',
          id: 'hexokinase',
        })) {
          const { box } = station.structure.placement
          const bare = drawingBox(station, ATOM_LABEL_SCALE, false)
          const named = drawingBox(station, ATOM_LABEL_SCALE)
          expect(bare.x).toBeLessThanOrEqual(Math.min(box.x, station.node.x))
          expect(bare.y).toBeLessThanOrEqual(box.y - STRUCTURE.captionBand)
          expect(bare.y + bare.h).toBeGreaterThanOrEqual(box.y + box.h)
          expect(named.w).toBeGreaterThanOrEqual(bare.w)
        }
      })

      test.each([
        ['1440 × 900 med panelet åpent', 1008, 780],
        ['1280 × 720 med panelet åpent', 896, 676],
      ])('spaltingen: alle tre tegningene får plass på innerste nivå (%s)', (_, width, height) => {
        // Samme regnestykke som «Strukturformler»-knappen (zoomToStructures i MapCanvas):
        // 14 piksler luft på hver side, knapperaden øverst og litt luft nederst. Heksosens
        // karbonnumre står alltid på tegningene til dette trinnet, så det holder at
        // skalaen er inne på nivået.
        const view = edgeViewOf('aldolase')
        const drawn = selectionDrawings(stations, view, { kind: 'reaction', id: 'aldolase' })
        expect(drawn).toHaveLength(3)
        const k = STRUCTURES_MIN_K
        expect(nextLod('near', k)).toBe('atom')
        expect(structureDetail(structurePixels(k)).compactPhosphate).toBe(false)
        const labels = edgeLabelsBox(view, labelScale(k))
        const all = unionBox([
          ...drawn.map((s) => drawingBox(s, labelScale(k))),
          ...(labels ? [labels] : []),
        ])
        if (!all) throw new Error('ingen tegninger')
        expect(all.w * k).toBeLessThanOrEqual(width - 28)
        expect(all.h * k).toBeLessThanOrEqual(height - 60 - 14)
      })
    })
  })

  test('navn og enzymblokker dekker ikke linjene på nærmeste nivå', () => {
    // Hovedsporene er rette streker mellom to stasjoner. En tekstboks skal ikke ligge
    // over et spor den ikke hører til.
    // Tegnet for et kompleks (E1, E2, E3) står med vilje på sitt eget spor.
    // Tegnet for et enzym i en membran står også på sitt eget spor.
    const texts = boxes('near').filter(
      (b) => !/^(stasjon|trinnummer|kompleks|membranprotein)/.test(b.what),
    )
    const found: string[] = []
    for (const edge of map.edges) {
      // Endene av sporet: stasjonene, eller veiens egne kopier av dem.
      const a = edge.start
      const b = edge.end
      for (let i = 1; i < 40; i++) {
        const p = { x: a.x + ((b.x - a.x) * i) / 40, y: a.y + ((b.y - a.y) * i) / 40 }
        if (!isStraight(edge.d)) break // buede og knekte spor sjekkes visuelt
        for (const text of texts) {
          const { x, y, w, h } = text.box
          if (p.x > x && p.x < x + w && p.y > y && p.y < y + h) {
            found.push(`${text.what} ligger over ${edge.reaction}`)
          }
        }
      }
    }
    expect([...new Set(found)]).toEqual([])
  })
})
