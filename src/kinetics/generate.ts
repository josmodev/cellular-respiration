// Oppgavegeneratorene. Hver tar en mal fra content/kinetics/exercises.yaml og et frø, og
// gir en ferdig oppgave med tall, figur, fasit og løsningsstikkord. Rene funksjoner: samme
// mal og frø gir alltid samme oppgave.
//
// Tallene velges fra rutenett, ikke fritt, slik at skjæringspunkter og halv Vmax alltid
// ligger på en linje i rutenettet og kan leses av som på papir.
//
// Tekst som forklarer biokjemi kommer fra malene. Her står bare spørsmålstekster,
// navn på akser og tilbakemelding på typiske regnefeil.
import {
  bindUnits,
  capitalize,
  fillTemplate as fillRaw,
  formatFixed,
  formatNumber,
  formatSignedNumber,
  invertUnit,
  roundSig,
  roundTo,
} from './format'
import {
  catalyticEfficiency,
  celsiusToKelvin,
  coupledDeltaG,
  gibbsEnergy,
  hillRate,
  isSpontaneous,
  lineweaverBurk,
  mmRate,
  type MmParams,
  paramsFromIntercepts,
} from './math'
import { type Axis, clippedLine, type Guide, type PlotSpec, sampleCurve, type Series } from './plot'
import type { ChoicePart, Problem, QuantityPart } from './problem'
import { createRng, type Rng } from './rng'
import type { Exercise, ExerciseOf, Modifier } from './schema'
import type { Tolerance, Trap } from './units'

/** Fyller inn en mal og holder tall og enhet sammen på linjen. */
function fillTemplate(template: string, values: Record<string, string>): string {
  return bindUnits(fillRaw(template, values))
}

/** Avlesning fra en rett linje i et rutenett: ±10 %. */
const READ_TOLERANCE: Tolerance = { relative: 0.1 }
/** Vmax anslått fra et platå som aldri helt nås. */
const PLATEAU_TOLERANCE: Tolerance = { relative: 0.1 }
/** Km lest av en krum kurve, via et anslag på Vmax. */
const CURVE_KM_TOLERANCE: Tolerance = { relative: 0.2 }
/** Utregninger fra oppgitte tall. */
const CALC_TOLERANCE: Tolerance = { relative: 0.03 }

/** Antall hovedruter fra origo til et skjæringspunkt. Alle ligger på en linje i rutenettet. */
const INTERCEPT_STEPS = [1, 1.5, 2, 2.5, 3, 4] as const
/** Rutestørrelser på aksene i et Lineweaver–Burk-plott. */
const LB_X_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1] as const
const LB_Y_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5] as const
/** Høyeste antall hovedruter i høyden før tallene på y-aksen blir for tette. */
const MAX_Y_MAJORS = 8

const SPONTANEOUS_OPTIONS = [
  { id: 'yes', label: 'Ja, spontan (eksergon)' },
  { id: 'no', label: 'Nei, ikke spontan (endergon)' },
]

function quantityPart(
  id: string,
  label: string,
  value: number,
  unit: string,
  tolerance: Tolerance,
  traps: Trap[] = [],
  digits = 3,
): QuantityPart {
  const answerText = unit ? `${formatNumber(value, digits)} ${unit}` : formatNumber(value, digits)
  // En felle som gir et tall fasiten godtar, er ingen felle.
  const margin = Math.max(Math.abs(value) * tolerance.relative, tolerance.absolute ?? 0) * 1.1
  const real = traps.filter((trap) => Math.abs(trap.value - value) > margin)
  return {
    kind: 'quantity',
    id,
    label,
    expected: { value, unit, tolerance, traps: real },
    answerText,
  }
}

function baseProblem(
  exercise: Exercise,
  seed: number,
): Omit<Problem, 'prompt' | 'parts' | 'solution'> {
  return {
    type: exercise.type,
    exerciseId: exercise.id,
    seed,
    title: exercise.title,
    week: exercise.week,
    plot: null,
    table: null,
    list: [],
    convention: exercise.convention ?? null,
    sources: exercise.review.sources,
    truth: {},
  }
}

/* ---------- Lineweaver–Burk ---------- */

interface LbLine {
  /** Hovedruter fra origo til skjæringen med x-aksen (på negativ side). */
  kx: number
  /** Hovedruter fra origo til skjæringen med y-aksen. */
  ky: number
}

interface LbFrame {
  x: Axis
  y: Axis
  /** 1/[S] for målepunktene. */
  measured: number[]
}

/** Hvor høyt den bratteste linjen når ved høyre kant, i hovedruter. */
function lbTop(lines: readonly LbLine[], positiveMajors: number): number {
  return Math.max(...lines.map((line) => line.ky * (1 + positiveMajors / line.kx)))
}

