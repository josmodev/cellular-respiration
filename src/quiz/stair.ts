// Trappen: de fire trinnene i hvert tema (område) som ren logikk. Ingen grensesnitt og
// ingen lagring: alt her regnes ut fra innholdet (via katalogen) og fra resultatene som
// sendes inn. Designet står i ovingsdesign/SPEC.md (del 2, 5 og 6).
//
//   1 Kjenn igjen         navnekortene (enzym ↔ trinn, kompartment)
//   2 Gjenkall på kartet  kartoppgavene: runde A «finn», runde B og C «navngi»
//   3 Forstå              «Hva skjer når» (runde A og B) og de andre kortene (runde C)
//   4 Eksamen             alle håndskrevne spørsmål i temaet
//
// Knutepunktene står utenfor trappen, som «På tvers».
//
// Koden kjenner ingen biokjemi. Kjernen (det som teller i trinn 1 og 2) utledes av flagg,
// `reversible`, `regulation`, spørsmålenes `links` (reaksjoner, enzymer og stoffer) og `hub`
// i innholdet, og avgrenses av eksamensnivåene i content/exam/depth.yaml: bare det som må
// kunnes utenat, er kjerne, og det som bare er til orientering, øves ikke.
// Alt regnes innenfor «Pensum hittil» (til og med moduluke N).
//
// Tersklene er designvalg, ikke fakta, og står som navngitte konstanter her.
import { type Graph, hasContent, pathwaySteps } from '../model/graph'
import type { Reaction } from '../model/schema'
import { inPensum } from './areas'
import { type CardKind, countsAsIrreversible } from './cards'
import type { Catalog } from './catalog'
import { cardAtDepth, depthOf } from './depth'
import { hubPosableUpTo } from './hubs'
import type { MapPrompt } from './mapquiz'
import type { Attempt } from './progress'
import { regulationItemUpTo } from './regulation'
import type { SrsState } from './scheduler'
import type { Area, Question } from './schema'

/* ---------- konstanter (designvalg, SPEC 2.6 og 5.3) ---------- */

/** Trinnverdi fra denne andelen: «klar for neste». Under den etter bestått: «trenger repetisjon». */
export const READY_THRESHOLD = 0.6
/** Andelen tellende oppgaver som må sitte for at trinn 1–3 er bestått. */
export const PASS_SHARE = 0.8
/** Det et nøkkelspørsmål minst må ha på et forsinket forsøk (trinn 4). */
export const KEY_QUESTION_SCORE = 0.75
/** Så mange dager etter at stikkordene sist ble vist, må forsøket på et nøkkelspørsmål være. */
export const KEY_QUESTION_DELAY_DAYS = 3
/** Et eksamensspørsmål stilles tidligst så mange dager etter at stikkordene er vist. */
export const EXAM_REPEAT_DELAY_DAYS = 3
/** Færre tellende oppgaver enn dette, og trinnet vises som strek. */
export const MIN_COUNTING_TASKS = 3
/** Så mange nøkkelspørsmål fylles det opp til når temaet har færre gjengangere. */
export const MIN_KEY_QUESTIONS = 2
/** Så mange av de siste dagsforsøkene teller i oppgaveverdien. */
export const RECENT_DAY_ATTEMPTS = 3
/** Faktoren verdien ganges med når oppgaven har forfalt med mer enn ett intervall. */
export const OVERDUE_FACTOR = 0.5
/**
 * Om et første forsøk på et nøkkelspørsmål, uten at stikkordene er sett før, beviser det.
 * Av (designvalg, SPEC 1.2): et trinn er bestått først når noe er klart på nytt en annen dag,
 * så trinn 4 skal ikke kunne bestås på én økt. Studenten kan snu det.
 */
export const COLD_ATTEMPT_PROVES = false
/** Slingringsmonn for flyttall når en andel sammenlignes med en terskel. */
const EPSILON = 1e-9

/** Sant når `value` er minst `threshold`, uten at flyttallsavrunding avgjør. */
export function atLeast(value: number, threshold: number): boolean {
  return value >= threshold - EPSILON
}

/** Høyst så mange oppgaver i en temaøkt (trinn 1–3). */
export const SESSION_TASKS = 12
/** Høyst så mange spørsmål i en økt i trinn 4. */
export const EXAM_SESSION_QUESTIONS = 3
/** Tidsramme per dag for dagens repetisjon, i minutter. */
export const DEFAULT_MINUTES_PER_DAY = 15
export const MINUTES_PER_DAY_CHOICES = [10, 15, 25] as const

/* ---------- trinn, runder og oppgaver ---------- */

export type StepNo = 1 | 2 | 3 | 4
export const STEPS: readonly StepNo[] = [1, 2, 3, 4]
export type Round = 'A' | 'B' | 'C'

export const STEP_NAMES: Record<StepNo, string> = {
  1: 'Kjenn igjen',
  2: 'Gjenkall på kartet',
  3: 'Forstå',
  4: 'Eksamen',
}

/** Rundene i et trinn. Trinn 1 og 4 har ingen runder. */
export const STEP_ROUNDS: Record<StepNo, readonly Round[]> = {
  1: [],
  2: ['A', 'B', 'C'],
  3: ['A', 'B', 'C'],
  4: [],
}

/** Rundene som teller i trinnverdien. Trinn 1 og 4 teller uten runder. */
export const COUNTING_ROUNDS: Record<StepNo, readonly Round[]> = {
  1: [],
  2: ['C'],
  3: ['B', 'C'],
  4: [],
}

/**
 * Hva slags oppgave det er. Bestemmer hvilket trinn den hører til, hva «klart» betyr,
 * og tidsanslaget.
 */
export type TaskFamily = 'card' | 'map-find' | 'map-name' | 'regitem' | 'question' | 'hub'

/**
 * Laveste resultat (`s`, 0–1) på et dagsforsøk som regnes som klart (SPEC 5.2: alt under
 * kravet er `again`). Kort: «Usikker» (0,5) er klart. Navn og «Hva skjer når»: alt riktig.
 * Spørsmål og knutepunkter: 80 %.
 */
export const CLEARED_SCORE: Record<TaskFamily, number> = {
  card: 0.5,
  'map-find': 1,
  'map-name': 1,
  regitem: 1,
  question: 0.8,
  hub: 0.8,
}

