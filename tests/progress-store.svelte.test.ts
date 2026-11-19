// Fremdriften som Svelte-tilstand, kjørt med Sveltes kjøretid for nettleseren (se
// tests/env/client.ts), slik at $effect kjører som på siden.
//
// B1 i gjennomgangen av Øv-lagringen versjon 2: fanene «Hva skjer når», «Forklar kort» og
// «Knutepunkter» bygger køen på nytt når `quizProgress.settings` endres. Et svar må derfor
// ikke gi nye innstillinger, ellers forsvinner tilbakemeldingen etter «Sjekk».
import { flushSync } from 'svelte'
import { describe, expect, test } from 'vitest'
import { createQuizProgressStore, type QuizProgress } from '../src/quiz/progress.svelte'
import type { KeyValueStorage } from '../src/quiz/progressStorage'

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** Teller hvor mange ganger en effekt som leser `settings`, kjører. */
function watchSettings(store: QuizProgress): { runs: () => number; stop: () => void } {
  let runs = 0
  const stop = $effect.root(() => {
    $effect(() => {
      void store.settings
      runs += 1
    })
  })
  flushSync()
  return { runs: () => runs, stop }
}

const at = (hour: number) => new Date(2026, 10, 19, hour)

describe('innstillingene i Øv-tilstanden', () => {
  test('et svar, et kort og et nytt svar gir ingen ny kjøring', () => {
    const store = createQuizProgressStore(memoryStorage(), { listen: false })
    const watch = watchSettings(store)
    store.answer({ 'regitem:acetyl-coa:area-glycolysis': 0.5, 'reg:a:b': 1 }, at(9))
    flushSync()
    store.answer({ 'hub:pyruvate': 1 }, at(10))
    flushSync()
    watch.stop()
    expect(watch.runs()).toBe(1)
  })

  test('en endret innstilling gir en ny kjøring', () => {
    const store = createQuizProgressStore(memoryStorage(), { listen: false })
    const watch = watchSettings(store)
    store.setSettings({ dailyGoal: store.settings.dailyGoal + 5 })
    flushSync()
    // Samme verdi en gang til endrer ingenting.
    store.setSettings({ dailyGoal: store.settings.dailyGoal })
    flushSync()
    watch.stop()
    expect(watch.runs()).toBe(2)
  })
})
