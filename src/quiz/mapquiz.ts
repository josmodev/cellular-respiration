// «Kartquiz»: oppgavene som stilles på selve kartet, laget av layouten og innholdet.
// To retninger:
//
//   find  et navn vises, og studenten klikker på stasjonen eller enzymet på kartet
//   name  en stasjon eller et trinn er markert på kartet, og studenten sier navnet
//
// Bare det som faktisk er tegnet, er med: stasjonene i layoutfilene til de aktive veiene,
// og enzymene på trinnene deres.
import {
  activePathways,
  type Graph,
  parseNodeKey,
  pathwaySteps,
  placedNodeKeys,
} from '../model/graph'
import { allNames } from '../model/names'
import type { Name } from '../model/schema'
import type { AreaIndex } from './areas'
import { stableShuffle } from './text'

export type MapTarget = 'metabolite' | 'enzyme'
export type MapMode = 'find' | 'name'

export interface MapPrompt {
  /** Nøkkelen fremdriften lagres på: `map:<retning>:<type>:<id>`. */
  key: string
  mode: MapMode
  target: MapTarget
  /** Id-en til metabolitten eller enzymet. */
  id: string
  name: Name
  /** Trinnet enzymet står på. Brukes til å markere og fly dit i retningen `name`. */
  reactionId?: string
  areaId?: string
  week?: number
  pathwayIds: string[]
}

/** Alle kartoppgavene, i fast rekkefølge. */
export function generateMapPrompts(graph: Graph, index: AreaIndex): MapPrompt[] {
  const metabolites = new Map<string, { pathwayIds: string[] }>()
  const enzymes = new Map<string, { reactionId: string; pathwayIds: string[] }>()

  for (const pathway of activePathways(graph)) {
    const layout = graph.layout.pathways.get(pathway.id)
    if (!layout) continue
    for (const key of placedNodeKeys(layout)) {
      const { id } = parseNodeKey(key)
      if (!graph.metabolites.has(id)) continue
      const entry = metabolites.get(id) ?? { pathwayIds: [] }
      if (!entry.pathwayIds.includes(pathway.id)) entry.pathwayIds.push(pathway.id)
      metabolites.set(id, entry)
    }
    for (const step of pathwaySteps(graph, pathway.id)) {
      if (!step.enzyme) continue
      const entry = enzymes.get(step.enzyme.id) ?? { reactionId: step.reaction.id, pathwayIds: [] }
      if (!entry.pathwayIds.includes(pathway.id)) entry.pathwayIds.push(pathway.id)
      enzymes.set(step.enzyme.id, entry)
    }
  }

  const prompts: MapPrompt[] = []
  for (const mode of ['find', 'name'] as const) {
    for (const [id, entry] of metabolites) {
      const metabolite = graph.metabolites.get(id)
      if (!metabolite) continue
      const area = index.ofPathway.get(entry.pathwayIds[0])
      prompts.push({
        key: `map:${mode}:metabolite:${id}`,
        mode,
        target: 'metabolite',
        id,
        name: metabolite.name,
        pathwayIds: entry.pathwayIds,
        ...(area
          ? {
              areaId: area.id,
              week: index.weekOfPathway.get(entry.pathwayIds[0]) ?? area.moduleWeek,
            }
          : {}),
      })
    }
    for (const [id, entry] of enzymes) {
      const enzyme = graph.enzymes.get(id)
      if (!enzyme) continue
      const area = index.ofReaction.get(entry.reactionId)
      prompts.push({
        key: `map:${mode}:enzyme:${id}`,
        mode,
        target: 'enzyme',
        id,
        name: enzyme.name,
        reactionId: entry.reactionId,
        pathwayIds: entry.pathwayIds,
        ...(area
          ? {
              areaId: area.id,
              week: index.weekOfReaction.get(entry.reactionId) ?? area.moduleWeek,
            }
          : {}),
      })
    }
  }
  return prompts
}

/** Rekkefølgen i en runde: fast for et gitt frø, så en runde kan gjenskapes. */
export function mapRound(prompts: readonly MapPrompt[], seed: number): MapPrompt[] {
  return stableShuffle(prompts, (prompt) => `${seed}:${prompt.key}`)
}

/**
 * Greske bokstaver og navnene deres skrives likt (α = alfa = alpha), så «alfa-ketoglutarat»
 * godtas der innholdet skriver «α-ketoglutarat». De fleste tastaturer har ikke α.
 */
const GREEK: readonly (readonly [RegExp, string])[] = [
  [/α|alpha/g, 'alfa'],
  [/β/g, 'beta'],
  [/γ/g, 'gamma'],
  [/δ|Δ/g, 'delta'],
  [/ω/g, 'omega'],
]

/** Fjerner forskjeller som ikke betyr noe når et navn skrives inn. */
export function normalizeName(text: string): string {
  let out = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('nb')
  for (const [pattern, spelled] of GREEK) out = out.replace(pattern, spelled)
  return out.replace(/[⁺+]/g, '+').replace(/[\s\-‐‑–—_.,'’()]/g, '')
}

/** Navnet på en gresk bokstav som studenten kan skrive («alfa» for α), ellers null. */
export function spelledGreek(letter: string): string | null {
  for (const [pattern, spelled] of GREEK) {
    pattern.lastIndex = 0
    if (pattern.test(letter.toLocaleLowerCase('nb'))) return spelled
  }
  return null
}

/** Sant når `answer` er en av skrivemåtene innholdet godtar for navnet. */
export function matchesName(answer: string, name: Name): boolean {
  const wanted = normalizeName(answer)
  if (wanted.length === 0) return false
  return allNames(name).some((candidate) => normalizeName(candidate) === wanted)
}
