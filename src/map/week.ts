// Ukevisningen på kartet: hva som fremheves og hva som tones ned når en moduluke er
// valgt, og oppsummeringen av hva uken inneholder. Rene funksjoner. Hvilke uker noe
// hører til, regnes ut i src/derive/moduleWeeks.ts.
//
// Reglene for kartet:
//   trinn (pil)    fremhevet når reaksjonen hører til en uke filteret dekker, eller en
//                  støtteuke filteret dekker markerer den. Et trinn fra en annen uke er
//                  også fremhevet når en TEGNET vei i ukevalget bruker det: da tegnes det
//                  i den retningen den veien går (glykolysens reversible trinn peker
//                  oppover i moduluke 14, der glukoneogenesen bruker dem baklengs).
//                  Ellers nedtonet (hul pil).
//   stasjon        fremhevet når minst ett fremhevet trinn går til eller fra den.
//   vei            (veikort, reservert område, veinavn) fremhevet når veien hører til en
//                  uke filteret dekker.
//   stubb          fremhevet når veien den fører til, er det.
//   kompartment    markert når en støtteuke filteret dekker nevner det (plasmamembranen).
// Ingenting skjules, og alt kan fortsatt velges.
import { type Box, boxesOverlap, fitText, type MapLayout } from '../derive/layout'
import {
  matchedWeek,
  pathwayInFilter,
  pathwaysInFilter,
  reactionInFilter,
  supportReactions,
  type WeekFilter,
  weekIndex,
  type WeekIndex,
  weekMatches,
  type WeekPathway,
  weeksOf,
} from '../derive/moduleWeeks'
import { type Graph, reactionOnMap } from '../model/graph'
import type { Compartment, ModuleWeek, Reaction } from '../model/schema'
import type { EdgeState, Flow } from './view'

/** Det som er fremhevet på kartet for ett ukevalg. Alt annet er tonet ned. */
export interface WeekMarks {
  filter: WeekFilter
  /** Reaksjons-id-ene som er fremhevet, blant dem som er tegnet på kartet. */
  reactions: ReadonlySet<string>
  /** Vei-id-ene som er fremhevet (alle veier, også de som bare har et reservert område). */
  pathways: ReadonlySet<string>
  /** Nodenøklene til stasjonene som er fremhevet. */
  nodes: ReadonlySet<string>
  /** Metabolitt-id-ene til de fremhevede stasjonene (til de stiplede kopiene). */
  metabolites: ReadonlySet<string>
  /** Kompartment-id-ene som er markert. */
  compartments: ReadonlySet<string>
  /**
   * Trinn fra en annen uke som en tegnet vei i ukevalget bruker (de står også i
   * `reactions`): reaksjons-id → retningen pilen tegnes i.
   */
  borrowed: ReadonlyMap<string, Flow>
}

/**
 * Retningen hvert tegnet trinn går i for et sett tegnede veier, sett i forhold til slik
 * pilen er tegnet: `reverse` når veiene kjører trinnet motsatt av veien som tegnet det,
 * og `none` når veiene er uenige (malat ⇌ oksaloacetat går én vei i malat-aspartat-
 * skyttelen og den andre i glukoneogenesen). Bare trinn minst én av veiene bruker, er med.
 */
export function pathwayFlows(
  graph: Graph,
  map: MapLayout,
  pathwayIds: Iterable<string>,
): Map<string, Flow> {
  const drawnAs = new Map(map.edges.map((edge) => [edge.reaction, edge.dir]))
  const flows = new Map<string, Flow>()
  for (const id of pathwayIds) {
    const pathway = graph.pathways.get(id)
    if (pathway?.status !== 'active') continue
    for (const step of pathway.steps) {
      const drawn = drawnAs.get(step.reaction)
      if (drawn === undefined) continue
      const flow: Flow = step.dir === drawn ? 'forward' : 'reverse'
      const seen = flows.get(step.reaction)
      flows.set(step.reaction, seen === undefined || seen === flow ? flow : 'none')
    }
  }
  return flows
}

