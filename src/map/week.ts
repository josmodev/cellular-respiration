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
//   vei            (linjen og navnet i nivået «celle», veinavnet i nivået «vei») fremhevet
//                  når veien hører til en uke filteret dekker (routeEmphasis).
//   stubb          fremhevet når veien den fører til, er det.
//   kompartment    markert når en støtteuke filteret dekker nevner det (plasmamembranen).
// Ingenting skjules, og alt kan fortsatt velges.
import type { MapLayout } from '../derive/layout'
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

/**
 * Det som er fremhevet på kartet: for et ukevalg (WeekMarks), et tema (src/map/family.ts)
 * eller begge (combineMarks). Alt annet er tonet ned.
 */
export interface MapMarks {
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

/** Det som er fremhevet på kartet for ett ukevalg. Alt annet er tonet ned. */
export interface WeekMarks extends MapMarks {
  filter: WeekFilter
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
export function weekEdgeStates(map: MapLayout, marks: MapMarks | null): Map<string, EdgeState> {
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
