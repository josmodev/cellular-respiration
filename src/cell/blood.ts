// Blodkaret over cellen: en leversinusoid med vegg av flate endotelceller, åpninger
// (fenestrasjoner) i veggen og røde blodceller i plasmaet. Ren geometri, ingen DOM: tallene
// står i layout/world.yaml (blood.vessel), og formene regnes ut her, likt hver gang.
//
// Veggenes bredde avhenger av zoomen (CSS-variabelen --mw, som membranene), så her regnes
// bare midtlinjene, åpningene og stedene. Utseendet står i src/map/far.css («blodet»).
//
// Alt som tegnes, er samlet i noen få stier (alle blodcellene i én sti per farge, alle
// veggene i én sti per strøk). Kulissen stilberegnes på nytt hver gang man tar tak i kartet,
// og det koster etter hvor mange elementer det er, ikke hvor lange stiene er.

import type { WorldLayout } from '../model/schema'
import { type Point, path, rng, segDist, simplify } from './geom'

export type BloodLayout = NonNullable<WorldLayout['blood']>
export type VesselLayout = NonNullable<BloodLayout['vessel']>

/** De tre tegningene av en rød blodcelle. */
export type RedCellView = 'face' | 'side' | 'tilt'

export interface RedCell {
  x: number
  y: number
  /** Diameter i verdensenheter. */
  size: number
  /** Grader. */
  rotate: number
  view: RedCellView
  /** Tegnes også i nivået «celle» (de andre først fra «vei»). */
  far: boolean
}

/** Plasmaet som når ut gjennom en åpning: en tunge som toner ut utenfor veggen. */
export interface Seep {
  d: string
  /** Tonet oppover (den ytterste veggen) i stedet for nedover (veggen mot cellen). */
  up: boolean
  /** Åpningen er der en vei går gjennom veggen, og vises også i nivået «celle». */
  always: boolean
}

export interface VesselArt {
  /** Plasmaet: flaten mellom veggenes midtlinjer. */
  plasma: string
  /**
   * Veggene i nivået «celle»: hele, utenom åpningene der en vei går gjennom, og med
   * omrisset av utbulingene (så strøkene går rundt dem som rundt resten av veggen).
   */
  walls: string
  /** Veggene med alle åpningene, og utbulingene (fra nivået «vei»). */
  fenestrated: string
  /** Utbulingene der endotelcellens kjerne ligger: lukkede omriss, for fyllet. */
  bulges: string
  /** Kjernene i utbulingene. */
  nuclei: string
  /** Den loddrette gradienten i plasmaet: fra veggen ytterst til veggen mot cellen. */
  gradient: { y1: number; y2: number }
  seeps: Seep[]
  cells: RedCell[]
  /** Blodcellene fra nivået «vei»: kant, mørk ring, lys midte og lysstreif (sett fra siden). */
  red: { rim: string; ring: string; pale: string; shine: string }
  /** Blodcellene i nivået «celle»: flate skiver med lysere midte. */
  redFar: { rim: string; pale: string }
  /** Midtlinjene, for testene og for å finne veggen ved en x. */
  near: Point[]
  far: Point[]
  /** Åpningene: midtpunktet i hver, langs veggen mot cellen og den ytterste. */
  openings: { near: Point[]; far: Point[] }
}

/**
 * Bredeste kartflate (CSS-piksler) karet skal gå ut av bildet på når kartet er zoomet helt
 * ut: 8K i full bredde.
 */
export const WIDEST_SCREEN = 7680

/**
 * Hvor langt karet må gå (x fra og til). Når hele panoreringsflaten (MapCanvas:
 * translateExtent, fra -¼ til 1¼ av bredden) er smalere enn skjermen, sentrerer d3 den, så
 * midten av bildet er da alltid midten av verden. Ellers ses bare panoreringsflaten.
 */
export function vesselReach(worldWidth: number, minZoom: number, worldX = 0): [number, number] {
  const half = Math.max(0.75 * worldWidth, WIDEST_SCREEN / minZoom / 2) + 1000
  const middle = worldX + worldWidth / 2
  return [middle - half, middle + half]
}

/** y på en midtlinje som går fra vest til øst, ved x (lineært mellom punktene). */
export function wallY(line: readonly Point[], x: number): number {
  if (x <= line[0][0]) return line[0][1]
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1)
  }
  return line[line.length - 1][1]
}

/**
 * Sentripetal Catmull-Rom gjennom punktene. Den vanlige (uniforme) varianten slår knekk der
 * avstanden mellom punktene skifter mye, som der veggen bøyer ned langs skulderen i øst.
 */
