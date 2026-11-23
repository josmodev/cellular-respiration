// Fletting av to utgaver av fremdriften (synkronisering mellom enheter, docs/synkronisering.md).
//
// `mergeProgress(local, remote)` gir fremdriften som har med seg alt begge sider har
// registrert. Den er en ren funksjon, kommutativ og idempotent på det som synkes (alt
// utenom `settings`): rekkefølgen og hvor mange ganger det flettes, endrer ikke svaret. Ingen
// av sidene skal kunne miste registrert øving.
//
// Regelen felt for felt:
//
//   results[nøkkel]   (dagsforsøkene per oppgave)
//     history   union per dag. Har begge sider et forsøk samme dag med ulik andel riktig (det
//               ene er da ikke dagens første forsøk, men det kan ikke avgjøres hvilket), står
//               det laveste: det er forsiktig, og det gir samme svar uansett rekkefølge. De
//               MAX_HISTORY siste dagene beholdes, som ellers.
//     n         det største av de to, og minst antall dager i historikken. Øvde begge
//               enhetene uten nett hver for seg, blir `n` for lav (det er ikke en sum); `n`
//               brukes bare som teller, ikke til planleggingen.
//     full      den tidligste dagen (første dag hele navnet ble skrevet).
//     shown     den seneste dagen (siste gang stikkordene ble vist).
//
//   cards[nøkkel]     (repetisjonstilstanden, FSRS)
//     Den nyeste vurderingen vinner: senest `lastReview`. Likt (eller ingen): flest `reps`,
//     så flest `lapses`, så tidligst `due` (en oppgave som er hentet frem, `pullForward`,
//     kommer tidligere), og til slutt teksten, så valget alltid er det samme. Tilstanden er
//     regnet ut av hele historien, så to tilstander kan ikke slås sammen felt for felt.
//     KAN GI FEIL: ble samme kort vurdert på begge enheter uten nett, gjelder bare den siste
//     vurderingen for planen (forsøket fra den andre står likevel i `results`). En klokke som
//     går feil på én enhet, kan få en eldre vurdering til å vinne.
//
//   stairs[tema]
//     passed[trinn]   den tidligste dagen (bestått står)
//     round[trinn]    den høyeste runden
//     seen, pretest, example[trinn]   den seneste dagen
//
//   sets[sett]        union av resultatene, sortert etter dag, de MAX_SET_RESULTS siste. Et
//                     resultat har ingen id eller klokkeslett, bare dag, poeng, maks og minutter,
//                     så to like resultater regnes som ett. KAN GI FEIL: to helt like resultater
//                     samme dag (på én eller to enheter) blir ett etter første fletting.
//                     Hvilke som beholdes, avgjøres av dag og så tekst. Rekkefølgen innen en
//                     dag (den siste er «siste resultat» på Øv-siden): har én side alle
//                     resultatene den dagen, står dens rekkefølge, og har begge det, må de
//                     være enige. Ellers (begge sider har resultater den andre mangler, eller
//                     dagen er kuttet av grensen) kan det ikke avgjøres hva som kom sist, og
//                     de sorteres etter tekst. Listen normaliseres også når den bare finnes
//                     på én side, så fletting med seg selv ikke endrer noe.
//                     KAN GI FEIL: denne regelen er kommutativ, idempotent og absorberende
//                     (å flette inn det som alt er med, endrer ingenting), men ikke alltid
//                     assosiativ: har tre enheter flere resultater samme dag i ulik
//                     rekkefølge, kan rekkefølgen den dagen avhenge av hvem som fletter
//                     først. Tjeneren samler alt, så alle enheter ender likevel likt.
//
//   journey[steg]     det seneste svaret vinner. Samme dag med ulikt svar: «Kunne det ikke»
//                     (forsiktig). KAN GI FEIL: samme dag vet vi ikke hvilket svar som kom sist.
//
//   days[dag]         det største per felt (`done`, `newCards`, `goal`, `min`). Taper aldri
//                     fremgang fra noen av sidene, men øvde begge uten nett samme dag, blir
//                     tallet det største, ikke summen (dagsmålet og rekken kan da se lavere ut).
//                     De MAX_DAYS siste dagene beholdes.
//
//   milestones[id]    den tidligste dagen.
//
//   scheduler         lik på begge sider («fsrs»); er de ulike, den første alfabetisk.
//   settings          følger enheten: `local` sine står, `remote` sine brukes aldri.
//
// Klokke foran: før flettingen klippes tidspunkter og dager som ligger mer enn ett døgn frem
// i tid (etter `now`), til `now` (`clampFuture`). En enhet med klokken stilt år frem kan da ikke
// la en vurdering vinne over alle ekte, eller fortrenge ekte dager fra historikken. Det
// klippede er det som lagres, så senere ekte vurderinger vinner.
import { dayKey, MAX_DAYS, PROGRESS_VERSION, type Progress } from './progress'
import {
  type Attempt,
  type DayLog,
  firstPerDay,
  type ItemResult,
  type JourneyEntry,
  MAX_HISTORY,
  MAX_SET_RESULTS,
  type SetResult,
  type StairRecord,
} from './progressSchema'
import type { SrsState } from './scheduler'

