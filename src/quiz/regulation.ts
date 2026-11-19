// «Hva skjer når …»: oppgaver om regulering, laget bare av `regulation`-innføringene i
// content/reactions. Koden kjenner ingen biokjemi: en betingelse er en regulator (et
// hormon eller et stoff), og fasiten er det innføringene sier.
//
// Én oppgave = én regulator i ett område. Radene er trinnene regulatoren virker på der,
// pluss noen få trinn den ikke virker på (distraktorer). For hver rad velger studenten
// «aktiveres», «hemmes» eller «påvirkes ikke».
//
// Distraktorer er farlige: «påvirkes ikke» er en påstand om noe innholdet ikke sier noe
// om. Reglene i `isSafeDistractor` er derfor strenge, og en test kontrollerer dem.
//
// To ting kommer fra content/questions/areas.yaml og ikke fra reaksjonene:
//
//   conditions  hvordan betingelsen skrives for et enzym i en signalkjede («aktiv
//               proteinkinase A»)
//   contested   rader der kildene er uenige. Der godtas også «påvirkes ikke».
import { type Graph, pathwaysOfReaction, reactionsOfEnzyme, regulatedBy } from '../model/graph'
import { allNames, fullName, shortName } from '../model/names'
import type { Enzyme, Metabolite, Reaction, Regulation } from '../model/schema'
import { type AreaIndex, inPensum } from './areas'
import type { Area } from './schema'
import { mentionsAny, sentences, stableShuffle } from './text'

export type Expected = 'activates' | 'inhibits' | 'none'

export interface RegulationRow {
  /** Nøkkelen fremdriften lagres på: `reg:<regulator>:<reaksjon>`. */
  key: string
  reaction: Reaction
  enzyme: Enzyme
  /** Navnet raden vises med: enzymet, eller isoformen når reguleringen bare gjelder den. */
  label: string
  /** Presisering når navnet ikke er nok (hvilken av enzymets reaksjoner, hvilket enzym). */
  sublabel?: string
  expected: Expected
  /**
   * Vevene fasiten gjelder i, når alle innføringene er avgrenset til vev. Tom liste =
   * overalt der enzymet finnes (eller en distraktor).
   */
  tissues: string[]
  /** Innføringene fasiten bygger på. Tom for en distraktor. */
  entries: Regulation[]
  /**
   * Moduluken trinnet er forelest i, regnet ut fra kildene (src/derive/moduleWeeks.ts).
   * Områdets uke når ingen kilde sier noe.
   */
  week: number
  /**
   * Satt når kildene er uenige om raden (content/questions/areas.yaml, `contested`):
   * teksten sier hva de sier. Da godtas også «påvirkes ikke».
   */
  contested?: string
}

/**
 * Hvordan betingelsen formuleres:
 *   signal  et hormon eller annet signal («insulin»)
 *   ratio   et stoff med en motpart (`pairedWith`): «høyt forhold NADH/NAD⁺»
 *   level   et annet stoff: «mye sitrat»
 */
export type ConditionKind = 'signal' | 'ratio' | 'level'

export interface RegulationItem {
  /** `regitem:<regulator>:<område>` */
  id: string
  regulator: Metabolite
  condition: ConditionKind
  /** Motparten i et forhold, f.eks. NAD⁺ for NADH. */
  pair?: Metabolite
  /** Betingelsen slik området skriver den (`conditions`), når navnet alene ikke er nok. */
  text?: string
  area: Area
  /** Tidligste moduluke blant radene med fasit. Distraktorene teller ikke. */
  week: number
  rows: RegulationRow[]
}

/** Høyst så mange distraktorer per oppgave. */
export const MAX_DISTRACTORS = 2

/**
 * Mekanismer der regulatoren virker gjennom et mellomledd (en kinase, en fosfatase,
 * genuttrykk eller en annen regulator). En regulator som har en slik innføring et sted,
 * regnes som et bredt signal.
 */
const BROAD_MECHANISMS: ReadonlySet<Regulation['mechanism']> = new Set([
  'indirect',
  'covalent',
  'induction',
  'repression',
])

