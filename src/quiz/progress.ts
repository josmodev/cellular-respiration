// Fremdriften i «Øv» som ren logikk: formatet som lagres, validering når det leses,
// overgang fra eldre versjoner, og reglene for dagsmål og rekke. Koblingen mot
// nettleseren ligger i progress.svelte.ts.
//
// Alt ligger i ETT versjonert objekt:
//
//   results     siste resultater per oppgave (nøkkel → forsøk med dato og andel riktig)
//   cards       repetisjonstilstanden per kort (se scheduler.ts)
//   days        hva som er gjort per dag (antall besvarelser, nye kort, dagsmålet den dagen)
//   settings    dagsmål, nye kort per dag og filtrene
//   milestones  når en milepæl først ble nådd
//
// Lesingen er tilgivende på innføringsnivå: én ødelagt innføring forkastes, resten
// beholdes. Et objekt fra en nyere versjon av siden røres ikke.
import { z } from 'zod'
import { PHASES, type SrsState } from './scheduler'

export const PROGRESS_STORAGE_KEY = 'metabolismekart:ov'
/** Hit kopieres lagret tekst som ikke kunne leses, før noe skrives over den. */
export const PROGRESS_BACKUP_KEY = 'metabolismekart:ov:sikkerhetskopi'
export const PROGRESS_VERSION = 1
/** Så mange forsøk huskes per oppgave. De eldste glemmes først. */
export const MAX_HISTORY = 6
/** Så mange dager huskes. Eldre dager trengs ikke til rekken. */
export const MAX_DAYS = 400

export const DEFAULT_DAILY_GOAL = 20
export const DEFAULT_NEW_PER_DAY = 10
export const DAILY_GOAL_CHOICES = [0, 10, 20, 30, 50] as const
export const NEW_PER_DAY_CHOICES = [0, 5, 10, 20] as const

/* ---------- formatet ---------- */

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const Attempt = z.strictObject({
  /** Dagen forsøket ble gjort (lokal dato, ÅÅÅÅ-MM-DD). */
  d: Day,
  /** Andel riktig, 0–1. */
  s: z.number().min(0).max(1),
})

const ItemResult = z.strictObject({
  /** Antall forsøk i alt. */
  n: z.number().int().positive(),
  /** De siste forsøkene, eldste først. */
  history: z.array(Attempt).min(1),
})

const IsoDate = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'ugyldig dato')

