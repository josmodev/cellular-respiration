// Eksamensnivåene: hvor godt hvert trinn på kartet må kunnes. Nivåene står i
// content/exam/depth.yaml, og alt som øves på kartet, følger dem (stair.ts). Ren logikk.
import type { AreaDepth } from '../exam/schema'
import type { Graph } from '../model/graph'
import type { Card } from './cards'
import { countsAsIrreversible } from './cards'
import type { RegulationItem } from './regulation'

/** Kunne utenat, kjenne igjen, eller bare til orientering (øves ikke). */
export type DepthLevel = 'know' | 'recognise' | 'orient'
export const DEPTH_LEVELS: readonly DepthLevel[] = ['know', 'recognise', 'orient']

export interface DepthIndex {
  areas: ReadonlyMap<string, AreaDepth>
  /** reaksjons-id → nivå */
  reactions: ReadonlyMap<string, DepthLevel>
}

export function buildDepthIndex(areas: readonly AreaDepth[]): DepthIndex {
  const reactions = new Map<string, DepthLevel>()
  for (const area of areas) {
    for (const level of DEPTH_LEVELS) for (const id of area[level]) reactions.set(id, level)
  }
  return { areas: new Map(areas.map((area) => [area.area, area])), reactions }
}

/** Nivået til et trinn. Et trinn uten nivå må kunnes, så noe nytt aldri faller stille ut. */
export function depthOf(depth: DepthIndex | null | undefined, reactionId: string): DepthLevel {
  return depth?.reactions.get(reactionId) ?? 'know'
}

/** «Hva skjer når» uten radene om trinn som bare er til orientering. */
export function regulationAtDepth(
  items: readonly RegulationItem[],
  depth: DepthIndex | null,
): RegulationItem[] {
  if (!depth) return [...items]
  return items.flatMap((item) => {
    const rows = item.rows.filter((row) => depthOf(depth, row.reaction.id) !== 'orient')
    const targets = rows.filter((row) => row.expected !== 'none')
    if (targets.length === 0) return []
    return [{ ...item, rows, week: Math.min(...targets.map((row) => row.week)) }]
  })
}

/**
 * Skal kortet stilles? Et trinn som må kunnes, har alle kortene sine. Et trinn som skal
 * kjennes igjen, har bare «hva gjør dette enzymet?» og vitaminet. Et kort som ber om en liste over trinn i
 * en vei, faller bort når listen har trinn som bare er til orientering.
 */
export function cardAtDepth(graph: Graph, card: Card, depth: DepthIndex | null): boolean {
  if (!depth) return true
  if (card.kind === 'irreversible' || card.kind === 'phosphorylation') {
    const steps = graph.pathways.get(card.pathwayId ?? '')?.steps ?? []
    return !steps.some(({ reaction: id }) => {
      const reaction = graph.reactions.get(id)
      if (!reaction || depthOf(depth, id) !== 'orient') return false
      return card.kind === 'irreversible'
        ? countsAsIrreversible(reaction)
        : reaction.flags.includes('substrate-level-phosphorylation')
    })
  }
  if (!card.reactionId) return true
  const level = depthOf(depth, card.reactionId)
  if (level === 'know') return true
  return level === 'recognise' && (card.kind === 'reaction-of' || card.kind === 'vitamin')
}

export interface DepthSummary {
  /** Hva eksamen krever av temaet (content/exam/depth.yaml). */
  demand: string
  /** Navnene per nivå, i filens rekkefølge: enzymet, eller trinnet når det ikke har noe enzym. */
  names: Record<DepthLevel, string[]>
}

/** Nivåene i et tema slik Øv-panelet viser dem. Et enzym står bare på sitt høyeste nivå. */
export function depthSummary(
  graph: Graph,
  depth: DepthIndex | null,
  areaId: string,
): DepthSummary | null {
  const area = depth?.areas.get(areaId)
  if (!area) return null
  const seen = new Set<string>()
  const namesOf = (level: DepthLevel): string[] =>
    area[level].flatMap((id) => {
      const reaction = graph.reactions.get(id)
      const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      const name = enzyme?.name.nb ?? reaction?.name.nb
      if (!name || seen.has(name)) return []
      seen.add(name)
      return [name]
    })
  return {
    demand: area.demand,
    names: { know: namesOf('know'), recognise: namesOf('recognise'), orient: namesOf('orient') },
  }
}