/** Mekanismene regulatoren bruker i innholdet, på tvers av alle reaksjoner. */
function mechanismsOf(graph: Graph, regulatorId: string): Set<Regulation['mechanism']> {
  return new Set(regulatedBy(graph, regulatorId).map((hit) => hit.regulation.mechanism))
}

/**
 * Sant når innholdet knytter `regulator` til et signal (hormon): navnet står i notatet på
 * et signal, eller i en reguleringsinnføring der et signal er regulatoren. Enten følger
 * hormonet nivået av stoffet (insulin og glukagon er beskrevet med «høyt» og «lavt
 * blodsukker», og «blodsukker» er et av navnene på glukose), eller så endrer hormonet
 * nivået av det (fruktose-2,6-bisfosfat). I begge tilfeller henger stoffet sammen med alt
 * hormonet styrer, og innholdet lister ikke hele den virkningen.
 *
 * Regelen er med vilje raus: den fjerner heller en distraktor for mye enn å påstå
 * «påvirkes ikke» om noe forelesningen sier påvirkes.
 */
function drivesSignal(graph: Graph, regulator: Metabolite): boolean {
  if (regulator.kind === 'signal') return false
  const names = allNames(regulator.name)
  const signals = new Set<string>()
  for (const metabolite of graph.metabolites.values()) {
    if (metabolite.kind !== 'signal') continue
    signals.add(metabolite.id)
    if (metabolite.note && mentionsAny(metabolite.note, names)) return true
  }
  for (const reaction of graph.reactions.values()) {
    for (const entry of reaction.regulation) {
      if (!signals.has(entry.by)) continue
      const texts = [entry.note, ...(entry.via ? [entry.via] : [])]
      if (texts.some((text) => mentionsAny(text, names))) return true
    }
  }
  return false
}

const broadCache = new WeakMap<Graph, Map<string, boolean>>()

/** Sant når regulatoren virker bredt, slik at «påvirkes ikke» ikke kan påstås om noe enzym. */
export function isBroadRegulator(graph: Graph, regulator: Metabolite): boolean {
  if (regulator.kind === 'signal') return true
  let cache = broadCache.get(graph)
  if (!cache) {
    cache = new Map()
    broadCache.set(graph, cache)
  }
  const known = cache.get(regulator.id)
  if (known !== undefined) return known
  const broad =
    [...mechanismsOf(graph, regulator.id)].some((mechanism) => BROAD_MECHANISMS.has(mechanism)) ||
    drivesSignal(graph, regulator)
  cache.set(regulator.id, broad)
  return broad
}

function rowKey(regulatorId: string, reactionId: string): string {
  return `reg:${regulatorId}:${reactionId}`
}

/** Alle tekstene innholdet har om reguleringen av én reaksjon. */
function regulationTexts(reaction: Reaction): string[] {
  return reaction.regulation.flatMap((entry) => [entry.note, ...(entry.via ? [entry.via] : [])])
}

/** Alle tekstene innholdet har om selve reaksjonen. */
function reactionTexts(reaction: Reaction): string[] {
  return [
    reaction.core.oneLiner,
    ...reaction.core.mustKnow,
    ...(reaction.core.mnemonic ? [reaction.core.mnemonic] : []),
    ...(reaction.explanation ? [reaction.explanation] : []),
  ]
}

function regulatorNames(graph: Graph, regulator: Metabolite): string[] {
  const names = allNames(regulator.name)
  const pair = regulator.pairedWith ? graph.metabolites.get(regulator.pairedWith) : undefined
  return pair ? [...names, ...allNames(pair.name)] : names
}

