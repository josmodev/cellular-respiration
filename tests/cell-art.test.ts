// Celletegningen (layout/cell.yaml): geometrien, og kontrollen av at organellene ikke
// kommer i veien for veiene. Alt regnes ut fra de ekte layoutfilene.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { indexBilayer, TileCache, tilePaths, tileRange, tilesIn } from '../src/cell/bilayer'
import { buildVessel, vesselReach, wallY, WIDEST_SCREEN } from '../src/cell/blood'
import {
  buildCellArt,
  type CellArt,
  cellArtFor,
  GLYPH_THICKNESS,
  GLYPHS,
  MEMBRANE_GROUPS,
  membraneLabelPlace,
  nearestOn,
  type Rect,
} from '../src/cell/build'
import * as G from '../src/cell/geom'
import { computeLayout, textWidth } from '../src/derive/layout'
import {
  LIPID_MAX_AREA,
  lipidsShown,
  LOD_LIMITS,
  MAX_ZOOM,
  membraneCore,
  membraneWidth,
  MIN_ZOOM,
} from '../src/map/lod'
import Legend from '../src/map/Legend.svelte'
import { buildCompartmentViews, buildLegendFacts, targetOf } from '../src/map/view'
import { buildFromFiles, loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { CellLayout, type MembraneGroup } from '../src/model/schema'
import { checkCellArt } from '../src/model/validate'

/* ---------- geom.ts ---------- */

describe('geometri', () => {
  const square: G.Point[] = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ]

  test('rng er deterministisk og gir tall i [0, 1)', () => {
    const a = G.rng(42)
    const b = G.rng(42)
    const values = Array.from({ length: 50 }, () => a())
    expect(values).toEqual(Array.from({ length: 50 }, () => b()))
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true)
    expect(G.rng(43)()).not.toBe(values[0])
  })

  test('spline går gjennom kontrollpunktene', () => {
    const pts: G.Point[] = [
      [0, 0],
      [100, 20],
      [200, -10],
      [300, 40],
    ]
    const curve = G.spline(pts, false, 5)
    for (const p of pts) {
      expect(Math.min(...curve.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])))).toBeLessThan(1e-9)
    }
    // tre punkter på linje gir en rett strek
    const line = G.spline(
      [
        [0, 5],
        [0, 5],
        [50, 5],
        [100, 5],
        [100, 5],
      ],
      false,
      5,
    )
    expect(Math.max(...line.map((p) => Math.abs(p[1] - 5)))).toBeLessThan(1e-9)
  })

  test('resample gir lik avstand, og lengden bevares', () => {
    const pts = G.resample(square, true, 10)
    expect(pts).toHaveLength(40)
    expect(G.length(pts, true)).toBeCloseTo(400, 6)
    const open = G.resample(
      [
        [0, 0],
        [90, 0],
      ],
      false,
      10,
    )
    expect(open[0]).toEqual([0, 0])
    expect(open[open.length - 1][0]).toBeCloseTo(90)
  })

  test('orient: lukkede former går med klokka på skjermen, og normalen peker ut', () => {
    const reversed = square.slice().reverse()
    expect(G.area(reversed)).toBeLessThan(0)
    const fixed = G.orient(reversed)
    expect(G.area(fixed)).toBeGreaterThan(0)
    const dense = G.resample(fixed, true, 5)
    const nn = G.normals(dense, true)
    dense.forEach((p, i) => {
      expect(G.inside([p[0] + nn[i][0] * 3, p[1] + nn[i][1] * 3], dense)).toBe(false)
      expect(G.inside([p[0] - nn[i][0] * 3, p[1] - nn[i][1] * 3], dense)).toBe(true)
    })
    expect(G.area(G.offset(dense, true, 5))).toBeGreaterThan(G.area(dense))
  })

  test('inside, nearestIndex, bbox og segDist', () => {
    expect(G.inside([50, 50], square)).toBe(true)
    expect(G.inside([150, 50], square)).toBe(false)
    expect(G.nearestIndex(square, [95, 90])).toBe(2)
    expect(G.bbox(square)).toEqual([0, 0, 100, 100])
    expect(G.segDist([50, 30], [0, 0], [100, 0])).toBeCloseTo(30)
    expect(G.segDist([130, 40], [0, 0], [100, 0])).toBeCloseTo(50)
  })

  test('blob: punkt i ligger i vinkelen i / n · 360°, og formen er den samme hver gang', () => {
    const o = { c: [500, 300] as const, rx: 200, ry: 100, wobble: 0.05, seed: 7, n: 360 }
    const b = G.blob(o)
    expect(b).toEqual(G.blob(o))
    expect(b).toHaveLength(360)
    for (const i of [0, 90, 180, 270]) {
      const angle = (Math.atan2(b[i][1] - 300, b[i][0] - 500) * 180) / Math.PI
      expect((((angle - i) % 360) + 540) % 360).toBeCloseTo(180, 6)
    }
    expect(G.area(b)).toBeGreaterThan(0)
    const [x0, , x1] = G.bbox(G.blob({ c: [0, 0], rx: 50, ry: 50, n: 90 }))
    expect(x1 - x0).toBeCloseTo(100, 0)
  })

  test('ribbon: båndet har bredden 2 · hw og runde ender', () => {
    const center: G.Point[] = [
      [0, 0],
      [200, 0],
    ]
    const { pts, us } = G.ribbon(center, 20)
    expect(us).toHaveLength(pts.length)
    const [x0, y0, x1, y1] = G.bbox(pts)
    expect(y1 - y0).toBeCloseTo(40, 6)
    expect(x0).toBeCloseTo(-20, 0)
    expect(x1).toBeCloseTo(220, 0)
    expect(G.minRadius(G.resample(pts, true, 3), 3).r).toBeGreaterThan(18)
    // halv bredde som funksjon av u
    const tapered = G.ribbon(center, (u) => 10 + 20 * u).pts
    expect(G.bbox(tapered)[3]).toBeCloseTo(30, 0)
    // åpen finger: ingen runding i starten
    expect(G.bbox(G.ribbon(center, 20, true).pts)[0]).toBeCloseTo(0, 6)
  })

  test('splice: et hakk tar areal fra verten, en knopp legger til, og ingen knekk blir igjen', () => {
    const host = G.orient(
      G.resample(
        [
          [0, 0],
          [600, 0],
          [600, 400],
          [0, 400],
        ],
        true,
        6,
      ),
    )
    // oversiden ligger på y = 0, fingeren går rett ned (inn) eller rett opp (ut)
    const down: G.Point[] = [
      [300, -50],
      [300, 200],
    ]
    const up: G.Point[] = [
      [300, 50],
      [300, -200],
    ]
    const notch = G.splice(host, down, 25, 'notch', 30)
    const bud = G.splice(host, up, 25, 'bud', 30)
    expect(G.area(notch)).toBeLessThan(G.area(host) - 150 * 50)
    expect(G.area(bud)).toBeGreaterThan(G.area(host) + 150 * 50)
    expect(G.inside([300, 150], notch)).toBe(false)
    expect(G.inside([300, -150], bud)).toBe(true)
    // skjøtene er avrundet (hjørnene i selve firkanten er det ikke, så mål bare ved fingeren)
    for (const shape of [notch, bud]) {
      const dense = G.resample(shape, true, 3)
      const nearFinger = dense.filter((p) => Math.abs(p[0] - 300) < 120 && Math.abs(p[1]) < 260)
      expect(nearFinger.length).toBeGreaterThan(50)
      const nn = G.normals(dense, true)
      let sharpest = 0
      dense.forEach((p, i) => {
        if (Math.abs(p[0] - 300) > 120 || Math.abs(p[1]) > 260) return
        const a = nn[i]
        const b = nn[(i + 1) % dense.length]
        sharpest = Math.max(sharpest, Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1])))
      })
      expect(sharpest).toBeLessThan(0.35)
    }
  })

  test('network: to rør som krysser gir én ytterkant, og en maske gir et omriss til', () => {
    const cross = G.network(
      [
        {
          hw: 20,
          pts: [
            [0, 0],
            [300, 0],
          ],
        },
        {
          hw: 20,
          pts: [
            [150, -150],
            [150, 150],
          ],
        },
      ],
      { blend: 30 },
    )
    expect(cross).toHaveLength(1)
    const [x0, y0, x1, y1] = G.bbox(cross[0])
    expect(x1 - x0).toBeGreaterThan(330)
    expect(x1 - x0).toBeLessThan(345)
    expect(y1 - y0).toBeGreaterThan(330)
    const ring = G.network(
      [
        {
          hw: 15,
          pts: [
            [0, 0],
            [300, 0],
            [300, 300],
            [0, 300],
            [0, 0],
          ],
        },
      ],
      { blend: 20 },
    )
    expect(ring).toHaveLength(2)
    // uten linjer finnes det ikke noe nettverk (og ingen uendelig stor boks å lete i)
    expect(G.network([], { blend: 20 })).toEqual([])
  })

  test('simplify fjerner punkter på rette strekk, men flytter ikke formen', () => {
    const dense = G.resample(square, true, 2)
    const thin = G.simplify(dense, 0.3)
    expect(thin.length).toBeLessThan(dense.length / 10)
    expect(Math.abs(G.area(thin) - G.area(dense))).toBeLessThan(100)
    expect(G.simplify(square, 0.3)).toBe(square)
  })

  test('minRadius finner krumningsradien i en sirkel', () => {
    const circle = G.blob({ c: [0, 0], rx: 80, ry: 80, n: 200 })
    expect(G.minRadius(circle, 3).r).toBeCloseTo(80, 0)
  })

  test('path skriver én desimal og lukker formen', () => {
    expect(
      G.path(
        [
          [1.26, 2],
          [3, 4.04],
        ],
        true,
      ),
    ).toBe('M1.3 2.0 3.0 4.0Z')
    expect(G.path([[0, 0]], false)).toBe('M0.0 0.0')
  })
})

/* ---------- membranbåndet etter zoom ---------- */

describe('membranbåndets tykkelse', () => {
  test('tynt bånd langt ute, aldri under 1,7 px, og full tykkelse i hele nivået «reaksjon»', () => {
    expect(membraneWidth(0.054)).toBeCloseTo(28)
    expect(membraneWidth(0.146)).toBeCloseTo(12, 0)
    expect(membraneWidth(0.215)).toBe(12)
    expect(membraneWidth(0.3)).toBe(12)
    expect(membraneWidth(0.5)).toBeCloseTo(20)
    for (const k of [LOD_LIMITS.midNear[0], LOD_LIMITS.midNear[1], 1, MAX_ZOOM]) {
      expect(membraneWidth(k)).toBe(28)
    }
    for (let k = MIN_ZOOM; k <= MAX_ZOOM; k += 0.01) {
      expect(membraneWidth(k) * k).toBeGreaterThanOrEqual(Math.min(1.7, 28 * k) - 1e-9)
      expect(membraneWidth(k)).toBeLessThanOrEqual(28)
    }
  })

  test('tykkelsen vokser jevnt fra 0,3, og kjernen kommer først frem fra 0,4', () => {
    let previous = membraneWidth(0.3)
    let previousCore = 0
    for (let k = 0.3; k <= MAX_ZOOM; k += 0.005) {
      expect(membraneWidth(k)).toBeGreaterThanOrEqual(previous)
      expect(membraneWidth(k) - previous).toBeLessThan(0.5)
      expect(membraneCore(k)).toBeGreaterThanOrEqual(previousCore)
      previous = membraneWidth(k)
      previousCore = membraneCore(k)
    }
    for (const k of [MIN_ZOOM, 0.15, 0.3, 0.4]) expect(membraneCore(k)).toBe(0)
    expect(membraneCore(0.7)).toBeCloseTo(28 * 0.66)
    expect(membraneCore(MAX_ZOOM)).toBeCloseTo(28 * 0.66)
  })

  test('tallene fra layout/cell.yaml kan sendes inn', () => {
    const band = { thickness: 20, thin: 8, minPx: 2 }
    expect(membraneWidth(0.25, band)).toBe(8)
    expect(membraneWidth(0.1, band)).toBe(20)
    expect(membraneWidth(1, band)).toBe(20)
  })
})

