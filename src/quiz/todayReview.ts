// Dagens repetisjon (SPEC.md §5.2–5.3) som ren logikk: hvilke oppgaver som er forfalt i pensum
// hittil, hvilken rekkefølge de tas i, hva som får plass i dagens tidsramme, og hvordan køen
// deles i småblokker per tema. Ingen nettleser og ingen lagring.
//
//   - Bare oppgaver du har møtt (har repetisjonstilstand) og som teller, kommer med. Nye
//     oppgaver kommer bare fra temaøkter (SPEC 5.3), og «hele veien» tar ikke plass (2.6).
//   - Et eksamensspørsmål som hviler (stikkordene vist for under tre dager siden), er ikke
//     forfalt, selv om planleggeren sier det (5.3).
//   - Søskenregelen (5.2): samme faktum repeteres ikke i to former samme dag.
//   - Køen: nøkkelspørsmål, så oppgaver om reaksjoner i et nøkkelspørsmål, så resten. Innen
//     gruppen den som er mest forfalt i forhold til intervallet sitt, først.
//   - Tidsrammen gjelder per dag: det som alt er øvd i dag (`days[dag].min`), trekkes fra.
//     Eksamensspørsmål bruker høyst halve rammen; ett tas med når det får plass i rammen. Anslaget holder seg innenfor rammen. Det som ikke får plass, venter
//     til neste dag.
//   - Blokkene: inntil REVIEW_BLOCK_MAX oppgaver fra samme tema før kartet flyr videre. En
//     blokk deles i økter med én oppgaveform hver (navn alltid i runde C).
import type { Grade, Scheduler, SrsState } from './scheduler'
import { isDue } from './scheduler'
import { examResting } from './examTask'
import { dayKey } from './days'
import type { Progress } from './progress'
import type { Round, Stairs, StairTask, StepNo } from './stair'
import { TASK_SECONDS } from './stair'

/** Høyst så mange oppgaver fra samme tema før kartet flyr videre (SPEC 5.3: 3–5). */
export const REVIEW_BLOCK_MAX = 5
/**
 * Tidsanslag for et eksamensspørsmål når eksamensformatet mangler i innholdet
 * (`examFormat` i `content/questions/sets.yaml`). Et designvalg for anslaget, ikke et tall om
 * eksamen. Med formatet regnes tiden av vekttallet i stedet (SPEC 5.3, reviewContext).
 */
export const QUESTION_SECONDS_FALLBACK = 180

/** Oppgaveformen i dagens repetisjon: bestemmer hvilken økt (og oppgavelinje) den tas i. */
export type ReviewKind = 'card1' | 'card3' | 'name' | 'regitem' | 'question' | 'hub'

/**
 * Rekkefølgen formene tas i innen en blokk: navn før navnekort og «Hva skjer når» før kort.
 * Eksamensspørsmålet (den lange skriveoppgaven) kommer etter de korte oppgavene i temaet.
 */
export const REVIEW_KIND_ORDER: readonly ReviewKind[] = [
  'regitem',
  'name',
  'card3',
  'card1',
  'question',
  'hub',
]

export interface ReviewEntry {
  key: string
  /** Temaet, eller tom tekst for knutepunktene («På tvers»). */
  areaId: string
  kind: ReviewKind
  /** Anslått tid i sekunder. */
  seconds: number
  /** 0 nøkkelspørsmål, 1 om en reaksjon i et nøkkelspørsmål, 2 resten, 3 aldri spurt om. */
  group: 0 | 1 | 2 | 3
  /** Hvor forfalt i forhold til intervallet (0 = forfaller nå). */
  overdue: number
}

/** Én økt i dagens repetisjon: én form fra ett tema. */
export interface ReviewBlock {
  areaId: string
  kind: ReviewKind
  keys: string[]
}

export interface ReviewPlan {
  /** Oppgavene i dag, i den rekkefølgen de tas. */
  entries: ReviewEntry[]
  /** Øktene, i rekkefølge. Samme tema står etter hverandre. */
  blocks: ReviewBlock[]
  /** Anslått tid for dagens oppgaver, i sekunder. */
  seconds: number
  /** Forfalte oppgaver som ikke fikk plass i dag. */
  waiting: number
  /** Anslått tid for alt som er forfalt, i sekunder (til «à jour om ca. n dager»). */
  dueSeconds: number
  /** Alle forfalte oppgaver (i dag + venter). */
  due: number
}

