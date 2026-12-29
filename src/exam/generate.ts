// Tallene i regneoppgavene. Et frø gir alltid samme oppgave. Teksten, formlene i ord og
// løsningen står i content/exam/tasks/; her velges bare tall som går opp, og svaret regnes ut.
import { fillTemplate, formatNumber } from '../kinetics/format'
import { parseQuantity } from '../kinetics/units'
import { createRng, type Rng } from '../kinetics/rng'
import type { Calculation, GeneticCode, TaskOf } from './schema'

export type Answer =
  /** Et tall. `unit` er enheten svaret skal stå i, og vises ved feltet. */
  | { kind: 'number'; value: number; unit: string }
  /** Aminosyrer, i ett- eller trebokstavskode. */
  | { kind: 'peptide'; one: string; three: string }
  | { kind: 'option'; options: string[]; correct: string }

export interface Problem {
  prompt: string
  solution: string[]
  answer: Answer
  /** Sekvensen, når oppgaven har en. */
  sequence?: string
}

interface Draft {
  values: Record<string, string>
  answer: Answer
  sequence?: string
}

/** Plassholderne hver oppgave kan bruke i teksten. */
export const PLACEHOLDERS: Readonly<Record<Calculation, readonly string[]>> = {
  'dose-volume': ['weight', 'dose', 'mass', 'mw', 'conc', 'gl', 'answer'],
  'raise-level': ['from', 'to', 'volume', 'missing', 'mw', 'mass', 'stock', 'answer'],
  'mass-for-solution': ['conc', 'volume', 'mw', 'moles', 'answer'],
  'mass-to-molar': ['mass', 'kda', 'mw', 'gl', 'answer'],
  amount: ['mass', 'mw', 'answer'],
  dilution: ['conc', 'mw', 'volume', 'target', 'gl', 'factor', 'answer'],
  gibbs: ['dh', 'ds', 'celsius', 'kelvin', 'tds', 'answer', 'verdict'],
  nernst: ['ion', 'out', 'in', 'answer'],
  'carrier-frequency': ['n', 'q', 'p', 'answer'],
  'carrier-child': ['n', 'q', 'carrier', 'answer'],
  heritability: ['mz', 'dz', 'answer'],
  'protein-length': ['bases', 'codons', 'answer'],
  translate: ['answer', 'three', 'stop'],
  'point-mutation': ['from', 'to', 'aaFrom', 'aaTo', 'answer'],
}

const num = (value: number, digits = 3) => formatNumber(value, digits)
const number = (value: number, unit: string): Answer => ({ kind: 'number', value, unit })

/** kodon → trebokstavskode, eller null for stopp. */
function codonTable(code: GeneticCode): Map<string, { one: string; three: string } | null> {
  const out = new Map<string, { one: string; three: string } | null>()
  for (const acid of code.aminoAcids) for (const codon of acid.codons) out.set(codon, acid)
  for (const codon of code.stop) out.set(codon, null)
  return out
}

/** Leser fra det første startkodonet til et stoppkodon, eller til sekvensen er slutt. */
export function translate(
  sequence: string,
  code: GeneticCode,
): { one: string; three: string; stop: string | null } {
  const table = codonTable(code)
  const start = sequence.indexOf(code.start)
  const acids: { one: string; three: string }[] = []
  let stop: string | null = null
  for (let i = start; start >= 0 && i + 3 <= sequence.length; i += 3) {
    const codon = sequence.slice(i, i + 3)
    const acid = table.get(codon)
    if (!acid) {
      stop = codon
      break
    }
    acids.push(acid)
  }
  return {
    one: acids.map((acid) => acid.one).join(''),
    three: acids.map((acid) => acid.three).join('-'),
    stop,
  }
}

const MUTATIONS = { silent: 'stille (silent)', missense: 'missense', nonsense: 'nonsense' } as const

