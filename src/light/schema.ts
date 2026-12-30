// Skjema for «Lyset»: stedene i cellen med eksamenskalenderen (content/exam/places.yaml), og
// alarmene (content/exam/alarms.yaml). Leses sammen med resten av content/exam/ (src/exam/load.ts).
import { z } from 'zod'
import { Id, ModuleWeekNumber, Review } from '../model/schema'

const Nb = z.string().min(1)
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const ExamPlace = z.strictObject({
  id: Id.regex(/^place-/, 'id-en til et sted begynner med «place-»'),
  name: Nb,
  /** Bestemt form med liten bokstav, til «Tenn glykolysen». */
  light: Nb,
  week: ModuleWeekNumber,
  at: z.tuple([z.number(), z.number()]),
  topics: z.array(Id).min(1),
  areas: z.array(Id).default([]),
  routes: z.array(Id).default([]),
  trip: z.array(Id).default([]),
  opens: z.enum(['kinetics', 'tissue']).optional(),
})

export const ExamPlaces = z.strictObject({
  exam: z.strictObject({ date: Day, hours: z.number().positive(), source: z.url() }),
  ledger: z.array(Id),
  weeks: z.array(z.strictObject({ week: ModuleWeekNumber, from: Day })),
  places: z.array(ExamPlace).min(1),
  review: Review,
})

export const CHANGES = ['up', 'down', 'same'] as const

export const ExamAlarm = z.strictObject({
  id: Id.regex(/^alarm-/, 'id-en til en alarm begynner med «alarm-»'),
  place: Id,
  title: Nb,
  prompt: Nb,
  outcomes: z
    .array(
      z.strictObject({
        name: Nb,
        change: z.enum(CHANGES),
        /** Stoffet i kartet som får pilen: metabolitt-id, eventuelt med @kompartment. */
        mark: z.string().min(1).optional(),
        why: Nb,
      }),
    )
    .min(2),
  stops: z.array(Id),
  review: Review,
})

export const ExamAlarms = z.array(ExamAlarm)

export type ExamPlace = z.infer<typeof ExamPlace>
export type ExamPlaces = z.infer<typeof ExamPlaces>
export type ExamAlarm = z.infer<typeof ExamAlarm>
export type ExamAlarms = z.infer<typeof ExamAlarms>
export type Change = (typeof CHANGES)[number]
