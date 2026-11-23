// Synkroniseringen på siden, uten Svelte, slik at den kan testes med et falskt API, en falsk
// lagring og falske tidtakere. sync.svelte.ts speiler den i tilstand og kobler den til
// nettleserens hendelser (docs/synkronisering.md).
//
//  - Bygger på lagringen som finnes: fremdriften leses og skrives gjennom `SyncHost` (som er
//    `quizProgress`), og sikkerhetskopien tas med `preserveCopy` (progressStorage.ts).
//  - Fletter, overskriver aldri (progressMerge.ts). Innstillingene følger ikke med.
//  - Når: hent og flett ved oppstart og når fanen blir synlig igjen (høyst hvert 5. minutt);
//    send 60 s etter en endring, og straks når fanen skjules. Uten nett prøves det igjen
//    senere; øvingen stanses aldri.
//  - Koden lagres i nettleseren under SYNC_STATE_KEY og sendes bare i `Authorization`.
//    Den logges aldri.
import { type ParseOptions, parseProgress, type Progress, PROGRESS_STORAGE_KEY } from './progress'
import { canonicalJson, hasSyncData, hashText, syncHash, toSyncData } from './progressMerge'
import { type KeyValueStorage, preserveCopy, readRaw } from './progressStorage'
import type { ApiResult, RemoteProgress, SyncApi } from './syncApi'
import { CODE_PATTERN, normalizeCode } from './syncCode'

/** Koblingen til en bruker på denne enheten. */
export const SYNC_STATE_KEY = 'metabolismekart:synk'
/** Fremdriften før første fletting på en enhet, eller før den legges til side. */
export const SYNC_BACKUP_KEY = 'metabolismekart:ov:for-synk'

export const PUSH_DELAY_MS = 60_000
export const PULL_INTERVAL_MS = 5 * 60_000
/** Ventetiden før neste forsøk uten nett: 30 s, 1 min, 2 min, deretter hvert 5. minutt. */
export const RETRY_DELAYS_MS = [30_000, 60_000, 120_000, 300_000] as const
/** Så mange ganger på rad prøves en lagring som støter på en nyere versjon (409). */
export const MAX_CONFLICT_ROUNDS = 4

export const SYNC_MESSAGES = {
  badCode: 'Koden har feil form. Den er fire ord og to sifre, med bindestrek mellom.',
  alreadyConnected: (name: string) => `Enheten er alt koblet til «${name}».`,
  otherUser: (name: string) =>
    `Enheten er koblet til «${name}». Koble fra denne enheten først for å bytte bruker.`,
  newer: 'Progresjonen på tjeneren er lagret av en nyere versjon av siden. Last inn siden på nytt.',
  unreadable: 'Progresjonen på tjeneren kunne ikke leses. Ingenting er endret her.',
  backupFailed:
    'Progresjonen på enheten kunne ikke tas vare på først, så ingenting er flettet. Eksporter den, og prøv igjen.',
  gone: 'Brukeren finnes ikke lenger på tjeneren. Koble fra denne enheten, eller lag en ny bruker.',
  missing: 'Synkronisering er ikke satt opp her.',
  offline: 'Fikk ikke kontakt med tjeneren. Prøver igjen senere.',
  conflicts: 'Progresjonen ble endret fra en annen enhet hele tiden. Prøver igjen senere.',
  paused:
    'Lagringen i nettleseren er sperret (se meldingen øverst), så synkroniseringen står stille.',
  deleted: 'Brukeren er slettet på tjeneren. Progresjonen på denne enheten står.',
  disconnected: 'Enheten er koblet fra. Progresjonen på enheten står.',
  connected: (name: string) => `Enheten er koblet til «${name}».`,
} as const

/** Det som huskes på enheten (under SYNC_STATE_KEY). */
export interface StoredSyncState {
  v: 1
  code?: string
  name?: string
  /** Versjonen på tjeneren denne enheten sist var enig med. */
  rev?: string
  /** Fingeravtrykket av fremdriften (det som synkes) da enheten sist var enig med tjeneren. */
  syncedHash?: string
  syncedAt?: string
  /** Fingeravtrykket av koden til brukeren enheten sist var koblet til (ikke koden selv). */
  lastUser?: string
}

