// Gjør det plasserte kartet (src/derive/layout.ts) om til det komponentene tegner:
// kant for kant og stasjon for stasjon, med tekster og mål regnet ut på forhånd.
// Ingen Svelte her, og ingen biokjemi: alt slås opp i grafen.
import {
  ARROW_STEPS,
  type ArrowStep,
  BADGE,
  badgeSide,
  BEADS,
  CROWDED_AT,
  CROWDED_FACTOR,
  CROWDED_GAP,
  type EndTrim,
  HEAD_GAP,
  headKind,
  type HeadKind,
  headSize,
  headTrim,
  laneOffset,
  NO_TRIM,
  STEP_SCALE,
  trimWorld,
  visibleRange,
} from '../derive/arrows'
import { cascadeEntries } from '../derive/cascade'
import { ledgerEntries, pathwayLedger } from '../derive/energy'
import type { GlyphShape } from '../cell/build'
import { PROTEIN_GLYPHS } from '../cell/proteins'
import {
  type Anchor,
  ARC_FREE_CLEARANCE,
  arcClearance,
  arcFrame,
  blockNormal,
  type Box,
  chordAngle,
  boxesOverlap,
  cofactorArc,
  crossings,
  FLOW,
  flowLabelBox,
  flowLabelPlacement,
  type CofactorArc,
  cofactorArcBox,
  cofactorBoxes,
  enzymeBlock,
  type EnzymeBlock,
  enzymeBlockBox,
  enzymeGap,
  fitText,
  ghostViewKey,
  GLYPH,
  isStraight,
  type LabelPlacement,
  lanePath,
  linkBadgePoint,
  type MapLayout,
  nodeLift,
  nodeRadius,
  type PlacedEdge,
  type PlacedFlow,
  type PlacedGhost,
  type PlacedLead,
  type PlacedNode,
  type PlacedPendant,
  type PlacedPort,
  type PlacedProtein,
  type Point,
  PROTEIN_LABEL_GAP,
  portLabelPlacement,
  portPillWidth,
  stationBox,
  stationLabelPlacement,
  STRUCTURE,
  structureCaptionBox,
  structureBoxPlacement,
  type StructurePlacement,
  structurePlacement,
  type TextAnchor,
  textWidth,
  unionBox,
} from '../derive/layout'
import {
  enzymeReactionIndex,
  type Graph,
  pathwaySteps,
  reactionsOfEnzyme,
  type ResolvedStep,
} from '../model/graph'
import { shortName } from '../model/names'
import type {
  CellLayout,
  Compartment,
  Enzyme,
  Fact,
  Metabolite,
  Participant,
  Pathway,
  Reaction,
  Regulation,
} from '../model/schema'
import type { EntityRef } from '../store/app.svelte'
import {
  type AbbreviationLevel,
  type Box as StructureBox,
  structureAtomPoint,
  structureBox,
  structureDetail,
  structureLevels,
} from '../structure/geometry'
import { type ComplexGlyph, complexGlyph } from './complex'
import { getStructure } from '../structure/load'
import type { Structure } from '../structure/schema'
import {
  blockRing,
  type CofactorPart,
  chipLabel,
  chipWidth,
  enzymeLineWidths,
  blockLines,
  enzymeText,
  participantParts,
  participantsText,
  stationMidName,
  stationTexts,
  stationTextWidth,
} from './labels'
import { STEP_LABEL_SCALE } from './lod'
import { formatCoefficient, UI } from './nb'

export interface ChipView {
  /** Regulatoren (metabolitt-id). */
  by: string
  label: string
  /** Fullt navn, til skjermlesere. */
  full: string
  effect: Regulation['effect']
  /** Virker via en annen regulator (mechanism: indirect): tegnes med stiplet ramme. */
  indirect: boolean
  /** Regulatoren er også en stasjon på kartet, og skjules sammen med stasjonsnavnene. */
  station: boolean
  x: number
  y: number
  w: number
}

/** Ett sidestoff ved en kofaktorbue. */
export interface CofactorPartView extends CofactorPart {
  /** Stoffet er også en stasjon på kartet, og skjules sammen med stasjonsnavnene. */
  station: boolean
  /**
   * Trinnet har ikke noe enzym, og dette stoffet står uendret på begge sider: det er
   * stoffet som utfører trinnet (en bærer som 2,4-dinitrofenol). Navnet skjules sammen med
   * enzymnavnene, ellers ville det røpet svaret der et enzymnavn ellers står.
   */
  actor: boolean
}

/**
 * Veien et reversibelt trinn går slik veien er tegnet: det store pilhodet står i den
 * enden. `none` = ingen nettoretning, to like store hoder. Irreversible trinn har alltid
 * ett hode, ved produktet.
 */
export type Flow = 'forward' | 'reverse' | 'none'

/** Tilstanden et trinn tegnes i. Brukes senere av bryteren for mett/faste. */
export interface EdgeState {
  flow?: Flow
  /** Nedtonet: ingenting går her i denne tilstanden. */
  dimmed?: boolean
}

/** Én strek i pilen: hovedsporet eller en gren, med det som kuttes bort i hver ende. */
export interface ShaftView {
  d: string
  /** Lengden på `d` i verdensenheter. */
  length: number
  start: EndTrim
  end: EndTrim
  /** Den delen av `d` som er strekens egen, [fra, til]: en gren uten biten den deler med hovedsporet. */
  own: readonly [number, number]
}

/** Ett pilhode: stasjonen det peker på, retningen på hvert trinn og hvilket hode det er. */
export interface HeadView {
  x: number
  y: number
  /** Reiseretningen inn mot stasjonen, i grader. Kan variere med trinnet på buede baner. */
  angle: Readonly<Record<ArrowStep, number>>
  kind: HeadKind
  /** Hoder som står trangt, tegnes mindre. */
  factor: number
  /** Fra stasjonens midtpunkt til pilspissen (etikettenheter). */
  offset: number
  /** Hodet tilbake på et trinn der retningen må være umiskjennelig: lite og blekt. */
  faint?: boolean
  /** Så langt ut (verdensenheter) hodet i tillegg står, ved en stasjon som er en figur (kornet). */
  lift?: number
}

/** Fargefamilien til en kofaktorbue. */
export type ArcKind = 'energy' | 'redox' | 'other'

/** Én pil tvers gjennom et membranprotein, med tekstene i hver ende. */
export interface FlowView {
  flow: PlacedFlow
  /** Lengden på pilen i verdensenheter. */
  length: number
  /** Teksten ved halen (det som tas opp) og ved hodet (det som slippes). Tom = ingen tekst. */
  tailText: string
  headText: string
  tailAt: LabelPlacement
  headAt: LabelPlacement
  /** «4 H⁺ fra matriks til intermembranrommet», til skjermlesere. */
  label: string
  /** Stoffet er også en stasjon på kartet, og skjules sammen med stasjonsnavnene. */
  station: boolean
}

/** Et enzym som sitter i en membran og tegnes der. */
export interface ProteinView {
  placed: PlacedProtein
  shapes: readonly GlyphShape[]
  flows: FlowView[]
}

/**
 * Et trinn som henger på kofaktorbuen til dette trinnet (se PlacedPendant): på linjen under
 * teksten for det som dannes («PPᵢ») står trinnummeret, hele reaksjonen («PPᵢ + H₂O →
 * 2 Pᵢ») og enzymnavnet. Alt i etikettenheter fra buens anker.
 */
export interface PendantView {
  pendant: PlacedPendant
  reaction: Reaction
  enzyme: Enzyme | null
  /** «PPᵢ + H₂O → 2 Pᵢ». */
  text: string
  anchor: TextAnchor
  /** Der teksten forankres, og midten av linjen. */
  textX: number
  lineY: number
  /** Midten av trinnummeret foran teksten. */
  badge: Point
  /** Enzymnavnet etter teksten på samme linje, eller null. */
  name: { text: string; x: number; y: number } | null
  /** Boksen rundt det hele (etikettenheter fra buens anker). */
  box: Box
  ariaLabel: string
  stepLabel: string
}

/** Mål på et vedheng til en kofaktorbue (etikettenheter). */
export const PENDANT = {
  badgeRadius: 7.5,
  gap: 4,
  /** Fra midten av teksten over til midten av linjen. */
  line: 17.5,
  /** Høyden linjen holder av (som en tekstlinje ved buen). */
  height: 14.5,
  font: 11.5,
  nameFont: 11,
} as const

