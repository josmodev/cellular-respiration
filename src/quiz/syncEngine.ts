// Synkroniseringen på siden, uten Svelte, slik at den kan testes med et falskt API, en falsk
// lagring og falske tidtakere. sync.svelte.ts speiler den i tilstand og kobler den til
// nettleserens hendelser (docs/synkronisering.md).
//
//  - Bygger på lagringen som finnes: fremdriften leses og skrives gjennom `SyncHost` (som er
//    `quizProgress`).
//  - Fletter, overskriver aldri (progressMerge.ts). Hver runde er hent → flett → send: GET,
//    `mergeProgress`, og PUT bare når tjeneren mangler noe. Det sendes aldri noe uten at
//    tjenerens versjon er hentet og flettet inn først, så en nullstilt eller importert enhet
//    kan ikke skrive over det som ligger på tjeneren.
//  - Når: hent ved oppstart, når fanen blir synlig igjen (høyst hvert 5. minutt) og når det
//    øves igjen etter minst 5 minutters pause; send 3 minutter etter siste endring (høyst
//    15 minutter etter første usendte endring), og straks når fanen skjules. Feiler en
//    runde, trappes forsøkene ned (RETRY_DELAYS_MS), og ingen ny øving utløser forespørsler
//    før ventetiden er ute; øvingen stanses aldri.
//  - Klokken: flettingen bruker tjenerens tid (`now` i svaret) som pålitelig «nå», så en enhet
//    med klokken feil ikke avgjør hva som er «i fremtiden» (progressMerge.ts).
//  - Bare én fane synkroniserer om gangen (`SyncHost.lock`, Web Locks i nettleseren). En fane
//    som venter på låsen, viser det (`queued`).
//  - Koden lagres i nettleseren under SYNC_STATE_KEY og sendes bare i `Authorization`.
//    Den logges aldri.
import {
  dayKey,
  type ParseOptions,
  parseProgress,
  type Progress,
  PROGRESS_STORAGE_KEY,
} from './progress'
import {
  canonicalJson,
  hasSyncData,
  hashText,
  mergeProgress,
  syncHash,
  toSyncData,
} from './progressMerge'
import { type KeyValueStorage, preserveCopy, readRaw, writeExact } from './progressStorage'
import type { ApiResult, RemoteProgress, SyncApi } from './syncApi'
import { CODE_PATTERN, normalizeCode } from './syncCode'

/** Koblingen til en bruker på denne enheten. */
export const SYNC_STATE_KEY = 'metabolismekart:synk'
/** Fremdriften før den ble lagt til side (nummerert som de andre kopiene, slettes aldri). */
export const SYNC_BACKUP_KEY = 'metabolismekart:ov:for-synk'
/**
 * Kopiene før fletting: `<prefiks><ÅÅÅÅ-MM-DD>:<løpenummer>`, høyst én per kalenderdag (etter
 * enhetens klokke), tatt før dagens første fletting som endrer fremdriften på enheten. Bare
 * de SYNC_COPIES siste etter løpenummeret beholdes (ikke etter dagen, som kan være feil når
 * klokken går feil), og kopien som nettopp ble tatt, slettes aldri.
 */
export const SYNC_COPY_PREFIX = 'metabolismekart:ov:for-synk:dag:'
export const SYNC_COPIES = 3

/** Sending: 3 minutter etter siste endring … */
export const PUSH_DELAY_MS = 3 * 60_000
/** … men høyst 15 minutter etter første endring som ikke er sendt. */
export const PUSH_MAX_WAIT_MS = 15 * 60_000
/** Henting når fanen blir synlig igjen, eller det øves etter en pause: høyst så ofte. */
export const PULL_INTERVAL_MS = 5 * 60_000
/**
 * Ventetiden etter en runde som feilet (uten nett, tjeneren svarer ikke, feil fra tjeneren):
 * 30 s, 2 min, 5 min, deretter hvert 15. minutt. Ny øving gir ingen forespørsler i mellomtiden.
 */
export const RETRY_DELAYS_MS = [30_000, 120_000, 300_000, 900_000] as const
/** «Koble fra og nullstill» avbrytes hvis en annen fane holder låsen lenger enn dette. */
export const RESET_LOCK_WAIT_MS = 5_000
/** Så mange ganger på rad prøves en lagring som støter på en nyere versjon (409). */
export const MAX_CONFLICT_ROUNDS = 4

