// «Kort»: repetisjonskort laget av innholdet. Koden kjenner ingen biokjemi: hvert kort er
// et spørsmål om noe som står i content/ (et trinn, et enzym, en vei), og svaret er det
// innholdet sier. Tekstene rundt («Hvilket enzym katalyserer …») er grensesnitt.
//
// To regler gjelder alle korttypene:
//
//  - Id-en er deterministisk og bygger på id-ene i innholdet (`card:<type>:<id>`), så
//    repetisjonsplanen overlever at innholdet endres rundt kortet.
//  - Et kort lages aldri når spørsmålet har mer enn ett gyldig svar i innholdet. Enten
//    presiseres spørsmålet (kompartment, reaksjonsnavn), eller så utelates kortet.
import {
  type Graph,
  hasContent,
  pathwaysOfReaction,
  pathwaySteps,
  productsOf,
  reactionOnMap,
  reactionsOfEnzyme,
  substratesOf,
} from '../model/graph'
import { tissueLabel } from '../map/nb'
import { fullName, shortName } from '../model/names'
import type { Cofactor, Enzyme, Participant, Pathway, Reaction } from '../model/schema'
import type { AreaIndex } from './areas'
import type { Area } from './schema'
import { capitalize, joinList } from './text'

export const CARD_KINDS = [
  'regulators',
  'rate-limiting',
  'irreversible',
  'phosphorylation',
  'cofactors',
  'vitamin',
  'enzyme-of',
  'reaction-of',
  'compartment-enzyme',
  'compartment-pathway',
] as const
export type CardKind = (typeof CARD_KINDS)[number]

export interface Card {
  /** `card:<type>:<id>` */
  id: string
  kind: CardKind
  /** Spørsmålet. */
  front: string
  /** Presisering under spørsmålet (hvilken vei, hvilket kompartment). */
  context?: string
  /** Svaret, én linje per punkt. */
  back: string[]
  /** Reaksjonen kortet handler om, når det er én. Brukes til «vis på kartet». */
  reactionId?: string
  /** Veien kortet handler om, eller første vei reaksjonen står i. Brukes til banearket. */
  pathwayId?: string
  /** Sant når `reactionId` er tegnet på kartet. */
  onMap: boolean
  area: Area
  week: number
  /** Alle veiene med innhold kortet hører til (til mestring per vei). */
  pathwayIds: string[]
  /** Lavt tall = introduseres først. 0 er det eksamen spør om: regulering og nøkkeltrinn. */
  priority: number
}

/** Norske etiketter for korttypene. */
export const CARD_KIND_LABELS: Record<CardKind, string> = {
  regulators: 'Regulering',
  'rate-limiting': 'Hastighetsbegrensende trinn',
  irreversible: 'Irreversible trinn',
  phosphorylation: 'Substratnivåfosforylering',
  cofactors: 'Kofaktorer',
  vitamin: 'Vitamin',
  'enzyme-of': 'Enzym for et trinn',
  'reaction-of': 'Trinn for et enzym',
  'compartment-enzyme': 'Kompartment',
  'compartment-pathway': 'Kompartment',
}

const COFACTOR_ROLES: Record<Cofactor['role'], string> = {
  coenzyme: 'koenzym',
  'prosthetic-group': 'prostetisk gruppe',
  cosubstrate: 'kosubstrat',
  'metal-ion': 'metallion',
}

/* ---------- små hjelpere ---------- */

function mainParticipants(reaction: Reaction, side: 'in' | 'out'): Participant[] {
  return side === 'in'
    ? substratesOf(reaction, 'forward', 'main')
    : productsOf(reaction, 'forward', 'main')
}

function mainIds(reaction: Reaction, side: 'in' | 'out'): string[] {
  return mainParticipants(reaction, side).map((p) => p.m)
}

/**
 * «glukose → glukose-6-fosfat», med ⇌ for et reversibelt trinn. Bare hovedstoffene. Står
 * samme stoff på begge sider (transport), får det kompartmentet i parentes: «pyruvat
 * (cytosol) → pyruvat (mitokondriematriks)». Er sidene likevel like (forgrening av
 * glykogen), finnes det ingen ligning å vise, og svaret er null.
 */