/**
 * Tidsanslag per oppgave i sekunder (SPEC 5.3). Spørsmål regnes ut av vekttallet og
 * eksamensformatet i innholdet, og står derfor ikke her. `map-find` lagres ikke og står
 * ikke i dagens repetisjon.
 */
export const TASK_SECONDS: Partial<Record<TaskFamily, number>> = {
  card: 15,
  'map-name': 20,
  regitem: 60,
  hub: 90,
}

/** Navnekortene er trinn 1. Resten av kortene er trinn 3 runde C (SPEC 1.1). */
export const NAME_CARD_KINDS: ReadonlySet<CardKind> = new Set<CardKind>([
  'enzyme-of',
  'reaction-of',
  'compartment-enzyme',
  'compartment-pathway',
])

export function stepOfCardKind(kind: CardKind): 1 | 3 {
  return NAME_CARD_KINDS.has(kind) ? 1 : 3
}

export interface StairTask {
  /** Resultatnøkkelen (`card:…`, `map:name:…`, `regitem:…`, `q:…`, `hub:…`). */
  key: string
  family: TaskFamily
  /** Trinnet, eller `across` for knutepunktene. */
  step: StepNo | 'across'
  /** Rundene oppgaven stilles i. Tom for trinn 1, 4 og knutepunkter. */
  rounds: readonly Round[]
  /** Teller i trinnverdien og for bestått. */
  counts: boolean
  /** Hører til kjernen. Bare trinn 1 og 2 skiller mellom kjerne og resten. */
  core: boolean
  /** Temaet som eier oppgaven (første område vinner, som i dag). Tom for knutepunkter. */
  areaId: string
  /** Temaene oppgaven hører til. Flere bare for knutepunkter. */
  areaIds: readonly string[]
  week: number
  reactionId?: string
  /** Metabolitt- eller enzym-id for kartoppgaver og navnekort om enzymer. */
  targetId?: string
  pathwayIds: readonly string[]
  /**
   * Kort beskrivelse til utskrift og feilsøking. Kan være selve svaret (navnet som spørres
   * etter, spørsmålets emne), og skal aldri vises før svaret.
   */
  debugLabel: string
}

/** Hvorfor et trinn vises som strek. */
export type Unavailable = 'not-drawn' | 'too-few'

export interface StairStep {
  step: StepNo
  /** Oppgavene temaet eier i trinnet, i den rekkefølgen trinnet tar dem. */
  tasks: StairTask[]
  /** De som teller i verdien og for bestått. */
  counting: StairTask[]
  /**
   * Oppgavene per runde. I trinn 2 runde A og B er hele veien med, også stoffer og enzymer
   * som eies av et annet tema (de teller ikke og lagres ikke).
   */
  rounds: Partial<Record<Round, StairTask[]>>
  unavailable: Unavailable | null
  /** Trinn 4: nøkkelspørsmålene (resultatnøkler). Ellers tom. */
  keyQuestions: string[]
  /** Trinn 2: `map:name`-nøklene for kjerneenzymene, som må skrives med fullt navn én gang. */
  fullNameRequired: string[]
}

/* ---------- kjernen ---------- */

export type CoreReason =
  | 'rate-limiting'
  | 'committed'
  | 'irreversible'
  | 'regulated'
  | 'exam-link'
  | 'participant'
  | 'hub'
  /** Står under `know` i content/exam/depth.yaml. */
  | 'exam-depth'

export interface CoreReaction {
  id: string
  reasons: CoreReason[]
  /** Spørsmålene (id) som lenker til reaksjonen, direkte eller via enzymet (`links.enzymes`). */
  questions: string[]
  enzymeId?: string
  week: number
}

export type CoreMetaboliteReason = 'participant' | 'hub' | 'exam-link' | 'exam-depth'

export interface CoreMetabolite {
  id: string
  reasons: CoreMetaboliteReason[]
  /** Kjernereaksjonene stoffet er hovedsubstrat eller hovedprodukt i. */
  via: string[]
  /** Spørsmålene (id) som lenker til stoffet (`links.metabolites`). */
  questions: string[]
  week: number
}

export interface Core {
  reactions: CoreReaction[]
  metabolites: CoreMetabolite[]
  /** Enzymene til kjernereaksjonene. */
  enzymes: string[]
  reactionIds: ReadonlySet<string>
  metaboliteIds: ReadonlySet<string>
  enzymeIds: ReadonlySet<string>
}

export interface AreaStair {
  area: Area
  /** Sant når temaet har minst én oppgave i pensum. */
  open: boolean
  /** Sant når minst én av temaets veier er tegnet på kartet. */
  drawn: boolean
  core: Core
  /** Trinnene 1–4, i rekkefølge. */
  steps: [StairStep, StairStep, StairStep, StairStep]
  /** Reaksjonene temaet eier, langs veiene. Det som ikke er kjerne, er «hele veien». */
  reactionIds: string[]
  /** Hovedstoffene i temaets veier, langs veiene. */
  metaboliteIds: string[]
}

export interface Stairs {
  uptoWeek: number | null
  areas: AreaStair[]
  /** Knutepunktene, utenfor trappen («På tvers»). */
  across: StairTask[]
  /** Alle oppgaver med eier, etter nøkkel. Knutepunktene er med. */
  tasks: ReadonlyMap<string, StairTask>
}

/** Veiene med innhold i et tema, i den rekkefølgen temaet lister dem. */
function areaPathways(graph: Graph, area: Area): string[] {
  return area.pathways.filter((id) => {
    const pathway = graph.pathways.get(id)
    return pathway !== undefined && hasContent(pathway)
  })
}

/**
 * Plassen hver reaksjon, hvert stoff og hvert enzym har «langs veien»: trinnrekkefølgen i
 * content/pathways, veiene i den rekkefølgen temaet lister dem. Stoffene står ved trinnet
 * der de først dukker opp (substrater før enzym før produkter).
 */
interface PathOrder {
  reactions: Map<string, number>
  metabolites: Map<string, number>
  enzymes: Map<string, number>
  pathways: Map<string, number>
}