export const SYNC_MESSAGES = {
  badCode: 'Koden har feil form. Den er fire ord og to sifre, med bindestrek mellom.',
  alreadyConnected: (name: string) => `Enheten er alt koblet til «${name}».`,
  otherUser: (name: string) =>
    `Enheten er koblet til «${name}». Koble fra denne enheten først for å bytte bruker.`,
  newer: 'Fremdriften på tjeneren er lagret av en nyere versjon av siden. Last inn siden på nytt.',
  unreadable: 'Fremdriften på tjeneren kunne ikke leses. Ingenting er endret her.',
  backupFailed:
    'Fremdriften på enheten kunne ikke tas vare på først, så ingenting er flettet. Eksporter den, og prøv igjen.',
  gone: 'Brukeren finnes ikke lenger på tjeneren (den er slettet), så enheten er koblet fra. Fremdriften på enheten står. Lag en ny bruker for å synkronisere igjen, eller koble til en annen kode.',
  missing: 'Synkronisering er ikke satt opp her.',
  offline: 'Fikk ikke kontakt med tjeneren. Prøver igjen senere.',
  noAnswer: 'Tjeneren svarer ikke akkurat nå. Fremdriften står her, og det prøves igjen senere.',
  freeLimit:
    'Tjeneren har nådd gratisgrensen sin for i dag. Fremdriften står her, og det prøves igjen senere.',
  tooManySaves:
    'Brukeren har lagret for mange ganger i dag. Fremdriften står her og sendes i morgen, eller med «Synkroniser nå».',
  conflicts: 'Fremdriften ble endret fra en annen enhet hele tiden. Prøver igjen senere.',
  paused:
    'Lagringen i nettleseren er sperret (se meldingen øverst), så synkroniseringen står stille.',
  deleted:
    'Brukeren er slettet på tjeneren, og enheten er koblet fra. Fremdriften på denne enheten står.',
  disconnected: 'Enheten er koblet fra. Fremdriften på enheten står.',
  notSent:
    'De siste endringene her kom ikke frem til tjeneren, så enheten er ikke koblet fra. Prøv igjen når tjeneren svarer, eller eksporter fremdriften først.',
  waitingTab: 'Venter på en annen fane som synkroniserer …',
  resetGone: 'Brukeren finnes ikke lenger på tjeneren. Fremdriften på denne enheten er beholdt.',
  /** Svarene fra `resetLocal` er hele setninger og vises som de er. */
  resetNotDone: (reason: string) => `Ingenting er nullstilt. ${reason}`,
  resetWaited:
    'Ingenting er nullstilt: en annen fane holdt synkroniseringen i mer enn noen sekunder. Prøv igjen.',
  resetCancelled: 'Ingenting er nullstilt: nullstillingen ble avbrutt før den startet.',
  resetNotConnected: 'Ingenting er nullstilt: enheten er ikke koblet til en bruker lenger.',
  resetBackupFailed:
    'Ingenting er nullstilt: fremdriften kunne ikke kopieres i nettleseren først. Eksporter den, og prøv igjen.',
  resetDone:
    'Enheten er koblet fra, og fremdriften her er slettet. Brukeren på tjeneren står, med alt som var øvd her.',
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
  /** Kopiene før fletting (SYNC_COPY_PREFIX), eldste (lavest løpenummer) først. */
  copies?: SyncCopy[]
}

/** En kopi før fletting: nøkkelen, dagen etter enhetens klokke og løpenummeret. */
export interface SyncCopy {
  key: string
  day: string
  n: number
}

/**
 *   checking      finner ut om synkronisering finnes her
 *   unavailable   ikke satt opp her (ingen Worker), eller ikke tilgjengelig
 *   disconnected  satt opp, men enheten er ikke koblet til en bruker
 *   queued        venter på at en annen fane slipper låsen
 *   syncing       henter eller sender
 *   synced        enig med tjeneren (`dirty` sier om nye endringer venter)
 *   offline       fikk ikke kontakt; prøver igjen
 *   waiting       tjeneren svarte ikke som den skal (en HTML-side, gratisgrensen); prøver igjen
 *   error         feil med grunn (`message`)
 *   paused        lagringen i nettleseren er sperret
 */
export type SyncStatus =
  | 'checking'
  | 'unavailable'
  | 'disconnected'
  | 'queued'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'waiting'
  | 'error'
  | 'paused'

export interface SyncSnapshot {
  status: SyncStatus
  /** Grunnen ved `error`, `offline`, `waiting` og `paused`, og ved `disconnected` etter sletting. */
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
  /** Fremdriften slik den er lagret nå (lest på nytt, en annen fane kan ha skrevet). */
  progress(): Progress
  /** Sant når fremdriften ikke kan skrives (se `Blocked` i progressStorage.ts). */
  readOnly(): boolean
  /**
   * Fletter `remote` inn i fremdriften og lagrer (progressSession.ts). `reference` er det
   * pålitelige «nå» flettingen skal bruke (tjenerens tid når den er kjent).
   */
  merge(remote: Progress, reference: Date): void
  /** Erstatter fremdriften med `remote` (innstillingene står) og lagrer. */
  replace(remote: Progress): void
  /**
   * Kjører `run` mens ingen annen fane synkroniserer (Web Locks). Uten: kjøres med en gang.
   * `onWait` kalles når låsen er tatt av en annen fane og det må ventes.
   */
  lock?<T>(run: () => Promise<T>, onWait?: () => void): Promise<T>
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
    ...(typeof body.now === 'string' ? { now: body.now } : {}),
  }
}