export interface EdgeView {
  edge: PlacedEdge
  reaction: Reaction
  enzyme: Enzyme | null
  irreversible: boolean
  rateLimiting: boolean
  /**
   * Trinnummeret flyttes ut til siden av sporet i nivået «vei». Usant for romben på et
   * hastighetsbegrensende trinn og der layouten sier `badgeAside: false`.
   */
  badgeAside: boolean
  /** Trinnet går flere ganger per enhet: tegnes som dobbeltspor. */
  multiple: boolean
  flow: Flow
  dimmed: boolean
  /** Radius (etikettenheter) på stasjonene i hver ende av hovedsporet. */
  fromRadius: number
  toRadius: number
  /** Radius i verdensenheter på en stasjon som er en figur (kornet), ellers 0. */
  fromLift: number
  toLift: number
  /** Hovedsporet først, så grenene i samme rekkefølge som edge.branches. */
  shafts: ShaftView[]
  heads: HeadView[]
  /** Alle banene i ett: til glorien bak et valgt trinn og til treffflaten. */
  outline: string
  /** Trinnummeret flyttes til midten av det synlige skaftet på de to trinnene i nivået «vei». */
  centreBadge: boolean
  /** CSS-fargen bak tekst og buer: fargen på kompartmentet trinnet ligger i. */
  halo: string
  /** Trinnet ligger i en membran, som har en mettet farge: buer og tekst får mørk kant. */
  onMembrane: boolean
  arcKind: ArcKind
  /** Enzymnavnet, linje for linje. Tom når reaksjonen ikke har enzym. */
  lines: string[]
  /** Hvor mange av linjene som er selve navnet (et langt navn er brutt). Resten er undertekst. */
  nameLines: number
  block: EnzymeBlock | null
  chips: ChipView[]
  arc: CofactorArc | null
  /** Tegnet for et multienzymkompleks (delenzymene på sporet), eller null. */
  complex: ComplexGlyph | null
  /** Tegnet for et enzym som sitter i en membran, eller null. */
  protein: ProteinView | null
  /** Usant når tegnet i membranen står i stedet for trinnummeret (kompleks I–IV). */
  showBadge: boolean
  /** Der enzymnavnet er forankret: trinnummeret, eller kanten av tegnet i membranen. */
  blockAt: Point
  /** Der kofaktorbuen er forankret: trinnummeret, eller et annet sted på sporet (`arcAt`). */
  arcAnchor: Anchor
  /** Sidestoffene som brukes og dannes, som tekst ved kofaktorbuen. */
  inText: string
  outText: string
  /** De samme sidestoffene ett for ett: hvert navn kan velges og åpner stoffet i panelet. */
  inParts: CofactorPartView[]
  outParts: CofactorPartView[]
  /** «Trinn 3: fosforylering av …» */
  ariaLabel: string
  /** «Trinn 3», for når navn er skjult og reaksjonsnavnet ville røpe dem. */
  stepLabel: string
  /** Trinn som henger på kofaktorbuen her (pyrofosfatase under PPᵢ). */
  pendants: PendantView[]
}

/** Strukturformelen ved en stasjon på innerste zoomnivå. */
export interface StationStructure {
  data: Structure
  /** Formen molekylet tegnes i på kartet: helt ut, eller med store deler slått sammen. */
  form: StructureForm
  /** Plassen som er holdt av (verdenskoordinater), og der navnet står over tegningen. */
  placement: StructurePlacement
  /**
   * Der strukturens eget origo ligger (verdenskoordinater). Tegningen forankres her, så
   * atomene står stille når fosfatgruppene forkortes eller karbonnumrene kommer frem.
   */
  origin: { x: number; y: number }
}

export interface StationView {
  /** Unik nøkkel for tegningen: nodenøkkelen, eller eier og løpenummer for en kopi. */
  key: string
  node: PlacedNode
  metabolite: Metabolite
  name: string
  abbr: string | null
  /**
   * Det som står i stedet for navnet i nivået «vei» (forkortelsen, med `short: mid` i
   * layouten), eller null når navnet står der også.
   */
  midName: string | null
  radius: number
  placement: LabelPlacement
  ghost: boolean
  /**
   * Bare for stasjoner med strukturformel. En stiplet kopi (ghost) har ingen, om ikke
   * layouten ber om det (`structure` på kopien).
   */
  structure: StationStructure | null
}

export interface PortView {
  port: PlacedPort
  pathway: Pathway | undefined
  /** Der rammen med teksten står, regnet fra enden av stubben (se portLabelPlacement). */
  placement: LabelPlacement
  /** Rammen rundt teksten: øvre venstre hjørne og bredde, i etikettenheter fra enden av stubben. */
  pill: { x: number; y: number; w: number }
  /** Retningen fra stasjonen ut langs stubben, i grader. */
  angle: number
  /** Radien på stasjonen stubben går fra (etikettenheter). */
  radius: number
  /** CSS-fargen bak pilspissen: fargen på rommet spissen står i. */
  halo: string
}

export interface ZoneView {
  pathway: Pathway
  box: Box
  /**
   * Vei som ikke er tegnet: stiplet ramme med navnet inni. Gjelder planlagte veier og
   * veier som er skrevet men ikke tegnet ennå (status drafted).
   */
  planned: boolean
  /**
   * Veien har et veikort i nivået «celle»: en tegnet vei som ikke er et delområde av en
   * større vei (`within` i layout/world.yaml).
   */
  card: boolean
  /** Der navnet står (verdenskoordinater). */
  labelAt: { x: number; y: number }
  /** Boksen navnet fyller (verdenskoordinater), til kollisjonssjekk mot veikortene. */
  labelBox: Box
  lines: string[]
  fontSize: number
  /**
   * Navnet slik det står når området er fremhevet av ukevalget («Moduluke»): så stort som
   * området har plass til, så det kan leses også når hele cellen vises.
   */
  emphasis: { lines: string[]; fontSize: number }
  /** Høyt og smalt område: navnet står på høykant. */
  rotated: boolean
  /** Aktiv vei: kort med navn og nettoligning for hovedstoffene, i nivået «celle». */
  title: string
  /** Navnet slik det står på kortet: ett langt navn brytes over to linjer. */
  titleLines: string[]
  sub: string
  cardWidth: number
}

export interface CompartmentView {
  id: string
  compartment: Compartment | undefined
  membrane: boolean
  rect: readonly [number, number, number, number] | undefined
  radius: number
  path: string | undefined
  labelAt: readonly [number, number]
  /**
   * Bare for membraner i celletegningen: navnet følger den tegnede membranen og står like
   * utenfor (1) eller innenfor (-1).
   */
  labelSide: 1 | -1 | undefined
  /** Rommet på den siden av membranen navnet står (fargen bak teksten). */
  labelRoom: string | undefined
  name: string
}

function radiusOf(node: PlacedNode | undefined): number {
  return node ? nodeRadius(node) : GLYPH.stationRadius
}

/* ---------- pilene: skaft og hoder ---------- */

/** En ende av en strek der det står et pilhode. */
interface HeadEnd {
  /** Indeks i strekene: 0 = hovedsporet, ellers gren nummer i − 1. */
  shaft: number
  end: 'start' | 'end'
  node: string
  x: number
  y: number
  role: 'forward' | 'return'
}

/**
 * Endene som får pilhode på ett trinn. Irreversibelt: ett hode ved hvert produkt.
 * Reversibelt: hode i begge ender, det store i den enden veien går mot (`flow`).
 */
function headEnds(edge: PlacedEdge, irreversible: boolean, flow: Flow): HeadEnd[] {
  const towardsProduct = irreversible || flow !== 'reverse' ? 'forward' : 'return'
  const towardsSubstrate = flow === 'forward' ? 'return' : 'forward'
  const ends: HeadEnd[] = [
    { shaft: 0, end: 'end', node: edge.to, x: edge.end.x, y: edge.end.y, role: towardsProduct },
  ]
  if (!irreversible) {
    ends.push({
      shaft: 0,
      end: 'start',
      node: edge.from,
      x: edge.start.x,
      y: edge.start.y,
      role: towardsSubstrate,
    })
  }
  edge.branches.forEach((branch, i) => {
    const at = { shaft: i + 1, node: branch.node, x: branch.at.x, y: branch.at.y }
    if (branch.role === 'product') ends.push({ ...at, end: 'end', role: towardsProduct })
    else if (!irreversible) ends.push({ ...at, end: 'start', role: towardsSubstrate })
  })
  return ends
}

const positionKey = (p: { x: number; y: number }) => `${p.x},${p.y}`

/** Så mye mindre et blekt hode tilbake tegnes (`returnHead: faint` i layouten). */
export const FAINT_RETURN_FACTOR = 0.72

/** Sant når trinnummeret står midt mellom de to stasjonene (enzymeAt er ikke flyttet). */
function atCentre(edge: PlacedEdge): boolean {
  return (
    Math.abs(2 * edge.mid.x - edge.start.x - edge.end.x) < 1 &&
    Math.abs(2 * edge.mid.y - edge.start.y - edge.end.y) < 1
  )
}

/**
 * Skaft og hoder for ett trinn. `crowd` teller hvor mange hoder som møtes i hver stasjon
 * (nøkkel: posisjonen), over alle trinn: der tre eller flere møtes, tegnes de mindre og
 * litt lenger ut.
 */
function arrowParts(
  edge: PlacedEdge,
  ends: readonly HeadEnd[],
  kinds: { irreversible: boolean; multiple: boolean; flow: Flow },
  radius: (node: string, x: number, y: number) => number,
  crowd: ReadonlyMap<string, number>,
  lift: (node: string, x: number, y: number) => number = () => 0,
): { shafts: ShaftView[]; heads: HeadView[] } {
  const paths = [
    { d: edge.d, length: edge.length, own: [0, edge.length] as const },
    ...edge.branches.map((b) => ({
      d: b.d,
      length: b.length,
      own:
        b.role === 'product'
          ? ([b.shared, b.length] as const)
          : ([0, b.length - b.shared] as const),
    })),
  ]
  const trims = paths.map(() => ({ start: NO_TRIM, end: NO_TRIM }))
  const heads: HeadView[] = []
  for (const end of ends) {
    const crowded = (crowd.get(positionKey(end)) ?? 0) >= CROWDED_AT
    // Uten nettoretning er de to hodene like store, og litt mindre enn et vanlig forhode.
    const faint = edge.faintReturn && end.role === 'return' && kinds.flow !== 'none'
    const factor =
      (crowded ? CROWDED_FACTOR : 1) *
      (kinds.flow === 'none' ? CROWDED_FACTOR : 1) *
      (faint ? FAINT_RETURN_FACTOR : 1)
    const kind = headKind(kinds.irreversible, kinds.multiple, end.role)
    const offset = radius(end.node, end.x, end.y) + (crowded ? CROWDED_GAP : HEAD_GAP)
    const raised = lift(end.node, end.x, end.y)
    const trim = headTrim(kind, offset, factor, raised)
    trims[end.shaft][end.end] = trim
    const { d } = paths[end.shaft]
    const aim = (step: ArrowStep) =>
      chordAngle(d, end.end, trimWorld(trim, step, STEP_LABEL_SCALE[step]))
    const fixed = isStraight(d) ? aim('near') : null
    const angle = Object.fromEntries(
      ARROW_STEPS.map((step) => [step, fixed ?? aim(step)]),
    ) as Record<ArrowStep, number>
    heads.push({
      x: end.x,
      y: end.y,
      angle,
      kind,
      factor,
      offset,
      ...(faint ? { faint } : {}),
      ...(raised ? { lift: raised } : {}),
    })
  }
  // En gren deler den ene enden med hovedsporet og kuttes likt der.
  edge.branches.forEach((branch, i) => {
    if (branch.role === 'product') trims[i + 1].start = trims[0].start
    else trims[i + 1].end = trims[0].end
  })
  return { shafts: paths.map((p, i) => ({ ...p, ...trims[i] })), heads }
}

