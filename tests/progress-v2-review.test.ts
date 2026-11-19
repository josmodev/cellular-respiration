// Funnene fra gjennomgangen av etappe Ø1 (datatap og samsvar med SPEC), én test per funn.
// Hver test viste feilen før rettingen.
import { describe, expect, test } from 'vitest'
import { loadCatalog } from '../src/quiz/catalog'
import { dayKey } from '../src/quiz/days'
import {
  checkImport,
  emptyProgress,
  exportProgress,
  IMPORT_MESSAGES,
  importSummary,
  lastScore,
  markRoundReached,
  markStepPassed,
  parseProgress,
  type Progress,
  PROGRESS_BACKUP_KEY,
  PROGRESS_IMPORT_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  PROGRESS_V1_BACKUP_KEY,
  PROGRESS_VERSION,
  recordAnswers,
  recordShown,
  serializeProgress,
  stairProgressOf,
  withSameDay,
} from '../src/quiz/progress'
import { migrateV1ToV2 } from '../src/quiz/progressMigration'
import {
  CardState,
  DayLog,
  ItemResult,
  SetResult,
  Settings,
  StairRecord,
} from '../src/quiz/progressSchema'
import { ProgressSession } from '../src/quiz/progressSession'
import { type KeyValueStorage, loadProgress, unblockForImport } from '../src/quiz/progressStorage'
import { createFsrsScheduler, createTaskScheduler } from '../src/quiz/scheduler'
import { overdueMoreThanInterval } from '../src/quiz/stair'

const catalog = loadCatalog()
const regulationItems = new Map(
  catalog.regulation.map((item) => [item.id, item.rows.map((row) => row.key)]),
)
const NOW = new Date(2026, 10, 19, 8, 30)
const options = { now: NOW, regulationItems }

function at(day: number, hour = 9, minute = 0): Date {
  return new Date(2026, 10, day, hour, minute)
}

interface FakeStorage extends KeyValueStorage {
  data: Map<string, string>
  failWrites: Set<string>
  /** Antall lesinger som kaster før lesing virker igjen. */
  failReads: number
}

function fakeStorage(initial: Record<string, string> = {}): FakeStorage {
  const data = new Map(Object.entries(initial))
  const storage: FakeStorage = {
    data,
    failWrites: new Set(),
    failReads: 0,
    getItem: (key) => {
      if (storage.failReads > 0) {
        storage.failReads -= 1
        throw new DOMException('Lesingen feilet', 'UnknownError')
      }
      return data.get(key) ?? null
    },
    setItem: (key, value) => {
      if (storage.failWrites.has(key)) {
        throw new DOMException('Lagringen er full', 'QuotaExceededError')
      }
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
  return storage
}

function session(storage: KeyValueStorage | null): ProgressSession {
  const s = new ProgressSession(storage, { parseOptions: () => options })
  s.load()
  return s
}

/** Litt ekte versjon 2-fremdrift. */
function someProgress(): Progress {
  let progress = recordAnswers(emptyProgress(), { 'q:q-a': 1, 'hub:pyruvate': 0.9 }, at(17))
  progress = recordAnswers(progress, { 'q:q-b': 0.5 }, at(18))
  return progress
}

const V1_TEXT = JSON.stringify({
  version: 1,
  scheduler: 'fsrs',
  results: {
    'q:q-a': {
      n: 2,
      history: [
        { d: '2026-11-10', s: 1 },
        { d: '2026-11-12', s: 1 },
      ],
    },
  },
  cards: {},
  days: { '2026-11-12': { done: 3, newCards: 0, goal: 20 } },
})

/* ---------- datatap: store funn ---------- */

describe('datatap M1: import tar vare på det som var, og godtar ikke tomme filer', () => {
  test('filer uten fremdrift, eller med en hel seksjon i feil form, avvises', () => {
    const v2Bad = JSON.stringify({
      version: 2,
      results: { 'q:x': { n: 1, history: [{ d: '2026-11-10', s: 1 }], ekstra: 1 } },
    })
    for (const text of [
      '{"version":2}',
      '{"version":1}',
      '{"version":2,"results":[]}',
      '{"name":"pkg","version":1,"dependencies":{}}',
      v2Bad,
    ]) {
      expect(checkImport(text, options).ok, text).toBe(false)
    }
    expect(checkImport('{"version":2}', options)).toEqual({
      ok: false,
      message: IMPORT_MESSAGES.noProgress,
    })
    // En ekte fil går fortsatt.
    expect(checkImport(exportProgress(someProgress(), NOW), options).ok).toBe(true)
  })

  test('import kopierer den lagrede teksten før den erstattes', () => {
    const before = serializeProgress(someProgress())
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: before })
    const s = session(storage)
    const file = exportProgress(recordAnswers(emptyProgress(), { 'q:q-z': 1 }, at(18)), NOW)
    const outcome = s.importText(file, NOW)
    expect(outcome.ok).toBe(true)
    expect(storage.data.get(PROGRESS_IMPORT_BACKUP_KEY)).toBe(before)
    expect(s.progress.results['q:q-z']).toBeDefined()
  })

  test('går ikke kopien, avvises importen og ingenting endres', () => {
    const before = serializeProgress(someProgress())
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: before })
    storage.failWrites.add(PROGRESS_IMPORT_BACKUP_KEY)
    const s = session(storage)
    const file = exportProgress(recordAnswers(emptyProgress(), { 'q:q-z': 1 }, at(18)), NOW)
    expect(s.importText(file, NOW).ok).toBe(false)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(before)
    expect(s.progress.results['q:q-z']).toBeUndefined()
  })

  test('fremdrift fra en nyere versjon kopieres før import eller nullstilling', () => {
    const newer = JSON.stringify({ ...someProgress(), version: PROGRESS_VERSION + 1 })
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: newer })
    expect(unblockForImport(storage, 'newer')).toBe(true)
    expect(storage.data.get(PROGRESS_BACKUP_KEY)).toBe(newer)
    storage.data.delete(PROGRESS_BACKUP_KEY)
    storage.failWrites.add(PROGRESS_BACKUP_KEY)
    expect(unblockForImport(storage, 'newer')).toBe(false)
  })
})

