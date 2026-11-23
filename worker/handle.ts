// Synkroniseringen på tjeneren (docs/synkronisering.md): en ren funksjon `handle(request, env)`
// som kan testes med et falskt KV-lager. worker/index.ts kobler den til Cloudflare.
//
//   GET    /api/sync/health     → { ok: true }
//   POST   /api/sync/users      { name, data? } → 201 { name, code, rev, updatedAt, now }
//   GET    /api/sync/progress   Authorization: Bearer <kode> → { name, rev, updatedAt, data, now }
//   PUT    /api/sync/progress   If-Match: <rev>, { data } → { rev, updatedAt, now }, eller 409
//                               med tjenerens versjon (og `now`) når rev ikke stemmer
//   DELETE /api/sync/progress   sletter posten (uten å lese den)
//
// `now` er tjenerens klokke (ISO 8601). Siden bruker den som pålitelig «nå» i flettingen,
// så en enhet med klokken feil ikke kan avgjøre hva som er «i fremtiden» (progressMerge.ts).
//
// Lagringen: nøkkelen er `user:` + SHA-256 av koden (koden selv lagres aldri), verdien er
// { name, rev, updatedAt, data, day, saves }. Navnet er bare til visning. Koder logges aldri.
//
// Feil svarer med { error: '<kode>', message: '<norsk tekst>' }, og siden viser teksten.
import { CODE_DIGITS, CODE_PATTERN, CODE_WORDS, normalizeCode } from '../src/quiz/syncCode'
import { WORDS } from './words'

/** Den delen av Cloudflares KV-binding som brukes (lokalt grensesnitt, ingen avhengighet). */
export interface KvStore {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

/** Den delen av ASSETS-bindingen (de statiske filene) som brukes. */
export interface AssetFetcher {
  fetch(request: Request): Promise<Response>
}

export interface Env {
  SYNC: KvStore
  ASSETS?: AssetFetcher
}

export const LIMITS = {
  /** Lengste navn, i tegn. */
  nameMax: 40,
  /** Største kropp i en forespørsel, i byte (se målingen i docs/synkronisering.md). */
  bodyBytes: 512 * 1024,
  /** Nye brukere per døgn (UTC), til sammen. */
  usersPerDay: 20,
  /** Lagringer per bruker per døgn (UTC). */
  savesPerDay: 150,
} as const

export interface UserRecord {
  name: string
  rev: string
  updatedAt: string
  /** Fremdriften slik siden sendte den (uten innstillinger), eller null før første lagring. */
  data: Record<string, unknown> | null
  /** Døgnet `saves` gjelder (ÅÅÅÅ-MM-DD, UTC). */
  day: string
  saves: number
}

const MESSAGES = {
  'not-found': 'Fant ingen bruker med denne koden.',
  'bad-code': 'Koden har feil form. Den er fire ord og to sifre, med bindestrek mellom.',
  'no-code': 'Koden mangler.',
  'bad-name': `Navnet må være 1–${LIMITS.nameMax} tegn.`,
  'bad-json': 'Forespørselen kunne ikke leses.',
  'bad-data': 'Fremdriften har feil form.',
  'too-large': 'Fremdriften er for stor til å lagres.',
  'need-rev': 'Versjonen mangler (If-Match).',
  conflict: 'Fremdriften er endret fra en annen enhet. Flett og prøv igjen.',
  'too-many-users': 'Det er laget for mange nye brukere i dag. Prøv igjen i morgen.',
  'too-many-saves': 'Denne brukeren har lagret for mange ganger i dag. Prøv igjen i morgen.',
  'storage-failed': 'Lagringen på tjeneren svarte ikke. Prøv igjen litt senere.',
  'wrong-origin': 'Forespørselen kom fra en annen side.',
  'wrong-type': 'Forespørselen må være JSON.',
  'not-allowed': 'Den metoden finnes ikke her.',
  'no-such-path': 'Fant ikke den adressen.',
} as const

export type ErrorCode = keyof typeof MESSAGES

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } })
}

function fail(status: number, error: ErrorCode, extra: Record<string, unknown> = {}): Response {
  return json({ error, message: MESSAGES[error], ...extra }, status)
}

/** UTC-døgnet, som Cloudflares grenser også følger. */
const utcDay = (now: Date): string => now.toISOString().slice(0, 10)

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Nøkkelen i KV for en (normalisert) kode. */
export async function userKey(code: string): Promise<string> {
  return `user:${await sha256Hex(code)}`
}