function lbFrame(
  lines: readonly LbLine[],
  positiveMajors: number,
  mx: number,
  my: number,
  concUnit: string,
  rateUnit: string,
): LbFrame {
  const leftMajors = Math.ceil(Math.max(...lines.map((line) => line.kx))) + 1
  const topMajors = Math.max(3, Math.ceil(lbTop(lines, positiveMajors) - 1e-9))
  const x: Axis = {
    label: '1/[S]',
    unit: invertUnit(concUnit),
    min: roundTo(-leftMajors * mx, 9),
    max: roundTo(positiveMajors * mx, 9),
    major: mx,
    subdivisions: 2,
  }
  const y: Axis = {
    label: '1/v₀',
    unit: invertUnit(rateUnit),
    min: 0,
    max: roundTo(topMajors * my, 9),
    major: my,
    subdivisions: 2,
  }
  const measured = [0.5, 1, 2, 3, 4, 5]
    .filter((steps) => steps <= positiveMajors)
    .map((steps) => roundTo(steps * mx, 9))
  return { x, y, measured }
}

function lbParams(line: LbLine, mx: number, my: number): MmParams {
  return paramsFromIntercepts(-line.kx * mx, line.ky * my)
}

function lbSeries(
  id: string,
  label: string,
  color: 1 | 2,
  params: MmParams,
  frame: LbFrame,
): Series {
  const { slope, yIntercept } = lineweaverBurk(params)
  const points = frame.measured
    .map((x) => ({ x, y: slope * x + yIntercept }))
    .filter((point) => point.y <= frame.y.max + 1e-9)
  return {
    id,
    label,
    color,
    marker: color === 1 ? 'circle' : 'square',
    dashed: false,
    path: clippedLine(slope, yIntercept, frame.x, frame.y),
    points,
  }
}

function lbGuides(params: MmParams, suffix: string): Guide[] {
  const { xIntercept, yIntercept } = lineweaverBurk(params)
  const xText = formatNumber(xIntercept, 3)
  const yText = formatNumber(yIntercept, 3)
  return [
    { kind: 'point', x: 0, y: yIntercept, label: `1/Vmax${suffix} = ${yText}` },
    { kind: 'point', x: xIntercept, y: 0, label: `−1/Km${suffix} = ${xText}` },
  ]
}

/**
 * To linjer kan dele et skjæringspunkt. Da merkes punktet én gang, uten «(uten)» og
 * «(med)», i stedet for med to tekster oppå hverandre.
 */
function mergeGuides(guides: readonly Guide[]): Guide[] {
  const merged: Guide[] = []
  for (const guide of guides) {
    const same = merged.find(
      (other) =>
        other.kind === guide.kind &&
        Math.abs((other.x ?? 0) - (guide.x ?? 0)) < 1e-9 &&
        Math.abs((other.y ?? 0) - (guide.y ?? 0)) < 1e-9,
    )
    if (same) same.label = same.label.replace(/ \((uten|med)\)/, '')
    else merged.push({ ...guide })
  }
  return merged
}

function kmTraps(params: MmParams): Trap[] {
  const { xIntercept } = lineweaverBurk(params)
  return [
    {
      value: Math.abs(xIntercept),
      message:
        'Dette er avstanden fra origo til skjæringen med x-aksen, altså 1/Km. Km er den inverse verdien.',
    },
  ]
}

function vmaxTraps(params: MmParams): Trap[] {
  return [
    {
      value: 1 / params.vmax,
      message: 'Dette er skjæringen med y-aksen, altså 1/Vmax. Vmax er den inverse verdien.',
    },
  ]
}

/** Velger rutestørrelser slik at Km og Vmax havner i et realistisk område. */
function pickLbSteps(rng: Rng, lines: readonly LbLine[]): { mx: number; my: number } {
  const fits = (step: number, counts: number[], low: number, high: number): boolean =>
    counts.every((count) => {
      const value = 1 / (count * step)
      return value >= low && value <= high
    })
  const xSteps = LB_X_STEPS.filter((step) =>
    fits(
      step,
      lines.map((line) => line.kx),
      0.25,
      100,
    ),
  )
  const ySteps = LB_Y_STEPS.filter((step) =>
    fits(
      step,
      lines.map((line) => line.ky),
      1,
      100,
    ),
  )
  return { mx: rng.pick(xSteps), my: rng.pick(ySteps) }
}

