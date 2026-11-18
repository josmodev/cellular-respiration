// Tester for «Kinetikk»: regnemodellene, tolking av svar med enhet, oppgavegeneratorene,
// innholdet under content/concepts/ og content/kinetics/, fremdriftslagringen og rutene.
//
// Fasittallene her er skrevet uavhengig av koden (lærebokformlene og et regneeksempel fra
// en eksamensoppgave), slik at en feil i en formel blir fanget.
import { describe, expect, test } from 'vitest'
import { mergeLocs } from '../src/kinetics/cite'
import { answerOf, checkPart } from '../src/kinetics/feedback'
import {
  bindUnits,
  decimalsFor,
  fillTemplate,
  formatFixed,
  formatNumber,
  formatSignedNumber,
  invertUnit,
  placeholdersIn,
  roundSig,
} from '../src/kinetics/format'
import { generateProblem } from '../src/kinetics/generate'
import {
  classifyKineticsFile,
  exerciseOfType,
  loadKinetics,
  parseKinetics,
} from '../src/kinetics/load'
import {
  apparentParams,
  catalyticEfficiency,
  celsiusToKelvin,
  coupledDeltaG,
  effectOf,
  gibbsEnergy,
  hillRate,
  isSpontaneous,
  lineweaverBurk,
  lineweaverBurkY,
  mmRate,
  mmSubstrateAt,
  modifierFactor,
  paramsFromIntercepts,
} from '../src/kinetics/math'
import { axisTicks, axisTitle, clippedLine, type PlotSpec } from '../src/kinetics/plot'
import type { Problem, QuantityPart } from '../src/kinetics/problem'
import {
  emptyProgress,
  MAX_SEEN,
  outcomeOf,
  parseProgress,
  PROGRESS_VERSION,
  progressLines,
  recordCheck,
  recordReveal,
  serializeProgress,
  totalProgress,
} from '../src/kinetics/progress'
import { createRng } from '../src/kinetics/rng'
import { EXERCISE_TYPES, type ExerciseType } from '../src/kinetics/schema'
import {
  addressWins,
  formatPracticeAddress,
  freshSeed,
  parsePracticeAddress,
} from '../src/kinetics/session'
import {
  checkQuantity,
  type ExpectedQuantity,
  isDimensionless,
  parseQuantity,
  parseUnit,
  sameDims,
} from '../src/kinetics/units'
import { classifyFile, loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { formatRoute, parseHash } from '../src/store/route'

const { content, problems } = loadKinetics()
const { graph } = loadGraph()

/* ---------- regnemodellene ---------- */

describe('Michaelis–Menten', () => {
  const enzyme = { vmax: 100, km: 5 }

  test('halv Vmax når [S] = Km', () => {
    expect(mmRate(enzyme, 5)).toBeCloseTo(50, 10)
  })

  test('følger v₀ = Vmax · [S] / (Km + [S])', () => {
    expect(mmRate(enzyme, 0)).toBe(0)
    expect(mmRate(enzyme, 15)).toBeCloseTo(75, 10)
    expect(mmRate(enzyme, 45)).toBeCloseTo(90, 10)
    expect(mmRate({ vmax: 10, km: 1 }, 1)).toBeCloseTo(5, 10)
  })

  test('nærmer seg Vmax uten å nå den, og stiger hele veien', () => {
    let previous = 0
    for (const s of [0.1, 1, 5, 50, 500, 5000]) {
      const v = mmRate(enzyme, s)
      expect(v).toBeGreaterThan(previous)
      expect(v).toBeLessThan(enzyme.vmax)
      previous = v
    }
    expect(mmRate(enzyme, 5e6)).toBeCloseTo(100, 3)
  })

  test('nesten lineær når [S] er mye lavere enn Km', () => {
    expect(mmRate(enzyme, 0.01) / 0.01).toBeCloseTo(enzyme.vmax / enzyme.km, 1)
  })

  test('finner [S] for en gitt hastighet', () => {
    expect(mmSubstrateAt(enzyme, 50)).toBeCloseTo(5, 10)
    expect(mmSubstrateAt(enzyme, 90)).toBeCloseTo(45, 10)
  })

  test('katalytisk effektivitet regnes som Vmax/Km', () => {
    // Samme tall som i en sensorveiledning fra 2026: 50/20 = 2,5 og 10/100 = 0,1.
    expect(catalyticEfficiency({ vmax: 50, km: 20 })).toBeCloseTo(2.5, 10)
    expect(catalyticEfficiency({ vmax: 10, km: 100 })).toBeCloseTo(0.1, 10)
  })
})

describe('hemmere og aktivatorer', () => {
  const base = { vmax: 120, km: 4 }

  test('α = 1 + [I]/Ki', () => {
    expect(modifierFactor(0, 5)).toBe(1)
    expect(modifierFactor(10, 5)).toBe(3)
  })

  test('kompetitiv: Km øker, Vmax uendret', () => {
    const changed = apparentParams(base, 'competitive', 3)
    expect(changed).toEqual({ vmax: 120, km: 12 })
    expect(effectOf(base.km, changed.km)).toBe('increases')
    expect(effectOf(base.vmax, changed.vmax)).toBe('unchanged')
  })

  test('kompetitiv hemming overvinnes av mye substrat', () => {
    const changed = apparentParams(base, 'competitive', 3)
    expect(mmRate(changed, 4) / mmRate(base, 4)).toBeLessThan(0.6)
    expect(mmRate(changed, 4e5) / mmRate(base, 4e5)).toBeGreaterThan(0.999)
  })

  test('ikke-kompetitiv: Vmax synker, Km uendret', () => {
    const changed = apparentParams(base, 'non-competitive', 3)
    expect(changed).toEqual({ vmax: 40, km: 4 })
    expect(effectOf(base.km, changed.km)).toBe('unchanged')
    expect(effectOf(base.vmax, changed.vmax)).toBe('decreases')
  })

  test('ikke-kompetitiv hemming overvinnes ikke av mye substrat', () => {
    const changed = apparentParams(base, 'non-competitive', 3)
    for (const s of [0.4, 4, 40, 4e5]) {
      expect(mmRate(changed, s) / mmRate(base, s)).toBeCloseTo(1 / 3, 10)
    }
  })

  test('ukompetitiv: Km og Vmax synker like mye', () => {
    const changed = apparentParams(base, 'uncompetitive', 3)
    expect(changed.vmax).toBeCloseTo(40, 10)
    expect(changed.km).toBeCloseTo(4 / 3, 10)
    // Samme stigningstall i Lineweaver–Burk: parallelle linjer.
    expect(lineweaverBurk(changed).slope).toBeCloseTo(lineweaverBurk(base).slope, 10)
  })

  test('aktivator som øker affiniteten: Km synker, Vmax uendret', () => {
    const changed = apparentParams(base, 'k-activator', 3)
    expect(changed.vmax).toBe(120)
    expect(changed.km).toBeCloseTo(4 / 3, 10)
  })

  test('α = 1 endrer ingenting', () => {
    for (const model of [
      'competitive',
      'non-competitive',
      'uncompetitive',
      'k-activator',
    ] as const) {
      expect(apparentParams(base, model, 1)).toEqual(base)
    }
  })
})

describe('Lineweaver–Burk', () => {
  const enzyme = { vmax: 10, km: 3.3 }

  test('skjæring med y-aksen er +1/Vmax, ikke −1/Vmax', () => {
    const { yIntercept } = lineweaverBurk(enzyme)
    expect(yIntercept).toBeCloseTo(0.1, 10)
    expect(yIntercept).toBeGreaterThan(0)
  })

  test('skjæring med x-aksen er −1/Km', () => {
    expect(lineweaverBurk(enzyme).xIntercept).toBeCloseTo(-1 / 3.3, 10)
    expect(lineweaverBurk({ vmax: 10, km: 10 }).xIntercept).toBeCloseTo(-0.1, 10)
  })

  test('stigningstallet er Km/Vmax', () => {
    expect(lineweaverBurk(enzyme).slope).toBeCloseTo(0.33, 10)
  })

  test('linjen går gjennom begge skjæringspunktene og gir 1/v₀', () => {
    const { xIntercept, yIntercept } = lineweaverBurk(enzyme)
    expect(lineweaverBurkY(enzyme, xIntercept)).toBeCloseTo(0, 10)
    expect(lineweaverBurkY(enzyme, 0)).toBeCloseTo(yIntercept, 10)
    for (const s of [0.5, 2, 3.3, 20]) {
      expect(lineweaverBurkY(enzyme, 1 / s)).toBeCloseTo(1 / mmRate(enzyme, s), 10)
    }
  })

  test('Km og Vmax fra skjæringspunktene', () => {
    // Samme avlesning som i en eksamensoppgave: y = 0,1 og x = −0,1 og −0,3.
    expect(paramsFromIntercepts(-0.1, 0.1)).toEqual({ vmax: 10, km: 10 })
    expect(paramsFromIntercepts(-0.3, 0.1).km).toBeCloseTo(3.33, 2)
    const back = paramsFromIntercepts(lineweaverBurk(enzyme).xIntercept, 0.1)
    expect(back.km).toBeCloseTo(3.3, 10)
    expect(back.vmax).toBeCloseTo(10, 10)
  })

  test('kompetitiv hemmer: samme skjæring med y-aksen, x-skjæringen nærmere null', () => {
    const base = { vmax: 10, km: 3.3 }
    const inhibited = apparentParams(base, 'competitive', 3)
    expect(lineweaverBurk(inhibited).yIntercept).toBeCloseTo(lineweaverBurk(base).yIntercept, 10)
    expect(Math.abs(lineweaverBurk(inhibited).xIntercept)).toBeLessThan(
      Math.abs(lineweaverBurk(base).xIntercept),
    )
  })

  test('ikke-kompetitiv hemmer: samme skjæring med x-aksen, y-skjæringen høyere', () => {
    const base = { vmax: 10, km: 3.3 }
    const inhibited = apparentParams(base, 'non-competitive', 2)
    expect(lineweaverBurk(inhibited).xIntercept).toBeCloseTo(lineweaverBurk(base).xIntercept, 10)
    expect(lineweaverBurk(inhibited).yIntercept).toBeCloseTo(0.2, 10)
  })
})

describe('sigmoid kinetikk', () => {
  test('halv Vmax ved K0,5 uansett Hill-koeffisient', () => {
    for (const n of [0.5, 1, 1.7, 4]) {
      expect(hillRate({ vmax: 80, k05: 10, n }, 10)).toBeCloseTo(40, 10)
    }
  })

  test('n = 1 er Michaelis–Menten', () => {
    for (const s of [0.5, 3, 10, 40]) {
      expect(hillRate({ vmax: 80, k05: 10, n: 1 }, s)).toBeCloseTo(
        mmRate({ vmax: 80, km: 10 }, s),
        10,
      )
    }
  })

  test('positiv kooperativitet gir lavere hastighet under K0,5 og høyere over', () => {
    const sigmoid = { vmax: 1, k05: 10, n: 3 }
    const hyperbola = { vmax: 1, km: 10 }
    expect(hillRate(sigmoid, 3)).toBeLessThan(mmRate(hyperbola, 3))
    expect(hillRate(sigmoid, 30)).toBeGreaterThan(mmRate(hyperbola, 30))
    expect(hillRate(sigmoid, 0)).toBe(0)
  })
})

describe('termodynamikk', () => {
  test('°C til K med eksamens omregning', () => {
    expect(celsiusToKelvin(37)).toBe(310)
    expect(celsiusToKelvin(25)).toBe(298)
    expect(celsiusToKelvin(37, 273.15)).toBeCloseTo(310.15, 10)
  })

  test('ΔG = ΔH − TΔS med ΔS i J og svar i kJ', () => {
    // Regneeksempel fra en eksamensoppgave: 148 − 310 · 0,800 = −100 kJ/mol.
    expect(gibbsEnergy(148, 800, 310)).toBeCloseTo(-100, 10)
    expect(gibbsEnergy(-40, -200, 310)).toBeCloseTo(22, 10)
    expect(gibbsEnergy(-82, 0, 310)).toBe(-82)
  })

  test('fortegnet på ΔG avgjør om reaksjonen er spontan', () => {
    expect(isSpontaneous(-100)).toBe(true)
    expect(isSpontaneous(22)).toBe(false)
    expect(isSpontaneous(0)).toBe(false)
  })

  test('ΔG for koblede reaksjoner legges sammen', () => {
    // Forelesningens eksempel: glukose + Pi (+15) koblet til ATP-hydrolyse (−30).
    expect(coupledDeltaG([15, -30])).toBe(-15)
    expect(coupledDeltaG([3.4, -7.3])).toBeCloseTo(-3.9, 10)
    expect(coupledDeltaG([-22.5, 44.7])).toBeCloseTo(22.2, 10)
    expect(coupledDeltaG([])).toBe(0)
  })
})

/* ---------- tall og enheter ---------- */

describe('tolking av tall', () => {
  test('godtar desimalkomma og desimalpunktum', () => {
    expect(parseQuantity('0,5')).toEqual({ value: 0.5, unitText: '' })
    expect(parseQuantity('0.5')).toEqual({ value: 0.5, unitText: '' })
    expect(parseQuantity('2,5 mM')).toEqual({ value: 2.5, unitText: 'mM' })
    expect(parseQuantity('2.5mM')).toEqual({ value: 2.5, unitText: 'mM' })
  })

  test('godtar fortegn, også ekte minustegn', () => {
    expect(parseQuantity('-100 kJ/mol')?.value).toBe(-100)
    expect(parseQuantity('−100 kJ/mol')?.value).toBe(-100)
    expect(parseQuantity('+15 kJ/mol')?.value).toBe(15)
  })

  test('godtar «ca.» og tierpotenser', () => {
    expect(parseQuantity('ca. 10 µM')).toEqual({ value: 10, unitText: 'µM' })
    expect(parseQuantity('≈ 3,3 mM')?.value).toBe(3.3)
    expect(parseQuantity('2,5·10⁻³ M')?.value).toBeCloseTo(0.0025, 12)
    expect(parseQuantity('2.5e-3 M')).toEqual({ value: 0.0025, unitText: 'M' })
    expect(parseQuantity('2,5 x 10^-3 M')?.unitText).toBe('M')
  })

  test('avviser tekst uten tall', () => {
    expect(parseQuantity('')).toBeNull()
    expect(parseQuantity('mM')).toBeNull()
    expect(parseQuantity('ti mM')).toBeNull()
  })
})

describe('tolking av enheter', () => {
  const factor = (unit: string): number => {
    const parsed = parseUnit(unit)
    if (!parsed) throw new Error(`«${unit}» ble ikke tolket`)
    return parsed.factor
  }

  test('prefikser på konsentrasjon', () => {
    expect(factor('M')).toBe(1)
    expect(factor('mM')).toBeCloseTo(1e-3, 15)
    expect(factor('µM')).toBeCloseTo(1e-6, 15)
    expect(factor('nM')).toBeCloseTo(1e-9, 15)
  })

  test('µ kan skrives som mikrotegn, gresk my eller u', () => {
    expect(factor('µM')).toBe(factor('μM'))
    expect(factor('uM')).toBe(factor('µM'))
    expect(parseUnit('uM')?.corrected).toBeUndefined()
  })

  test('mmol/L er det samme som mM', () => {
    expect(factor('mmol/L')).toBeCloseTo(factor('mM'), 15)
    expect(sameDims(parseUnit('mmol/L')!.dims, parseUnit('mM')!.dims)).toBe(true)
  })

  test('hastighet kan skrives på flere måter', () => {
    const expected = factor('µM/min')
    expect(expected).toBeCloseTo(1e-6 / 60, 18)
    for (const spelling of [
      'µM min⁻¹',
      'µM·min⁻¹',
      'µM min-1',
      'µM.min-1',
      'µM min^-1',
      'uM/min',
      'µM per min',
      'µM / min',
    ]) {
      expect(factor(spelling), spelling).toBeCloseTo(expected, 18)
    }
    expect(factor('µM/s')).toBeCloseTo(1e-6, 15)
    expect(factor('µM/sek')).toBe(factor('µM/s'))
    expect(factor('mM/t')).toBe(factor('mM/h'))
  })

  test('per tid: «min⁻¹», «/min» og «1/min»', () => {
    for (const spelling of ['min⁻¹', 'min-1', '/min', '1/min', 'per min']) {
      expect(factor(spelling), spelling).toBeCloseTo(1 / 60, 15)
    }
    expect(factor('s⁻¹')).toBe(1)
  })

  test('energi per mol, også med parentes i nevneren', () => {
    expect(factor('kJ/mol')).toBe(1000)
    expect(factor('J/mol')).toBe(1)
    expect(factor('kJ mol⁻¹')).toBe(1000)
    expect(factor('kcal/mol')).toBeCloseTo(4184, 9)
    expect(sameDims(parseUnit('J/(mol·K)')!.dims, parseUnit('J/mol K')!.dims)).toBe(true)
    expect(sameDims(parseUnit('J/(mol·K)')!.dims, parseUnit('J mol⁻¹ K⁻¹')!.dims)).toBe(true)
    expect(sameDims(parseUnit('/h/L')!.dims, parseUnit('1/(h·L)')!.dims)).toBe(true)
  })

  test('tom tekst og prosent er uten dimensjon', () => {
    expect(isDimensionless(parseUnit('')!.dims)).toBe(true)
    expect(parseUnit('%')).toMatchObject({ factor: 0.01 })
    expect(isDimensionless(parseUnit('%')!.dims)).toBe(true)
  })

  test('feil bruk av store og små bokstaver godtas, men rettes', () => {
    expect(parseUnit('mm')).toMatchObject({ corrected: 'mM' })
    expect(parseUnit('mm')?.factor).toBeCloseTo(1e-3, 15)
    expect(parseUnit('um/min')).toMatchObject({ corrected: 'µM/min' })
    expect(parseUnit('kj/mol')).toMatchObject({ corrected: 'kJ/mol' })
    expect(parseUnit('mM')?.corrected).toBeUndefined()
  })

  test('avviser ukjente enheter og ufullstendige uttrykk', () => {
    for (const bad of ['bananer', 'mM/', '(mM', 'mM)', 'mM/2', 'm$', 'µM/min/']) {
      expect(parseUnit(bad), bad).toBeNull()
    }
  })
})

describe('kontroll av svar', () => {
  const km: ExpectedQuantity = { value: 2.5, unit: 'mM', tolerance: { relative: 0.1 } }
  const vmax: ExpectedQuantity = { value: 10, unit: 'µM/min', tolerance: { relative: 0.1 } }

  test('godtar 0,5 og 0.5', () => {
    const half: ExpectedQuantity = { value: 0.5, unit: 'mM', tolerance: { relative: 0.05 } }
    expect(checkQuantity('0,5 mM', half).correct).toBe(true)
    expect(checkQuantity('0.5 mM', half).correct).toBe(true)
    expect(checkQuantity('0,5mM', half).correct).toBe(true)
  })

  test('regner om mellom µM, mM og M', () => {
    expect(checkQuantity('2500 µM', km).correct).toBe(true)
    expect(checkQuantity('2500 uM', km).correct).toBe(true)
    expect(checkQuantity('0,0025 M', km).correct).toBe(true)
    expect(checkQuantity('2,5 mmol/L', km).correct).toBe(true)
    expect(checkQuantity('0,01 mM/min', vmax).correct).toBe(true)
    expect(checkQuantity('600 µM/t', vmax).correct).toBe(true)
  })

  test('avviser svar uten enhet', () => {
    expect(checkQuantity('2,5', km)).toMatchObject({ correct: false, code: 'missing-unit' })
    expect(checkQuantity('10', vmax)).toMatchObject({ correct: false, code: 'missing-unit' })
  })

  test('avviser tomt svar, tekst og ukjent enhet', () => {
    expect(checkQuantity('  ', km)).toMatchObject({ correct: false, code: 'empty' })
    expect(checkQuantity('to og en halv', km)).toMatchObject({ code: 'not-a-number' })
    expect(checkQuantity('2,5 bananer', km)).toMatchObject({ code: 'unknown-unit' })
  })

  test('avviser feil type enhet og sier hva som ble oppgitt', () => {
    expect(checkQuantity('2,5 µM/min', km)).toMatchObject({
      correct: false,
      code: 'wrong-dimension',
      answeredKind: 'en konsentrasjon per tid',
    })
    expect(checkQuantity('10 µM', vmax)).toMatchObject({
      code: 'wrong-dimension',
      answeredKind: 'en konsentrasjon',
    })
    // Stoffmengde per tid er ikke det samme som konsentrasjon per tid.
    expect(checkQuantity('10 µmol/min', vmax).code).toBe('wrong-dimension')
  })

  test('bruker toleransen i begge retninger', () => {
    expect(checkQuantity('2,7 mM', km).correct).toBe(true)
    expect(checkQuantity('2,3 mM', km).correct).toBe(true)
    expect(checkQuantity('2,8 mM', km)).toMatchObject({ correct: false, code: 'wrong-value' })
    expect(checkQuantity('2,2 mM', km).correct).toBe(false)
  })

  test('absolutt toleranse gjelder når den er størst', () => {
    const deltaG: ExpectedQuantity = {
      value: -100,
      unit: 'kJ/mol',
      tolerance: { relative: 0.005, absolute: 0.5 },
    }
    expect(checkQuantity('-100 kJ/mol', deltaG).correct).toBe(true)
    expect(checkQuantity('−100,12 kJ/mol', deltaG).correct).toBe(true)
    expect(checkQuantity('-100000 J/mol', deltaG).correct).toBe(true)
    expect(checkQuantity('-101 kJ/mol', deltaG).correct).toBe(false)
    expect(checkQuantity('-23,9 kcal/mol', deltaG).correct).toBe(true)
  })

  test('kjenner igjen feil fortegn og feil prefiks', () => {
    const deltaG: ExpectedQuantity = { value: -100, unit: 'kJ/mol', tolerance: { relative: 0.01 } }
    expect(checkQuantity('100 kJ/mol', deltaG)).toMatchObject({ correct: false, hint: 'sign' })
    expect(checkQuantity('2,5 µM', km)).toMatchObject({ correct: false, hint: 'prefix' })
    expect(checkQuantity('2,5 M', km)).toMatchObject({ correct: false, hint: 'prefix' })
  })

  test('kjenner igjen en felle, f.eks. avlesningen som ikke er invertert', () => {
    const withTrap: ExpectedQuantity = {
      ...km,
      traps: [{ value: 0.4, message: 'Dette er 1/Km.' }],
    }
    expect(checkQuantity('0,4 mM', withTrap)).toMatchObject({
      correct: false,
      hint: 'trap',
      trapMessage: 'Dette er 1/Km.',
    })
    // Et riktig svar utløser aldri en felle.
    expect(checkQuantity('2,5 mM', withTrap)).toEqual({ correct: true, code: 'correct' })
  })

  test('godtar feil bruk av store og små bokstaver, men viser riktig skrivemåte', () => {
    expect(checkQuantity('2,5 mm', km)).toEqual({ correct: true, code: 'correct', corrected: 'mM' })
  })

  test('tall uten enhet: desimaltall eller prosent', () => {
    const fraction: ExpectedQuantity = {
      value: 0.5,
      unit: '',
      tolerance: { relative: 0, absolute: 0.07 },
    }
    expect(checkQuantity('0,5', fraction).correct).toBe(true)
    expect(checkQuantity('50 %', fraction).correct).toBe(true)
    expect(checkQuantity('50%', fraction).correct).toBe(true)
    expect(checkQuantity('0,45', fraction).correct).toBe(true)
    expect(checkQuantity('50', fraction).correct).toBe(false)
    expect(checkQuantity('0,5 mM', fraction).code).toBe('wrong-dimension')
  })

  test('temperatur i kelvin må ha enhet', () => {
    const kelvin: ExpectedQuantity = {
      value: 310,
      unit: 'K',
      tolerance: { relative: 0, absolute: 0.2 },
    }
    expect(checkQuantity('310 K', kelvin).correct).toBe(true)
    expect(checkQuantity('310,15 K', kelvin).correct).toBe(true)
    expect(checkQuantity('310', kelvin).code).toBe('missing-unit')
    expect(checkQuantity('37 K', kelvin).correct).toBe(false)
  })
})

describe('tall i norsk tekst', () => {
  test('desimalkomma og ekte minustegn', () => {
    expect(formatNumber(6.6667)).toBe('6,67')
    expect(formatNumber(10)).toBe('10')
    expect(formatNumber(0.0625)).toBe('0,0625')
    expect(formatNumber(-0.25)).toBe('−0,25')
    expect(formatNumber(1326, 4)).toBe('1326')
    expect(formatFixed(0.5, 2)).toBe('0,50')
    expect(formatFixed(-0.1, 1)).toBe('−0,1')
    expect(formatSignedNumber(15)).toBe('+15')
    expect(formatSignedNumber(-30)).toBe('−30')
  })

  test('avrunding og antall desimaler på en akse', () => {
    expect(roundSig(0.33333, 2)).toBe(0.33)
    expect(roundSig(123456, 2)).toBe(120000)
    expect(decimalsFor(1)).toBe(0)
    expect(decimalsFor(0.5)).toBe(1)
    expect(decimalsFor(0.05)).toBe(2)
    expect(decimalsFor(0.025)).toBe(3)
  })

  test('inverse enheter til aksene i et Lineweaver–Burk-plott', () => {
    expect(invertUnit('µM')).toBe('µM⁻¹')
    expect(invertUnit('µM/min')).toBe('min/µM')
    expect(invertUnit('µmol/min')).toBe('min/µmol')
    // De inverse enhetene må selv være lesbare enheter.
    expect(parseUnit(invertUnit('mM'))).not.toBeNull()
    expect(parseUnit(invertUnit('µM/s'))).not.toBeNull()
  })

  test('hardt mellomrom mellom tall og enhet, ikke mellom tall og ord', () => {
    expect(bindUnits('Km = 5 µM ved 37 °C')).toBe('Km = 5\u00a0µM ved 37\u00a0°C')
    expect(bindUnits('ca. 25 ganger mer')).toBe('ca. 25 ganger mer')
    expect(parseQuantity('5\u00a0µM')).toEqual({ value: 5, unitText: 'µM' })
  })

  test('maler: en plassholder uten verdi er en feil', () => {
    expect(fillTemplate('Km = {km} {unit}', { km: '2,5', unit: 'mM' })).toBe('Km = 2,5 mM')
    expect(() => fillTemplate('Km = {km}', {})).toThrow(/km/)
    expect(placeholdersIn('{a} og {b} og {a}')).toEqual(['a', 'b', 'a'])
  })
})

/* ---------- grafer ---------- */

describe('grafer', () => {
  test('rutenettlinjer med tall på hovedlinjene', () => {
    const ticks = axisTicks({
      label: 'x',
      unit: '',
      min: -0.2,
      max: 0.3,
      major: 0.1,
      subdivisions: 2,
    })
    expect(ticks.map((tick) => tick.value)).toEqual([
      -0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3,
    ])
    expect(ticks.filter((tick) => tick.major).map((tick) => tick.label)).toEqual([
      '−0,2',
      '−0,1',
      '0,0',
      '0,1',
      '0,2',
      '0,3',
    ])
  })

  test('aksetittel med enhet', () => {
    const axis = { label: '1/[S]', unit: 'µM⁻¹', min: 0, max: 1, major: 1, subdivisions: 1 }
    expect(axisTitle(axis)).toBe('1/[S] (µM⁻¹)')
    expect(axisTitle({ ...axis, unit: '' })).toBe('1/[S]')
  })

  test('en linje klippes ved x-aksen og ved toppen', () => {
    const x = { label: 'x', unit: '', min: -0.3, max: 0.4, major: 0.1, subdivisions: 2 }
    const y = { label: 'y', unit: '', min: 0, max: 0.5, major: 0.1, subdivisions: 2 }
    // y = 1 · x + 0,1: krysser x-aksen ved −0,1 og når toppen ved x = 0,4.
    const line = clippedLine(1, 0.1, x, y)
    expect(line[0].x).toBeCloseTo(-0.1, 10)
    expect(line[0].y).toBeCloseTo(0, 10)
    expect(line[1].x).toBeCloseTo(0.4, 10)
    expect(line[1].y).toBeCloseTo(0.5, 10)
    // Bratt linje: klippes i toppen før høyre kant.
    const steep = clippedLine(5, 0.1, x, y)
    expect(steep[1].y).toBeCloseTo(0.5, 10)
    expect(steep[1].x).toBeCloseTo(0.08, 10)
  })
})

/* ---------- innholdet ---------- */

describe('innholdet til Kinetikk', () => {
  test('lastes uten feil', () => {
    expect(problems.map(formatProblem)).toEqual([])
  })

  test('hovedlasteren hopper over mappene i stedet for å melde ukjent fil', () => {
    expect(classifyFile('content/concepts/kinetics.yaml')).toEqual({ type: 'separate' })
    expect(classifyFile('content/kinetics/exercises.yaml')).toEqual({ type: 'separate' })
    // En fil rett under content/ med samme navn er fortsatt ukjent.
    expect(classifyFile('content/kinetics.yaml')).toBeNull()
    expect(loadGraph().problems.filter((problem) => problem.code === 'unknown-file')).toEqual([])
  })

  test('filer leses etter plassering', () => {
    expect(classifyKineticsFile('content/concepts/kinetics.yaml')).toBe('concept')
    expect(classifyKineticsFile('/content/kinetics/modifiers.yaml')).toBe('modifier')
    expect(classifyKineticsFile('content/kinetics/exercises.yaml')).toBe('exercise')
    expect(classifyKineticsFile('content/kinetics/annet.yaml')).toBeNull()
    expect(classifyKineticsFile('content/reactions/glycolysis.yaml')).toBeNull()
  })

  test('alt er utkast: bare studenten setter «sjekket»', () => {
    const reviews = [
      ...content.concepts.map((entry) => ({ id: entry.id, status: entry.review.status })),
      ...content.modifiers.map((entry) => ({ id: entry.id, status: entry.review.status })),
      ...content.exercises.map((entry) => ({ id: entry.id, status: entry.review.status })),
    ]
    expect(reviews.length).toBeGreaterThan(20)
    expect(reviews.filter((entry) => entry.status !== 'draft')).toEqual([])
  })

  test('id-ene kolliderer ikke med resten av innholdet', () => {
    const taken = new Set<string>([
      ...graph.sources.keys(),
      ...graph.compartments.keys(),
      ...graph.metabolites.keys(),
      ...graph.enzymes.keys(),
      ...graph.reactions.keys(),
      ...graph.pathways.keys(),
    ])
    const own = [...content.concepts, ...content.exercises].map((entry) => entry.id)
    expect(own.filter((id) => taken.has(id))).toEqual([])
    expect(new Set(own).size).toBe(own.length)
  })

  test('begrepskortene dekker læringsutbyttet for moduluke 12', () => {
    const ids = content.concepts.map((concept) => concept.id)
    for (const id of [
      'concept-enzyme',
      'concept-km',
      'concept-vmax',
      'concept-cofactor',
      'concept-coenzyme',
      'concept-isoenzyme',
      'concept-sigmoid-kinetics',
      'concept-allostery',
      'concept-positive-cooperativity',
      'concept-negative-cooperativity',
      'concept-competitive-inhibition',
      'concept-noncompetitive-inhibition',
    ]) {
      expect(ids, id).toContain(id)
    }
  })

  test('hvert begrepskort har moduluke, stikkord og kilde i en forelesning', () => {
    for (const concept of content.concepts) {
      expect(concept.week, concept.id).toBe(12)
      expect(concept.keywords.length, concept.id).toBeGreaterThanOrEqual(2)
      expect(concept.review.sources.length, concept.id).toBeGreaterThan(0)
      for (const ref of concept.review.sources) {
        expect(graph.sources.get(ref.source)?.kind, `${concept.id}: ${ref.source}`).toBe('lecture')
        expect(ref.loc, `${concept.id}: ${ref.source}`).toMatch(/^s\. \d+(–\d+)?$/)
      }
    }
  })

  test('Lineweaver–Burk-kortet lærer +1/Vmax', () => {
    const card = content.concepts.find((concept) => concept.id === 'concept-lineweaver-burk')
    expect(card?.keywords).toContain('skjæring med y-aksen = 1/Vmax')
    expect(card?.keywords).toContain('skjæring med x-aksen = −1/Km')
    expect(card?.keywords).toContain('stigningstall = Km/Vmax')
  })

  test('det som ikke er forelest, er merket', () => {
    const extra = content.modifiers.filter((modifier) => modifier.origin === 'extra')
    expect(extra.map((modifier) => modifier.id)).toEqual(['uncompetitive'])
    for (const modifier of extra) {
      expect(modifier.review.note).toMatch(/^Ikke fra forelesning/)
      expect(modifier.review.sources).toEqual([])
    }
    const negative = content.concepts.find(
      (concept) => concept.id === 'concept-negative-cooperativity',
    )
    expect(negative?.lectureNote).toMatch(/^Ikke fra forelesning/)
  })

  test('forelesningen lærer kompetitiv og ikke-kompetitiv hemming', () => {
    const lectured = content.modifiers.filter((modifier) => modifier.origin === 'lecture')
    expect(lectured.map((modifier) => modifier.id).sort()).toEqual([
      'competitive',
      'non-competitive',
    ])
  })

  test('teksten om hver hemmer stemmer med regnemodellen', () => {
    const base = { vmax: 100, km: 10 }
    for (const modifier of content.modifiers) {
      const changed = apparentParams(base, modifier.model, 2.5)
      expect(effectOf(base.km, changed.km), `${modifier.id}: Km`).toBe(modifier.km)
      expect(effectOf(base.vmax, changed.vmax), `${modifier.id}: Vmax`).toBe(modifier.vmax)
    }
  })

  test('en mal for hver oppgavetype', () => {
    for (const type of EXERCISE_TYPES) {
      expect(exerciseOfType(content, type)?.type, type).toBe(type)
    }
    expect(content.exercises).toHaveLength(EXERCISE_TYPES.length)
  })

  test('foreleserens tall for heksokinase og glukokinase', () => {
    const exercise = exerciseOfType(content, 'isoenzymes')
    if (exercise?.type !== 'isoenzymes') throw new Error('mangler malen')
    const km = Object.fromEntries(exercise.enzymes.map((enzyme) => [enzyme.id, enzyme.km]))
    expect(km).toEqual({ hexokinase: 0.15, glucokinase: 10 })
    expect(exercise.unit).toBe('mM')
  })

  test('de koblede reaksjonene fra forelesningene summerer til forelesningens svar', () => {
    const exercise = exerciseOfType(content, 'coupled')
    if (exercise?.type !== 'coupled') throw new Error('mangler malen')
    const sums = Object.fromEntries(
      exercise.sets.map((set) => [
        set.id,
        Math.round(coupledDeltaG(set.steps.map((step) => step.deltaG)) * 10) / 10,
      ]),
    )
    expect(sums).toEqual({ 'glucose-phosphorylation': -15, 'glutamine-synthesis': -3.9 })
  })
})

describe('lasteren for Kinetikk', () => {
  const concept = (id: string, extra = ''): string => `
- id: ${id}
  term: { nb: test, en: test }
  group: kinetics
  week: 12
  definition: En definisjon.
  keywords: [ett stikkord]
  review: { status: draft, sources: [{ source: kjent-kilde }] }
${extra}`

  test('melder ukjent fil, ukjent kilde, duplikat og skrivefeil i en nøkkel', () => {
    const result = parseKinetics(
      {
        'content/concepts/a.yaml': concept('concept-a') + concept('concept-a'),
        'content/concepts/b.yaml': concept('concept-b').replace('kjent-kilde', 'ukjent-kilde'),
        'content/concepts/c.yaml': concept('concept-c').replace('definition:', 'definisjon:'),
        'content/kinetics/annet.yaml': '[]',
      },
      new Set(['kjent-kilde']),
    )
    const codes = result.problems.map(
      (problem) => `${problem.code}:${problem.entity ?? problem.file}`,
    )
    expect(codes).toContain('duplicate-id:concept:concept-a')
    expect(codes).toContain('unknown-reference:concept:concept-b')
    expect(codes).toContain('unknown-file:content/kinetics/annet.yaml')
    expect(codes.some((code) => code === 'schema:concept:concept-c')).toBe(true)
    expect(result.content.concepts.map((entry) => entry.id)).toEqual(['concept-a', 'concept-b'])
  })

  test('avviser «checked» uten kilde og dato', () => {
    const result = parseKinetics({
      'content/concepts/a.yaml': concept('concept-a').replace(
        'review: { status: draft, sources: [{ source: kjent-kilde }] }',
        'review: { status: checked }',
      ),
    })
    expect(result.content.concepts).toEqual([])
    expect(result.problems[0]).toMatchObject({ code: 'schema', entity: 'concept:concept-a' })
  })

  test('melder en hemmer der teksten ikke stemmer med regnemodellen', () => {
    const result = parseKinetics({
      'content/kinetics/modifiers.yaml': `
- id: feil
  name: { nb: feil hemmer, en: wrong inhibitor }
  model: competitive
  role: inhibitor
  origin: lecture
  km: unchanged
  vmax: unchanged
  bindingSite: Et sted.
  plotSignature: Et mønster.
  keywords: [ett stikkord]
  review: { status: draft }
`,
    })
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toMatchObject({ entity: 'modifier:feil', path: 'km' })
  })

  test('melder en mal med en plassholder generatoren ikke gir', () => {
    const result = parseKinetics({
      'content/kinetics/exercises.yaml': `
- id: exercise-gibbs
  type: gibbs
  title: Test
  summary: Test
  week: 12
  prompt: 'ΔH = {dH} og {finnesIkke}'
  temperatureC: 37
  kelvinOffset: 273
  solution: ['ΔG = {dG}']
  verdicts: { negative: Spontan., positive: Ikke spontan. }
  review: { status: draft }
`,
    })
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0].message).toContain('finnesIkke')
  })
})