function pathOrder(graph: Graph, pathwayIds: readonly string[]): PathOrder {
  const order: PathOrder = {
    reactions: new Map(),
    metabolites: new Map(),
    enzymes: new Map(),
    pathways: new Map(),
  }
  let at = 0
  const put = (map: Map<string, number>, id: string): void => {
    if (!map.has(id)) map.set(id, at)
    at += 1
  }
  for (const pathwayId of pathwayIds) {
    put(order.pathways, pathwayId)
    for (const step of pathwaySteps(graph, pathwayId)) {
      for (const p of step.substrates) put(order.metabolites, p.m)
      put(order.reactions, step.reaction.id)
      if (step.enzyme) put(order.enzymes, step.enzyme.id)
      for (const p of step.products) put(order.metabolites, p.m)
    }
  }
  return order
}

function reactionReasons(reaction: Reaction): CoreReason[] {
  const reasons: CoreReason[] = []
  if (reaction.flags.includes('rate-limiting')) reasons.push('rate-limiting')
  if (reaction.flags.includes('committed')) reasons.push('committed')
  // Samme regel som kortene om irreversible trinn: transport over en membran er ikke med.
  if (countsAsIrreversible(reaction)) reasons.push('irreversible')
  if (reaction.regulation.length > 0) reasons.push('regulated')
  return reasons
}

/**
 * Kjernen i ett tema (SPEC 2.6): reaksjonene temaet eier som er hastighetsbegrensende,
 * forpliktende, irreversible, regulerte eller lenket fra et spørsmål i pensum
 * (`links.reactions`, eller `links.enzymes` for enzymet som katalyserer dem);
 * hovedsubstratene og hovedproduktene deres; stoffene med `hub: true` i temaets veier; og
 * stoffene et spørsmål i pensum lenker til (`links.metabolites`) når de er hovedstoff i en
 * av temaets veier. Stofflenkene er et tillegg til SPEC 2.6, som bare nevner reaksjonene.
 * Bare det som er i pensum til og med `uptoWeek`.
 *
 * Har temaet eksamensnivåer (`catalog.depth`), bestemmer de: kjernen er trinnene under `know`,
 * og stoffene i `metabolites` (uten feltet: hovedstoffene i trinnene).
 */
export function deriveCore(
  graph: Graph,
  catalog: Pick<Catalog, 'index' | 'questions' | 'depth'>,
  area: Area,
  uptoWeek: number | null,
): Core {
  const { index } = catalog
  const depth = catalog.depth?.areas.get(area.id)
  const pathwayIds = areaPathways(graph, area)
  const order = pathOrder(graph, pathwayIds)

  const linkedBy = new Map<string, string[]>()
  const linkedMetabolite = new Map<string, Question[]>()
  const link = (reactionId: string, question: Question): void => {
    const list = linkedBy.get(reactionId) ?? []
    if (!list.includes(question.id)) list.push(question.id)
    linkedBy.set(reactionId, list)
  }
  for (const question of catalog.questions) {
    if (!inPensum(question.moduleWeek, uptoWeek)) continue
    for (const reactionId of question.links.reactions) link(reactionId, question)
    for (const enzymeId of question.links.enzymes) {
      for (const reactionId of order.reactions.keys()) {
        if (graph.reactions.get(reactionId)?.enzyme === enzymeId) link(reactionId, question)
      }
    }
    for (const metaboliteId of question.links.metabolites) {
      const list = linkedMetabolite.get(metaboliteId) ?? []
      if (!list.includes(question)) list.push(question)
      linkedMetabolite.set(metaboliteId, list)
    }
  }

  const reactions: CoreReaction[] = []
  for (const reactionId of order.reactions.keys()) {
    if (index.ofReaction.get(reactionId)?.id !== area.id) continue
    const reaction = graph.reactions.get(reactionId)
    if (!reaction) continue
    const week = index.weekOfReaction.get(reactionId) ?? area.moduleWeek
    if (!inPensum(week, uptoWeek)) continue
    const reasons = reactionReasons(reaction)
    const questions = linkedBy.get(reactionId) ?? []
    if (questions.length > 0) reasons.push('exam-link')
    if (depth) {
      if (depthOf(catalog.depth, reactionId) !== 'know') continue
      reasons.push('exam-depth')
    }
    if (reasons.length === 0) continue
    reactions.push({
      id: reactionId,
      reasons,
      questions,
      ...(reaction.enzyme ? { enzymeId: reaction.enzyme } : {}),
      week,
    })
  }

  const metabolites = new Map<string, CoreMetabolite>()
  const addMetabolite = (
    id: string,
    reason: CoreMetaboliteReason,
    week: number,
    via?: string,
    question?: string,
  ) => {
    const entry = metabolites.get(id) ?? { id, reasons: [], via: [], questions: [], week }
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason)
    if (via && !entry.via.includes(via)) entry.via.push(via)
    if (question && !entry.questions.includes(question)) entry.questions.push(question)
    entry.week = Math.min(entry.week, week)
    metabolites.set(id, entry)
  }
  const coreIds = new Set(reactions.map((reaction) => reaction.id))
  const weekOf = new Map(reactions.map((reaction) => [reaction.id, reaction.week]))
  for (const pathwayId of pathwayIds) {
    const pathwayWeek = index.weekOfPathway.get(pathwayId) ?? area.moduleWeek
    for (const step of pathwaySteps(graph, pathwayId)) {
      for (const p of [...step.substrates, ...step.products]) {
        if (depth?.metabolites) {
          if (depth.metabolites.includes(p.m) && inPensum(pathwayWeek, uptoWeek)) {
            const via = coreIds.has(step.reaction.id) ? step.reaction.id : undefined
            addMetabolite(p.m, 'exam-depth', pathwayWeek, via)
          }
          continue
        }
        if (coreIds.has(step.reaction.id)) {
          addMetabolite(
            p.m,
            'participant',
            weekOf.get(step.reaction.id) ?? area.moduleWeek,
            step.reaction.id,
          )
        }
        if (graph.metabolites.get(p.m)?.hub && inPensum(pathwayWeek, uptoWeek)) {
          addMetabolite(p.m, 'hub', pathwayWeek)
        }
        if (depth) continue
        // Både veien og trinnet må være i pensum (et delt trinn kan høre til en tidligere uke).
        const stepWeek = Math.max(
          pathwayWeek,
          index.weekOfReaction.get(step.reaction.id) ?? pathwayWeek,
        )
        if (!inPensum(stepWeek, uptoWeek)) continue
        for (const question of linkedMetabolite.get(p.m) ?? []) {
          addMetabolite(
            p.m,
            'exam-link',
            Math.max(stepWeek, question.moduleWeek),
            undefined,
            question.id,
          )
        }
      }
    }
  }
  const sortedMetabolites = [...metabolites.values()].sort(
    (a, b) => (order.metabolites.get(a.id) ?? 0) - (order.metabolites.get(b.id) ?? 0),
  )
  const enzymes: string[] = []
  for (const reaction of reactions) {
    if (reaction.enzymeId && !enzymes.includes(reaction.enzymeId)) enzymes.push(reaction.enzymeId)
  }
  return {
    reactions,
    metabolites: sortedMetabolites,
    enzymes,
    reactionIds: coreIds,
    metaboliteIds: new Set(sortedMetabolites.map((entry) => entry.id)),
    enzymeIds: new Set(enzymes),
  }
}

