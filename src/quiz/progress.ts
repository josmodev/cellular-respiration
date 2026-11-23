// Fremdriften i «Øv» som ren logikk: formatet som lagres, validering når det leses,
// overgang fra eldre versjoner, og reglene for dagsmål og rekke. Koblingen mot
// nettleseren ligger i progressStorage.ts og progress.svelte.ts.
//
// Alt ligger i ETT versjonert objekt (versjon 2, SPEC 5.4):
//
//   results     dagsforsøkene per oppgave (nøkkel → ett forsøk per dag med andel riktig)
//   cards       repetisjonstilstanden per oppgave, for alle oppgavetyper (se scheduler.ts)
//   stairs      per tema: første dag hvert trinn ble bestått, høyeste runde, «sett» og vist
//   sets        resultatene per eksamenssett
//   journey     reisens «Kunne det / Kunne det ikke», uten repetisjon
//   days        hva som er gjort per dag (antall besvarelser, nye kort, dagsmålet den dagen)
//   settings    dagsmål, nye kort per dag, tidsramme og filtrene
//   milestones  når en milepæl først ble nådd
//
// Trinnverdi og tilstand lagres ikke: de regnes ut av `results` og `cards` (stair.ts).
//
// Lesingen er tilgivende på innføringsnivå: én ødelagt innføring forkastes, resten
// beholdes. Et objekt fra en nyere versjon av siden røres ikke.
import { z } from 'zod'
import { dayKey, shiftDay } from './days'
import { migrateV1ToV2, type MigrationContext } from './progressMigration'
import {
  type Attempt,
  CardState,
  DAY_KEY,
  Day,
  DayLog,
  firstPerDay,
  ITEM_KEY,
  ItemResult,
  JOURNEY_KEY,
  type JourneyEntry,
  JourneyEntry as JourneyEntrySchema,
  MAX_HISTORY,
  MAX_SET_RESULTS,
  PLAIN_ID,
  type SetResult,
  SetResults,
  Settings,
  StairRecord,
} from './progressSchema'
import { type GradeDetail, gradeOf, type ReviewFamily, reviewFamilyOf } from './review'
import { createTaskScheduler, type Scheduler, type SrsState } from './scheduler'
import type { Round, StairProgress, StepNo } from './stair'

export { dayKey, shiftDay } from './days'
export { MAX_HISTORY, MAX_SET_RESULTS } from './progressSchema'
export type {
  Attempt,
  DayLog,
  ItemResult,
  JourneyEntry,
  SetResult,
  Settings,
  StairRecord,
} from './progressSchema'

export const PROGRESS_STORAGE_KEY = 'metabolismekart:ov'
/** Hit kopieres lagret tekst som ikke kunne leses, før noe skrives over den. */
export const PROGRESS_BACKUP_KEY = 'metabolismekart:ov:sikkerhetskopi'
/**
 * Hit kopieres versjon 1-teksten urørt før første skriving av versjon 2 (SPEC 5.5 punkt 1).
 * Overskrives aldri.
 */
export const PROGRESS_V1_BACKUP_KEY = 'metabolismekart:ov:v1'
/**
 * Hit kopieres det som var lagret, før en import erstatter det. Overskrives ved neste
 * import: da er det forrige innholdet allerede i en fil.
 */
export const PROGRESS_IMPORT_BACKUP_KEY = 'metabolismekart:ov:for-import'
export const PROGRESS_VERSION = 2
/** Så mange dager huskes. Eldre dager trengs ikke til rekken. */
export const MAX_DAYS = 400

export const DEFAULT_DAILY_GOAL = 20
export const DEFAULT_NEW_PER_DAY = 10
/** Tidsrammen for dagens repetisjon (SPEC 5.3). Samme tall som i stair.ts. */
export const DEFAULT_MINUTES_PER_DAY = 15
export const DAILY_GOAL_CHOICES = [0, 10, 20, 30, 50] as const
export const NEW_PER_DAY_CHOICES = [0, 5, 10, 20] as const

/* ---------- formatet ---------- */