/* ---------- generatorene ---------- */

const SEEDS = Array.from({ length: 150 }, (_, index) => index + 1)

function generate(type: ExerciseType, seed: number): Problem {
  const exercise = exerciseOfType(content, type)
  if (!exercise) throw new Error(`mangler mal for «${type}»`)
  return generateProblem(exercise, seed, content.modifiers)
}

/** Teksten uten harde mellomrom, som generatoren setter mellom tall og enhet. */
function plain(text: string): string {
  return text.replace(/\u00a0/g, ' ')
}

function quantity(problem: Problem, id: string): QuantityPart {
  const part = problem.parts.find((candidate) => candidate.id === id)
  if (part?.kind !== 'quantity') throw new Error(`«${id}» er ikke et tallsvar`)
  return part
}

/** Er verdien et helt antall fine ruter på aksen? Da kan den leses av uten å gjette. */
function onGrid(value: number, major: number, subdivisions: number): boolean {
  const steps = value / (major / subdivisions)
  return Math.abs(steps - Math.round(steps)) < 1e-6
}

function expectInsideAxes(plot: PlotSpec, label: string): void {
  for (const series of plot.series) {
    expect(series.path.length, `${label}: ${series.id}`).toBeGreaterThanOrEqual(2)
    for (const point of [...series.path, ...series.points]) {
      expect(point.x, label).toBeGreaterThanOrEqual(plot.x.min - 1e-9)
      expect(point.x, label).toBeLessThanOrEqual(plot.x.max + 1e-9)
      expect(point.y, label).toBeGreaterThanOrEqual(plot.y.min - 1e-9)
      expect(point.y, label).toBeLessThanOrEqual(plot.y.max + 1e-9)
    }
  }
}

