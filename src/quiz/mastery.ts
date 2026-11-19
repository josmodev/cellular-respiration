// Mestring og milepæler, regnet ut av studentens egne resultater. Rene funksjoner.
//
// FORMELEN (den samme teksten vises i grensesnittet):
//
//   verdien til én oppgave  = snittet av de tre siste forsøkene (andel riktig, 0–1).
//                             En oppgave som ikke er prøvd, teller 0.
//   verdien til ett kort    = det samme, men 0 til kortet er lært (ute av
//                             læringstrinnene), og halvparten når det har forfalt med mer
//                             enn ett intervall. Mestringen sier hva som sitter nå, ikke
//                             hva som satt sist.
//   verdien til én del      = snittet av oppgavene i delen.
//   mestring                = 0,4 × «Forklar kort» + 0,3 × «Hva skjer når»
//                             + 0,15 × «Knutepunkter» + 0,15 × «Kort»,
//                             delt på summen av vektene til delene som finnes i utvalget.
//
// Vektene følger eksamen: den er fritekst, så spørsmålene i eksamensform veier mest. De
// mange kortene overdøver dem ikke, og kan heller ikke alene gi et høyt tall.
//
// To regler hindrer at tallet ser bedre ut enn det er:
//
//  - Har «Hva skjer når» eller «Knutepunkter» færre enn tre oppgaver i utvalget, slås de to
//    sammen til én del. Ellers ville ett knutepunkt alene vært en hel del.
//  - Nivået har tak etter den svakeste delen: «god» krever minst 50 % i hver del, og
//    «sikker» minst 70 %.
//
// Kartquizen er ikke med: den finnes bare for veiene som er tegnet.
import type { ItemResult, Progress } from './progress'
import type { SrsState } from './scheduler'

export const PARTS = ['explain', 'regulation', 'hubs', 'cards'] as const
export type Part = (typeof PARTS)[number]

export const PART_LABELS: Record<Part, string> = {
  explain: 'Forklar kort',
  regulation: 'Hva skjer når',
  hubs: 'Knutepunkter',
  cards: 'Kort',
}

/** Hvor mye hver del veier i mestringen. Summen er 1. */
export const PART_WEIGHTS: Record<Part, number> = {
  explain: 0.4,
  regulation: 0.3,
  hubs: 0.15,
  cards: 0.15,
}

/** Færre oppgaver enn dette, og «Hva skjer når» og «Knutepunkter» regnes som én del. */
export const MIN_PART_ITEMS = 3

/** Én øvbar ting, slik mestringen ser den. */
export interface CatalogItem {
  /** Nøkkelen resultatet lagres på. */
  key: string
  part: Part
  areaIds: string[]
  pathwayIds: string[]
  week: number
  /** «Forklar kort»: stilt flere ganger på eksamen. */
  repeated?: boolean
  /** «Hva skjer når»: enzymet raden gjelder. */
  enzymeId?: string
}

/** Så mange av de siste forsøkene teller. */
export const RECENT_ATTEMPTS = 3

/** Repetisjonstilstanden til et kort, og tidspunktet mestringen regnes for. */
export interface CardMoment {
  state: SrsState | undefined
  now: Date
}

/** Kortene i utvalget: tilstandene deres, og tidspunktet mestringen regnes for. */
export interface CardContext {
  states: Readonly<Record<string, SrsState>>
  now: Date
}

const DAY_MS = 86_400_000

/**
 * Hvor mye et korts resultat teller akkurat nå: 0 til kortet er lært, 0,5 når det har
 * forfalt med mer enn intervallet det ble planlagt med, ellers 1.
 */
export function cardFactor(card: CardMoment): number {
  const state = card.state
  if (!state || state.phase === 'new' || state.phase === 'learning') return 0
  if (state.phase !== 'review') return 1
  const overdueDays = (card.now.getTime() - new Date(state.due).getTime()) / DAY_MS
  return overdueDays > state.scheduledDays ? 0.5 : 1
}

/** Verdien til én oppgave. Med `card` regnes den som et kort (se `cardFactor`). */
export function itemValue(result: ItemResult | undefined, card?: CardMoment): number {
  if (!result || result.history.length === 0) return 0
  const recent = result.history.slice(-RECENT_ATTEMPTS)
  const mean = recent.reduce((sum, attempt) => sum + attempt.s, 0) / recent.length
  return card ? mean * cardFactor(card) : mean
}

export interface PartMastery {
  part: Part
  items: number
  tried: number
  /** 0–1 */
  value: number
  /** Delens andel av mestringen i dette utvalget, 0–1. Summen over delene er 1. */
  weight: number
  /** Deler som er slått sammen med denne fordi de hadde for få oppgaver. */
  merged: Part[]
}

export const LEVEL_LABELS = ['ikke begynt', 'begynt', 'på vei', 'god', 'sikker'] as const
export type Level = 0 | 1 | 2 | 3 | 4
/** Nedre grense for nivå 2, 3 og 4. Nivå 1 er «prøvd minst én oppgave». */
export const LEVEL_LIMITS = [0.4, 0.7, 0.9] as const
/** Det hver del minst må ha for nivå 3 («god») og nivå 4 («sikker»). */
export const LEVEL_PART_LIMITS = [0.5, 0.7] as const