function generateLbRead(exercise: ExerciseOf<'lb-read'>, seed: number): Problem {
  const rng = createRng(seed)
  const context = rng.pick(exercise.contexts)

  const candidates: { line: LbLine; positive: number }[] = []
  for (const kx of INTERCEPT_STEPS) {
    for (const ky of INTERCEPT_STEPS) {
      for (const positive of [3, 4, 5]) {
        const top = lbTop([{ kx, ky }], positive)
        if (top >= 3 && top <= MAX_Y_MAJORS) candidates.push({ line: { kx, ky }, positive })
      }
    }
  }
  const { line, positive } = rng.pick(candidates)
  const { mx, my } = pickLbSteps(rng, [line])
  const frame = lbFrame([line], positive, mx, my, context.concentration, context.rate)
  const params = lbParams(line, mx, my)
  const { xIntercept, yIntercept } = lineweaverBurk(params)

  const values = {
    enzyme: context.enzyme,
    substrate: context.substrate,
    concUnit: context.concentration,
    rateUnit: context.rate,
    xUnit: frame.x.unit,
    yUnit: frame.y.unit,
    xInt: formatNumber(xIntercept),
    yInt: formatNumber(yIntercept),
    km: formatNumber(params.km),
    vmax: formatNumber(params.vmax),
  }

  return {
    ...baseProblem(exercise, seed),
    prompt: fillTemplate(exercise.prompt, values),
    plot: {
      kind: 'lineweaver-burk',
      description: `Lineweaver–Burk-plott med én rett linje. ${frame.x.label} langs x-aksen og ${frame.y.label} langs y-aksen.`,
      x: frame.x,
      y: frame.y,
      series: [lbSeries('line', 'Målinger', 1, params, frame)],
      guides: lbGuides(params, ''),
      references: [],
    },
    parts: [
      quantityPart('km', 'Km', params.km, context.concentration, READ_TOLERANCE, kmTraps(params)),
      quantityPart('vmax', 'Vmax', params.vmax, context.rate, READ_TOLERANCE, vmaxTraps(params)),
    ],
    solution: exercise.solution.map((line) => fillTemplate(line, values)),
    truth: { km: params.km, vmax: params.vmax, xIntercept, yIntercept },
  }
}

function generateLbModifier(
  exercise: ExerciseOf<'lb-modifier'>,
  seed: number,
  modifiers: readonly Modifier[],
): Problem {
  const rng = createRng(seed)
  const context = rng.pick(exercise.contexts)
  // Bare typer som er forelest eller brukt på eksamen. Læreboktillegg hører til lekeplassen.
  const usable = modifiers.filter((modifier) => modifier.origin !== 'extra')
  if (usable.length === 0) throw new Error('ingen hemmere eller aktivatorer å lage oppgave av')
  const modifier = rng.pick(usable)
  const positive = rng.pick([3, 4])

  // To linjer som enten deler skjæringen med y-aksen eller med x-aksen.
  const pairs: { without: LbLine; with: LbLine }[] = []
  for (const a of INTERCEPT_STEPS) {
    for (const b of INTERCEPT_STEPS) {
      if (b / a < 1.5) continue
      for (const shared of INTERCEPT_STEPS) {
        // a < b. `near` krysser x-aksen nærmest origo (høyest Km), `far` lengst unna.
        const near: LbLine = { kx: a, ky: shared }
        const far: LbLine = { kx: b, ky: shared }
        const low: LbLine = { kx: shared, ky: a }
        const high: LbLine = { kx: shared, ky: b }
        let pair: { without: LbLine; with: LbLine }
        if (modifier.model === 'competitive') pair = { without: far, with: near }
        else if (modifier.model === 'k-activator') pair = { without: near, with: far }
        else if (modifier.model === 'non-competitive') pair = { without: low, with: high }
        else continue
        const top = lbTop([pair.without, pair.with], positive)
        if (top >= 3 && top <= MAX_Y_MAJORS) pairs.push(pair)
      }
    }
  }
  if (pairs.length === 0) {
    throw new Error(`kan ikke tegne et Lineweaver–Burk-plott for modellen «${modifier.model}»`)
  }
  const pair = rng.pick(pairs)
  const lines = [pair.without, pair.with]
  const { mx, my } = pickLbSteps(rng, lines)
  const frame = lbFrame(lines, positive, mx, my, context.concentration, context.rate)
  const without = lbParams(pair.without, mx, my)
  const withModifier = lbParams(pair.with, mx, my)
  const lb0 = lineweaverBurk(without)
  const lb1 = lineweaverBurk(withModifier)

  const values = {
    enzyme: context.enzyme,
    substrate: context.substrate,
    modifier: context.modifier,
    concUnit: context.concentration,
    rateUnit: context.rate,
    xUnit: frame.x.unit,
    yUnit: frame.y.unit,
    xInt0: formatNumber(lb0.xIntercept),
    yInt0: formatNumber(lb0.yIntercept),
    km0: formatNumber(without.km),
    vmax0: formatNumber(without.vmax),
    xInt1: formatNumber(lb1.xIntercept),
    yInt1: formatNumber(lb1.yIntercept),
    km1: formatNumber(withModifier.km),
    vmax1: formatNumber(withModifier.vmax),
    verdict: modifier.name.nb,
  }

  const typePart: ChoicePart = {
    kind: 'choice',
    id: 'type',
    label: `Hva er ${context.modifier}?`,
    options: usable.map((candidate) => ({
      id: candidate.id,
      label: capitalize(candidate.name.nb),
    })),
    answer: modifier.id,
  }

  return {
    ...baseProblem(exercise, seed),
    prompt: fillTemplate(exercise.prompt, values),
    plot: {
      kind: 'lineweaver-burk',
      description: `Lineweaver–Burk-plott med to rette linjer, uten og med ${context.modifier}.`,
      x: frame.x,
      y: frame.y,
      series: [
        lbSeries('without', `Uten ${context.modifier}`, 1, without, frame),
        lbSeries('with', `Med ${context.modifier}`, 2, withModifier, frame),
      ],
      guides: mergeGuides([...lbGuides(without, ' (uten)'), ...lbGuides(withModifier, ' (med)')]),
      references: [],
    },
    parts: [
      quantityPart(
        'km0',
        `Km uten ${context.modifier}`,
        without.km,
        context.concentration,
        READ_TOLERANCE,
        kmTraps(without),
      ),
      quantityPart(
        'vmax0',
        `Vmax uten ${context.modifier}`,
        without.vmax,
        context.rate,
        READ_TOLERANCE,
        vmaxTraps(without),
      ),
      quantityPart(
        'km1',
        `Km med ${context.modifier}`,
        withModifier.km,
        context.concentration,
        READ_TOLERANCE,
        kmTraps(withModifier),
      ),
      quantityPart(
        'vmax1',
        `Vmax med ${context.modifier}`,
        withModifier.vmax,
        context.rate,
        READ_TOLERANCE,
        vmaxTraps(withModifier),
      ),
      typePart,
    ],
    solution: [
      ...exercise.solution.map((line) => fillTemplate(line, values)),
      ...modifier.keywords.map(bindUnits),
    ],
    sources: [...exercise.review.sources, ...modifier.review.sources],
    truth: {
      km0: without.km,
      vmax0: without.vmax,
      km1: withModifier.km,
      vmax1: withModifier.vmax,
    },
  }
}

