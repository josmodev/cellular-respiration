// Spredt repetisjon bak ett lite grensesnitt, slik at resten av «Øv» ikke vet hvilken
// algoritme som brukes. Algoritmen er FSRS (pakken ts-fsrs) med standardparametre og uten
// tilfeldig spredning av intervallene, så samme svar alltid gir samme plan.
//
// Tilstanden for et kort er ren JSON (datoer som ISO-tekst), så den kan lagres og
// eksporteres uten omforming.
import {
  type Card as FsrsCard,
  createEmptyCard,
  fsrs,
  generatorParameters,
  type Grade as FsrsGrade,
  Rating,
  State,
} from 'ts-fsrs'

/** Selvvurderingen etter et kort: Igjen, Vanskelig, Bra, Lett. */
export const GRADES = ['again', 'hard', 'good', 'easy'] as const
export type Grade = (typeof GRADES)[number]

export const GRADE_LABELS: Record<Grade, string> = {
  again: 'Igjen',
  hard: 'Vanskelig',
  good: 'Bra',
  easy: 'Lett',
}

/**
 * Hvor mye et svar teller i mestringen: husket (Bra, Lett) = 1, husket med strev
 * (Vanskelig) = 0,5, ikke husket (Igjen) = 0.
 */
export const GRADE_SCORES: Record<Grade, number> = { again: 0, hard: 0.5, good: 1, easy: 1 }

export const PHASES = ['new', 'learning', 'review', 'relearning'] as const
export type Phase = (typeof PHASES)[number]

/** Repetisjonstilstanden for ett kort. Ren JSON. */
export interface SrsState {
  /** Når kortet skal vises igjen (ISO 8601). */
  due: string
  stability: number
  difficulty: number
  /** Dager til neste repetisjon da kortet sist ble planlagt. */
  scheduledDays: number
  /** Antall ganger kortet er vurdert. */
  reps: number
  /** Antall ganger kortet er glemt etter at det var lært. */
  lapses: number
  learningSteps: number
  phase: Phase
  /** Sist vurdert (ISO 8601). */
  lastReview?: string
}

export interface Scheduler {
  /** Navnet på algoritmen. Lagres sammen med fremdriften. */
  readonly id: string
  /** Ny tilstand etter en vurdering. `state` er undefined for et kort som er nytt. */
  grade(state: SrsState | undefined, grade: Grade, now: Date): SrsState
  /** Når kortet ville blitt vist igjen for hver vurdering. Til teksten på knappene. */
  preview(state: SrsState | undefined, now: Date): Record<Grade, Date>
}

const RATINGS: Record<Grade, FsrsGrade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
}

const PHASE_OF: Record<State, Phase> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
}

const STATE_OF: Record<Phase, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
}

function toFsrs(state: SrsState | undefined, now: Date): FsrsCard {
  if (!state) return createEmptyCard(now)
  return {
    due: new Date(state.due),
    stability: state.stability,
    difficulty: state.difficulty,
    scheduled_days: state.scheduledDays,
    reps: state.reps,
    lapses: state.lapses,
    learning_steps: state.learningSteps,
    state: STATE_OF[state.phase],
    ...(state.lastReview ? { last_review: new Date(state.lastReview) } : {}),
  }
}

function fromFsrs(card: FsrsCard): SrsState {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    learningSteps: card.learning_steps,
    phase: PHASE_OF[card.state],
    ...(card.last_review ? { lastReview: card.last_review.toISOString() } : {}),
  }
}

export interface FsrsOptions {
  /**
   * Korttidstrinn (læringsfasen med minutter mellom repetisjonene). Standard: på, slik
   * kortene alltid er planlagt.
   */
  shortTerm?: boolean
}

/** FSRS med standardparametre. `enable_fuzz: false` gjør planen deterministisk. */
export function createFsrsScheduler(options: FsrsOptions = {}): Scheduler {
  const engine = fsrs(
    generatorParameters({ enable_fuzz: false, enable_short_term: options.shortTerm ?? true }),
  )
  return {
    id: 'fsrs',
    grade(state, grade, now) {
      return fromFsrs(engine.next(toFsrs(state, now), now, RATINGS[grade]).card)
    },
    preview(state, now) {
      const card = toFsrs(state, now)
      const out = {} as Record<Grade, Date>
      for (const grade of GRADES) out[grade] = engine.next(card, now, RATINGS[grade]).card.due
      return out
    },
  }
}