describe('oppgavegeneratorene', () => {
  test('samme frø gir samme oppgave, og ulike frø gir ulike oppgaver', () => {
    for (const type of EXERCISE_TYPES) {
      expect(generate(type, 42), type).toEqual(generate(type, 42))
      const prompts = new Set(
        SEEDS.slice(0, 40).map((seed) => JSON.stringify(generate(type, seed))),
      )
      expect(prompts.size, type).toBeGreaterThan(10)
    }
  })

  test('frøgeneratoren er deterministisk og holder seg i [0, 1)', () => {
    const a = createRng(7)
    const b = createRng(7)
    for (let i = 0; i < 1000; i++) {
      const value = a.next()
      expect(value).toBe(b.next())
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
    const rng = createRng(1)
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) seen.add(rng.int(3, 6))
    expect([...seen].sort()).toEqual([3, 4, 5, 6])
    expect(() => rng.pick([])).toThrow()
  })

  test('hver oppgave kan løses: fasiten er riktig svar på sin egen oppgave', () => {
    for (const type of EXERCISE_TYPES) {
      for (const seed of SEEDS) {
        const problem = generate(type, seed)
        const label = `${type} #${seed}`
        expect(problem.parts.length, label).toBeGreaterThanOrEqual(2)
        for (const part of problem.parts) {
          const answer = part.kind === 'quantity' ? part.answerText : part.answer
          expect(checkPart(part, answer), `${label}: ${part.id} = ${answer}`).toMatchObject({
            correct: true,
          })
          if (part.kind === 'choice') {
            expect(
              part.options.map((option) => option.id),
              label,
            ).toContain(part.answer)
            expect(answerOf(part), label).not.toBe(part.answer)
            // Et annet alternativ er feil.
            const other = part.options.find((option) => option.id !== part.answer)
            expect(other && checkPart(part, other.id).correct, label).toBe(false)
          } else {
            expect(checkPart(part, '').correct, label).toBe(false)
            // Uten enhet gis det ikke uttelling når fasiten har enhet. Unntaket er feltet
            // der ledeteksten selv sier enheten («Temperaturen i kelvin»).
            if (part.expected.unit !== '' && !part.expected.unitOptional) {
              const bare = part.answerText.split(' ')[0]
              expect(checkPart(part, bare).message, label).toMatch(/mangler enhet/)
            }
          }
        }
      }
    }
  })

  test('tekstene er ferdig utfylt og på norsk tallformat', () => {
    for (const type of EXERCISE_TYPES) {
      for (const seed of SEEDS.slice(0, 60)) {
        const problem = generate(type, seed)
        const texts = [
          problem.prompt,
          ...problem.solution,
          ...problem.list.flatMap((line) => [line.text, line.value]),
        ]
        for (const text of texts) {
          expect(text, `${type} #${seed}`).not.toMatch(/[{}]|undefined|NaN|Infinity/)
          // Ingen desimalpunktum i tall, og ingen bindestrek brukt som minustegn foran tall.
          expect(text, `${type} #${seed}`).not.toMatch(/\d\.\d/)
          expect(text, `${type} #${seed}`).not.toMatch(/(^|[\s(=])-\d/)
        }
        expect(problem.solution.length, `${type} #${seed}`).toBeGreaterThanOrEqual(3)
        expect(problem.week).toBe(12)
        expect(problem.sources.length, `${type} #${seed}`).toBeGreaterThan(0)
      }
    }
  })

  test('feller er aldri lik fasiten', () => {
    for (const type of EXERCISE_TYPES) {
      for (const seed of SEEDS) {
        for (const part of generate(type, seed).parts) {
          if (part.kind !== 'quantity') continue
          for (const trap of part.expected.traps ?? []) {
            const text = `${String(trap.value).replace('.', ',')} ${part.expected.unit}`.trim()
            expect(checkPart(part, text).correct, `${type} #${seed}: ${part.id}`).toBe(false)
          }
        }
      }
    }
  })

  test('Lineweaver–Burk: skjæringspunktene ligger på rutenettet, innenfor grafen', () => {
    for (const seed of SEEDS) {
      const problem = generate('lb-read', seed)
      const plot = problem.plot
      if (!plot) throw new Error('mangler graf')
      const label = `lb-read #${seed}`
      const { km, vmax, xIntercept, yIntercept } = problem.truth
      expect(plot.kind).toBe('lineweaver-burk')
      expect(xIntercept, label).toBeCloseTo(-1 / km, 9)
      expect(yIntercept, label).toBeCloseTo(1 / vmax, 9)
      // Lesbare: på en rutenettlinje, og ikke helt i kanten.
      expect(onGrid(xIntercept, plot.x.major, plot.x.subdivisions), label).toBe(true)
      expect(onGrid(yIntercept, plot.y.major, plot.y.subdivisions), label).toBe(true)
      expect(xIntercept, label).toBeGreaterThan(plot.x.min + plot.x.major / 2)
      expect(yIntercept, label).toBeLessThan(plot.y.max)
      expect(plot.x.min, label).toBeLessThan(0)
      expect(plot.x.max, label).toBeGreaterThan(0)
      expect(plot.y.min, label).toBe(0)
      // Realistiske størrelser.
      expect(km, label).toBeGreaterThanOrEqual(0.25)
      expect(km, label).toBeLessThanOrEqual(100)
      expect(vmax, label).toBeGreaterThanOrEqual(1)
      expect(vmax, label).toBeLessThanOrEqual(100)
      // Linjen starter i skjæringen med x-aksen, og målepunktene ligger på positiv side.
      const [series] = plot.series
      expect(series.path[0].x, label).toBeCloseTo(xIntercept, 9)
      expect(series.path[0].y, label).toBeCloseTo(0, 9)
      expect(series.points.length, label).toBeGreaterThanOrEqual(4)
      for (const point of series.points) {
        expect(point.x, label).toBeGreaterThan(0)
        expect(point.y, label).toBeCloseTo(lineweaverBurkY({ km, vmax }, point.x), 9)
      }
      expectInsideAxes(plot, label)
      // Aksene har enheter, og de er de inverse av svarenes enheter.
      expect(plot.x.unit, label).toBe(invertUnit(quantity(problem, 'km').expected.unit))
      expect(plot.y.unit, label).toBe(invertUnit(quantity(problem, 'vmax').expected.unit))
      // Ikke for mange tall på aksene.
      expect((plot.x.max - plot.x.min) / plot.x.major, label).toBeLessThanOrEqual(10.001)
      expect(plot.y.max / plot.y.major, label).toBeLessThanOrEqual(8.001)
    }
  })

  test('Lineweaver–Burk: avlesningen uten invertering gir egen tilbakemelding', () => {
    const problem = generate('lb-read', 3)
    const km = quantity(problem, 'km')
    const reading = Math.abs(problem.truth.xIntercept)
    if (Math.abs(reading - problem.truth.km) > 0.1 * problem.truth.km) {
      const text = `${String(reading).replace('.', ',')} ${km.expected.unit}`
      expect(checkPart(km, text).message).toMatch(/inverse/)
    }
    const negative = `−${km.answerText}`
    expect(checkPart(km, negative).message).toMatch(/fortegnet/)
  })

  test('hemmer eller aktivator: linjene viser det typen skal vise', () => {
    const seenTypes = new Set<string>()
    for (const seed of SEEDS) {
      const problem = generate('lb-modifier', seed)
      const plot = problem.plot
      if (!plot) throw new Error('mangler graf')
      const label = `lb-modifier #${seed}`
      const typePart = problem.parts.find((part) => part.id === 'type')
      if (typePart?.kind !== 'choice') throw new Error('mangler typevalg')
      const modifier = content.modifiers.find((candidate) => candidate.id === typePart.answer)
      if (!modifier) throw new Error(`ukjent type «${typePart.answer}»`)
      seenTypes.add(modifier.id)

      // Bare forelest stoff og eksamensstoff, aldri læreboktillegg.
      expect(modifier.origin, label).not.toBe('extra')
      expect(
        typePart.options.map((option) => option.id),
        label,
      ).not.toContain('uncompetitive')

      const { km0, vmax0, km1, vmax1 } = problem.truth
      expect(effectOf(km0, km1), label).toBe(modifier.km)
      expect(effectOf(vmax0, vmax1), label).toBe(modifier.vmax)

      expect(plot.series.map((series) => series.id)).toEqual(['without', 'with'])
      // Farge er ikke eneste kjennetegn.
      expect(new Set(plot.series.map((series) => series.marker)).size).toBe(2)
      for (const [km, vmax] of [
        [km0, vmax0],
        [km1, vmax1],
      ]) {
        const { xIntercept, yIntercept } = lineweaverBurk({ km, vmax })
        expect(onGrid(xIntercept, plot.x.major, plot.x.subdivisions), label).toBe(true)
        expect(onGrid(yIntercept, plot.y.major, plot.y.subdivisions), label).toBe(true)
        expect(xIntercept, label).toBeGreaterThan(plot.x.min)
        expect(km, label).toBeGreaterThanOrEqual(0.25)
        expect(km, label).toBeLessThanOrEqual(100)
        expect(vmax, label).toBeGreaterThanOrEqual(1)
        expect(vmax, label).toBeLessThanOrEqual(100)
      }
      // Forskjellen er stor nok til å ses: minst 50 %.
      const ratio = Math.max(km0 / km1, km1 / km0, vmax0 / vmax1, vmax1 / vmax0)
      expect(ratio, label).toBeGreaterThanOrEqual(1.5 - 1e-9)
      expectInsideAxes(plot, label)
      for (const series of plot.series) {
        expect(series.points.length, label).toBeGreaterThanOrEqual(2)
      }
      // Løsningen slutter med stikkordene for typen.
      expect(problem.solution.slice(-modifier.keywords.length).map(plain), label).toEqual(
        modifier.keywords,
      )
      expect(problem.solution.join(' '), label).toContain(modifier.name.nb)
    }
    expect([...seenTypes].sort()).toEqual(['affinity-activator', 'competitive', 'non-competitive'])
  })

  test('Michaelis–Menten: Km og halv Vmax kan leses av kurven', () => {
    let curves = 0
    let tables = 0
    for (const seed of SEEDS) {
      const problem = generate('mm-read', seed)
      const label = `mm-read #${seed}`
      const { km, vmax } = problem.truth
      expect(km, label).toBeGreaterThanOrEqual(0.1)
      expect(km, label).toBeLessThanOrEqual(50)
      expect(vmax, label).toBeGreaterThanOrEqual(4)
      expect(vmax, label).toBeLessThanOrEqual(400)

      if (problem.table) {
        tables += 1
        expect(problem.plot).toBeNull()
        expect(problem.table.columns).toHaveLength(2)
        const rows = problem.table.rows.map((row) =>
          row.map((cell) => Number(cell.replace(',', '.').replace('−', '-'))),
        )
        // Stigende [S] og stigende hastighet, med én rad på Km og et tydelig platå.
        for (let i = 1; i < rows.length; i++) {
          expect(rows[i][0], label).toBeGreaterThan(rows[i - 1][0])
          expect(rows[i][1], label).toBeGreaterThanOrEqual(rows[i - 1][1])
        }
        const atKm = rows.find((row) => Math.abs(row[0] - km) < 1e-9)
        expect(atKm?.[1], label).toBeCloseTo(vmax / 2, 6)
        // Siste rad er 100 · Km, altså 99 % av Vmax, og ingen rad viser selve Vmax.
        expect(rows[rows.length - 1][1] / vmax, label).toBeGreaterThan(0.985)
        expect(rows[rows.length - 1][1], label).toBeLessThan(vmax)
        expect(rows[rows.length - 1][0] / km, label).toBeCloseTo(100, 6)
        continue
      }

      curves += 1
      const plot = problem.plot
      if (!plot) throw new Error('mangler graf')
      expect(plot.kind).toBe('michaelis-menten')
      expect(plot.x.min).toBe(0)
      expect(plot.y.min).toBe(0)
      expect(onGrid(km, plot.x.major, plot.x.subdivisions), label).toBe(true)
      expect(onGrid(vmax, plot.y.major, plot.y.subdivisions), label).toBe(true)
      expect(onGrid(vmax / 2, plot.y.major, plot.y.subdivisions), label).toBe(true)
      // Kurven går langt nok til at den flater ut (8–10 · Km), men ikke så langt at Km
      // klemmes inn mot y-aksen. Vmax har luft over seg.
      expect(plot.x.max / km, label).toBeGreaterThanOrEqual(7.99)
      expect(plot.x.max / km, label).toBeLessThanOrEqual(10.01)
      expect(plot.y.max, label).toBeGreaterThan(vmax)
      const last = plot.series[0].path[plot.series[0].path.length - 1]
      expect(last.y / vmax, label).toBeGreaterThan(0.88)
      expect(last.y / vmax, label).toBeLessThan(0.92)
      // Målepunktene ligger på kurven, jevnt fordelt.
      const measured = plot.series[0].points
      expect(measured.length, label).toBeGreaterThanOrEqual(6)
      for (let i = 2; i < measured.length; i++) {
        expect(measured[i].x - measured[i - 1].x, label).toBeCloseTo(
          measured[1].x - measured[0].x,
          6,
        )
      }
      for (const point of measured) {
        expect(point.y, label).toBeCloseTo(mmRate({ km, vmax }, point.x), 9)
      }
      for (const point of plot.series[0].path) {
        expect(point.y, label).toBeCloseTo(mmRate({ km, vmax }, point.x), 9)
      }
      expectInsideAxes(plot, label)
      expect(plot.x.max / plot.x.major, label).toBeLessThanOrEqual(10.001)
      expect(plot.y.max / plot.y.major, label).toBeLessThanOrEqual(9.001)
    }
    expect(curves).toBeGreaterThan(30)
    expect(tables).toBeGreaterThan(30)
  })

  test('Michaelis–Menten: et rimelig anslag fra kurven godtas', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const problem = generate('mm-read', seed)
      if (!problem.plot) continue
      const { km, vmax } = problem.truth
      const kmPart = quantity(problem, 'km')
      const vmaxPart = quantity(problem, 'vmax')
      // En student som leser Vmax litt lavt (kurven når ca. 95 %), får også litt lav Km.
      const lowVmax = vmax * 0.95
      const lowKm = mmSubstrateAt({ km, vmax }, lowVmax / 2)
      const text = (value: number, unit: string): string =>
        `${String(value).replace('.', ',')} ${unit}`
      expect(checkPart(vmaxPart, text(lowVmax, vmaxPart.expected.unit)).correct).toBe(true)
      expect(checkPart(kmPart, text(lowKm, kmPart.expected.unit)).correct).toBe(true)
      // Halv Vmax oppgitt som Km gir en forklaring, ikke bare «feil».
      const half = text(vmax / 2, kmPart.expected.unit)
      if (Math.abs(vmax / 2 - km) > 0.25 * km) {
        expect(checkPart(kmPart, half).message).toMatch(/½ Vmax/)
      }
    }
  })

  test('affinitet og effektivitet: lavest Km vinner på affinitet, høyest Vmax/Km på effektivitet', () => {
    let disagree = 0
    for (const seed of SEEDS) {
      const problem = generate('compare', seed)
      const label = `compare #${seed}`
      const { kmA, kmB, vmaxA, vmaxB, effA, effB } = problem.truth
      expect(effA, label).toBeCloseTo(vmaxA / kmA, 10)
      expect(effB, label).toBeCloseTo(vmaxB / kmB, 10)
      const affinity = problem.parts.find((part) => part.id === 'affinity')
      const efficiency = problem.parts.find((part) => part.id === 'efficiency')
      if (affinity?.kind !== 'choice' || efficiency?.kind !== 'choice')
        throw new Error('mangler valg')
      expect(affinity.answer, label).toBe(kmA < kmB ? 'a' : 'b')
      expect(efficiency.answer, label).toBe(effA > effB ? 'a' : 'b')
      if (affinity.answer !== efficiency.answer) disagree += 1
      // Tydelige forskjeller, så svaret ikke avhenger av avrunding.
      expect(Math.max(kmA, kmB) / Math.min(kmA, kmB), label).toBeGreaterThanOrEqual(2)
      expect(Math.max(effA, effB) / Math.min(effA, effB), label).toBeGreaterThanOrEqual(1.5)
      // Enheten er per tid.
      const unit = quantity(problem, 'effA').expected.unit
      expect(['min⁻¹', 's⁻¹'], label).toContain(unit)
      expect(parseUnit(unit)?.dims, label).toEqual([0, 0, -1, 0, 0])
      expect(problem.table?.rows, label).toHaveLength(2)
      expect(problem.convention, label).toMatch(/kcat/)
      // Km/Vmax i stedet for Vmax/Km gir en forklaring.
      const part = quantity(problem, 'effA')
      const inverted = `${String(kmA / vmaxA).replace('.', ',')} ${unit}`
      if (Math.abs(kmA / vmaxA - effA) > 0.1 * effA) {
        expect(checkPart(part, inverted).message, label).toMatch(/Vmax\/Km/)
      }
    }
    // Noen ganger er den med høyest affinitet ikke den mest effektive.
    expect(disagree).toBeGreaterThan(5)
  })

  test('heksokinase og glukokinase: avlesningene stemmer med kurvene', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const problem = generate('isoenzymes', seed)
      const label = `isoenzymes #${seed}`
      const plot = problem.plot
      if (!plot) throw new Error('mangler graf')
      const { fasting, fed, tightFasting, looseRead, readAt } = problem.truth
      expect(fasting, label).toBeGreaterThanOrEqual(4)
      expect(fasting, label).toBeLessThanOrEqual(5.5)
      expect(fed, label).toBeGreaterThan(fasting)
      expect(
        plot.references.map((reference) => reference.x),
        label,
      ).toEqual([fasting, fed])
      // Heksokinase er mettet ved faste, og glukokinase ligger på halv Vmax ved 10 mM.
      expect(tightFasting, label).toBeCloseTo(fasting / (0.15 + fasting), 9)
      expect(tightFasting, label).toBeGreaterThan(0.95)
      if (readAt === 10) expect(looseRead, label).toBeCloseTo(0.5, 9)
      expect(looseRead, label).toBeLessThan(0.65)
      const affinity = problem.parts.find((part) => part.id === 'affinity')
      const responsive = problem.parts.find((part) => part.id === 'responsive')
      if (affinity?.kind !== 'choice' || responsive?.kind !== 'choice')
        throw new Error('mangler valg')
      expect(affinity.answer, label).toBe('hexokinase')
      expect(responsive.answer, label).toBe('glucokinase')
      // Avlesning i prosent godtas, og tallet uten prosenttegn forklares.
      const loose = quantity(problem, 'loose')
      const percent = Math.round(looseRead * 100)
      expect(checkPart(loose, `${percent} %`).correct, label).toBe(true)
      expect(checkPart(loose, String(percent)).message, label).toMatch(/prosenttegn/)
      expect(
        plot.series.map((series) => series.id),
        label,
      ).toEqual(['hexokinase', 'glucokinase'])
      expect(new Set(plot.series.map((series) => series.dashed)).size, label).toBe(2)
      expectInsideAxes(plot, label)
    }
  })

  test('ΔG = ΔH − TΔS: fasiten følger formelen, og typiske feil forklares', () => {
    const signs = new Set<string>()
    for (const seed of SEEDS) {
      const problem = generate('gibbs', seed)
      const label = `gibbs #${seed}`
      const { deltaH, deltaS, kelvin, deltaG } = problem.truth
      expect(kelvin, label).toBe(310)
      expect(deltaG, label).toBeCloseTo(deltaH - (310 * deltaS) / 1000, 6)
      // Langt nok fra null til at 273 eller 273,15 ikke endrer konklusjonen.
      expect(Math.abs(deltaG), label).toBeGreaterThanOrEqual(5)
      expect(Math.abs(deltaH), label).toBeLessThanOrEqual(200)
      expect(Math.abs(deltaS), label).toBeLessThanOrEqual(800)
      signs.add(`${Math.sign(deltaH)}${Math.sign(deltaS)}${Math.sign(deltaG)}`)

      const spontaneous = problem.parts.find((part) => part.id === 'spontaneous')
      if (spontaneous?.kind !== 'choice') throw new Error('mangler valg')
      expect(spontaneous.answer, label).toBe(deltaG < 0 ? 'yes' : 'no')

      const part = quantity(problem, 'deltaG')
      const text = (value: number): string => `${value.toFixed(2).replace('.', ',')} kJ/mol`
      // Regnet med 273,15 i stedet for 273: fortsatt riktig.
      expect(checkPart(part, text(deltaH - (310.15 * deltaS) / 1000)).correct, label).toBe(true)
      // Oppgitt i J/mol: riktig.
      expect(checkPart(part, `${Math.round(deltaG * 1000)} J/mol`).correct, label).toBe(true)
      // Glemt å gjøre om J til kJ.
      expect(checkPart(part, text(deltaH - 310 * deltaS)).message, label).toMatch(/Del ΔS på 1000/)
      // Brukt 37 i stedet for 310.
      expect(checkPart(part, text(deltaH - (37 * deltaS) / 1000)).message, label).toMatch(/kelvin/)
      expect(checkPart(quantity(problem, 'kelvin'), '310 K').correct, label).toBe(true)
      expect(plain(problem.prompt), label).toContain('37 °C')
      expect(plain(problem.prompt), label).toContain('+ 273')
      // Tall og enhet holdes sammen på linjen.
      expect(problem.prompt, label).toContain('37\u00a0°C')
    }
    // Alle kombinasjoner av fortegn forekommer, også de der temperaturen avgjør.
    expect(signs.size).toBeGreaterThanOrEqual(6)
  })

  test('koblede reaksjoner: summen stemmer, og forelesningens eksempler er med', () => {
    const lectureSums = new Set<number>()
    let spontaneous = 0
    let notSpontaneous = 0
    for (const seed of SEEDS) {
      const problem = generate('coupled', seed)
      const label = `coupled #${seed}`
      expect(problem.list.length, label).toBe(problem.truth.steps)
      const values = problem.list.map((line) => {
        const match = /^ΔG = ([+−][\d,]+) (kJ\/mol|kcal\/mol)$/.exec(line.value)
        if (!match) throw new Error(`${label}: kan ikke lese «${line.value}»`)
        return Number(match[1].replace('−', '-').replace(',', '.'))
      })
      expect(problem.truth.sum, label).toBeCloseTo(coupledDeltaG(values), 6)
      expect(Math.abs(problem.truth.sum), label).toBeGreaterThanOrEqual(1)
      const choice = problem.parts.find((part) => part.id === 'spontaneous')
      if (choice?.kind !== 'choice') throw new Error('mangler valg')
      expect(choice.answer, label).toBe(problem.truth.sum < 0 ? 'yes' : 'no')
      if (problem.truth.sum < 0) spontaneous += 1
      else notSpontaneous += 1
      if (problem.truth.fromLecture) lectureSums.add(problem.truth.sum)
      // Summert uten fortegn gir en forklaring.
      const part = quantity(problem, 'sum')
      const unsigned = values.reduce((total, value) => total + Math.abs(value), 0)
      const text = `${String(Math.round(unsigned * 10) / 10).replace('.', ',')} ${part.expected.unit}`
      expect(checkPart(part, text).message, label).toMatch(/Fortegnene/)
    }
    expect([...lectureSums].sort((a, b) => a - b)).toEqual([-15, -3.9])
    expect(spontaneous).toBeGreaterThan(20)
    expect(notSpontaneous).toBeGreaterThan(20)
  })
})

