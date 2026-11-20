// Indeksen kartmaskene slår opp i (src/quiz/mask.ts): hvilke veier hvert mål hører til, og
// hvilke navn hver innføring har. Alt kommer fra innholdet. Bygges én gang per lastet graf.
import { type Graph, pathwaySteps, pathwaysOfReaction } from '../model/graph'
import {
  type MaskGroup,
  type MaskIndex,
  maskFor,
  type MaskRecipe,
  type NameGroup,
  type RecipeOptions,
  type ResolvedMask,
  resolveMask,
  type SessionMask,
} from './mask'

const cache = new WeakMap<Graph, MaskIndex>()

function push(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key)
  if (!list) map.set(key, [value])
  else if (!list.includes(value)) list.push(value)
}

function namesOf(name: { nb: string; en: string; abbr?: string; aliases?: readonly string[] }) {
  return [name.nb, name.en, ...(name.abbr ? [name.abbr] : []), ...(name.aliases ?? [])]
}

/**
 * Hvor hvert mål hører hjemme:
 * - et stoff (og strukturformelen) i veiene der det er hovedstoff i et trinn
 * - et enzym i veiene der det katalyserer et trinn
 * - en reaksjon i veiene den er et trinn i
 * - en vei i seg selv
 */
export function maskIndex(graph: Graph): MaskIndex {
  const cached = cache.get(graph)
  if (cached) return cached
  const metabolites = new Map<string, string[]>()
  const touches = new Map<string, string[]>()
  const enzymes = new Map<string, string[]>()
  const reactions = new Map<string, string[]>()
  for (const pathway of graph.pathways.values()) {
    for (const step of pathwaySteps(graph, pathway.id)) {
      for (const p of [...step.substrates, ...step.products]) push(metabolites, p.m, pathway.id)
      for (const p of [
        ...step.substrates,
        ...step.products,
        ...step.coSubstrates,
        ...step.coProducts,
      ])
        push(touches, p.m, pathway.id)
      if (step.enzyme) push(enzymes, step.enzyme.id, pathway.id)
      push(reactions, pathway.id, step.reaction.id)
    }
  }
  const names: Record<NameGroup, Map<string, readonly string[]>> = {
    metabolites: new Map([...graph.metabolites.values()].map((m) => [m.id, namesOf(m.name)])),
    enzymes: new Map([...graph.enzymes.values()].map((e) => [e.id, namesOf(e.name)])),
    routes: new Map([...graph.pathways.values()].map((p) => [p.id, namesOf(p.name)])),
  }
  const reactionHomes = (id: string) => pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
  const index: MaskIndex = {
    homes(group: MaskGroup, id: string): readonly string[] {
      switch (group) {
        case 'metabolites':
        case 'structures':
          return metabolites.get(id) ?? []
        case 'enzymes':
          return enzymes.get(id) ?? []
        case 'routes':
          return graph.pathways.has(id) ? [id] : []
        case 'neutral':
          return graph.pathways.has(id) ? [id] : reactionHomes(id)
        default:
          return reactionHomes(id)
      }
    },
    names: (group) => names[group],
    reactionsOf: (pathway) => reactions.get(pathway) ?? [],
    regulators: (reaction) => [
      ...new Set(graph.reactions.get(reaction)?.regulation.map((r) => r.by) ?? []),
    ],
    touches: (metabolite) => touches.get(metabolite) ?? [],
    has(group: MaskGroup, id: string): boolean {
      switch (group) {
        case 'metabolites':
        case 'structures':
          return graph.metabolites.has(id)
        case 'enzymes':
          return graph.enzymes.has(id)
        case 'routes':
          return graph.pathways.has(id)
        case 'neutral':
          return graph.pathways.has(id) || graph.reactions.has(id)
        default:
          return graph.reactions.has(id)
      }
    },
  }
  cache.set(graph, index)
  return index
}

/**
 * Masken ferdig regnet ut for innholdet, klar for `app.setMask`. I utvikling advares det om
 * nøkler med en id som ikke finnes i gruppen (`enzymes:hexokinase` er reaksjonen; enzymet
 * heter `hexokinase-enzyme`): en slik nøkkel skjuler ingenting.
 */
export function resolveFor(graph: Graph, mask: SessionMask): ResolvedMask {
  const resolved = resolveMask(mask, maskIndex(graph))
  if (resolved.unknownKeys.length > 0 && import.meta.env?.DEV && import.meta.env?.MODE !== 'test') {
    console.warn(
      `Kartmasken: ukjente nøkler (skjuler ingenting): ${resolved.unknownKeys.join(', ')}`,
    )
  }
  return resolved
}

/** Oppskrift → ferdig maske for innholdet. Det Ø3–Ø6 kaller. */
export function recipeMask(
  graph: Graph,
  recipe: MaskRecipe,
  theme: readonly string[],
  options: RecipeOptions = {},
): ResolvedMask {
  return resolveFor(graph, maskFor(recipe, theme, options))
}
