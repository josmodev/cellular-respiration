// Adressene inn til øvingen i kartet (SPEC.md §3.5):
//
//   #/kart?ov=area-glycolysis&trinn=2   temaøkt
//   #/kart?ov=idag                      dagens repetisjon        (ikke bygget ennå, Ø7)
//   #/kart?ov=knutepunkter              knutepunkter             (ikke bygget ennå, Ø7)
//   #/kart?ov=sett:<sett-id>            eksamenssett             (ikke bygget ennå, Ø9)
//
// Adressen er en inngang: kartet leser den, starter økten (eller sier hva som ikke finnes
// ennå) og tar parametrene ut av adressen igjen, også når verdien ikke kan tolkes. Økten
// står ikke i adressen mens den går: under masken står kartet på #/kart.
//
// Rene funksjoner, så de kan testes uten nettleser.
import type { StepNo } from './stair'

export const PRACTICE_PARAM = 'ov'
export const STEP_PARAM = 'trinn'

export type PracticeLink =
  | {
      kind: 'area'
      areaId: string
      /** Trinnet, eller null når det ikke er oppgitt eller ikke kan tolkes. */
      step: StepNo | null
      /** `trinn` står i adressen, men er ikke 1–4 («trinn=9»): kartet sier fra. */
      stepInvalid?: true
    }
  | { kind: 'today' }
  | { kind: 'hubs' }
  | { kind: 'set'; setId: string }

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function queryOf(hash: string): URLSearchParams {
  const at = hash.indexOf('?')
  return new URLSearchParams(at < 0 ? '' : hash.slice(at + 1))
}

/** Inngangen adressen ber om, eller null (ingen `ov`, eller en verdi som ikke kan være noe). */
export function parsePracticeLink(hash: string): PracticeLink | null {
  const query = queryOf(hash)
  const raw = query.get(PRACTICE_PARAM)?.trim()
  if (!raw) return null
  if (raw === 'idag') return { kind: 'today' }
  if (raw === 'knutepunkter') return { kind: 'hubs' }
  if (raw.startsWith('sett:')) {
    const setId = raw.slice('sett:'.length)
    return ID.test(setId) ? { kind: 'set', setId } : null
  }
  if (!ID.test(raw)) return null
  const stated = query.get(STEP_PARAM)
  const step = Number(stated)
  const known = step === 1 || step === 2 || step === 3 || step === 4
  return {
    kind: 'area',
    areaId: raw,
    step: known ? step : null,
    ...(stated !== null && !known ? { stepInvalid: true as const } : {}),
  }
}

/** Står øvingens parametre i adressen (også med en verdi som ikke kan tolkes)? */
export function hasPracticeParams(hash: string): boolean {
  const query = queryOf(hash)
  return query.has(PRACTICE_PARAM) || query.has(STEP_PARAM)
}

/** Adressen til en temaøkt: «#/kart?ov=area-glycolysis&trinn=2». */
export function formatPracticeLink(areaId: string, step: StepNo | null = null): string {
  return `#/kart?${PRACTICE_PARAM}=${areaId}${step ? `&${STEP_PARAM}=${step}` : ''}`
}

/** Adressen uten parametrene til øvingen (resten står urørt). */
export function withoutPracticeLink(hash: string): string {
  const at = hash.indexOf('?')
  if (at < 0) return hash
  const query = queryOf(hash)
  if (!query.has(PRACTICE_PARAM) && !query.has(STEP_PARAM)) return hash
  query.delete(PRACTICE_PARAM)
  query.delete(STEP_PARAM)
  const rest = query.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',').replace(/%2F/gi, '/')
  return rest ? `${hash.slice(0, at)}?${rest}` : hash.slice(0, at)
}
