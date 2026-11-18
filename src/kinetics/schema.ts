// Skjema for innholdet til «Kinetikk»: begrepskort (content/concepts/), hemmere og
// aktivatorer (content/kinetics/modifiers.yaml) og oppgavemaler
// (content/kinetics/exercises.yaml).
//
// Samme regler som i src/model/schema.ts: typene hentes med z.infer, og alle objekter er
// z.strictObject, slik at en skrivefeil i en YAML-nøkkel gir feil.
import { z } from 'zod'
import { Id, Name, Review, SourceRef } from '../model/schema'

const Nb = z.string().min(1)

/** Moduluke i blokken (10–30), aldri kalenderuke. */
const Week = z.number().int().min(10).max(30)

/* ---------- begrepskort ---------- */

export const CONCEPT_GROUPS = [
  'enzymes',
  'kinetics',
  'inhibition',
  'regulation',
  'thermodynamics',
] as const
export type ConceptGroup = (typeof CONCEPT_GROUPS)[number]

export const Concept = z.strictObject({
  id: Id,
  term: Name,
  group: z.enum(CONCEPT_GROUPS),
  week: Week,
  /** Kort definisjon med egne ord. */
  definition: Nb,
  /** Stikkord i sensorveiledning-stil: det et kort svar bør inneholde. */
  keywords: z.array(Nb).min(1),
  /** Hvor forelesningen forenkler eller avviker, og det som ikke er forelest. */
  lectureNote: Nb.optional(),
  review: Review,
})
export type Concept = z.infer<typeof Concept>

/* ---------- hemmere og aktivatorer ---------- */

/** Regnemodellene i math.ts. */
export const MODIFIER_MODELS = [
  'competitive',
  'non-competitive',
  'uncompetitive',
  'k-activator',
] as const
export type ModifierModel = (typeof MODIFIER_MODELS)[number]

export const EFFECTS = ['increases', 'decreases', 'unchanged'] as const
export type Effect = (typeof EFFECTS)[number]

export const Modifier = z.strictObject({
  id: Id,
  name: Name,
  model: z.enum(MODIFIER_MODELS),
  role: z.enum(['inhibitor', 'activator']),
  /** lecture = forelest, exam = brukt på eksamen, extra = læreboktillegg (bare lekeplassen). */
  origin: z.enum(['lecture', 'exam', 'extra']),
  /** Hva som skjer med tilsynelatende Km og Vmax. Testes mot regnemodellen. */
  km: z.enum(EFFECTS),
  vmax: z.enum(EFFECTS),
  bindingSite: Nb,
  /** Hvordan typen kjennes igjen i et Lineweaver–Burk-plott. */
  plotSignature: Nb,
  /** Løsningsstikkord som legges til i oppgaver med denne typen. */
  keywords: z.array(Nb).min(1),
  review: Review,
})
export type Modifier = z.infer<typeof Modifier>

/* ---------- oppgavemaler ---------- */

export const CONCENTRATION_UNITS = ['µM', 'mM'] as const
export const RATE_UNITS = ['µM/min', 'µM/s', 'mM/min', 'µmol/min', 'nmol/min'] as const

const Context = z.strictObject({
  enzyme: Nb,
  substrate: Nb,
  concentration: z.enum(CONCENTRATION_UNITS),
  rate: z.enum(RATE_UNITS),
})

const ModifierContext = Context.extend({ modifier: Nb })

/** Katalytisk effektivitet krever at hastigheten er konsentrasjon per tid. */
const CompareContext = z.strictObject({
  intro: Nb,
  a: Nb,
  b: Nb,
  concentration: z.enum(CONCENTRATION_UNITS),
  rate: z.enum(['µM/min', 'µM/s', 'mM/min']),
})

