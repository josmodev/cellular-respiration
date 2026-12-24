// Fra layout/cell.yaml til tegning: alle membranomriss som punktlister og alt det faste
// i tegningen som ferdige SVG-stier. Ren modul uten DOM. Regnes ut én gang per innlasting
// (cellArtFor), aldri per bilde: målt til ca. 80 ms i Chromium på en bærbar, og 300–400 ms
// med prosessoren strupet 4–6 ganger. Det skjer før første bilde tegnes. Blir det for tregt
// på svake maskiner, er neste steg å regne tegningen ut når appen bygges.
// Komponentene som tegner resultatet er src/map/CellScenery.svelte og CellLabels.svelte.
// Lipidlaget lages av src/cell/bilayer.ts.
//
// Hver membran er en lukket senterlinje for ett dobbelt lipidlag, med klokka, slik at
// normalen peker ut av formen (se geom.ts).
import type { Graph } from '../model/graph'
import type { CellLabel, CellLayout, MembraneGroup, MembraneProteinKind } from '../model/schema'
import * as G from './geom'
import type { Bounds, Point } from './geom'
import { PROTEIN_GLYPHS } from './proteins'

export type Rect = readonly [number, number, number, number]

/** Rekkefølgen gruppene tegnes i. */
export const MEMBRANE_GROUPS: readonly MembraneGroup[] = [
  'plasma',
  'mito-outer',
  'mito-inner',
  'envelope',
  'er',
  'golgi',
  'vesicle',
  'lysosome',
  'peroxisome',
]

/** Et stykke av en membran der lipidene utelates, fordi et protein står der. */
export interface Cutout {
  /** Punktet på membranens senterlinje. */
  p: Point
  /** Utovernormalen der. */
  n: Point
  /** Halv bredde i membranen, der lipidene utelates. */
  half: number
}

export interface PlacedProtein extends Cutout {
  kind: MembraneProteinKind
  placeholder: boolean
  /** Groveste zoomnivå proteinet tegnes på. */
  lod: 'mid' | 'near'
  label: string | undefined
  membrane: MembraneGroup
  /** SVG-transform til proteinets lokale ramme (se GLYPHS). */
  transform: string
}

export interface Membrane {
  group: MembraneGroup
  /** Lukket senterlinje, med klokka, jevnt fordelt med 8 enheters avstand. */
  pts: Point[]
  bbox: Bounds
  /**
   * Lipidene utelates under disse: proteinene i celletegningen, og proteinene veiene
   * tegner selv i membranen (respirasjonskompleksene, transportørene).
   */
  proteins: Cutout[]
  /** Hører til et lite mitokondrie. */
  mini: boolean
  /**
   * Tegnes ikke i nivået «celle» på telefonen (navnetrinn 0): et rør i nettverket av glatt ER
   * med `hideOnPhone` (layout/cell.yaml). Står ikke i `groupPath`, men i `phonePath`.
   */
  hideOnPhone: boolean
}

/** Én form i et membranprotein, i proteinets lokale ramme. */
export interface GlyphShape {
  d: string
  /** site = åpning/bindingssted (lyst fyll), arm = strek uten fyll. */
  cls?: 'site' | 'arm'
}

export interface PlacedCellLabel {
  text: string
  x: number
  y: number
  /** Grader. */
  rotate: number
  anchor: 'start' | 'middle' | 'end'
  /** Tekstens forskyvning i etikettenheter. */
  dx: number
  dy: number
  kind: CellLabel['kind'] | 'protein' | 'scale'
  lod: CellLabel['lod']
  minor: boolean
  /** Vises bare når hele cellen vises. */
  farOnly?: boolean
  halo: CellLabel['halo']
  onDark: boolean
  /** Pekestrek fra navnet til et punkt i tegningen. */
  leader: { x1: number; y1: number; x2: number; y2: number } | null
  /** Navnet på et protein: skjules sammen med enzymnavnene («Skjul navn»). */
  hide: CellLabel['hide']
  /** Innføringen «I mikroskopet» et klikk på navnet åpner. */
  opens?: CellLabel['opens']
}

export interface CellArt {
  /** Membrantykkelsen geometrien er lagt opp for. */
  thickness: number
  membranes: Membrane[]
  groups: Record<MembraneGroup, Membrane[]>
  /** Ett `d` per gruppe: alle omrissene i gruppen, tynnet ut til 0,3 enheters avvik. */
  groupPath: Record<MembraneGroup, string>
  /**
   * Omrissene som ikke tegnes i nivået «celle» på telefonen (Membrane.hideOnPhone), per
   * gruppe. Tom streng uten.
   */
  phonePath: Record<MembraneGroup, string>
  /** Plasmamembranen uten eksocytosefiguren, og indre mitokondriemembran uten cristae. */
  cellPlain: Point[]
  matrixPlain: Point[]
  /** Midten av kjernehylsteret (mellom de to kjernemembranene). */
  nucleusMid: Point[]
  nucleus: {
    d: string
    gradient: { cx: number; cy: number; r: number }
    chromatin: string
    clumps: string
    threads: string
    nucleolus: string
    nucleolusSpots: string
  }
  pores: { p: Point; n: Point; transform: string }[]
  /** Kjerneporen i lokal ramme: to ringhalvdeler, kurv (kjernesiden) og tråder (cytosolsiden). */
  poreShape: {
    rings: { x: number; y: number; width: number; height: number }[]
    basket: string
    basketRing: { cy: number; rx: number; ry: number }
    filaments: string
  }
  /** Punktene bak prikkstiene under (til kontrollen i testene). */
  points: {
    bound: { big: Point[]; small: Point[] }
    free: { big: Point[]; small: Point[]; mrna: Point[][] }
  }
  /** Bundne ribosomer: prikkstier for stor og liten subenhet. */
  ribosomes: { big: string; small: string }
  /** Frie ribosomer og polysomer, med mRNA-trådene. */
  free: { big: string; small: string; mrna: string }
  grains: { lysosome: string; peroxisome: string }
  mtDNA: string
  centrosome: {
    c: Point
    halo: number
    microtubules: string
    centrioles: [string, string]
  } | null
  proteins: PlacedProtein[]
  scaleMarks: { transform: string; d: string }[]
  /** Navnene i tegningen med ferdig plassering. Målestrekenes tekst har kind 'scale'. */
  labels: PlacedCellLabel[]
}

const STEP = 8
const f1 = (v: number) => v.toFixed(1)
const rad = (deg: number) => (deg * Math.PI) / 180
const add = (p: readonly [number, number], v: readonly [number, number], s: number): Point => [
  p[0] + v[0] * s,
  p[1] + v[1] * s,
]
const smooth = (x: number) => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x
  return t * t * (3 - 2 * t)
}

