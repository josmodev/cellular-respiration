// Økten i kartet (SPEC.md §2.0 «Økt» og §2.3) som ren tilstand og ren logikk. Ingen
// nettleser og ingen lagring: grensesnittet (src/quiz/practice.svelte.ts og
// src/quiz/ui/RecallTask.svelte) holder en `Session` og bytter den ut med funksjonene her.
//
//   - En temaøkt er én runde på inntil SESSION_TASKS oppgaver fra ett trinn.
//   - Rekkefølgen er forfalte først, så nye, så de svakeste. Runde C stokkes stabilt innen
//     hver gruppe (SPEC 2.3: «blandet»), runde A og B går langs veien.
//   - Runde B går hele veien, i faste bolker på inntil SESSION_TASKS mål. Runde A tar én
//     navnetype om gangen (masken skjuler bare den), også i bolker.
//   - Feil kommer igjen sist i økten. Gjentakelsen teller ikke i oppsummeringen.
//
// Trinn 1 (SPEC 2.2) har ingen runder (`round` er null). Kortene ordnes langs veien med
// kjernen først: forfalte, så nye (inntil dagens grense for nye kort, som på dagens kortside).
// En oppgave går fra «ask» til «shown» («Vis svar»), og vurderingen (Husket ikke · Usikker ·
// Husket) går rett videre. «Husket ikke» kommer igjen sist i økten, én gang.
//
// Første gang i et tema (SPEC 2.1) har økten et `intro`: valget mellom å se veien først og å
// starte trinn 1, og (uten reise) turen langs veien.
//
// Trinn 3 (SPEC 2.4): runde A og B er «Hva skjer når». En oppgave går fra «ask» til
// «checked» («Svar» retter alle radene), og «Hvorfor?» må vurderes før økten går videre.
// Første gang i trinnet vises én oppgave løst (`intro` med `example`). Runde C er kortene,
// som i trinn 1.
//
// Hva som lagres, avgjøres ikke her (se `countsInRound` og practice.svelte.ts).
import type { NameOutcome } from './nameCheck'
import type { Expected } from './regulation'
import type { KeywordMark } from './scoring'
import { isDue } from './scheduler'
import {
  COUNTING_ROUNDS,
  type Round,
  SESSION_TASKS,
  STEP_ROUNDS,
  type StairProgress,
  type StairStep,
  type StairTask,
  type StepNo,
  taskValue,
} from './stair'
import { stableShuffle } from './text'
import type { ReviewState } from './todayReview'
import type { SetRun } from './setRun'

/** Runde A: navnetypen bolken spør om (masken skjuler bare den). */
export type NameKind = 'enzymes' | 'metabolites'

export interface SessionItem {
  key: string
  /** En feil som kommer igjen sist i økten: teller ikke i oppsummeringen. */
  repeat: boolean
}

/** Én bolk i en runde: oppgavene og (runde A) navnetypen. */
export interface Chunk {
  keys: string[]
  names: NameKind
}

/** Egenvurderingen av «Hvorfor?» i trinn 3 (SPEC 2.4): Hadde den ikke · Delvis · Hadde den. */
export const WHY_GRADES = ['missed', 'partly', 'had'] as const
export type WhyGrade = (typeof WHY_GRADES)[number]

/**
 * «Hvorfor?» etter retting: spørsmålet står (`ask`), forklaringen er vist, vurdert, eller
 * hoppet over (`skipped`: teller som uten begrunnelsen).
 */
export type WhyState = 'ask' | 'shown' | WhyGrade | 'skipped'

/**
 * Der oppgaven som står, er. `shown`: trinn 1 og trinn 3 runde C, svaret er vist og venter på
 * vurdering. `checked`: trinn 3 runde A og B, rettet (`score` er andelen riktige rader,
 * `answers` tegnene som ble satt per reaksjon), og «Hvorfor?» går.
 */
