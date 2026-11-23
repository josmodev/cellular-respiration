// Synkroniseringen på tjeneren (worker/handle.ts) med et falskt KV-lager: alle endepunkter,
// grensene, 409-flyten og at koden aldri står i klartekst i lageret.
import { describe, expect, test } from 'vitest'
import {
  cleanName,
  type Env,
  generateCode,
  handle,
  type KvStore,
  LIMITS,
  userKey,
} from '../worker/handle'
import { WORDS } from '../worker/words'
import { CODE_PATTERN } from '../src/quiz/syncCode'

const ORIGIN = 'https://eksempel.workers.dev'

class FakeKv implements KvStore {
  map = new Map<string, string>()
  writes = 0
  failNext = false
  async get(key: string) {
    return this.map.get(key) ?? null
  }
  async put(key: string, value: string) {
    if (this.failNext) {
      this.failNext = false
      throw new Error('KV put failed')
    }
    this.writes += 1
    this.map.set(key, value)
  }
  async delete(key: string) {
    this.map.delete(key)
  }
}

function setup() {
  const kv = new FakeKv()
  const env: Env = {
    SYNC: kv,
    ASSETS: { fetch: async () => new Response('statisk', { status: 200 }) },
  }
  return { kv, env }
}

interface Call {
  method?: string
  body?: unknown
  raw?: string
  code?: string
  rev?: string
  headers?: Record<string, string>
}

function request(path: string, call: Call = {}): Request {
  const headers: Record<string, string> = { ...call.headers }
  if (call.body !== undefined || call.raw !== undefined)
    headers['content-type'] ??= 'application/json'
  if (call.code !== undefined) headers.authorization = `Bearer ${call.code}`
  if (call.rev !== undefined) headers['if-match'] = call.rev
  return new Request(`${ORIGIN}${path}`, {
    method: call.method ?? 'GET',
    headers,
    body: call.raw ?? (call.body !== undefined ? JSON.stringify(call.body) : undefined),
  })
}

async function send(env: Env, path: string, call: Call = {}, now?: Date) {
  const response = await handle(request(path, call), env, now)
  const text = await response.text()
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    body = { text }
  }
  return { status: response.status, body, headers: response.headers }
}

const sample = (n = 1) => ({
  version: 2,
  scheduler: 'fsrs',
  results: { 'q:q-pfk1': { n, history: [{ d: '2026-11-23', s: 1 }] } },
  cards: {},
  stairs: {},
  sets: {},
  journey: {},
  days: {},
  milestones: {},
})

async function newUser(env: Env, name = 'Kari') {
  const created = await send(env, '/api/sync/users', { method: 'POST', body: { name } })
  expect(created.status).toBe(201)
  return created.body as { name: string; code: string }
}

describe('koder', () => {
  test('ordlisten: minst 1024 ulike ord, bare a–z, 3–10 bokstaver', () => {
    expect(new Set(WORDS).size).toBe(WORDS.length)
    expect(WORDS.length).toBeGreaterThanOrEqual(1024)
    for (const word of WORDS) expect(word).toMatch(/^[a-z]{3,10}$/)
  })

  test('en ny kode er fire ord fra listen og to sifre', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i += 1) {
      const code = generateCode()
      expect(code).toMatch(CODE_PATTERN)
      const parts = code.split('-')
      for (const word of parts.slice(0, 4)) expect(WORDS).toContain(word)
      seen.add(code)
    }
    expect(seen.size).toBe(200)
  })
})

