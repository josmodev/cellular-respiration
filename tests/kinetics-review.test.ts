// Tester for det fagfellevurderingen av «Kinetikk» fant: urealistiske tall, tilbakemelding
// som pekte feil vei, for strenge eller for slakke toleranser, skrivemåter som ble avvist,
// og tillegg som ikke var merket. Hver test ble skrevet før rettelsen.
import { describe, expect, test } from 'vitest'
import { checkPart } from '../src/kinetics/feedback'
import { formatNumber, roundSig } from '../src/kinetics/format'
import { generateProblem } from '../src/kinetics/generate'
import { exerciseOfType, loadKinetics } from '../src/kinetics/load'
import { lineweaverBurk, mmRate } from '../src/kinetics/math'
import type { ChoicePart, Problem, QuantityPart } from '../src/kinetics/problem'
import type { ExerciseType } from '../src/kinetics/schema'
import { checkQuantity, type ExpectedQuantity, parseQuantity } from '../src/kinetics/units'

const { content } = loadKinetics()
const SEEDS = Array.from({ length: 300 }, (_, index) => index + 1)

function generate(type: ExerciseType, seed: number): Problem {
  const exercise = exerciseOfType(content, type)
  if (!exercise) throw new Error(`mangler mal for «${type}»`)
  return generateProblem(exercise, seed, content.modifiers)
}

function quantity(problem: Problem, id: string): QuantityPart {
  const part = problem.parts.find((candidate) => candidate.id === id)
  if (part?.kind !== 'quantity') throw new Error(`«${id}» er ikke et tallsvar`)
  return part
}

function choice(problem: Problem, id: string): ChoicePart {
  const part = problem.parts.find((candidate) => candidate.id === id)
  if (part?.kind !== 'choice') throw new Error(`«${id}» er ikke et valg`)
  return part
}

const norwegian = (value: number): string => String(value).replace('.', ',').replace('-', '−')
const cell = (text: string): number => Number(text.replace(',', '.').replace('−', '-'))

describe('Michaelis–Menten: realistiske tall', () => {
  test('ingen substratkonsentrasjon i mM er høyere enn 500', () => {
    let tables = 0
    let curves = 0
    for (const seed of SEEDS) {
      const problem = generate('mm-read', seed)
      const label = `mm-read #${seed}`
      const unit = quantity(problem, 'km').expected.unit
      if (problem.table) {
        if (unit !== 'mM') continue
        tables += 1
        for (const row of problem.table.rows) expect(cell(row[0]), label).toBeLessThanOrEqual(500)
      } else if (problem.plot) {
        if (unit !== 'mM') continue
        curves += 1
        expect(problem.plot.x.max, label).toBeLessThanOrEqual(500)
      }
    }
    expect(tables).toBeGreaterThan(10)
    expect(curves).toBeGreaterThan(10)
  })

  test('tabellen: platået godtas som Vmax, men ikke raden ved 10 · Km', () => {
    let tables = 0
    for (const seed of SEEDS) {
      const problem = generate('mm-read', seed)
      if (!problem.table) continue
      tables += 1
      const label = `mm-read #${seed}`
      const { km, vmax } = problem.truth
      const part = quantity(problem, 'vmax')
      const unit = part.expected.unit
      const rows = problem.table.rows.map((row) => row.map(cell))
      // De to siste radene er platået, og tabellen viser aldri selve Vmax.
      for (const row of rows.slice(-2)) {
        expect(checkPart(part, `${norwegian(row[1])} ${unit}`).correct, label).toBe(true)
      }
      expect(rows[rows.length - 1][1], label).toBeLessThan(vmax)
      // 10 · Km og 20 · Km gir 91 % og 95 % av Vmax. Det er ikke platået.
      for (const multiple of [10, 20]) {
        const rate = mmRate({ km, vmax }, km * multiple)
        const text = `${norwegian(roundSig(rate, 3))} ${unit}`
        expect(checkPart(part, text).correct, `${label}: ${text}`).toBe(false)
      }
      // Løsningen snakker om tabellen, ikke om en kurve som ikke er der.
      expect(problem.solution.join(' '), label).not.toMatch(/[Kk]urven/)
    }
    expect(tables).toBeGreaterThan(50)
  })

  test('kurven: Km kan leses av med rutenettets nøyaktighet, og ingen markør røper den', () => {
    let curves = 0
    for (const seed of SEEDS) {
      const problem = generate('mm-read', seed)
      const plot = problem.plot
      if (!plot) continue
      curves += 1
      const label = `mm-read #${seed}`
      const { km } = problem.truth
      const part = quantity(problem, 'km')
      const unit = part.expected.unit
      // Km ligger minst en tidel inn på aksen, ikke klemt inntil y-aksen.
      expect(km / plot.x.max, label).toBeGreaterThanOrEqual(0.099)
      // En avlesning en firedel feil (5 for Km = 4) godtas. Det dobbelte og det halve gjør ikke.
      for (const factor of [0.75, 1.25]) {
        const text = `${norwegian(roundSig(km * factor, 4))} ${unit}`
        expect(checkPart(part, text).correct, `${label}: ${text}`).toBe(true)
      }
      for (const factor of [0.5, 1.5, 2]) {
        const text = `${norwegian(roundSig(km * factor, 4))} ${unit}`
        expect(checkPart(part, text).correct, `${label}: ${text}`).toBe(false)
      }
      for (const point of plot.series[0].points) {
        expect(Math.abs(point.x - km) / km, label).toBeGreaterThan(0.2)
      }
    }
    expect(curves).toBeGreaterThan(50)
  })
})

