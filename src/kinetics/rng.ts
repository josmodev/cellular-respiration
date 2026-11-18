// Tilfeldige tall med frø (mulberry32). Samme frø gir alltid samme tallrekke, slik at en
// oppgave kan lages på nytt og testes.

export interface Rng {
  /** Tall i [0, 1). */
  next(): number
  /** Heltall fra og med `min` til og med `max`. */
  int(min: number, max: number): number
  /** Ett tilfeldig element. Listen kan ikke være tom. */
  pick<T>(items: readonly T[]): T
  /** Sant med sannsynlighet `p`. */
  chance(p: number): boolean
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1))
  return {
    next,
    int,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new Error('kan ikke velge fra en tom liste')
      return items[int(0, items.length - 1)]
    },
    chance: (p) => next() < p,
  }
}

/** Et nytt frø til «Ny oppgave». Ikke brukt i tester. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0
}