export type ItemPhase =
  | { kind: 'ask'; tries: 0 | 1; confusion: string | null }
  | { kind: 'shown' }
  | { kind: 'feedback'; outcome: NameOutcome; given: string | null }
  | {
      kind: 'checked'
      score: number
      answers: Readonly<Record<string, Expected>>
      why: WhyState
    }
  /** Trinn 4: sensorstikkordene er vist, og stillingene settes (skrev det · delvis · ikke). */
  | { kind: 'keys'; marks: Readonly<Record<number, KeywordMark>> }
  /** Trinn 4: «Ferdig vurdert». `score` er andelen av det oppgaven krever (0–1). */
  | { kind: 'rated'; marks: Readonly<Record<number, KeywordMark>>; score: number }

/**
 * Før oppgavene: første gang i et tema (SPEC 2.1) står valget (`choose`), eller turen langs
 * veien går (`walk`: trinnene, reaksjons-id-er i veiens rekkefølge, og trinnet kartet står
 * på). Trinn 3 første gang: én oppgave vises løst (`example`, SPEC 2.4) og vurderes ikke.
 */
export type Intro =
  | { kind: 'choose' }
  | { kind: 'walk'; stops: readonly string[]; at: number }
  /** Løst eksempel. Trinn 4: `shown` er antall stikkord som er vist så langt. */
  | { kind: 'example'; key: string; shown?: number }
  /** «Prøv et eksamensspørsmål først» (SPEC 2.1): ett spørsmål, uten vurdering. */
  | { kind: 'pretest'; key: string }

/** Vurderingene i trinn 1 (SPEC 2.2): Husket ikke · Usikker · Husket. «Lett» brukes ikke. */
export const CARD_GRADES = ['again', 'hard', 'good'] as const
export type CardGrade = (typeof CARD_GRADES)[number]

export interface Session {
  areaId: string
  step: StepNo
  /** Runden, eller null i trinn uten runder (trinn 1). */
  round: Round | null
  /** Første gang i temaet (SPEC 2.1), før oppgavene. Null ellers. */
  intro: Intro | null
  /** Alle bolkene i runden. Runde C har én. */
  chunks: Chunk[]
  /** Bolken som går. */
  chunk: number
  items: SessionItem[]
  /** Oppgaven som står (indeks i `items`). Lik `items.length` når bolken er ferdig. */
  at: number
  phase: ItemPhase
  /** Første forsøk per oppgave i runden (alle bolker): nøkkel → riktig. */
  first: Record<string, boolean>
  /**
   * Runde A og B: målene som er funnet eller fylt inn riktig, og som blir stående (alle
   * bolker). Runde C skjuler navnet igjen etter hvert svar.
   */
  filled: string[]
  /** Trinnverdien da runden startet (oppsummeringen). */
  valueBefore: number
  /** Frøet til den stabile stokkingen. */
  seed: number
  /** Trinn 4: andelen på første vurdering per spørsmål i økten (oppsummeringen). */
  scores?: Readonly<Record<string, number>>
  /**
   * Trinn 4: oppgavene lavere i trappen som økten har hentet frem eller anbefalt (SPEC 2.7),
   * i rekkefølge. Oppsummeringen tilbyr dem som neste økt. Bare i minnet.
   */
  downward?: readonly string[]
  /**
   * Dagens repetisjon (SPEC 5.3): økten er én blokk i en repetisjon på tvers av temaene, og
   * neste blokk starter når denne er ferdig (src/quiz/todayReview.ts). Mangler i temaøkter.
   */
  review?: ReviewState
  /** Knutepunktene («På tvers», SPEC 2.8): økten har ingen tema og ingen trinn i trappen. */
  across?: true
  /**
   * Et eksamenssett (SPEC 4.3, src/quiz/setRun.ts): spørsmål fra flere temaer i høyre panel,
   * med fasiten til slutt. Økten står i trinn 4 uten eget tema (`areaId` er tom).
   */
  set?: SetRun
}

/* ---------- rekkefølge og bolker ---------- */

/** Like store bolker på inntil `max`: 24 → 12 + 12, 21 → 11 + 10. */
export function chunkSizes(count: number, max = SESSION_TASKS): number[] {
  if (count <= 0) return []
  const parts = Math.ceil(count / max)
  const base = Math.floor(count / parts)
  const extra = count % parts
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0))
}

