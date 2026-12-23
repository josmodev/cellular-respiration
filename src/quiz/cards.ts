// «Kort»: repetisjonskort laget av innholdet. Koden kjenner ingen biokjemi: hvert kort er
// et spørsmål om noe som står i content/ (et trinn, et enzym, en vei), og svaret er det
// innholdet sier. Tekstene rundt («Hvilket enzym katalyserer …») er grensesnitt.
//
// Tre regler gjelder alle korttypene:
//
//  - Id-en er deterministisk og bygger på id-ene i innholdet (`card:<type>:<id>`), så
//    repetisjonsplanen overlever at innholdet endres rundt kortet.
//  - Et kort lages aldri når spørsmålet har mer enn ett gyldig svar i innholdet. Enten
//    presiseres spørsmålet (kompartment, reaksjonsnavn), eller så utelates kortet. Har
//    enzymet isoenzymer, står de på baksiden, så «glukokinase» er et godkjent svar der
//    kortet sier «heksokinase».
//  - To kort har aldri samme forside og samme bakside. Det første beholdes.
//
// Der svaret innholdet gir, trenger en presisering fra forelesning eller eksamen, står
// den i content/questions/areas.yaml (`cardNotes`) og legges nederst på baksiden.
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
import { allNames, fullName, shortName } from '../model/names'
import type {
  Cofactor,
  Enzyme,
  Isozyme,
  Participant,
  Pathway,
  Reaction,
  Regulation,
} from '../model/schema'
import { type AreaIndex, inPensum } from './areas'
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
  /**
   * Moduluken kortet regnes til: uken trinnet eller veien er forelest i, regnet ut fra
   * kildene (src/derive/moduleWeeks.ts). Områdets uke når ingen kilde sier noe.
   */
  week: number
  /** Alle veiene med innhold kortet hører til (til mestring per vei). */
  pathwayIds: string[]
  /** Lavt tall = introduseres først. 0 er det eksamen spør om: regulering og nøkkeltrinn. */
  priority: number
  /**
   * Bare vitaminkort: enzymene på linjen «Brukes av», med moduluken hvert av dem øves fra.
   * `cardBack` bruker listen til å korte linjen ned til pensum.
   */
  usedBy?: CardUser[]
}

/** Ett enzym på linjen «Brukes av» på et vitaminkort. */
export interface CardUser {
  /** Navnet slik det står på kortet, med «(ikke fra forelesning)» der det gjelder. */
  text: string
  /** Moduluken enzymet øves fra: den tidligste blant trinnene det katalyserer. */
  week: number
}

/** Linjen «Brukes av» står rett under vitaminet. */
const USED_BY_LINE = 1

function usedByLine(users: readonly CardUser[]): string {
  return `Brukes av: ${joinList(users.map((user) => user.text))}`
}

/**
 * Baksiden av kortet slik den vises med pensum «til og med moduluke `uptoWeek`». Den er
 * lik `card.back`, unntatt på vitaminkortene: der nevner «Brukes av» bare enzymene som er
 * i pensum, så et kort fra moduluke 14 ikke ramser opp enzymer fra moduluke 15.
 */
export function cardBack(card: Card, uptoWeek: number | null): string[] {
  if (!card.usedBy || uptoWeek === null) return card.back
  const users = card.usedBy.filter((user) => inPensum(user.week, uptoWeek))
  if (users.length === 0 || users.length === card.usedBy.length) return card.back
  return card.back.map((line, at) => (at === USED_BY_LINE ? usedByLine(users) : line))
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
  'protein-complex': 'Hvilket kompleks står for',
  ribonucleoprotein: 'Hvilket kompleks står for',
}

/** «Hvilket trinn …»: et enzym katalyserer, en transportør eller et protein står for. */
function stepQuestion(enzyme: Enzyme): string {
  const name = fullName(enzyme.name)
  return QUESTION_WORDS[enzyme.kind].endsWith('står for')
    ? `Hvilket trinn står ${name} for?`
    : `Hvilket trinn katalyserer ${name}?`
}

