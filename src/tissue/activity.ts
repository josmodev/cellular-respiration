// Hvilke veier som går i hvilke vev (content/tissue-activity/activity.yaml): grunnlaget for
// «Fremhev vev» på kartet og for panelet til vevet. Filen leses her og ikke i src/model/load.ts,
// fordi den er en tabell over grafen og ikke en del av den. Lasteren kaster aldri.
import { parseDocument } from 'yaml'
import { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import type { Graph } from '../model/graph'
import { loadGraph } from '../model/load'
import { formatPath, type Problem } from '../model/problem'
import { Id, Review } from '../model/schema'

const Nb = z.string().min(1)

/** Nivåene i forelesningens vevstabell, og «ja» der en annen forelesning bare sier at veien går. */
const Level = z.enum(['+++', '++', '+', '+/-', '-', 'ja'])

const ActivityRow = z.strictObject({
  id: Id.regex(/^activity-/, 'id-en til en rad begynner med «activity-»'),
  name: Nb,
  pathways: z.array(Id).min(1),
  /** Vev → nivå. Et vev som mangler, er ikke oppgitt i forelesningene. */
  levels: z.record(Id, Level),
  review: Review,
})

export const TissueActivity = z.strictObject({
  /** Vevene som kan fremheves, i rekkefølgen de står i panelet. `entry` er innføringen. */
  tissues: z.array(z.strictObject({ id: Id, name: Nb, entry: Id })).min(1),
  rows: z.array(ActivityRow),
})

export type TissueActivity = z.infer<typeof TissueActivity>
export type ActivityRow = z.infer<typeof ActivityRow>

const FILE = 'content/tissue-activity/activity.yaml'

export function parseActivity(
  text: string,
  graph: Graph,
): { activity: TissueActivity; problems: Problem[] } {
  const problems: Problem[] = []
  const error = (code: Problem['code'], message: string, path?: string) => {
    const problem: Problem = { severity: 'error', code, file: FILE, message }
    if (path) problem.path = path
    problems.push(problem)
  }
  const none = { activity: { tissues: [], rows: [] }, problems }
  const doc = parseDocument(text)
  if (doc.errors.length > 0) {
    for (const err of doc.errors) error('yaml-syntax', `YAML-feil: ${err.message.split('\n')[0]}`)
    return none
  }
  const parsed = TissueActivity.safeParse(doc.toJS(), { error: no().localeError })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) error('schema', issue.message, formatPath(issue.path))
    return none
  }
  const activity = parsed.data
  const known = new Set(activity.tissues.map((tissue) => tissue.id))
  for (const { id, entry } of activity.tissues) {
    if (graph.histology.get(entry)?.tissue !== id)
      error('unknown-reference', `«${entry}» er ikke innføringen til vevet «${id}»`, 'tissues')
  }
  const rows = new Set<string>()
  const pathways = new Set<string>()
  for (const row of activity.rows) {
    if (rows.has(row.id)) error('duplicate-id', `raden «${row.id}» står to ganger`)
    rows.add(row.id)
    for (const id of row.pathways) {
      if (!graph.pathways.has(id)) error('unknown-reference', `veien «${id}» finnes ikke`, row.id)
      // To rader kunne ellers gitt samme vei hvert sitt nivå.
      if (pathways.has(id)) error('duplicate-id', `veien «${id}» står i to rader`, row.id)
      pathways.add(id)
    }
    for (const id of Object.keys(row.levels)) {
      if (!known.has(id)) error('unknown-reference', `vevet «${id}» finnes ikke`, row.id)
    }
    for (const ref of row.review.sources) {
      if (!graph.sources.has(ref.source))
        error('unknown-reference', `kilden «${ref.source}» finnes ikke`, row.id)
    }
  }
  return { activity, problems }
}

/** Radene for ett vev: der veiene går, og der forelesningen sier at de ikke går. */
export function rowsOf(
  activity: TissueActivity,
  tissue: string,
): { on: ActivityRow[]; off: ActivityRow[] } {
  const stated = activity.rows.filter((row) => row.levels[tissue] !== undefined)
  return {
    on: stated.filter((row) => row.levels[tissue] !== '-'),
    off: stated.filter((row) => row.levels[tissue] === '-'),
  }
}

/**
 * Veiene kartet fremhever for et vev, eller null for et ukjent vev. Kartet tegner én celletype
 * (`tissue` i layout/world.yaml). For den er alt med unntatt det forelesningen legger andre
 * steder. For de andre vevene er bare det med som er oppgitt.
 */
export function tissuePathways(
  graph: Graph,
  activity: TissueActivity,
  tissue: string | null,
): ReadonlySet<string> | null {
  if (tissue === null || !activity.tissues.some((t) => t.id === tissue)) return null
  const { on, off } = rowsOf(activity, tissue)
  if (graph.layout.world?.tissue !== tissue) return new Set(on.flatMap((row) => row.pathways))
  const out = new Set(graph.pathways.keys())
  for (const row of off) for (const id of row.pathways) out.delete(id)
  return out
}

const files = import.meta.glob<string>('/content/tissue-activity/activity.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: ReturnType<typeof parseActivity> | undefined

/** Det ekte innholdet i repoet. Regnes bare ut én gang. */
export function loadActivity(): ReturnType<typeof parseActivity> {
  cached ??= parseActivity(Object.values(files)[0] ?? '', loadGraph().graph)
  return cached
}
