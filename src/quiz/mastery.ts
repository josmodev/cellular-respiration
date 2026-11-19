// Mestring og milepæler, regnet ut av studentens egne resultater. Rene funksjoner.
//
// FORMELEN (den samme teksten vises i grensesnittet):
//
//   verdien til én oppgave  = snittet av de tre siste forsøkene (andel riktig, 0–1).
//                             En oppgave som ikke er prøvd, teller 0.
//   verdien til én del      = snittet av oppgavene i delen. Delene er «Forklar kort»,
//                             «Hva skjer når», «Knutepunkter» og «Kort».
//   mestring                = snittet av delene som har oppgaver i utvalget.
//
// Delene teller likt, uansett hvor mange oppgaver de har. Ellers ville de mange kortene
// overdøvet de få, men viktigere, «forklar kort»-spørsmålene. Kartquizen er ikke med:
// den finnes bare for veiene som er tegnet.
import type { ItemResult, Progress } from './progress'

export const PARTS = ['explain', 'regulation', 'hubs', 'cards'] as const
export type Part = (typeof PARTS)[number]

export const PART_LABELS: Record<Part, string> = {
  explain: 'Forklar kort',
  regulation: 'Hva skjer når',
  hubs: 'Knutepunkter',
  cards: 'Kort',
}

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

export function itemValue(result: ItemResult | undefined): number {
  if (!result || result.history.length === 0) return 0
  const recent = result.history.slice(-RECENT_ATTEMPTS)
  return recent.reduce((sum, attempt) => sum + attempt.s, 0) / recent.length
}

export interface PartMastery {
  part: Part
  items: number
  tried: number
  /** 0–1 */
  value: number
}

export const LEVEL_LABELS = ['ikke begynt', 'begynt', 'på vei', 'god', 'sikker'] as const
export type Level = 0 | 1 | 2 | 3 | 4
/** Nedre grense for nivå 2, 3 og 4. Nivå 1 er «prøvd minst én oppgave». */
export const LEVEL_LIMITS = [0.4, 0.7, 0.9] as const

export interface Mastery {
  /** 0–1 */
  value: number
  level: Level
  items: number
  tried: number
  parts: PartMastery[]
}

export function levelOf(value: number, tried: number): Level {
  if (tried === 0) return 0
  if (value >= LEVEL_LIMITS[2]) return 4
  if (value >= LEVEL_LIMITS[1]) return 3
  if (value >= LEVEL_LIMITS[0]) return 2
  return 1
}

export function masteryOf(
  items: readonly CatalogItem[],
  results: Readonly<Record<string, ItemResult>>,
): Mastery {
  const parts: PartMastery[] = []
  for (const part of PARTS) {
    const own = items.filter((item) => item.part === part)
    if (own.length === 0) continue
    let sum = 0
    let tried = 0
    for (const item of own) {
      const result = results[item.key]
      if (result) tried += 1
      sum += itemValue(result)
    }
    parts.push({ part, items: own.length, tried, value: sum / own.length })
  }
  const value =
    parts.length === 0 ? 0 : parts.reduce((sum, part) => sum + part.value, 0) / parts.length
  const tried = parts.reduce((sum, part) => sum + part.tried, 0)
  const total = parts.reduce((sum, part) => sum + part.items, 0)
  return { value, level: levelOf(value, tried), items: total, tried, parts }
}

/** Delen med lavest verdi: den det lønner seg mest å øve på. */
export function weakestPart(mastery: Mastery): Part | null {
  if (mastery.parts.length === 0) return null
  return [...mastery.parts].sort((a, b) => a.value - b.value)[0].part
}

function percent(value: number): string {
  return `${Math.round(value * 100)} %`
}

/** Forklaringen som vises når man holder pekeren over et mestringsnivå. */
export function masteryExplanation(mastery: Mastery): string {
  if (mastery.parts.length === 0) return 'Ingen oppgaver i dette utvalget ennå.'
  const lines = mastery.parts.map(
    (part) =>
      `${PART_LABELS[part.part]}: ${percent(part.value)} (${part.tried} av ${part.items} prøvd)`,
  )
  return [
    `Mestring ${percent(mastery.value)} = snittet av delene under.`,
    ...lines,
    'Hver del er snittet av oppgavene i den. En oppgave teller snittet av de tre siste forsøkene, og 0 når den ikke er prøvd.',
    `Nivåer: begynt (prøvd noe), på vei (fra ${percent(LEVEL_LIMITS[0])}), god (fra ${percent(LEVEL_LIMITS[1])}), sikker (fra ${percent(LEVEL_LIMITS[2])}).`,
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
