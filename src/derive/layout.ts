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
import { cellArtFor, GLYPH_THICKNESS, projectOn } from '../cell/build'
import { PROTEIN_GLYPHS } from '../cell/proteins'
import {
  activePathways,
  type Graph,
  parseNodeKey,
  pathwaySteps,
  type ResolvedStep,
} from '../model/graph'
import { BADGE, TIMES_PILL } from './arrows'
import type {
  CellLayout,
  Compass,
  CompartmentShape,
  Direction,
  EdgeLayout,
  EdgeProtein,
  NodeLayout,
  Participant,
  PathwayLayout,
  ProteinGlyph,
  Reaction,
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
  /** Finjustering av navnet fra standardplassen på den siden, i etikettenheter. */
  labelOffset: readonly [number, number]
  /**
   * Forkortelsen står ved stasjonen i stedet for navnet (`short` i layouten). `mid` = bare
   * i nivået «vei».
   */
  short: boolean | 'mid'
  hub: boolean
  /** Siden strukturformelen står på (innerste zoomnivå). Samme som `label` når layouten ikke sier noe. */
  structureSide: Compass
  /** Forskyvning av strukturformelen fra standardplassen, i verdensenheter. */
  structureOffset: readonly [number, number]
  /**
   * Tegningen er plassert etter ett atom: atomet `id` står `dx`, `dy` verdensenheter fra
   * stasjonen. Da gjelder ikke `structureOffset`, og siden bestemmer bare navnets stilling.
   */
  structureAtom?: { id: string; dx: number; dy: number }
  /** Stasjonen tegnes som en figur (`glyph` i layouten), ikke som en ring. */
  glyph?: 'granule'
}

export interface PlacedGhost extends PlacedNode {
  /** Løpenummer, siden samme node kan ha flere kopier. */
  index: number
  /** Strukturformelen tegnes også ved kopien (`structure` på kopien i layouten). */
  withStructure: boolean
  /** Bare disse trinnene bruker kopien (`steps` i layouten). Utelatt = alle. */
  steps?: readonly string[]
}

/**
 * Et trinn som tegnes som et vedheng til kofaktorbuen på et annet trinn (`pendantOf` i
 * layouten): pyrofosfatase under «PPᵢ» ved UDP-glukose-pyrofosforylase. Det har ingen
 * egne stasjoner og ingen egen bane. Kartet tegner det ved buen til trinnet det henger på.
 */
export interface PlacedPendant {
  reaction: string
  /** Veien trinnet er tegnet for, og trinnummeret der. */
  pathway: string
  number: number
  /** Trinnet det henger på (reaksjons-id). */
  host: string
}

/**
 * En signalkaskade (`cascade` i layouten): leddene der de står, og punktene på sporene der
 * pilene inn til enzymene ender. Hva som er ledd og hvilke piler som finnes, kommer fra
 * innholdet (src/derive/cascade.ts). Alt i verdenskoordinater.
 */
export interface PlacedCascade {
  /** Veien som har kaskaden i layouten sin. */
  owner: string
  /** Trinnene kaskaden ender i (reaksjons-id-er). */
  steps: string[]
  /** Midten på hvert ledd (metabolitt-id → punkt). */
  nodes: ReadonlyMap<string, Point>
  /**
   * Der pilene inn til hvert trinn ender: punktet på sporet, med sporets retning. Nøkkelen
   * er reaksjons-id-en, eller «ledd>reaksjon» for en pil med eget punkt.
   */
  targets: ReadonlyMap<string, Anchor>
  /** Knekkpunkter på pilen fra et ledd til et trinn, med nøkkelen «ledd>reaksjon». */
  via: ReadonlyMap<string, Point[]>
}

/** Nøkkelen en stiplet kopi tegnes under: eier og løpenummer skiller kopiene av samme node. */
export function ghostViewKey(ghost: Pick<PlacedGhost, 'owner' | 'index' | 'key'>): string {
  return `ghost:${ghost.owner}:${ghost.index}:${ghost.key}`
}

export interface PlacedBranch {
  /** Noden grenen går til (produkt) eller kommer fra (substrat). */
  node: string
  role: 'substrate' | 'product'
  /**
   * Hele grenen som SVG-path: en produktgren følger først hovedsporet fra substratstasjonen
   * og svinger så ut til noden. En substratgren svinger inn på hovedsporet og følger det
   * til produktstasjonen.
   */
  d: string
  /** Punktet ved noden, med reiseretning. */
  at: Anchor
  /** Lengden på `d` i verdensenheter. */
  length: number
  /** Hvor mye av `d` som er felles med hovedsporet (verdensenheter). */
  shared: number
}

/** Noe som fraktes tvers gjennom et membranprotein: en rett pil fra `tail` til `head`. */
export interface PlacedFlow {
  metabolite: string
  /** Antall ved halen (det som tas opp) og ved hodet (det som slippes). Null = ikke oppgitt. */
  nIn: number | null
  nOut: number | null
  /** Kompartmentene pilen går fra og til. */
  from: string
  to: string
  tail: Point
  head: Point
  /** Reiseretningen i grader. */
  angle: number
}

/** Et enzym som sitter i en membran, plassert på den tegnede membranen. */
export interface PlacedProtein {
  glyph: ProteinGlyph
  /** Punktet på membranens senterlinje. */
  x: number
  y: number
  /** Enhetsvektor ut av formen membranen omslutter (for indre mitokondriemembran: mot intermembranrommet). */
  out: Point
  /** Membranen (kompartment-id). */
  membrane: string
  /** SVG-transform til tegnets lokale ramme (src/cell/proteins.ts). */
  transform: string
  /** Skalaen i den lokale rammen: membranens tykkelse delt på tykkelsen formene er tegnet for. */
  scale: number
  /** Merket inne i tegnet, der det står (verdenskoordinater) og skriftstørrelsen. */
  mark: { text: string; x: number; y: number; size: number } | null
  /** Usant = trinnummeret tegnes ikke, og tegnet selv er det man velger. */
  badge: boolean
  /** Omsluttende boks rundt tegnet, i verdenskoordinater. */
  box: Box
  /** Boksene tegnet faktisk fyller (en L-form fyller ikke hele `box`), i verdenskoordinater. */
  parts: Box[]
  /** Det som fraktes tvers gjennom (protonpumping, antiport, symport). */
  flows: PlacedFlow[]
  /** Der enzymnavnet er forankret (verdenskoordinater), og retningen blokken brer seg. */
  labelAt: Point
  labelNormal: Point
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
  /** Lengden på hovedsporet i verdensenheter. */
  length: number
  /** Ved substratnoden og produktnoden, med reiseretning. */
  start: Anchor
  end: Anchor
  /**
   * Der trinnummeret står (enzymeAt langs sporet). Enzymnavn og kofaktorbue henger her.
   * På et trinn med grener står det på den felles delen av sporet, like før delingen.
   */
  mid: Anchor
  /** Der «×n»-merket står når `showTimes` er sann: et stykke inn på sporet, før trinnummeret. */
  timesAt: Anchor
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
  /**
   * Satt når enzymet sitter i en membran og tegnes der (`protein` i layouten). `mid` er da
   * punktet på sporet nærmest tegnet.
   */
  protein?: PlacedProtein
  /**
   * Der kofaktorbuen står når den er flyttet bort fra trinnummeret (`arcAt` i layouten),
   * med normalen mot enzymnavnets side der.
   */
  arcAt?: Anchor
  arcNormal?: Point
  /** Ekstra hovedstoffer: grener ut fra substratstasjonen (produkt) eller inn til produktstasjonen (substrat). */
  branches: PlacedBranch[]
  /**
   * Stasjonene kanten berører (nodenøkler). En stiplet kopi (ghost) i en ende er ikke med:
   * nøkkelen dens er nøkkelen til stasjonen den er en kopi av, som står et annet sted.
   */
  nodes: string[]
  /**
   * De stiplede kopiene kanten berører, som tegnenøkler (ghostViewKey). En omgåelse i
   * glukoneogenesen går mellom to kopier, og uthevingen i strukturformlene gjelder dem.
   */
  ghostEnds: string[]
  /**
   * Usant når pilhodene til trinnet ikke telles med når kartet avgjør om en stasjon er
   * trang (`crowd: false` i layouten).
   */
  crowds: boolean
  /** Sant når hodet tilbake tegnes lite og blekt (`returnHead: faint` i layouten). */
  faintReturn: boolean
  /** Usant når trinnummeret blir på sporet i nivået «vei» (`badgeAside: false` i layouten). */
  badgeAside: boolean
  /** Sant når karbonregnskapet står under enzymnavnet (`carbons` i layouten). */
  carbons: boolean
  /** Omsluttende boks rundt nodene og kopiene kanten berører. */
  box: Box
  /**
   * Omsluttende boks rundt alt kanten tegner: sporet med knekkpunktene, grenene og tegnet
   * i membranen med pilene gjennom det. Brukes når kartet tilpasses vinduet, så en sløyfe
   * som går utenom stasjonene (frikopling), ikke havner utenfor.
   */
  extent: Box
}