function centripetal(pts: readonly Point[], step: number): Point[] {
  const n = pts.length
  const P = (i: number): Point => {
    if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]]
    if (i >= n) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]]
    return pts[i]
  }
  const knot = (a: Point, b: Point) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-6
  const lerp = (a: Point, b: Point, ta: number, tb: number, t: number): Point => {
    const u = (t - ta) / (tb - ta)
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
  }
  const out: Point[] = []
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1)
    const p1 = P(i)
    const p2 = P(i + 1)
    const p3 = P(i + 2)
    const t1 = knot(p0, p1)
    const t2 = t1 + knot(p1, p2)
    const t3 = t2 + knot(p2, p3)
    const m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let j = 0; j < m; j++) {
      const t = t1 + ((t2 - t1) * j) / m
      const a1 = lerp(p0, p1, 0, t1, t)
      const a2 = lerp(p1, p2, t1, t2, t)
      const a3 = lerp(p2, p3, t2, t3, t)
      const b1 = lerp(a1, a2, 0, t2, t)
      const b2 = lerp(a2, a3, t1, t3, t)
      out.push(lerp(b1, b2, t1, t2, t))
    }
  }
  out.push([pts[n - 1][0], pts[n - 1][1]])
  return out
}

/** Lengde fra starten til hvert punkt. */
function arcLengths(line: readonly Point[]): number[] {
  const out = [0]
  for (let i = 1; i < line.length; i++) {
    out.push(out[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  }
  return out
}

/** Punktet på linjen ved lengden t. */
function pointAt(line: readonly Point[], s: readonly number[], t: number): Point {
  let i = 1
  while (i < s.length - 1 && s[i] < t) i++
  const f = (t - s[i - 1]) / (s[i] - s[i - 1] || 1)
  const a = line[i - 1]
  const b = line[i]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
}

/** Lengden langs linjen der den er ved x. */
function lengthAtX(line: readonly Point[], s: readonly number[], x: number): number {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    if (x >= a[0] && x <= b[0])
      return s[i - 1] + ((s[i] - s[i - 1]) * (x - a[0])) / (b[0] - a[0] || 1)
  }
  return x < line[0][0] ? 0 : s[s.length - 1]
}

/** Stykket av linjen mellom to lengder, som punktliste. */
function piece(line: readonly Point[], s: readonly number[], from: number, to: number): Point[] {
  const out: Point[] = [pointAt(line, s, from)]
  for (let i = 0; i < line.length; i++) if (s[i] > from && s[i] < to) out.push(line[i])
  out.push(pointAt(line, s, to))
  return out
}

/**
 * Åpningene langs én vegg, mellom lengdene `range`: med jevnt mellomrom pluss litt
 * tilfeldig, alltid der x i `forced` ligger (de er bredere: atLength), og aldri ved en
 * kjerne. Returnerer [lengden langs linjen til midten, bredden, tvunget] for hver.
 */
function openingsAlong(
  line: readonly Point[],
  s: readonly number[],
  range: readonly [number, number],
  o: VesselLayout['openings'],
  seed: number,
  keepX: readonly [number, number][],
  forced: readonly number[],
): [number, number, boolean][] {
  const random = rng(seed)
  const out: [number, number, boolean][] = forced.map((x) => [
    lengthAtX(line, s, x),
    o.atLength ?? o.length,
    true,
  ])
  for (
    let t = range[0] + o.spacing * 0.5;
    t < range[1] - o.length;
    t += o.spacing * (0.6 + random() * 0.8)
  ) {
    if (out.some(([u]) => Math.abs(u - t) < o.spacing * 0.55)) continue
    const x = pointAt(line, s, t)[0]
    if (keepX.some(([a, b]) => x > a - o.length && x < b + o.length)) continue
    out.push([t, o.length, false])
  }
  return out.sort((a, b) => a[0] - b[0])
}

/** Linjen som stykker med åpningene skåret ut. */
function withGaps(
  line: readonly Point[],
  s: readonly number[],
  gaps: readonly (readonly [number, number, boolean])[],
): string {
  const total = s[s.length - 1]
  let d = ''
  let from = 0
  for (const [g, length] of gaps) {
    const a = g - length / 2
    if (a > from) d += path(piece(line, s, from, a), false)
    from = g + length / 2
  }
  if (from < total) d += path(piece(line, s, from, total), false)
  return d
}

/**
 * Plasmaet i en åpning: en halv ellipse ut fra midtlinjen, litt bredere enn åpningen (endene
 * ligger under veggen), tonet ut med en gradient (far.css). Litt inn i karet, så den møter
 * plasmaet uten skjøt.
 */
function seep(
  line: readonly Point[],
  s: readonly number[],
  g: number,
  length: number,
  outward: number,
): string {
  const c = pointAt(line, s, g)
  const a0 = pointAt(line, s, g - 10)
  const b0 = pointAt(line, s, g + 10)
  const len = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1
  const t: Point = [(b0[0] - a0[0]) / len, (b0[1] - a0[1]) / len]
  // Normalen mot +y når linjen går mot øst; outward = 1 er ned (mot cellen).
  const n: Point = [-t[1] * outward, t[0] * outward]
  const a = length / 2 + 40
  const depth = 0.35 * length + 45
  const inset = 8
  const pts: Point[] = []
  const N = 20
  for (let i = 0; i <= N; i++) {
    const th = Math.PI - (Math.PI * i) / N
    const ca = Math.cos(th) * a
    const sd = Math.sin(th) * depth
    pts.push([c[0] + ca * t[0] + sd * n[0], c[1] + ca * t[1] + sd * n[1]])
  }
  pts.push([c[0] + a * t[0] - inset * n[0], c[1] + a * t[1] - inset * n[1]])
  pts.push([c[0] - a * t[0] - inset * n[0], c[1] - a * t[1] - inset * n[1]])
  return path(pts, true)
}

/** Utbuling: en klokkeform over midtlinjen, mot lumen (sign = -1 er opp). */
function bulge(
  line: readonly Point[],
  x: number,
  len: number,
  height: number,
  sign: number,
): { outline: Point[]; nucleus: Point[] } {
  const base: Point[] = []
  const top: Point[] = []
  const nucleus: Point[] = []
  const n = 24
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const px = x - len / 2 + u * len
    const py = wallY(line, px)
    base.push([px, py])
    const bell = Math.sin(Math.PI * u) ** 2
    top.push([px, py + sign * height * bell])
  }
  // Kjernen: en flat linse midt i utbulingen.
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const px = x - len * 0.3 + u * len * 0.6
    const py = wallY(line, px)
    const w = Math.sin(Math.PI * u)
    nucleus.push([px, py + sign * height * (0.42 + 0.3 * w)])
  }
  for (let i = n; i >= 0; i--) {
    const u = i / n
    const px = x - len * 0.3 + u * len * 0.6
    const py = wallY(line, px)
    const w = Math.sin(Math.PI * u)
    nucleus.push([px, py + sign * height * (0.42 - 0.22 * w)])
  }
  return { outline: [...base, ...top.reverse()], nucleus }
}

