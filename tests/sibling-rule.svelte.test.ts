// Søskenregelen gjelder alle økter (SPEC 5.2, åpent punkt fra Ø7, rettet i Ø8): et riktig
// enzymnavn i trinn 2 regner det forfalte navnekortet `card:enzyme-of:<reaksjon>` som repetert
// den dagen, også i en temaøkt. Karakteren settes der navnet lagres (RecallTask), med den
// ekte fremdriftstilstanden.
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { reviewContext } from '../src/quiz/practiceStart'
import { dayKey } from '../src/quiz/progress'
import { createQuizProgressStore } from '../src/quiz/progress.svelte'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { createFsrsScheduler, isDue } from '../src/quiz/scheduler'
import { buildRound } from '../src/quiz/practiceStart'
import { buildStairs } from '../src/quiz/stair'
import { creditNameSiblings, dueReviewTasks } from '../src/quiz/todayReview'

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const context = reviewContext(graph, catalog, null)
const scheduler = createFsrsScheduler()

/** Et navnekort og navnet på samme enzym, begge tellende, i temaet til navnet. */
const pair = (() => {
  for (const task of stairs.tasks.values()) {
    if (!task.key.startsWith('card:enzyme-of:') || !task.counts) continue
    const enzyme = context.enzymeOfReaction?.(task.key.slice('card:enzyme-of:'.length))
    const name = enzyme ? `map:name:enzyme:${enzyme}` : ''
    const nameTask = stairs.tasks.get(name)
    if (nameTask?.counts) return { card: task.key, name, areaId: nameTask.areaId }
  }
  return null
})()

describe('søskenregelen i en temaøkt (SPEC 5.2)', () => {
  test('riktig navn i trinn 2 regner det forfalte navnekortet som repetert i dag', () => {
    expect(pair).not.toBeNull()
    const store = createQuizProgressStore(memoryStorage(), { listen: false })
    const learnedOn = new Date(2026, 10, 1, 12)
    // Kortet er lært for lenge siden og har forfalt.
    store.card(
      pair!.card,
      (previous) => scheduler.grade(previous, 'good', learnedOn),
      'good',
      learnedOn,
    )
    const now = new Date(2026, 10, 21, 12)
    expect(isDue(store.saved.cards[pair!.card], now)).toBe(true)
    // En temaøkt i trinn 2 (ikke dagens repetisjon) har navnet.
    const session = buildRound(stairs, store.saved, pair!.areaId, 'C', now, 1)
    expect(session?.review).toBeUndefined()
    // Navnet lagres riktig, som RecallTask gjør, og søskenregelen gir kortet `good`.
    store.answer({ [pair!.name]: 1 }, now)
    const credited = creditNameSiblings(pair!.name, stairs, store, now, context, scheduler)
    expect(credited).toContain(pair!.card)
    const state = store.saved.cards[pair!.card]
    expect(isDue(state, now)).toBe(false)
    expect(store.saved.results[pair!.card].history.at(-1)).toEqual({ d: dayKey(now), s: 1 })
    // Kortet står ikke i dagens repetisjon samme dag.
    expect(dueReviewTasks(stairs, store.saved, now, context).map((t) => t.key)).not.toContain(
      pair!.card,
    )
    // Et kort som ikke har forfalt, får ingen karakter.
    expect(creditNameSiblings(pair!.name, stairs, store, now, context, scheduler)).toEqual([])
  })
})