/**
 * Et trinn veien deler med en annen vei (`shared`), tegnet som en stiplet strek mellom
 * veiens egne kopier (ghosts) av substrat og produkt. Selve trinnet er tegnet i den
 * andre veien, og streken her viser bare at kopiene henger sammen der.
 */
export interface PlacedLink {
  reaction: string
  /** Veien som har kopiene. */
  owner: string
  /** Trinnummeret i den veien. */
  number: number
  x1: number
  y1: number
  x2: number
  y2: number
  /** Usant for en ekstra strek fra et annet substrat i samme trinn: trinnummeret står bare én gang. */
  badge: boolean
}

/**
 * En prikket ledestrek fra et sted i en vei til stasjonen der et produkt av veien står
 * (`leads` i layouten). Ikke et trinn: den viser bare hvor stoffet går videre.
 */
export interface PlacedLead {
  /** Veien som har streken. */
  owner: string
  /**
   * Stasjonen streken fører til (nodenøkkel), og stoffet streken fører: det som står der,
   * eller det layouten sier (`carries`: FADH₂ fra β-oksidasjonen til koenzym Q).
   */
  to: string
  metabolite: string
  /** Banen fra stasjonen og bakover til starten: prikkene telles fra stasjonen. */
  d: string
  /** Der streken ender (stasjonen), med retningen den kommer inn i. */
  end: Anchor
  /** Punkter langs streken (hver 20. enhet), til kollisjonssjekk og tilpasning. */
  points: Point[]
  /** Der stoffets navn står på streken, eller null når det ikke skrives. */
  labelAt: Anchor | null
}

/**
 * Der trinnummeret står på et delt trinn: en knapp tredel inn på streken fra substratet.
 * Pilspissen står i den andre enden, ved produktet.
 */
export const LINK_BADGE_AT = 0.3

export function linkBadgePoint(link: Pick<PlacedLink, 'x1' | 'y1' | 'x2' | 'y2'>): Point {
  return pt(
    link.x1 + (link.x2 - link.x1) * LINK_BADGE_AT,
    link.y1 + (link.y2 - link.y1) * LINK_BADGE_AT,
  )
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
  /** `out` = fører ut fra noden til den andre veien, `in` = fører inn til noden. */
  dir: 'out' | 'in'
}

export interface PlacedCompartment {
  id: string
  shape: CompartmentShape
}

export interface PlacedZone {
  pathway: string
  box: Box
  /** Veien området ligger inne i (delområde), eller undefined. */
  within?: string
  /** Veien området hører til uten å ligge inne i området til den, eller undefined. */
  partOf?: string
}

export interface MapLayout {
  size: [number, number]
  /** Øvre venstre hjørne av verden. */
  origin: [number, number]
  grid: number
  nodes: ReadonlyMap<string, PlacedNode>
  ghosts: PlacedGhost[]
  edges: PlacedEdge[]
  /** Delte trinn tegnet som stiplede streker mellom kopier (se PlacedLink). */
  links: PlacedLink[]
  /** Ledestreker til stasjonen der et produkt går videre (se PlacedLead). */
  leads: PlacedLead[]
  ports: PlacedPort[]
  compartments: PlacedCompartment[]
  zones: PlacedZone[]
  /** Celletegningen (layout/cell.yaml). null = kompartmentene tegnes som rektangler. */
  cell: CellLayout | null
  /** Omsluttende boks rundt alle stasjonene, eller null når ingenting er plassert. */
  box: Box | null
  /** Reaksjoner i aktive veier som ikke kunne tegnes fordi et hovedstoff mangler node. */
  skipped: string[]
  /** Signalkaskadene (se PlacedCascade). */
  cascades: PlacedCascade[]
  /** Trinn som henger på kofaktorbuen til et annet trinn (se PlacedPendant). */
  pendants: PlacedPendant[]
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
  badgeRadius: BADGE.radius,
  /** Plassen romben på det hastighetsbegrensende trinnet tar, med ringen utenfor. */
  rateRadius: BADGE.rateRing,
  /** Avstand fra sporet til enzymnavnet, og det samme ved en rombe. */
  enzymeGap: 20,
  enzymeGapRate: 26,
  enzymeFont: 12.5,
  enzymeSubFont: 11,
  enzymeLine: 15,
  enzymeSubLine: 13.5,
  /**
   * Kofaktorbuen: luft mellom trinnummeret og buen, hvor langt langs sporet den strekker
   * seg til hver side (lenger på vannrette kanter), og hvor langt ut fra buens innerste
   * punkt endene står.
   */
  arcGap: 2.6,
  arcHalf: 29,
  arcHalfWide: 34,
  arcOut: 28,
  cofactorFont: 11.5,
  chipHeight: 19,
  chipFont: 11,
  /** Der teksten i et reguleringsmerke starter, etter skiven med tegnet. */
  chipTextX: 21,
  chipGap: 4,
  /** Største bredde på en rad med reguleringsmerker. */
  chipRowWidth: 240,
  portFont: 11,
  /** Den stiplede rammen rundt teksten på en stubb. */
  portPillHeight: 18,
  portPillPad: 9,
  /** Der pilspissen står på en stubb som fører inn til stasjonen: luft utenfor stasjonsringen. */
  portHeadGap: 5,
  /** Bredden på en blank etikett når navnene er skjult. */
  hiddenWidth: 104,
  /**
   * Det samme for en stasjon der forkortelsen står i stedet for navnet (`short` i
   * layouten). Slike stasjoner står trangt (QH₂ mellom kompleks I og III), og en blank
   * etikett i full bredde ville ligget over sporet og tegnet ved siden av.
   */
  hiddenShortWidth: 60,
  hiddenHeight: 18,
} as const

/**
 * En stasjon som tegnes som et glykogenkorn (`glyph: granule`). Kornet er en figur i
 * VERDENSENHETER, som strukturformlene: den vokser med kartet, så kjedene kommer frem når
 * man zoomer inn. Pilene stopper ved kanten av den, og navnet står utenfor.
 */
export const GRANULE = { radius: 34 } as const

/**
 * Radien på stasjonsmerket, i etikettenheter: vanlig ring eller knutepunkt. Et korn har
 * ingen radius i etikettenheter: hele radien er i verdensenheter (nodeLift).
 */
export function nodeRadius(node: Pick<PlacedNode, 'hub'> & { glyph?: 'granule' }): number {
  if (node.glyph === 'granule') return 0
  return node.hub ? GLYPH.hubRadius : GLYPH.stationRadius
}

/** Radien på en stasjon som er en figur i verdensenheter (et korn), ellers 0. */
export function nodeLift(node: { glyph?: 'granule' }): number {
  return node.glyph === 'granule' ? GRANULE.radius : 0
}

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

function segmentsLength(segments: readonly Segment[]): number {
  return segments.reduce((sum, s) => sum + segmentLength(s), 0)
}

/** Parameteren t der segmentet er `distance` langt, målt fra starten av segmentet. */
function segmentParameter(s: Segment, distance: number, length: number): number {
  if (length <= 0) return 0
  if (distance <= 0) return 0
  if (distance >= length) return 1
  if (s.kind === 'L') return distance / length
  // Finn t for buelengden ved å gå langs de samme prøvepunktene som segmentLength().
  let walked = 0
  let prev = s.p0
  for (let k = 1; k <= SAMPLES; k++) {
    const p = segmentPoint(s, k / SAMPLES)
    const step = Math.hypot(p.x - prev.x, p.y - prev.y)
    if (walked + step >= distance) {
      return (k - 1 + (step > 0 ? (distance - walked) / step : 0)) / SAMPLES
    }
    walked += step
    prev = p
  }
  return 1
}

/** Segmentet og parameteren som ligger `distance` verdensenheter fra starten av banen. */
function locate(segments: readonly Segment[], distance: number): { index: number; t: number } {
  let remaining = Math.max(distance, 0)
  for (let i = 0; i < segments.length; i++) {
    const length = segmentLength(segments[i])
    if (remaining <= length || i === segments.length - 1) {
      return { index: i, t: segmentParameter(segments[i], remaining, length) }
    }
    remaining -= length
  }
  return { index: 0, t: 0 }
}

/** Punktet `distance` verdensenheter fra starten av banen, med retning. Ikke avrundet. */
function pointAtDistance(segments: readonly Segment[], distance: number): Anchor {
  if (segments.length === 0) return { x: 0, y: 0, angle: 0 }
  const { index, t } = locate(segments, distance)
  const p = segmentPoint(segments[index], t)
  const tangent = segmentTangent(segments[index], t)
  return { x: p.x, y: p.y, angle: Math.atan2(tangent.y, tangent.x) / DEG }
}