export function splitChunks<T>(items: readonly T[], max = SESSION_TASKS): T[][] {
  const out: T[][] = []
  let at = 0
  for (const size of chunkSizes(items.length, max)) {
    out.push(items.slice(at, at + size))
    at += size
  }
  return out
}

/** Hvilken gruppe en oppgave havner i: forfalt, ny eller resten (svakeste først). */
export type OrderGroup = 'due' | 'new' | 'rest'

export function orderGroup(task: StairTask, progress: StairProgress, now: Date): OrderGroup {
  const state = progress.states[task.key]
  if (state && isDue(state, now)) return 'due'
  const tried = (progress.results[task.key]?.history.length ?? 0) > 0
  return tried || state ? 'rest' : 'new'
}

/**
 * Rekkefølgen i en tellende runde (SPEC 2.0): forfalte først, så nye, så de svakeste
 * (lavest oppgaveverdi). Innen hver gruppe står kjernen først, og med `shuffle` stokkes
 * resten stabilt med frøet (samme frø gir samme rekkefølge).
 */
export function orderForSession(
  tasks: readonly StairTask[],
  progress: StairProgress,
  now: Date,
  seed: number,
  shuffle = true,
): StairTask[] {
  const mix = (list: StairTask[]): StairTask[] => {
    const core = list.filter((task) => task.core)
    const rest = list.filter((task) => !task.core)
    const order = (items: StairTask[]) =>
      shuffle ? stableShuffle(items, (task) => `${seed}:${task.key}`) : items
    return [...order(core), ...order(rest)]
  }
  const groups: Record<OrderGroup, StairTask[]> = { due: [], new: [], rest: [] }
  for (const task of tasks) groups[orderGroup(task, progress, now)].push(task)
  const value = (task: StairTask) =>
    taskValue(progress.results[task.key], progress.states[task.key], now)
  const weakest = mix(groups.rest)
    .map((task, order) => ({ task, order, value: value(task) }))
    .sort((a, b) => a.value - b.value || a.order - b.order)
    .map(({ task }) => task)
  return [...mix(groups.due), ...mix(groups.new), ...weakest]
}

/** Navnetypen til en oppgave i trinn 2 (`map:find:enzyme:…`, `map:name:metabolite:…`). */
export function nameKindOf(key: string): NameKind {
  return /^map:[a-z]+:enzyme:/.test(key) ? 'enzymes' : 'metabolites'
}

/**
 * Bolkene i en runde i trinn 2.
 *   A  langs veien, én navnetype om gangen: enzymene først, så stoffene
 *   B  hele veien langs veien, i like bolker på inntil SESSION_TASKS
 *   C  én bolk: forfalte, nye, svakeste, stokket stabilt, inntil SESSION_TASKS
 */
export function planRound(
  step: StairStep,
  round: Round,
  progress: StairProgress,
  now: Date,
  seed: number,
): Chunk[] {
  const tasks = step.rounds[round] ?? []
  if (round === 'C') {
    const keys = orderForSession(tasks, progress, now, seed)
      .slice(0, SESSION_TASKS)
      .map((task) => task.key)
    return keys.length > 0 ? [{ keys, names: 'enzymes' }] : []
  }
  if (round === 'B') {
    return splitChunks(tasks.map((task) => task.key)).map((keys) => ({
      keys,
      names: 'enzymes',
    }))
  }
  const out: Chunk[] = []
  for (const names of ['enzymes', 'metabolites'] as const) {
    const keys = tasks.map((task) => task.key).filter((key) => nameKindOf(key) === names)
    for (const part of splitChunks(keys)) out.push({ keys: part, names })
  }
  return out
}

/* ---------- økten ---------- */

const ASK: ItemPhase = { kind: 'ask', tries: 0, confusion: null }

/**
 * En ny runde. Null når runden ikke har noen oppgaver, unntatt med `allowEmpty` (trinn 1:
 * oppsummeringen sier da at ingenting har forfalt og tilbyr nye kort).
 */