describe('datatap M2: ulesbar tekst skrives ikke over uten kopi', () => {
  test('går ikke kopien, sperres skrivingen', () => {
    const broken = V1_TEXT.slice(0, 60)
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: broken })
    storage.failWrites.add(PROGRESS_BACKUP_KEY)
    const outcome = loadProgress(storage, options)
    expect(outcome.status).toBe('invalid')
    expect(outcome).toMatchObject({ blocked: 'backup-failed', storageFailed: true })
    const s = session(storage)
    s.answer({ 'q:q-a': 1 }, NOW)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(broken)
  })
})

describe('datatap M3: en lesing som feiler, er ikke «ingenting lagret»', () => {
  test('lesefeil sperrer skriving, og versjon 1 står', () => {
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: V1_TEXT })
    storage.failReads = 1
    const outcome = loadProgress(storage, options)
    expect(outcome.blocked).toBe('unreadable')
    expect(outcome.status).not.toBe('empty')

    storage.failReads = 1
    const s = session(storage)
    expect(s.blocked).toBe('unreadable')
    s.answer({ 'q:x': 1 }, NOW)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(V1_TEXT)
  })
})

describe('datatap M4: versjon 2 med ugyldige innføringer kopieres før de forkastes', () => {
  function damaged(): string {
    const data = JSON.parse(serializeProgress(someProgress())) as {
      results: Record<string, unknown>
    }
    data.results['q:ekstra'] = { n: 1, history: [{ d: '2026-11-10', s: 1 }], nyttFelt: true }
    data.results['q:for-mye'] = { n: 1, history: [{ d: '2026-11-10', s: 1.0000001 }] }
    return JSON.stringify(data)
  }

  test('råteksten kopieres før første skriving', () => {
    const raw = damaged()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: raw })
    const s = session(storage)
    expect(s.status).toBe('repaired')
    s.answer({ 'q:q-a': 1 }, NOW)
    expect(storage.data.get(PROGRESS_BACKUP_KEY)).toBe(raw)
  })

  test('går ikke kopien, sperres skrivingen', () => {
    const raw = damaged()
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: raw })
    storage.failWrites.add(PROGRESS_BACKUP_KEY)
    expect(loadProgress(storage, options).blocked).toBe('backup-failed')
    const s = session(storage)
    s.answer({ 'q:q-a': 1 }, NOW)
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(raw)
  })

  test('regel: et nytt lagret felt krever ny versjon (denne testen må oppdateres sammen med PROGRESS_VERSION)', () => {
    const shapes = {
      version: PROGRESS_VERSION,
      ItemResult: Object.keys(ItemResult.shape).sort(),
      CardState: Object.keys(CardState.shape).sort(),
      DayLog: Object.keys(DayLog.shape).sort(),
      StairRecord: Object.keys(StairRecord.shape).sort(),
      SetResult: Object.keys(SetResult.shape).sort(),
      Settings: Object.keys(Settings.shape).sort(),
      top: Object.keys(emptyProgress()).sort(),
    }
    expect(shapes).toEqual({
      version: 2,
      ItemResult: ['full', 'history', 'n', 'shown'],
      CardState: [
        'difficulty',
        'due',
        'lapses',
        'lastReview',
        'learningSteps',
        'phase',
        'reps',
        'scheduledDays',
        'stability',
      ],
      DayLog: ['done', 'goal', 'min', 'newCards'],
      StairRecord: ['example', 'passed', 'pretest', 'round', 'seen'],
      SetResult: ['d', 'max', 'minutes', 'points'],
      Settings: [
        'area',
        'dailyGoal',
        'lastBackup',
        'masteryOnMap',
        'minutesPerDay',
        'newPerDay',
        'repeatedOnly',
        'uptoWeek',
      ],
      top: [
        'cards',
        'days',
        'journey',
        'milestones',
        'results',
        'scheduler',
        'sets',
        'settings',
        'stairs',
        'version',
      ],
    })
  })
})

