// Øktene i eksamensøvingen: hvilke oppgaver som trekkes, og hvordan svarene gir poeng. Ren
// logikk uten nettleser.
//
// En oppgave trekkes oftere jo flere eksamenssett temaet har vært med i, og oftere når den er ny
// eller gikk dårlig sist. Det som nylig er løst, hviler. Frøet gir samme trekning hver gang.
import { createRng, type Rng } from '../kinetics/rng'
import { dayKey, noonOf } from '../quiz/days'
import { type ExamProfile, papersOf } from './profile'
import type { ExamTask, TaskOf } from './schema'

export const SESSION_SIZE = 10
/** Høyst så mange oppgaver fra samme gruppe i en blandet økt. */
export const MAX_PER_GROUP = 3

export type Results = Readonly<Record<string, { history: { d: string; s: number }[] } | undefined>>

/** Nøkkelen i fremdriften («x» for eksamen). */
export const examKey = (task: Pick<ExamTask, 'id'>): string =>
  `x:${task.id.replace(/^exam-task-/, '')}`

export function lastOf(results: Results, key: string): { d: string; s: number } | undefined {
  return Object.hasOwn(results, key) ? results[key]?.history.at(-1) : undefined
}

const daysBetween = (from: string, to: string) =>
  Math.round((noonOf(to).getTime() - noonOf(from).getTime()) / 86_400_000)

/** Hvor mye oppgaven trengs nå: 1 for en ny oppgave, mer etter en feil, mindre når den sitter. */
export function needOf(last: { d: string; s: number } | undefined, today: string): number {
  if (!last) return 1
  const days = daysBetween(last.d, today)
  if (days === 0) return 0.02
  if (last.s < 0.7) return 1.5
  return days < 4 ? 0.1 : days < 14 ? 0.5 : 0.9
}

export interface Scope {
  /** En gruppe eller et tema, eller null for en blandet økt. */
  only: string | null
  /** Pensum til og med denne moduluken, eller null for alt. */
  uptoWeek: number | null
}

export function tasksIn(
  tasks: readonly ExamTask[],
  profile: Pick<ExamProfile, 'topics'>,
  scope: Scope,
): ExamTask[] {
  return tasks.filter(
    (task) =>
      (scope.uptoWeek === null || task.week <= scope.uptoWeek) &&
      (scope.only === null ||
        task.topics.some(
          (id) => id === scope.only || profile.topics.get(id)?.topic.group === scope.only,
        )),
  )
}

/** Trekker en økt uten å gjenta et hovedtema før de andre er brukt. */
export function drawSession(
  tasks: readonly ExamTask[],
  profile: Pick<ExamProfile, 'topics'>,
  results: Results,
  scope: Scope,
  now: Date,
  seed: number,
  size = SESSION_SIZE,
): ExamTask[] {
  const rng = createRng(seed)
  const today = dayKey(now)
  const left = tasksIn(tasks, profile, scope).map((task) => ({
    task,
    topic: task.topics[0],
    group: profile.topics.get(task.topics[0])?.topic.group ?? '',
    weight:
      Math.max(1, papersOf(profile, task.topics)) * needOf(lastOf(results, examKey(task)), today),
  }))
  const out: typeof left = []
  while (out.length < size && left.length > 0) {
    const topics = new Set(out.map((entry) => entry.topic))
    const count = (group: string) => out.filter((entry) => entry.group === group).length
    const fresh = left.filter((entry) => !topics.has(entry.topic))
    const spread =
      scope.only === null ? fresh.filter((entry) => count(entry.group) < MAX_PER_GROUP) : fresh
    const pool = spread.length > 0 ? spread : fresh.length > 0 ? fresh : left
    let at = rng.next() * pool.reduce((sum, entry) => sum + entry.weight, 0)
    const chosen =
      pool.find((entry) => {
        at -= entry.weight
        return at < 0
      }) ?? pool[pool.length - 1]
    out.push(chosen)
    left.splice(left.indexOf(chosen), 1)
  }
  return out.map((entry) => entry.task)
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rng.int(0, i)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Stokker til en annen rekkefølge enn den riktige. */
export function scramble<T>(items: readonly T[], rng: Rng): T[] {
  let out = shuffle(items, rng)
  while (items.length > 1 && new Set(items).size > 1 && out.every((x, i) => x === items[i])) {
    out = shuffle(items, rng)
  }
  return out
}

/** Alternativene som vises: det riktige og høyst tre andre, stokket. */
export function pickOptions<T extends { correct: boolean }>(options: readonly T[], rng: Rng): T[] {
  const right = options.filter((option) => option.correct)
  const wrong = options.filter((option) => !option.correct)
  return shuffle([...right, ...shuffle(wrong, rng).slice(0, 3)], rng)
}

/**
 * Hvor riktig en rekkefølge er: 1 når alt står riktig, 0 når det er like mye galt som riktig.
 * Ett trinn på feil plass trekker lite, selv om det flytter alle de andre.
 */
export function orderScore(given: readonly string[], key: readonly string[]): number {
  let right = 0
  let pairs = 0
  for (let i = 0; i < key.length; i += 1) {
    for (let j = i + 1; j < key.length; j += 1) {
      pairs += 1
      if (given.indexOf(key[i]) < given.indexOf(key[j])) right += 1
    }
  }
  return pairs === 0 ? 1 : Math.max(0, (2 * right) / pairs - 1)
}

/** Andelen riktige av svarene, der `null` er ubesvart. */
export function share(answers: readonly unknown[], key: readonly unknown[]): number {
  return key.length === 0 ? 0 : key.filter((value, i) => answers[i] === value).length / key.length
}

/** Navnene å velge mellom i en tegneoppgave: de riktige og de som ikke hører til. */
export function labelChoices(task: Pick<TaskOf<'label'>, 'labels' | 'decoys'>): string[] {
  return [...new Set([...task.labels.map((label) => label.name), ...task.decoys])].sort((a, b) =>
    a.localeCompare(b, 'nb'),
  )
}