/**
 * Banene perlene på et valgt trinn vandrer langs, ved etikettskala `ls`: midtlinjen på
 * den synlige delen av hvert skaft, eller hvert av de to sporene i et dobbeltspor. En
 * gren får bare perler på sin egen del, så de ikke ligger dobbelt på det felles sporet.
 */
export function beadPaths(
  view: Pick<EdgeView, 'shafts' | 'irreversible' | 'multiple'>,
  step: ArrowStep,
  ls: number,
): string[] {
  const lane = laneOffset(view.irreversible) * STEP_SCALE[step].ws * ls
  const offsets = view.multiple ? [lane, -lane] : [0]
  const inset = BEADS.inset * ls
  const paths: string[] = []
  for (const shaft of view.shafts) {
    const [from, to] = visibleRange(shaft.length, shaft.start, shaft.end, step, ls)
    const a = Math.max(from + inset, shaft.own[0])
    const b = Math.min(to - inset, shaft.own[1])
    for (const offset of offsets) {
      const d = lanePath(shaft.d, a, b, offset)
      if (d) paths.push(d)
    }
  }
  return paths
}

/**
 * Boksen rundt trinnummeret slik det tegnes på et gitt trinn ved etikettskala `ls`, i
 * verdenskoordinater. Følger reglene i map.css: størrelsen ganges med merkeskalaen, og
 * ringen rundt romben vises bare fra nivået «reaksjon». I nivået «vei» står merket ut for
 * midten av det synlige skaftet og ved siden av sporet, på enzymnavnets side. Romben står
 * alltid på sporet.
 */
export function badgeBox(view: EdgeView, step: ArrowStep, ls: number): Box {
  const compact = step === 'compact'
  const wide = step === 'near' || step === 'atom'
  const radius = view.rateLimiting
    ? compact
      ? BADGE.rateCompact
      : (wide ? BADGE.rateRing : BADGE.rate) * STEP_SCALE[step].bs
    : BADGE.radius * STEP_SCALE[step].bs
  let { x, y } = view.edge.mid
  if (!wide && view.centreBadge) {
    const trunk = view.shafts[0]
    const clear = (trim: EndTrim, node: number, lift: number) => ({
      ...trim,
      r: trim.r || node + HEAD_GAP,
      w: trim.w || lift,
    })
    const shift =
      (trimWorld(clear(trunk.start, view.fromRadius, view.fromLift), step, ls) -
        trimWorld(clear(trunk.end, view.toRadius, view.toLift), step, ls)) /
      2
    const angle = (view.edge.mid.angle * Math.PI) / 180
    x += Math.cos(angle) * shift
    y += Math.sin(angle) * shift
  }
  if (view.badgeAside) {
    const side = badgeSide(view.irreversible, view.multiple, step) * ls
    x += view.edge.normal.x * side
    y += view.edge.normal.y * side
  }
  const r = radius * ls
  return { x: x - r, y: y - r, w: 2 * r, h: 2 * r }
}

/**
 * Omrisset av et pilhode på et gitt trinn ved etikettskala `ls`, forenklet til en
 * trekant i verdenskoordinater: spissen og de to mothakene.
 */
export function headTriangle(
  head: HeadView,
  step: ArrowStep,
  ls: number,
): [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }] {
  const { L, H } = headSize(head.kind, step)
  const scale = STEP_SCALE[step].hs * head.factor * ls
  const angle = (head.angle[step] * Math.PI) / 180
  const along = { x: Math.cos(angle), y: Math.sin(angle) }
  const reach = head.offset * ls + (head.lift ?? 0)
  const tip = { x: head.x - along.x * reach, y: head.y - along.y * reach }
  const back = { x: tip.x - along.x * L * scale, y: tip.y - along.y * L * scale }
  const side = { x: -along.y * H * scale, y: along.x * H * scale }
  return [
    tip,
    { x: back.x + side.x, y: back.y + side.y },
    { x: back.x - side.x, y: back.y - side.y },
  ]
}

/**
 * En rett pil fra (x1, y) til (x2, y), til tegnforklaringen: de samme skaftene og hodene
 * som på kartet, men uten stasjoner i endene, så spissene står helt ute i endepunktene.
 */
export function keyArrow(
  x1: number,
  x2: number,
  y: number,
  kinds: { irreversible?: boolean; multiple?: boolean; flow?: Flow } = {},
): Pick<EdgeView, 'shafts' | 'heads' | 'outline' | 'irreversible' | 'multiple'> {
  const irreversible = kinds.irreversible ?? false
  const multiple = kinds.multiple ?? false
  const flow: Flow = irreversible ? 'forward' : (kinds.flow ?? 'forward')
  const d = `M ${x1} ${y} L ${x2} ${y}`
  const length = Math.abs(x2 - x1)
  const angle = x2 >= x1 ? 0 : 180
  const factor = flow === 'none' ? CROWDED_FACTOR : 1
  const fixed = (value: number) =>
    Object.fromEntries(ARROW_STEPS.map((step) => [step, value])) as Record<ArrowStep, number>
  const head = (x: number, turn: number, role: 'forward' | 'return'): HeadView => ({
    x,
    y,
    angle: fixed(angle + turn),
    kind: headKind(irreversible, multiple, role),
    factor,
    offset: 0,
  })
  const heads = [head(x2, 0, irreversible || flow !== 'reverse' ? 'forward' : 'return')]
  if (!irreversible) heads.push(head(x1, 180, flow === 'forward' ? 'return' : 'forward'))
  const trim = (h: HeadView | undefined): EndTrim => (h ? headTrim(h.kind, 0, h.factor) : NO_TRIM)
  return {
    shafts: [{ d, length, start: trim(heads[1]), end: trim(heads[0]), own: [0, length] }],
    heads,
    outline: d,
    irreversible,
    multiple,
  }
}

/**
 * Rommet et trinn tegnes i: reaksjonens kompartment når det er et rom. For et trinn i en
 * membran er det rommet alle hovedstoffene står i (`at`), eller null når de står i ulike
 * rom eller ikke sier hvor: da tegnes trinnet på membranen.
 */
function roomOf(
  graph: Graph,
  compartment: string,
  mains: readonly { at?: string }[],
): string | null {
  const isMembrane = (id: string) => graph.compartments.get(id)?.kind === 'membrane'
  if (!isMembrane(compartment)) return compartment
  const rooms = new Set(mains.map((p) => p.at))
  const [only] = rooms
  return rooms.size === 1 && only !== undefined && !isMembrane(only) ? only : null
}

/** Fargefamilien til buen: redoks går foran energi når begge er med. */
function arcKindOf(graph: Graph, participants: readonly { m: string }[]): ArcKind {
  const families = new Set(participants.map((p) => graph.metabolites.get(p.m)?.arc))
  return families.has('redox') ? 'redox' : families.has('energy') ? 'energy' : 'other'
}

/**
 * Sidestoffene som står ved kofaktorbuen. Uten annen beskjed er det alle sidestoffene.
 *
 *   - Et stoff som står uendret på begge sider i samme kompartment (en bærer som ikke
 *     brukes opp), står én gang, som noe som går inn.
 *   - For et enzym som tegnes i en membran: det som fraktes tvers gjennom, tegnes som pil
 *     gjennom tegnet (crossings) og står ikke ved buen. En elektronbærer som er den andre
 *     formen av et hovedstoff i samme trinn (Q når QH₂ er hovedprodukt), står heller ikke
 *     der: stasjonen for bæreren står for begge formene.
 */
export function arcParticipants(
  graph: Graph,
  step: ResolvedStep,
  membraneProtein: boolean,
): { used: Participant[]; made: Participant[] } {
  let used = step.coSubstrates
  let made = step.coProducts
  const same = (a: Participant, b: Participant) => a.m === b.m && a.at === b.at && a.n === b.n
  made = made.filter((p) => !used.some((q) => same(p, q)))
  if (membraneProtein) {
    const crossing = new Set(
      crossings(step.reaction, step.coSubstrates, step.coProducts).map((c) => c.metabolite),
    )
    const mains = new Set([...step.substrates, ...step.products].map((p) => p.m))
    const shown = (p: Participant) => {
      if (crossing.has(p.m)) return false
      const metabolite = graph.metabolites.get(p.m)
      return !(
        metabolite?.kind === 'electron-carrier' &&
        metabolite.pairedWith !== undefined &&
        mains.has(metabolite.pairedWith)
      )
    }
    used = used.filter(shown)
    made = made.filter(shown)
  }
  return { used, made }
}

