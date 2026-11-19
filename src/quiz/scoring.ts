// Poengregning for «Forklar kort» og de andre selvrettede oppgavene. Rene funksjoner.
//
// Studenten krysser av stikkordene svaret dekket. Andelen avkrysset ganges med
// vekttallet og rundes til nærmeste halve, slik en sensor ville gitt poeng.

export interface ExplainScore {
  /** Antall stikkord som er krysset av. */
  ticked: number
  /** Antall stikkord i alt. */
  total: number
  /** Andel avkrysset, 0–1. Dette er tallet som lagres. */
  fraction: number
  /** Vekttall oppnådd, rundet til nærmeste halve. */
  points: number
  /** Vekttall spørsmålet gir. */
  maxPoints: number
}

export function explainScore(ticked: number, total: number, maxPoints: number): ExplainScore {
  const safeTotal = Math.max(0, Math.floor(total))
  const safeTicked = Math.min(safeTotal, Math.max(0, Math.floor(ticked)))
  const fraction = safeTotal === 0 ? 0 : safeTicked / safeTotal
  return {
    ticked: safeTicked,
    total: safeTotal,
    fraction,
    points: Math.round(fraction * maxPoints * 2) / 2,
    maxPoints,
  }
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
