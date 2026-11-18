// Regnemodellene bak kinetikkøvelsen: Michaelis–Menten, hemming, Lineweaver–Burk,
// sigmoid kinetikk (Hill) og de små termodynamikkregnestykkene. Rene funksjoner uten
// enheter: den som kaller, holder orden på hvilke enheter tallene har.
import type { Effect, ModifierModel } from './schema'

export interface MmParams {
  vmax: number
  km: number
}

/** Michaelis–Menten: v₀ = Vmax · [S] / (Km + [S]). */
export function mmRate({ vmax, km }: MmParams, s: number): number {
  if (s <= 0) return 0
  return (vmax * s) / (km + s)
}

/** Substratkonsentrasjonen som gir hastigheten `v` (omvendt Michaelis–Menten). */
export function mmSubstrateAt({ vmax, km }: MmParams, v: number): number {
  return (km * v) / (vmax - v)
}

/**
 * Hvor sterkt stoffet virker: α = 1 + [I]/Ki. α = 1 betyr ingen virkning. For en
 * aktivator brukes samme tall med aktivatorens konsentrasjon og bindingskonstant.
 */
export function modifierFactor(concentration: number, constant: number): number {
  if (concentration <= 0) return 1
  return 1 + concentration / constant
}

/**
 * Tilsynelatende Km og Vmax med en hemmer eller aktivator til stede, for α ≥ 1.
 *
 *   competitive       Km · α      Vmax        konkurrerer om det aktive setet
 *   non-competitive   Km          Vmax / α    binder E og ES like godt (ren ikke-kompetitiv)
 *   uncompetitive     Km / α      Vmax / α    binder bare ES
 *   k-activator       Km / α      Vmax        øker affiniteten
 */
export function apparentParams(base: MmParams, model: ModifierModel, alpha: number): MmParams {
  const a = Math.max(1, alpha)
  switch (model) {
    case 'competitive':
      return { vmax: base.vmax, km: base.km * a }
    case 'non-competitive':
      return { vmax: base.vmax / a, km: base.km }
    case 'uncompetitive':
      return { vmax: base.vmax / a, km: base.km / a }
    case 'k-activator':
      return { vmax: base.vmax, km: base.km / a }
  }
}

/** Retningen på en endring, med 0,1 % slingringsmonn for avrunding. */
export function effectOf(before: number, after: number): Effect {
  const tolerance = Math.abs(before) * 1e-3
  if (after > before + tolerance) return 'increases'
  if (after < before - tolerance) return 'decreases'
  return 'unchanged'
}

export interface LineweaverBurk {
  /** Stigningstall = Km/Vmax. */
  slope: number
  /** Skjæring med y-aksen = 1/Vmax. */
  yIntercept: number
  /** Skjæring med x-aksen = −1/Km. */
  xIntercept: number
}

/** Lineweaver–Burk: 1/v₀ = (Km/Vmax) · 1/[S] + 1/Vmax. */
export function lineweaverBurk({ vmax, km }: MmParams): LineweaverBurk {
  return { slope: km / vmax, yIntercept: 1 / vmax, xIntercept: -1 / km }
}

/** 1/v₀ for en gitt 1/[S] på linjen. */
export function lineweaverBurkY(params: MmParams, inverseS: number): number {
  const { slope, yIntercept } = lineweaverBurk(params)
  return slope * inverseS + yIntercept
}

/** Km og Vmax fra de to skjæringspunktene (x negativ, y positiv). */
export function paramsFromIntercepts(xIntercept: number, yIntercept: number): MmParams {
  return { vmax: 1 / yIntercept, km: -1 / xIntercept }
}

/** Katalytisk effektivitet slik eksamen regner den: Vmax/Km. */
export function catalyticEfficiency({ vmax, km }: MmParams): number {
  return vmax / km
}

export interface HillParams {
  vmax: number
  /** Substratkonsentrasjonen ved halv Vmax (K0,5). */
  k05: number
  /** Hill-koeffisient. 1 gir en hyperbel, over 1 positiv og under 1 negativ kooperativitet. */
  n: number
}

/** Sigmoid kinetikk: v₀ = Vmax · [S]ⁿ / (K0,5ⁿ + [S]ⁿ). */
export function hillRate({ vmax, k05, n }: HillParams, s: number): number {
  if (s <= 0) return 0
  const sn = Math.pow(s, n)
  return (vmax * sn) / (Math.pow(k05, n) + sn)
}

/* ---------- termodynamikk ---------- */

/** Celsius til kelvin. Eksamen oppgir T(K) = T(°C) + 273. */
export function celsiusToKelvin(celsius: number, offset = 273): number {
  return celsius + offset
}

/**
 * ΔG = ΔH − TΔS, i kJ/mol. ΔH oppgis i kJ/mol og ΔS i J/(mol·K), slik eksamen gjør, så
 * ΔS deles på 1000 her.
 */
export function gibbsEnergy(deltaHkJ: number, deltaSJ: number, kelvin: number): number {
  return deltaHkJ - (kelvin * deltaSJ) / 1000
}

/** ΔG for koblede reaksjoner er summen av ΔG for hver av dem. */
export function coupledDeltaG(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0)
}

/** En reaksjon er spontan (eksergon) når ΔG er negativ. */
export function isSpontaneous(deltaG: number): boolean {
  return deltaG < 0
}
