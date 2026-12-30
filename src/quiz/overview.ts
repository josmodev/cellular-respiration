// Øv-siden (SPEC.md §4) som ren logikk: én rad per tema, gruppert per moduluke, med
// trappens tilstand, antall i dag og «Fortsett»; summen per moduluke; anbefalingen «Neste».
// Ingen nettleser og ingen lagring. Siden selv har ingen oppgaver: hver rad er en lenke inn i
// kartet (src/quiz/practiceLink.ts).
import type { ExamProfile } from '../exam/profile'
import type { Catalog } from './catalog'
import { stairProgressOf } from './progress'
import type { Progress } from './progress'
import {
  type AreaStair,
  continueStep,
  stairStatus,
  type Stairs,
  type StepNo,
  type StepStatus,
} from './stair'

export interface OverviewRow {
  areaId: string
  name: string
  week: number
  /** Temaet har oppgaver i pensum hittil. Uten: grå rad, «ikke i pensum hittil». */
  open: boolean
  statuses: StepStatus[]
  /** Trinnet «Fortsett» peker på, eller null når alle trinn er bestått. */
  next: StepNo | null
  /** Noe er gjort i temaet (en ring er ikke tom). */
  started: boolean
  /** Oppgaver fra temaet i dagens repetisjon. */
  today: number
  /** Trinn 2 er strek fordi ingen vei i temaet er tegnet. */
  notDrawn: boolean
}

export interface OverviewWeek {
  week: number
  rows: OverviewRow[]
  /** Temaer i pensum hittil som står på trinn 3 eller høyere (eller har bestått alt). */
  atStep3: number
  /** Temaer i pensum hittil i uken. */
  open: number
}

/** Står temaet på trinn 3 eller høyere? «Fortsett» peker på 3 eller 4, eller alt er bestått. */
export function atStepThreeOrHigher(next: StepNo | null): boolean {
  return next === null || next >= 3
}

function rowOf(
  stair: AreaStair,
  progress: Progress,
  now: Date,
  todayOf: (areaId: string) => number,
): OverviewRow {
  const statuses = stairStatus(stair, stairProgressOf(progress, stair.area.id), now)
  return {
    areaId: stair.area.id,
    name: stair.area.name.nb,
    week: stair.area.moduleWeek,
    open: stair.open,
    statuses,
    next: continueStep(statuses),
    started: statuses.some((status) => status.state !== 'none' && status.state !== 'na'),
    today: todayOf(stair.area.id),
    notDrawn: stair.steps[1].unavailable === 'not-drawn',
  }
}

/** Radene per moduluke, i ukenes rekkefølge og temaenes rekkefølge i innholdet. */
export function overviewWeeks(
  stairs: Pick<Stairs, 'areas'>,
  progress: Progress,
  now: Date,
  todayOf: (areaId: string) => number = () => 0,
): OverviewWeek[] {
  const byWeek = new Map<number, OverviewRow[]>()
  for (const stair of stairs.areas) {
    const row = rowOf(stair, progress, now, todayOf)
    const list = byWeek.get(row.week) ?? []
    list.push(row)
    byWeek.set(row.week, list)
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a - b)
    .map(([week, rows]) => {
      const open = rows.filter((row) => row.open)
      return {
        week,
        rows,
        open: open.length,
        atStep3: open.filter((row) => atStepThreeOrHigher(row.next)).length,
      }
    })
}

/** Vekttallene per moduluke i spørsmålene (for «tyngste moduluke først»). */
export function pointsPerWeek(catalog: Pick<Catalog, 'questions'>): Map<number, number> {
  const out = new Map<number, number>()
  for (const question of catalog.questions) {
    out.set(question.moduleWeek, (out.get(question.moduleWeek) ?? 0) + question.points)
  }
  return out
}

/**
 * Eksamensvekten til hvert tema: vekttallene de offisielle settene har gitt for eksamenstemaene
 * spørsmålene i temaet øver på, i snitt per sett. Et eksamenstema telles én gang per tema.
 */
export function examWeightPerArea(
  catalog: Pick<Catalog, 'questions'>,
  profile: Pick<ExamProfile, 'topics' | 'papers'>,
): Map<string, number> {
  const topics = new Map<string, Set<string>>()
  for (const { area, examTopics } of catalog.questions) {
    const own = topics.get(area) ?? new Set<string>()
    for (const id of examTopics ?? []) own.add(id)
    topics.set(area, own)
  }
  return new Map(
    [...topics].map(([area, ids]) => [
      area,
      [...ids].reduce((sum, id) => sum + (profile.topics.get(id)?.points ?? 0), 0) /
        Math.max(1, profile.papers),
    ]),
  )
}

/** Hvor stor del av temaet som gjenstår, 0–1: snittet av det trinnene mangler. */
function remaining(row: OverviewRow): number {
  const live = row.statuses.filter((status) => status.state !== 'na')
  if (live.length === 0) return 0
  const missing = live.map((status) => (status.state === 'passed' ? 0 : 1 - status.value))
  return missing.reduce((sum, value) => sum + value, 0) / live.length
}

/** Et tema du er i gang med, veier så mye mer, så «Neste» ikke hopper mellom temaer. */
export const STARTED_BONUS = 1.5

/**
 * Anbefalingen under «Start dagens repetisjon»: temaet der du har mest å hente på eksamen,
 * altså eksamensvekten (`areaWeights`) ganget med det som gjenstår. Et tema du er i gang med,
 * får et tillegg. Ved likt, eller uten vekter: lavest «Fortsett»-trinn, så tyngste moduluke, så
 * temaenes rekkefølge. Null når alt er bestått eller ingen tema er i pensum.
 */
export function recommendation(
  weeks: readonly OverviewWeek[],
  weekPoints: ReadonlyMap<number, number>,
  areaWeights: ReadonlyMap<string, number> = new Map(),
): { areaId: string; name: string; step: StepNo } | null {
  const gain = (row: OverviewRow): number =>
    (areaWeights.get(row.areaId) ?? 0) * remaining(row) * (row.started ? STARTED_BONUS : 1)
  const [best] = weeks
    .flatMap((week) => week.rows)
    .flatMap((row) => (row.open && row.next !== null ? [{ ...row, next: row.next }] : []))
    .sort(
      (a, b) =>
        gain(b) - gain(a) ||
        a.next - b.next ||
        Number(b.started) - Number(a.started) ||
        (weekPoints.get(b.week) ?? 0) - (weekPoints.get(a.week) ?? 0),
    )
  return best ? { areaId: best.areaId, name: best.name, step: best.next } : null
}