export interface Progress {
  version: typeof PROGRESS_VERSION
  /** Algoritmen `cards` er planlagt med. */
  scheduler: string
  results: Record<string, ItemResult>
  /** Navnet er beholdt fra versjon 1, men gjelder nå alle oppgavetyper. */
  cards: Record<string, SrsState>
  /** Tema-id (`area-glycolysis`) → det som ikke kan regnes ut av resultatene. */
  stairs: Record<string, StairRecord>
  /** Sett-id → resultatene, eldste først, høyst MAX_SET_RESULTS. */
  sets: Record<string, SetResult[]>
  /** `journey:<reise>:<steg>` → siste svar. */
  journey: Record<string, JourneyEntry>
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
    minutesPerDay: DEFAULT_MINUTES_PER_DAY,
    masteryOnMap: false,
  }
}

export function emptyProgress(): Progress {
  return {
    version: PROGRESS_VERSION,
    scheduler: 'fsrs',
    results: {},
    cards: {},
    stairs: {},
    sets: {},
    journey: {},
    days: {},
    settings: defaultSettings(),
    milestones: {},
  }
}

/* ---------- lesing, validering og overgang mellom versjoner ---------- */

/**
 * Overgang fra én versjon til den neste. Nøkkelen er versjonen dataene HAR, og funksjonen
 * gir dataene slik neste versjon venter dem. En ny versjon legger til én funksjon og øker
 * PROGRESS_VERSION.
 */
export type Migration = (
  data: Record<string, unknown>,
  context: MigrationContext,
) => Record<string, unknown>
export const MIGRATIONS: Readonly<Record<number, Migration>> = { 1: migrateV1ToV2 }

/** Planleggeren for oppgavene som ikke er kort (se `createTaskScheduler`). */
const taskScheduler = createTaskScheduler()

/**
 *   empty             ingenting lagret
 *   ok                lest uten endringer
 *   migrated          lest fra en eldre versjon
 *   repaired          lest, men noen innføringer var ugyldige og er forkastet
 *   newer             lagret av en nyere versjon av siden. Leses ikke, og skal ikke skrives over.
 *   invalid           ikke lesbart i det hele tatt
 *   migration-failed  en eldre versjon, men overgangen feilet. Skal ikke skrives over.
 */
export type ParseStatus =
  'empty' | 'ok' | 'migrated' | 'repaired' | 'newer' | 'invalid' | 'migration-failed'

export interface ParseResult {
  progress: Progress
  status: ParseStatus
  /** Antall innføringer som ble forkastet. */
  dropped: number
  /** Versjonen dataene hadde, når de er ført frem fra en eldre versjon. */
  migratedFrom?: number
  /** Seksjoner som hadde feil form i sin helhet (f.eks. `results` som liste). */
  brokenSections?: readonly string[]
}