export interface Mastery {
  /** 0–1 */
  value: number
  level: Level
  items: number
  tried: number
  parts: PartMastery[]
}

/**
 * Nivået for en mestringsverdi. `weakest` er verdien til den svakeste delen: den setter
 * tak, slik at et høyt tall ikke blir «god» mens en hel del er urørt.
 */
export function levelOf(value: number, tried: number, weakest: number = value): Level {
  if (tried === 0) return 0
  if (value >= LEVEL_LIMITS[2] && weakest >= LEVEL_PART_LIMITS[1]) return 4
  if (value >= LEVEL_LIMITS[1] && weakest >= LEVEL_PART_LIMITS[0]) return 3
  if (value >= LEVEL_LIMITS[0]) return 2
  return 1
}

export function masteryOf(
  items: readonly CatalogItem[],
  results: Readonly<Record<string, ItemResult>>,
  cards?: CardContext,
): Mastery {
  const byPart = new Map<Part, CatalogItem[]>()
  for (const part of PARTS) {
    const own = items.filter((item) => item.part === part)
    if (own.length > 0) byPart.set(part, own)
  }
  // «Hva skjer når» og «Knutepunkter» slås sammen når en av dem er for liten.
  const merged = new Map<Part, Part[]>()
  const regulation = byPart.get('regulation')
  const hubs = byPart.get('hubs')
  if (regulation && hubs && (regulation.length < MIN_PART_ITEMS || hubs.length < MIN_PART_ITEMS)) {
    byPart.set('regulation', [...regulation, ...hubs])
    byPart.delete('hubs')
    merged.set('regulation', ['hubs'])
  }

  const present = PARTS.filter((part) => byPart.has(part))
  const totalWeight = present.reduce((sum, part) => sum + PART_WEIGHTS[part], 0)
  const parts: PartMastery[] = []
  for (const part of present) {
    const own = byPart.get(part) ?? []
    let sum = 0
    let tried = 0
    for (const item of own) {
      const result = results[item.key]
      if (result) tried += 1
      sum +=
        item.part === 'cards' && cards
          ? itemValue(result, { state: cards.states[item.key], now: cards.now })
          : itemValue(result)
    }
    parts.push({
      part,
      items: own.length,
      tried,
      value: sum / own.length,
      weight: PART_WEIGHTS[part] / totalWeight,
      merged: merged.get(part) ?? [],
    })
  }
  const value = parts.reduce((sum, part) => sum + part.value * part.weight, 0)
  const tried = parts.reduce((sum, part) => sum + part.tried, 0)
  const total = parts.reduce((sum, part) => sum + part.items, 0)
  const weakest = parts.length === 0 ? 0 : Math.min(...parts.map((part) => part.value))
  return { value, level: levelOf(value, tried, weakest), items: total, tried, parts }
}

/** Delen med lavest verdi: den det lønner seg mest å øve på. Ved likhet den som veier mest. */
export function weakestPart(mastery: Mastery): Part | null {
  if (mastery.parts.length === 0) return null
  return [...mastery.parts].sort((a, b) => a.value - b.value || b.weight - a.weight)[0].part
}

function percent(value: number): string {
  return `${Math.round(value * 100)} %`
}

/** «Hva skjer når», eller «Hva skjer når og Knutepunkter» når delene er slått sammen. */
export function partLabel(part: Pick<PartMastery, 'part' | 'merged'>): string {
  return [part.part, ...part.merged].map((id) => PART_LABELS[id]).join(' og ')
}

/** Reglene bak tallet, i klartekst. Samme tekst som formelen øverst i filen. */
export const MASTERY_RULES: readonly string[] = [
  'En oppgave teller snittet av de tre siste forsøkene dine (andel riktig), og 0 når den ikke er prøvd.',
  'Et kort teller først når det er lært (ute av læringstrinnene), og halvt når det har forfalt med mer enn ett intervall.',
  `Hver del er snittet av oppgavene i den. Mestringen er ${percent(PART_WEIGHTS.explain)} «${PART_LABELS.explain}», ${percent(PART_WEIGHTS.regulation)} «${PART_LABELS.regulation}», ${percent(PART_WEIGHTS.hubs)} «${PART_LABELS.hubs}» og ${percent(PART_WEIGHTS.cards)} «${PART_LABELS.cards}». Mangler en del i utvalget, fordeles vekten på de andre.`,
  `Har «${PART_LABELS.regulation}» eller «${PART_LABELS.hubs}» færre enn ${MIN_PART_ITEMS} oppgaver i utvalget, regnes de som én del.`,
  `Nivåer: begynt (prøvd noe), på vei (fra ${percent(LEVEL_LIMITS[0])}), god (fra ${percent(LEVEL_LIMITS[1])}, og minst ${percent(LEVEL_PART_LIMITS[0])} i hver del), sikker (fra ${percent(LEVEL_LIMITS[2])}, og minst ${percent(LEVEL_PART_LIMITS[1])} i hver del).`,
  'Kartquizen er ikke med i tallet.',
]

