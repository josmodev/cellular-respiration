// Rene hjelpere for informasjonspanelet (design/SPEC.md 3): kutt etter hel setning, samlet
// kontrollstatus, utdrag til de sammenleggbare seksjonene og familien til stripen øverst.
// Ingen biokjemi: alt regnes ut fra innholdet som sendes inn.
import type { Graph } from '../../model/graph'
import { pathwaysOfReaction } from '../../model/graph'
import type { Reaction, Review, RouteFamily } from '../../model/schema'
import { notLecturedParts } from '../../quiz/practiceContext'
import { pathwayFamilies } from '../family'

/**
 * Grensen mellom to setninger: punktum, spørsmåls- eller utropstegn, mellomrom og en stor
 * bokstav (eller et anførselstegn). «ca. 106», «s. 8» og «f.eks. glukose» deler derfor ikke.
 */
const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-ZÆØÅÉΑ-Ω«"(])/u

/** Setningene i en tekst, uten mellomrommet mellom dem. */
export function sentences(text: string): string[] {
  return text
    .trim()
    .split(SENTENCE_BREAK)
    .filter((s) => s.length > 0)
}

/** Første hele setning (utdraget i en lukket seksjon). */
export function firstSentence(text: string): string {
  return sentences(text)[0] ?? ''
}

/**
 * Teksten delt i det som vises først og resten («Les mer»). Det vises så mange hele
 * setninger som får plass innen `max` tegn, og alltid minst den første, også når den er
 * lengre. Teksten kuttes aldri midt i en setning. `rest` er tom når alt får plass.
 */
export function splitLead(text: string, max = 200): { head: string; rest: string } {
  const parts = sentences(text)
  if (parts.length === 0) return { head: '', rest: '' }
  let head = parts[0]
  let i = 1
  while (i < parts.length && `${head} ${parts[i]}`.length <= max) head = `${head} ${parts[i++]}`
  return { head, rest: parts.slice(i).join(' ') }
}

/** Samlet kontrollstatus for alle enhetene et panel viser (reaksjon, enzym, utheving). */
export type PanelStatus = 'checked' | 'draft' | 'partial'

export function panelStatus(reviews: readonly Review[]): PanelStatus {
  const checked = reviews.filter((r) => r.status === 'checked').length
  if (reviews.length > 0 && checked === reviews.length) return 'checked'
  return checked === 0 ? 'draft' : 'partial'
}

/** Familien til en vei (stripen øverst i panelet og prikkene i radlistene), eller null. */
export function pathwayFamily(graph: Graph, pathwayId: string): RouteFamily | null {
  return pathwayFamilies(graph).get(pathwayId) ?? null
}

/** Familien til et trinn: den første aktive veien trinnet står i som har en familie. */
export function reactionFamily(graph: Graph, reaction: Reaction): RouteFamily | null {
  const families = pathwayFamilies(graph)
  for (const hit of pathwaysOfReaction(graph, reaction.id)) {
    if (hit.pathway.status !== 'active') continue
    const family = families.get(hit.pathway.id)
    if (family) return family
  }
  return null
}

/** Familien som går igjen oftest blant trinnene, eller null (et stoff, et kompartment). */
export function commonFamily(graph: Graph, reactions: readonly Reaction[]): RouteFamily | null {
  const count = new Map<RouteFamily, number>()
  for (const reaction of reactions) {
    const family = reactionFamily(graph, reaction)
    if (family) count.set(family, (count.get(family) ?? 0) + 1)
  }
  let best: RouteFamily | null = null
  for (const [family, n] of count) if (best === null || n > (count.get(best) ?? 0)) best = family
  return best
}

/**
 * Forbeholdene i tekstene en seksjon eller et panel viser: setningene som begynner med
 * «Ikke fra forelesning» (notLecturedParts, samme regel som øvingen bruker). Seksjonen får da
 * merket «tillegg» på raden, og panelet viser setningene i Oversikt (CLAUDE.md: «Merk det
 * som tillegg»). Bare innholdets egen merking leses; ingenting annet i fritekst tolkes.
 */
export function additionParts(texts: readonly (string | undefined)[]): string[] {
  return texts.flatMap((text) => notLecturedParts(text))
}

export function hasAddition(texts: readonly (string | undefined)[]): boolean {
  return additionParts(texts).length > 0
}

/**
 * Statusmerket på en seksjon: bare når seksjonen avviker fra hodet. En utkast-seksjon under et
 * hode som er kontrollert (eller delvis) får «utkast»; en kontrollert seksjon under et hode
 * som ikke er kontrollert, får «kontrollert».
 */
export function sectionFlags(
  section: Review['status'],
  head: PanelStatus,
): { draft: boolean; checked: boolean } {
  return {
    draft: section !== 'checked' && head !== 'draft',
    checked: section === 'checked' && head !== 'checked',
  }
}