/** Punktet en andel `fraction` (0–1) langs banen, målt i lengde, med retning. */
function pointAlong(segments: readonly Segment[], fraction: number): Anchor {
  const at = pointAtDistance(
    segments,
    Math.min(Math.max(fraction, 0), 1) * segmentsLength(segments),
  )
  return { ...pt(at.x, at.y), angle: round(at.angle) }
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/** Delen av ett segment mellom parameterne t0 og t1 (de Casteljau for kurver). */
function segmentPart(s: Segment, t0: number, t1: number): Segment {
  if (s.kind === 'L') return { kind: 'L', p0: lerp(s.p0, s.p1, t0), p1: lerp(s.p0, s.p1, t1) }
  // Først delen fram til t1, så delen av den fra t0.
  const head = (c: Extract<Segment, { kind: 'C' }>, t: number) => {
    const a = lerp(c.p0, c.c1, t)
    const b = lerp(c.c1, c.c2, t)
    const e = lerp(c.c2, c.p1, t)
    const ab = lerp(a, b, t)
    const be = lerp(b, e, t)
    return { kind: 'C' as const, p0: c.p0, c1: a, c2: ab, p1: lerp(ab, be, t) }
  }
  const tail = (c: Extract<Segment, { kind: 'C' }>, t: number) => {
    const a = lerp(c.p0, c.c1, t)
    const b = lerp(c.c1, c.c2, t)
    const e = lerp(c.c2, c.p1, t)
    const ab = lerp(a, b, t)
    const be = lerp(b, e, t)
    return { kind: 'C' as const, p0: lerp(ab, be, t), c1: be, c2: e, p1: c.p1 }
  }
  const upTo = t1 < 1 ? head(s, t1) : s
  return t0 > 0 && t1 > 0 ? tail(upTo, t0 / t1) : upTo
}

/** Delen av banen mellom to avstander fra starten (verdensenheter). */
function sliceSegments(segments: readonly Segment[], from: number, to: number): Segment[] {
  const out: Segment[] = []
  let offset = 0
  for (const s of segments) {
    const length = segmentLength(s)
    const a = Math.max(from - offset, 0)
    const b = Math.min(to - offset, length)
    if (b > a && length > 0) {
      out.push(segmentPart(s, segmentParameter(s, a, length), segmentParameter(s, b, length)))
    }
    offset += length
  }
  return out
}

function reverseSegment(s: Segment): Segment {
  return s.kind === 'L'
    ? { kind: 'L', p0: s.p1, p1: s.p0 }
    : { kind: 'C', p0: s.p1, c1: s.c2, c2: s.c1, p1: s.p0 }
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

/** Punkter langs banen med omtrent `step` enheters avstand, endene medregnet. */
function samplePoints(segments: readonly Segment[], step = 20): Point[] {
  const total = segmentsLength(segments)
  const count = Math.max(1, Math.ceil(total / step))
  const points: Point[] = []
  for (let i = 0; i <= count; i++) {
    const at = pointAtDistance(segments, (total * i) / count)
    points.push(pt(at.x, at.y))
  }
  return points
}

/** Så skrått må noden ligge (vinkel fra aksen) før en gren kommer inn på skrå, og hvor skrått den da kan komme. */
const SETTLE_FROM = 40 * DEG
const SETTLE_MAX = 35 * DEG

/**
 * Myk S-kurve fra a til b som forlater og ankommer langs enhetsvektoren `axis`.
 *
 * Med `settle: true` er b en stasjon en gren ender i. Ligger b mye lenger til siden enn
 * framover, ville en ren S-kurve blitt en flat hylle med en krapp sving helt til slutt.
 * Da kommer kurven i stedet inn på skrå, med en lang arm, slik at den retter seg ut før
 * stasjonen og pilhodet der får noe rett å sitte på.
 */
function link(a: Point, b: Point, axis: Point, settle = false): Segment {
  const along = (b.x - a.x) * axis.x + (b.y - a.y) * axis.y
  if (along < 1) return { kind: 'L', p0: a, p1: b }
  const reach = along / 2
  // Positiv når b ligger til høyre for aksen (med y nedover).
  const across = (b.y - a.y) * axis.x - (b.x - a.x) * axis.y
  const slant = settle
    ? Math.min(Math.max(Math.atan2(Math.abs(across), along) - SETTLE_FROM, 0), SETTLE_MAX)
    : 0
  const turn = slant * Math.sign(across)
  const arriveAxis = {
    x: axis.x * Math.cos(turn) - axis.y * Math.sin(turn),
    y: axis.x * Math.sin(turn) + axis.y * Math.cos(turn),
  }
  const arrive = slant > 0 ? Math.max(reach, 0.38 * Math.hypot(along, across)) : reach
  // På skrå inn: da kan kurven også gå lenger rett fram før den svinger, så kneet blir rundt.
  const leave = slant > 0 ? reach * (1 + 0.5 * (slant / SETTLE_MAX)) : reach
  return {
    kind: 'C',
    p0: a,
    c1: { x: a.x + axis.x * leave, y: a.y + axis.y * leave },
    c2: { x: b.x - arriveAxis.x * arrive, y: b.y - arriveAxis.y * arrive },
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
    const r = Math.min(edge.corner ?? VIA_RADIUS, before / 2, after / 2)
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

/* ---------- baner som tekst ---------- */

/**
 * Leser en path med M, L og C (det pathData() skriver) tilbake til segmenter. Brukes av
 * funksjonene under, som regner på ferdig plasserte baner.
 */
function parsePath(d: string): Segment[] {
  const tokens = d.trim().split(/\s+/)
  const segments: Segment[] = []
  let at: Point = { x: 0, y: 0 }
  let i = 0
  const point = (): Point => ({ x: Number(tokens[i++]), y: Number(tokens[i++]) })
  while (i < tokens.length) {
    const command = tokens[i++]
    if (command === 'M') {
      at = point()
    } else if (command === 'L') {
      const p1 = point()
      segments.push({ kind: 'L', p0: at, p1 })
      at = p1
    } else if (command === 'C') {
      const c1 = point()
      const c2 = point()
      const p1 = point()
      segments.push({ kind: 'C', p0: at, c1, c2, p1 })
      at = p1
    } else {
      throw new Error(`ukjent kommando «${command}» i path`)
    }
  }
  return segments
}

/** Lengden på en plassert bane, i verdensenheter. */
export function pathLength(d: string): number {
  return segmentsLength(parsePath(d))
}

/** Punktet `distance` verdensenheter fra starten av en plassert bane, med reiseretning. */
export function pathAnchor(d: string, distance: number): Anchor {
  return pointAtDistance(parsePath(d), distance)
}

/**
 * En bane som kan gås langs mange ganger (markøren i «Følg et molekyl»): banen leses én
 * gang, og `at` gir punktet `distance` verdensenheter fra starten. Uten nettleser og uten
 * getPointAtLength. En bane med flere delbaner (flere M) hopper mellom dem.
 */
export function pathWalker(d: string): { length: number; at: (distance: number) => Anchor } {
  const segments = d.trim() === '' ? [] : parsePath(d)
  const length = segmentsLength(segments)
  return {
    length,
    at: (distance) => pointAtDistance(segments, Math.min(Math.max(distance, 0), length)),
  }
}

/** Den samme banen gått baklengs (en ledestrek er lagret fra stasjonen og bakover). */
export function reversePath(d: string): string {
  const segments = d.trim() === '' ? [] : parsePath(d)
  if (segments.length === 0) return ''
  const reversed: Segment[] = segments
    .slice()
    .reverse()
    .map((s) =>
      s.kind === 'L'
        ? { kind: 'L', p0: s.p1, p1: s.p0 }
        : { kind: 'C', p0: s.p1, c1: s.c2, c2: s.c1, p1: s.p0 },
    )
  return pathData(reversed)
}

/**
 * Retningen et pilhode i enden av en bane skal peke (grader, reiseretning inn mot
 * stasjonen i den enden): langs korden fra punktet `reach` verdensenheter inne på banen
 * til endepunktet. På en rett bane er det banens egen retning. På en buet bane følger
 * hodet dermed den delen av buen det dekker, i stedet for tangenten i selve stasjonen.
 */
export function chordAngle(d: string, end: 'start' | 'end', reach: number): number {
  const segments = parsePath(d)
  if (segments.length === 0) return 0
  const total = segmentsLength(segments)
  const back = Math.min(Math.max(reach, 0), total)
  const station = end === 'end' ? segments[segments.length - 1].p1 : segments[0].p0
  const inside = pointAtDistance(segments, end === 'end' ? total - back : back)
  const dx = station.x - inside.x
  const dy = station.y - inside.y
  if (Math.hypot(dx, dy) < 1e-6) {
    // Ingen korde å sikte langs: bruk banens retning i enden.
    const at = pointAtDistance(segments, end === 'end' ? total : 0)
    return round(end === 'end' ? at.angle : at.angle + 180)
  }
  return angleOf(dx, dy)
}

/** Sant når banen er én rett strek: da peker hodene likt på alle trinn. */
export function isStraight(d: string): boolean {
  const segments = parsePath(d)
  return segments.length === 1 && segments[0].kind === 'L'
}

/** Prøvepunkter per kurve når en bane gjøres om til en parallell linje. */
const LANE_SAMPLES = 24

/**
 * En linje parallelt med banen, `offset` verdensenheter til høyre for reiseretningen
 * (negativt = til venstre), mellom avstandene `from` og `to` fra starten. Brukes til
 * perlene som vandrer på et valgt trinn: på midtlinjen (offset 0), eller på hvert av de
 * to sporene i et dobbeltspor. Tom streng når det ikke er noe igjen å tegne.
 */
export function lanePath(d: string, from: number, to: number, offset = 0): string {
  if (!(to > from)) return ''
  const points: string[] = []
  const push = (s: Segment, t: number) => {
    const p = segmentPoint(s, t)
    const tangent = segmentTangent(s, t)
    const size = Math.hypot(tangent.x, tangent.y) || 1
    const x = Math.round((p.x - (tangent.y / size) * offset) * 100) / 100
    const y = Math.round((p.y + (tangent.x / size) * offset) * 100) / 100
    const text = `${x} ${y}`
    if (points[points.length - 1] !== text) points.push(text)
  }
  let walked = 0
  for (const s of parsePath(d)) {
    const length = segmentLength(s)
    const a = Math.max(from - walked, 0)
    const b = Math.min(to - walked, length)
    if (b > a && length > 0) {
      const t0 = segmentParameter(s, a, length)
      const t1 = segmentParameter(s, b, length)
      const steps = s.kind === 'L' ? 1 : LANE_SAMPLES
      for (let k = 0; k <= steps; k++) push(s, t0 + ((t1 - t0) * k) / steps)
    }
    walked += length
  }
  return points.length > 1 ? `M ${points.join(' L ')}` : ''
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

const NO_OFFSET: readonly [number, number] = [0, 0]

function labelOffsetOf(
  node: Pick<NodeLayout, 'labelOffset'> | undefined,
): readonly [number, number] {
  const offset = node?.labelOffset
  return offset ? [offset[0], offset[1]] : NO_OFFSET
}

/**
 * Hvor strukturformelen står når layouten ikke sier noe: på samme side som navnet. Den
 * siden er valgt for hånd fordi den er fri, og navnet flytter seg opp over tegningen.
 */
function structureDefaults(
  node: { label?: Compass; structure?: NodeLayout['structure'] } | undefined,
): Pick<PlacedNode, 'structureSide' | 'structureOffset' | 'structureAtom'> {
  const offset = node?.structure?.offset
  const atom = node?.structure?.atom
  const atomAt = node?.structure?.atomAt
  return {
    structureSide: node?.structure?.side ?? node?.label ?? 'E',
    structureOffset: offset ? [offset[0], offset[1]] : [0, 0],
    ...(atom !== undefined && atomAt
      ? { structureAtom: { id: atom, dx: atomAt[0], dy: atomAt[1] } }
      : {}),
  }
}

/* ---------- enzymer i en membran ---------- */

interface MembraneLookup {
  art: NonNullable<ReturnType<typeof cellArtFor>>['art']
  cell: CellLayout | null
}

/** Det et sidestoff som krysser membranen i et trinn, gjør: fra rom til rom, med antall. */
export interface Crossing {
  metabolite: string
  nIn: number | null
  nOut: number | null
  from: string
  to: string
}

/**
 * Det som fraktes tvers gjennom membranen i et trinn uten å være hovedstoff: et sidestoff
 * (`role: co`) som brukes i ett kompartment og dannes i et annet (H⁺ i en protonpumpe, ADP
 * i ADP/ATP-translokasen), og det reaksjonen sier driver den (`drivenBy`, uten antall).
 * `substrates` og `products` er sidestoffene i den retningen veien kjører trinnet.
 */
export function crossings(
  reaction: Pick<Reaction, 'drivenBy'>,
  substrates: readonly Participant[],
  products: readonly Participant[],
): Crossing[] {
  const out: Crossing[] = []
  for (const used of substrates) {
    if (used.at === undefined) continue
    const made = products.find((p) => p.m === used.m && p.at !== undefined && p.at !== used.at)
    if (!made?.at || out.some((c) => c.metabolite === used.m)) continue
    out.push({ metabolite: used.m, nIn: used.n, nOut: made.n, from: used.at, to: made.at })
  }
  for (const flow of reaction.drivenBy) {
    out.push({ metabolite: flow.m, nIn: null, nOut: null, from: flow.from, to: flow.to })
  }
  return out
}

/**
 * Så rett må sporet gå gjennom membranen ved et protein (cosinus til vinkelen mellom
 * sporet og membranens normal) for at tegnet skal legges etter sporet: innenfor ca. 37°.
 */
const CROSSING_COS = 0.8

/** Hvor langs banen (andel av lengden) punktet nærmest `p` ligger. */
function nearestFraction(segments: readonly Segment[], p: Point): number {
  const total = segmentsLength(segments)
  if (total <= 0) return 0.5
  const steps = 240
  let best = 0.5
  let distance = Infinity
  for (let i = 0; i <= steps; i++) {
    const at = pointAtDistance(segments, (total * i) / steps)
    const d = Math.hypot(at.x - p.x, at.y - p.y)
    if (d < distance - 1e-9) {
      distance = d
      best = i / steps
    }
  }
  return best
}

/**
 * Plasserer tegnet for et enzym som sitter i en membran: på nærmeste punkt på den tegnede
 * membranen (reaksjonens `compartment`), med rammen lagt langs membranen. Det som fraktes
 * tvers gjennom (se crossings), får hver sin bane i tegnet.
 */
function placeProtein(
  graph: Graph,
  membranes: MembraneLookup,
  reaction: Reaction,
  step: ResolvedStep,
  spec: EdgeProtein,
  origin: Point,
  segments: readonly Segment[],
): PlacedProtein {
  const at = { x: origin.x + spec.at[0], y: origin.y + spec.at[1] }
  const group = membranes.cell?.compartments[reaction.compartment]
  const hit = membranes.art && group ? projectOn(membranes.art, group, [at.x, at.y]) : null
  const p = hit ? { x: hit.p[0], y: hit.p[1] } : at
  let out = hit ? { x: hit.n[0], y: hit.n[1] } : { x: 0, y: -1 }
  // Går sporet tvers gjennom membranen ved tegnet (en transportør), legges rammen etter
  // sporet i stedet for etter membranen. Der membranen står litt på skrå, ville tegnet og
  // pilene gjennom det ellers stått skjevt i forhold til linjen de hører til.
  const total = segmentsLength(segments)
  if (total > 0) {
    const crossing = pointAtDistance(segments, total * nearestFraction(segments, p))
    const dir = { x: Math.cos(crossing.angle * DEG), y: Math.sin(crossing.angle * DEG) }
    const along = dir.x * out.x + dir.y * out.y
    if (Math.abs(along) > CROSSING_COS)
      out = { x: dir.x * Math.sign(along), y: dir.y * Math.sign(along) }
  }
  const scale = (membranes.cell?.membrane.thickness ?? GLYPH_THICKNESS) / GLYPH_THICKNESS
  const def = PROTEIN_GLYPHS[spec.glyph]
  // Lokal x ligger langs membranen, lokal y peker ut (samme ramme som i src/cell/build.ts).
  // Speilvendt (`flip`) peker lokal x motsatt vei.
  const along = spec.flip ? { x: out.y, y: -out.x } : { x: -out.y, y: out.x }
  const world = (lx: number, ly: number): Point => ({
    x: p.x + (along.x * lx + out.x * ly) * scale,
    y: p.y + (along.y * lx + out.y * ly) * scale,
  })
  const a = (v: number) => (v * scale).toFixed(4)
  const transform = `matrix(${a(along.x)} ${a(along.y)} ${a(out.x)} ${a(out.y)} ${round(p.x)} ${round(p.y)})`
  const worldBox = ([x1, y1, x2, y2]: readonly [number, number, number, number]): Box =>
    boxOfPoints([world(x1, y1), world(x2, y1), world(x2, y2), world(x1, y2)])
  const box = worldBox(def.box)

  // Siden av membranen et kompartment ligger på: innsiden er det membranen omslutter.
  const inside = graph.compartments.get(reaction.compartment)?.separates?.[1]
  const sideOf = (compartment: string) => (compartment === inside ? -1 : 1)
  const flows: PlacedFlow[] = []
  crossings(reaction, step.coSubstrates, step.coProducts).forEach((crossing, i) => {
    const from = sideOf(crossing.from)
    const to = sideOf(crossing.to)
    if (from === to) return
    const lane = def.lanes[Math.min(i, def.lanes.length - 1)] ?? { x: 0, inside: 60, outside: 60 }
    // Flere enn tegnet har baner til: de neste står ved siden av den siste.
    const x = lane.x + Math.max(0, i - (def.lanes.length - 1)) * 24
    const reach = (side: number) => (side > 0 ? lane.outside : -lane.inside)
    const tail = world(x, reach(from))
    const head = world(x, reach(to))
    flows.push({
      ...crossing,
      tail: pt(tail.x, tail.y),
      head: pt(head.x, head.y),
      angle: angleOf(head.x - tail.x, head.y - tail.y),
    })
  })

  const side: Record<EdgeProtein['label'], { at: Point; normal: Point }> = {
    N: { at: { x: box.x + box.w / 2, y: box.y }, normal: { x: 0, y: -1 } },
    S: { at: { x: box.x + box.w / 2, y: box.y + box.h }, normal: { x: 0, y: 1 } },
    E: { at: { x: box.x + box.w, y: box.y + box.h / 2 }, normal: { x: 1, y: 0 } },
    W: { at: { x: box.x, y: box.y + box.h / 2 }, normal: { x: -1, y: 0 } },
  }
  const label = side[spec.label]
  const [dx, dy] = spec.labelOffset ?? [0, 0]
  const markAt = world(def.mark.x, def.mark.y)
  return {
    glyph: spec.glyph,
    ...pt(p.x, p.y),
    out: pt(out.x, out.y),
    membrane: reaction.compartment,
    transform,
    scale,
    mark: spec.mark
      ? { text: spec.mark, ...pt(markAt.x, markAt.y), size: round(def.mark.size * scale) }
      : null,
    badge: spec.badge,
    box,
    parts: def.parts.map(worldBox),
    flows,
    labelAt: pt(label.at.x + dx, label.at.y + dy),
    labelNormal: label.normal,
  }
}

/* ---------- hovedfunksjonen ---------- */

const DEFAULT_EDGE: EdgeLayout = {
  route: 'straight',
  via: [],
  enzymeAt: 0.5,
  side: 'right',
  forkAt: 135,
  crowd: true,
  returnHead: 'normal',
  toCopy: false,
  fromCopy: false,
  badgeAside: true,
  carbons: false,
}

/**
 * Der trinnummeret står på et trinn med grener: så langt før delingen (verdensenheter).
 * Nær nok til at merket og delingen leses som ett, langt nok til at man ser linjen dele seg.
 * Layouten kan sette en annen avstand for ett trinn (`forkBadge`).
 */
const FORK_BADGE = 30
/** Minste rette stykke mellom delingen og stasjonen i den andre enden. */
const FORK_REST = 60
/** Hvor langt inn på det første dobbeltsporet «×n»-merket står (andel av lengden). */
const TIMES_AT = 0.22
/** Så langt etter merket (andel av lengden) må et membranprotein stå for at merket står foran det. */
const TIMES_CLEAR = 0.15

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
                    labelOffset: layout.nodes[key]?.labelOffset,
                    short: layout.nodes[key]?.short,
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
        labelOffset: labelOffsetOf(layout.nodes[key]),
        short: layout.nodes[key]?.short ?? false,
        hub: isHub(graph, id),
        ...structureDefaults(layout.nodes[key]),
        ...(layout.nodes[key]?.glyph ? { glyph: layout.nodes[key]?.glyph } : {}),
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
        labelOffset: labelOffsetOf(ghost),
        short: ghost.short ?? false,
        hub: isHub(graph, id),
        ...structureDefaults({ label: ghost.label, structure: ghost.structure }),
        index,
        withStructure: ghost.structure !== undefined,
        ...(ghost.steps ? { steps: [...ghost.steps] } : {}),
      })
    })
  }

  // Stubber trenger alle nodene, også dem en annen layout plasserer.
  for (const layout of layouts) {
    const [ox, oy] = layout.origin
    for (const port of layout.ports) {
      // En stubb fra en av veiens egne kopier går fra kopien. Har veien flere kopier av
      // stoffet (fruktose-6-fosfat i pentosefosfatveien), er det den layouten peker på
      // (`copy`), ellers den nærmeste enden av stubben.
      const end = { x: ox + port.at[0], y: oy + port.at[1] }
      const copies = ghosts.filter((g) => g.owner === layout.pathway && g.key === port.from)
      const nearest = [...copies].sort(
        (a, b) => Math.hypot(a.x - end.x, a.y - end.y) - Math.hypot(b.x - end.x, b.y - end.y),
      )
      const own = port.copy !== undefined ? copies[port.copy] : nearest[0]
      const from = own ?? nodes.get(port.from)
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
        dir: port.dir,
      })
    }
  }

  /* --- kanter --- */
  // Den tegnede membranen (celletegningen) et enzym i en membran festes til. Uten
  // celletegning står tegnet der layouten sier, med utsiden opp.
  const cell = world ? graph.layout.cell : null
  const membranes: MembraneLookup = {
    art: cell ? (cellArtFor(graph)?.art ?? null) : null,
    cell,
  }
  const edges: PlacedEdge[] = []
  const pendants: PlacedPendant[] = []
  const skipped: string[] = []
  const drawn = new Set<string>()

  /**
   * Noden et hovedstoff tegnes på i denne veien. Først noden i riktig kompartment
   * (`stoff@kompartment`), så noden uten kompartment i nøkkelen. For hver nøkkel går veiens
   * egen kopi (ghost) foran den plasserte noden.
   */
  const nodeFor = (
    pathwayId: string,
    metaboliteId: string,
    compartment: string,
    reactionId?: string,
  ): PlacedNode | undefined => {
    // Veiens egne kopier først, så kopiene til veien den låner fra (`ghostsFrom`). En kopi
    // som bare noen trinn bruker (`steps`), hoppes over for de andre.
    const lender = graph.layout.pathways.get(pathwayId)?.ghostsFrom
    const owners = lender ? [pathwayId, lender] : [pathwayId]
    const usable = (g: PlacedGhost) =>
      g.steps === undefined || (reactionId !== undefined && g.steps.includes(reactionId))
    for (const key of [`${metaboliteId}@${compartment}`, metaboliteId]) {
      for (const owner of owners) {
        const ghost = ghosts.find((g) => g.owner === owner && g.key === key && usable(g))
        if (ghost) return ghost
      }
      const node = nodes.get(key)
      if (node) return node
    }
    return undefined
  }
  const isGhost = (node: PlacedNode): node is PlacedGhost => 'index' in node
  const links: PlacedLink[] = []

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
      // Trinnet tegnes av en annen vei (`shared` i layouten): ringen tegner trinn 8 selv.
      // Har veien egne kopier av substrat og produkt, får de en stiplet strek mellom seg.
      // Det gjelder uansett hvilken av veiene som står først i innholdet. Med `sharedJoins`
      // holder det at den ene enden er en kopi: den andre er da stasjonen selv.
      if (layout.shared.includes(reaction.id)) {
        const place = (p: Participant) =>
          nodeFor(pathway.id, p.m, p.at ?? reaction.compartment, reaction.id)
        const joins = layout.sharedJoins.includes(reaction.id)
        const to = step.products[0] ? place(step.products[0]) : undefined
        let badge = true
        for (const substrate of step.substrates) {
          const from = place(substrate)
          if (!from || !to) continue
          const copies = joins ? isGhost(from) || isGhost(to) : isGhost(from) && isGhost(to)
          if (!copies) continue
          links.push({
            reaction: reaction.id,
            owner: pathway.id,
            number: step.number,
            x1: from.x,
            y1: from.y,
            x2: to.x,
            y2: to.y,
            badge,
          })
          badge = false
        }
        // Et delt trinn bærer ikke «×n»-merket: det står på veiens første egne trinn
        // som går flere ganger (transporten av malat i glukoneogenesen).
        continue
      }
      const showTimes = times !== 1 && times !== previousTimes
      previousTimes = times

      // Et vedheng til kofaktorbuen på et annet trinn har verken stasjoner eller bane. Det
      // henger på buen i hver vei som ber om det: pyrofosfatase henger både under PPᵢ fra
      // UDP-glukose-pyrofosforylase og under PPᵢ fra aktiveringen av fettsyrer.
      const host = layout.edges[reaction.id]?.pendantOf
      if (host !== undefined) {
        pendants.push({ reaction: reaction.id, pathway: pathway.id, number: step.number, host })
        drawn.add(reaction.id)
        continue
      }
      if (drawn.has(reaction.id)) continue
      const resolve = (m: string, at?: string) =>
        nodeFor(pathway.id, m, at ?? reaction.compartment, reaction.id)
      let substrates = step.substrates.map((p) => resolve(p.m, p.at))
      let products = step.products.map((p) => resolve(p.m, p.at))
      const edgeLayout = layout.edges[reaction.id] ?? DEFAULT_EDGE
      // Samme hovedstoff på begge sider (forgreningsenzymet): fra stasjonen til veiens kopi
      // (`toCopy`), eller fra kopien til stasjonen (`fromCopy`, forlengelsen i
      // fettsyresyntasen). De andre hovedstoffene i trinnet beholdes som grener.
      if (edgeLayout.toCopy || edgeLayout.fromCopy) {
        const same = step.substrates.find((p) => step.products.some((q) => q.m === p.m))
        // Veiens egen kopi, eller kopien til veien den låner fra (`ghostsFrom`).
        const lender = layout.ghostsFrom
        const copy = same
          ? [pathway.id, ...(lender ? [lender] : [])]
              .map((owner) =>
                ghosts.find(
                  (g) =>
                    g.owner === owner &&
                    g.metabolite === same.m &&
                    (g.steps === undefined || g.steps.includes(reaction.id)),
                ),
              )
              .find((g) => g !== undefined)
          : undefined
        const station = same
          ? (nodes.get(`${same.m}@${same.at ?? reaction.compartment}`) ?? nodes.get(same.m))
          : undefined
        if (same && copy && station) {
          const others = (list: readonly Participant[]) =>
            list.filter((p) => p.m !== same.m).map((p) => resolve(p.m, p.at))
          // Med fromCopy kommer det andre hovedsubstratet først: hovedsporet går fra det til
          // stasjonen, og kopien løper inn.
          substrates = edgeLayout.fromCopy
            ? [...others(step.substrates), copy]
            : [station, ...others(step.substrates)]
          products = edgeLayout.fromCopy
            ? [station, ...others(step.products)]
            : [copy, ...others(step.products)]
        }
      }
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

      // Mellom to naboer på ringen i en `cycle`-mal følger sporet sirkelen, så sant
      // layouten ikke ber om en annen rute.
      const circle =
        edgeLayout.route === 'straight' && edgeLayout.via.length === 0
          ? ringOf(from.key, to.key)
          : undefined
      const arc = circle ? ringSegments(from, to, circle) : null
      const segments = arc ?? trunkSegments(from, to, edgeLayout, origin)
      const total = segmentsLength(segments)
      const start = { ...pt(from.x, from.y), angle: pointAlong(segments, 0).angle }
      const end = { ...pt(to.x, to.y), angle: pointAlong(segments, 1).angle }

      // Ekstra hovedstoffer deler linje med hovedsporet: et ekstra produkt følger sporet
      // fra substratstasjonen og grener ut etter `forkAt`, et ekstra substrat svinger inn
      // på sporet like langt før produktstasjonen. Trinnummeret står på den felles delen.
      const extraSubstrates = subs.filter((s) => s !== from)
      const extraProducts = prods.filter((p) => p !== to)
      const both = extraSubstrates.length > 0 && extraProducts.length > 0
      const reach = both
        ? Math.min(edgeLayout.forkAt, total / 3)
        : Math.min(edgeLayout.forkAt, Math.max(total - FORK_REST, total / 2))
      const forkAt = both ? total - reach : reach
      const joinAt = both ? reach : total - reach
      const beforeFork = Math.max(reach - (edgeLayout.forkBadge ?? FORK_BADGE), reach / 2)
      // Et enzym i en membran står på membranen, og trinnummeret der sporet passerer det.
      const protein = edgeLayout.protein
        ? placeProtein(graph, membranes, reaction, step, edgeLayout.protein, origin, segments)
        : undefined
      const midAt = protein
        ? nearestFraction(segments, protein)
        : both
          ? 0.5
          : extraProducts.length > 0
            ? beforeFork / total
            : extraSubstrates.length > 0
              ? 1 - beforeFork / total
              : edgeLayout.enzymeAt
      const mid = pointAlong(segments, midAt)
      const lead = pointAlong(segments, midAt / 2)
      const tangent = { x: Math.cos(mid.angle * DEG), y: Math.sin(mid.angle * DEG) }
      // «Høyre» sett i reiseretningen. Med y nedover er det (−sin, cos).
      const right = { x: -tangent.y, y: tangent.x }
      const sign = edgeLayout.side === 'right' ? 1 : -1
      const normal = pt(right.x * sign, right.y * sign)
      // Kofaktorbuen kan stå et annet sted på sporet enn trinnummeret (bare med `protein`).
      const arcAt =
        edgeLayout.arcAt !== undefined ? pointAlong(segments, edgeLayout.arcAt) : undefined
      const arcNormal = arcAt
        ? pt(-Math.sin(arcAt.angle * DEG) * sign, Math.cos(arcAt.angle * DEG) * sign)
        : undefined

      // Grenene forlater og ankommer langs sporets retning der de deler seg fra det.
      const branches: PlacedBranch[] = []
      const drawnPoints: Point[] = samplePoints(segments)
      const axisAt = (angle: number) => ({ x: Math.cos(angle * DEG), y: Math.sin(angle * DEG) })
      for (const s of extraSubstrates) {
        const join = pointAtDistance(segments, joinAt)
        const axis = axisAt(join.angle)
        // Regnet fra sporet og ut til noden, og så snudd, så kurven faller til ro i noden.
        const curve = reverseSegment(link(join, s, { x: -axis.x, y: -axis.y }, true))
        const path = [curve, ...sliceSegments(segments, joinAt, total)]
        drawnPoints.push(...samplePoints([curve]))
        branches.push({
          node: s.key,
          role: 'substrate',
          d: pathData(path),
          at: { ...pt(s.x, s.y), angle: pointAlong(path, 0).angle },
          length: round(segmentsLength(path)),
          shared: round(total - joinAt),
        })
      }
      for (const p of extraProducts) {
        const fork = pointAtDistance(segments, forkAt)
        const curve = link(fork, p, axisAt(fork.angle), true)
        const path = [...sliceSegments(segments, 0, forkAt), curve]
        drawnPoints.push(...samplePoints([curve]))
        branches.push({
          node: p.key,
          role: 'product',
          d: pathData(path),
          at: { ...pt(p.x, p.y), angle: pointAlong(path, 1).angle },
          length: round(segmentsLength(path)),
          shared: round(forkAt),
        })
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
        length: round(total),
        start,
        end,
        mid,
        // Står tegnet for et membranprotein der merket ellers ville stått (sporet er kort
        // før membranen), flyttes merket til midt på resten av sporet, etter tegnet.
        timesAt: pointAlong(
          segments,
          protein && midAt < TIMES_AT + TIMES_CLEAR ? (midAt + 1) / 2 : TIMES_AT,
        ),
        lead,
        ...(arc && circle ? { ring: circle } : {}),
        normal,
        ...(protein ? { protein } : {}),
        ...(arcAt && arcNormal ? { arcAt, arcNormal } : {}),
        branches,
        nodes: [...new Set(touched.filter((n) => !isGhost(n)).map((n) => n.key))],
        ghostEnds: [...new Set(touched.filter(isGhost).map(ghostViewKey))],
        crowds: edgeLayout.crowd,
        faintReturn: edgeLayout.returnHead === 'faint',
        badgeAside: edgeLayout.badgeAside,
        carbons: edgeLayout.carbons,
        box: boxOfPoints(touched),
        extent:
          unionBox([
            boxOfPoints([...touched, ...drawnPoints]),
            ...(protein ? [protein.box] : []),
            ...(protein && protein.flows.length > 0
              ? [boxOfPoints(protein.flows.flatMap((f) => [f.tail, f.head]))]
              : []),
          ]) ?? boxOfPoints(touched),
      })
      drawn.add(reaction.id)
    }
  }

  /* --- ledestreker --- */
  const leads: PlacedLead[] = []
  for (const layout of layouts) {
    const [ox, oy] = layout.origin
    for (const lead of layout.leads) {
      const target = nodes.get(lead.to)
      if (!target) continue
      // Starten: et lokalt punkt, en av veiens egne kopier, eller trinnummeret på et delt trinn.
      let from: Point | undefined
      if (typeof lead.from !== 'string') {
        from = pt(ox + lead.from[0], oy + lead.from[1])
      } else {
        const key = lead.from
        const link = links.find((l) => l.owner === layout.pathway && l.reaction === key)
        const ghost = ghosts.find((g) => g.owner === layout.pathway && g.key === key)
        from = link ? linkBadgePoint(link) : ghost ? pt(ghost.x, ghost.y) : undefined
      }
      if (!from) continue
      const forward = trunkSegments(
        from,
        target,
        {
          ...DEFAULT_EDGE,
          via: lead.via,
          ...(lead.corner !== undefined ? { corner: lead.corner } : {}),
        },
        { x: ox, y: oy },
      )
      const total = segmentsLength(forward)
      if (total <= 0) continue
      leads.push({
        owner: layout.pathway,
        to: lead.to,
        metabolite: lead.carries ?? target.metabolite,
        d: pathData([...forward].reverse().map(reverseSegment)),
        end: { ...pt(target.x, target.y), angle: pointAlong(forward, 1).angle },
        points: samplePoints(forward),
        labelAt: lead.label ? pointAlong(forward, lead.labelAt) : null,
      })
    }
  }

  /* --- signalkaskader --- */
  const cascades: PlacedCascade[] = []
  for (const layout of layouts) {
    const spec = layout.cascade
    if (
      !spec ||
      !graph.pathways.get(layout.pathway) ||
      !activePathways(graph).some((p) => p.id === layout.pathway)
    ) {
      continue
    }
    const [ox, oy] = layout.origin
    // Punktet på sporet der pilene inn til hvert trinn ender: for trinnet som helhet, og
    // for hver pil som har sitt eget («ledd>reaksjon»).
    const targets = new Map<string, Anchor>()
    const anchorOn = (reactionId: string, at: number | undefined): Anchor | undefined => {
      const edge = edges.find((e) => e.reaction === reactionId)
      if (!edge) return undefined
      return at === undefined ? edge.mid : pointAlong(parsePath(edge.d), at)
    }
    for (const reactionId of spec.steps) {
      const anchor = anchorOn(reactionId, spec.targets[reactionId])
      if (anchor) targets.set(reactionId, anchor)
    }
    for (const [key, at] of Object.entries(spec.targets)) {
      if (!key.includes('>')) continue
      const anchor = anchorOn(key.split('>')[1], at)
      if (anchor) targets.set(key, anchor)
    }
    cascades.push({
      owner: layout.pathway,
      steps: [...spec.steps],
      nodes: new Map(Object.entries(spec.nodes).map(([id, [x, y]]) => [id, pt(ox + x, oy + y)])),
      targets,
      via: new Map(
        Object.entries(spec.via).map(([key, points]) => [
          key,
          points.map(([x, y]) => pt(ox + x, oy + y)),
        ]),
      ),
    })
  }

  return {
    size: world ? [world.size[0], world.size[1]] : [0, 0],
    origin: world ? [world.origin[0], world.origin[1]] : [0, 0],
    grid: world?.grid ?? 20,
    nodes,
    ghosts,
    edges,
    links,
    leads,
    cascades,
    pendants,
    ports,
    compartments: world
      ? Object.entries(world.compartments).map(([id, shape]) => ({ id, shape }))
      : [],
    zones: world
      ? world.zones.map((z) => ({
          pathway: z.pathway,
          box: { x: z.rect[0], y: z.rect[1], w: z.rect[2], h: z.rect[3] },
          ...(z.within ? { within: z.within } : {}),
          ...(z.partOf ? { partOf: z.partOf } : {}),
        }))
      : [],
    cell: world ? graph.layout.cell : null,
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
  /**
   * Forskyvning i verdensenheter før etikettenhetene: kanten av en stasjon som er en figur
   * i verdensenheter (glykogenkornet). Utelatt = 0.
   */
  wx?: number
  wy?: number
}

