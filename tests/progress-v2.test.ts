// Lagring versjon 2 (SPEC 5.4–5.6, etappe Ø1): formatet, overgangen fra versjon 1 med
// kopi først og uten forfallsbølge, eksport og import, og lagringen når nettleseren
// svikter (ødelagt tekst, full lagring, privat modus, to faner).
import { describe, expect, test } from 'vitest'
import { loadCatalog } from '../src/quiz/catalog'
import { dayKey, startOfDay } from '../src/quiz/days'
import {
  addMinutes,
  checkImport,
  emptyProgress,
  exportProgress,
  IMPORT_MESSAGES,
  importSummary,
  markExampleShown,
  markRoundReached,
  markStairDay,
  markStepPassed,
  MAX_SET_RESULTS,
  parseProgress,
  type Progress,
  PROGRESS_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  PROGRESS_V1_BACKUP_KEY,
  PROGRESS_VERSION,
  recordAnswers,
  recordCard,
  recordJourney,
  recordSet,
  recordShown,
  serializeProgress,
  stairProgressOf,
  withSettings,
} from '../src/quiz/progress'
import {
  MIGRATION_SPREAD_DAYS,
  migrateV1ToV2,
  regitemFromRows,
  replay,
} from '../src/quiz/progressMigration'
import {
  clearProgress,
  type KeyValueStorage,
  loadProgress,
  saveProgress,
  unblockForImport,
} from '../src/quiz/progressStorage'
import { gradeOf, reviewFamilyOf } from '../src/quiz/review'
import {
  createFsrsScheduler,
  createTaskScheduler,
  type Scheduler,
  type SrsState,
} from '../src/quiz/scheduler'
import { taskValue } from '../src/quiz/stair'

const catalog = loadCatalog()
const regulationItems = new Map(
  catalog.regulation.map((item) => [item.id, item.rows.map((row) => row.key)]),
)
const scheduler = createFsrsScheduler()
/** Planleggeren for alt som ikke er kort (uten korttidstrinn, se review M1). */
const tasks = createTaskScheduler()

/** Migreringsdagen i testene: torsdag i moduluke 14. */
const MIGRATION_NOW = new Date(2026, 10, 19, 8, 30)

/* ---------- falsk lagring ---------- */

interface FakeStorage extends KeyValueStorage {
  data: Map<string, string>
  /** Nøkler der skriving kaster (full lagring). */
  failWrites: Set<string>
  /** Antall skrivinger som går før alle skrivinger kaster. */
  writesLeft: number
}