/* ---------- nøkkelspørsmål ---------- */

/** Vurdert mot de offisielle settene, og ikke spurt om i noen av dem. */
export function isNeverAsked(question: Pick<Question, 'examPapers' | 'askedRepeatedly'>): boolean {
  return question.examPapers === 0 && !question.askedRepeatedly
}

/** Hyppigst spurte tema først. Et spørsmål som ikke er vurdert, står etter dem som er spurt om. */
function byExamPapers(a: Question, b: Question): number {
  return (b.examPapers ?? 0.5) - (a.examPapers ?? 0.5)
}

/**
 * Nøkkelspørsmålene i trinn 4 (SPEC 2.6): gjengangerne. Har temaet færre enn
 * `MIN_KEY_QUESTIONS`, fylles det opp med `exam-paraphrased`-spørsmål, så med
 * temaene som er oftest spurt om, og deretter med
 * høyest vekttall. Det som aldri er spurt om, tas sist. Likt sorteres i filrekkefølge.
 */
export function selectKeyQuestions(questions: readonly Question[]): Question[] {
  const repeated = questions.filter((question) => question.askedRepeatedly)
  if (repeated.length >= MIN_KEY_QUESTIONS) return repeated
  const rest = questions
    .map((question, order) => ({ question, order }))
    .filter(({ question }) => !question.askedRepeatedly)
    .sort(
      (a, b) =>
        Number(isNeverAsked(a.question)) - Number(isNeverAsked(b.question)) ||
        Number(b.question.origin === 'exam-paraphrased') -
          Number(a.question.origin === 'exam-paraphrased') ||
        byExamPapers(a.question, b.question) ||
        b.question.points - a.question.points ||
        a.order - b.order,
    )
    .map(({ question }) => question)
  return [...repeated, ...rest.slice(0, MIN_KEY_QUESTIONS - repeated.length)]
}

/* ---------- byggingen ---------- */

function byPosition<T>(items: readonly T[], position: (item: T) => number): T[] {
  return items
    .map((item, order) => ({ item, order, at: position(item) }))
    .sort((a, b) => a.at - b.at || a.order - b.order)
    .map(({ item }) => item)
}

const LAST = Number.MAX_SAFE_INTEGER

export interface MapOwner {
  areaId: string
  week: number
  /** For enzymer: det første trinnet i eiertemaet med den tidligste uken. */
  reactionId?: string
}

/**
 * Temaet som eier en kartoppgave, og moduluken den regnes til: det første temaet i
 * områdefilen som har en tegnet vei med stoffet eller enzymet. Uken er den tidligste i det
 * temaet: for et stoff veiens uke, for et enzym uken til enzymets trinn der. Kartquizen selv
 * lar den første tegnede veien i innholdsfilene avgjøre, og kunne dermed gi et stoff eller
 * et enzym til et senere tema enn det som står først i områdefilen. Undefined når stoffet
 * eller enzymet ikke står i noe tema.
 */
export function mapOwner(
  graph: Graph,
  catalog: Pick<Catalog, 'index'>,
  prompt: MapPrompt,
): MapOwner | undefined {
  const { index } = catalog
  let best: (MapOwner & { at: number }) | undefined
  const consider = (at: number, areaId: string, week: number, reactionId?: string): void => {
    if (!best || at < best.at || (at === best.at && week < best.week)) {
      best = { at, areaId, week, ...(reactionId ? { reactionId } : {}) }
    }
  }
  for (const pathwayId of prompt.pathwayIds) {
    const area = index.ofPathway.get(pathwayId)
    if (!area) continue
    const at = index.areas.indexOf(area)
    const pathwayWeek = index.weekOfPathway.get(pathwayId) ?? area.moduleWeek
    if (prompt.target === 'metabolite') {
      consider(at, area.id, pathwayWeek)
      continue
    }
    for (const step of pathwaySteps(graph, pathwayId)) {
      if (step.enzyme?.id !== prompt.id) continue
      const week = index.weekOfReaction.get(step.reaction.id) ?? pathwayWeek
      consider(at, area.id, week, step.reaction.id)
    }
  }
  if (!best) return undefined
  return {
    areaId: best.areaId,
    week: best.week,
    ...(best.reactionId ? { reactionId: best.reactionId } : {}),
  }
}

/**
 * Trappen for alle temaer, med pensum til og med `uptoWeek` (null = alt). Rekkefølgen på
 * temaene er områdefilens.
 */