/* ---------- membranproteiner ---------- */

const rrect = (x: number, y: number, w: number, h: number, r = 0): string =>
  r > 0
    ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
    : `M${x} ${y}H${x + w}V${y + h}H${x}Z`
const ellipse = (cx: number, cy: number, rx: number, ry = rx): string =>
  `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`

/** Membrantykkelsen formene i GLYPHS er tegnet for. */
export const GLYPH_THICKNESS = 28

/**
 * Membranproteiner som enkle former i en lokal ramme: x langs membranen, y tvers gjennom
 * den, +y UT av formen membranen omslutter (for plasmamembranen: ut av cellen, for indre
 * mitokondriemembran: mot intermembranrommet, for lysosomet: mot cytosol). Membranen
 * dekker y fra −14 til 14 (GLYPH_THICKNESS). Er membranen i layout/cell.yaml tykkere eller
 * tynnere, skaleres rammen med, så proteinet alltid spenner over membranen.
 * half = halv bredde i membranen, der lipidene utelates.
 */
export const GLYPHS: Record<MembraneProteinKind, { half: number; shapes: GlyphShape[] }> = {
  channel: {
    half: 14,
    shapes: [{ d: rrect(-13, -19.5, 11, 39, 5) }, { d: rrect(2, -19.5, 11, 39, 5) }],
  },
  porin: {
    half: 15,
    shapes: [{ d: rrect(-14, -17, 28, 34, 7) }, { d: rrect(-4.5, -17, 9, 34, 3), cls: 'site' }],
  },
  carrier: {
    half: 12,
    shapes: [{ d: rrect(-11, -18.5, 22, 37, 10) }, { d: ellipse(0, 6, 3.6), cls: 'site' }],
  },
  receptor: {
    half: 6,
    shapes: [
      { d: rrect(-4, -17, 8, 40, 3.5) },
      { d: 'M-10 36Q-10 23 0 23Q10 23 10 36Q0 29 -10 36Z' },
    ],
  },
  // V-ATPase: hodet (V1) står på cytosolsiden
  vatpase: {
    half: 17,
    shapes: [
      { d: rrect(-16, -15, 32, 30, 6) },
      { d: rrect(-3.5, 15, 7, 16) },
      { d: ellipse(0, 47, 18) },
    ],
  },
}

/**
 * Lokal ramme i punktet p med utovernormal n: x langs membranen, +y ut av formen.
 * `scale` forstørrer rammen (brukes for proteinformene, som er tegnet for én membrantykkelse).
 */
function frame(p: Point, n: Point, scale = 1): string {
  const a = (v: number) => (v * scale).toFixed(4)
  return `matrix(${a(-n[1])} ${a(n[0])} ${a(n[0])} ${a(n[1])} ${f1(p[0])} ${f1(p[1])})`
}

const dots = (pts: readonly Point[]) =>
  pts.map((p) => 'M' + f1(p[0]) + ' ' + f1(p[1]) + 'h.01').join('')

/** Nærmeste punkt i en liste til p. */
function closest<T extends readonly [number, number]>(list: readonly T[], p: Point): T | null {
  let best: T | null = null
  let bd = Infinity
  for (const q of list) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (d < bd) {
      bd = d
      best = q
    }
  }
  return best
}

/** Nærmeste punkt på en membrangruppe (aldri et lite mitokondrie), med utovernormalen der. */
export function nearestOn(
  art: Pick<CellArt, 'groups'>,
  group: MembraneGroup,
  at: readonly [number, number],
): { membrane: Membrane; p: Point; n: Point } | null {
  let best: { m: Membrane; i: number; d: number } | null = null
  for (const m of art.groups[group]) {
    if (m.mini) continue
    const i = G.nearestIndex(m.pts, [at[0], at[1]])
    const d = Math.hypot(m.pts[i][0] - at[0], m.pts[i][1] - at[1])
    if (!best || d < best.d) best = { m, i, d }
  }
  if (!best) return null
  return { membrane: best.m, p: best.m.pts[best.i], n: G.normals(best.m.pts, true)[best.i] }
}

/**
 * Punktet på en membrangruppe som ligger nærmest `at`, med utovernormalen der. I motsetning
 * til nearestOn() er punktet ikke festet til et av prøvepunktene på senterlinjen (som står
 * med 8 enheters avstand), men ligger nøyaktig på streken mellom to av dem. Brukes for
 * proteinene veiene tegner i membranen, der sporet skal treffe tegnet på rutenettet.
 */
export function projectOn(
  art: Pick<CellArt, 'groups'>,
  group: MembraneGroup,
  at: readonly [number, number],
): { membrane: Membrane; p: Point; n: Point } | null {
  const hit = nearestOn(art, group, at)
  if (!hit) return null
  const pts = hit.membrane.pts
  const normals = G.normals(pts, true)
  const i = G.nearestIndex(pts, [at[0], at[1]])
  let best = { p: hit.p, n: hit.n, d: Math.hypot(hit.p[0] - at[0], hit.p[1] - at[1]) }
  for (const j of [(i + pts.length - 1) % pts.length, i]) {
    const a = pts[j]
    const k = (j + 1) % pts.length
    const b = pts[k]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const size = dx * dx + dy * dy
    if (size <= 0) continue
    const t = Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / size))
    const p: Point = [a[0] + dx * t, a[1] + dy * t]
    const d = Math.hypot(p[0] - at[0], p[1] - at[1])
    if (d >= best.d) continue
    const nx = normals[j][0] + (normals[k][0] - normals[j][0]) * t
    const ny = normals[j][1] + (normals[k][1] - normals[j][1]) * t
    const length = Math.hypot(nx, ny) || 1
    best = { p, n: [nx / length, ny / length], d }
  }
  return { membrane: hit.membrane, p: best.p, n: best.n }
}

/**
 * Plassen til et membrannavn: festet til nærmeste punkt på membranen, lagt langs den og
 * satt like utenfor (side = 1) eller innenfor (side = −1). `baseline` er tekstens y i
 * etikettenheter, slik at navnet alltid står på den siden av membranen det skal.
 */
