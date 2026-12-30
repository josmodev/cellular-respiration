// Katalogen: alt som kan øves på i «Øv», bygget én gang fra innholdet. De håndskrevne
// spørsmålene leses fra content/questions, resten lages av generatorene. Herfra kommer
// også utvalgene mestringen regnes over (område, vei, moduluke) og filtrene.
import { type Graph, hasContent } from '../model/graph'
import { loadGraph } from '../model/load'
import type { Pathway } from '../model/schema'
import { type AreaIndex, buildAreaIndex, inPensum } from './areas'
import { type Card, generateCards } from './cards'
import { generateHubItems, type HubItem } from './hubs'
import { loadQuiz, type QuizContent } from './load'
import { generateMapPrompts, type MapPrompt } from './mapquiz'
import type { Settings } from './progress'
import { generateRegulationItems, type RegulationItem } from './regulation'
import { type DepthIndex, buildDepthIndex, regulationAtDepth } from './depth'
import type { Area, ExamSets, Question } from './schema'

/** Delene katalogen deler oppgavene i (fra før trappen; brukes av utvalgene og testene). */
export type Part = 'explain' | 'regulation' | 'hubs' | 'cards'

/** Én øvbar ting med resultatnøkkel, område, vei og moduluke. */
export interface CatalogItem {
  /** Nøkkelen resultatet lagres på. */
  key: string
  part: Part
  areaIds: string[]
  pathwayIds: string[]
  week: number
  /** «Forklar kort»: stilt flere ganger på eksamen. */
  repeated?: boolean
  /** «Hva skjer når»: enzymet raden gjelder. */
  enzymeId?: string
}

export interface Catalog {
  index: AreaIndex
  questions: Question[]
  regulation: RegulationItem[]
  hubs: HubItem[]
  cards: Card[]
  mapPrompts: MapPrompt[]
  /** Eksamensformatet og reglene for eksamenssettene (content/questions/sets.yaml), eller null. */
  sets: ExamSets | null
  /** Hvor godt hvert trinn må kunnes til eksamen, eller null uten nivåer. */
  depth: DepthIndex | null
  /** Alt som kan øves, én innføring per resultatnøkkel. */
  items: CatalogItem[]
  /**
   * Modulukene det finnes oppgaver for, stigende. Ukene regnes ut fra kildene, som i
   * ukevisningen på kartet (src/derive/moduleWeeks.ts). Støtteukene uten egne oppgaver
   * (moduluke 11 og 12) er derfor ikke med.
   */
  weeks: number[]
}

/** Veiene med innhold et spørsmål hører til: de det lenker til, ellers veiene til reaksjonene. */
function questionPathways(graph: Graph, question: Question): string[] {
  const ids = new Set<string>()
  for (const id of question.links.pathways) {
    const pathway = graph.pathways.get(id)
    if (pathway && hasContent(pathway)) ids.add(id)
  }
  if (ids.size > 0) return [...ids]
  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway)) continue
    if (pathway.steps.some((step) => question.links.reactions.includes(step.reaction))) {
      ids.add(pathway.id)
    }
  }
  return [...ids]
}

export function buildCatalog(graph: Graph, quiz: QuizContent): Catalog {
  const index = buildAreaIndex(graph, quiz.areas)
  const questions = quiz.questions.filter((question) => index.byId.has(question.area))
  const depth = quiz.depth ? buildDepthIndex(quiz.depth) : null
  const regulation = regulationAtDepth(generateRegulationItems(graph, index), depth)
  const hubs = generateHubItems(graph, index)
  const cards = generateCards(graph, index)
  const mapPrompts = generateMapPrompts(graph, index)

  const items: CatalogItem[] = []
  for (const question of questions) {
    items.push({
      key: questionKey(question),
      part: 'explain',
      areaIds: [question.area],
      pathwayIds: questionPathways(graph, question),
      week: question.moduleWeek,
      repeated: question.askedRepeatedly,
    })
  }
  for (const item of regulation) {
    for (const row of item.rows) {
      const pathwayIds: string[] = []
      for (const pathway of graph.pathways.values()) {
        if (!hasContent(pathway)) continue
        if (pathway.steps.some((step) => step.reaction === row.reaction.id)) {
          pathwayIds.push(pathway.id)
        }
      }
      items.push({
        key: row.key,
        part: 'regulation',
        areaIds: [item.area.id],
        pathwayIds,
        week: row.week,
        enzymeId: row.enzyme.id,
      })
    }
  }
  for (const hub of hubs) {
    items.push({
      key: hub.key,
      part: 'hubs',
      areaIds: hub.areaIds,
      pathwayIds: hub.pathwayIds,
      week: hub.week,
    })
  }
  for (const card of cards) {
    items.push({
      key: card.id,
      part: 'cards',
      areaIds: [card.area.id],
      pathwayIds: card.pathwayIds,
      week: card.week,
    })
  }

  const weeks = [...new Set(items.map((item) => item.week))].sort((a, b) => a - b)
  const sets = quiz.sets ?? null
  return { index, questions, regulation, hubs, cards, mapPrompts, sets, depth, items, weeks }
}

export function questionKey(question: Question): string {
  return `q:${question.id}`
}