/** Det planen trenger å vite utenom trappen og fremdriften. */
export interface ReviewOptions {
  /** Minutter som er igjen av rammen (se `minutesLeftToday`), eller en ekstra runde. */
  minutes: number
  /** Minutter per vekttall fra eksamensformatet i innholdet, eller null når det mangler. */
  minutesPerPoint?: number | null
  /** Vekttallet til et spørsmål (`q:<id>`), når det er kjent. */
  pointsOf?: (key: string) => number | undefined
  /** Reaksjonene en oppgave gjelder (standard: `reactionId`). «Hva skjer når»: radenes. */
  reactionsOf?: (task: StairTask) => readonly string[]
  /** Spørsmålene (id) som lenker til en reaksjon. Standard: kjernen i trappen. */
  questionsOfReaction?: (reaction: string) => readonly string[]
  /** Oppgaver om noe som aldri er spurt om på eksamen. De tas sist. */
  neverAsked?: (key: string) => boolean
  /** Enzymet til en reaksjon (søskenregelen for navnekort). */
  enzymeOfReaction?: (reaction: string) => string | undefined
  /** Bare disse nøklene (koblingen nedover fra trinn 4). */
  only?: ReadonlySet<string>
}

/** Formen til en oppgave i trappen, eller null når den ikke hører til dagens repetisjon. */
export function reviewKindOf(task: Pick<StairTask, 'family' | 'step'>): ReviewKind | null {
  switch (task.family) {
    case 'card':
      return task.step === 3 ? 'card3' : 'card1'
    case 'map-name':
      return 'name'
    case 'regitem':
      return 'regitem'
    case 'question':
      return 'question'
    case 'hub':
      return 'hub'
    default:
      return null
  }
}

/** Trinnet og runden en form øves i. Navn stilles alltid i C-form (SPEC 2.3). */
export function stepOfKind(kind: ReviewKind): { step: StepNo; round: Round | null } {
  switch (kind) {
    case 'card1':
      return { step: 1, round: null }
    case 'name':
      return { step: 2, round: 'C' }
    case 'regitem':
      return { step: 3, round: 'B' }
    case 'card3':
      return { step: 3, round: 'C' }
    case 'question':
      return { step: 4, round: null }
    case 'hub':
      return { step: 1, round: null }
  }
}

/** Anslått tid for en oppgave i sekunder (SPEC 5.3). */
export function taskSeconds(
  kind: ReviewKind,
  key: string,
  options: Pick<ReviewOptions, 'minutesPerPoint' | 'pointsOf'> = {},
): number {
  if (kind === 'question') {
    const points = options.pointsOf?.(key)
    const perPoint = options.minutesPerPoint
    return perPoint && points ? points * perPoint * 60 : QUESTION_SECONDS_FALLBACK
  }
  const family = kind === 'card1' || kind === 'card3' ? 'card' : kind === 'name' ? 'map-name' : kind
  return TASK_SECONDS[family] ?? QUESTION_SECONDS_FALLBACK
}

/** Hvor forfalt en oppgave er i forhold til intervallet: (nå − forfall) ÷ intervall. */
export function overdueRatio(state: SrsState, now: Date): number {
  const late = (now.getTime() - new Date(state.due).getTime()) / 86_400_000
  return Math.max(0, late) / Math.max(1, state.scheduledDays)
}

/** Besvart i dag med fullt resultat (dagsforsøket eller et senere forsøk i dag). */
function rightToday(progress: Progress, key: string, today: string): boolean {
  return progress.results[key]?.history.some((a) => a.d === today && a.s >= 1) ?? false
}

function triedToday(progress: Progress, key: string, today: string): boolean {
  return progress.results[key]?.history.some((a) => a.d === today) ?? false
}

/**
 * Søskenregelen (SPEC 5.2): sant når oppgaven ikke skal vises i dag fordi samme faktum er
 * repetert i en annen form i dag. Den utsettes uten karakter.
 *   - `card:enzyme-of:<reaksjon>` hviler når navnet på reaksjonens enzym (`map:name:enzyme:…`)
 *     er svart riktig i dag.
 *   - `card:regulators:<reaksjon>` hviler når en `regitem` med reaksjonen er tatt i dag.
 */