function fakeStorage(initial: Record<string, string> = {}): FakeStorage {
  const data = new Map(Object.entries(initial))
  const storage: FakeStorage = {
    data,
    failWrites: new Set(),
    writesLeft: Number.POSITIVE_INFINITY,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (storage.failWrites.has(key) || storage.writesLeft <= 0) {
        throw new DOMException('Lagringen er full', 'QuotaExceededError')
      }
      storage.writesLeft -= 1
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
  return storage
}

/** Som privat modus i eldre Safari, eller blokkerte data: all tilgang kaster. */
const deniedStorage: KeyValueStorage = {
  getItem: () => {
    throw new DOMException('Ingen tilgang', 'SecurityError')
  },
  setItem: () => {
    throw new DOMException('Ingen tilgang', 'SecurityError')
  },
  removeItem: () => {
    throw new DOMException('Ingen tilgang', 'SecurityError')
  },
}

/* ---------- en realistisk versjon 1-fil ---------- */

function at(day: number, hour = 9): Date {
  return new Date(2026, 10, day, hour)
}

interface V1Result {
  n: number
  history: { d: string; s: number }[]
}

/**
 * Fremdrift slik versjon 1 lagret den etter halvannen uke med øving (9.–18. november):
 * kort med FSRS-tilstand, spørsmål, knutepunkter, kartnavn og kartfunn, «Hva skjer når»-rader,
 * flere forsøk samme dag, innstillinger med filtre, dagslogg og milepæler. Id-ene er ekte.
 */
function v1Fixture(): {
  text: string
  data: Record<string, unknown>
  cards: Record<string, SrsState>
  replayable: string[]
  regItem: { id: string; rows: string[] }
} {
  const results: Record<string, V1Result> = {}
  const cards: Record<string, SrsState> = {}
  const push = (key: string, day: number, s: number): void => {
    const previous = results[key] ?? { n: 0, history: [] }
    results[key] = {
      n: previous.n + 1,
      history: [...previous.history, { d: dayKey(at(day)), s }].slice(-6),
    }
  }

  // Kort: planlagt med FSRS, som i versjon 1.
  for (const [index, card] of catalog.cards.slice(0, 24).entries()) {
    let state: SrsState | undefined
    for (const day of [9, 11, 15]) {
      const grade = (index + day) % 5 === 0 ? 'again' : 'good'
      state = scheduler.grade(state, grade, at(day))
      push(card.id, day, grade === 'good' ? 1 : 0)
    }
    cards[card.id] = state as SrsState
  }

  // Spørsmål, knutepunkter og kartnavn: bare resultater i versjon 1. Mange er øvd tidlig,
  // så etter avspillingen har de forfalt samtidig: det er bølgen spredningen skal hindre.
  const replayable: string[] = []
  for (const [index, question] of catalog.questions.slice(0, 30).entries()) {
    const key = `q:${question.id}`
    push(key, 9, index % 3 === 0 ? 0.5 : 1)
    push(key, 9, 1) // gjentakelse samme dag
    push(key, 10, index % 4 === 0 ? 0.75 : 1)
    replayable.push(key)
  }
  for (const hub of catalog.hubs.slice(0, 8)) {
    push(hub.key, 9, 0.8)
    push(hub.key, 10, 1)
    replayable.push(hub.key)
  }
  const names = catalog.mapPrompts.filter((prompt) => prompt.mode === 'name').slice(0, 20)
  for (const [index, prompt] of names.entries()) {
    push(prompt.key, 9, index % 5 === 0 ? 0 : 1)
    push(prompt.key, 9, 1)
    replayable.push(prompt.key)
  }
  for (const prompt of catalog.mapPrompts.filter((p) => p.mode === 'find').slice(0, 5)) {
    push(prompt.key, 10, 1)
  }

  // «Hva skjer når»: radene besvares sammen. Første rad har ett forsøk mer (pensumfilteret).
  const item = catalog.regulation.find((candidate) => candidate.rows.length >= 2)
  if (!item) throw new Error('Innholdet har ingen reguleringsoppgave med to rader')
  const rows = item.rows.map((row) => row.key)
  push(rows[0], 9, 1)
  for (const day of [10, 12, 16]) {
    for (const [index, row] of rows.entries()) push(row, day, day === 12 && index === 1 ? 0 : 1)
  }
  replayable.push(item.id)

  const data = {
    version: 1,
    scheduler: 'fsrs',
    results,
    cards,
    days: {
      '2026-11-09': { done: 40, newCards: 10, goal: 20 },
      '2026-11-10': { done: 22, newCards: 4, goal: 20 },
      '2026-11-15': { done: 18, newCards: 0, goal: 20 },
      '2026-11-16': { done: 6, newCards: 0, goal: 20 },
    },
    settings: {
      dailyGoal: 20,
      newPerDay: 10,
      uptoWeek: 14,
      repeatedOnly: true,
      area: 'area-glycolysis',
      lastBackup: '2026-11-10',
    },
    milestones: { 'ms:hubs:all': '2026-11-10' },
  }
  return {
    text: JSON.stringify(data),
    data,
    cards: structuredClone(cards),
    replayable,
    regItem: { id: item.id, rows },
  }
}

const options = { now: MIGRATION_NOW, regulationItems }

/* ---------- repetisjonsoppgaver ---------- */

describe('hva en repetisjonsoppgave er (SPEC 5.2)', () => {
  test('familien leses av nøkkelen; map:find og radene er ikke repetisjonsoppgaver', () => {
    expect(reviewFamilyOf('card:enzyme-of:pfk1')).toBe('card')
    expect(reviewFamilyOf('map:name:enzyme:pfk1')).toBe('map-name')
    expect(reviewFamilyOf('regitem:amp:area-glycolysis')).toBe('regitem')
    expect(reviewFamilyOf('q:q-a')).toBe('question')
    expect(reviewFamilyOf('hub:pyruvate')).toBe('hub')
    expect(reviewFamilyOf('map:find:enzyme:pfk1')).toBeNull()
    expect(reviewFamilyOf('reg:amp:pfk1')).toBeNull()
    expect(reviewFamilyOf('journey:glycolysis:1')).toBeNull()
  })

  test('alt under kravet er again; hard er riktig med møye', () => {
    expect([1, 0.5, 0].map((s) => gradeOf('card', s))).toEqual(['good', 'hard', 'again'])
    expect(gradeOf('map-name', 1)).toBe('good')
    expect(gradeOf('map-name', 1, { abbreviated: true })).toBe('hard')
    expect(gradeOf('map-name', 0)).toBe('again')
    expect(gradeOf('regitem', 1, { justified: true })).toBe('good')
    expect(gradeOf('regitem', 1)).toBe('hard')
    expect(gradeOf('regitem', 0.75, { justified: true })).toBe('again')
    for (const family of ['question', 'hub'] as const) {
      expect([1, 0.8, 0.99, 0.79].map((s) => gradeOf(family, s))).toEqual([
        'good',
        'hard',
        'hard',
        'again',
      ])
    }
  })
})

/* ---------- registrering i versjon 2 ---------- */

describe('registrering i versjon 2', () => {
  const now = at(19)

  test('alle repetisjonsoppgaver får tilstand; gjentakelsen går til planleggeren, ikke historikken', () => {
    let progress = recordAnswers(emptyProgress(), { 'q:q-a': 0.5, 'hub:pyruvate': 1 }, now)
    expect(progress.cards['q:q-a']).toEqual(tasks.grade(undefined, 'again', now))
    expect(progress.cards['hub:pyruvate']).toEqual(tasks.grade(undefined, 'good', now))
    const later = new Date(now.getTime() + 10 * 60_000)
    progress = recordAnswers(progress, { 'q:q-a': 1 }, later)
    expect(progress.results['q:q-a']).toEqual({ n: 2, history: [{ d: '2026-11-19', s: 0.5 }] })
    expect(progress.cards['q:q-a']).toEqual(
      tasks.grade(tasks.grade(undefined, 'again', now), 'good', later),
    )
  })

  test('regitem uten begrunnelse er hard; med «Hadde den» good; rader får ingen tilstand', () => {
    const scores = { 'regitem:amp:area-glycolysis': 1, 'reg:amp:pfk1': 1 }
    const plain = recordAnswers(emptyProgress(), scores, now)
    expect(plain.cards['regitem:amp:area-glycolysis']).toEqual(tasks.grade(undefined, 'hard', now))
    expect(plain.cards['reg:amp:pfk1']).toBeUndefined()
    const justified = recordAnswers(emptyProgress(), scores, now, {
      'regitem:amp:area-glycolysis': { justified: true },
    })
    expect(justified.cards['regitem:amp:area-glycolysis']).toEqual(
      tasks.grade(undefined, 'good', now),
    )
    // Oppgaven og radene er én besvarelse mot dagsmålet.
    expect(plain.days['2026-11-19'].done).toBe(1)
  })

  test('map:find lagres ikke, men teller fortsatt mot dagsmålet', () => {
    const progress = recordAnswers(emptyProgress(), { 'map:find:enzyme:pfk1': 1 }, now)
    expect(progress.results).toEqual({})
    expect(progress.cards).toEqual({})
    expect(progress.days['2026-11-19'].done).toBe(1)
  })

  test('map:name husker første dag hele navnet ble skrevet', () => {
    let progress = recordAnswers(emptyProgress(), { 'map:name:enzyme:pfk1': 1 }, at(17), {
      'map:name:enzyme:pfk1': { abbreviated: true },
    })
    expect(progress.results['map:name:enzyme:pfk1'].full).toBeUndefined()
    progress = recordAnswers(progress, { 'map:name:enzyme:pfk1': 1 }, at(18), {
      'map:name:enzyme:pfk1': { fullName: true },
    })
    progress = recordAnswers(progress, { 'map:name:enzyme:pfk1': 1 }, at(19), {
      'map:name:enzyme:pfk1': { fullName: true },
    })
    expect(progress.results['map:name:enzyme:pfk1'].full).toBe('2026-11-18')
  })

  test('stikkord vist utenom et forsøk lagres i shown, også før første forsøk', () => {
    let progress = recordShown(emptyProgress(), 'q:q-a', at(15))
    expect(progress.results['q:q-a']).toEqual({ n: 0, history: [], shown: '2026-11-15' })
    progress = recordAnswers(progress, { 'q:q-a': 1 }, at(18))
    expect(progress.results['q:q-a']).toEqual({
      n: 1,
      history: [{ d: '2026-11-18', s: 1 }],
      shown: '2026-11-15',
    })
    expect(parseProgress(serializeProgress(progress)).progress).toEqual(progress)
  })

  test('trapp: bare første beståtte dag, høyeste runde, sett og vist', () => {
    let progress = markStepPassed(emptyProgress(), 'area-glycolysis', 1, at(12))
    progress = markStepPassed(progress, 'area-glycolysis', 1, at(14))
    progress = markRoundReached(progress, 'area-glycolysis', 2, 'B')
    progress = markRoundReached(progress, 'area-glycolysis', 2, 'A')
    progress = markRoundReached(progress, 'area-glycolysis', 3, 'A')
    progress = markStairDay(progress, 'area-glycolysis', 'seen', at(12))
    progress = markStairDay(progress, 'area-glycolysis', 'pretest', at(13))
    progress = markExampleShown(progress, 'area-glycolysis', 4, at(13))
    expect(progress.stairs['area-glycolysis']).toEqual({
      passed: { 1: '2026-11-12' },
      round: { 2: 'B', 3: 'A' },
      seen: '2026-11-12',
      pretest: '2026-11-13',
      example: { 4: '2026-11-13' },
    })
    expect(stairProgressOf(progress, 'area-glycolysis').passed).toEqual({ 1: '2026-11-12' })
    expect(stairProgressOf(progress, 'area-pdh-tca').passed).toEqual({})
  })

  test('sett husker de siste resultatene, reisen siste svar, dagen anslåtte minutter', () => {
    let progress = emptyProgress()
    for (let day = 1; day <= MAX_SET_RESULTS + 2; day += 1) {
      progress = recordSet(progress, 'gjengangere', { points: day, max: 20, minutes: 30 }, at(day))
    }
    expect(progress.sets.gjengangere).toHaveLength(MAX_SET_RESULTS)
    expect(progress.sets.gjengangere[0]).toEqual({
      d: '2026-11-03',
      points: 3,
      max: 20,
      minutes: 30,
    })
    progress = recordJourney(progress, 'journey:glycolysis:3', false, at(10))
    progress = recordJourney(progress, 'journey:glycolysis:3', true, at(11))
    expect(progress.journey).toEqual({ 'journey:glycolysis:3': { d: '2026-11-11', ok: true } })
    progress = addMinutes(progress, 4.5, at(11))
    progress = addMinutes(progress, 3, at(11))
    expect(progress.days['2026-11-11'].min).toBe(7.5)
    expect(parseProgress(serializeProgress(progress))).toEqual({
      progress,
      status: 'ok',
      dropped: 0,
    })
  })
})

/* ---------- overgangen fra versjon 1 ---------- */

describe('overgang fra versjon 1 (SPEC 5.5)', () => {
  test('en realistisk versjon 1-fil leses som versjon 2', () => {
    const fixture = v1Fixture()
    const parsed = parseProgress(fixture.text, options)
    expect(parsed.status).toBe('migrated')
    expect(parsed.migratedFrom).toBe(1)
    expect(parsed.dropped).toBe(0)
    expect(parsed.progress.version).toBe(PROGRESS_VERSION)
    expect(parsed.progress.stairs).toEqual({})
    expect(parsed.progress.sets).toEqual({})
    expect(parsed.progress.journey).toEqual({})
    // Punkt 7: filtrene og milepælene står; de nye innstillingene får standard.
    expect(parsed.progress.settings).toEqual({
      ...(fixture.data.settings as object),
      minutesPerDay: 15,
      masteryOnMap: false,
    })
    expect(parsed.progress.milestones).toEqual({ 'ms:hubs:all': '2026-11-10' })
    expect(parsed.progress.days).toEqual(fixture.data.days)
  })

  test('punkt 2: kortene beholder tilstanden og forfallet sitt uendret', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    for (const [key, state] of Object.entries(fixture.cards)) {
      expect(progress.cards[key], key).toEqual(state)
    }
  })

  test('punkt 3: ett innslag per dag, det første forsøket den dagen', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    const key = fixture.replayable[0] // q, øvd to ganger 9.11. og én gang 10.11.
    expect(progress.results[key]).toEqual({
      n: 3,
      history: [
        { d: '2026-11-09', s: 0.5 },
        { d: '2026-11-10', s: 0.75 },
      ],
    })
    for (const result of Object.values(progress.results)) {
      const days = result.history.map((attempt) => attempt.d)
      expect(new Set(days).size).toBe(days.length)
    }
  })

  test('punkt 4: q, hub og map:name får tilstand ved avspilling kl. 12 hver dag', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    for (const key of fixture.replayable) expect(progress.cards[key], key).toBeDefined()
    const key = fixture.replayable[0]
    const expected = replay(key, progress.results[key].history, tasks)
    // Det som er spredt, har bare fått nytt forfall.
    expect({ ...progress.cards[key], due: '' }).toEqual({ ...expected, due: '' })
    expect(progress.cards[key].lastReview).toBe(new Date(2026, 10, 10, 12).toISOString())
  })

  test('punkt 5: regitem bygges av radene over den korteste felles halen', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    // Rad 0 har forsøk 9., 10., 12. og 16.; de andre 10., 12. og 16. Felles hale = 3.
    const share = (fixture.regItem.rows.length - 1) / fixture.regItem.rows.length
    expect(progress.results[fixture.regItem.id]).toEqual({
      n: 3,
      history: [
        { d: '2026-11-10', s: 1 },
        { d: '2026-11-12', s: share },
        { d: '2026-11-16', s: 1 },
      ],
    })
    expect(progress.cards[fixture.regItem.id]).toBeDefined()
    // Radene står, med sin egen historikk.
    expect(progress.results[fixture.regItem.rows[0]].history).toHaveLength(4)
    // Uten koblingen fra innholdet bygges ingen regitem.
    const bare = parseProgress(fixture.text, { now: MIGRATION_NOW })
    expect(bare.progress.results[fixture.regItem.id]).toBeUndefined()
  })

  test('regitemFromRows: ingen besvarte rader gir ingenting', () => {
    expect(regitemFromRows([])).toBeNull()
  })

  test('punkt 6: ingen forfallsbølge, det som har forfalt spres over sju dager', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    const today = startOfDay(MIGRATION_NOW).getTime()
    const perDay = new Map<number, string[]>()
    let spread = 0
    for (const key of fixture.replayable) {
      const due = new Date(progress.cards[key].due).getTime()
      // Tidligst migreringsdagen.
      expect(due, key).toBeGreaterThanOrEqual(today)
      const offset = Math.round((due - today) / 86_400_000)
      if (offset < MIGRATION_SPREAD_DAYS && due === startOfDay(MIGRATION_NOW, offset).getTime()) {
        spread += 1
        perDay.set(offset, [...(perDay.get(offset) ?? []), key])
      }
    }
    // Uten spredning ville alle disse forfalt i dag.
    expect(spread).toBeGreaterThan(MIGRATION_SPREAD_DAYS * 2)
    const cap = Math.ceil(spread / MIGRATION_SPREAD_DAYS)
    expect([...perDay.keys()].sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
    for (const keys of perDay.values()) expect(keys.length).toBeLessThanOrEqual(cap)
    // Fast rekkefølge: sortert på nøkkel, så de tidligste nøklene kommer først.
    const order = [...perDay.entries()]
      .sort(([a], [b]) => a - b)
      .flatMap(([, keys]) => [...keys].sort())
    expect(order).toEqual([...order].sort())
    // I dag er bare den første delen forfalt.
    const dueNow = fixture.replayable.filter(
      (key) => new Date(progress.cards[key].due).getTime() <= MIGRATION_NOW.getTime(),
    )
    expect(dueNow.length).toBeLessThanOrEqual(cap)
  })

  test('punkt 8: map:find-resultatene blir liggende ulest, uten tilstand', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    const finds = Object.keys(progress.results).filter((key) => key.startsWith('map:find:'))
    expect(finds).toHaveLength(5)
    for (const key of finds) expect(progress.cards[key]).toBeUndefined()
  })

  test('trappen regner på de migrerte resultatene', () => {
    const fixture = v1Fixture()
    const { progress } = parseProgress(fixture.text, options)
    const key = fixture.replayable[1]
    const value = taskValue(progress.results[key], progress.cards[key], MIGRATION_NOW)
    expect(value).toBeGreaterThan(0)
  })

  test('overgangen er idempotent: to ganger gir det samme, og versjon 2 leses urørt', () => {
    const fixture = v1Fixture()
    const once = parseProgress(fixture.text, options)
    const twice = parseProgress(fixture.text, options)
    expect(twice).toEqual(once)
    const again = parseProgress(serializeProgress(once.progress), {
      ...options,
      now: new Date(2026, 11, 1),
    })
    expect(again).toEqual({ progress: once.progress, status: 'ok', dropped: 0 })
    // Selve overgangsfunksjonen endrer ikke innputten.
    const data = structuredClone(fixture.data)
    migrateV1ToV2(data, { now: MIGRATION_NOW, scheduler, regulationItems })
    expect(data).toEqual(fixture.data)
  })

  test('ødelagte innføringer i versjon 1 forkastes én og én; overgangen kaster ikke', () => {
    const fixture = v1Fixture()
    const data = structuredClone(fixture.data) as Record<string, Record<string, unknown>>
    data.results['q:q-ødelagt'] = { n: 1, history: [{ d: 'i går', s: 1 }] }
    data.results['hub:halv'] = { n: 2 }
    data.cards['card:halv:kort'] = { due: '2026-11-20T00:00:00.000Z' }
    data.cards['q:ikke-objekt'] = 'tekst'
    const parsed = parseProgress(JSON.stringify(data), options)
    expect(parsed.status).toBe('repaired')
    expect(parsed.dropped).toBe(4)
    expect(parsed.progress.results['q:q-ødelagt']).toBeUndefined()
    // Resten er ført over som vanlig.
    expect(Object.keys(parsed.progress.cards)).toEqual(
      expect.arrayContaining([...Object.keys(fixture.cards), ...fixture.replayable]),
    )
    for (const broken of [
      { version: 1, results: 'ikke et objekt', cards: [] },
      { version: 1, settings: null, days: { '2026-11-01': 'x' } },
    ]) {
      expect(() => parseProgress(JSON.stringify(broken), options)).not.toThrow()
      expect(parseProgress(JSON.stringify(broken), options).status).toBe('repaired')
    }
  })
})

