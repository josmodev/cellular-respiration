// Norske etiketter for skjemaets faste ordlister, og tallformatering for banearket.
// Dette er grensesnitt-tekst, ikke biokjemi: hvilke reaksjoner som har hvilket merke
// står i content/.
import type { ReactionFlag, Regulation } from '../model/schema'
import type { HideableColumn } from './rows'

export const FLAG_LABELS: Record<ReactionFlag, string> = {
  'rate-limiting': 'hastighetsbegrensende',
  committed: 'forpliktende trinn (committed step)',
  'substrate-level-phosphorylation': 'substratnivåfosforylering',
  'oxidative-decarboxylation': 'oksidativ dekarboksylering',
  transport: 'transport',
  'proton-pumping': 'protonpumping',
  uncoupling: 'frakobling',
  anaplerotic: 'anaplerotisk',
  process: 'prosess, uten balansert ligning',
}

export const MECHANISM_LABELS: Record<Regulation['mechanism'], string> = {
  allosteric: 'allosterisk',
  covalent: 'kovalent modifisering',
  induction: 'induksjon',
  repression: 'represjon',
  'product-inhibition': 'produkthemming',
  'substrate-availability': 'substrattilgang',
  sequestration: 'sekvestrering',
  'respiratory-control': 'respirasjonskontroll',
  indirect: 'indirekte',
  drug: 'legemiddel',
}

export const COLUMN_LABELS: Record<HideableColumn, string> = {
  equation: 'Substrat og produkt',
  cofactors: 'Kofaktorer',
  enzyme: 'Enzym',
  regulation: 'Regulering',
}

const number = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 3 })

/** «2», «0,5». */
export function formatCount(n: number): string {
  return number.format(n)
}

/** «+2», «−2» med ekte minustegn. */
export function formatSigned(n: number): string {
  return `${n < 0 ? '−' : '+'}${number.format(Math.abs(n))}`
}

/** «−18,5 kJ/mol». */
export function formatDeltaG(n: number): string {
  return `${n < 0 ? '−' : n > 0 ? '+' : ''}${number.format(Math.abs(n))} kJ/mol`
}