/** Hva ukevalget fremhever på dette kartet. Null uten filter: da er ingenting tonet ned. */
export function weekMarks(
  graph: Graph,
  map: MapLayout,
  filter: WeekFilter | null,
): WeekMarks | null {
  if (!filter) return null
  const index = weekIndex(graph)
  const reactions = new Set<string>()
  const nodes = new Set<string>()
  const metabolites = new Set<string>()
  const pathways = new Set<string>()
  for (const id of graph.pathways.keys()) {
    if (pathwayInFilter(index, id, filter)) pathways.add(id)
  }
  // Trinnene de tegnede veiene i ukevalget bruker, med retningen veiene går.
  const used = pathwayFlows(graph, map, pathways)
  const borrowed = new Map<string, Flow>()
  for (const edge of map.edges) {
    if (!reactionInFilter(index, edge.reaction, filter)) {
      const flow = used.get(edge.reaction)
      if (flow === undefined) continue
      borrowed.set(edge.reaction, flow)
    }
    reactions.add(edge.reaction)
    for (const key of edge.nodes) {
      nodes.add(key)
      const node = map.nodes.get(key)
      if (node) metabolites.add(node.metabolite)
    }
  }
  const compartments = new Set<string>()
  for (const [id, weeks] of index.compartments) {
    if (weekMatches(weeks, filter)) compartments.add(id)
  }
  return { filter, reactions, pathways, nodes, metabolites, compartments, borrowed }
}

const DIMMED: EdgeState = { dimmed: true }

/**
 * Tilstanden hver pil tegnes i: trinn utenfor ukevalget er nedtonet (pilsystemets hule
 * form), og et trinn fra en annen uke som en tegnet vei i ukevalget bruker, tegnes i den
 * veiens retning. Tom uten filter. Brukes som `states` i buildEdgeViews.
 */
export function weekEdgeStates(map: MapLayout, marks: WeekMarks | null): Map<string, EdgeState> {
  const states = new Map<string, EdgeState>()
  if (!marks) return states
  for (const edge of map.edges) {
    if (!marks.reactions.has(edge.reaction)) states.set(edge.reaction, DIMMED)
    else {
      const flow = marks.borrowed.get(edge.reaction)
      if (flow !== undefined && flow !== 'forward') states.set(edge.reaction, { flow })
    }
  }
  return states
}

/**
 * Tilstanden hver pil tegnes i mens en tegnet vei er valgt: veiens egne trinn i den
 * retningen veien går (glukoneogenesen bruker sju av glykolysens trinn baklengs, og da
 * peker det store pilhodet oppover), og alle andre trinn nedtonet. Slik ser man hele
 * veien og retningen den går, også der den deler spor med en annen vei. Tom for en vei
 * som ikke er tegnet: den har ingen egne piler å vise.
 */
export function pathwayEdgeStates(
  graph: Graph,
  map: MapLayout,
  pathwayId: string | null,
): Map<string, EdgeState> {
  const states = new Map<string, EdgeState>()
  const pathway = pathwayId === null ? undefined : graph.pathways.get(pathwayId)
  if (pathway?.status !== 'active') return states
  const flows = pathwayFlows(graph, map, [pathway.id])
  if (flows.size === 0) return states
  for (const edge of map.edges) {
    const flow = flows.get(edge.reaction)
    if (flow === undefined) states.set(edge.reaction, DIMMED)
    else if (flow !== 'forward') states.set(edge.reaction, { flow })
  }
  return states
}

/** Hvordan én vei står i nivået «celle» under et ukevalg (routeEmphasis). */
export interface RouteEmphasis {
  /** Veien hører til en uke filteret dekker: bånd under linjen, full styrke. */
  on: boolean
  /**
   * «Til og med»: uken veien er fra, når den er tidligere enn den valgte. Står som
   * «· uke 13» etter navnet. Null ellers (og alltid med «bare denne uken»).
   */
  flagWeek: number | null
}