/** Tekstene ved en pil gjennom et membranprotein: antall og kort navn i hver ende. */
function flowView(graph: Graph, flow: PlacedFlow, stations: ReadonlySet<string>): FlowView {
  const metabolite = graph.metabolites.get(flow.metabolite)
  const name = metabolite ? shortName(metabolite.name) : flow.metabolite
  const amount = (n: number | null) => (n === null ? name : `${formatCoefficient(n)}${name}`)
  // Like mange inn og ut (eller ikke oppgitt): én tekst, der pilen starter.
  const both = flow.nIn !== null && flow.nOut !== null && flow.nIn !== flow.nOut
  const room = (id: string) => graph.compartments.get(id)?.name.nb ?? id
  return {
    flow,
    length: Math.hypot(flow.head.x - flow.tail.x, flow.head.y - flow.tail.y),
    tailText: amount(flow.nIn),
    headText: both ? amount(flow.nOut) : '',
    tailAt: flowLabelPlacement(flow, 'tail'),
    headAt: flowLabelPlacement(flow, 'head'),
    label: both
      ? `${amount(flow.nIn)} fra ${room(flow.from)}, ${amount(flow.nOut)} til ${room(flow.to)}`
      : `${amount(flow.nIn)} fra ${room(flow.from)} til ${room(flow.to)}`,
    station: stations.has(flow.metabolite),
  }
}

function proteinView(
  graph: Graph,
  placed: PlacedProtein,
  stations: ReadonlySet<string>,
): ProteinView {
  return {
    placed,
    shapes: PROTEIN_GLYPHS[placed.glyph].shapes,
    flows: placed.flows.map((flow) => flowView(graph, flow, stations)),
  }
}

/**
 * Det tegnet for et membranprotein fyller ved etikettskala `scale`, i verdenskoordinater:
 * kroppen, og pilene tvers gjennom med tekstene i endene.
 */
export function proteinBoxes(view: ProteinView, scale: number, labels = true): Box[] {
  const boxes: Box[] = [...view.placed.parts]
  for (const f of view.flows) {
    // Streken, og pilhodet i enden av den.
    const pad = FLOW.lineHalf * scale
    const x = Math.min(f.flow.tail.x, f.flow.head.x) - pad
    const y = Math.min(f.flow.tail.y, f.flow.head.y) - pad
    boxes.push({
      x,
      y,
      w: Math.abs(f.flow.head.x - f.flow.tail.x) + 2 * pad,
      h: Math.abs(f.flow.head.y - f.flow.tail.y) + 2 * pad,
    })
    const angle = (f.flow.angle * Math.PI) / 180
    const back = {
      x: f.flow.head.x - Math.cos(angle) * FLOW.headLength * scale,
      y: f.flow.head.y - Math.sin(angle) * FLOW.headLength * scale,
    }
    const side = {
      x: -Math.sin(angle) * FLOW.headHalf * scale,
      y: Math.cos(angle) * FLOW.headHalf * scale,
    }
    const corners = [
      f.flow.head,
      { x: back.x + side.x, y: back.y + side.y },
      { x: back.x - side.x, y: back.y - side.y },
    ]
    const head = unionBox(corners.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })))
    if (head) boxes.push(head)
    // Tekstene vises fra nivået «reaksjon». I nivået «vei» står pilene alene.
    if (!labels) continue
    if (f.tailText) boxes.push(flowLabelBox(f.flow, 'tail', f.tailText, scale))
    if (f.headText) boxes.push(flowLabelBox(f.flow, 'head', f.headText, scale))
  }
  return boxes
}

/**
 * Stoffene som er en stasjon på kartet, slik «Skjul navn» regner dem: navnet deres skjules
 * også der det står som sidestoff ved en kofaktorbue, i et reguleringsmerke eller ved en
 * pil gjennom et membranprotein, så de ikke røper svaret. Kofaktorer og ioner (ATP, NADH,
 * H⁺, vann) er unntatt, selv om de har stasjoner i oksidativ fosforylering: de står ved
 * buene i hele kartet, og det er ikke dem selvtesten spør om.
 */
export function quizStations(graph: Graph, map: MapLayout): Set<string> {
  const ids = new Set<string>()
  for (const node of [...map.nodes.values(), ...map.ghosts]) {
    const kind = graph.metabolites.get(node.metabolite)?.kind
    if (kind !== 'currency' && kind !== 'ion') ids.add(node.metabolite)
  }
  return ids
}

/**
 * Reguleringene som står som merker på enzymet. Er trinnet med i en signalkaskade på kartet,
 * tegner kaskaden leddene i kjeden og pilene inn til enzymet (src/derive/cascade.ts), og
 * bare resten (de allosteriske effektorene) står som merker.
 */
export function chipRegulations(map: MapLayout, reaction: Reaction): Regulation[] {
  if (!map.cascades.some((c) => c.steps.includes(reaction.id))) return reaction.regulation
  const drawn = cascadeEntries(reaction)
  return reaction.regulation.filter((_, i) => !drawn.has(i))
}

/**
 * Vedhengene til trinnet `host` (se PendantView). Står under (eller over) teksten for det
 * som dannes ved kofaktorbuen, bort fra sporet, med samme forankring som den teksten.
 */
function pendantViews(
  graph: Graph,
  map: MapLayout,
  host: PlacedEdge,
  arc: CofactorArc | null,
): PendantView[] {
  const views: PendantView[] = []
  if (!arc) return views
  // Linjen står like under (eller over) teksten for det buen danner, bort fra sporet.
  const below = arc.outLabel.dy >= 0 ? 1 : -1
  let lineY = arc.outLabel.dy + below * PENDANT.line
  for (const pendant of map.pendants.filter((p) => p.host === host.reaction)) {
    const step = pathwaySteps(graph, pendant.pathway).find(
      (s) => s.reaction.id === pendant.reaction,
    )
    if (!step) continue
    // Hele reaksjonen, også stoffet fra buen («PPᵢ + H₂O → 2 Pᵢ»): linjen står ikke alltid
    // rett under det stoffet, og skal kunne leses for seg.
    const used = participantsText(graph, [...step.substrates, ...step.coSubstrates])
    const made = participantsText(graph, [...step.products, ...step.coProducts])
    const text = `${used} → ${made}`
    const enzyme = step.enzyme
    const nameText = enzyme ? enzymeText(enzyme).lines.join(' ') : null
    const width = textWidth(text, PENDANT.font)
    const nameWidth = nameText ? PENDANT.gap * 2 + textWidth(nameText, PENDANT.nameFont) : 0
    const lead = 2 * PENDANT.badgeRadius + PENDANT.gap
    const total = lead + width + nameWidth
    // Linjen er forankret som teksten over: mot buen, og bort fra den.
    const anchor = arc.outLabel.anchor
    const x = arc.outLabel.dx
    const left = anchor === 'start' ? x : anchor === 'end' ? x - total : x - total / 2
    views.push({
      pendant,
      reaction: step.reaction,
      enzyme,
      text,
      anchor: 'start',
      textX: round3(left + lead),
      lineY: round3(lineY),
      badge: { x: round3(left + PENDANT.badgeRadius), y: round3(lineY) },
      name: nameText
        ? { text: nameText, x: round3(left + lead + width + PENDANT.gap * 2), y: round3(lineY) }
        : null,
      box: { x: left, y: lineY - PENDANT.height / 2, w: total, h: PENDANT.height },
      ariaLabel: `Trinn ${pendant.number}: ${step.reaction.name.nb}`,
      stepLabel: `Trinn ${pendant.number}`,
    })
    lineY += below * PENDANT.line
  }
  return views
}

const round3 = (v: number) => Math.round(v * 1000) / 1000

/** Boksene rundt vedhengene til et trinn, i verdenskoordinater ved etikettskala `scale`. */
export function pendantBoxes(view: EdgeView, scale: number): Box[] {
  return view.pendants.map((p) => ({
    x: view.arcAnchor.x + p.box.x * scale,
    y: view.arcAnchor.y + p.box.y * scale,
    w: p.box.w * scale,
    h: p.box.h * scale,
  }))
}

