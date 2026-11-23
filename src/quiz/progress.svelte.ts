// Fremdriften i «Øv» som tilstand (Svelte 5 runes), lagret i nettleseren under én
// nøkkel. Logikken ligger i progress.ts, lagringen i progressStorage.ts og fanen i
// progressSession.ts. Her er bare speilingen til grensesnittet og hendelsene fra nettleseren.
//
//  - Lagring kan være slått av eller full. Da gjelder fremdriften til siden lukkes.
//  - Lagret tekst som ikke kan leses, kopieres til en egen nøkkel før noe skrives over den.
//  - Er fremdriften lagret av en nyere versjon av siden, skrives det ikke i det hele tatt.
//  - Versjon 1 føres over til versjon 2 med en urørt kopi først.
//  - Før hver skriving leses det lagrede på nytt, så to faner ikke skriver over hverandre.
import { loadCatalog } from './catalog'
import {
  type AnswerDetail,
  emptyProgress,
  type ParseOptions,
  type ParseStatus,
  type Progress,
  PROGRESS_STORAGE_KEY,
  type Settings,
} from './progress'
import { ProgressSession, type ImportOutcome, type ResetOutcome } from './progressSession'
import { type Blocked, browserStorage, type KeyValueStorage } from './progressStorage'
import type { GradeDetail, ReviewFamily } from './review'
import type { Grade, SrsState } from './scheduler'
import type { Round, StepNo } from './stair'
import { GRADE_SCORES } from './scheduler'

export type { ImportOutcome, ResetOutcome } from './progressSession'

const inBrowser = typeof window !== 'undefined'

/**
 * Koblingen oppgave → rader for overgangen fra versjon 1 (SPEC 5.5 punkt 5), fra innholdet.
 * Kan ikke innholdet leses, føres versjon 1 ikke over nå, men ved neste lesing.
 */
function parseOptions(): ParseOptions {
  try {
    const items = loadCatalog().regulation
    return { regulationItems: new Map(items.map((item) => [item.id, item.rows.map((r) => r.key)])) }
  } catch {
    return { regulationItems: null }
  }
}

// Milepælene stemples ikke lenger (SPEC 1.1, etappe Ø7). Datoene
// som alt er lagret i `milestones`, røres ikke og blir med i eksporten.

/**
 * Hvor en endring kom fra:
 *   local     gjort i denne fanen (svar, innstillinger, import, nullstilling)
 *   external  en annen fane har skrevet (lest på nytt fra lagringen)
 *   sync      flettet inn fra tjeneren
 * Synkroniseringen sender bare for `local`, så to faner ikke sender den samme endringen.
 */
export type ChangeOrigin = 'local' | 'external' | 'sync'

export interface StoreOptions {
  /** Lytt etter endringer fra andre faner (bare i nettleseren). */
  listen?: boolean
}

class QuizProgressStore {
  /** Det dagens Øv-side viser (siste forsøk samme dag står; se progressSession.ts). */
  current = $state<Progress>(emptyProgress())
  /**
   * Det som er lagret: dagsforsøket (det første den dagen) står, ikke siste forsøk. Trappen
   * i kartet regner på dette (SPEC 2.6: bare dagsforsøk teller).
   */
  saved = $state.raw<Progress>(emptyProgress())
  /**
   * Innstillingene. Egen tilstand som bare byttes når innholdet endres: fanene bygger køen
   * på nytt når `settings` får ny identitet, og et svar skal ikke gjøre det.
   */
  settings = $state<Settings>(emptyProgress().settings)
  /** Hvordan det gikk å lese det som var lagret. */
  status = $state<ParseStatus>('empty')
  /** Sant når lagring feilet sist. Fremdriften gjelder da bare til siden lukkes. */
  storageFailed = $state(false)
  /** Satt når det lagrede ikke skal skrives over (se `Blocked`). */
  blocked = $state<Blocked | null>(null)

  #session: ProgressSession
  #listeners = new Set<(origin: ChangeOrigin) => void>()