export function startSession(options: {
  areaId: string
  step: StepNo
  round: Round | null
  chunks: Chunk[]
  valueBefore: number
  seed: number
  intro?: Intro | null
  allowEmpty?: boolean
  review?: ReviewState
  across?: true
}): Session | null {
  const first = options.chunks[0]
  if ((!first || first.keys.length === 0) && !options.allowEmpty) return null
  return {
    areaId: options.areaId,
    step: options.step,
    round: options.round,
    intro: options.intro ?? null,
    chunks: first ? options.chunks : [{ keys: [], names: 'enzymes' }],
    chunk: 0,
    items: (first?.keys ?? []).map((key) => ({ key, repeat: false })),
    at: 0,
    phase: ASK,
    first: {},
    filled: [],
    valueBefore: options.valueBefore,
    seed: options.seed,
    ...(options.review ? { review: options.review } : {}),
    ...(options.across ? { across: true as const } : {}),
  }
}

/** Plassen i hele dagens repetisjon («7 av 14»), eller null utenfor den og for en gjentakelse. */
export function reviewPosition(session: Session): { at: number; of: number } | null {
  const review = session.review
  const item = currentItem(session)
  if (!review || !item || item.repeat) return null
  const own = session.chunks[session.chunk]?.keys.length ?? 0
  const at = review.doneBefore + Math.min(session.at, Math.max(0, own - 1)) + 1
  return { at: Math.min(at, review.total), of: review.total }
}

export function currentItem(session: Session): SessionItem | null {
  return session.items[session.at] ?? null
}

/** Bolken er ferdig: oppsummeringen står. */
export function chunkFinished(session: Session): boolean {
  return session.at >= session.items.length
}

export function hasNextChunk(session: Session): boolean {
  return session.chunk + 1 < session.chunks.length
}

/** Hele runden er ferdig (siste bolk er ferdig). */
export function roundFinished(session: Session): boolean {
  return chunkFinished(session) && !hasNextChunk(session)
}

/** Navnetypen bolken som går, spør om (runde A). */
export function chunkNames(session: Session): NameKind {
  return session.chunks[session.chunk]?.names ?? 'enzymes'
}

/** Første forsøk bommet: ett forsøk til, med hint (og forvekslingen, når det var en). */
export function retry(session: Session, confusion: string | null = null): Session {
  return { ...session, phase: { kind: 'ask', tries: 1, confusion } }
}

/**
 * Oppgaven er besvart. Første forsøk (ikke en gjentakelse) huskes til oppsummeringen. Feil
 * kommer igjen sist i økten, én gang. Runde A og B: et riktig mål blir stående.
 */
export function answer(session: Session, outcome: NameOutcome, given: string | null): Session {
  const item = currentItem(session)
  if (!item || session.phase.kind !== 'ask') return session
  const correct = outcome.score === 1
  const first = item.repeat || item.key in session.first
  const next: Session = {
    ...session,
    phase: { kind: 'feedback', outcome, given },
    first: first ? session.first : { ...session.first, [item.key]: correct },
    items:
      correct || item.repeat ? session.items : [...session.items, { key: item.key, repeat: true }],
    filled:
      session.round !== 'C' && correct && !session.filled.includes(item.key)
        ? [...session.filled, item.key]
        : session.filled,
  }
  return next
}

/**
 * Neste oppgave (eller oppsummeringen når bolken er ferdig). I trinn 3 runde A og B først når
 * «Hvorfor?» er vurdert (den er obligatorisk, SPEC 2.4).
 */
export function advance(session: Session): Session {
  if (session.phase.kind !== 'feedback' && session.phase.kind !== 'rated' && !whyDone(session)) {
    return session
  }
  return { ...session, at: session.at + 1, phase: ASK }
}

/**
 * Oppgaven som står, flyttes bakerst i bolken og begynner på nytt (kartet viste navnene
 * mens den sto, under en pause). Uendret når den ikke venter på svar eller alt er sist.
 */
export function postpone(session: Session): Session {
  const item = currentItem(session)
  if (!item || session.phase.kind !== 'ask') return session
  const items = [
    ...session.items.slice(0, session.at),
    ...session.items.slice(session.at + 1),
    item,
  ]
  return { ...session, items, phase: ASK }
}

