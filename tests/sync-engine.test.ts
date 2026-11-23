// Synkroniseringen på siden (src/quiz/syncEngine.ts) mot den ekte håndtereren på tjeneren
// (worker/handle.ts) med et falskt KV-lager: to «enheter» med hver sin lagring og fane
// (ProgressSession), falske tidtakere og et nett som kan slås av.
import { describe, expect, test } from 'vitest'
import {
  dayKey,
  exportProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
  withSettings,
} from '../src/quiz/progress'
import { syncHash } from '../src/quiz/progressMerge'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { createSyncApi } from '../src/quiz/syncApi'
import {
  MAX_CONFLICT_ROUNDS,
  PULL_INTERVAL_MS,
  PUSH_DELAY_MS,
  PUSH_MAX_WAIT_MS,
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
  writes = 0
  async get(key: string) {
    return this.map.get(key) ?? null
  }
  async put(key: string, value: string) {
    this.writes += 1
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

interface Server {
  env: Env
  kv: FakeKv
  online: boolean
  /** Ingen Worker: alt svarer som en statisk side (404 med HTML). */
  missing: boolean
  /** Svar som erstatter tjenerens (HTML-side, Cloudflares 429 osv.), eller null. */
  override: ((method: string) => Response | null) | null
  /** Kjøres rett før en PUT når frem (for å la en annen enhet komme først). */
  beforePut: (() => Promise<void>) | null
  calls: { method: string; path: string; keepalive: boolean }[]
  /** Klokken alle enhetene ser. */
  clock: { now: Date }
}

function server(): Server {
  const kv = new FakeKv()
  return {
    env: { SYNC: kv },
    kv,
    online: true,
    missing: false,
    override: null,
    beforePut: null,
    calls: [],
    clock: { now: new Date('2026-11-23T10:00:00Z') },
  }
}

const ORIGIN = 'https://eksempel.workers.dev'

/** En lås som Web Locks: én om gangen, i rekkefølge. */
function mutex() {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(run: () => Promise<T>): Promise<T> => {
    const next = tail.then(run, run)
    tail = next.catch(() => undefined)
    return next
  }
}

interface DeviceOptions {
  /** Delt lagring: en fane til på samme enhet. */
  storage?: KeyValueStorage & { map: Map<string, string> }
  lock?: <T>(run: () => Promise<T>) => Promise<T>
}

function device(net: Server, options: DeviceOptions = {}) {
  const storage = options.storage ?? memoryStorage()
  const session = new ProgressSession(storage)
  session.load()
  const timers = new Map<number, { run: () => void; ms: number; at: number }>()
  let nextTimer = 1
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    net.calls.push({ method, path, keepalive: init?.keepalive === true })
    if (!net.online) throw new TypeError('Failed to fetch')
    if (net.missing) {
      return new Response('<!doctype html>', {
        status: 404,
        headers: { 'content-type': 'text/html' },
      })
    }
    const replaced = net.override?.(method) ?? null
    if (replaced) return replaced
    if (method === 'PUT' && net.beforePut) {
      const run = net.beforePut
      net.beforePut = null
      await run()
    }
    return handle(new Request(`${ORIGIN}${path}`, init), net.env, net.clock.now)
  }) as typeof fetch
  const engine = new SyncEngine({
    api: createSyncApi(fetchImpl),
    storage,
    progress: () => {
      // Som i nettleseren: en annen fane kan ha skrevet.
      session.refresh()
      return session.progress
    },
    readOnly: () => session.blocked !== null,
    merge: (remote) => session.mergeRemote(remote, net.clock.now),
    replace: (remote) => session.replaceWith(remote, net.clock.now),
    now: () => net.clock.now,
    ...(options.lock ? { lock: options.lock } : {}),
    setTimer: (run, ms) => {
      const id = nextTimer++
      timers.set(id, { run, ms, at: net.clock.now.getTime() + ms })
      return id
    },
    clearTimer: (id) => void timers.delete(id as number),
  })
  return {
    storage,
    session,
    engine,
    timers,
    /** Én besvarelse, og beskjed til synkroniseringen (som appen gjør i progress.svelte.ts). */
    answer(key: string, score = 1, at = net.clock.now) {
      session.answer({ [key]: score }, at)
      engine.notifyLocalChange()
    },
    /** Kjører tidtakerne som er forfalt etter klokken (som i nettleseren). */
    async runDue() {
      const now = net.clock.now.getTime()
      let ran = false
      for (const [id, timer] of [...timers.entries()]) {
        if (timer.at > now || !timers.has(id)) continue
        timers.delete(id)
        timer.run()
        ran = true
      }
      if (ran) await settle()
    },
    /** Kjører tidtakerne som venter (det de starter, venter til neste kall). */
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

/** Lar løftene som er i gang, bli ferdige. */
async function settle() {
  for (let i = 0; i < 30; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

/** Flytter klokken frem. */
function advance(net: Server, ms: number) {
  net.clock.now = new Date(net.clock.now.getTime() + ms)
}

async function connected(net: Server, name = 'Kari') {
  const a = device(net)
  await a.engine.start()
  const created = await a.engine.createUser(name)
  if (!created.ok) throw new Error(created.message)
  const b = device(net)
  await b.engine.start()
  const found = await b.engine.lookup(created.code)
  if (!found.ok) throw new Error(found.message)
  await b.engine.connect(found)
  return { a, b, code: created.code }
}

/** Oppgavenøklene i tjenerens kopi. */
async function serverKeys(net: Server, code: string): Promise<string[]> {
  const raw = net.kv.map.get(await userKey(code))
  if (!raw) return []
  const record = JSON.parse(raw) as { data: { results?: Record<string, unknown> } | null }
  return Object.keys(record.data?.results ?? {}).sort()
}

/** Kopien før fletting som enheten tok den dagen (nøkkelen har også et løpenummer). */
function copyOn(storage: KeyValueStorage, day: string): string | null | undefined {
  const state = JSON.parse(storage.getItem(SYNC_STATE_KEY) ?? '{}') as {
    copies?: { key: string; day: string }[]
  }
  const copy = state.copies?.find((item) => item.day === day)
  return copy ? storage.getItem(copy.key) : undefined
}

const count = (net: Server, method: string, from = 0) =>
  net.calls.slice(from).filter((call) => call.method === method).length

describe('uten tjener', () => {
  test('ingen Worker (lokal utvikling): «ikke satt opp», ingenting kastes, øvingen virker', async () => {
    const net = server()
    net.missing = true
    const a = device(net)
    await a.engine.start()
    expect(a.engine.snapshot.status).toBe('unavailable')
    expect(a.engine.snapshot.message).toBe(SYNC_MESSAGES.missing)
    a.answer('q:q-pfk1')
    expect(a.timers.size).toBe(0)
    expect(a.keys()).toEqual(['q:q-pfk1'])
  })

  test('uten nett ved oppstart og ikke koblet: rolig melding, ingen tidtakere', async () => {
    const net = server()
    net.online = false
    const a = device(net)
    await a.engine.start()
    expect(a.engine.snapshot.status).toBe('unavailable')
    expect(a.engine.snapshot.connected).toBe(false)
  })
})

describe('hele flyten mellom to enheter', () => {
  test('lag bruker på A (med øving), koble B med koden: fremdriften kommer; øv på B, A får det', async () => {
    const net = server()
    const a = device(net)
    a.answer('q:q-pfk1')
    await a.engine.start()
    expect(a.engine.snapshot.status).toBe('disconnected')
    const before = net.calls.length
    const created = await a.engine.createUser('Kari')
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(a.engine.snapshot).toMatchObject({ status: 'synced', connected: true, name: 'Kari' })
    // Én forespørsel (POST med fremdriften), ingen GET eller PUT etterpå.
    expect(net.calls.slice(before).map((c) => c.method)).toEqual(['POST'])
    expect(await serverKeys(net, created.code)).toEqual(['q:q-pfk1'])

    const b = device(net)
    b.answer('q:q-hk')
    await b.engine.start()
    const found = await b.engine.lookup(created.code.toUpperCase().replaceAll('-', ' '))
    expect(found).toMatchObject({
      ok: true,
      name: 'Kari',
      localHasProgress: true,
      needsChoice: false,
    })
    if (!found.ok) return
    const localBefore = b.storage.getItem(PROGRESS_STORAGE_KEY)
    await b.engine.connect(found)
    expect(b.keys()).toEqual(['q:q-hk', 'q:q-pfk1'])
    expect(b.engine.snapshot.status).toBe('synced')
    // Den lokale øvingen på B ble tatt vare på, uendret, før flettingen.
    expect(copyOn(b.storage, dayKey(net.clock.now))).toBe(localBefore)

    // B øver: sendes 3 minutter etter siste endring.
    b.answer('q:q-gapdh')
    expect(b.delays()).toEqual([PUSH_DELAY_MS])
    expect(b.engine.snapshot.dirty).toBe(true)
    b.answer('q:q-pk')
    expect(b.timers.size).toBe(1)
    const sent = net.calls.length
    await b.tick()
    expect(net.calls.slice(sent).map((c) => c.method)).toEqual(['GET', 'PUT'])
    expect(b.engine.snapshot).toMatchObject({ status: 'synced', dirty: false })

    await a.engine.pull()
    expect(a.keys()).toEqual(['q:q-gapdh', 'q:q-hk', 'q:q-pfk1', 'q:q-pk'])
    expect(syncHash(a.session.progress)).toBe(syncHash(b.session.progress))
  })

  test('samtidige endringer: tjeneren endres mellom GET og PUT → 409, flett og prøv igjen', async () => {
    const net = server()
    const { a, b } = await connected(net)
    a.answer('q:a-only')
    b.answer('q:b-only')
    // A sender mens B er midt i sin runde (etter B sin GET, før B sin PUT).
    net.beforePut = async () => {
      net.beforePut = null
      await a.engine.syncNow()
    }
    const before = net.calls.length
    await b.tick()
    expect(count(net, 'PUT', before)).toBe(3) // B (409), A, B igjen
    expect(b.keys()).toEqual(['q:a-only', 'q:b-only'])
    await a.engine.pull()
    expect(a.keys()).toEqual(['q:a-only', 'q:b-only'])
    expect(a.engine.snapshot.status).toBe('synced')
  })

  test('uten nett: venter, prøver igjen, og sender når nettet er tilbake', async () => {
    const net = server()
    const { a, b } = await connected(net)
    net.online = false
    a.answer('q:offline')
    await a.tick()
    expect(a.engine.snapshot.status).toBe('offline')
    expect(a.engine.snapshot.dirty).toBe(true)
    expect(a.timers.size).toBe(1) // nytt forsøk senere
    a.answer('q:offline-2') // øvingen stanses ikke
    net.online = true
    a.engine.onOnline()
    await settle()
    expect(a.engine.snapshot.status).toBe('synced')
    await b.engine.pull()
    expect(b.keys()).toEqual(['q:offline', 'q:offline-2'])
  })

  test('når fanen skjules, sendes det straks med keepalive', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:x')
    const before = net.calls.length
    a.engine.onHidden()
    await settle()
    // Hent → flett → send; sendingen med keepalive.
    expect(net.calls.slice(before).map((c) => c.method)).toEqual(['GET', 'PUT'])
    const put = net.calls.slice(before).find((c) => c.method === 'PUT')
    expect(put?.keepalive).toBe(true)
    expect(a.engine.snapshot.status).toBe('synced')
    expect(a.timers.size).toBe(0)
  })

  test('fanen synlig igjen: henter høyst hvert 5. minutt', async () => {
    const net = server()
    const { a } = await connected(net)
    const before = net.calls.length
    a.engine.onVisible()
    await settle()
    expect(net.calls.length).toBe(before)
  })

  test('innstillingene følger ikke med', async () => {
    const net = server()
    const { a, b } = await connected(net)
    a.session.setSettings({ dailyGoal: 50, uptoWeek: 14 }, new Date())
    a.engine.notifyLocalChange()
    expect(a.timers.size).toBe(0)
    a.answer('q:x')
    await a.tick()
    await b.engine.pull()
    expect(b.session.progress.settings.dailyGoal).not.toBe(50)
    expect(b.session.progress.settings.uptoWeek).toBeNull()
  })

  test('slett brukeren på A: A kobles fra; B får beskjed, kobles fra og beholder sin fremdrift', async () => {
    const net = server()
    const { a, b } = await connected(net)
    a.answer('q:x')
    b.answer('q:b-usendt')
    const deleted = await a.engine.deleteUser()
    expect(deleted).toEqual({ ok: true, message: SYNC_MESSAGES.deleted })
    expect(a.engine.snapshot.connected).toBe(false)
    expect(a.keys()).toEqual(['q:x']) // fremdriften står lokalt
    await b.engine.syncNow()
    expect(b.engine.snapshot).toMatchObject({
      status: 'disconnected',
      connected: false,
      message: SYNC_MESSAGES.gone,
    })
    expect(b.engine.code).toBeNull()
    expect(b.keys()).toEqual(['q:b-usendt'])
    expect(b.timers.size).toBe(0)
    // Ny øving på B prøver ikke å sende noe.
    const calls = net.calls.length
    b.answer('q:b-2')
    await b.tick()
    expect(net.calls.length).toBe(calls)
    expect([...net.kv.map.keys()].filter((k) => k.startsWith('user:'))).toEqual([])
  })

  test('koble fra: koden glemmes, progresjonen står, og det som ikke var sendt, sendes først', async () => {
    const net = server()
    const { a, b } = await connected(net)
    a.answer('q:last')
    await a.engine.disconnect()
    expect(a.engine.snapshot).toMatchObject({ connected: false, status: 'disconnected' })
    expect(a.engine.code).toBeNull()
    expect(a.storage.map.get(SYNC_STATE_KEY)).not.toMatch(/"code"/)
    expect(a.keys()).toEqual(['q:last'])
    await b.engine.pull()
    expect(b.keys()).toEqual(['q:last'])
  })
})

describe('bytte bruker på en enhet', () => {
  test('koblet til en annen bruker før: spør; «legg til side» tar kopi og starter med den nye', async () => {
    const net = server()
    const { a } = await connected(net, 'Kari')
    a.answer('q:kari')
    await a.engine.disconnect()

    const other = device(net)
    await other.engine.start()
    const ola = await other.engine.createUser('Ola')
    if (!ola.ok) throw new Error(ola.message)
    other.answer('q:ola')
    await other.tick()

    const found = await a.engine.lookup(ola.code)
    expect(found).toMatchObject({ ok: true, name: 'Ola', needsChoice: true })
    if (!found.ok) return
    const before = a.session.progress
    await a.engine.connect(found, 'aside')
    expect(a.keys()).toEqual(['q:ola'])
    expect(a.storage.map.get(SYNC_BACKUP_KEY)).toBe(serializeProgress(before))
    // Innstillingene på enheten står.
    expect(a.session.progress.settings).toEqual(before.settings)
  })

  test('«flett inn» tar med øvingen inn i den nye brukeren', async () => {
    const net = server()
    const { a } = await connected(net, 'Kari')
    a.answer('q:kari')
    await a.engine.disconnect()
    const other = device(net)
    await other.engine.start()
    const ola = await other.engine.createUser('Ola')
    if (!ola.ok) throw new Error(ola.message)
    const found = await a.engine.lookup(ola.code)
    if (!found.ok) throw new Error(found.message)
    await a.engine.connect(found, 'merge')
    await other.engine.pull()
    expect(other.keys()).toEqual(['q:kari'])
  })

  test('koblet til samme bruker igjen: ingen spørsmål', async () => {
    const net = server()
    const { a, code } = await connected(net)
    a.answer('q:x')
    await a.engine.disconnect()
    const found = await a.engine.lookup(code)
    expect(found).toMatchObject({ ok: true, needsChoice: false })
  })

  test('alt koblet: lookup sier fra i stedet for å bytte', async () => {
    const net = server()
    const { a, code } = await connected(net)
    expect(await a.engine.lookup(code)).toEqual({
      ok: false,
      message: SYNC_MESSAGES.alreadyConnected('Kari'),
    })
    expect(await a.engine.lookup('lampe-skog-tavle-ost-42')).toEqual({
      ok: false,
      message: SYNC_MESSAGES.otherUser('Kari'),
    })
  })

  test('«Lag bruker» på en enhet med en annen brukers øving: spør først', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:x')
    await a.engine.disconnect()
    expect(a.engine.createNeedsChoice()).toBe(true)
    const fresh = device(net)
    fresh.answer('q:y')
    expect(fresh.engine.createNeedsChoice()).toBe(false)
  })
})

describe('feil og vern', () => {
  test('feil kode: tydelig melding, ingenting endres', async () => {
    const net = server()
    const a = device(net)
    await a.engine.start()
    expect(await a.engine.lookup('hei')).toEqual({ ok: false, message: SYNC_MESSAGES.badCode })
    expect(await a.engine.lookup('lampe-skog-tavle-ost-42')).toEqual({
      ok: false,
      message: 'Fant ingen bruker med denne koden.',
    })
  })

  test('progresjon fra en nyere versjon av siden på tjeneren flettes ikke', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    const got = await createSyncApi(async (input, init) =>
      handle(new Request(`${ORIGIN}${String(input)}`, init), net.env),
    ).getProgress(code)
    if (!got.ok) throw new Error('get')
    const put = await createSyncApi(async (input, init) =>
      handle(new Request(`${ORIGIN}${String(input)}`, init), net.env),
    ).putProgress(code, got.value.rev, { ...a.session.progress, version: 99 } as never)
    expect(put.ok).toBe(true)
    b.answer('q:b')
    await b.engine.syncNow()
    expect(b.engine.snapshot).toMatchObject({ status: 'error', message: SYNC_MESSAGES.newer })
    expect(b.keys()).toEqual(['q:b'])
  })

  test('lagringen i nettleseren er sperret: synkroniseringen står stille', async () => {
    const net = server()
    const { code } = await connected(net)
    const storage = memoryStorage()
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ version: 99 }))
    storage.setItem(SYNC_STATE_KEY, JSON.stringify({ v: 1, code, name: 'Kari' }))
    const session = new ProgressSession(storage)
    session.load()
    const engine = new SyncEngine({
      api: createSyncApi(async (input, init) =>
        handle(new Request(`${ORIGIN}${String(input)}`, init), net.env),
      ),
      storage,
      progress: () => session.progress,
      readOnly: () => session.blocked !== null,
      merge: (remote) => session.mergeRemote(remote, new Date()),
      replace: (remote) => session.replaceWith(remote, new Date()),
    })
    await engine.start()
    expect(engine.snapshot.status).toBe('paused')
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBe(JSON.stringify({ version: 99 }))
  })

  test('koden lagres bare under synk-nøkkelen og aldri i fremdriften', async () => {
    const net = server()
    const { a, code } = await connected(net)
    a.answer('q:x')
    await a.tick()
    for (const [key, value] of a.storage.map) {
      if (key === SYNC_STATE_KEY) expect(value).toContain(code)
      else expect(value).not.toContain(code)
    }
  })

  test('endring av innstillinger alene gjør ikke enheten «ikke synkronisert»', () => {
    const p = device(server()).session.progress
    expect(syncHash(withSettings(p, { dailyGoal: 0 }))).toBe(syncHash(p))
  })
})

