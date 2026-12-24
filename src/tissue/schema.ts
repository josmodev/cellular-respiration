// Skjema for innholdet til «Vev» (content/tissue/<vev>.yaml): én fil per vev, med det som er
// felles øverst og typene under `entries`. Samme regler som for resten av innholdet.
import { z } from 'zod'
import { Id, Name, Review } from '../model/schema'

const Nb = z.string().min(1)

/** Figurene som er tegnet i src/tissue/ui/TissueFigure.svelte. */
export const TISSUE_FIGURES = [
  'simple-squamous',
  'stratified-squamous',
  'stratified-squamous-keratinized',
  'simple-cuboidal',
  'stratified-cuboidal',
  'simple-columnar',
  'pseudostratified',
  'transitional',
  'apical-surface',
  'cell-junctions',
] as const

const Entry = z.strictObject({
  /** Står i adressen (#/vev/<id>). Endres aldri. */
  id: Id.regex(/^epi-/, 'id-en til en epiteltype begynner med «epi-»'),
  /** type = en epiteltype, som også øves. part = noe alle eller flere typer har. */
  group: z.enum(['type', 'part']),
  name: Name,
  layers: Nb.optional(),
  shape: Nb.optional(),
  /** Hvordan formen passer til funksjonen. */
  fit: Nb,
  figure: z.enum(TISSUE_FIGURES),
  found: z
    .array(
      z.strictObject({
        place: Nb,
        note: Nb.optional(),
        /** false = stedet stilles ikke i øvingen, fordi det passer for flere typer. */
        ask: z.boolean().default(true),
      }),
    )
    .min(1),
  /** Nummerert i samme rekkefølge som tallene i figuren. */
  lookFor: z.array(z.strictObject({ name: Nb, text: Nb })).min(1),
  question: z.strictObject({ prompt: Nb, answer: Nb }),
  /** Snittnumrene i kursheftet. */
  slides: z.array(z.number().int().positive()).default([]),
  review: Review,
})

export const Tissue = z.strictObject({
  id: Id,
  name: Name,
  lead: Nb,
  /** Kjennetegnene alle typene deler. */
  traits: z.array(Nb).min(1),
  entries: z.array(Entry).min(1),
  review: Review,
})

export type Tissue = z.infer<typeof Tissue>
export type TissueEntry = z.infer<typeof Entry>
export type TissueFigureName = (typeof TISSUE_FIGURES)[number]