/**
 * Fremhevingen av hver vei i nivået «celle» for et ukevalg: vei-id → { on, flagWeek }.
 * Alle veiene i innholdet er med. Ukene kommer fra `weekIndex` (de samme som
 * pathwaysInFilter bruker). Uten filter er alt på og ingenting har flagg.
 */
export function routeEmphasis(
  index: WeekIndex,
  filter: WeekFilter | null,
): Map<string, RouteEmphasis> {
  const out = new Map<string, RouteEmphasis>()
  for (const [id, weeks] of index.pathways) {
    if (!filter) {
      out.set(id, { on: true, flagWeek: null })
      continue
    }
    const week = matchedWeek(weeksOf(weeks), filter)
    out.set(id, {
      on: week !== null,
      flagWeek: filter.mode === 'upto' && week !== null && week < filter.week ? week : null,
    })
  }
  return out
}

/** Merket på et fremhevet veikort eller område: ukene veien hører til. */
export interface WeekTag {
  /** Alle ukene veien hører til (hoveduken og «også»), stigende. */
  weeks: readonly number[]
  /** Veien er bare «også» med i ukene filteret dekker: hoveduken ligger utenfor. */
  secondary: boolean
}

/** Merket for en vei under et ukevalg, eller null når veien ikke er fremhevet. */
export function weekTag(index: WeekIndex, pathwayId: string, filter: WeekFilter): WeekTag | null {
  const weeks = index.pathways.get(pathwayId)
  if (!weeks) return null
  const all = weeksOf(weeks)
  if (matchedWeek(all, filter) === null) return null
  return {
    weeks: all,
    secondary: weeks.primary === null || !weekMatches([weeks.primary], filter),
  }
}

/**
 * Hvor på rammen merket står: langs overkanten eller underkanten (midt på eller ved et
 * hjørne), eller midt på høyre eller venstre kant.
 */
export interface TagPlace {
  /** Midten av merket. */
  x: number
  y: number
  edge: 'top' | 'bottom' | 'right' | 'left'
  side: 'centre' | 'right' | 'left'
}

/**
 * Hvor merket med moduluken står på rammen til et område eller veikort: midt på
 * overkanten når det er fritt der, ellers ved høyre eller venstre hjørne, og så det samme
 * langs underkanten. Er alt det opptatt (små områder som står tett under hverandre, der
 * merket ville dekket navnet i naboområdet), står merket midt på høyre eller venstre
 * kant, utenfor rammen og inntil den, så det ikke dekker navnet i området. Den første
 * plassen som ikke dekker noe av `obstacles` (navn på kompartmenter, andre veikort, navn
 * i naboområder, andre merker), velges. Er ingen plass fri, velges den som dekker minst,
 * og står flere likt, den første (midt på overkanten). En plass der merket ville stukket
 * ut over `bounds` (kartflaten), er aldri med: der kunne merket havnet utenfor vinduet.
 *
 * `frame` er rammen: x fra venstre til høyre kant, og y for de to kantene merket kan stå
 * på (allerede flyttet dit midten av merket skal stå). `size` er merkets bredde og høyde,
 * og `inset` avstanden fra et hjørne til merket. Alt i samme enheter. Et merke som er
 * bredere enn rammen, kan ikke stå ved et hjørne.
 */