export function membraneLabelPlace(
  art: Pick<CellArt, 'groups' | 'thickness'>,
  group: MembraneGroup,
  near: readonly [number, number],
  side: 1 | -1,
): { x: number; y: number; rotate: number; baseline: number } | null {
  const hit = nearestOn(art, group, near)
  if (!hit) return null
  let deg = (Math.atan2(hit.n[0], -hit.n[1]) * 180) / Math.PI
  if (deg > 89.9) deg -= 180
  if (deg <= -90.1) deg += 180
  const r = rad(deg)
  const up = [Math.sin(r), -Math.cos(r)]
  const above = (hit.n[0] * up[0] + hit.n[1] * up[1]) * side > 0
  const out = side * (art.thickness / 2 + 5)
  return {
    x: hit.p[0] + hit.n[0] * out,
    y: hit.p[1] + hit.n[1] * out,
    rotate: deg,
    baseline: above ? -2 : 9,
  }
}

export interface BuildOptions {
  /** Verdens størrelse [bredde, høyde]. */
  size: readonly [number, number]
  /** Øvre venstre hjørne av verden. Utelatt: [0, 0]. */
  origin?: readonly [number, number]
  /** Veisonene fra layout/world.yaml. Frie ribosomer holdes unna dem. */
  zones: readonly Rect[]
  /** Teksten ved målestrekene («ca. 5 nm»). Uten den tegnes bare strekene. */
  scaleText?: string
  /**
   * Proteiner veiene tegner selv i en membran: lipidene utelates under dem. `near` festes
   * til nærmeste punkt på membranen, som for proteinene i cell.yaml.
   */
  cutouts?: readonly { membrane: MembraneGroup; near: readonly [number, number]; half: number }[]
}