/* ---------- Michaelis–Menten ---------- */

/** Rutenett for kurven: Km ligger alltid én fin rute inn, og aksen går til 20 · Km. */
const MM_LAYOUTS = [
  { majorPerKm: 5, subdivisions: 5, majors: 4, kms: [0.1, 0.2, 1, 2, 4, 10, 20] },
  { majorPerKm: 2, subdivisions: 2, majors: 10, kms: [0.25, 0.5, 1, 2.5, 5, 10, 25] },
  { majorPerKm: 4, subdivisions: 4, majors: 5, kms: [0.25, 0.5, 2.5, 5, 25, 50] },
] as const
const MM_Y_STEPS = [1, 2, 5, 10, 20, 25, 50] as const
const MM_Y_MAJORS = [4, 5, 6, 8] as const
const TABLE_KMS = [0.2, 0.5, 1, 2, 5, 10, 20, 50] as const
const TABLE_VMAXES = [10, 20, 25, 40, 50, 60, 80, 100, 120, 150, 200] as const

function halfVmaxTrap(params: MmParams): Trap[] {
  return [
    {
      value: params.vmax / 2,
      message:
        'Dette er ½ Vmax, som er en hastighet. Km er substratkonsentrasjonen som gir denne hastigheten.',
    },
  ]
}

