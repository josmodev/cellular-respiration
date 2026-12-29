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
 * Oppgaver som genereres fra innholdet (regulering, knutepunkter, kort), får område fra
 * veien reaksjonen står i. En vei står i høyst ett område. Moduluken til en generert
 * oppgave regnes ut fra kildene (src/derive/moduleWeeks.ts), ikke fra området.
 */
export const Area = z.strictObject({
  /** Prefiks `area-`, så id-en ikke kolliderer med veier og reaksjoner. */
  id: Id.regex(/^area-/, 'id-en til et område begynner med «area-»'),
  name: z.strictObject({ nb: Nb, en: Nb }),
  /**
   * Moduluken området foreleses i: navnet på uken i oversikten, og reserven for trinn og
   * veier der ingen kilde har moduluke. En test krever at kildene gir veiene samme uke.
   */
  moduleWeek: ModuleWeek,
  /**
   * Vei-id-er (content/pathways), hovedveien først. Når flere veier i området deler et
   * trinn, er det den første som får kortet om nøkkeltrinnene, og som «Knutepunkter»
   * nevner.
   */
  pathways: z.array(Id).min(1),
  /**
   * Hvordan betingelsen i «Hva skjer når» skrives for en regulator i dette området, når
   * navnet alene ikke sier hva som menes (regulator-id → tekst). Brukes for enzymene i en
   * signalkjede: «aktiv proteinkinase A» i stedet for bare «proteinkinase A».
   */
  conditions: z.record(Id, Nb).default({}),
  /**
   * Reguleringsrader der kildene er uenige, eller der fasiten ikke står i forelesningen.
   * «Hva skjer når» godtar da også «påvirkes ikke», og viser notatet sammen med fasiten.
   */
  contested: z
    .array(
      z.strictObject({
        /** Regulatoren (metabolitt-id). */
        by: Id,
        /** Reaksjonen (reaksjons-id). */
        reaction: Id,
        /** Hva kildene sier. Vises som «Kildene er uenige: …». */
        note: Nb,
      }),
    )
    .default([]),
  /**
   * Tillegg til kort som lages av innholdet: en linje som legges nederst på baksiden.
   * Brukes der svaret innholdet gir, trenger en presisering fra forelesning eller eksamen.
   */
  cardNotes: z
    .array(
      z.strictObject({
        /** Kortets id, `card:<type>:<id>`. Kortet må finnes og høre til området. */
        card: z.string().regex(/^card:[a-z-]+:[a-z0-9-]+$/, 'kort-id skrives «card:<type>:<id>»'),
        note: Nb,
      }),
    )
    .default([]),
  /**
   * Kort som lages av innholdet, men som ikke skal stilles: spørsmålet har et svar i
   * innholdet, men forelesningen stiller det ikke (alle de irreversible trinnene i
   * kolesterolsyntesen). Begrunnelsen står her, ikke i koden.
   */
  omitCards: z
    .array(
      z.strictObject({
        /** Kortets id, `card:<type>:<id>`. Kortet må ellers ha blitt laget i området. */
        card: z.string().regex(/^card:[a-z-]+:[a-z0-9-]+$/, 'kort-id skrives «card:<type>:<id>»'),
        /** Hvorfor kortet er utelatt. */
        reason: Nb,
      }),
    )
    .default([]),
  note: Nb.optional(),
  review: Review,
})

/**
 * Ett stikkord i sensorveiledning-stil. Kortformen er bare teksten. Et stikkord som ikke
 * står i forelesningene, skrives som objekt med `lecture: false` og vises merket
 * «Ikke fra forelesning». Et stikkord oppgaven ikke spør etter, men som hører med i et
 * godt svar, får `bonus: true`: det vises under «I tillegg» og gir ikke trekk om det
 * mangler.
 */
export const Keyword = z
  .union([
    Nb,
    z.strictObject({
      text: Nb,
      /** Står stikkordet i forelesningene? */
      lecture: z.boolean().default(true),
      /** Sant når oppgaven ikke spør etter dette. Teller ikke i poengene. */
      bonus: z.boolean().default(false),
      /** Hvor et tillegg kommer fra, eller en presisering. Vises under stikkordet. */
      note: Nb.optional(),
      /**
       * Nodene på kartet stikkordet handler om (SPEC 6.1): markeres i trinn 4 når du peker på
       * stikkordet, og gir koblingen nedover i trappen (SPEC 2.7) når det mangler i svaret.
       * Id-ene valideres (src/quiz/load.ts).
       */
      links: z
        .strictObject({
          reactions: z.array(Id).default([]),
          metabolites: z.array(Id).default([]),
          enzymes: z.array(Id).default([]),
          pathways: z.array(Id).default([]),
        })
        .optional(),
    }),
  ])
  .transform((keyword) =>
    typeof keyword === 'string' ? { text: keyword, lecture: true, bonus: false } : keyword,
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
  /**
   * Hvor mange av stikkordene som gir full uttelling, når oppgaven ber om et antall
   * («beskriv to …») og listen har flere gyldige svar. Utelatt = alle (uten `bonus`).
   */
  need: z.number().int().min(1).optional(),
  /** Det sensorveiledningene sier uttrykkelig at ikke kreves. */
  notExpected: z.array(Nb).default([]),
  /** Det spørsmålet handler om på kartet. Alle id-ene må finnes. */
  links: Links.default({ pathways: [], reactions: [], enzymes: [], metabolites: [] }),
  /** Stilt flere ganger på eksamen (se README, «Eksamensprofil»). */
  askedRepeatedly: z.boolean().default(false),
  /**
   * Eksamenstemaene spørsmålet øver på (content/exam/topics.yaml). Tom liste = vurdert, og ikke
   * spurt om i de offisielle settene. Utelatt = ikke vurdert.
   */
  examTopics: z.array(Id).optional(),
  origin: z.enum(QUESTION_ORIGINS),
  /** Kildene (`review.sources`) er forelesningssidene stikkordene er kontrollert mot. */
  review: Review,
})

