// Poengregning for «Forklar kort» og de andre selvrettede oppgavene. Rene funksjoner.
//
// Studenten krysser av stikkordene svaret dekket. Andelen avkrysset ganges med
// vekttallet og rundes til nærmeste halve, slik en sensor ville gitt poeng.
//
// To ting gjør at «andelen» ikke alltid er avkrysset ÷ alle stikkordene:
//
//  - `need`: oppgaven ber om et antall («beskriv to reaksjoner»), og listen har flere
//    gyldige svar. Da gir `need` avkryssede full uttelling.
//  - `bonus`: stikkord oppgaven ikke spør etter. De vises, men teller ikke.

export interface ExplainScore {
  /** Antall tellende stikkord som er krysset av. */
  ticked: number
  /** Antall tellende stikkord i alt (uten tillegg). */
  total: number
  /** Så mange avkryssede gir full uttelling. Lik `total` når oppgaven ikke ber om et antall. */
  needed: number
  /** Andel av det som trengs, 0–1. Dette er tallet som lagres. */
  fraction: number
  /** Vekttall oppnådd, rundet til nærmeste halve. */
  points: number
  /** Vekttall spørsmålet gir. */
  maxPoints: number
}

export function explainScore(
  ticked: number,
  total: number,
  maxPoints: number,
  need?: number,
): ExplainScore {
  const safeTotal = Math.max(0, Math.floor(total))
  const safeTicked = Math.min(safeTotal, Math.max(0, Math.floor(ticked)))
  const needed = need === undefined ? safeTotal : Math.min(safeTotal, Math.max(1, Math.floor(need)))
  const fraction = needed === 0 ? 0 : Math.min(1, safeTicked / needed)
  return {
    ticked: safeTicked,
    total: safeTotal,
    needed,
    fraction,
    points: Math.round(fraction * maxPoints * 2) / 2,
    maxPoints,
  }
}

/** Det poengregningen trenger å vite om et spørsmål. */
export interface Scorable {
  points: number
  need?: number | undefined
  keywords: readonly { bonus: boolean }[]
}

/**
 * Poengene for et «forklar kort»-spørsmål. `ticked` er plassene (indeksene) til
 * stikkordene som er krysset av. Tillegg (`bonus`) teller ikke, verken som avkrysset
 * eller i nevneren.
 */
export function questionScore(question: Scorable, ticked: Iterable<number>): ExplainScore {
  const counting = new Set<number>()
  question.keywords.forEach((keyword, index) => {
    if (!keyword.bonus) counting.add(index)
  })
  let hits = 0
  for (const index of new Set(ticked)) if (counting.has(index)) hits += 1
  return explainScore(hits, counting.size, question.points, question.need)
}

const nb = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 1 })

/** «2,5» */
export function formatPoints(value: number): string {
  return nb.format(value)
}

/** «67 %» */
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)} %`
}
