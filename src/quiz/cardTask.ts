// Trinn 1 «Kjenn igjen» på kartet (SPEC.md §2.2), som ren logikk: hva kartet markerer og
// skjuler for et navnekort, hva «Vis svar» fyller inn, og kilden til tilbakemeldingen.
// Kortene selv (forside, bakside, isoenzymer og `cardNotes`) kommer uendret fra cards.ts.
//
//   Korttype         Kartet viser                     Skjult til «Vis svar»
//   enzyme-of        pilen markert, stoffene har navn  enzymnavnet på pilen
//   reaction-of      enzymnavnet markert               navnene på substrat og produkt
//   compartment-*    veien eller enzymet markert       ingenting: kartet zoomer ut etter svar
//   onMap: false     temaets veier i bildet            – («ikke tegnet på kartet: svar uten kartet»)
//
// Kompartmentkort: navnene på kompartmentene er svaret, så de er blanke til «Vis svar»
// (`hideRegions`). Transport: stoffet som flyttes, er svaret og skjules (mainSides).
//
// Hovedregelen i masken (src/quiz/mask.ts) skjuler i tillegg det som nevner et skjult navn.
// Navnet kortet selv nevner i spørsmålet (enzymet i reaction-of), står likevel (`shown`).
import { type Graph, pathwaySteps, productsOf, substratesOf } from '../model/graph'
import type { Review } from '../model/schema'
import type { EntityRef } from '../store/app.svelte'
import type { Card, CardKind } from './cards'
import { type MaskGroup, maskKey, type MaskKey, parseMaskKey } from './mask'
import { regulationReservations, sourceOf } from './practiceContext'

/** Navnekortene i trinn 1 (SPEC 1.1 og 2.2). */
export const STEP1_CARD_KINDS: readonly CardKind[] = [
  'enzyme-of',
  'reaction-of',
  'compartment-enzyme',
  'compartment-pathway',
]

export interface CardView {
  card: Card
  /** Det kartet markerer (og flyr til): trinnet eller veien. Null når kortet ikke har noe. */
  mark: EntityRef | null
  /** Tegnet på kartet: målet finnes på kartet. Ellers står «ikke tegnet på kartet». */
  onMap: boolean
  /** Skjult til «Vis svar» (`gruppe:id`), og fylt inn på kartet etterpå. */
  asked: MaskKey[]
  /** Står selv om hovedregelen ville skjult det: navnet spørsmålet nevner. */
  shown: MaskKey[]
  /** Kompartmentkort: du svarer før kartet zoomer ut og viser kompartmentet. */
  zoomOut: boolean
  /**
   * Kompartmentkort: navnene på kompartmentene (og organellene) er svaret, så de er blanke
   * på kartet til «Vis svar».
   */
  hideRegions: boolean
}

/**
 * Hovedstoffene (`main`) som er svaret på «Hvilket trinn …?». Stoff som står på begge sider,
 * er ikke svar, unntatt i en transport: der er stoffet som flyttes, hele svaret («transport
 * av pyruvat inn i …»), og det skjules.
 */
export function mainSides(graph: Graph, reactionId: string): string[] {
  const reaction = graph.reactions.get(reactionId)
  if (!reaction) return []
  const left = substratesOf(reaction, 'forward', 'main').map((p) => p.m)
  const right = productsOf(reaction, 'forward', 'main').map((p) => p.m)
  const both = new Set(left.filter((id) => right.includes(id)))
  const all = [...new Set([...left, ...right])]
  const changed = all.filter((id) => !both.has(id))
  return changed.length > 0 ? changed : all
}

/**
 * Hva kartet gjør med et navnekort. `drawn` sier om et trinn eller en vei er tegnet på kartet
 * (MapView vet det).
 */