export interface ParseOptions {
  /** Tidspunktet for en eventuell overgang (spredningen av forfall). Standard: nå. */
  now?: Date
  /** Planleggeren historikken spilles gjennom. Standard: FSRS uten korttidstrinn. */
  scheduler?: Scheduler
  /**
   * `regitem`-nøkkel → radnøklene, fra innholdet (SPEC 5.5 punkt 5). `null` = innholdet
   * kunne ikke leses; da føres versjon 1 ikke over (prøves igjen ved neste lesing).
   */
  regulationItems?: ReadonlyMap<string, readonly string[]> | null
  /** Byttes ut i tester. */
  migrations?: Readonly<Record<number, Migration>>
  currentVersion?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEntries<T>(
  value: unknown,
  schema: z.ZodType<T>,
  keyOk: (key: string) => boolean,
): { entries: Record<string, T>; dropped: number; broken: boolean } {
  const entries: Record<string, T> = {}
  if (value === undefined) return { entries, dropped: 0, broken: false }
  if (!isRecord(value)) return { entries, dropped: 1, broken: true }
  let dropped = 0
  for (const [key, raw] of Object.entries(value)) {
    const parsed = keyOk(key) ? schema.safeParse(raw) : undefined
    if (parsed?.success) entries[key] = parsed.data
    else dropped += 1
  }
  return { entries, dropped, broken: false }
}

const itemKey = (key: string): boolean => ITEM_KEY.test(key)

/**
 * Tolker lagret eller importert tekst. Kaster aldri: ugyldig tekst, feil form og en
 * overgang som feiler gir alle en tom fremdrift med en status som sier hva som skjedde.
 */
export function parseProgress(
  stored: string | null | undefined,
  options: ParseOptions = {},
): ParseResult {
  const migrations = options.migrations ?? MIGRATIONS
  const currentVersion = options.currentVersion ?? PROGRESS_VERSION
  const empty = emptyProgress()
  // En fil lagret med BOM av en teksteditor er like god.
  const text = stored?.replace(/^\uFEFF/, '')
  if (text === null || text === undefined || text.trim() === '') {
    return { progress: empty, status: 'empty', dropped: 0 }
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { progress: empty, status: 'invalid', dropped: 0 }
  }
  if (!isRecord(data) || typeof data.version !== 'number' || !Number.isInteger(data.version)) {
    return { progress: empty, status: 'invalid', dropped: 0 }
  }
  if (data.version > currentVersion) return { progress: empty, status: 'newer', dropped: 0 }

  const from = data.version
  let current: Record<string, unknown> = data
  if (from < currentVersion) {
    const context: MigrationContext = {
      now: options.now ?? new Date(),
      scheduler: options.scheduler ?? taskScheduler,
      ...(options.regulationItems !== undefined
        ? { regulationItems: options.regulationItems }
        : {}),
    }
    for (let version = from; version < currentVersion; version += 1) {
      const step = migrations[version]
      // En versjon det ikke finnes noen overgang fra, kan ikke leses.
      if (!step) return { progress: empty, status: 'invalid', dropped: 0 }
      try {
        const next = step(current, context)
        if (!isRecord(next)) throw new Error('overgangen ga ikke et objekt')
        current = { ...next, version: version + 1 }
      } catch {
        return { progress: empty, status: 'migration-failed', dropped: 0 }
      }
    }
  }

  const results = parseEntries(current.results, ItemResult, itemKey)
  const cards = parseEntries(current.cards, CardState, itemKey)
  const stairs = parseEntries(current.stairs, StairRecord, (key) => PLAIN_ID.test(key))
  const sets = parseEntries(current.sets, SetResults, (key) => PLAIN_ID.test(key))
  const journey = parseEntries(current.journey, JourneyEntrySchema, (key) => JOURNEY_KEY.test(key))
  const days = parseEntries(current.days, DayLog, (key) => DAY_KEY.test(key))
  const milestones = parseEntries(current.milestones, Day, itemKey)
  let dropped =
    results.dropped +
    cards.dropped +
    stairs.dropped +
    sets.dropped +
    journey.dropped +
    days.dropped +
    milestones.dropped

  // Ett innslag per dag (dagsforsøket), eldste først, også i en fil som er laget for hånd.
  for (const result of Object.values(results.entries)) {
    result.history = firstPerDay(result.history).slice(-MAX_HISTORY)
  }
  for (const [key, list] of Object.entries(sets.entries)) {
    if (list.length > MAX_SET_RESULTS) sets.entries[key] = list.slice(-MAX_SET_RESULTS)
  }

  const sections = { results, cards, stairs, sets, journey, days, milestones }
  const brokenSections = Object.entries(sections)
    .filter(([, section]) => section.broken)
    .map(([name]) => name)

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
    brokenSections.push('settings')
  }

  const progress: Progress = {
    version: PROGRESS_VERSION,
    scheduler: typeof current.scheduler === 'string' ? current.scheduler : empty.scheduler,
    results: results.entries,
    cards: cards.entries as Record<string, SrsState>,
    stairs: stairs.entries,
    sets: sets.entries,
    journey: journey.entries,
    days: trimDays(days.entries),
    settings,
    milestones: milestones.entries,
  }
  const migrated = from < currentVersion
  return {
    progress,
    status: dropped > 0 ? 'repaired' : migrated ? 'migrated' : 'ok',
    dropped,
    ...(migrated ? { migratedFrom: from } : {}),
    ...(brokenSections.length > 0 ? { brokenSections } : {}),
  }
}

function trimDays(days: Record<string, DayLog>): Record<string, DayLog> {
  const keys = Object.keys(days).sort()
  if (keys.length <= MAX_DAYS) return days
  return Object.fromEntries(keys.slice(-MAX_DAYS).map((key) => [key, days[key]]))
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify(progress)
}

/* ---------- eksport og import ---------- */

/** Teksten i eksportfilen: selve fremdriften (med versjon), lesbart formatert, med tidspunkt. */
export function exportProgress(progress: Progress, now: Date): string {
  return JSON.stringify({ ...progress, exportedAt: now.toISOString() }, null, 2)
}