function generateMmRead(exercise: ExerciseOf<'mm-read'>, seed: number): Problem {
  const rng = createRng(seed)
  const context = rng.pick(exercise.contexts)
  const asTable = rng.chance(0.4)
  const base = baseProblem(exercise, seed)

  if (asTable) {
    const params: MmParams = { km: rng.pick(TABLE_KMS), vmax: rng.pick(TABLE_VMAXES) }
    const multipliers = [0.1, 0.2, 0.5, 1, 2, 5, 10, 50, 100, 1000]
    const rows = multipliers.map((multiplier) => {
      const s = roundSig(params.km * multiplier, 3)
      return [formatNumber(s, 3), formatNumber(mmRate(params, s), 3)]
    })
    const values = {
      enzyme: context.enzyme,
      substrate: context.substrate,
      concUnit: context.concentration,
      rateUnit: context.rate,
      vmax: formatNumber(params.vmax),
      half: formatNumber(params.vmax / 2),
      km: formatNumber(params.km),
    }
    return {
      ...base,
      prompt: fillTemplate(exercise.promptTable, values),
      table: {
        caption: 'Starthastighet ved ulike substratkonsentrasjoner',
        columns: [`[S] (${context.concentration})`, `v₀ (${context.rate})`],
        rows,
      },
      parts: [
        quantityPart('vmax', 'Vmax', params.vmax, context.rate, PLATEAU_TOLERANCE),
        quantityPart(
          'km',
          'Km',
          params.km,
          context.concentration,
          READ_TOLERANCE,
          halfVmaxTrap(params),
        ),
      ],
      solution: exercise.solution.map((line) => fillTemplate(line, values)),
      truth: { km: params.km, vmax: params.vmax, table: 1 },
    }
  }

  const layout = rng.pick(MM_LAYOUTS)
  const km = rng.pick(layout.kms)
  const yMajors = rng.pick(MM_Y_MAJORS)
  const my = rng.pick(MM_Y_STEPS)
  const params: MmParams = { km, vmax: yMajors * my }
  const x: Axis = {
    label: '[S]',
    unit: context.concentration,
    min: 0,
    max: roundTo(km * layout.majorPerKm * layout.majors, 9),
    major: roundTo(km * layout.majorPerKm, 9),
    subdivisions: layout.subdivisions,
  }
  const y: Axis = {
    label: 'v₀',
    unit: context.rate,
    min: 0,
    max: (yMajors + 1) * my,
    major: my,
    subdivisions: 2,
  }
  const measured = [1, 2, 4, 8, 12, 16, 20].map((multiple) => {
    const s = roundTo(km * multiple, 9)
    return { x: s, y: mmRate(params, s) }
  })
  const values = {
    enzyme: context.enzyme,
    substrate: context.substrate,
    concUnit: context.concentration,
    rateUnit: context.rate,
    vmax: formatNumber(params.vmax),
    half: formatNumber(params.vmax / 2),
    km: formatNumber(params.km),
  }
  const plot: PlotSpec = {
    kind: 'michaelis-menten',
    description: `Michaelis–Menten-kurve: ${y.label} mot ${x.label}. Kurven stiger bratt og flater ut.`,
    x,
    y,
    series: [
      {
        id: 'curve',
        label: 'Målinger',
        color: 1,
        marker: 'circle',
        dashed: false,
        path: sampleCurve((s) => mmRate(params, s), 0, x.max),
        points: measured,
      },
    ],
    guides: [
      { kind: 'horizontal', y: params.vmax, label: `Vmax ≈ ${values.vmax}` },
      { kind: 'horizontal', y: params.vmax / 2, label: `½ Vmax = ${values.half}` },
      { kind: 'vertical', x: params.km, label: `Km ≈ ${values.km}` },
    ],
    references: [],
  }
  return {
    ...base,
    prompt: fillTemplate(exercise.prompt, values),
    plot,
    parts: [
      quantityPart('vmax', 'Vmax', params.vmax, context.rate, PLATEAU_TOLERANCE),
      quantityPart(
        'km',
        'Km',
        params.km,
        context.concentration,
        CURVE_KM_TOLERANCE,
        halfVmaxTrap(params),
      ),
    ],
    solution: exercise.solution.map((line) => fillTemplate(line, values)),
    truth: { km: params.km, vmax: params.vmax, table: 0 },
  }
}

/* ---------- affinitet og katalytisk effektivitet ---------- */

const COMPARE_KMS = [0.5, 1, 2, 4, 5, 8, 10, 20, 25, 40, 50, 100] as const
const COMPARE_VMAXES = [5, 10, 20, 25, 40, 50, 80, 100, 200] as const

/** Enheten til Vmax/Km når begge har samme konsentrasjonsenhet: per tid. */
function efficiencyUnit(rateUnit: string): string {
  return `${rateUnit.split('/')[1]}⁻¹`
}