/** Et kryptografisk tilfeldig heltall i [0, n), uten skjevhet (forkaster verdier som gir det). */
function randomBelow(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n
  const buffer = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buffer)
    if (buffer[0] < limit) return buffer[0] % n
  }
}

/** En ny kode: fire tilfeldige ord og to sifre, bindestrek mellom. */
export function generateCode(words: readonly string[] = WORDS): string {
  const parts: string[] = []
  for (let i = 0; i < CODE_WORDS; i += 1) parts.push(words[randomBelow(words.length)])
  const digits = String(randomBelow(10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0')
  return [...parts, digits].join('-')
}

function newRev(previous: string | null): string {
  const n = previous ? Number.parseInt(previous, 10) || 0 : 0
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  const tail = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${n + 1}-${tail}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Kroppen som JSON, eller en ferdig feil (for stor, ikke JSON). Kroppen leses som strøm og
 * avbrytes så snart den passerer LIMITS.bodyBytes, også når `Content-Length` mangler eller
 * er feil, så en stor kropp aldri leses helt inn i minnet.
 */
async function readJson(request: Request): Promise<{ ok: true; value: unknown } | Response> {
  const type = request.headers.get('content-type') ?? ''
  if (!/^application\/json\b/i.test(type)) return fail(415, 'wrong-type')
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > LIMITS.bodyBytes) return fail(413, 'too-large')
  const chunks: Uint8Array[] = []
  let size = 0
  if (request.body) {
    const reader = request.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > LIMITS.bodyBytes) {
        await reader.cancel().catch(() => undefined)
        return fail(413, 'too-large')
      }
      chunks.push(value)
    }
  }
  const buffer = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    buffer.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(buffer)) }
  } catch {
    return fail(400, 'bad-json')
  }
}

/** `data` slik siden sender den: et objekt med `version` som tall, eller ingenting. */
function validData(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && typeof value.version === 'number' && Number.isFinite(value.version)
}

/** Koden fra `Authorization: Bearer <kode>`, normalisert, eller en ferdig feil. */
function codeOf(request: Request): string | Response {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match) return fail(401, 'no-code')
  const code = normalizeCode(match[1])
  return CODE_PATTERN.test(code) ? code : fail(401, 'bad-code')
}

/**
 * Posten for en nøkkel, eller null når den ikke finnes. En post som ikke kan leses, kaster
 * (svaret blir 503 og siden prøver igjen), så en ødelagt post aldri ser ut som en slettet
 * bruker og får enhetene til å koble seg fra.
 */
async function readRecord(env: Env, key: string): Promise<UserRecord | null> {
  const raw = await env.SYNC.get(key)
  if (raw === null) return null
  const value: unknown = JSON.parse(raw)
  if (!isRecord(value) || typeof value.rev !== 'string' || typeof value.name !== 'string') {
    throw new Error('unreadable record')
  }
  return value as unknown as UserRecord
}

/**
 * Navnet slik det lagres: uten kontrolltegn (Cc), uten usynlige formateringstegn (Cf:
 * retningsstyring som U+202E, nullbreddetegn, BOM), med mellomrom slått sammen, 1–40 tegn.
 */
export function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value
    // Kontrolltegn blir mellomrom; usynlige formateringstegn fjernes.
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  const length = [...name].length
  return length >= 1 && length <= LIMITS.nameMax ? name : null
}

/**
 * Lager en bruker, med fremdriften fra enheten som laget den (`data`, kan mangle). Én
 * KV-skriving for brukeren; døgntelleren skrives først, så en feil der aldri etterlater en
 * bruker siden ikke fikk vite om. Feiler skrivingen av brukeren, settes telleren tilbake
 * (så godt KV tillater: ingen atomiske tellere, så en samtidig «Lag bruker» kan bli talt
 * bort, og feiler også tilbakestillingen, står telleren ett for høyt til døgnet er omme). Ingen sjekk av om koden finnes fra før: med 47 bit er en
 * kollisjon ikke realistisk, og KV husker et «finnes ikke»-svar en stund (et oppslag rett
 * før kan gi feil svar likevel), så sjekken ville bare kostet lesinger.
 */
