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
// Hva som lagres, avgjøres ikke her (se `countsInRound` og practice.svelte.ts).
import type { NameOutcome } from './nameCheck'
import { isDue } from './scheduler'
import {
  COUNTING_ROUNDS,
  type Round,
  SESSION_TASKS,
  type StairProgress,
  type StairStep,
  type StairTask,
  type StepNo,
  taskValue,
} from './stair'
import { stableShuffle } from './text'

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

/** Der oppgaven som står, er. */
export type ItemPhase =
  | { kind: 'ask'; tries: 0 | 1; confusion: string | null }
  | { kind: 'feedback'; outcome: NameOutcome; given: string | null }

export interface Session {
  areaId: string
  step: StepNo
  round: Round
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

/** En ny runde. Null når runden ikke har noen oppgaver. */
export function startSession(options: {
  areaId: string
  step: StepNo
  round: Round
  chunks: Chunk[]
  valueBefore: number
  seed: number
}): Session | null {
  const first = options.chunks[0]
  if (!first || first.keys.length === 0) return null
  return {
    areaId: options.areaId,
    step: options.step,
    round: options.round,
    chunks: options.chunks,
    chunk: 0,
    items: first.keys.map((key) => ({ key, repeat: false })),
    at: 0,
    phase: ASK,
    first: {},
    filled: [],
    valueBefore: options.valueBefore,
    seed: options.seed,
  }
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

/** Neste oppgave (eller oppsummeringen når bolken er ferdig). */
export function advance(session: Session): Session {
  if (session.phase.kind !== 'feedback') return session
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

/** Teller runden i trinnverdien og får forfallsdato? (Trinn 2: bare runde C.) */
export function countsInRound(step: StepNo, round: Round): boolean {
  return COUNTING_ROUNDS[step].includes(round)
}

/** Plassen i bolken som tekst-tall: «7 av 12», eller null for en gjentakelse. */
export function position(session: Session): { at: number; of: number } | null {
  const item = currentItem(session)
  if (!item || item.repeat) return null
  const of = session.chunks[session.chunk]?.keys.length ?? 0
  return { at: Math.min(session.at + 1, of), of }
}