export function cardView(graph: Graph, card: Card, drawn: (ref: EntityRef) => boolean): CardView {
  const reaction = card.reactionId ? graph.reactions.get(card.reactionId) : undefined
  const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  let mark: EntityRef | null = null
  const asked: MaskKey[] = []
  const shown: MaskKey[] = []
  switch (card.kind) {
    case 'enzyme-of':
      if (reaction) mark = { kind: 'reaction', id: reaction.id }
      if (enzyme) asked.push(maskKey('enzymes', enzyme.id))
      break
    case 'reaction-of':
      if (reaction) mark = { kind: 'reaction', id: reaction.id }
      for (const id of mainSides(graph, reaction?.id ?? '')) asked.push(maskKey('metabolites', id))
      if (enzyme) shown.push(maskKey('enzymes', enzyme.id))
      break
    case 'compartment-enzyme':
      if (reaction) mark = { kind: 'reaction', id: reaction.id }
      break
    case 'compartment-pathway':
      if (card.pathwayId) mark = { kind: 'pathway', id: card.pathwayId }
      break
    default:
      break
  }
  const onMap = mark !== null && drawn(mark)
  return {
    card,
    mark: onMap ? mark : null,
    onMap,
    asked,
    shown,
    zoomOut: card.kind === 'compartment-enzyme' || card.kind === 'compartment-pathway',
    hideRegions: card.kind === 'compartment-enzyme' || card.kind === 'compartment-pathway',
  }
}

/**
 * Det «Vis svar» fyller inn på kartet, som (gruppe, id): nøklene, og for et stoff også
 * strukturformelen. Det samme skjules igjen når kortet er vurdert, så svaret ikke står
 * avslørt når neste kort spør om det samme (samme maske, eller samme kort som kommer igjen).
 */
export function revealTargets(keys: readonly MaskKey[]): { group: MaskGroup; id: string }[] {
  const out: { group: MaskGroup; id: string }[] = []
  for (const key of keys) {
    const parsed = parseMaskKey(key)
    if (!parsed) continue
    out.push(parsed)
    if (parsed.group === 'metabolites') out.push({ group: 'structures', id: parsed.id })
  }
  return out
}

/**
 * Kilden til kortet: trinnet, så enzymet, så veien (den første med sted, ellers den første).
 * Kofaktorkort leser enzymet først, fordi kofaktorene står på enzymet. Vitaminkort har ingen
 * kilde i innholdet: kortet henger på et ankertrinn, og trinnets sider er ikke der koblingen
 * til vitaminet står. Da er svaret null («Ingen kilde ført»), ikke sidene til et annet faktum.
 */
export function cardSource(graph: Graph, card: Card): string | null {
  if (card.kind === 'vitamin') return null
  const reviews: Review[] = []
  const reaction = card.reactionId ? graph.reactions.get(card.reactionId) : undefined
  const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  if (card.kind === 'cofactors' && enzyme) reviews.push(enzyme.review)
  if (reaction) reviews.push(reaction.review)
  if (enzyme && card.kind !== 'cofactors') reviews.push(enzyme.review)
  const pathway = card.pathwayId ? graph.pathways.get(card.pathwayId) : undefined
  if (pathway) reviews.push(pathway.review)
  return sourceOf(graph, reviews)
}

/** Linjen «Brukes i et eksamensspørsmål» hører til kortets trinn, men ikke til vitaminkort. */
export function examReactionOf(card: Pick<Card, 'kind' | 'reactionId'>): string | undefined {
  return card.kind === 'vitamin' ? undefined : card.reactionId
}

export interface BackLine {
  text: string
  /**
   * Linjen er et notat fra områdefilen om en omstridt regulator (`contested`, SPEC 2.0):
   * den vises med merket «tillegg» og navnet på regulatorene den gjelder.
   */
  contested?: { regulators: string[]; notLectured: boolean }
}

/**
 * Baksiden linje for linje. På reguleringskort er notatene fra `contested` skilt ut, så de
 * får merket «tillegg» som i runde A og B, og sier hvilken regulator de gjelder.
 */