describe('hent før send: en nullstilt eller importert enhet skriver aldri over tjeneren', () => {
  test('nullstilling uten å koble fra (som før): tjenerens kopi står, og flettingen henter alt tilbake', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    a.answer('q:q-1')
    a.answer('q:q-2')
    await a.tick()
    a.session.reset()
    a.engine.notifyLocalChange()
    await a.tick()
    expect(await serverKeys(net, code)).toEqual(['q:q-1', 'q:q-2'])
    // En ny enhet får alt.
    const c = device(net)
    await c.engine.start()
    const found = await c.engine.lookup(code)
    if (!found.ok) throw new Error(found.message)
    await c.engine.connect(found)
    expect(c.keys()).toEqual(['q:q-1', 'q:q-2'])
    await b.engine.syncNow()
    expect(b.keys()).toEqual(['q:q-1', 'q:q-2'])
  })

  test('uken som forsvant: B har ikke hentet siste uke, A nullstiller; uken står på tjeneren', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    a.answer('q:old')
    await a.tick()
    await b.engine.syncNow()
    a.answer('q:week-1')
    a.answer('q:week-2')
    await a.tick()
    a.session.reset()
    a.engine.notifyLocalChange()
    await a.tick()
    await b.engine.syncNow()
    await a.engine.syncNow()
    expect(await serverKeys(net, code)).toEqual(['q:old', 'q:week-1', 'q:week-2'])
    expect(b.keys()).toEqual(['q:old', 'q:week-1', 'q:week-2'])
  })

  test('import av en gammel fil (erstatter lokalt) flettes inn på tjeneren i stedet for å erstatte', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    a.answer('q:old')
    await a.tick()
    const oldFile = exportProgress(a.session.progress, net.clock.now)
    a.answer('q:week-1')
    a.answer('q:week-2')
    await a.tick()
    a.session.importText(oldFile, net.clock.now)
    a.engine.notifyLocalChange()
    await a.tick()
    expect(await serverKeys(net, code)).toEqual(['q:old', 'q:week-1', 'q:week-2'])
    expect(a.keys()).toEqual(['q:old', 'q:week-1', 'q:week-2'])
    await b.engine.syncNow()
    expect(b.keys()).toEqual(['q:old', 'q:week-1', 'q:week-2'])
  })

  test('«Importer» på en koblet enhet fletter filen inn, her og på tjeneren', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    const other = device(server())
    other.answer('q:from-file')
    const file = exportProgress(other.session.progress, net.clock.now)
    b.answer('q:b-week')
    await b.tick()
    a.answer('q:a-unsent')
    expect(a.session.previewImport(file, 'Kari').message).toMatch(/flettes inn/)
    const outcome = a.session.importMerge(file, net.clock.now)
    expect(outcome.ok).toBe(true)
    // Usendt øving her står (filen erstatter ikke).
    expect(a.keys()).toEqual(['q:a-unsent', 'q:from-file'])
    a.engine.notifyLocalChange()
    await a.tick()
    expect(await serverKeys(net, code)).toEqual(['q:a-unsent', 'q:b-week', 'q:from-file'])
  })

  test('«Koble fra og nullstill denne enheten»: det usendte sendes først, tjeneren står urørt', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    a.answer('q:q-1')
    const out = await a.engine.disconnect(true)
    expect(out.ok).toBe(true)
    a.session.reset()
    a.engine.notifyLocalChange()
    await a.tick()
    expect(a.engine.snapshot.connected).toBe(false)
    expect(a.keys()).toEqual([])
    expect(await serverKeys(net, code)).toEqual(['q:q-1'])
    await b.engine.syncNow()
    expect(b.keys()).toEqual(['q:q-1'])
  })

  test('«Koble fra og nullstill» uten nett: kobles ikke fra (det usendte ville gått tapt)', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:usendt')
    net.online = false
    const out = await a.engine.disconnect(true)
    expect(out).toEqual({ ok: false, message: SYNC_MESSAGES.notSent })
    expect(a.engine.snapshot.connected).toBe(true)
  })

  test('«Slett fremdriften også på tjeneren»: brukeren slettes; B beholder sin kopi og får beskjed', async () => {
    const net = server()
    const { a, b, code } = await connected(net)
    a.answer('q:q-1')
    await a.tick()
    await b.engine.syncNow()
    const out = await a.engine.deleteUser()
    expect(out.ok).toBe(true)
    a.session.reset()
    expect(net.kv.map.has(await userKey(code))).toBe(false)
    await b.engine.syncNow()
    expect(b.engine.snapshot).toMatchObject({ connected: false, message: SYNC_MESSAGES.gone })
    expect(b.keys()).toEqual(['q:q-1'])
  })
})