function generateCompare(exercise: ExerciseOf<'compare'>, seed: number): Problem {
  const rng = createRng(seed)
  const context = rng.pick(exercise.contexts)

  let a: MmParams = { km: 1, vmax: 10 }
  let b: MmParams = { km: 10, vmax: 50 }
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidateA: MmParams = { km: rng.pick(COMPARE_KMS), vmax: rng.pick(COMPARE_VMAXES) }
    const candidateB: MmParams = { km: rng.pick(COMPARE_KMS), vmax: rng.pick(COMPARE_VMAXES) }
    const kmRatio = Math.max(candidateA.km, candidateB.km) / Math.min(candidateA.km, candidateB.km)
    const effA = catalyticEfficiency(candidateA)
    const effB = catalyticEfficiency(candidateB)
    const effRatio = Math.max(effA, effB) / Math.min(effA, effB)
    if (kmRatio >= 2 && effRatio >= 1.5 && effRatio <= 100 && candidateA.vmax !== candidateB.vmax) {
      a = candidateA
      b = candidateB
      break
    }
  }
  const effA = catalyticEfficiency(a)
  const effB = catalyticEfficiency(b)
  const unit = efficiencyUnit(context.rate)
  const affinityWinner = a.km < b.km ? 'a' : 'b'
  const efficiencyWinner = effA > effB ? 'a' : 'b'
  const name = (which: string): string => (which === 'a' ? context.a : context.b)
  const other = (which: string): string => (which === 'a' ? context.b : context.a)

  const values = {
    intro: context.intro,
    a: context.a,
    b: context.b,
    concUnit: context.concentration,
    rateUnit: context.rate,
    effUnit: unit,
    kmA: formatNumber(a.km),
    kmB: formatNumber(b.km),
    vmaxA: formatNumber(a.vmax),
    vmaxB: formatNumber(b.vmax),
    effA: formatNumber(effA),
    effB: formatNumber(effB),
    affinityWinner: capitalize(name(affinityWinner)),
    affinityLoser: other(affinityWinner),
    kmWinner: formatNumber(Math.min(a.km, b.km)),
    kmLoser: formatNumber(Math.max(a.km, b.km)),
    efficiencyWinner: capitalize(name(efficiencyWinner)),
    efficiencyLoser: other(efficiencyWinner),
    ratio: formatNumber(Math.max(effA, effB) / Math.min(effA, effB), 2),
  }
  const options = [
    { id: 'a', label: capitalize(context.a) },
    { id: 'b', label: capitalize(context.b) },
  ]
  const inverted = (params: MmParams): Trap[] => [
    {
      value: params.km / params.vmax,
      message: 'Du har regnet Km/Vmax. Katalytisk effektivitet er Vmax/Km.',
    },
  ]

  return {
    ...baseProblem(exercise, seed),
    prompt: fillTemplate(exercise.prompt, values),
    table: {
      caption: 'Kinetiske konstanter',
      columns: ['', `Km (${context.concentration})`, `Vmax (${context.rate})`],
      rows: [
        [capitalize(context.a), values.kmA, values.vmaxA],
        [capitalize(context.b), values.kmB, values.vmaxB],
      ],
    },
    parts: [
      {
        kind: 'choice',
        id: 'affinity',
        label: 'Hvilken har høyest affinitet for substratet?',
        options,
        answer: affinityWinner,
      },
      quantityPart(
        'effA',
        `Katalytisk effektivitet for ${context.a}`,
        effA,
        unit,
        CALC_TOLERANCE,
        inverted(a),
      ),
      quantityPart(
        'effB',
        `Katalytisk effektivitet for ${context.b}`,
        effB,
        unit,
        CALC_TOLERANCE,
        inverted(b),
      ),
      {
        kind: 'choice',
        id: 'efficiency',
        label: 'Hvilken er katalytisk mest effektiv?',
        options,
        answer: efficiencyWinner,
      },
    ],
    solution: exercise.solution.map((line) => fillTemplate(line, values)),
    truth: { kmA: a.km, kmB: b.km, vmaxA: a.vmax, vmaxB: b.vmax, effA, effB },
  }
}

/* ---------- heksokinase og glukokinase ---------- */

type IsoenzymeCurve = ExerciseOf<'isoenzymes'>['enzymes'][number]

/** Hastigheten som andel av Vmax. */
function fractionOfVmax(enzyme: IsoenzymeCurve, s: number): number {
  if (enzyme.curve === 'sigmoid') {
    return hillRate({ vmax: 1, k05: enzyme.km, n: enzyme.hill ?? 1 }, s)
  }
  return mmRate({ vmax: 1, km: enzyme.km }, s)
}

