// Rettingene etter etterkontrollen av synkroniseringen (docs/synkronisering.md): klokker som
// går feil, kopiene før fletting, «Koble fra og nullstill», tidsavbrudd og låsen, køede
// runder, avtrapping etter feil, og tjeneren (DELETE av en ulesbar post, telleren for nye
// brukere). Samme oppsett som tests/sync-engine.test.ts, men hver enhet kan ha sin egen klokke.
import { describe, expect, test } from 'vitest'
import { PROGRESS_STORAGE_KEY } from '../src/quiz/progress'
import { canonicalJson } from '../src/quiz/progressMerge'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { createSyncApi } from '../src/quiz/syncApi'
import { SYNC_UI } from '../src/quiz/practiceText'
import type { SrsState } from '../src/quiz/scheduler'
import {
  PUSH_DELAY_MS,
  RESET_LOCK_WAIT_MS,
  RETRY_DELAYS_MS,
  SYNC_BACKUP_KEY,
  SYNC_COPIES,
  SYNC_COPY_PREFIX,
  SYNC_MESSAGES,
  SYNC_STATE_KEY,
  SyncEngine,
} from '../src/quiz/syncEngine'
import { type Env, handle, type KvStore, userKey } from '../worker/handle'

class FakeKv implements KvStore {
  map = new Map<string, string>()
  /** Nøkler der `put` feiler (lagringen svarer ikke). */
  failPut: (key: string) => boolean = () => false
  async get(key: string) {
    return this.map.get(key) ?? null
  }
  async put(key: string, value: string) {
    if (this.failPut(key)) throw new Error('KV svarer ikke')
    this.map.set(key, value)
  }
  async delete(key: string) {
    this.map.delete(key)
  }
}

function memoryStorage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

interface Clock {
  now: Date
}

interface Server {
  env: Env
  kv: FakeKv
  online: boolean
  /** Svar som erstatter tjenerens (eller et løfte som aldri svarer), eller null. */
  override: ((method: string) => Response | Promise<Response> | null) | null
  beforePut: (() => void) | null
  calls: { method: string; signal: boolean }[]
  /** Tjenerens klokke (den riktige). */
  clock: Clock
}

function server(): Server {
  const kv = new FakeKv()
  return {
    env: { SYNC: kv },
    kv,
    online: true,
    override: null,
    beforePut: null,
    calls: [],
    clock: { now: new Date('2026-11-23T10:00:00Z') },
  }
}

const ORIGIN = 'https://eksempel.workers.dev'

/** En lås som Web Locks: én om gangen, i rekkefølge; `onWait` når den er tatt. */
function mutex() {
  let tail: Promise<unknown> = Promise.resolve()
  let busy = 0
  return <T>(run: () => Promise<T>, onWait?: () => void): Promise<T> => {
    if (busy > 0) onWait?.()
    busy += 1
    const next = tail.then(run, run).finally(() => {
      busy -= 1
    })
    tail = next.catch(() => undefined)
    return next
  }
}

interface DeviceOptions {
  storage?: KeyValueStorage & { map: Map<string, string> }
  lock?: <T>(run: () => Promise<T>, onWait?: () => void) => Promise<T>
  /** Enhetens egen klokke (ellers tjenerens). */
  clock?: Clock
  timeoutMs?: number
}