/* ---------- den ekte tegningen ---------- */

describe('layout/cell.yaml (den ekte celletegningen)', () => {
  const { graph, problems } = loadGraph()
  const map = computeLayout(graph)
  const cell = graph.layout.cell
  if (!cell) throw new Error('layout/cell.yaml mangler')
  const zoneRects: Rect[] = map.zones.map((z) => [z.box.x, z.box.y, z.box.w, z.box.h])
  const art: CellArt = buildCellArt(cell, {
    size: map.size,
    origin: map.origin,
    zones: zoneRects,
    scaleText: 'ca.',
  })
  const T = cell.membrane.thickness

  /**
   * Hvor hver vei ligger i cellen: rommet den ligger helt inne i, eller membranene den
   * går over. Sonene selv står i layout/world.yaml.
   */
  const ZONES: Record<
    string,
    { in?: 'cytosol' | 'matrix' | 'nucleus'; crosses?: MembraneGroup[] }
  > = {
    'membrane-transport': { crosses: ['plasma'] },
    glycolysis: { in: 'cytosol' },
    'anaerobic-glycolysis': { in: 'cytosol' },
    'galactose-metabolism': { in: 'cytosol' },
    // Glykogenmetabolismen: fire veier i samme område (de tre siste within glykogenolysen).
    glycogenolysis: { in: 'cytosol' },
    glycogenesis: { in: 'cytosol' },
    'glycogen-debranching': { in: 'cytosol' },
    'glycogenolysis-liver': { in: 'cytosol' },
    'f26bp-regulation': { in: 'cytosol' },
    // Lipidsyntesen (moduluke 15) står på to rette cisterner av glatt ER vest for glykolysen:
    // syntesen av triacylglyserol på den nedre, glyserofosfolipidene på den øvre (within).
    'lipid-synthesis': { crosses: ['er'] },
    'glycerophospholipid-synthesis': { crosses: ['er'] },
    'lipid-synthesis-from-glycerol': { crosses: ['er'] },
    // Lipolysen (moduluke 15) er en rad i cytosol under lipidsyntesen.
    lipolysis: { in: 'cytosol' },
    'fructose-metabolism': { in: 'cytosol' },
    '2-3-bpg-shunt': { in: 'cytosol' },
    gluconeogenesis: { in: 'cytosol' },
    // Variantene av glukoneogenesen: glyserol og alanin kommer inn i cytosol, og laktatveien
    // har PEP-karboksykinase i matriks.
    'gluconeogenesis-from-glycerol': { in: 'cytosol' },
    'gluconeogenesis-from-alanine': { in: 'cytosol' },
    'gluconeogenesis-from-lactate': { in: 'matrix' },
    'pentose-phosphate-pathway': { in: 'cytosol' },
    // De to fasene ligger i området til hele veien (within).
    'pentose-phosphate-oxidative-phase': { in: 'cytosol' },
    'pentose-phosphate-non-oxidative-phase': { in: 'cytosol' },
    // Fettsyresyntesen (moduluke 15): raden i cytosol over mitokondriet. Sitrat går ut av
    // mitokondriet nedenfra, men sporet ligger utenfor området.
    'fatty-acid-synthesis': { in: 'cytosol' },
    // Forlengelse og desaturering (planlagt, uten trinn) ligger i området til
    // fettsyresyntesen (within). Bare stubben fra palmitat peker dit.
    'fatty-acid-elongation-desaturation': { in: 'cytosol' },
    // Kolesterolsyntesen (moduluke 15): serpentinen i cytosol over fettsyresyntesen, under
    // cellemembranen og vest for det lille mitokondriet. Forestringen og gallesyrene ligger i
    // området (within).
    'cholesterol-synthesis': { in: 'cytosol' },
    'cholesterol-esterification': { in: 'cytosol' },
    'bile-acid-synthesis': { in: 'cytosol' },
    // Skytlene går rundt hjørnet nordvest for mitokondriet og over begge membranene.
    'malate-aspartate-shuttle': { crosses: ['mito-outer', 'mito-inner'] },
    'glycerol-3-phosphate-shuttle': { crosses: ['mito-outer', 'mito-inner'] },
    oxphos: { crosses: ['mito-inner'] },
    // Delområdene i oksidativ fosforylering: kompleks II henger på matrikssiden, de to
    // andre går over membranen.
    'oxphos-succinate': { in: 'matrix' },
    'atp-synthesis': { crosses: ['mito-inner'] },
    uncoupling: { crosses: ['mito-inner'] },
    'pyruvate-oxidation': { in: 'matrix' },
    'tca-cycle': { in: 'matrix' },
    'beta-oxidation': { in: 'matrix' },
    // Nedbrytningen av fettsyrer (moduluke 14): aktiveringen i cytosol helt inntil den ytre
    // membranen, karnitinskyttelen over begge membranene, og acetonet i ketogenesens område.
    'fatty-acid-activation': { in: 'cytosol' },
    'carnitine-shuttle': { crosses: ['mito-outer', 'mito-inner'] },
    anaplerosis: { in: 'matrix' },
    ketogenesis: { in: 'matrix' },
    'acetone-formation': { in: 'matrix' },
    'heme-synthesis': { in: 'matrix' },
    // Nitrogenet (moduluke 15): glutamatdehydrogenase og NH₄⁺ i matriks øst for ringen,
    // direkte deaminering i cytosol over peroksisomet (partOf aminosyremetabolismen), og
    // ureasyklusen over østveggen av mitokondriet. Shunten og ureasyntesen fra glutamat
    // ligger i området til ureasyklusen (within).
    'amino-acid-metabolism': { in: 'matrix' },
    'direct-deamination': { in: 'cytosol' },
    'urea-cycle': { crosses: ['mito-outer', 'mito-inner'] },
    'aspartate-argininosuccinate-shunt': { crosses: ['mito-outer', 'mito-inner'] },
    'urea-synthesis-from-glutamate': { crosses: ['mito-outer', 'mito-inner'] },
    // Nysyntesen av puriner (moduluke 16) i cytosol øst for mitokondriet.
    'purine-synthesis': { in: 'cytosol' },
    'prpp-synthesis': { in: 'cytosol' },
    'amp-from-imp': { in: 'cytosol' },
    'gmp-from-imp': { in: 'cytosol' },
    // Nedbrytningen av puriner (moduluke 16) i cytosol sør for mitokondriet.
    'purine-degradation-amp-via-imp': { in: 'cytosol' },
    'purine-degradation-amp-via-adenosine': { in: 'cytosol' },
    'purine-degradation-gmp': { in: 'cytosol' },
    // De fem andre nukleotidveiene (moduluke 16) i stripen nederst i cytosol.
    'pyrimidine-synthesis': { in: 'cytosol' },
    'thymidylate-synthesis': { in: 'cytosol' },
    'deoxyribonucleotide-synthesis': { in: 'cytosol' },
    'purine-salvage': { in: 'cytosol' },
    'nucleotide-phosphorylation': { in: 'cytosol' },
    // Moduluke 17: innenfor kjernehylsteret (ingen membran går gjennom).
    'dna-replication': { in: 'nucleus' },
    'telomere-maintenance': { in: 'nucleus' },
    'nucleotide-excision-repair': { in: 'nucleus' },
    'base-excision-repair': { in: 'nucleus' },
    'mismatch-repair': { in: 'nucleus' },
    'homologous-recombination': { in: 'nucleus' },
    'end-joining-repair': { in: 'nucleus' },
    transcription: { in: 'nucleus' },
    'mrna-processing': { in: 'nucleus' },
    'trna-synthesis': { in: 'nucleus' },
    'rrna-synthesis': { in: 'nucleus' },
    // Modulukene 17 og 18: translasjonen i cytosol, og veien til ER ned i den øverste cisternen.
    'trna-charging': { in: 'cytosol' },
    'translation-initiation': { in: 'cytosol' },
    'translation-elongation': { in: 'cytosol' },
    'translation-termination': { in: 'cytosol' },
    'er-targeting': { crosses: ['er'] },
    // Modulukene 17 og 18: genreguleringen, modifikasjonene av proteiner og mitokondrielt DNA.
    'chromatin-remodeling': { in: 'nucleus' },
    'dna-methylation': { in: 'nucleus' },
    'enhancer-activation': { in: 'nucleus' },
    'secretory-protein-modification': { crosses: ['golgi', 'vesicle'] },
    'vitamin-k-carboxylation': { crosses: ['er'] },
    'protein-phosphorylation': { in: 'cytosol' },
    'ubiquitin-proteasome-pathway': { in: 'cytosol' },
    'mitochondrial-gene-expression': { in: 'matrix' },
    'mitochondrial-dna-replication': { in: 'matrix' },
  }

  interface Area {
    label: string
    rect: Rect
    in?: 'cytosol' | 'matrix' | 'peroxisome' | 'nucleus'
    crosses?: readonly MembraneGroup[]
  }
  /**
   * Ekstra områder for en vei som alt har et hovedområde (`partOf` veien selv): trinnet i
   * ER-lumen i glukoneogenesen ligger på tvers av en cisterne i det glatte ER-et.
   */
  const EXTRA: Record<
    string,
    { in?: 'cytosol' | 'matrix' | 'nucleus'; crosses?: MembraneGroup[] }
  > = {
    gluconeogenesis: { crosses: ['er'] },
    // Utenfor kjerneporene: ferdig mRNA og de ribosomale subenhetene i cytosol.
    'mrna-processing': { in: 'cytosol' },
    'rrna-synthesis': { in: 'cytosol' },
    // Glykoproteinet i den øverste cisternen i det ru ER-et.
    'secretory-protein-modification': { crosses: ['er'] },
    // Stripen vest for reguleringen av fruktose-2,6-bisfosfat, der avgreningen ender i glukose.
    glycogenolysis: { in: 'cytosol' },
    // Ureasyklusens matriks-del og karbamylfosfat, og glutamat over sløyfen i
    // aminosyremetabolismen: alle i matriks, vest for den indre membranen.
    'urea-cycle': { in: 'matrix' },
    'amino-acid-metabolism': { in: 'matrix' },
  }
  const isExtra = (z: (typeof map.zones)[number]) => z.partOf === z.pathway
  const areas: Area[] = [
    ...map.zones.map((z, i) =>
      isExtra(z)
        ? { label: `${z.pathway} (ekstra område)`, rect: zoneRects[i], ...EXTRA[z.pathway] }
        : { label: z.pathway, rect: zoneRects[i], ...ZONES[z.pathway] },
    ),
    ...cell.proposedZones.map((z) => ({ label: `forslag: ${z.id}`, ...z })),
    ...cell.reserved.map((z) => ({ label: `reservert: ${z.name}`, ...z })),
  ]

  const bigInner = art.groups['mito-inner'].find((m) => !m.mini)
  if (!bigInner) throw new Error('det store mitokondriet mangler')
  const region = {
    cytosol: (p: G.Point) =>
      G.inside(p, art.groups.plasma[0].pts) &&
      !art.groups['mito-outer'].some((m) => G.inside(p, m.pts)) &&
      !G.inside(p, art.nucleusMid),
    matrix: (p: G.Point) => G.inside(p, bigInner.pts),
    nucleus: (p: G.Point) => G.inside(p, art.nucleusMid),
    peroxisome: (p: G.Point) => art.groups.peroxisome.some((m) => G.inside(p, m.pts)),
  }
  const corners = ([x, y, w, h]: Rect): G.Point[] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x + w / 2, y + h / 2],
  ]
  const within = (p: readonly [number, number], [x, y, w, h]: Rect) =>
    p[0] > x && p[0] < x + w && p[1] > y && p[1] < y + h
  /** Avstanden fra et punkt til et rektangel (0 inne i det). */
  const rectDistance = (p: G.Point, [x, y, w, h]: Rect) =>
    Math.hypot(Math.max(x - p[0], 0, p[0] - (x + w)), Math.max(y - p[1], 0, p[1] - (y + h)))

  test('innholdet og layouten er uten feil, og cell.yaml leses som celletegning', () => {
    expect(problems.map(formatProblem)).toEqual([])
    expect(map.cell).toBe(cell)
  })

  test('hver vei i world.yaml har en plass i tabellen over rom og membraner', () => {
    // En vei kan ha flere ekstra områder (partOf veien selv): ureasyklusen har to. Hver vei
    // står én gang i tabellen over ekstra områder.
    const main = map.zones.filter((z) => !isExtra(z))
    expect(main.map((z) => z.pathway).sort()).toEqual(Object.keys(ZONES).sort())
    // Hvert ekstra område hører til en vei som har et hovedområde, og står i sin egen tabell.
    // Ureasyklusen har to ekstra områder (matriks-delen og karbamylfosfat), begge i matriks.
    const extra = map.zones.filter(isExtra)
    expect([...new Set(extra.map((z) => z.pathway))].sort()).toEqual(Object.keys(EXTRA).sort())
    for (const zone of extra) expect(main.some((z) => z.pathway === zone.pathway)).toBe(true)
  })

  test('verden har vokst nedover og mot vest, og ingen sone har flyttet seg', () => {
    expect(map.size).toEqual([11000, 6500])
    // Et andre område for samme vei står som «vei (2)».
    const rects: Record<string, Rect> = {}
    map.zones.forEach((z, i) => {
      if (isExtra(z)) return
      let key = z.pathway
      for (let n = 2; key in rects; n++) key = `${z.pathway} (${n})`
      rects[key] = zoneRects[i]
    })
    // Området for glukose-6-fosfatase på det glatte ER-et sto som forslag i cell.yaml. Det
    // er nå et ekstra område for glukoneogenesen, på samme sted.
    // Glykogenolysen har også et ekstra område: stripen vest for reguleringen av
    // fruktose-2,6-bisfosfat, der avgreningen ender i glukose.
    // Moduluke 15: aminosyremetabolismen har et ekstra område for glutamat, og ureasyklusen
    // to i matriks (sløyfens matriks-del og karbamylfosfat vest for den).
    expect(map.zones.filter(isExtra).map((z) => [z.box.x, z.box.y, z.box.w, z.box.h])).toEqual([
      [180, 1030, 140, 210],
      [5680, 3295, 380, 200],
      [5680, 3500, 380, 640],
      [5300, 3700, 380, 440],
      [3040, 1300, 520, 330],
      // Moduluke 17: ferdig mRNA og de ribosomale subenhetene i cytosol, utenfor kjerneporene.
      [160, 3620, 440, 300],
      [160, 4360, 440, 280],
      // Moduluke 18: glykoproteinet i ER-lumen.
      [2620, 4600, 220, 140],
    ])
    expect(cell.proposedZones.map((z) => z.id)).toEqual(['peroxisomal-oxidation'])
    expect(rects).toEqual({
      // Gikk fra y 230 med høyde 250. Utvidet opp mot blodbåndet da glukoseopptaket ble
      // tegnet (stasjonen for glukose i ekstracellulærvæsken med tegningen).
      'membrane-transport': [1400, 170, 800, 310],
      glycolysis: [1300, 520, 1100, 2400],
      // Den østre delen (x 1760–2000) er gitt til glukoneogenese fra alanin. Laktat og
      // veikortet står der de sto.
      'anaerobic-glycolysis': [1300, 2940, 440, 260],
      'gluconeogenesis-from-alanine': [1760, 2940, 240, 260],
      'galactose-metabolism': [320, 540, 900, 170],
      // Området holdt av til den planlagte veien glycogen-metabolism var [320, 750, 900, 250].
      // Det er utvidet inn i ledig cytosol og tatt over av de fire veiene i
      // glykogenmetabolismen (moduluke 14). Ingen andre områder flyttet seg.
      glycogenolysis: [180, 720, 1100, 310],
      glycogenesis: [180, 720, 1100, 310],
      'glycogen-debranching': [180, 720, 1100, 310],
      'glycogenolysis-liver': [180, 720, 1100, 310],
      'f26bp-regulation': [320, 1040, 900, 190],
      // Lipidsyntesen (moduluke 15) var [320, 1460, 900, 220] med en antydning. Den er
      // tegnet på to cisterner av glatt ER og har fått hele stripen mellom reguleringen av
      // fruktose-2,6-bisfosfat og fruktosen. Glyserofosfolipidene og lipidsyntesen fra
      // glyserol ligger i området (within). Fruktosen og 2,3-BPG (bare antydninger) var
      // [320, 1720, 900, 190] og [320, 1950, 900, 190] og er flyttet ned og gjort lavere, i
      // samme rekkefølge som før (fruktosen øverst, så antydningene ikke krysser hverandre).
      // Lipolysen er ny, under dem. Høyden var 730 og er 829 (ned til fruktosen), så
      // strukturformlene får plass under den nedre cisternen.
      'lipid-synthesis': [220, 1250, 1040, 829],
      'glycerophospholipid-synthesis': [220, 1250, 1040, 829],
      'lipid-synthesis-from-glycerol': [220, 1250, 1040, 829],
      // Toppen av de to står så lavt at navnet ved enden av hver antydning går klar av den
      // nedre cisternen og av hverandre.
      'fructose-metabolism': [320, 2080, 900, 150],
      '2-3-bpg-shunt': [320, 2240, 900, 40],
      lipolysis: [320, 2290, 900, 300],
      // Aminosyremetabolismen (moduluke 15) var [320, 2180, 900, 380] i cytosol vest for
      // glykolysen, der antydningen «aminosyrer» sto. Den er flyttet til matriks øst for
      // α-ketoglutarat, der glutamatdehydrogenase er tegnet, med et andre område for glutamat
      // over ureasyklusen. Den direkte deamineringen står i cytosol under linjen fra pyruvat,
      // over peroksisomet, og hører til aminosyremetabolismen (partOf). Den var 860 bred og er
      // 880, så strukturformelen av serin får plass nordøst for stasjonen.
      'amino-acid-metabolism': [5110, 3295, 570, 300],
      'direct-deamination': [2020, 2930, 880, 210],
      gluconeogenesis: [2420, 520, 460, 2400],
      // Inne i returløpet til glukoneogenesen (within).
      'gluconeogenesis-from-glycerol': [2440, 1700, 440, 420],
      // Pentosefosfatveien (moduluke 14) er utvidet 300 enheter mot øst, inn i den vestre
      // delen av området til fettsyresyntesen: den oksidative fasen står på én vannrett
      // linje fra glukose-6-fosfat, og navn, kofaktorbuer og enzymnavn trenger plass
      // mellom stasjonene. De to fasene ligger i området (within).
      'pentose-phosphate-pathway': [2960, 520, 1800, 700],
      'pentose-phosphate-oxidative-phase': [2960, 520, 1800, 700],
      'pentose-phosphate-non-oxidative-phase': [2960, 520, 1800, 700],
      // Tegnet med oksidativ fosforylering: området nådde før bare så vidt over membranen
      // og er utvidet til hele intermembranrommet over den rette strekningen og øverste
      // del av matriks. Delområdene (within) og de to skytlene er nye.
      oxphos: [3580, 1980, 2260, 660],
      'oxphos-succinate': [3760, 2240, 300, 300],
      'atp-synthesis': [4960, 1980, 640, 660],
      uncoupling: [5620, 1980, 220, 660],
      'malate-aspartate-shuttle': [2880, 1810, 690, 810],
      'glycerol-3-phosphate-shuttle': [2900, 1920, 480, 400],
      'pyruvate-oxidation': [3160, 2640, 760, 320],
      'tca-cycle': [4000, 2640, 1100, 1200],
      // De øverste 240 enhetene er gitt til glukoneogenese fra laktat: sporet med
      // PEP-karboksykinase i mitokondriet, under linjen til pyruvatkarboksylase. Da
      // β-oksidasjonen ble tegnet (moduluke 14), ble området flyttet til den nedre delen av
      // det, inntil den indre membranen: aktiveringen og karnitinskyttelen ligger langs
      // vestveggen (deres egne områder, partOf), og ringen med de fire reaksjonene under.
      'beta-oxidation': [3120, 3680, 880, 440],
      // Aktiveringen var [2770, 3490, 160, 430]: 60 høyere, så strukturformelen av fettsyren
      // får plass under stasjonen.
      'fatty-acid-activation': [2770, 3490, 160, 490],
      'carnitine-shuttle': [2940, 3460, 400, 220],
      'gluconeogenesis-from-lactate': [3090, 3070, 830, 240],
      // Ureasyklusen (moduluke 15) var [5250, 3300, 1500, 900]. Den er tegnet som en sløyfe
      // over østveggen av mitokondriet: hovedområdet er cytosol-delen over membranene, og
      // matriks-delen og karbamylfosfat er ekstra områder (over). Shunten og ureasyntesen fra
      // glutamat ligger i området (within).
      'urea-cycle': [6080, 3295, 960, 845],
      'aspartate-argininosuccinate-shunt': [6080, 3295, 960, 845],
      'urea-synthesis-from-glutamate': [6080, 3295, 960, 845],
      // Kom med sitronsyresyklusen. De to første er masterplanens områder, som sto som
      // `reserved` i cell.yaml til veiene fikk id (ketonlegemene ga fra seg den nederste
      // delen til hemsyntesen). De to siste er nye.
      // Den vestre delen (180 enheter) er gitt til pentosefosfatveien (moduluke 14). Området
      // var [4780, 520, 1220, 1000]. Da fettsyresyntesen ble tegnet (moduluke 15), ble det en
      // lavere stripe like over mitokondriet, med raden og sitrat i cytosol.
      'fatty-acid-synthesis': [4800, 1300, 1340, 540],
      // Forlengelse og desaturering av fettsyrer (planlagt) har samme område som
      // fettsyresyntesen (within).
      'fatty-acid-elongation-desaturation': [4800, 1300, 1340, 540],
      // Kolesterolsyntesen (moduluke 15) er ny: cytosol over fettsyresyntesen, fra øst for
      // pentosefosfatveien til vest for det lille mitokondriet. Forestringen og gallesyrene
      // ligger i området (within). Ingen andre områder flyttet seg.
      'cholesterol-synthesis': [4880, 360, 1280, 920],
      'cholesterol-esterification': [4880, 360, 1280, 920],
      'bile-acid-synthesis': [4880, 360, 1280, 920],
      // De øverste 120 enhetene er gitt til oksidativ fosforylering (strukturformlene til
      // ADP og ATP, og navnet på matriks under raden med stasjoner). Da ketogenesen ble
      // tegnet (moduluke 14), fikk den den østre delen, inntil den indre membranen og helt
      // opp til oksidativ fosforylering, og hemsyntesen (ikke tegnet) et mindre område i vest,
      // ved stubben fra sitrat. Acetonet ligger i området til ketogenesen (within).
      ketogenesis: [5440, 2650, 660, 640],
      'acetone-formation': [5440, 2650, 660, 640],
      // Hemsyntesen (ikke tegnet) lå over sporet til glutamatdehydrogenase ([5140, 2920, 280,
      // 260]). Den ligger nå mellom ringen og karbamylfosfat (moduluke 15).
      'heme-synthesis': [5120, 3600, 160, 100],
      anaplerosis: [3160, 2970, 830, 100],
      // Nysyntesen av puriner (moduluke 16) er ny. Ingen andre områder flyttet seg.
      'purine-synthesis': [6300, 1500, 740, 1380],
      'prpp-synthesis': [6300, 1500, 740, 1380],
      'amp-from-imp': [6300, 1500, 740, 1380],
      'gmp-from-imp': [6300, 1500, 740, 1380],
      // Nedbrytningen av puriner (moduluke 16), der tre lysosomer og et lite mitokondrie sto.
      'purine-degradation-amp-via-imp': [4530, 4840, 1900, 600],
      'purine-degradation-amp-via-adenosine': [4530, 4840, 1900, 600],
      'purine-degradation-gmp': [4530, 4840, 1900, 600],
      // De fem andre nukleotidveiene (moduluke 16), i stripen som kom til da cellen ble høyere.
      'pyrimidine-synthesis': [2940, 5550, 3860, 360],
      'thymidylate-synthesis': [4640, 5920, 1140, 240],
      'deoxyribonucleotide-synthesis': [2980, 5990, 1480, 190],
      'purine-salvage': [560, 5600, 1060, 440],
      'nucleotide-phosphorylation': [1740, 5600, 1180, 440],
      'dna-replication': [-3260, 2200, 1960, 520],
      'telomere-maintenance': [-1300, 2340, 860, 240],
      'nucleotide-excision-repair': [-3380, 2780, 1900, 720],
      'base-excision-repair': [-3380, 2780, 1900, 720],
      'mismatch-repair': [-3380, 2780, 1900, 720],
      'homologous-recombination': [-1460, 2780, 1120, 720],
      'end-joining-repair': [-1460, 2780, 1120, 720],
      transcription: [-3420, 3620, 1280, 300],
      'mrna-processing': [-2140, 3620, 1560, 300],
      'trna-synthesis': [-1560, 4110, 1000, 260],
      'rrna-synthesis': [-2940, 4560, 1700, 340],
      'trna-charging': [620, 3940, 660, 600],
      'translation-initiation': [620, 3620, 720, 300],
      'translation-elongation': [1340, 3620, 780, 900],
      'translation-termination': [2120, 3620, 520, 260],
      'er-targeting': [2120, 4160, 500, 580],
      'chromatin-remodeling': [-2420, 1740, 1460, 360],
      'dna-methylation': [-2660, 1500, 1540, 210],
      'enhancer-activation': [-2420, 1740, 1460, 360],
      'secretory-protein-modification': [3380, 4860, 860, 340],
      'vitamin-k-carboxylation': [1260, 4600, 600, 140],
      'protein-phosphorylation': [2080, 5190, 760, 160],
      'ubiquitin-proteasome-pathway': [560, 5200, 1140, 240],
      'mitochondrial-gene-expression': [4820, 4145, 1160, 100],
      'mitochondrial-dna-replication': [4820, 4145, 1160, 100],
    })
  })

  test('glykolysen står der den sto før verden ble høyere', () => {
    const at = (key: string) => {
      const node = map.nodes.get(key)
      return node ? [node.x, node.y] : null
    }
    expect(at('glucose')).toEqual([1800, 640])
    expect(at('pyruvate')).toEqual([1800, 640 + 9 * 240])
  })

  test('tegningen ligger inne i verden', () => {
    const [x0, y0, x1, y1] = G.bbox(art.membranes.flatMap((m) => m.pts))
    expect(x0 - T / 2).toBeGreaterThan(map.origin[0])
    expect(y0 - T / 2).toBeGreaterThan(0)
    expect(x1 + T / 2).toBeLessThan(map.origin[0] + map.size[0])
    expect(y1 + T / 2).toBeLessThan(map.size[1])
  })

  test('alle organellene er tegnet, og hver kjernepore har sin sekk i kjernehylsteret', () => {
    for (const group of MEMBRANE_GROUPS) expect(art.groups[group].length, group).toBeGreaterThan(0)
    expect(art.membranes).toHaveLength(
      MEMBRANE_GROUPS.reduce((sum, g) => sum + art.groups[g].length, 0),
    )
    expect(art.groups.plasma).toHaveLength(1)
    // ett stort mitokondrie pluss de små, hvert med ytre og indre membran
    expect(art.groups['mito-outer']).toHaveLength(1 + cell.miniMitochondria.length)
    expect(art.groups['mito-inner']).toHaveLength(1 + cell.miniMitochondria.length)
    expect(art.groups.envelope).toHaveLength(cell.nucleus.pores)
    expect(art.pores).toHaveLength(cell.nucleus.pores)
    expect(art.groups.lysosome).toHaveLength(cell.lysosomes.length)
    expect(art.groups.peroxisome).toHaveLength(cell.peroxisomes.length)
    expect(art.points.bound.big.length).toBeGreaterThan(0)
    expect(art.points.bound.small).toHaveLength(art.points.bound.big.length)
    // alle de frie ribosomene og polysomene fikk plass
    expect(art.points.free.mrna).toHaveLength(cell.ribosomes?.polysomes ?? 0)
    expect(art.points.free.big.length).toBeGreaterThanOrEqual(
      (cell.ribosomes?.free ?? 0) + 5 * (cell.ribosomes?.polysomes ?? 0),
    )
  })

  test('tegningen er den samme hver gang den regnes ut', () => {
    const again = buildCellArt(cell, {
      size: map.size,
      origin: map.origin,
      zones: zoneRects,
      scaleText: 'ca.',
    })
    expect(again.groupPath).toEqual(art.groupPath)
    expect(again.free).toEqual(art.free)
    expect(again.nucleus).toEqual(art.nucleus)
  })

  test('alle membraner går med klokka, så normalen peker ut av formen', () => {
    for (const m of art.membranes) expect(G.area(m.pts)).toBeGreaterThan(0)
  })

  test.each(areas)('$label ligger i riktig rom', (area) => {
    if (!area.in) return
    expect(corners(area.rect).every(region[area.in])).toBe(true)
  })

  test.each(areas)('$label: bare membranene den skal krysse, går gjennom den', (area) => {
    const allowed = area.crosses ?? []
    let clearance = Infinity
    for (const m of art.membranes) {
      if (allowed.includes(m.group)) continue
      for (const p of m.pts) clearance = Math.min(clearance, rectDistance(p, area.rect) - T / 2)
    }
    expect(clearance).toBeGreaterThanOrEqual(0)
    for (const group of allowed) {
      expect(art.groups[group].some((m) => m.pts.some((p) => within(p, area.rect)))).toBe(true)
    }
  })

  test('ingen ribosomer, sentrosom eller faste membranproteiner i en sone', () => {
    const points: (readonly [number, number])[] = [
      ...art.points.free.big,
      ...art.points.bound.big,
      ...(cell.centrosome ? [cell.centrosome.c] : []),
    ]
    for (const area of areas) {
      expect(
        points.filter((p) => within(p, area.rect)),
        area.label,
      ).toEqual([])
      expect(
        art.proteins.filter((P) => !P.placeholder && within(P.p, area.rect)).map((P) => P.kind),
        area.label,
      ).toEqual([])
    }
  })

  test('frie ribosomer ligger i cytosol, unna alt som er holdt av', () => {
    const pad = cell.ribosomes?.clearance ?? 0
    const quiet: Rect[] = [...areas.map((a) => a.rect), ...cell.quiet]
    for (const p of art.points.free.big) {
      expect(region.cytosol(p)).toBe(true)
      for (const r of quiet) expect(rectDistance(p, r)).toBeGreaterThanOrEqual(pad)
    }
  })

  test('bundne ribosomer sitter bare på cytosolsiden av ru ER og ytre kjernemembran', () => {
    const hosts = [...art.groups.er, ...art.groups.envelope]
    for (const p of art.points.bound.big) {
      expect(hosts.some((m) => G.inside(p, m.pts))).toBe(false)
      expect(G.inside(p, art.nucleusMid)).toBe(false)
      // stor subenhet inntil membranen: avstanden til nærmeste senterlinje er omtrent T/2 + r
      const d = Math.min(
        ...hosts.map((m) => {
          const q = m.pts[G.nearestIndex(m.pts, p)]
          return Math.hypot(q[0] - p[0], q[1] - p[1])
        }),
      )
      expect(d).toBeGreaterThan(T / 2 + 6)
      expect(d).toBeLessThan(T / 2 + 16)
    }
  })

  test('indre membran er rett på y = 2220 der elektrontransportkjeden skal stå', () => {
    const top = bigInner.pts.filter((p) => p[0] > 3560 && p[0] < 5840 && p[1] < 2400)
    expect(top.length).toBeGreaterThan(200)
    expect(Math.max(...top.map((p) => Math.abs(p[1] - 2220)))).toBeLessThan(1)
  })

  test('plasmamembranen er så godt som flat over membrantransporten', () => {
    // Kurven går gjennom tre punkter på y = 358, men svinger et par enheter mellom dem.
    const flat = art.groups.plasma[0].pts.filter((p) => p[0] > 1400 && p[0] < 2200 && p[1] < 1000)
    expect(flat.length).toBeGreaterThan(90)
    expect(Math.max(...flat.map((p) => Math.abs(p[1] - 358)))).toBeLessThan(3)
  })

  test('ingen to membraner overlapper, heller ikke motsatte vegger i samme fold', () => {
    const size = 64
    const grid = new Map<string, [number, number, number, number][]>()
    art.membranes.forEach((m, mi) =>
      m.pts.forEach((p, pi) => {
        const key = Math.floor(p[0] / size) + ',' + Math.floor(p[1] / size)
        const list = grid.get(key)
        if (list) list.push([p[0], p[1], mi, pi])
        else grid.set(key, [[p[0], p[1], mi, pi]])
      }),
    )
    let minGap = Infinity
    let at = ''
    art.membranes.forEach((m, mi) =>
      m.pts.forEach((p, pi) => {
        const cx = Math.floor(p[0] / size)
        const cy = Math.floor(p[1] / size)
        for (let x = cx - 1; x <= cx + 1; x++) {
          for (let y = cy - 1; y <= cy + 1; y++) {
            for (const q of grid.get(x + ',' + y) ?? []) {
              if (q[2] === mi) {
                // samme membran: bare punkter som ligger langt unna langs kurven
                const d = Math.abs(q[3] - pi)
                if (Math.min(d, m.pts.length - d) < 14) continue
              } else if (q[2] < mi) continue
              const gap = Math.hypot(q[0] - p[0], q[1] - p[1]) - T
              if (gap < minGap) {
                minGap = gap
                at = `${m.group} mot ${art.membranes[q[2]].group} ved ${Math.round(p[0])}, ${Math.round(p[1])}`
              }
            }
          }
        }
      }),
    )
    // Det trangeste stedet i dag er mellom to Golgi-render (se øyeblikksbildet nederst).
    expect(minGap, at).toBeGreaterThanOrEqual(0)
  })

  test('ingen sving er skarpere enn lipidhodene kan følge', () => {
    let min = Infinity
    let where = ''
    for (const m of art.membranes) {
      const r = G.minRadius(G.resample(m.pts, true, 3), 3)
      if (r.r < min) {
        min = r.r
        where = `${m.group} ved ${Math.round(r.at[0])}, ${Math.round(r.at[1])}`
      }
    }
    // Under T/2 ville den innerste hoderaden brettet seg over seg selv.
    expect(min, where).toBeGreaterThanOrEqual(T / 2)
  })

  test('membranproteinene sitter på membranen sin, og plassholderne er de cell.yaml sier', () => {
    expect(art.proteins).toHaveLength(cell.proteins.length)
    for (const P of art.proteins) {
      expect(Math.hypot(P.n[0], P.n[1])).toBeCloseTo(1)
      expect(P.half).toBe((GLYPHS[P.kind].half * T) / GLYPH_THICKNESS)
      const hit = nearestOn(art, P.membrane, P.p)
      expect(hit?.p).toEqual(P.p)
    }
    // Plassholderne fjernes fra cell.yaml når veien som eier dem bygges. Listen følger filen.
    const kinds = (list: readonly { kind: string; placeholder: boolean }[]) =>
      list
        .filter((P) => P.placeholder)
        .map((P) => P.kind)
        .sort()
    expect(kinds(art.proteins)).toEqual(kinds(cell.proteins))
    // kompleksene står på den rette strekningen, med matriks på −y (normalen peker opp, ut av matriks)
    for (const P of art.proteins.filter((p) => p.membrane === 'mito-inner' && p.placeholder)) {
      expect(P.p[1]).toBeCloseTo(2220, 0)
      expect(P.n[1]).toBeLessThan(-0.99)
    }
  })

  test('nivået et protein tegnes fra: plassholdere fra «vei», faste fra «reaksjon»', () => {
    for (const P of art.proteins) expect(P.lod, P.kind).toBe(P.placeholder ? 'mid' : 'near')
  })

  test('proteinformene følger membrantykkelsen i cell.yaml', () => {
    // I dag er de like: formene er tegnet for den tykkelsen filen oppgir.
    expect(T).toBe(GLYPH_THICKNESS)
    const thick = buildCellArt(
      { ...cell, membrane: { ...cell.membrane, thickness: 2 * T } },
      { size: map.size, origin: map.origin, zones: zoneRects },
    )
    const scaleOf = (transform: string) => {
      const [a, b] = transform.slice(7).split(' ').map(Number)
      return Math.hypot(a, b)
    }
    for (const P of thick.proteins) {
      expect(scaleOf(P.transform)).toBeCloseTo(2, 3)
      expect(P.half).toBe(GLYPHS[P.kind].half * 2)
    }
    for (const P of art.proteins) expect(scaleOf(P.transform)).toBeCloseTo(1, 3)
  })

  test('navn på proteiner skjules sammen med enzymnavnene, organellnavn gjør det ikke', () => {
    const hidden = art.labels.filter((l) => l.hide === 'enzymes').map((l) => l.text)
    // hvert navn som står ved et protein i cell.yaml
    for (const P of cell.proteins) if (P.label) expect(hidden).toContain(P.label)
    expect(art.labels.filter((l) => l.kind === 'protein').every((l) => l.hide === 'enzymes')).toBe(
      true,
    )
    // og navnet ved GLUT-plassholderen, som står som en egen forklaring
    for (const l of art.labels.filter((l) => l.text.includes('GLUT'))) {
      expect(l.hide).toBe('enzymes')
    }
    for (const l of art.labels.filter((l) => l.kind === 'organelle' || l.kind === 'part')) {
      expect(l.hide, l.text).toBeUndefined()
    }
  })

  test('navnene: organeller fra «celle», alle plassert, pekestreker ender i tegningen', () => {
    const organelles = art.labels.filter((l) => l.kind === 'organelle')
    expect(organelles.map((l) => l.text).sort()).toEqual(
      [
        'Golgi-apparatet',
        'cellekjerne',
        'glatt ER',
        'lysosom',
        'mitokondrie',
        'peroksisom',
        'ru ER',
      ].sort(),
    )
    expect(organelles.every((l) => l.lod === 'far')).toBe(true)
    for (const l of art.labels) {
      expect(Number.isFinite(l.x) && Number.isFinite(l.y), l.text).toBe(true)
      expect(l.x).toBeGreaterThan(map.origin[0])
      expect(l.x).toBeLessThan(map.origin[0] + map.size[0])
      expect(l.y).toBeGreaterThan(0)
      expect(l.y).toBeLessThan(map.size[1])
    }
    const pore = art.labels.find((l) => l.text === 'kjernepore')?.leader
    expect(art.pores.some((p) => p.p[0] === pore?.x2 && p.p[1] === pore?.y2)).toBe(true)
    const polysome = art.labels.find((l) => l.text.startsWith('frie ribosomer'))
    expect(polysome).toBeDefined()
    // målestrekene har teksten som ble sendt inn (kommer fra content/facts.yaml i appen)
    const scale = art.labels.filter((l) => l.kind === 'scale')
    expect(scale).toHaveLength(art.scaleMarks.length)
    expect(scale.every((l) => l.text === 'ca.' && l.lod === 'atom')).toBe(true)
    expect(
      buildCellArt(cell, { size: map.size, origin: map.origin, zones: zoneRects }).labels.filter(
        (l) => l.kind === 'scale',
      ),
    ).toEqual([])
  })

  test('membrannavnene i world.yaml festes til den tegnede membranen, på riktig side', () => {
    const views = buildCompartmentViews(graph, map).filter((c) => c.labelSide)
    // ER-membranen (moduluke 15) har navnet fritt under den nedre cisternen i lipidsyntesen,
    // ikke festet langs membranen: der ville det stått oppå navnene på stasjonene når kartet er
    // zoomet ut (se testen under).
    expect(views.map((c) => c.id).sort()).toEqual(['imm', 'omm', 'plasma-membrane'])
    expect(Object.fromEntries(views.map((c) => [c.id, c.labelRoom]))).toEqual({
      'plasma-membrane': 'extracellular',
      omm: 'cytosol',
      imm: 'matrix',
    })
    for (const c of views) {
      const group = cell.compartments[c.id]
      const side = c.labelSide
      expect(group).toBeDefined()
      if (!side) continue
      const place = membraneLabelPlace(art, group, c.labelAt, side)
      const hit = nearestOn(art, group, c.labelAt)
      if (!place || !hit) throw new Error(c.id)
      expect(place.rotate).toBeGreaterThan(-90.1)
      expect(place.rotate).toBeLessThanOrEqual(90)
      // navnet står T/2 + 5 fra senterlinjen, utenfor (1) eller innenfor (-1) formen
      expect(Math.hypot(place.x - hit.p[0], place.y - hit.p[1])).toBeCloseTo(T / 2 + 5)
      expect(G.inside([place.x, place.y], hit.membrane.pts)).toBe(side === -1)
      // og festepunktet ligger nær det layouten ba om
      expect(Math.hypot(hit.p[0] - c.labelAt[0], hit.p[1] - c.labelAt[1])).toBeLessThan(40)
    }
  })

  test('navnet på ER-membranen står fritt like under den nedre cisternen i lipidsyntesen', () => {
    const er = buildCompartmentViews(graph, map).find((c) => c.id === 'er-membrane')
    if (!er) throw new Error('er-membrane')
    expect(er.labelSide).toBeUndefined()
    // Den nedre cisternen: den tegnede ER-membranen med lavest underkant i området.
    const rect = graph.layout.world?.compartments['er-membrane']?.rect
    if (!rect) throw new Error('er-membrane har ingen rect')
    const [rx, ry, rw, rh] = rect
    const cisterns = art.groups.er.filter((m) => {
      const [x0, y0, x1, y1] = G.bbox(m.pts)
      return x0 >= rx - 60 && x1 <= rx + rw + 60 && y0 >= ry - 120 && y1 <= ry + rh + 60
    })
    expect(cisterns.length).toBeGreaterThan(0)
    const bottom = Math.max(...cisterns.map((m) => G.bbox(m.pts)[3]))
    const [x, y] = er.labelAt
    expect(y).toBeGreaterThan(bottom)
    expect(y - bottom).toBeLessThan(200)
    expect(x).toBeGreaterThanOrEqual(rx)
    expect(x).toBeLessThan(rx + rw)
  })

  test('navnet på ER-membranen står innenfor plasmamembranen og fri av «glatt ER» ved den minste zoomen i nivået «vei»', () => {
    const er = buildCompartmentViews(graph, map).find((c) => c.id === 'er-membrane')
    if (!er) throw new Error('er-membrane')
    // Navnet er midtstilt og har fast størrelse på skjermen (10 px, store bokstaver med
    // sperring, src/map/map.css): ved den minste zoomen tar det mest plass i verden. Bredden
    // er anslått romslig (textWidth regner med små bokstaver uten sperring).
    const k = LOD_LIMITS.farMid[0]
    const half = (textWidth(er.name.toUpperCase(), 10) * 1.4) / 2 / k
    const halfHeight = 7 / k
    const [x, y] = er.labelAt
    for (const p of [
      [x - half, y - halfHeight],
      [x - half, y + halfHeight],
      [x + half, y - halfHeight],
      [x + half, y + halfHeight],
    ] as G.Point[]) {
      expect(G.inside(p, art.cellPlain), `${p}`).toBe(true)
    }
    // «glatt ER» står over navnet, med minst en linjehøyde (13 px) mellom midtlinjene.
    const smooth = art.labels.find(
      (l) => l.text === 'glatt ER' && Math.abs(l.x - x) < 400 && Math.abs(l.y - y) < 300,
    )
    if (!smooth) throw new Error('glatt ER')
    expect(smooth.y).toBeLessThan(y)
    expect((y - smooth.y) * k).toBeGreaterThanOrEqual(13)
  })

  test('kompartmentene kan fortsatt velges: boksene dekker de tegnede formene', () => {
    const boxOf = (id: string) => targetOf(graph, map, { kind: 'compartment', id })?.box
    const covers = (id: string, pts: G.Point[], slack: number) => {
      const box = boxOf(id)
      if (!box) throw new Error(id)
      const [x0, y0, x1, y1] = G.bbox(pts)
      expect(x0).toBeGreaterThan(box.x - slack)
      expect(y0).toBeGreaterThan(box.y - slack)
      expect(x1).toBeLessThan(box.x + box.w + slack)
      expect(y1).toBeLessThan(box.y + box.h + slack)
    }
    covers('cytosol', art.groups.plasma[0].pts, 140)
    covers('omm', art.groups['mito-outer'][0].pts, 70)
    covers('matrix', bigInner.pts, 70)
    expect(boxOf('extracellular')).toEqual({ x: -3800, y: 0, w: 11000, h: 6500 })
  })

  /* ---------- lipidlaget ---------- */

  describe('det dobbelte lipidlaget', () => {
    const index = indexBilayer(art.membranes, cell.membrane)

    test('hvert blad har et helt antall lipider med jevn avstand (ingen skjøt)', () => {
      expect(index.leaflets).toHaveLength(2 * art.membranes.length)
      for (const leaf of index.leaflets) {
        expect(Number.isInteger(leaf.count)).toBe(true)
        expect(leaf.count).toBeGreaterThan(8)
        expect(Math.abs(leaf.spacing - cell.membrane.spacing)).toBeLessThan(0.2)
      }
    })

    test('antallet lipider og fliser er innenfor budsjettet', () => {
      expect(index.lipids).toBeGreaterThan(0)
      expect(index.lipids).toBeLessThan(55000)
      expect(index.tiles.size).toBeLessThan(340)
      const largest = Math.max(...[...index.tiles.values()].map((t) => t.length / 5))
      expect(largest).toBeLessThan(700)
      expect([...index.tiles.values()].reduce((sum, t) => sum + t.length / 5, 0)).toBe(index.lipids)
    })

    test('hodene står i hver sin rad, og halene peker inn mot midten av membranen', () => {
      const off = T / 2 - cell.membrane.head
      const plasma = art.groups.plasma[0]
      const dense = G.resample(plasma.pts, true, 3)
      let checked = 0
      for (const [key, arr] of index.tiles) {
        const [cx, cy] = key.split(',').map(Number)
        // en flis på den flate strekningen over membrantransporten: bare plasmamembranen der
        if (cy !== 1 || cx < 5 || cx > 5) continue
        for (let i = 0; i < arr.length; i += 5) {
          const p: G.Point = [arr[i], arr[i + 1]]
          expect(Math.hypot(arr[i + 2], arr[i + 3])).toBeCloseTo(1)
          const q = dense[G.nearestIndex(dense, p)]
          expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeCloseTo(off, 0)
          // halespissen ligger nærmere senterlinjen enn hodet
          const tip: G.Point = [
            p[0] + arr[i + 2] * (cell.membrane.head + index.tailLength),
            p[1] + arr[i + 3] * (cell.membrane.head + index.tailLength),
          ]
          expect(Math.abs(tip[1] - 358)).toBeLessThan(3.5)
          expect(arr[i + 4]).toBeCloseTo(1, 1)
          checked++
        }
      }
      expect(checked).toBeGreaterThan(50)
    })

    test('lipidene utelates under membranproteinene', () => {
      const r = cell.membrane.head
      for (const m of art.membranes) {
        for (const P of m.proteins) {
          for (const arr of index.tiles.values()) {
            for (let i = 0; i < arr.length; i += 5) {
              const dx = arr[i] - P.p[0]
              const dy = arr[i + 1] - P.p[1]
              if (Math.abs(dx) > 60 || Math.abs(dy) > 60) continue
              const along = Math.abs(dx * -P.n[1] + dy * P.n[0])
              const across = Math.abs(dx * P.n[0] + dy * P.n[1])
              expect(along >= P.half + r || across >= T).toBe(true)
            }
          }
        }
      }
    })

    test('en flis blir til prikker (hoder) og to haler per lipid', () => {
      const key = '5,1'
      const paths = tilePaths(index, key)
      expect(paths.lipids).toBe((index.tiles.get(key)?.length ?? 0) / 5)
      expect(paths.heads.match(/h\.01/g)).toHaveLength(paths.lipids)
      // rett hale: M…L…, hale med knekk: M…L…L…
      expect(paths.tails.match(/M/g)).toHaveLength(2 * paths.lipids)
      expect(paths.tails.match(/L/g)).toHaveLength(3 * paths.lipids)
      expect(tilePaths(index, 'finnes,ikke')).toEqual({ heads: '', tails: '', lipids: 0 })
    })

    /** Flest fliser og lipider i et vindu på w × h piksler ved skala k, over de tetteste stedene. */
    const busiest = (w: number, h: number, k: number) => {
      let tiles = 0
      let lipids = 0
      // cristae (to steder), kjernehylster med ru ER, og nettverket av glatt ER
      for (const [cx, cy] of [
        [3600, 4450],
        [4400, 4400],
        [1900, 4300],
        [3300, 1500],
      ]) {
        const view: [number, number, number, number] = [
          cx - w / 2 / k,
          cy - h / 2 / k,
          cx + w / 2 / k,
          cy + h / 2 / k,
        ]
        const keys = tilesIn(index, tileRange(cell.membrane, view))
        tiles = Math.max(tiles, keys.length)
        lipids = Math.max(
          lipids,
          keys.reduce((sum, key) => sum + (index.tiles.get(key)?.length ?? 0) / 5, 0),
        )
      }
      return { tiles, lipids }
    }

    /** Minste skala der lipidene tegnes i et vindu på w × h (uten slakken i grensen). */
    const firstShownAt = (w: number, h: number) =>
      Math.max(LOD_LIMITS.nearAtom[0], Math.sqrt((w * h) / LIPID_MAX_AREA))

    test('lipidene tegnes bare på innerste nivå, og bare når utsnittet er lite nok', () => {
      const [down, up] = LOD_LIMITS.nearAtom
      expect(lipidsShown(false, 'near', 1.1, 1440, 900)).toBe(false)
      expect(lipidsShown(false, 'atom', 1.5, 0, 0)).toBe(false)
      // 1440 × 900: i hele nivået, også nederst i hysteresen
      expect(lipidsShown(false, 'atom', up, 1440, 900)).toBe(true)
      expect(lipidsShown(false, 'atom', down, 1440, 900)).toBe(true)
      // 2560 × 1440: det tofargede båndet står til man er nesten helt inne
      expect(lipidsShown(false, 'atom', up, 2560, 1440)).toBe(false)
      expect(lipidsShown(false, 'atom', MAX_ZOOM, 2560, 1440)).toBe(true)
      // litt slakk når de allerede vises, så laget ikke blinker på grensen
      const edge = Math.sqrt((2560 * 1440) / LIPID_MAX_AREA)
      expect(lipidsShown(false, 'atom', edge * 0.99, 2560, 1440)).toBe(false)
      expect(lipidsShown(true, 'atom', edge * 0.99, 2560, 1440)).toBe(true)
      expect(lipidsShown(true, 'atom', edge * 0.9, 2560, 1440)).toBe(false)
    })

    test('bare flisene i synsfeltet vises, og det tetteste stedet holder budsjettet', () => {
      // Budsjettet gjelder det som er på skjermen, uansett vindu: høyst 90 path (tre per
      // flis) og 9000 lipider, målt på det tetteste stedet ved skalaen der lipidene kommer.
      // 1440 × 900 er referansen: der kommer de ved nedre grense for nivået «atom».
      for (const [w, h] of [
        [1440, 900],
        [1920, 1080],
        [2560, 1440],
        [3840, 2160],
      ]) {
        const k = firstShownAt(w, h)
        if (k > MAX_ZOOM) {
          // så stort vindu at lipidene aldri tegnes: da står det tofargede båndet
          expect(lipidsShown(false, 'atom', MAX_ZOOM, w, h), `${w} × ${h}`).toBe(false)
          continue
        }
        expect(lipidsShown(false, 'atom', k * 1.001, w, h), `${w} × ${h}`).toBe(true)
        const most = busiest(w, h, k)
        expect(most.tiles * 3, `${w} × ${h}`).toBeLessThanOrEqual(90)
        expect(most.lipids, `${w} × ${h}`).toBeLessThanOrEqual(9000)
      }
      // referansevinduet, der nivået «atom» begynner og nederst i hysteresen
      const reference = busiest(1440, 900, LOD_LIMITS.nearAtom[1])
      expect(reference.tiles * 3).toBeLessThanOrEqual(60)
      expect(reference.lipids).toBeLessThanOrEqual(6000)
      expect(reference.tiles).toBeGreaterThan(8)
      expect(busiest(1440, 900, LOD_LIMITS.nearAtom[0]).lipids).toBeLessThanOrEqual(7000)
      // helt inne, over plasmamembranen: en håndfull fliser
      const close = tilesIn(index, tileRange(cell.membrane, [1400, 150, 2210, 656]))
      expect(close.length).toBeLessThanOrEqual(4)
      expect(tilesIn(index, tileRange(cell.membrane, [-900, -900, -500, -500]))).toEqual([])
    })

    test('hurtiglageret holder de sist brukte flisene og kaster de eldste', () => {
      const cache = new TileCache(index)
      const all = [...index.tiles.keys()]
      const first = cache.show(all.slice(0, 5))
      expect(first.map((t) => t.key)).toEqual(all.slice(0, 5))
      // samme flis gir samme objekt igjen (ikke regnet ut på nytt)
      expect(cache.show(all.slice(0, 1))[0].tails).toBe(first[0].tails)
      for (let i = 0; i < all.length; i += 5) cache.show(all.slice(i, i + 5))
      expect(cache.size).toBeLessThanOrEqual(cell.membrane.maxTiles)
      // flere synlige enn taket: alle beholdes så lenge de vises
      expect(cache.show(all.slice(0, 60))).toHaveLength(60)
      expect(cache.size).toBe(60)
    })
  })

  /* ---------- fagstoffet som følger tegningen ---------- */

  test('hvert avsnitt i tegnforklaringen viser merkene sine, som størrelsene', () => {
    const facts = buildLegendFacts(graph, cell)
    // Et forelest avsnitt (finnes ikke i cell.yaml i dag) skal ikke få «Ikke fra forelesning».
    const lectured = {
      ...facts.notes[0],
      id: 'test-lectured',
      about: 'Forelest avsnitt',
      lecture: true,
    }
    const notes = [...facts.notes, lectured]
    const body = render(Legend, {
      props: { open: true, embedded: true, cell: true, lod: 'far', facts: { ...facts, notes } },
    }).body.replace(/<!--[\s\S]*?-->/g, '')
    const part = body.slice(body.indexOf('class="notes'))
    for (const fact of notes) {
      const start = part.search(new RegExp(`<b[^>]*>${fact.about}\\.</b>`))
      expect(start, fact.id).toBeGreaterThan(-1)
      const paragraph = part.slice(start, part.indexOf('</p>', start))
      expect(paragraph.includes('badge-addition'), fact.id).toBe(!fact.lecture)
      expect(paragraph.includes('Ikke fra forelesning'), fact.id).toBe(!fact.lecture)
      expect(paragraph.includes('badge-draft'), fact.id).toBe(fact.review.status === 'draft')
    }
    // Blodkaret er ikke forelest, og står merket.
    expect(facts.notes.find((f) => f.id === 'blood-vessel-sinusoid')?.lecture).toBe(false)
  })

  test('alt fagstoff tegnforklaringen viser om cellen, ligger i content/facts.yaml', () => {
    const facts = buildLegendFacts(graph, cell)
    const all = [
      facts.intro,
      facts.levels.near,
      facts.levels.atom,
      facts.keys.ribosome,
      facts.keys.pore,
      ...facts.notes,
      ...facts.sizes,
    ]
    // hver plass i cell.yaml peker på et faktum som finnes (ellers ville teksten stille blitt borte)
    expect(all.every((fact) => fact !== undefined)).toBe(true)
    expect(facts.notes).toHaveLength(cell.facts.notes.length)
    expect(facts.sizes).toHaveLength(cell.facts.sizes.length)
    expect(facts.notes.length).toBeGreaterThan(0)
    expect(facts.sizes.length).toBeGreaterThan(0)
    for (const fact of all) {
      // tillegg, ikke forelesningsstoff, og aldri merket som kontrollert av andre enn studenten.
      // Unntaket er tykkelsen på lipidlaget, som står som påskrift i membranfiguren i
      // forelesningen om fettsyrer og fettsyresyntese (s. 2).
      expect(fact?.lecture, fact?.id).toBe(fact?.id === 'lipid-bilayer-thickness')
      expect(fact?.review.status, fact?.id).toBe('draft')
    }
    // størrelsene er tall, resten er setninger
    expect(facts.sizes.every((fact) => fact.value !== undefined)).toBe(true)
    expect(facts.notes.every((fact) => fact.text !== undefined)).toBe(true)
    expect(facts.intro?.text).toContain('ikke hentet fra forelesningene')
    // tallet ved målestrekene er det samme faktumet, hentet gjennom cell.yaml
    const fromGraph = cellArtFor(graph)
    expect(fromGraph?.error).toBeNull()
    const scale = fromGraph?.art?.labels.filter((l) => l.kind === 'scale') ?? []
    expect(scale).toHaveLength(cell.scaleMarks.length)
    expect(cell.facts.scale).toBeDefined()
    expect(scale.every((l) => l.text === graph.facts.get(cell.facts.scale ?? '')?.value)).toBe(true)
    // og tegningen regnes bare ut én gang per lastet innhold
    expect(cellArtFor(graph)).toBe(fromGraph)
  })

  /* ---------- øyeblikksbilde ---------- */

  test('øyeblikksbilde av den godkjente tegningen', () => {
    // Tallene under er ikke krav. De er avlest fra tegningen slik den ble godkjent, og står
    // her for at en utilsiktet endring i geometrien skal bli oppdaget. Kravene (ingen
    // overlapp, ingen for skarpe svinger, budsjettet for lipidlaget, hva som ligger i hvilket
    // rom) står i testene over, som ulikheter.
    //
    // Steg 2b: det store peroksisomet er gjort lavere og flyttet litt ned og mot vest, så
    // navnet på pyruvatoksidasjonen får plass mellom det og linjen fra pyruvat i nivået
    // «celle». Lengden, lipidene, rutene og klaringene under er avlest etter den endringen.
    //
    // Moduluke 15 (aminosyrer og ureasyklusen): de nye områdene holder tre frie ribosomer
    // borte (117 før). Selve tegningen er uendret.
    //
    // Moduluke 15 (lipidene): to nye, rette cisterner av glatt ER vest for glykolysen (er
    // 13 → 15, membraner 67 → 69, lengde, lipider og ruter øker tilsvarende). Området til
    // fettsyresyntesen er en lavere stripe enn før, og cytosol over den er ledig: seks
    // flere frie ribosomer (114 før). Resten av tegningen er uendret.
    //
    // Moduluke 15 (kolesterol): det nye området til kolesterolsyntesen i cytosol over
    // fettsyresyntesen holder fem frie ribosomer borte (120 før). Membranene og organellene er
    // uendret, men de frie ribosomene og polysomene er strødd på nytt: polysomet med navnet
    // «frie ribosomer (polysom)» står nå sør for lysosomene, like under stubben «til muskel,
    // hjerte og hjerne», og navnet har flyttet ca. 1050 ned (layout/cell.yaml).
    //
    // Moduluke 18 (mitokondrielt DNA): én crista er kortere, så raden får plass i matriks, og
    // områdene i ER og Golgi holder bundne ribosomer borte.
    //
    // Slår denne testen feil etter en bevisst endring i layout/cell.yaml (for eksempel når
    // GLUT-plassholderen fjernes fordi membrantransporten er bygget): se over tegningen i
    // nettleseren, og skriv så inn de nye tallene her.
    const clearance = (label: string) => {
      const area = areas.find((a) => a.label === label)
      if (!area) throw new Error(label)
      let min = Infinity
      for (const m of art.membranes) {
        if (area.crosses?.includes(m.group)) continue
        for (const p of m.pts) min = Math.min(min, rectDistance(p, area.rect) - T / 2)
      }
      return Math.round(min)
    }
    let minRadius = Infinity
    for (const m of art.membranes) {
      minRadius = Math.min(minRadius, G.minRadius(G.resample(m.pts, true, 3), 3).r)
    }
    const index = indexBilayer(art.membranes, cell.membrane)
    expect({
      membranes: art.membranes.length,
      groups: Object.fromEntries(MEMBRANE_GROUPS.map((g) => [g, art.groups[g].length])),
      totalLength: Math.round(art.membranes.reduce((sum, m) => sum + G.length(m.pts, true), 0)),
      plasma: G.bbox(art.groups.plasma[0].pts).map(Math.round),
      mitoOuter: G.bbox(art.groups['mito-outer'][0].pts).map(Math.round),
      mitoInner: G.bbox(bigInner.pts).map(Math.round),
      boundRibosomes: art.points.bound.big.length,
      freeRibosomes: art.points.free.big.length,
      clearance: {
        oxphos: clearance('oxphos'),
        'beta-oxidation': clearance('beta-oxidation'),
        'pyruvate-oxidation': clearance('pyruvate-oxidation'),
        gluconeogenesis: clearance('gluconeogenesis'),
        glycolysis: clearance('glycolysis'),
        'peroxisomal-oxidation': clearance('forslag: peroxisomal-oxidation'),
      },
      // skarpeste sving, avrundet til én desimal
      minRadius: Math.round(minRadius * 10) / 10,
      lipids: index.lipids,
      tiles: index.tiles.size,
      largestTile: Math.max(...[...index.tiles.values()].map((t) => t.length / 5)),
    }).toEqual({
      membranes: 74,
      groups: {
        plasma: 1,
        'mito-outer': 6,
        'mito-inner': 6,
        envelope: 18,
        er: 16,
        golgi: 6,
        vesicle: 14,
        lysosome: 3,
        peroxisome: 4,
      },
      totalLength: 143624,
      plasma: [-3726, 312, 7128, 6343],
      mitoOuter: [2949, 1880, 6256, 4770],
      mitoInner: [3061, 2215, 6143, 4658],
      boundRibosomes: 526,
      // 115 (9 polysomer) før purinene (moduluke 16) tok cytosol øst og sør for mitokondriet.
      freeRibosomes: 85,
      clearance: {
        oxphos: 4,
        'beta-oxidation': 12,
        'pyruvate-oxidation': 53,
        gluconeogenesis: 67,
        glycolysis: 145,
        'peroxisomal-oxidation': 28,
      },
      minRadius: 15,
      // 39941 med plassholderen for GLUT. Bæreren for glukoseopptaket er smalere.
      // 41172 med de to cisternene i lipidsyntesen (moduluke 15).
      // 39026 og 232 fliser (251 før) da tre lysosomer og et lite mitokondrie ble tatt bort for
      // nedbrytningen av puriner (moduluke 16).
      // Så ble cellen 800 høyere nederst, med ett lysosom og ett lite mitokondrie til.
      // Så fikk cellekjernen et eget rom i vest (moduluke 16–18): 40864 og 245 før.
      lipids: 50144,
      tiles: 312,
      largestTile: 622,
    })
  })
})