describe('ingen unødvendige skrivinger', () => {
  test('uten endring sendes ingen PUT: «Synkroniser nå» henter bare', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:x')
    await a.tick()
    const before = net.calls.length
    await a.engine.syncNow()
    await a.engine.syncNow()
    expect(net.calls.slice(before).map((c) => c.method)).toEqual(['GET', 'GET'])
  })

  test('tidtakeren og skjult fane uten endring: ingen forespørsel i det hele tatt', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:x')
    await a.tick()
    const before = net.calls.length
    a.engine.onHidden()
    a.session.setSettings({ dailyGoal: 40 }, net.clock.now) // innstillinger synkes ikke
    a.engine.notifyLocalChange()
    await a.tick()
    expect(net.calls.length).toBe(before)
  })

  test('sendingen utsettes til 3 min etter siste endring, men høyst 15 min etter den første', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:0')
    expect(a.delays()).toEqual([PUSH_DELAY_MS])
    // Et svar hvert minutt: tidtakeren startes på nytt, men aldri lenger enn til 15 min.
    for (let minute = 1; minute <= 14; minute += 1) {
      advance(net, 60_000)
      a.answer(`q:${minute}`)
      expect(a.timers.size).toBe(1)
    }
    expect(a.delays()[0]).toBe(PUSH_MAX_WAIT_MS - 14 * 60_000)
  })

  test('realistisk økt: et svar hvert 20. s i én time, med en pause på 10 min → KV-skrivinger', async () => {
    const net = server()
    const { a, code } = await connected(net)
    const writes = net.kv.writes
    const before = net.calls.length
    for (let second = 0; second < 60 * 60; second += 20) {
      const pause = second >= 25 * 60 && second < 35 * 60
      if (!pause) a.answer(`q:s-${second}`)
      await a.runDue()
      advance(net, 20_000)
    }
    advance(net, PUSH_DELAY_MS)
    await a.runDue()
    const puts = count(net, 'PUT', before)
    const kvWrites = net.kv.writes - writes
    console.log(
      `Økt (1 t, 150 svar, 10 min pause): ${puts} PUT, ${count(net, 'GET', before)} GET, ${kvWrites} KV-skrivinger`,
    )
    expect(kvWrites).toBe(puts)
    expect(puts).toBeLessThanOrEqual(6)
    expect(await serverKeys(net, code)).toHaveLength(150)
  }, 20_000)
})