export const IMPORT_MESSAGES = {
  unreadable: 'Filen kunne ikke leses som fremdrift fra Metabolismekartet.',
  newer: 'Filen er laget av en nyere versjon av siden og kan ikke leses her.',
  failed:
    'Filen er fra en eldre versjon av siden, men kunne ikke føres over til denne. Ingenting er endret.',
  noProgress: 'Filen inneholder ingen fremdrift. Ingenting er endret.',
} as const

export type ImportCheck =
  | { ok: true; parsed: ParseResult; summary: string; mergeSummary: (name: string) => string }
  | { ok: false; message: string }

/** Siste dag det er øvd, ut fra dagsloggen og resultatene. */
export function lastPracticeDay(progress: Progress): string | null {
  let last: string | null = null
  for (const [day, log] of Object.entries(progress.days)) {
    if (log.done > 0 && (last === null || day > last)) last = day
  }
  for (const result of Object.values(progress.results)) {
    const day = result.history.at(-1)?.d
    if (day !== undefined && (last === null || day > last)) last = day
  }
  return last
}

/** «18.11.» */
function shortDate(day: string): string {
  const [, month, date] = day.split('-').map(Number)
  return `${date}.${month}.`
}

/**
 * Antall oppgaver med minst ett forsøk: repetisjonsoppgavene (kort, navn, `regitem`,
 * knutepunkt, spørsmål). Radene (`reg:`), `map:find` og oppgaver som bare er vist, telles ikke.
 */
export function taskCount(progress: Progress): number {
  return Object.entries(progress.results).filter(
    ([key, result]) => reviewFamilyOf(key) !== null && result.history.length > 0,
  ).length
}

/** Sant når fremdriften har noe i seg utover innstillingene. */
function hasProgress(progress: Progress): boolean {
  return [
    progress.results,
    progress.cards,
    progress.stairs,
    progress.sets,
    progress.journey,
    progress.days,
  ].some((section) => Object.keys(section).length > 0)
}

/** Hva filen har i seg (første setning i kvitteringene under). */
function importFacts(progress: Progress): string {
  const count = taskCount(progress)
  const last = lastPracticeDay(progress)
  const when = last ? `, sist øvd ${shortDate(last)}` : '.'
  return `Filen har ${count} oppgaver${when}`
}

/** Kvitteringen før import erstatter fremdriften (SPEC 5.6). */
export function importSummary(progress: Progress): string {
  return `${importFacts(progress)} Erstatt fremdriften på denne enheten?`
}

/**
 * Kvitteringen før import når enheten er koblet til en bruker (docs/synkronisering.md): da
 * flettes filen inn, både her og hos brukeren på tjeneren, i stedet for å erstatte.
 */
export function importMergeSummary(progress: Progress, name: string): string {
  return `${importFacts(progress)} Enheten er koblet til «${name}», så filen flettes inn i fremdriften her og hos brukeren på tjeneren. Ingenting erstattes eller slettes, og det som er øvd på andre enheter, står. Flette inn filen?`
}

/**
 * Leser en eksportfil uten å ta den i bruk. En fil fra versjon 1 føres frem som ved
 * lesing fra nettleseren. En fil fra en nyere eller ukjent versjon avvises, og det gjør
 * også en fil der en hel seksjon har feil form, eller som ikke har noen fremdrift i seg
 * (f.eks. annen JSON med `"version": 1`): den ville erstattet alt med ingenting.
 */
export function checkImport(text: string, options: ParseOptions = {}): ImportCheck {
  const parsed = parseProgress(text, options)
  switch (parsed.status) {
    case 'empty':
    case 'invalid':
      return { ok: false, message: IMPORT_MESSAGES.unreadable }
    case 'newer':
      return { ok: false, message: IMPORT_MESSAGES.newer }
    case 'migration-failed':
      return { ok: false, message: IMPORT_MESSAGES.failed }
    default:
      if ((parsed.brokenSections ?? []).length > 0) {
        return { ok: false, message: IMPORT_MESSAGES.unreadable }
      }
      if (!hasProgress(parsed.progress)) return { ok: false, message: IMPORT_MESSAGES.noProgress }
      return {
        ok: true,
        parsed,
        summary: importSummary(parsed.progress),
        mergeSummary: (name) => importMergeSummary(parsed.progress, name),
      }
  }
}