/* ---------- fremdrift ---------- */

describe('fremdrift', () => {
  test('starter på null for alle typer', () => {
    const empty = emptyProgress()
    expect(Object.keys(empty.counts).sort()).toEqual([...EXERCISE_TYPES].sort())
    expect(empty.seen).toEqual({})
    expect(totalProgress(empty)).toEqual({ attempts: 0, correct: 0, solved: 0 })
  })

  test('teller forsøk og riktige per type uten å endre den gamle', () => {
    const start = emptyProgress()
    const one = recordCheck(start, 'gibbs', 1, true)
    const two = recordCheck(one, 'gibbs', 2, false)
    const three = recordCheck(two, 'lb-read', 1, true)
    expect(start.counts.gibbs).toEqual({ attempts: 0, correct: 0, solved: 0 })
    expect(three.counts.gibbs).toEqual({ attempts: 2, correct: 1, solved: 0 })
    expect(three.counts['lb-read']).toEqual({ attempts: 1, correct: 1, solved: 0 })
    expect(totalProgress(three)).toEqual({ attempts: 3, correct: 2, solved: 0 })
    expect(outcomeOf(three, 'gibbs', 1)).toBe('first')
    expect(outcomeOf(three, 'gibbs', 2)).toBe('open')
    expect(outcomeOf(three, 'gibbs', 3)).toBeUndefined()
  })

  test('en oppgave som rettes opp, teller som løst etter retting, ikke som første forsøk', () => {
    let progress = recordCheck(emptyProgress(), 'coupled', 7, false)
    progress = recordCheck(progress, 'coupled', 7, false)
    expect(progress.counts.coupled).toEqual({ attempts: 1, correct: 0, solved: 0 })
    progress = recordCheck(progress, 'coupled', 7, true)
    expect(progress.counts.coupled).toEqual({ attempts: 1, correct: 0, solved: 1 })
    expect(outcomeOf(progress, 'coupled', 7)).toBe('later')
    // Flere sjekker endrer ingenting.
    expect(recordCheck(progress, 'coupled', 7, true)).toBe(progress)
    expect(recordCheck(progress, 'coupled', 7, false)).toBe(progress)
    expect(progressLines(progress.counts.coupled)).toEqual([
      '0 av 1 riktige på første forsøk',
      '1 løst etter retting',
    ])
    expect(progressLines(emptyProgress().counts.gibbs)).toEqual(['ikke prøvd'])
  })

  test('samme oppgave telles én gang, også etter ny innlasting', () => {
    const first = recordCheck(emptyProgress(), 'gibbs', 3, true)
    const reloaded = parseProgress(serializeProgress(first))
    const again = recordCheck(reloaded, 'gibbs', 3, true)
    expect(again.counts.gibbs).toEqual({ attempts: 1, correct: 1, solved: 0 })
    // Et annet frø, eller samme frø i en annen type, er en annen oppgave.
    expect(recordCheck(again, 'gibbs', 4, true).counts.gibbs.attempts).toBe(2)
    expect(recordCheck(again, 'coupled', 3, true).counts.coupled.attempts).toBe(1)
  })

  test('etter at løsningen er vist, kan oppgaven ikke telle som riktig', () => {
    // Løsningen først: ingen telling, heller ikke om man svarer riktig etterpå.
    let progress = recordReveal(emptyProgress(), 'gibbs', 5)
    expect(totalProgress(progress).attempts).toBe(0)
    progress = recordCheck(progress, 'gibbs', 5, true)
    expect(progress.counts.gibbs).toEqual({ attempts: 0, correct: 0, solved: 0 })
    // Feil først, så løsningen: forsøket står, men oppgaven blir ikke «løst etter retting».
    progress = recordCheck(progress, 'gibbs', 6, false)
    progress = recordReveal(progress, 'gibbs', 6)
    progress = recordCheck(progress, 'gibbs', 6, true)
    expect(progress.counts.gibbs).toEqual({ attempts: 1, correct: 0, solved: 0 })
    // En oppgave som alt er løst, endres ikke av at løsningen vises.
    const solved = recordCheck(emptyProgress(), 'gibbs', 9, true)
    expect(recordReveal(solved, 'gibbs', 9)).toBe(solved)
  })

  test('husker bare de siste oppgavene, men beholder tellingen', () => {
    let progress = emptyProgress()
    for (let seed = 1; seed <= MAX_SEEN + 20; seed++) {
      progress = recordCheck(progress, 'gibbs', seed, true)
    }
    expect(Object.keys(progress.seen)).toHaveLength(MAX_SEEN)
    expect(outcomeOf(progress, 'gibbs', 1)).toBeUndefined()
    expect(outcomeOf(progress, 'gibbs', MAX_SEEN + 20)).toBe('first')
    expect(progress.counts.gibbs.attempts).toBe(MAX_SEEN + 20)
  })

  test('overlever lagring og lesing', () => {
    let progress = recordCheck(emptyProgress(), 'coupled', 1, true)
    progress = recordCheck(progress, 'compare', 2, false)
    progress = recordCheck(progress, 'compare', 2, true)
    progress = recordReveal(progress, 'gibbs', 3)
    const stored = serializeProgress(progress)
    expect(JSON.parse(stored)).toMatchObject({ version: PROGRESS_VERSION })
    expect(parseProgress(stored)).toEqual(progress)
  })

  test('forkaster alt som ikke kan tolkes', () => {
    const empty = emptyProgress()
    for (const junk of [
      null,
      '',
      'ikke json',
      '[]',
      '42',
      'null',
      '{"version":2}',
      '{"types":{}}',
    ]) {
      expect(parseProgress(junk), String(junk)).toEqual(empty)
    }
  })

  test('leser versjon 1, som ikke hadde «løst etter retting»', () => {
    const stored = JSON.stringify({ version: 1, types: { gibbs: { attempts: 3, correct: 2 } } })
    const parsed = parseProgress(stored)
    expect(parsed.counts.gibbs).toEqual({ attempts: 3, correct: 2, solved: 0 })
    expect(parsed.seen).toEqual({})
  })

  test('forkaster en annen versjon og ødelagte innføringer', () => {
    const valid = { gibbs: { attempts: 3, correct: 2, solved: 1 } }
    expect(parseProgress(JSON.stringify({ version: 99, types: valid }))).toEqual(emptyProgress())
    const mixed = {
      version: PROGRESS_VERSION,
      types: {
        gibbs: { attempts: 3, correct: 2, solved: 1 },
        coupled: { attempts: 1, correct: 5, solved: 0 },
        compare: { attempts: -1, correct: 0, solved: 0 },
        isoenzymes: { attempts: 2, correct: 1, solved: 2 },
        'lb-read': { attempts: 1.5, correct: 1, solved: 0 },
        'mm-read': 'tull',
        ukjent: { attempts: 9, correct: 9, solved: 0 },
      },
      seen: {
        'gibbs:5': 'first',
        'gibbs:6': 'tull',
        'ukjent:1': 'open',
        'ikke en nøkkel': 'open',
        'coupled:12': 'revealed',
      },
    }
    const parsed = parseProgress(JSON.stringify(mixed))
    expect(parsed.counts.gibbs).toEqual({ attempts: 3, correct: 2, solved: 1 })
    expect(totalProgress(parsed)).toEqual({ attempts: 3, correct: 2, solved: 1 })
    expect(parsed.counts).not.toHaveProperty('ukjent')
    expect(parsed.seen).toEqual({ 'gibbs:5': 'first', 'coupled:12': 'revealed' })
  })
})

