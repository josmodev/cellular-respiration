// Skjemaene for fremdriften i «Øv», versjon 2 (SPEC 5.4). Egen fil, slik at både lesingen
// (progress.ts) og overgangen fra versjon 1 (progressMigration.ts) bruker de samme.
//
// Hver innføring valideres for seg: én ødelagt innføring forkastes, resten beholdes.
//
// REGEL: et nytt lagret felt (her eller øverst i `Progress`) krever ny versjon
// (PROGRESS_VERSION + 1 og en overgang i MIGRATIONS). Skjemaene er strenge: en eldre fane
// eller en hurtigbufret versjon av siden ville ellers forkaste innføringer med det nye
// feltet. Testen «regel: et nytt lagret felt krever ny versjon» holder oversikten.
import { z } from 'zod'
import { PHASES } from './scheduler'

/** Så mange dagsforsøk huskes per oppgave. De eldste glemmes først. */
export const MAX_HISTORY = 6
/** Så mange resultater huskes per eksamenssett. */
export const MAX_SET_RESULTS = 6

export const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const Attempt = z.strictObject({
  /** Dagen forsøket ble gjort (lokal dato, ÅÅÅÅ-MM-DD). */
  d: Day,
  /** Andel riktig, 0–1. */
  s: z.number().min(0).max(1),
})

export const ItemResult = z
  .strictObject({
    /** Antall forsøk i alt, også gjentakelser samme dag. */
    n: z.number().int().nonnegative(),
    /**
     * Dagsforsøkene, eldste først: fra versjon 2 ett innslag per dag (det første forsøket
     * den dagen), høyst MAX_HISTORY. Versjon 1 lagret de siste forsøkene, også flere samme dag.
     */
    history: z.array(Attempt),
    /** `map:name`: første dag hele navnet ble skrevet. */
    full: Day.optional(),
    /** `q:`: siste dag stikkordene ble vist utenom et forsøk (forhåndstest, løst eksempel). */
    shown: Day.optional(),
  })
  // En innføring må si noe: et forsøk, eller en visning.
  .refine(
    (result) =>
      result.n >= result.history.length &&
      (result.history.length > 0 || result.shown !== undefined || result.full !== undefined),
    'tom innføring',
  )

const IsoDate = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'ugyldig dato')

export const CardState = z.strictObject({
  due: IsoDate,
  stability: z.number().nonnegative(),
  difficulty: z.number().nonnegative(),
  scheduledDays: z.number().nonnegative(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  learningSteps: z.number().int().nonnegative(),
  phase: z.enum(PHASES),
  lastReview: IsoDate.optional(),
})

export const DayLog = z.strictObject({
  /** Antall besvarelser (oppgaver og kort) den dagen. */
  done: z.number().int().nonnegative(),
  /** Nye kort som ble introdusert den dagen. */
  newCards: z.number().int().nonnegative(),
  /** Dagsmålet som gjaldt den dagen. 0 = ikke noe mål. */
  goal: z.number().int().nonnegative(),
  /** Anslåtte minutter øvd den dagen (fra versjon 2). */
  min: z.number().nonnegative().optional(),
})

const RoundLetter = z.enum(['A', 'B', 'C'])

export const StairRecord = z.strictObject({
  /** Første dag hvert trinn ble bestått. */
  passed: z.strictObject({
    '1': Day.optional(),
    '2': Day.optional(),
    '3': Day.optional(),
    '4': Day.optional(),
  }),
  /** Høyeste runde nådd i trinn 2 og 3. */
  round: z.strictObject({ '2': RoundLetter.optional(), '3': RoundLetter.optional() }).optional(),
  /** «Se veien først» gjort. */
  seen: Day.optional(),
  /** Forhåndstesten tatt eller hoppet over. */
  pretest: Day.optional(),
  /** Løst eksempel vist i trinn 3 og 4. */
  example: z.strictObject({ '3': Day.optional(), '4': Day.optional() }).optional(),
})

export const SetResult = z
  .strictObject({
    d: Day,
    points: z.number().nonnegative(),
    max: z.number().positive(),
    minutes: z.number().nonnegative().optional(),
  })
  .refine((result) => result.points <= result.max, 'flere poeng enn mulig')

export const SetResults = z.array(SetResult).min(1)

export const JourneyEntry = z.strictObject({ d: Day, ok: z.boolean() })

export const MINUTES_PER_DAY_LIMITS = { min: 1, max: 240 } as const

export const Settings = z.strictObject({
  /** Besvarelser per dag. 0 = dagsmål og rekke er slått av. */
  dailyGoal: z.number().int().min(0).max(500),
  /** Høyst så mange nye kort per dag. */
  newPerDay: z.number().int().min(0).max(200),
  /** Pensumfilter: bare stoff til og med denne moduluken. null = alt. */
  uptoWeek: z.number().int().min(1).max(60).nullable(),
  /** Bare spørsmål som er stilt flere ganger på eksamen. Beholdes til Ø7. */
  repeatedOnly: z.boolean(),
  /** Områdefilter (id fra content/questions/areas.yaml). null = alle. Beholdes til Ø7. */
  area: z.string().min(1).nullable(),
  /** Dagen fremdriften sist ble eksportert. null = aldri. Til påminnelsen om sikkerhetskopi. */
  lastBackup: Day.nullable(),
  /** Tidsrammen for dagens repetisjon, i minutter (fra versjon 2). */
  minutesPerDay: z.number().int().min(MINUTES_PER_DAY_LIMITS.min).max(MINUTES_PER_DAY_LIMITS.max),
  /** Kartet farget etter mestring (fra versjon 2). */
  masteryOnMap: z.boolean(),
})

export type Attempt = z.infer<typeof Attempt>
export type ItemResult = z.infer<typeof ItemResult>
export type DayLog = z.infer<typeof DayLog>
export type Settings = z.infer<typeof Settings>
export type StairRecord = z.infer<typeof StairRecord>
export type SetResult = z.infer<typeof SetResult>
export type JourneyEntry = z.infer<typeof JourneyEntry>

/** Nøkkelen til en oppgave: `type:resten`, f.eks. `q:q-pfk1`, `card:enzyme-of:pfk1`. */
export const ITEM_KEY = /^[a-z]+:[A-Za-z0-9:@._-]{1,200}$/
export const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/
/** Tema- og sett-id-er (kebab-case, uten kolon). */
export const PLAIN_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/**
 * `journey:<reise>:<steg>`. Et steg i en vei vist steg for steg har id-en
 * `<veitrinn>/<reaksjon>` (src/derive/journey.ts), så steget kan ha én skråstrek.
 */
export const JOURNEY_KEY = /^journey:[A-Za-z0-9._-]+:[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)?$/

/** Dagsforsøkene: det første forsøket hver dag, eldste først. */
export function firstPerDay(history: readonly Attempt[]): Attempt[] {
  const seen = new Set<string>()
  const out: Attempt[] = []
  for (const attempt of history) {
    if (seen.has(attempt.d)) continue
    seen.add(attempt.d)
    out.push(attempt)
  }
  return out.sort((a, b) => a.d.localeCompare(b.d))
}