let cached: Catalog | undefined

/** Katalogen for det ekte innholdet. Bygges bare én gang. */
export function loadCatalog(): Catalog {
  cached ??= buildCatalog(loadGraph().graph, loadQuiz().content)
  return cached
}

/* ---------- filtre ---------- */

export type Filter = Pick<Settings, 'uptoWeek' | 'area' | 'repeatedOnly'>

/** Sant når noe med denne moduluken og disse områdene er innenfor filteret. */
export function inScope(filter: Filter, week: number, areaIds: readonly string[]): boolean {
  if (!inPensum(week, filter.uptoWeek)) return false
  if (filter.area !== null && !areaIds.includes(filter.area)) return false
  return true
}

export function filterQuestions(questions: readonly Question[], filter: Filter): Question[] {
  return questions.filter(
    (question) =>
      inScope(filter, question.moduleWeek, [question.area]) &&
      (!filter.repeatedOnly || question.askedRepeatedly),
  )
}

/**
 * Områdene som er igjen når pensumfilteret er satt: de som har minst ett spørsmål, én
 * reguleringsrad eller ett kort fra en moduluke filteret dekker. Har et område trinn som
 * er forelest før området selv, er området med fra den første uken, med bare de
 * oppgavene.
 *
 * Knutepunktene teller ikke her: en knutepunktoppgave hører til alle områdene stoffet
 * berører, og uken dens er den tidligste av dem. Sitrat er forelest i moduluke 13, men
 * det åpner ikke området for lipidsyntese.
 */
export function areasUpTo(
  catalog: Pick<Catalog, 'index' | 'items'>,
  uptoWeek: number | null,
): Area[] {
  if (uptoWeek === null) return [...catalog.index.areas]
  const open = new Set<string>()
  for (const item of catalog.items) {
    if (item.part === 'hubs' || !inPensum(item.week, uptoWeek)) continue
    for (const id of item.areaIds) open.add(id)
  }
  return catalog.index.areas.filter((area) => open.has(area.id))
}

/** Veiene med innhold i et område, i den rekkefølgen området lister dem. */
export function pathwaysOfArea(graph: Graph, area: Area): Pathway[] {
  const out: Pathway[] = []
  for (const id of area.pathways) {
    const pathway = graph.pathways.get(id)
    if (pathway && hasContent(pathway)) out.push(pathway)
  }
  return out
}

/**
 * Rekkefølgen oppgaver tas i: de som ikke er prøvd først (og blant dem det som er stilt
 * flere ganger på eksamen), deretter svakest resultat først, og eldst først blant like.
 */
export function practiceOrder<T>(
  entries: readonly T[],
  keyOf: (entry: T) => string,
  results: Readonly<Record<string, { history: { d: string; s: number }[] }>>,
  repeatedOf: (entry: T) => boolean = () => false,
): T[] {
  return entries
    .map((entry, order) => {
      const history = results[keyOf(entry)]?.history
      const last = history && history.length > 0 ? history[history.length - 1] : undefined
      return { entry, order, last, repeated: repeatedOf(entry) }
    })
    .sort((a, b) => {
      if (!a.last !== !b.last) return a.last ? 1 : -1
      if (!a.last || !b.last) return Number(b.repeated) - Number(a.repeated) || a.order - b.order
      return a.last.s - b.last.s || a.last.d.localeCompare(b.last.d) || a.order - b.order
    })
    .map(({ entry }) => entry)
}

/* ---------- kontrollstatus ---------- */

function isDraft(entry: { review: { status: string } } | undefined): boolean {
  return entry?.review.status === 'draft'
}

/** Sant når kortet bygger på en reaksjon, et enzym eller en vei som er utkast. */
export function isDraftCard(graph: Graph, card: Card): boolean {
  const reaction = card.reactionId ? graph.reactions.get(card.reactionId) : undefined
  const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  const pathway = card.pathwayId ? graph.pathways.get(card.pathwayId) : undefined
  return isDraft(reaction) || isDraft(enzyme) || isDraft(pathway) || isDraft(card.area)
}

/** Sant når en av radene i reguleringsoppgaven bygger på en reaksjon som er utkast. */
export function isDraftRegulation(item: RegulationItem): boolean {
  return item.rows.some((row) => isDraft(row.reaction))
}

/** Sant når en av inngangene eller utgangene bygger på noe som er utkast. */
export function isDraftHub(hub: HubItem): boolean {
  return (
    isDraft(hub.metabolite) ||
    hub.entries.some((entry) => isDraft(entry.reaction) || entry.pathways.some(isDraft))
  )
}

/**
 * Sant når alt i «Øv» er utkast. Da sier merknaden øverst på siden det én gang, og det
 * enkelte kort og den enkelte oppgave trenger ikke sitt eget merke. Er noe kontrollert,
 * merkes hver oppgave for seg.
 */
export function everythingDraft(graph: Graph, catalog: Catalog): boolean {
  return (
    catalog.questions.every(isDraft) &&
    catalog.cards.every((card) => isDraftCard(graph, card)) &&
    catalog.regulation.every(isDraftRegulation) &&
    catalog.hubs.every(isDraftHub)
  )
}