export function placeTag(
  frame: { x1: number; x2: number; top: number; bottom: number },
  size: { w: number; h: number },
  inset: number,
  obstacles: readonly Box[],
  bounds?: Box,
): TagPlace {
  const centre = (frame.x1 + frame.x2) / 2
  const room = (frame.x2 - frame.x1) / 2 - size.w / 2 - inset
  const sides: { x: number; side: TagPlace['side'] }[] = [{ x: centre, side: 'centre' }]
  if (room > 0) {
    sides.push({ x: centre + room, side: 'right' }, { x: centre - room, side: 'left' })
  }
  const middle = (frame.top + frame.bottom) / 2
  const candidates: TagPlace[] = [
    ...(['top', 'bottom'] as const).flatMap((edge) =>
      sides.map(({ x, side }): TagPlace => ({ x, y: frame[edge], edge, side })),
    ),
    { x: frame.x2 + size.w / 2, y: middle, edge: 'right', side: 'centre' },
    { x: frame.x1 - size.w / 2, y: middle, edge: 'left', side: 'centre' },
  ]
  /** Så mye av merket som dekker noe det skulle gått utenom (areal). */
  const covered = (candidate: TagPlace): number => {
    const box = tagBox(candidate, size)
    return obstacles.reduce((sum, obstacle) => sum + overlapArea(box, obstacle), 0)
  }
  let best = candidates[0]
  let least = Number.POSITIVE_INFINITY
  for (const candidate of candidates) {
    if (bounds && !contains(bounds, tagBox(candidate, size))) continue
    const area = covered(candidate)
    if (area === 0) return candidate
    if (area < least) {
      best = candidate
      least = area
    }
  }
  return best
}

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

function contains(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  )
}

/** Flaten et merke dekker når midten står i `at`. */
export function tagBox(at: { x: number; y: number }, size: { w: number; h: number }): Box {
  return { x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h }
}

/**
 * Den delen av `box` som ikke er dekket av noe i `obstacles`, og som får høyest `score`:
 * et rektangel inni boksen med kantene langs boksens egne kanter eller kantene på det som
 * dekker. Hele boksen når ingenting dekker den. Null når ingen fri del får en score over 0.
 *
 * Brukes for navnet i et fremhevet område som ligger delvis under et veikort: navnet
 * settes i den frie delen, så det ikke blir skåret av kortet.
 */
export function freePart(
  box: Box,
  obstacles: readonly Box[],
  score: (part: Box) => number,
): Box | null {
  const covering = obstacles.filter((obstacle) => boxesOverlap(box, obstacle))
  if (covering.length === 0) return score(box) > 0 ? box : null
  const cuts = (from: number, size: number, edges: readonly number[]): number[] =>
    [...new Set([from, from + size, ...edges.filter((e) => e > from && e < from + size)])].sort(
      (a, b) => a - b,
    )
  const xs = cuts(
    box.x,
    box.w,
    covering.flatMap((o) => [o.x, o.x + o.w]),
  )
  const ys = cuts(
    box.y,
    box.h,
    covering.flatMap((o) => [o.y, o.y + o.h]),
  )
  let best: Box | null = null
  let bestScore = 0
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      for (let m = 0; m < ys.length; m++) {
        for (let n = m + 1; n < ys.length; n++) {
          const part = { x: xs[i], y: ys[m], w: xs[j] - xs[i], h: ys[n] - ys[m] }
          if (covering.some((obstacle) => boxesOverlap(part, obstacle))) continue
          const value = score(part)
          if (value > bestScore) {
            best = part
            bestScore = value
          }
        }
      }
    }
  }
  return best
}

/** Navnet i et område slik det tegnes: linjene, skriften og plassen, i verdensenheter. */
export interface ZoneLabel {
  lines: string[]
  fontSize: number
  /** Midten av navnet. */
  x: number
  y: number
  /** Navnet står på høykant (området er høyt og smalt). */
  rotated: boolean
  /** Flaten navnet dekker (et romslig anslag). */
  box: Box
}

/** Flaten et navn dekker når det står midt i (x, y). Bredden er et romslig anslag. */
export function labelBoxOf(
  lines: readonly string[],
  fontSize: number,
  x: number,
  y: number,
  rotated: boolean,
): Box {
  const longest = Math.max(...lines.map((line) => [...line].length), 1) * fontSize * 0.58
  const tall = lines.length * fontSize * 1.2
  const [w, h] = rotated ? [tall, longest] : [longest, tall]
  return { x: x - w / 2, y: y - h / 2, w, h }
}

