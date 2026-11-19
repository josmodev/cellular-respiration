// Signalkaskaden: reguleringene som virker gjennom et annet ledd (`through` i innholdet),
// som ledd med piler mellom seg. Ren funksjon av grafen, uten nettleser eller Svelte.
//
// Ingenting her kjenner et bestemt hormon eller enzym. Kjeden står i innholdet:
//
//   glukagon  activates  through: camp                  (på glykogenfosforylase)
//   camp      activates  through: protein-kinase-a
//   protein-kinase-a     activates  through: phosphorylase-kinase
//   phosphorylase-kinase activates                      (rett på enzymet)
//
// Et ledd med `through` er en pil fra leddet til det neste. Fortegnet på pilen regnes ut
// av de to reguleringene: virker begge likt på enzymet, aktiverer det første leddet det
// neste (glukagon øker cAMP). Virker de motsatt, hemmer det. Leddet kjeden ender i (det
// noen virker gjennom, men som selv står uten `through`), er pilen inn til enzymet.
// Reguleringer som verken er med i en kjede eller er enden av en, er vanlige merker på
// enzymet (allosteriske effektorer).
import type { Graph } from '../model/graph'
import type { EnzymeForm, Reaction, Regulation } from '../model/schema'

export type Effect = Regulation['effect']

/** En pil mellom to ledd i kaskaden. */
export interface CascadeLink {
  from: string
  to: string
  effect: Effect
}

/** En pil fra et ledd inn til enzymet i et trinn. */
export interface CascadeTarget {
  from: string
  reaction: string
  effect: Effect
  mechanism: Regulation['mechanism']
  /**
   * Formen enzymet ender i (aktiverer = den aktive formen), når enzymet har to former
   * (`forms`) og reguleringen er kovalent. Ellers null.
   */
  form: EnzymeForm | null
}

export interface CascadeModel {
  /** Leddene, i den rekkefølgen de først nevnes. */
  nodes: string[]
  links: CascadeLink[]
  targets: CascadeTarget[]
  /** Vevene hvert ledd er oppgitt for (samlet over reguleringene). Tom liste = ikke oppgitt. */
  tissues: Map<string, string[]>
  /** Det som ikke henger sammen, som lesbare setninger (valideringen melder dem). */
  conflicts: string[]
}

/** Sant når reguleringen er en del av en kjede: den har `through`, eller noen virker gjennom den. */
function inChain(reaction: Pick<Reaction, 'regulation'>, regulation: Regulation): boolean {
  if (regulation.through !== undefined) return true
  return reaction.regulation.some((other) => other.through === regulation.by)
}

/**
 * Indeksene i `reaction.regulation` som en kaskade tegner: leddene i kjeden og enden av
 * den. Resten står som merker på enzymet.
 */
export function cascadeEntries(reaction: Pick<Reaction, 'regulation'>): Set<number> {
  const out = new Set<number>()
  reaction.regulation.forEach((regulation, index) => {
    if (inChain(reaction, regulation)) out.add(index)
  })
  return out
}

/** Reguleringen leddet `by` har på samme enzym, uten egen `through` foran en med. */
function entryOf(reaction: Reaction, by: string): Regulation | undefined {
  const all = reaction.regulation.filter((r) => r.by === by)
  return all.find((r) => r.through !== undefined) ?? all.find((r) => inChain(reaction, r)) ?? all[0]
}

/** Kaskaden som ender i trinnene `reactionIds`. */
export function cascadeModel(graph: Graph, reactionIds: readonly string[]): CascadeModel {
  const nodes: string[] = []
  const links: CascadeLink[] = []
  const targets: CascadeTarget[] = []
  const tissues = new Map<string, string[]>()
  const conflicts: string[] = []
  const add = (id: string) => {
    if (!nodes.includes(id)) nodes.push(id)
  }
  const addTissues = (id: string, list: readonly string[] | undefined) => {
    const now = tissues.get(id) ?? []
    for (const tissue of list ?? []) if (!now.includes(tissue)) now.push(tissue)
    tissues.set(id, now)
  }

  for (const id of reactionIds) {
    const reaction = graph.reactions.get(id)
    if (!reaction) {
      conflicts.push(`trinnet «${id}» finnes ikke`)
      continue
    }
    for (const regulation of reaction.regulation) {
      if (!inChain(reaction, regulation)) continue
      add(regulation.by)
      addTissues(regulation.by, regulation.tissues)
      if (regulation.through === undefined) {
        const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
        const forms = regulation.mechanism === 'covalent' ? enzyme?.forms : undefined
        targets.push({
          from: regulation.by,
          reaction: reaction.id,
          effect: regulation.effect,
          mechanism: regulation.mechanism,
          form: forms?.find((f) => f.active === (regulation.effect === 'activates')) ?? null,
        })
        continue
      }
      const next = entryOf(reaction, regulation.through)
      if (!next || next.by === regulation.by) {
        conflicts.push(
          `«${regulation.by}» virker gjennom «${regulation.through}» i «${reaction.id}», men «${regulation.through}» har ingen regulering av samme enzym`,
        )
        continue
      }
      add(next.by)
      const effect: Effect = next.effect === regulation.effect ? 'activates' : 'inhibits'
      const known = links.find((l) => l.from === regulation.by && l.to === next.by)
      if (!known) links.push({ from: regulation.by, to: next.by, effect })
      else if (known.effect !== effect) {
        conflicts.push(
          `pilen fra «${regulation.by}» til «${next.by}» aktiverer etter én regulering og hemmer etter en annen («${reaction.id}»)`,
        )
      }
    }
  }
  // En kjede som går i ring, kan ikke tegnes som en kaskade.
  const after = (id: string) => links.filter((l) => l.from === id).map((l) => l.to)
  for (const start of nodes) {
    const seen = new Set<string>()
    const stack = [...after(start)]
    while (stack.length > 0) {
      const id = stack.pop() as string
      if (id === start) {
        conflicts.push(`kjeden fra «${start}» går i ring`)
        break
      }
      if (seen.has(id)) continue
      seen.add(id)
      stack.push(...after(id))
    }
  }
  return { nodes, links, targets, tissues, conflicts }
}