function overlaps(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): boolean {
  return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
}

/** Høyden en blodcelle tar på tvers av karet, som andel av diameteren. */
export const THICKNESS: Record<RedCellView, number> = { face: 1, tilt: 0.62, side: 0.3 }

/** En blodcelle som kapsel: midtlinjen (to ender) og radius. Sirkel når endene er like. */
function capsule(c: RedCell): { a: Point; b: Point; r: number } {
  const r = (c.size * THICKNESS[c.view]) / 2
  const half = c.size / 2 - r
  const th = (c.rotate * Math.PI) / 180
  const dx = Math.cos(th) * half
  const dy = Math.sin(th) * half
  return {
    a: [c.x - dx, c.y - dy],
    b: [c.x + dx, c.y + dy],
    r,
  }
}

/** Overlapper to blodceller (som kapsler, med litt luft)? */
function touches(p: RedCell, q: RedCell, air: number): boolean {
  const A = capsule(p)
  const B = capsule(q)
  const d = Math.min(
    segDist(A.a, B.a, B.b),
    segDist(A.b, B.a, B.b),
    segDist(B.a, A.a, A.b),
    segDist(B.b, A.a, A.b),
  )
  // Endene utenfor hverandre gir avstanden over; kryssende midtlinjer har avstand 0.
  const cross = (o: Point, u: Point, v: Point) =>
    (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0])
  const crossing =
    cross(A.a, A.b, B.a) * cross(A.a, A.b, B.b) < 0 &&
    cross(B.a, B.b, A.a) * cross(B.a, B.b, A.b) < 0
  return (crossing ? 0 : d) < A.r + B.r + air
}

/* ---------- tegningene av en blodcelle (diameter 100, sentrert i 0,0) ---------- */

type Affine = (p: Point) => Point

function affine(c: RedCell, squash = 1): Affine {
  const s = c.size / 100
  const th = (c.rotate * Math.PI) / 180
  const cos = Math.cos(th)
  const sin = Math.sin(th)
  return ([x, y]) => {
    const u = x * s
    const v = y * s * squash
    return [c.x + u * cos - v * sin, c.y + u * sin + v * cos]
  }
}

