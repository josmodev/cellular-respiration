// «Lyset» som ren logikk: hvor sterkt hvert sted i cellen lyser, hva det er verdt på eksamen, og
// hvilket sted som bør øves nå. Alt regnes ut av resultatene som alt er lagret, så øving gjort
// andre steder i appen teller med, og ingenting nytt lagres.
//
// En oppgave er verdt halvt når den er klart én dag, og helt når den er klart på nytt en annen dag.
// Verdien halveres når det er gått for lang tid siden sist.
import type { ExamTask } from '../exam/schema'
import type { ExamContent } from '../exam/load'
import { examKey, type Results } from '../exam/session'
import type { Graph } from '../model/graph'
import type { Catalog } from '../quiz/catalog'
import { dayKey, noonOf } from '../quiz/days'
import type { RegulationItem } from '../quiz/regulation'
import type { Question } from '../quiz/schema'
import type { Stairs } from '../quiz/stair'
import type { ExamAlarm, ExamPlace } from './schema'

/** Andelen riktig som skal til for at en oppgave er klart. */
export const CLEAR_SCORE = 0.7
/** Antall dager oppgaven holder seg etter 1, 2, 3 … dager på rad der den ble klart. */
export const HOLDS_DAYS = [4, 10, 25, 60] as const
/** Stedet lyser helt når så stor del av det som teller, sitter. */
export const FULL_SHARE = 0.8

/** Så mange svar på et sted samme dag regnes som en runde. */
const ROUND_COUNTS = 5

const WEIGHT = { step: 1, signal: 2, alarm: 3, exam: 3, question: 2 } as const

export type LightItem =
  | { kind: 'step'; key: string; keys: readonly string[]; reaction: string }
  | { kind: 'signal'; key: string; item: RegulationItem }
  | { kind: 'alarm'; key: string; alarm: ExamAlarm }
  | { kind: 'exam'; key: string; task: ExamTask }
  | { kind: 'question'; key: string; question: Question }

export interface LightPlace {
  place: ExamPlace
  /** Eksamenspoeng per sett i snitt. */
  points: number
  items: LightItem[]
  /** Eksamenstemaene uten noen oppgave på stedet. */
  uncovered: string[]
}

export const alarmKey = (alarm: Pick<ExamAlarm, 'id'>): string =>
  `alarm:${alarm.id.replace(/^alarm-/, '')}`

export function buildLightPlaces(
  graph: Graph,
  catalog: Catalog,
  stairs: Stairs,
  exam: ExamContent,
): LightPlace[] {
  const signals = new Map(catalog.regulation.map((item) => [item.id, item]))
  const questions = new Map(catalog.questions.map((question) => [`q:${question.id}`, question]))
  return (exam.places?.places ?? []).map((place) => {
    const steps = new Map<string, string[]>()
    const items: LightItem[] = []
    for (const area of stairs.areas) {
      if (!place.areas.includes(area.area.id)) continue
      for (const task of area.steps.flatMap((step) => step.tasks)) {
        const card = /^card:(enzyme-of|reaction-of):/.test(task.key)
        const signal = signals.get(task.key)
        const question = questions.get(task.key)
        if (card && task.counts && task.reactionId) {
          if (!graph.reactions.get(task.reactionId)?.enzyme) continue
          const keys = steps.get(task.reactionId) ?? []
          steps.set(task.reactionId, [...keys, task.key].sort())
        } else if (signal && task.counts) {
          items.push({ kind: 'signal', key: task.key, item: signal })
        } else if (question && question.examTopics?.length !== 0) {
          items.push({ kind: 'question', key: task.key, question })
        }
      }
    }
    const ofSteps = [...steps].map(([reaction, keys]): LightItem => ({
      kind: 'step',
      key: keys[0],
      keys,
      reaction,
    }))
    const tasks = exam.tasks.filter((task) => place.topics.includes(task.topics[0]))
    const alarms = exam.alarms.filter((alarm) => alarm.place === place.id)
    const covered = new Set([
      ...exam.tasks.flatMap((task) => task.topics),
      ...catalog.questions.flatMap((question) => question.examTopics ?? []),
    ])
    const total = place.topics.reduce(
      (sum, id) => sum + (exam.profile.topics.get(id)?.points ?? 0),
      0,
    )
    return {
      place,
      points: exam.profile.papers > 0 ? total / exam.profile.papers : 0,
      items: [
        ...ofSteps,
        ...items,
        ...alarms.map((alarm): LightItem => ({ kind: 'alarm', key: alarmKey(alarm), alarm })),
        ...tasks.map((task): LightItem => ({ kind: 'exam', key: examKey(task), task })),
      ],
      uncovered: place.topics.filter((id) => !covered.has(id)),
    }
  })
}

/* ---------- verdien av én oppgave ---------- */