describe('endepunktene', () => {
  test('helse', async () => {
    const { env } = setup()
    const res = await send(env, '/api/sync/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  test('lag bruker → hent → lagre → hent → slett', async () => {
    const { env } = setup()
    const { name, code } = await newUser(env, '  Kari  Nordmann ')
    expect(name).toBe('Kari Nordmann')
    expect(code).toMatch(CODE_PATTERN)

    const first = await send(env, '/api/sync/progress', { code })
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ name: 'Kari Nordmann', data: null })
    const rev = first.body.rev as string

    const saved = await send(env, '/api/sync/progress', {
      method: 'PUT',
      code,
      rev,
      body: { data: sample() },
    })
    expect(saved.status).toBe(200)
    expect(saved.body.rev).not.toBe(rev)

    const again = await send(env, '/api/sync/progress', { code })
    expect(again.body).toMatchObject({ rev: saved.body.rev, data: sample() })

    const deleted = await send(env, '/api/sync/progress', { method: 'DELETE', code })
    expect(deleted.status).toBe(200)
    expect((await send(env, '/api/sync/progress', { code })).status).toBe(404)
    expect((await send(env, '/api/sync/progress', { method: 'DELETE', code })).status).toBe(404)
  })

  test('koden normaliseres: store bokstaver og mellomrom virker', async () => {
    const { env } = setup()
    const { code } = await newUser(env)
    const typed = code.toUpperCase().replaceAll('-', ' ')
    expect((await send(env, '/api/sync/progress', { code: typed })).status).toBe(200)
  })

  test('ukjent kode → 404 med norsk tekst; feil form → 401; ingen kode → 401', async () => {
    const { env } = setup()
    const unknown = await send(env, '/api/sync/progress', { code: 'lampe-skog-tavle-ost-42' })
    expect(unknown.status).toBe(404)
    expect(unknown.body).toEqual({
      error: 'not-found',
      message: 'Fant ingen bruker med denne koden.',
    })
    expect((await send(env, '/api/sync/progress', { code: 'hei' })).status).toBe(401)
    expect((await send(env, '/api/sync/progress')).status).toBe(401)
  })

  test('409 når rev ikke stemmer, med tjenerens versjon; ny lagring med riktig rev går', async () => {
    const { env } = setup()
    const { code } = await newUser(env)
    const rev0 = (await send(env, '/api/sync/progress', { code })).body.rev as string
    const a = await send(env, '/api/sync/progress', {
      method: 'PUT',
      code,
      rev: rev0,
      body: { data: sample(1) },
    })
    expect(a.status).toBe(200)
    // Enhet B har fortsatt rev0.
    const b = await send(env, '/api/sync/progress', {
      method: 'PUT',
      code,
      rev: rev0,
      body: { data: sample(2) },
    })
    expect(b.status).toBe(409)
    expect(b.body).toMatchObject({ error: 'conflict', rev: a.body.rev, data: sample(1) })
    expect(typeof b.body.message).toBe('string')
    const retry = await send(env, '/api/sync/progress', {
      method: 'PUT',
      code,
      rev: b.body.rev as string,
      body: { data: sample(3) },
    })
    expect(retry.status).toBe(200)
  })

  test('PUT uten If-Match → 428; med feil form på data → 400', async () => {
    const { env } = setup()
    const { code } = await newUser(env)
    const rev = (await send(env, '/api/sync/progress', { code })).body.rev as string
    expect(
      (await send(env, '/api/sync/progress', { method: 'PUT', code, body: { data: sample() } }))
        .status,
    ).toBe(428)
    for (const data of [null, [], 'tekst', { noVersion: true }]) {
      const res = await send(env, '/api/sync/progress', {
        method: 'PUT',
        code,
        rev,
        body: { data },
      })
      expect(res.status).toBe(400)
    }
    const raw = await send(env, '/api/sync/progress', { method: 'PUT', code, rev, raw: '{oops' })
    expect(raw.status).toBe(400)
  })

  test('ukjent adresse, feil metode, ikke JSON', async () => {
    const { env } = setup()
    expect((await send(env, '/api/sync/nope')).status).toBe(404)
    expect((await send(env, '/api/other')).status).toBe(404)
    expect((await send(env, '/api/sync/users')).status).toBe(405)
    expect((await send(env, '/api/sync/health', { method: 'POST', body: {} })).status).toBe(405)
    const text = await send(env, '/api/sync/users', {
      method: 'POST',
      raw: 'name=Kari',
      headers: { 'content-type': 'text/plain' },
    })
    expect(text.status).toBe(415)
  })

  test('alt utenfor /api går til de statiske filene', async () => {
    const { env } = setup()
    const res = await send(env, '/index.html')
    expect(res.body).toEqual({ text: 'statisk' })
  })

  test('en forespørsel fra et annet opphav avvises (ingen CORS)', async () => {
    const { env } = setup()
    const res = await send(env, '/api/sync/users', {
      method: 'POST',
      body: { name: 'Kari' },
      headers: { origin: 'https://ond.example' },
    })
    expect(res.status).toBe(403)
    const same = await send(env, '/api/sync/users', {
      method: 'POST',
      body: { name: 'Kari' },
      headers: { origin: ORIGIN },
    })
    expect(same.status).toBe(201)
  })

  test('en feil i lagringen gir 503 med norsk tekst', async () => {
    const { env, kv } = setup()
    kv.failNext = true
    const res = await send(env, '/api/sync/users', { method: 'POST', body: { name: 'Kari' } })
    expect(res.status).toBe(503)
    expect(res.body.message).toMatch(/Prøv igjen/)
  })
})

