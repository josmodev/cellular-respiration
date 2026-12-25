// «Fremhev tema» (panelet «Lag»): veiene i én familie fremheves, resten tones ned, med den
// samme mekanismen som ukevalget bruker. Rene funksjoner uten Svelte.
//
// Familien til en vei står på området den har i layout/world.yaml (`family`). Grupperingen
// er redaksjonell, for oversiktens skyld, og ikke foreleserens inndeling.
//
// Tema og moduluke samtidig (én regel): fremhevet er det som hører til begge. Båndet under
// linjen har temaets farge, og moduluken demper videre: en vei i temaet fra en annen uke er
// tonet ned som alt annet. Med «til og med» står ukeflagget som før.
import type { MapLayout } from '../derive/layout'
import type { Graph } from '../model/graph'
import type { RouteFamily } from '../model/schema'
import type { Flow } from './view'
import { type MapMarks, pathwayFlows, type RouteEmphasis } from './week'

/** Familien hver vei med område hører til (vei-id → familie), fra layout/world.yaml. */
export function pathwayFamilies(graph: Graph): Map<string, RouteFamily> {
  const out = new Map<string, RouteFamily>()
  for (const zone of graph.layout.world?.zones ?? []) {
    if (zone.family && !out.has(zone.pathway)) out.set(zone.pathway, zone.family)
  }
  return out
}

/**
 * Det et tema fremhever i nivået «vei» og innover: trinnene som er tegnet i en vei i
 * familien, og trinn fra andre veier som en tegnet vei i familien bruker (i den veiens
 * retning, som et lånt trinn i ukevalget). Stasjonene er de de fremhevede trinnene går
 * mellom.
 */
export function familyMarks(graph: Graph, map: MapLayout, family: RouteFamily): MapMarks {
  const families = pathwayFamilies(graph)
  const pathways = new Set<string>()
  for (const [id, f] of families) if (f === family) pathways.add(id)
  return pathwayMarks(graph, map, pathways)
}

/** Det samme for et vilkårlig utvalg av veier («Fremhev vev»). */
export function pathwayMarks(
  graph: Graph,
  map: MapLayout,
  pathways: ReadonlySet<string>,
): MapMarks {
  const used = pathwayFlows(graph, map, pathways)
  const reactions = new Set<string>()
  const borrowed = new Map<string, Flow>()
  for (const edge of map.edges) {
    if (pathways.has(edge.pathway)) reactions.add(edge.reaction)
    else {
      const flow = used.get(edge.reaction)
      if (flow === undefined) continue
      reactions.add(edge.reaction)
      borrowed.set(edge.reaction, flow)
    }
  }
  return {
    ...nodesOf(map, reactions),
    reactions,
    pathways: new Set(pathways),
    compartments: new Set(),
    borrowed,
  }
}

/** Stasjonene (og stoffene på dem) som minst ett av trinnene går til eller fra. */
function nodesOf(
  map: MapLayout,
  reactions: ReadonlySet<string>,
): Pick<MapMarks, 'nodes' | 'metabolites'> {
  const nodes = new Set<string>()
  const metabolites = new Set<string>()
  for (const edge of map.edges) {
    if (!reactions.has(edge.reaction)) continue
    for (const key of edge.nodes) {
      nodes.add(key)
      const node = map.nodes.get(key)
      if (node) metabolites.add(node.metabolite)
    }
  }
  return { nodes, metabolites }
}

/**
 * Ukevalget og temaet sammen: fremhevet er det som er fremhevet av begge. Et trinn som er
 * lånt i ukevalget, tegnes i ukens retning, ellers i temaets. Er bare ett av dem på, er
 * svaret det ene.
 */
export function combineMarks(
  map: MapLayout,
  week: MapMarks | null,
  family: MapMarks | null,
): MapMarks | null {
  if (!week || !family) return week ?? family
  const reactions = new Set([...week.reactions].filter((id) => family.reactions.has(id)))
  const borrowed = new Map<string, Flow>()
  for (const id of reactions) {
    const flow = week.borrowed.get(id) ?? family.borrowed.get(id)
    if (flow !== undefined) borrowed.set(id, flow)
  }
  return {
    ...nodesOf(map, reactions),
    reactions,
    pathways: new Set([...week.pathways].filter((id) => family.pathways.has(id))),
    compartments: new Set([...week.compartments].filter((id) => family.compartments.has(id))),
    borrowed,
  }
}

/**
 * Fremhevingen av hver vei i nivået «celle» med et tema: vei-id → { on, flagWeek }. `week`
 * er fremhevingen for ukevalget (routeEmphasis), eller null uten. Med begge er veien på når
 * den er det i begge, og flagget er ukens.
 */
export function familyEmphasis(
  graph: Graph,
  family: RouteFamily | null,
  week: ReadonlyMap<string, RouteEmphasis> | null,
): Map<string, RouteEmphasis> | null {
  if (!family) return week ? new Map(week) : null
  const families = pathwayFamilies(graph)
  return pathwayEmphasis(graph, (id) => families.get(id) === family, week)
}

/** Det samme for et vilkårlig utvalg av veier («Fremhev vev»). */
export function pathwayEmphasis(
  graph: Graph,
  chosen: (pathway: string) => boolean,
  week: ReadonlyMap<string, RouteEmphasis> | null,
): Map<string, RouteEmphasis> {
  const out = new Map<string, RouteEmphasis>()
  for (const id of graph.pathways.keys()) {
    const inFamily = chosen(id)
    const byWeek = week ? week.get(id) : undefined
    const on = inFamily && (week === null || byWeek?.on === true)
    out.set(id, { on, flagWeek: on ? (byWeek?.flagWeek ?? null) : null })
  }
  return out
}

/** Det en vei faller utenfor når den er tonet ned av ukevalget, temaet eller begge. */
export interface EmphasisMiss {
  week: boolean
  family: boolean
}

/**
 * Hva veiene i `members` (en vei med området sitt, eller veiene i fokus) faller utenfor,
 * eller null når minst én av dem er fremhevet, eller når verken tema eller ukevalg er på.
 * Samme regel som familyEmphasis: fremhevet er det som er i temaet og i uken. Er ingen av
 * veiene i temaet, faller de utenfor temaet; er ingen i uken, utenfor ukevalget. Står noen i
 * temaet og andre i uken, men ingen i begge, faller de utenfor begge sammen.
 */
export function emphasisMiss(
  families: ReadonlyMap<string, RouteFamily>,
  members: Iterable<string>,
  family: RouteFamily | null,
  week: ReadonlyMap<string, RouteEmphasis> | null,
): EmphasisMiss | null {
  return choiceMiss(family ? (id) => families.get(id) === family : null, members, week)
}

/** Det samme for et vilkårlig utvalg av veier («Fremhev vev»), eller null uten noe utvalg. */
export function choiceMiss(
  chosen: ((pathway: string) => boolean) | null,
  members: Iterable<string>,
  week: ReadonlyMap<string, RouteEmphasis> | null,
): EmphasisMiss | null {
  if (!chosen && !week) return null
  const ids = [...members]
  const inFamily = (id: string) => chosen === null || chosen(id)
  const inWeek = (id: string) => week === null || week.get(id)?.on === true
  if (ids.some((id) => inFamily(id) && inWeek(id))) return null
  const familyMiss = chosen !== null && !ids.some(inFamily)
  const weekMiss = week !== null && !ids.some(inWeek)
  if (!familyMiss && !weekMiss) return { week: true, family: true }
  return { week: weekMiss, family: familyMiss }
}
