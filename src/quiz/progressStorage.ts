// Koblingen mellom fremdriften og nettleserens lagring, uten Svelte, slik at den kan testes
// med en falsk lagring. Den er forsiktig:
//
//  - Lagring kan være slått av (privat modus, blokkerte data) eller full. Da gjelder
//    fremdriften til siden lukkes, og ingenting kaster.
//  - Lagret tekst som ikke kan leses, eller som har innføringer som forkastes, kopieres til
//    en egen nøkkel før noe skrives over den. Kopier overskrives aldri; en ny kopi får neste
//    ledige nummer (`…:sikkerhetskopi:2`). Går ikke kopien, skrives det ikke.
//  - En lesing som feiler, er ikke «ingenting lagret»: da skrives det ikke.
//  - Er fremdriften lagret av en nyere versjon av siden, skrives det ikke i det hele tatt.
//  - Versjon 1-tekst kopieres urørt til `metabolismekart:ov:v1` FØR første skriving av
//    versjon 2 (SPEC 5.5 punkt 1). Går ikke kopien, eller feiler overgangen, skrives det
//    ikke over versjon 1-teksten.
//  - Overgangen er idempotent: avbrytes den mellom kopien og skrivingen, gjøres den på nytt
//    ved neste lesing, og kopien overskrives ikke.
//  - To faner: `ProgressSession` (progressSession.ts) leser på nytt før hver skriving.
import {
  emptyProgress,
  type ParseOptions,
  type ParseResult,
  type ParseStatus,
  parseProgress,
  type Progress,
  PROGRESS_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  PROGRESS_V1_BACKUP_KEY,
  serializeProgress,
} from './progress'

/** Den delen av `Storage` som brukes. */
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** `window.localStorage`, eller null når den ikke finnes eller ikke kan nås. */
export function browserStorage(): KeyValueStorage | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage
  } catch {
    return null
  }
}

/** Det som er lagret under en nøkkel, eller `ok: false` når lesingen kastet. */
export type ReadResult = { ok: true; raw: string | null } | { ok: false }

/**
 * Leser én nøkkel. Skiller «ingenting lagret» (`raw: null`) fra «lesingen feilet»: det
 * siste må aldri behandles som tomt, for da skrives det over det som faktisk ligger der.
 */
export function readRaw(storage: KeyValueStorage | null, key: string): ReadResult {
  if (!storage) return { ok: true, raw: null }
  try {
    return { ok: true, raw: storage.getItem(key) }
  } catch {
    return { ok: false }
  }
}

function write(storage: KeyValueStorage | null, key: string, value: string): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** Skriver og leser tilbake. Sant bare når nøyaktig `value` står der etterpå. */
export function writeExact(storage: KeyValueStorage | null, key: string, value: string): boolean {
  if (!write(storage, key, value)) return false
  const back = readRaw(storage, key)
  return back.ok && back.raw === value
}

/** Så mange nummererte kopier (`…`, `…:2`, … `…:20`) kan ligge under én nøkkel. */
export const MAX_COPIES = 20

/**
 * Tar vare på `raw` under `baseKey` uten å overskrive noe: står nøyaktig den teksten der
 * fra før (eller under `baseKey:2` …), er det nok. Ellers skrives den til første ledige
 * nummer. Sant når kopien finnes etterpå.
 */
export function preserveCopy(
  storage: KeyValueStorage | null,
  baseKey: string,
  raw: string,
): boolean {
  if (!storage) return false
  for (let index = 1; index <= MAX_COPIES; index += 1) {
    const key = index === 1 ? baseKey : `${baseKey}:${index}`
    const existing = readRaw(storage, key)
    if (!existing.ok) return false
    if (existing.raw === raw) return true
    if (existing.raw === null) return writeExact(storage, key, raw)
  }
  return false
}

/**
 * Hvorfor fremdriften ikke skal skrives:
 *   newer             lagret av en nyere versjon av siden
 *   migration-failed  overgangen fra en eldre versjon feilet; den gamle teksten står urørt
 *   backup-failed     teksten som ligger der, kunne ikke kopieres før den ble skrevet over
 *   unreadable        lesingen fra nettleseren feilet; det som ligger der, er ukjent
 */
export type Blocked = 'newer' | 'migration-failed' | 'backup-failed' | 'unreadable'