/* ---------- lagringen ---------- */

describe('lagringen: kopi først, avbrudd og feil', () => {
  test('versjon 1 kopieres urørt til …:v1 før versjon 2 skrives', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: fixture.text })
    const writes: string[] = []
    const setItem = storage.setItem
    storage.setItem = (key, value) => {
      writes.push(key)
      setItem(key, value)
    }
    const outcome = loadProgress(storage, options)
    expect(outcome.status).toBe('migrated')
    expect(outcome.blocked).toBeNull()
    expect(writes).toEqual([PROGRESS_V1_BACKUP_KEY, PROGRESS_STORAGE_KEY])
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe(fixture.text)
    const stored = JSON.parse(storage.data.get(PROGRESS_STORAGE_KEY) ?? '') as Progress
    expect(stored.version).toBe(2)
    expect(stored).toEqual(outcome.progress)
  })

  test('kopien overskrives aldri', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({
      [PROGRESS_STORAGE_KEY]: fixture.text,
      [PROGRESS_V1_BACKUP_KEY]: '{"version":1,"eldre":"kopi"}',
    })
    loadProgress(storage, options)
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe('{"version":1,"eldre":"kopi"}')
  })

  test('avbrutt mellom kopien og skrivingen: neste lesing fullfører, og kopien står', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: fixture.text })
    storage.writesLeft = 1 // kopien går, versjon 2 gjør det ikke
    const first = loadProgress(storage, options)
    expect(first.storageFailed).toBe(true)
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe(fixture.text)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(fixture.text)
    storage.writesLeft = Number.POSITIVE_INFINITY
    const second = loadProgress(storage, options)
    expect(second.status).toBe('migrated')
    expect(second.progress).toEqual(first.progress)
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe(fixture.text)
    // Tredje gang er det versjon 2, og ingenting migreres.
    expect(loadProgress(storage, options).status).toBe('ok')
  })

  test('går ikke kopien, skrives det ikke over versjon 1', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: fixture.text })
    storage.failWrites.add(PROGRESS_V1_BACKUP_KEY)
    const outcome = loadProgress(storage, options)
    expect(outcome.blocked).toBe('backup-failed')
    expect(outcome.progress.cards).toEqual(parseProgress(fixture.text, options).progress.cards)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(fixture.text)
  })

  test('en overgang som feiler, lar versjon 1 stå urørt og brukbar', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: fixture.text })
    const broken: Scheduler = {
      id: 'ødelagt',
      grade: () => {
        throw new Error('feil i planleggeren')
      },
      preview: () => {
        throw new Error('feil i planleggeren')
      },
    }
    const failed = loadProgress(storage, { ...options, scheduler: broken })
    expect(failed.status).toBe('migration-failed')
    expect(failed.blocked).toBe('migration-failed')
    expect(failed.progress).toEqual(emptyProgress())
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(fixture.text)
    expect(storage.data.has(PROGRESS_V1_BACKUP_KEY)).toBe(false)
    // Med en planlegger som virker, går overgangen som vanlig etterpå.
    const fixed = loadProgress(storage, options)
    expect(fixed.status).toBe('migrated')
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe(fixture.text)
  })

  test('import over sperret versjon 1 tar vare på den først', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: fixture.text })
    expect(unblockForImport(storage, 'migration-failed')).toBe(true)
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe(fixture.text)
    storage.data.delete(PROGRESS_V1_BACKUP_KEY)
    storage.failWrites.add(PROGRESS_V1_BACKUP_KEY)
    expect(unblockForImport(storage, 'backup-failed')).toBe(false)
    expect(unblockForImport(storage, null)).toBe(true)
  })

  test('ødelagt JSON kaster ikke: tom fremdrift, og teksten tas vare på', () => {
    for (const text of ['{', '{"version":2,"results":', 'null', '[1,2]', '{"version":"2"}']) {
      const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: text })
      const outcome = loadProgress(storage, options)
      expect(outcome.status, text).toBe('invalid')
      expect(outcome.progress).toEqual(emptyProgress())
      expect(storage.data.get(PROGRESS_BACKUP_KEY)).toBe(text)
    }
  })

  test('delvise objekter i versjon 2: ugyldige innføringer forkastes, resten står', () => {
    let progress = recordAnswers(emptyProgress(), { 'q:q-a': 1 }, at(18))
    progress = markStepPassed(progress, 'area-glycolysis', 1, at(18))
    progress = recordSet(progress, 'gjengangere', { points: 12, max: 20 }, at(18))
    progress = recordJourney(progress, 'journey:glycolysis:1', true, at(18))
    const damaged = JSON.parse(serializeProgress(progress)) as Record<
      string,
      Record<string, unknown>
    >
    damaged.stairs['area-pdh-tca'] = { passed: { 5: '2026-11-18' } }
    damaged.stairs['Med Kolon:x'] = { passed: {} }
    damaged.sets['for-mange-poeng'] = [{ d: '2026-11-18', points: 30, max: 20 }]
    damaged.sets.tom = []
    damaged.journey['journey:uten-steg'] = { d: '2026-11-18', ok: true }
    damaged.journey['journey:glycolysis:2'] = { d: '2026-11-18' }
    damaged.results['q:bare-n'] = { n: 3 }
    damaged.settings.minutesPerDay = 'femten'
    damaged.settings.masteryOnMap = 'ja'
    const parsed = parseProgress(JSON.stringify(damaged))
    expect(parsed.status).toBe('repaired')
    expect(parsed.dropped).toBe(9)
    expect(parsed.progress).toEqual(progress)
    // Hele seksjoner med feil form.
    const wrong = { ...JSON.parse(serializeProgress(progress)), stairs: [], sets: 'x', journey: 3 }
    const read = parseProgress(JSON.stringify(wrong))
    expect(read.dropped).toBe(3)
    expect(read.progress.results).toEqual(progress.results)
  })

  test('full lagring ved skriving: fremdriften i minnet står, det lagrede er urørt', () => {
    const storage = fakeStorage()
    const first = recordAnswers(emptyProgress(), { 'q:q-a': 1 }, at(18))
    expect(saveProgress(storage, first)).toBe(true)
    storage.failWrites.add(PROGRESS_STORAGE_KEY)
    const second = recordAnswers(first, { 'hub:pyruvate': 1 }, at(19))
    expect(saveProgress(storage, second)).toBe(false)
    expect(loadProgress(storage).progress).toEqual(first)
    expect(second.results['hub:pyruvate']).toBeDefined()
  })

  test('privat modus: uten lagring virker alt i minnet', () => {
    for (const storage of [null, deniedStorage]) {
      const outcome = loadProgress(storage, options)
      // Uten lagring er ingenting lagret. Kaster lesingen, er det ukjent hva som ligger der,
      // så det skrives ikke (review M3).
      expect(outcome).toMatchObject(
        storage === null
          ? { status: 'empty', blocked: null }
          : { status: 'invalid', blocked: 'unreadable' },
      )
      const progress = recordAnswers(outcome.progress, { 'q:q-a': 1 }, at(19))
      expect(saveProgress(storage, progress)).toBe(false)
      expect(clearProgress(storage)).toBe(false)
      expect(progress.results['q:q-a'].n).toBe(1)
    }
  })

  test('to faner: hver skriving ser den andres når hendelsen leser på nytt', () => {
    const fixture = v1Fixture()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: fixture.text })
    const tabA = loadProgress(storage, options)
    const tabB = loadProgress(storage, options)
    // Den andre fanen ser versjon 2 og migrerer ikke på nytt.
    expect(tabA.status).toBe('migrated')
    expect(tabB.status).toBe('ok')
    expect(tabB.progress).toEqual(tabA.progress)
    saveProgress(storage, recordAnswers(tabA.progress, { 'q:fane-a': 1 }, at(19, 10)))
    // `storage`-hendelsen i fane B leser på nytt før neste svar.
    const reloaded = loadProgress(storage, options)
    saveProgress(storage, recordAnswers(reloaded.progress, { 'hub:fane-b': 1 }, at(19, 11)))
    const final = loadProgress(storage, options).progress
    expect(final.results['q:fane-a']).toBeDefined()
    expect(final.results['hub:fane-b']).toBeDefined()
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe(fixture.text)
  })

  test('en fane med versjon 1 av siden ser versjon 2 som nyere og skriver ikke', () => {
    const progress = recordAnswers(emptyProgress(), { 'q:q-a': 1 }, at(19))
    const parsed = parseProgress(serializeProgress(progress), { currentVersion: 1 })
    expect(parsed.status).toBe('newer')
    const storage = fakeStorage({
      [PROGRESS_STORAGE_KEY]: JSON.stringify({ ...progress, version: 3 }),
    })
    expect(loadProgress(storage).blocked).toBe('newer')
  })
})