/* ---------- skjema og lasting ---------- */

describe('layout/cell.yaml: skjema', () => {
  const minimal = `
membrane: { thickness: 28, thin: 12, minPx: 1.7, head: 2.5, spacing: 5.7, tile: 320, maxTiles: 48 }
cell: { outline: [[100, 100], [900, 100], [900, 900], [100, 900]] }
mitochondrion:
  outer: [[300, 300], [700, 300], [700, 700], [300, 700]]
  inner: [[350, 350], [650, 350], [650, 650], [350, 650]]
  cristaHalfWidth: 30
  cristaNeck: 20
nucleus:
  { c: [200, 800], rx: 60, ry: 50, seed: 1, envelopeHalfWidth: 10, pores: 4, poreGap: 30,
    nucleolus: { at: [0, 0], rx: 10, ry: 10, seed: 2 } }
er: { halfWidth: 10 }
`

  test('leses som celletegning, ikke som veilayout', () => {
    const { graph, problems } = buildFromFiles({ 'layout/cell.yaml': minimal })
    expect(problems.map(formatProblem)).toEqual([])
    expect(graph.layout.cell?.membrane.thickness).toBe(28)
    expect(graph.layout.pathways.size).toBe(0)
    // uten world.yaml tegnes ingen celle
    expect(computeLayout(graph).cell).toBeNull()
  })

  test('en minimal tegning uten ribosomer, Golgi og sentrosom kan bygges', () => {
    const art = buildCellArt(
      CellLayout.parse(buildFromFiles({ 'layout/cell.yaml': minimal }).data.cell),
      {
        size: [1000, 1000],
        zones: [],
      },
    )
    expect(art.groups.plasma).toHaveLength(1)
    expect(art.groups.envelope).toHaveLength(4)
    expect(art.centrosome).toBeNull()
    expect(art.ribosomes.big).toBe('')
    expect(art.labels).toEqual([])
  })

  test('skrivefeil i en nøkkel og ukjent membrangruppe er skjemafeil', () => {
    const typo = buildFromFiles({ 'layout/cell.yaml': minimal + 'lysosmes: []\n' })
    expect(typo.problems).toHaveLength(1)
    expect(typo.problems[0]).toMatchObject({ code: 'schema', file: 'layout/cell.yaml' })
    expect(typo.graph.layout.cell).toBeNull()
    const group = buildFromFiles({
      'layout/cell.yaml':
        minimal + 'proteins:\n  - { membrane: kjerne, near: [1, 1], kind: porin }\n',
    })
    expect(group.problems[0]).toMatchObject({ code: 'schema', path: 'proteins[0].membrane' })
  })

  test('et navn må ha en plass', () => {
    const { problems } = buildFromFiles({
      'layout/cell.yaml': minimal + 'labels:\n  - { text: lysosom, kind: part, lod: mid }\n',
    })
    expect(problems).toHaveLength(1)
    expect(problems[0].code).toBe('schema')
  })

  test('et nettverk av glatt ER må ha minst én linje', () => {
    const { problems, graph } = buildFromFiles({
      'layout/cell.yaml': minimal.replace(
        'er: { halfWidth: 10 }',
        'er: { halfWidth: 10, smooth: { network: { blend: 54, lines: [] } } }',
      ),
    })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ code: 'schema', path: 'er.smooth.network.lines' })
    expect(graph.layout.cell).toBeNull()
  })

  test('tall som ikke gir en tegning, blir et problem og ikke et krasj', () => {
    const world = 'size: [1000, 1000]\n'
    const ok = buildFromFiles({ 'layout/world.yaml': world, 'layout/cell.yaml': minimal })
    expect(ok.problems.map(formatProblem)).toEqual([])
    expect(cellArtFor(ok.graph)?.art?.groups.plasma).toHaveLength(1)
    // uten world.yaml tegnes ingen celle, og da er det heller ingenting å melde
    expect(cellArtFor(buildFromFiles({ 'layout/cell.yaml': minimal }).graph)).toBeNull()
    // Skjemaet stopper de tallene vi vet at geometrien ikke tåler. Sikkerhetsnettet under
    // prøves derfor ved å tvinge frem en feil: en tegning uten omriss av cellen.
    const cell = ok.graph.layout.cell
    if (!cell) throw new Error('cell.yaml ble ikke lest')
    const broken = {
      ...ok.graph,
      layout: { ...ok.graph.layout, cell: { ...cell, cell: undefined as never } },
    }
    const result = cellArtFor(broken)
    expect(result?.art).toBeNull()
    expect(result?.error).toBeTruthy()
    const found = checkCellArt(broken)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({
      severity: 'error',
      code: 'cell-art',
      file: 'layout/cell.yaml',
      entity: 'cell:cell',
    })
    expect(found[0].message).toContain('tegningen kunne ikke bygges')
    expect(checkCellArt(ok.graph)).toEqual([])
  })

  test('facts i cell.yaml må peke på tilleggsfakta som finnes', () => {
    const facts = `
- { id: wall, about: tykkelsen på en vegg, value: ca. 5 nm, lecture: false, note: læreboktall }
`
    const { problems } = buildFromFiles({
      'content/facts.yaml': facts,
      'layout/cell.yaml':
        minimal + 'facts: { scale: wall, intro: finnes-ikke, sizes: [wall, borte] }\n',
    })
    expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual([
      'unknown-reference facts.intro',
      'unknown-reference facts.sizes[1]',
    ])
  })

  test('compartments må peke på kompartmenter som finnes', () => {
    const { problems } = buildFromFiles({
      'layout/cell.yaml': minimal + 'compartments: { finnes-ikke: plasma }\n',
    })
    expect(problems.map((p) => p.code)).toEqual(['unknown-reference'])
  })
})

