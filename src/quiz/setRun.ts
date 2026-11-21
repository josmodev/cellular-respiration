// Et eksamenssett som tas i kartet (SPEC 4.3) som ren tilstand og ren logikk. Grensesnittet er
// src/quiz/ui/SetPanel.svelte; MapView holder settet i økten (`Session.set`).
//
//   svar        du svarer på alle spørsmålene først, i den rekkefølgen du vil. Lukket bok.
//   gjennomgang så går du gjennom stikkordene for hvert spørsmål, med tre stillinger per
//               stikkord som i trinn 4. «Ferdig vurdert» lagrer spørsmålet som et vanlig
//               forsøk i temaet sitt (gjøres av panelet), og neste spørsmål står.
//   ferdig      alle er vurdert: resultatet («11,5 av 15 vekttall») lagres, og listen «Dette
//               bør du se på» står. Ingenting legges i køen (SPEC 2.7).
//
// Svarutkastet (`SetRun`, også fritekstsvarene) holdes i `sessionStorage` til settet er
// vurdert, og slettes så: en omlasting skal ikke koste en time skriving, men teksten hører
// ikke til fremdriften eller eksporten (SPEC 4.3, 8.2). All bruk av lagringen er i try/catch.
import { z } from 'zod'
import type { Catalog } from './catalog'
import {
  downwardFor,
  initialMarks,
  MAX_PULLED_PER_QUESTION,
  missingKeywords,
  questionOf,
} from './examTask'
import { dayKey } from './days'
import { KEYWORD_MARKS, type KeywordMark, markedQuestionScore } from './scoring'

/** Nøkkelen i `sessionStorage`. Ett sett om gangen per fane. */
export const SET_DRAFT_KEY = 'metabolismekart:ov:sett-utkast'

export type SetPhase = 'answer' | 'review' | 'done'

export interface SetRun {
  setId: string
  /** Spørsmålene (`q:<id>`), i rekkefølgen de stilles. Trekkes én gang, ved start. */
  keys: string[]
  /** Dagen settet ble startet (ÅÅÅÅ-MM-DD). */
  day: string
  phase: SetPhase
  /** Spørsmålet som står (indeks i `keys`). */
  at: number
  /** Fritekstsvarene, per spørsmål. Bare i utkastet, aldri i fremdriften. */
  answers: Record<string, string>
  /** Spørsmål du skrev på papir. */
  paper: string[]
  /** Stillingene per spørsmål i gjennomgangen (stikkordets plass → stilling). */
  marks: Record<string, Record<number, KeywordMark>>
  /** Andelen (0–1) per vurdert spørsmål. Vurdert = lagret som forsøk. */
  scores: Record<string, number>
  /**
   * Tidtakeren (valgfri, av som standard): `ms` er tiden som er talt, `since` når den gikk
   * sist (epoke-ms), eller null når den står. Tiden telles bare mens du svarer.
   */
  timer: { on: boolean; ms: number; since: number | null }
}

const Mark = z.enum(KEYWORD_MARKS)
const Key = z.string().regex(/^q:[a-z0-9-]+$/)

const SetRunSchema = z.strictObject({
  setId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  keys: z.array(Key).min(1),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phase: z.enum(['answer', 'review', 'done']),
  at: z.number().int().nonnegative(),
  answers: z.record(Key, z.string()),
  paper: z.array(Key),
  marks: z.record(Key, z.record(z.string().regex(/^\d+$/), Mark)),
  scores: z.record(Key, z.number().min(0).max(1)),
  timer: z.strictObject({
    on: z.boolean(),
    ms: z.number().nonnegative(),
    since: z.number().nullable(),
  }),
})

/** Et nytt sett med spørsmålene i rekkefølge. */
export function startRun(setId: string, keys: readonly string[], now: Date): SetRun {
  return {
    setId,
    keys: [...keys],
    day: dayKey(now),
    phase: 'answer',
    at: 0,
    answers: {},
    paper: [],
    marks: {},
    scores: {},
    timer: { on: false, ms: 0, since: null },
  }
}