/** Det som synkes: fremdriften uten innstillingene (de hører til enheten). */
export type SyncData = Omit<Progress, 'settings'>

export function toSyncData(progress: Progress): SyncData {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { settings, ...data } = progress
  return data
}

/** JSON med nøklene sortert, så to like objekter alltid gir samme tekst. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Kort fingeravtrykk av en tekst (cyrb53, ikke kryptografisk). */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
  return `${hex(h2)}${hex(h1)}:${text.length}`
}

/** Fingeravtrykket av det som synkes, til å se om noe er endret siden sist. */
export function syncHash(progress: Progress): string {
  return hashText(canonicalJson(toSyncData(progress)))
}

/** Sant når fremdriften har noe registrert i seg (innstillingene telles ikke). */
export function hasSyncData(progress: Progress): boolean {
  return [
    progress.results,
    progress.cards,
    progress.stairs,
    progress.sets,
    progress.journey,
    progress.days,
    progress.milestones,
  ].some((section) => Object.keys(section).length > 0)
}

/* ---------- små hjelpere ---------- */

const earliest = (a: string | undefined, b: string | undefined): string | undefined =>
  a === undefined ? b : b === undefined ? a : a <= b ? a : b
const latest = (a: string | undefined, b: string | undefined): string | undefined =>
  a === undefined ? b : b === undefined ? a : a >= b ? a : b

/** Fletter to tabeller nøkkel for nøkkel. Bare egne nøkler (ikke `constructor` o.l.). */
function mergeRecord<T>(
  a: Readonly<Record<string, T>>,
  b: Readonly<Record<string, T>>,
  merge: (x: T, y: T) => T,
  /** Normaliserer en verdi som bare finnes på én side (så fletting med seg selv er lik). */
  single: (x: T) => T = (x) => x,
): Record<string, T> {
  const out: Record<string, T> = {}
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()
  for (const key of keys) {
    const x = Object.hasOwn(a, key) ? a[key] : undefined
    const y = Object.hasOwn(b, key) ? b[key] : undefined
    out[key] = x !== undefined && y !== undefined ? merge(x, y) : single((x ?? y) as T)
  }
  return out
}

/* ---------- reglene ---------- */

function mergeHistory(a: readonly Attempt[], b: readonly Attempt[]): Attempt[] {
  const byDay = new Map<string, Attempt>()
  for (const attempt of [...firstPerDay(a), ...firstPerDay(b)]) {
    const other = byDay.get(attempt.d)
    if (!other || attempt.s < other.s) byDay.set(attempt.d, { d: attempt.d, s: attempt.s })
  }
  return [...byDay.values()].sort((x, y) => x.d.localeCompare(y.d)).slice(-MAX_HISTORY)
}

export function mergeResult(a: ItemResult, b: ItemResult): ItemResult {
  const history = mergeHistory(a.history, b.history)
  const full = earliest(a.full, b.full)
  const shown = latest(a.shown, b.shown)
  return {
    n: Math.max(a.n, b.n, history.length),
    history,
    ...(full !== undefined ? { full } : {}),
    ...(shown !== undefined ? { shown } : {}),
  }
}

const time = (iso: string | undefined): number => {
  if (iso === undefined) return Number.NEGATIVE_INFINITY
  const t = Date.parse(iso)
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t
}

/** Den nyeste vurderingen av et kort (se regelen øverst). */
export function mergeCard(a: SrsState, b: SrsState): SrsState {
  const order = [
    time(a.lastReview) - time(b.lastReview),
    a.reps - b.reps,
    a.lapses - b.lapses,
    // Tidligst forfall vinner: motsatt fortegn.
    time(b.due) - time(a.due),
  ]
  for (const diff of order) {
    if (Number.isNaN(diff) || diff === 0) continue
    return diff > 0 ? a : b
  }
  return canonicalJson(a) <= canonicalJson(b) ? a : b
}