/**
 * Sant når innholdet ikke gir noen grunn til å tro at `regulator` virker på enzymet i
 * `reaction`. Brukes til å velge distraktorer, og av testen som kontrollerer dem.
 *
 * Reglene (alle må holde):
 *  1. Regulatoren er ikke et bredt signal: ikke et hormon eller annet signal (`kind:
 *     signal`), ingen av innføringene dens virker gjennom et mellomledd (kovalent
 *     modifisering, induksjon, represjon, indirekte), og innholdet sier ikke at et hormon
 *     følger nivået av den (glukose: «høyt blodsukker» gir insulin). Slike regulatorer
 *     virker bredt, og innholdet lister ikke alt de gjør, så «påvirkes ikke» kan ikke
 *     påstås.
 *  2. Reaksjonen er selv regulert og har et enzym, og minst én av reguleringene dens har
 *     en mekanisme regulatoren også bruker (f.eks. allosterisk). Da har innholdet faktisk
 *     listet den typen regulatorer for enzymet, og det er et troverdig alternativ.
 *  3. Ingen av enzymets reaksjoner har en reguleringsinnføring med regulatoren eller
 *     motparten dens (`pairedWith`, f.eks. ADP for ATP).
 *  4. Verken regulatoren eller motparten er substrat, produkt eller kofaktor i noen av
 *     enzymets reaksjoner.
 *  5. Ingen tekst om enzymets reaksjoner (kjernepunkter, forklaring, reguleringsnotater)
 *     nevner regulatoren eller motparten.
 *  6. Ingen av regulatorens egne innføringer nevner enzymet i teksten.
 *  7. I `regulationSummary` for veiene enzymet står i: ingen setning som nevner regulatoren
 *     eller motparten, nevner også enzymet, og ingen slik setning er en generell regel
 *     (en setning som ikke nevner noe enzym i veien).
 *  8. Regulatoren virker ikke på enzymet ett ledd unna: ingen reaksjon regulatoren (eller
 *     motparten) styrer, har et hovedsubstrat eller hovedprodukt som selv regulerer
 *     enzymet. Fruktose-2,6-bisfosfat aktiverer PFK-1, og produktet fruktose-1,6-bisfosfat
 *     aktiverer pyruvatkinase, så pyruvatkinase er ikke «upåvirket» av
 *     fruktose-2,6-bisfosfat.
 */
export function isSafeDistractor(graph: Graph, regulator: Metabolite, reaction: Reaction): boolean {
  if (isBroadRegulator(graph, regulator)) return false
  if (reaction.regulation.length === 0 || !reaction.enzyme) return false
  const enzyme = graph.enzymes.get(reaction.enzyme)
  if (!enzyme) return false
  const mechanisms = mechanismsOf(graph, regulator.id)
  if (!reaction.regulation.some((entry) => mechanisms.has(entry.mechanism))) return false

  const ids = new Set([regulator.id, ...(regulator.pairedWith ? [regulator.pairedWith] : [])])
  const names = regulatorNames(graph, regulator)
  const enzymeNames = [
    ...allNames(enzyme.name),
    ...enzyme.isozymes.flatMap((isozyme) => allNames(isozyme.name)),
  ]
  const siblings = reactionsOfEnzyme(graph, enzyme.id)

  for (const sibling of siblings) {
    if (sibling.regulation.some((entry) => ids.has(entry.by))) return false
    if (sibling.participants.some((p) => ids.has(p.m))) return false
    const texts = [...regulationTexts(sibling), ...reactionTexts(sibling)]
    if (texts.some((text) => mentionsAny(text, names))) return false
  }

  for (const other of graph.reactions.values()) {
    for (const entry of other.regulation) {
      if (!ids.has(entry.by)) continue
      const texts = [entry.note, ...(entry.via ? [entry.via] : [])]
      if (texts.some((text) => mentionsAny(text, enzymeNames))) return false
    }
  }

  for (const sibling of siblings) {
    for (const hit of pathwaysOfReaction(graph, sibling.id)) {
      const summary = hit.pathway.regulationSummary
      if (!summary) continue
      const pathwayEnzymeNames = hit.pathway.steps.flatMap((step) => {
        const stepEnzymeId = graph.reactions.get(step.reaction)?.enzyme
        const stepEnzyme = stepEnzymeId ? graph.enzymes.get(stepEnzymeId) : undefined
        return stepEnzyme ? allNames(stepEnzyme.name) : []
      })
      for (const sentence of sentences(summary)) {
        if (!mentionsAny(sentence, names)) continue
        if (mentionsAny(sentence, enzymeNames)) return false
        if (!mentionsAny(sentence, pathwayEnzymeNames)) return false
      }
    }
  }

  // Regel 8: stoffene i trinnene regulatoren styrer, og motpartene deres.
  const downstream = new Set<string>()
  for (const hit of [...ids].flatMap((id) => regulatedBy(graph, id))) {
    for (const participant of hit.reaction.participants) {
      if (participant.role !== 'main') continue
      downstream.add(participant.m)
      const pair = graph.metabolites.get(participant.m)?.pairedWith
      if (pair) downstream.add(pair)
    }
  }
  for (const sibling of siblings) {
    if (sibling.regulation.some((entry) => downstream.has(entry.by))) return false
  }
  return true
}