/* ---------- registrering ---------- */

function logDay(progress: Progress, now: Date, done: number, newCards: number): Progress['days'] {
  const day = dayKey(now)
  const previous = progress.days[day] ?? { done: 0, newCards: 0, goal: 0 }
  return trimDays({
    ...progress.days,
    [day]: {
      ...previous,
      done: previous.done + done,
      newCards: previous.newCards + newCards,
      // Målet som gjelder når det øves, er målet for dagen.
      goal: progress.settings.dailyGoal,
    },
  })
}

/**
 * Resultatet etter ett forsøk. Fra versjon 2 lagres bare dagsforsøket (det første den
 * dagen) i historikken. Gjentakelser samme dag telles i `n`, men er læring, ikke måling.
 */
function withAttempt(
  previous: ItemResult | undefined,
  score: number,
  now: Date,
  fullName = false,
): ItemResult {
  const day = dayKey(now)
  const history = previous?.history ?? []
  const fresh = !history.some((attempt) => attempt.d === day)
  const attempt: Attempt = { d: day, s: Math.min(1, Math.max(0, score)) }
  const full = previous?.full ?? (fullName ? day : undefined)
  return {
    ...previous,
    n: (previous?.n ?? 0) + 1,
    history: fresh ? [...history, attempt].slice(-MAX_HISTORY) : history,
    ...(full ? { full } : {}),
  }
}

/** Sant når oppgaven alt er besvart den dagen `now` ligger i. */
export function answeredToday(progress: Progress, key: string, now: Date): boolean {
  const day = dayKey(now)
  return progress.results[key]?.history.some((attempt) => attempt.d === day) ?? false
}

/** Det et svar kan si utover andelen riktig. */
export interface AnswerDetail extends GradeDetail {
  /** `map:name`: hele navnet ble skrevet. Første dag lagres i `full`. */
  fullName?: boolean
}

/**
 * Svar som ikke står i lagringen, holdt i minnet til dagens Øv-side forsvinner (Ø7):
 * oppgavenøkkel → siste forsøk. Lagringen har bare dagsforsøket (det første den dagen), og
 * `map:find` lagres ikke, men dagens side viser «sist» og teller dagsmålet som før.
 */
export type SameDayAttempts = Readonly<Record<string, Attempt>>

/** Husker siste forsøk for hver nøkkel i `scores`. Forsøk fra andre dager glemmes. */
export function rememberSameDay(
  memory: SameDayAttempts,
  scores: Readonly<Record<string, number>>,
  now: Date,
): Record<string, Attempt> {
  const day = dayKey(now)
  const out: Record<string, Attempt> = {}
  for (const [key, attempt] of Object.entries(memory)) if (attempt.d === day) out[key] = attempt
  for (const [key, score] of Object.entries(scores)) {
    out[key] = { d: day, s: Math.min(1, Math.max(0, score)) }
  }
  return out
}

/**
 * Fremdriften slik dagens Øv-side viser den: der siste lagrede dagsforsøk er fra samme dag
 * som et forsøk i minnet, står det siste forsøket. Lagres aldri.
 */
export function withSameDay(progress: Progress, memory: SameDayAttempts): Progress {
  let results: Record<string, ItemResult> | null = null
  for (const [key, attempt] of Object.entries(memory)) {
    const result = Object.hasOwn(progress.results, key) ? progress.results[key] : undefined
    const last = result?.history.at(-1)
    if (!result || !last || last.d !== attempt.d || last.s === attempt.s) continue
    results ??= { ...progress.results }
    results[key] = { ...result, history: [...result.history.slice(0, -1), attempt] }
  }
  return results ? { ...progress, results } : progress
}

/** `map:find` lagres ikke fra versjon 2 (SPEC 5.2). */
function stored(key: string): boolean {
  return !key.startsWith('map:find:')
}

/**
 * Ny fremdrift etter én besvarelse. `scores` er oppgavenøkkel → andel riktig (0–1). En
 * oppgave med flere deler (radene i «Hva skjer når») registrerer alle delene, men teller
 * som én besvarelse mot dagsmålet.
 *
 * Dagsmålet teller ulike oppgaver: samme oppgave teller bare første gang den besvares en
 * dag. Gjentakelsen går til planleggeren: repetisjonsoppgaver (`map:name`, `regitem`, `q`,
 * `hub`) får ny tilstand i `cards` ved hvert svar (SPEC 5.2 og 5.3). Kort planlegges med
 * `recordCard`.
 */