export function buildEdgeViews(
  graph: Graph,
  map: MapLayout,
  states: ReadonlyMap<string, EdgeState> = new Map(),
): EdgeView[] {
  const views: EdgeView[] = []
  const stationIds = quizStations(graph, map)
  // En ende kan være veiens egen kopi (ghost) av stasjonen: den har samme nøkkel. Kopien
  // er en vanlig ring (eller et knutepunkt) også der stasjonen er tegnet som en figur, så
  // radien regnes ut fra stasjonen bare når enden står der stasjonen står.
  const atStation = (key: string, x: number, y: number) => {
    const node = map.nodes.get(key)
    return node && node.x === x && node.y === y ? node : undefined
  }
  const radius = (key: string, x: number, y: number) => {
    const node = map.nodes.get(key)
    if (node && !atStation(key, x, y)) return radiusOf({ ...node, glyph: undefined })
    return radiusOf(node)
  }
  // En stasjon som er en figur i verdensenheter (kornet): hodet står i tillegg så langt ut.
  const lift = (key: string, x: number, y: number) => {
    const node = atStation(key, x, y)
    return node ? nodeLift(node) : 0
  }

  // Først hvor alle hodene står, så vi vet hvilke stasjoner som er trange.
  const planned = map.edges.flatMap((edge) => {
    const step = pathwaySteps(graph, edge.pathway).find((s) => s.reaction.id === edge.reaction)
    if (!step) return []
    const irreversible = !step.reaction.reversible
    const flow: Flow = irreversible ? 'forward' : (states.get(edge.reaction)?.flow ?? 'forward')
    return [{ edge, step, irreversible, flow, ends: headEnds(edge, irreversible, flow) }]
  })
  const crowd = new Map<string, number>()
  for (const { edge, ends } of planned) {
    // Et trinn med `crowd: false` kommer inn fra en side der ingen andre hoder står.
    if (!edge.crowds) continue
    for (const end of ends) crowd.set(positionKey(end), (crowd.get(positionKey(end)) ?? 0) + 1)
  }
  const NO_CROWD = new Map<string, number>()

  for (const { edge, step, irreversible, flow, ends } of planned) {
    const { reaction, enzyme } = step
    const rateLimiting = reaction.flags.includes('rate-limiting')
    const multiple = edge.times !== 1
    const { lines, name: nameLines } = blockLines(graph, edge, step)
    const regulations = chipRegulations(map, reaction)
    const labels = regulations.map((r) => chipLabel(graph, r))
    const block =
      lines.length > 0
        ? enzymeBlock(
            blockNormal(edge),
            enzymeLineWidths(lines, nameLines),
            labels.map(chipWidth),
            edge.protein ? PROTEIN_LABEL_GAP : enzymeGap(rateLimiting),
            blockRing(edge),
            nameLines,
          )
        : null
    const chips: ChipView[] = []
    block?.chipRows.forEach((row, r) => {
      for (const chip of row) {
        const regulation = regulations[chip.index]
        const regulator = graph.metabolites.get(regulation.by)
        chips.push({
          by: regulation.by,
          label: labels[chip.index],
          full: regulator ? regulator.name.nb : regulation.by,
          effect: regulation.effect,
          indirect: regulation.mechanism === 'indirect',
          station: stationIds.has(regulation.by),
          x: chip.x,
          y: block.chipsY + r * (GLYPH.chipHeight + GLYPH.chipGap),
          w: chip.w,
        })
      }
    })
    const beside = arcParticipants(graph, step, edge.protein !== undefined)
    const inText = participantsText(graph, beside.used)
    const outText = participantsText(graph, beside.made)
    const frame = arcFrame(edge)
    const showBadge = edge.protein?.badge ?? true
    const unchanged = new Set(
      step.coSubstrates
        .filter((p) => step.coProducts.some((q) => q.m === p.m && q.at === p.at && q.n === p.n))
        .map((p) => p.m),
    )
    const parts = (list: typeof step.coSubstrates): CofactorPartView[] =>
      participantParts(graph, list).map((part) => ({
        ...part,
        station: stationIds.has(part.id),
        actor: reaction.enzyme === null && unchanged.has(part.id),
      }))
    // Et trinn i en membran tegnes på membranen når det frakter noe over den. Står alle
    // hovedstoffene i samme rom (et membranbundet enzym med substrat og produkt i
    // matriks), tegnes trinnet i det rommet og får fargen derfra bak tekst og buer.
    const room = roomOf(graph, reaction.compartment, [...step.substrates, ...step.products])
    // Et enzym som tegnes i membranen, har navn og buer i rommene ved siden av, ikke på den.
    const membrane = room === null && !edge.protein
    views.push({
      edge,
      reaction,
      enzyme,
      irreversible,
      rateLimiting,
      badgeAside: !rateLimiting && edge.badgeAside,
      multiple,
      flow,
      dimmed: states.get(edge.reaction)?.dimmed ?? false,
      fromRadius: radius(edge.from, edge.start.x, edge.start.y),
      toRadius: radius(edge.to, edge.end.x, edge.end.y),
      fromLift: lift(edge.from, edge.start.x, edge.start.y),
      toLift: lift(edge.to, edge.end.x, edge.end.y),
      ...arrowParts(
        edge,
        ends,
        { irreversible, multiple, flow },
        radius,
        edge.crowds ? crowd : NO_CROWD,
        lift,
      ),
      outline: [edge.d, ...edge.branches.map((b) => b.d)].join(' '),
      // Bare der trinnummeret står midt på et vanlig spor. Ellers er plassen valgt for hånd.
      centreBadge: edge.branches.length === 0 && !edge.protein && atCentre(edge),
      halo: edge.protein
        ? spaceColour(graph, map, edge.protein.labelAt.x, edge.protein.labelAt.y)
        : membrane
          ? 'var(--compartment-membrane)'
          : `var(--compartment-${room}, var(--compartment-cytosol))`,
      onMembrane: membrane,
      arcKind: arcKindOf(graph, [...step.coSubstrates, ...step.coProducts]),
      lines,
      nameLines,
      block,
      chips,
      arc:
        inText || outText
          ? cofactorArc(
              frame,
              edge.arcAt || !showBadge ? ARC_FREE_CLEARANCE : arcClearance(rateLimiting),
            )
          : null,
      complex: edge.protein ? null : complexGlyph(edge, enzyme),
      protein: edge.protein ? proteinView(graph, edge.protein, stationIds) : null,
      showBadge,
      blockAt: edge.protein ? edge.protein.labelAt : edge.mid,
      arcAnchor: frame.mid,
      inText,
      outText,
      inParts: parts(beside.used),
      outParts: parts(beside.made),
      ariaLabel: `Trinn ${edge.number}: ${reaction.name.nb}`,
      stepLabel: `Trinn ${edge.number}`,
      pendants: [],
    })
    const made = views[views.length - 1]
    made.pendants = pendantViews(graph, map, edge, made.arc)
  }
  return views
}

/**
 * Hvordan et molekyl tegnes ved en stasjon: hele molekylet, eller med de delene som ikke
 * deltar i reaksjonen slått sammen til en boks («CoA»).
 */
export interface StructureForm {
  abbreviation: AbbreviationLevel
  compactCarboxylate: boolean
}

/** Størst plass en tegning med forkortelser får ved en stasjon på kartet, i bindingslengder. */
export const MAP_STRUCTURE_MAX = { width: 7.5, height: 6 } as const

const FULL_FORM: StructureForm = { abbreviation: 0, compactCarboxylate: false }

/**
 * Formen en strukturformel har på kartet. Et molekyl uten forkortelser tegnes alltid
 * helt ut. Et stort molekyl med forkortelser (acetyl-CoA, suksinyl-CoA) tegnes i det
 * minst forkortede nivået som får plass ved stasjonen, så det bare er den delen som
 * reagerer som står tegnet ut. Hele molekylet står i detaljpanelet.
 */
export function mapStructureForm(structure: Structure): StructureForm {
  if (structureLevels(structure) === 0) return FULL_FORM
  const detail = structureDetail(1, {
    structure,
    maxWidth: MAP_STRUCTURE_MAX.width,
    maxHeight: MAP_STRUCTURE_MAX.height,
  })
  return {
    abbreviation: detail.abbreviation ?? 0,
    compactCarboxylate: detail.compactCarboxylate ?? false,
  }
}

/**
 * Plassen en strukturformel trenger i bindingslengder, uansett detaljnivå: med og uten
 * karbonnumre (egne og heksosens) og med fosfatgruppene fullt ut eller forkortet.
 * Kartet holder av denne boksen, slik at ingenting flytter seg når detaljene skifter.
 * `form` er formen molekylet tegnes i på kartet (se mapStructureForm).
 */
