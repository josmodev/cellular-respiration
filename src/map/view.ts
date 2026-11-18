// Gjør det plasserte kartet (src/derive/layout.ts) om til det komponentene tegner:
// kant for kant og stasjon for stasjon, med tekster og mål regnet ut på forhånd.
// Ingen Svelte her, og ingen biokjemi: alt slås opp i grafen.
import { ledgerEntries, pathwayLedger } from '../derive/energy'
import {
  type Box,
  boxesOverlap,
  cofactorArc,
  type CofactorArc,
  cofactorBoxes,
  enzymeBlock,
  type EnzymeBlock,
  enzymeBlockBox,
  fitText,
  GLYPH,
  type LabelPlacement,
  type MapLayout,
  type PlacedEdge,
  type PlacedGhost,
  type PlacedNode,
  type PlacedPort,
  portLabelPlacement,
  stationBox,
  stationLabelPlacement,
  STRUCTURE,
  structureCaptionBox,
  type StructurePlacement,
  structurePlacement,
  textWidth,
  unionBox,
} from '../derive/layout'
import { type Graph, pathwaySteps, reactionsOfEnzyme } from '../model/graph'
import { shortName } from '../model/names'
import type {
  Compartment,
  Enzyme,
  Metabolite,
  Pathway,
  Reaction,
  Regulation,
} from '../model/schema'
import type { EntityRef } from '../store/app.svelte'
import { type Box as StructureBox, structureBox } from '../structure/geometry'
import { type ComplexGlyph, complexGlyph } from './complex'
import { getStructure } from '../structure/load'
import type { Structure } from '../structure/schema'
import {
  blockRing,
  chipLabel,
  chipWidth,
  enzymeLines,
  enzymeLineWidths,
  participantsText,
  stationTexts,
  stationTextWidth,
} from './labels'
import { formatCoefficient } from './nb'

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

export interface EdgeView {
  edge: PlacedEdge
  reaction: Reaction
  enzyme: Enzyme | null
  irreversible: boolean
  rateLimiting: boolean
  /** Trinnet går flere ganger per enhet: tegnes som dobbeltspor. */
  multiple: boolean
  /** Radius (etikettenheter) på stasjonene i hver ende, så pilspissene stopper utenfor. */
  fromRadius: number
  toRadius: number
  branchRadius: number[]
  /** Enzymnavnet, linje for linje. Tom når reaksjonen ikke har enzym. */
  lines: string[]
  block: EnzymeBlock | null
  chips: ChipView[]
  arc: CofactorArc | null
  /** Tegnet for et multienzymkompleks (delenzymene på sporet), eller null. */
  complex: ComplexGlyph | null
  /** Sidestoffene som brukes og dannes, som tekst ved kofaktorbuen. */
  inText: string
  outText: string
  /** «Trinn 3: fosforylering av …» */
  ariaLabel: string
  /** «Trinn 3», for når navn er skjult og reaksjonsnavnet ville røpe dem. */
  stepLabel: string
}

/** Strukturformelen ved en stasjon på innerste zoomnivå. */
export interface StationStructure {
  data: Structure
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
  radius: number
  placement: LabelPlacement
  ghost: boolean
  /** Bare for stasjoner med strukturformel. En stiplet kopi (ghost) har ingen. */
  structure: StationStructure | null
}

export interface PortView {
  port: PlacedPort
  pathway: Pathway | undefined
  placement: LabelPlacement
}

export interface ZoneView {
  pathway: Pathway
  box: Box
  /** Planlagt vei: stiplet ramme med navnet inni. */
  planned: boolean
  /** Der navnet står (verdenskoordinater). */
  labelAt: { x: number; y: number }
  /** Boksen navnet fyller (verdenskoordinater), til kollisjonssjekk mot veikortene. */
  labelBox: Box
  lines: string[]
  fontSize: number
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
  name: string
}

function radiusOf(node: PlacedNode | undefined): number {
  return node?.hub ? GLYPH.hubRadius : GLYPH.stationRadius
}