export function equationText(graph: Graph, reaction: Reaction): string | null {
  const left = mainParticipants(reaction, 'in')
  const right = mainParticipants(reaction, 'out')
  const both = new Set(left.map((p) => p.m).filter((id) => right.some((p) => p.m === id)))
  const term = (p: Participant): string => {
    const name = graph.metabolites.get(p.m)?.name.nb ?? p.m
    return both.has(p.m) && p.at ? `${name} (${compartmentName(graph, p.at)})` : name
  }
  const leftText = left.map(term).join(' + ')
  const rightText = right.map(term).join(' + ')
  if (leftText === rightText) return null
  return `${leftText} ${reaction.reversible ? '⇌' : '→'} ${rightText}`
}

/** Ligningen, eller navnet på reaksjonen når det ikke finnes noen ligning å vise. */
function stepText(graph: Graph, reaction: Reaction): string {
  return equationText(graph, reaction) ?? reaction.name.nb
}

function signature(reaction: Reaction, reversed = false): string {
  const left = [...mainIds(reaction, reversed ? 'out' : 'in')].sort().join('+')
  const right = [...mainIds(reaction, reversed ? 'in' : 'out')].sort().join('+')
  return `${left}>${right}`
}

/**
 * Veiene med innhold en reaksjon er trinn i, uten duplikater. Veiene i reaksjonens eget
 * område står først, ellers i innholdets rekkefølge.
 */
function contentPathways(graph: Graph, index: AreaIndex, reactionId: string): Pathway[] {
  const out: Pathway[] = []
  for (const hit of pathwaysOfReaction(graph, reactionId)) {
    if (hasContent(hit.pathway) && !out.includes(hit.pathway)) out.push(hit.pathway)
  }
  const own = index.ofReaction.get(reactionId)
  const isOwn = (pathway: Pathway): boolean => index.ofPathway.get(pathway.id) === own
  return [...out.filter(isOwn), ...out.filter((pathway) => !isOwn(pathway))]
}

const QUESTION_WORDS: Record<Enzyme['kind'], string> = {
  enzyme: 'Hvilket enzym katalyserer',
  'multienzyme-complex': 'Hvilket enzymkompleks katalyserer',
  'respiratory-complex': 'Hvilket kompleks katalyserer',
  transporter: 'Hvilken transportør står for',
  'uncoupling-protein': 'Hvilket protein står for',
}

function compartmentName(graph: Graph, id: string): string {
  return graph.compartments.get(id)?.name.nb ?? id
}

function cofactorLine(cofactor: Cofactor): string {
  const vitamin = cofactor.vitamin ? `, fra vitamin ${cofactor.vitamin}` : ''
  return `${fullName(cofactor.name)} – ${COFACTOR_ROLES[cofactor.role]}${vitamin}`
}