async function createUser(request: Request, env: Env, now: Date): Promise<Response> {
  const body = await readJson(request)
  if (body instanceof Response) return body
  const name = isRecord(body.value) ? cleanName(body.value.name) : null
  if (name === null) return fail(400, 'bad-name')
  const data = isRecord(body.value) ? body.value.data : undefined
  if (data !== undefined && data !== null && !validData(data)) return fail(400, 'bad-data')

  const day = utcDay(now)
  const counterKey = `limit:users:${day}`
  const created = Number((await env.SYNC.get(counterKey)) ?? '0') || 0
  if (created >= LIMITS.usersPerDay) return fail(429, 'too-many-users')
  // Telleren trenger ikke være nøyaktig. Den forsvinner av seg selv etter to døgn.
  await env.SYNC.put(counterKey, String(created + 1), { expirationTtl: 2 * 24 * 60 * 60 })

  const code = generateCode()
  const record: UserRecord = {
    name,
    rev: newRev(null),
    updatedAt: now.toISOString(),
    data: validData(data) ? data : null,
    day,
    saves: validData(data) ? 1 : 0,
  }
  try {
    await env.SYNC.put(await userKey(code), JSON.stringify(record))
  } catch (error) {
    await env.SYNC.put(counterKey, String(created), { expirationTtl: 2 * 24 * 60 * 60 }).catch(
      () => undefined,
    )
    throw error
  }
  return json(
    { name, code, rev: record.rev, updatedAt: record.updatedAt, now: now.toISOString() },
    201,
  )
}

function publicView(record: UserRecord, now: Date): Record<string, unknown> {
  return {
    name: record.name,
    rev: record.rev,
    updatedAt: record.updatedAt,
    data: record.data,
    now: now.toISOString(),
  }
}

async function progress(request: Request, env: Env, now: Date): Promise<Response> {
  const code = codeOf(request)
  if (code instanceof Response) return code
  const key = await userKey(code)

  if (request.method === 'GET') {
    const record = await readRecord(env, key)
    return record ? json(publicView(record, now)) : fail(404, 'not-found')
  }

  if (request.method === 'DELETE') {
    // Posten tolkes ikke, så også en post som ikke kan leses, kan slettes av den som har koden.
    if ((await env.SYNC.get(key)) === null) return fail(404, 'not-found')
    await env.SYNC.delete(key)
    return json({ ok: true })
  }

  if (request.method === 'PUT') {
    const rev = request.headers.get('if-match')?.trim().replace(/^"|"$/g, '')
    if (!rev) return fail(428, 'need-rev')
    const body = await readJson(request)
    if (body instanceof Response) return body
    const data = isRecord(body.value) ? body.value.data : undefined
    if (!validData(data)) return fail(400, 'bad-data')

    const record = await readRecord(env, key)
    if (!record) return fail(404, 'not-found')
    if (record.rev !== rev) return fail(409, 'conflict', publicView(record, now))
    const day = utcDay(now)
    const saves = record.day === day ? record.saves : 0
    if (saves >= LIMITS.savesPerDay) return fail(429, 'too-many-saves')

    const next: UserRecord = {
      name: record.name,
      rev: newRev(record.rev),
      updatedAt: now.toISOString(),
      data,
      day,
      saves: saves + 1,
    }
    await env.SYNC.put(key, JSON.stringify(next))
    return json({ rev: next.rev, updatedAt: next.updatedAt, now: now.toISOString() })
  }

  return fail(405, 'not-allowed')
}

/**
 * Svarer på `/api/sync/*`. Alt annet går til de statiske filene (i drift kjøres Workeren bare
 * for `/api/*`, se wrangler.jsonc). Kaster aldri: en feil i lagringen gir 503.
 */
export async function handle(request: Request, env: Env, now = new Date()): Promise<Response> {
  const url = new URL(request.url)
  if (!url.pathname.startsWith('/api/')) {
    return env.ASSETS ? env.ASSETS.fetch(request) : fail(404, 'no-such-path')
  }
  // Samme opphav: ingen CORS-åpning. En nettleser sender `Origin` ved POST, PUT og DELETE.
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== url.origin) return fail(403, 'wrong-origin')

  try {
    switch (url.pathname) {
      case '/api/sync/health':
        return request.method === 'GET' ? json({ ok: true }) : fail(405, 'not-allowed')
      case '/api/sync/users':
        return request.method === 'POST'
          ? await createUser(request, env, now)
          : fail(405, 'not-allowed')
      case '/api/sync/progress':
        return await progress(request, env, now)
      default:
        return fail(404, 'no-such-path')
    }
  } catch {
    // Ingen logging av forespørselen: den kan ha koden i seg.
    return fail(503, 'storage-failed')
  }
}
