// Leser og validerer content/micrographs/, og finner bildene til en tegning. Som resten av
// histologien er de ikke en del av grafen. Lasteren kaster aldri: feil meldes som problemer.
import { parseDocument } from 'yaml'
import { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import { loadGraph } from '../model/load'
import { formatPath, type Problem } from '../model/problem'
import type { Source } from '../model/schema'
import { type DrawingName, Micrograph } from './schema'

/** Et bilde med kilden skrevet ut: «Sensorveiledningen, høst 2026 spm. 13». */
export interface Photo extends Micrograph {
  credit: string
}

export interface MicrographLoadResult {
  photos: Photo[]
  problems: Problem[]
}

const localeError = no().localeError

export function parseMicrographs(
  files: Readonly<Record<string, string>>,
  sources: ReadonlyMap<string, Source>,
): MicrographLoadResult {
  const photos: Photo[] = []
  const problems: Problem[] = []
  const seen = new Set<string>()
  for (const path of Object.keys(files).sort()) {
    const file = path.replace(/^(\.\/|\/)+/, '')
    const error = (code: Problem['code'], message: string, at?: string) => {
      const problem: Problem = { severity: 'error', code, file, message }
      if (at) problem.path = at
      problems.push(problem)
    }
    const doc = parseDocument(files[path])
    if (doc.errors.length > 0) {
      for (const err of doc.errors) error('yaml-syntax', `YAML-feil: ${err.message.split('\n')[0]}`)
      continue
    }
    const parsed = z.array(Micrograph).safeParse(doc.toJS() ?? [], { error: localeError })
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        error('schema', issue.message, formatPath(issue.path))
      }
      continue
    }
    for (const entry of parsed.data) {
      if (seen.has(entry.id)) error('duplicate-id', `id-en «${entry.id}» er brukt to ganger`)
      seen.add(entry.id)
      const source = sources.get(entry.source.source)
      if (!source) {
        error(
          'unknown-reference',
          `kilden «${entry.source.source}» finnes ikke i content/sources`,
          entry.id,
        )
      }
      const name = (source?.short ?? source?.citation ?? entry.source.source)
        .trim()
        .replace(/[.\s]+$/, '')
      photos.push({
        ...entry,
        credit: entry.source.loc ? `${name}, ${entry.source.loc}` : name,
      })
    }
  }
  return { photos, problems }
}

const files = import.meta.glob<string>('/content/micrographs/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: MicrographLoadResult | undefined

/** Det ekte innholdet i repoet. Regnes bare ut én gang. */
export function loadMicrographs(): MicrographLoadResult {
  cached ??= parseMicrographs(files, loadGraph().graph.sources)
  return cached
}

/**
 * Bildene til en tegning, i rekkefølgen de står i innholdet. Før man har svart, holdes de som
 * røper svaret, tilbake.
 */
export function photosOf(
  figure: DrawingName,
  revealed = true,
  photos: readonly Photo[] = loadMicrographs().photos,
): Photo[] {
  return photos.filter(
    (photo) => photo.figures.includes(figure) || (revealed && photo.after.includes(figure)),
  )
}

/**
 * Bildene er opphavsrettsbeskyttet og ligger bare lokalt, i en mappe som ikke er i git. De
 * hentes derfor med en vanlig adresse fra `npm run dev`, og aldri med import: da kan de ikke
 * havne i et bygg, heller ikke når det gjøres på maskinen der filene ligger.
 */
export function photosShown(): boolean {
  return import.meta.env.DEV
}

export function photoUrl(id: string): string {
  return `/SkoleForelesninger/Histologi/snitt/${id}.jpg`
}