/** Spørsmålet som står. */
export function currentKey(run: SetRun): string | null {
  return run.keys[run.at] ?? null
}

/* ---------- svar ---------- */

export function writeAnswer(run: SetRun, key: string, text: string): SetRun {
  if (run.phase !== 'answer' || run.answers[key] === text) return run
  const answers = { ...run.answers }
  if (text === '') delete answers[key]
  else answers[key] = text
  return { ...run, answers }
}

export function setPaper(run: SetRun, key: string, on: boolean): SetRun {
  if (run.phase !== 'answer') return run
  const paper = run.paper.filter((k) => k !== key)
  return { ...run, paper: on ? [...paper, key] : paper }
}

/**
 * Til et spørsmål (begrenset til settet). Mens du svarer, til hvilket som helst. Under
 * gjennomgangen bare til et som er vurdert, eller til det første som ikke er vurdert: ellers
 * kunne du lest stikkordene for hele settet uten å vurdere noe (se `canReview`).
 */
export function goTo(run: SetRun, at: number): SetRun {
  const next = Math.max(0, Math.min(run.keys.length - 1, Math.round(at)))
  if (next === run.at) return run
  if (run.phase === 'answer') return { ...run, at: next }
  if (run.phase === 'review' && canReview(run, next)) return { ...run, at: next }
  return run
}

/** Det første spørsmålet i gjennomgangen som ikke er vurdert, eller -1. */
export function firstOpen(run: SetRun): number {
  return run.keys.findIndex((key) => !Object.hasOwn(run.scores, key))
}

/** Kan spørsmålet (indeks) vises i gjennomgangen: vurdert, eller det første som ikke er det. */
export function canReview(run: SetRun, at: number): boolean {
  const key = run.keys[at]
  if (run.phase !== 'review' || key === undefined) return false
  return Object.hasOwn(run.scores, key) || at === firstOpen(run)
}

/**
 * Spørsmålet som står i gjennomgangen med stikkordene vist, men ikke vurdert, eller null. Det
 * skal lagres som vist i det stikkordene vises (SPEC 2.5, 5.3), så det hviler i tre dager også
 * om settet forkastes, fanen lukkes eller økten byttes ut før det er vurdert.
 */
export function revealedInReview(run: SetRun): string | null {
  const key = currentKey(run)
  return run.phase === 'review' && key !== null && !Object.hasOwn(run.scores, key) ? key : null
}

/** Spørsmålet har et svar: tekst, eller skrevet på papir. */
export function answered(run: SetRun, key: string): boolean {
  return (run.answers[key]?.trim() ?? '') !== '' || run.paper.includes(key)
}

/** Spørsmålene uten svar ennå (for «Lever»: et trykk til bekrefter). */
export function unanswered(run: SetRun): string[] {
  return run.keys.filter((key) => !answered(run, key))
}

/** «Lever og gå gjennom»: svarene låses, tidtakeren stopper, og gjennomgangen starter. */
export function submit(run: SetRun, nowMs: number): SetRun {
  if (run.phase !== 'answer') return run
  return { ...stopTimer(run, nowMs), phase: 'review', at: 0 }
}

/**
 * Spørsmålet er levert uten svar: ingen tekst og ikke skrevet på papir. Da er «ikke» det
 * ærlige for alle stikkordene (panelet spør før «skrev det» gir poeng).
 */
export function blankAnswer(run: SetRun, key: string): boolean {
  return !answered(run, key)
}

/* ---------- gjennomgangen ---------- */

/** Stillingene for spørsmålet: de satte, ellers alle tellende på «ikke» (som trinn 4). */
export function marksFor(
  run: SetRun,
  catalog: Pick<Catalog, 'questions'>,
  key: string,
): Record<number, KeywordMark> {
  const own = Object.hasOwn(run.marks, key) ? run.marks[key] : undefined
  if (own) return own
  const question = questionOf(catalog, key)
  return question ? initialMarks(question) : {}
}