export function recordAnswers(
  progress: Progress,
  scores: Readonly<Record<string, number>>,
  now: Date,
  details: Readonly<Record<string, AnswerDetail>> = {},
  sameDay: SameDayAttempts = {},
): Progress {
  const keys = Object.keys(scores)
  const day = dayKey(now)
  const fresh = keys.some((key) => !answeredToday(progress, key, now) && sameDay[key]?.d !== day)
  const results = { ...progress.results }
  const cards = { ...progress.cards }
  for (const key of keys.filter(stored)) {
    const detail = details[key] ?? {}
    results[key] = withAttempt(results[key], scores[key], now, detail.fullName)
    const family = reviewFamilyOf(key)
    if (family && family !== 'card') {
      cards[key] = taskScheduler.grade(cards[key], gradeOf(family, scores[key], detail), now)
    }
  }
  return { ...progress, results, cards, days: logDay(progress, now, fresh ? 1 : 0, 0) }
}

/**
 * Vurderingen av en oppgave som alt er lagret i dag, gjøres om (trinn 3 runde B): svaret ble
 * lagret ved «Svar» uten begrunnelsen (`hard`), og «Hadde den» gjør det til `good`. Tilstanden
 * regnes fra den som gjaldt før svaret (`before`), på samme tidspunkt (`at`), så det blir ett
 * forsøk, ikke to. Resultathistorikken røres ikke (andelen riktige rader er den samme).
 */
export function regradeTask(
  progress: Progress,
  key: string,
  before: SrsState | undefined,
  family: ReviewFamily,
  score: number,
  detail: GradeDetail,
  at: Date,
): Progress {
  if (family === 'card') return progress
  const cards = {
    ...progress.cards,
    [key]: taskScheduler.grade(before, gradeOf(family, score, detail), at),
  }
  return { ...progress, cards }
}

/** Nøkkelen et øvingssvar (runde A og B i trinn 2) huskes under i dagens minne. */
export function practiceMemoryKey(key: string): string {
  return `practice:${key}`
}

/**
 * Øving med støtte (trinn 2 runde A og B, SPEC 2.3): ingenting lagres som resultat og
 * ingenting planlegges. Bare dagstelleren øker, én gang per oppgave og dag (dagens minne
 * husker hva som er øvd, se `practiceMemoryKey`).
 */
export function recordPractice(
  progress: Progress,
  keys: readonly string[],
  now: Date,
  sameDay: SameDayAttempts = {},
): Progress {
  const day = dayKey(now)
  const fresh = keys.some((key) => sameDay[practiceMemoryKey(key)]?.d !== day)
  if (!fresh) return progress
  return { ...progress, days: logDay(progress, now, 1, 0) }
}

/**
 * En feil i et høyere trinn henter frem oppgaver lavere i trappen (SPEC 2.7): de settes
 * forfalt nå, men bare når de er møtt før (har repetisjonstilstand). Gir nøklene som ble
 * hentet frem; resten er ikke møtt og kan bare anbefales.
 */
export function pullForward(
  progress: Progress,
  keys: readonly string[],
  now: Date,
): { progress: Progress; pulled: string[] } {
  const cards = { ...progress.cards }
  const pulled: string[] = []
  for (const key of keys) {
    const state = Object.hasOwn(cards, key) ? cards[key] : undefined
    if (!state) continue
    pulled.push(key)
    if (new Date(state.due).getTime() <= now.getTime()) continue
    cards[key] = { ...state, due: now.toISOString() }
  }
  return pulled.length > 0 ? { progress: { ...progress, cards }, pulled } : { progress, pulled }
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
    results: { ...progress.results, [cardId]: withAttempt(progress.results[cardId], score, now) },
    cards: { ...progress.cards, [cardId]: state },
    days: logDay(progress, now, fresh ? 1 : 0, wasNew ? 1 : 0),
  }
}

/**
 * Stikkordene til et spørsmål er vist utenom et forsøk (forhåndstest, løst eksempel).
 * Lagres som siste dag i `shown` (se `StairResult` i stair.ts).
 */