/**
 * Hvor stasjonsnavnet står i forhold til stasjonen. `dy` er midten av tekstlinjen.
 * `labelOffset` fra layouten flytter navnet fra standardplassen på den siden.
 */
export function stationLabelPlacement(
  node: Pick<PlacedNode, 'label' | 'hub'> & Partial<Pick<PlacedNode, 'labelOffset' | 'glyph'>>,
): LabelPlacement {
  const reach = nodeRadius(node) + GLYPH.labelGap
  const lift = reach + 5
  const [ox, oy] = node.labelOffset ?? NO_OFFSET
  // En figur i verdensenheter (kornet): navnet flyttes ut til kanten av den først.
  const world = nodeLift(node)
  const diagonal = node.label.length === 2 ? Math.SQRT1_2 : 1
  const wx = world * diagonal * (node.label.includes('E') ? 1 : node.label.includes('W') ? -1 : 0)
  const wy =
    world * diagonal * (node.label.startsWith('S') ? 1 : node.label.startsWith('N') ? -1 : 0)
  const at = (dx: number, dy: number, anchor: TextAnchor): LabelPlacement => ({
    dx: dx + ox,
    dy: dy + oy,
    anchor,
    ...(world > 0 ? { wx: round(wx), wy: round(wy) } : {}),
  })
  switch (node.label) {
    case 'E':
      return at(reach, 0, 'start')
    case 'W':
      return at(-reach, 0, 'end')
    case 'N':
      return at(0, -lift, 'middle')
    case 'S':
      return at(0, lift, 'middle')
    case 'NE':
      return at(reach, -lift, 'start')
    case 'SE':
      return at(reach, lift, 'start')
    case 'NW':
      return at(-reach, -lift, 'end')
    case 'SW':
      return at(-reach, lift, 'end')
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
    x: at.x + (placement.wx ?? 0) + left * scale,
    y: at.y + (placement.wy ?? 0) + (placement.dy - height / 2) * scale,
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
  const r = nodeRadius(node) * scale + nodeLift(node)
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

  return structureBoxPlacement(
    {
      x: round(x + node.structureOffset[0]),
      y: round(y + node.structureOffset[1]),
      w: width,
      h: height,
    },
    side,
  )
}

/**
 * Plasseringen for en tegning som allerede har fått boksen sin (plassert etter et atom,
 * se `structure.atom` i layouten): navnet står rett over, stilt etter siden som ellers.
 */
export function structureBoxPlacement(box: Box, side: Compass): StructurePlacement {
  const east = side.includes('E')
  const west = side.includes('W')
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
  /** Høyden på hver tekstlinje. */
  lineHeight: number[]
}

/** Avstanden fra sporet til enzymnavnet: større ved romben på det hastighetsbegrensende trinnet. */
export function enzymeGap(rateLimiting: boolean): number {
  return rateLimiting ? GLYPH.enzymeGapRate : GLYPH.enzymeGap
}

/** Ringen en kant ligger på, slik enzymeBlock() trenger den. */
export interface BlockRing {
  /** Ringens radius i etikettenheter, på det nivået der etikettene er størst. */
  radius: number
  /** Sant når enzymnavnet står på innsiden av ringen. */
  inside: boolean
}

/**
 * Plasserer blokken med enzymnavn og reguleringsmerker ved siden av kanten, `gap`
 * etikettenheter fra sporet. Står kanten omtrent loddrett, ligger blokken til siden og er
 * midtstilt i høyden. Står den omtrent vannrett, ligger blokken over eller under.
 *
 * På en ring (`ring`) står kantene på skrå. Da skyves blokken rett ut langs normalen til
 * nærmeste hjørne går klar av sporet, og på innsiden så mye lenger at hjørnene også går
 * klar av buen, som krummer inn mot blokken.
 */
export function enzymeBlock(
  normal: Point,
  lineWidths: readonly number[],
  chipWidths: readonly number[],
  gap: number = GLYPH.enzymeGap,
  ring?: BlockRing,
  nameLines = 1,
): EnzymeBlock {
  // De første linjene er selve navnet (et langt navn er brutt over flere), resten undertekst.
  const lineHeights = lineWidths.map((_, i) =>
    i < nameLines ? GLYPH.enzymeLine : GLYPH.enzymeSubLine,
  )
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
    const reach = gap + along + sag
    x = normal.x * reach - w / 2
    y = normal.y * reach - h / 2
  } else if (anchor === 'middle') {
    x = normal.x * gap - w / 2
    y = normal.y < 0 ? -gap - h : gap
  } else {
    x = anchor === 'start' ? gap : -gap - w
    y = normal.y * gap - h / 2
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

  return { x, y, w, h, anchor, textX, chipRows, chipsY, lineY, lineHeight: lineHeights }
}

/**
 * Punktet enzymblokken regnes fra: trinnummeret, eller kanten av tegnet når enzymet sitter
 * i en membran og tegnes der.
 */
export function blockOrigin(edge: Pick<PlacedEdge, 'mid' | 'protein'>): Point {
  return edge.protein ? edge.protein.labelAt : edge.mid
}

/** Retningen enzymblokken brer seg fra blockOrigin(). */
export function blockNormal(edge: Pick<PlacedEdge, 'normal' | 'protein'>): Point {
  return edge.protein ? edge.protein.labelNormal : edge.normal
}

/** Avstanden fra et membranprotein til enzymnavnet ved det (etikettenheter). */
export const PROTEIN_LABEL_GAP = 5

/** Blokken fra enzymeBlock() som boks i verdenskoordinater. */
export function enzymeBlockBox(
  edge: Pick<PlacedEdge, 'mid' | 'protein'>,
  block: EnzymeBlock,
  scale: number,
): Box {
  const origin = blockOrigin(edge)
  return {
    x: origin.x + block.x * scale,
    y: origin.y + block.y * scale,
    w: block.w * scale,
    h: block.h * scale,
  }
}

/**
 * Rammen kofaktorbuen regnes i: ved trinnummeret, eller der layouten har flyttet den
 * (`arcAt`: for enzymer som tegnes i en membran, og for trinn uten enzym).
 */
export function arcFrame(
  edge: Pick<PlacedEdge, 'mid' | 'normal' | 'arcAt' | 'arcNormal'>,
): Pick<PlacedEdge, 'mid' | 'normal'> {
  return edge.arcAt && edge.arcNormal
    ? { mid: edge.arcAt, normal: edge.arcNormal }
    : { mid: edge.mid, normal: edge.normal }
}

/** Plassen buen holder rundt sporet når den er flyttet bort fra trinnummeret. */
export const ARC_FREE_CLEARANCE = 4

/** Kofaktorbuen ved et trinn. Alt er i etikettenheter regnet fra edge.mid. */
export interface CofactorArc {
  /** Der buen begynner: det som brukes, kommer inn her. */
  start: Point
  /** Der buen ligger inntil trinnummeret. */
  touch: Point
  /** Der pilspissen ender: det som dannes, går ut her. */
  end: Point
  /** Buen som path: hele, eller bare halvdelen inn mot eller ut fra trinnummeret. */
  d: { both: string; in: string; out: string }
  /**
   * Pilspissen med retning. `out` står i enden av buen (hel bue og «bare ut»). `in` står
   * ved trinnummeret, for en bue som bare fører noe inn, og tegnes mindre (`inScale`).
   */
  head: { out: Anchor; in: Anchor; inScale: number }
  /** Der tekstene står, og hvordan de forankres. */
  inLabel: LabelPlacement
  outLabel: LabelPlacement
}

/** Plassen buen holder rundt trinnummeret: større ved romben på det hastighetsbegrensende trinnet. */
export function arcClearance(rateLimiting: boolean): number {
  return rateLimiting ? BADGE.rateClearance : BADGE.radius
}

/**
 * Kofaktorbuen: en bue på motsatt side av enzymnavnet som kommer inn fra siden, legger
 * seg inntil trinnummeret og svinger ut igjen. Det som brukes, står der buen starter
 * (oppstrøms). Det som dannes, står ved pilspissen der den ender (nedstrøms).
 * `clearance` er radien buen går klar av (se arcClearance).
 */
export function cofactorArc(
  edge: Pick<PlacedEdge, 'mid' | 'normal'>,
  clearance: number = BADGE.radius,
): CofactorArc {
  // u langs sporet i reiseretningen, v ut fra sporet på motsatt side av enzymnavnet.
  const t = { x: Math.cos(edge.mid.angle * DEG), y: Math.sin(edge.mid.angle * DEG) }
  const v = { x: -edge.normal.x, y: -edge.normal.y }
  const at = (a: number, b: number): Point => pt(a * t.x + b * v.x, a * t.y + b * v.y)
  const text = (a: number, b: number) => {
    const p = at(a, b)
    return `${p.x} ${p.y}`
  }
  // Buen står over eller under sporet (kanten er omtrent vannrett): da er den bredere.
  const lying = Math.abs(v.y) > 0.5
  const inner = clearance + GLYPH.arcGap
  const half = lying ? GLYPH.arcHalfWide : GLYPH.arcHalf
  const outer = inner + GLYPH.arcOut
  const lead = `C ${text(-half, inner + 7)} ${text(-14, inner)}`
  const trail = `C ${text(14, inner)} ${text(half, inner + 7)} ${text(half, outer - 8)}`

  const label = (a: number, b: number): LabelPlacement => {
    const p = at(a, b)
    const anchor: TextAnchor =
      v.x > 0.5 ? 'start' : v.x < -0.5 ? 'end' : a * t.x > 0 ? 'start' : 'end'
    // Over eller under sporet står teksten under enden av buen, trukket litt inn mot den.
    // På et skrått spor peker v bare delvis nedover: teksten skyves det som mangler, så
    // den står like langt fra prikken og pilspissen som ved et vannrett spor.
    const dx = lying ? (anchor === 'start' ? -7 : 7) : 0
    const dy = lying ? Math.sign(v.y) * (6 + 7 * (1 - Math.abs(v.y))) : 0
    return { dx: round(p.x + dx), dy: round(p.y + dy), anchor }
  }

  return {
    start: at(-half, outer),
    touch: at(0, inner),
    end: at(half, outer + 4),
    d: {
      both: `M ${text(-half, outer)} ${lead} ${text(0, inner)} ${trail}`,
      in: `M ${text(-half, outer)} ${lead} ${text(-2, inner)}`,
      out: `M ${text(0, inner)} ${trail}`,
    },
    head: {
      out: { ...at(half, outer + 4), angle: angleOf(v.x, v.y) },
      in: { ...at(3, inner), angle: angleOf(t.x, t.y) },
      inScale: 0.75,
    },
    inLabel: label(-half, outer + 7),
    outLabel: label(half, outer + 9),
  }
}

/** Anslåtte bokser rundt kofaktorbuens to tekster, i verdenskoordinater. */
export function cofactorBoxes(
  edge: PlacedEdge,
  inText: string,
  outText: string,
  scale: number,
  clearance: number = BADGE.radius,
): Box[] {
  const frame = arcFrame(edge)
  const arc = cofactorArc(frame, clearance)
  const boxes: Box[] = []
  const height = GLYPH.cofactorFont * 1.25
  if (inText) {
    const width = textWidth(inText, GLYPH.cofactorFont)
    boxes.push(anchoredBox(frame.mid, arc.inLabel, width, height, scale))
  }
  if (outText) {
    const width = textWidth(outText, GLYPH.cofactorFont)
    boxes.push(anchoredBox(frame.mid, arc.outLabel, width, height, scale))
  }
  return boxes
}

/** Boksen rundt selve buen med pilspiss, i verdenskoordinater. */
export function cofactorArcBox(edge: PlacedEdge, scale: number, clearance?: number): Box {
  const frame = arcFrame(edge)
  const arc = cofactorArc(frame, clearance)
  const points = [arc.start, arc.touch, arc.end].map((p) => ({
    x: frame.mid.x + p.x * scale,
    y: frame.mid.y + p.y * scale,
  }))
  return boxOfPoints(points)
}

/* ---------- det som fraktes gjennom et membranprotein ---------- */

/** Mål på pilen gjennom et membranprotein, i etikettenheter. */
export const FLOW = {
  /** Pilhodets lengde og halve bredde. */
  headLength: 9.5,
  headHalf: 4.6,
  /** Halve bredden på streken. */
  lineHalf: 1.5,
  font: 11.5,
  /** Luft mellom enden av pilen og teksten. */
  labelGap: 4,
} as const

/** Der teksten ved en ende av en slik pil står, regnet fra enden (etikettenheter). */
export function flowLabelPlacement(
  flow: Pick<PlacedFlow, 'angle'>,
  end: 'tail' | 'head',
): LabelPlacement {
  const sign = end === 'head' ? 1 : -1
  const dx = Math.cos(flow.angle * DEG) * sign
  const dy = Math.sin(flow.angle * DEG) * sign
  const reach = FLOW.labelGap + (Math.abs(dy) > 0.5 ? FLOW.font * 0.62 : 0)
  return {
    dx: round(dx * (Math.abs(dx) > 0.5 ? FLOW.labelGap : reach)),
    dy: round(dy * reach),
    anchor: dx > 0.5 ? 'start' : dx < -0.5 ? 'end' : 'middle',
  }
}

/** Boksen rundt teksten ved en ende av pilen, i verdenskoordinater. */
export function flowLabelBox(
  flow: PlacedFlow,
  end: 'tail' | 'head',
  text: string,
  scale: number,
): Box {
  return anchoredBox(
    end === 'head' ? flow.head : flow.tail,
    flowLabelPlacement(flow, end),
    textWidth(text, FLOW.font),
    FLOW.font * 1.25,
    scale,
  )
}

/** Boksen rundt «×n»-merket, i verdenskoordinater. */
export function timesBox(edge: Pick<PlacedEdge, 'timesAt'>, scale: number): Box {
  const w = TIMES_PILL.width * scale
  const h = TIMES_PILL.height * scale
  return { x: edge.timesAt.x - w / 2, y: edge.timesAt.y - h / 2, w, h }
}

/** Bredden på rammen rundt teksten på en stubb (etikettenheter). */
export function portPillWidth(label: string): number {
  // Kartets kursiv (Source Sans 3, SPEC trinn 8a) er smalere enn anslaget i textWidth():
  // målt tekst / textWidth er ca. 0,85 i median og høyst 0,90 på stubbene.
  return Math.ceil(textWidth(label, GLYPH.portFont) * 0.88) + 2 * GLYPH.portPillPad
}

/**
 * Hvor rammen med stubbens tekst står, sett fra enden av stubben: `dx`/`dy` er midten av
 * den kanten av rammen som vender mot stubben (eller midten av rammen når den står over
 * eller under), og `anchor` sier hvilken vei rammen brer seg.
 */
export function portLabelPlacement(port: PlacedPort): LabelPlacement {
  const dx = port.x2 - port.x1
  const dy = port.y2 - port.y1
  // En stubb som fører ut, ender i en pilspiss. Rammen står like etter spissen.
  const gap = port.dir === 'out' ? 7 : 9
  if (Math.abs(dx) >= Math.abs(dy) * 0.6) {
    // Rammen henger én enhet lavt: kursiv tekst med underlengder ser da midtstilt ut, og
    // den går klar av et stasjonsnavn som står på skrå over stubben.
    return dx >= 0 ? { dx: gap, dy: 1, anchor: 'start' } : { dx: -gap, dy: 1, anchor: 'end' }
  }
  const lift = gap + GLYPH.portPillHeight / 2
  return { dx: 0, dy: dy < 0 ? -lift : lift, anchor: 'middle' }
}

export function portLabelBox(port: PlacedPort, scale: number): Box {
  return anchoredBox(
    { x: port.x2, y: port.y2 },
    portLabelPlacement(port),
    portPillWidth(port.label),
    GLYPH.portPillHeight,
    scale,
  )
}