export function buildStairs(graph: Graph, catalog: Catalog, uptoWeek: number | null): Stairs {
  const { index } = catalog
  const tasks = new Map<string, StairTask>()
  const own = (task: StairTask): StairTask => {
    if (tasks.has(task.key)) throw new Error(`Oppgaven ${task.key} står to steder i trappen`)
    tasks.set(task.key, task)
    return task
  }

  // Kartoppgavene, etter nøkkel: én oppgave per nøkkel, eid av ett tema.
  const mapTasks = new Map<string, StairTask>()
  const ownedPrompts = catalog.mapPrompts
    .map((prompt) => ({ prompt, owner: mapOwner(graph, catalog, prompt) }))
    .filter(
      (entry): entry is { prompt: MapPrompt; owner: MapOwner } =>
        entry.owner !== undefined && inPensum(entry.owner.week, uptoWeek),
    )

  // Kjernen for alle temaer først. En kartoppgave på temaets vei kan eies av et annet tema.
  // Den teller (hos eieren) når navnet er kjerne i et hvilket som helst tema, så et
  // kjernenavn aldri faller mellom to temaer.
  const cores = new Map(
    index.areas.map((area) => [area.id, deriveCore(graph, catalog, area, uptoWeek)]),
  )
  const coreMetaboliteIds = new Set<string>()
  const coreEnzymeIds = new Set<string>()
  for (const core of cores.values()) {
    for (const id of core.metaboliteIds) coreMetaboliteIds.add(id)
    for (const id of core.enzymeIds) coreEnzymeIds.add(id)
  }

  // Det som skal kjennes igjen på kartet: hovedstoffene og enzymene i trinn over `orient`.
  const findable = new Set<string>()
  if (catalog.depth) {
    for (const id of coreMetaboliteIds) findable.add(`metabolite:${id}`)
    for (const id of index.ofReaction.keys()) {
      if (depthOf(catalog.depth, id) === 'orient') continue
      const reaction = graph.reactions.get(id)
      if (reaction?.enzyme) findable.add(`enzyme:${reaction.enzyme}`)
      for (const p of reaction?.participants ?? []) {
        if (p.role === 'main') findable.add(`metabolite:${p.m}`)
      }
    }
  }
  const posed = ({ prompt }: { prompt: MapPrompt }): boolean => {
    if (!catalog.depth) return true
    if (prompt.mode === 'find') return findable.has(`${prompt.target}:${prompt.id}`)
    return (prompt.target === 'enzyme' ? coreEnzymeIds : coreMetaboliteIds).has(prompt.id)
  }

  const mapPrompts = ownedPrompts.filter(posed)

  const areas: AreaStair[] = []
  for (const area of index.areas) {
    const pathwayIds = areaPathways(graph, area)
    const order = pathOrder(graph, pathwayIds)
    const core = cores.get(area.id) ?? deriveCore(graph, catalog, area, uptoWeek)
    const drawn = pathwayIds.some((id) => graph.pathways.get(id)?.status === 'active')

    /* --- trinn 1 og trinn 3 runde C: kortene --- */
    const cardTasks: StairTask[] = []
    for (const card of catalog.cards) {
      if (card.area.id !== area.id || !inPensum(card.week, uptoWeek)) continue
      if (!cardAtDepth(graph, card, catalog.depth)) continue
      const step = stepOfCardKind(card.kind)
      const enzymeId =
        (card.reactionId ? graph.reactions.get(card.reactionId)?.enzyme : undefined) ?? undefined
      let core1 = false
      if (step === 1) {
        if (card.kind === 'enzyme-of' || card.kind === 'reaction-of') {
          core1 =
            card.reactionId !== undefined &&
            (catalog.depth !== null || core.reactionIds.has(card.reactionId))
        } else if (card.kind === 'compartment-enzyme') {
          core1 = enzymeId !== undefined && core.enzymeIds.has(enzymeId)
        }
      }
      cardTasks.push({
        key: card.id,
        family: 'card',
        step,
        rounds: step === 3 ? ['C'] : [],
        counts: step === 3 || core1,
        core: core1,
        areaId: area.id,
        areaIds: [area.id],
        week: card.week,
        ...(card.reactionId ? { reactionId: card.reactionId } : {}),
        ...(card.kind === 'compartment-enzyme' && enzymeId ? { targetId: enzymeId } : {}),
        pathwayIds: card.pathwayIds,
        debugLabel: card.front,
      })
    }
    const cardPosition = (task: StairTask): number => {
      if (task.reactionId !== undefined) return order.reactions.get(task.reactionId) ?? LAST
      return order.pathways.get(task.pathwayIds[0] ?? '') ?? LAST
    }
    const step1Tasks = byPosition(
      cardTasks.filter((task) => task.step === 1),
      cardPosition,
    ).sort((a, b) => Number(b.core) - Number(a.core))
    const step3Cards = cardTasks.filter((task) => task.step === 3)

    /* --- trinn 2: kartoppgavene --- */
    type Entry = (typeof mapPrompts)[number]
    const promptPosition = ({ prompt }: Entry): number =>
      (prompt.target === 'enzyme' ? order.enzymes : order.metabolites).get(prompt.id) ?? LAST
    // Runde A og B går langs temaets veier som er i pensum, ikke langs veier som kommer senere.
    const pathwaysInPensum = pathwayIds.filter((id) =>
      inPensum(index.weekOfPathway.get(id) ?? area.moduleWeek, uptoWeek),
    )
    // Hele veien er stasjonene som er tegnet på veien, og hovedstoffene og enzymene i veiens
    // trinn. De siste kan være tegnet på en annen vei (acetyl-CoA i sitronsyresyklusen), og
    // teller da hos eieren.
    const pensumOrder = pathOrder(graph, pathwaysInPensum)
    const onPath = byPosition(
      mapPrompts.filter(
        ({ prompt }) =>
          prompt.pathwayIds.some((id) => pathwaysInPensum.includes(id)) ||
          (prompt.target === 'enzyme' ? pensumOrder.enzymes : pensumOrder.metabolites).has(
            prompt.id,
          ),
      ),
      promptPosition,
    )
    const mapTaskOf = ({ prompt, owner }: Entry): StairTask => {
      const known = mapTasks.get(prompt.key)
      if (known) return known
      const isCore =
        prompt.mode === 'name' &&
        (prompt.target === 'enzyme'
          ? coreEnzymeIds.has(prompt.id)
          : coreMetaboliteIds.has(prompt.id))
      const reactionId = owner.reactionId ?? prompt.reactionId
      const task: StairTask = {
        key: prompt.key,
        family: prompt.mode === 'find' ? 'map-find' : 'map-name',
        step: 2,
        rounds: prompt.mode === 'find' ? ['A'] : ['B', 'C'],
        counts: isCore,
        core: isCore,
        areaId: owner.areaId,
        areaIds: [owner.areaId],
        week: owner.week,
        ...(reactionId ? { reactionId } : {}),
        targetId: prompt.id,
        pathwayIds: prompt.pathwayIds,
        debugLabel: `${prompt.target === 'enzyme' ? 'enzym' : 'stoff'} ${prompt.name.nb}`,
      }
      mapTasks.set(prompt.key, task)
      return task
    }
    const step2Owned = byPosition(
      mapPrompts.filter(({ owner }) => owner.areaId === area.id),
      promptPosition,
    ).map(mapTaskOf)
    // Med eksamensnivåer går runden bare innom temaets egne navn, så glukoneogenesen ikke
    // spør om hele glykolysen en gang til. De andre navnene står på kartet (`shownNames`).
    const depth = catalog.depth?.areas.get(area.id)
    const here = new Set<string>()
    if (depth) {
      for (const id of core.metaboliteIds) here.add(`metabolite:${id}`)
      for (const id of [...core.enzymeIds, ...(depth.enzymes ?? [])]) here.add(`enzyme:${id}`)
    }
    const inRound = ({ prompt, owner }: Entry): boolean =>
      !depth || owner.areaId === area.id || here.has(`${prompt.target}:${prompt.id}`)
    const path = onPath.filter(inRound)
    const roundA = path.filter(({ prompt }) => prompt.mode === 'find').map(mapTaskOf)
    const roundB = path.filter(({ prompt }) => prompt.mode === 'name').map(mapTaskOf)
    const roundC = step2Owned.filter((task) => task.family === 'map-name')

    /* --- trinn 3 runde A og B: «Hva skjer når» --- */
    const regTasks: StairTask[] = []
    const steeringKeys = new Set<string>()
    for (const item of catalog.regulation) {
      if (item.area.id !== area.id) continue
      const upTo = regulationItemUpTo(item, uptoWeek)
      if (!upTo) continue
      const steering = upTo.rows.some(
        (row) =>
          row.expected !== 'none' &&
          (row.reaction.flags.includes('rate-limiting') ||
            row.reaction.flags.includes('committed')),
      )
      regTasks.push({
        key: upTo.id,
        family: 'regitem',
        step: 3,
        rounds: ['A', 'B'],
        counts: true,
        core: false,
        areaId: area.id,
        areaIds: [area.id],
        week: upTo.week,
        pathwayIds: pathwayIds.filter((id) =>
          upTo.rows.some((row) =>
            graph.pathways.get(id)?.steps.some((s) => s.reaction === row.reaction.id),
          ),
        ),
        debugLabel: upTo.regulator.name.nb,
      })
      if (steering) steeringKeys.add(upTo.id)
    }
    // Regulatorer som virker på et hastighetsbegrensende eller forpliktende trinn, først.
    const steeringFirst = byPosition(regTasks, (task) => (steeringKeys.has(task.key) ? 0 : 1))

    /* --- trinn 4: spørsmålene --- */
    const questions = catalog.questions.filter(
      (question) => question.area === area.id && inPensum(question.moduleWeek, uptoWeek),
    )
    // Det som aldri er spurt om, teller bare når temaet ellers har for få spørsmål.
    const asked = questions.filter((question) => !isNeverAsked(question)).length
    // Gjengangerne først, så temaene etter hvor ofte de er spurt om. Aldri spurt om: sist.
    const orderedQuestions = [
      ...questions.filter((question) => question.askedRepeatedly),
      ...questions.filter((question) => !question.askedRepeatedly).sort(byExamPapers),
    ]
    const questionTasks: StairTask[] = orderedQuestions.map((question, at) => ({
      key: `q:${question.id}`,
      family: 'question',
      step: 4,
      rounds: [],
      counts: !isNeverAsked(question) || (asked < MIN_COUNTING_TASKS && at < MIN_COUNTING_TASKS),
      core: false,
      areaId: area.id,
      areaIds: [area.id],
      week: question.moduleWeek,
      pathwayIds: question.links.pathways,
      debugLabel: question.topic,
    }))
    const keyQuestions = selectKeyQuestions(questions).map((question) => `q:${question.id}`)

    /* --- sammen --- */
    for (const task of [
      ...step1Tasks,
      ...step2Owned,
      ...steeringFirst,
      ...step3Cards,
      ...questionTasks,
    ]) {
      own(task)
    }
    const step3Tasks = [...steeringFirst, ...step3Cards]
    const make = (
      step: StepNo,
      stepTasks: StairTask[],
      rounds: Partial<Record<Round, StairTask[]>>,
      extra: Partial<Pick<StairStep, 'keyQuestions' | 'fullNameRequired'>> = {},
    ): StairStep => {
      const counting = stepTasks.filter((task) => task.counts)
      const unavailable: Unavailable | null =
        step === 2 && !drawn ? 'not-drawn' : counting.length < MIN_COUNTING_TASKS ? 'too-few' : null
      return {
        step,
        tasks: stepTasks,
        counting,
        rounds,
        unavailable,
        keyQuestions: extra.keyQuestions ?? [],
        fullNameRequired: extra.fullNameRequired ?? [],
      }
    }
    const fullNameRequired = roundC
      .filter((task) => task.core && task.key.startsWith('map:name:enzyme:'))
      .map((task) => task.key)

    const reactionIds = [...order.reactions.keys()].filter(
      (id) => index.ofReaction.get(id)?.id === area.id,
    )
    const allTasks = [...step1Tasks, ...step2Owned, ...step3Tasks, ...questionTasks]
    areas.push({
      area,
      open: allTasks.length > 0,
      drawn,
      core,
      steps: [
        make(1, step1Tasks, {}),
        make(2, step2Owned, { A: roundA, B: roundB, C: roundC }, { fullNameRequired }),
        make(3, step3Tasks, { A: steeringFirst, B: steeringFirst, C: step3Cards }),
        make(4, questionTasks, {}, { keyQuestions }),
      ],
      reactionIds,
      metaboliteIds: [...order.metabolites.keys()],
    })
  }

  /* --- på tvers: knutepunktene --- */
  const across: StairTask[] = []
  for (const hub of catalog.hubs) {
    // Som dagens knutepunktfane: med pensumfilter kan det bli for få innganger igjen.
    if (!inPensum(hub.week, uptoWeek) || !hubPosableUpTo(hub, uptoWeek)) continue
    across.push(
      own({
        key: hub.key,
        family: 'hub',
        step: 'across',
        rounds: [],
        counts: true,
        core: false,
        areaId: '',
        areaIds: hub.areaIds,
        week: hub.week,
        targetId: hub.metabolite.id,
        pathwayIds: hub.pathwayIds,
        debugLabel: hub.metabolite.name.nb,
      }),
    )
  }
  return { uptoWeek, areas, across, tasks }
}