/** Vevene innføringene gjelder i, når alle er avgrenset til vev. Ellers tom liste. */
function sharedTissues(entries: readonly Regulation[]): string[] {
  if (entries.some((entry) => !entry.tissues || entry.tissues.length === 0)) return []
  return [...new Set(entries.flatMap((entry) => entry.tissues ?? []))]
}

/** Det innføringene til sammen sier om virkningen, eller null når de er uenige. */
function agreedEffect(entries: readonly Regulation[]): Regulation['effect'] | null {
  const effects = new Set(entries.map((entry) => entry.effect))
  return effects.size === 1 ? entries[0].effect : null
}

function rowLabels(
  graph: Graph,
  reaction: Reaction,
  enzyme: Enzyme,
  entries: readonly Regulation[],
): { label: string; sublabel?: string } {
  // Gjelder alle innføringene samme isoform, er det isoformen som reguleres.
  const isozymeIds = new Set(entries.map((entry) => entry.isozyme))
  const onlyIsozyme = isozymeIds.size === 1 ? [...isozymeIds][0] : undefined
  const isozyme = onlyIsozyme
    ? enzyme.isozymes.find((candidate) => candidate.id === onlyIsozyme)
    : undefined
  if (isozyme) return { label: fullName(isozyme.name), sublabel: `isoform av ${enzyme.name.nb}` }
  // Et enzym med flere regulerte reaksjoner (PFK-2/FBPase-2) trenger reaksjonen i tillegg.
  const regulatedSiblings = reactionsOfEnzyme(graph, enzyme.id).filter(
    (sibling) => sibling.regulation.length > 0,
  )
  if (regulatedSiblings.length > 1) {
    return { label: fullName(enzyme.name), sublabel: reaction.name.nb }
  }
  return { label: fullName(enzyme.name) }
}