export function buildCellArt(C: CellLayout, options: BuildOptions): CellArt {
  const T = C.membrane.thickness
  const membranes: Membrane[] = []
  const groups = Object.fromEntries(MEMBRANE_GROUPS.map((g) => [g, [] as Membrane[]])) as Record<
    MembraneGroup,
    Membrane[]
  >

  /** Registrerer en membran: lukket senterlinje for ett dobbelt lipidlag. */
  function mem(group: MembraneGroup, pts: Point[], mini = false): Membrane {
    const line = G.orient(G.resample(pts, true, STEP))
    const m: Membrane = {
      group,
      pts: line,
      bbox: G.bbox(line),
      proteins: [],
      mini,
      hideOnPhone: false,
    }
    membranes.push(m)
    groups[group].push(m)
    return m
  }

  /* ---------- plasmamembranen ---------- */

  let outline = G.orient(G.resample(G.spline(C.cell.outline, true, 10), true, 6))
  const cellPlain = outline
  // eksocytose: en omega-formet innbuktning. Vesikkelens indre henger sammen med utsiden.
  for (const f of C.cell.exocytosis) {
    const i = G.nearestIndex(outline, f.at)
    const n = G.normals(outline, true)[i]
    const dir: Point = [-n[0], -n[1]]
    const lead = 45
    const total = lead + f.depth
    const center: Point[] = []
    for (let s = 0; s <= 12; s++) center.push(add(outline[i], dir, -lead + (total * s) / 12))
    const hw = (u: number) =>
      f.neck + (f.r - f.neck) * smooth((u - (lead + 14) / total) / (46 / total))
    outline = G.splice(outline, center, hw, 'notch', 30)
  }
  const cell = mem('plasma', outline)

  /* ---------- mitokondrier ---------- */

  /** Skjærer én crista inn i den indre membranen: en fold med smal hals. */
  function crista(
    inner: Point[],
    at: readonly [number, number],
    dir: Point,
    o: { len: number; bend?: number; sway?: number },
    w: number,
    neck: number,
    leg: number,
  ): Point[] {
    const side: Point = [-dir[1], dir[0]]
    const base = inner[G.nearestIndex(inner, [at[0], at[1]])]
    const lead = 55
    const total = lead + o.len
    const center: Point[] = [add(base, dir, -lead)]
    for (let i = 0; i <= 14; i++) {
      const t = i / 14
      const p = add(base, dir, o.len * t)
      center.push(
        add(
          p,
          side,
          (o.bend || 0) * Math.sin(Math.PI * t) + (o.sway || 0) * Math.sin(2 * Math.PI * t),
        ),
      )
    }
    const u0 = lead / total
    const ramp = Math.min(90, o.len * 0.45) / total
    const hw = (u: number) => neck + (w - neck) * smooth((u - u0 - 0.02) / ramp)
    return G.splice(inner, center, hw, 'notch', leg)
  }

  const M = C.mitochondrion
  mem('mito-outer', G.spline(M.outer, true, 10))
  let inner = G.orient(G.resample(G.spline(M.inner, true, 8), true, 6))
  const matrixPlain = inner
  for (const c of M.cristae) {
    const a = rad(c.tilt)
    inner = crista(
      inner,
      c.at,
      [Math.sin(a), -Math.cos(a)],
      c,
      c.w ?? M.cristaHalfWidth,
      M.cristaNeck,
      52,
    )
  }
  mem('mito-inner', inner)

  // Små mitokondrier i omtrent riktig størrelse: bønneform med cristae vekselvis fra hver side.
  for (const o of C.miniMitochondria) {
    const a = rad(o.rot)
    const ax: Point = [Math.cos(a), Math.sin(a)]
    const pr: Point = [-ax[1], ax[0]]
    const half = o.length / 2 - o.width / 2
    const at = (t: number) => add(add(o.c, ax, t * half), pr, o.bend * (1 - t * t))
    const spine: Point[] = []
    for (let s = 0; s <= 16; s++) spine.push(at((s / 16) * 2 - 1))
    const hwO = o.width / 2 - T / 2
    const hwI = hwO - o.gap
    mem('mito-outer', G.ribbon(spine, hwO).pts, true)
    let small = G.orient(G.resample(G.ribbon(spine, hwI).pts, true, 5))
    const n = o.cristae
    for (let i = 0; i < n; i++) {
      const t = (((i + 0.5) / n) * 2 - 1) * 0.94
      const sgn = i % 2 ? 1 : -1
      const dir: Point = [-sgn * pr[0], -sgn * pr[1]]
      small = crista(
        small,
        add(at(t), pr, sgn * hwI),
        dir,
        { len: hwI * 1.22, sway: 4 * sgn },
        22,
        18,
        31,
      )
    }
    mem('mito-inner', small, true)
  }

  /* ---------- cellekjernen og ER ---------- */

  const N = C.nucleus
  const E = C.er
  const NP = 720
  const nucleusMid = G.blob({
    c: N.c,
    rx: N.rx,
    ry: N.ry,
    rot: N.rot,
    wobble: N.wobble,
    seed: N.seed,
    n: NP,
  })
  const nucleusNormals = G.normals(nucleusMid, true)
  /** Punkt i polarkoordinater rundt kjernen: vinkel (grader) og avstand ut fra hylsterets midte. */
  const nPt = (deg: number, off: number): Point => {
    const x = ((((deg / 360) * NP) % NP) + NP) % NP
    const i = Math.floor(x)
    const j = (i + 1) % NP
    const t = x - i
    const p: Point = [
      nucleusMid[i][0] + (nucleusMid[j][0] - nucleusMid[i][0]) * t,
      nucleusMid[i][1] + (nucleusMid[j][1] - nucleusMid[i][1]) * t,
    ]
    return add(p, nucleusNormals[i], off)
  }
  const nArc = (from: number, to: number, off: number, stepDeg = 1): Point[] => {
    const out: Point[] = []
    for (let d = from; d < to; d += stepDeg) out.push(nPt(d, off))
    out.push(nPt(to, off))
    return out
  }

  const R = C.ribosomes
  const bound: { big: Point[]; small: Point[] } = { big: [], small: [] }

  /** Ribosomer med jevn avstand på utsiden (cytosolsiden) av et lukket omriss. */
  function ribosomesAlong(poly: Point[], ok: (i: number, p: Point) => boolean): void {
    if (!R) return
    const r = R.r
    const out = G.area(poly) < 0 ? -1 : 1 // normalen skal peke ut i cytosol
    const nn = G.normals(poly, true)
    let acc = 21
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      acc += Math.hypot(b[0] - a[0], b[1] - a[1])
      if (acc >= 2 * r + 19) {
        acc = 0
        if (!ok(i, a)) continue
        // stor subenhet sitter på membranen, liten subenhet ytterst mot cytosol
        bound.big.push(add(a, nn[i], out * (T / 2 + r + 0.3)))
        bound.small.push(add(a, nn[i], out * (T / 2 + 2 * r + 2.5)))
      }
    }
  }

  // kjernehylster: segmenter mellom porene
  const attach = E.sheets.find((s) => s.attach !== undefined)
  const attachDeg = attach?.attach
  const period = 360 / N.pores
  // porene legges slik at skjøten til ru ER havner midt på et segment
  const phase = (attachDeg ?? 0) + period / 2
  const poreRnd = G.rng(N.seed + 1)
  const perimeter = G.length(nucleusMid, true)
  const gapDeg = ((N.poreGap / 2 + N.envelopeHalfWidth) / perimeter) * 360
  const poreDeg: number[] = []
  for (let j = 0; j < N.pores; j++) {
    poreDeg.push(
      phase + j * period + (j === 0 || j === N.pores - 1 ? 0 : (poreRnd() - 0.5) * period * 0.14),
    )
  }
  const envelope: { a0: number; a1: number; m: Membrane }[] = []
  const pores: CellArt['pores'] = []
  for (let j = 0; j < N.pores; j++) {
    const a0 = poreDeg[j] + gapDeg
    const a1 = (j + 1 < N.pores ? poreDeg[j + 1] : poreDeg[0] + 360) - gapDeg
    let sac = G.ribbon(nArc(a0, a1, 0, 0.5), N.envelopeHalfWidth).pts
    if (attach && attachDeg !== undefined && attachDeg + 360 > a0 && attachDeg + 360 < a1) {
      // ru ER skjøtes inn i den YTRE kjernemembranen: lumen henger sammen med det perinukleære rommet
      const a = attachDeg
      // Halsen har samme lengde langs hylsteret uansett hvor stor kjernen er.
      const turn = 5200 / perimeter
      const center = G.spline(
        [nPt(a, -6), nPt(a, 46), nPt(a + 1.2 * turn, 92), nPt(a + 3.6 * turn, 130)].concat(
          nArc(a + 7.5 * turn, attach.to, attach.offset, 2),
        ),
        false,
        6,
      )
      sac = G.splice(G.resample(sac, true, 5), center, E.halfWidth, 'bud', 36)
    }
    envelope.push({ a0, a1, m: mem('envelope', sac) })
    const p = nPt(poreDeg[j], 0)
    const k = Math.round(((((poreDeg[j] / 360) * NP) % NP) + NP) % NP) % NP
    pores.push({ p, n: nucleusNormals[k], transform: frame(p, nucleusNormals[k]) })
  }

  // ru ER: frie flak, noen fortsetter som glatt ER
  const sheets = E.sheets.map((s) => {
    if (s.attach !== undefined) return null
    // med hale: grovere punkter i buen, så overgangen til halen blir en jevn kurve
    const arc = nArc(s.from, s.to, s.offset, s.tail ? 6 : 2)
    if (s.tail) {
      const center = G.spline(arc.concat(s.tail), false, 6)
      const roughUntil = (G.length(G.spline(arc, false, 6), false) - 20) / G.length(center, false)
      return { center, roughUntil }
    }
    return { center: G.spline(arc, false, 6), roughUntil: 1 }
  })
  // greiner på glatt ER skjøtes inn i flaket de hører til
  const pending: [Point[], (i: number, p: Point) => boolean][] = []
  /** Punktet står i (eller like ved) området til en vei: ribosomet har en radius og en liten subenhet. */
  const inZone = ([px, py]: Point): boolean =>
    options.zones.some(([x, y, w, h]) => {
      const m = R ? 3 * R.r : 0
      return px > x - m && px < x + w + m && py > y - m && py < y + h + m
    })
  sheets.forEach((sheet, idx) => {
    if (!sheet) return
    const o = G.ribbon(sheet.center, E.halfWidth)
    let pts = o.pts
    // ribosomer settes fra det rene båndet (før greinene), der u er kjent
    pending.push([o.pts, (i) => o.us[i] <= sheet.roughUntil])
    for (const b of E.smooth.branches) {
      if (b.host !== idx) continue
      pts = G.splice(G.resample(pts, true, 5), G.spline(b.pts, false, 6), b.halfWidth, 'bud', 34)
    }
    mem('er', pts)
  })
  // frie cisterner av ru ER, ved ribosomene i translasjonen
  for (const cisterna of E.rough) {
    const o = G.ribbon(G.spline(cisterna.pts, false, 6), cisterna.halfWidth ?? E.halfWidth)
    // Ikke der en vei går over membranen: der sitter ribosomet som stasjon på kartet.
    pending.push([o.pts, (_i, p) => !inZone(p)])
    mem('er', o.pts)
  }
  for (const p of E.smooth.profiles) {
    mem('er', G.blob({ c: p.c, rx: p.rx, ry: p.ry, wobble: 0.05, seed: p.c[0], n: 60 }))
  }
  // nettverket av glatt ER: ytterkant og masker fra senterlinjene
  if (E.smooth.network) {
    // Rørene med hideOnPhone står for seg selv: omriss som ligger helt innenfor et slikt rør
    // (med halv bredde og overgang), merkes. Nettverket regnes ut med alle rørene, så resten
    // av tegningen er den samme.
    const { blend, lines } = E.smooth.network
    const hidden = lines
      .filter((line) => line.hideOnPhone)
      .map((line) => {
        const b = G.bbox(line.pts as Point[])
        const m = line.hw + blend + 16
        return [b[0] - m, b[1] - m, b[2] + m, b[3] + m] as const
      })
    for (const loop of G.network(lines, { blend })) {
      const m = mem('er', loop)
      m.hideOnPhone = hidden.some(
        (b) => m.bbox[0] >= b[0] && m.bbox[1] >= b[1] && m.bbox[2] <= b[2] && m.bbox[3] <= b[3],
      )
    }
  }

  // ribosomer på flakene og på kjernehylsterets cytosolside (også på flaket som er skjøtet til det)
  for (const [pts, ok] of pending) ribosomesAlong(pts, ok)
  for (const e of envelope) {
    ribosomesAlong(e.m.pts, (_i, p) => {
      if (G.inside(p, nucleusMid)) return false
      for (const po of pores) {
        if (Math.hypot(po.p[0] - p[0], po.p[1] - p[1]) < N.poreGap / 2 + 26) return false
      }
      return true
    })
  }

  /**
   * Fjerner ribosomer som ville ligget oppå en membran eller oppå hverandre. Det skjer i
   * trange kroker, særlig i kløften der ru ER går ut fra den ytre kjernemembranen.
   */
  if (R) {
    const size = 40
    const grid = new Map<string, Point[]>()
    const key = (x: number, y: number) => Math.floor(x / size) + ',' + Math.floor(y / size)
    for (const g of ['envelope', 'er'] as const) {
      for (const m of groups[g]) {
        for (const p of G.resample(m.pts, true, 4)) {
          const k = key(p[0], p[1])
          const list = grid.get(k)
          if (list) list.push(p)
          else grid.set(k, [p])
        }
      }
    }
    const r = R.r
    const near = (p: Point, limit: number): boolean => {
      const cx = Math.floor(p[0] / size)
      const cy = Math.floor(p[1] / size)
      for (let x = cx - 1; x <= cx + 1; x++) {
        for (let y = cy - 1; y <= cy + 1; y++) {
          for (const q of grid.get(x + ',' + y) ?? []) {
            if (Math.hypot(q[0] - p[0], q[1] - p[1]) < limit) return true
          }
        }
      }
      return false
    }
    const keep: number[] = []
    const minD = 2 * r + 2
    bound.big.forEach((p, i) => {
      const s = bound.small[i]
      if (near(p, T / 2 + r - 2.5) || near(s, T / 2 + r * 0.67 + 4)) return
      for (const k of keep) {
        const q = bound.big[k]
        const s2 = bound.small[k]
        if (
          Math.hypot(q[0] - p[0], q[1] - p[1]) < minD ||
          Math.hypot(s2[0] - p[0], s2[1] - p[1]) < minD * 0.8
        ) {
          return
        }
      }
      keep.push(i)
    })
    bound.big = keep.map((i) => bound.big[i])
    bound.small = keep.map((i) => bound.small[i])
  }

  /* ---------- Golgi og vesikler ---------- */

  const golgi = C.golgi
  if (golgi) {
    const ax: Point = [Math.cos(rad(golgi.axis)), Math.sin(rad(golgi.axis))]
    const perp: Point = [-ax[1], ax[0]]
    const cc = add(golgi.c, ax, golgi.curvature)
    const mid = (golgi.cisternae.length - 1) / 2
    golgi.cisternae.forEach((c, i) => {
      const rho = golgi.curvature - (i - mid) * golgi.pitch
      const line = (u0: number, u1: number): Point[] => {
        const pts: Point[] = []
        for (let s = 0; s <= 40; s++) {
          const u = u0 + ((u1 - u0) * s) / 40
          const phi = ((u * 2 - 1) * c.halfLength) / rho
          const wob = 5 * Math.sin(u * 9 + i * 1.7)
          const p = add(cc, ax, -(rho + wob) * Math.cos(phi))
          pts.push(add(p, perp, -(rho + wob) * Math.sin(phi)))
        }
        return pts
      }
      const rim = (u: number) =>
        golgi.halfWidth +
        golgi.rim * (Math.exp(-Math.pow(u / 0.12, 2)) + Math.exp(-Math.pow((1 - u) / 0.12, 2)))
      const parts: [number, number][] = c.gap
        ? [
            [0, c.gap[0]],
            [c.gap[1], 1],
          ]
        : [[0, 1]]
      for (const [u0, u1] of parts) mem('golgi', G.ribbon(line(u0, u1), rim).pts)
    })
    for (const [a, b, r] of golgi.vesicles) {
      const c = add(add(golgi.c, ax, a), perp, b)
      mem('vesicle', G.blob({ c, rx: r, ry: r, wobble: 0.03, seed: a + b, n: 48 }))
    }
  }
  for (const [x, y, r] of C.vesicles) {
    mem('vesicle', G.blob({ c: [x, y], rx: r, ry: r, wobble: 0.03, seed: x + y, n: 48 }))
  }

  /* ---------- lysosomer og peroksisomer ---------- */

  for (const l of C.lysosomes) {
    mem(
      'lysosome',
      G.blob({
        c: l.c,
        rx: l.r,
        ry: l.r * 0.94,
        wobble: 0.035,
        seed: l.seed,
        n: 120,
        rot: l.seed * 20,
      }),
    )
  }
  for (const p of C.peroxisomes) {
    mem(
      'peroxisome',
      G.blob({ c: p.c, rx: p.rx, ry: p.ry, wobble: p.wobble, seed: p.seed, n: 180 }),
    )
  }

  /* ---------- membranproteiner ---------- */

  const proteins: PlacedProtein[] = []
  const glyphScale = T / GLYPH_THICKNESS
  for (const pr of C.proteins) {
    const hit = nearestOn({ groups }, pr.membrane, pr.near)
    if (!hit) continue
    const P: PlacedProtein = {
      p: hit.p,
      n: hit.n,
      kind: pr.kind,
      half: GLYPHS[pr.kind].half * glyphScale,
      placeholder: pr.placeholder,
      lod: pr.lod ?? (pr.placeholder ? 'mid' : 'near'),
      label: pr.label,
      membrane: pr.membrane,
      transform: frame(hit.p, hit.n, glyphScale),
    }
    hit.membrane.proteins.push(P)
    proteins.push(P)
  }
  for (const cut of options.cutouts ?? []) {
    const hit = projectOn({ groups }, cut.membrane, cut.near)
    if (hit) hit.membrane.proteins.push({ p: hit.p, n: hit.n, half: cut.half * glyphScale })
  }

  /* ---------- frie ribosomer og polysomer ---------- */

  // Tilfeldig, men aldri i en vei, en organell eller nær en membran.
  const free: { big: Point[]; small: Point[]; mrna: Point[][] } = { big: [], small: [], mrna: [] }
  if (R) {
    const rnd = G.rng(R.seed)
    const size = 50
    const [W, H] = options.size
    const [X0, Y0] = options.origin ?? [0, 0]
    const cols = Math.ceil(W / size)
    const rows = Math.ceil(H / size)
    const busy = new Uint8Array(cols * rows)
    const mark = (x: number, y: number, reach: number) => {
      const c0 = Math.max(0, Math.floor((x - X0 - reach) / size))
      const c1 = Math.min(cols - 1, Math.floor((x - X0 + reach) / size))
      const r0 = Math.max(0, Math.floor((y - Y0 - reach) / size))
      const r1 = Math.min(rows - 1, Math.floor((y - Y0 + reach) / size))
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) busy[r * cols + c] = 1
    }
    for (const m of membranes) for (const p of m.pts) mark(p[0], p[1], 95)
    for (const p of bound.small) mark(p[0], p[1], 70)
    const centrosome = C.centrosome
    if (centrosome) {
      const c = centrosome.c
      for (const e of centrosome.microtubules) {
        for (let s = 0; s <= 20; s++) {
          mark(c[0] + ((e[0] - c[0]) * s) / 20, c[1] + ((e[1] - c[1]) * s) / 20, 60)
        }
      }
    }
    // Alt som er holdt av til veier: sonene i world.yaml, forslagene, masterplanens
    // reserverte områder og luften rundt linjene. Ingen egen liste holdes for hånd.
    const rects: Rect[] = [
      ...options.zones,
      ...C.proposedZones.map((z) => z.rect),
      ...C.reserved.map((z) => z.rect),
      ...C.quiet,
    ]
    const pad = R.clearance
    const solids = membranes
      .filter((m) => m.group === 'mito-outer' || m.group === 'lysosome' || m.group === 'peroxisome')
      .map((m) => m.pts)
      .concat([nucleusMid])
    const isFree = (x: number, y: number): boolean => {
      if (x < X0 || y < Y0 || x >= X0 + W || y >= Y0 + H) return false
      if (busy[Math.floor((y - Y0) / size) * cols + Math.floor((x - X0) / size)]) return false
      for (const r of rects) {
        if (x > r[0] - pad && x < r[0] + r[2] + pad && y > r[1] - pad && y < r[1] + r[3] + pad) {
          return false
        }
      }
      if (centrosome) {
        if (Math.hypot(x - centrosome.c[0], y - centrosome.c[1]) < centrosome.halo + 40) {
          return false
        }
      }
      for (const l of C.labels) {
        // navnet dekker mer til høyre når det er venstrestilt, og omvendt
        if (!l.at || Math.abs(y - l.at[1]) > 90) continue
        const dx = x - l.at[0]
        if (
          l.anchor === 'start'
            ? dx > -60 && dx < 640
            : l.anchor === 'end'
              ? dx < 60 && dx > -640
              : Math.abs(dx) < 330
        ) {
          return false
        }
      }
      const p: Point = [x, y]
      if (!G.inside(p, cell.pts)) return false
      for (const s of solids) if (G.inside(p, s)) return false
      return true
    }
    const put = (x: number, y: number, ang: number) => {
      free.big.push([x, y])
      free.small.push([x + Math.cos(ang) * R.r, y + Math.sin(ang) * R.r])
    }
    let n = 0
    let guard = 0
    while (n < R.free && guard++ < 40000) {
      const x = X0 + rnd() * W
      const y = Y0 + rnd() * H
      if (isFree(x, y)) {
        put(x, y, rnd() * 6.28)
        mark(x, y, 30)
        n++
      }
    }
    n = 0
    guard = 0
    while (n < R.polysomes && guard++ < 20000) {
      const x = X0 + rnd() * W
      const y = Y0 + rnd() * H
      const a0 = rnd() * 6.28
      const curl = (rnd() - 0.5) * 0.7
      const len = 5 + Math.floor(rnd() * 4)
      const chain: [number, number, number][] = []
      let px = x
      let py = y
      let a = a0
      let good = true
      for (let i = 0; i < len; i++) {
        if (!isFree(px, py)) {
          good = false
          break
        }
        chain.push([px, py, a + 1.57])
        a += curl
        px += Math.cos(a) * 34
        py += Math.sin(a) * 34
      }
      if (!good) continue
      free.mrna.push(chain.map((c): Point => [c[0], c[1]]))
      // polysomet holder plassen sin, så to kjeder ikke flokes i hverandre
      for (const c of chain) {
        put(c[0], c[1], c[2])
        mark(c[0], c[1], 70)
      }
      n++
    }
  }

  /* ---------- det faste i tegningen som SVG-stier ---------- */

  // Det som skrives til SVG, tynnes ut: 0,3 enheter avvik er under en piksel helt inne.
  const outPath = (pts: Point[]) => G.path(G.simplify(pts, 0.3), true)
  const pathOf = (phone: boolean) =>
    Object.fromEntries(
      MEMBRANE_GROUPS.map((g) => [
        g,
        groups[g]
          .filter((m) => m.hideOnPhone === phone)
          .map((m) => outPath(m.pts))
          .join(''),
      ]),
    ) as Record<MembraneGroup, string>
  const groupPath = pathOf(false)
  const phonePath = pathOf(true)

  // kromatin: heterokromatin langs innsiden av hylsteret (ikke ved porene), klumper og tråder
  const chrRnd = G.rng(77)
  let chromatin = ''
  const innerEdge = -(N.envelopeHalfWidth + T / 2 + 3)
  for (const e of envelope) {
    const outer: Point[] = []
    const deep: Point[] = []
    const span = e.a1 - e.a0
    const ph = chrRnd() * 6
    const amp = 0.5 + chrRnd() * 0.5
    for (let s = 0; s <= 30; s++) {
      const u = s / 30
      const deg = e.a0 + span * u
      const taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.55)
      const thick = taper * (26 + 44 * amp * (0.55 + 0.45 * Math.sin(u * 7 + ph)))
      outer.push(nPt(deg, innerEdge))
      deep.push(nPt(deg, innerEdge - thick))
    }
    chromatin += G.path(outer.concat(deep.reverse()), true)
  }
  const nc = N.c
  const no = N.nucleolus
  let clumps = ''
  for (let i = 0; i < N.clumps; i++) {
    const a = chrRnd() * 6.28
    const r = 180 + chrRnd() * 440
    const p: Point = [nc[0] + Math.cos(a) * r * 1.05, nc[1] + Math.sin(a) * r * 0.9]
    if (Math.hypot(p[0] - nc[0] - no.at[0], p[1] - nc[1] - no.at[1]) < no.rx + 90) continue
    clumps += G.path(
      G.blob({
        c: p,
        rx: 34 + chrRnd() * 46,
        ry: 26 + chrRnd() * 34,
        wobble: 0.22,
        seed: 100 + i,
        n: 40,
        rot: chrRnd() * 180,
      }),
      true,
    )
  }
  // eukromatin: tynne, slyngede tråder
  let threads = ''
  for (let i = 0; i < N.threads; i++) {
    const a = chrRnd() * 6.28
    const r = 120 + chrRnd() * 470
    let p: Point = [nc[0] + Math.cos(a) * r, nc[1] + Math.sin(a) * r * 0.88]
    const pts: Point[] = [p]
    let dir = chrRnd() * 6.28
    for (let s = 0; s < 6; s++) {
      dir += (chrRnd() - 0.5) * 2.4
      p = [p[0] + Math.cos(dir) * 62, p[1] + Math.sin(dir) * 62]
      if (Math.hypot((p[0] - nc[0]) / (N.rx - 130), (p[1] - nc[1]) / (N.ry - 130)) > 1) break
      pts.push(p)
    }
    if (pts.length > 3) threads += G.path(G.spline(pts, false, 14), false)
  }

  const nucleolus = G.blob({
    c: [nc[0] + no.at[0], nc[1] + no.at[1]],
    rx: no.rx,
    ry: no.ry,
    wobble: 0.07,
    seed: no.seed,
    n: 90,
  })
  const spotRnd = G.rng(9)
  let nucleolusSpots = ''
  for (let i = 0; i < 5; i++) {
    const a = spotRnd() * 6.28
    const r = spotRnd() * no.rx * 0.55
    nucleolusSpots += G.path(
      G.blob({
        c: [nc[0] + no.at[0] + Math.cos(a) * r, nc[1] + no.at[1] + Math.sin(a) * r],
        rx: 22 + spotRnd() * 26,
        ry: 18 + spotRnd() * 20,
        wobble: 0.2,
        seed: 30 + i,
        n: 30,
      }),
      true,
    )
  }

  // kjerneporer: to ringhalvdeler i åpningen, kurv mot kjernen og tråder mot cytosol
  const o = N.poreGap / 2 - T / 2 // fra porens midte til membranbåndets kant
  const h = N.envelopeHalfWidth + T / 2
  const x0 = o - 15
  const bw = 20
  const poreShape: CellArt['poreShape'] = {
    rings: [
      { x: -x0 - bw, y: -h + 3, width: bw, height: 2 * h - 6 },
      { x: x0, y: -h + 3, width: bw, height: 2 * h - 6 },
    ],
    basket: `M${-x0 - 8} ${-h + 4}L-11 ${-h - 56}M${x0 + 8} ${-h + 4}L11 ${-h - 56}M-14 ${-h - 2}L-5 ${-h - 54}M14 ${-h - 2}L5 ${-h - 54}`,
    basketRing: { cy: -h - 59, rx: 13, ry: 5.5 },
    filaments: `M${-x0 - 12} ${h - 4}L${-x0 - 24} ${h + 34}M${x0 + 12} ${h - 4}L${x0 + 24} ${h + 34}M${-x0 - 2} ${h - 3}L${-x0 - 4} ${h + 38}M${x0 + 2} ${h - 3}L${x0 + 4} ${h + 38}`,
  }

  // lysosom: få, grove og tette inneslutninger av ulik størrelse
  let lysosomeGrain = ''
  C.lysosomes.forEach((l, i) => {
    const rnd = G.rng(l.seed * 13 + 1)
    for (let k = 0; k < 6; k++) {
      const a = rnd() * 6.28
      const r = rnd() * l.r * 0.52
      lysosomeGrain += G.path(
        G.blob({
          c: [l.c[0] + Math.cos(a) * r, l.c[1] + Math.sin(a) * r],
          rx: l.r * (0.11 + rnd() * 0.15),
          ry: l.r * (0.08 + rnd() * 0.11),
          wobble: 0.25,
          seed: i * 50 + k,
          n: 20,
          rot: rnd() * 180,
        }),
        true,
      )
    }
  })
  // peroksisom: fint, jevnt korn (ingen krystallkjerne hos menneske)
  let peroxisomeGrain = ''
  for (const p of C.peroxisomes) {
    const rnd = G.rng(p.seed * 7)
    const pts: Point[] = []
    const n = Math.round((p.rx * p.ry) / 1100)
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.28
      const r = Math.sqrt(rnd()) * 0.82
      pts.push([p.c[0] + Math.cos(a) * r * p.rx, p.c[1] + Math.sin(a) * r * p.ry])
    }
    peroxisomeGrain += dots(pts)
  }

  const md = M.mtDNA
  const mtDNA = md
    ? G.path(
        G.blob({ c: md.c, rx: md.rx, ry: md.ry, wobble: 0.16, seed: md.seed, n: 40, lobes: 6 }),
        true,
      )
    : ''

  let centrosome: CellArt['centrosome'] = null
  if (C.centrosome) {
    const c = C.centrosome.c
    let mt = ''
    C.centrosome.microtubules.forEach((e, i) => {
      const mx = (c[0] + e[0]) / 2
      const my = (c[1] + e[1]) / 2
      const dx = e[0] - c[0]
      const dy = e[1] - c[1]
      const k = (i % 2 ? 1 : -1) * 0.03
      mt += `M${c[0]} ${c[1]}Q${f1(mx - dy * k)} ${f1(my + dx * k)} ${e[0]} ${e[1]}`
    })
    centrosome = {
      c: [c[0], c[1]],
      halo: C.centrosome.halo,
      microtubules: mt,
      // de to sentriolene står vinkelrett på hverandre
      centrioles: [
        `translate(${c[0] - 28} ${c[1] + 4}) rotate(18)`,
        `translate(${c[0] + 44} ${c[1] - 26}) rotate(-72)`,
      ],
    }
  }

  /* ---------- navn ---------- */

  const labels: PlacedCellLabel[] = []
  for (const l of C.labels) {
    let to: readonly [number, number] | null = l.to ?? null
    let at: readonly [number, number] | null = l.at ?? null
    if (to && l.snap === 'pore')
      to =
        closest(
          pores.map((x) => x.p),
          [to[0], to[1]],
        ) ?? to
    if (to && l.snap === 'ribosome') to = closest(bound.small, [to[0], to[1]]) ?? to
    if (l.snap === 'polysome' && l.near) {
      // navnet settes like under polysomet som ligger nærmest `near`
      const c = closest(
        free.mrna.map((chain) => chain[Math.floor(chain.length / 2)]),
        l.near,
      )
      if (!c) continue
      at = [c[0], c[1] + 62]
    }
    if (!at) continue
    labels.push({
      text: l.text,
      x: at[0],
      y: at[1],
      rotate: l.rotate ?? 0,
      anchor: l.anchor,
      dx: to ? (l.anchor === 'start' ? 6 : l.anchor === 'end' ? -6 : 0) : 0,
      dy: to && l.anchor === 'middle' ? -7 : 4,
      kind: l.kind,
      lod: l.lod,
      minor: l.minor,
      farOnly: l.farOnly,
      halo: l.halo,
      onDark: l.onDark,
      leader: to ? { x1: at[0], y1: at[1], x2: to[0], y2: to[1] } : null,
      hide: l.hide,
      opens: l.opens,
    })
  }
  for (const P of proteins) {
    if (!P.label) continue
    // navnet står på utsiden av membranen (+y), unna hodet som peker inn i matriks
    const out = (P.kind === 'vatpase' ? 84 : 36) * glyphScale
    labels.push({
      text: P.label,
      x: P.p[0] + P.n[0] * out,
      y: P.p[1] + P.n[1] * out,
      rotate: 0,
      anchor: 'middle',
      dx: 0,
      dy: P.n[1] > 0.5 ? 9 : P.n[1] < -0.5 ? -2 : 4,
      kind: 'protein',
      lod: 'near',
      minor: false,
      halo: undefined,
      onDark: false,
      leader: null,
      // navnet på et protein røper svaret når enzymnavnene er skjult
      hide: 'enzymes',
    })
  }
  const scaleMarks: CellArt['scaleMarks'] = []
  for (const mk of C.scaleMarks) {
    const hit = nearestOn({ groups }, mk.membrane, mk.near)
    if (!hit) continue
    const half = T / 2
    scaleMarks.push({
      transform: frame(hit.p, hit.n),
      d: `M0 ${-half}V${half}M-5 ${-half}H5M-5 ${half}H5`,
    })
    if (!options.scaleText) continue
    labels.push({
      text: options.scaleText,
      x: hit.p[0] + hit.n[0] * (half + 13) - hit.n[1] * 16,
      y: hit.p[1] + hit.n[1] * (half + 13) + hit.n[0] * 16,
      rotate: 0,
      anchor: 'middle',
      dx: 0,
      dy: 4,
      kind: 'scale',
      lod: 'atom',
      minor: false,
      halo: undefined,
      onDark: false,
      leader: null,
      hide: undefined,
    })
  }

  return {
    thickness: T,
    membranes,
    groups,
    groupPath,
    phonePath,
    cellPlain,
    matrixPlain,
    nucleusMid,
    nucleus: {
      d: outPath(nucleusMid),
      gradient: { cx: nc[0] - 260, cy: nc[1] - 300, r: 1250 },
      chromatin,
      clumps,
      threads,
      nucleolus: G.path(nucleolus, true),
      nucleolusSpots,
    },
    pores,
    poreShape,
    points: { bound, free },
    ribosomes: { big: dots(bound.big), small: dots(bound.small) },
    free: {
      big: dots(free.big),
      small: dots(free.small),
      mrna: free.mrna.map((c) => G.path(G.spline(c, false, 12), false)).join(''),
    },
    grains: { lysosome: lysosomeGrain, peroxisome: peroxisomeGrain },
    mtDNA,
    centrosome,
    proteins,
    scaleMarks,
    labels,
  }
}

