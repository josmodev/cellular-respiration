// Skjema for eksamensøvingen (content/exam/): temaene, spørsmålene i de offisielle settene og
// oppgavene som er laget etter dem. Samme regler som for resten av innholdet: ukjente nøkler gir
// feil, og alt er utkast til studenten har kontrollert det.
import { z } from 'zod'
import { Id, ModuleWeekNumber, Review, SECTION_FIGURES } from '../model/schema'
import { TISSUE_FIGURES } from '../tissue/schema'

const Nb = z.string().min(1)

/** Tegningene som er laget for eksamensøvingen (src/exam/ui/ExamFigure.svelte). */
export const EXAM_FIGURES = [
  'osteon',
  'bone-remodelling',
  'cartilage',
  'nerve-em',
  'gland-acini',
  'cardiac-muscle',
  'smooth-muscle',
  'sarcomere',
  'secretory-cell',
  'airway-wall',
  'oesophagus-wall',
  'absorptive-cell',
] as const

export const FIGURES = [...EXAM_FIGURES, ...SECTION_FIGURES, ...TISSUE_FIGURES] as const

export const ExamTopics = z.strictObject({
  groups: z.array(z.strictObject({ id: Id, name: Nb })).min(1),
  topics: z
    .array(
      z.strictObject({
        id: Id,
        group: Id,
        name: Nb,
        /** Området i «Øv» (content/questions/areas.yaml) temaet hører til. */
        area: Id.optional(),
      }),
    )
    .min(1),
  review: Review,
})

export const ExamPapers = z.strictObject({
  papers: z
    .array(
      z.strictObject({
        id: Id.regex(/^exam-/),
        name: Nb,
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        /** Spørsmålene i settets rekkefølge. Hovedtemaet står først i `topics`. */
        questions: z
          .array(
            z.strictObject({
              points: z.number().int().min(1).max(10),
              topics: z.array(Id).min(1),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  review: Review,
})

/** Oppgavene tallene lages til i src/exam/generate.ts. Plassholderne står der. */
export const CALCULATIONS = [
  'dose-volume',
  'raise-level',
  'mass-for-solution',
  'mass-to-molar',
  'amount',
  'dilution',
  'gibbs',
  'nernst',
  'carrier-frequency',
  'carrier-child',
  'heritability',
  'protein-length',
  'translate',
  'point-mutation',
] as const

const base = {
  id: Id.regex(/^exam-task-/, 'id-en til en oppgave begynner med «exam-task-»'),
  /** Temaene i topics.yaml. Det første bestemmer hvor ofte oppgaven kommer. */
  topics: z.array(Id).min(1),
  week: ModuleWeekNumber,
  prompt: Nb,
  figure: z.enum(FIGURES).optional(),
  /** Vises sammen med fasiten. */
  explain: Nb.optional(),
  review: Review,
}

export const ExamTask = z.discriminatedUnion('type', [
  /** Velg ett svar. Alternativene stokkes. */
  z.strictObject({
    ...base,
    type: z.literal('choice'),
    options: z
      .array(z.strictObject({ text: Nb, correct: z.boolean().default(false), why: Nb.optional() }))
      .min(2),
  }),
  /** Riktig eller galt, med begrunnelsen etterpå. */
  z.strictObject({
    ...base,
    type: z.literal('statements'),
    statements: z.array(z.strictObject({ text: Nb, true: z.boolean(), why: Nb })).min(2),
  }),
  /** Sett navn på tallene i tegningen, i tallenes rekkefølge. */
  z.strictObject({
    ...base,
    type: z.literal('label'),
    figure: z.enum(FIGURES),
    labels: z.array(z.strictObject({ name: Nb, why: Nb.optional() })).min(2),
    /** Navn som ikke hører til noe tall. */
    decoys: z.array(Nb).default([]),
  }),
  /** Sett trinnene i rekkefølge. De står riktig her og stokkes i oppgaven. */
  z.strictObject({ ...base, type: z.literal('order'), items: z.array(Nb).min(3) }),
  /** Koble hvert ledd til høyre side. */
  z.strictObject({
    ...base,
    type: z.literal('match'),
    pairs: z.array(z.strictObject({ left: Nb, right: Nb })).min(2),
  }),
  /** Kort svar som rettes mot stikkord. */
  z.strictObject({ ...base, type: z.literal('open'), keywords: z.array(Nb).min(2) }),
  /** Regn ut. Tallene er nye hver gang. */
  z.strictObject({
    ...base,
    type: z.literal('calculate'),
    calculation: z.enum(CALCULATIONS),
    solution: z.array(Nb).min(1),
  }),
])

export const GeneticCode = z.strictObject({
  /** Aminosyrene med ett- og trebokstavskode, og kodonene deres. */
  aminoAcids: z.array(
    z.strictObject({
      name: Nb,
      three: z.string().length(3),
      one: z.string().length(1),
      codons: z.array(z.string().regex(/^[ACGU]{3}$/)).min(1),
    }),
  ),
  stop: z.array(z.string().regex(/^[ACGU]{3}$/)).length(3),
  start: z.string().regex(/^[ACGU]{3}$/),
  review: Review,
})

/** Hvor godt trinnene på kartet må kunnes til eksamen (content/exam/depth.yaml). */
export const ExamDepth = z.strictObject({
  areas: z.array(
    z.strictObject({
      area: Id,
      /** Hva eksamen krever av temaet. */
      demand: Nb,
      know: z.array(Id),
      recognise: z.array(Id),
      orient: z.array(Id),
      /** Stoffene som må kunnes utenat. Uten feltet: hovedstoffene i `know`. */
      metabolites: z.array(Id).optional(),
      /** Enzymer fra andre temaers trinn som tas med når veien gås i dette temaet. */
      enzymes: z.array(Id).optional(),
    }),
  ),
  review: Review,
})

export type ExamDepth = z.infer<typeof ExamDepth>
export type AreaDepth = ExamDepth['areas'][number]
export type ExamTopics = z.infer<typeof ExamTopics>
export type ExamPapers = z.infer<typeof ExamPapers>
export type ExamPaper = ExamPapers['papers'][number]
export type ExamTopic = ExamTopics['topics'][number]
export type ExamTask = z.infer<typeof ExamTask>
export type TaskOf<T extends ExamTask['type']> = Extract<ExamTask, { type: T }>
export type Calculation = (typeof CALCULATIONS)[number]
export type ExamFigureName = (typeof EXAM_FIGURES)[number]
export type FigureName = (typeof FIGURES)[number]
export type GeneticCode = z.infer<typeof GeneticCode>