/** Neste bolk i samme runde (A og B). */
export function nextChunk(session: Session): Session {
  if (!hasNextChunk(session)) return session
  const chunk = session.chunk + 1
  return {
    ...session,
    chunk,
    items: session.chunks[chunk].keys.map((key) => ({ key, repeat: false })),
    at: 0,
    phase: ASK,
  }
}

export interface Tally {
  /** Riktige på første forsøk. */
  correct: number
  /** Oppgaver (uten gjentakelsene). */
  total: number
}

/** Riktige på første forsøk i bolken som går. */
export function chunkTally(session: Session): Tally {
  const keys = session.chunks[session.chunk]?.keys ?? []
  const done = keys.filter((key) => key in session.first)
  return { correct: done.filter((key) => session.first[key]).length, total: done.length }
}

/** Riktige på første forsøk i hele runden, over alle bolkene så langt. */
export function roundTally(session: Session): Tally {
  const values = Object.values(session.first)
  return { correct: values.filter(Boolean).length, total: values.length }
}

/**
 * Teller runden i trinnverdien og får forfallsdato? Trinn 2: bare runde C. Trinn uten runder
 * (1 og 4) teller alltid.
 */
export function countsInRound(step: StepNo, round: Round | null): boolean {
  if (round === null) return STEP_ROUNDS[step].length === 0
  return COUNTING_ROUNDS[step].includes(round)
}

/* ---------- trinn 1: kortene ---------- */

/**
 * Navnekortene i rekkefølge innen kjernen og resten: alle «hvilket enzym» langs veien, så
 * alle «hvilket trinn», så kompartmentene. Ellers ville «Hvilket trinn katalyserer
 * heksokinase?» komme rett etter kortet som har det som svar.
 */
const CARD_FAMILY_ORDER = ['card:enzyme-of:', 'card:reaction-of:', 'card:compartment-']

export function cardFamilyRank(key: string): number {
  const at = CARD_FAMILY_ORDER.findIndex((prefix) => key.startsWith(prefix))
  return at < 0 ? CARD_FAMILY_ORDER.length : at
}

/** Valg for `planCards`: trinn 3 runde C tar andre kort, en annen rekkefølge og søskenregelen. */
export interface CardPlanOptions {
  /** Kortene det velges blant. Standard: alle oppgavene i trinnet (trinn 1). */
  tasks?: readonly StairTask[]
  /** Rekkefølgen på korttypene. Standard: cardFamilyRank (trinn 1). */
  rank?: (key: string) => number
  /** Kort som hviler i dag (søskenregelen, SPEC 5.2). */
  skip?: ReadonlySet<string>
}

/**
 * Kortene i en økt i trinn 1 (SPEC 2.2, 5.3), langs veien med kjernen først (rekkefølgen i
 * trinnet, innen hver kortfamilie, se cardFamilyRank): først de forfalte, så nye inntil
 * `newRoom` (dagens grense for nye kort minus det som alt er tatt i dag), til sammen inntil
 * SESSION_TASKS. Kort som er sett og ikke har forfalt, hviler (som på dagens kortside): ingen
 * forfallsbølge av kort som er tatt for tidlig. Trinn 3 runde C bruker samme plan med
 * `options` (kortene i runden, rekkefølgen og søskenregelen).
 */
export function planCards(
  step: StairStep,
  progress: StairProgress,
  now: Date,
  newRoom: number,
  options: CardPlanOptions = {},
): { keys: string[]; waitingNew: number } {
  const rank = options.rank ?? cardFamilyRank
  const pool = (options.tasks ?? step.tasks).filter((task) => !options.skip?.has(task.key))
  const coreFirst = (list: StairTask[]) =>
    [...list.filter((task) => task.core), ...list.filter((task) => !task.core)]
      .map((task, order) => ({ task, order, family: rank(task.key) }))
      .sort(
        (a, b) =>
          Number(b.task.core) - Number(a.task.core) || a.family - b.family || a.order - b.order,
      )
      .map(({ task }) => task)
  const due = coreFirst(
    pool.filter((task) => {
      const state = progress.states[task.key]
      return state !== undefined && isDue(state, now)
    }),
  )
  const unseen = coreFirst(pool.filter((task) => progress.states[task.key] === undefined))
  const room = Math.max(0, Math.min(Math.floor(newRoom), SESSION_TASKS - due.length))
  const fresh = unseen.slice(0, room)
  const keys = [...due, ...fresh].slice(0, SESSION_TASKS).map((task) => task.key)
  return { keys, waitingNew: unseen.length - fresh.length }
}