export function backLines(graph: Graph, card: Card, lines: readonly string[]): BackLine[] {
  const contested =
    card.kind === 'regulators' && card.reactionId
      ? card.area.contested.filter((entry) => entry.reaction === card.reactionId)
      : []
  return lines.map((text) => {
    const entries = contested.filter((entry) => entry.note === text)
    if (entries.length === 0) return { text }
    return {
      text,
      contested: {
        regulators: entries.map((entry) => graph.metabolites.get(entry.by)?.name.nb ?? entry.by),
        notLectured: text.trimStart().startsWith('Ikke fra forelesning'),
      },
    }
  })
}

/**
 * Reguleringskort: det trinnets eget notat sier ikke er fra forelesningen (setningene med
 * «Ikke fra forelesning», som mekanismen eller vevet i parentesen bak regulatoren). Vises
 * med merket «tillegg» under baksiden. Tom liste for andre kort.
 */
export function cardReservations(graph: Graph, card: Card): string[] {
  if (card.kind !== 'regulators' || !card.reactionId) return []
  const reaction = graph.reactions.get(card.reactionId)
  return regulationReservations(reaction?.review.note, regulatorNames(graph, reaction)).lines
}

/**
 * Reguleringskort: hele notatet på trinnet når et forbehold kanskje gjelder baksiden uten at
 * teksten avgjør det (se regulationReservations). Vises bak «Les mer». Null ellers.
 */
export function cardReservationNote(graph: Graph, card: Card): string | null {
  if (card.kind !== 'regulators' || !card.reactionId) return null
  const reaction = graph.reactions.get(card.reactionId)
  const note = reaction?.review.note
  return note && regulationReservations(note, regulatorNames(graph, reaction)).unclear ? note : null
}

/** Navnene på regulatorene til et trinn (norsk navn og forkortelse), fra innholdet. */
export function regulatorNames(
  graph: Graph,
  reaction: { regulation: readonly { by: string }[] } | undefined,
): string[] {
  const out: string[] = []
  for (const entry of reaction?.regulation ?? []) {
    const name = graph.metabolites.get(entry.by)?.name
    for (const text of [name?.nb, name?.abbr]) if (text && !out.includes(text)) out.push(text)
  }
  return out
}

/** Én linje fra reaksjonens «Kjernen» til turen langs veien (`core.oneLiner`), eller null. */
export function oneLinerOf(graph: Graph, reactionId: string): string | null {
  const line = graph.reactions.get(reactionId)?.core.oneLiner
  return line && line.trim() !== '' ? line : null
}

export interface WalkStop {
  reaction: string
  /** Trinnets nummer i veien (1, 2, …). */
  number: number
  /** Fasen trinnet står i (`phase`), eller null. */
  phase: string | null
  /** Stoffene i veiens retning: «oksaloacetat → malat». */
  equation: string
  enzyme: string | null
  /**
   * Teksten for trinnet: veiens eget notat (`note`) først, ellers `core.oneLiner` når
   * trinnet går i reaksjonens retning. `core` er skrevet for den retningen, så et baklengs
   * trinn uten notat får ingen tekst (null), heller enn en tekst som sier det motsatte.
   */
  line: string | null
  /** Trinnet går baklengs i denne veien (`dir: reverse`). */
  reverse: boolean
}

/** Ett trinn på turen langs veien (SPEC 2.1), i veiens retning. Null når trinnet ikke er i veien. */
export function walkStopOf(graph: Graph, pathwayId: string, reactionId: string): WalkStop | null {
  const step = pathwaySteps(graph, pathwayId).find((s) => s.reaction.id === reactionId)
  if (!step) return null
  const names = (side: readonly { m: string }[]) =>
    [...new Set(side.map((p) => graph.metabolites.get(p.m)?.name.nb ?? p.m))].join(' + ')
  const reverse = step.step.dir === 'reverse'
  const note = step.step.note?.trim()
  return {
    reaction: reactionId,
    number: step.number,
    phase: step.step.phase ?? null,
    equation: `${names(step.substrates)} → ${names(step.products)}`,
    enzyme: step.enzyme?.name.nb ?? null,
    line: note ? note : reverse ? null : oneLinerOf(graph, reactionId),
    reverse,
  }
}