const CardState = z.strictObject({
  due: IsoDate,
  stability: z.number().nonnegative(),
  difficulty: z.number().nonnegative(),
  scheduledDays: z.number().nonnegative(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  learningSteps: z.number().int().nonnegative(),
  phase: z.enum(PHASES),
  lastReview: IsoDate.optional(),
})

const DayLog = z.strictObject({
  /** Antall besvarelser (oppgaver og kort) den dagen. */
  done: z.number().int().nonnegative(),
  /** Nye kort som ble introdusert den dagen. */
  newCards: z.number().int().nonnegative(),
  /** Dagsmålet som gjaldt den dagen. 0 = ikke noe mål. */
  goal: z.number().int().nonnegative(),
})

const Settings = z.strictObject({
  /** Besvarelser per dag. 0 = dagsmål og rekke er slått av. */
  dailyGoal: z.number().int().min(0).max(500),
  /** Høyst så mange nye kort per dag. */
  newPerDay: z.number().int().min(0).max(200),
  /** Pensumfilter: bare stoff til og med denne moduluken. null = alt. */
  uptoWeek: z.number().int().min(1).max(60).nullable(),
  /** Bare spørsmål som er stilt flere ganger på eksamen. */
  repeatedOnly: z.boolean(),
  /** Områdefilter (id fra content/questions/areas.yaml). null = alle. */
  area: z.string().min(1).nullable(),
  /** Dagen fremdriften sist ble eksportert. null = aldri. Til påminnelsen om sikkerhetskopi. */
  lastBackup: Day.nullable(),
})

export type Attempt = z.infer<typeof Attempt>
export type ItemResult = z.infer<typeof ItemResult>
export type DayLog = z.infer<typeof DayLog>
export type Settings = z.infer<typeof Settings>

export interface Progress {
  version: typeof PROGRESS_VERSION
  /** Algoritmen `cards` er planlagt med. */
  scheduler: string
  results: Record<string, ItemResult>
  cards: Record<string, SrsState>
  days: Record<string, DayLog>
  settings: Settings
  /** Milepæl-id → dagen den først ble nådd. */
  milestones: Record<string, string>
}

export function defaultSettings(): Settings {
  return {
    dailyGoal: DEFAULT_DAILY_GOAL,
    newPerDay: DEFAULT_NEW_PER_DAY,
    uptoWeek: null,
    repeatedOnly: false,
    area: null,
    lastBackup: null,
  }
}

export function emptyProgress(): Progress {
  return {
    version: PROGRESS_VERSION,
    scheduler: 'fsrs',
    results: {},
    cards: {},
    days: {},
    settings: defaultSettings(),
    milestones: {},
  }
}

/* ---------- dager ---------- */

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Lokal dato som ÅÅÅÅ-MM-DD. Dagen skifter ved midnatt der studenten er. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Dagen `offset` dager før (negativ) eller etter (positiv) `day`. */
export function shiftDay(day: string, offset: number): string {
  const [year, month, date] = day.split('-').map(Number)
  // Midt på dagen, så sommertid aldri flytter datoen.
  return dayKey(new Date(year, month - 1, date + offset, 12))
}

/* ---------- lesing, validering og overgang mellom versjoner ---------- */

/**
 * Overgang fra én versjon til den neste. Nøkkelen er versjonen dataene HAR, og funksjonen
 * gir dataene slik neste versjon venter dem. Versjon 1 er den første, så listen er tom,
 * men kroken er her og er testet: en ny versjon legger til én funksjon og øker
 * PROGRESS_VERSION.
 */
export type Migration = (data: Record<string, unknown>) => Record<string, unknown>
export const MIGRATIONS: Readonly<Record<number, Migration>> = {}

/**
 *   empty     ingenting lagret
 *   ok        lest uten endringer
 *   migrated  lest fra en eldre versjon
 *   repaired  lest, men noen innføringer var ugyldige og er forkastet
 *   newer     lagret av en nyere versjon av siden. Leses ikke, og skal ikke skrives over.
 *   invalid   ikke lesbart i det hele tatt
 */
export type ParseStatus = 'empty' | 'ok' | 'migrated' | 'repaired' | 'newer' | 'invalid'

export interface ParseResult {
  progress: Progress
  status: ParseStatus
  /** Antall innføringer som ble forkastet. */
  dropped: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEntries<T>(
  value: unknown,
  schema: z.ZodType<T>,
  keyOk: (key: string) => boolean,
): { entries: Record<string, T>; dropped: number } {
  const entries: Record<string, T> = {}
  if (value === undefined) return { entries, dropped: 0 }
  if (!isRecord(value)) return { entries, dropped: 1 }
  let dropped = 0
  for (const [key, raw] of Object.entries(value)) {
    const parsed = keyOk(key) ? schema.safeParse(raw) : undefined
    if (parsed?.success) entries[key] = parsed.data
    else dropped += 1
  }
  return { entries, dropped }
}

const ITEM_KEY = /^[a-z]+:[A-Za-z0-9:@._-]{1,200}$/
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Tolker lagret eller importert tekst. Kaster aldri. `migrations` og `currentVersion` kan
 * byttes ut i tester.
 */
export function parseProgress(
  stored: string | null | undefined,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  currentVersion: number = PROGRESS_VERSION,
): ParseResult {
  const empty = emptyProgress()
  if (stored === null || stored === undefined || stored.trim() === '') {
    return { progress: empty, status: 'empty', dropped: 0 }
  }
  let data: unknown
  try {
    data = JSON.parse(stored)
  } catch {
    return { progress: empty, status: 'invalid', dropped: 0 }
  }
  if (!isRecord(data) || typeof data.version !== 'number' || !Number.isInteger(data.version)) {
    return { progress: empty, status: 'invalid', dropped: 0 }
  }
  if (data.version > currentVersion) return { progress: empty, status: 'newer', dropped: 0 }

  let migrated = false
  let current: Record<string, unknown> = data
  for (let version = data.version; version < currentVersion; version += 1) {
    const step = migrations[version]
    // En versjon det ikke finnes noen overgang fra, kan ikke leses.
    if (!step) return { progress: empty, status: 'invalid', dropped: 0 }
    try {
      current = { ...step(current), version: version + 1 }
    } catch {
      return { progress: empty, status: 'invalid', dropped: 0 }
    }
    migrated = true
  }

  const results = parseEntries(current.results, ItemResult, (key) => ITEM_KEY.test(key))
  const cards = parseEntries(current.cards, CardState, (key) => ITEM_KEY.test(key))
  const days = parseEntries(current.days, DayLog, (key) => DAY_KEY.test(key))
  const milestones = parseEntries(current.milestones, Day, (key) => ITEM_KEY.test(key))
  let dropped = results.dropped + cards.dropped + days.dropped + milestones.dropped

  for (const result of Object.values(results.entries)) {
    if (result.history.length > MAX_HISTORY) result.history = result.history.slice(-MAX_HISTORY)
  }

  // Innstillingene leses felt for felt: ett ugyldig felt faller tilbake til standarden.
  const settings = defaultSettings()
  if (isRecord(current.settings)) {
    const raw = current.settings
    for (const key of Object.keys(settings) as (keyof Settings)[]) {
      if (!(key in raw)) continue
      const parsed = Settings.shape[key].safeParse(raw[key])
      if (parsed.success) Object.assign(settings, { [key]: parsed.data })
      else dropped += 1
    }
  } else if (current.settings !== undefined) {
    dropped += 1
  }

  const progress: Progress = {
    version: PROGRESS_VERSION,
    scheduler: typeof current.scheduler === 'string' ? current.scheduler : empty.scheduler,
    results: results.entries,
    cards: cards.entries as Record<string, SrsState>,
    days: trimDays(days.entries),
    settings,
    milestones: milestones.entries,
  }
  return { progress, status: dropped > 0 ? 'repaired' : migrated ? 'migrated' : 'ok', dropped }
}

function trimDays(days: Record<string, DayLog>): Record<string, DayLog> {
  const keys = Object.keys(days).sort()
  if (keys.length <= MAX_DAYS) return days
  return Object.fromEntries(keys.slice(-MAX_DAYS).map((key) => [key, days[key]]))
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify(progress)
}

/** Teksten i eksportfilen: selve fremdriften, lesbart formatert, med tidspunkt. */
export function exportProgress(progress: Progress, now: Date): string {
  return JSON.stringify({ ...progress, exportedAt: now.toISOString() }, null, 2)
}

/* ---------- registrering ---------- */

function logDay(progress: Progress, now: Date, done: number, newCards: number): Progress['days'] {
  const day = dayKey(now)
  const previous = progress.days[day] ?? { done: 0, newCards: 0, goal: 0 }
  return trimDays({
    ...progress.days,
    [day]: {
      done: previous.done + done,
      newCards: previous.newCards + newCards,
      // Målet som gjelder når det øves, er målet for dagen.
      goal: progress.settings.dailyGoal,
    },
  })
}

function withAttempt(
  progress: Progress,
  key: string,
  score: number,
  now: Date,
): Progress['results'] {
  const previous = progress.results[key]
  const attempt: Attempt = { d: dayKey(now), s: Math.min(1, Math.max(0, score)) }
  return {
    ...progress.results,
    [key]: {
      n: (previous?.n ?? 0) + 1,
      history: [...(previous?.history ?? []), attempt].slice(-MAX_HISTORY),
    },
  }
}

/** Sant når oppgaven alt er besvart den dagen `now` ligger i. */
export function answeredToday(progress: Progress, key: string, now: Date): boolean {
  const day = dayKey(now)
  return progress.results[key]?.history.some((attempt) => attempt.d === day) ?? false
}

/**
 * Ny fremdrift etter én besvarelse. `scores` er oppgavenøkkel → andel riktig (0–1). En
 * oppgave med flere deler (radene i «Hva skjer når») registrerer alle delene, men teller
 * som én besvarelse mot dagsmålet.
 *
 * Dagsmålet teller ulike oppgaver: samme oppgave teller bare første gang den besvares en
 * dag. Alle forsøkene lagres likevel, og teller i mestringen.
 */
export function recordAnswers(
  progress: Progress,
  scores: Readonly<Record<string, number>>,
  now: Date,
): Progress {
  const keys = Object.keys(scores)
  const fresh = keys.some((key) => !answeredToday(progress, key, now))
  let results = progress.results
  for (const key of keys) {
    results = withAttempt({ ...progress, results }, key, scores[key], now)
  }
  return { ...progress, results, days: logDay(progress, now, fresh ? 1 : 0, 0) }
}

/**
 * Ny fremdrift etter at et kort er vurdert. `wasNew` = kortet hadde ingen tilstand fra før.
 * Et kort som kommer tilbake samme dag, teller ikke en gang til mot dagsmålet.
 */
export function recordCard(
  progress: Progress,
  cardId: string,
  state: SrsState,
  score: number,
  now: Date,
  wasNew: boolean,
): Progress {
  const fresh = !answeredToday(progress, cardId, now)
  return {
    ...progress,
    results: withAttempt(progress, cardId, score, now),
    cards: { ...progress.cards, [cardId]: state },
    days: logDay(progress, now, fresh ? 1 : 0, wasNew ? 1 : 0),
  }
}

export function withSettings(progress: Progress, patch: Partial<Settings>): Progress {
  return { ...progress, settings: { ...progress.settings, ...patch } }
}

/** Siste resultat for en oppgave (0–1), eller undefined når den ikke er prøvd. */
export function lastScore(progress: Progress, key: string): number | undefined {
  const history = progress.results[key]?.history
  return history && history.length > 0 ? history[history.length - 1].s : undefined
}

/* ---------- sikkerhetskopi ---------- */

/** Så mange øvingsdager uten eksport før oversikten minner om sikkerhetskopi. */
export const BACKUP_REMINDER_DAYS = 7

/**
 * Antall dager det er øvd siden fremdriften sist ble eksportert (eller i alt, når den aldri
 * er eksportert). Fremdriften ligger bare i nettleseren, så den bør tas vare på.
 */
export function practiceDaysSinceBackup(progress: Progress): number {
  const last = progress.settings.lastBackup
  return Object.entries(progress.days).filter(
    ([day, log]) => log.done > 0 && (last === null || day > last),
  ).length
}

/* ---------- dagsmål og rekke ---------- */

function goalMet(log: DayLog | undefined): boolean {
  return log !== undefined && log.goal > 0 && log.done >= log.goal
}

export interface Streak {
  /** Dagsmålet nå. 0 = slått av. */
  goal: number
  /** Ulike oppgaver og kort besvart i dag. */
  today: number
  metToday: boolean
  /** Antall dager med nådd mål i rekken. Tilgitte dager telles ikke med. */
  days: number
  /** Sant når rekken lever på en tilgitt dag: mangler målet i dag også, brytes den i morgen. */
  onGrace: boolean
}

/** Høyst én glipp tilgis innenfor så mange dager. */
export const GRACE_WINDOW_DAYS = 7

/** Regelen for rekken, slik den vises i grensesnittet. Samme regel som `streakOf` følger. */
export const STREAK_RULES: readonly string[] = [
  'Rekken teller dagene der du nådde dagsmålet.',
  `Går du glipp av én dag, står rekken, så lenge du nådde målet dagen før. Den dagen telles ikke med. Høyst én glipp tilgis per ${GRACE_WINDOW_DAYS} dager.`,
  `To glipper på rad, eller en ny glipp før det er gått ${GRACE_WINDOW_DAYS} dager siden den forrige, og rekken starter på nytt.`,
  'Dagen i dag regnes ikke som en glipp før den er over.',
]

/**
 * Rekken: antall dager med nådd dagsmål, uten brudd.
 *
 * Regelen er tilgivende, men har et budsjett: ÉN dag uten nådd mål bryter ikke rekken, så
 * lenge målet ble nådd dagen før, og ingen annen glipp er tilgitt de seks dagene etter
 * (høyst én tilgitt glipp i et hvilket som helst sjudagersvindu). Uten budsjettet ville
 * annenhver dag holdt rekken i live for alltid. Den tilgitte dagen telles ikke med i
 * tallet. I dag regnes aldri som en glipp før dagen er over.
 *
 * Eksempler (✓ = mål nådd, · = ikke nådd, siste tegn er i dag):
 *   ✓ ✓ ✓        → 3
 *   ✓ ✓ ·        → 2  (dagen er ikke over)
 *   ✓ · ✓        → 2  (glippen i midten er tilgitt)
 *   ✓ · ·        → 1  (i går er tilgitt, i dag er ikke over; onGrace)
 *   ✓ · · ✓      → 1  (to på rad brøt rekken)
 *   ✓ · ✓ · ✓    → 2  (den eldste glippen er den andre på sju dager)
 */
export function streakOf(progress: Progress, now: Date): Streak {
  const goal = progress.settings.dailyGoal
  const today = dayKey(now)
  const todayLog = progress.days[today]
  const done = todayLog?.done ?? 0
  const metToday = goal > 0 && done >= goal
  const base: Streak = { goal, today: done, metToday, days: 0, onGrace: false }
  if (goal <= 0) return base

  let days = metToday ? 1 : 0
  let cursor = shiftDay(today, -1)
  // Hvor mange dager siden den sist tilgitte glippen (regnet bakover fra i dag).
  let forgivenAt: number | null = null
  let onGrace = false
  for (let back = 1; back <= MAX_DAYS; back += 1) {
    if (goalMet(progress.days[cursor])) {
      days += 1
    } else {
      // Tilgitt bare når dagen før glippen nådde målet, og budsjettet ikke er brukt.
      if (!goalMet(progress.days[shiftDay(cursor, -1)])) break
      if (forgivenAt !== null && back - forgivenAt < GRACE_WINDOW_DAYS) break
      forgivenAt = back
      if (back === 1 && !metToday) onGrace = true
    }
    cursor = shiftDay(cursor, -1)
  }
  return { ...base, days, onGrace: onGrace && days > 0 }
}