/** «Vis svar» (trinn 1): svaret står, og vurderingen venter. */
export function showAnswer(session: Session): Session {
  if (!currentItem(session) || session.phase.kind !== 'ask') return session
  return { ...session, phase: { kind: 'shown' } }
}

/**
 * Kortet er vurdert (trinn 1): første vurdering huskes til oppsummeringen («Husket» teller
 * som husket), «Husket ikke» kommer igjen sist i økten én gang, og neste kort står.
 */
export function rateCard(session: Session, grade: CardGrade): Session {
  const item = currentItem(session)
  if (!item || session.phase.kind !== 'shown') return session
  const first = item.repeat || item.key in session.first
  return {
    ...session,
    first: first ? session.first : { ...session.first, [item.key]: grade === 'good' },
    items:
      grade === 'again' && !item.repeat
        ? [...session.items, { key: item.key, repeat: true }]
        : session.items,
    at: session.at + 1,
    phase: ASK,
  }
}

/* ---------- trinn 3: «Hva skjer når» i runde A og B ---------- */

/**
 * Oppgavene i runde A eller B i trinn 3 (SPEC 2.4, 2.0): forfalte først, så nye, så de
 * svakeste, i trinnets rekkefølge (regulatorer på styrende trinn først), inntil
 * SESSION_TASKS. `exclude`: oppgaven som vises løst først (løst eksempel), og ikke stilles i
 * samme runde.
 */
export function planRegRound(
  step: StairStep,
  round: 'A' | 'B',
  progress: StairProgress,
  now: Date,
  seed: number,
  exclude: string | null = null,
): string[] {
  const tasks = (step.rounds[round] ?? []).filter((task) => task.key !== exclude)
  return orderForSession(tasks, progress, now, seed, false)
    .slice(0, SESSION_TASKS)
    .map((task) => task.key)
}

/**
 * Oppgaven er rettet (runde A og B): første forsøk huskes til oppsummeringen (alt riktig =
 * riktig), en feil kommer igjen sist i økten én gang, og «Hvorfor?» står.
 */
export function checkItem(
  session: Session,
  score: number,
  answers: Readonly<Record<string, Expected>>,
): Session {
  const item = currentItem(session)
  if (!item || session.phase.kind !== 'ask') return session
  const correct = score >= 1
  const first = item.repeat || item.key in session.first
  return {
    ...session,
    phase: { kind: 'checked', score, answers: { ...answers }, why: 'ask' },
    first: first ? session.first : { ...session.first, [item.key]: correct },
    items:
      correct || item.repeat ? session.items : [...session.items, { key: item.key, repeat: true }],
  }
}

/** «Vis» i «Hvorfor?»: forklaringen fra innholdet står, og egenvurderingen venter. */
export function showWhy(session: Session): Session {
  const phase = session.phase
  if (phase.kind !== 'checked' || phase.why !== 'ask') return session
  return { ...session, phase: { ...phase, why: 'shown' } }
}

/** «Hvorfor?» er vurdert (Hadde den ikke · Delvis · Hadde den). Da kan økten gå videre. */
export function rateWhy(session: Session, grade: WhyGrade): Session {
  const phase = session.phase
  if (phase.kind !== 'checked' || phase.why !== 'shown') return session
  return { ...session, phase: { ...phase, why: grade } }
}

/**
 * «Hopp over» i «Hvorfor?»: økten kan gå videre uten vurdering. Svaret er alt lagret uten
 * begrunnelsen (alt riktig gir `hard`).
 */
