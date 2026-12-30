// Rundene i «Lyset»: hvilke oppgaver en runde på et sted består av, og reisen gjennom en vei.
// Ren logikk uten nettleser. Ingen biokjemi: alt kommer fra innholdet.
import type { TaskOf } from '../exam/schema'
import { shuffle } from '../exam/session'
import type { Rng } from '../kinetics/rng'
import { addLedgers, type Ledger, reactionLedger } from '../derive/energy'
import { type Graph, pathwaySteps, type ResolvedStep } from '../model/graph'
import { type DepthIndex, depthOf } from '../quiz/depth'
import type { Question } from '../quiz/schema'
import type { LightItem, PlaceLight } from './light'

export const ROUND_SIZE = 8

/** Hvor mange av hvert slag en runde tar når det er nok av alt. Eksamensoppgavene står sist. */
const MIX: readonly (readonly [readonly LightItem['kind'][], number])[] = [
  [['step'], 3],
  [['alarm', 'signal'], 2],
  [['exam', 'question'], 3],
]

export type Round =
  { kind: 'trip'; stops: TripStop[]; gates: number } | { kind: 'mix'; items: LightItem[] }

/** Lavest først: det som er i ferd med å bli glemt, så det som gikk galt, så nytt. */
function rank(place: PlaceLight, item: LightItem): number {
  const value = place.values.get(item.key)
  if (!value || !value.tried) return 2
  if (value.today) return 9
  if (value.fading) return 0
  if (value.value === 0) return 1
  return value.value < 1 ? 3 : 5
}

export function planRound(
  graph: Graph,
  place: PlaceLight,
  depth: DepthIndex | null,
  rng: Rng,
): Round | null {
  const stops = tripStops(graph, place.place.trip, place, depth)
  const gates = stops.filter((stop) => stop.gate !== null)
  const travelled = gates.some((stop) => stop.gate && place.values.get(stop.gate.key)?.tried)
  if (gates.length >= 2 && !travelled) return { kind: 'trip', stops, gates: gates.length }

  const pools = MIX.map(([kinds]) =>
    shuffle(
      place.items.filter((item) => kinds.includes(item.kind)),
      rng,
    )
      .map((item) => ({ item, rank: rank(place, item) }))
      .filter((entry) => entry.rank < 9)
      .sort((a, b) => a.rank - b.rank),
  )
  // En alarm går foran et signal som trengs like mye.
  pools[1].sort(
    (a, b) => a.rank - b.rank || Number(b.item.kind === 'alarm') - Number(a.item.kind === 'alarm'),
  )
  const taken = pools.map((pool, i) => pool.splice(0, MIX[i][1]))
  for (;;) {
    const size = taken.reduce((sum, part) => sum + part.length, 0)
    if (size >= ROUND_SIZE) break
    // Fyll opp med det som trengs mest.
    const open = pools.filter((pool) => pool.length > 0)
    if (open.length === 0) break
    const best = open.reduce((a, b) => (b[0].rank < a[0].rank ? b : a))
    taken[pools.indexOf(best)].push(best.shift()!)
  }
  const items = taken.flat().map((entry) => entry.item)
  return items.length > 0 ? { kind: 'mix', items } : null
}

/* ---------- reisen ---------- */

export interface TripStop {
  step: ResolvedStep
  pathway: string
  /** Porten: oppgaven som må løses for å komme videre. Null = man slipper rett gjennom. */
  gate: Extract<LightItem, { kind: 'step' }> | null
}

/** Trinnene i veiene, i rekkefølge. Trinnene eksamen ikke spør om, har ingen port. */
export function tripStops(
  graph: Graph,
  pathways: readonly string[],
  place: Pick<PlaceLight, 'items'>,
  depth: DepthIndex | null,
): TripStop[] {
  const gates = new Map<string, Extract<LightItem, { kind: 'step' }>>()
  for (const item of place.items) if (item.kind === 'step') gates.set(item.reaction, item)
  return pathways.flatMap((pathway) =>
    pathwaySteps(graph, pathway).map((step) => ({
      step,
      pathway,
      gate:
        depthOf(depth, step.reaction.id) === 'orient'
          ? null
          : (gates.get(step.reaction.id) ?? null),
    })),
  )
}

/** Regnskapet etter de `count` første stoppene, for stoffene i `shown`. */
export function tripLedger(stops: readonly TripStop[], count: number, shown: readonly string[]) {
  const total: Ledger = addLedgers(
    ...stops
      .slice(0, count)
      .map(({ step }) => reactionLedger(step.reaction, step.step.dir, step.step.times)),
  )
  return shown.flatMap((id) => (total[id] ? [{ id, amount: total[id] }] : []))
}

/* ---------- valgene ---------- */

/** Enzymet og høyst tre andre fra det samme stedet. Rekkefølgen er stokket. */
export function enzymeOptions(
  graph: Graph,
  reactionId: string,
  place: Pick<PlaceLight, 'items'>,
  rng: Rng,
): { id: string; correct: boolean }[] {
  const right = graph.reactions.get(reactionId)?.enzyme
  if (!right) return []
  const enzymeOf = (item: LightItem) =>
    item.kind === 'step' ? graph.reactions.get(item.reaction)?.enzyme : undefined
  const near = [...new Set(place.items.map(enzymeOf))].filter(
    (id): id is string => typeof id === 'string' && id !== right,
  )
  const others = shuffle(near, rng)
  if (others.length < 3) {
    const rest = [...graph.enzymes.keys()].filter((id) => id !== right && !others.includes(id))
    others.push(...shuffle(rest, rng).slice(0, 3 - others.length))
  }
  return shuffle(
    [{ id: right, correct: true }, ...others.slice(0, 3).map((id) => ({ id, correct: false }))],
    rng,
  )
}

/** Et spørsmål med stikkord som eksamensoppgave. Tillegg eksamen ikke krever, er ikke med. */
export function questionTask(question: Question): TaskOf<'open'> {
  const words = question.keywords.map((word) =>
    typeof word === 'string' ? { text: word, bonus: false } : word,
  )
  const asked = words.filter((word) => !word.bonus)
  return {
    id: `exam-task-${question.id}`,
    type: 'open',
    topics: question.examTopics?.length ? question.examTopics : [question.area],
    week: question.moduleWeek,
    prompt: question.prompt,
    keywords: (asked.length > 1 ? asked : words).map((word) => word.text),
    review: question.review,
  }
}

/** Andelen riktig når spørsmålet bare ber om noen av stikkordene. */
export function questionScore(question: Question, score: number): number {
  const count = questionTask(question).keywords.length
  return question.need ? Math.min(1, (score * count) / question.need) : score
}
