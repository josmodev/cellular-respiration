// Tolking og kontroll av svar med tall og enhet: «2,5 mM», «0.0025 M», «10 µM/min»,
// «10 uM min-1», «−100 kJ/mol». Rene funksjoner.
//
// En enhet regnes om til en faktor mot grunnenhetene (mol, liter, sekund, joule, kelvin)
// og en dimensjon (eksponenten for hver grunnenhet). To svar er like når dimensjonen er
// den samme og tallene stemmer etter omregning. Slik godtas 2500 µM for 2,5 mM, mens
// «10 µM» avvises som svar på en hastighet.

/** Eksponenter for mol, liter, sekund, joule og kelvin. */
export type Dims = readonly [number, number, number, number, number]

export interface Unit {
  /** Tallet i denne enheten ganget med faktoren gir verdien i grunnenhetene. */
  factor: number
  dims: Dims
  /**
   * Satt når enheten bare ble forstått ved å se bort fra store og små bokstaver
   * («mm» for mM). Inneholder riktig skrivemåte.
   */
  corrected?: string
}

const NONE: Dims = [0, 0, 0, 0, 0]

interface BaseUnit {
  factor: number
  dims: Dims
  prefixable: boolean
}

const BASE_UNITS: Record<string, BaseUnit> = {
  M: { factor: 1, dims: [1, -1, 0, 0, 0], prefixable: true },
  mol: { factor: 1, dims: [1, 0, 0, 0, 0], prefixable: true },
  L: { factor: 1, dims: [0, 1, 0, 0, 0], prefixable: true },
  l: { factor: 1, dims: [0, 1, 0, 0, 0], prefixable: true },
  s: { factor: 1, dims: [0, 0, 1, 0, 0], prefixable: true },
  sek: { factor: 1, dims: [0, 0, 1, 0, 0], prefixable: false },
  sec: { factor: 1, dims: [0, 0, 1, 0, 0], prefixable: false },
  min: { factor: 60, dims: [0, 0, 1, 0, 0], prefixable: false },
  h: { factor: 3600, dims: [0, 0, 1, 0, 0], prefixable: false },
  t: { factor: 3600, dims: [0, 0, 1, 0, 0], prefixable: false },
  time: { factor: 3600, dims: [0, 0, 1, 0, 0], prefixable: false },
  J: { factor: 1, dims: [0, 0, 0, 1, 0], prefixable: true },
  cal: { factor: 4.184, dims: [0, 0, 0, 1, 0], prefixable: true },
  K: { factor: 1, dims: [0, 0, 0, 0, 1], prefixable: false },
  '%': { factor: 0.01, dims: NONE, prefixable: false },
}

/**
 * Enheter skrevet helt ut, slik de står i forelesningene («KJ/ mole») eller i en setning
 * («per minutt»). Store og små bokstaver spiller ingen rolle for hele ord.
 */
const WORD_UNITS: Record<string, BaseUnit> = {
  mole: BASE_UNITS.mol,
  molar: BASE_UNITS.M,
  millimolar: { ...BASE_UNITS.M, factor: 1e-3 },
  mikromolar: { ...BASE_UNITS.M, factor: 1e-6 },
  nanomolar: { ...BASE_UNITS.M, factor: 1e-9 },
  liter: BASE_UNITS.L,
  litre: BASE_UNITS.L,
  sekund: BASE_UNITS.s,
  sekunder: BASE_UNITS.s,
  minutt: BASE_UNITS.min,
  minutter: BASE_UNITS.min,
  timer: BASE_UNITS.h,
  kelvin: BASE_UNITS.K,
  prosent: BASE_UNITS['%'],
}

/** «u» godtas som µ, siden µ er tungvint å skrive. */
const PREFIXES: Record<string, number> = {
  k: 1e3,
  m: 1e-3,
  µ: 1e-6,
  u: 1e-6,
  n: 1e-9,
  p: 1e-12,
}

const SUPERSCRIPTS: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁻': '-',
  '⁺': '+',
}

/** Hevede tegn blir vanlige, og minustegn og tankestreker (vanlige på telefon) blir bindestrek. */
function plainDigits(text: string): string {
  return text
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, (char) => SUPERSCRIPTS[char] ?? char)
    .replace(/[−–—]/g, '-')
}

function multiply(a: Dims, b: Dims, power: number): Dims {
  return [
    a[0] + b[0] * power,
    a[1] + b[1] * power,
    a[2] + b[2] * power,
    a[3] + b[3] * power,
    a[4] + b[4] * power,
  ]
}

export function sameDims(a: Dims, b: Dims): boolean {
  return a.every((value, index) => value === b[index])
}