/**
 * Navnet i et område ukevalget fremhever. Det får skriften `wanted` så langt området har
 * plass til det, og ikke bredere enn området: et navn som stikker ut, blir skåret av
 * veikortet ved siden av. Bare når navnet ellers ville blitt mindre enn `minFont` (den
 * minste lesbare skriften), får det stikke inntil en firedel ut, i akkurat den skriften.
 * Ligger et veikort (`cards`) over en del av området, settes navnet i den frie delen,
 * brutt på nytt etter plassen der. Null når ingen del er fri.
 *
 * `zone` er området slik det er regnet ut i buildZoneViews (med `emphasis`: navnet brutt
 * for hele området). `maxFont` er den største skriften navnet får. Alt i verdensenheter.
 */
export function litZoneLabel(
  zone: {
    name: string
    box: Box
    labelAt: { x: number; y: number }
    rotated: boolean
    emphasis: { lines: string[]; fontSize: number }
  },
  cards: readonly Box[],
  wanted: number,
  minFont: number,
  maxFont: number,
): ZoneLabel | null {
  /** Skriften navnet får i en flate: det som fyller den, økt til `wanted` når det er plass. */
  const sized = (
    fitted: { lines: string[]; fontSize: number },
    along: number,
    across: number,
  ): number => {
    const longest = Math.max(...fitted.lines.map((line) => [...line].length), 1)
    const room = Math.min(along / (longest * 0.58), (across * 0.9) / (fitted.lines.length * 1.2))
    const within = Math.max(fitted.fontSize, Math.min(wanted, room))
    if (within >= minFont) return within
    const stretched = Math.min(
      (along * 1.25) / (longest * 0.58),
      (across * 0.9) / (fitted.lines.length * 1.2),
    )
    return stretched >= minFont ? minFont : within
  }
  const inPart = (part: Box) => {
    const rotated = part.h > part.w * 2.5
    const [along, across] = rotated ? [part.h, part.w] : [part.w, part.h]
    const fitted = fitText(zone.name, along, across, 3, maxFont)
    return { rotated, lines: fitted.lines, fontSize: sized(fitted, along, across) }
  }
  // Flere frie deler kan gi full skrift. Da vinner den største.
  const part = freePart(
    zone.box,
    cards,
    (candidate) => Math.min(inPart(candidate).fontSize, wanted) + candidate.w * candidate.h * 1e-9,
  )
  if (!part) return null
  if (part === zone.box) {
    const [along, across] = zone.rotated ? [zone.box.h, zone.box.w] : [zone.box.w, zone.box.h]
    const fontSize = sized(zone.emphasis, along, across)
    const { lines } = zone.emphasis
    const { x, y } = zone.labelAt
    return {
      lines,
      fontSize,
      x,
      y,
      rotated: zone.rotated,
      box: labelBoxOf(lines, fontSize, x, y, zone.rotated),
    }
  }
  const { rotated, lines, fontSize } = inPart(part)
  const x = part.x + part.w / 2
  const y = part.y + part.h / 2
  return { lines, fontSize, x, y, rotated, box: labelBoxOf(lines, fontSize, x, y, rotated) }
}

/* ---------- oppsummeringen ---------- */

/** Én vei i oppsummeringen. */
export interface WeekSummaryPathway extends WeekPathway {
  /** Veien har et reservert område eller er tegnet, så den kan vises på kartet. */
  onMap: boolean
}

/** Ett trinn en støtteuke markerer. */
export interface WeekSummaryStep {
  reaction: Reaction
  /** Navnet som vises: enzymet når trinnet har et, ellers reaksjonen. */
  name: string
  /** Enzymets id når navnet er et enzymnavn (skjules med «Skjul navn»). */
  enzymeId: string | null
}