describe('datatap M5: to faner skriver ikke over hverandre', () => {
  test('en fane som ikke fikk hendelsen, leser på nytt før den skriver', () => {
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: serializeProgress(emptyProgress()) })
    const tabA = session(storage)
    const tabB = session(storage)
    for (let i = 0; i < 30; i += 1) tabA.answer({ [`q:q-${i}`]: 1 }, at(19, 10, i))
    // Fane B sov og fikk ingen `storage`-hendelse.
    tabB.answer({ 'hub:pyruvate': 1 }, at(19, 11))
    const final = loadProgress(storage, options).progress
    expect(Object.keys(final.results)).toHaveLength(31)
    expect(final.days['2026-11-19'].done).toBe(31)
    expect(tabB.progress).toEqual(final)
  })

  test('refresh leser på nytt bare når teksten er endret', () => {
    const storage = fakeStorage()
    const tabA = session(storage)
    const tabB = session(storage)
    tabA.answer({ 'q:q-a': 1 }, NOW)
    tabB.refresh()
    expect(tabB.progress.results['q:q-a']).toBeDefined()
  })
})

/* ---------- datatap: mindre funn ---------- */

describe('datatap m1: kopien av versjon 1 er alltid nøyaktig teksten', () => {
  test('en tom eller annen kopi fra før gir en ny nummerert kopi, aldri overskriving', () => {
    const storage = fakeStorage({
      [PROGRESS_STORAGE_KEY]: V1_TEXT,
      [PROGRESS_V1_BACKUP_KEY]: '',
    })
    expect(loadProgress(storage, options).blocked).toBeNull()
    expect(storage.data.get(PROGRESS_V1_BACKUP_KEY)).toBe('')
    expect(storage.data.get(`${PROGRESS_V1_BACKUP_KEY}:2`)).toBe(V1_TEXT)

    // En eldre fane skriver en ny versjon 1-tekst: den får sin egen kopi.
    const x2 = V1_TEXT.replace('"done":3', '"done":4')
    storage.data.set(PROGRESS_STORAGE_KEY, x2)
    loadProgress(storage, options)
    expect(storage.data.get(`${PROGRESS_V1_BACKUP_KEY}:2`)).toBe(V1_TEXT)
    expect(storage.data.get(`${PROGRESS_V1_BACKUP_KEY}:3`)).toBe(x2)
  })
})

describe('datatap m2: sikkerhetskopien av ulesbar tekst overskrives ikke', () => {
  test('neste ulesbare tekst får en ny nøkkel', () => {
    const storage = fakeStorage({
      [PROGRESS_STORAGE_KEY]: 'garbage-two',
      [PROGRESS_BACKUP_KEY]: 'precious-first-corrupt-copy',
    })
    loadProgress(storage, options)
    expect(storage.data.get(PROGRESS_BACKUP_KEY)).toBe('precious-first-corrupt-copy')
    expect(storage.data.get(`${PROGRESS_BACKUP_KEY}:2`)).toBe('garbage-two')
  })
})

describe('datatap m3: versjon 1 med n mindre enn historikken', () => {
  test('n løftes i stedet for at resultatet forkastes', () => {
    const text = JSON.stringify({
      version: 1,
      results: {
        'q:q-a': {
          n: 1,
          history: [
            { d: '2026-11-10', s: 1 },
            { d: '2026-11-11', s: 1 },
          ],
        },
      },
    })
    const parsed = parseProgress(text, options)
    expect(parsed.dropped).toBe(0)
    expect(parsed.progress.results['q:q-a'].n).toBe(2)
  })
})