export function isDimensionless(dims: Dims): boolean {
  return sameDims(dims, NONE)
}

interface Symbol {
  factor: number
  dims: Dims
  /** Riktig skrivemåte når symbolet bare ble forstått uten hensyn til store og små bokstaver. */
  corrected?: string
}

function exactSymbol(text: string): Symbol | null {
  const base = BASE_UNITS[text]
  if (base) return { factor: base.factor, dims: base.dims }
  const prefix = PREFIXES[text[0]]
  const rest = BASE_UNITS[text.slice(1)]
  if (prefix !== undefined && rest?.prefixable) {
    return { factor: prefix * rest.factor, dims: rest.dims }
  }
  return null
}

/** Alle skrivemåter som finnes, med riktig bruk av store og små bokstaver. */
const CANONICAL_SPELLINGS: readonly string[] = [
  ...Object.keys(BASE_UNITS),
  ...Object.entries(BASE_UNITS)
    .filter(([, base]) => base.prefixable)
    .flatMap(([name]) => ['k', 'm', 'µ', 'n', 'p'].map((prefix) => `${prefix}${name}`)),
]

function lookupSymbol(text: string): Symbol | null {
  const exact = exactSymbol(text)
  if (exact) return exact
  const word = WORD_UNITS[text.toLowerCase()]
  if (word) return { factor: word.factor, dims: word.dims }
  // «mm», «um» og «kj» er nesten sikkert mM, µM og kJ. Godta, men si fra.
  const wanted = text.toLowerCase().replace(/^u(?=.)/, 'µ')
  const spelling = CANONICAL_SPELLINGS.find((candidate) => candidate.toLowerCase() === wanted)
  if (!spelling) return null
  const found = exactSymbol(spelling)
  return found ? { ...found, corrected: spelling } : null
}

/**
 * Tolker en enhet. Tom tekst er «ingen enhet» (dimensjonsløs). Returnerer null når
 * teksten ikke er en kjent enhet.
 *
 * Skrivemåter som godtas: «µM/min», «µM min⁻¹», «µM·min-1», «µM per min», «µM pr. minutt»,
 * «kJ/mol», «J/(mol·K)», «/min», «1/s», «°K». En skråstrek gjelder resten av uttrykket
 * (eller resten av parentesen), så «J/mol K» leses som J/(mol·K).
 */
export function parseUnit(input: string): Unit | null {
  let text = plainDigits(input.trim())
    .replace(/μ/g, 'µ')
    .replace(/\b(?:per|pr)\b\.?/gi, '/')
    .replace(/[·•*×.°]/g, ' ')
    .trim()
  // «min -1» og «min^-1» skrives sammen før oppdelingen.
  text = text.replace(/\s*\^\s*/g, '^').replace(/([A-Za-zµ])\s+(-\d)/g, '$1$2')

  const tokens = text.match(/[A-Za-zµ%]+(?:\^?[+-]?\d+)?|[/()]|\d+/g) ?? []
  if (tokens.join('') !== text.replace(/\s+/g, '')) return null

  let factor = 1
  let dims: Dims = NONE
  let corrected = false
  const spelled: string[] = []

  // Én ramme per parentesnivå. `base` er fortegnet utenfor (+1 teller, −1 nevner), og
  // `inverted` settes av en skråstrek og gjelder ut rammen.
  const frames = [{ base: 1, inverted: false }]
  let expectsFactor = false

  for (const token of tokens) {
    const frame = frames[frames.length - 1]
    const sign = frame.inverted ? -frame.base : frame.base
    if (token === '/') {
      frame.inverted = true
      expectsFactor = true
      spelled.push('/')
      continue
    }
    if (token === '(') {
      frames.push({ base: sign, inverted: false })
      spelled.push('(')
      continue
    }
    if (token === ')') {
      if (frames.length === 1 || expectsFactor) return null
      frames.pop()
      spelled.push(')')
      continue
    }
    expectsFactor = false
    if (/^\d+$/.test(token)) {
      // «1/min»: tallet 1 er bare en plassholder for telleren.
      if (token !== '1') return null
      spelled.push('1')
      continue
    }
    const match = /^([A-Za-zµ%]+?)(?:\^?([+-]?\d+))?$/.exec(token)
    if (!match) return null
    const symbol = lookupSymbol(match[1])
    if (!symbol) return null
    const exponent = match[2] === undefined ? 1 : Number(match[2])
    if (exponent === 0) return null
    const power = sign * exponent
    factor *= Math.pow(symbol.factor, power)
    dims = multiply(dims, symbol.dims, power)
    if (symbol.corrected) corrected = true
    spelled.push(`${symbol.corrected ?? match[1]}${match[2] === undefined ? '' : `^${match[2]}`}`)
  }
  if (frames.length > 1 || expectsFactor) return null

  const unit: Unit = { factor, dims }
  if (corrected) {
    unit.corrected = spelled
      .join(' ')
      .replace(/\s*\/\s*/g, '/')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
  }
  return unit
}