/* ---------- tegningen for et lastet innhold ---------- */

export interface CellArtResult {
  /** Den ferdige tegningen, eller null når den ikke lot seg bygge. */
  art: CellArt | null
  /** Hvorfor den ikke lot seg bygge. */
  error: string | null
}

const builtFor = new WeakMap<Graph['layout'], CellArtResult>()

/**
 * Celletegningen for et lastet innhold, eller null når layout/world.yaml eller
 * layout/cell.yaml mangler. Regnes ut én gang per graf og huskes, slik at kontrollen
 * (validate.ts) og kartet deler samme tegning. Kaster aldri: tall i cell.yaml som ikke gir
 * en tegning, blir til en feilmelding, og kartet tegner da kompartmentene som rektangler.
 */
export function cellArtFor(
  graph: Pick<Graph, 'layout' | 'facts'> & Partial<Pick<Graph, 'reactions'>>,
): CellArtResult | null {
  const { world, cell } = graph.layout
  if (!world || !cell) return null
  let result = builtFor.get(graph.layout)
  if (!result) {
    try {
      // Tallet ved målestrekene kommer fra innholdet (content/facts.yaml), ikke herfra.
      const scale = cell.facts.scale ? graph.facts.get(cell.facts.scale) : undefined
      // Proteinene veiene tegner i en membran (layout/<vei>.yaml): lipidene utelates der.
      const cutouts: NonNullable<BuildOptions['cutouts']>[number][] = []
      for (const layout of graph.layout.pathways.values()) {
        for (const [reactionId, edge] of Object.entries(layout.edges)) {
          const compartment = graph.reactions?.get(reactionId)?.compartment
          const membrane = compartment ? cell.compartments[compartment] : undefined
          const half = edge.protein ? PROTEIN_GLYPHS[edge.protein.glyph].half : 0
          if (!edge.protein || !membrane || half <= 0) continue
          cutouts.push({
            membrane,
            near: [layout.origin[0] + edge.protein.at[0], layout.origin[1] + edge.protein.at[1]],
            half,
          })
        }
      }
      const art = buildCellArt(cell, {
        size: world.size,
        origin: world.origin,
        zones: world.zones.map((zone) => zone.rect),
        scaleText: scale?.value,
        cutouts,
      })
      result = { art, error: null }
    } catch (error) {
      result = { art: null, error: error instanceof Error ? error.message : String(error) }
    }
    builtFor.set(graph.layout, result)
  }
  return result
}
