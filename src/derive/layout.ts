// Fra graf + layoutfiler til et ferdig plassert kart: stasjoner, kantenes baner og
// ankerpunktene dekorasjonene (enzymnavn, kofaktorbuer, piler, trinnummer) henger på.
//
// Ren funksjon uten nettleser eller Svelte, slik at plasseringen kan enhetstestes.
// Ingen metabolitt, reaksjon eller vei er kjent for denne koden: alt hentes fra grafen.
//
// To slags mål brukes:
//   verdensenheter   posisjoner og baner (det layout/*.yaml er skrevet i)
//   etikettenheter   størrelsen på tegn og tekst (GLYPH under). Kartet holder dem omtrent
//                    like store på skjermen uansett zoom, ved å skalere dem med
//                    labelScale(k) i src/map/lod.ts. Funksjonene som regner ut bokser
//                    tar derfor en `scale`: hvor mange verdensenheter én etikettenhet er.
import { activePathways, type Graph, parseNodeKey, pathwaySteps } from '../model/graph'
import type {
  Compass,
  CompartmentShape,
  Direction,
  EdgeLayout,
  NodeLayout,
  PathwayLayout,
} from '../model/schema'

/* ---------- typer ---------- */

export interface Point {
  x: number
  y: number
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Et punkt med retning. `angle` er reiseretningen i grader (0 = mot høyre, 90 = ned). */
export interface Anchor extends Point {
  angle: number
}

export type TextAnchor = 'start' | 'middle' | 'end'

export interface PlacedNode {
  /** Nodenøkkel: `pyruvate` eller `pyruvate@matrix`. */
  key: string
  metabolite: string
  compartment?: string
  /** Veien som plasserer noden (layoutfilen den står i). */
  owner: string
  x: number
  y: number
  /** Siden navnet står på. */
  label: Compass
  hub: boolean
  /** Siden strukturformelen står på (innerste zoomnivå). Samme som `label` når layouten ikke sier noe. */
  structureSide: Compass
  /** Forskyvning av strukturformelen fra standardplassen, i verdensenheter. */
  structureOffset: readonly [number, number]
}

export interface PlacedGhost extends PlacedNode {
  /** Løpenummer, siden samme node kan ha flere kopier. */
  index: number
}

export interface PlacedBranch {
  /** Noden grenen går til (produkt) eller kommer fra (substrat). */
  node: string
  role: 'substrate' | 'product'
  d: string
  /** Punktet ved noden, med reiseretning. */
  at: Anchor
}

export interface PlacedEdge {
  reaction: string
  /** Veien kanten er tegnet for (første aktive vei som bruker reaksjonen). */
  pathway: string
  /** Trinnummeret i den veien. */
  number: number
  /** Antall ganger trinnet går per enhet av veiens `per`. */
  times: number
  /** Sant der `times` endrer seg fra trinnet før: her vises «×n»-merket. */
  showTimes: boolean
  dir: Direction
  /** Nodenøklene hovedsporet går mellom. */
  from: string
  to: string
  /** Hovedsporet som SVG-path i verdenskoordinater. */
  d: string
  /** Ved substratnoden og produktnoden, med reiseretning. */
  start: Anchor
  end: Anchor
  /** Der trinnummeret står (enzymeAt langs sporet). Enzymnavn og kofaktorbue henger her. */
  mid: Anchor
  /**
   * Midt mellom substratstasjonen og trinnummeret, målt langs sporet. Her står tegnet for
   * et multienzymkompleks (src/map/complex.ts) når det er plass til det.
   */
  lead: Anchor
  /**
   * Satt når sporet er en bue på ringen i en `cycle`-mal: sirkelens sentrum og radius i
   * verdensenheter. Enzymnavnet plasseres da inn mot (eller ut fra) sentrum.
   */
  ring?: Ring
  /** Enhetsvektor fra `mid` mot siden enzymnavnet står på. Kofaktorbuen står på motsatt side. */
  normal: Point
  /** Ekstra hovedstoffer: grener ut fra substratstasjonen (produkt) eller inn til produktstasjonen (substrat). */
  branches: PlacedBranch[]
  /** Alle nodene kanten berører. */
  nodes: string[]
  /** Omsluttende boks rundt nodene kanten berører. */
  box: Box
}

/** Sirkelen i en `cycle`-mal, i verdenskoordinater. */
export interface Ring {
  x: number
  y: number
  r: number
}

export interface PlacedPort {
  owner: string
  from: string
  toPathway: string
  x1: number
  y1: number
  x2: number
  y2: number
  label: string
}

export interface PlacedCompartment {
  id: string
  shape: CompartmentShape
}

export interface PlacedZone {
  pathway: string
  box: Box
  /** Der navnet står (verdenskoordinater). Midt i boksen når layouten ikke sier noe annet. */
  labelAt: Point
}

export interface MapLayout {
  size: [number, number]
  grid: number
  nodes: ReadonlyMap<string, PlacedNode>
  ghosts: PlacedGhost[]
  edges: PlacedEdge[]
  ports: PlacedPort[]
  compartments: PlacedCompartment[]
  zones: PlacedZone[]
  /** Omsluttende boks rundt alle stasjonene, eller null når ingenting er plassert. */
  box: Box | null
  /** Reaksjoner i aktive veier som ikke kunne tegnes fordi et hovedstoff mangler node. */
  skipped: string[]
}

/** Flyttede noder i layoutmodus: nodenøkkel → verdensposisjon. */
export type NodeOverrides = Readonly<Record<string, readonly [number, number]>>

/* ---------- mål på tegnene (etikettenheter) ---------- */

export const GLYPH = {
  stationRadius: 6.5,
  hubRadius: 9,
  /** Luft mellom stasjonen og navnet. */
  labelGap: 7,
  stationFont: 13.5,
  abbrFont: 11.5,
  /** Trinnummeret på kanten. */
  badgeRadius: 9.5,
  /** Avstand fra sporet til enzymnavnet. */
  enzymeGap: 17,
  enzymeFont: 12.5,
  enzymeSubFont: 11,
  enzymeLine: 15,
  enzymeSubLine: 13.5,
  /** Kofaktorbuen: avstand fra sporet og buens radius. */
  arcGap: 13,
  arcRadius: 28,
  cofactorFont: 11,
  chipHeight: 17,
  chipFont: 10.5,
  chipGap: 4,
  /** Største bredde på en rad med reguleringsmerker. */
  chipRowWidth: 230,
  portFont: 11.5,
  /** Bredden på en blank etikett når navnene er skjult. */
  hiddenWidth: 104,
  hiddenHeight: 18,
} as const

/**
 * Strukturformlene på innerste zoomnivå. I motsetning til tegnene over er de tegnet i
 * VERDENSENHETER: de vokser med kartet når man zoomer, slik at «zoom helt inn» er det
 * som gjør dem lesbare. Hvor mange piksler en binding er på skjermen, er `bond` × zoom.
 */
export const STRUCTURE = {
  /**
   * Verdensenheter per bindingslengde. Valgt slik at to stasjoner etter hverandre, med
   * hver sin tegning i lesbar størrelse, får plass i samme vindu: stasjonsavstanden er da
   * rundt 13 bindingslengder, og den høyeste tegningen er 5,5.
   */
  bond: 18,
  /** Fra stasjonens midtpunkt til nærmeste kant av tegningen, vannrett (og loddrett for N). */
  gap: 18,
  /** Loddrett avstand fra stasjonen for tegninger som står på skrå (NE, SE, SW, NW) eller under. */
  rise: 9,
  /** Luft mellom navnet og tegningen under det. */
  captionGap: 2,
  /** Høyden som er holdt av til navnet over tegningen (navnet på sitt største, pluss luft). */
  captionBand: 19,
} as const

/** Anslått tekstbredde. Kartet måler ikke tekst, så anslaget er med vilje litt romslig. */
export function textWidth(text: string, fontSize: number): number {
  return [...text].length * fontSize * 0.58
}

/* ---------- små hjelpere ---------- */

const DEG = Math.PI / 180

function round(value: number): number {
  const r = Math.round(value * 1000) / 1000
  return r === 0 ? 0 : r
}

function pt(x: number, y: number): Point {
  return { x: round(x), y: round(y) }
}

function angleOf(dx: number, dy: number): number {
  return round(Math.atan2(dy, dx) / DEG)
}

export function unionBox(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null
  const x1 = Math.min(...boxes.map((b) => b.x))
  const y1 = Math.min(...boxes.map((b) => b.y))
  const x2 = Math.max(...boxes.map((b) => b.x + b.w))
  const y2 = Math.max(...boxes.map((b) => b.y + b.h))
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

function boxOfPoints(points: readonly Point[]): Box {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

export function boxesOverlap(a: Box, b: Box, margin = 0): boolean {
  return (
    a.x < b.x + b.w + margin &&
    b.x < a.x + a.w + margin &&
    a.y < b.y + b.h + margin &&
    b.y < a.y + a.h + margin
  )
}

/* ---------- baner ---------- */

type Segment =
  { kind: 'L'; p0: Point; p1: Point } | { kind: 'C'; p0: Point; c1: Point; c2: Point; p1: Point }

function segmentPoint(s: Segment, t: number): Point {
  if (s.kind === 'L')
    return { x: s.p0.x + (s.p1.x - s.p0.x) * t, y: s.p0.y + (s.p1.y - s.p0.y) * t }
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return {
    x: a * s.p0.x + b * s.c1.x + c * s.c2.x + d * s.p1.x,
    y: a * s.p0.y + b * s.c1.y + c * s.c2.y + d * s.p1.y,
  }
}

function segmentTangent(s: Segment, t: number): Point {
  if (s.kind === 'L') return { x: s.p1.x - s.p0.x, y: s.p1.y - s.p0.y }
  const u = 1 - t
  const tangent = {
    x:
      3 * u * u * (s.c1.x - s.p0.x) + 6 * u * t * (s.c2.x - s.c1.x) + 3 * t * t * (s.p1.x - s.c2.x),
    y:
      3 * u * u * (s.c1.y - s.p0.y) + 6 * u * t * (s.c2.y - s.c1.y) + 3 * t * t * (s.p1.y - s.c2.y),
  }
  // I endepunktene kan den deriverte være null (kontrollpunkt oppå endepunkt).
  if (Math.hypot(tangent.x, tangent.y) < 1e-9) return { x: s.p1.x - s.p0.x, y: s.p1.y - s.p0.y }
  return tangent
}

const SAMPLES = 32

function segmentLength(s: Segment): number {
  if (s.kind === 'L') return Math.hypot(s.p1.x - s.p0.x, s.p1.y - s.p0.y)
  let length = 0
  let prev = s.p0
  for (let i = 1; i <= SAMPLES; i++) {
    const p = segmentPoint(s, i / SAMPLES)
    length += Math.hypot(p.x - prev.x, p.y - prev.y)
    prev = p
  }
  return length
}

/** Punktet en andel `fraction` (0–1) langs banen, målt i lengde, med retning. */
function pointAlong(segments: readonly Segment[], fraction: number): Anchor {
  const lengths = segments.map(segmentLength)
  const total = lengths.reduce((sum, l) => sum + l, 0)
  let remaining = Math.min(Math.max(fraction, 0), 1) * total
  for (let i = 0; i < segments.length; i++) {
    const last = i === segments.length - 1
    if (remaining <= lengths[i] || last) {
      const s = segments[i]
      let t = lengths[i] > 0 ? Math.min(remaining / lengths[i], 1) : 0
      if (s.kind === 'C' && lengths[i] > 0) {
        // Finn t for buelengden ved å gå langs de samme prøvepunktene.
        let walked = 0
        let prev = s.p0
        t = 1
        for (let k = 1; k <= SAMPLES; k++) {
          const p = segmentPoint(s, k / SAMPLES)
          const step = Math.hypot(p.x - prev.x, p.y - prev.y)
          if (walked + step >= remaining) {
            t = (k - 1 + (step > 0 ? (remaining - walked) / step : 0)) / SAMPLES
            break
          }
          walked += step
          prev = p
        }
      }
      const p = segmentPoint(s, t)
      const tangent = segmentTangent(s, t)
      return { ...pt(p.x, p.y), angle: angleOf(tangent.x, tangent.y) }
    }
    remaining -= lengths[i]
  }
  return { x: 0, y: 0, angle: 0 }
}

function pathData(segments: readonly Segment[]): string {
  if (segments.length === 0) return ''
  const f = (p: Point) => `${round(p.x)} ${round(p.y)}`
  let d = `M ${f(segments[0].p0)}`
  for (const s of segments) {
    d += s.kind === 'L' ? ` L ${f(s.p1)}` : ` C ${f(s.c1)} ${f(s.c2)} ${f(s.p1)}`
  }
  return d
}

/** Myk S-kurve fra a til b som forlater og ankommer langs enhetsvektoren `axis`. */
function link(a: Point, b: Point, axis: Point): Segment {
  const along = (b.x - a.x) * axis.x + (b.y - a.y) * axis.y
  if (along < 1) return { kind: 'L', p0: a, p1: b }
  const reach = along / 2
  return {
    kind: 'C',
    p0: a,
    c1: { x: a.x + axis.x * reach, y: a.y + axis.y * reach },
    c2: { x: b.x - axis.x * reach, y: b.y - axis.y * reach },
    p1: b,
  }
}

function trunkSegments(a: Point, b: Point, edge: EdgeLayout, origin: Point): Segment[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (edge.route === 'arc') {
    const vertical = Math.abs(dy) >= Math.abs(dx)
    const axis = vertical ? { x: 0, y: Math.sign(dy) || 1 } : { x: Math.sign(dx) || 1, y: 0 }
    return [link(a, b, axis)]
  }
  if (edge.route === 'ortho' && Math.abs(dx) > 1 && Math.abs(dy) > 1) {
    // Vinkel med avrundet hjørne: først langs den lengste aksen.
    const vertical = Math.abs(dy) >= Math.abs(dx)
    const corner = vertical ? { x: a.x, y: b.y } : { x: b.x, y: a.y }
    const r = Math.min(60, Math.abs(dx) / 2, Math.abs(dy) / 2)
    const before = vertical
      ? { x: a.x, y: b.y - Math.sign(dy) * r }
      : { x: b.x - Math.sign(dx) * r, y: a.y }
    const after = vertical
      ? { x: a.x + Math.sign(dx) * r, y: b.y }
      : { x: b.x, y: a.y + Math.sign(dy) * r }
    return [
      { kind: 'L', p0: a, p1: before },
      { kind: 'C', p0: before, c1: corner, c2: corner, p1: after },
      { kind: 'L', p0: after, p1: b },
    ]
  }
  const points = [a, ...edge.via.map(([x, y]) => ({ x: origin.x + x, y: origin.y + y })), b]
  const segments: Segment[] = []
  // Knekkpunktene (via) avrundes, med samme radius som hjørnet i `ortho`.
  let at = points[0]
  for (let i = 1; i < points.length; i++) {
    const corner = points[i]
    const next = points[i + 1]
    if (!next) {
      segments.push({ kind: 'L', p0: at, p1: corner })
      break
    }
    const before = Math.hypot(corner.x - at.x, corner.y - at.y)
    const after = Math.hypot(next.x - corner.x, next.y - corner.y)
    const r = Math.min(VIA_RADIUS, before / 2, after / 2)
    if (r < 1) {
      segments.push({ kind: 'L', p0: at, p1: corner })
      at = corner
      continue
    }
    const enter = {
      x: corner.x - ((corner.x - at.x) / before) * r,
      y: corner.y - ((corner.y - at.y) / before) * r,
    }
    const leave = {
      x: corner.x + ((next.x - corner.x) / after) * r,
      y: corner.y + ((next.y - corner.y) / after) * r,
    }
    segments.push({ kind: 'L', p0: at, p1: enter })
    segments.push({ kind: 'C', p0: enter, c1: corner, c2: corner, p1: leave })
    at = leave
  }
  return segments
}

/** Hjørneradius i knekkpunktene til en kant med `via`, i verdensenheter. */
const VIA_RADIUS = 60

/**
 * Buen langs sirkelen fra a til b, den korteste veien rundt, som kubiske kurver på høyst
 * 90° hver. Null når et av punktene ikke står på sirkelen (noden er flyttet med `at`,
 * `offset` eller i layoutmodus): da tegnes kanten som en rett strek.
 */
function ringSegments(a: Point, b: Point, ring: Ring): Segment[] | null {
  const onRing = (p: Point) => Math.abs(Math.hypot(p.x - ring.x, p.y - ring.y) - ring.r) < 0.5
  if (!onRing(a) || !onRing(b)) return null
  const from = Math.atan2(a.y - ring.y, a.x - ring.x)
  let sweep = Math.atan2(b.y - ring.y, b.x - ring.x) - from
  if (sweep > Math.PI) sweep -= 2 * Math.PI
  if (sweep <= -Math.PI) sweep += 2 * Math.PI
  if (Math.abs(sweep) < 1e-6) return null
  const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9))
  const step = sweep / pieces
  // Avstanden til kontrollpunktene som gir en sirkelbue: 4/3 · tan(vinkel / 4) · radius.
  const reach = (4 / 3) * Math.tan(step / 4) * ring.r
  const on = (angle: number): Point => ({
    x: ring.x + ring.r * Math.cos(angle),
    y: ring.y + ring.r * Math.sin(angle),
  })
  const segments: Segment[] = []
  for (let i = 0; i < pieces; i++) {
    const a0 = from + i * step
    const a1 = a0 + step
    const p0 = i === 0 ? a : on(a0)
    const p1 = i === pieces - 1 ? b : on(a1)
    segments.push({
      kind: 'C',
      p0,
      c1: { x: p0.x - Math.sin(a0) * reach, y: p0.y + Math.cos(a0) * reach },
      c2: { x: p1.x + Math.sin(a1) * reach, y: p1.y - Math.cos(a1) * reach },
      p1,
    })
  }
  return segments
}

/* ---------- noder ---------- */

function templatePosition(layout: PathwayLayout, index: number): Point | null {
  const t = layout.template
  switch (t.kind) {
    case 'linear':
      return {
        x: index * t.spacing * Math.cos(t.angle * DEG),
        y: index * t.spacing * Math.sin(t.angle * DEG),
      }
    case 'cycle': {
      const n = Math.max(layout.chain.length, 1)
      const angle = (t.startAngle + ((t.clockwise ? 1 : -1) * index * 360) / n) * DEG
      return { x: t.radius * Math.cos(angle), y: t.radius * Math.sin(angle) }
    }
    case 'membrane-row':
      return { x: index * t.spacing, y: 0 }
    case 'free':
      return null
  }
}

/** Lokale posisjoner for alle nodene en layout selv plasserer. Uplasserbare noder utelates. */
function localPositions(layout: PathwayLayout): Map<string, Point> {
  const local = new Map<string, Point>()
  const withOffset = (p: Point, offset?: readonly number[]): Point =>
    offset ? { x: p.x + offset[0], y: p.y + offset[1] } : p

  layout.chain.forEach((key, index) => {
    if (local.has(key)) return
    const node = layout.nodes[key]
    const base = node?.at ? { x: node.at[0], y: node.at[1] } : templatePosition(layout, index)
    if (base) local.set(key, withOffset(base, node?.offset))
  })

  // Noder utenfor kjeden. `beside` kan peke på en node som selv står lenger ned, så vi
  // går flere runder til ingenting nytt blir plassert.
  const pending = Object.keys(layout.nodes).filter((key) => !layout.chain.includes(key))
  let progress = true
  while (progress && pending.length > 0) {
    progress = false
    for (let i = pending.length - 1; i >= 0; i--) {
      const key = pending[i]
      const node = layout.nodes[key]
      const base = node.at
        ? { x: node.at[0], y: node.at[1] }
        : node.beside
          ? local.get(node.beside)
          : undefined
      if (!base) continue
      local.set(key, withOffset(base, node.offset))
      pending.splice(i, 1)
      progress = true
    }
  }
  return local
}

function isHub(graph: Graph, metaboliteId: string): boolean {
  return graph.metabolites.get(metaboliteId)?.hub ?? false
}

/**
 * Hvor strukturformelen står når layouten ikke sier noe: på samme side som navnet. Den
 * siden er valgt for hånd fordi den er fri, og navnet flytter seg opp over tegningen.
 */
function structureDefaults(
  node: Pick<NodeLayout, 'label' | 'structure'> | undefined,
): Pick<PlacedNode, 'structureSide' | 'structureOffset'> {
  const offset = node?.structure?.offset
  return {
    structureSide: node?.structure?.side ?? node?.label ?? 'E',
    structureOffset: offset ? [offset[0], offset[1]] : [0, 0],
  }
}

/* ---------- hovedfunksjonen ---------- */

const DEFAULT_EDGE: EdgeLayout = { route: 'straight', via: [], enzymeAt: 0.5, side: 'right' }

/**
 * Plasserer alt som skal tegnes. `overrides` brukes av layoutmodus: en node med
 * innføring der står på den verdensposisjonen i stedet for den layoutfilen gir, og
 * noder som står `beside` den, følger med.
 */
export function computeLayout(graph: Graph, overrides: NodeOverrides = {}): MapLayout {
  const world = graph.layout.world
  const layouts = [...graph.layout.pathways.values()]

  /* --- noder --- */
  const nodes = new Map<string, PlacedNode>()
  const ghosts: PlacedGhost[] = []
  const ports: PlacedPort[] = []

  for (const layout of layouts) {
    if (layout.template.kind === 'membrane-row') continue // enzymrekker tegnes ikke ennå
    const [ox, oy] = layout.origin
    // En flyttet node får `at` i stedet for det layoutfilen sier, og noder som står
    // `beside` den, regnes dermed fra den nye posisjonen.
    const placedHere = new Set([...layout.chain, ...Object.keys(layout.nodes)])
    const moved = Object.keys(overrides).filter((key) => placedHere.has(key))
    const effective: PathwayLayout =
      moved.length === 0
        ? layout
        : {
            ...layout,
            nodes: {
              ...layout.nodes,
              ...Object.fromEntries(
                moved.map((key) => [
                  key,
                  {
                    label: layout.nodes[key]?.label ?? 'E',
                    structure: layout.nodes[key]?.structure,
                    at: [overrides[key][0] - ox, overrides[key][1] - oy] as [number, number],
                  },
                ]),
              ),
            },
          }
    const local = localPositions(effective)

    for (const [key, p] of local) {
      if (nodes.has(key)) continue // første layout som plasserer noden, eier den
      const { id, compartment } = parseNodeKey(key)
      nodes.set(key, {
        key,
        metabolite: id,
        compartment,
        owner: layout.pathway,
        ...pt(ox + p.x, oy + p.y),
        label: layout.nodes[key]?.label ?? 'E',
        hub: isHub(graph, id),
        ...structureDefaults(layout.nodes[key]),
      })
    }

    layout.ghosts.forEach((ghost, index) => {
      const { id, compartment } = parseNodeKey(ghost.node)
      ghosts.push({
        key: ghost.node,
        metabolite: id,
        compartment,
        owner: layout.pathway,
        ...pt(ox + ghost.at[0], oy + ghost.at[1]),
        label: ghost.label,
        hub: isHub(graph, id),
        ...structureDefaults({ label: ghost.label }),
        index,
      })
    })
  }

  // Stubber trenger alle nodene, også dem en annen layout plasserer.
  for (const layout of layouts) {
    const [ox, oy] = layout.origin
    for (const port of layout.ports) {
      const from =
        ghosts.find((g) => g.owner === layout.pathway && g.key === port.from) ??
        nodes.get(port.from)
      if (!from) continue
      ports.push({
        owner: layout.pathway,
        from: port.from,
        toPathway: port.toPathway,
        x1: from.x,
        y1: from.y,
        x2: round(ox + port.at[0]),
        y2: round(oy + port.at[1]),
        label: port.label,
      })
    }
  }

  /* --- kanter --- */
  const edges: PlacedEdge[] = []
  const skipped: string[] = []
  const drawn = new Set<string>()

  /** Noden et hovedstoff tegnes på i denne veien: egen kopi først, så den plasserte noden. */
  const nodeFor = (
    pathwayId: string,
    metaboliteId: string,
    compartment: string,
  ): PlacedNode | undefined => {
    const keys = [`${metaboliteId}@${compartment}`, metaboliteId]
    for (const key of keys) {
      const ghost = ghosts.find((g) => g.owner === pathwayId && g.key === key)
      if (ghost) return ghost
    }
    for (const key of keys) {
      const node = nodes.get(key)
      if (node) return node
    }
    return undefined
  }

  /** Naboer i en kjede. I en `cycle`-mal er også siste og første node naboer. */
  const neighbours = (layout: PathwayLayout, a: string, b: string): boolean => {
    const i = layout.chain.indexOf(a)
    const j = layout.chain.indexOf(b)
    if (i < 0 || j < 0 || i === j) return false
    const gap = Math.abs(i - j)
    return gap === 1 || (layout.template.kind === 'cycle' && gap === layout.chain.length - 1)
  }

  const adjacentInChain = (a: string, b: string): boolean =>
    layouts.some((layout) => neighbours(layout, a, b))

  /** Sirkelen to nabonoder i en `cycle`-mal står på, eller undefined. */
  const ringOf = (a: string, b: string): Ring | undefined => {
    for (const layout of layouts) {
      if (layout.template.kind !== 'cycle' || layout.chain.length < 3) continue
      if (!neighbours(layout, a, b)) continue
      return { x: layout.origin[0], y: layout.origin[1], r: layout.template.radius }
    }
    return undefined
  }

  for (const pathway of activePathways(graph)) {
    const layout = graph.layout.pathways.get(pathway.id)
    if (!layout) continue // uten layoutfil tegnes ikke veien (valideringen varsler)
    const origin = { x: layout.origin[0], y: layout.origin[1] }
    let previousTimes = 1

    for (const step of pathwaySteps(graph, pathway.id)) {
      const { reaction } = step
      const times = step.step.times
      const showTimes = times !== 1 && times !== previousTimes
      previousTimes = times
      if (drawn.has(reaction.id)) continue

      const resolve = (m: string, at?: string) => nodeFor(pathway.id, m, at ?? reaction.compartment)
      const substrates = step.substrates.map((p) => resolve(p.m, p.at))
      const products = step.products.map((p) => resolve(p.m, p.at))
      if (
        substrates.length === 0 ||
        products.length === 0 ||
        substrates.includes(undefined) ||
        products.includes(undefined)
      ) {
        if (!skipped.includes(reaction.id)) skipped.push(reaction.id)
        continue
      }
      const subs = substrates as PlacedNode[]
      const prods = products as PlacedNode[]

      // Hovedsporet går mellom to noder som står ved siden av hverandre i en kjede,
      // ellers mellom første substrat og første produkt.
      let from = subs[0]
      let to = prods[0]
      search: for (const s of subs) {
        for (const p of prods) {
          if (adjacentInChain(s.key, p.key)) {
            from = s
            to = p
            break search
          }
        }
      }

      const edgeLayout = layout.edges[reaction.id] ?? DEFAULT_EDGE
      // Mellom to naboer på ringen i en `cycle`-mal følger sporet sirkelen, så sant
      // layouten ikke ber om en annen rute.
      const circle =
        edgeLayout.route === 'straight' && edgeLayout.via.length === 0
          ? ringOf(from.key, to.key)
          : undefined
      const arc = circle ? ringSegments(from, to, circle) : null
      const segments = arc ?? trunkSegments(from, to, edgeLayout, origin)
      const start = { ...pt(from.x, from.y), angle: pointAlong(segments, 0).angle }
      const end = { ...pt(to.x, to.y), angle: pointAlong(segments, 1).angle }
      const mid = pointAlong(segments, edgeLayout.enzymeAt)
      const lead = pointAlong(segments, edgeLayout.enzymeAt / 2)
      const tangent = { x: Math.cos(mid.angle * DEG), y: Math.sin(mid.angle * DEG) }
      // «Høyre» sett i reiseretningen. Med y nedover er det (−sin, cos).
      const right = { x: -tangent.y, y: tangent.x }
      const sign = edgeLayout.side === 'right' ? 1 : -1
      const normal = pt(right.x * sign, right.y * sign)

      // Ekstra hovedstoffer deler stasjon med hovedsporet i den ene enden: et ekstra
      // produkt grener ut fra substratstasjonen, et ekstra substrat løper inn i
      // produktstasjonen. Kurven forlater og ankommer langs sporets retning.
      const branches: PlacedBranch[] = []
      const axisAt = (angle: number) => ({ x: Math.cos(angle * DEG), y: Math.sin(angle * DEG) })
      for (const s of subs) {
        if (s === from) continue
        const segment = link(s, to, axisAt(end.angle))
        const at = pointAlong([segment], 0)
        branches.push({ node: s.key, role: 'substrate', d: pathData([segment]), at })
      }
      for (const p of prods) {
        if (p === to) continue
        const segment = link(from, p, axisAt(start.angle))
        const at = pointAlong([segment], 1)
        branches.push({ node: p.key, role: 'product', d: pathData([segment]), at })
      }

      const touched = [...subs, ...prods]
      edges.push({
        reaction: reaction.id,
        pathway: pathway.id,
        number: step.number,
        times,
        showTimes,
        dir: step.step.dir,
        from: from.key,
        to: to.key,
        d: pathData(segments),
        start,
        end,
        mid,
        lead,
        ...(arc && circle ? { ring: circle } : {}),
        normal,
        branches,
        nodes: [...new Set(touched.map((n) => n.key))],
        box: boxOfPoints(touched),
      })
      drawn.add(reaction.id)
    }
  }

  return {
    size: world ? [world.size[0], world.size[1]] : [0, 0],
    grid: world?.grid ?? 20,
    nodes,
    ghosts,
    edges,
    ports,
    compartments: world
      ? Object.entries(world.compartments).map(([id, shape]) => ({ id, shape }))
      : [],
    zones: world
      ? world.zones.map((z) => ({
          pathway: z.pathway,
          box: { x: z.rect[0], y: z.rect[1], w: z.rect[2], h: z.rect[3] },
          labelAt: z.labelAt
            ? { x: z.labelAt[0], y: z.labelAt[1] }
            : { x: z.rect[0] + z.rect[2] / 2, y: z.rect[1] + z.rect[3] / 2 },
        }))
      : [],
    box: nodes.size > 0 ? boxOfPoints([...nodes.values()]) : null,
    skipped,
  }
}

/* ---------- etiketter ---------- */

export interface LabelPlacement {
  /** Forskyvning fra ankerpunktet, i etikettenheter. */
  dx: number
  dy: number
  anchor: TextAnchor
}

/** Hvor stasjonsnavnet står i forhold til stasjonen. `dy` er midten av tekstlinjen. */
export function stationLabelPlacement(node: Pick<PlacedNode, 'label' | 'hub'>): LabelPlacement {
  const reach = (node.hub ? GLYPH.hubRadius : GLYPH.stationRadius) + GLYPH.labelGap
  const lift = reach + 5
  switch (node.label) {
    case 'E':
      return { dx: reach, dy: 0, anchor: 'start' }
    case 'W':
      return { dx: -reach, dy: 0, anchor: 'end' }
    case 'N':
      return { dx: 0, dy: -lift, anchor: 'middle' }
    case 'S':
      return { dx: 0, dy: lift, anchor: 'middle' }
    case 'NE':
      return { dx: reach, dy: -lift, anchor: 'start' }
    case 'SE':
      return { dx: reach, dy: lift, anchor: 'start' }
    case 'NW':
      return { dx: -reach, dy: -lift, anchor: 'end' }
    case 'SW':
      return { dx: -reach, dy: lift, anchor: 'end' }
  }
}

function anchoredBox(
  at: Point,
  placement: LabelPlacement,
  width: number,
  height: number,
  scale: number,
): Box {
  const left =
    placement.anchor === 'start'
      ? placement.dx
      : placement.anchor === 'end'
        ? placement.dx - width
        : placement.dx - width / 2
  return {
    x: at.x + left * scale,
    y: at.y + (placement.dy - height / 2) * scale,
    w: width * scale,
    h: height * scale,
  }
}

/** Anslått boks rundt stasjonsnavnet, i verdenskoordinater, ved etikettskala `scale`. */
export function stationLabelBox(node: PlacedNode, text: string, scale: number): Box {
  const width = textWidth(text, GLYPH.stationFont)
  return anchoredBox(node, stationLabelPlacement(node), width, GLYPH.stationFont * 1.25, scale)
}

/** Boksen rundt selve stasjonsmerket. */
export function stationBox(node: PlacedNode, scale: number): Box {
  const r = (node.hub ? GLYPH.hubRadius : GLYPH.stationRadius) * scale
  return { x: node.x - r, y: node.y - r, w: 2 * r, h: 2 * r }
}

/* ---------- strukturformler (innerste zoomnivå) ---------- */

export interface StructurePlacement {
  /** Plassen som er holdt av til tegningen, i verdenskoordinater. */
  box: Box
  /** Der navnet står: underkanten av teksten ligger i dette punktet, like over tegningen. */
  caption: Point
  captionAnchor: TextAnchor
}

/**
 * Plasserer en strukturformel på `width` × `height` verdensenheter ved en stasjon.
 *
 *   E, W            ved siden av stasjonen, midtstilt i høyden
 *   N               over stasjonen, midtstilt i bredden
 *   S               under stasjonen, med plass til navnet mellom stasjonen og tegningen
 *   NE, NW, SE, SW  ved siden av og over eller under, slik at en stubb eller kant som går
 *                   rett ut til siden fra stasjonen, går fri
 *
 * Navnet står alltid rett over tegningen: venstrestilt mot øst, høyrestilt mot vest og
 * midtstilt ellers. `structureOffset` flytter tegning og navn sammen.
 */
export function structurePlacement(
  node: Pick<PlacedNode, 'x' | 'y' | 'structureSide' | 'structureOffset'>,
  width: number,
  height: number,
): StructurePlacement {
  const side = node.structureSide
  const east = side.includes('E')
  const west = side.includes('W')
  const north = side.startsWith('N')
  const south = side.startsWith('S')
  const diagonal = side.length === 2

  let x = node.x - width / 2
  if (east) x = node.x + STRUCTURE.gap
  else if (west) x = node.x - STRUCTURE.gap - width

  let y = node.y - height / 2
  if (north) y = node.y - (diagonal ? STRUCTURE.rise : STRUCTURE.gap) - height
  else if (south) y = node.y + STRUCTURE.rise + STRUCTURE.captionBand

  const box: Box = {
    x: round(x + node.structureOffset[0]),
    y: round(y + node.structureOffset[1]),
    w: width,
    h: height,
  }
  return {
    box,
    caption: {
      x: east ? box.x : west ? box.x + box.w : box.x + box.w / 2,
      y: box.y - STRUCTURE.captionGap,
    },
    captionAnchor: east ? 'start' : west ? 'end' : 'middle',
  }
}

/** Høyden på navnet over en strukturformel, i etikettenheter. */
export const CAPTION_HEIGHT = GLYPH.stationFont * 1.25

/** Boksen rundt navnet over en strukturformel (eller den blanke etiketten), i verdenskoordinater. */
export function structureCaptionBox(
  placement: StructurePlacement,
  width: number,
  scale: number,
  height: number = CAPTION_HEIGHT,
): Box {
  return anchoredBox(
    placement.caption,
    { dx: 0, dy: -height / 2, anchor: placement.captionAnchor },
    width,
    height,
    scale,
  )
}

export interface EnzymeBlock {
  /** Øvre venstre hjørne og størrelse, i etikettenheter regnet fra edge.mid. */
  x: number
  y: number
  w: number
  h: number
  anchor: TextAnchor
  /** x-posisjonen teksten forankres i (venstre kant, midten eller høyre kant av blokken). */
  textX: number
  /** Radene med reguleringsmerker: hver rad er indekser inn i `chipWidths`. */
  chipRows: { index: number; x: number; w: number }[][]
  /** y for toppen av første rad med merker. */
  chipsY: number
  /** y for toppen av hver tekstlinje. */
  lineY: number[]
}

/** Ringen en kant ligger på, slik enzymeBlock() trenger den. */
export interface BlockRing {
  /** Ringens radius i etikettenheter, på det nivået der etikettene er størst. */
  radius: number
  /** Sant når enzymnavnet står på innsiden av ringen. */
  inside: boolean
}

/**
 * Plasserer blokken med enzymnavn og reguleringsmerker ved siden av kanten.
 * Står kanten omtrent loddrett, ligger blokken til siden og er midtstilt i høyden.
 * Står den omtrent vannrett, ligger blokken over eller under.
 *
 * På en ring (`ring`) står kantene på skrå. Da skyves blokken rett ut langs normalen til
 * nærmeste hjørne går klar av sporet, og på innsiden så mye lenger at hjørnene også går
 * klar av buen, som krummer inn mot blokken.
 */
export function enzymeBlock(
  normal: Point,
  lineWidths: readonly number[],
  chipWidths: readonly number[],
  ring?: BlockRing,
): EnzymeBlock {
  const lineHeights = lineWidths.map((_, i) => (i === 0 ? GLYPH.enzymeLine : GLYPH.enzymeSubLine))
  const textHeight = lineHeights.reduce((sum, h) => sum + h, 0)

  // bryt merkene i rader
  const rows: { index: number; w: number }[][] = []
  let rowWidth = 0
  chipWidths.forEach((w, index) => {
    const current = rows[rows.length - 1]
    if (!current || rowWidth + GLYPH.chipGap + w > GLYPH.chipRowWidth) {
      rows.push([{ index, w }])
      rowWidth = w
    } else {
      current.push({ index, w })
      rowWidth += GLYPH.chipGap + w
    }
  })
  const rowWidths = rows.map(
    (row) => row.reduce((sum, c) => sum + c.w, 0) + GLYPH.chipGap * (row.length - 1),
  )
  const chipsHeight =
    rows.length > 0 ? 5 + rows.length * GLYPH.chipHeight + (rows.length - 1) * GLYPH.chipGap : 0

  const w = Math.max(0, ...lineWidths, ...rowWidths)
  const h = textHeight + chipsHeight
  const anchor: TextAnchor = normal.x > 0.5 ? 'start' : normal.x < -0.5 ? 'end' : 'middle'

  let x: number
  let y: number
  if (ring) {
    // Halve utstrekningen til blokken langs normalen og langs sporet.
    const along = (Math.abs(normal.x) * w) / 2 + (Math.abs(normal.y) * h) / 2
    const across = (Math.abs(normal.y) * w) / 2 + (Math.abs(normal.x) * h) / 2
    // Så mye bøyer buen seg inn mot blokken ut til hjørnene (pilhøyden).
    const sag = ring.inside
      ? ring.radius - Math.sqrt(Math.max(ring.radius * ring.radius - across * across, 0))
      : 0
    const reach = GLYPH.enzymeGap + along + sag
    x = normal.x * reach - w / 2
    y = normal.y * reach - h / 2
  } else if (anchor === 'middle') {
    x = normal.x * GLYPH.enzymeGap - w / 2
    y = normal.y < 0 ? -GLYPH.enzymeGap - h : GLYPH.enzymeGap
  } else {
    x = anchor === 'start' ? GLYPH.enzymeGap : -GLYPH.enzymeGap - w
    y = normal.y * GLYPH.enzymeGap - h / 2
  }
  const textX = anchor === 'start' ? x : anchor === 'end' ? x + w : x + w / 2

  const lineY: number[] = []
  let cursor = y
  for (const lh of lineHeights) {
    lineY.push(cursor)
    cursor += lh
  }
  const chipsY = y + textHeight + 5
  const chipRows = rows.map((row, r) => {
    let cx =
      anchor === 'start' ? x : anchor === 'end' ? x + w - rowWidths[r] : x + (w - rowWidths[r]) / 2
    return row.map((chip) => {
      const placed = { index: chip.index, x: cx, w: chip.w }
      cx += chip.w + GLYPH.chipGap
      return placed
    })
  })

  return { x, y, w, h, anchor, textX, chipRows, chipsY, lineY }
}

/** Blokken fra enzymeBlock() som boks i verdenskoordinater. */
export function enzymeBlockBox(edge: PlacedEdge, block: EnzymeBlock, scale: number): Box {
  return {
    x: edge.mid.x + block.x * scale,
    y: edge.mid.y + block.y * scale,
    w: block.w * scale,
    h: block.h * scale,
  }
}

export interface CofactorArc {
  /** Alt i etikettenheter regnet fra edge.mid. */
  start: Point
  touch: Point
  end: Point
  /** Kontrollpunktet for en kvadratisk kurve start → end som tangerer `touch`. */
  control: Point
  /** Der tekstene står, og hvordan de forankres. */
  inLabel: LabelPlacement
  outLabel: LabelPlacement
}

/**
 * Kofaktorbuen: en bue på motsatt side av enzymnavnet som kommer inn mot sporet ved
 * trinnummeret og går ut igjen. Det som brukes, står der buen starter; det som dannes,
 * står der den ender.
 */
export function cofactorArc(edge: Pick<PlacedEdge, 'mid' | 'normal'>): CofactorArc {
  const t = { x: Math.cos(edge.mid.angle * DEG), y: Math.sin(edge.mid.angle * DEG) }
  const n = { x: -edge.normal.x, y: -edge.normal.y }
  const out = GLYPH.arcGap + GLYPH.arcRadius
  const start = pt(-t.x * GLYPH.arcRadius + n.x * out, -t.y * GLYPH.arcRadius + n.y * out)
  const end = pt(t.x * GLYPH.arcRadius + n.x * out, t.y * GLYPH.arcRadius + n.y * out)
  const touch = pt(n.x * GLYPH.arcGap, n.y * GLYPH.arcGap)
  const control = pt(n.x * (GLYPH.arcGap - GLYPH.arcRadius), n.y * (GLYPH.arcGap - GLYPH.arcRadius))
  const gap = 5
  // Går sporet (nesten) vannrett, ender buen i samme høyde på begge sider. To midtstilte
  // tekster ville da gå i hverandre, så de står ut til hver sin side av buen i stedet.
  const level = Math.abs(n.x) <= 0.5 && Math.abs(t.y) < 0.2
  const label = (p: Point, outward: number): LabelPlacement => {
    if (n.x > 0.5) return { dx: p.x + gap, dy: p.y, anchor: 'start' }
    if (n.x < -0.5) return { dx: p.x - gap, dy: p.y, anchor: 'end' }
    if (level) {
      const away = Math.sign(t.x || 1) * outward
      return { dx: p.x + away * gap, dy: p.y, anchor: away > 0 ? 'start' : 'end' }
    }
    return { dx: p.x, dy: p.y + Math.sign(n.y || 1) * (gap + 6), anchor: 'middle' }
  }
  return { start, touch, end, control, inLabel: label(start, -1), outLabel: label(end, 1) }
}

/** Anslåtte bokser rundt kofaktorbuens to tekster, i verdenskoordinater. */
export function cofactorBoxes(
  edge: PlacedEdge,
  inText: string,
  outText: string,
  scale: number,
): Box[] {
  const arc = cofactorArc(edge)
  const boxes: Box[] = []
  const height = GLYPH.cofactorFont * 1.25
  if (inText) {
    const width = textWidth(inText, GLYPH.cofactorFont)
    boxes.push(anchoredBox(edge.mid, arc.inLabel, width, height, scale))
  }
  if (outText) {
    const width = textWidth(outText, GLYPH.cofactorFont)
    boxes.push(anchoredBox(edge.mid, arc.outLabel, width, height, scale))
  }
  return boxes
}

/** Hvor stubbens tekst står, sett fra enden av stubben. */
export function portLabelPlacement(port: PlacedPort): LabelPlacement {
  const dx = port.x2 - port.x1
  const dy = port.y2 - port.y1
  const gap = 9
  if (Math.abs(dx) >= Math.abs(dy) * 0.6) {
    return dx >= 0 ? { dx: gap, dy: 0, anchor: 'start' } : { dx: -gap, dy: 0, anchor: 'end' }
  }
  return { dx: 0, dy: dy < 0 ? -gap - 5 : gap + 5, anchor: 'middle' }
}

export function portLabelBox(port: PlacedPort, scale: number): Box {
  const width = textWidth(port.label, GLYPH.portFont)
  return anchoredBox(
    { x: port.x2, y: port.y2 },
    portLabelPlacement(port),
    width,
    GLYPH.portFont * 1.25,
    scale,
  )
}

/**
 * Bryter et navn over høyst `maxLines` linjer og finner skriftstørrelsen (verdensenheter)
 * som får det til å fylle en boks. Brukes for navnene i de reserverte områdene.
 */
export function fitText(
  text: string,
  width: number,
  height: number,
  maxLines = 3,
  maxFont = 66,
): { lines: string[]; fontSize: number } {
  const words = text.split(/\s+/).filter((w) => w.length > 0)
  let best = { lines: [text], fontSize: 0 }
  for (let count = 1; count <= Math.min(maxLines, Math.max(words.length, 1)); count++) {
    // Fordel ordene så linjene blir omtrent like lange.
    const target = text.length / count
    const lines: string[] = []
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (current && candidate.length > target && lines.length < count - 1) {
        lines.push(current)
        current = word
      } else {
        current = candidate
      }
    }
    if (current) lines.push(current)
    const longest = Math.max(...lines.map((l) => [...l].length), 1)
    const fontSize = Math.min(
      (width * 0.86) / (longest * 0.58),
      (height * 0.8) / (lines.length * 1.2),
      maxFont,
    )
    if (fontSize > best.fontSize) best = { lines, fontSize }
  }
  return best
}
