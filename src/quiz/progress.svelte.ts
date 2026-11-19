// Fremdriften i «Øv» som tilstand (Svelte 5 runes), lagret i nettleseren under én
// nøkkel. All logikk ligger i progress.ts. Her er bare koblingen mot localStorage, og den
// er forsiktig:
//
//  - Lagring kan være slått av eller full. Da gjelder fremdriften til siden lukkes.
//  - Lagret tekst som ikke kan leses, kopieres til en egen nøkkel før noe skrives over den.
//  - Er fremdriften lagret av en nyere versjon av siden, skrives det ikke i det hele tatt.
import { loadCatalog } from './catalog'
import { milestonesOf, newlyReached } from './mastery'
import {
  dayKey,
  emptyProgress,
  exportProgress,
  type ParseStatus,
  parseProgress,
  type Progress,
  PROGRESS_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  recordAnswers,
  recordCard,
  serializeProgress,
  type Settings,
  withSettings,
} from './progress'
import type { Grade, SrsState } from './scheduler'
import { GRADE_SCORES } from './scheduler'

const inBrowser = typeof window !== 'undefined'

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(PROGRESS_STORAGE_KEY)
  } catch {
    return null
  }
}

export interface ImportOutcome {
  ok: boolean
  message: string
}

class QuizProgressStore {
  current = $state<Progress>(emptyProgress())
  /** Hvordan det gikk å lese det som var lagret. */
  status = $state<ParseStatus>('empty')
  /** Sant når lagring feilet sist. Fremdriften gjelder da bare til siden lukkes. */
  storageFailed = $state(false)

  constructor() {
    if (!inBrowser) return
    this.#load()
    // Fremdriften kan endres i en annen fane.
    window.addEventListener('storage', (event) => {
      if (event.key !== PROGRESS_STORAGE_KEY && event.key !== null) return
      this.#load()
    })
  }

  /** Sant når det som er lagret, kommer fra en nyere versjon av siden og ikke skal røres. */
  get readOnly(): boolean {
    return this.status === 'newer'
  }

  get settings(): Settings {
    return this.current.settings
  }

  /** Én besvarelse: oppgavenøkkel → andel riktig. */
  answer(scores: Readonly<Record<string, number>>, now = new Date()): void {
    this.#set(recordAnswers(this.current, scores, now), now)
  }

  /** Et kort er vurdert. */
  card(cardId: string, state: SrsState, grade: Grade, wasNew: boolean, now = new Date()): void {
    this.#set(recordCard(this.current, cardId, state, GRADE_SCORES[grade], now, wasNew), now)
  }

  setSettings(patch: Partial<Settings>): void {
    this.#set(withSettings(this.current, patch))
  }

  /** Sletter all fremdrift og alle innstillinger. */
  reset(): void {
    this.current = emptyProgress()
    this.status = 'empty'
    try {
      window.localStorage.removeItem(PROGRESS_STORAGE_KEY)
      this.storageFailed = false
    } catch {
      this.storageFailed = true
    }
  }

  exportText(now = new Date()): string {
    return exportProgress(this.current, now)
  }

  /** Erstatter fremdriften med innholdet i en eksportfil. */
  importText(text: string): ImportOutcome {
    const parsed = parseProgress(text)
    if (parsed.status === 'empty' || parsed.status === 'invalid') {
      return { ok: false, message: 'Filen kunne ikke leses som fremdrift fra Øv.' }
    }
    if (parsed.status === 'newer') {
      return {
        ok: false,
        message: 'Filen er laget av en nyere versjon av siden og kan ikke leses her.',
      }
    }
    this.status = 'ok'
    this.#set(parsed.progress)
    const count = Object.keys(parsed.progress.results).length
    const dropped =
      parsed.dropped > 0 ? ` ${parsed.dropped} ugyldige innføringer ble hoppet over.` : ''
    return { ok: true, message: `Importerte resultater for ${count} oppgaver og kort.${dropped}` }
  }

  #load(): void {
    const raw = readRaw()
    const parsed = parseProgress(raw)
    this.current = parsed.progress
    this.status = parsed.status
    // Ulesbar tekst tas vare på, slik at den ikke går tapt når ny fremdrift lagres.
    if (parsed.status === 'invalid' && raw !== null) {
      try {
        window.localStorage.setItem(PROGRESS_BACKUP_KEY, raw)
      } catch {
        // Lagring er full eller slått av. Da finnes det ikke noe sted å legge kopien.
      }
    }
  }

  #set(next: Progress, now = new Date()): void {
    this.current = this.#stamp(next, now)
    if (!inBrowser || this.readOnly) return
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(this.current))
      this.storageFailed = false
    } catch {
      this.storageFailed = true
    }
  }

  /** Setter dato på milepæler som er nådd for første gang. */
  #stamp(progress: Progress, now: Date): Progress {
    const catalog = loadCatalog()
    const areas = catalog.index.areas.map((area) => ({ id: area.id, name: area.name.nb }))
    const reached = newlyReached(
      milestonesOf(catalog.items, areas, progress.results),
      progress.milestones,
    )
    if (reached.length === 0) return progress
    const milestones = { ...progress.milestones }
    for (const id of reached) milestones[id] = dayKey(now)
    return { ...progress, milestones }
  }
}

export const quizProgress = new QuizProgressStore()
