// Overgangen fra versjon 1 til versjon 2 av fremdriften (SPEC 5.5). Ren funksjon på rå
// JSON: den kaster ikke på ugyldige innføringer, men lar dem stå, så lesingen etterpå
// forkaster dem og teller dem som vanlig.
//
//   1. Kopi først: råteksten legges i `metabolismekart:ov:v1` før første skriving av
//      versjon 2. Det gjør lagringen (progressStorage.ts), ikke denne funksjonen.
//   2. `cards` beholdes uendret.
//   3. `results.history` slås sammen til ett innslag per dag (første forsøk den dagen).
//   4. `q:`, `hub:` og `map:name:` med historikk, men uten tilstand, får tilstand ved at
//      historikken spilles gjennom planleggeren, kl. 12.00 lokal tid hver dag.
//   5. `regitem:` bygges av radene (`reg:`): forsøk i på oppgaven = radenes forsøk i, over
//      den korteste felles halen. Krever koblingen oppgave → rader fra innholdet.
//   6. Ingen forfallsbølge: det som etter avspillingen har forfalt, spres over sju dager i
//      fast rekkefølge (sortert på nøkkel), fra og med migreringsdagen.
//   7. `settings.area`, `settings.repeatedOnly` og `milestones` beholdes.
//   8. `map:find`-resultater blir liggende ulest.
//
// Funksjonen er deterministisk for samme inndata og samme `now`.
import { noonOf, startOfDay } from './days'
import { Attempt, CardState, firstPerDay, ItemResult, MAX_HISTORY } from './progressSchema'
import { gradeOf, reviewFamilyOf } from './review'
import type { Scheduler, SrsState } from './scheduler'

/** Over så mange dager spres det som har forfalt ved migreringen. */
export const MIGRATION_SPREAD_DAYS = 7