function slug(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function isKeyStep(reaction: Reaction): boolean {
  return !reaction.reversible || reaction.regulation.length > 0 || reaction.flags.length > 0
}

/* ---------- generatoren ---------- */

/** Alle kortene, i en fast rekkefølge. Samme innhold gir alltid samme kort. */
export function generateCards(graph: Graph, index: AreaIndex): Card[] {
  const cards: Card[] = []
  const reactions = [...graph.reactions.values()].filter((reaction) =>
    index.ofReaction.has(reaction.id),
  )

  const forReaction = (
    reaction: Reaction,
    card: Pick<Card, 'id' | 'kind' | 'front' | 'back' | 'priority'> & { context?: string },
  ): void => {
    const area = index.ofReaction.get(reaction.id)
    if (!area) return
    const pathways = contentPathways(graph, index, reaction.id)
    cards.push({
      ...card,
      reactionId: reaction.id,
      ...(pathways[0] ? { pathwayId: pathways[0].id } : {}),
      onMap: reactionOnMap(graph, reaction.id),
      area,
      week: area.moduleWeek,
      pathwayIds: pathways.map((pathway) => pathway.id),
    })
  }

  const forPathway = (
    pathway: Pathway,
    card: Pick<Card, 'id' | 'kind' | 'front' | 'back' | 'priority'> & { context?: string },
  ): void => {
    const area = index.ofPathway.get(pathway.id)
    if (!area) return
    cards.push({
      ...card,
      pathwayId: pathway.id,
      onMap: false,
      area,
      week: area.moduleWeek,
      pathwayIds: [pathway.id],
    })
  }

  /* --- regulering: «Hva regulerer …?» --- */
  for (const reaction of reactions) {
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    if (!enzyme || reaction.regulation.length === 0) continue
    // Et enzym med flere regulerte reaksjoner trenger reaksjonen i spørsmålet.
    const regulatedSiblings = reactionsOfEnzyme(graph, enzyme.id).filter(
      (sibling) => sibling.regulation.length > 0,
    )
    const lines: string[] = []
    for (const effect of ['activates', 'inhibits'] as const) {
      const parts: string[] = []
      for (const entry of reaction.regulation) {
        if (entry.effect !== effect) continue
        const regulator = graph.metabolites.get(entry.by)
        if (!regulator) continue
        const details: string[] = []
        const isozyme = entry.isozyme
          ? enzyme.isozymes.find((candidate) => candidate.id === entry.isozyme)
          : undefined
        if (isozyme) details.push(`bare ${shortName(isozyme.name)}`)
        if (entry.tissues && entry.tissues.length > 0) {
          details.push(entry.tissues.map(tissueLabel).join(', '))
        }
        const text = `${regulator.name.nb}${details.length > 0 ? ` (${details.join('; ')})` : ''}`
        if (!parts.includes(text)) parts.push(text)
      }
      if (parts.length > 0) {
        lines.push(`${effect === 'activates' ? 'Aktiveres av' : 'Hemmes av'}: ${parts.join(', ')}`)
      }
    }
    if (lines.length === 0) continue
    forReaction(reaction, {
      id: `card:regulators:${reaction.id}`,
      kind: 'regulators',
      front: `Hva regulerer ${fullName(enzyme.name)}?`,
      ...(regulatedSiblings.length > 1 ? { context: `Trinnet: ${reaction.name.nb}` } : {}),
      back: lines,
      priority: 0,
    })
  }

  /* --- nøkkeltrinn per vei --- */
  const seenRate = new Set<string>()
  const seenIrreversible = new Set<string>()
  const seenPhosphorylation = new Set<string>()
  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway) || !index.ofPathway.has(pathway.id)) continue
    const steps = pathwaySteps(graph, pathway.id)
    const stepLine = (step: (typeof steps)[number]): string =>
      `${step.enzyme ? fullName(step.enzyme.name) : 'uten enzym'}: ${stepText(graph, step.reaction)}`

    const rate = steps.filter(
      (step) => step.step.dir === 'forward' && step.reaction.flags.includes('rate-limiting'),
    )
    // Bare når veien har nøyaktig ett slikt trinn, har spørsmålet ett svar.
    if (rate.length === 1 && !seenRate.has(rate[0].reaction.id)) {
      seenRate.add(rate[0].reaction.id)
      forPathway(pathway, {
        id: `card:rate-limiting:${pathway.id}`,
        kind: 'rate-limiting',
        front: `Hvilket trinn er hastighetsbegrensende i ${pathway.name.nb}?`,
        back: [stepLine(rate[0])],
        priority: 0,
      })
    }

    const irreversible = steps.filter(
      (step, at) =>
        !step.reaction.reversible &&
        steps.findIndex((other) => other.reaction.id === step.reaction.id) === at,
    )
    const irreversibleKey = irreversible.map((step) => step.reaction.id).join(',')
    if (
      steps.length >= 3 &&
      irreversible.length > 0 &&
      irreversible.length < steps.length &&
      !seenIrreversible.has(irreversibleKey)
    ) {
      seenIrreversible.add(irreversibleKey)
      forPathway(pathway, {
        id: `card:irreversible:${pathway.id}`,
        kind: 'irreversible',
        front: `Hvilke trinn i ${pathway.name.nb} er irreversible?`,
        back: irreversible.map(stepLine),
        priority: 0,
      })
    }

    // Bare i den retningen reaksjonen er skrevet: baklengs bruker trinnet ATP i stedet.
    const phosphorylation = steps.filter(
      (step, at) =>
        step.step.dir === 'forward' &&
        step.reaction.flags.includes('substrate-level-phosphorylation') &&
        steps.findIndex((other) => other.reaction.id === step.reaction.id) === at,
    )
    const phosphorylationKey = phosphorylation.map((step) => step.reaction.id).join(',')
    if (phosphorylation.length > 0 && !seenPhosphorylation.has(phosphorylationKey)) {
      seenPhosphorylation.add(phosphorylationKey)
      forPathway(pathway, {
        id: `card:phosphorylation:${pathway.id}`,
        kind: 'phosphorylation',
        front: `Hvilke trinn i ${pathway.name.nb} er substratnivåfosforylering?`,
        back: phosphorylation.map(stepLine),
        priority: 0,
      })
    }

    if (pathway.compartments.length > 0) {
      forPathway(pathway, {
        id: `card:compartment-pathway:${pathway.id}`,
        kind: 'compartment-pathway',
        front: `Hvor i cellen foregår ${pathway.name.nb}?`,
        back: [capitalize(joinList(pathway.compartments.map((id) => compartmentName(graph, id))))],
        priority: 2,
      })
    }
  }

  /* --- kofaktorer og vitaminer --- */
  const vitaminOf = new Map<
    string,
    { cofactor: Cofactor; vitamins: Set<string>; enzymes: Enzyme[] }
  >()
  const seenEnzymes = new Set<string>()
  for (const reaction of reactions) {
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    if (!enzyme || seenEnzymes.has(enzyme.id)) continue
    seenEnzymes.add(enzyme.id)
    const all = [...enzyme.cofactors, ...enzyme.subunits.flatMap((subunit) => subunit.cofactors)]
    for (const cofactor of all) {
      const key = slug(cofactor.name.en)
      const entry = vitaminOf.get(key) ?? { cofactor, vitamins: new Set<string>(), enzymes: [] }
      // Uten vitamin på én av innføringene er det uklart om innholdet mener «ikke fra et
      // vitamin» eller bare ikke har oppgitt det. Den tomme verdien gjør kortet flertydig.
      entry.vitamins.add(cofactor.vitamin ?? '')
      if (!entry.enzymes.includes(enzyme)) entry.enzymes.push(enzyme)
      vitaminOf.set(key, entry)
    }
    // Bare enzymer med et koenzym er verdt et kort. Et metallion alene er det ikke.
    if (!all.some((cofactor) => cofactor.role !== 'metal-ion')) continue
    const lines = [
      ...enzyme.cofactors.map(cofactorLine),
      ...enzyme.subunits.flatMap((subunit) =>
        subunit.cofactors.map(
          (cofactor) =>
            `${shortName(subunit.name)} (${subunit.name.nb}): ${cofactorLine(cofactor)}`,
        ),
      ),
    ]
    forReaction(reaction, {
      id: `card:cofactors:${enzyme.id}`,
      kind: 'cofactors',
      front: `Hvilke kofaktorer og koenzymer trenger ${fullName(enzyme.name)}?`,
      back: lines,
      priority: 1,
    })
  }
  for (const [key, entry] of vitaminOf) {
    const [vitamin] = [...entry.vitamins]
    if (entry.vitamins.size !== 1 || !vitamin || key.length === 0) continue
    const reaction = reactions.find((candidate) => candidate.enzyme === entry.enzymes[0].id)
    if (!reaction) continue
    forReaction(reaction, {
      id: `card:vitamin:${key}`,
      kind: 'vitamin',
      front: `Hvilket vitamin er ${fullName(entry.cofactor.name)} laget av?`,
      back: [
        `Vitamin ${vitamin}`,
        `Brukes av: ${joinList(entry.enzymes.map((enzyme) => enzyme.name.nb))}`,
      ],
      priority: 1,
    })
  }

  /* --- enzym ↔ trinn --- */
  for (const reaction of reactions) {
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    if (!enzyme) continue
    const equation = stepText(graph, reaction)
    const pathways = contentPathways(graph, index, reaction.id)
    const where = pathways[0] ? `Trinn i ${pathways[0].name.nb}` : undefined

    // Et annet enzym med samme substrat og produkt gjør spørsmålet flertydig.
    const rivals = reactions.filter(
      (other) =>
        other.id !== reaction.id &&
        other.enzyme !== reaction.enzyme &&
        (signature(other) === signature(reaction) ||
          ((other.reversible || reaction.reversible) &&
            signature(other, true) === signature(reaction))),
    )
    const sameRoom = rivals.some((other) => other.compartment === reaction.compartment)
    if (!sameRoom) {
      const room =
        rivals.length > 0 ? `I ${compartmentName(graph, reaction.compartment)}` : undefined
      const context = [room, where].filter((part) => part !== undefined).join('. ')
      forReaction(reaction, {
        id: `card:enzyme-of:${reaction.id}`,
        kind: 'enzyme-of',
        front: `${QUESTION_WORDS[enzyme.kind]} ${equation}?`,
        ...(context ? { context } : {}),
        back: [fullName(enzyme.name)],
        priority: isKeyStep(reaction) ? 1 : 3,
      })
    }

    // Motsatt vei: bare når enzymet har nøyaktig én reaksjon.
    if (reactionsOfEnzyme(graph, enzyme.id).length === 1) {
      forReaction(reaction, {
        id: `card:reaction-of:${reaction.id}`,
        kind: 'reaction-of',
        front: `Hvilket trinn katalyserer ${fullName(enzyme.name)}?`,
        back: [equation, ...(where ? [where] : [])],
        priority: isKeyStep(reaction) ? 2 : 4,
      })
    }

    // Kompartment: bare der veien går gjennom flere kompartmenter, og enzymet sitter ett sted.
    // Veien må høre til reaksjonens eget område, ellers får hvert glykolyseenzym et kort
    // bare fordi Cori-syklusen også går innom mitokondriet.
    const ownArea = index.ofReaction.get(reaction.id)
    const crossing = pathways.some((pathway) => {
      if (index.ofPathway.get(pathway.id) !== ownArea) return false
      const rooms = new Set(
        pathwaySteps(graph, pathway.id).map((step) => step.reaction.compartment),
      )
      return rooms.size > 1
    })
    // Står kompartmentet i navnet på enzymet, er svaret gitt i spørsmålet.
    const room = compartmentName(graph, reaction.compartment)
    const namesRoom = fullName(enzyme.name)
      .toLocaleLowerCase('nb')
      .includes(room.toLocaleLowerCase('nb'))
    const rooms = new Set(reactionsOfEnzyme(graph, enzyme.id).map((sibling) => sibling.compartment))
    const first = reactionsOfEnzyme(graph, enzyme.id).find((sibling) =>
      index.ofReaction.has(sibling.id),
    )
    if (crossing && !namesRoom && rooms.size === 1 && first?.id === reaction.id) {
      forReaction(reaction, {
        id: `card:compartment-enzyme:${enzyme.id}`,
        kind: 'compartment-enzyme',
        front: `Hvor i cellen sitter ${fullName(enzyme.name)}?`,
        back: [capitalize(room)],
        priority: 2,
      })
    }
  }

  // Stabil sortering: viktigst først, deretter i den rekkefølgen områdene foreleses, og
  // ellers i den rekkefølgen kortene ble laget.
  const areaOrder = new Map(index.areas.map((area, order) => [area.id, order]))
  return cards
    .map((card, order) => ({ card, order, area: areaOrder.get(card.area.id) ?? 0 }))
    .sort((a, b) => a.card.priority - b.card.priority || a.area - b.area || a.order - b.order)
    .map(({ card }) => card)
}