describe('grensene', () => {
  test('navn: 1–40 tegn, kontrolltegn blir mellomrom', async () => {
    const { env } = setup()
    for (const name of ['', '   ', 'x'.repeat(41), 42, null]) {
      const res = await send(env, '/api/sync/users', { method: 'POST', body: { name } })
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('bad-name')
    }
    expect(cleanName('x'.repeat(40))).toHaveLength(40)
    expect(cleanName('Æsa\u0000\nØ')).toBe('Æsa Ø')
    expect(cleanName('😀'.repeat(40))).not.toBeNull()
  })

  test(`kroppen: høyst ${LIMITS.bodyBytes} byte`, async () => {
    const { env } = setup()
    const { code } = await newUser(env)
    const rev = (await send(env, '/api/sync/progress', { code })).body.rev as string
    const big = { ...sample(), pad: 'x'.repeat(LIMITS.bodyBytes) }
    const res = await send(env, '/api/sync/progress', {
      method: 'PUT',
      code,
      rev,
      body: { data: big },
    })
    expect(res.status).toBe(413)
    expect(res.body.message).toMatch(/for stor/)
  })

  test(`høyst ${LIMITS.usersPerDay} nye brukere per døgn, så igjen neste døgn`, async () => {
    const { env } = setup()
    const day1 = new Date('2026-11-23T10:00:00Z')
    for (let i = 0; i < LIMITS.usersPerDay; i += 1) {
      const res = await send(
        env,
        '/api/sync/users',
        { method: 'POST', body: { name: `n${i}` } },
        day1,
      )
      expect(res.status).toBe(201)
    }
    const over = await send(env, '/api/sync/users', { method: 'POST', body: { name: 'x' } }, day1)
    expect(over.status).toBe(429)
    expect(over.body.error).toBe('too-many-users')
    const day2 = new Date('2026-11-24T00:30:00Z')
    expect(
      (await send(env, '/api/sync/users', { method: 'POST', body: { name: 'x' } }, day2)).status,
    ).toBe(201)
  })

  test(`høyst ${LIMITS.savesPerDay} lagringer per bruker per døgn, og én KV-skriving per lagring`, async () => {
    const { env, kv } = setup()
    const day1 = new Date('2026-11-23T10:00:00Z')
    const { code } = await newUser(env)
    let rev = (await send(env, '/api/sync/progress', { code })).body.rev as string
    const before = kv.writes
    for (let i = 0; i < LIMITS.savesPerDay; i += 1) {
      const res = await send(
        env,
        '/api/sync/progress',
        { method: 'PUT', code, rev, body: { data: sample(i + 1) } },
        day1,
      )
      expect(res.status).toBe(200)
      rev = res.body.rev as string
    }
    expect(kv.writes - before).toBe(LIMITS.savesPerDay)
    const over = await send(
      env,
      '/api/sync/progress',
      { method: 'PUT', code, rev, body: { data: sample() } },
      day1,
    )
    expect(over.status).toBe(429)
    expect(over.body.error).toBe('too-many-saves')
    const day2 = new Date('2026-11-24T00:30:00Z')
    const next = await send(
      env,
      '/api/sync/progress',
      { method: 'PUT', code, rev, body: { data: sample() } },
      day2,
    )
    expect(next.status).toBe(200)
  })
})

describe('personvern i lageret', () => {
  test('koden står aldri i klartekst: nøkkelen er SHA-256 av koden', async () => {
    const { env, kv } = setup()
    const { code } = await newUser(env)
    const rev = (await send(env, '/api/sync/progress', { code })).body.rev as string
    await send(env, '/api/sync/progress', { method: 'PUT', code, rev, body: { data: sample() } })
    const key = await userKey(code)
    expect(key).toMatch(/^user:[0-9a-f]{64}$/)
    expect(kv.map.has(key)).toBe(true)
    const words = code.split('-').slice(0, 4)
    for (const [k, v] of kv.map) {
      expect(k).not.toContain(code)
      expect(v).not.toContain(code)
      // Ikke engang ordene i rekkefølge.
      expect(v).not.toContain(words.join('-'))
    }
  })

  test('svaret på GET har ikke tellerne (day, saves) eller koden', async () => {
    const { env } = setup()
    const { code } = await newUser(env)
    const res = await send(env, '/api/sync/progress', { code })
    expect(Object.keys(res.body).sort()).toEqual(['data', 'name', 'rev', 'updatedAt'])
  })
})
