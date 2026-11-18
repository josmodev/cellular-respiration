// Tall og enheter slik de skrives i norsk tekst: desimalkomma og ekte minustegn.

const MINUS = '−'

/** Runder til `digits` gjeldende sifre. */
export function roundSig(value: number, digits: number): number {
  if (value === 0 || !Number.isFinite(value)) return value
  const magnitude = Math.floor(Math.log10(Math.abs(value)))
  const factor = Math.pow(10, digits - 1 - magnitude)
  return Math.round(value * factor) / factor
}

/** Runder til `decimals` desimaler uten flyttallsstøy (0,1 + 0,2 blir 0,3). */
export function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals)
  return Math.round((value + Number.EPSILON) * factor) / factor
}

/** Fast antall desimaler med desimalkomma: 0.5 → «0,50» for decimals = 2. */
export function formatFixed(value: number, decimals: number): string {
  const rounded = roundTo(value, decimals)
  const text = Math.abs(rounded).toFixed(decimals).replace('.', ',')
  return rounded < 0 ? `${MINUS}${text}` : text
}

/** Høyst `digits` gjeldende sifre, uten overflødige nuller: 6.6667 → «6,67», 10 → «10». */
export function formatNumber(value: number, digits = 3): string {
  const rounded = roundSig(value, digits)
  // toPrecision kan gi eksponentform for store tall. Number() gir vanlig skrivemåte.
  const text = String(Number(Math.abs(rounded).toPrecision(digits))).replace('.', ',')
  return rounded < 0 ? `${MINUS}${text}` : text
}

/** Som formatNumber, men alltid med fortegn: «+15» og «−30». */
export function formatSignedNumber(value: number, digits = 3): string {
  const text = formatNumber(value, digits)
  return value > 0 ? `+${text}` : text
}

/** Antall desimaler som trengs for å skrive et trinn på en akse (0,05 → 2). */
export function decimalsFor(step: number): number {
  for (let decimals = 0; decimals <= 6; decimals++) {
    if (Math.abs(roundTo(step, decimals) - step) < 1e-9) return decimals
  }
  return 6
}

/** Den inverse enheten til en akse i et Lineweaver–Burk-plott: «µM/min» → «min/µM». */
export function invertUnit(unit: string): string {
  const [top, bottom] = unit.split('/')
  return bottom ? `${bottom}/${top}` : `${top}⁻¹`
}

/** Fyller inn {navn} i en mal. En plassholder uten verdi er en feil i innholdet. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{([A-Za-z0-9]+)\}/g, (_, key: string) => {
    const value = values[key]
    if (value === undefined) throw new Error(`malen bruker «{${key}}», som generatoren ikke gir`)
    return value
  })
}

/** Plassholderne en mal bruker. */
export function placeholdersIn(template: string): string[] {
  return [...template.matchAll(/\{([A-Za-z0-9]+)\}/g)].map((match) => match[1])
}

/** Stor forbokstav, for tekst som settes først i en setning. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Hardt mellomrom mellom tall og enhet, så «5 µM» og «37 °C» ikke deles på to linjer. */
export function bindUnits(text: string): string {
  return text.replace(/(\d) (?=[µmMnkKJs°%])/g, '$1\u00a0')
}