/** Alle oppgavene, i en fast rekkefølge. Samme innhold gir alltid samme oppgaver. */
export function generateRegulationItems(graph: Graph, index: AreaIndex): RegulationItem[] {
  // regulator → reaksjon → innføringer
  const byRegulator = new Map<string, Map<string, Regulation[]>>()
  for (const reaction of graph.reactions.values()) {
    for (const entry of reaction.regulation) {
      const perReaction = byRegulator.get(entry.by) ?? new Map<string, Regulation[]>()
      const list = perReaction.get(reaction.id) ?? []
      list.push(entry)
      perReaction.set(reaction.id, list)
      byRegulator.set(entry.by, perReaction)
    }
  }

  const regulated = [...graph.reactions.values()].filter(
    (reaction) => reaction.regulation.length > 0 && reaction.enzyme,
  )
  const items: RegulationItem[] = []

  for (const regulatorId of [...byRegulator.keys()].sort()) {
    const regulator = graph.metabolites.get(regulatorId)
    if (!regulator) continue
    const perReaction = byRegulator.get(regulatorId)
    if (!perReaction) continue
    const pair = regulator.pairedWith ? graph.metabolites.get(regulator.pairedWith) : undefined
    const condition: ConditionKind =
      regulator.kind === 'signal' ? 'signal' : pair ? 'ratio' : 'level'

    // Radene med fasit, gruppert på område.
    const targetsByArea = new Map<string, RegulationRow[]>()
    for (const [reactionId, entries] of perReaction) {
      const reaction = graph.reactions.get(reactionId)
      const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      if (!reaction || !enzyme) continue
      const area = index.ofReaction.get(reactionId)
      const effect = agreedEffect(entries)
      // Uten område kan raden ikke plasseres. Uenige innføringer gir ikke én fasit.
      if (!area || !effect) continue
      const contested = area.contested.find(
        (entry) => entry.by === regulatorId && entry.reaction === reactionId,
      )
      const row: RegulationRow = {
        key: rowKey(regulatorId, reactionId),
        reaction,
        enzyme,
        ...rowLabels(graph, reaction, enzyme, entries),
        expected: effect,
        tissues: sharedTissues(entries),
        entries,
        week: index.weekOfReaction.get(reactionId) ?? area.moduleWeek,
        ...(contested ? { contested: contested.note } : {}),
      }
      const rows = targetsByArea.get(area.id) ?? []
      rows.push(row)
      targetsByArea.set(area.id, rows)
    }

    for (const area of index.areas) {
      const targets = targetsByArea.get(area.id)
      if (!targets || targets.length === 0) continue
      const targetEnzymes = new Set(targets.map((row) => row.enzyme.id))
      const usedEnzymes = new Set<string>()
      const distractors: RegulationRow[] = []
      const candidates = stableShuffle(
        regulated.filter((reaction) => index.ofReaction.get(reaction.id)?.id === area.id),
        (reaction) => `${regulatorId}:${reaction.id}`,
      )
      for (const reaction of candidates) {
        if (distractors.length >= MAX_DISTRACTORS) break
        const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
        if (!enzyme || targetEnzymes.has(enzyme.id) || usedEnzymes.has(enzyme.id)) continue
        if (!isSafeDistractor(graph, regulator, reaction)) continue
        usedEnzymes.add(enzyme.id)
        distractors.push({
          key: rowKey(regulatorId, reaction.id),
          reaction,
          enzyme,
          label: fullName(enzyme.name),
          expected: 'none',
          tissues: [],
          entries: [],
          week: index.weekOfReaction.get(reaction.id) ?? area.moduleWeek,
        })
      }
      items.push({
        id: `regitem:${regulatorId}:${area.id}`,
        regulator,
        condition,
        ...(pair ? { pair } : {}),
        ...(regulatorId in area.conditions ? { text: area.conditions[regulatorId] } : {}),
        area,
        week: Math.min(...targets.map((row) => row.week)),
        rows: stableShuffle([...targets, ...distractors], (row) => row.key),
      })
    }
  }
  return items
}

/**
 * Oppgaven slik den stilles med pensum til og med `uptoWeek`: bare radene som er forelest
 * da. Et område kan ha trinn fra flere moduluker (acetyl-CoA-karboksylase er vist i
 * moduluke 14, hormonsensitiv lipase i moduluke 15), og en rad som ikke er forelest ennå,
 * skal ikke stilles. Null når ingen rad med fasit er igjen.
 */
export function regulationItemUpTo(
  item: RegulationItem,
  uptoWeek: number | null,
): RegulationItem | null {
  if (uptoWeek === null) return item
  if (!inPensum(item.week, uptoWeek)) return null
  const rows = item.rows.filter((row) => inPensum(row.week, uptoWeek))
  return rows.length === item.rows.length ? item : { ...item, rows }
}

/** «høyt forhold NADH/NAD⁺», «høy konsentrasjon av sitrat», «insulin». Bare navn fra innholdet. */
export function conditionText(
  item: Pick<RegulationItem, 'regulator' | 'condition' | 'pair' | 'text'>,
): string {
  if (item.text) return item.text
  const name = shortName(item.regulator.name)
  if (item.condition === 'signal') return item.regulator.name.nb
  if (item.condition === 'ratio' && item.pair) {
    return `høyt forhold ${name}/${shortName(item.pair.name)}`
  }
  return `høy konsentrasjon av ${item.regulator.name.nb}`
}

/** Hva slags betingelse det er, til etiketten over den. */
export const CONDITION_LABELS: Record<ConditionKind, string> = {
  signal: 'Signal',
  ratio: 'Forhold',
  level: 'Nivå',
}

/**
 * Fasiten for én rad, som andel riktig (1 eller 0). Der kildene er uenige (`contested`),
 * er også «påvirkes ikke» riktig.
 */
export function scoreRow(row: RegulationRow, answer: Expected | undefined): number {
  if (answer === undefined) return 0
  if (answer === row.expected) return 1
  return row.contested !== undefined && answer === 'none' ? 1 : 0
}