describe('kopien før fletting', () => {
  test('tas FØR flettingen og er teksten som lå der; bare én per dag', async () => {
    const net = server()
    const { a, b } = await connected(net)
    b.answer('q:b')
    await b.tick()
    a.answer('q:a')
    const before = a.storage.getItem(PROGRESS_STORAGE_KEY)
    // Flettingen skal se kopien allerede på plass.
    const merge = a.session.mergeRemote.bind(a.session)
    let copyAtMerge: string | null | undefined
    a.session.mergeRemote = (remote, now) => {
      copyAtMerge = copyOn(a.storage, dayKey(net.clock.now))
      merge(remote, now)
    }
    await a.engine.syncNow()
    expect(copyAtMerge).toBe(before)
    expect(a.keys()).toEqual(['q:a', 'q:b'])
    // Samme dag: ingen ny kopi.
    b.answer('q:b2')
    await b.tick()
    await a.engine.syncNow()
    expect(copyOn(a.storage, dayKey(net.clock.now))).toBe(before)
  })

  test('går ikke kopien, flettes det ikke', async () => {
    const net = server()
    const { a, b } = await connected(net)
    b.answer('q:b')
    await b.tick()
    a.answer('q:a')
    const setItem = a.storage.setItem
    a.storage.setItem = (key, value) => {
      if (key.startsWith(SYNC_COPY_PREFIX)) throw new Error('full')
      setItem(key, value)
    }
    await a.engine.syncNow()
    expect(a.engine.snapshot).toMatchObject({
      status: 'error',
      message: SYNC_MESSAGES.backupFailed,
    })
    expect(a.keys()).toEqual(['q:a'])
  })

  test('rotasjon: de tre siste dagene står, eldre slettes, og tilkobling nektes aldri', async () => {
    const net = server()
    const a = device(net)
    await a.engine.start()
    const created = await a.engine.createUser('Kari')
    if (!created.ok) throw new Error(created.message)
    const b = device(net)
    await b.engine.start()
    b.storage.setItem(`${SYNC_BACKUP_KEY}`, 'en gammel kopi som aldri slettes')
    for (let day = 0; day < 25; day += 1) {
      a.answer(`q:a-${day}`)
      await a.tick()
      b.answer(`q:b-${day}`)
      const found = await b.engine.lookup(created.code)
      if (!found.ok) throw new Error(found.message)
      await b.engine.connect(found)
      expect(b.engine.snapshot.status, `dag ${day}`).toBe('synced')
      await b.engine.disconnect()
      advance(net, 24 * 60 * 60_000)
    }
    const copies = [...b.storage.map.keys()].filter((key) => key.startsWith(SYNC_COPY_PREFIX))
    expect(copies).toHaveLength(SYNC_COPIES)
    expect(b.storage.getItem(SYNC_BACKUP_KEY)).toBe('en gammel kopi som aldri slettes')
  })
})

