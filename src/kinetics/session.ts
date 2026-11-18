// Hvilken oppgave som står på skjermen i «Øvelser», som adresse og som valg av neste
// oppgave. Rene funksjoner. Tilstanden ligger i session.svelte.ts.
//
// Adressen bærer type og frø: #/kinetikk?type=gibbs&seed=5 gir alltid samme oppgave. Den
// oppdateres hver gang oppgaven byttes, slik at siden kan lastes på nytt og lenken deles.
import type { ExerciseType } from './schema'

export interface PracticeAddress {
  type: ExerciseType | null
  seed: number | null
}

/** Type og frø fra adressen. Ukjent type og ugyldig frø gir null. */
export function parsePracticeAddress(
  hash: string,
  available: readonly ExerciseType[],
): PracticeAddress {
  const params = new URLSearchParams(hash.split('?')[1] ?? '')
  const wanted = params.get('type')
  const type = available.find((candidate) => candidate === wanted) ?? null
  const seedText = params.get('seed')
  const seed = seedText !== null && /^\d{1,10}$/.test(seedText) ? Number(seedText) : null
  return { type, seed }
}

export function formatPracticeAddress(type: ExerciseType, seed: number): string {
  return `#/kinetikk?type=${type}&seed=${seed}`
}

/**
 * Skal oppgaven i adressen erstatte den som står på skjermen? Ja når adressen velger en
 * annen type eller et annet frø. En adresse uten valg (#/kinetikk) beholder oppgaven.
 */
export function addressWins(
  address: PracticeAddress,
  current: { type: ExerciseType; seed: number } | null,
): boolean {
  if (current === null) return true
  if (address.type !== null && address.type !== current.type) return true
  return address.seed !== null && address.seed !== current.seed
}

/**
 * Et frø til neste oppgave. Trekker på nytt til oppgaven er en annen variant enn den
 * forrige (en annen hemmertype, et annet svar på «spontan?»), slik at to oppgaver på rad
 * ikke har samme svar. Gir seg etter `tries` forsøk, for typer med bare én variant.
 */
export function freshSeed(
  variantOf: (seed: number) => string,
  previous: string | null,
  draw: () => number,
  tries = 12,
): number {
  let seed = draw()
  if (previous === null) return seed
  for (let attempt = 1; attempt < tries && variantOf(seed) === previous; attempt++) seed = draw()
  return seed
}