/* ---------- eksport og import ---------- */

describe('eksport og import (SPEC 5.6)', () => {
  function rich(): Progress {
    const fixture = v1Fixture()
    let progress = parseProgress(fixture.text, options).progress
    progress = recordAnswers(progress, { 'q:q-a': 0.9, 'map:name:enzyme:pfk1': 1 }, at(19), {
      'map:name:enzyme:pfk1': { fullName: true },
    })
    progress = recordCard(
      progress,
      'card:enzyme-of:pfk1',
      scheduler.grade(undefined, 'good', at(19)),
      1,
      at(19),
      true,
    )
    progress = recordShown(progress, 'q:q-b', at(19))
    progress = markStepPassed(progress, 'area-glycolysis', 2, at(19))
    progress = markRoundReached(progress, 'area-glycolysis', 3, 'C')
    progress = recordSet(progress, 'gjengangere', { points: 14.5, max: 20, minutes: 41 }, at(19))
    progress = recordJourney(progress, 'journey:glycolysis:4', false, at(19))
    progress = addMinutes(progress, 12, at(19))
    return withSettings(progress, { minutesPerDay: 25, masteryOnMap: true })
  }

  test('eksport → import gir identisk tilstand', () => {
    const progress = rich()
    const text = exportProgress(progress, at(19, 20))
    expect(JSON.parse(text)).toMatchObject({ version: 2, exportedAt: expect.any(String) })
    const checked = checkImport(text, options)
    expect(checked.ok).toBe(true)
    if (!checked.ok) return
    expect(checked.parsed.status).toBe('ok')
    expect(checked.parsed.progress).toEqual(progress)
    // Og en ny eksport av det importerte er den samme filen.
    expect(exportProgress(checked.parsed.progress, at(19, 20))).toBe(text)
  })

  test('import av versjon 1 går gjennom overgangen', () => {
    const fixture = v1Fixture()
    const checked = checkImport(fixture.text, options)
    expect(checked.ok).toBe(true)
    if (!checked.ok) return
    expect(checked.parsed.status).toBe('migrated')
    expect(checked.parsed.progress).toEqual(parseProgress(fixture.text, options).progress)
  })

  test('nyere, ukjente og ulesbare filer avvises med norsk melding', () => {
    const progress = rich()
    const newer = JSON.stringify({ ...progress, version: PROGRESS_VERSION + 1 })
    expect(checkImport(newer)).toEqual({ ok: false, message: IMPORT_MESSAGES.newer })
    for (const text of ['', 'ikke json', '{"version":0}', '{"version":"2"}', '{}', '[]']) {
      expect(checkImport(text), text).toEqual({ ok: false, message: IMPORT_MESSAGES.unreadable })
    }
    expect(IMPORT_MESSAGES.unreadable).toContain('Metabolismekartet')
  })

  test('kvitteringen sier hvor mange oppgaver og når det sist ble øvd', () => {
    const progress = recordAnswers(
      recordAnswers(emptyProgress(), { 'q:q-a': 1, 'hub:pyruvate': 1 }, at(17)),
      { 'q:q-b': 1, 'map:find:enzyme:pfk1': 1 },
      at(18),
    )
    expect(importSummary(progress)).toBe(
      'Filen har 3 oppgaver, sist øvd 18.11. Erstatt fremdriften på denne enheten?',
    )
    expect(importSummary(emptyProgress())).toBe(
      'Filen har 0 oppgaver. Erstatt fremdriften på denne enheten?',
    )
  })
})