describe('tjeneren svarer ikke som den skal', () => {
  test('HTML-svar mens enheten er koblet: «svarer ikke akkurat nå», prøver igjen, står koblet', async () => {
    const net = server()
    const { a } = await connected(net)
    net.override = () =>
      new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })
    a.answer('q:x')
    await a.tick()
    expect(a.engine.snapshot).toMatchObject({
      status: 'waiting',
      message: SYNC_MESSAGES.noAnswer,
      connected: true,
    })
    expect(a.timers.size).toBe(1)
    net.override = null
    await a.tick()
    expect(a.engine.snapshot.status).toBe('synced')
  })

  test('Cloudflares 429 (gratisgrensen): egen tekst, prøver igjen senere', async () => {
    const net = server()
    const { a } = await connected(net)
    net.override = () =>
      new Response('Too Many Requests', { status: 429, headers: { 'content-type': 'text/plain' } })
    a.answer('q:x')
    await a.tick()
    expect(a.engine.snapshot).toMatchObject({ status: 'waiting', message: SYNC_MESSAGES.freeLimit })
    expect(a.delays()).toEqual([15 * 60_000])
  })

  test('HTML ved oppstart på en koblet enhet: venter på tjeneren, ikke «ikke satt opp»', async () => {
    const net = server()
    const { a } = await connected(net)
    net.missing = true
    await a.engine.start()
    expect(a.engine.snapshot).toMatchObject({ status: 'waiting', connected: true })
  })

  test('«for mange lagringer i dag» (429 fra Workeren): ingen nye forsøk før neste døgn', async () => {
    const net = server()
    const { a, code } = await connected(net)
    const key = await userKey(code)
    const record = JSON.parse(net.kv.map.get(key)!)
    net.kv.map.set(key, JSON.stringify({ ...record, day: '2026-11-23', saves: 150 }))
    a.answer('q:x')
    await a.tick()
    expect(a.engine.snapshot).toMatchObject({
      status: 'error',
      message: SYNC_MESSAGES.tooManySaves,
    })
    const calls = net.calls.length
    a.answer('q:y')
    await a.tick()
    a.engine.onHidden()
    await settle()
    expect(net.calls.length).toBe(calls)
    advance(net, 24 * 60 * 60_000)
    a.answer('q:z')
    await a.tick()
    expect(a.engine.snapshot.status).toBe('synced')
    expect(await serverKeys(net, code)).toEqual(['q:x', 'q:y', 'q:z'])
  })

  test('409 hele tiden: høyst MAX_CONFLICT_ROUNDS PUT per forsøk, så pause', async () => {
    const net = server()
    const { a, code } = await connected(net)
    const key = await userKey(code)
    const get = net.kv.get.bind(net.kv)
    let n = 0
    net.kv.get = async (k: string) => {
      const value = await get(k)
      if (k !== key || value === null) return value
      n += 1
      return JSON.stringify({ ...JSON.parse(value), rev: `${n}-flip` })
    }
    const before = net.calls.length
    a.answer('q:x')
    await a.tick()
    expect(count(net, 'PUT', before)).toBe(MAX_CONFLICT_ROUNDS)
    expect(a.engine.snapshot).toMatchObject({ status: 'error', message: SYNC_MESSAGES.conflicts })
    expect(a.delays()).toEqual([30_000])
  })

  test('uten tjener: en kode (fra en lenke) sendes ingen steder', async () => {
    const net = server()
    net.missing = true
    const a = device(net)
    await a.engine.start()
    const before = net.calls.length
    expect(await a.engine.lookup('lampe-skog-tavle-ost-42')).toEqual({
      ok: false,
      message: SYNC_MESSAGES.missing,
    })
    expect(await a.engine.createUser('Kari')).toEqual({ ok: false, message: SYNC_MESSAGES.missing })
    expect(net.calls.length).toBe(before)
  })
})