export function daysBetween(from: string, to: string): number {
  return Math.round((noonOf(to).getTime() - noonOf(from).getTime()) / 86_400_000)
}

export interface ItemValue {
  /** 0–1. */
  value: number
  /** Klart før, men nå er det for lenge siden. */
  fading: boolean
  /** Besvart i dag: hviler til i morgen. */
  today: boolean
  tried: boolean
}

const historyOf = (results: Results, key: string) =>
  Object.hasOwn(results, key) ? (results[key]?.history ?? []) : []

export function itemValue(item: LightItem, results: Results, today: string): ItemValue {
  const keys = item.kind === 'step' ? item.keys : [item.key]
  // Et trinn kan være øvd begge veier (enzymet fra trinnet, og trinnet fra enzymet). Dagen er
  // klart når den siste av dem gikk bra.
  const days = new Map<string, number>()
  for (const key of keys) {
    for (const { d, s } of historyOf(results, key)) days.set(d, Math.min(days.get(d) ?? 1, s))
  }
  const history = [...days].sort((a, b) => a[0].localeCompare(b[0]))
  const last = history.at(-1)
  if (!last) return { value: 0, fading: false, today: false, tried: false }
  const answered = last[0] === today
  let run = 0
  while (run < history.length && history[history.length - 1 - run][1] >= CLEAR_SCORE) run += 1
  if (run === 0) return { value: 0, fading: false, today: answered, tried: true }
  const holds = HOLDS_DAYS[Math.min(run, HOLDS_DAYS.length) - 1]
  const fading = daysBetween(last[0], today) > holds
  const value = (run === 1 ? 0.5 : 1) * (fading ? 0.5 : 1)
  return { value, fading, today: answered, tried: true }
}

/* ---------- lyset på ett sted ---------- */

export type LightState = 'locked' | 'dark' | 'weak' | 'lit'

export interface PlaceLight extends LightPlace {
  state: LightState
  /** 0–1. */
  light: number
  /** Dagen stedet åpner, eller null når det er åpent. */
  opensOn: string | null
  /** Noe her er i ferd med å bli glemt. */
  fading: boolean
  /** Oppgavene som kan gi mer lys i dag. */
  ready: number
  /** En runde er øvd her i dag. */
  practised: boolean
  values: ReadonlyMap<string, ItemValue>
}

export function opensOn(place: ExamPlace, exam: ExamContent, today: string): string | null {
  const from = exam.places?.weeks.find((entry) => entry.week === place.week)?.from
  return from !== undefined && from > today ? from : null
}

export function lightOf(
  model: LightPlace,
  exam: ExamContent,
  results: Results,
  now: Date,
): PlaceLight {
  const today = dayKey(now)
  const values = new Map<string, ItemValue>()
  let sum = 0
  let all = 0
  for (const item of model.items) {
    const value = itemValue(item, results, today)
    values.set(item.key, value)
    sum += WEIGHT[item.kind] * value.value
    all += WEIGHT[item.kind]
  }
  const light = all === 0 ? 0 : Math.min(1, sum / (all * FULL_SHARE))
  const opens = opensOn(model.place, exam, today)
  const entries = [...values.values()]
  return {
    ...model,
    values,
    light,
    opensOn: opens,
    state: light > 0.999 ? 'lit' : light > 0 ? 'weak' : opens ? 'locked' : 'dark',
    fading: entries.some((value) => value.fading),
    ready: entries.filter((value) => !value.today && (value.value < 1 || value.fading)).length,
    practised:
      entries.length > 0 &&
      entries.filter((value) => value.today).length >= Math.min(ROUND_COUNTS, entries.length),
  }
}

/** Eksamenspoengene som lyser, og hvor mange det er i alt. */
export function litPoints(places: readonly PlaceLight[]): { lit: number; all: number } {
  return places.reduce(
    (sum, place) => ({
      lit: sum.lit + place.points * place.light,
      all: sum.all + place.points,
    }),
    { lit: 0, all: 0 },
  )
}

/**
 * De åpne stedene i rekkefølgen de bør øves: der det er flest eksamenspoeng å hente først. Et sted
 * som er begynt eller i ferd med å bli glemt, går foran, og et sted som er øvd i dag, får hvile.
 */
export function planPlaces(places: readonly PlaceLight[]): PlaceLight[] {
  const gain = (place: PlaceLight) =>
    place.points *
    (1.1 - place.light) *
    Math.min(1, place.ready / 6) *
    (place.fading ? 1.6 : place.light > 0 ? 1.25 : 1) *
    (place.practised ? 0.3 : 1)
  return places
    .filter((place) => place.opensOn === null && place.ready > 0)
    .sort((a, b) => gain(b) - gain(a) || a.place.week - b.place.week)
}

export function daysLeft(exam: ExamContent, now: Date): number | null {
  const date = exam.places?.exam.date
  return date ? Math.max(0, daysBetween(dayKey(now), date)) : null
}