export interface WeekSummary {
  filter: WeekFilter
  /** Innføringen for uken i content/module-weeks.yaml. Bare for «bare denne». */
  entry: ModuleWeek | null
  /** Veiene som er tegnet på kartet (status active). */
  drawn: WeekSummaryPathway[]
  /** Veiene som ikke er tegnet ennå (drafted og planned). */
  undrawn: WeekSummaryPathway[]
  /** Trinn på kartet som en støtteuke markerer. Bare for «bare denne». */
  steps: WeekSummaryStep[]
  /** Kompartmentene som er markert. */
  compartments: Compartment[]
  /** Sant når noe på kartet kan vises med «vis området». */
  hasArea: boolean
}

/**
 * Hva ukevalget inneholder: veiene som er tegnet, veiene som ikke er tegnet ennå, og for
 * en støtteuke trinnene og kompartmentene den markerer. En tom oppsummering er et ærlig
 * svar: uken har ikke noe på kartet.
 */
export function weekSummary(graph: Graph, map: MapLayout, filter: WeekFilter): WeekSummary {
  const marks = weekMarks(graph, map, filter)
  const zoned = new Set(map.zones.map((zone) => zone.pathway))
  const drawnPathways = new Set(map.edges.map((edge) => edge.pathway))
  const hits = pathwaysInFilter(graph, filter).map((hit) => ({
    ...hit,
    onMap: zoned.has(hit.pathway.id) || drawnPathways.has(hit.pathway.id),
  }))
  const only = filter.mode === 'only'
  const steps: WeekSummaryStep[] = []
  if (only) {
    for (const id of supportReactions(graph, filter.week)) {
      const reaction = graph.reactions.get(id)
      if (!reaction || !reactionOnMap(graph, id)) continue
      const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      steps.push({
        reaction,
        name: enzyme?.name.nb ?? reaction.name.nb,
        enzymeId: enzyme?.id ?? null,
      })
    }
  }
  const compartments = [...(marks?.compartments ?? [])]
    .map((id) => graph.compartments.get(id))
    .filter((c): c is Compartment => c !== undefined)
  return {
    filter,
    entry: only ? (graph.moduleWeeks.get(filter.week) ?? null) : null,
    drawn: hits.filter((hit) => hit.pathway.status === 'active'),
    // De som har et område på kartet står først: det er dem man ser markert.
    undrawn: [
      ...hits.filter((hit) => hit.pathway.status !== 'active' && hit.onMap),
      ...hits.filter((hit) => hit.pathway.status !== 'active' && !hit.onMap),
    ],
    steps,
    compartments,
    hasArea: hits.some((hit) => hit.onMap) || steps.length > 0,
  }
}

/** Det «vis området» tilpasser kartet til. */
export interface WeekArea {
  /** Veiene som er tegnet (status active): de vises i nivået «vei» når de får plass der. */
  drawn: string[]
  /** Veiene som bare har et reservert område: de vises i nivået «celle». */
  zones: string[]
  /** Trinnene en støtteuke markerer. */
  reactions: string[]
}

/**
 * Det «vis området» tilpasser kartet til: veiene med plass på kartet, og de markerte
 * trinnene. En vei som ikke er tegnet, står bare med området sitt, også når den deler
 * trinn med en tegnet vei (glukoneogenesen bruker trinn fra glykolysen baklengs). Ellers
 * ville en uke der ingenting er tegnet, blitt vist som en annen ukes vei, helt nedtonet.
 */
export function weekArea(summary: WeekSummary): WeekArea {
  return {
    drawn: summary.drawn.filter((hit) => hit.onMap).map((hit) => hit.pathway.id),
    zones: summary.undrawn.filter((hit) => hit.onMap).map((hit) => hit.pathway.id),
    reactions: summary.steps.map((step) => step.reaction.id),
  }
}

/* ---------- tekst ---------- */

/** «moduluke 14», «moduluke 14 og 15», «moduluke 11, 13 og 14». */
export function weeksLabel(weeks: readonly number[]): string {
  if (weeks.length === 0) return ''
  if (weeks.length === 1) return `moduluke ${weeks[0]}`
  return `moduluke ${weeks.slice(0, -1).join(', ')} og ${weeks[weeks.length - 1]}`
}
