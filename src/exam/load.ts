// Leser og validerer content/exam/: topics.yaml, papers.yaml, depth.yaml, genetic-code.yaml,
// places.yaml, alarms.yaml og oppgavene i tasks/. Som resten av øvingen er det ikke en del av grafen. Lasteren kaster aldri: feil meldes
// som problemer, i samme format som resten av innholdet.
import { parseDocument } from 'yaml'
import type { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import { placeholdersIn } from '../kinetics/format'
import { ExamAlarms, ExamPlaces } from '../light/schema'
import { loadGraph } from '../model/load'
import { formatPath, type Problem } from '../model/problem'
import type { Review } from '../model/schema'
import { loadTissues } from '../tissue/load'
import type { TissueEntry } from '../tissue/schema'
import { PLACEHOLDERS } from './generate'
import { buildProfile, type ExamProfile } from './profile'
import {
  ExamDepth,
  ExamPapers,
  ExamTask,
  ExamTopics,
  GeneticCode,
  type GeneticCode as Code,
  type ExamTask as Task,
} from './schema'

export interface ExamContent {
  profile: ExamProfile
  tasks: Task[]
  code: Code
  depth: ExamDepth
  /** Stedene i «Lyset», eller null når filen mangler. */
  places: ExamPlaces | null
  alarms: ExamAlarms
}

export interface ExamLoadResult {
  content: ExamContent
  problems: Problem[]
}

const localeError = no().localeError
const NO_REVIEW: Review = { sources: [] }

/**
 * «Hvilket epitel er dette?», laget av typene i content/tissue/. Panelet trekker hvilke av de
 * andre typene som står som alternativer.
 */
export function tissueTasks(entries: readonly TissueEntry[]): Task[] {
  const types = entries.filter((entry) => entry.group === 'type')
  return types.map((entry) => ({
    id: `exam-task-${entry.id}`,
    type: 'choice',
    topics: ['histology-image', 'epithelium', 'tissue-recognition'],
    week: 16,
    prompt: 'Hvilken type epitel er dette?',
    figure: entry.figure,
    options: types.map((other) => ({ text: other.name.nb, correct: other === entry })),
    explain: entry.fit,
    review: entry.review,
  }))
}

export function parseExam(
  files: Readonly<Record<string, string>>,
  sourceIds?: ReadonlySet<string>,
): ExamLoadResult {
  const problems: Problem[] = []
  let topics: ExamTopics = { groups: [], topics: [], review: NO_REVIEW }
  let papers: ExamPapers = { papers: [], review: NO_REVIEW }
  let code: Code = { aminoAcids: [], stop: [], start: 'AUG', review: NO_REVIEW }
  let depth: ExamDepth = { areas: [], review: NO_REVIEW }
  let places: ExamPlaces | null = null
  let alarms: ExamAlarms = []
  const tasks: Task[] = []
  const taskFiles = new Map<Task, string>()

  const report = (file: string, code: Problem['code'], message: string, at?: string) => {
    const problem: Problem = { severity: 'error', code, file, message }
    if (at) problem.path = at
    problems.push(problem)
  }
  const check = <T>(
    file: string,
    schema: z.ZodType<T>,
    raw: unknown,
    at: string[] = [],
  ): T | null => {
    const parsed = schema.safeParse(raw, { error: localeError })
    if (parsed.success) return parsed.data
    for (const issue of parsed.error.issues) {
      report(file, 'schema', issue.message, formatPath([...at, ...issue.path]))
    }
    return null
  }
  const checkSources = (file: string, id: string, review: Review) => {
    for (const ref of review.sources) {
      if (sourceIds && !sourceIds.has(ref.source)) {
        report(
          file,
          'unknown-reference',
          `kilden «${ref.source}» finnes ikke i content/sources`,
          id,
        )
      }
    }
  }

  for (const path of Object.keys(files).sort()) {
    const file = path.replace(/^(\.\/|\/)+/, '')
    const doc = parseDocument(files[path])
    if (doc.errors.length > 0) {
      for (const err of doc.errors) {
        report(file, 'yaml-syntax', `YAML-feil: ${err.message.split('\n')[0]}`)
      }
      continue
    }
    const raw: unknown = doc.toJS()
    if (file.endsWith('exam/topics.yaml')) topics = check(file, ExamTopics, raw) ?? topics
    else if (file.endsWith('exam/papers.yaml')) papers = check(file, ExamPapers, raw) ?? papers
    else if (file.endsWith('exam/genetic-code.yaml')) code = check(file, GeneticCode, raw) ?? code
    else if (file.endsWith('exam/depth.yaml')) depth = check(file, ExamDepth, raw) ?? depth
    else if (file.endsWith('exam/places.yaml')) places = check(file, ExamPlaces, raw)
    else if (file.endsWith('exam/alarms.yaml')) alarms = check(file, ExamAlarms, raw) ?? alarms
    else if (Array.isArray(raw)) {
      raw.forEach((entry: unknown, index) => {
        const id = (entry as { id?: unknown } | null)?.id
        const task = check(file, ExamTask, entry, [typeof id === 'string' ? id : String(index)])
        if (!task) return
        tasks.push(task)
        taskFiles.set(task, file)
      })
    } else report(file, 'schema', 'filen skal være en liste med oppgaver')
  }

  const groupIds = new Set(topics.groups.map((group) => group.id))
  const topicIds = new Set(topics.topics.map((topic) => topic.id))
  const TOPICS = 'content/exam/topics.yaml'
  if (topicIds.size < topics.topics.length) report(TOPICS, 'duplicate-id', 'et tema står to ganger')
  for (const topic of topics.topics) {
    if (!groupIds.has(topic.group)) {
      report(TOPICS, 'unknown-reference', `gruppen «${topic.group}» finnes ikke`, topic.id)
    }
  }
  for (const paper of papers.papers) {
    for (const id of paper.questions.flatMap((question) => question.topics)) {
      if (!topicIds.has(id)) {
        report(
          'content/exam/papers.yaml',
          'unknown-reference',
          `temaet «${id}» finnes ikke`,
          paper.id,
        )
      }
    }
  }
  checkSources('content/exam/depth.yaml', 'depth', depth.review)
  const PLACES = 'content/exam/places.yaml'
  const placed = new Set<string>()
  const placeIds = new Set<string>()
  for (const place of (places as ExamPlaces | null)?.places ?? []) {
    if (placeIds.has(place.id)) report(PLACES, 'duplicate-id', 'stedet står to ganger', place.id)
    placeIds.add(place.id)
    for (const id of place.topics) {
      if (!topicIds.has(id)) {
        report(PLACES, 'unknown-reference', `temaet «${id}» finnes ikke`, place.id)
      } else if (placed.has(id)) {
        report(PLACES, 'duplicate-id', `temaet «${id}» står på to steder`, place.id)
      }
      placed.add(id)
    }
  }
  const ALARMS = 'content/exam/alarms.yaml'
  const alarmIds = new Set<string>()
  for (const alarm of alarms) {
    if (alarmIds.has(alarm.id)) report(ALARMS, 'duplicate-id', 'alarmen står to ganger', alarm.id)
    alarmIds.add(alarm.id)
    if (!placeIds.has(alarm.place)) {
      report(ALARMS, 'unknown-reference', `stedet «${alarm.place}» finnes ikke`, alarm.id)
    }
    checkSources(ALARMS, alarm.id, alarm.review)
  }
  const seen = new Set<string>()
  for (const task of tasks) {
    const file = taskFiles.get(task) ?? ''
    if (seen.has(task.id)) report(file, 'duplicate-id', `id-en «${task.id}» er brukt to ganger`)
    seen.add(task.id)
    checkSources(file, task.id, task.review)
    for (const id of task.topics) {
      if (!topicIds.has(id)) {
        report(file, 'unknown-reference', `temaet «${id}» finnes ikke`, task.id)
      }
    }
    if (task.type === 'choice' && task.options.filter((option) => option.correct).length !== 1) {
      report(file, 'schema', 'oppgaven må ha nøyaktig ett riktig alternativ', task.id)
    }
    if (task.type === 'calculate') {
      const known = PLACEHOLDERS[task.calculation]
      for (const name of [task.prompt, ...task.solution].flatMap(placeholdersIn)) {
        if (!known.includes(name)) {
          report(file, 'schema', `plassholderen {${name}} finnes ikke for denne oppgaven`, task.id)
        }
      }
    }
  }
  return {
    content: { profile: buildProfile(topics, papers), tasks, code, depth, places, alarms },
    problems,
  }
}

const files = import.meta.glob<string>('/content/exam/**/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: ExamLoadResult | undefined

/** Det ekte innholdet i repoet. Regnes bare ut én gang. */
export function loadExam(): ExamLoadResult {
  if (!cached) {
    cached = parseExam(files, new Set(loadGraph().graph.sources.keys()))
    const entries = loadTissues().tissues.flatMap((tissue) => tissue.entries)
    cached.content.tasks.push(...tissueTasks(entries))
  }
  return cached
}