describe('lag bruker', () => {
  test('«legg til side»: kopien tas først; feiler kallet, står fremdriften urørt og ingen bruker finnes', async () => {
    const net = server()
    const { a } = await connected(net)
    a.answer('q:kari')
    await a.engine.disconnect()
    net.online = false
    const out = await a.engine.createUser('Ola', 'aside')
    expect(out.ok).toBe(false)
    expect(a.keys()).toEqual(['q:kari'])
    expect(a.engine.snapshot.connected).toBe(false)
    net.online = true
    const ok = await a.engine.createUser('Ola', 'aside')
    expect(ok.ok).toBe(true)
    expect(a.keys()).toEqual([])
    expect(a.storage.getItem(SYNC_BACKUP_KEY)).toContain('q:kari')
  })

  test('to KV-skrivinger (telleren og brukeren), og fremdriften er med', async () => {
    const net = server()
    const a = device(net)
    a.answer('q:a')
    await a.engine.start()
    const writes = net.kv.writes
    const created = await a.engine.createUser('Kari')
    if (!created.ok) throw new Error(created.message)
    expect(net.kv.writes - writes).toBe(2)
    expect(await serverKeys(net, created.code)).toEqual(['q:a'])
    expect(a.engine.snapshot.dirty).toBe(false)
  })
})