/**
 * Navnene på temaets veier som ikke spørres om i runden: de står på kartet som holdepunkter.
 * Nøklene er de kartmasken bruker (`enzymes:<id>`, `metabolites:<id>`).
 */
export function shownNames(
  graph: Graph,
  stair: AreaStair,
  round: Round,
): `${'enzymes' | 'metabolites'}:${string}`[] {
  const step = stair.steps[1]
  const posed = new Set(
    [...(step.rounds[round === 'A' ? 'A' : 'B'] ?? []), ...(step.rounds[round] ?? [])].map((task) =>
      task.key.replace(/^map:(name|find):/, ''),
    ),
  )
  const { enzymes, metabolites } = pathOrder(graph, areaPathways(graph, stair.area))
  return [
    ...[...enzymes.keys()]
      .filter((id) => !posed.has(`enzyme:${id}`))
      .map((id) => `enzymes:${id}` as const),
    ...[...metabolites.keys()]
      .filter((id) => !posed.has(`metabolite:${id}`))
      .map((id) => `metabolites:${id}` as const),
  ]
}

/* ---------- dagsforsøk og verdi ---------- */

/** Et lagret resultat slik trappen leser det. `full` og `shown` kommer i versjon 2. */
export interface StairResult {
  history: readonly Attempt[]
  /** `map:name`: første dag hele navnet ble skrevet. */
  full?: string
  /**
   * `q:`: siste dag stikkordene ble vist **utenom** et forsøk (forhåndstest, løst eksempel).
   * Visningen ved et forsøk står allerede i `history`, og skal ikke settes her: da ville et
   * forsøk aldri kunne bevise noe samme dag. Rekkefølgen innen en dag lagres ikke, så en
   * visning samme dag som et forsøk regnes som før forsøket. (SPEC 5.4 sier bare «siste dag
   * stikkordene ble vist»; Ø1 må lagre det slik.)
   */
  shown?: string
}