const f1 = (v: number) => v.toFixed(1)

/** Ellipse med sentrum (0, cy) og halvakser rx, ry i cellens egne koordinater. */
function ellipse(c: RedCell, cy: number, rx: number, ry: number, squash = 1): string {
  const s = c.size / 100
  const T = affine(c, squash)
  const p = T([rx, cy])
  const q = T([-rx, cy])
  const ax = f1(rx * s)
  const ay = f1(ry * s * squash)
  const rot = f1(c.rotate)
  return `M${f1(p[0])} ${f1(p[1])}A${ax} ${ay} ${rot} 1 1 ${f1(q[0])} ${f1(q[1])}A${ax} ${ay} ${rot} 1 1 ${f1(p[0])} ${f1(p[1])}Z`
}

/** Bézierkurver (M og C), punktene i par, transformert. */
function curves(T: Affine, start: Point, segments: readonly number[][], close: boolean): string {
  const P = (p: Point) => {
    const q = T(p)
    return `${f1(q[0])} ${f1(q[1])}`
  }
  let d = `M${P(start)}`
  for (const seg of segments) {
    d += `C${P([seg[0], seg[1]])} ${P([seg[2], seg[3]])} ${P([seg[4], seg[5]])}`
  }
  return d + (close ? 'Z' : '')
}

/**
 * Sett fra kanten: en rett, avlang skive med runde ender og svak innsnøring på midten.
 * Øvre halvdel fra venstre mot høyre, så nedre tilbake.
 */
const SIDE: number[][] = [
  [-50, -9, -45, -15, -35, -15],
  [-24, -15, -14, -11, 0, -11],
  [14, -11, 24, -15, 35, -15],
  [45, -15, 50, -9, 50, 0],
  [50, 9, 45, 15, 35, 15],
  [24, 15, 14, 11, 0, 11],
  [-14, 11, -24, 15, -35, 15],
  [-45, 15, -50, 9, -50, 0],
]
const SIDE_SHINE: number[][] = [
  [-22, -10, -12, -6, 0, -6],
  [12, -6, 22, -10, 30, -10],
]