/** Kopiene i lagret form; eldre utgaver lagret bare dagen (`<prefiks><dag>`). */
function readCopies(value: unknown[]): SyncCopy[] {
  const copies: SyncCopy[] = []
  for (const item of value) {
    if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item)) {
      copies.push({ key: `${SYNC_COPY_PREFIX}${item}`, day: item, n: 0 })
    } else if (
      isRecord(item) &&
      typeof item.key === 'string' &&
      item.key.startsWith(SYNC_COPY_PREFIX) &&
      typeof item.day === 'string' &&
      typeof item.n === 'number' &&
      Number.isInteger(item.n)
    ) {
      copies.push({ key: item.key, day: item.day, n: item.n })
    }
  }
  // Stabil sortering: eldre utgaver (n = 0) beholder sin rekkefølge (etter dag).
  return copies.sort((a, b) => a.n - b.n)
}

/** UTC-døgnet (som grensene på tjeneren følger). */
const utcDay = (date: Date): string => date.toISOString().slice(0, 10)

/**
 *   sync    hent, flett, send det tjeneren mangler (oppstart, «Synkroniser nå», synlig igjen)
 *   push    som `sync`, men bare når noe er endret her siden sist (tidtakeren, skjult fane)
 *   fetch   hent og flett, send ikke (det sendes av tidtakeren): når det øves igjen etter en
 *           pause, så fanen ser det som er gjort på andre enheter
 */
type Mode = 'sync' | 'push' | 'fetch'