function generateIsoenzymes(exercise: ExerciseOf<'isoenzymes'>, seed: number): Problem {
  const rng = createRng(seed)
  const fasting = rng.pick(exercise.fasting)
  const fed = rng.pick(exercise.fed)
  const [first, second] = exercise.enzymes
  // Høyest affinitet = lavest Km. Den andre er den som følger substratkonsentrasjonen.
  const tight = first.km <= second.km ? first : second
  const loose = tight === first ? second : first

  const at = (enzyme: IsoenzymeCurve, s: number): number => fractionOfVmax(enzyme, s)
  const change = (enzyme: IsoenzymeCurve): number => at(enzyme, fed) - at(enzyme, fasting)
  const mostChanged = change(tight) > change(loose) ? tight : loose
  // Hvilket av de to nivåene den løst bindende skal leses av ved, varierer.
  const readLooseAt = rng.chance(0.5) ? fed : fasting

  const x: Axis = {
    label: '[glukose]',
    unit: exercise.unit,
    min: 0,
    max: 20,
    major: 5,
    subdivisions: 5,
  }
  // Aksen går til 1,2 slik at kurven som er mettet, ikke ligger i kanten av grafen.
  const y: Axis = { label: 'v₀/Vmax', unit: '', min: 0, max: 1.2, major: 0.2, subdivisions: 2 }
  const curve = (enzyme: IsoenzymeCurve, color: 1 | 2): Series => ({
    id: enzyme.id,
    label: capitalize(enzyme.name.nb),
    color,
    marker: 'none',
    dashed: color === 2,
    path: sampleCurve((s) => at(enzyme, s), 0, x.max, 240),
    points: [],
  })

  const fraction = (value: number): string => formatFixed(value, 2)
  const values = {
    unit: exercise.unit,
    fasting: formatNumber(fasting),
    fed: formatNumber(fed),
    kmHexokinase: formatNumber(tight.km),
    kmGlucokinase: formatNumber(loose.km),
    hexFasting: fraction(at(tight, fasting)),
    hexFed: fraction(at(tight, fed)),
    glucoFasting: fraction(at(loose, fasting)),
    glucoFed: fraction(at(loose, fed)),
  }
  const options = [
    { id: first.id, label: capitalize(first.name.nb) },
    { id: second.id, label: capitalize(second.name.nb) },
  ]
  const fractionTolerance: Tolerance = { relative: 0, absolute: 0.07 }
  const percentTrap = (value: number): Trap[] => [
    {
      value: value * 100,
      message: 'Skriv andelen som desimaltall mellom 0 og 1, eller med prosenttegn.',
    },
  ]
  const level = (s: number): string =>
    `${formatNumber(s)} ${exercise.unit} (${s === fed ? 'etter måltid' : 'faste'})`

  return {
    ...baseProblem(exercise, seed),
    prompt: fillTemplate(exercise.prompt, values),
    plot: {
      kind: 'michaelis-menten',
      description: `To kurver for hastighet som andel av Vmax mot glukosekonsentrasjon: ${first.name.nb} og ${second.name.nb}.`,
      x,
      y,
      series: [curve(first, 1), curve(second, 2)],
      guides: [
        { kind: 'point', x: fasting, y: at(tight, fasting), label: fraction(at(tight, fasting)) },
        {
          kind: 'point',
          x: readLooseAt,
          y: at(loose, readLooseAt),
          label: fraction(at(loose, readLooseAt)),
        },
      ],
      references: [
        { x: fasting, label: 'faste' },
        { x: fed, label: 'etter måltid' },
      ],
    },
    parts: [
      {
        kind: 'choice',
        id: 'affinity',
        label: 'Hvilket enzym har høyest affinitet for glukose?',
        options,
        answer: tight.id,
      },
      quantityPart(
        'tight',
        `Andel av Vmax for ${tight.name.nb} ved ${level(fasting)}`,
        roundTo(at(tight, fasting), 2),
        '',
        fractionTolerance,
        percentTrap(at(tight, fasting)),
        2,
      ),
      quantityPart(
        'loose',
        `Andel av Vmax for ${loose.name.nb} ved ${level(readLooseAt)}`,
        roundTo(at(loose, readLooseAt), 2),
        '',
        fractionTolerance,
        percentTrap(at(loose, readLooseAt)),
        2,
      ),
      {
        kind: 'choice',
        id: 'responsive',
        label:
          'Hvilket enzym øker hastigheten mest når blodglukosen stiger fra faste til etter måltid?',
        options,
        answer: mostChanged.id,
      },
    ],
    solution: exercise.solution.map((line) => fillTemplate(line, values)),
    truth: {
      fasting,
      fed,
      tightFasting: at(tight, fasting),
      looseRead: at(loose, readLooseAt),
      readAt: readLooseAt,
    },
  }
}

/* ---------- ΔG = ΔH − TΔS ---------- */

function generateGibbs(exercise: ExerciseOf<'gibbs'>, seed: number): Problem {
  const rng = createRng(seed)
  const kelvin = celsiusToKelvin(exercise.temperatureC, exercise.kelvinOffset)

  let deltaH = 148
  let deltaS = 800
  for (let attempt = 0; attempt < 200; attempt++) {
    const signH = rng.chance(0.5) ? 1 : -1
    const signS = rng.chance(0.5) ? 1 : -1
    const candidateH = signH * rng.int(5, 200)
    const candidateS = signS * rng.int(5, 80) * 10
    const result = gibbsEnergy(candidateH, candidateS, kelvin)
    if (Math.abs(result) >= 5 && Math.abs(result) <= 400) {
      deltaH = candidateH
      deltaS = candidateS
      break
    }
  }
  const deltaG = roundTo(gibbsEnergy(deltaH, deltaS, kelvin), 2)
  const tds = roundTo((kelvin * deltaS) / 1000, 2)
  const spontaneous = isSpontaneous(deltaG)

  const values = {
    dH: formatNumber(deltaH, 4),
    dS: formatNumber(deltaS, 4),
    dSkJ: formatNumber(deltaS / 1000, 4),
    tC: formatNumber(exercise.temperatureC),
    tK: formatNumber(kelvin, 4),
    offset: formatNumber(exercise.kelvinOffset, 4),
    tds: formatNumber(tds, 5),
    dG: formatNumber(deltaG, 5),
  }
  const traps: Trap[] = [
    {
      value: deltaH - kelvin * deltaS,
      message: 'ΔS står i J, mens ΔH står i kJ. Del ΔS på 1000 før du regner.',
    },
    {
      value: deltaH - (exercise.temperatureC * deltaS) / 1000,
      message: `Du har brukt ${values.tC} °C. T skal stå i kelvin: ${values.tK} K.`,
    },
    {
      value: deltaH + (kelvin * deltaS) / 1000,
      message: 'Sjekk fortegnet: ΔG = ΔH − TΔS, og fortegnet til ΔS skal være med.',
    },
  ]

  return {
    ...baseProblem(exercise, seed),
    prompt: fillTemplate(exercise.prompt, values),
    parts: [
      quantityPart(
        'kelvin',
        'Temperaturen i kelvin',
        kelvin,
        'K',
        { relative: 0, absolute: 0.2 },
        [],
        4,
      ),
      quantityPart(
        'deltaG',
        'ΔG',
        deltaG,
        'kJ/mol',
        // Rom for 273,15 i stedet for 273, og for avrunding underveis.
        { relative: 0.005, absolute: 0.5 },
        traps,
        5,
      ),
      {
        kind: 'choice',
        id: 'spontaneous',
        label: `Er reaksjonen spontan ved ${values.tC} °C?`,
        options: SPONTANEOUS_OPTIONS,
        answer: spontaneous ? 'yes' : 'no',
      },
    ],
    solution: [
      ...exercise.solution.map((line) => fillTemplate(line, values)),
      fillTemplate(spontaneous ? exercise.verdicts.negative : exercise.verdicts.positive, values),
    ],
    truth: { deltaH, deltaS, kelvin, deltaG },
  }
}