function draft(calculation: Calculation, rng: Rng, code: GeneticCode): Draft {
  switch (calculation) {
    case 'dose-volume': {
      const weight = rng.int(5, 10) * 10
      const dose = rng.pick([0.1, 0.2, 0.5])
      const mw = rng.pick([200, 400, 500, 1000, 2000])
      const conc = rng.pick([5, 10, 20])
      const gl = (conc / 1000) * mw
      const mass = weight * dose
      const answer = mass / gl
      return {
        values: {
          weight: num(weight),
          dose: num(dose),
          mass: num(mass),
          mw: num(mw, 4),
          conc: num(conc),
          gl: num(gl),
          answer: num(answer),
        },
        answer: number(answer, 'ml'),
      }
    }
    case 'raise-level': {
      const from = rng.pick([5, 10, 20, 30])
      const to = from + rng.pick([40, 60, 80])
      const volume = 5
      const mw = rng.pick([250, 300, 400, 500])
      const stock = rng.pick([50, 100, 200])
      const missing = (to - from) * volume
      const mass = (missing * mw) / 1000
      const answer = mass / stock
      return {
        values: {
          from: num(from),
          to: num(to),
          volume: num(volume),
          missing: num(missing),
          mw: num(mw),
          mass: num(mass),
          stock: num(stock),
          answer: num(answer),
        },
        answer: number(answer, 'ml'),
      }
    }
    case 'mass-for-solution': {
      const conc = rng.pick([50, 100, 150, 200, 250])
      const volume = rng.pick([0.25, 0.5, 2])
      const mw = rng.pick([58, 74, 180])
      const moles = (conc / 1000) * volume
      return {
        values: {
          conc: num(conc),
          volume: num(volume),
          mw: num(mw),
          moles: num(moles),
          answer: num(moles * mw),
        },
        answer: number(moles * mw, 'g'),
      }
    }
    case 'mass-to-molar': {
      const mass = rng.pick([20, 50, 100, 200, 500])
      const kda = rng.pick([20, 25, 50, 100])
      return {
        values: {
          mass: num(mass),
          kda: num(kda),
          mw: `${num(kda)} 000`,
          gl: num(mass / 1e6, 2),
          answer: num(mass / kda),
        },
        answer: number(mass / kda, 'nM'),
      }
    }
    case 'amount': {
      const mass = rng.pick([10, 20, 25, 50, 100])
      const mw = rng.pick([200, 250, 400, 500])
      const answer = (mass / mw) * 1000
      return {
        values: { mass: num(mass), mw: num(mw), answer: num(answer) },
        answer: number(answer, 'µmol'),
      }
    }
    case 'dilution': {
      const factor = rng.pick([2, 3, 4, 5])
      const target = rng.pick([1, 2, 3])
      const mw = rng.pick([200, 400, 500])
      const volume = rng.pick([50, 100, 200])
      const gl = target * factor
      return {
        values: {
          conc: num((gl / mw) * 1000),
          mw: num(mw),
          volume: num(volume),
          target: num(target),
          gl: num(gl),
          factor: num(factor),
          answer: num(volume * (factor - 1)),
        },
        answer: number(volume * (factor - 1), 'ml'),
      }
    }
    case 'gibbs': {
      const celsius = rng.pick([27, 37])
      const kelvin = celsius + 273
      const ds = rng.pick([200, 400, 500, 800, 1000])
      const tds = (kelvin * ds) / 1000
      const answer = rng.pick([-1, 1]) * rng.pick([20, 50, 80, 100])
      return {
        values: {
          dh: num(tds + answer, 4),
          ds: num(ds, 4),
          celsius: num(celsius),
          kelvin: num(kelvin),
          tds: num(tds, 4),
          answer: num(answer),
          verdict: answer < 0 ? 'spontan' : 'ikke spontan',
        },
        answer: number(answer, 'kJ/mol'),
      }
    }
    case 'nernst': {
      const [ion, outside, inside] = rng.pick([
        ['K⁺', rng.pick([3, 4, 5, 8]), rng.pick([130, 140, 150])],
        ['Na⁺', rng.pick([140, 145, 150]), rng.pick([10, 12, 15])],
      ] as const)
      const answer = 61.5 * Math.log10(outside / inside)
      return {
        values: { ion, out: num(outside), in: num(inside), answer: num(answer) },
        answer: number(answer, 'mV'),
      }
    }
    case 'carrier-frequency':
    case 'carrier-child': {
      const root = rng.pick([20, 40, 50, 60, 80, 100])
      const q = 1 / root
      const carrier = 2 * (1 - q) * q * 100
      const child = (2 / 3) * (carrier / 100) * 0.25 * 100
      const answer = calculation === 'carrier-child' ? child : carrier
      return {
        values: {
          n: `${root * root}`.replace(/(\d)(?=(\d{3})+$)/g, '$1 '),
          q: num(q),
          p: num(1 - q),
          carrier: num(carrier, 2),
          answer: num(answer, 2),
        },
        answer: number(answer, '%'),
      }
    }
    case 'heritability': {
      const dz = rng.int(3, 8) * 5
      const mz = dz + rng.int(2, 8) * 5
      return {
        values: { mz: num(mz), dz: num(dz), answer: num(2 * (mz - dz)) },
        answer: number(2 * (mz - dz), '%'),
      }
    }
    case 'protein-length': {
      const answer = rng.int(12, 60) * 10 + rng.int(0, 9)
      return {
        values: { bases: num((answer + 1) * 3, 4), codons: num(answer + 1), answer: num(answer) },
        answer: number(answer, 'aminosyrer'),
      }
    }
    case 'translate': {
      const length = rng.int(4, 6)
      let sequence: string
      // Foran startkodonet står noen baser som ikke lager et nytt AUG.
      do {
        const leader = Array.from({ length: rng.int(4, 8) }, () => rng.pick(['A', 'C', 'G', 'U']))
        const codons = Array.from({ length }, () => rng.pick(rng.pick(code.aminoAcids).codons))
        const stop = rng.pick(code.stop)
        sequence =
          leader.join('') + code.start + codons.join('') + stop + rng.pick(['GC', 'AAU', 'C'])
      } while (translate(sequence, code).one.length !== length + 1)
      const { one, three, stop } = translate(sequence, code)
      return {
        values: { answer: one, three, stop: stop ?? '' },
        answer: { kind: 'peptide', one, three },
        sequence: `5′-${sequence}-3′`,
      }
    }
    case 'point-mutation': {
      const table = codonTable(code)
      const wanted = rng.pick(['silent', 'missense', 'nonsense'] as const)
      const all: { from: string; to: string }[] = []
      for (const [from, acid] of table) {
        if (!acid || from === code.start) continue
        for (let at = 0; at < 3; at += 1) {
          for (const base of ['A', 'C', 'G', 'U']) {
            const to = from.slice(0, at) + base + from.slice(at + 1)
            const after = table.get(to)
            if (to === from || after === undefined) continue
            const type =
              after === null ? 'nonsense' : after.one === acid.one ? 'silent' : 'missense'
            if (type === wanted) all.push({ from, to })
          }
        }
      }
      const { from, to } = rng.pick(all)
      return {
        values: {
          from,
          to,
          aaFrom: table.get(from)?.three ?? '',
          aaTo: table.get(to)?.three ?? 'stopp',
          answer: MUTATIONS[wanted],
        },
        answer: { kind: 'option', options: Object.values(MUTATIONS), correct: MUTATIONS[wanted] },
      }
    }
  }
}