/** Linjene som forklarer ett mestringstall: delene med verdi og vekt. */
export function masteryParts(mastery: Mastery): string[] {
  return mastery.parts.map(
    (part) =>
      `${partLabel(part)}: ${percent(part.value)} (${part.tried} av ${part.items} prøvd), vekt ${percent(part.weight)}`,
  )
}

/** Hele forklaringen for ett mestringstall, én linje per punkt. */
export function masteryExplanation(mastery: Mastery): string {
  if (mastery.parts.length === 0) return 'Ingen oppgaver i dette utvalget ennå.'
  return [
    `Mestring ${percent(mastery.value)} = delene under, veid sammen.`,
    ...masteryParts(mastery),
    ...MASTERY_RULES,
  ].join('\n')
}

/* ---------- milepæler ---------- */

/** Andel av stikkordene som må være dekket for at et spørsmål regnes som besvart. */
export const MILESTONE_THRESHOLD = 0.75

export interface Milestone {
  /** `ms:<type>:<område>` */
  id: string
  /** Saklig beskrivelse av hva som telles. */
  text: string
  done: number
  total: number
  reached: boolean
}

export interface MilestoneScope {
  id: string
  name: string
}

function lastAtLeast(result: ItemResult | undefined, limit: number): boolean {
  if (!result || result.history.length === 0) return false
  return result.history[result.history.length - 1].s >= limit
}

/**
 * Sant når enzymet var helt riktig de to siste dagene det ble øvd på. `histories` er
 * forsøkene på alle radene med enzymet.
 */
export function correctTwoDaysRunning(histories: readonly ItemResult[]): boolean {
  const byDay = new Map<string, boolean>()
  for (const result of histories) {
    for (const attempt of result.history) {
      byDay.set(attempt.d, (byDay.get(attempt.d) ?? true) && attempt.s >= 1)
    }
  }
  const days = [...byDay.keys()].sort()
  if (days.length < 2) return false
  return byDay.get(days[days.length - 1]) === true && byDay.get(days[days.length - 2]) === true
}

/**
 * Milepælene for et sett områder. Alt er tellinger av studentens egne resultater, og
 * teksten sier nøyaktig hva som telles.
 */
export function milestonesOf(
  items: readonly CatalogItem[],
  areas: readonly MilestoneScope[],
  results: Readonly<Record<string, ItemResult>>,
): Milestone[] {
  const out: Milestone[] = []
  const add = (id: string, text: string, done: number, total: number): void => {
    if (total > 0) out.push({ id, text, done, total, reached: done >= total })
  }
  const threshold = `${Math.round(MILESTONE_THRESHOLD * 100)} %`

  const repeated = items.filter((item) => item.part === 'explain' && item.repeated)
  add(
    'ms:repeated:all',
    `Spørsmål stilt flere ganger på eksamen: minst ${threshold} av stikkordene ved siste forsøk`,
    repeated.filter((item) => lastAtLeast(results[item.key], MILESTONE_THRESHOLD)).length,
    repeated.length,
  )

  for (const area of areas) {
    const own = items.filter((item) => item.areaIds.includes(area.id))

    const byEnzyme = new Map<string, ItemResult[]>()
    for (const item of own) {
      if (item.part !== 'regulation' || !item.enzymeId) continue
      const list = byEnzyme.get(item.enzymeId) ?? []
      const result = results[item.key]
      if (result) list.push(result)
      byEnzyme.set(item.enzymeId, list)
    }
    add(
      `ms:regulation:${area.id}`,
      `Alle regulerte enzymer i ${area.name}: riktige to øvingsdager på rad`,
      [...byEnzyme.values()].filter(correctTwoDaysRunning).length,
      byEnzyme.size,
    )

    const explain = own.filter((item) => item.part === 'explain')
    add(
      `ms:explain:${area.id}`,
      `Forklar kort i ${area.name}: minst ${threshold} av stikkordene ved siste forsøk`,
      explain.filter((item) => lastAtLeast(results[item.key], MILESTONE_THRESHOLD)).length,
      explain.length,
    )

    const cards = own.filter((item) => item.part === 'cards')
    add(
      `ms:cards:${area.id}`,
      `Kort i ${area.name}: husket ved siste repetisjon (Bra eller Lett)`,
      cards.filter((item) => lastAtLeast(results[item.key], 1)).length,
      cards.length,
    )
  }

  const hubs = items.filter((item) => item.part === 'hubs')
  add(
    'ms:hubs:all',
    `Knutepunktene: minst ${threshold} av inngangene og utgangene ved siste forsøk`,
    hubs.filter((item) => lastAtLeast(results[item.key], MILESTONE_THRESHOLD)).length,
    hubs.length,
  )
  return out
}

/** Milepælene som er nådd nå, men som ikke har fått dato ennå. */
export function newlyReached(
  milestones: readonly Milestone[],
  recorded: Progress['milestones'],
): string[] {
  return milestones
    .filter((milestone) => milestone.reached && !(milestone.id in recorded))
    .map((milestone) => milestone.id)
}