/** Fremdriften trappen regner på. Trinnverdi og tilstand lagres ikke, de regnes ut. */
export interface StairProgress {
  results: Readonly<Record<string, StairResult>>
  /** Repetisjonstilstanden per oppgave (`cards` i lagringen). */
  states: Readonly<Record<string, SrsState>>
  /** Temaets `stairs[tema].passed`: første dag hvert trinn ble bestått. */
  passed?: Readonly<Partial<Record<StepNo, string>>>
}

/**
 * Dagsforsøkene: det første forsøket hver dag, eldste først. Gjentakelser samme dag er
 * læring, ikke måling (SPEC 2.6).
 *
 * Versjon 1 lagrer de siste seks forsøkene, ikke seks dager. Etter mange gjentakelser samme
 * dag kan dagens første forsøk være kuttet bort, og da blir en gjentakelse dagsforsøket.
 * Det gjelder bare gamle data; migreringen i Ø1 (5.5 punkt 3) har samme grense.
 */
export function dayAttempts(history: readonly Attempt[]): Attempt[] {
  const seen = new Set<string>()
  const out: Attempt[] = []
  for (const attempt of history) {
    if (seen.has(attempt.d)) continue
    seen.add(attempt.d)
    out.push(attempt)
  }
  return out.sort((a, b) => a.d.localeCompare(b.d))
}

/** Sant når et forsøk på `day` blir dagsforsøket (ingen forsøk på oppgaven den dagen ennå). */
export function isDayAttempt(result: StairResult | undefined, day: string): boolean {
  return !result || !result.history.some((attempt) => attempt.d === day)
}

const DAY_MS = 86_400_000

function dayNumber(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  return Date.UTC(year, month - 1, date) / DAY_MS
}

/** Hele dager fra `from` til `to` (ÅÅÅÅ-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round(dayNumber(to) - dayNumber(from))
}

/** Sant når oppgaven har forfalt med mer enn intervallet den sist ble planlagt med. */
export function overdueMoreThanInterval(state: SrsState | undefined, now: Date): boolean {
  if (!state || state.phase !== 'review') return false
  const overdueDays = (now.getTime() - new Date(state.due).getTime()) / DAY_MS
  return overdueDays > state.scheduledDays
}

/**
 * Oppgaveverdien (SPEC 2.6): snittet av de tre siste dagsforsøkene, 0 for en usett
 * oppgave, halvert når oppgaven har forfalt med mer enn ett intervall.
 */
export function taskValue(
  result: StairResult | undefined,
  state: SrsState | undefined,
  now: Date,
): number {
  const attempts = result ? dayAttempts(result.history) : []
  if (attempts.length === 0) return 0
  const recent = attempts.slice(-RECENT_DAY_ATTEMPTS)
  const mean = recent.reduce((sum, attempt) => sum + attempt.s, 0) / recent.length
  return overdueMoreThanInterval(state, now) ? mean * OVERDUE_FACTOR : mean
}

export function cleared(family: TaskFamily, score: number): boolean {
  return score >= CLEARED_SCORE[family]
}

/**
 * En oppgave sitter når siste dagsforsøk er klart og ble gjort minst én dag etter et
 * tidligere forsøk på den (SPEC 2.6). Ett godt forsøk første dag er ikke nok.
 */
export function sits(family: TaskFamily, result: StairResult | undefined): boolean {
  const attempts = result ? dayAttempts(result.history) : []
  if (attempts.length < 2) return false
  const last = attempts[attempts.length - 1]
  const previous = attempts[attempts.length - 2]
  return daysBetween(previous.d, last.d) >= 1 && cleared(family, last.s)
}

/**
 * Sant når et nøkkelspørsmål er bevist (SPEC 2.6, trinn 4): et dagsforsøk med minst
 * `KEY_QUESTION_SCORE`, gjort minst `KEY_QUESTION_DELAY_DAYS` dager etter at stikkordene sist
 * ble vist før det. Stikkordene vises ved hvert forsøk (tidligere dager i `history`), og ved
 * `shown` (forhåndstest, løst eksempel), som regnes som før forsøket når det er samme dag.
 * Har studenten aldri sett stikkordene før forsøket, teller det bare med `COLD_ATTEMPT_PROVES`.
 */