export interface LoadOutcome {
  progress: Progress
  status: ParseStatus
  dropped: number
  /** Satt når det ikke skal skrives til lagringen. */
  blocked: Blocked | null
  /** Sant når lagringen ikke tok imot det som skulle skrives under lesingen. */
  storageFailed: boolean
  /**
   * Teksten som ligger i lagringen etter lesingen. Før neste skriving sammenlignes den med
   * det som ligger der da: er den endret, har en annen fane skrevet.
   */
  raw: string | null
}

/**
 * Sørger for at versjon 1-teksten finnes urørt under `PROGRESS_V1_BACKUP_KEY` (eller en
 * nummerert nøkkel etter den). Det som ligger der fra før, overskrives aldri. Sant når
 * kopien finnes etterpå.
 */
export function ensureV1Backup(storage: KeyValueStorage | null, raw: string): boolean {
  return preserveCopy(storage, PROGRESS_V1_BACKUP_KEY, raw)
}

/**
 * Leser fremdriften. Kaster aldri. En overgang fra versjon 1 skrives tilbake med en gang,
 * etter at kopien er lagret, slik at andre faner ser versjon 2. Tekst som ikke kan leses
 * helt (ulesbar, eller med ugyldige innføringer), kopieres før noe skrives over den.
 */
export function loadProgress(
  storage: KeyValueStorage | null,
  options: ParseOptions = {},
): LoadOutcome {
  const read = readRaw(storage, PROGRESS_STORAGE_KEY)
  if (!read.ok) {
    return {
      progress: emptyProgress(),
      status: 'invalid',
      dropped: 0,
      blocked: 'unreadable',
      storageFailed: true,
      raw: null,
    }
  }
  const raw = read.raw
  const parsed: ParseResult = parseProgress(raw, options)
  const outcome: LoadOutcome = {
    progress: parsed.progress,
    status: parsed.status,
    dropped: parsed.dropped,
    blocked: null,
    storageFailed: false,
    raw,
  }
  if (parsed.status === 'newer') return { ...outcome, blocked: 'newer' }
  if (parsed.status === 'migration-failed') return { ...outcome, blocked: 'migration-failed' }
  if (raw === null) return outcome

  // Ulesbar tekst, eller versjon 2 med innføringer som forkastes: råteksten tas vare på,
  // slik at den ikke går tapt når ny fremdrift lagres. Går ikke kopien, skrives det ikke.
  const lossy =
    parsed.status === 'invalid' || (parsed.dropped > 0 && parsed.migratedFrom === undefined)
  if (lossy && !preserveCopy(storage, PROGRESS_BACKUP_KEY, raw)) {
    return { ...outcome, blocked: 'backup-failed', storageFailed: true }
  }

  if (parsed.migratedFrom !== undefined) {
    if (parsed.migratedFrom === 1 && !ensureV1Backup(storage, raw)) {
      // Uten kopi skrives det ikke over versjon 1. Fremdriften gjelder til siden lukkes.
      return { ...outcome, blocked: 'backup-failed', storageFailed: true }
    }
    const text = serializeProgress(parsed.progress)
    const saved = write(storage, PROGRESS_STORAGE_KEY, text)
    return { ...outcome, storageFailed: !saved, raw: saved ? text : raw }
  }
  return outcome
}

/** Lagrer fremdriften. Sant når lagringen tok imot den. */
export function saveProgress(storage: KeyValueStorage | null, progress: Progress): boolean {
  return write(storage, PROGRESS_STORAGE_KEY, serializeProgress(progress))
}

/** Sletter fremdriften. Kopiene (`…:v1`, `…:sikkerhetskopi`) står. Sant når det gikk. */
export function clearProgress(storage: KeyValueStorage | null): boolean {
  if (!storage) return false
  try {
    storage.removeItem(PROGRESS_STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

/**
 * Før en import eller nullstilling erstatter fremdriften mens lagringen er sperret: det som
 * ligger der, tas vare på først (versjon 1 under `…:v1`, alt annet under
 * `…:sikkerhetskopi`). Sant når det nå er trygt å skrive.
 */
export function unblockForImport(
  storage: KeyValueStorage | null,
  blocked: Blocked | null,
): boolean {
  if (blocked === null) return true
  const read = readRaw(storage, PROGRESS_STORAGE_KEY)
  if (!read.ok) return false
  const raw = read.raw
  if (raw === null) return true
  let version: unknown
  try {
    version = (JSON.parse(raw) as { version?: unknown }).version
  } catch {
    return preserveCopy(storage, PROGRESS_BACKUP_KEY, raw)
  }
  return version === 1
    ? ensureV1Backup(storage, raw)
    : preserveCopy(storage, PROGRESS_BACKUP_KEY, raw)
}