export class SyncEngine {
  #host: SyncHost
  #state: StoredSyncState = { v: 1 }
  #status: SyncStatus = 'checking'
  #message: string | null = null
  #available = false
  #listeners = new Set<(snapshot: SyncSnapshot) => void>()
  #running: Promise<void> | null = null
  /** Runden som venter på den som er i gang; `done` er løftet de som ba om den, får. */
  #queued: {
    mode: Mode
    keepalive: boolean
    done: Promise<void>
    resolve: (run: Promise<void>) => void
  } | null = null
  /** Ingen nye forsøk før dette (ms) etter en runde som feilet; 0 når ingen feil. */
  #blockedUntil = 0
  /** Sant mens en runde i denne fanen har låsen (ikke bare venter på den). */
  #holding = false
  #pushTimer: unknown = null
  #retryTimer: unknown = null
  #retries = 0
  #lastPullAt = 0
  #lastChangeAt = 0
  /** Første endring som ikke er sendt (for PUSH_MAX_WAIT_MS). */
  #firstPendingAt = 0
  /** Helsesjekken feilet fordi nettet manglet (ikke fordi synkronisering mangler). */
  #healthOffline = false
  /** Kjente endringer som ikke er sendt (regnes ikke ut på nytt ved hver visning). */
  #pending = false
  /** UTC-døgnet tjeneren sa «for mange lagringer i dag» (429); ingen sending før neste. */
  #savesFullDay: string | null = null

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

  /** Sant når synkronisering finnes her (helsesjekken svarte, eller enheten er koblet). */
  get available(): boolean {
    return this.#available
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
      if (Array.isArray(value.copies)) state.copies = readCopies(value.copies)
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
      this.#pending = false
      if (this.#status !== 'disconnected') this.#set('disconnected', this.#goneMessage())
      else this.#emit()
    } else if (before !== this.#state.code) {
      void this.pull()
    } else {
      // En annen fane har sendt: ingenting å sende her hvis fremdriften er den samme.
      if (this.#pending && !this.#dirty()) {
        this.#pending = false
        this.#cancel(this.#pushTimer)
        this.#pushTimer = null
      }
      this.#emit()
    }
  }

  /** Meldingen om sletting står til enheten kobles til igjen. */
  #goneMessage(): string | null {
    return this.#message === SYNC_MESSAGES.gone ? this.#message : null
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

  /**
   * En runde feilet: neste forsøk etter RETRY_DELAYS_MS (30 s, 2 min, 5 min, så hvert 15.
   * minutt). Til da gir ny øving ingen forespørsler (bare «Synkroniser nå» og nettet tilbake
   * går foran), og 15-minutterstaket for sending regnes fra nå.
   */
  #backoff(): void {
    this.#cancel(this.#retryTimer)
    this.#cancel(this.#pushTimer)
    this.#pushTimer = null
    const delay = RETRY_DELAYS_MS[Math.min(this.#retries, RETRY_DELAYS_MS.length - 1)]
    this.#retries += 1
    const now = this.#now().getTime()
    this.#blockedUntil = now + delay
    this.#firstPendingAt = now
    this.#retryTimer = this.#schedule(() => {
      this.#retryTimer = null
      this.#blockedUntil = 0
      void this.#run('sync')
    }, delay)
  }

  /** Sant mens det ventes etter en runde som feilet. */
  #backingOff(): boolean {
    return this.#now().getTime() < this.#blockedUntil
  }

  /* ---------- hendelser ---------- */

  /** Ved oppstart: finnes synkronisering her? Er enheten koblet, hentes og flettes det. */
  async start(): Promise<void> {
    this.#set('checking')
    this.#state = this.#readState()
    const health = await this.#host.api.health()
    const connected = this.#state.code !== undefined
    if (health.ok) {
      this.#available = true
      this.#healthOffline = false
      if (!connected) return this.#set('disconnected')
      return this.pull()
    }
    if (!connected) {
      // Ikke koblet: uten svar vet vi ikke om synkronisering finnes, og ingen kode sendes.
      this.#available = false
      this.#healthOffline = health.kind === 'network'
      return this.#set(
        'unavailable',
        health.kind === 'network' ? SYNC_MESSAGES.offline : SYNC_MESSAGES.missing,
      )
    }
    // Koblet: synkronisering fantes. Uten svar nå prøves det igjen senere.
    this.#available = true
    this.#healthOffline = false
    this.#failed(health)
  }

  /**
   * Fremdriften er endret her (ikke i en annen fane): send 3 minutter etter siste endring,
   * men høyst 15 minutter etter den første som ikke er sendt. Øves det igjen etter en pause
   * på minst 5 minutter, hentes det først.
   */
  notifyLocalChange(): void {
    if (!this.#canSend()) return
    const now = this.#now().getTime()
    if (!this.#pending) {
      if (!this.#dirty()) return
      this.#pending = true
      this.#firstPendingAt = now
      this.#emit()
    }
    // Etter en runde som feilet: forsøket som er satt opp, sender også dette.
    if (this.#backingOff()) return
    const resumed =
      now - this.#lastChangeAt >= PULL_INTERVAL_MS && now - this.#lastPullAt >= PULL_INTERVAL_MS
    this.#lastChangeAt = now
    if (resumed) void this.#run('fetch')
    this.#cancel(this.#pushTimer)
    const delay = Math.max(
      0,
      Math.min(PUSH_DELAY_MS, this.#firstPendingAt + PUSH_MAX_WAIT_MS - now),
    )
    this.#pushTimer = this.#schedule(() => {
      this.#pushTimer = null
      void this.#run('push')
    }, delay)
  }

  #canSend(): boolean {
    if (!this.#available || this.#state.code === undefined) return false
    return this.#savesFullDay !== utcDay(this.#now())
  }

  /** Fanen skjules: det som ikke er sendt, hentes, flettes og sendes straks. */
  onHidden(): void {
    if (!this.#canSend() || this.#backingOff()) return
    if (!this.#pending && !this.#dirty()) return
    this.#cancel(this.#pushTimer)
    this.#pushTimer = null
    void this.#run('push', true)
  }

  /** Fanen er synlig igjen: hent, men høyst hvert 5. minutt. */
  onVisible(): void {
    if (!this.#available || this.#state.code === undefined || this.#backingOff()) return
    if (this.#now().getTime() - this.#lastPullAt < PULL_INTERVAL_MS) return
    void this.pull()
  }

  /** Nettet er tilbake. */
  onOnline(): void {
    if (this.#status === 'offline' || this.#status === 'waiting') {
      this.#blockedUntil = 0
      void this.pull()
    } else if (this.#status === 'unavailable' && this.#healthOffline) void this.start()
  }

  /** Hent, flett og send det som mangler på tjeneren. */
  pull(): Promise<void> {
    return this.#run('sync')
  }

  /** «Synkroniser nå». */
  syncNow(): Promise<void> {
    this.#retries = 0
    this.#blockedUntil = 0
    this.#savesFullDay = null
    return this.#run('sync')
  }

  /* ---------- selve synkroniseringen ---------- */

  #failed(result: Exclude<ApiResult<unknown>, { ok: true }>): void {
    this.#pending = this.#state.code !== undefined && this.#dirty()
    if (result.kind === 'network') {
      this.#backoff()
      return this.#set('offline', SYNC_MESSAGES.offline)
    }
    if (result.kind === 'missing') {
      // Enheten er koblet, så synkronisering fantes: en HTML-side eller Cloudflares egen 429
      // betyr at tjeneren ikke svarer som den skal akkurat nå, ikke at den mangler.
      if (result.status === 429) this.#retries = Math.max(this.#retries, RETRY_DELAYS_MS.length - 1)
      this.#backoff()
      return this.#set(
        'waiting',
        result.status === 429 ? SYNC_MESSAGES.freeLimit : SYNC_MESSAGES.noAnswer,
      )
    }
    if (result.status === 404 && result.error === 'not-found') {
      // Brukeren er slettet (fra en annen enhet): koble fra, fremdriften står.
      this.#forget()
      return this.#set('disconnected', SYNC_MESSAGES.gone)
    }
    if (result.status === 429 && result.error === 'too-many-saves') {
      this.#savesFullDay = utcDay(this.#now())
      this.#cancel(this.#pushTimer)
      this.#pushTimer = null
      return this.#set('error', SYNC_MESSAGES.tooManySaves)
    }
    this.#backoff()
    this.#set('error', result.message)
  }

  /** En runde feilet her på siden (kan ikke leses, nyere versjon, kopien gikk ikke). */
  #failedHere(message: string): void {
    this.#pending = this.#state.code !== undefined && this.#dirty()
    this.#backoff()
    this.#set('error', message)
  }

  /**
   * Fletter tjenerens fremdrift inn i den på enheten. Endrer flettingen fremdriften her, tas
   * dagens kopi først (`#copyBeforeMerge`). Gir den leste fremdriften, null når tjeneren ikke
   * har noen, eller false (og setter feilen) når det ikke gikk.
   */
  #mergeRemote(remote: RemoteProgress): Progress | null | false {
    if (remote.data === null) return null
    const parsed = parseProgress(JSON.stringify(remote.data), this.#host.parseOptions?.() ?? {})
    if (parsed.status === 'newer') {
      this.#failedHere(SYNC_MESSAGES.newer)
      return false
    }
    if (parsed.status === 'invalid' || parsed.status === 'migration-failed') {
      this.#failedHere(SYNC_MESSAGES.unreadable)
      return false
    }
    const local = this.#host.progress()
    const reference = this.#reference(remote)
    const merged = mergeProgress(local, parsed.progress, reference)
    if (syncHash(merged) === syncHash(local)) return parsed.progress
    if (!this.#copyBeforeMerge(local)) {
      this.#failedHere(SYNC_MESSAGES.backupFailed)
      return false
    }
    this.#host.merge(parsed.progress, reference)
    return parsed.progress
  }

  /**
   * Det pålitelige «nå» for flettingen: tjenerens tid fra svaret når den er med, ellers
   * enhetens klokke. (Ikke det seneste av de to: da ville en enhet med klokken foran og en
   * med riktig klokke valgt ulikt og sendt kortet frem og tilbake, se docs/synkronisering.md.)
   */
  #reference(remote: RemoteProgress): Date {
    const server = remote.now === undefined ? Number.NaN : Date.parse(remote.now)
    return Number.isNaN(server) ? this.#now() : new Date(server)
  }

  /**
   * Dagens kopi av fremdriften før fletting (SYNC_COPY_PREFIX), hvis den ikke er tatt. De
   * SYNC_COPIES siste dagene beholdes; eldre kopier av dette slaget slettes. Sant når kopien
   * finnes (eller det ikke er noe å ta vare på).
   */
  #copyBeforeMerge(local: Progress): boolean {
    if (!hasSyncData(local)) return true
    const today = dayKey(this.#now())
    const state = this.#readState()
    const copies = state.copies ?? []
    if (copies.some((copy) => copy.day === today)) return true
    const read = readRaw(this.#host.storage, PROGRESS_STORAGE_KEY)
    if (!read.ok) return false
    if (read.raw === null) return true
    // Løpenummeret etter den siste kopien; en nøkkel som er i bruk (koblingen er tapt og
    // laget på nytt), hoppes over, så ingen kopi skrives over.
    let n = copies.reduce((most, copy) => Math.max(most, copy.n), 0) + 1
    let key = `${SYNC_COPY_PREFIX}${today}:${n}`
    for (;;) {
      const existing = readRaw(this.#host.storage, key)
      if (!existing.ok) return false
      if (existing.raw === null) break
      n += 1
      key = `${SYNC_COPY_PREFIX}${today}:${n}`
    }
    if (!writeExact(this.#host.storage, key, read.raw)) return false
    const next = [...copies, { key, day: today, n }]
    const drop = next.slice(0, Math.max(0, next.length - SYNC_COPIES))
    for (const old of drop) {
      // Bare kopier av dette slaget, og aldri den som nettopp ble tatt.
      if (old.key === key || !old.key.startsWith(SYNC_COPY_PREFIX)) continue
      try {
        this.#host.storage?.removeItem(old.key)
      } catch {
        // En kopi som ikke kan slettes, står.
      }
    }
    this.#writeState({ ...state, copies: next.slice(-SYNC_COPIES) })
    return true
  }

  /** Tar vare på fremdriften før den legges til side (SYNC_BACKUP_KEY, nummerert, slettes aldri). */
  #backupAside(): boolean {
    if (!hasSyncData(this.#host.progress())) return true
    const read = readRaw(this.#host.storage, PROGRESS_STORAGE_KEY)
    if (!read.ok) return false
    if (read.raw === null) return true
    return preserveCopy(this.#host.storage, SYNC_BACKUP_KEY, read.raw)
  }

  /**
   * Starter en runde, eller køer én runde etter den som er i gang. Løftet er det for runden
   * som faktisk dekker forespørselen (den køede når en runde alt var i gang).
   */
  #run(mode: Mode, keepalive = false, given: RemoteProgress | null = null): Promise<void> {
    if (this.#running) {
      // Det som er i gang, gjøres ferdig; så én runde til (`sync` går foran `push` og `fetch`).
      const queued = this.#queued
      const next: Mode =
        queued?.mode === 'sync' || mode === 'sync'
          ? 'sync'
          : queued?.mode === 'push'
            ? 'push'
            : mode
      if (queued) {
        queued.mode = next
        queued.keepalive = queued.keepalive || keepalive
        return queued.done
      }
      let resolve: (run: Promise<void>) => void = () => undefined
      const done = new Promise<void>((settle) => (resolve = settle))
      this.#queued = { mode: next, keepalive, done, resolve }
      return done
    }
    return this.#exclusive(() => this.#runOnce(mode, keepalive, given))
  }

  /**
   * Kjører `body` under låsen, som den eneste i denne fanen (`#running`). Må det ventes på en
   * annen fane, står det `queued` til låsen er tatt. Etterpå startes en køet runde.
   */
  #exclusive<T>(body: () => Promise<T>): Promise<T> {
    const before = { status: this.#status, message: this.#message }
    let waited = false
    const once = () => {
      this.#holding = true
      if (waited && this.#status === 'queued') this.#set(before.status, before.message)
      return body()
    }
    const onWait = () => {
      waited = true
      this.#set('queued', SYNC_MESSAGES.waitingTab)
    }
    let run: Promise<T>
    try {
      run = this.#host.lock ? this.#host.lock(once, onWait) : once()
    } catch (error) {
      run = Promise.reject(error)
    }
    const done = run.finally(() => {
      this.#holding = false
      this.#running = null
      const next = this.#queued
      this.#queued = null
      if (next) next.resolve(this.#run(next.mode, next.keepalive))
    })
    this.#running = done.then(
      () => undefined,
      () => undefined,
    )
    return done
  }

  async #runOnce(mode: Mode, keepalive: boolean, given: RemoteProgress | null): Promise<void> {
    // En annen fane kan ha koblet fra, eller sendt det samme, mens vi ventet på låsen.
    this.#state = this.#readState()
    const code = this.#state.code
    if (code === undefined || !this.#available) return
    if (this.#host.readOnly()) return this.#set('paused', SYNC_MESSAGES.paused)
    if (mode === 'push') {
      if (this.#savesFullDay === utcDay(this.#now())) return
      if (!this.#dirty()) {
        // Ingenting endret siden sist (en annen fane kan ha sendt det): ingen forespørsel.
        this.#pending = false
        return this.#emit()
      }
    }
    this.#set('syncing')
    this.#cancel(this.#retryTimer)
    this.#retryTimer = null

    let remote: RemoteProgress | null = given
    if (remote === null) {
      const got = await this.#host.api.getProgress(code)
      if (!got.ok) return this.#failed(got)
      remote = got.value
    }
    this.#lastPullAt = this.#now().getTime()

    for (let round = 0; round < MAX_CONFLICT_ROUNDS; round += 1) {
      if (this.#readState().code !== code) return this.#emit()
      if (remote.name !== this.#state.name) this.#writeState({ ...this.#state, name: remote.name })
      const merged = this.#mergeRemote(remote)
      if (merged === false) return
      const local = this.#host.progress()
      const localHash = syncHash(local)
      const agreed =
        merged === null
          ? !hasSyncData(local)
          : syncHash({ ...merged, settings: local.settings }) === localHash
      if (agreed || mode === 'fetch') {
        if (agreed) this.#agree(remote.rev, localHash)
        return this.#finish()
      }
      if (this.#savesFullDay === utcDay(this.#now())) return this.#finish()
      const put = await this.#host.api.putProgress(code, remote.rev, toSyncData(local), {
        keepalive,
      })
      if (put.ok) {
        this.#agree(put.value.rev, localHash)
        return this.#finish()
      }
      if (put.kind === 'http' && put.status === 409) {
        const next = asRemote(put.body)
        if (next === null) return this.#failedHere(put.message)
        remote = next
        continue
      }
      return this.#failed(put)
    }
    this.#failedHere(SYNC_MESSAGES.conflicts)
  }

  #agree(rev: string, hash: string): void {
    this.#retries = 0
    this.#blockedUntil = 0
    this.#writeState({
      ...this.#readState(),
      rev,
      syncedHash: hash,
      syncedAt: this.#now().toISOString(),
    })
  }

  #finish(): void {
    if (this.#dirty()) {
      // Endret mens det ble sendt, eller hentet uten å sende: tidtakeren sender.
      if (!this.#pending) {
        this.#pending = true
        this.#firstPendingAt = this.#now().getTime()
      }
      if (this.#pushTimer === null && this.#canSend()) {
        this.#pushTimer = this.#schedule(() => {
          this.#pushTimer = null
          void this.#run('push')
        }, PUSH_DELAY_MS)
      }
    } else {
      this.#pending = false
      this.#cancel(this.#pushTimer)
      this.#pushTimer = null
    }
    if (this.#savesFullDay === utcDay(this.#now()) && this.#pending) {
      return this.#set('error', SYNC_MESSAGES.tooManySaves)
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
    // Finnes ikke tjeneren her, sendes koden ingen steder.
    if (!this.#available) {
      return {
        ok: false,
        message: this.#healthOffline ? SYNC_MESSAGES.offline : SYNC_MESSAGES.missing,
      }
    }
    const got = await this.#host.api.getProgress(code)
    if (!got.ok) {
      if (got.kind === 'network') return { ok: false, message: SYNC_MESSAGES.offline }
      if (got.kind === 'missing') {
        return {
          ok: false,
          message: got.status === 429 ? SYNC_MESSAGES.freeLimit : SYNC_MESSAGES.noAnswer,
        }
      }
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

  /** Kobler enheten til brukeren fra `lookup`. Gir meldingen som skal vises. */
  async connect(
    found: Extract<LookupResult, { ok: true }>,
    choice: LocalChoice = 'merge',
  ): Promise<{ ok: boolean; message: string }> {
    if (this.#host.readOnly()) return { ok: false, message: SYNC_MESSAGES.paused }
    if (choice === 'aside') {
      let remote: Progress = parseProgress(null).progress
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
      if (!this.#backupAside()) return { ok: false, message: SYNC_MESSAGES.backupFailed }
      this.#host.replace(remote)
    }
    this.#retries = 0
    this.#savesFullDay = null
    this.#available = true
    const { copies } = this.#readState()
    this.#writeState({ v: 1, code: found.code, name: found.name, ...(copies ? { copies } : {}) })
    await this.#run('sync', false, found.remote)
    return this.#status === 'synced'
      ? { ok: true, message: SYNC_MESSAGES.connected(found.name) }
      : { ok: true, message: this.#message ?? SYNC_MESSAGES.connected(found.name) }
  }

  /** Sant når «Lag bruker» bør spørre hva som skal skje med øvingen på enheten. */
  createNeedsChoice(): boolean {
    this.#state = this.#readState()
    return hasSyncData(this.#host.progress()) && this.#state.lastUser !== undefined
  }

  /**
   * Lager en ny bruker på tjeneren med fremdriften på enheten (én skriving der) og kobler
   * enheten til den. Skal øvingen legges til side, tas kopien før brukeren lages, og
   * enheten tømmes først når brukeren finnes; feiler noe, er ingen bruker laget, eller
   * brukeren er laget og enheten koblet til den.
   */
  async createUser(
    name: string,
    choice: LocalChoice = 'merge',
  ): Promise<{ ok: true; code: string; name: string } | { ok: false; message: string }> {
    this.#state = this.#readState()
    if (this.#state.code !== undefined) {
      return { ok: false, message: SYNC_MESSAGES.otherUser(this.#state.name ?? '') }
    }
    if (this.#host.readOnly()) return { ok: false, message: SYNC_MESSAGES.paused }
    if (!this.#available) {
      return {
        ok: false,
        message: this.#healthOffline ? SYNC_MESSAGES.offline : SYNC_MESSAGES.missing,
      }
    }
    if (choice === 'aside' && !this.#backupAside()) {
      return { ok: false, message: SYNC_MESSAGES.backupFailed }
    }
    const empty = parseProgress(null).progress
    const sent = choice === 'aside' ? empty : this.#host.progress()
    const created = await this.#host.api.createUser(
      name,
      hasSyncData(sent) ? toSyncData(sent) : null,
    )
    if (!created.ok) {
      if (created.kind === 'network') return { ok: false, message: SYNC_MESSAGES.offline }
      if (created.kind === 'missing') {
        return {
          ok: false,
          message: created.status === 429 ? SYNC_MESSAGES.freeLimit : SYNC_MESSAGES.noAnswer,
        }
      }
      return { ok: false, message: created.message }
    }
    if (choice === 'aside') this.#host.replace(empty)
    const { code } = created.value
    this.#retries = 0
    this.#savesFullDay = null
    const { copies } = this.#readState()
    this.#writeState({
      v: 1,
      code,
      name: created.value.name,
      rev: created.value.rev,
      syncedHash: syncHash(sent),
      syncedAt: this.#now().toISOString(),
      ...(copies ? { copies } : {}),
    })
    this.#lastPullAt = this.#now().getTime()
    // Endret mens brukeren ble laget: tidtakeren sender.
    this.#finish()
    return { ok: true, code, name: created.value.name }
  }

  #forget(): void {
    const { code, copies } = this.#readState()
    this.#clearTimers()
    this.#pending = false
    this.#savesFullDay = null
    this.#writeState({
      v: 1,
      ...(code ? { lastUser: codeFingerprint(code) } : {}),
      ...(copies ? { copies } : {}),
    })
    this.#set(
      this.#available ? 'disconnected' : 'unavailable',
      this.#available ? null : SYNC_MESSAGES.missing,
    )
  }

  /**
   * Kobler enheten fra. Det som ikke er sendt, prøves sendt først. Fremdriften står. Med
   * `requireSent` (før nullstilling) kobles det ikke fra hvis noe ikke kom frem.
   */
  async disconnect(requireSent = false): Promise<{ ok: boolean; message: string }> {
    this.#state = this.#readState()
    if (this.#state.code !== undefined && this.#available && this.#dirty()) {
      if (this.#canSend()) await this.#run('push')
      if (requireSent && this.#readState().code !== undefined && this.#dirty()) {
        return { ok: false, message: SYNC_MESSAGES.notSent }
      }
    }
    if (this.#readState().code !== undefined) this.#forget()
    return { ok: true, message: SYNC_MESSAGES.disconnected }
  }

  /**
   * «Koble fra og nullstill denne enheten», alt unntatt selve nullstillingen (som siden gjør
   * når svaret er `ok`): en full runde (hent → flett → send) under låsen, og bare hvis den
   * ender synkronisert mot en bruker som finnes, tas en kopi av fremdriften
   * (SYNC_BACKUP_KEY, som ved «legg til side») og enheten kobles fra.
   *
   *   brukeren er slettet (404)   ikke `ok`; enheten er koblet fra, fremdriften beholdt
   *   uten nett, 503, 429, …      ikke `ok`, med grunnen; enheten står koblet
   *   en annen fane holder låsen  avbrytes etter RESET_LOCK_WAIT_MS, med melding
   *   `stillWanted()` usann       når låsen endelig er tatt: avbrytes (bekreftelsen gjelder ikke)
   */
  async resetLocal(stillWanted: () => boolean = () => true): Promise<{
    ok: boolean
    message: string
  }> {
    this.#state = this.#readState()
    if (this.#state.code === undefined) {
      return { ok: false, message: SYNC_MESSAGES.resetNotConnected }
    }
    if (this.#host.readOnly()) {
      return { ok: false, message: SYNC_MESSAGES.resetNotDone(SYNC_MESSAGES.paused) }
    }
    // Ventes det på låsen (her eller i en runde i denne fanen som venter på den) lenger enn
    // RESET_LOCK_WAIT_MS, avbrytes nullstillingen. En runde i denne fanen som har låsen, er
    // bundet av tidsavbruddet i syncApi.ts, og den ventes det på.
    let started = false
    let abandoned = false
    let timer: unknown = null
    const late = new Promise<null>((resolve) => {
      const arm = () => {
        timer = this.#schedule(() => {
          if (started) return
          if (this.#holding) return arm()
          resolve(null)
        }, RESET_LOCK_WAIT_MS)
      }
      arm()
    })
    const work = (async () => {
      while (this.#running) await this.#running
      if (abandoned) return null
      return this.#exclusive(async () => this.#resetRound(stillWanted, () => abandoned))
    })()
    const result = await Promise.race([work, late])
    started = true
    this.#cancel(timer)
    if (result === null) {
      abandoned = true
      return { ok: false, message: SYNC_MESSAGES.resetWaited }
    }
    return result
  }

  /** Runden i `resetLocal`, under låsen. Null når nullstillingen alt er oppgitt. */
  async #resetRound(
    stillWanted: () => boolean,
    abandoned: () => boolean,
  ): Promise<{ ok: boolean; message: string } | null> {
    if (abandoned()) return null
    if (!stillWanted()) return { ok: false, message: SYNC_MESSAGES.resetCancelled }
    this.#retries = 0
    this.#blockedUntil = 0
    this.#savesFullDay = null
    await this.#runOnce('sync', false, null)
    const state = this.#readState()
    if (state.code === undefined) {
      // Slettet på tjeneren (404): `#failed` har koblet fra, og fremdriften står.
      if (this.#message === SYNC_MESSAGES.gone) {
        this.#set('disconnected', SYNC_MESSAGES.resetGone)
        return { ok: false, message: SYNC_MESSAGES.resetGone }
      }
      return { ok: false, message: SYNC_MESSAGES.resetNotConnected }
    }
    if (this.#status !== 'synced' || this.#dirty()) {
      const reason =
        this.#status === 'synced' || this.#message === null ? SYNC_MESSAGES.notSent : this.#message
      return { ok: false, message: SYNC_MESSAGES.resetNotDone(reason) }
    }
    if (!this.#backupAside()) return { ok: false, message: SYNC_MESSAGES.resetBackupFailed }
    this.#forget()
    return { ok: true, message: SYNC_MESSAGES.resetDone }
  }

  /**
   * Kopi av fremdriften før den slettes her (SYNC_BACKUP_KEY, nummerert, slettes aldri). Sant
   * når kopien finnes, eller det ikke er noe å ta vare på.
   */
  backupBeforeReset(): boolean {
    return this.#backupAside()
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
    if (result.kind === 'missing') {
      return {
        ok: false,
        message: result.status === 429 ? SYNC_MESSAGES.freeLimit : SYNC_MESSAGES.noAnswer,
      }
    }
    return { ok: false, message: result.message }
  }
}

/** Det som synkes, som tekst (til tester og målinger). */
export function syncPayload(progress: Progress): string {
  return canonicalJson(toSyncData(progress))
}