describe('Lineweaver–Burk: avlesning som ikke er invertert', () => {
  const INVERTED = /Inverter både tallet og enheten/

  test('tall og enhet rett fra aksen gir beskjed om å invertere', () => {
    for (const seed of SEEDS.slice(0, 80)) {
      const problem = generate('lb-read', seed)
      const plot = problem.plot
      if (!plot) throw new Error('mangler graf')
      const label = `lb-read #${seed}`
      const { km, vmax } = problem.truth
      const { xIntercept, yIntercept } = lineweaverBurk({ km, vmax })
      const kmPart = quantity(problem, 'km')
      const vmaxPart = quantity(problem, 'vmax')
      const xText = formatNumber(xIntercept, 4)
      const yText = formatNumber(yIntercept, 4)
      // Aksens enhet, med og uten fortegn.
      expect(checkPart(vmaxPart, `${yText} ${plot.y.unit}`).message, label).toMatch(INVERTED)
      expect(checkPart(kmPart, `${xText} ${plot.x.unit}`).message, label).toMatch(INVERTED)
      expect(checkPart(kmPart, `${xText.replace('−', '')} ${plot.x.unit}`).message, label).toMatch(
        INVERTED,
      )
      // Aksens tall med svarets enhet, også med fortegnet fra aksen.
      if (Math.abs(Math.abs(xIntercept) - km) > 0.15 * km) {
        expect(checkPart(kmPart, `${xText} ${kmPart.expected.unit}`).message, label).toMatch(
          /1\/Km/,
        )
      }
    }
  })

  test('eksempelet fra vurderingen: Km 0,8 mM og Vmax 1,67 µmol/min', () => {
    const km: ExpectedQuantity = {
      value: 0.8,
      unit: 'mM',
      tolerance: { relative: 0.1 },
      traps: [{ value: 1.25, message: 'Dette er 1/Km.', anySign: true }],
      inverseMessage: 'Inverter både tallet og enheten.',
    }
    const vmax: ExpectedQuantity = {
      value: 1 / 0.6,
      unit: 'µmol/min',
      tolerance: { relative: 0.1 },
      inverseMessage: 'Inverter både tallet og enheten.',
    }
    expect(checkQuantity('0,6 min/µmol', vmax)).toMatchObject({ correct: false, hint: 'inverse' })
    expect(checkQuantity('1,25 mM⁻¹', km)).toMatchObject({ correct: false, hint: 'inverse' })
    expect(checkQuantity('-1,25 mM⁻¹', km)).toMatchObject({ correct: false, hint: 'inverse' })
    expect(checkQuantity('−1,25 mM', km)).toMatchObject({
      hint: 'trap',
      trapMessage: 'Dette er 1/Km.',
    })
    expect(checkQuantity('1,25 mM', km)).toMatchObject({ hint: 'trap' })
    // En helt annen type enhet er fortsatt bare «feil type».
    expect(checkQuantity('0,8 µM/min', km).hint).toBeUndefined()
  })

  test('en felle uten «anySign» slår ikke til på feil fortegn', () => {
    const deltaG: ExpectedQuantity = {
      value: -110,
      unit: 'kJ/mol',
      tolerance: { relative: 0.01 },
      traps: [{ value: 90, message: 'Sjekk fortegnet til ΔS.' }],
    }
    expect(checkQuantity('90 kJ/mol', deltaG).hint).toBe('trap')
    expect(checkQuantity('-90 kJ/mol', deltaG).hint).toBeUndefined()
  })
})