export function keyQuestionProven(result: StairResult | undefined): boolean {
  if (!result) return false
  for (const attempt of dayAttempts(result.history)) {
    if (attempt.s < KEY_QUESTION_SCORE) continue
    const before = result.history.map((a) => a.d).filter((day) => day < attempt.d)
    if (result.shown !== undefined && result.shown <= attempt.d) before.push(result.shown)
    const lastShown = before.sort().at(-1)
    if (lastShown === undefined) {
      if (COLD_ATTEMPT_PROVES) return true
      continue
    }
    if (daysBetween(lastShown, attempt.d) >= KEY_QUESTION_DELAY_DAYS) return true
  }
  return false
}

/* ---------- tilstand ---------- */

/**
 *   none     ikke begynt: ingen tellende forsøk
 *   ongoing  i gang: minst ett tellende forsøk
 *   ready    klar for neste: trinnverdi ≥ 60 %
 *   passed   bestått
 *   rep      trenger repetisjon: har vært bestått, men verdien over det du har sett er under 60 %
 *   na       strek: for få tellende oppgaver, eller ikke tegnet
 */
export type StepState = 'none' | 'ongoing' | 'ready' | 'passed' | 'rep' | 'na'

export interface StepStatus {
  step: StepNo
  state: StepState
  unavailable: Unavailable | null
  /** Trinnverdien, 0–1, over alle tellende oppgaver. */
  value: number
  /** Verdien over de tellende oppgavene som er prøvd. 0 når ingen er prøvd. */
  seenValue: number
  counting: number
  /** Tellende oppgaver med minst ett dagsforsøk. */
  tried: number
  /** Tellende oppgaver som sitter. */
  sitting: number
  /** Sant når kravene for bestått holder nå. Lagringen bruker det til å sette `passed`. */
  passesNow: boolean
  /** Tellende oppgaver som ikke er prøvd («6 nye oppgaver i trinnet» etter bestått). */
  untried: number
  /** Trinn 4: nøkkelspørsmål som ikke er bevist ennå. */
  missingKeyQuestions: string[]
  /** Trinn 2: kjerneenzymer som ikke er skrevet med fullt navn ennå. */
  missingFullNames: string[]
}

export function stepStatus(
  step: StairStep,
  progress: StairProgress,
  now: Date,
  passedOn?: string,
): StepStatus {
  const values: number[] = []
  let tried = 0
  let sitting = 0
  let seenSum = 0
  for (const task of step.counting) {
    const result = progress.results[task.key]
    const value = taskValue(result, progress.states[task.key], now)
    values.push(value)
    if (result && result.history.length > 0) {
      tried += 1
      seenSum += value
    }
    if (sits(task.family, result)) sitting += 1
  }
  const counting = step.counting.length
  const value = counting === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / counting
  const seenValue = tried === 0 ? 0 : seenSum / tried
  const missingKeyQuestions = step.keyQuestions.filter(
    (key) => !keyQuestionProven(progress.results[key]),
  )
  const missingFullNames = step.fullNameRequired.filter((key) => !progress.results[key]?.full)

  // Bestått krever også trinnverdi ≥ 60 % i alle trinn: tilstandene er en stige der
  // «klar for neste» kommer før «bestått», og «Fortsett» skal ikke hoppe over et trinn med
  // lav verdi. (SPEC 2.6 nevner 60 % uttrykkelig bare for trinn 4.)
  const ready = atLeast(value, READY_THRESHOLD)
  let passesNow: boolean
  if (step.unavailable !== null || counting === 0) passesNow = false
  else if (step.step === 4) {
    passesNow = ready && missingKeyQuestions.length === 0
  } else {
    passesNow = ready && atLeast(sitting / counting, PASS_SHARE) && missingFullNames.length === 0
  }

  let state: StepState
  if (step.unavailable !== null) state = 'na'
  else if (passesNow) state = 'passed'
  else if (passedOn !== undefined) {
    state = tried > 0 && !atLeast(seenValue, READY_THRESHOLD) ? 'rep' : 'passed'
  } else if (ready) state = 'ready'
  else if (tried > 0) state = 'ongoing'
  else state = 'none'

  return {
    step: step.step,
    state,
    unavailable: step.unavailable,
    value,
    seenValue,
    counting,
    tried,
    sitting,
    passesNow,
    untried: counting - tried,
    missingKeyQuestions,
    missingFullNames,
  }
}

export function stairStatus(stair: AreaStair, progress: StairProgress, now: Date): StepStatus[] {
  return stair.steps.map((step) => stepStatus(step, progress, now, progress.passed?.[step.step]))
}

/**
 * «Du er her» og «Fortsett» (SPEC 2.6): det laveste trinnet med verdi under 60 % eller som
 * trenger repetisjon. Er alle over 60 %, det laveste som ikke er bestått. Trinn med strek
 * hoppes over. Null når alt er bestått (eller bare strek er igjen).
 */
export function continueStep(statuses: readonly StepStatus[]): StepNo | null {
  const live = statuses.filter((status) => status.state !== 'na')
  const weak = live.find(
    (status) => status.state === 'none' || status.state === 'ongoing' || status.state === 'rep',
  )
  if (weak) return weak.step
  return live.find((status) => status.state === 'ready')?.step ?? null
}

/**
 * Runden som tilbys i et trinn, gitt den høyeste runden studenten har nådd
 * (`stairs[tema].round`, SPEC 5.4). Den nådde runden tilbys til den er fullført; da settes
 * `round` til `roundAfter`. Uten lagret runde: den første. Null for trinn uten runder.
 */
export function nextRound(step: StepNo, reached?: Round): Round | null {
  const rounds = STEP_ROUNDS[step]
  if (rounds.length === 0) return null
  if (reached === undefined || !rounds.includes(reached)) return rounds[0]
  return reached
}

/** Runden som er nådd når `completed` er fullført. Runde C er der man blir. */
export function roundAfter(step: StepNo, completed: Round): Round | null {
  const rounds = STEP_ROUNDS[step]
  const at = rounds.indexOf(completed)
  if (at < 0) return null
  return rounds[Math.min(at + 1, rounds.length - 1)]
}