describe('to faner på samme enhet', () => {
  test('bare én fane sender; en endring fra den andre fanen sendes ikke to ganger', async () => {
    const net = server()
    const { a, code } = await connected(net)
    const lock = mutex()
    const tab1 = device(net, { storage: a.storage, lock })
    const tab2 = device(net, { storage: a.storage, lock })
    await tab1.engine.start()
    await tab2.engine.start()
    tab1.answer('q:tab1')
    // Fanen som ikke gjorde endringen, får bare `storage`-hendelsen (ingen notifyLocalChange).
    tab2.session.refresh()
    tab2.engine.reloadState()
    expect(tab2.timers.size).toBe(0)
    const before = net.calls.length
    await Promise.all([tab1.tick(), tab2.tick(), tab1.engine.syncNow(), tab2.engine.syncNow()])
    await settle()
    expect(count(net, 'PUT', before)).toBe(1)
    expect(await serverKeys(net, code)).toEqual(['q:tab1'])
  })

  test('tidtakeren går etter at en annen fane har sendt (hendelsen gikk tapt): ingen forespørsel', async () => {
    const net = server()
    const { a } = await connected(net)
    const tab1 = device(net, { storage: a.storage })
    const tab2 = device(net, { storage: a.storage })
    await Promise.all([tab1.engine.start(), tab2.engine.start()])
    tab1.answer('q:1')
    expect(tab1.timers.size).toBe(1)
    await tab2.engine.syncNow() // fane 2 sender det fane 1 gjorde
    const before = net.calls.length
    await tab1.tick() // fane 1 fikk ikke `storage`-hendelsen
    expect(net.calls.length).toBe(before)
    expect(tab1.engine.snapshot.dirty).toBe(false)
  })

  test('låsen holder rundene etter hverandre: to faner som sender samtidig, gir én PUT', async () => {
    const net = server()
    const { a } = await connected(net)
    const lock = mutex()
    const tab1 = device(net, { storage: a.storage, lock })
    const tab2 = device(net, { storage: a.storage, lock })
    await Promise.all([tab1.engine.start(), tab2.engine.start()])
    tab1.answer('q:1')
    tab2.answer('q:2') // skrives oppå fane 1 (progressSession leser på nytt først)
    const before = net.calls.length
    tab1.engine.onHidden()
    tab2.engine.onHidden()
    await settle()
    expect(count(net, 'PUT', before)).toBe(1)
    expect(tab2.keys()).toEqual(['q:1', 'q:2'])
  })
})

describe('henting når det øves igjen', () => {
  test('fanen har stått åpen: første svar etter minst 5 min pause henter med en gang (uten å sende)', async () => {
    const net = server()
    const { a, b } = await connected(net)
    b.answer('q:fra-b')
    await b.tick()
    advance(net, PULL_INTERVAL_MS + 1)
    const before = net.calls.length
    a.answer('q:a')
    await settle()
    expect(net.calls.slice(before).map((c) => c.method)).toEqual(['GET'])
    expect(a.keys()).toEqual(['q:a', 'q:fra-b'])
    // Det nye svaret sendes av tidtakeren som før.
    expect(a.delays()).toEqual([PUSH_DELAY_MS])
    // Neste svar like etter henter ikke igjen.
    a.answer('q:a2')
    await settle()
    expect(net.calls.length).toBe(before + 1)
  })
})