/**
 *   checking      finner ut om synkronisering finnes her
 *   unavailable   ikke satt opp her (ingen Worker), eller ikke tilgjengelig
 *   disconnected  satt opp, men enheten er ikke koblet til en bruker
 *   syncing       henter eller sender
 *   synced        enig med tjeneren (`dirty` sier om nye endringer venter)
 *   offline       fikk ikke kontakt; prøver igjen
 *   error         feil med grunn (`message`)
 *   paused        lagringen i nettleseren er sperret
 */
export type SyncStatus =
  | 'checking'
  | 'unavailable'
  | 'disconnected'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'paused'

export interface SyncSnapshot {
  status: SyncStatus
  /** Grunnen ved `error`, `offline` og `paused`. */
  message: string | null
  connected: boolean
  name: string | null
  /** Sist enig med tjeneren (ISO 8601). */
  syncedAt: string | null
  /** Sant når det er endringer her som ikke er sendt. */
  dirty: boolean
}

/** Det synkroniseringen trenger fra resten av siden. */
export interface SyncHost {
  api: SyncApi
  /** Nettleserens lagring (koblingen og sikkerhetskopiene). */
  storage: KeyValueStorage | null
  /** Fremdriften slik den er lagret nå. */
  progress(): Progress
  /** Sant når fremdriften ikke kan skrives (se `Blocked` i progressStorage.ts). */
  readOnly(): boolean
  /** Fletter `remote` inn i fremdriften og lagrer (progressSession.ts). */
  merge(remote: Progress): void
  /** Erstatter fremdriften med `remote` (innstillingene står) og lagrer. */
  replace(remote: Progress): void
  parseOptions?(): ParseOptions
  now?(): Date
  setTimer?(run: () => void, ms: number): unknown
  clearTimer?(handle: unknown): void
}

export type LookupResult =
  | {
      ok: true
      code: string
      name: string
      remote: RemoteProgress
      /** Det ligger øving på enheten. */
      localHasProgress: boolean
      /**
       * Øvingen på enheten hører til en annen bruker enheten var koblet til før: spør om den
       * skal flettes inn eller legges til side.
       */
      needsChoice: boolean
    }
  | { ok: false; message: string }

/** Hva som skjer med øvingen som ligger på enheten ved tilkobling. */
export type LocalChoice = 'merge' | 'aside'

