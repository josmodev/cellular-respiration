// «Skjul navn» i reiseloggen: kortnavnene loggen og regnskapet setter ved et trinn
// («(kompleks I)», «+1 × 2 GAPDH», trinnene i skyttelen) holdes tilbake med samme vakt som
// reaksjonskortet (hiddenInReaction i src/map/panel/selftest.ts). Funksjonene leser `app`,
// så en $derived som kaller dem, følger med når noe avsløres.
import type { Graph } from '../../model/graph'
import { hiddenInReaction, neutralStepName } from '../panel/selftest'

/**
 * Enzymets forkortelse eller navn ved en reaksjon, eller reaksjonens navn når den ikke har
 * enzym. Er navnet som ville stått, skjult, står et nøytralt navn i stedet: `neutral`, eller
 * «Trinn n» etter plassen i den første aktive veien reaksjonen står i.
 */
export function guardedEnzymeName(
  graph: Graph,
  reactionId: string,
  short = true,
  neutral?: string,
): string {
  const reaction = graph.reactions.get(reactionId)
  if (!reaction) return reactionId
  const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  const hidden = hiddenInReaction(reaction)
  // Med enzym står bare enzymnavnet; uten står reaksjonens navn, som kan nevne stoffene.
  const masked = enzyme ? hidden.some((name) => name.group === 'enzymes') : hidden.length > 0
  if (masked) return neutral ?? neutralStepName(graph, reaction)
  if (!enzyme) return reaction.name.nb
  return short ? (enzyme.name.abbr ?? enzyme.name.nb) : enzyme.name.nb
}