describe('datatap m4 / spec m5: en ødelagt korttilstand hindrer ikke avspillingen', () => {
  test('q-oppgaven får tilstand ved avspilling', () => {
    const text = JSON.stringify({
      version: 1,
      results: { 'q:q-pfk1': { n: 1, history: [{ d: '2026-11-10', s: 1 }] } },
      cards: { 'q:q-pfk1': { due: 'nope' } },
    })
    const parsed = parseProgress(text, options)
    expect(parsed.progress.cards['q:q-pfk1']).toBeDefined()
  })
})

describe('datatap m5: __proto__ i en fil', () => {
  test('nøkkelen telles som forkastet og lurer ikke byggingen av regitem', () => {
    const [itemKey, rows] = [...regulationItems].find(([, r]) => r.length > 0) ?? ['', []]
    const results: Record<string, unknown> = {}
    for (const row of rows) results[row] = { n: 1, history: [{ d: '2026-11-10', s: 1 }] }
    const text = JSON.stringify({ version: 1, results }).replace(
      '"results":{',
      `"results":{"__proto__":{"${itemKey}":1},`,
    )
    const parsed = parseProgress(text, options)
    expect(parsed.progress.results[itemKey]).toBeDefined()
    expect(parsed.dropped).toBe(1)
    expect(({} as Record<string, unknown>)[itemKey]).toBeUndefined()
    // Funksjonen alene gir et vanlig objekt.
    const migrated = migrateV1ToV2(JSON.parse(text) as Record<string, unknown>, {
      now: NOW,
      scheduler: createTaskScheduler(),
      regulationItems,
    })
    expect(Object.getPrototypeOf(migrated.results)).toBe(Object.prototype)
  })
})

describe('datatap m6: tema-id-er som er navn på Object-egenskaper', () => {
  test('constructor og valueOf er vanlige nøkler', () => {
    const now = NOW
    expect(() => markStepPassed(emptyProgress(), 'constructor', 1, now)).not.toThrow()
    const progress = markRoundReached(emptyProgress(), 'constructor', 2, 'B')
    expect(progress.stairs.constructor).toEqual({ passed: {}, round: { 2: 'B' } })
    expect(stairProgressOf(emptyProgress(), 'valueOf').passed).toEqual({})
  })
})

describe('datatap m7: fil med BOM', () => {
  test('en fil lagret med BOM leses', () => {
    const text = `\uFEFF${exportProgress(someProgress(), NOW)}`
    expect(checkImport(text, options).ok).toBe(true)
  })
})

describe('datatap m8: importmeldingen sier om lagringen gikk', () => {
  test('feiler skrivingen, sier meldingen det', () => {
    const storage = fakeStorage()
    const s = session(storage)
    storage.failWrites.add(PROGRESS_STORAGE_KEY)
    const outcome = s.importText(exportProgress(someProgress(), NOW), NOW)
    expect(outcome.ok).toBe(false)
    expect(outcome.message).not.toMatch(/^Importerte/)
    expect(s.storageFailed).toBe(true)
  })
})

describe('datatap m9: uten innholdet føres versjon 1 ikke over', () => {
  test('manglende kobling oppgave → rader gir migration-failed, og neste lesing prøver igjen', () => {
    const storage = fakeStorage({ [PROGRESS_STORAGE_KEY]: V1_TEXT })
    const failed = loadProgress(storage, { now: NOW, regulationItems: null })
    expect(failed.blocked).toBe('migration-failed')
    expect(storage.data.get(PROGRESS_STORAGE_KEY)).toBe(V1_TEXT)
    expect(loadProgress(storage, options).status).toBe('migrated')
  })
})

/* ---------- samsvar med SPEC ---------- */

describe('spec M1: hard forlenger intervallet (SPEC 5.2)', () => {
  test('fem hard-svar på ulike dager gir voksende intervall', () => {
    let progress = emptyProgress()
    let now = at(1, 12)
    const intervals: number[] = []
    for (let i = 0; i < 5; i += 1) {
      progress = recordAnswers(progress, { 'q:x': 0.9 }, now)
      const state = progress.cards['q:x']
      expect(state.phase).toBe('review')
      const days = (new Date(state.due).getTime() - now.getTime()) / 86_400_000
      intervals.push(days)
      now = new Date(state.due)
    }
    for (let i = 1; i < intervals.length; i += 1) {
      expect(intervals[i]).toBeGreaterThan(intervals[i - 1])
    }
    expect(intervals[0]).toBeGreaterThanOrEqual(1)
  })

  test('regitem uten begrunnelse og avspilte oppgaver er heller ikke fast i læringsfasen', () => {
    const progress = recordAnswers(emptyProgress(), { 'regitem:amp:area-glycolysis': 1 }, NOW)
    expect(progress.cards['regitem:amp:area-glycolysis'].phase).toBe('review')
    const parsed = parseProgress(V1_TEXT, options)
    expect(parsed.progress.cards['q:q-a'].phase).toBe('review')
  })

  test('kortene planlegges som før', () => {
    const cards = createFsrsScheduler()
    expect(cards.grade(undefined, 'hard', NOW).phase).toBe('learning')
  })
})

