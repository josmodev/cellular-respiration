// Leser og validerer innholdet til «Vev» (content/tissue/*.yaml). Som kinetikken er det ikke en
// del av grafen: typene har ingen plass på kartet. Lasteren kaster aldri. Feil meldes som
// problemer i samme format som resten av innholdet.
import { parseDocument } from 'yaml'
import no from 'zod/v4/locales/no.js'
import { loadGraph } from '../model/load'
import { formatPath, type Problem } from '../model/problem'
import { Tissue } from './schema'

export interface TissueLoadResult {
  tissues: Tissue[]
  /** YAML-feil, skjemafeil og regelbrudd. Tom liste = alt i orden. */
  problems: Problem[]
}

const localeError = no().localeError

export function parseTissues(
  files: Readonly<Record<string, string>>,
  sourceIds?: ReadonlySet<string>,
): TissueLoadResult {
  const tissues: Tissue[] = []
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
    const parsed = Tissue.safeParse(doc.toJS(), { error: localeError })
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        error('schema', issue.message, formatPath(issue.path))
      }
      continue
    }
    const tissue = parsed.data
    for (const { id, review } of [tissue, ...tissue.entries]) {
      if (seen.has(id)) error('duplicate-id', `id-en «${id}» er brukt to ganger`)
      seen.add(id)
      for (const ref of review.sources) {
        if (sourceIds && !sourceIds.has(ref.source)) {
          error('unknown-reference', `kilden «${ref.source}» finnes ikke i content/sources`, id)
        }
      }
    }
    tissues.push(tissue)
  }
  return { tissues, problems }
}

const files = import.meta.glob<string>('/content/tissue/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: TissueLoadResult | undefined

/** Det ekte innholdet i repoet. Regnes bare ut én gang. */
export function loadTissues(): TissueLoadResult {
  cached ??= parseTissues(files, new Set(loadGraph().graph.sources.keys()))
  return cached
}