/* ---------- oppgaven på skjermen ---------- */

describe('oppgaven på skjermen', () => {
  const available = EXERCISE_TYPES

  test('adressen bærer type og frø', () => {
    expect(parsePracticeAddress('#/kinetikk?type=gibbs&seed=5', available)).toEqual({
      type: 'gibbs',
      seed: 5,
    })
    expect(parsePracticeAddress('#/kinetikk', available)).toEqual({ type: null, seed: null })
    expect(parsePracticeAddress('#/kinetikk?type=tull&seed=-3', available)).toEqual({
      type: null,
      seed: null,
    })
    expect(parsePracticeAddress('#/kinetikk?seed=12345678901', available).seed).toBeNull()
    expect(formatPracticeAddress('lb-modifier', 42)).toBe('#/kinetikk?type=lb-modifier&seed=42')
    const address = formatPracticeAddress('coupled', 4294967295)
    expect(parsePracticeAddress(address, available)).toEqual({ type: 'coupled', seed: 4294967295 })
    // Ruteren ser fortsatt fanen «Øvelser».
    expect(parseHash(address)).toEqual({ view: 'kinetics', tab: 'ovelser' })
  })

  test('adressen vinner bare når den velger en annen oppgave', () => {
    const current = { type: 'gibbs', seed: 5 } as const
    expect(addressWins({ type: null, seed: null }, null)).toBe(true)
    // Tilbake fra en annen fane: #/kinetikk uten valg beholder oppgaven og svarene.
    expect(addressWins({ type: null, seed: null }, current)).toBe(false)
    expect(addressWins({ type: 'gibbs', seed: 5 }, current)).toBe(false)
    expect(addressWins({ type: 'gibbs', seed: null }, current)).toBe(false)
    expect(addressWins({ type: 'gibbs', seed: 6 }, current)).toBe(true)
    expect(addressWins({ type: 'coupled', seed: null }, current)).toBe(true)
    expect(addressWins({ type: null, seed: 9 }, current)).toBe(true)
  })

  test('neste oppgave er en annen variant enn den forrige', () => {
    const variants = ['a', 'a', 'a', 'b', 'a']
    let drawn = 0
    const draw = (): number => drawn++
    const variantOf = (seed: number): string => variants[seed] ?? 'a'
    expect(freshSeed(variantOf, 'a', draw)).toBe(3)
    // Uten forrige oppgave tas første frø.
    expect(freshSeed(variantOf, null, () => 0)).toBe(0)
    // En type med bare én variant gir seg etter et fast antall forsøk.
    let count = 0
    freshSeed(
      () => 'a',
      'a',
      () => count++,
      12,
    )
    expect(count).toBe(12)
  })

  test('hver type har mer enn én variant, og typene til hemmeroppgaven er jevnt fordelt', () => {
    for (const type of EXERCISE_TYPES) {
      const seen = new Map<string, number>()
      for (const seed of SEEDS) {
        const variant = generate(type, seed).variant
        seen.set(variant, (seen.get(variant) ?? 0) + 1)
      }
      if (type === 'lb-read') {
        expect([...seen.keys()]).toEqual([''])
        continue
      }
      expect(seen.size, type).toBeGreaterThan(1)
      if (type === 'lb-modifier') {
        expect(seen.size).toBe(3)
        for (const [variant, count] of seen) {
          expect(count / SEEDS.length, variant).toBeGreaterThan(0.2)
        }
      }
    }
  })
})