/* ---------- eksamenssettene (content/questions/sets.yaml, SPEC 4.3 og 6.1) ---------- */

/**
 * Et helt eksamenssett: minutter og vekttall. Av dette regnes minutter per vekttall (veiledende
 * tid for et spørsmål, SPEC 6.2). Tallene skrives fra eksamensprofilen, aldri i koden.
 */
export const ExamFormat = z.strictObject({
  minutes: z.number().int().positive(),
  totalPoints: z.number().int().positive(),
  /** Hvor tallene kommer fra. */
  source: Nb,
})

/**
 * Hvilke spørsmål et sett trekker fra. Settet er en regel, ikke en liste over spørsmål.
 *   repeated     alle spørsmål med `askedRepeatedly` i pensum hittil
 *   module-week  spørsmålene for én moduluke (gjengangere og `exam-paraphrased` først)
 *   pensum       på tvers av temaene i pensum hittil, vektet etter `weights` når de finnes
 */
export const SET_FILTERS = ['repeated', 'module-week', 'pensum'] as const

const SetFilter = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('repeated') }),
  z.strictObject({ kind: z.literal('module-week'), week: ModuleWeek }),
  z.strictObject({ kind: z.literal('pensum') }),
])

/** Vekttallene eksamen ga ett tema, slik eksamensprofilen plasserer dem. */
const AreaWeight = z.strictObject({
  /** Område-id (content/questions/areas.yaml). */
  area: Id,
  /** Vekttall for temaet i kilden. Brukes bare som forhold mellom temaene. */
  points: z.number().positive(),
  /** Temaet slik kilden kaller det. */
  theme: Nb,
  note: Nb.optional(),
})

/**
 * Vekter per tema for et sett som trekker på tvers av temaene. Uten `weights` trekker settet
 * jevnt. Et tema som ikke står i listen, har ingen vekt fra kilden.
 */
const SetWeights = z.strictObject({
  source: Nb,
  /** Kildens eget forbehold om tallene (SPEC 4.3: temaplasseringen er profilens anslag). */
  caveat: Nb,
  areas: z.array(AreaWeight).min(1),
  /** Tema i kilden som ikke kan plasseres entydig i ett område, og derfor ikke vektes. */
  unplaced: z
    .array(z.strictObject({ theme: Nb, points: z.number().positive(), reason: Nb }))
    .default([]),
})

export const ExamSetRule = z
  .strictObject({
    /** Står i adressen (`ov=sett:<id>`) og i resultatene. Endres aldri. */
    id: Id,
    name: Nb,
    filter: SetFilter,
    /** Målet for vekttall i settet. Utelatt = alle spørsmålene filteret gir. */
    targetPoints: z.number().positive().optional(),
    weights: SetWeights.optional(),
    /** Hvor målet og regelen kommer fra, og hva som er designvalg. */
    note: Nb.optional(),
  })
  .refine((rule) => !rule.weights || rule.filter.kind === 'pensum', {
    message: 'weights gjelder bare et sett med filter «pensum»',
    path: ['weights'],
  })

export const ExamSets = z.strictObject({
  /** Utelatt når formatet ikke har en kilde: da regnes ingen tid per vekttall. */
  examFormat: ExamFormat.optional(),
  sets: z.array(ExamSetRule).min(1),
  review: Review,
})

export type Area = z.infer<typeof Area>
export type Keyword = z.infer<typeof Keyword>
export type Question = z.infer<typeof Question> & {
  /**
   * Hvor mange av de offisielle settene temaene i `examTopics` er med i (det høyeste av dem).
   * Regnes ut når innholdet lastes (src/quiz/load.ts). Utelatt = ikke vurdert.
   */
  examPapers?: number
}
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type QuestionOrigin = (typeof QUESTION_ORIGINS)[number]
export type ExamFormat = z.infer<typeof ExamFormat>
export type ExamSetRule = z.infer<typeof ExamSetRule>
export type ExamSets = z.infer<typeof ExamSets>
export type SetFilterKind = (typeof SET_FILTERS)[number]