describe('katalytisk effektivitet', () => {
  test('fasiten avrundet til to gjeldende sifre godtas alltid', () => {
    for (const seed of SEEDS) {
      const problem = generate('compare', seed)
      for (const id of ['effA', 'effB']) {
        const part = quantity(problem, id)
        const text = `${norwegian(roundSig(part.expected.value, 2))} ${part.expected.unit}`
        expect(checkPart(part, text).correct, `compare #${seed}: ${text}`).toBe(true)
        // Ett gjeldende siffer er for grovt når det flytter svaret mer enn 5 %.
        const coarse = roundSig(part.expected.value, 1)
        if (Math.abs(coarse - part.expected.value) > 0.06 * part.expected.value) {
          const coarseText = `${norwegian(coarse)} ${part.expected.unit}`
          expect(checkPart(part, coarseText).correct, `compare #${seed}: ${coarseText}`).toBe(false)
        }
      }
    }
  })

  test('den med høyest affinitet er den minst effektive i omtrent halvparten av oppgavene', () => {
    let discordant = 0
    for (const seed of SEEDS) {
      const problem = generate('compare', seed)
      if (choice(problem, 'affinity').answer !== choice(problem, 'efficiency').answer) {
        discordant += 1
      }
    }
    expect(discordant / SEEDS.length).toBeGreaterThan(0.35)
    expect(discordant / SEEDS.length).toBeLessThan(0.65)
  })

  test('merknaden sier at enheten avhenger av hva som er oppgitt', () => {
    const exercise = exerciseOfType(content, 'compare')
    const concept = content.concepts.find((entry) => entry.id === 'concept-catalytic-efficiency')
    for (const note of [exercise?.convention, concept?.lectureNote]) {
      expect(note).toMatch(/M⁻¹·s⁻¹/)
      expect(note).toMatch(/L\/h/)
      expect(note).toMatch(/samme konsentrasjonsenhet/)
    }
  })
})