/* ---------- kildelinjen ---------- */

describe('sidehenvisninger', () => {
  test('sorteres, og overlappende slås sammen', () => {
    expect(mergeLocs(['s. 10–11', 's. 8–9'])).toEqual(['s. 8–9', '10–11'])
    expect(mergeLocs(['s. 10–11', 's. 18–21', 's. 18–19'])).toEqual(['s. 10–11', '18–21'])
    expect(mergeLocs(['s. 6', 's. 2'])).toEqual(['s. 2', '6'])
    expect(mergeLocs(['s. 13', 's. 13'])).toEqual(['s. 13'])
    expect(mergeLocs(['s. 5-6', 's. 6–9'])).toEqual(['s. 5–9'])
    expect(mergeLocs([])).toEqual([])
  })

  test('annet enn sider beholdes som det står', () => {
    expect(mergeLocs(['tabell 2', 's. 4', 'tabell 2'])).toEqual(['s. 4', 'tabell 2'])
  })

  test('løsningene i øvelsene får ryddige henvisninger', () => {
    for (const type of EXERCISE_TYPES) {
      const problem = generate(type, 1)
      const bySource = new Map<string, string[]>()
      for (const ref of problem.sources) {
        bySource.set(ref.source, [...(bySource.get(ref.source) ?? []), ref.loc ?? ''])
      }
      for (const locs of bySource.values()) {
        const pages = mergeLocs(locs).map((loc) => Number(/\d+/.exec(loc)?.[0]))
        expect(
          [...pages].sort((a, b) => a - b),
          type,
        ).toEqual(pages)
      }
    }
  })
})

