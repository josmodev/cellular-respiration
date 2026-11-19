// Hva en repetisjonsoppgave er (SPEC 5.2): hvilke nøkler som får repetisjonstilstand, og
// hvilken vurdering i planleggeren et resultat gir. Grensene er designvalg og bygger på
// tersklene i stair.ts, så «klart» betyr det samme i trappen og i planleggeren.
//
//   Familie   Nøkkel                    good                     hard                     again
//   card      card:<type>:<id>          husket (1)               usikker (0,5)            husket ikke
//   map-name  map:name:<type>:<id>      riktig første forsøk     riktig, bare forkortelse feil første forsøk
//   regitem   regitem:<regulator>:<tema> alle rader + «Hadde den» alle rader, ellers     en rad feil
//   hub, q    hub:<…>, q:<id>           100 %                    80–99 %                  under 80 %
//
// I FSRS er `hard` en bestått vurdering som forlenger intervallet. Derfor er alt under
// kravet `again`.
import type { Grade } from './scheduler'
import { atLeast, CLEARED_SCORE, type TaskFamily } from './stair'

/** Oppgavefamiliene som har repetisjonstilstand (`cards` i lagringen). `map:find` har det ikke. */
export type ReviewFamily = Exclude<TaskFamily, 'map-find'>

const PREFIXES: readonly [string, ReviewFamily][] = [
  ['card:', 'card'],
  ['map:name:', 'map-name'],
  ['regitem:', 'regitem'],
  ['q:', 'question'],
  ['hub:', 'hub'],
]

/** Familien til en resultatnøkkel, eller null når nøkkelen ikke er en repetisjonsoppgave. */
export function reviewFamilyOf(key: string): ReviewFamily | null {
  for (const [prefix, family] of PREFIXES) if (key.startsWith(prefix)) return family
  return null
}

/** Det et resultat ikke sier alene. */
export interface GradeDetail {
  /** `map:name`: riktig, men bare med forkortelse (fullt navn ikke skrevet). */
  abbreviated?: boolean
  /** `regitem`: begrunnelsen var med («Hadde den»). */
  justified?: boolean
}

/** Vurderingen i planleggeren for et resultat `score` (0–1) i en familie. */
export function gradeOf(family: ReviewFamily, score: number, detail: GradeDetail = {}): Grade {
  const full = atLeast(score, 1)
  switch (family) {
    case 'card':
      return full ? 'good' : atLeast(score, CLEARED_SCORE.card) ? 'hard' : 'again'
    case 'map-name':
      return full ? (detail.abbreviated ? 'hard' : 'good') : 'again'
    case 'regitem':
      return full ? (detail.justified ? 'good' : 'hard') : 'again'
    case 'question':
    case 'hub':
      return full ? 'good' : atLeast(score, CLEARED_SCORE[family]) ? 'hard' : 'again'
  }
}