describe('skrivemåter som skal godtas', () => {
  const deltaG: ExpectedQuantity = {
    value: -15,
    unit: 'kJ/mol',
    tolerance: { relative: 0.005, absolute: 0.5 },
  }
  const big: ExpectedQuantity = { value: 58, unit: 'kJ/mol', tolerance: { relative: 0.01 } }
  const km: ExpectedQuantity = { value: 2.5, unit: 'mM', tolerance: { relative: 0.1 } }
  const vmax: ExpectedQuantity = { value: 50, unit: 'µM/min', tolerance: { relative: 0.1 } }
  const perTime: ExpectedQuantity = { value: 10, unit: 'min⁻¹', tolerance: { relative: 0.05 } }
  const fraction: ExpectedQuantity = {
    value: 0.25,
    unit: '',
    tolerance: { relative: 0, absolute: 0.07 },
  }

  test('tankestrek som minus, og mellomrom etter fortegnet', () => {
    for (const text of ['–15 kJ/mol', '—15 kJ/mol', '- 15 kJ/mol', '− 15 kJ/mol', '-15 kJ mol–1']) {
      expect(checkQuantity(text, deltaG), text).toMatchObject({ correct: true })
    }
  })

  test('norsk tusenskille', () => {
    expect(parseQuantity('58 000 J/mol')).toEqual({ value: 58000, unitText: 'J/mol' })
    expect(parseQuantity('2 500 µM')).toEqual({ value: 2500, unitText: 'µM' })
    expect(parseQuantity('−352 900 J/mol')?.value).toBe(-352900)
    expect(checkQuantity('58 000 J/mol', big).correct).toBe(true)
    expect(checkQuantity('2 500 µM', km).correct).toBe(true)
    // Et tall og en enhet som begynner med et siffer blandes ikke sammen.
    expect(parseQuantity('10 1/min')).toEqual({ value: 10, unitText: '1/min' })
  })

  test('ledende desimaltegn og navnet på størrelsen foran tallet', () => {
    expect(parseQuantity(',97')?.value).toBe(0.97)
    expect(parseQuantity('.97')?.value).toBe(0.97)
    expect(parseQuantity('Km = 2,5 mM')).toEqual({ value: 2.5, unitText: 'mM' })
    expect(parseQuantity('Vmax=50 µM/min')?.value).toBe(50)
    expect(parseQuantity('ΔG = −15 kJ/mol')?.value).toBe(-15)
    expect(parseQuantity('Km er stor')).toBeNull()
    expect(parseQuantity(',')).toBeNull()
    expect(parseQuantity('- mM')).toBeNull()
  })

  test('enheter skrevet helt ut, og «pr» for «per»', () => {
    expect(checkQuantity('58 kJ/mole', big).correct).toBe(true)
    expect(checkQuantity('2,5 mmol/liter', km).correct).toBe(true)
    expect(checkQuantity('2,5 millimolar', km).correct).toBe(true)
    expect(checkQuantity('2500 mikromolar', km).correct).toBe(true)
    expect(checkQuantity('50 µM/minutt', vmax).correct).toBe(true)
    expect(checkQuantity('50 µM per minutt', vmax).correct).toBe(true)
    expect(checkQuantity('0,833 µM/sekund', vmax).correct).toBe(true)
    expect(checkQuantity('10 pr min', perTime).correct).toBe(true)
    expect(checkQuantity('10 pr. min', perTime).correct).toBe(true)
    expect(checkQuantity('10 per minutt', perTime).correct).toBe(true)
    expect(checkQuantity('10 min–1', perTime).correct).toBe(true)
    expect(checkQuantity('25 prosent', fraction).correct).toBe(true)
    expect(checkQuantity('0,24 Vmax', fraction).correct).toBe(true)
    expect(checkQuantity('24 % av Vmax', fraction).correct).toBe(true)
  })

  test('kelvin: navnet på enheten godtas, og tallet alene når feltet sier kelvin', () => {
    const kelvin: ExpectedQuantity = {
      value: 310,
      unit: 'K',
      tolerance: { relative: 0, absolute: 0.2 },
      unitOptional: true,
    }
    for (const text of ['310', '310 K', '310 kelvin', '310 °K', '310 Kelvin']) {
      expect(checkQuantity(text, kelvin).correct, text).toBe(true)
    }
    expect(checkQuantity('37 °C', kelvin)).toMatchObject({ correct: false, hint: 'celsius' })
    expect(checkQuantity('310 °C', kelvin)).toMatchObject({ correct: false, hint: 'celsius' })
    expect(checkQuantity('310 mM', kelvin).code).toBe('wrong-dimension')

    const part = quantity(generate('gibbs', 5), 'kelvin')
    expect(checkPart(part, '310').correct).toBe(true)
    expect(checkPart(part, '310 kelvin').correct).toBe(true)
    expect(checkPart(part, '37 °C').message).toMatch(/kelvin/)
    expect(checkPart(part, '37').message).toMatch(/273/)
  })
})

describe('tilbakemelding som passer til delspørsmålet', () => {
  test('avlesninger får «les av», utregninger får «regn»', () => {
    const iso = generate('isoenzymes', 1)
    const loose = quantity(iso, 'loose')
    expect(loose.source).toBe('figure')
    const wrong = loose.expected.value > 0.5 ? '0,1' : '0,9'
    expect(checkPart(loose, wrong).message).toMatch(/[Ll]es av/)
    expect(checkPart(loose, wrong).message).not.toMatch(/Regn/)

    const compare = quantity(generate('compare', 1), 'effA')
    expect(compare.source).toBe('calc')
    const off = `${norwegian(roundSig(compare.expected.value * 3, 3))} ${compare.expected.unit}`
    expect(checkPart(compare, off).message).toMatch(/Regn/)
  })

  test('en andel av Vmax over 1 er aldri riktig', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const part = quantity(generate('isoenzymes', seed), 'tight')
      expect(part.expected.value).toBeGreaterThan(0.95)
      for (const text of ['1,04', '1,01', '104 %']) {
        const result = checkPart(part, text)
        expect(result.correct, `isoenzymes #${seed}: ${text}`).toBe(false)
        expect(result.message).toMatch(/større enn 1/)
      }
      expect(checkPart(part, '1').correct).toBe(true)
      expect(checkPart(part, '100 %').correct).toBe(true)
    }
  })

  test('hvert feil alternativ får et hint om hva man skal se etter, uten fasiten', () => {
    for (const type of ['lb-modifier', 'compare', 'isoenzymes', 'gibbs', 'coupled'] as const) {
      for (const seed of SEEDS.slice(0, 40)) {
        const problem = generate(type, seed)
        for (const part of problem.parts) {
          if (part.kind !== 'choice') continue
          const right = part.options.find((option) => option.id === part.answer)
          for (const option of part.options) {
            const result = checkPart(part, option.id)
            const label = `${type} #${seed}: ${part.id} = ${option.id}`
            if (option.id === part.answer) {
              expect(result, label).toMatchObject({ correct: true })
              continue
            }
            expect(result.correct, label).toBe(false)
            expect(result.message, label).not.toMatch(/Se løsningen for begrunnelsen/)
            expect(result.message.length, label).toBeGreaterThan(40)
            // Hintet nevner alternativet som ble valgt, men ikke det riktige.
            if (right && part.options.length > 2) {
              const rest = result.message.toLowerCase().replaceAll(option.label.toLowerCase(), '')
              expect(rest, label).not.toContain(right.label.toLowerCase())
            }
          }
        }
      }
    }
  })
})

