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
import { milestonesOf, newlyReached } from './mastery'
import {
  type AnswerDetail,
  dayKey,
  emptyProgress,
  type ParseOptions,
  type ParseStatus,
  type Progress,
  PROGRESS_STORAGE_KEY,
  type Settings,
} from './progress'
import { ProgressSession, type ImportOutcome } from './progressSession'
import { type Blocked, browserStorage } from './progressStorage'
import type { Grade, SrsState } from './scheduler'
import { GRADE_SCORES } from './scheduler'

export type { ImportOutcome } from './progressSession'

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

/** Setter dato på milepæler som er nådd for første gang, ut fra det dagens side viser. */
function stamp(stored: Progress, view: Progress, now: Date): Progress {
  const catalog = loadCatalog()
  const areas = catalog.index.areas.map((area) => ({ id: area.id, name: area.name.nb }))
  const reached = newlyReached(milestonesOf(catalog.items, areas, view.results), stored.milestones)
  if (reached.length === 0) return stored
  const milestones = { ...stored.milestones }
  for (const id of reached) milestones[id] = dayKey(now)
  return { ...stored, milestones }
}

class QuizProgressStore {
  /** Det dagens Øv-side viser (siste forsøk samme dag står; se progressSession.ts). */
  current = $state<Progress>(emptyProgress())
  /** Hvordan det gikk å lese det som var lagret. */
  status = $state<ParseStatus>('empty')
  /** Sant når lagring feilet sist. Fremdriften gjelder da bare til siden lukkes. */
  storageFailed = $state(false)
  /** Satt når det lagrede ikke skal skrives over (se `Blocked`). */
  blocked = $state<Blocked | null>(null)

  #session = new ProgressSession(inBrowser ? browserStorage() : null, { parseOptions, stamp })

  constructor() {
    if (!inBrowser) return
    this.#session.load()
    this.#sync()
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

  get settings(): Settings {
    return this.current.settings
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

  /** Et kort er vurdert. */
  card(cardId: string, state: SrsState, grade: Grade, wasNew: boolean, now = new Date()): void {
    this.#session.card(cardId, state, GRADE_SCORES[grade], now, wasNew)
    this.#sync()
  }

  setSettings(patch: Partial<Settings>): void {
    this.#session.setSettings(patch, new Date())
    this.#sync()
  }

  /** Sletter all fremdrift og alle innstillinger. Kopiene i nettleseren står. */
  reset(): void {
    this.#session.reset()
    this.#sync()
  }

  exportText(now = new Date()): string {
    return this.#session.exportText(now)
  }

  /** Kvitteringen før import (SPEC 5.6), eller hvorfor filen ikke kan leses. */
  previewImport(text: string): ImportOutcome {
    return this.#session.previewImport(text)
  }

  /** Erstatter fremdriften med innholdet i en eksportfil. Det som lå der, kopieres først. */
  importText(text: string, now = new Date()): ImportOutcome {
    const outcome = this.#session.importText(text, now)
    this.#sync()
    return outcome
  }

  #refresh(): void {
    this.#session.refresh()
    this.#sync()
  }

  #sync(): void {
    this.current = this.#session.view
    this.status = this.#session.status
    this.blocked = this.#session.blocked
    this.storageFailed = this.#session.storageFailed
  }
}

export const quizProgress = new QuizProgressStore()
