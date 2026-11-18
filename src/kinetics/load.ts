// Leser og validerer innholdet til «Kinetikk»:
//
//   content/concepts/**/*.yaml        liste av Concept (begrepskort)
//   content/kinetics/modifiers.yaml   liste av Modifier (hemmere og aktivatorer)
//   content/kinetics/exercises.yaml   liste av Exercise (oppgavemaler)
//
// Dette innholdet er ikke en del av grafen (src/model/graph.ts): det har ingen
// metabolitter, reaksjoner eller plass på kartet. Derfor leses det her og ikke i
// src/model/load.ts, som bare hopper over disse mappene. Lasteren kaster aldri: ugyldige
// innføringer hoppes over og meldes som problemer, i samme format som resten av innholdet.
import { isSeq, LineCounter, parseDocument } from 'yaml'
import type { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import { loadGraph } from '../model/load'
import { formatPath, type Problem } from '../model/problem'
import type { Review } from '../model/schema'
import { generateProblem } from './generate'
import { apparentParams, effectOf } from './math'
import { Concept, Exercise, type ExerciseType, Modifier } from './schema'

/** Sti fra repo-roten → filens tekst. */
export type RawFiles = Record<string, string>

export interface KineticsContent {
  concepts: Concept[]
  modifiers: Modifier[]
  exercises: Exercise[]
}

export interface KineticsLoadResult {
  content: KineticsContent
  /** YAML-feil, skjemafeil og regelbrudd. Tom liste = alt i orden. */
  problems: Problem[]
}

type KineticsKind = 'concept' | 'modifier' | 'exercise'

const YAML_EXT = /\.ya?ml$/
const localeError = no().localeError

function normalizePath(path: string): string {
  return path.replace(/^(\.\/|\/)+/, '')
}

/** Hvilken type en fil under content/concepts/ eller content/kinetics/ leses som. */
export function classifyKineticsFile(path: string): KineticsKind | null {
  const parts = normalizePath(path).split('/')
  if (parts.length < 3 || parts[0] !== 'content' || !YAML_EXT.test(parts[parts.length - 1])) {
    return null
  }
  if (parts[1] === 'concepts') return 'concept'
  if (parts[1] !== 'kinetics' || parts.length !== 3) return null
  const name = parts[2].replace(YAML_EXT, '')
  if (name === 'modifiers') return 'modifier'
  if (name === 'exercises') return 'exercise'
  return null
}

/** Frøene hver mal prøves med når innholdet lastes, for å fange en ukjent plassholder. */
const TRIAL_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

/**
 * Parser, skjemavaliderer og kontrollerer filene. `sourceIds` er kildene som finnes i
 * content/sources: en henvisning til en ukjent kilde er en feil.
 */
export function parseKinetics(
  files: RawFiles,
  sourceIds?: ReadonlySet<string>,
): KineticsLoadResult {
  const content: KineticsContent = { concepts: [], modifiers: [], exercises: [] }
  const problems: Problem[] = []
  const seen = new Map<string, string>()

  const checkEntry = (kind: KineticsKind, id: string, review: Review, file: string): boolean => {
    const entity = `${kind}:${id}`
    const previous = seen.get(id)
    if (previous) {
      problems.push({
        severity: 'error',
        code: 'duplicate-id',
        file,
        entity,
        message: `id-en «${id}» er allerede brukt i ${previous}`,
      })
      return false
    }
    seen.set(id, file)
    review.sources.forEach((ref, index) => {
      if (sourceIds && !sourceIds.has(ref.source)) {
        problems.push({
          severity: 'error',
          code: 'unknown-reference',
          file,
          entity,
          path: `review.sources[${index}].source`,
          message: `kilden «${ref.source}» finnes ikke i content/sources`,
        })
      }
    })
    return true
  }

  for (const rawPath of Object.keys(files).sort()) {
    const file = normalizePath(rawPath)
    const kind = classifyKineticsFile(file)
    if (!kind) {
      problems.push({
        severity: 'error',
        code: 'unknown-file',
        file,
        message:
          'filen hører ikke til noen kjent type. Gyldige plasseringer: content/concepts/*.yaml, content/kinetics/modifiers.yaml og content/kinetics/exercises.yaml',
      })
      continue
    }

    const lineCounter = new LineCounter()
    const doc = parseDocument(files[rawPath], { lineCounter, prettyErrors: true })
    if (doc.errors.length > 0) {
      for (const err of doc.errors) {
        const out: Problem = {
          severity: 'error',
          code: 'yaml-syntax',
          file,
          message: `YAML-feil: ${err.message.split('\n')[0]}`,
        }
        const line = err.linePos?.[0].line
        if (line !== undefined) out.line = line
        problems.push(out)
      }
      continue
    }
    const root = doc.contents
    if (root === null) continue
    if (!isSeq(root)) {
      problems.push({
        severity: 'error',
        code: 'wrong-root',
        file,
        message: 'filen skal være en liste der hver innføring starter med «- id: ...»',
      })
      continue
    }

    const items = doc.toJS() as unknown[]
    items.forEach((raw, index) => {
      const node = root.items[index] as { range?: [number, number, number] | null } | null
      const offset = node?.range?.[0]
      const line = offset === undefined ? undefined : lineCounter.linePos(offset).line
      const rawId =
        typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string'
          ? raw.id
          : `nr. ${index + 1} i filen`

      const report = (error: z.ZodError): void => {
        for (const issue of error.issues) {
          const out: Problem = {
            severity: 'error',
            code: 'schema',
            message: issue.message,
            file,
            entity: `${kind}:${rawId}`,
          }
          if (line !== undefined) out.line = line
          const path = formatPath(issue.path)
          if (path) out.path = path
          problems.push(out)
        }
      }

      if (kind === 'concept') {
        const parsed = Concept.safeParse(raw, { error: localeError })
        if (!parsed.success) return report(parsed.error)
        if (checkEntry(kind, parsed.data.id, parsed.data.review, file)) {
          content.concepts.push(parsed.data)
        }
      } else if (kind === 'modifier') {
        const parsed = Modifier.safeParse(raw, { error: localeError })
        if (!parsed.success) return report(parsed.error)
        if (checkEntry(kind, parsed.data.id, parsed.data.review, file)) {
          content.modifiers.push(parsed.data)
        }
      } else {
        const parsed = Exercise.safeParse(raw, { error: localeError })
        if (!parsed.success) return report(parsed.error)
        if (checkEntry(kind, parsed.data.id, parsed.data.review, file)) {
          content.exercises.push(parsed.data)
        }
      }
    })
  }

  problems.push(...checkModifiers(content.modifiers))
  problems.push(...checkExercises(content, sourceIds))
  return { content, problems }
}

/** Teksten om hva en hemmer gjør med Km og Vmax må stemme med regnemodellen. */
function checkModifiers(modifiers: readonly Modifier[]): Problem[] {
  const problems: Problem[] = []
  const base = { km: 10, vmax: 100 }
  for (const modifier of modifiers) {
    const changed = apparentParams(base, modifier.model, 3)
    for (const field of ['km', 'vmax'] as const) {
      const actual = effectOf(base[field], changed[field])
      if (actual !== modifier[field]) {
        problems.push({
          severity: 'error',
          code: 'schema',
          file: 'content/kinetics/modifiers.yaml',
          entity: `modifier:${modifier.id}`,
          path: field,
          message: `innholdet sier «${modifier[field]}», men regnemodellen «${modifier.model}» gir «${actual}»`,
        })
      }
    }
  }
  return problems
}

/** Hver mal må kunne bli til en oppgave: plassholderne må finnes, og typen brukes én gang. */
function checkExercises(content: KineticsContent, sourceIds?: ReadonlySet<string>): Problem[] {
  const problems: Problem[] = []
  const types = new Set<ExerciseType>()
  for (const exercise of content.exercises) {
    const entity = `exercise:${exercise.id}`
    const file = 'content/kinetics/exercises.yaml'
    if (exercise.type === 'coupled' && sourceIds) {
      exercise.sets.forEach((set, index) => {
        if (sourceIds.has(set.source.source)) return
        problems.push({
          severity: 'error',
          code: 'unknown-reference',
          file,
          entity,
          path: `sets[${index}].source.source`,
          message: `kilden «${set.source.source}» finnes ikke i content/sources`,
        })
      })
    }
    if (types.has(exercise.type)) {
      problems.push({
        severity: 'error',
        code: 'duplicate-id',
        file,
        entity,
        path: 'type',
        message: `typen «${exercise.type}» har allerede en mal`,
      })
      continue
    }
    types.add(exercise.type)
    try {
      for (const seed of TRIAL_SEEDS) generateProblem(exercise, seed, content.modifiers)
    } catch (error) {
      problems.push({
        severity: 'error',
        code: 'schema',
        file,
        entity,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return problems
}

/** Malen for én oppgavetype, eller undefined når innholdet mangler den. */
export function exerciseOfType(content: KineticsContent, type: ExerciseType): Exercise | undefined {
  return content.exercises.find((exercise) => exercise.type === type)
}

const conceptFiles = import.meta.glob<string>('/content/concepts/**/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const kineticsFiles = import.meta.glob<string>('/content/kinetics/**/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: KineticsLoadResult | undefined

/** Det ekte innholdet i repoet. Regnes bare ut én gang. */
export function loadKinetics(): KineticsLoadResult {
  cached ??= parseKinetics(
    { ...conceptFiles, ...kineticsFiles },
    new Set(loadGraph().graph.sources.keys()),
  )
  return cached
}