export interface Quantity {
  value: number
  /** Teksten etter tallet, slik den ble skrevet. Tom når det ikke står noen enhet. */
  unitText: string
}

/** Navnet på størrelsen foran svaret: «Km = 2,5 mM», «ΔG: −15 kJ/mol». */
const LEADING_NAME = /^[^\d=:]{1,14}[=:]\s*/
/**
 * Fortegn (gjerne med mellomrom etter), heltallsdel med eller uten tusenskille
 * («58 000»), og desimaler. «,97» godtas som 0,97.
 */
const NUMBER =
  /^(?:ca\.?|omtrent|≈|~|=)?\s*([+-]?\s?(?:\d{1,3}(?:[ \u00a0\u2009\u202f]\d{3})+(?!\d)|\d+)?(?:[.,]\d+)?)/i
const POWER_OF_TEN = /^\s*(?:[x×·*]\s*10\s*\^?\s*([+-]?\d+)|e([+-]?\d+))/i

/** Skiller tallet fra enheten. Godtar desimalkomma og desimalpunktum. Null = ikke et tall. */
export function parseQuantity(input: string): Quantity | null {
  const text = plainDigits(input.trim()).replace(LEADING_NAME, '')
  const match = NUMBER.exec(text)
  if (!match || !/\d/.test(match[1])) return null
  let value = Number(match[1].replace(/\s/g, '').replace(',', '.'))
  let rest = text.slice(match[0].length)
  const power = POWER_OF_TEN.exec(rest)
  if (power) {
    value *= Math.pow(10, Number(power[1] ?? power[2]))
    rest = rest.slice(power[0].length)
  }
  if (!Number.isFinite(value)) return null
  return { value, unitText: rest.trim() }
}

/* ---------- kontroll av svar ---------- */

export interface Tolerance {
  /** Andel av fasitverdien, f.eks. 0,1 for ±10 %. */
  relative: number
  /** Minste slingringsmonn, i fasitens enhet. */
  absolute?: number
}

/** En typisk feil: svaret er riktig regnet ut fra en gal avlesning eller et glemt steg. */
export interface Trap {
  /** Tallet studenten da ville skrevet (uten hensyn til enhet). */
  value: number
  /** Hva som har gått galt, i klartekst. */
  message: string
  /**
   * Fellen slår til uansett fortegn. Brukes for avlesninger fra en akse, der −1/Km gjerne
   * skrives med minustegnet fra aksen.
   */
  anySign?: boolean
}

export interface ExpectedQuantity {
  value: number
  /** Fasitens enhet, f.eks. «mM» eller «µM/min». Tom tekst = tall uten enhet. */
  unit: string
  tolerance: Tolerance
  traps?: readonly Trap[]
  /**
   * Tallet godtas uten enhet. Bare for felt der ledeteksten selv nevner enheten
   * («Temperaturen i kelvin»).
   */
  unitOptional?: boolean
  /** Meldingen når svaret har den inverse enheten, f.eks. aksens enhet i et Lineweaver–Burk-plott. */
  inverseMessage?: string
  /** Høyeste verdi som gir mening, i fasitens enhet. Et svar over grensen er aldri riktig. */
  max?: { value: number; message: string }
}

export type QuantityCode =
  | 'correct'
  | 'empty'
  | 'not-a-number'
  | 'missing-unit'
  | 'unknown-unit'
  | 'wrong-dimension'
  | 'wrong-value'

export interface QuantityResult {
  correct: boolean
  code: QuantityCode
  /** Riktig skrivemåte når enheten ble godtatt til tross for feil bruk av store og små bokstaver. */
  corrected?: string
  /** Mer presis tilbakemelding når feilen er gjenkjent. */
  hint?: 'prefix' | 'sign' | 'trap' | 'inverse' | 'celsius' | 'limit'
  /** Teksten fra fellen eller grensen som slo til (hint = 'trap' eller 'limit'). */
  trapMessage?: string
  /** Hva slags størrelse svaret hadde, når dimensjonen var feil. */
  answeredKind?: string
}

function within(answer: number, expected: number, tolerance: Tolerance): boolean {
  const margin = Math.max(Math.abs(expected) * tolerance.relative, tolerance.absolute ?? 0)
  return Math.abs(answer - expected) <= margin + 1e-12
}

