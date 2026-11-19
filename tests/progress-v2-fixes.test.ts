// Rettelser etter gjennomgangen av Øv-lagringen versjon 2 (m2, m4, m5).
import { describe, expect, test } from 'vitest'
import { dayKey } from '../src/quiz/days'
import { emptyProgress, PROGRESS_BACKUP_KEY, PROGRESS_STORAGE_KEY } from '../src/quiz/progress'
import { ProgressSession, RESET_MESSAGES } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { createFsrsScheduler } from '../src/quiz/scheduler'

function at(day: number, hour = 9, minute = 0): Date {
  return new Date(2026, 10, day, hour, minute)
}

interface FakeStorage extends KeyValueStorage {
  data: Map<string, string>
  failWrites: Set<string>
  failRemove: boolean
}

function fakeStorage(initial: Record<string, string> = {}): FakeStorage {
  const data = new Map(Object.entries(initial))
  const storage: FakeStorage = {
    data,
    failWrites: new Set(),
    failRemove: false,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (storage.failWrites.has(key)) {
        throw new DOMException('Lagringen er full', 'QuotaExceededError')
      }
      data.set(key, value)
    },
    removeItem: (key) => {
      if (storage.failRemove) throw new DOMException('Nei', 'SecurityError')
      data.delete(key)
    },
  }
  return storage
}

function session(storage: KeyValueStorage | null): ProgressSession {
  const s = new ProgressSession(storage)
  s.load()
  return s
}

// B1 (innstillingene beholder identiteten) testes i progress-store.svelte.test.ts.

describe('m2: nullstilling sier fra når den ikke ble gjort', () => {
  test('sperret lagring og kopien går ikke: ingenting slettes, og meldingen sier det', () => {
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: '{ikke json' })
    storage.failWrites.add(PROGRESS_BACKUP_KEY)
    const s = session(storage)
    expect(s.blocked).not.toBeNull()
    const outcome = s.reset()
    expect(outcome.ok).toBe(false)
    expect(outcome.message).toBe(RESET_MESSAGES.refused)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe('{ikke json')
  })

  test('nettleseren tar ikke imot slettingen', () => {
    const storage = fakeStorage()
    const s = session(storage)
    s.answer({ 'q:q-a': 1 }, at(19))
    storage.failRemove = true
    const outcome = s.reset()
    expect(outcome.ok).toBe(false)
    expect(outcome.message).toBe(RESET_MESSAGES.notSaved)
  })

  test('vanlig nullstilling', () => {
    const storage = fakeStorage()
    const s = session(storage)
    s.answer({ 'q:q-a': 1 }, at(19))
    expect(s.reset()).toEqual({ ok: true, message: RESET_MESSAGES.done })
    expect(storage.data.has(PROGRESS_STORAGE_KEY)).toBe(false)
  })

  test('Øv-siden viser meldingen fra nullstillingen', async () => {
    const { readFileSync } = await import('node:fs')
    const source = readFileSync(new URL('../src/quiz/ui/Overview.svelte', import.meta.url), 'utf8')
    expect(source).toContain('quizProgress.reset().message')
    expect(source).not.toContain("'All fremdrift i Øv er slettet.'")
  })
})

describe('m4: eksportfilen har datoen for eksporten', () => {
  test('lastBackup står i filen som eksporteres', () => {
    const storage = fakeStorage()
    const s = session(storage)
    s.answer({ 'q:q-a': 1 }, at(19))
    const text = s.backupText(at(19, 12))
    const exported = JSON.parse(text) as { settings: { lastBackup: string } }
    expect(exported.settings.lastBackup).toBe(dayKey(at(19)))
    expect(s.progress.settings.lastBackup).toBe(dayKey(at(19)))
    const stored = JSON.parse(storage.data.get(PROGRESS_STORAGE_KEY) ?? '{}') as {
      settings: { lastBackup: string }
    }
    expect(stored.settings.lastBackup).toBe(dayKey(at(19)))
  })

  test('en importert eksport flytter ikke «sist eksportert» bakover', () => {
    const storage = fakeStorage()
    const s = session(storage)
    s.answer({ 'q:q-a': 1 }, at(19))
    const text = s.backupText(at(19, 12))
    s.importText(text, at(19, 13))
    expect(s.progress.settings.lastBackup).toBe(dayKey(at(19)))
  })
})

describe('m5: en fane med gammel tilstand vurderer kortet fra det som er lagret', () => {
  test('to faner svarer på samme kort', () => {
    const storage = fakeStorage()
    const a = session(storage)
    const b = session(storage)
    const scheduler = createFsrsScheduler()
    const regrade = (previous: Parameters<typeof scheduler.grade>[0]) =>
      scheduler.grade(previous, 'good', at(19))
    a.card('card:enzyme-of:hexokinase', regrade, 1, at(19))
    const second = b.card('card:enzyme-of:hexokinase', regrade, 1, at(19, 9, 5))
    expect(second.reps).toBe(2)
    const stored = JSON.parse(storage.data.get(PROGRESS_STORAGE_KEY) ?? '{}') as {
      cards: Record<string, { reps: number }>
      days: Record<string, { newCards: number }>
    }
    expect(stored.cards['card:enzyme-of:hexokinase'].reps).toBe(2)
    // Kortet var nytt bare for den første fanen.
    expect(stored.days[dayKey(at(19))].newCards).toBe(1)
  })

  test('et nytt kort teller som nytt', () => {
    const s = session(fakeStorage())
    const scheduler = createFsrsScheduler()
    s.card('card:x', (previous) => scheduler.grade(previous, 'good', at(19)), 1, at(19))
    expect(s.progress.days[dayKey(at(19))].newCards).toBe(1)
    expect(emptyProgress().cards).toEqual({})
  })
})