export function makeProblem(task: TaskOf<'calculate'>, seed: number, code: GeneticCode): Problem {
  const made = draft(task.calculation, createRng(seed), code)
  const out: Problem = {
    prompt: fillTemplate(task.prompt, made.values),
    solution: task.solution.map((line) => fillTemplate(line, made.values)),
    answer: made.answer,
  }
  if (made.sequence) out.sequence = made.sequence
  return out
}

/** Fasiten som tekst. */
export function answerText(answer: Answer): string {
  if (answer.kind === 'number') return `${num(answer.value)} ${answer.unit}`
  return answer.kind === 'peptide' ? `${answer.three} (${answer.one})` : answer.correct
}

const plainUnit = (unit: string) =>
  unit
    .toLowerCase()
    .replace(/[μµ]/g, 'u')
    .replace(/\s/g, '')
    .replace(/^milliliter$/, 'ml')

export type Verdict = 'right' | 'wrong' | 'unreadable' | 'unit'

/** Retter et svar. Tall godtas med 3 % avvik, for avrunding underveis. */
export function checkAnswer(input: string, answer: Answer): Verdict {
  if (answer.kind === 'option') return input === answer.correct ? 'right' : 'wrong'
  if (answer.kind === 'peptide') {
    const letters = input.toUpperCase().replace(/[^A-Z]/g, '')
    if (letters === '') return 'unreadable'
    const three = answer.three.toUpperCase().replace(/-/g, '')
    return letters === answer.one || letters === three ? 'right' : 'wrong'
  }
  const read = parseQuantity(input)
  if (!read) return 'unreadable'
  if (read.unitText !== '' && plainUnit(read.unitText) !== plainUnit(answer.unit)) return 'unit'
  return Math.abs(read.value - answer.value) <= Math.abs(answer.value) * 0.03 + 1e-9
    ? 'right'
    : 'wrong'
}
