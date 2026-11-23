// Synkroniseringen på siden (src/quiz/syncEngine.ts) mot den ekte håndtereren på tjeneren
// (worker/handle.ts) med et falskt KV-lager: to «enheter» med hver sin lagring og fane
// (ProgressSession), falske tidtakere og et nett som kan slås av.
import { describe, expect, test } from 'vitest'
import { PROGRESS_STORAGE_KEY, serializeProgress, withSettings } from '../src/quiz/progress'
import { syncHash } from '../src/quiz/progressMerge'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { createSyncApi } from '../src/quiz/syncApi'
import {
  PUSH_DELAY_MS,
  SYNC_BACKUP_KEY,
  SYNC_MESSAGES,
  SYNC_STATE_KEY,
  SyncEngine,
} from '../src/quiz/syncEngine'
import { type Env, handle, type KvStore } from '../worker/handle'

class FakeKv implements KvStore {
  map = new Map<string, string>()
  async get(key: string) {
    return this.map.get(key) ?? null
  }
  async put(key: string, value: string) {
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
  calls: { method: string; path: string; keepalive: boolean }[]
}

function server(): Server {
  const kv = new FakeKv()
  return { env: { SYNC: kv }, kv, online: true, missing: false, calls: [] }
}

const ORIGIN = 'https://eksempel.workers.dev'

function device(net: Server) {
  const storage = memoryStorage()
  const session = new ProgressSession(storage)
  session.load()
  const timers = new Map<number, { run: () => void; ms: number }>()
  let nextTimer = 1
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    net.calls.push({ method: init?.method ?? 'GET', path, keepalive: init?.keepalive === true })
    if (!net.online) throw new TypeError('Failed to fetch')
    if (net.missing) {
      return new Response('<!doctype html>', {
        status: 404,
        headers: { 'content-type': 'text/html' },
      })
    }
    return handle(new Request(`${ORIGIN}${path}`, init), net.env)
  }) as typeof fetch
  const engine = new SyncEngine({
    api: createSyncApi(fetchImpl),
    storage,
    progress: () => session.progress,
    readOnly: () => session.blocked !== null,
    merge: (remote) => session.mergeRemote(remote, new Date()),
    replace: (remote) => session.replaceWith(remote, new Date()),
    setTimer: (run, ms) => {
      const id = nextTimer++
      timers.set(id, { run, ms })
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
    answer(key: string, score = 1, at = new Date()) {
      session.answer({ [key]: score }, at)
      engine.notifyLocalChange()
    },
    /** Kjører tidtakerne som venter (det de starter, venter til neste kall). */
    async tick() {
      const due = [...timers.entries()]
      timers.clear()
      for (const [, timer] of due) timer.run()
      await settle()
    },
    keys: () => Object.keys(session.progress.results).sort(),
  }
}

/** Lar løftene som er i gang, bli ferdige. */
async function settle() {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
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
  test('lag bruker på A (med øving), koble B med koden: progresjonen kommer; øv på B, A får det', async () => {
    const net = server()
    const a = device(net)
    a.answer('q:q-pfk1')
    await a.engine.start()
    expect(a.engine.snapshot.status).toBe('disconnected')
    const created = await a.engine.createUser('Kari')
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(a.engine.snapshot).toMatchObject({ status: 'synced', connected: true, name: 'Kari' })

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
    await b.engine.connect(found)
    expect(b.keys()).toEqual(['q:q-hk', 'q:q-pfk1'])
    expect(b.engine.snapshot.status).toBe('synced')
    // Den lokale øvingen på B ble tatt vare på før første fletting.
    expect(b.storage.map.get(SYNC_BACKUP_KEY)).toContain('q:q-hk')

    // B øver: sendes etter 60 s.
    b.answer('q:q-gapdh')
    expect([...b.timers.values()].map((t) => t.ms)).toEqual([PUSH_DELAY_MS])
    expect(b.engine.snapshot.dirty).toBe(true)
    b.answer('q:q-pk')
    expect(b.timers.size).toBe(1)
    await b.tick()
    expect(b.engine.snapshot).toMatchObject({ status: 'synced', dirty: false })

    await a.engine.pull()
    expect(a.keys()).toEqual(['q:q-gapdh', 'q:q-hk', 'q:q-pfk1', 'q:q-pk'])
    expect(syncHash(a.session.progress)).toBe(syncHash(b.session.progress))
  })

  test('samtidige endringer på begge: 409, flett og prøv igjen; ingen øving går tapt', async () => {
    const net = server()
    const { a, b } = await connected(net)
    a.answer('q:a-only')
    b.answer('q:b-only')
    await a.tick()
    const before = net.calls.length
    await b.tick()
    const puts = net.calls.slice(before).filter((c) => c.method === 'PUT')
    expect(puts.length).toBe(2) // den første fikk 409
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

  test('slett brukeren på A: A kobles fra, B får beskjed om at brukeren er borte', async () => {
    const net = server()
    const { a, b } = await connected(net)
    a.answer('q:x')
    const deleted = await a.engine.deleteUser()
    expect(deleted).toEqual({ ok: true, message: SYNC_MESSAGES.deleted })
    expect(a.engine.snapshot.connected).toBe(false)
    expect(a.keys()).toEqual(['q:x']) // progresjonen står lokalt
    await b.engine.syncNow()
    expect(b.engine.snapshot).toMatchObject({ status: 'error', message: SYNC_MESSAGES.gone })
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
