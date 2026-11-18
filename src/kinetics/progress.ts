// Fremdrift i kinetikkøvelsen: antall forsøk og antall riktige per oppgavetype. Ren
// logikk for formatet som lagres. Tilstanden og koblingen mot nettleseren ligger i
// progress.svelte.ts.
//
// Formatet er versjonert. Lagret innhold med en annen versjon, eller som ikke lar seg
// tolke, forkastes, og fremdriften starter på null. Det er bedre enn å vise gale tall.
import { EXERCISE_TYPES, type ExerciseType } from './schema'

export const PROGRESS_STORAGE_KEY = 'metabolismekart:kinetikk'
export const PROGRESS_VERSION = 1

export interface TypeProgress {
  /** Oppgaver som er sjekket minst én gang. */
  attempts: number
  /** Oppgaver der alt var riktig ved første sjekk. */
  correct: number
}

export type Progress = Record<ExerciseType, TypeProgress>

export function emptyProgress(): Progress {
  const progress = {} as Progress
  for (const type of EXERCISE_TYPES) progress[type] = { attempts: 0, correct: 0 }
  return progress
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

/** Tolker lagret tekst. Alt som ikke er gyldig, gir tom fremdrift. */
export function parseProgress(stored: string | null): Progress {
  const progress = emptyProgress()
  if (!stored) return progress
  let data: unknown
  try {
    data = JSON.parse(stored)
  } catch {
    return progress
  }
  if (typeof data !== 'object' || data === null) return progress
  const { version, types } = data as { version?: unknown; types?: unknown }
  if (version !== PROGRESS_VERSION || typeof types !== 'object' || types === null) return progress
  for (const type of EXERCISE_TYPES) {
    const entry = (types as Record<string, unknown>)[type]
    if (typeof entry !== 'object' || entry === null) continue
    const attempts = count((entry as { attempts?: unknown }).attempts)
    const correct = count((entry as { correct?: unknown }).correct)
    // Flere riktige enn forsøk kan ikke stemme. Da er innføringen ødelagt.
    if (attempts === null || correct === null || correct > attempts) continue
    progress[type] = { attempts, correct }
  }
  return progress
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify({ version: PROGRESS_VERSION, types: progress })
}

/** Ny fremdrift etter én sjekket oppgave. Endrer ikke den gamle. */
export function recordAttempt(progress: Progress, type: ExerciseType, correct: boolean): Progress {
  const previous = progress[type]
  return {
    ...progress,
    [type]: {
      attempts: previous.attempts + 1,
      correct: previous.correct + (correct ? 1 : 0),
    },
  }
}

export function totalProgress(progress: Progress): TypeProgress {
  let attempts = 0
  let correct = 0
  for (const type of EXERCISE_TYPES) {
    attempts += progress[type].attempts
    correct += progress[type].correct
  }
  return { attempts, correct }
}