export function markKeyword(
  run: SetRun,
  catalog: Pick<Catalog, 'questions'>,
  key: string,
  index: number,
  mark: KeywordMark,
): SetRun {
  if (run.phase !== 'review' || Object.hasOwn(run.scores, key)) return run
  const marks = { ...marksFor(run, catalog, key), [index]: mark }
  return { ...run, marks: { ...run.marks, [key]: marks } }
}

export function markAll(
  run: SetRun,
  catalog: Pick<Catalog, 'questions'>,
  key: string,
  indexes: readonly number[],
  mark: KeywordMark,
): SetRun {
  if (run.phase !== 'review' || Object.hasOwn(run.scores, key)) return run
  const marks = { ...marksFor(run, catalog, key) }
  for (const index of indexes) marks[index] = mark
  return { ...run, marks: { ...run.marks, [key]: marks } }
}

/** Andelen for spørsmålet etter stillingene (0–1). */
export function fractionFor(run: SetRun, catalog: Pick<Catalog, 'questions'>, key: string): number {
  const question = questionOf(catalog, key)
  return question ? markedQuestionScore(question, marksFor(run, catalog, key)).fraction : 0
}

/**
 * «Ferdig vurdert»: andelen huskes (stillingene står fast), og neste spørsmål som ikke er
 * vurdert, står. Er alle vurdert, er settet ferdig. Uendret når spørsmålet alt er vurdert.
 */
export function rateCurrent(run: SetRun, catalog: Pick<Catalog, 'questions'>): SetRun {
  const key = currentKey(run)
  if (run.phase !== 'review' || !key || Object.hasOwn(run.scores, key)) return run
  const scores = { ...run.scores, [key]: fractionFor(run, catalog, key) }
  const marks = { ...run.marks, [key]: marksFor(run, catalog, key) }
  const rated = { ...run, scores, marks }
  const next = run.keys.findIndex((k, i) => i > run.at && !Object.hasOwn(scores, k))
  const first = run.keys.findIndex((k) => !Object.hasOwn(scores, k))
  if (next >= 0) return { ...rated, at: next }
  if (first >= 0) return { ...rated, at: first }
  return { ...rated, phase: 'done', at: 0 }
}

/** Sant når spørsmålet er vurdert (og dermed lagret som forsøk). */
export function isRated(run: SetRun, key: string): boolean {
  return Object.hasOwn(run.scores, key)
}

/* ---------- resultatet ---------- */

export interface SetScore {
  /** Vekttall oppnådd: summen av poengene per spørsmål (hvert rundet til nærmeste halve). */
  points: number
  /** Vekttallene settet gir. */
  max: number
}

/** Poengene i settet etter stillingene (også under gjennomgangen, for det som er vurdert). */
export function runScore(run: SetRun, catalog: Pick<Catalog, 'questions'>): SetScore {
  let points = 0
  let max = 0
  for (const key of run.keys) {
    const question = questionOf(catalog, key)
    if (!question) continue
    max += question.points
    if (Object.hasOwn(run.scores, key)) {
      points += markedQuestionScore(question, marksFor(run, catalog, key)).points
    }
  }
  return { points, max }
}

/** Ett spørsmål i «Dette bør du se på»: stikkordene som manglet, og hva som kan øves. */
export interface SetSuggestion {
  key: string
  /** Plassen i settet (1, 2, …). */
  number: number
  /** De tellende stikkordene som sto på «ikke», hele teksten. */
  missing: string[]
  /** Oppgavene lavere i trappen stikkordene peker på (SPEC 2.7), høyst to. Ingen legges i køen. */
  tasks: string[]
}

/**
 * «Dette bør du se på» etter settet (SPEC 4.3): for hvert spørsmål der noe manglet, stikkordene
 * og oppgavene koblingen nedover ville hentet frem (`keywords[].links`, reserveregelen som i
 * trinn 4). Bare oppgaver som finnes i trappen (`exists`). Ingenting legges i køen.
 */
