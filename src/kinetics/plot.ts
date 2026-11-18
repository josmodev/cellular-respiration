// Beskrivelsen av en graf (akser, serier, hjelpelinjer) som data, og regningen som
// trengs for å tegne den. Selve tegningen ligger i ui/Plot.svelte. Rene funksjoner.
import { decimalsFor, formatFixed, roundTo } from './format'

export interface Point {
  x: number
  y: number
}

export interface Axis {
  /** Størrelsen på aksen, f.eks. «1/[S]» eller «v₀». */
  label: string
  /** Enheten, f.eks. «µM⁻¹». Tom tekst = ingen enhet. */
  unit: string
  min: number
  max: number
  /** Avstand mellom rutenettlinjene som har tall. */
  major: number
  /** Antall ruter hver hovedrute er delt i (1 = ingen finere linjer). */
  subdivisions: number
}

export type Marker = 'circle' | 'square' | 'triangle' | 'none'

/** 1–3 er fargene --plot-1 til --plot-3. 0 er en nøytral, dempet strek (referanse). */
export type SeriesColor = 0 | 1 | 2 | 3

export interface Series {
  id: string
  label: string
  color: SeriesColor
  /** Form på målepunktene. Farge er aldri eneste kjennetegn. */
  marker: Marker
  dashed: boolean
  /** Streken, som punkter i aksenes enheter. Ligger innenfor aksene. */
  path: Point[]
  /** Målepunktene som tegnes med markør. */
  points: Point[]
}

/** Hjelpelinje eller merket punkt som hører til løsningen og først vises med den. */
export interface Guide {
  kind: 'horizontal' | 'vertical' | 'point'
  x?: number
  y?: number
  label: string
}

/** Loddrett referanselinje som er en del av oppgaven og alltid vises. */
export interface Reference {
  x: number
  label: string
}

export interface PlotSpec {
  kind: 'lineweaver-burk' | 'michaelis-menten'
  /** Kort beskrivelse til skjermlesere. */
  description: string
  x: Axis
  y: Axis
  series: Series[]
  guides: Guide[]
  references: Reference[]
}

export interface Tick {
  value: number
  major: boolean
  /** Tallet med desimalkomma. Bare for hovedlinjer. */
  label: string
}

/** Rutenettlinjene på en akse, fra min til max. */
export function axisTicks(axis: Axis): Tick[] {
  const step = axis.major / axis.subdivisions
  const decimals = decimalsFor(axis.major)
  const first = Math.ceil(roundTo(axis.min / step, 6))
  const last = Math.floor(roundTo(axis.max / step, 6))
  const ticks: Tick[] = []
  for (let i = first; i <= last; i++) {
    const major = i % axis.subdivisions === 0
    const value = roundTo(i * step, 9)
    ticks.push({ value, major, label: major ? formatFixed(value, decimals) : '' })
  }
  return ticks
}

/** Aksetittel med enhet: «1/[S] (µM⁻¹)». */
export function axisTitle(axis: Axis): string {
  return axis.unit ? `${axis.label} (${axis.unit})` : axis.label
}

/**
 * En rett linje y = slope · x + intercept, klippet til aksene. Starter ved venstre kant
 * eller der linjen krysser y = y.min, og slutter ved høyre kant eller toppen.
 */
export function clippedLine(slope: number, intercept: number, x: Axis, y: Axis): Point[] {
  const at = (px: number): number => slope * px + intercept
  let from = x.min
  let to = x.max
  if (slope > 0) {
    from = Math.max(from, (y.min - intercept) / slope)
    to = Math.min(to, (y.max - intercept) / slope)
  } else if (slope < 0) {
    from = Math.max(from, (y.max - intercept) / slope)
    to = Math.min(to, (y.min - intercept) / slope)
  }
  if (from >= to) return []
  return [
    { x: from, y: at(from) },
    { x: to, y: at(to) },
  ]
}

/**
 * En kurve som punkter. Punktene ligger tettere nær `from`, der metningskurver krummer
 * mest.
 */
export function sampleCurve(
  fn: (x: number) => number,
  from: number,
  to: number,
  count = 120,
): Point[] {
  const points: Point[] = []
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const x = from + (to - from) * t * t
    points.push({ x, y: fn(x) })
  }
  return points
}

/** Klipper en kurve mot toppen og bunnen av y-aksen, slik at streken ikke går utenfor. */
export function clipToAxis(points: readonly Point[], y: Axis): Point[] {
  return points.filter((point) => point.y >= y.min - 1e-9 && point.y <= y.max + 1e-9)
}

/** Lineær skala fra aksens enheter til piksler. */
export function scale(axis: Axis, from: number, to: number): (value: number) => number {
  const span = axis.max - axis.min
  return (value) => from + ((value - axis.min) / span) * (to - from)
}
