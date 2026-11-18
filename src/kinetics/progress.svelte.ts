// Fremdriften i kinetikkøvelsen som tilstand (Svelte 5 runes), lagret i nettleseren.
// Lagring kan være slått av eller full. Da gjelder fremdriften bare til siden lukkes.
import {
  emptyProgress,
  parseProgress,
  type Progress,
  PROGRESS_STORAGE_KEY,
  recordCheck,
  recordReveal,
  serializeProgress,
} from './progress'
import type { ExerciseType } from './schema'

const inBrowser = typeof window !== 'undefined'

function read(): Progress {
  try {
    return parseProgress(window.localStorage.getItem(PROGRESS_STORAGE_KEY))
  } catch {
    return emptyProgress()
  }
}

function write(progress: Progress): void {
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(progress))
  } catch {
    // Lagring er slått av eller full. Fremdriften gjelder da bare til siden lukkes.
  }
}

class ProgressStore {
  current = $state<Progress>(inBrowser ? read() : emptyProgress())

  constructor() {
    if (!inBrowser) return
    // Fremdriften kan endres i en annen fane.
    window.addEventListener('storage', (event) => {
      if (event.key !== PROGRESS_STORAGE_KEY && event.key !== null) return
      this.current = read()
    })
  }

  /** En sjekk der alle delene var besvart. Hver oppgave (type og frø) telles én gang. */
  check(type: ExerciseType, seed: number, allCorrect: boolean): void {
    this.#set(recordCheck(this.current, type, seed, allCorrect))
  }

  /** Løsningen er vist: oppgaven kan ikke lenger telle som riktig. */
  reveal(type: ExerciseType, seed: number): void {
    this.#set(recordReveal(this.current, type, seed))
  }

  #set(next: Progress): void {
    if (next === this.current) return
    this.current = next
    write(next)
  }

  reset(): void {
    this.current = emptyProgress()
    try {
      window.localStorage.removeItem(PROGRESS_STORAGE_KEY)
    } catch {
      // Lagring er slått av. Da er det ingenting å fjerne.
    }
  }
}

export const progress = new ProgressStore()
