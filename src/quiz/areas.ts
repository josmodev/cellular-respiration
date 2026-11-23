// Kobler innholdet på kartet til områdene i «Øv». En reaksjon hører til området som har
// en vei den er trinn i. Står den i veier fra flere områder, vinner området som står
// først i content/questions/areas.yaml.
//
// Modulukene kommer fra samme sted som ukevisningen på kartet og i banearket bruker:
// `moduleWeek` på kildene og `moduleWeeks` på veiene, regnet ut i
// src/derive/moduleWeeks.ts. `moduleWeek` på området er bare navnet på uken området
// foreleses i, og reserven for det som ikke viser til noen forelesning med moduluke.
import { weekIndex, weekMatches, type Weeks, weeksOf } from '../derive/moduleWeeks'
import { type Graph, hasContent, pathwaysOfReaction } from '../model/graph'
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
  /**
   * vei-id → moduluken oppgaver om veien regnes til (se `earliestWeek`). Bare veier som
   * står i et område.
   */
  weekOfPathway: ReadonlyMap<string, number>
  /**
   * reaksjons-id → moduluken oppgaver om trinnet regnes til (se `practiceWeekOfReaction`).
   * Bare trinn i et område.
   */
  weekOfReaction: ReadonlyMap<string, number>
}

/**
 * Moduluken en oppgave regnes til i pensumfilteret: den tidligste av ukene innføringen
 * hører til (hoveduken og ukene den uttrykkelig er satt opp i). Det er samme regel som
 * «til og med» i ukevisningen på kartet: noe er med når en av ukene dets er dekket.
 * Støtteukene (membrantransport i moduluke 11, enzymregulering i moduluke 12) er ikke
 * med her: de markerer hvor et prinsipp brukes, ikke når trinnet er forelest.
 *
 * Viser ingen kilde til en forelesning med moduluke, brukes `fallback` (områdets uke).
 */
export function earliestWeek(weeks: Weeks | undefined, fallback: number): number {
  const all = weeks ? weeksOf(weeks) : []
  return all.length > 0 ? all[0] : fallback
}

/**
 * Moduluken oppgaver om et trinn regnes til. Som regel uken kildene gir trinnet
 * (`earliestWeek`). Unntaket er et trinn der hver vei med innhold det står i, har en
 * uttrykkelig moduluke (`moduleWeeks`): da gjelder den tidligste av veienes uker, ikke
 * uken til lysbildet trinnet viser til.
 *
 * Overstyringen på veien er en vurdering av når stoffet foreleses, og den vet mer enn
 * kildelisten. Trinn i β-oksidasjonen (`primary: 14`, `also: [15]`) øves slik fra
 * moduluke 14. «Øv» kan være strengere enn kartet, men aldri rausere: uken er alltid en
 * av ukene kartet markerer trinnet i (docs/innholdsguide.md, «Moduluker i Øv»).
 * Fettsyresyntesen var eksempelet her så lenge den var et læreboktillegg med
 * overstyring. Nå har den egen forelesning i moduluke 15 først i kildene, uten
 * overstyring, og kart og «Øv» er enige.
 */
export function practiceWeekOfReaction(
  graph: Graph,
  reactionId: string,
  weeks: Weeks | undefined,
  fallback: number,
): number {
  const overrides: number[] = []
  let all = true
  for (const hit of pathwaysOfReaction(graph, reactionId)) {
    if (!hasContent(hit.pathway)) continue
    const override = hit.pathway.moduleWeeks
    if (override) overrides.push(override.primary, ...override.also)
    else all = false
  }
  if (all && overrides.length > 0) return Math.min(...overrides)
  return earliestWeek(weeks, fallback)
}

/**
 * Sant når noe fra moduluke `week` er med i pensum «til og med moduluke `uptoWeek`».
 * Null = alt som er lagt inn. Regelen er ukevisningens egen (`weekMatches` med modusen
 * «til og med»), så «Øv» og kartet aldri kan mene to ting med «til og med».
 */
export function inPensum(week: number, uptoWeek: number | null): boolean {
  return weekMatches([week], uptoWeek === null ? null : { week: uptoWeek, mode: 'upto' })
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

  const derived = weekIndex(graph)
  const weekOfPathway = new Map<string, number>()
  for (const [pathwayId, area] of ofPathway) {
    weekOfPathway.set(pathwayId, earliestWeek(derived.pathways.get(pathwayId), area.moduleWeek))
  }
  const weekOfReaction = new Map<string, number>()
  for (const [reactionId, area] of ofReaction) {
    weekOfReaction.set(
      reactionId,
      practiceWeekOfReaction(graph, reactionId, derived.reactions.get(reactionId), area.moduleWeek),
    )
  }
  return { areas, byId, ofPathway, ofReaction, unassigned, weekOfPathway, weekOfReaction }
}
