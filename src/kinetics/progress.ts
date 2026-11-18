// Fremdrift i kinetikkøvelsen. Ren logikk for det som lagres. Tilstanden og koblingen
// mot nettleseren ligger i progress.svelte.ts.
//
// Per oppgavetype telles tre ting:
//
//   attempts  oppgaver som er sjekket minst én gang med alle delene besvart
//   correct   oppgaver der alt var riktig ved første sjekk
//   solved    oppgaver som ble riktige ved en senere sjekk, uten at løsningen var vist
//
// Hver oppgave (type og frø) telles én gang, også om siden lastes på nytt. Derfor lagres
// utfallet for de siste oppgavene i `seen`. En sjekk der noe mangler, telles aldri.
//
// Formatet er versjonert. Versjon 1 (bare attempts og correct) leses inn. Alt annet som
// ikke lar seg tolke, forkastes, og fremdriften starter på null. Det er bedre enn å vise
// gale tall.
import { EXERCISE_TYPES, type ExerciseType } from './schema'

export const PROGRESS_STORAGE_KEY = 'metabolismekart:kinetikk'
export const PROGRESS_VERSION = 2
/** Hvor mange oppgaver utfallet huskes for. De eldste glemmes først. */
export const MAX_SEEN = 500

export interface TypeProgress {
  /** Oppgaver som er sjekket minst én gang med alle delene besvart. */
  attempts: number
  /** Oppgaver der alt var riktig ved første sjekk. */
  correct: number
  /** Oppgaver som ble riktige etter retting, uten at løsningen var vist. */
  solved: number
}

/**
 * Hvor en oppgave står:
 *   open      sjekket, men ikke alt riktig ennå
 *   first     alt riktig ved første sjekk
 *   later     alt riktig etter retting
 *   revealed  løsningen er vist. Oppgaven kan ikke lenger telle som riktig.
 */
export type Outcome = 'open' | 'first' | 'later' | 'revealed'
const OUTCOMES: readonly string[] = ['open', 'first', 'later', 'revealed']

export interface Progress {
  counts: Record<ExerciseType, TypeProgress>
  /** Utfallet for de siste oppgavene, med «type:frø» som nøkkel, eldste først. */
  seen: Record<string, Outcome>
}

export function emptyProgress(): Progress {
  const counts = {} as Record<ExerciseType, TypeProgress>
  for (const type of EXERCISE_TYPES) counts[type] = { attempts: 0, correct: 0, solved: 0 }
  return { counts, seen: {} }
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function seenKey(type: ExerciseType, seed: number): string {
  return `${type}:${seed}`
}

const SEEN_KEY = /^([a-z-]+):\d{1,10}$/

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
  const { version, types, seen } = data as { version?: unknown; types?: unknown; seen?: unknown }
  if ((version !== 1 && version !== PROGRESS_VERSION) || typeof types !== 'object' || !types) {
    return progress
  }
  for (const type of EXERCISE_TYPES) {
    const entry = (types as Record<string, unknown>)[type]
    if (typeof entry !== 'object' || entry === null) continue
    const fields = entry as { attempts?: unknown; correct?: unknown; solved?: unknown }
    const attempts = count(fields.attempts)
    const correct = count(fields.correct)
    // Versjon 1 hadde ikke «løst etter retting».
    const solved = fields.solved === undefined ? 0 : count(fields.solved)
    // Flere riktige enn forsøk kan ikke stemme. Da er innføringen ødelagt.
    if (attempts === null || correct === null || solved === null) continue
    if (correct + solved > attempts) continue
    progress.counts[type] = { attempts, correct, solved }
  }
  if (typeof seen === 'object' && seen !== null && !Array.isArray(seen)) {
    const types: readonly string[] = EXERCISE_TYPES
    const entries = Object.entries(seen as Record<string, unknown>).filter(([key, outcome]) => {
      const match = SEEN_KEY.exec(key)
      return match !== null && types.includes(match[1]) && OUTCOMES.includes(outcome as string)
    })
    progress.seen = Object.fromEntries(entries.slice(-MAX_SEEN)) as Record<string, Outcome>
  }
  return progress
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify({ version: PROGRESS_VERSION, types: progress.counts, seen: progress.seen })
}

/** Utfallet for én oppgave, eller undefined når den ikke er sjekket og løsningen ikke er vist. */
export function outcomeOf(
  progress: Progress,
  type: ExerciseType,
  seed: number,
): Outcome | undefined {
  return progress.seen[seenKey(type, seed)]
}

function withOutcome(progress: Progress, key: string, outcome: Outcome): Record<string, Outcome> {
  // Nøkkelen flyttes bakerst, så de eldste oppgavene er de som glemmes.
  const seen = Object.fromEntries(Object.entries(progress.seen).filter(([k]) => k !== key))
  seen[key] = outcome
  const keys = Object.keys(seen)
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_SEEN))) delete seen[old]
  return seen
}

/**
 * Ny fremdrift etter en sjekk der alle delene var besvart. Endrer ikke den gamle.
 *
 * Første sjekk av en oppgave teller som ett forsøk, og som riktig på første forsøk hvis
 * alt stemte. Blir alt riktig ved en senere sjekk, teller oppgaven som løst etter
 * retting. Etter det, og etter at løsningen er vist, endrer ingenting seg.
 */
export function recordCheck(
  progress: Progress,
  type: ExerciseType,
  seed: number,
  allCorrect: boolean,
): Progress {
  const key = seenKey(type, seed)
  const previous = progress.seen[key]
  const counts = progress.counts[type]
  if (previous === undefined) {
    return {
      counts: {
        ...progress.counts,
        [type]: {
          ...counts,
          attempts: counts.attempts + 1,
          correct: counts.correct + (allCorrect ? 1 : 0),
        },
      },
      seen: withOutcome(progress, key, allCorrect ? 'first' : 'open'),
    }
  }
  if (previous === 'open' && allCorrect) {
    return {
      counts: { ...progress.counts, [type]: { ...counts, solved: counts.solved + 1 } },
      seen: withOutcome(progress, key, 'later'),
    }
  }
  return progress
}

/**
 * Ny fremdrift etter at løsningen er vist. En oppgave som ikke var løst, kan ikke lenger
 * telle som riktig. Å se løsningen først gir ingen telling.
 */
export function recordReveal(progress: Progress, type: ExerciseType, seed: number): Progress {
  const key = seenKey(type, seed)
  const previous = progress.seen[key]
  if (previous !== undefined && previous !== 'open') return progress
  return { counts: progress.counts, seen: withOutcome(progress, key, 'revealed') }
}

export function totalProgress(progress: Progress): TypeProgress {
  const total: TypeProgress = { attempts: 0, correct: 0, solved: 0 }
  for (const type of EXERCISE_TYPES) {
    total.attempts += progress.counts[type].attempts
    total.correct += progress.counts[type].correct
    total.solved += progress.counts[type].solved
  }
  return total
}

/** Fremdriften for én type som tekst til listen over oppgavetyper. */
export function progressLines(entry: TypeProgress): string[] {
  if (entry.attempts === 0) return ['ikke prøvd']
  const lines = [`${entry.correct} av ${entry.attempts} riktige på første forsøk`]
  if (entry.solved > 0) lines.push(`${entry.solved} løst etter retting`)
  return lines
}