const ROUNDS = ['A', 'B', 'C'] as const
type RoundLetter = (typeof ROUNDS)[number]
const higherRound = (a: RoundLetter | undefined, b: RoundLetter | undefined) =>
  a === undefined ? b : b === undefined ? a : ROUNDS.indexOf(a) >= ROUNDS.indexOf(b) ? a : b

/** Fjerner felt som er udefinerte, så det flettede objektet har samme form som det lagrede. */
function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T
}

export function mergeStair(a: StairRecord, b: StairRecord): StairRecord {
  const passed = defined({
    '1': earliest(a.passed['1'], b.passed['1']),
    '2': earliest(a.passed['2'], b.passed['2']),
    '3': earliest(a.passed['3'], b.passed['3']),
    '4': earliest(a.passed['4'], b.passed['4']),
  })
  const out: StairRecord = { passed }
  if (a.round || b.round) {
    out.round = defined({
      '2': higherRound(a.round?.['2'], b.round?.['2']),
      '3': higherRound(a.round?.['3'], b.round?.['3']),
    })
  }
  const seen = latest(a.seen, b.seen)
  if (seen !== undefined) out.seen = seen
  const pretest = latest(a.pretest, b.pretest)
  if (pretest !== undefined) out.pretest = pretest
  if (a.example || b.example) {
    out.example = defined({
      '3': latest(a.example?.['3'], b.example?.['3']),
      '4': latest(a.example?.['4'], b.example?.['4']),
    })
  }
  return out
}

/** Fletter resultatene for ett eksamenssett (se regelen øverst). */
export function mergeSetResults(a: readonly SetResult[], b: readonly SetResult[]): SetResult[] {
  interface DayGroup {
    items: Map<string, SetResult>
    sides: [string[], string[]]
  }
  const days = new Map<string, DayGroup>()
  const add = (list: readonly SetResult[], side: 0 | 1) => {
    for (const result of list) {
      const key = canonicalJson(result)
      let group = days.get(result.d)
      if (!group) {
        group = { items: new Map(), sides: [[], []] }
        days.set(result.d, group)
      }
      group.items.set(key, result)
      // Like resultater på samme side: den siste plassen gjelder.
      const order = group.sides[side]
      const at = order.indexOf(key)
      if (at >= 0) order.splice(at, 1)
      order.push(key)
    }
  }
  add(a, 0)
  add(b, 1)
  // Hvilke som beholdes, avgjøres av en fast orden (dag, så tekst), ikke av rekkefølgen på
  // sidene, så det blir det samme uansett hvordan det flettes.
  const kept = new Set(
    [...days.entries()]
      .flatMap(([day, group]) => [...group.items.keys()].map((key) => [day, key] as const))
      .sort(([da, ka], [db, kb]) =>
        da !== db ? (da < db ? -1 : 1) : ka < kb ? -1 : ka > kb ? 1 : 0,
      )
      .slice(-MAX_SET_RESULTS)
      .map(([, key]) => key),
  )
  const out: SetResult[] = []
  for (const day of [...days.keys()].sort()) {
    const group = days.get(day) as DayGroup
    const keys = [...group.items.keys()].filter((key) => kept.has(key))
    if (keys.length === 0) continue
    let order = keys.sort()
    if (keys.length === group.items.size) {
      // Sider som har alle dagens resultater. Er de enige, står deres rekkefølge.
      const whole = group.sides.filter((side) => side.length === group.items.size)
      const first = whole[0]
      if (first && whole.every((side) => side.join('\n') === first.join('\n'))) order = first
    }
    for (const key of order) out.push(group.items.get(key) as SetResult)
  }
  return out
}

export function mergeJourney(a: JourneyEntry, b: JourneyEntry): JourneyEntry {
  if (a.d !== b.d) return a.d > b.d ? a : b
  return a.ok && b.ok ? a : { d: a.d, ok: false }
}

export function mergeDay(a: DayLog, b: DayLog): DayLog {
  const min = a.min === undefined ? b.min : b.min === undefined ? a.min : Math.max(a.min, b.min)
  return {
    done: Math.max(a.done, b.done),
    newCards: Math.max(a.newCards, b.newCards),
    goal: Math.max(a.goal, b.goal),
    ...(min !== undefined ? { min } : {}),
  }
}

function lastDays(days: Record<string, DayLog>): Record<string, DayLog> {
  const keys = Object.keys(days).sort()
  if (keys.length <= MAX_DAYS) return days
  return Object.fromEntries(keys.slice(-MAX_DAYS).map((key) => [key, days[key]]))
}

/* ---------- klokke foran ---------- */

/** Hvor langt frem i tid et tidspunkt kan ligge før det regnes som feil klokke. */
export const FUTURE_SLACK_MS = 24 * 60 * 60 * 1000

