// Merket for en åpen økt (OPEN_SESSION_KEY i sessionStorage) fjernes når oppsummeringen står.
// Ellers sa kartet «Økten ble avsluttet da siden ble lastet på nytt» etter en omlasting på
// oppsummeringen, der alt alt er lagret (kontrollen av Ø8).
import { beforeAll, describe, expect, test } from 'vitest'
import type { Session } from '../src/quiz/session'

function memory(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

const session = (at: number, items: number, chunk = 0, chunks = 1) =>
  ({
    areaId: 'area-x',
    items: Array.from({ length: items }, (_, i) => ({ key: `k${i}` })),
    at,
    chunk,
    chunks: Array.from({ length: chunks }, () => ({})),
  }) as unknown as Session

let mod: typeof import('../src/quiz/practice.svelte')
let store: Storage

beforeAll(async () => {
  store = memory()
  ;(globalThis as { window?: unknown }).window = {
    sessionStorage: store,
    localStorage: memory(),
  }
  mod = await import('../src/quiz/practice.svelte')
})

describe('merket for en åpen økt', () => {
  test('står mens oppgavene går, og fjernes når oppsummeringen står', () => {
    const { practice, OPEN_SESSION_KEY } = mod
    practice.start(session(0, 2))
    expect(store.getItem(OPEN_SESSION_KEY)).not.toBeNull()
    practice.update(session(1, 2))
    expect(store.getItem(OPEN_SESSION_KEY)).not.toBeNull()
    // Siste oppgave besvart: oppsummeringen står, ingenting kan gå tapt.
    practice.update(session(2, 2))
    expect(store.getItem(OPEN_SESSION_KEY)).toBeNull()
    practice.end()
  })

  test('en ferdig bolk med flere bolker igjen regnes fortsatt som åpen', () => {
    const { practice, OPEN_SESSION_KEY } = mod
    practice.start(session(0, 2, 0, 2))
    practice.update(session(2, 2, 0, 2))
    expect(store.getItem(OPEN_SESSION_KEY)).not.toBeNull()
    practice.update(session(2, 2, 1, 2))
    expect(store.getItem(OPEN_SESSION_KEY)).toBeNull()
    practice.end()
  })
})