  constructor(
    storage: KeyValueStorage | null = inBrowser ? browserStorage() : null,
    { listen = inBrowser }: StoreOptions = {},
  ) {
    this.#session = new ProgressSession(storage, { parseOptions })
    if (!storage && !inBrowser) return
    this.#session.load()
    this.#sync()
    if (!listen) return
    // Fremdriften kan endres i en annen fane. En fane som har sovet, kan ha gått glipp av
    // hendelsen; derfor leses det også på nytt når fanen blir synlig, og før hver skriving.
    try {
      window.addEventListener('storage', (event) => {
        if (event.key !== PROGRESS_STORAGE_KEY && event.key !== null) return
        this.#refresh()
      })
      window.addEventListener('pageshow', () => this.#refresh())
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.#refresh()
      })
    } catch {
      // Uten hendelsene gjelder det denne fanen har, og skrivingen leser likevel på nytt.
    }
  }

  /** Sant når det som er lagret, ikke skal røres (se `blocked`). */
  get readOnly(): boolean {
    return this.blocked !== null
  }

  /** Én besvarelse: oppgavenøkkel → andel riktig. */
  answer(
    scores: Readonly<Record<string, number>>,
    now = new Date(),
    details: Readonly<Record<string, AnswerDetail>> = {},
  ): void {
    this.#session.answer(scores, now, details)
    this.#sync()
  }

  /**
   * Et kort er vurdert. `regrade` gir ny tilstand ut fra den lagrede (som kan være endret i
   * en annen fane). Gir den nye tilstanden.
   */
  card(
    cardId: string,
    regrade: (previous: SrsState | undefined) => SrsState,
    grade: Grade,
    now = new Date(),
  ): SrsState {
    const state = this.#session.card(cardId, regrade, GRADE_SCORES[grade], now)
    this.#sync()
    return state
  }

  /** Øving med støtte (trinn 2 runde A og B): bare dagstelleren øker. Ingen resultater. */
  practice(keys: readonly string[], now = new Date()): void {
    this.#session.practice(keys, now)
    this.#sync()
  }

  /** Høyeste runde nådd i trinn 2 eller 3 (`stairs[tema].round`). */
  reachRound(areaId: string, step: 2 | 3, round: Round, now = new Date()): void {
    this.#session.reachRound(areaId, step, round, now)
    this.#sync()
  }

  /** «Se veien først» er gjort (`seen`), eller forhåndstesten tatt (`pretest`). */
  markDay(areaId: string, field: 'seen' | 'pretest', now = new Date()): void {
    this.#session.markDay(areaId, field, now)
    this.#sync()
  }

  /**
   * Stikkordene til et spørsmål er vist utenom et forsøk (forhåndstesten, det løste
   * eksempelet i trinn 4): `results[nøkkel].shown`. Ingen poeng, ingen forfallsdato.
   */
  markShown(key: string, now = new Date()): void {
    this.#session.markShown(key, now)
    this.#sync()
  }

  /**
   * «Kunne det / Kunne det ikke» på et reisesteg (`journey:<reise>:<steg>`). Uten repetisjon
   * og uten å telle i trappen (SPEC 3.3).
   */
  recordJourney(key: string, ok: boolean, now = new Date()): void {
    this.#session.recordJourney(key, ok, now)
    this.#sync()
  }

  /** Det løste eksempelet i trinn 3 eller 4 er vist (`stairs[tema].example`). */
  markExample(areaId: string, step: 3 | 4, now = new Date()): void {
    this.#session.markExample(areaId, step, now)
    this.#sync()
  }

  /**
   * Et eksamenssett er vurdert: resultatet lagres per sett, de seks siste (SPEC 4.3). Settet
   * fører ikke `days.min`: spørsmålene er alt lagret som vanlige forsøk.
   */
  recordSet(
    setId: string,
    result: { points: number; max: number; minutes?: number },
    now = new Date(),
  ): void {
    this.#session.recordSet(setId, result, now)
    this.#sync()
  }

  /** Anslåtte minutter brukt på dagens repetisjon (`days[dag].min`, SPEC 5.4). */
  addMinutes(minutes: number, now = new Date()): void {
    this.#session.addMinutes(minutes, now)
    this.#sync()
  }

  /** Et trinn er bestått. Bare første dag lagres. */
  passStep(areaId: string, step: StepNo, now = new Date()): void {
    this.#session.passStep(areaId, step, now)
    this.#sync()
  }

  /**
   * Vurderingen av en oppgave som alt er lagret i dag, gjøres om (trinn 3 runde B: «Hadde
   * den» etter at svaret ble lagret ved «Svar»). `before` er tilstanden før svaret.
   */
  regrade(
    key: string,
    before: SrsState | undefined,
    family: ReviewFamily,
    score: number,
    detail: GradeDetail,
    at: Date,
  ): void {
    this.#session.regrade(key, before, family, score, detail, at)
    this.#sync()
  }

  /** Hent frem oppgaver lavere i trappen (SPEC 2.7). Gir nøklene som ble hentet frem. */
  pullForward(keys: readonly string[], now = new Date()): string[] {
    const pulled = this.#session.pullForward(keys, now)
    this.#sync()
    return pulled
  }

  setSettings(patch: Partial<Settings>): void {
    this.#session.setSettings(patch, new Date())
    this.#sync()
  }

  /** Sletter all fremdrift og alle innstillinger. Kopiene i nettleseren står. */
  reset(): ResetOutcome {
    const outcome = this.#session.reset()
    this.#sync()
    return outcome
  }

  exportText(now = new Date()): string {
    return this.#session.exportText(now)
  }

  /** Eksport som sikkerhetskopi: «sist eksportert» settes før filen lages. */
  backupText(now = new Date()): string {
    const text = this.#session.backupText(now)
    this.#sync()
    return text
  }

  /**
   * Kvitteringen før import (SPEC 5.6), eller hvorfor filen ikke kan leses. `mergeInto` er
   * navnet på brukeren enheten er koblet til (da flettes filen inn, se `importMerge`).
   */
  previewImport(text: string, mergeInto: string | null = null): ImportOutcome {
    return this.#session.previewImport(text, mergeInto)
  }

  /** Erstatter fremdriften med innholdet i en eksportfil. Det som lå der, kopieres først. */
  importText(text: string, now = new Date()): ImportOutcome {
    const outcome = this.#session.importText(text, now)
    this.#sync()
    return outcome
  }

  /** Import når enheten er koblet til en bruker: filen flettes inn i stedet for å erstatte. */
  importMerge(text: string, now = new Date()): ImportOutcome {
    const outcome = this.#session.importMerge(text, now)
    this.#sync()
    return outcome
  }

  /** Synkronisering: fremdriften fra en annen enhet flettes inn (se progressMerge.ts). */
  mergeRemote(remote: Progress, reference?: Date, now = new Date()): void {
    this.#session.mergeRemote(remote, now, reference ?? now)
    this.#sync('sync')
  }

  /** Synkronisering: fremdriften erstattes (innstillingene står). Kopien er tatt først. */
  replaceWith(remote: Progress, now = new Date()): void {
    this.#session.replaceWith(remote, now)
    this.#sync('sync')
  }

  /** Leser det lagrede på nytt hvis en annen fane har skrevet (før synkroniseringen leser). */
  reread(): void {
    this.#refresh()
  }

  /**
   * Kalles etter hver endring av fremdriften, med hvor den kom fra (`ChangeOrigin`). Gir en
   * funksjon som slutter å lytte.
   */
  onChange(listener: (origin: ChangeOrigin) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #refresh(): void {
    const before = this.#session.progress
    this.#session.refresh()
    if (this.#session.progress !== before) this.#sync('external')
  }

  #sync(origin: ChangeOrigin = 'local'): void {
    const view = this.#session.view
    this.current = view
    this.saved = this.#session.progress
    if (JSON.stringify(view.settings) !== JSON.stringify(this.settings)) {
      this.settings = view.settings
    }
    this.status = this.#session.status
    this.blocked = this.#session.blocked
    this.storageFailed = this.#session.storageFailed
    for (const listener of this.#listeners) {
      try {
        listener(origin)
      } catch {
        // En lytter som feiler, skal ikke stanse øvingen.
      }
    }
  }
}

/** Typen til `quizProgress`. */
export type QuizProgress = QuizProgressStore

/** En egen tilstand over en gitt lagring, til tester. Appen bruker `quizProgress`. */
export function createQuizProgressStore(
  storage: KeyValueStorage | null,
  options: StoreOptions = {},
): QuizProgress {
  return new QuizProgressStore(storage, options)
}

export const quizProgress = new QuizProgressStore()