/**
 * Fremdriften med tidspunkter og dager mer enn FUTURE_SLACK_MS frem i tid klippet til `now`
 * (dager til dagen `now`). Gir samme objekt når ingenting ligger for langt frem.
 */
export function clampFuture(progress: Progress, now: Date): Progress {
  const limit = now.getTime() + FUTURE_SLACK_MS
  const lastDay = dayKey(new Date(limit))
  const today = dayKey(now)
  const nowIso = now.toISOString()
  let changed = false
  const day = (d: string): string => {
    if (d <= lastDay) return d
    changed = true
    return today
  }
  const maybeDay = (d: string | undefined) => (d === undefined ? d : day(d))
  const stamp = (iso: string | undefined): string | undefined => {
    if (iso === undefined || !(time(iso) > limit)) return iso
    changed = true
    return nowIso
  }

  const results: Progress['results'] = {}
  for (const [key, result] of Object.entries(progress.results)) {
    const byDay = new Map<string, Attempt>()
    for (const attempt of firstPerDay(result.history)) {
      const d = day(attempt.d)
      const other = byDay.get(d)
      if (!other || attempt.s < other.s) byDay.set(d, { d, s: attempt.s })
    }
    const history = [...byDay.values()].sort((x, y) => x.d.localeCompare(y.d))
    const full = maybeDay(result.full)
    const shown = maybeDay(result.shown)
    results[key] = defined({ ...result, history, full, shown })
  }
  const cards: Progress['cards'] = {}
  for (const [key, card] of Object.entries(progress.cards)) {
    const lastReview = stamp(card.lastReview)
    cards[key] = lastReview === card.lastReview ? card : { ...card, lastReview }
  }
  const stairs: Progress['stairs'] = {}
  for (const [key, stair] of Object.entries(progress.stairs)) {
    const out: StairRecord = {
      ...stair,
      passed: defined({
        '1': maybeDay(stair.passed['1']),
        '2': maybeDay(stair.passed['2']),
        '3': maybeDay(stair.passed['3']),
        '4': maybeDay(stair.passed['4']),
      }),
    }
    if (stair.seen !== undefined) out.seen = day(stair.seen)
    if (stair.pretest !== undefined) out.pretest = day(stair.pretest)
    if (stair.example) {
      out.example = defined({
        '3': maybeDay(stair.example['3']),
        '4': maybeDay(stair.example['4']),
      })
    }
    stairs[key] = out
  }
  const sets: Progress['sets'] = {}
  for (const [key, list] of Object.entries(progress.sets)) {
    sets[key] = list.map((result) => {
      const d = day(result.d)
      return d === result.d ? result : { ...result, d }
    })
  }
  const journey: Progress['journey'] = {}
  for (const [key, entry] of Object.entries(progress.journey)) {
    const d = day(entry.d)
    journey[key] = d === entry.d ? entry : { ...entry, d }
  }
  const days: Progress['days'] = {}
  for (const [key, log] of Object.entries(progress.days)) {
    const d = day(key)
    days[d] = Object.hasOwn(days, d) ? mergeDay(days[d], log) : log
  }
  const milestones: Progress['milestones'] = {}
  for (const [key, d] of Object.entries(progress.milestones)) milestones[key] = day(d)
  if (!changed) return progress
  return { ...progress, results, cards, stairs, sets, journey, days, milestones }
}

/**
 * Fremdriften med alt fra begge sider (regelen felt for felt står øverst i filen).
 * Innstillingene er `local` sine. `now` brukes bare til å klippe tidspunkter fra en klokke
 * som går for langt foran (`clampFuture`).
 */
export function mergeProgress(local: Progress, remote: Progress, now: Date): Progress {
  const a = clampFuture(local, now)
  const b = clampFuture(remote, now)
  return {
    version: PROGRESS_VERSION,
    scheduler: a.scheduler <= b.scheduler ? a.scheduler : b.scheduler,
    results: mergeRecord(a.results, b.results, mergeResult),
    cards: mergeRecord(a.cards, b.cards, mergeCard),
    stairs: mergeRecord(a.stairs, b.stairs, mergeStair),
    sets: mergeRecord(a.sets, b.sets, mergeSetResults, (list) => mergeSetResults(list, [])),
    journey: mergeRecord(a.journey, b.journey, mergeJourney),
    days: lastDays(mergeRecord(a.days, b.days, mergeDay)),
    settings: local.settings,
    milestones: mergeRecord(a.milestones, b.milestones, (x, y) => (x <= y ? x : y)),
  }
}