export function setSuggestions(
  run: SetRun,
  catalog: Pick<Catalog, 'questions' | 'regulation'>,
  exists: (key: string) => boolean,
): SetSuggestion[] {
  const out: SetSuggestion[] = []
  run.keys.forEach((key, i) => {
    const question = questionOf(catalog, key)
    if (!question || !Object.hasOwn(run.scores, key)) return
    const marks = marksFor(run, catalog, key)
    // Hele stikkordet: listen skal kunne brukes som huskeliste uten å åpne spørsmålet.
    const missing = missingKeywords(question, marks).map((entry) => entry.keyword.text)
    if (missing.length === 0) return
    const tasks = downwardFor(question, marks, catalog, exists).slice(0, MAX_PULLED_PER_QUESTION)
    out.push({ key, number: i + 1, missing, tasks })
  })
  return out
}

/* ---------- tidtakeren ---------- */

/** Tiden som er talt (ms), også mens den går. */
export function elapsedMs(run: SetRun, nowMs: number): number {
  const since = run.timer.since
  return run.timer.ms + (since === null ? 0 : Math.max(0, nowMs - since))
}

/** Slå tidtakeren av eller på. Den teller bare i svardelen. */
export function toggleTimer(run: SetRun, on: boolean, nowMs: number): SetRun {
  if (on === run.timer.on) return run
  if (!on) {
    const stopped = stopTimer(run, nowMs)
    return { ...stopped, timer: { ...stopped.timer, on: false } }
  }
  const since = run.phase === 'answer' ? nowMs : null
  return { ...run, timer: { on: true, ms: run.timer.ms, since } }
}

/** Tidtakeren går (settet står på kartet). */
export function resumeTimer(run: SetRun, nowMs: number): SetRun {
  if (!run.timer.on || run.timer.since !== null || run.phase !== 'answer') return run
  return { ...run, timer: { ...run.timer, since: nowMs } }
}

/** Tidtakeren står (pause, omlasting, levert). Den talte tiden beholdes. */
export function stopTimer(run: SetRun, nowMs: number): SetRun {
  if (run.timer.since === null) return run
  return { ...run, timer: { ...run.timer, ms: elapsedMs(run, nowMs), since: null } }
}

/** Minutter brukt i svardelen, når tidtakeren var på (lagres med resultatet), ellers undefined. */
export function minutesUsed(run: SetRun): number | undefined {
  return run.timer.on ? Math.round(run.timer.ms / 60000) : undefined
}

/* ---------- utkastet i sessionStorage ---------- */

/** Den delen av `Storage` utkastet trenger. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStorage(): DraftStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

/** Utkastet som tekst. */
export function serializeRun(run: SetRun): string {
  return JSON.stringify(run)
}

/**
 * Utkastet lest fra tekst, eller null når det ikke kan tolkes, er ferdig vurdert, eller ikke
 * henger sammen (indeksen utenfor settet). Tidtakeren står etter lesing: siden som gikk, er borte.
 */
export function parseRun(text: string | null): SetRun | null {
  if (!text) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  const parsed = SetRunSchema.safeParse(raw)
  if (!parsed.success) return null
  const run = parsed.data as SetRun
  if (run.phase === 'done' || run.at >= run.keys.length) return null
  return { ...run, timer: { ...run.timer, since: null } }
}

/** Utkastet i fanen, eller null. */
export function readDraft(storage: DraftStorage | null = defaultStorage()): SetRun | null {
  try {
    return parseRun(storage?.getItem(SET_DRAFT_KEY) ?? null)
  } catch {
    return null
  }
}

/** Skriv utkastet. Et ferdig sett skrives ikke: da slettes utkastet. Sant når det gikk. */
export function writeDraft(run: SetRun, storage: DraftStorage | null = defaultStorage()): boolean {
  if (run.phase === 'done') return clearDraft(storage)
  try {
    storage?.setItem(SET_DRAFT_KEY, serializeRun(run))
    return storage !== null
  } catch {
    return false
  }
}

/** Slett utkastet. Sant når det gikk (eller det ikke fantes noe å slette). */
export function clearDraft(storage: DraftStorage | null = defaultStorage()): boolean {
  try {
    storage?.removeItem(SET_DRAFT_KEY)
    return true
  } catch {
    return false
  }
}