export function skipWhy(session: Session): Session {
  const phase = session.phase
  if (phase.kind !== 'checked' || (phase.why !== 'ask' && phase.why !== 'shown')) return session
  return { ...session, phase: { ...phase, why: 'skipped' } }
}

/** Sant når oppgaven er rettet og «Hvorfor?» er vurdert eller hoppet over. */
export function whyDone(session: Session): boolean {
  const phase = session.phase
  return (
    phase.kind === 'checked' &&
    (phase.why === 'skipped' || (WHY_GRADES as readonly string[]).includes(phase.why))
  )
}

/* ---------- første gang i temaet ---------- */

/** «Se veien først» uten reise: turen langs veien begynner ved første trinn. */
export function beginWalk(session: Session, stops: readonly string[]): Session {
  if (stops.length === 0) return session
  return { ...session, intro: { kind: 'walk', stops: [...stops], at: 0 } }
}

/** Til et trinn på turen (begrenset til turen). */
export function walkTo(session: Session, at: number): Session {
  const intro = session.intro
  if (intro?.kind !== 'walk') return session
  const next = Math.max(0, Math.min(intro.stops.length - 1, Math.round(at)))
  return { ...session, intro: { ...intro, at: next } }
}

/** «Start trinn 1» (eller turen er ferdig): oppgavene står. */
export function skipIntro(session: Session): Session {
  return session.intro === null ? session : { ...session, intro: null }
}

/** Plassen i bolken som tekst-tall: «7 av 12», eller null for en gjentakelse. */
export function position(session: Session): { at: number; of: number } | null {
  // Dagens repetisjon: plassen i hele repetisjonen, ikke i blokken.
  if (session.review) return reviewPosition(session)
  const item = currentItem(session)
  if (!item || item.repeat) return null
  const of = session.chunks[session.chunk]?.keys.length ?? 0
  return { at: Math.min(session.at + 1, of), of }
}

/* ---------- trinn 4: eksamen i høyre panel (SPEC 2.5) ---------- */

/**
 * «Vis sensorstikkord»: svaret låses, stikkordene vises, og stillingene settes (`marks`: alle
 * tellende på «ikke» til du endrer dem). Også i forhåndstesten og det løste eksempelet, der
 * ingenting vurderes.
 */
export function revealKeywords(
  session: Session,
  marks: Readonly<Record<number, KeywordMark>>,
): Session {
  if (session.phase.kind !== 'ask') return session
  return { ...session, phase: { kind: 'keys', marks: { ...marks } } }
}

/** Ett stikkord settes i en stilling (før «Ferdig vurdert»). */
export function setMark(session: Session, index: number, mark: KeywordMark): Session {
  const phase = session.phase
  if (phase.kind !== 'keys') return session
  return { ...session, phase: { kind: 'keys', marks: { ...phase.marks, [index]: mark } } }
}

/** Alle de gitte stikkordene i samme stilling (A: alle «skrev det», N: alle «ikke»). */
export function setAllMarks(
  session: Session,
  indexes: readonly number[],
  mark: KeywordMark,
): Session {
  const phase = session.phase
  if (phase.kind !== 'keys') return session
  const marks = { ...phase.marks }
  for (const index of indexes) marks[index] = mark
  return { ...session, phase: { kind: 'keys', marks } }
}

/**
 * «Ferdig vurdert» (trinn 4): andelen huskes til oppsummeringen (første gang i økten), og
 * tilbakemeldingen står til «Neste spørsmål». Et eksamensspørsmål kommer aldri igjen i samme
 * økt (SPEC 5.3).
 */
export function rateQuestion(session: Session, score: number): Session {
  const item = currentItem(session)
  const phase = session.phase
  if (!item || phase.kind !== 'keys') return session
  const first = item.key in session.first
  return {
    ...session,
    phase: { kind: 'rated', marks: phase.marks, score },
    first: first ? session.first : { ...session.first, [item.key]: score >= 1 },
    scores: first ? session.scores : { ...(session.scores ?? {}), [item.key]: score },
  }
}

