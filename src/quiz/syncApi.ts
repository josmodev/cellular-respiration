// Kallene mot synkroniseringen på tjeneren (worker/handle.ts). Kaster aldri: hvert svar blir
// et av utfallene under, så siden aldri feiler fordi `/api` mangler.
//
//   ok        svaret fra tjeneren
//   network   ingen forbindelse (uten nett, tidsavbrudd)
//   missing   ingen synkronisering her (lokal `npm run dev`, publisert uten Worker): svaret
//             er ikke JSON fra tjeneren, f.eks. en HTML-side eller en 404 uten feilkode
//   http      tjeneren svarte med en feil; `message` er den norske teksten derfra
import type { SyncData } from './progressMerge'

export const SYNC_API_BASE = '/api/sync'

export type ApiResult<T> =
  | { ok: true; value: T }
  | { ok: false; kind: 'network' }
  | { ok: false; kind: 'missing' }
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
}

export interface SyncApi {
  health(): Promise<ApiResult<{ ok: true }>>
  createUser(name: string): Promise<ApiResult<{ name: string; code: string }>>
  getProgress(code: string): Promise<ApiResult<RemoteProgress>>
  putProgress(
    code: string,
    rev: string,
    data: SyncData,
    options?: { keepalive?: boolean },
  ): Promise<ApiResult<{ rev: string; updatedAt: string }>>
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

export function createSyncApi(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  base = SYNC_API_BASE,
): SyncApi {
  async function call<T>(
    path: string,
    init: RequestInit & { code?: string; rev?: string; body?: string },
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (init.body !== undefined) headers['content-type'] = 'application/json'
    if (init.code !== undefined) headers.authorization = `Bearer ${init.code}`
    if (init.rev !== undefined) headers['if-match'] = init.rev
    let response: Response
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body,
        cache: 'no-store',
        credentials: 'same-origin',
        ...(init.keepalive ? { keepalive: true } : {}),
      })
    } catch {
      return { ok: false, kind: 'network' }
    }
    const type = response.headers.get('content-type') ?? ''
    let body: unknown = null
    if (/application\/json/i.test(type)) {
      try {
        body = await response.json()
      } catch {
        body = null
      }
    }
    if (!isRecord(body)) {
      // Ikke JSON: ingen synkronisering her. Et tidsavbrudd fra Cloudflare (5xx) regnes som nett.
      return response.status >= 500
        ? { ok: false, kind: 'network' }
        : { ok: false, kind: 'missing' }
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
      if (result.ok && result.value.ok !== true) return { ok: false, kind: 'missing' }
      return result
    },
    createUser(name) {
      return call('/users', { method: 'POST', body: JSON.stringify({ name }) })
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