export function structureReservedBox(
  structure: Structure,
  form: StructureForm = mapStructureForm(structure),
): StructureBox {
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const compactPhosphate of [false, true]) {
    for (const numbering of ['own', 'origin'] as const) {
      for (const showNumbers of [false, true]) {
        const box = structureBox(structure, { compactPhosphate, numbering, showNumbers, ...form })
        x1 = Math.min(x1, box.x)
        y1 = Math.min(y1, box.y)
        x2 = Math.max(x2, box.x + box.width)
        y2 = Math.max(y2, box.y + box.height)
      }
    }
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

/** Strukturformelen for en stasjon, plassert ved noden. Null når metabolitten ikke er tegnet. */
export function stationStructure(node: PlacedNode): StationStructure | null {
  const data = getStructure(node.metabolite)
  if (!data) return null
  const form = mapStructureForm(data)
  const reserved = structureReservedBox(data, form)
  const width = reserved.width * STRUCTURE.bond
  const height = reserved.height * STRUCTURE.bond
  // Plassert etter ett atom (`structure.atom` i layouten): atomet står i et fast punkt ved
  // stasjonen, så to nabotegninger kan stå på linje som «før og etter». Et atom som ikke
  // finnes i tegningen, meldes av valideringen, og tegningen står da på standardplassen.
  const anchor = node.structureAtom
  const atom = anchor ? structureAtomPoint(data, anchor.id, STRUCTURE.bond) : null
  if (anchor && atom) {
    const origin = { x: node.x + anchor.dx - atom.x, y: node.y + anchor.dy - atom.y }
    const box = {
      x: origin.x + reserved.x * STRUCTURE.bond,
      y: origin.y + reserved.y * STRUCTURE.bond,
      w: width,
      h: height,
    }
    return { data, form, placement: structureBoxPlacement(box, node.structureSide), origin }
  }
  const placement = structurePlacement(node, width, height)
  return {
    data,
    form,
    placement,
    origin: {
      x: placement.box.x - reserved.x * STRUCTURE.bond,
      y: placement.box.y - reserved.y * STRUCTURE.bond,
    },
  }
}

function stationView(
  graph: Graph,
  node: PlacedNode,
  ghostIndex?: number,
  withStructure = false,
): StationView[] {
  const metabolite = graph.metabolites.get(node.metabolite)
  if (!metabolite) return []
  const ghost = ghostIndex !== undefined
  return [
    {
      key: ghost ? ghostViewKey({ owner: node.owner, index: ghostIndex, key: node.key }) : node.key,
      node,
      metabolite,
      ...stationTexts(metabolite, node.short),
      midName: stationMidName(metabolite, node.short),
      radius: radiusOf(node),
      placement: stationLabelPlacement(node),
      ghost,
      structure: ghost && !withStructure ? null : stationStructure(node),
    },
  ]
}

export function buildStationViews(graph: Graph, map: MapLayout): StationView[] {
  return [
    ...[...map.nodes.values()].flatMap((node) => stationView(graph, node)),
    ...map.ghosts.flatMap((ghost: PlacedGhost) =>
      stationView(graph, ghost, ghost.index, ghost.withStructure),
    ),
  ]
}

/** Det en valgt reaksjon uthever i strukturformlene. */
export interface StructureEmphasis {
  /** Metabolitt-id → taggene som utheves i den metabolittens tegning. */
  tags: ReadonlyMap<string, readonly string[]>
  /** Metabolittene som viser heksosens karbonnumre mens reaksjonen er valgt. */
  originNumbering: ReadonlySet<string>
}

/**
 * Samler `structureChange` fra reaksjonene som er valgt (én reaksjon, eller alle
 * reaksjonene til et valgt enzym). Null når ingen av dem har noe å utheve.
 */
export function structureEmphasis(
  graph: Graph,
  reactionIds: Iterable<string>,
): StructureEmphasis | null {
  const tags = new Map<string, string[]>()
  const originNumbering = new Set<string>()
  for (const id of reactionIds) {
    const reaction = graph.reactions.get(id)
    const change = reaction?.structureChange
    if (!reaction || !change) continue
    for (const [metaboliteId, list] of Object.entries(change.highlight)) {
      const seen = tags.get(metaboliteId) ?? []
      tags.set(metaboliteId, [...new Set([...seen, ...list])])
    }
    if (change.numbering === 'origin') {
      for (const p of reaction.participants) if (p.role === 'main') originNumbering.add(p.m)
    }
  }
  return tags.size > 0 || originNumbering.size > 0 ? { tags, originNumbering } : null
}

/**
 * Nodenøklene til stasjonene de valgte reaksjonene går mellom på kartet. Uthevingen i
 * strukturformlene gjelder bare disse stasjonene: pyruvat har én stasjon i cytosol og én
 * i matriks, og karboksylgruppen som forlater molekylet i PDH-trinnet, skal ikke lyse
 * opp i pyruvat i cytosol.
 */
export function emphasisNodes(
  edges: readonly {
    reaction: { id: string }
    edge: { nodes: readonly string[]; ghostEnds?: readonly string[] }
  }[],
  reactionIds: Iterable<string>,
): Set<string> {
  const ids = new Set(reactionIds)
  // En stiplet kopi står med tegnenøkkelen sin (ghostViewKey), så bare kopiene trinnet
  // går mellom, lyser opp, ikke stasjonen de er kopier av.
  return new Set(
    edges
      .filter((e) => ids.has(e.reaction.id))
      .flatMap((e) => [...e.edge.nodes, ...(e.edge.ghostEnds ?? [])]),
  )
}

/**
 * Sant når trinnet går til eller fra stasjonen slik den er tegnet: en stasjon finnes på
 * nodenøkkelen, en stiplet kopi på tegnenøkkelen sin (kopier av samme stasjon kan stå
 * flere steder, og trinnet går bare til én av dem).
 */
export function edgeTouches(
  edge: Pick<PlacedEdge, 'nodes' | 'ghostEnds'>,
  station: Pick<StationView, 'key' | 'ghost' | 'node'>,
): boolean {
  return station.ghost
    ? edge.ghostEnds.includes(station.key)
    : edge.nodes.includes(station.node.key)
}

/* ---------- tegningene som hører til det som er valgt ---------- */

/** En stasjon som har strukturformel. */
export type DrawnStation = StationView & { structure: StationStructure }

/**
 * Stasjonene med strukturformel som hører til en innføring: for en reaksjon eller et
 * enzym hovedstoffene i trinnet (`edgeView`), for en metabolitt dens egen stasjon. En
 * metabolitt finnes på metabolitt-id, ikke på nodenøkkel, for nøkkelen kan også bære
 * kompartmentet (`pyruvate@matrix`). Har metabolitten flere stasjoner, velges den med
 * nodenøkkel `prefer` (stasjonen man klikket på), ellers den nærmest `near`.
 */
export function selectionDrawings(
  stations: readonly StationView[],
  edgeView: EdgeView | undefined,
  ref: EntityRef,
  near?: { x: number; y: number },
  prefer?: string,
): DrawnStation[] {
  // En stiplet kopi med tegning hører bare til trinnet som går til eller fra den.
  const wanted = (s: StationView) =>
    edgeView
      ? edgeTouches(edgeView.edge, s)
      : !s.ghost && ref.kind === 'metabolite' && s.metabolite.id === ref.id
  const drawn = stations.filter((s): s is DrawnStation => s.structure !== null && wanted(s))
  if (edgeView || drawn.length <= 1) return drawn
  // En metabolitt med flere stasjoner (pyruvat i cytosol og i matriks): bare én av dem.
  const node = nearestNode(
    drawn.map((s) => s.node),
    ref.id,
    near,
    prefer,
  )
  return drawn.filter((s) => s.node === node)
}

/**
 * Stasjonen som velges når en metabolitt har flere: den med nøkkel `prefer` (stasjonen
 * man klikket på) når den er blant dem, ellers den som ligger nærmest `near` (gjerne
 * midten av vinduet), ellers den som har metabolittens id som nøkkel.
 */
function nearestNode<T extends Pick<PlacedNode, 'key' | 'x' | 'y'>>(
  nodes: readonly T[],
  id: string,
  near?: { x: number; y: number },
  prefer?: string,
): T | undefined {
  const preferred = prefer === undefined ? undefined : nodes.find((n) => n.key === prefer)
  if (preferred) return preferred
  if (nodes.length <= 1 || !near) return nodes.find((n) => n.key === id) ?? nodes[0]
  const distance = (n: T) => Math.hypot(n.x - near.x, n.y - near.y)
  return nodes.reduce((best, n) => (distance(n) < distance(best) ? n : best))
}

/**
 * Plassen én stasjon med strukturformel fyller på innerste nivå, i verdenskoordinater:
 * tegningen med båndet til navnet over, og selve stasjonen. `scale` er etikettskalaen.
 * Med `names: false` regnes ikke navnet i bredden (det kan være bredere enn tegningen).
 */
export function drawingBox(station: DrawnStation, scale: number, names = true): Box {
  const { box } = station.structure.placement
  const band = STRUCTURE.captionBand
  const boxes: Box[] = [
    { x: box.x, y: box.y - band, w: box.w, h: box.h + band },
    stationBox(station.node, scale),
  ]
  if (names) {
    const width = stationTextWidth(station.metabolite, true, station.node.short)
    boxes.push(structureCaptionBox(station.structure.placement, width, scale))
  }
  return unionBox(boxes) ?? box
}

/** Boksen rundt trinnummer, enzymnavn, reguleringsmerker og kofaktortekster for et trinn. */
export function edgeLabelsBox(view: EdgeView, scale: number): Box | null {
  return unionBox(edgeLabelBoxes(view, scale))
}

/**
 * De samme delene hver for seg: trinnummeret, enzymnavnet, tegnet i membranen,
 * kofaktortekstene og kofaktorbuen. Til det som skal gå utenom dem uten å holde av hele
 * flaten mellom dem (merkene ved fokus).
 */
export function edgeLabelBoxes(view: EdgeView, scale: number): Box[] {
  const r = (view.rateLimiting ? GLYPH.rateRadius : GLYPH.badgeRadius) * scale
  const boxes: Box[] = [{ x: view.edge.mid.x - r, y: view.edge.mid.y - r, w: 2 * r, h: 2 * r }]
  if (view.block) boxes.push(enzymeBlockBox(view.edge, view.block, scale))
  if (view.protein) boxes.push(...proteinBoxes(view.protein, scale))
  const clearance = arcClearanceOf(view)
  boxes.push(...cofactorBoxes(view.edge, view.inText, view.outText, scale, clearance))
  if (view.arc) boxes.push(cofactorArcBox(view.edge, scale, clearance))
  return boxes
}

/** Plassen kofaktorbuen holder rundt det den ligger inntil: trinnummeret, eller bare sporet. */
export function arcClearanceOf(
  view: Pick<EdgeView, 'edge' | 'showBadge' | 'rateLimiting'>,
): number {
  return view.edge.arcAt || !view.showBadge ? ARC_FREE_CLEARANCE : arcClearance(view.rateLimiting)
}

/** Fargen på det innerste rommet (ikke membran) som inneholder et punkt på kartet. */
export function spaceColour(graph: Graph, map: MapLayout, x: number, y: number): string {
  let id = 'cytosol'
  // Kompartmentene står ytterst først, så det siste som treffer, er det innerste.
  for (const { id: candidate, shape } of map.compartments) {
    const rect = shape.rect
    if (!rect || graph.compartments.get(candidate)?.kind === 'membrane') continue
    if (x >= rect[0] && x <= rect[0] + rect[2] && y >= rect[1] && y <= rect[1] + rect[3]) {
      id = candidate
    }
  }
  return `var(--compartment-${id}, var(--compartment-cytosol))`
}

export function buildPortViews(graph: Graph, map: MapLayout): PortView[] {
  return map.ports.map((port) => {
    const placement = portLabelPlacement(port)
    const w = portPillWidth(port.label)
    const left =
      placement.anchor === 'start'
        ? placement.dx
        : placement.anchor === 'end'
          ? placement.dx - w
          : placement.dx - w / 2
    return {
      port,
      pathway: graph.pathways.get(port.toPathway),
      placement,
      pill: { x: left, y: placement.dy - GLYPH.portPillHeight / 2, w },
      angle: (Math.atan2(port.y2 - port.y1, port.x2 - port.x1) * 180) / Math.PI,
      radius: radiusOf(map.nodes.get(port.from)),
      // Pilspissen står ved stasjonen på en stubb som fører inn, ellers i enden.
      halo:
        port.dir === 'in'
          ? spaceColour(graph, map, port.x1, port.y1)
          : spaceColour(graph, map, port.x2, port.y2),
    }
  })
}

/** Et delt trinn mellom en veis egne kopier av stasjonene, klart til å tegnes. */
export interface LinkView {
  reaction: string
  owner: string
  x1: number
  y1: number
  x2: number
  y2: number
  /** Retningen fra substratet til produktet, i grader. */
  angle: number
  /** Trinnummeret i veien som har kopiene, og der det står på streken (linkBadgePoint). */
  number: number
  mid: Point
  /** «Trinn 3 i malat-aspartat-skyttelen: … Tegnet i sitronsyresyklusen.» */
  label: string
}

export function buildLinkViews(graph: Graph, map: MapLayout): LinkView[] {
  return map.links.map((link) => {
    const reaction = graph.reactions.get(link.reaction)
    const owner = graph.pathways.get(link.owner)
    const drawnIn = map.edges.find((edge) => edge.reaction === link.reaction)?.pathway
    const where = drawnIn ? graph.pathways.get(drawnIn)?.name.nb : undefined
    return {
      ...link,
      angle: (Math.atan2(link.y2 - link.y1, link.x2 - link.x1) * 180) / Math.PI,
      mid: linkBadgePoint(link),
      label:
        `Trinn ${link.number} i ${owner?.name.nb ?? link.owner}: ${reaction?.name.nb ?? link.reaction}` +
        (where ? `. Tegnet i ${where}.` : ''),
    }
  })
}

/** En ledestrek til stasjonen der et produkt går videre, klar til å tegnes. */
export interface LeadView {
  lead: PlacedLead
  /** Stoffets korte navn, skrevet på streken, eller tom tekst. */
  text: string
  /** Stoffet er en stasjon selvtesten spør om, og navnet skjules med stasjonsnavnene. */
  station: boolean
}

export function buildLeadViews(graph: Graph, map: MapLayout): LeadView[] {
  const stations = quizStations(graph, map)
  return map.leads.map((lead) => {
    const metabolite = graph.metabolites.get(lead.metabolite)
    return {
      lead,
      text: lead.labelAt && metabolite ? shortName(metabolite.name) : '',
      station: stations.has(lead.metabolite),
    }
  })
}

/** «glukose → 2 pyruvat»: hovedstoffene i en veis nettoregnskap, regnet ut fra trinnene. */
export function mainEquation(graph: Graph, pathwayId: string): string {
  const all = ledgerEntries(graph, pathwayLedger(graph, pathwayId))
  const side = (sign: number) => {
    const here = all.filter((e) => Math.sign(e.amount) === sign)
    const main = here.filter((e) => e.metabolite?.kind === 'main')
    // En syklus har ikke noe hovedstoff igjen på produktsiden (ringen går i null). Da
    // vises stoffene karbonet ender i, så ligningen ikke står med én side tom.
    const shown =
      main.length > 0
        ? main
        : here.filter((e) => e.metabolite?.kind === 'currency' && (e.metabolite.carbons ?? 0) > 0)
    return shown
      .map((e) => {
        const name = e.metabolite
          ? e.metabolite.kind === 'main'
            ? e.metabolite.name.nb
            : shortName(e.metabolite.name)
          : e.id
        return `${formatCoefficient(Math.abs(e.amount))}${name}`
      })
      .join(' + ')
  }
  const used = side(-1)
  const made = side(1)
  return used && made ? `${used} → ${made}` : used || made
}

/** Lengste navn som står på én linje på et veikort. */
const CARD_TITLE_MAX = 24

/**
 * Navnet på et veikort. Et langt navn brytes i to ved mellomrommet nærmest midten, så
 * kortet ikke blir så bredt at det dekker nabokortene når hele cellen vises.
 */
export function cardTitleLines(title: string): string[] {
  if ([...title].length <= CARD_TITLE_MAX) return [title]
  const middle = title.length / 2
  let best = -1
  for (let i = title.indexOf(' '); i >= 0; i = title.indexOf(' ', i + 1)) {
    if (best < 0 || Math.abs(i - middle) < Math.abs(best - middle)) best = i
  }
  return best < 0 ? [title] : [title.slice(0, best), title.slice(best + 1)]
}

/** Mål på et veikort i piksler: kortets høyde, og y for midten av hver linje. */
export function cardMetrics(
  titleLines: number,
  withSub: boolean,
): { height: number; titleY: number[]; subY: number } {
  const line = 17
  const height = 12 + titleLines * line + (withSub ? line : 1)
  const top = -height / 2 + 6.5
  return {
    height,
    titleY: Array.from({ length: titleLines }, (_, i) => top + line * (i + 0.5)),
    subY: top + titleLines * line + 9.5,
  }
}

/** Et veikort som vises: plassen i `zones` og boksen i verdenskoordinater. */
export interface ShownCard {
  index: number
  box: Box
  /** Så langt kortet er flyttet opp (negativt) eller ned fra plassen sin, i verdensenheter. */
  dy: number
}

/**
 * Veikortene for de byggede veiene i nivået «celle». `scale` er verdensenheter per piksel
 * på kortet (farScale i src/map/lod.ts). Hver bygget vei har alltid et kort, for kortet er
 * inngangen til veien. Ville to kort ligget oppå hverandre (små veier tett i tett, eller
 * hele cellen på en liten skjerm), står kortet for veien med flest trinn på plassen sin,
 * og det andre flyttes rett ned til nærmeste ledige plass. Det flyttes bare opp når det
 * er mindre enn halvparten så langt: over kortene står gjerne navnet på kompartmentet.
 */
export function shownCards(zones: readonly ZoneView[], scale: number): ShownCard[] {
  const placed = zones
    .map((zone, index) => ({ zone, index }))
    .filter(({ zone }) => zone.card)
    .map(({ zone, index }) => {
      const { height } = cardMetrics(zone.titleLines.length, true)
      return {
        index,
        steps: zone.pathway.steps.length,
        box: {
          x: zone.labelAt.x - (zone.cardWidth / 2) * scale,
          y: zone.labelAt.y - (height / 2) * scale,
          w: zone.cardWidth * scale,
          h: height * scale,
        },
      }
    })
    .sort((a, b) => b.steps - a.steps || a.index - b.index)
  // Fire piksler luft mellom to kort.
  const gap = 4 * scale
  const shown: ShownCard[] = []
  /** Nærmeste ledige plass rett opp (−1) eller ned (+1) fra kortets egen plass. */
  const slide = (box: Box, direction: 1 | -1): Box => {
    let moved = box
    for (let round = 0; round <= shown.length; round++) {
      const hits = shown.filter((other) => boxesOverlap(other.box, moved, gap))
      if (hits.length === 0) break
      const y =
        direction > 0
          ? Math.max(...hits.map((hit) => hit.box.y + hit.box.h)) + gap + 1
          : Math.min(...hits.map((hit) => hit.box.y)) - gap - 1 - moved.h
      moved = { ...moved, y }
    }
    return moved
  }
  for (const card of placed) {
    const up = slide(card.box, -1)
    const down = slide(card.box, 1)
    const box = Math.abs(up.y - card.box.y) * 2 < Math.abs(down.y - card.box.y) ? up : down
    shown.push({ index: card.index, box, dy: box.y - card.box.y })
  }
  return shown
}

/** Største skrift (verdensenheter) på navnet i et område ukevalget fremhever. */
export const ZONE_EMPHASIS_FONT = 130

export function buildZoneViews(graph: Graph, map: MapLayout): ZoneView[] {
  const views: ZoneView[] = []
  for (const zone of map.zones) {
    const pathway = graph.pathways.get(zone.pathway)
    if (!pathway) continue
    const planned = pathway.status !== 'active'
    const rotated = zone.box.h > zone.box.w * 2.5
    const fitted = rotated
      ? fitText(pathway.name.nb, zone.box.h, zone.box.w)
      : fitText(pathway.name.nb, zone.box.w, zone.box.h)
    const emphasis = rotated
      ? fitText(pathway.name.nb, zone.box.h, zone.box.w, 3, ZONE_EMPHASIS_FONT)
      : fitText(pathway.name.nb, zone.box.w, zone.box.h, 3, ZONE_EMPHASIS_FONT)
    const title = pathway.name.nb
    const titleLines = cardTitleLines(title)
    const sub = planned ? '' : mainEquation(graph, pathway.id)
    const longest = Math.max(...fitted.lines.map((line) => textWidth(line, fitted.fontSize)), 0)
    const tall = fitted.lines.length * fitted.fontSize * 1.2
    const [labelW, labelH] = rotated ? [tall, longest] : [longest, tall]
    views.push({
      pathway,
      box: zone.box,
      planned,
      card: !planned && zone.card,
      labelAt: zone.labelAt,
      labelBox: {
        x: zone.labelAt.x - labelW / 2,
        y: zone.labelAt.y - labelH / 2,
        w: labelW,
        h: labelH,
      },
      lines: fitted.lines,
      fontSize: fitted.fontSize,
      emphasis,
      rotated,
      title,
      sub,
      titleLines,
      cardWidth:
        Math.max(...titleLines.map((line) => textWidth(line, 14)), textWidth(sub, 11.5)) + 28,
    })
  }
  return views
}

export function buildCompartmentViews(graph: Graph, map: MapLayout): CompartmentView[] {
  return map.compartments.map(({ id, shape }) => {
    const compartment = graph.compartments.get(id)
    const rect = shape.rect
    const membrane = compartment?.kind === 'membrane'
    // Uten labelAt: øvre venstre hjørne av formen, litt innenfor.
    const fallback: [number, number] = rect ? [rect[0] + 60, rect[1] + 90] : [0, 0]
    return {
      id,
      compartment,
      membrane,
      rect,
      radius: shape.radius ?? 0,
      path: shape.path,
      labelAt: shape.labelAt ?? fallback,
      labelSide: shape.labelSide,
      labelRoom: shape.labelSide
        ? compartment?.separates?.[shape.labelSide === 1 ? 0 : 1]
        : undefined,
      name: compartment?.name.nb ?? id,
    }
  })
}

/* ---------- hvor på kartet en innføring er ---------- */

export interface MapTarget {
  /** Punktet kartet sentreres på. */
  x: number
  y: number
  /** Området som bør være synlig. */
  box: Box
  /** Sant for ting som er et område (vei, kompartment): da tilpasses hele boksen. */
  area: boolean
}

function unionOf(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null
  const x1 = Math.min(...boxes.map((b) => b.x))
  const y1 = Math.min(...boxes.map((b) => b.y))
  const x2 = Math.max(...boxes.map((b) => b.x + b.w))
  const y2 = Math.max(...boxes.map((b) => b.y + b.h))
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

function areaTarget(box: Box | null): MapTarget | null {
  return box ? { x: box.x + box.w / 2, y: box.y + box.h / 2, box, area: true } : null
}

/**
 * Finn stedet på kartet for en valgt innføring, eller null når den ikke er tegnet. Har en
 * metabolitt flere stasjoner, velges den med nodenøkkel `prefer` (stasjonen man klikket
 * på), ellers den som ligger nærmest `near`.
 */
export function targetOf(
  graph: Graph,
  map: MapLayout,
  ref: EntityRef,
  near?: { x: number; y: number },
  prefer?: string,
): MapTarget | null {
  const edgeTarget = (reactionId: string): MapTarget | null => {
    // Et vedheng til en kofaktorbue står ved trinnet det henger på. Henger det flere steder
    // (pyrofosfatase), velges trinnet nærmest `near`, ellers det første.
    const hosts = map.pendants
      .filter((p) => p.reaction === reactionId)
      .map((p) => map.edges.find((e) => e.reaction === p.host))
      .filter((e): e is PlacedEdge => e !== undefined)
    const edge =
      hosts.length > 0
        ? near
          ? hosts.reduce((a, b) =>
              Math.hypot(b.mid.x - near.x, b.mid.y - near.y) <
              Math.hypot(a.mid.x - near.x, a.mid.y - near.y)
                ? b
                : a,
            )
          : hosts[0]
        : map.edges.find((e) => e.reaction === reactionId)
    return edge ? { x: edge.mid.x, y: edge.mid.y, box: edge.box, area: false } : null
  }
  switch (ref.kind) {
    case 'reaction':
      return edgeTarget(ref.id)
    case 'enzyme': {
      // Reaksjonen panelet åpner på for enzymet går foran (se enzymeReactionIndex).
      const reactions = reactionsOfEnzyme(graph, ref.id)
      const first = reactions[enzymeReactionIndex(graph, reactions)]
      for (const reaction of first ? [first, ...reactions] : reactions) {
        const target = edgeTarget(reaction.id)
        if (target) return target
      }
      return null
    }
    case 'metabolite': {
      const node = nearestNode(
        [...map.nodes.values()].filter((n) => n.metabolite === ref.id),
        ref.id,
        near,
        prefer,
      )
      return node
        ? { x: node.x, y: node.y, box: { x: node.x, y: node.y, w: 0, h: 0 }, area: false }
        : null
    }
    case 'pathway': {
      const own = map.edges.filter((e) => e.pathway === ref.id).map((e) => e.box)
      const stepIds = new Set(graph.pathways.get(ref.id)?.steps.map((s) => s.reaction) ?? [])
      const all = map.edges.filter((e) => stepIds.has(e.reaction)).map((e) => e.box)
      const zone = map.zones.find((z) => z.pathway === ref.id)
      return areaTarget(unionOf(all.length > 0 ? all : own) ?? zone?.box ?? null)
    }
    case 'compartment': {
      const rect = map.compartments.find((c) => c.id === ref.id)?.shape.rect
      return areaTarget(rect ? { x: rect[0], y: rect[1], w: rect[2], h: rect[3] } : null)
    }
  }
}

/* ---------- områder og fakta fra celletegningen (layout/cell.yaml) ---------- */

/** Et område uten egen vei ennå: holdt av i masterplanen, eller foreslått på en organell. */
export interface CellZoneView {
  key: string
  kind: 'reserved' | 'proposed'
  box: Box
  /** Der navnet står (verdenskoordinater). */
  labelAt: { x: number; y: number }
  lines: string[]
  /** Navnets bredde og høyde i etikettenheter (til kollisjonssjekk og for å skjule det når det ikke får plass). */
  labelWidth: number
  labelHeight: number
  /** Rommet navnet står i (fargen bak teksten). */
  halo: string
  /** Navnet er et enzymnavn og skjules sammen med dem. */
  hide: 'enzymes' | undefined
}

/** Skriftstørrelse og linjeavstand for navnene i disse områdene (etikettenheter). */
export const CELL_ZONE_FONT = 9.5
export const CELL_ZONE_LINE = 11

/**
 * Bryter et navn i linjer på høyst `max` tegn. Det brytes ved mellomrom, og et ord som er
 * mye lengre enn linjen, også etter bindestrek («glyserol-3-fosfat-skyttelen»).
 */
export function wrapName(name: string, max: number): string[] {
  const pieces: { text: string; space: boolean }[] = []
  for (const word of name.split(/\s+/).filter((w) => w.length > 0)) {
    const parts = word.length > max * 1.5 ? word.split(/(?<=-)/) : [word]
    // Korte biter («3-») følger biten foran, så et tall ikke blir stående alene.
    const merged: string[] = []
    for (const part of parts) {
      if (merged.length > 0 && part.length < 4) merged[merged.length - 1] += part
      else merged.push(part)
    }
    merged.forEach((text, i) => pieces.push({ text, space: i === 0 }))
  }
  const lines: string[] = []
  for (const piece of pieces) {
    const current = lines[lines.length - 1]
    const joined =
      current === undefined ? piece.text : current + (piece.space ? ' ' : '') + piece.text
    if (current !== undefined && [...joined].length <= max) lines[lines.length - 1] = joined
    else lines.push(piece.text)
  }
  return lines
}

export function buildCellZoneViews(cell: CellLayout | null): CellZoneView[] {
  if (!cell) return []
  const views: CellZoneView[] = []
  const add = (
    key: string,
    kind: CellZoneView['kind'],
    name: string,
    zone: {
      rect: readonly [number, number, number, number]
      labelAt?: readonly [number, number] | undefined
      in?: string | undefined
      hide?: 'enzymes' | undefined
    },
  ) => {
    const [x, y, w, h] = zone.rect
    const lines = wrapName(name, Math.max(10, Math.floor(w / 36)))
    views.push({
      key,
      kind,
      box: { x, y, w, h },
      labelAt: zone.labelAt
        ? { x: zone.labelAt[0], y: zone.labelAt[1] }
        : { x: x + w / 2, y: y + h / 2 },
      lines,
      labelWidth: Math.max(...lines.map((line) => textWidth(line, CELL_ZONE_FONT))),
      labelHeight: lines.length * CELL_ZONE_LINE,
      halo: `var(--compartment-${zone.in ?? 'cytosol'})`,
      hide: zone.hide,
    })
  }
  cell.reserved.forEach((zone, i) => add(`reserved-${i}`, 'reserved', zone.name, zone))
  for (const zone of cell.proposedZones) {
    if (zone.name) add(`proposed-${zone.id}`, 'proposed', `${zone.name} (${UI.proposed})`, zone)
  }
  return views
}

/** Tilleggsfaktaene tegnforklaringen viser i delen om cellen, slått opp i innholdet. */
export interface LegendFacts {
  intro: Fact | undefined
  levels: { near: Fact | undefined; atom: Fact | undefined }
  keys: { ribosome: Fact | undefined; pore: Fact | undefined }
  notes: Fact[]
  sizes: Fact[]
}

export function buildLegendFacts(graph: Graph, cell: CellLayout | null): LegendFacts {
  const get = (id: string | undefined) => (id === undefined ? undefined : graph.facts.get(id))
  const list = (ids: readonly string[]) =>
    ids.map(get).filter((fact): fact is Fact => fact !== undefined)
  const shown = cell?.facts
  return {
    intro: get(shown?.intro),
    levels: { near: get(shown?.levels.near), atom: get(shown?.levels.atom) },
    keys: { ribosome: get(shown?.keys.ribosome), pore: get(shown?.keys.pore) },
    notes: list(shown?.notes ?? []),
    sizes: list(shown?.sizes ?? []),
  }
}