/**
 * Planleggeren for repetisjonsoppgavene som ikke er kort (`map:name`, `regitem`, `hub`, `q`).
 * Uten korttidstrinn: med dem blir `hard` aldri ferdig med læringsfasen og forfaller igjen
 * etter minutter, mens SPEC 5.2 krever at `hard` er bestått og forlenger intervallet.
 * Ny runde samme økt ved feil styres av økten, ikke av planleggeren (SPEC 5.3).
 */
export function createTaskScheduler(): Scheduler {
  return createFsrsScheduler({ shortTerm: false })
}

/** Sant når kortet skal repeteres nå. Et kort uten tilstand er nytt, ikke forfalt. */
export function isDue(state: SrsState | undefined, now: Date): boolean {
  return state !== undefined && new Date(state.due).getTime() <= now.getTime()
}

/** «under 1 min», «10 min», «3 t», «4 d», «2 md». */
export function formatInterval(from: Date, to: Date): string {
  const minutes = Math.max(0, (to.getTime() - from.getTime()) / 60_000)
  if (minutes < 1) return 'under 1 min'
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = minutes / 60
  if (hours < 24) return `${Math.round(hours)} t`
  const days = hours / 24
  if (days < 60) return `${Math.round(days)} d`
  return `${Math.round(days / 30)} md`
}

export interface SessionPlan<T> {
  /** Kort som skal repeteres nå, det som forfalt først står først. */
  due: T[]
  /** Nye kort som introduseres i denne økten. */
  fresh: T[]
  /** Nye kort som finnes, men som ikke er med fordi dagens grense er nådd. */
  waiting: number
}

/**
 * «Dagens økt»: alle kort som har forfalt, pluss et begrenset antall nye. `cards` står i
 * den rekkefølgen nye kort skal introduseres. `introducedToday` er nye kort som alt er
 * tatt i dag, slik at grensen gjelder dagen og ikke økten.
 */
export function planSession<T extends { id: string }>(
  cards: readonly T[],
  states: Readonly<Record<string, SrsState>>,
  now: Date,
  newLimit: number,
  introducedToday: number,
): SessionPlan<T> {
  const due = cards
    .filter((card) => isDue(states[card.id], now))
    .sort(
      (a, b) =>
        new Date(states[a.id].due).getTime() - new Date(states[b.id].due).getTime() ||
        a.id.localeCompare(b.id),
    )
  const unseen = cards.filter((card) => states[card.id] === undefined)
  const room = Math.max(0, Math.floor(newLimit) - Math.max(0, introducedToday))
  return { due, fresh: unseen.slice(0, room), waiting: Math.max(0, unseen.length - room) }
}

/** Et kort som skal tilbake innen så mange minutter, tas på nytt i samme økt. */
export const SAME_SESSION_MINUTES = 20

export function returnsThisSession(state: SrsState, now: Date): boolean {
  return new Date(state.due).getTime() - now.getTime() <= SAME_SESSION_MINUTES * 60_000
}

/**
 * Vurderingene som tar kortet på nytt i samme økt. «Bra» og «Lett» gjør det ikke: da ville
 * ti nye kort blitt tjue svar, de samme ti rett etter hverandre. Et nytt kort som fikk
 * «Bra», forfaller i stedet om noen minutter og kommer i neste økt.
 */
export const SAME_SESSION_GRADES: ReadonlySet<Grade> = new Set<Grade>(['again', 'hard'])

/** Sant når kortet skal legges sist i økten etter denne vurderingen. */
export function repeatsThisSession(grade: Grade, state: SrsState, now: Date): boolean {
  return SAME_SESSION_GRADES.has(grade) && returnsThisSession(state, now)
}

export interface Upcoming {
  /** Kort som har forfalt nå. */
  due: number
  /** Kort som forfaller senere i dag. */
  today: number
  /** Kort som forfaller i morgen. */
  tomorrow: number
  /** Når det første av de kommende kortene forfaller. */
  first: Date | null
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/** Hva som venter av kortene i `ids`: forfalt nå, senere i dag og i morgen. */
export function upcoming(
  ids: readonly string[],
  states: Readonly<Record<string, SrsState>>,
  now: Date,
): Upcoming {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12)
  const out: Upcoming = { due: 0, today: 0, tomorrow: 0, first: null }
  for (const id of ids) {
    const state = states[id]
    if (!state) continue
    const due = new Date(state.due)
    if (due.getTime() <= now.getTime()) {
      out.due += 1
      continue
    }
    if (sameDay(due, now)) out.today += 1
    else if (sameDay(due, tomorrow)) out.tomorrow += 1
    if (!out.first || due.getTime() < out.first.getTime()) out.first = due
  }
  return out
}
