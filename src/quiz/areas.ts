// Kobler innholdet på kartet til områdene i «Øv». En reaksjon hører til området som har
// en vei den er trinn i. Står den i veier fra flere områder, vinner området som står
// først i content/questions/areas.yaml.
import { type Graph, hasContent } from '../model/graph'
import type { Pathway } from '../model/schema'
import type { Area } from './schema'

export interface AreaIndex {
  /** Områdene i filrekkefølge. */
  areas: readonly Area[]
  byId: ReadonlyMap<string, Area>
  /** vei-id → område */
  ofPathway: ReadonlyMap<string, Area>
  /** reaksjons-id → område (første område som har en vei med reaksjonen) */
  ofReaction: ReadonlyMap<string, Area>
  /** Veier med innhold som ikke står i noe område ennå. Oppgaver lages ikke for dem. */
  unassigned: readonly Pathway[]
}

export function buildAreaIndex(graph: Graph, areas: readonly Area[]): AreaIndex {
  const byId = new Map<string, Area>()
  const ofPathway = new Map<string, Area>()
  const ofReaction = new Map<string, Area>()
  for (const area of areas) {
    byId.set(area.id, area)
    for (const pathwayId of area.pathways) {
      if (!ofPathway.has(pathwayId)) ofPathway.set(pathwayId, area)
    }
  }
  for (const area of areas) {
    for (const pathwayId of area.pathways) {
      const pathway = graph.pathways.get(pathwayId)
      if (!pathway) continue
      for (const step of pathway.steps) {
        if (!ofReaction.has(step.reaction)) ofReaction.set(step.reaction, area)
      }
    }
  }
  const unassigned = [...graph.pathways.values()].filter(
    (pathway) => hasContent(pathway) && !ofPathway.has(pathway.id),
  )
  return { areas, byId, ofPathway, ofReaction, unassigned }
}