function compartmentName(graph: Graph, id: string): string {
  return graph.compartments.get(id)?.name.nb ?? id
}

/** Merket som settes bak en kofaktor eller et enzym når forelesningen ikke nevner sammenhengen. */
const NOT_LECTURED = ' (ikke fra forelesning)'

/**
 * Sant når innholdet selv sier at kofaktoren ikke står i forelesningen: notatet på
 * kofaktoren begynner med «Ikke fra forelesning». Et notat som bare har et tillegg lenger
 * ut («… Ikke fra forelesning: at niacin er vitamin B3»), gjelder en detalj og ikke
 * kofaktoren.
 */
function notLectured(cofactor: Cofactor): boolean {
  return cofactor.note?.trimStart().startsWith('Ikke fra forelesning') ?? false
}

function cofactorLine(cofactor: Cofactor): string {
  const vitamin = cofactor.vitamin ? `, fra vitamin ${cofactor.vitamin}` : ''
  const mark = notLectured(cofactor) ? NOT_LECTURED : ''
  return `${fullName(cofactor.name)} – ${COFACTOR_ROLES[cofactor.role]}${vitamin}${mark}`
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

/**
 * Mekanismene som står i parentes bak regulatoren på et reguleringskort. Uten dem leses
 * en virkning gjennom et mellomledd som om regulatoren virket rett på enzymet.
 */
const CARD_MECHANISMS: Partial<Record<Regulation['mechanism'], string>> = {
  'respiratory-control': 'respirasjonskontroll',
  indirect: 'indirekte',
  covalent: 'kovalent modifisering',
  induction: 'induksjon',
  repression: 'represjon',
  drug: 'legemiddel',
}

/** Mekanismene der kjeden (`via`) også skrives ut på kortet. Kovalente kaskader er for lange. */
const CARD_VIA: ReadonlySet<Regulation['mechanism']> = new Set(['respiratory-control', 'indirect'])

/** «glukokinase (GK)»: det norske navnet, med forkortelsen når isoenzymet har en. */
/**
 * Sant når trinnet regnes som irreversibelt i kortene og i kjernen: `reversible: false` og
 * ikke transport over en membran (`transport`) eller et prosesstrinn (`process`).
 */
export function countsAsIrreversible(reaction: Reaction): boolean {
  return (
    !reaction.reversible &&
    !reaction.flags.includes('transport') &&
    !reaction.flags.includes('process')
  )
}

function isozymeLabel(isozyme: Isozyme): string {
  const { nb, abbr } = isozyme.name
  return abbr && abbr !== nb ? `${nb} (${abbr})` : nb
}

/** «Isoenzymer av heksokinase: heksokinase I–III (skjelettmuskel, …) og glukokinase (lever, β-celle)». */
function isozymeLine(enzyme: Enzyme): string | null {
  // Én oppført isoform er ikke et alternativt svar.
  if (enzyme.isozymes.length < 2) return null
  const parts = enzyme.isozymes.map((isozyme) => {
    const where = isozyme.tissues.map(tissueLabel).join(', ')
    return where ? `${isozyme.name.nb} (${where})` : isozyme.name.nb
  })
  // En transportør katalyserer ikke: formene er isoformer, ikke isoenzymer.
  const word = enzyme.kind === 'transporter' ? 'Isoformer' : 'Isoenzymer'
  return `${word} av ${enzyme.name.nb}: ${joinList(parts)}`
}

/**
 * Svaret på «hvor i cellen foregår veien?», eller null når spørsmålet ikke har ett svar.
 *
 * Stedet er der reaksjonene skjer, ikke alt veien berører. Transporttrinn teller ikke:
 * en membran som bare krysses, er ikke stedet veien foregår.
 *
 *  - Sitter alle trinnene i én og samme membran (elektrontransportkjeden), er svaret
 *    membranen, og rommene rundt står på en egen linje.
 *  - Sitter trinnene i flere membraner og ikke i noe rom (karnitinskyttelen), er veien en
 *    transport, og kortet utelates.
 *  - Ellers er svaret kompartmentene der minst ett trinn skjer, i den rekkefølgen veien
 *    oppgir dem. Et rom veien bare henter stoff fra (matriks i fettsyresyntesen, der
 *    sitrat fraktes ut) og en membran som bare krysses, er ikke med.
 */
function pathwayPlace(graph: Graph, pathway: Pathway, steps: readonly Reaction[]): string[] | null {
  if (pathway.compartments.length === 0) return null
  const isMembrane = (id: string): boolean => graph.compartments.get(id)?.kind === 'membrane'
  const working = steps.filter((reaction) => !reaction.flags.includes('transport'))
  const rooms = new Set((working.length > 0 ? working : steps).map((r) => r.compartment))
  const membranes = [...rooms].filter(isMembrane)
  if (membranes.length === rooms.size && membranes.length > 1) return null
  if (membranes.length === 1 && rooms.size === 1) {
    const around = pathway.compartments.filter((id) => id !== membranes[0])
    return [
      capitalize(compartmentName(graph, membranes[0])),
      ...(around.length > 0
        ? [
            `Stoffene hentes fra og leveres til: ${joinList(
              around.map((id) => compartmentName(graph, id)),
            )}`,
          ]
        : []),
    ]
  }
  // Består veien bare av transport, finnes det ingen trinn å plassere, og rommene veien
  // oppgir, står som før.
  const places = pathway.compartments.filter((id) =>
    working.length > 0 ? rooms.has(id) : !isMembrane(id) || rooms.has(id),
  )
  if (places.length === 0) return null
  return [capitalize(joinList(places.map((id) => compartmentName(graph, id))))]
}

/* ---------- generatoren ---------- */

/** Alle kortene, i en fast rekkefølge. Samme innhold gir alltid samme kort. */
export function generateCards(graph: Graph, index: AreaIndex): Card[] {
  const cards: Card[] = []
  const areaOrder = new Map(index.areas.map((area, order) => [area.id, order]))
  // Trinnene og veiene tas i den rekkefølgen områdene foreleses (områdefilen), og ellers
  // som i innholdet. «Den første» veien et styrende trinn står i, og det første enzymet
  // som bruker en kofaktor, er da det studenten møter først, og ikke det som tilfeldigvis
  // står først i filene: glukoneogenesen beholder kortet om de irreversible trinnene sine
  // selv om glukose-alanin-syklusen bruker de samme trinnene.
  const orderOfReaction = (reaction: Reaction): number =>
    areaOrder.get(index.ofReaction.get(reaction.id)?.id ?? '') ?? index.areas.length
  const reactions = [...graph.reactions.values()]
    .filter((reaction) => index.ofReaction.has(reaction.id))
    .map((reaction, order) => ({ reaction, order }))
    .sort((a, b) => orderOfReaction(a.reaction) - orderOfReaction(b.reaction) || a.order - b.order)
    .map(({ reaction }) => reaction)
  const pathways: Pathway[] = []
  for (const area of index.areas) {
    for (const pathwayId of area.pathways) {
      const pathway = graph.pathways.get(pathwayId)
      if (pathway && hasContent(pathway) && index.ofPathway.get(pathwayId) === area) {
        if (!pathways.includes(pathway)) pathways.push(pathway)
      }
    }
  }

  const forReaction = (
    reaction: Reaction,
    card: Pick<Card, 'id' | 'kind' | 'front' | 'back' | 'priority' | 'usedBy'> & {
      context?: string
    },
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
      week: index.weekOfReaction.get(reaction.id) ?? area.moduleWeek,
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
      week: index.weekOfPathway.get(pathway.id) ?? area.moduleWeek,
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
    // Kjeden frem til enzymet, for regulatorene som ikke virker rett på det.
    const chains: string[] = []
    // Det som gjelder hele enzymet, står først. Regulering som bare gjelder ett isoenzym,
    // står på egne linjer under navnet på isoenzymet: «glukose (bare GK)» på linjen
    // «Aktiveres av» ble lest som at glukose aktiverer heksokinase.
    const isozymeOf = (entry: Regulation): Isozyme | undefined =>
      entry.isozyme
        ? enzyme.isozymes.find((candidate) => candidate.id === entry.isozyme)
        : undefined
    for (const isozyme of [undefined, ...enzyme.isozymes]) {
      for (const effect of ['activates', 'inhibits'] as const) {
        // Én innføring per regulator og vev. Virker regulatoren på flere måter (insulin:
        // kovalent og ved induksjon), står mekanismene sammen.
        const parts = new Map<string, { name: string; mechanisms: string[]; rest: string[] }>()
        for (const entry of reaction.regulation) {
          if (entry.effect !== effect || isozymeOf(entry) !== isozyme) continue
          const regulator = graph.metabolites.get(entry.by)
          if (!regulator) continue
          const rest: string[] = []
          if (entry.tissues && entry.tissues.length > 0) {
            rest.push(entry.tissues.map(tissueLabel).join(', '))
          }
          const key = `${regulator.id}|${rest.join('|')}`
          const part = parts.get(key) ?? { name: regulator.name.nb, mechanisms: [], rest }
          const mechanism = CARD_MECHANISMS[entry.mechanism]
          if (mechanism && !part.mechanisms.includes(mechanism)) part.mechanisms.push(mechanism)
          parts.set(key, part)
          if (entry.via && CARD_VIA.has(entry.mechanism)) {
            const chain = `${capitalize(regulator.name.nb)}: ${entry.via}`
            if (!chains.includes(chain)) chains.push(chain)
          }
        }
        if (parts.size === 0) continue
        const texts = [...parts.values()].map((part) => {
          const details = [
            ...(part.mechanisms.length > 0 ? [joinList(part.mechanisms)] : []),
            ...part.rest,
          ]
          return `${part.name}${details.length > 0 ? ` (${details.join('; ')})` : ''}`
        })
        const verb = effect === 'activates' ? 'aktiveres av' : 'hemmes av'
        const label = isozyme ? `Bare ${isozymeLabel(isozyme)} – ${verb}` : capitalize(verb)
        lines.push(`${label}: ${texts.join(', ')}`)
      }
    }
    if (lines.length === 0) continue
    lines.push(...chains)
    // Der kildene er uenige om en regulator (områdefilen, `contested`), står det på kortet.
    const area = index.ofReaction.get(reaction.id)
    // Samme notat på flere rader (fire lærebokregulatorer av ett enzym) står én gang.
    for (const entry of area?.contested ?? []) {
      if (entry.reaction === reaction.id && !lines.includes(entry.note)) lines.push(entry.note)
    }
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
  /** Styrende trinn (hastighetsbegrensende eller forpliktende) som alt har gitt et kort. */
  const claimed = new Set<string>()
  const seenPhosphorylation = new Set<string>()
  for (const pathway of pathways) {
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

    // «Irreversible trinn» spørres det bare om der forelesningen snakker om det: i veier
    // med et styrende trinn (hastighetsbegrensende eller forpliktende). Hvert slikt trinn
    // gir kort for den første veien det står i, så variantene av en vei (anaerob glykolyse,
    // glukoneogenese fra glyserol, Cori-syklusen) ikke får hvert sitt. Transport over en
    // membran er ikke et trinn i den forstand og er ikke med i svaret.
    const steering = steps.filter(
      (step) =>
        step.step.dir === 'forward' &&
        (step.reaction.flags.includes('rate-limiting') ||
          step.reaction.flags.includes('committed')),
    )
    const fresh = steering.some((step) => !claimed.has(step.reaction.id))
    for (const step of steering) claimed.add(step.reaction.id)
    const unique = steps.filter(
      (step, at) => steps.findIndex((other) => other.reaction.id === step.reaction.id) === at,
    )
    const irreversible = unique.filter((step) => countsAsIrreversible(step.reaction))
    if (fresh && irreversible.length > 0 && irreversible.length < unique.length) {
      const isozymes = irreversible.flatMap((step) => {
        const line = step.enzyme ? isozymeLine(step.enzyme) : null
        return line ? [line] : []
      })
      forPathway(pathway, {
        id: `card:irreversible:${pathway.id}`,
        kind: 'irreversible',
        front: `Hvilke trinn i ${pathway.name.nb} er irreversible?`,
        // Sier ikke forelesningen med ord at trinnet er irreversibelt, merkes linjen.
        back: [
          ...irreversible.map(
            (step) =>
              `${stepLine(step)}${step.reaction.reversibleInLecture === false ? NOT_LECTURED : ''}`,
          ),
          ...isozymes,
        ],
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

    const where = pathwayPlace(
      graph,
      pathway,
      unique.map((step) => step.reaction),
    )
    if (where) {
      forPathway(pathway, {
        id: `card:compartment-pathway:${pathway.id}`,
        kind: 'compartment-pathway',
        front: `Hvor i cellen foregår ${pathway.name.nb}?`,
        back: where,
        priority: 2,
      })
    }
  }

  /* --- kofaktorer og vitaminer --- */
  // En bruker av en kofaktor: enzymet, og om innholdet sier at forelesningen ikke nevner
  // kofaktoren for akkurat det enzymet.
  interface User {
    enzyme: Enzyme
    lectured: boolean
  }
  const vitaminOf = new Map<string, { cofactor: Cofactor; vitamins: Set<string>; users: User[] }>()
  const addUser = (users: User[], enzyme: Enzyme, lectured: boolean): void => {
    const known = users.find((user) => user.enzyme === enzyme)
    if (known) known.lectured ||= lectured
    else users.push({ enzyme, lectured })
  }
  const seenEnzymes = new Set<string>()
  for (const reaction of reactions) {
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    if (!enzyme || seenEnzymes.has(enzyme.id)) continue
    seenEnzymes.add(enzyme.id)
    const all = [...enzyme.cofactors, ...enzyme.subunits.flatMap((subunit) => subunit.cofactors)]
    for (const cofactor of all) {
      const key = slug(cofactor.name.en)
      const entry = vitaminOf.get(key) ?? { cofactor, vitamins: new Set<string>(), users: [] }
      // Uten vitamin på én av innføringene er det uklart om innholdet mener «ikke fra et
      // vitamin» eller bare ikke har oppgitt det. Den tomme verdien gjør kortet flertydig.
      entry.vitamins.add(cofactor.vitamin ?? '')
      addUser(entry.users, enzyme, !notLectured(cofactor))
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
  // To kofaktorer som er et par i innholdet (NAD⁺ og NADH), er samme kofaktor i to
  // tilstander og får ett kort. Kortet beholder id-en som kommer først alfabetisk.
  const metaboliteOf = (cofactor: Cofactor): string | undefined => {
    const names = allNames(cofactor.name)
    for (const metabolite of graph.metabolites.values()) {
      if (allNames(metabolite.name).some((name) => names.includes(name))) return metabolite.id
    }
    return undefined
  }
  const partnerNames = new Map<string, string>()
  for (const key of [...vitaminOf.keys()].sort()) {
    const entry = vitaminOf.get(key)
    if (!entry) continue
    const own = metaboliteOf(entry.cofactor)
    const pair = own ? graph.metabolites.get(own)?.pairedWith : undefined
    if (!pair) continue
    for (const [otherKey, other] of vitaminOf) {
      if (otherKey <= key || metaboliteOf(other.cofactor) !== pair) continue
      for (const vitamin of other.vitamins) entry.vitamins.add(vitamin)
      for (const user of other.users) addUser(entry.users, user.enzyme, user.lectured)
      partnerNames.set(key, other.cofactor.name.nb)
      vitaminOf.delete(otherKey)
    }
  }
  // Moduluken et enzym øves fra: den tidligste blant trinnene det katalyserer.
  const weekOfEnzyme = (enzyme: Enzyme): number | undefined => {
    const weeks = reactionsOfEnzyme(graph, enzyme.id)
      .map((reaction) => index.weekOfReaction.get(reaction.id))
      .filter((week) => week !== undefined)
    return weeks.length > 0 ? Math.min(...weeks) : undefined
  }
  for (const [key, entry] of vitaminOf) {
    const [vitamin] = [...entry.vitamins]
    if (entry.vitamins.size !== 1 || !vitamin || key.length === 0) continue
    // Kortet henger på det første enzymet forelesningen nevner kofaktoren for. Nevner
    // ingen forelesning den (fosfopantetein i fettsyresyntasen), lages det ikke noe kort.
    const anchor = entry.users.find((user) => user.lectured)
    if (!anchor) continue
    const reaction = reactions.find((candidate) => candidate.enzyme === anchor.enzyme.id)
    if (!reaction) continue
    const partner = partnerNames.get(key)
    const name = partner ? `${entry.cofactor.name.nb}/${partner}` : fullName(entry.cofactor.name)
    const usedBy: CardUser[] = entry.users.map((user) => ({
      text: `${user.enzyme.name.nb}${user.lectured ? '' : NOT_LECTURED}`,
      week: weekOfEnzyme(user.enzyme) ?? index.weekOfReaction.get(reaction.id) ?? 0,
    }))
    forReaction(reaction, {
      id: `card:vitamin:${key}`,
      kind: 'vitamin',
      // «Trengs for», ikke «laget av»: biotin er selv vitaminet.
      front: `Hvilket vitamin trengs for kofaktoren ${name}?`,
      back: [`Vitamin ${vitamin}`, usedByLine(usedBy)],
      priority: 1,
      usedBy,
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
        back: [fullName(enzyme.name), ...[isozymeLine(enzyme)].filter((line) => line !== null)],
        priority: isKeyStep(reaction) ? 1 : 3,
      })
    }

    // Motsatt vei: bare når enzymet har nøyaktig én reaksjon.
    if (reactionsOfEnzyme(graph, enzyme.id).length === 1) {
      forReaction(reaction, {
        id: `card:reaction-of:${reaction.id}`,
        kind: 'reaction-of',
        front: stepQuestion(enzyme),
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

  // To kort med samme forside og samme bakside er ett kort (PEP-karboksykinase i cytosol
  // og i matriks). Det første beholdes.
  const seenFaces = new Set<string>()
  const distinct = cards.filter((card) => {
    const face = `${card.front}|${card.back.join('|')}`
    if (seenFaces.has(face)) return false
    seenFaces.add(face)
    return true
  })

  // Tilleggene fra områdefilen legges nederst på baksiden.
  const byId = new Map(distinct.map((card) => [card.id, card]))
  // Kort områdefilen ber om å utelate (`omitCards`): spørsmål innholdet kan svare på, men
  // som forelesningen ikke stiller.
  const omitted = new Set<string>()
  for (const area of index.areas) {
    for (const entry of area.cardNotes) {
      const card = byId.get(entry.card)
      if (card && card.area.id === area.id) card.back = [...card.back, entry.note]
    }
    for (const entry of area.omitCards) {
      if (byId.get(entry.card)?.area.id === area.id) omitted.add(entry.card)
    }
  }

  // Stabil sortering: viktigst først, deretter i den rekkefølgen områdene foreleses, og
  // ellers i den rekkefølgen kortene ble laget.
  return distinct
    .filter((card) => !omitted.has(card.id))
    .map((card, order) => ({ card, order, area: areaOrder.get(card.area.id) ?? 0 }))
    .sort((a, b) => a.card.priority - b.card.priority || a.area - b.area || a.order - b.order)
    .map(({ card }) => card)
}