function device(net: Server, options: DeviceOptions = {}) {
  const storage = options.storage ?? memoryStorage()
  const clock = options.clock ?? net.clock
  const session = new ProgressSession(storage)
  session.load()
  const timers = new Map<number, { run: () => void; ms: number; at: number }>()
  const references: Date[] = []
  let nextTimer = 1
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    net.calls.push({ method, signal: init?.signal instanceof AbortSignal })
    if (!net.online) throw new TypeError('Failed to fetch')
    const replaced = net.override?.(method) ?? null
    if (replaced) return replaced
    if (method === 'PUT' && net.beforePut) {
      const run = net.beforePut
      net.beforePut = null
      run()
    }
    return handle(new Request(`${ORIGIN}${String(input)}`, init), net.env, net.clock.now)
  }) as typeof fetch
  const engine = new SyncEngine({
    api: createSyncApi(fetchImpl, undefined, options.timeoutMs),
    storage,
    progress: () => {
      session.refresh()
      return session.progress
    },
    readOnly: () => session.blocked !== null,
    merge: (remote, reference) => {
      references.push(reference)
      session.mergeRemote(remote, clock.now, reference)
    },
    replace: (remote) => session.replaceWith(remote, clock.now),
    now: () => clock.now,
    ...(options.lock ? { lock: options.lock } : {}),
    setTimer: (run, ms) => {
      const id = nextTimer++
      timers.set(id, { run, ms, at: clock.now.getTime() + ms })
      return id
    },
    clearTimer: (id) => void timers.delete(id as number),
  })
  return {
    storage,
    session,
    engine,
    timers,
    references,
    clock,
    answer(key: string, score = 1, at = clock.now) {
      session.answer({ [key]: score }, at)
      engine.notifyLocalChange()
    },
    /** Kjører tidtakerne som er forfalt etter enhetens klokke. */
    async runDue() {
      const now = clock.now.getTime()
      let ran = false
      for (const [id, timer] of [...timers.entries()]) {
        if (timer.at > now || !timers.has(id)) continue
        timers.delete(id)
        timer.run()
        ran = true
      }
      if (ran) await settle()
    },
    async tick() {
      const due = [...timers.entries()]
      timers.clear()
      for (const [, timer] of due) timer.run()
      await settle()
    },
    delays: () => [...timers.values()].map((timer) => timer.ms),
    keys: () => Object.keys(session.progress.results).sort(),
  }
}