/** «Hopp over» (trinn 4): videre uten vurdering. Spørsmålet teller ikke i oppsummeringen. */
export function skipQuestion(session: Session): Session {
  if (!currentItem(session) || session.phase.kind !== 'ask') return session
  return { ...session, at: session.at + 1, phase: ASK }
}

/**
 * Fritt valg av spørsmål (SPEC 2.5): spørsmålet `key` står nå. Det som er besvart, blir
 * stående; spørsmålet flyttes frem (eller legges til) foran resten. Bolken får det med i
 * tellingen («2 av 4»). Er stikkordene til spørsmålet som står, vist (`keys` eller `rated`),
 * regnes det som ferdig: et eksamensspørsmål stilles aldri igjen samme dag etter at
 * stikkordene er vist (SPEC 5.3). Uendret når `key` er besvart eller vist i økten.
 */
export function pickQuestion(session: Session, key: string): Session {
  const current = currentItem(session)
  if (current?.key === key && session.phase.kind === 'ask') return session
  const seen = session.phase.kind === 'keys' || session.phase.kind === 'rated'
  const doneUpTo = Math.min(session.items.length, session.at + (seen && current ? 1 : 0))
  const done = session.items.slice(0, doneUpTo)
  if (done.some((item) => item.key === key)) return session
  const rest = session.items.slice(doneUpTo).filter((item) => item.key !== key)
  const keys = session.chunks[session.chunk]?.keys ?? []
  const chunks = keys.includes(key)
    ? session.chunks
    : session.chunks.map((chunk, i) =>
        i === session.chunk ? { ...chunk, keys: [...chunk.keys, key] } : chunk,
      )
  return {
    ...session,
    intro: null,
    chunks,
    items: [...done, { key, repeat: false }, ...rest],
    at: doneUpTo,
    phase: ASK,
  }
}

/**
 * Spørsmålet som står med stikkordene vist, men uten «Ferdig vurdert» (trinn 4), eller null.
 * Forlates det slik (et annet spørsmål, økten avsluttes eller byttes ut, siden lukkes), skal
 * det lagres som vist, så det hviler i tre dager (SPEC 5.3). Ved vanlig vurdering lagres
 * forsøket i stedet, og «vist» samme dag ville sperret beviset for nøkkelspørsmål (2.6).
 */
export function revealedUnrated(session: Session | null): string | null {
  if (!session || session.step !== 4 || session.intro !== null) return null
  if (session.phase.kind !== 'keys') return null
  return currentItem(session)?.key ?? null
}

/**
 * Det løste eksempelet i trinn 4 står med minst ett stikkord vist: forlates det, er
 * stikkordene sett, og spørsmålet skal hvile (SPEC 2.5, 5.3). Ellers null.
 */
export function exampleSeen(session: Session | null): string | null {
  const intro = session?.step === 4 ? session.intro : null
  return intro?.kind === 'example' && (intro.shown ?? 0) > 0 ? intro.key : null
}

/** Trinn 4: oppgavene en mangel hentet frem eller anbefalte, lagt til økten (uten dubletter). */
export function noteDownward(session: Session, keys: readonly string[]): Session {
  const had = session.downward ?? []
  const added = keys.filter((key, i) => !had.includes(key) && keys.indexOf(key) === i)
  return added.length === 0 ? session : { ...session, downward: [...had, ...added] }
}

/** Løst eksempel i trinn 4: ett stikkord til vises («Neste stikkord»), inntil `total`. */
export function exampleNextKeyword(session: Session, total: number): Session {
  const intro = session.intro
  if (intro?.kind !== 'example') return session
  return { ...session, intro: { ...intro, shown: Math.min(total, (intro.shown ?? 0) + 1) } }
}

/** Snittet av andelene på første vurdering i økten (trinn 4), eller null uten vurdering. */
export function examTally(session: Session): { rated: number; mean: number } | null {
  const values = Object.values(session.scores ?? {})
  if (values.length === 0) return null
  return { rated: values.length, mean: values.reduce((sum, v) => sum + v, 0) / values.length }
}