describe('spec M2: «sist» på dagens Øv-side er siste svar, også samme dag', () => {
  test('lagringen har dagsforsøket, visningen siste forsøk', () => {
    const storage = fakeStorage()
    const s = session(storage)
    s.answer({ 'q:y': 0.2 }, at(19, 10))
    s.answer({ 'q:y': 1 }, at(19, 10, 5))
    expect(lastScore(s.view, 'q:y')).toBe(1)
    expect(s.progress.results['q:y'].history).toEqual([{ d: '2026-11-19', s: 0.2 }])
    const stored = JSON.parse(storage.data.get(PROGRESS_STORAGE_KEY) ?? '') as Progress
    expect(stored.results['q:y'].history).toEqual([{ d: '2026-11-19', s: 0.2 }])
  })

  test('withSameDay rører bare dagen forsøket hører til', () => {
    const progress = recordAnswers(emptyProgress(), { 'q:y': 0.2 }, at(18))
    expect(withSameDay(progress, { 'q:y': { d: '2026-11-19', s: 1 } })).toBe(progress)
    expect(lastScore(withSameDay(progress, { 'q:y': { d: '2026-11-18', s: 1 } }), 'q:y')).toBe(1)
  })
})

describe('spec m1: samme map:find to ganger samme dag teller én gang', () => {
  test('dagsmålet teller ulike oppgaver', () => {
    const s = session(fakeStorage())
    s.answer({ 'map:find:enzyme:pfk1': 1 }, at(19, 10))
    s.answer({ 'map:find:enzyme:pfk1': 1 }, at(19, 10, 1))
    expect(s.progress.days['2026-11-19'].done).toBe(1)
    expect(s.progress.results).toEqual({})
  })
})

describe('spec m2: versjon 2 leses med ett innslag per dag', () => {
  test('historikken ordnes og slås sammen per dag', () => {
    const text = JSON.stringify({
      version: 2,
      results: {
        'q:x': {
          n: 3,
          history: [
            { d: '2026-11-10', s: 0.2 },
            { d: '2026-11-10', s: 1 },
            { d: '2026-11-09', s: 1 },
          ],
        },
      },
    })
    expect(parseProgress(text).progress.results['q:x'].history).toEqual([
      { d: '2026-11-09', s: 1 },
      { d: '2026-11-10', s: 0.2 },
    ])
  })
})

describe('spec m3: kvitteringen teller oppgaver med forsøk', () => {
  test('bare vist, rader og map:find telles ikke', () => {
    let progress = recordShown(emptyProgress(), 'q:q-a', at(18))
    expect(importSummary(progress)).toMatch(/^Filen har 0 oppgaver/)
    progress = recordAnswers(
      progress,
      { 'regitem:amp:area-glycolysis': 1, 'reg:amp:pfk1': 1, 'reg:amp:fbpase1': 1 },
      at(18),
    )
    expect(importSummary(progress)).toMatch(/^Filen har 1 oppgaver/)
  })
})

describe('spec m4: spredningen gir avspilte oppgaver nytt forfall (SPEC 5.5 punkt 6)', () => {
  test('en avspilt oppgave som var lenge forfalt, regnes ikke som forfalt mer enn intervallet', () => {
    // Kjent følge av punkt 6: forfallet settes til tidligst migreringsdagen, så halveringen
    // av oppgaveverdien gjelder fra det nye forfallet. Kortene beholder sitt.
    const text = JSON.stringify({
      version: 1,
      results: { 'q:gammel': { n: 1, history: [{ d: '2026-09-01', s: 1 }] } },
    })
    const state = parseProgress(text, options).progress.cards['q:gammel']
    expect(new Date(state.due).getTime()).toBeGreaterThanOrEqual(new Date(2026, 10, 19).getTime())
    expect(overdueMoreThanInterval(state, NOW)).toBe(false)
    expect(dayKey(NOW)).toBe('2026-11-19')
  })
})
