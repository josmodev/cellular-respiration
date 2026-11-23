// Kallene mot synkroniseringen på tjeneren (worker/handle.ts). Kaster aldri: hvert svar blir
// et av utfallene under, så siden aldri feiler fordi `/api` mangler.
//
//   ok        svaret fra tjeneren
//   network   ingen forbindelse (uten nett, eller intet svar innen SYNC_TIMEOUT_MS)
//   missing   svaret er ikke JSON fra tjeneren, f.eks. en HTML-side, en 404 uten feilkode
//             eller Cloudflares egen 429 når gratisgrensen er nådd (`status`). Før enheten er
//             koblet betyr det at synkronisering ikke finnes her (lokal `npm run dev`,
//             publisert uten Worker); er den koblet, at tjeneren ikke svarer akkurat nå.
//   http      tjeneren svarte med en feil; `message` er den norske teksten derfra
import type { SyncData } from './progressMerge'

export const SYNC_API_BASE = '/api/sync'

export type ApiResult<T> =
  | { ok: true; value: T }
  | { ok: false; kind: 'network' }
  | { ok: false; kind: 'missing'; status: number }
  | {
      ok: false
      kind: 'http'
      status: number
      error: string
      message: string
      body: Record<string, unknown>
    }

export interface RemoteProgress {
  name: string
  rev: string
  updatedAt: string
  /** Fremdriften (uten innstillinger), eller null før første lagring. */
  data: Record<string, unknown> | null
  /** Tjenerens klokke da den svarte (ISO 8601), når den er med. */
  now?: string
}

/** Lengste ventetid på et svar (hele svaret, også kroppen) før det regnes som nettfeil. */
export const SYNC_TIMEOUT_MS = 20_000

export interface SyncApi {
  health(): Promise<ApiResult<{ ok: true }>>
  /** Lager en bruker med fremdriften fra enheten (`data`, null når det ikke er noen). */
  createUser(
    name: string,
    data: SyncData | null,
  ): Promise<ApiResult<{ name: string; code: string; rev: string; updatedAt: string }>>
  getProgress(code: string): Promise<ApiResult<RemoteProgress>>
  putProgress(
    code: string,
    rev: string,
    data: SyncData,
    options?: { keepalive?: boolean },
  ): Promise<ApiResult<{ rev: string; updatedAt: string; now?: string }>>
  deleteUser(code: string): Promise<ApiResult<{ ok: true }>>
}

/** Tekst når tjeneren svarte noe uventet. */
const UNEXPECTED = 'Tjeneren svarte noe uventet.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * `keepalive` lar en forespørsel fullføres etter at fanen er skjult eller lukket, men bare
 * når kroppen er under 64 kB (grensen i Fetch-standarden). Større kropper sendes vanlig.
 */
export const KEEPALIVE_MAX_BYTES = 60 * 1024

/**
 * Et signal som avbryter etter `ms` (AbortSignal.timeout der den finnes, ellers en
 * AbortController med tidtaker), eller undefined uten AbortController.
 */
function timeoutSignal(ms: number): AbortSignal | undefined {
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms)
    }
    if (typeof AbortController !== 'undefined') {
      const controller = new AbortController()
      setTimeout(() => controller.abort(), ms)
      return controller.signal
    }
  } catch {
    // Uten signal: tidtakeren under gjelder likevel.
  }
  return undefined
}

export function createSyncApi(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  base = SYNC_API_BASE,
  timeoutMs = SYNC_TIMEOUT_MS,
): SyncApi {
  /**
   * Hele kallet (svar og kropp) innen `timeoutMs`, ellers nettfeil. Signalet avbryter
   * forespørselen i nettleseren; tidtakeren gjelder også når `fetch` ikke bryr seg om det.
   */
  async function call<T>(
    path: string,
    init: RequestInit & { code?: string; rev?: string; body?: string },
  ): Promise<ApiResult<T>> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<ApiResult<T>>((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, kind: 'network' }), timeoutMs)
    })
    try {
      return await Promise.race([attempt<T>(path, init), timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  async function attempt<T>(
    path: string,
    init: RequestInit & { code?: string; rev?: string; body?: string },
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (init.body !== undefined) headers['content-type'] = 'application/json'
    if (init.code !== undefined) headers.authorization = `Bearer ${init.code}`
    if (init.rev !== undefined) headers['if-match'] = init.rev
    const signal = timeoutSignal(timeoutMs)
    let response: Response
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body,
        cache: 'no-store',
        credentials: 'same-origin',
        ...(init.keepalive ? { keepalive: true } : {}),
        ...(signal ? { signal } : {}),
      })
    } catch {
      // Uten nett, eller avbrutt av tidsavbruddet.
      return { ok: false, kind: 'network' }
    }
    const type = response.headers.get('content-type') ?? ''
    let body: unknown = null
    if (/application\/json/i.test(type)) {
      try {
        body = await response.json()
      } catch (error) {
        // Avbrutt mens kroppen ble lest: som uten nett.
        if (error instanceof Error && /abort|timeout/i.test(error.name)) {
          return { ok: false, kind: 'network' }
        }
        body = null
      }
    }
    if (!isRecord(body)) {
      // Ikke JSON: ingen synkronisering her. Et tidsavbrudd fra Cloudflare (5xx) regnes som nett.
      return response.status >= 500
        ? { ok: false, kind: 'network' }
        : { ok: false, kind: 'missing', status: response.status }
    }
    if (!response.ok) {
      return {
        ok: false,
        kind: 'http',
        status: response.status,
        error: typeof body.error === 'string' ? body.error : 'unknown',
        message: typeof body.message === 'string' ? body.message : UNEXPECTED,
        body,
      }
    }
    return { ok: true, value: body as T }
  }

  return {
    async health() {
      const result = await call<{ ok: true }>('/health', {})
      if (result.ok && result.value.ok !== true) return { ok: false, kind: 'missing', status: 200 }
      return result
    },
    createUser(name, data) {
      return call('/users', { method: 'POST', body: JSON.stringify({ name, data }) })
    },
    getProgress(code) {
      return call('/progress', { code })
    },
    putProgress(code, rev, data, options = {}) {
      const body = JSON.stringify({ data })
      const keepalive =
        options.keepalive === true && new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES
      return call('/progress', { method: 'PUT', code, rev, body, keepalive })
    },
    deleteUser(code) {
      return call('/progress', { method: 'DELETE', code })
    },
  }
}
