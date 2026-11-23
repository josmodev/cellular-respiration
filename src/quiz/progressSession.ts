// Fremdriften i én fane, uten Svelte, slik at den kan testes med en falsk lagring.
// progress.svelte.ts speiler den i tilstand for grensesnittet.
//
//  - To faner: før hver skriving leses det lagrede på nytt. Har en annen fane skrevet siden
//    sist (teksten er en annen enn den denne fanen sist leste eller skrev), lastes den, og
//    endringen gjøres på nytt oppå den. En fane som sov og gikk glipp av `storage`-
//    hendelsen, skriver dermed aldri over det den andre fanen gjorde.
//  - Import tar vare på det som ligger i lagringen før det erstattes
//    (`PROGRESS_IMPORT_BACKUP_KEY`). Går ikke kopien, avvises importen.
//  - Svar samme dag: lagringen har dagsforsøket (det første), men dagens Øv-side viser
//    siste forsøk og teller `map:find` mot dagsmålet som før. Det holdes i minnet her
//    (`view`) og lagres aldri. Tas bort med dagens side i Ø7.
import {
  type AnswerDetail,
  checkImport,
  dayKey,
  emptyProgress,
  exportProgress,
  markExampleShown,
  recordJourney,
  recordSet,
  recordShown,
  addMinutes,
  markRoundReached,
  markStairDay,
  markStepPassed,
  type ParseOptions,
  type ParseStatus,
  type Progress,
  PROGRESS_IMPORT_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  practiceMemoryKey,
  pullForward,
  recordAnswers,
  recordCard,
  recordPractice,
  regradeTask,
  rememberSameDay,
  type SameDayAttempts,
  serializeProgress,
  type Settings,
  taskCount,
  withSameDay,
  withSettings,
} from './progress'
import { mergeProgress } from './progressMerge'
import type { GradeDetail, ReviewFamily } from './review'
import {
  type Blocked,
  clearProgress,
  type KeyValueStorage,
  loadProgress,
  readRaw,
  unblockForImport,
  writeExact,
} from './progressStorage'
import type { SrsState } from './scheduler'
import type { Round, StepNo } from './stair'

export interface ImportOutcome {
  ok: boolean
  message: string
}

export interface SessionOptions {
  /** Leses ved hver lesing og import (koblingen oppgave → rader fra innholdet). */
  parseOptions?: () => ParseOptions
}

export const IMPORT_REFUSED_BACKUP =
  'Fremdriften som ligger i nettleseren, kunne ikke tas vare på først. Ingenting er endret.'
export const IMPORT_NOT_SAVED =
  'Filen er lest inn, men nettleseren tok ikke imot den. Fremdriften gjelder bare til siden lukkes. Ta vare på filen.'

/** Meldingene etter «Nullstill». Bare `done` betyr at fremdriften faktisk er slettet. */
export const RESET_MESSAGES = {
  done: 'All fremdrift i Øv er slettet.',
  refused:
    'Fremdriften som ligger i nettleseren, kunne ikke tas vare på først. Ingenting er slettet.',
  notSaved:
    'Fremdriften er tømt på siden, men nettleseren tok ikke imot slettingen. Den lagrede fremdriften kommer tilbake neste gang siden åpnes.',
} as const

export interface ResetOutcome {
  ok: boolean
  message: string
}

export class ProgressSession {
  #storage: KeyValueStorage | null
  #options: SessionOptions
  #progress: Progress = emptyProgress()
  #status: ParseStatus = 'empty'
  #blocked: Blocked | null = null
  #storageFailed = false
  /** Teksten denne fanen sist leste fra eller skrev til lagringen. */
  #lastRaw: string | null = null
  #sameDay: SameDayAttempts = {}

  constructor(storage: KeyValueStorage | null, options: SessionOptions = {}) {
    this.#storage = storage
    this.#options = options
  }

  /** Det som lagres. */
  get progress(): Progress {
    return this.#progress
  }

  /** Det dagens Øv-side viser: som `progress`, men med siste forsøk samme dag. */
  get view(): Progress {
    return withSameDay(this.#progress, this.#sameDay)
  }

  get status(): ParseStatus {
    return this.#status
  }

  get blocked(): Blocked | null {
    return this.#blocked
  }

  get storageFailed(): boolean {
    return this.#storageFailed
  }

  #parseOptions(): ParseOptions {
    return this.#options.parseOptions?.() ?? {}
  }

