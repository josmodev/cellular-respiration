// Skjema for innholdet til «Øv»: områdene (content/questions/areas.yaml) og de
// håndskrevne «forklar kort»-spørsmålene (content/questions/<område>.yaml).
//
// Samme regler som for resten av innholdet: z.strictObject, så en skrivefeil i en nøkkel
// gir feil, og z.infer er eneste kilde til typene. Alt er utkast (`review.status: draft`)
// til studenten har kontrollert det mot kilden.
import { z } from 'zod'
import { Id, Review } from '../model/schema'

const Nb = z.string().min(1)

/** Tidligste og seneste moduluke i blokken (README, «Pensum og blokkplan»). */
export const FIRST_MODULE_WEEK = 10
export const LAST_MODULE_WEEK = 30

const ModuleWeek = z
  .number()
  .int()
  .min(FIRST_MODULE_WEEK, `moduluke må være ${FIRST_MODULE_WEEK} eller senere`)
  .max(LAST_MODULE_WEEK, `moduluke må være ${LAST_MODULE_WEEK} eller tidligere`)

/**
 * Et område samler veiene som hører sammen i øvingen og i oversikten «Hvor står jeg?».
 * Oppgaver som genereres fra innholdet (regulering, knutepunkter, kort), får område og
 * moduluke fra veien reaksjonen står i. En vei står i høyst ett område.
 */
export const Area = z.strictObject({
  /** Prefiks `area-`, så id-en ikke kolliderer med veier og reaksjoner. */
  id: Id.regex(/^area-/, 'id-en til et område begynner med «area-»'),
  name: z.strictObject({ nb: Nb, en: Nb }),
  /** Moduluken stoffet foreleses i. */
  moduleWeek: ModuleWeek,
  /** Vei-id-er (content/pathways). Rekkefølgen bestemmer ikke noe. */
  pathways: z.array(Id).min(1),
  note: Nb.optional(),
  review: Review,
})

/**
 * Ett stikkord i sensorveiledning-stil. Kortformen er bare teksten. Et stikkord som ikke
 * står i forelesningene, skrives som objekt med `lecture: false` og vises merket
 * «Ikke fra forelesning».
 */
export const Keyword = z
  .union([
    Nb,
    z.strictObject({
      text: Nb,
      /** Står stikkordet i forelesningene? */
      lecture: z.boolean().default(true),
      /** Hvor et tillegg kommer fra, eller en presisering. Vises under stikkordet. */
      note: Nb.optional(),
    }),
  ])
  .transform((keyword) =>
    typeof keyword === 'string' ? { text: keyword, lecture: true } : keyword,
  )

/**
 * Hvordan det spørres:
 *   explain  forklar kort / gjør rede for
 *   list     nevn / angi
 *   compare  sammenlign to ting
 *   predict  forutsi virkningen av en endring og begrunn
 *   hub      knutepunkt: hvilke veier går inn i og ut av et stoff
 */
export const QUESTION_TYPES = ['explain', 'list', 'compare', 'predict', 'hub'] as const

/**
 * Hvor spørsmålet kommer fra:
 *   exam-paraphrased  bygger på en tidligere eksamensoppgave, omskrevet med egne ord
 *   lecture           laget fra det forelesningen legger vekt på
 */
export const QUESTION_ORIGINS = ['exam-paraphrased', 'lecture'] as const

const Links = z.strictObject({
  pathways: z.array(Id).default([]),
  reactions: z.array(Id).default([]),
  enzymes: z.array(Id).default([]),
  metabolites: z.array(Id).default([]),
})

export const Question = z.strictObject({
  /** Prefiks `q-`. Endres aldri etter at spørsmålet er tatt i bruk: fremdriften henger på id-en. */
  id: Id.regex(/^q-/, 'id-en til et spørsmål begynner med «q-»'),
  /** Område-id (content/questions/areas.yaml). */
  area: Id,
  moduleWeek: ModuleWeek,
  /** Kort tema som står over spørsmålet, f.eks. «Fruktose-2,6-bisfosfat». */
  topic: Nb,
  type: z.enum(QUESTION_TYPES),
  /** Vekttall, som på eksamen (typisk 3–4). Hele eller halve. */
  points: z
    .number()
    .min(1)
    .max(6)
    .refine((value) => Number.isInteger(value * 2), 'vekttall skrives som hele eller halve tall'),
  /** Oppgaveteksten, skrevet med egne ord. Aldri ordrett fra en eksamensoppgave. */
  prompt: Nb,
  /** Stikkordene et fullgodt svar inneholder. Studenten krysser av dem svaret dekket. */
  keywords: z.array(Keyword).min(2),
  /** Det sensorveiledningene sier uttrykkelig at ikke kreves. */
  notExpected: z.array(Nb).default([]),
  /** Det spørsmålet handler om på kartet. Alle id-ene må finnes. */
  links: Links.default({ pathways: [], reactions: [], enzymes: [], metabolites: [] }),
  /** Stilt flere ganger på eksamen (se README, «Eksamensprofil»). */
  askedRepeatedly: z.boolean().default(false),
  origin: z.enum(QUESTION_ORIGINS),
  /** Kildene (`review.sources`) er forelesningssidene stikkordene er kontrollert mot. */
  review: Review,
})

export type Area = z.infer<typeof Area>
export type Keyword = z.infer<typeof Keyword>
export type Question = z.infer<typeof Question>
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type QuestionOrigin = (typeof QUESTION_ORIGINS)[number]