/* ---------- blodkaret (layout/world.yaml, blood.vessel) ---------- */

describe('blodkaret over cellen', () => {
  const { graph } = loadGraph()
  const map = computeLayout(graph)
  const cell = graph.layout.cell
  const blood = graph.layout.world?.blood
  if (!cell || !blood?.vessel) throw new Error('cell.yaml eller blood.vessel mangler')
  const vessel = blood.vessel
  const zoneRects: Rect[] = map.zones.map((z) => [z.box.x, z.box.y, z.box.w, z.box.h])
  const art = buildCellArt(cell, { size: map.size, origin: map.origin, zones: zoneRects })
  const v = buildVessel(vessel, vesselReach(map.size[0], MIN_ZOOM, map.origin[0]))
  const T = cell.membrane.thickness
  /** Veggen er tre membranbredder bred (src/map/far.css): halvparten på hver side av midtlinjen. */
  const HALF_NEAR = 1.5 * T
  const plasma = art.groups.plasma[0].pts
  /** Øverste punkt på plasmamembranen ved x (midtlinjen). */
  const cellTop = (x: number) =>
    Math.min(...plasma.filter((p) => Math.abs(p[0] - x) < 12).map((p) => p[1]))

  test('tegnes likt hver gang (fast frø)', () => {
    expect(buildVessel(vessel, vesselReach(map.size[0], MIN_ZOOM, map.origin[0]))).toEqual(v)
  })

  test('går ut av bildet på begge sider, også helt zoomet ut på en bred skjerm', () => {
    const [w] = map.size
    const middle = map.origin[0] + w / 2
    // Panoreringsflaten i MapCanvas (translateExtent) går fra -¼ til 1¼ av bredden. Er den
    // smalere enn skjermen, sentrerer d3 den: midten av bildet er da midten av verden.
    const half = Math.max(0.75 * w, WIDEST_SCREEN / MIN_ZOOM / 2)
    for (const line of [v.near, v.far]) {
      expect(line[0][0]).toBeLessThan(middle - half)
      expect(line[line.length - 1][0]).toBeGreaterThan(middle + half)
    }
    // Ute i forlengelsen er veggen rett og hel: åpningene og blodcellene står bare der karet
    // er tegnet i layout/world.yaml.
    const x0 = vessel.near[0][0]
    const x1 = vessel.near[vessel.near.length - 1][0]
    for (const p of [...v.openings.near, ...v.openings.far, ...v.cells.map((c) => [c.x, c.y])]) {
      expect(p[0]).toBeGreaterThanOrEqual(x0)
      expect(p[0]).toBeLessThanOrEqual(x1)
    }
  })

  test('veggen mot cellen følger cellens overside med et smalt rom imellom, og krysser den aldri', () => {
    const gaps: number[] = []
    for (let x = 600; x <= 6700; x += 50) {
      const top = cellTop(x)
      // Fra veggens kant mot cellen til membranens kant, med full bredde (nivået «reaksjon»).
      gaps.push(top - T / 2 - (wallY(v.near, x) + HALF_NEAR))
    }
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(40)
    // Øst for membrantransporten ligger veggen tett inntil (vest for den står navnene, og
    // ved skulderen i øst gir den litt mer luft). Over navnet på membrantransporten (x 2100
    // til 2800) er veggen løftet litt, så navnet får luft.
    const east = gaps.slice(Math.round((3000 - 600) / 50), Math.round((6400 - 600) / 50) + 1)
    expect(Math.max(...east)).toBeLessThanOrEqual(110)
  })

  test('proteinene i plasmamembranen stikker ikke inn i veggen', () => {
    for (const p of art.proteins.filter((p) => p.membrane === 'plasma' && p.p[1] < 700)) {
      expect(p.p[1] - 50 - (wallY(v.near, p.p[0]) + HALF_NEAR), p.kind).toBeGreaterThan(0)
    }
  })

  test('glukose i ekstracellulærvæsken står under veggen, og glukose i blodet inne i karet', () => {
    const outside = map.nodes.get('glucose@extracellular')!
    expect(outside.y - 20).toBeGreaterThan(wallY(v.near, outside.x) + HALF_NEAR)
    const at = graph.layout.world?.landmarks['glucose@blood']?.at
    if (!at) throw new Error('glukose i blodet mangler')
    expect(at[1]).toBeGreaterThan(wallY(v.far, at[0]) + HALF_NEAR)
    expect(at[1]).toBeLessThan(wallY(v.near, at[0]) - HALF_NEAR)
    // Båndet (fargen bak navnene) dekker lumen der glukosen er.
    expect(blood.band[0]).toBeLessThanOrEqual(wallY(v.far, at[0]))
    expect(blood.band[1]).toBeGreaterThanOrEqual(wallY(v.near, at[0]))
  })

  test('etappen fra blodet går gjennom en åpning i veggen', () => {
    for (const x of vessel.openings.at) {
      expect(v.openings.near.some((p) => Math.abs(p[0] - x) < 2)).toBe(true)
    }
    // Åpningene ligger ikke ved kjernene, og det er få av dem: veggen er hel det meste av veien.
    for (const n of vessel.nuclei) {
      const along = n.wall === 'near' ? v.openings.near : v.openings.far
      expect(along.every((p) => Math.abs(p[0] - n.x) > n.length / 2)).toBe(true)
    }
    const span = v.near[v.near.length - 1][0] - v.near[0][0]
    expect(v.openings.near.length * vessel.openings.length).toBeLessThan(span * 0.25)
  })

  test('de røde blodcellene ligger i karet, aldri over navnene, og de fleste vises i nivået «celle»', () => {
    const thickness = { face: 1, tilt: 0.62, side: 0.3 }
    for (const c of v.cells) {
      const across = (c.size * thickness[c.view]) / 2
      expect(c.y - across).toBeGreaterThan(wallY(v.far, c.x))
      expect(c.y + across).toBeLessThan(wallY(v.near, c.x))
      const box = [c.x - c.size / 2, c.y - c.size / 2, c.size, c.size]
      const hits = (k: readonly number[]) =>
        box[0] < k[0] + k[2] &&
        k[0] < box[0] + box[2] &&
        box[1] < k[1] + k[3] &&
        k[1] < box[1] + box[3]
      expect(vessel.cells.keepClear.some(hits)).toBe(false)
      if (c.far) expect(vessel.cells.keepClearFar.some(hits)).toBe(false)
    }
    // I nivået «celle» er de fleste med (flate skiver), så antallet ikke faller brått når man
    // zoomer ut fra «vei». Bare de som ville stått over navnene der, er borte.
    const far = v.cells.filter((c) => c.far).length
    expect(far).toBeGreaterThan(v.cells.length / 2)
    // Alle tre tegningene er med.
    expect(new Set(v.cells.map((c) => c.view))).toEqual(new Set(['face', 'tilt', 'side']))
    // Færrest sett fra siden.
    const count = (view: string) => v.cells.filter((c) => c.view === view).length
    expect(count('side')).toBeLessThan(count('face'))
    expect(count('side')).toBeLessThan(count('tilt'))
    // Ingen ligger oppå hverandre (sentrene er minst en halv diameter fra hverandre).
    for (let i = 1; i < v.cells.length; i++) {
      const [a, b] = [v.cells[i - 1], v.cells[i]]
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(Math.min(a.size, b.size) / 2)
    }
    // Nøkternt: kulissen tegnes om ved panorering.
    expect(v.cells.length).toBeLessThan(80)
  })

  test('karet er noen få stier, ikke ett element per blodcelle eller <use>', () => {
    // Kulissen stilberegnes på nytt hver gang man tar tak i kartet (markøren arves), og det
    // koster etter antall elementer. <use> regnes med sitt eget kopierte tre.
    const source = readFileSync(new URL('../src/map/CellScenery.svelte', import.meta.url), 'utf8')
    const from = source.indexOf('<g class="mk-blood">')
    const block = source.slice(from, source.indexOf('\n  {/if}', from))
    expect(block).toContain('mk-endo-nucleus')
    expect(block).not.toContain('<use')
    expect(block).not.toMatch(/#each blood\.cells/)
    for (const d of [v.red.rim, v.red.ring, v.red.pale, v.redFar.rim, v.redFar.pale])
      expect(d.length).toBeGreaterThan(0)
  })
})