async function settle() {
  for (let i = 0; i < 30; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

const DAY = 24 * 60 * 60_000

function advance(clock: Clock, ms: number) {
  clock.now = new Date(clock.now.getTime() + ms)
}

async function connect(d: ReturnType<typeof device>, code: string) {
  await d.engine.start()
  const found = await d.engine.lookup(code)
  if (!found.ok) throw new Error(found.message)
  await d.engine.connect(found)
}

async function connected(net: Server) {
  const a = device(net)
  await a.engine.start()
  const created = await a.engine.createUser('Kari')
  if (!created.ok) throw new Error(created.message)
  const b = device(net)
  await connect(b, created.code)
  return { a, b, code: created.code }
}

interface ServerRecord {
  rev: string
  data: {
    results: Record<string, { history: { d: string; s: number }[] }>
    cards: Record<string, SrsState>
    days: Record<string, unknown>
    stairs: Record<string, { passed: Record<string, string> }>
  } | null
}

async function record(net: Server, code: string): Promise<ServerRecord | null> {
  const raw = net.kv.map.get(await userKey(code))
  return raw ? (JSON.parse(raw) as ServerRecord) : null
}

const count = (net: Server, method: string, from = 0) =>
  net.calls.slice(from).filter((call) => call.method === method).length

/** En kortvurdering gjort `at` (enkel tilstand, nok til å se hvem som vinner). */
function reviewed(previous: SrsState | undefined, at: Date, reps?: number): SrsState {
  return {
    due: new Date(at.getTime() + 5 * DAY).toISOString(),
    stability: 3,
    difficulty: 5,
    scheduledDays: 5,
    reps: reps ?? (previous?.reps ?? 0) + 1,
    lapses: 0,
    learningSteps: 0,
    phase: 'review',
    lastReview: at.toISOString(),
  }
}

describe('klokke bak: en enhet med klokken i 2020 kan ikke skade noe', () => {
  test('tilkobling og fletting endrer ikke tjenerens kopi, og flettingen bruker tjenerens tid', async () => {
    const net = server()
    const a = device(net)
    await a.engine.start()
    for (let day = 0; day < 5; day += 1) {
      a.answer('q:x', day === 0 ? 0 : 1)
      a.answer('q:y', 1)
      a.session.passStep('glykolyse', 1, net.clock.now)
      a.session.card('c:1', (prev) => reviewed(prev, net.clock.now), 1, net.clock.now)
      advance(net.clock, DAY)
    }
    const created = await a.engine.createUser('Kari')
    if (!created.ok) throw new Error(created.message)
    const before = await record(net, created.code)

    const c = device(net, { clock: { now: new Date('2020-01-01T10:00:00Z') } })
    const from = net.calls.length
    await connect(c, created.code)
    expect(c.engine.snapshot.status).toBe('synced')
    // Ingen PUT: tjeneren har alt, og ingenting er skrevet om til 2020.
    expect(count(net, 'PUT', from)).toBe(0)
    expect(canonicalJson((await record(net, created.code))?.data)).toBe(canonicalJson(before?.data))
    // C fikk den ekte fremdriften uendret.
    expect(c.session.progress.results['q:x'].history).toEqual(before?.data?.results['q:x'].history)
    expect(c.session.progress.cards['c:1']).toEqual(before?.data?.cards['c:1'])

    // C øver (datert 2020) og synkroniserer: tjeneren får den ekte unionen, ingenting kuttes.
    c.answer('q:z', 1)
    c.session.card('c:1', (prev) => reviewed(prev, c.clock.now, 1), 1, c.clock.now)
    await c.engine.syncNow()
    const after = await record(net, created.code)
    expect(after?.data?.results['q:x'].history).toEqual(before?.data?.results['q:x'].history)
    expect(after?.data?.stairs).toEqual(before?.data?.stairs)
    expect(after?.data?.results['q:z'].history).toEqual([{ d: '2020-01-01', s: 1 }])
    for (const day of Object.keys(before?.data?.days ?? {})) {
      expect(Object.keys(after?.data?.days ?? {})).toContain(day)
    }
    // Kortet: den nyeste ekte vurderingen (fra A) vinner over C sin fra 2020.
    expect(after?.data?.cards['c:1']).toEqual(before?.data?.cards['c:1'])
    // Flettingen fikk tjenerens tid, ikke 2020.
    for (const reference of c.references) {
      expect(reference.getFullYear()).toBe(2026)
    }

    // A henter og har alt sitt, pluss C sin øving.
    await a.engine.syncNow()
    expect(a.session.progress.results['q:x'].history).toEqual(before?.data?.results['q:x'].history)
    expect(a.keys()).toEqual(['c:1', 'q:x', 'q:y', 'q:z'])
  })

  test('nullstilt kilde: en ny enhet får hele historikken etter at 2020-enheten har koblet til', async () => {
    const net = server()
    const a = device(net)
    await a.engine.start()
    for (let day = 0; day < 5; day += 1) {
      a.answer('q:x', day === 0 ? 0 : 1)
      advance(net.clock, DAY)
    }
    const created = await a.engine.createUser('Kari')
    if (!created.ok) throw new Error(created.message)
    const history = a.session.progress.results['q:x'].history
    expect((await a.engine.resetLocal()).ok).toBe(true)
    a.session.reset()
    await connect(device(net, { clock: { now: new Date('2020-01-01T10:00:00Z') } }), created.code)
    const d = device(net)
    await connect(d, created.code)
    expect(d.session.progress.results['q:x'].history).toEqual(history)
  })
})

describe('klokke foran: ingen ping-pong, og den ekte vurderingen står', () => {
  async function setup() {
    const net = server()
    const ahead = { now: new Date(net.clock.now.getTime() + 365 * DAY) }
    const a = device(net, { clock: ahead })
    await a.engine.start()
    a.answer('q:x', 1)
    a.session.card('c:1', (prev) => reviewed(prev, ahead.now), 1, ahead.now)
    const created = await a.engine.createUser('Kari')
    if (!created.ok) throw new Error(created.message)
    const b = device(net)
    await connect(b, created.code)
    return { net, ahead, a, b, code: created.code }
  }

  test('uten ny øving: ingen PUT fra noen av enhetene, dag etter dag', async () => {
    const { net, ahead, a, b } = await setup()
    const from = net.calls.length
    for (let day = 0; day < 5; day += 1) {
      advance(net.clock, DAY)
      advance(ahead, DAY)
      await a.engine.pull()
      await b.engine.pull()
    }
    expect(count(net, 'PUT', from)).toBe(0)
    // Ingenting er skrevet om: A sin historikk og kortet har fortsatt datoene fra 2027.
    expect(a.session.progress.results['q:x'].history[0].d.startsWith('2027')).toBe(true)
    expect(b.session.progress.cards['c:1'].lastReview?.startsWith('2027')).toBe(true)
  })

  test('B vurderer kortet hver dag: bare B sender (sin nye øving), og B beholder sin vurdering', async () => {
    const { net, ahead, a, b } = await setup()
    const putsA: number[] = []
    const putsB: number[] = []
    let mine: SrsState | undefined
    for (let day = 0; day < 4; day += 1) {
      advance(net.clock, DAY)
      advance(ahead, DAY)
      mine = b.session.card('c:1', (prev) => reviewed(prev, net.clock.now), 1, net.clock.now)
      const p0 = count(net, 'PUT')
      await a.engine.pull()
      const p1 = count(net, 'PUT')
      await b.engine.pull()
      putsA.push(p1 - p0)
      putsB.push(count(net, 'PUT') - p1)
      expect(b.session.progress.cards['c:1']).toEqual(mine)
    }
    expect(putsA).toEqual([0, 0, 0, 0])
    expect(putsB).toEqual([1, 1, 1, 1])
    // A velger også den ekte vurderingen (tjenerens tid avgjør), uten å skrive om sin egen.
    await a.engine.pull()
    expect(a.session.progress.cards['c:1']).toEqual(mine)
  })
})

describe('kopiene før fletting', () => {
  test('kopien som nettopp ble tatt, slettes aldri, også når klokken går bak', async () => {
    const net = server()
    const { a, b } = await connected(net)
    for (let day = 0; day < 3; day += 1) {
      a.answer(`q:a-${day}`)
      await a.engine.syncNow()
      b.answer(`q:b-${day}`)
      await b.engine.syncNow()
      advance(net.clock, DAY)
    }
    a.answer('q:a-ny')
    await a.engine.syncNow()
    b.storage.setItem(SYNC_BACKUP_KEY, 'en annen slags kopi')
    const copyKeys = () => [...b.storage.map.keys()].filter((k) => k.startsWith(SYNC_COPY_PREFIX))
    expect(copyKeys()).toHaveLength(SYNC_COPIES)
    const raw = b.storage.getItem(PROGRESS_STORAGE_KEY)

    // Samme enhet, men klokken står nå på 2020.
    const b2 = device(net, { storage: b.storage, clock: { now: new Date('2020-01-01T10:00:00Z') } })
    await b2.engine.start()
    expect(b2.keys()).toContain('q:a-ny')
    const state = JSON.parse(b.storage.getItem(SYNC_STATE_KEY) ?? '{}') as {
      copies: { key: string; day: string; n: number }[]
    }
    const newest = state.copies[state.copies.length - 1]
    expect(newest.day).toBe('2020-01-01')
    expect(b.storage.getItem(newest.key)).toBe(raw)
    expect(copyKeys()).toHaveLength(SYNC_COPIES)
    expect(copyKeys()).toContain(newest.key)
    // Den eldste etter løpenummeret gikk, ikke den med lavest dag.
    expect(state.copies.map((copy) => copy.n)).toEqual([2, 3, 4])
    expect(b.storage.getItem(SYNC_BACKUP_KEY)).toBe('en annen slags kopi')
  })

  test('kopier lagret i den gamle formen (bare dagen) roteres også, uten å slette andre', async () => {
    const net = server()
    const { a, b } = await connected(net)
    const old = ['2026-11-20', '2026-11-21', '2026-11-22']
    for (const day of old) b.storage.setItem(`${SYNC_COPY_PREFIX}${day}`, `kopi ${day}`)
    const state = JSON.parse(b.storage.getItem(SYNC_STATE_KEY) ?? '{}') as Record<string, unknown>
    b.storage.setItem(SYNC_STATE_KEY, JSON.stringify({ ...state, copies: old }))
    b.answer('q:b')
    a.answer('q:a')
    await a.engine.syncNow()
    await b.engine.syncNow()
    const keys = [...b.storage.map.keys()].filter((k) => k.startsWith(SYNC_COPY_PREFIX)).sort()
    expect(keys).toEqual([
      `${SYNC_COPY_PREFIX}2026-11-21`,
      `${SYNC_COPY_PREFIX}2026-11-22`,
      `${SYNC_COPY_PREFIX}2026-11-23:1`,
    ])
  })

  test('en nøkkel som alt er i bruk, skrives ikke over (koblingen er tapt og laget på nytt)', async () => {
    const net = server()
    const { a, b } = await connected(net)
    b.storage.setItem(`${SYNC_COPY_PREFIX}2026-11-23:1`, 'en eldre kopi')
    const state = JSON.parse(b.storage.getItem(SYNC_STATE_KEY) ?? '{}') as Record<string, unknown>
    delete state.copies
    b.storage.setItem(SYNC_STATE_KEY, JSON.stringify(state))
    b.answer('q:b')
    a.answer('q:a')
    await a.engine.syncNow()
    await b.engine.syncNow()
    expect(b.storage.getItem(`${SYNC_COPY_PREFIX}2026-11-23:1`)).toBe('en eldre kopi')
    expect(b.storage.getItem(`${SYNC_COPY_PREFIX}2026-11-23:2`)).not.toBeNull()
  })
})

describe('«Koble fra og nullstill denne enheten» (resetLocal)', () => {
  test('full runde først: det usendte kommer frem, en kopi tas, så kobles enheten fra', async () => {
    const net = server()
    const { a, code } = await connected(net)
    a.answer('q:usendt')
    const outcome = await a.engine.resetLocal()
    expect(outcome).toEqual({ ok: true, message: SYNC_MESSAGES.resetDone })
    expect(Object.keys((await record(net, code))?.data?.results ?? {})).toContain('q:usendt')
    expect(a.engine.snapshot.connected).toBe(false)
    expect(a.storage.getItem(SYNC_BACKUP_KEY)).toContain('q:usendt')
    expect(a.session.reset().ok).toBe(true)
  })

  test('brukeren er slettet (404): ingen nullstilling, enheten kobles fra, og meldingen sier det', async () => {
    const net = server()
    const { a, b } = await connected(net)
    await b.engine.deleteUser()
    a.answer('q:bare-a')
    const outcome = await a.engine.resetLocal()
    expect(outcome).toEqual({ ok: false, message: SYNC_MESSAGES.resetGone })
    expect(SYNC_MESSAGES.resetGone).toBe(
      'Brukeren finnes ikke lenger på tjeneren. Fremdriften på denne enheten er beholdt.',
    )
    expect(a.engine.snapshot).toMatchObject({ connected: false, status: 'disconnected' })
    expect(a.keys()).toEqual(['q:bare-a'])
  })

  test('uten nett eller 503: ingen nullstilling, grunnen står, og enheten er fortsatt koblet', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:x')
    net.online = false
    expect(await a.engine.resetLocal()).toEqual({
      ok: false,
      message: SYNC_MESSAGES.resetNotDone(SYNC_MESSAGES.offline),
    })
    net.online = true
    net.override = () =>
      new Response(JSON.stringify({ error: 'storage-failed', message: 'Lagringen svarte ikke.' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })
    expect(await a.engine.resetLocal()).toEqual({
      ok: false,
      message: SYNC_MESSAGES.resetNotDone('Lagringen svarte ikke.'),
    })
    expect(a.engine.snapshot.connected).toBe(true)
    expect(a.keys()).toEqual(['q:x'])
  })

  test('en annen fane holder låsen: «Venter på en annen fane …», og etter noen sekunder avbrytes nullstillingen', async () => {
    const net = server()
    const { a, code } = await connected(net)
    const lock = mutex()
    let release: () => void = () => undefined
    void lock(() => new Promise<void>((resolve) => (release = resolve)))
    await settle()
    const tab2 = device(net, { storage: a.storage, lock })
    void tab2.engine.start()
    await settle()
    expect(tab2.engine.snapshot).toMatchObject({
      status: 'queued',
      message: SYNC_MESSAGES.waitingTab,
    })
    expect(SYNC_UI.status.queued).toBe('Venter på en annen fane …')
    tab2.answer('q:t2')
    const pending = tab2.engine.resetLocal()
    await settle()
    advance(net.clock, RESET_LOCK_WAIT_MS)
    await tab2.runDue()
    expect(await pending).toEqual({ ok: false, message: SYNC_MESSAGES.resetWaited })
    // Når låsen slippes, synkroniseres det som vanlig, men ingenting nullstilles.
    release()
    await settle()
    expect(tab2.engine.snapshot.connected).toBe(true)
    expect(tab2.keys()).toContain('q:t2')
    expect(Object.keys((await record(net, code))?.data?.results ?? {})).toContain('q:t2')
  })

  test('kort ventetid, men bekreftelsen gjelder ikke lenger: avbrytes', async () => {
    const net = server()
    const { a } = await connected(net)
    const lock = mutex()
    let release: () => void = () => undefined
    void lock(() => new Promise<void>((resolve) => (release = resolve)))
    await settle()
    const tab2 = device(net, { storage: a.storage, lock })
    void tab2.engine.start()
    await settle()
    let confirmed = true
    const pending = tab2.engine.resetLocal(() => confirmed)
    confirmed = false
    release()
    expect(await pending).toEqual({ ok: false, message: SYNC_MESSAGES.resetCancelled })
    expect(tab2.engine.snapshot.connected).toBe(true)
  })
})

describe('tidsavbrudd', () => {
  test('et kall som aldri svarer, blir nettfeil etter tidsavbruddet; signalet sendes med', async () => {
    const net = server()
    const { code } = await connected(net)
    const a = device(net, { timeoutMs: 30 })
    await connect(a, code)
    net.override = () => new Promise<Response>(() => undefined)
    const started = Date.now()
    await a.engine.syncNow()
    expect(Date.now() - started).toBeLessThan(2_000)
    expect(a.engine.snapshot.status).toBe('offline')
    expect(net.calls.every((call) => call.signal)).toBe(true)
    // Det prøves igjen etter avtrappingen.
    expect(a.delays()).toEqual([RETRY_DELAYS_MS[0]])
  })
})

describe('køet runde', () => {
  test('«Synkroniser nå» mens en runde er i gang: ferdig først når den køede runden er ferdig', async () => {
    const net = server()
    const { a, code } = await connected(net)
    a.answer('q:first')
    // Mens den første runden sender, øves det mer (etter at kroppen er laget).
    net.beforePut = () => a.session.answer({ 'q:late': 1 }, net.clock.now)
    const first = a.engine.syncNow()
    const second = a.engine.syncNow()
    await second
    expect(Object.keys((await record(net, code))?.data?.results ?? {}).sort()).toEqual([
      'q:first',
      'q:late',
    ])
    await first
  })

  test('«Koble fra» venter også på runden som dekker den', async () => {
    const net = server()
    const { a, code } = await connected(net)
    a.answer('q:first')
    net.beforePut = () => a.session.answer({ 'q:late': 1 }, net.clock.now)
    void a.engine.syncNow()
    await a.engine.disconnect(true)
    expect(Object.keys((await record(net, code))?.data?.results ?? {}).sort()).toEqual([
      'q:first',
      'q:late',
    ])
  })
})

describe('avtrapping etter feil', () => {
  test('uten nett: 30 s, 2 min, 5 min, så hvert 15. min; ny øving gir ingen forespørsler imens', async () => {
    const net = server()
    const { a } = await connected(net)
    net.online = false
    a.answer('q:x')
    await a.tick()
    const seen: number[] = [...a.delays()]
    for (let i = 0; i < 4; i += 1) {
      const from = net.calls.length
      a.answer(`q:mer-${i}`)
      a.engine.onHidden()
      a.engine.onVisible()
      await settle()
      expect(net.calls.length).toBe(from)
      await a.tick()
      seen.push(...a.delays())
    }
    expect(seen).toEqual([30_000, 120_000, 300_000, 900_000, 900_000])
    net.online = true
    await a.tick()
    expect(a.engine.snapshot.status).toBe('synced')
    expect(a.engine.snapshot.dirty).toBe(false)
  })

  test('tjeneren har en nyere versjon: én time med svar hvert 20. s gir bare noen få GET', async () => {
    const net = server()
    const { a, code } = await connected(net)
    const raw = net.kv.map.get(await userKey(code)) ?? ''
    const rec = JSON.parse(raw) as { data: unknown }
    rec.data = { version: 99 }
    net.kv.map.set(await userKey(code), JSON.stringify(rec))
    const from = net.calls.length
    for (let i = 0; i < 180; i += 1) {
      a.answer(`q:${i}`)
      advance(net.clock, 20_000)
      await a.runDue()
    }
    expect(count(net, 'GET', from)).toBeLessThanOrEqual(8)
    expect(count(net, 'PUT', from)).toBe(0)
    expect(a.engine.snapshot).toMatchObject({ status: 'error', message: SYNC_MESSAGES.newer })
  })

  test('15-minutterstaket regnes på nytt etter en runde som feilet', async () => {
    const net = server()
    const { a } = await connected(net)
    net.online = false
    for (let i = 0; i < 90; i += 1) {
      a.answer(`q:${i}`)
      advance(net.clock, 20_000)
      await a.runDue()
    }
    net.online = true
    const from = net.calls.length
    for (let i = 0; i < 90; i += 1) {
      a.answer(`q:b${i}`)
      advance(net.clock, 20_000)
      await a.runDue()
    }
    // Ikke én runde per svar: høyst et par forsøk og sendinger på 30 minutter.
    expect(count(net, 'GET', from)).toBeLessThanOrEqual(4)
    expect(count(net, 'PUT', from)).toBeLessThanOrEqual(3)
    expect(a.delays()).toEqual([PUSH_DELAY_MS])
  })
})

describe('tjeneren', () => {
  const req = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })

  test('DELETE sletter en post som ikke kan leses (GET og PUT svarer 503 på den)', async () => {
    const kv = new FakeKv()
    const env = { SYNC: kv }
    const created = (await (
      await handle(req('POST', '/api/sync/users', { name: 'Kari' }), env)
    ).json()) as {
      code: string
    }
    const key = await userKey(created.code)
    for (const bad of ['{ødelagt', '[]', 'null', '{"name":"x"}']) {
      kv.map.set(key, bad)
      const auth = { authorization: `Bearer ${created.code}` }
      expect((await handle(req('GET', '/api/sync/progress', undefined, auth), env)).status).toBe(
        503,
      )
      const res = await handle(req('DELETE', '/api/sync/progress', undefined, auth), env)
      expect(res.status).toBe(200)
      expect(kv.map.has(key)).toBe(false)
      expect((await handle(req('DELETE', '/api/sync/progress', undefined, auth), env)).status).toBe(
        404,
      )
    }
  })

  test('svarene har tjenerens tid (`now`)', async () => {
    const kv = new FakeKv()
    const env = { SYNC: kv }
    const at = new Date('2026-11-23T10:00:00Z')
    const created = (await (
      await handle(req('POST', '/api/sync/users', { name: 'Kari' }), env, at)
    ).json()) as { code: string; rev: string; now: string }
    expect(created.now).toBe(at.toISOString())
    const auth = { authorization: `Bearer ${created.code}` }
    const got = (await (
      await handle(req('GET', '/api/sync/progress', undefined, auth), env, at)
    ).json()) as { now: string }
    expect(got.now).toBe(at.toISOString())
    const conflict = await handle(
      req('PUT', '/api/sync/progress', { data: { version: 2 } }, { ...auth, 'if-match': 'feil' }),
      env,
      at,
    )
    expect(conflict.status).toBe(409)
    expect(((await conflict.json()) as { now: string }).now).toBe(at.toISOString())
  })

  test('mislykkede brukerskrivinger brenner ikke telleren for nye brukere', async () => {
    const kv = new FakeKv()
    const env = { SYNC: kv }
    kv.failPut = (key) => key.startsWith('user:')
    for (let i = 0; i < 25; i += 1) {
      expect((await handle(req('POST', '/api/sync/users', { name: 'Kari' }), env)).status).toBe(503)
    }
    const counter = () =>
      [...kv.map.entries()].find(([key]) => key.startsWith('limit:users:'))?.[1] ?? null
    expect(counter()).toBe('0')
    kv.failPut = () => false
    expect((await handle(req('POST', '/api/sync/users', { name: 'Kari' }), env)).status).toBe(201)
    expect(counter()).toBe('1')
  })
})

describe('tekstene', () => {
  test('sendingen skjer når fanen skjules, og merket sier fra når endringer venter', () => {
    expect(SYNC_UI.pending).toContain('når fanen skjules')
    expect(SYNC_UI.pending).not.toContain('lukkes')
    expect(SYNC_UI.statusPending).toBe('Endringer venter på sending')
  })
})