  /** Leser det lagrede. */
  load(): void {
    const outcome = loadProgress(this.#storage, this.#parseOptions())
    this.#progress = outcome.progress
    this.#status = outcome.status
    this.#blocked = outcome.blocked
    this.#lastRaw = outcome.raw
    if (outcome.storageFailed) this.#storageFailed = true
  }

  /** Leser på nytt når en annen fane har skrevet (hendelser, fanen blir synlig igjen). */
  refresh(): void {
    const read = readRaw(this.#storage, PROGRESS_STORAGE_KEY)
    if (!read.ok || read.raw === this.#lastRaw) return
    this.load()
  }

  answer(
    scores: Readonly<Record<string, number>>,
    now: Date,
    details: Readonly<Record<string, AnswerDetail>> = {},
  ): void {
    this.#commit(now, (progress, sameDay) => {
      return {
        next: recordAnswers(progress, scores, now, details, sameDay),
        sameDay: rememberSameDay(sameDay, scores, now),
      }
    })
  }

  /** Øving med støtte (trinn 2 runde A og B): bare dagstelleren, se `recordPractice`. */
  practice(keys: readonly string[], now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: recordPractice(progress, keys, now, sameDay),
      sameDay: rememberSameDay(
        sameDay,
        Object.fromEntries(keys.map((key) => [practiceMemoryKey(key), 1])),
        now,
      ),
    }))
  }

  /** Høyeste runde nådd i trinn 2 eller 3 (`stairs[tema].round`). */
  reachRound(areaId: string, step: 2 | 3, round: Round, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: markRoundReached(progress, areaId, step, round),
      sameDay,
    }))
  }

  /** «Se veien først» er gjort, eller forhåndstesten tatt (`stairs[tema].seen`/`pretest`). */
  markDay(areaId: string, field: 'seen' | 'pretest', now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: markStairDay(progress, areaId, field, now),
      sameDay,
    }))
  }

  /**
   * Stikkordene til et spørsmål er vist utenom et forsøk (forhåndstest, løst eksempel): bare
   * `shown`, ingen poeng og ingen forfallsdato (se recordShown).
   */
  markShown(key: string, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({ next: recordShown(progress, key, now), sameDay }))
  }

  /** Det løste eksempelet i trinn 3 eller 4 er vist (`stairs[tema].example`). */
  markExample(areaId: string, step: 3 | 4, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: markExampleShown(progress, areaId, step, now),
      sameDay,
    }))
  }

  /** Et eksamenssett er vurdert (`sets[sett-id]`, de seks siste, SPEC 4.3). */
  recordSet(
    setId: string,
    result: { points: number; max: number; minutes?: number },
    now: Date,
  ): void {
    this.#commit(now, (progress, sameDay) => ({
      next: recordSet(progress, setId, result, now),
      sameDay,
    }))
  }

  /**
   * «Kunne det / Kunne det ikke» på et reisesteg (`journey:<reise>:<steg>`, SPEC 3.3). Bare
   * `journey` endres: ingen repetisjon, ingen trinn og ingen dagsteller.
   */
  recordJourney(key: string, ok: boolean, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: recordJourney(progress, key, ok, now),
      sameDay,
    }))
  }

  /** Anslåtte minutter brukt på dagens repetisjon (`days[dag].min`, SPEC 5.4). */
  addMinutes(minutes: number, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: addMinutes(progress, minutes, now),
      sameDay,
    }))
  }

  /** Et trinn er bestått (første dag lagres). */
  passStep(areaId: string, step: StepNo, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({
      next: markStepPassed(progress, areaId, step, now),
      sameDay,
    }))
  }

  /** Hent frem oppgaver lavere i trappen (SPEC 2.7). Gir nøklene som ble hentet frem. */
  /** Vurderingen av en oppgave som er lagret i dag, gjøres om (se regradeTask). */
  regrade(
    key: string,
    before: SrsState | undefined,
    family: ReviewFamily,
    score: number,
    detail: GradeDetail,
    at: Date,
  ): void {
    this.#commit(at, (progress, sameDay) => ({
      next: regradeTask(progress, key, before, family, score, detail, at),
      sameDay,
    }))
  }

  pullForward(keys: readonly string[], now: Date): string[] {
    let pulled: string[] = []
    this.#commit(now, (progress, sameDay) => {
      const outcome = pullForward(progress, keys, now)
      pulled = outcome.pulled
      return { next: outcome.progress, sameDay }
    })
    return pulled
  }

  /**
   * Et kort er vurdert. Den nye tilstanden regnes ut fra det som er lagret (`regrade`), etter
   * at det er lest på nytt, så en fane med gammel tilstand ikke vurderer fra den. Gir den
   * nye tilstanden.
   */
  card(
    cardId: string,
    regrade: (previous: SrsState | undefined) => SrsState,
    score: number,
    now: Date,
  ): SrsState {
    let state: SrsState | undefined
    this.#commit(now, (progress, sameDay) => {
      const previous = Object.hasOwn(progress.cards, cardId) ? progress.cards[cardId] : undefined
      state = regrade(previous)
      return {
        next: recordCard(progress, cardId, state, score, now, previous === undefined),
        sameDay: rememberSameDay(sameDay, { [cardId]: score }, now),
      }
    })
    return state as SrsState
  }

  setSettings(patch: Partial<Settings>, now: Date): void {
    this.#commit(now, (progress, sameDay) => ({ next: withSettings(progress, patch), sameDay }))
  }

  /** Sletter all fremdrift og alle innstillinger. Kopiene i nettleseren står. */
  reset(): ResetOutcome {
    if (!unblockForImport(this.#storage, this.#blocked)) {
      this.#storageFailed = true
      return { ok: false, message: RESET_MESSAGES.refused }
    }
    this.#progress = emptyProgress()
    this.#status = 'empty'
    this.#blocked = null
    this.#sameDay = {}
    const cleared = clearProgress(this.#storage)
    if (cleared) this.#lastRaw = null
    this.#storageFailed = !cleared
    return cleared
      ? { ok: true, message: RESET_MESSAGES.done }
      : { ok: false, message: RESET_MESSAGES.notSaved }
  }

  exportText(now: Date): string {
    return exportProgress(this.#progress, now)
  }

  /** Eksport som sikkerhetskopi: «sist eksportert» settes først, så filen har datoen selv. */
  backupText(now: Date): string {
    this.setSettings({ lastBackup: dayKey(now) }, now)
    return this.exportText(now)
  }

  /**
   * Kvitteringen før import (SPEC 5.6), eller hvorfor filen ikke kan leses. Med `mergeInto`
   * (navnet på brukeren enheten er koblet til) er det kvitteringen før `importMerge`.
   */
  previewImport(text: string, mergeInto: string | null = null): ImportOutcome {
    const checked = checkImport(text, this.#parseOptions())
    if (!checked.ok) return checked
    return {
      ok: true,
      message: mergeInto === null ? checked.summary : checked.mergeSummary(mergeInto),
    }
  }

  /**
   * Erstatter fremdriften med innholdet i en eksportfil. Det som lå i lagringen, kopieres
   * først til `PROGRESS_IMPORT_BACKUP_KEY`; går ikke det, endres ingenting.
   */
  // `now` brukes ikke lenger (milepælene stemples ikke fra Ø7), men kallene beholder formen.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  importText(text: string, now: Date): ImportOutcome {
    const checked = checkImport(text, this.#parseOptions())
    if (!checked.ok) return checked
    if (this.#storage) {
      const read = readRaw(this.#storage, PROGRESS_STORAGE_KEY)
      if (!read.ok) return { ok: false, message: IMPORT_REFUSED_BACKUP }
      if (read.raw !== null && !writeExact(this.#storage, PROGRESS_IMPORT_BACKUP_KEY, read.raw)) {
        return { ok: false, message: IMPORT_REFUSED_BACKUP }
      }
    }
    if (!unblockForImport(this.#storage, this.#blocked)) {
      return { ok: false, message: IMPORT_REFUSED_BACKUP }
    }
    this.#status = 'ok'
    this.#blocked = null
    this.#sameDay = {}
    this.#progress = checked.parsed.progress
    if (!this.#write()) return { ok: false, message: IMPORT_NOT_SAVED }
    const dropped =
      checked.parsed.dropped > 0
        ? ` ${checked.parsed.dropped} ugyldige innføringer ble hoppet over.`
        : ''
    return {
      ok: true,
      message: `Importerte resultater for ${taskCount(this.#progress)} oppgaver og kort.${dropped}`,
    }
  }

  /**
   * Import når enheten er koblet til en bruker: filen flettes inn (progressMerge.ts) i stedet
   * for å erstatte, så synkroniseringen etterpå fletter den inn hos brukeren også, og ingenting
   * som er øvd her eller på andre enheter, forsvinner. Kopien tas først, som ved vanlig import.
   */
  importMerge(text: string, now: Date): ImportOutcome {
    const checked = checkImport(text, this.#parseOptions())
    if (!checked.ok) return checked
    if (this.#blocked !== null) return { ok: false, message: IMPORT_REFUSED_BACKUP }
    if (this.#storage) {
      const read = readRaw(this.#storage, PROGRESS_STORAGE_KEY)
      if (!read.ok) return { ok: false, message: IMPORT_REFUSED_BACKUP }
      if (read.raw !== null && !writeExact(this.#storage, PROGRESS_IMPORT_BACKUP_KEY, read.raw)) {
        return { ok: false, message: IMPORT_REFUSED_BACKUP }
      }
    }
    this.mergeRemote(checked.parsed.progress, now)
    if (this.#storageFailed) return { ok: false, message: IMPORT_NOT_SAVED }
    const dropped =
      checked.parsed.dropped > 0
        ? ` ${checked.parsed.dropped} ugyldige innføringer ble hoppet over.`
        : ''
    return {
      ok: true,
      message: `Flettet inn resultater for ${taskCount(checked.parsed.progress)} oppgaver og kort.${dropped}`,
    }
  }

  /**
   * Synkronisering: fremdriften fra en annen enhet flettes inn (progressMerge.ts). Ingenting
   * registrert går tapt, og innstillingene står. Leser det lagrede på nytt først, som ellers.
   * `reference` er det pålitelige «nå» flettingen bruker (tjenerens tid når den er kjent).
   */
  mergeRemote(remote: Progress, now: Date, reference: Date = now): void {
    this.#commit(now, (progress, sameDay) => ({
      next: mergeProgress(progress, remote, reference),
      sameDay,
    }))
  }

  /**
   * Synkronisering: fremdriften erstattes med `remote` (innstillingene står). Brukes bare når
   * det som lå her, alt er tatt vare på (se `SYNC_BACKUP_KEY` i syncEngine.ts).
   */
  replaceWith(remote: Progress, now: Date): void {
    this.#commit(now, (progress) => ({
      next: { ...remote, settings: progress.settings },
      sameDay: {},
    }))
  }

  /**
   * Gjør én endring. Er lagringen endret av en annen fane siden sist, lastes den først, og
   * endringen gjøres oppå den. Er skriving sperret, gjelder endringen bare i minnet.
   */
  #commit(
    now: Date,
    change: (
      progress: Progress,
      sameDay: SameDayAttempts,
    ) => { next: Progress; sameDay: SameDayAttempts },
  ): void {
    if (this.#blocked === null && this.#storage) {
      const read = readRaw(this.#storage, PROGRESS_STORAGE_KEY)
      if (!read.ok) {
        this.#blocked = 'unreadable'
        this.#storageFailed = true
      } else if (read.raw !== this.#lastRaw) {
        this.load()
      }
    }
    const { next, sameDay } = change(this.#progress, this.#sameDay)
    this.#sameDay = sameDay
    this.#progress = next
    if (this.#blocked === null) this.#write()
  }

  #write(): boolean {
    const text = serializeProgress(this.#progress)
    let saved = false
    if (this.#storage) {
      try {
        this.#storage.setItem(PROGRESS_STORAGE_KEY, text)
        saved = true
      } catch {
        saved = false
      }
    }
    if (saved) this.#lastRaw = text
    this.#storageFailed = !saved
    return saved
  }
}
