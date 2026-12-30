// Skjema for bildene av ekte snitt (content/micrographs/), som vises ved siden av tegningene.
import { z } from 'zod'
import { FIGURES } from '../exam/schema'
import { HISTOLOGY_FIGURES, Id, SourceRef } from '../model/schema'

const Nb = z.string().min(1)

/** Alle tegningene som kan ha et bilde ved siden av seg. */
export const DRAWINGS = [...HISTOLOGY_FIGURES, ...FIGURES] as const
export type DrawingName = (typeof DRAWINGS)[number]

export const Micrograph = z
  .strictObject({
    /** Også filnavnet: SkoleForelesninger/Histologi/snitt/<id>.jpg. */
    id: Id,
    /** Tegningene bildet vises ved. */
    figures: z.array(z.enum(DRAWINGS)).default([]),
    /** Tegningene bildet først vises ved etter at man har svart, fordi det røper svaret. */
    after: z.array(z.enum(DRAWINGS)).default([]),
    title: Nb,
    /** Hva man ser, med egne ord. */
    text: Nb.optional(),
    /** Fasiten til bokstavene som står på bildet. */
    marks: z.array(z.strictObject({ at: Nb, name: Nb })).default([]),
    source: SourceRef,
  })
  .refine((entry) => entry.figures.length + entry.after.length > 0, {
    message: 'bildet hører ikke til noen tegning (figures eller after)',
  })
export type Micrograph = z.infer<typeof Micrograph>