export function buildEdgeViews(graph: Graph, map: MapLayout): EdgeView[] {
  const views: EdgeView[] = []
  const stationIds = new Set([...map.nodes.values(), ...map.ghosts].map((n) => n.metabolite))
  for (const edge of map.edges) {
    const step = pathwaySteps(graph, edge.pathway).find((s) => s.reaction.id === edge.reaction)
    if (!step) continue
    const { reaction, enzyme } = step
    const lines = enzyme ? enzymeLines(enzyme) : []
    const labels = reaction.regulation.map((r) => chipLabel(graph, r))
    const block =
      lines.length > 0
        ? enzymeBlock(edge.normal, enzymeLineWidths(lines), labels.map(chipWidth), blockRing(edge))
        : null
    const chips: ChipView[] = []
    block?.chipRows.forEach((row, r) => {
      for (const chip of row) {
        const regulation = reaction.regulation[chip.index]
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
    const inText = participantsText(graph, step.coSubstrates)
    const outText = participantsText(graph, step.coProducts)
    views.push({
      edge,
      reaction,
      enzyme,
      irreversible: !reaction.reversible,
      rateLimiting: reaction.flags.includes('rate-limiting'),
      multiple: edge.times !== 1,
      fromRadius: radiusOf(map.nodes.get(edge.from)),
      toRadius: radiusOf(map.nodes.get(edge.to)),
      branchRadius: edge.branches.map((b) => radiusOf(map.nodes.get(b.node))),
      lines,
      block,
      chips,
      arc: inText || outText ? cofactorArc(edge) : null,
      complex: complexGlyph(edge, enzyme),
      inText,
      outText,
      ariaLabel: `Trinn ${edge.number}: ${reaction.name.nb}`,
      stepLabel: `Trinn ${edge.number}`,
    })
  }
  return views
}

/**
 * Plassen en strukturformel trenger i bindingslengder, uansett detaljnivå: med og uten
 * karbonnumre (egne og heksosens) og med fosfatgruppene fullt ut eller forkortet.
 * Kartet holder av denne boksen, slik at ingenting flytter seg når detaljene skifter.
 */
export function structureReservedBox(structure: Structure): StructureBox {
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const compactPhosphate of [false, true]) {
    for (const numbering of ['own', 'origin'] as const) {
      for (const showNumbers of [false, true]) {
        const box = structureBox(structure, { compactPhosphate, numbering, showNumbers })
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
  const reserved = structureReservedBox(data)
  const placement = structurePlacement(
    node,
    reserved.width * STRUCTURE.bond,
    reserved.height * STRUCTURE.bond,
  )
  return {
    data,
    placement,
    origin: {
      x: placement.box.x - reserved.x * STRUCTURE.bond,
      y: placement.box.y - reserved.y * STRUCTURE.bond,
    },
  }
}

function stationView(graph: Graph, node: PlacedNode, ghostIndex?: number): StationView[] {
  const metabolite = graph.metabolites.get(node.metabolite)
  if (!metabolite) return []
  const ghost = ghostIndex !== undefined
  return [
    {
      key: ghost ? `ghost:${node.owner}:${ghostIndex}:${node.key}` : node.key,
      node,
      metabolite,
      ...stationTexts(metabolite),
      radius: radiusOf(node),
      placement: stationLabelPlacement(node),
      ghost,
      structure: ghost ? null : stationStructure(node),
    },
  ]
}

export function buildStationViews(graph: Graph, map: MapLayout): StationView[] {
  return [
    ...[...map.nodes.values()].flatMap((node) => stationView(graph, node)),
    ...map.ghosts.flatMap((ghost: PlacedGhost) => stationView(graph, ghost, ghost.index)),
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

/* ---------- tegningene som hører til det som er valgt ---------- */

/** En stasjon som har strukturformel. */
export type DrawnStation = StationView & { structure: StationStructure }

/**
 * Stasjonene med strukturformel som hører til en innføring: for en reaksjon eller et
 * enzym hovedstoffene i trinnet (`edgeView`), for en metabolitt dens egen stasjon. En
 * metabolitt finnes på metabolitt-id, ikke på nodenøkkel, for nøkkelen kan også bære
 * kompartmentet (`pyruvate@matrix`).
 */
export function selectionDrawings(
  stations: readonly StationView[],
  edgeView: EdgeView | undefined,
  ref: EntityRef,
  near?: { x: number; y: number },
): DrawnStation[] {
  const wanted = (s: StationView) =>
    edgeView
      ? edgeView.edge.nodes.includes(s.node.key)
      : ref.kind === 'metabolite' && s.metabolite.id === ref.id
  const drawn = stations.filter((s): s is DrawnStation => s.structure !== null && wanted(s))
  if (edgeView || drawn.length <= 1) return drawn
  // En metabolitt med flere stasjoner (pyruvat i cytosol og i matriks): bare én av dem.
  const node = nearestNode(
    drawn.map((s) => s.node),
    ref.id,
    near,
  )
  return drawn.filter((s) => s.node === node)
}

/**
 * Stasjonen som velges når en metabolitt har flere: den som ligger nærmest `near`
 * (gjerne midten av vinduet), ellers den som har metabolittens id som nøkkel.
 */
function nearestNode<T extends Pick<PlacedNode, 'key' | 'x' | 'y'>>(
  nodes: readonly T[],
  id: string,
  near?: { x: number; y: number },
): T | undefined {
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
    const width = stationTextWidth(station.metabolite, true)
    boxes.push(structureCaptionBox(station.structure.placement, width, scale))
  }
  return unionBox(boxes) ?? box
}

/** Boksen rundt trinnummer, enzymnavn, reguleringsmerker og kofaktortekster for et trinn. */
export function edgeLabelsBox(view: EdgeView, scale: number): Box | null {
  const r = GLYPH.badgeRadius * scale
  const boxes: Box[] = [{ x: view.edge.mid.x - r, y: view.edge.mid.y - r, w: 2 * r, h: 2 * r }]
  if (view.block) boxes.push(enzymeBlockBox(view.edge, view.block, scale))
  boxes.push(...cofactorBoxes(view.edge, view.inText, view.outText, scale))
  return unionBox(boxes)
}

export function buildPortViews(graph: Graph, map: MapLayout): PortView[] {
  return map.ports.map((port) => ({
    port,
    pathway: graph.pathways.get(port.toPathway),
    placement: portLabelPlacement(port),
  }))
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
    .filter(({ zone }) => !zone.planned)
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

export function buildZoneViews(graph: Graph, map: MapLayout): ZoneView[] {
  const views: ZoneView[] = []
  for (const zone of map.zones) {
    const pathway = graph.pathways.get(zone.pathway)
    if (!pathway) continue
    const planned = pathway.status === 'planned'
    const rotated = zone.box.h > zone.box.w * 2.5
    const fitted = rotated
      ? fitText(pathway.name.nb, zone.box.h, zone.box.w)
      : fitText(pathway.name.nb, zone.box.w, zone.box.h)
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
      labelAt: zone.labelAt,
      labelBox: {
        x: zone.labelAt.x - labelW / 2,
        y: zone.labelAt.y - labelH / 2,
        w: labelW,
        h: labelH,
      },
      lines: fitted.lines,
      fontSize: fitted.fontSize,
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
 * metabolitt flere stasjoner, velges den som ligger nærmest `near`.
 */
export function targetOf(
  graph: Graph,
  map: MapLayout,
  ref: EntityRef,
  near?: { x: number; y: number },
): MapTarget | null {
  const edgeTarget = (reactionId: string): MapTarget | null => {
    const edge = map.edges.find((e) => e.reaction === reactionId)
    return edge ? { x: edge.mid.x, y: edge.mid.y, box: edge.box, area: false } : null
  }
  switch (ref.kind) {
    case 'reaction':
      return edgeTarget(ref.id)
    case 'enzyme': {
      for (const reaction of reactionsOfEnzyme(graph, ref.id)) {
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