/** Fingeravtrykket av en kode (til å kjenne igjen forrige bruker uten å lagre koden). */
export function codeFingerprint(code: string): string {
  return hashText(`synk:${code}`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asRemote(body: Record<string, unknown>): RemoteProgress | null {
  if (typeof body.rev !== 'string' || typeof body.name !== 'string') return null
  return {
    name: body.name,
    rev: body.rev,
    updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : '',
    data: isRecord(body.data) ? body.data : null,
  }
}

type Mode = 'pull' | 'push'

export class SyncEngine {
  #host: SyncHost
  #state: StoredSyncState = { v: 1 }
  #status: SyncStatus = 'checking'
  #message: string | null = null
  #available = false
  #listeners = new Set<(snapshot: SyncSnapshot) => void>()
  #running: Promise<void> | null = null
  #queued: Mode | null = null
  #pushTimer: unknown = null
  #retryTimer: unknown = null
  #retries = 0
  #lastPullAt = 0
  #gone = false
  /** Helsesjekken feilet fordi nettet manglet (ikke fordi synkronisering mangler). */
  #healthOffline = false
  /** Kjente endringer som ikke er sendt (regnes ikke ut på nytt ved hver visning). */
  #pending = false
  /** Øvingen på enheten er alt tatt vare på ved denne tilkoblingen. */
  #backedUp = false

  constructor(host: SyncHost) {
    this.#host = host
    this.#state = this.#readState()
  }

  /* ---------- tilstanden ---------- */

  get snapshot(): SyncSnapshot {
    const connected = this.#state.code !== undefined
    return {
      status: this.#status,
      message: this.#message,
      connected,
      name: this.#state.name ?? null,
      syncedAt: this.#state.syncedAt ?? null,
      dirty: connected && this.#pending,
    }
  }

  /** Koden, bare til «Vis koden». */
  get code(): string | null {
    return this.#state.code ?? null
  }

  subscribe(listener: (snapshot: SyncSnapshot) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #emit(): void {
    const snapshot = this.snapshot
    for (const listener of this.#listeners) listener(snapshot)
  }

  #set(status: SyncStatus, message: string | null = null): void {
    this.#status = status
    this.#message = message
    this.#emit()
  }

  #now(): Date {
    return this.#host.now?.() ?? new Date()
  }

  #readState(): StoredSyncState {
    const read = readRaw(this.#host.storage, SYNC_STATE_KEY)
    if (!read.ok || read.raw === null) return { v: 1 }
    try {
      const value: unknown = JSON.parse(read.raw)
      if (!isRecord(value) || value.v !== 1) return { v: 1 }
      const state: StoredSyncState = { v: 1 }
      for (const key of ['code', 'name', 'rev', 'syncedHash', 'syncedAt', 'lastUser'] as const) {
        if (typeof value[key] === 'string') state[key] = value[key]
      }
      if (state.code !== undefined && !CODE_PATTERN.test(state.code)) delete state.code
      return state
    } catch {
      return { v: 1 }
    }
  }

  #writeState(state: StoredSyncState): void {
    this.#state = state
    try {
      this.#host.storage?.setItem(SYNC_STATE_KEY, JSON.stringify(state))
    } catch {
      // Uten lagring gjelder koblingen til siden lukkes.
    }
  }

  /** Leser koblingen på nytt (en annen fane kan ha koblet til, fra eller lagret). */
  reloadState(): void {
    const before = this.#state.code
    this.#state = this.#readState()
    if (!this.#available) return this.#emit()
    if (this.#state.code === undefined) {
      this.#clearTimers()
      this.#set('disconnected')
    } else if (before !== this.#state.code) {
      void this.pull()
    } else {
      this.#emit()
    }
  }

  #dirty(): boolean {
    return syncHash(this.#host.progress()) !== this.#state.syncedHash
  }

  /* ---------- tidtakere ---------- */

  #schedule(run: () => void, ms: number): unknown {
    return this.#host.setTimer ? this.#host.setTimer(run, ms) : setTimeout(run, ms)
  }

  #cancel(handle: unknown): void {
    if (handle === null) return
    if (this.#host.clearTimer) this.#host.clearTimer(handle)
    else clearTimeout(handle as ReturnType<typeof setTimeout>)
  }

  #clearTimers(): void {
    this.#cancel(this.#pushTimer)
    this.#cancel(this.#retryTimer)
    this.#pushTimer = null
    this.#retryTimer = null
  }

  #scheduleRetry(): void {
    this.#cancel(this.#retryTimer)
    const delay = RETRY_DELAYS_MS[Math.min(this.#retries, RETRY_DELAYS_MS.length - 1)]
    this.#retries += 1
    this.#retryTimer = this.#schedule(() => {
      this.#retryTimer = null
      void this.#run('pull')
    }, delay)
  }

  /* ---------- hendelser ---------- */

  /** Ved oppstart: finnes synkronisering her? Er enheten koblet, hentes og flettes det. */
  async start(): Promise<void> {
    this.#set('checking')
    const health = await this.#host.api.health()
    if (!health.ok && health.kind !== 'network') {
      this.#available = false
      return this.#set('unavailable', SYNC_MESSAGES.missing)
    }
    this.#available = health.ok
    this.#healthOffline = !health.ok
    if (!health.ok) {
      // Uten nett vet vi ikke om synkronisering finnes. Er enheten koblet, prøves det igjen.
      if (this.#state.code === undefined) return this.#set('unavailable', SYNC_MESSAGES.offline)
      this.#available = true
      this.#set('offline', SYNC_MESSAGES.offline)
      return this.#scheduleRetry()
    }
    if (this.#state.code === undefined) return this.#set('disconnected')
    await this.pull()
  }

  /** Fremdriften er endret her: send om 60 s (tidtakeren startes ikke på nytt ved hver endring). */
  notifyLocalChange(): void {
    if (!this.#available || this.#state.code === undefined || this.#gone) return
    // Tidtakeren går alt: ingen grunn til å regne ut fingeravtrykket ved hvert svar.
    if (this.#pushTimer !== null) return
    const dirty = this.#dirty()
    if (dirty !== this.#pending) {
      this.#pending = dirty
      this.#emit()
    }
    if (!dirty) return
    this.#pushTimer = this.#schedule(() => {
      this.#pushTimer = null
      void this.#run('push')
    }, PUSH_DELAY_MS)
  }

  /** Fanen skjules: det som ikke er sendt, sendes straks (med `keepalive`). */
  onHidden(): void {
    if (!this.#available || this.#state.code === undefined || this.#gone) return
    if (!this.#dirty()) return
    this.#cancel(this.#pushTimer)
    this.#pushTimer = null
    void this.#run('push', true)
  }

  /** Fanen er synlig igjen: hent, men høyst hvert 5. minutt. */
  onVisible(): void {
    if (!this.#available || this.#state.code === undefined) return
    if (this.#now().getTime() - this.#lastPullAt < PULL_INTERVAL_MS) return
    void this.pull()
  }

  /** Nettet er tilbake. */
  onOnline(): void {
    if (this.#status === 'offline') void this.pull()
    else if (this.#status === 'unavailable' && this.#healthOffline) void this.start()
  }

  /** Hent, flett og send det som mangler på tjeneren. */
  pull(): Promise<void> {
    return this.#run('pull')
  }

  /** «Synkroniser nå». */
  syncNow(): Promise<void> {
    this.#gone = false
    this.#retries = 0
    return this.#run('pull')
  }

  /* ---------- selve synkroniseringen ---------- */

  #failed(result: Exclude<ApiResult<unknown>, { ok: true }>): void {
    this.#pending = this.#dirty()
    if (result.kind === 'network') {
      this.#set('offline', SYNC_MESSAGES.offline)
      return this.#scheduleRetry()
    }
    if (result.kind === 'missing') return this.#set('unavailable', SYNC_MESSAGES.missing)
    if (result.status === 404 && result.error === 'not-found') {
      this.#gone = true
      return this.#set('error', SYNC_MESSAGES.gone)
    }
    this.#set('error', result.message)
    if (result.status === 503) this.#scheduleRetry()
  }

  /**
   * Fletter tjenerens fremdrift inn i den på enheten. Første gang på en enhet tas den lokale
   * fremdriften vare på først. Gir false (og setter feilen) når det ikke gikk.
   */
  #mergeRemote(remote: RemoteProgress): Progress | null | false {
    if (remote.data === null) return null
    const parsed = parseProgress(JSON.stringify(remote.data), this.#host.parseOptions?.() ?? {})
    if (parsed.status === 'newer') {
      this.#set('error', SYNC_MESSAGES.newer)
      return false
    }
    if (parsed.status === 'invalid' || parsed.status === 'migration-failed') {
      this.#set('error', SYNC_MESSAGES.unreadable)
      return false
    }
    if (this.#state.syncedHash === undefined && !this.#backedUp) {
      if (!this.#backupLocal()) {
        this.#set('error', SYNC_MESSAGES.backupFailed)
        return false
      }
      this.#backedUp = true
    }
    this.#host.merge(parsed.progress)
    return parsed.progress
  }

  /** Tar vare på fremdriften som ligger i nettleseren (SYNC_BACKUP_KEY, nummerert). */
  #backupLocal(): boolean {
    if (!hasSyncData(this.#host.progress())) return true
    const read = readRaw(this.#host.storage, PROGRESS_STORAGE_KEY)
    if (!read.ok) return false
    if (read.raw === null) return true
    return preserveCopy(this.#host.storage, SYNC_BACKUP_KEY, read.raw)
  }

  #run(mode: Mode, keepalive = false, given: RemoteProgress | null = null): Promise<void> {
    if (this.#running) {
      // Det som er i gang, gjøres ferdig; så én runde til (henting går foran sending).
      this.#queued = this.#queued === 'pull' || mode === 'pull' ? 'pull' : 'push'
      return this.#running
    }
    const run = this.#runOnce(mode, keepalive, given).finally(() => {
      this.#running = null
      const next = this.#queued
      this.#queued = null
      if (next) void this.#run(next)
    })
    this.#running = run
    return run
  }

  async #runOnce(mode: Mode, keepalive: boolean, given: RemoteProgress | null): Promise<void> {
    this.#state = this.#readState()
    const code = this.#state.code
    if (code === undefined || !this.#available) return
    if (this.#host.readOnly()) return this.#set('paused', SYNC_MESSAGES.paused)
    this.#set('syncing')
    this.#cancel(this.#retryTimer)
    this.#retryTimer = null

    let remote: RemoteProgress | null = given
    if (remote === null && mode === 'pull') {
      const got = await this.#host.api.getProgress(code)
      if (!got.ok) return this.#failed(got)
      remote = got.value
      this.#lastPullAt = this.#now().getTime()
    }

    for (let round = 0; round < MAX_CONFLICT_ROUNDS; round += 1) {
      // En annen fane kan ha koblet fra mens vi ventet.
      if (this.#readState().code !== code) return this.#emit()
      let remoteHash: string | null = null
      if (remote !== null) {
        if (remote.name !== this.#state.name)
          this.#writeState({ ...this.#state, name: remote.name })
        const unchanged = remote.rev === this.#state.rev && !this.#dirty()
        if (!unchanged) {
          const merged = this.#mergeRemote(remote)
          if (merged === false) return
          remoteHash =
            merged === null
              ? null
              : syncHash({ ...merged, settings: this.#host.progress().settings })
        } else {
          remoteHash = this.#state.syncedHash ?? null
        }
      }
      const local = this.#host.progress()
      const localHash = syncHash(local)
      const rev = remote?.rev ?? this.#state.rev
      const agreed =
        remote !== null
          ? remoteHash === localHash || (remote.data === null && !hasSyncData(local))
          : localHash === this.#state.syncedHash
      if (agreed || rev === undefined) {
        if (rev !== undefined) this.#agree(rev, localHash)
        return this.#finish()
      }
      const put = await this.#host.api.putProgress(code, rev, toSyncData(local), { keepalive })
      if (put.ok) {
        this.#agree(put.value.rev, localHash)
        return this.#finish()
      }
      if (put.kind === 'http' && put.status === 409) {
        remote = asRemote(put.body)
        if (remote === null) return this.#set('error', put.message)
        continue
      }
      return this.#failed(put)
    }
    this.#set('error', SYNC_MESSAGES.conflicts)
    this.#scheduleRetry()
  }

  #agree(rev: string, hash: string): void {
    this.#retries = 0
    this.#pending = false
    this.#gone = false
    this.#writeState({
      ...this.#readState(),
      rev,
      syncedHash: hash,
      syncedAt: this.#now().toISOString(),
    })
  }

  #finish(): void {
    // Endret mens det ble sendt: send igjen om litt.
    if (this.#dirty()) {
      this.#pending = false
      this.notifyLocalChange()
    } else {
      this.#cancel(this.#pushTimer)
      this.#pushTimer = null
    }
    this.#set('synced')
  }

  /* ---------- koble til, lage, koble fra, slette ---------- */

  /** Slår opp en kode før tilkobling, så siden kan vise navnet og spørre. */
  async lookup(input: string): Promise<LookupResult> {
    const code = normalizeCode(input)
    if (!CODE_PATTERN.test(code)) return { ok: false, message: SYNC_MESSAGES.badCode }
    this.#state = this.#readState()
    if (this.#state.code !== undefined) {
      const name = this.#state.name ?? ''
      return {
        ok: false,
        message:
          this.#state.code === code
            ? SYNC_MESSAGES.alreadyConnected(name)
            : SYNC_MESSAGES.otherUser(name),
      }
    }
    const got = await this.#host.api.getProgress(code)
    if (!got.ok) {
      if (got.kind === 'network') return { ok: false, message: SYNC_MESSAGES.offline }
      if (got.kind === 'missing') return { ok: false, message: SYNC_MESSAGES.missing }
      return { ok: false, message: got.message }
    }
    const localHasProgress = hasSyncData(this.#host.progress())
    const last = this.#state.lastUser
    return {
      ok: true,
      code,
      name: got.value.name,
      remote: got.value,
      localHasProgress,
      needsChoice: localHasProgress && last !== undefined && last !== codeFingerprint(code),
    }
  }

  /** Øvingen på enheten skal legges til side: kopi først, så tom (eller tjenerens). */
  #setAside(remote: Progress | null): boolean {
    if (!this.#backupLocal()) return false
    this.#backedUp = true
    const empty = parseProgress(null).progress
    this.#host.replace(remote ?? empty)
    return true
  }

  /** Kobler enheten til brukeren fra `lookup`. Gir meldingen som skal vises. */
  async connect(
    found: Extract<LookupResult, { ok: true }>,
    choice: LocalChoice = 'merge',
  ): Promise<{ ok: boolean; message: string }> {
    if (this.#host.readOnly()) return { ok: false, message: SYNC_MESSAGES.paused }
    this.#backedUp = false
    if (choice === 'aside') {
      let remote: Progress | null = null
      if (found.remote.data !== null) {
        const parsed = parseProgress(
          JSON.stringify(found.remote.data),
          this.#host.parseOptions?.() ?? {},
        )
        if (parsed.status === 'newer') return { ok: false, message: SYNC_MESSAGES.newer }
        if (parsed.status === 'invalid' || parsed.status === 'migration-failed') {
          return { ok: false, message: SYNC_MESSAGES.unreadable }
        }
        remote = parsed.progress
      }
      if (!this.#setAside(remote)) return { ok: false, message: SYNC_MESSAGES.backupFailed }
    }
    this.#retries = 0
    this.#gone = false
    this.#available = true
    // Ingen `syncedHash` ennå: første fletting tar sikkerhetskopi (er den ikke alt tatt).
    this.#writeState({ v: 1, code: found.code, name: found.name })
    await this.#run('pull', false, found.remote)
    return this.#status === 'synced'
      ? { ok: true, message: SYNC_MESSAGES.connected(found.name) }
      : { ok: true, message: this.#message ?? SYNC_MESSAGES.connected(found.name) }
  }

  /** Sant når «Lag bruker» bør spørre hva som skal skje med øvingen på enheten. */
  createNeedsChoice(): boolean {
    this.#state = this.#readState()
    return hasSyncData(this.#host.progress()) && this.#state.lastUser !== undefined
  }

  /** Lager en ny bruker på tjeneren og kobler enheten til den. */
  async createUser(
    name: string,
    choice: LocalChoice = 'merge',
  ): Promise<{ ok: true; code: string; name: string } | { ok: false; message: string }> {
    this.#state = this.#readState()
    if (this.#state.code !== undefined) {
      return { ok: false, message: SYNC_MESSAGES.otherUser(this.#state.name ?? '') }
    }
    if (this.#host.readOnly()) return { ok: false, message: SYNC_MESSAGES.paused }
    const created = await this.#host.api.createUser(name)
    if (!created.ok) {
      if (created.kind === 'network') return { ok: false, message: SYNC_MESSAGES.offline }
      if (created.kind === 'missing') return { ok: false, message: SYNC_MESSAGES.missing }
      return { ok: false, message: created.message }
    }
    const { code } = created.value
    this.#backedUp = false
    if (choice === 'aside' && !this.#setAside(null)) {
      return { ok: false, message: SYNC_MESSAGES.backupFailed }
    }
    this.#retries = 0
    this.#gone = false
    this.#available = true
    this.#writeState({ v: 1, code, name: created.value.name })
    await this.#run('pull')
    return { ok: true, code, name: created.value.name }
  }

  #forget(): void {
    const code = this.#state.code
    this.#clearTimers()
    this.#gone = false
    this.#pending = false
    this.#backedUp = false
    this.#writeState({ v: 1, ...(code ? { lastUser: codeFingerprint(code) } : {}) })
    this.#set(
      this.#available ? 'disconnected' : 'unavailable',
      this.#available ? null : SYNC_MESSAGES.missing,
    )
  }

  /** Kobler enheten fra. Det som ikke er sendt, prøves sendt først. Fremdriften står. */
  async disconnect(): Promise<{ ok: true; message: string }> {
    this.#state = this.#readState()
    if (this.#state.code !== undefined && this.#available && !this.#gone && this.#dirty()) {
      await this.#run('push')
    }
    this.#forget()
    return { ok: true, message: SYNC_MESSAGES.disconnected }
  }

  /** Sletter brukeren på tjeneren og kobler enheten fra. Fremdriften på enheten står. */
  async deleteUser(): Promise<{ ok: boolean; message: string }> {
    this.#state = this.#readState()
    const code = this.#state.code
    if (code === undefined) return { ok: false, message: SYNC_MESSAGES.disconnected }
    const result = await this.#host.api.deleteUser(code)
    if (result.ok || (result.kind === 'http' && result.status === 404)) {
      this.#forget()
      return { ok: true, message: SYNC_MESSAGES.deleted }
    }
    if (result.kind === 'network') return { ok: false, message: SYNC_MESSAGES.offline }
    if (result.kind === 'missing') return { ok: false, message: SYNC_MESSAGES.missing }
    return { ok: false, message: result.message }
  }
}

/** Det som synkes, som tekst (til tester og målinger). */
export function syncPayload(progress: Progress): string {
  return canonicalJson(toSyncData(progress))
}