/* ---------- koblede reaksjoner ---------- */

function generateCoupled(exercise: ExerciseOf<'coupled'>, seed: number): Problem {
  const rng = createRng(seed)
  let steps: { equation: string; deltaG: number }[]
  let unit: string
  let net: string
  let sources = exercise.review.sources
  let fromLecture = 0

  if (rng.chance(0.3)) {
    const set = rng.pick(exercise.sets)
    steps = set.steps
    unit = set.unit
    net = set.net
    sources = [set.source]
    fromLecture = 1
  } else {
    const count = rng.chance(0.7) ? 2 : 3
    unit = exercise.generic.unit
    net = exercise.generic.nets[count - 2]
    const decimals = rng.chance(0.5) ? 1 : 0
    const magnitude = (low: number, high: number): number =>
      roundTo(low + rng.next() * (high - low), decimals)
    let values: number[] = []
    for (let attempt = 0; attempt < 200; attempt++) {
      values = [magnitude(5, 45), -magnitude(5, 60)]
      if (count === 3) values.push((rng.chance(0.5) ? 1 : -1) * magnitude(3, 25))
      if (Math.abs(coupledDeltaG(values)) >= 1) break
    }
    steps = values.map((deltaG, index) => ({ equation: exercise.generic.steps[index], deltaG }))
  }

  const sum = roundTo(coupledDeltaG(steps.map((step) => step.deltaG)), 2)
  const spontaneous = isSpontaneous(sum)
  const signed = (value: number): string => formatSignedNumber(value, 4)
  const values = {
    terms: steps.map((step) => `(${signed(step.deltaG)})`).join(' + '),
    sum: signed(sum),
    unit,
    net,
  }
  const traps: Trap[] = [
    {
      value: steps.reduce((total, step) => total + Math.abs(step.deltaG), 0),
      message: 'Fortegnene skal være med når ΔG-verdiene legges sammen.',
    },
  ]

  return {
    ...baseProblem(exercise, seed),
    prompt: fillTemplate(exercise.prompt, values),
    list: steps.map((step) => ({
      text: step.equation,
      value: `ΔG = ${signed(step.deltaG)} ${unit}`,
    })),
    parts: [
      quantityPart(
        'sum',
        'ΔG for totalreaksjonen',
        sum,
        unit,
        { relative: 0.002, absolute: 0.06 },
        traps,
        4,
      ),
      {
        kind: 'choice',
        id: 'spontaneous',
        label: 'Er totalreaksjonen spontan?',
        options: SPONTANEOUS_OPTIONS,
        answer: spontaneous ? 'yes' : 'no',
      },
    ],
    solution: [
      ...exercise.solution.map((line) => fillTemplate(line, values)),
      fillTemplate(spontaneous ? exercise.verdicts.negative : exercise.verdicts.positive, values),
    ],
    sources,
    truth: { sum, steps: steps.length, fromLecture },
  }
}

/* ---------- inngang ---------- */

/** Lager én oppgave fra en mal og et frø. `modifiers` trengs for oppgaver med hemmer. */
export function generateProblem(
  exercise: Exercise,
  seed: number,
  modifiers: readonly Modifier[],
): Problem {
  switch (exercise.type) {
    case 'lb-read':
      return generateLbRead(exercise, seed)
    case 'lb-modifier':
      return generateLbModifier(exercise, seed, modifiers)
    case 'mm-read':
      return generateMmRead(exercise, seed)
    case 'compare':
      return generateCompare(exercise, seed)
    case 'isoenzymes':
      return generateIsoenzymes(exercise, seed)
    case 'gibbs':
      return generateGibbs(exercise, seed)
    case 'coupled':
      return generateCoupled(exercise, seed)
  }
}