export function siblingResting(
  key: string,
  stairs: Pick<Stairs, 'tasks'>,
  progress: Progress,
  now: Date,
  options: Pick<ReviewOptions, 'reactionsOf' | 'enzymeOfReaction'> = {},
): boolean {
  const today = dayKey(now)
  if (key.startsWith('card:enzyme-of:')) {
    const reaction = key.slice('card:enzyme-of:'.length)
    const enzyme = options.enzymeOfReaction?.(reaction)
    if (!enzyme) return false
    return rightToday(progress, `map:name:enzyme:${enzyme}`, today)
  }
  if (key.startsWith('card:regulators:')) {
    const reaction = key.slice('card:regulators:'.length)
    for (const task of stairs.tasks.values()) {
      if (task.family !== 'regitem' || !triedToday(progress, task.key, today)) continue
      const reactions = options.reactionsOf?.(task) ?? (task.reactionId ? [task.reactionId] : [])
      if (reactions.includes(reaction)) return true
    }
  }
  return false
}

/**
 * Oppgavene som er forfalt nå i pensum hittil og hører til dagens repetisjon: har tilstand,
 * har forfalt, teller, er ikke et hvilende eksamensspørsmål og hviler ikke etter
 * søskenregelen.
 */
export function dueReviewTasks(
  stairs: Pick<Stairs, 'tasks'>,
  progress: Progress,
  now: Date,
  options: Pick<ReviewOptions, 'reactionsOf' | 'enzymeOfReaction' | 'only'> = {},
): StairTask[] {
  const out: StairTask[] = []
  for (const task of stairs.tasks.values()) {
    if (options.only && !options.only.has(task.key)) continue
    if (!task.counts || reviewKindOf(task) === null) continue
    const state = Object.hasOwn(progress.cards, task.key) ? progress.cards[task.key] : undefined
    if (!isDue(state, now)) continue
    if (task.family === 'question' && examResting(progress.results[task.key], now)) continue
    if (siblingResting(task.key, stairs, progress, now, options)) continue
    out.push(task)
  }
  return withoutSiblingPairs(out, options)
}

/**
 * Søskenregelen i dagens kø (SPEC 5.2): står navnet på enzymet eller en «Hva skjer når» med
 * reaksjonen også i køen, tas ikke kortet om samme faktum. Navnekortet regnes som repetert når
 * navnet blir svart riktig (MapView); ellers forfaller det igjen neste dag. Slik vises samme
 * faktum aldri i to former samme dag, uansett hvilken blokk som kommer først.
 */
function withoutSiblingPairs(
  tasks: StairTask[],
  options: Pick<ReviewOptions, 'reactionsOf' | 'enzymeOfReaction'>,
): StairTask[] {
  const keys = new Set(tasks.map((task) => task.key))
  const regulated = new Set<string>()
  for (const task of tasks) {
    if (task.family !== 'regitem') continue
    const reactions = options.reactionsOf?.(task) ?? (task.reactionId ? [task.reactionId] : [])
    for (const reaction of reactions) regulated.add(reaction)
  }
  return tasks.filter((task) => {
    if (task.key.startsWith('card:enzyme-of:')) {
      const enzyme = options.enzymeOfReaction?.(task.key.slice('card:enzyme-of:'.length))
      return !(enzyme && keys.has(`map:name:enzyme:${enzyme}`))
    }
    if (task.key.startsWith('card:regulators:')) {
      return !regulated.has(task.key.slice('card:regulators:'.length))
    }
    return true
  })
}

/**
 * Navnekortene som regnes som repetert når navnet på enzymet er svart riktig (SPEC 5.2): de
 * forfalte `card:enzyme-of:<reaksjon>` der reaksjonens enzym er `enzyme`.
 */
export function siblingCardsOfName(
  nameKey: string,
  stairs: Pick<Stairs, 'tasks'>,
  progress: Progress,
  now: Date,
  options: Pick<ReviewOptions, 'enzymeOfReaction'>,
): string[] {
  if (!nameKey.startsWith('map:name:enzyme:')) return []
  const enzyme = nameKey.slice('map:name:enzyme:'.length)
  const out: string[] = []
  for (const task of stairs.tasks.values()) {
    if (!task.key.startsWith('card:enzyme-of:') || !task.counts) continue
    if (options.enzymeOfReaction?.(task.key.slice('card:enzyme-of:'.length)) !== enzyme) continue
    const state = Object.hasOwn(progress.cards, task.key) ? progress.cards[task.key] : undefined
    if (isDue(state, now)) out.push(task.key)
  }
  return out
}