export function recordShown(progress: Progress, key: string, now: Date): Progress {
  const previous = progress.results[key]
  return {
    ...progress,
    results: {
      ...progress.results,
      [key]: { ...(previous ?? { n: 0, history: [] }), shown: dayKey(now) },
    },
  }
}

/** Anslåtte minutter øvd lagt til dagen (SPEC 5.4, `days.min`). */
export function addMinutes(progress: Progress, minutes: number, now: Date): Progress {
  const day = dayKey(now)
  const previous = progress.days[day] ?? { done: 0, newCards: 0, goal: progress.settings.dailyGoal }
  return {
    ...progress,
    days: trimDays({
      ...progress.days,
      [day]: { ...previous, min: (previous.min ?? 0) + Math.max(0, minutes) },
    }),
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

/* ---------- trapp, sett og reise ---------- */

const ROUND_ORDER: readonly Round[] = ['A', 'B', 'C']

/** Trappen i ett tema. Bare egne nøkler, så `constructor` o.l. er vanlige id-er. */
function stairOf(progress: Progress, areaId: string): StairRecord | undefined {
  return Object.hasOwn(progress.stairs, areaId) ? progress.stairs[areaId] : undefined
}

function withStair(
  progress: Progress,
  areaId: string,
  change: (stair: StairRecord) => StairRecord,
): Progress {
  const previous = stairOf(progress, areaId) ?? { passed: {} }
  return { ...progress, stairs: { ...progress.stairs, [areaId]: change(previous) } }
}

/** Et trinn er bestått. Bare den første dagen lagres; senere beståtte dager endrer den ikke. */
export function markStepPassed(
  progress: Progress,
  areaId: string,
  step: StepNo,
  now: Date,
): Progress {
  if (stairOf(progress, areaId)?.passed[step] !== undefined) return progress
  return withStair(progress, areaId, (stair) => ({
    ...stair,
    passed: { ...stair.passed, [step]: dayKey(now) },
  }))
}

/** Høyeste runde nådd i trinn 2 eller 3. En lavere runde endrer ingenting. */
export function markRoundReached(
  progress: Progress,
  areaId: string,
  step: 2 | 3,
  round: Round,
): Progress {
  const previous = stairOf(progress, areaId)?.round?.[step]
  if (previous && ROUND_ORDER.indexOf(previous) >= ROUND_ORDER.indexOf(round)) return progress
  return withStair(progress, areaId, (stair) => ({
    ...stair,
    round: { ...stair.round, [step]: round },
  }))
}

/** «Se veien først» er gjort, eller forhåndstesten er tatt eller hoppet over. */
export function markStairDay(
  progress: Progress,
  areaId: string,
  field: 'seen' | 'pretest',
  now: Date,
): Progress {
  return withStair(progress, areaId, (stair) => ({ ...stair, [field]: dayKey(now) }))
}

/** Løst eksempel vist i trinn 3 eller 4. */
export function markExampleShown(
  progress: Progress,
  areaId: string,
  step: 3 | 4,
  now: Date,
): Progress {
  return withStair(progress, areaId, (stair) => ({
    ...stair,
    example: { ...stair.example, [step]: dayKey(now) },
  }))
}

/** Et eksamenssett er levert. De eldste resultatene glemmes etter MAX_SET_RESULTS. */
export function recordSet(
  progress: Progress,
  setId: string,
  result: Omit<SetResult, 'd'>,
  now: Date,
): Progress {
  const entry: SetResult = { d: dayKey(now), ...result }
  const list = [...(progress.sets[setId] ?? []), entry].slice(-MAX_SET_RESULTS)
  return { ...progress, sets: { ...progress.sets, [setId]: list } }
}

/** Svar på et reisesteg (`journey:<reise>:<steg>`). Uten repetisjon. */
export function recordJourney(progress: Progress, key: string, ok: boolean, now: Date): Progress {
  return { ...progress, journey: { ...progress.journey, [key]: { d: dayKey(now), ok } } }
}

/** Det trappen i ett tema regner på (stair.ts), hentet ut av lagringen. */
export function stairProgressOf(progress: Progress, areaId: string): StairProgress {
  const passed: Partial<Record<StepNo, string>> = {}
  const stored = stairOf(progress, areaId)?.passed ?? {}
  for (const step of [1, 2, 3, 4] as const) {
    const day = stored[step]
    if (day !== undefined) passed[step] = day
  }
  return { results: progress.results, states: progress.cards, passed }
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
