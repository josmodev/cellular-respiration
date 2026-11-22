// Selvtest i detaljpanelet: hvilke navn et panel ville røpet mens «Skjul navn» er på.
// Funksjonene leser `app`, så en $derived som kaller dem, følger med når noe avsløres.
import { type Graph, pathwaysOfReaction, reactionsOfMetabolite } from '../../model/graph'
import type { Reaction } from '../../model/schema'
import { app, type HideGroup } from '../../store/app.svelte'
import { UI } from '../nb'

export interface HiddenName {
  group: Extract<HideGroup, 'enzymes' | 'metabolites' | 'routes'>
  id: string
}

/**
 * Sant for metabolitter som er hovedstoff i minst én reaksjon. Det er de som står som
 * stasjoner på kartet og i kolonnen «Substrat → produkt», og dermed de «Skjul navn»
 * gjelder. Kofaktorer og rene regulatorer skjules ikke.
 */
export function isStationMetabolite(graph: Graph, metaboliteId: string): boolean {
  return reactionsOfMetabolite(graph, metaboliteId).some((reaction) =>
    reaction.participants.some((p) => p.m === metaboliteId && p.role === 'main'),
  )
}

/**
 * Sant når metabolittens navn skal stå blankt akkurat nå. Under en øktmaske avgjør masken
 * alene (den skjuler også regulatornavn der reguleringen i temaet er skjult); under «Skjul
 * navn» gjelder det bare stasjonene.
 */
export function metaboliteHidden(graph: Graph, metaboliteId: string): boolean {
  if (app.mask) return app.isHidden('metabolites', metaboliteId)
  return app.isHidden('metabolites', metaboliteId) && isStationMetabolite(graph, metaboliteId)
}

/** Navnene et trinn viser som er skjult akkurat nå: enzymet og hovedstoffene. */
export function hiddenInReaction(reaction: Reaction): HiddenName[] {
  const out: HiddenName[] = []
  if (reaction.enzyme && app.isHidden('enzymes', reaction.enzyme)) {
    out.push({ group: 'enzymes', id: reaction.enzyme })
  }
  const seen = new Set<string>()
  for (const p of reaction.participants) {
    if (p.role !== 'main' || seen.has(p.m) || !app.isHidden('metabolites', p.m)) continue
    seen.add(p.m)
    out.push({ group: 'metabolites', id: p.m })
  }
  return out
}

/** «Trinn 3 · glykolysen, anaerob glykolyse»: hvor i de aktive veiene reaksjonen står. */
export function stepEyebrow(graph: Graph, reaction: Reaction): string {
  const byNumber = new Map<number, string[]>()
  for (const hit of pathwaysOfReaction(graph, reaction.id)) {
    if (hit.pathway.status !== 'active') continue
    const names = byNumber.get(hit.index + 1)
    if (names) {
      if (!names.includes(hit.pathway.name.nb)) names.push(hit.pathway.name.nb)
    } else {
      byNumber.set(hit.index + 1, [hit.pathway.name.nb])
    }
  }
  return [...byNumber]
    .map(([number, names]) => `${UI.stepTitle} ${number} · ${names.join(', ')}`)
    .join(' · ')
}

/** «Trinn 3»: nøytralt navn på et trinn når enzymnavnet er skjult. */
export function neutralStepName(graph: Graph, reaction: Reaction): string {
  const hit = pathwaysOfReaction(graph, reaction.id).find((h) => h.pathway.status === 'active')
  return hit ? `${UI.stepTitle} ${hit.index + 1}` : UI.hiddenStep
}

/**
 * Holdes fritekst tilbake under selvtest? Sammendrag, merknader og forklaringer nevner
 * enzymer, stoffer og veier, så de står bak «Vis teksten likevel» mens «Skjul navn» gjelder
 * enzymer, stoffer eller veinavn, og under en øktmaske når teksten nevner et navn masken
 * skjuler.
 */
export function textHeld(text: string): boolean {
  return (
    app.hidden.enzymes || app.hidden.metabolites || app.hidden.routes || app.mentionsHidden(text)
  )
}

/** Står noen selvtest nå: «Skjul navn» for enzymer, stoffer eller veinavn, eller en øktmaske? */
export function selftestActive(): boolean {
  return app.mask !== null || app.hidden.enzymes || app.hidden.metabolites || app.hidden.routes
}

/**
 * «Trinn 3 · glykolysen» i deler, én per vei trinnet står i («anaerob glykolyse» når
 * trinnummeret er det samme). Hodet viser den første og «+N». Er veinavnet skjult («Skjul
 * navn» → Veinavn, eller masken), står bare trinnummeret.
 */
export function stepEyebrowParts(graph: Graph, reaction: Reaction): string[] {
  const out: string[] = []
  let lastNumber: number | null = null
  for (const hit of pathwaysOfReaction(graph, reaction.id)) {
    if (hit.pathway.status !== 'active') continue
    const number = hit.index + 1
    const hidden = app.isHidden('routes', hit.pathway.id)
    const name = hit.pathway.name.nb
    if (number === lastNumber) {
      if (!hidden && !out.some((part) => part.endsWith(name))) out.push(name)
      continue
    }
    lastNumber = number
    const step = `${UI.stepTitle} ${number}`
    const part = hidden ? step : `${step} · ${name}`
    if (!out.includes(part)) out.push(part)
  }
  return out
}
