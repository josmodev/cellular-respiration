// Øvingen på «Vev»: kjenn igjen typen på tegningen, og si hvilken type som finnes et sted. Alt
// lages av innholdet, så en ny type eller et nytt sted blir med av seg selv.
import { createRng, type Rng } from '../kinetics/rng'
import type { TissueEntry } from './schema'

export interface TissueTask {
  kind: 'figure' | 'place'
  /** Fasiten. */
  entry: TissueEntry
  /** Stedet det spørres om (bare `place`). */
  place: string | null
  /** Fire typer i tilfeldig rekkefølge. Fasiten er alltid med. */
  options: TissueEntry[]
}

const OPTIONS = 4

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** En runde: halvparten tegninger og halvparten steder, blandet. Samme frø gir samme runde. */
export function makeRound(entries: readonly TissueEntry[], seed: number, size = 10): TissueTask[] {
  const rng = createRng(seed)
  const types = entries.filter((entry) => entry.group === 'type')
  const task = (kind: TissueTask['kind'], entry: TissueEntry, place: string | null): TissueTask => {
    const others = shuffle(
      types.filter((type) => type !== entry),
      rng,
    ).slice(0, OPTIONS - 1)
    return { kind, entry, place, options: shuffle([entry, ...others], rng) }
  }
  const figures = shuffle(types, rng).slice(0, Math.ceil(size / 2))
  const places = shuffle(
    types.flatMap((entry) => entry.found.filter((f) => f.ask).map((f) => ({ entry, f }))),
    rng,
  ).slice(0, size - figures.length)
  return shuffle(
    [
      ...figures.map((entry) => task('figure', entry, null)),
      ...places.map(({ entry, f }) => task('place', entry, f.place)),
    ],
    rng,
  )
}