export interface MigrationContext {
  /** Migreringstidspunktet. */
  now: Date
  scheduler: Scheduler
  /**
   * `regitem:<regulator>:<tema>` → radnøklene (`reg:<regulator>:<reaksjon>`), fra innholdet.
   * Uten den (undefined) bygges ingen `regitem`-historikk. `null` betyr at innholdet ikke
   * kunne leses: da feiler overgangen, så den kan prøves igjen ved neste lesing i stedet for
   * å lagres for godt uten `regitem`.
   */
  regulationItems?: ReadonlyMap<string, readonly string[]> | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Versjon 1 kunne godta `n` mindre enn antall forsøk (bare i en håndredigert fil). Versjon 2
 * krever `n >= history.length`, så `n` løftes i stedet for at resultatet forkastes.
 */
function liftCount(raw: unknown): unknown {
  if (!isRecord(raw) || !Array.isArray(raw.history) || typeof raw.n !== 'number') return raw
  return raw.n < raw.history.length ? { ...raw, n: raw.history.length } : raw
}

/** Familiene som får tilstand ved avspilling (punkt 4 og 5). Kortene har den alt. */
function replayable(key: string): boolean {
  const family = reviewFamilyOf(key)
  return family !== null && family !== 'card'
}

/**
 * Historikken for en `regitem` ut fra radene (punkt 5). Radene i versjon 1 ble besvart
 * samtidig, så forsøk i på hver rad hører til samme besvarelse. Har radene ulikt antall
 * forsøk (pensumfilteret kan ha skjult noen), brukes den korteste felles halen. Andelen
 * riktig er snittet av radene; dagen er den seneste av radenes dager for forsøket.
 */
export function regitemFromRows(rows: readonly ItemResult[]): ItemResult | null {
  const answered = rows.filter((row) => row.history.length > 0)
  if (answered.length === 0) return null
  const tail = Math.min(...answered.map((row) => row.history.length))
  const attempts: Attempt[] = []
  for (let i = 0; i < tail; i += 1) {
    const at = answered.map((row) => row.history[row.history.length - tail + i])
    const s = at.reduce((sum, attempt) => sum + attempt.s, 0) / at.length
    const d = at.map((attempt) => attempt.d).sort()[at.length - 1]
    attempts.push({ d, s: Math.min(1, Math.max(0, s)) })
  }
  return {
    n: Math.max(tail, Math.min(...answered.map((row) => row.n))),
    history: firstPerDay(attempts).slice(-MAX_HISTORY),
  }
}

/** Spiller dagsforsøkene gjennom planleggeren med fast klokke (punkt 4). */
export function replay(
  key: string,
  history: readonly Attempt[],
  scheduler: Scheduler,
): SrsState | undefined {
  const family = reviewFamilyOf(key)
  if (!family) return undefined
  let state: SrsState | undefined
  for (const attempt of history) {
    state = scheduler.grade(state, gradeOf(family, attempt.s), noonOf(attempt.d))
  }
  return state
}

/**
 * Sprer det som har forfalt over `MIGRATION_SPREAD_DAYS` dager (punkt 6): nøkkel nummer k
 * av n (sortert) får forfall ved midnatt dag ⌊k·7/n⌋ etter migreringsdagen. Dag 0 er
 * migreringsdagen selv, så den første delen er forfalt med en gang.
 */
export function spreadDue(
  states: Readonly<Record<string, SrsState>>,
  now: Date,
): Record<string, SrsState> {
  const due = Object.keys(states)
    .filter((key) => new Date(states[key].due).getTime() <= now.getTime())
    .sort()
  const out: Record<string, SrsState> = { ...states }
  due.forEach((key, index) => {
    const offset = Math.floor((index * MIGRATION_SPREAD_DAYS) / due.length)
    out[key] = { ...states[key], due: startOfDay(now, offset).toISOString() }
  })
  return out
}

/** Versjon 1 → versjon 2. Felter som ikke finnes i versjon 2, får standard ved lesingen. */
export function migrateV1ToV2(
  data: Record<string, unknown>,
  context: MigrationContext,
): Record<string, unknown> {
  if (context.regulationItems === null) throw new Error('innholdet kunne ikke leses')
  const rawResults = isRecord(data.results) ? data.results : {}
  const rawCards = isRecord(data.cards) ? data.cards : {}
  /** En gyldig tilstand fra før. En ødelagt en hindrer ikke avspillingen. */
  const hasState = (key: string): boolean =>
    Object.hasOwn(rawCards, key) && CardState.safeParse(rawCards[key]).success

  // Punkt 3. Ugyldige innføringer står urørt og forkastes ved lesingen. Uten prototype, så
  // en nøkkel `__proto__` fra en fil blir en vanlig (ugyldig) nøkkel.
  const original = new Map<string, ItemResult>()
  const results = Object.create(null) as Record<string, unknown>
  for (const [key, raw] of Object.entries(rawResults)) {
    const parsed = ItemResult.safeParse(liftCount(raw))
    if (!parsed.success) {
      results[key] = raw
      continue
    }
    original.set(key, parsed.data)
    results[key] = {
      ...parsed.data,
      history: firstPerDay(parsed.data.history).slice(-MAX_HISTORY),
    }
  }

  // Punkt 5.
  if (context.regulationItems) {
    for (const [itemKey, rowKeys] of [...context.regulationItems].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (Object.hasOwn(results, itemKey)) continue
      const rows = rowKeys.map((rowKey) => original.get(rowKey)).filter((row) => row !== undefined)
      const built = regitemFromRows(rows)
      if (built) results[itemKey] = built
    }
  }

  // Punkt 4: bare nøkler som ikke har tilstand fra før. Punkt 2: `cards` røres ikke.
  const replayed: Record<string, SrsState> = {}
  for (const key of Object.keys(results).sort()) {
    if (!replayable(key) || hasState(key)) continue
    const parsed = ItemResult.safeParse(results[key])
    if (!parsed.success || parsed.data.history.length === 0) continue
    const state = replay(key, parsed.data.history, context.scheduler)
    if (state) replayed[key] = state
  }

  // Punkt 6. Kortene beholder forfallet sitt.
  const cards = { ...rawCards, ...spreadDue(replayed, context.now) }

  return {
    ...data,
    // En seksjon med feil form står urørt, så lesingen forkaster og teller den.
    results:
      data.results === undefined || isRecord(data.results)
        ? Object.fromEntries(Object.entries(results))
        : data.results,
    cards: data.cards === undefined || isRecord(data.cards) ? cards : data.cards,
    stairs: {},
    sets: {},
    journey: {},
  }
}