/** Det søskenregelen trenger av fremdriften: det lagrede, og karakter på et kort. */
export interface SiblingStore {
  readonly saved: Progress
  card(
    key: string,
    regrade: (previous: SrsState | undefined) => SrsState,
    grade: Grade,
    now?: Date,
  ): SrsState
}

/**
 * Søskenregelen når navnet får karakter (SPEC 5.2), i alle økter: et enzymnavn (`map:name`)
 * svart riktig på første forsøk regner de forfalte navnekortene om samme enzym
 * (`card:enzyme-of:<reaksjon>`) som repetert i dag, med `good`. Kalles der navnet lagres
 * (RecallTask), både i temaøkten og i dagens repetisjon. Gir kortene som fikk karakter.
 */
export function creditNameSiblings(
  nameKey: string,
  stairs: Pick<Stairs, 'tasks'>,
  store: SiblingStore,
  now: Date,
  options: Pick<ReviewOptions, 'enzymeOfReaction'>,
  scheduler: Scheduler,
): string[] {
  const cards = siblingCardsOfName(nameKey, stairs, store.saved, now, options)
  for (const card of cards) {
    store.card(card, (previous) => scheduler.grade(previous, 'good', now), 'good', now)
  }
  return cards
}

/** Anslåtte minutter brukt på dagens repetisjon i dag (`days[dag].min`, SPEC 5.4). */
export function minutesSpentToday(progress: Progress, now: Date): number {
  const day = dayKey(now)
  return Object.hasOwn(progress.days, day) ? (progress.days[day].min ?? 0) : 0
}

/**
 * Det som er igjen av dagens tidsramme i minutter (rammen gjelder per dag, SPEC 5.3). En rest
 * under ett minutt regnes som brukt, så det ikke står «ca. 1 min» igjen rett etter at rammen er
 * tatt (anslagene er grove).
 */
export function minutesLeftToday(progress: Progress, now: Date): number {
  const left = progress.settings.minutesPerDay - minutesSpentToday(progress, now)
  return left < 1 ? 0 : left
}

/** Antall oppgaver i dagens repetisjon som er forfalt (merket ved «Øv»). */
export function dueReviewCount(
  stairs: Pick<Stairs, 'tasks'>,
  progress: Progress,
  now: Date,
): number {
  return dueReviewTasks(stairs, progress, now).length
}

function keyQuestionsOf(stairs: Pick<Stairs, 'areas'>): Set<string> {
  return new Set(stairs.areas.flatMap((stair) => stair.steps[3].keyQuestions))
}

/**
 * Dagens repetisjon: køen, det som får plass i tidsrammen, og blokkene. `options.minutes` er
 * tidsrammen.
 */
export function planReview(
  stairs: Pick<Stairs, 'tasks' | 'areas'>,
  progress: Progress,
  now: Date,
  options: ReviewOptions,
): ReviewPlan {
  const keyQuestions = keyQuestionsOf(stairs)
  const keyIds = new Set([...keyQuestions].map((key) => key.slice('q:'.length)))
  const questionsOf =
    options.questionsOfReaction ??
    ((reaction: string) =>
      stairs.areas.flatMap(
        (stair) => stair.core.reactions.find((entry) => entry.id === reaction)?.questions ?? [],
      ))
  const reactionsOf =
    options.reactionsOf ?? ((task: StairTask) => (task.reactionId ? [task.reactionId] : []))

  const entries: ReviewEntry[] = dueReviewTasks(stairs, progress, now, options).map((task) => {
    const kind = reviewKindOf(task) as ReviewKind
    const inKey = reactionsOf(task).some((reaction) =>
      questionsOf(reaction).some((id) => keyIds.has(id)),
    )
    return {
      key: task.key,
      areaId: task.areaId,
      kind,
      seconds: taskSeconds(kind, task.key, options),
      group: options.neverAsked?.(task.key) ? 3 : keyQuestions.has(task.key) ? 0 : inKey ? 1 : 2,
      overdue: overdueRatio(progress.cards[task.key], now),
    }
  })
  entries.sort((a, b) => a.group - b.group || b.overdue - a.overdue || a.key.localeCompare(b.key))

  const budget = Math.max(0, options.minutes) * 60
  const chosen = new Set<ReviewEntry>()
  let used = 0
  let examUsed = 0
  if (budget > 0) {
    // Ett eksamensspørsmål holdes av først når det får plass i hele rammen, så fyller resten
    // av køen det som er igjen. Slik går anslaget ikke over rammen. Tar spørsmålet mer enn
    // rammen (se testen med det ekte formatet i tests/practice-today.test.ts), tas det ikke
    // med så lenge noe kortere har forfalt; da fylles rammen med korte oppgaver. SPEC 5.3 sier
    // «minst ett»; avviket er lagt frem for studenten.
    const firstQuestion = entries.find((entry) => entry.kind === 'question')
    const anyFits = entries.some((entry) => entry.seconds <= budget)
    if (firstQuestion && firstQuestion.seconds <= budget) {
      chosen.add(firstQuestion)
      used = examUsed = firstQuestion.seconds
    }
    for (const entry of entries) {
      if (chosen.has(entry)) continue
      if (used + entry.seconds > budget) {
        // Er rammen mindre enn enhver oppgave, tas likevel den første.
        if (chosen.size > 0 || anyFits) continue
      } else if (entry.kind === 'question' && examUsed + entry.seconds > budget / 2) {
        continue
      }
      chosen.add(entry)
      used += entry.seconds
      if (entry.kind === 'question') examUsed += entry.seconds
    }
  }
  const taken = entries.filter((entry) => chosen.has(entry))

  return {
    entries: taken,
    blocks: blocksOf(taken),
    seconds: used,
    waiting: entries.length - taken.length,
    dueSeconds: entries.reduce((sum, entry) => sum + entry.seconds, 0),
    due: entries.length,
  }
}