describe('tillegg som ikke er fra forelesningen, er merket i løsningen', () => {
  test('aktivatoren: forklaringen fra sensorveiledningen er merket, og merknaden følger med', () => {
    let activators = 0
    for (const seed of SEEDS.slice(0, 120)) {
      const problem = generate('lb-modifier', seed)
      if (choice(problem, 'type').answer !== 'affinity-activator') {
        // De forelagte typene har ingen slik merknad.
        expect(problem.solution.join(' '), `lb-modifier #${seed}`).not.toMatch(
          /Ikke fra forelesning/,
        )
        continue
      }
      activators += 1
      const line = problem.solution.find((entry) => /mulige forklaringer/i.test(entry))
      expect(line, `lb-modifier #${seed}`).toMatch(/^Ikke fra forelesning/)
      expect(problem.note, `lb-modifier #${seed}`).toMatch(/sensorveiledningen, ikke forelesningen/)
    }
    expect(activators).toBeGreaterThan(20)
  })

  test('merknaden til malen følger med oppgaven', () => {
    expect(generate('isoenzymes', 1).note).toMatch(/Ikke fra forelesning/)
    expect(generate('lb-read', 1).note).toBeNull()
  })
})

describe('ordlyd og tall i løsningene', () => {
  test('koblede reaksjoner: konklusjonen passer også når to trinn er ugunstige', () => {
    let threeSteps = 0
    for (const seed of SEEDS) {
      const problem = generate('coupled', seed)
      if (problem.truth.steps === 3) threeSteps += 1
      const verdict = problem.solution[problem.solution.length - 1]
      expect(verdict, `coupled #${seed}`).not.toMatch(/Den gunstige reaksjonen/)
    }
    expect(threeSteps).toBeGreaterThan(20)
  })

  test('ΔG: realistisk ΔS, og bare negative ledd står i parentes', () => {
    let opposing = 0
    let spontaneous = 0
    for (const seed of SEEDS) {
      const problem = generate('gibbs', seed)
      const label = `gibbs #${seed}`
      const { deltaH, deltaS, deltaG } = problem.truth
      expect(Math.abs(deltaS), label).toBeLessThanOrEqual(300)
      expect(Math.abs(deltaG), label).toBeLessThanOrEqual(300)
      // ΔH og −TΔS trekker hver sin vei når ΔH og ΔS har samme fortegn.
      if (Math.sign(deltaH) === Math.sign(deltaS)) opposing += 1
      const text = problem.solution.join(' ')
      expect(text, label).not.toMatch(/\(\d/)
      if (deltaS < 0) expect(text, label).toMatch(/\(−\d/)
      if (choice(problem, 'spontaneous').answer === 'yes') spontaneous += 1
    }
    expect(opposing / SEEDS.length).toBeGreaterThan(0.55)
    // Spontan og ikke spontan er omtrent like vanlige.
    expect(spontaneous / SEEDS.length).toBeGreaterThan(0.4)
    expect(spontaneous / SEEDS.length).toBeLessThan(0.6)
  })
})