/** Hva slags størrelse en dimensjon er, til tilbakemeldingen «du har oppgitt en …». */
export function kindOfDims(dims: Dims): string {
  const key = dims.join(',')
  switch (key) {
    case '0,0,0,0,0':
      return 'et tall uten enhet'
    case '1,-1,0,0,0':
      return 'en konsentrasjon'
    case '1,-1,-1,0,0':
      return 'en konsentrasjon per tid'
    case '1,0,-1,0,0':
      return 'en stoffmengde per tid'
    case '1,0,0,0,0':
      return 'en stoffmengde'
    case '0,0,-1,0,0':
      return 'en størrelse per tid'
    case '0,0,1,0,0':
      return 'en tid'
    case '-1,0,0,1,0':
      return 'en energi per mol'
    case '0,0,0,1,0':
      return 'en energi'
    case '0,0,0,0,1':
      return 'en temperatur'
    case '-1,1,0,0,0':
      return 'en invers konsentrasjon'
    default:
      return 'en annen type størrelse'
  }
}

const TEMPERATURE: Dims = [0, 0, 0, 0, 1]
const CELSIUS = /^(?:°\s?C|C|celsius|grader(?:\s+celsius)?|grader\s+C)$/i
/** «Vmax» etter en andel: «0,24 Vmax», «24 % av Vmax», «0,24 · Vmax». */
const VMAX_SUFFIX = /\s*(?:av\s+|[·*x×]\s*)?V\s?max$/i

/** Kontrollerer et svar mot fasit: tall, enhet, dimensjon og verdi innenfor toleransen. */
export function checkQuantity(input: string, expected: ExpectedQuantity): QuantityResult {
  if (input.trim() === '') return { correct: false, code: 'empty' }
  const quantity = parseQuantity(input)
  if (!quantity) return { correct: false, code: 'not-a-number' }

  const expectedUnit = parseUnit(expected.unit)
  if (!expectedUnit) throw new Error(`fasiten har en ukjent enhet: «${expected.unit}»`)

  const needsUnit = !isDimensionless(expectedUnit.dims)
  // En andel kan skrives «0,24 Vmax» eller «24 % av Vmax».
  const unitText = needsUnit ? quantity.unitText : quantity.unitText.replace(VMAX_SUFFIX, '')
  const bare = unitText === ''
  if (bare && needsUnit && !expected.unitOptional) return { correct: false, code: 'missing-unit' }

  if (sameDims(expectedUnit.dims, TEMPERATURE) && CELSIUS.test(unitText)) {
    return {
      correct: false,
      code: 'wrong-dimension',
      hint: 'celsius',
      answeredKind: 'en temperatur i grader celsius',
    }
  }

  const unit = bare ? expectedUnit : parseUnit(unitText)
  if (!unit) return { correct: false, code: 'unknown-unit' }
  if (!sameDims(unit.dims, expectedUnit.dims)) {
    const result: QuantityResult = {
      correct: false,
      code: 'wrong-dimension',
      answeredKind: kindOfDims(unit.dims),
    }
    // Den inverse enheten: svaret er lest rett av en akse som viser 1/størrelsen.
    const inverse =
      !isDimensionless(unit.dims) &&
      unit.dims.every((exponent, index) => exponent === -expectedUnit.dims[index])
    if (inverse) result.hint = 'inverse'
    return result
  }

  // Sammenlign i fasitens enhet, slik at toleransen betyr det samme uansett prefiks.
  const answer = (quantity.value * unit.factor) / expectedUnit.factor
  const aboveMax = expected.max !== undefined && answer > expected.max.value + 1e-9
  if (!aboveMax && within(answer, expected.value, expected.tolerance)) {
    const result: QuantityResult = { correct: true, code: 'correct' }
    if (unit.corrected) result.corrected = unit.corrected
    return result
  }

  const result: QuantityResult = { correct: false, code: 'wrong-value' }
  const trap = expected.traps?.find((candidate) =>
    candidate.anySign
      ? within(Math.abs(quantity.value), Math.abs(candidate.value), { relative: 0.05 })
      : within(quantity.value, candidate.value, { relative: 0.05 }),
  )
  if (trap) {
    result.hint = 'trap'
    result.trapMessage = trap.message
  } else if (aboveMax && expected.max) {
    result.hint = 'limit'
    result.trapMessage = expected.max.message
  } else if (within(-answer, expected.value, expected.tolerance)) {
    result.hint = 'sign'
  } else if (
    [1e3, 1e-3, 1e6, 1e-6].some((scale) =>
      within(answer * scale, expected.value, expected.tolerance),
    )
  ) {
    result.hint = 'prefix'
  }
  return result
}