/**
 * Blokkene: oppgaven øverst i køen bestemmer temaet, og inntil REVIEW_BLOCK_MAX av de neste
 * fra samme tema følger med (i køens rekkefølge). Innen blokken én økt per form, i
 * REVIEW_KIND_ORDER.
 */
export function blocksOf(entries: readonly ReviewEntry[]): ReviewBlock[] {
  const left = [...entries]
  const out: ReviewBlock[] = []
  while (left.length > 0) {
    const areaId = left[0].areaId
    const group: ReviewEntry[] = []
    for (let i = 0; i < left.length && group.length < REVIEW_BLOCK_MAX;) {
      if (left[i].areaId === areaId) group.push(...left.splice(i, 1))
      else i += 1
    }
    for (const kind of REVIEW_KIND_ORDER) {
      const keys = group.filter((entry) => entry.kind === kind).map((entry) => entry.key)
      if (keys.length > 0) out.push({ areaId, kind, keys })
    }
  }
  return out
}

/** Minutter, rundet opp (minst 1 når det er noe). */
export function minutesOf(seconds: number): number {
  return seconds <= 0 ? 0 : Math.ceil(seconds / 60 - 1e-9)
}

/** Dager til køen er tatt igjen med rammen hver dag (SPEC 4.1), eller 0 når den får plass i dag. */
export function daysToCatchUp(
  plan: Pick<ReviewPlan, 'dueSeconds' | 'waiting'>,
  minutes: number,
): number {
  if (plan.waiting === 0 || minutes <= 0) return 0
  return Math.ceil(plan.dueSeconds / (minutes * 60))
}

/* ---------- økten ---------- */

/** Der dagens repetisjon står: blokkene, hvilken som går, og det som er gjort. */
export interface ReviewState {
  blocks: readonly ReviewBlock[]
  /** Blokken som går (indeks i `blocks`). */
  at: number
  /** Antall oppgaver i hele repetisjonen (til «7 av 14»). */
  total: number
  /** Oppgaver som er tatt i blokkene før denne. */
  doneBefore: number
  /** Oppgaver besvart (første forsøk) i blokkene før denne, og hvor mange av dem riktig. */
  answered?: number
  correct?: number
  /** Når koblingen nedover fra trinn 4 startet repetisjonen: temaet å gå tilbake til. */
  returnTo?: string
}

/** Neste blokk som fortsatt har noe å gjøre (søskenregelen kan ha tømt en), eller null. */
export function nextBlockIndex(
  review: ReviewState,
  keep: (key: string) => boolean,
): { at: number; keys: string[] } | null {
  for (let at = review.at + 1; at < review.blocks.length; at += 1) {
    const keys = review.blocks[at].keys.filter(keep)
    if (keys.length > 0) return { at, keys }
  }
  return null
}