/* ---------- ruter ---------- */

describe('ruten til Kinetikk', () => {
  test('tolker fanene', () => {
    expect(parseHash('#/kinetikk')).toEqual({ view: 'kinetics', tab: 'ovelser' })
    expect(parseHash('#/kinetikk/ovelser')).toEqual({ view: 'kinetics', tab: 'ovelser' })
    expect(parseHash('#/kinetikk/lekeplass')).toEqual({ view: 'kinetics', tab: 'lekeplass' })
    expect(parseHash('#/kinetikk/begreper')).toEqual({ view: 'kinetics', tab: 'begreper' })
  })

  test('ser bort fra spørredelen, som velger oppgave', () => {
    expect(parseHash('#/kinetikk?type=gibbs&seed=5')).toEqual({ view: 'kinetics', tab: 'ovelser' })
  })

  test('en ukjent fane gir øvelsene og beholdes så appen kan si fra', () => {
    expect(parseHash('#/kinetikk/tull')).toEqual({
      view: 'kinetics',
      tab: 'ovelser',
      invalid: 'tull',
    })
  })

  test('formatering er det motsatte av tolking', () => {
    for (const hash of ['#/kinetikk', '#/kinetikk/lekeplass', '#/kinetikk/begreper']) {
      expect(formatRoute(parseHash(hash))).toBe(hash)
    }
    expect(formatRoute(parseHash('#/kinetikk/ovelser'))).toBe('#/kinetikk')
  })

  test('de andre rutene er som før', () => {
    expect(parseHash('#/kart')).toEqual({ view: 'map', reaction: null })
    expect(parseHash('#/ark/glycolysis')).toEqual({ view: 'sheet', pathway: 'glycolysis' })
    expect(parseHash('#/kinetik')).toEqual({ view: 'map', reaction: null })
  })
})