export function buildVessel(v: VesselLayout, reach?: readonly [number, number]): VesselArt {
  const smooth = (pts: readonly (readonly [number, number])[]) =>
    simplify(centripetal(pts as Point[], 16), 0.4)
  const extend = (line: Point[]): Point[] => {
    if (!reach) return line
    const first = line[0]
    const last = line[line.length - 1]
    return [
      ...(reach[0] < first[0] ? [[reach[0], first[1]] as Point] : []),
      ...line,
      ...(reach[1] > last[0] ? [[reach[1], last[1]] as Point] : []),
    ]
  }
  const nearDrawn = smooth(v.near)
  const farDrawn = smooth(v.far)
  // Åpningene og blodcellene står bare der karet er tegnet i layout (x0 til x1). Resten av
  // karet er rett vegg ut til kanten av det som kan ses.
  const x0 = nearDrawn[0][0]
  const x1 = nearDrawn[nearDrawn.length - 1][0]
  const near = extend(nearDrawn)
  const far = extend(farDrawn)
  const sNear = arcLengths(near)
  const sFar = arcLengths(far)
  const rangeOf = (line: readonly Point[], s: readonly number[], drawn: readonly Point[]) =>
    [lengthAtX(line, s, drawn[0][0]), lengthAtX(line, s, drawn[drawn.length - 1][0])] as const

  const nucleusX = (wall: 'near' | 'far') =>
    v.nuclei
      .filter((n) => n.wall === wall)
      .map((n): [number, number] => [n.x - n.length / 2, n.x + n.length / 2])
  const gapsNear = openingsAlong(
    near,
    sNear,
    rangeOf(near, sNear, nearDrawn),
    v.openings,
    v.openings.seed,
    nucleusX('near'),
    v.openings.at,
  )
  const gapsFar = openingsAlong(
    far,
    sFar,
    rangeOf(far, sFar, farDrawn),
    v.openings,
    v.openings.seed + 1,
    nucleusX('far'),
    [],
  )

  let bulges = ''
  let nuclei = ''
  for (const n of v.nuclei) {
    const line = n.wall === 'near' ? near : far
    // Veggen mot cellen buler opp i lumen, den ytterste ned.
    const b = bulge(line, n.x, n.length, n.height, n.wall === 'near' ? -1 : 1)
    bulges += path(b.outline, true)
    nuclei += path(b.nucleus, true)
  }

  const forcedOnly = (gaps: readonly [number, number, boolean][]) => gaps.filter((g) => g[2])
  const walls = withGaps(near, sNear, forcedOnly(gapsNear)) + path(far, false) + bulges
  const fenestrated = withGaps(near, sNear, gapsNear) + withGaps(far, sFar, gapsFar) + bulges

  const seeps: Seep[] = [
    ...gapsNear.map(([g, length, forced]) => ({
      d: seep(near, sNear, g, length, 1),
      up: false,
      always: forced,
    })),
    ...gapsFar.map(([g, length, forced]) => ({
      d: seep(far, sFar, g, length, -1),
      up: true,
      always: forced,
    })),
  ]

  const plasma = path([...far, ...near.slice().reverse()], true)
  const mean = (line: readonly Point[]) => line.reduce((a, p) => a + p[1], 0) / line.length
  const inView = (line: readonly Point[]) => line.filter((p) => p[0] >= 0 && p[0] <= 7200)
  const gradient = { y1: mean(inView(far)), y2: mean(inView(near)) }

  // De røde blodcellene: én om gangen fra vest mot øst, på et tilfeldig sted på tvers av
  // karet, uten å overlappe de forrige. Fast frø, så de står likt hver gang.
  /** Hvor høyt utbulingene på en vegg står inn i karet ved x (for blodcellene). */
  const bulgeAt = (wall: 'near' | 'far', x: number) =>
    Math.max(
      0,
      ...v.nuclei
        .filter((n) => n.wall === wall && Math.abs(x - n.x) < n.length / 2 + 150)
        .map((n) => n.height),
    )
  const c = v.cells
  const random = rng(c.seed)
  const cells: RedCell[] = []
  let index = 0
  for (let x = x0 + c.step[0]; x < x1 - c.step[0];) {
    const size = c.size[0] + random() * (c.size[1] - c.size[0])
    const r = random()
    const view: RedCellView = r < 0.45 ? 'face' : r < 0.82 ? 'tilt' : 'side'
    const rotate = view === 'face' ? 0 : (random() - 0.5) * 2 * c.maxTurn
    const across = size * THICKNESS[view] * 0.5 + c.margin
    const top = wallY(far, x) + bulgeAt('far', x) + across
    const bottom = wallY(near, x) - bulgeAt('near', x) - across
    for (let attempt = 0; attempt < 5 && bottom > top; attempt++) {
      const y = top + random() * (bottom - top)
      const cell: RedCell = { x, y, size, rotate, view, far: false }
      const box: [number, number, number, number] = [x - size / 2, y - size / 2, size, size]
      if (c.keepClear.some((k) => overlaps(box, k))) continue
      if (cells.slice(-6).some((o) => touches(o, cell, 12))) continue
      cell.far = index % c.farEvery === 0 && !c.keepClearFar.some((k) => overlaps(box, k))
      cells.push(cell)
      index++
      break
    }
    x += c.step[0] + random() * (c.step[1] - c.step[0])
  }

  const red = { rim: '', ring: '', pale: '', shine: '' }
  const redFar = { rim: '', pale: '' }
  /** I nivået «celle» er alle skivene flate, klemt sammen etter vinkelen de sees fra. */
  const FLAT: Record<RedCellView, number> = { face: 1, tilt: 0.62, side: 0.34 }
  for (const cell of cells) {
    if (cell.view === 'face') {
      red.rim += ellipse(cell, 0, 50, 50)
      red.ring += ellipse(cell, 0, 35, 35)
      red.pale += ellipse(cell, 0, 21, 21)
    } else if (cell.view === 'tilt') {
      red.rim += ellipse(cell, 0, 50, 31)
      red.ring += ellipse(cell, -4, 36, 19)
      red.pale += ellipse(cell, -6, 22, 10)
    } else {
      const T = affine(cell)
      red.rim += curves(T, [-50, 0], SIDE, true)
      red.shine += curves(T, [-30, -10], SIDE_SHINE, false)
    }
    if (cell.far) {
      redFar.rim += ellipse(cell, 0, 50, 50, FLAT[cell.view])
      redFar.pale += ellipse(cell, 0, 26, 26, FLAT[cell.view])
    }
  }

  const at = (
    line: readonly Point[],
    s: readonly number[],
    gaps: readonly [number, number, boolean][],
  ) => gaps.map(([g]) => pointAt(line, s, g))
  return {
    plasma,
    walls,
    fenestrated,
    bulges,
    nuclei,
    gradient,
    seeps,
    cells,
    red,
    redFar,
    near,
    far,
    openings: { near: at(near, sNear, gapsNear), far: at(far, sFar, gapsFar) },
  }
}