const base = {
  id: Id,
  title: Nb,
  summary: Nb,
  week: Week,
  /** Oppgaveteksten, med plassholdere i krøllparentes. */
  prompt: Nb,
  /** Løsningsstikkord, med plassholdere. */
  solution: z.array(Nb).min(1),
  /** Merknad om konvensjoner og avvik. Vises sammen med løsningen. */
  convention: Nb.optional(),
  /**
   * Hint til flervalgsdelene, vist når svaret er feil: id-en til delen → tekst. Hintet
   * peker på hva man skal se etter, uten å si hva som er riktig. For typevalget i
   * «lb-modifier» er teksten en mal med {choice} og {signature} for alternativet som
   * ble valgt.
   */
  hints: z.record(z.string(), Nb).optional(),
  review: Review,
}

const Verdicts = z.strictObject({ negative: Nb, positive: Nb })

const IsoenzymeCurve = z.strictObject({
  id: Id,
  name: Name,
  /** Km i enheten som står i `unit`. */
  km: z.number().positive(),
  curve: z.enum(['hyperbolic', 'sigmoid']),
  /** Hill-koeffisient. Bare for sigmoide kurver, og bare til tegningen. */
  hill: z.number().positive().optional(),
  tissues: Nb,
})

const CoupledStep = z.strictObject({ equation: Nb, deltaG: z.number() })

export const ENERGY_UNITS = ['kJ/mol', 'kcal/mol'] as const

const CoupledSet = z.strictObject({
  id: Id,
  unit: z.enum(ENERGY_UNITS),
  steps: z.array(CoupledStep).min(2),
  net: Nb,
  source: SourceRef,
})

export const Exercise = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('lb-read'), contexts: z.array(Context).min(1) }),
  z.strictObject({
    ...base,
    type: z.literal('lb-modifier'),
    contexts: z.array(ModifierContext).min(1),
  }),
  z.strictObject({
    ...base,
    type: z.literal('mm-read'),
    promptTable: Nb,
    /** Løsningsstikkord for tabellvarianten, med de samme plassholderne som `solution`. */
    solutionTable: z.array(Nb).min(1),
    contexts: z.array(Context).min(1),
  }),
  z.strictObject({
    ...base,
    type: z.literal('compare'),
    contexts: z.array(CompareContext).min(1),
  }),
  z.strictObject({
    ...base,
    type: z.literal('isoenzymes'),
    unit: z.enum(CONCENTRATION_UNITS),
    enzymes: z.tuple([IsoenzymeCurve, IsoenzymeCurve]),
    /** Glukosekonsentrasjoner ved faste og etter måltid som oppgaven kan bruke. */
    fasting: z.array(z.number().positive()).min(1),
    fed: z.array(z.number().positive()).min(1),
  }),
  z.strictObject({
    ...base,
    type: z.literal('gibbs'),
    temperatureC: z.number(),
    /** Eksamen oppgir T(K) = T(°C) + 273. */
    kelvinOffset: z.number(),
    verdicts: Verdicts,
  }),
  z.strictObject({
    ...base,
    type: z.literal('coupled'),
    /** Navngitte eksempler fra forelesningene. */
    sets: z.array(CoupledSet).min(1),
    /** Navnløse reaksjoner til oppgaver med øvingstall. */
    generic: z.strictObject({
      unit: z.enum(ENERGY_UNITS),
      steps: z.array(Nb).min(3),
      /** Totalreaksjonen for to og for tre trinn. */
      nets: z.tuple([Nb, Nb]),
    }),
    verdicts: Verdicts,
  }),
])
export type Exercise = z.infer<typeof Exercise>
export type ExerciseType = Exercise['type']
export type ExerciseOf<T extends ExerciseType> = Extract<Exercise, { type: T }>

/** Rekkefølgen typene vises i. */
export const EXERCISE_TYPES = [
  'lb-read',
  'lb-modifier',
  'mm-read',
  'compare',
  'isoenzymes',
  'gibbs',
  'coupled',
] as const satisfies readonly ExerciseType[]
