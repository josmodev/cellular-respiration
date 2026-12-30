// Leser og validerer innholdet til «Øv»:
//
//   content/questions/areas.yaml     liste av Area (områdene i oversikten)
//   content/questions/<navn>.yaml    liste av Question («forklar kort»-spørsmål)
//   content/questions/sets.yaml      ExamSets: eksamensformatet og reglene for eksamenssettene
//
// Dette er ikke en del av grafen: spørsmålene peker på veier, reaksjoner, enzymer og
// metabolitter, men er ikke selv noe på kartet. Derfor leses de her, og src/model/load.ts
// hopper bare over mappen. Lasteren kaster aldri: ugyldige innføringer hoppes over og
// meldes som problemer, i samme format som resten av innholdet.
import { loadExam } from '../exam/load'
import type { AreaDepth } from '../exam/schema'
import { papersOf } from '../exam/profile'
import { isMap, isSeq, LineCounter, parseDocument } from 'yaml'
import type { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import { type Graph, hasContent } from '../model/graph'
import { loadGraph } from '../model/load'
import { formatPath, type Problem } from '../model/problem'
import type { Review } from '../model/schema'
import { allNames } from '../model/names'
import { Area, ExamSets, Question } from './schema'
import { hasBareWeek, mentionsAny } from './text'

/** Sti fra repo-roten → filens tekst. */
export type RawFiles = Record<string, string>

export interface QuizContent {
  areas: Area[]
  questions: Question[]
  /** Eksamenssettene (content/questions/sets.yaml). Null når filen mangler eller er ugyldig. */
  sets?: ExamSets | null
  /** Eksamensnivåene (content/exam/depth.yaml). Uten: alt i kjernen øves. */
  depth?: readonly AreaDepth[]
}

export interface QuizLoadResult {
  content: QuizContent
  /** YAML-feil, skjemafeil og regelbrudd. Tom liste = alt i orden. */
  problems: Problem[]
}

type QuizKind = 'area' | 'question' | 'sets'

const BARE_WEEK = 'skriv «moduluke N», ikke bare «uke N» (et ukenummer er alltid en moduluke her)'

const YAML_EXT = /\.ya?ml$/
const localeError = no().localeError

function normalizePath(path: string): string {
  return path.replace(/^(\.\/|\/)+/, '')
}

/** Hvilken type en fil under content/questions/ leses som. */
export function classifyQuizFile(path: string): QuizKind | null {
  const parts = normalizePath(path).split('/')
  if (parts.length !== 3 || parts[0] !== 'content' || parts[1] !== 'questions') return null
  if (!YAML_EXT.test(parts[2])) return null
  const base = parts[2].replace(YAML_EXT, '')
  return base === 'areas' ? 'area' : base === 'sets' ? 'sets' : 'question'
}

/** Alle tekstene i et spørsmål som studenten leser, med feltsti. */
function questionTexts(question: Question): [path: string, text: string][] {
  return [
    ['topic', question.topic],
    ['prompt', question.prompt],
    ...question.keywords.flatMap((keyword, index): [string, string][] => [
      [`keywords[${index}]`, keyword.text],
      ...(keyword.note ? [[`keywords[${index}].note`, keyword.note] as [string, string]] : []),
    ]),
    ...question.notExpected.map((text, index): [string, string] => [`notExpected[${index}]`, text]),
    ...(question.review.note ? [['review.note', question.review.note] as [string, string]] : []),
  ]
}

/**
 * Parser, skjemavaliderer og kontrollerer filene. Med `graph` kontrolleres også at alle
 * id-ene spørsmålene og områdene peker på, finnes.
 */
export function parseQuiz(files: RawFiles, graph?: Graph): QuizLoadResult {
  const content: QuizContent = { areas: [], questions: [], sets: null }
  const problems: Problem[] = []
  const seen = new Map<string, string>()
  const fileOf = new Map<string, string>()

  const error = (
    code: Problem['code'],
    file: string,
    entity: string,
    message: string,
    path?: string,
  ): void => {
    const out: Problem = { severity: 'error', code, file, entity, message }
    if (path) out.path = path
    problems.push(out)
  }

  const register = (kind: QuizKind, id: string, review: Review, file: string): boolean => {
    const entity = `${kind}:${id}`
    const previous = seen.get(id)
    if (previous) {
      error('duplicate-id', file, entity, `id-en «${id}» er allerede brukt i ${previous}`)
      return false
    }
    if (graph && findInGraph(graph, id)) {
      error('duplicate-id', file, entity, `id-en «${id}» er allerede brukt i innholdet til kartet`)
      return false
    }
    seen.set(id, file)
    fileOf.set(id, file)
    review.sources.forEach((ref, index) => {
      if (graph && !graph.sources.has(ref.source)) {
        error(
          'unknown-reference',
          file,
          entity,
          `kilden «${ref.source}» finnes ikke i content/sources`,
          `review.sources[${index}].source`,
        )
      }
    })
    return true
  }

  for (const rawPath of Object.keys(files).sort()) {
    const file = normalizePath(rawPath)
    const kind = classifyQuizFile(file)
    if (!kind) {
      problems.push({
        severity: 'error',
        code: 'unknown-file',
        file,
        message:
          'filen hører ikke til noen kjent type. Gyldige plasseringer: content/questions/areas.yaml, content/questions/sets.yaml og content/questions/<navn>.yaml',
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
    if (kind === 'sets') {
      if (!isMap(root)) {
        problems.push({
          severity: 'error',
          code: 'wrong-root',
          file,
          message: 'filen skal være et oppslag med «examFormat», «sets» og «review»',
        })
        continue
      }
      const parsed = ExamSets.safeParse(doc.toJS(), { error: localeError })
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const out: Problem = {
            severity: 'error',
            code: 'schema',
            message: issue.message,
            file,
            entity: 'sets',
          }
          const path = formatPath(issue.path)
          if (path) out.path = path
          problems.push(out)
        }
        continue
      }
      content.sets = parsed.data
      continue
    }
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

      const report = (zodError: z.ZodError): void => {
        for (const issue of zodError.issues) {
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

      if (kind === 'area') {
        const parsed = Area.safeParse(raw, { error: localeError })
        if (!parsed.success) return report(parsed.error)
        if (register(kind, parsed.data.id, parsed.data.review, file)) {
          content.areas.push(parsed.data)
        }
      } else {
        const parsed = Question.safeParse(raw, { error: localeError })
        if (!parsed.success) return report(parsed.error)
        if (register(kind, parsed.data.id, parsed.data.review, file)) {
          content.questions.push(parsed.data)
        }
      }
    })
  }

  /* ---------- regler på tvers ---------- */

  const areaIds = new Set(content.areas.map((area) => area.id))
  const pathwayOwner = new Map<string, string>()
  for (const area of content.areas) {
    const file = fileOf.get(area.id) ?? 'content/questions/areas.yaml'
    const entity = `area:${area.id}`
    area.pathways.forEach((pathwayId, index) => {
      const path = `pathways[${index}]`
      const owner = pathwayOwner.get(pathwayId)
      if (owner) {
        error('duplicate-id', file, entity, `veien «${pathwayId}» står allerede i ${owner}`, path)
        return
      }
      pathwayOwner.set(pathwayId, area.id)
      if (!graph) return
      const pathway = graph.pathways.get(pathwayId)
      if (!pathway) {
        error('unknown-reference', file, entity, `veien «${pathwayId}» finnes ikke`, path)
      } else if (!hasContent(pathway)) {
        error(
          'unknown-reference',
          file,
          entity,
          `veien «${pathwayId}» er bare planlagt og har ingen trinn å lage oppgaver av`,
          path,
        )
      }
    })

    // Tilleggene til det som lages av innholdet, må peke på noe som finnes.
    const notes: [path: string, text: string][] = []
    Object.entries(area.conditions).forEach(([regulatorId, text]) => {
      const path = `conditions.${regulatorId}`
      notes.push([path, text])
      if (graph && !graph.metabolites.has(regulatorId)) {
        error('unknown-reference', file, entity, `regulatoren «${regulatorId}» finnes ikke`, path)
      }
    })
    area.contested.forEach((entry, index) => {
      const path = `contested[${index}]`
      notes.push([`${path}.note`, entry.note])
      if (!graph) return
      const reaction = graph.reactions.get(entry.reaction)
      if (!reaction) {
        error('unknown-reference', file, entity, `reaksjonen «${entry.reaction}» finnes ikke`, path)
      } else if (!reaction.regulation.some((regulation) => regulation.by === entry.by)) {
        error(
          'unknown-reference',
          file,
          entity,
          `reaksjonen «${entry.reaction}» har ingen regulering med «${entry.by}»`,
          path,
        )
      }
    })
    area.cardNotes.forEach((entry, index) => {
      notes.push([`cardNotes[${index}].note`, entry.note])
    })
    area.omitCards.forEach((entry, index) => {
      notes.push([`omitCards[${index}].reason`, entry.reason])
    })
    if (area.note) notes.push(['note', area.note])
    for (const [path, text] of notes) {
      if (hasBareWeek(text)) error('schema', file, entity, BARE_WEEK, path)
    }
  }

  for (const question of content.questions) {
    const file = fileOf.get(question.id) ?? 'content/questions'
    const entity = `question:${question.id}`
    // Et spørsmål kan høre til en annen moduluke enn området sitt (integrasjonsspørsmål).
    if (!areaIds.has(question.area)) {
      error(
        'unknown-reference',
        file,
        entity,
        `området «${question.area}» finnes ikke i content/questions/areas.yaml`,
        'area',
      )
    }
    if (graph) {
      const kinds = [
        ['pathways', graph.pathways, 'veien'],
        ['reactions', graph.reactions, 'reaksjonen'],
        ['enzymes', graph.enzymes, 'enzymet'],
        ['metabolites', graph.metabolites, 'metabolitten'],
      ] as const
      for (const [field, index, label] of kinds) {
        question.links[field].forEach((id, i) => {
          if (index.has(id)) return
          error(
            'unknown-reference',
            file,
            entity,
            `${label} «${id}» finnes ikke`,
            `links.${field}[${i}]`,
          )
        })
      }
    }
    const texts = questionTexts(question)
    for (const [path, text] of texts) {
      if (hasBareWeek(text)) error('schema', file, entity, BARE_WEEK, path)
    }
    const keywordTexts = new Set<string>()
    question.keywords.forEach((keyword, index) => {
      const key = keyword.text.trim().toLocaleLowerCase('nb')
      if (keywordTexts.has(key)) {
        error('schema', file, entity, 'samme stikkord står to ganger', `keywords[${index}]`)
      }
      keywordTexts.add(key)
      // Stikkordkoblingene (SPEC 6.1): id-ene må finnes.
      const links = 'links' in keyword ? keyword.links : undefined
      if (graph && links) {
        for (const [path, id, names] of linkNames(graph, links)) {
          if (names.length === 0) continue
          const inKeyword = mentionsAny(keyword.text, names) || mentionsAny(question.prompt, names)
          const inNotExpected = question.notExpected.some((text) => mentionsAny(text, names))
          if (inNotExpected && !inKeyword) {
            error(
              'schema',
              file,
              entity,
              `stikkordet kobler til «${id}», som bare nevnes under notExpected (SPEC 2.7)`,
              `keywords[${index}].links.${path}`,
            )
          }
        }
        const kinds = [
          ['pathways', graph.pathways, 'veien'],
          ['reactions', graph.reactions, 'reaksjonen'],
          ['enzymes', graph.enzymes, 'enzymet'],
          ['metabolites', graph.metabolites, 'metabolitten'],
        ] as const
        for (const [field, known, label] of kinds) {
          links[field].forEach((id, i) => {
            if (known.has(id)) return
            error(
              'unknown-reference',
              file,
              entity,
              `${label} «${id}» finnes ikke`,
              `keywords[${index}].links.${field}[${i}]`,
            )
          })
        }
      }
      if (!keyword.lecture && !keyword.note) {
        error(
          'schema',
          file,
          entity,
          'et stikkord med lecture: false trenger note som sier hvor det kommer fra',
          `keywords[${index}].note`,
        )
      }
    })
    // Poengene regnes av stikkordene som teller (uten `bonus`).
    const counting = question.keywords.filter((keyword) => !keyword.bonus).length
    if (counting < 2) {
      error(
        'schema',
        file,
        entity,
        'spørsmålet trenger minst to stikkord som teller (uten bonus: true)',
        'keywords',
      )
    }
    if (question.need !== undefined && question.need >= counting) {
      error(
        'schema',
        file,
        entity,
        `need må være lavere enn antall tellende stikkord (${counting}). Utelat need når alle trengs`,
        'need',
      )
    }
    // Stikkord fra forelesningen må kunne kontrolleres: da trengs minst én forelesningsside.
    const needsSource = question.keywords.some((keyword) => keyword.lecture)
    if (needsSource && question.review.sources.length === 0) {
      error(
        'schema',
        file,
        entity,
        'spørsmålet har stikkord fra forelesningen, men ingen kilde (review.sources) å kontrollere dem mot',
        'review.sources',
      )
    }
  }

  /* ---------- eksamenssettene ---------- */

  if (content.sets) {
    const file = SETS_FILE
    const sets = content.sets
    const texts: [path: string, text: string][] = []
    if (sets.examFormat) texts.push(['examFormat.source', sets.examFormat.source])
    if (sets.review.note) texts.push(['review.note', sets.review.note])
    const setIds = new Set<string>()
    sets.sets.forEach((rule, index) => {
      const entity = `set:${rule.id}`
      const at = `sets[${index}]`
      if (setIds.has(rule.id)) {
        error('duplicate-id', file, entity, `settet «${rule.id}» står to ganger`, `${at}.id`)
      }
      setIds.add(rule.id)
      texts.push([`${at}.name`, rule.name])
      if (rule.note) texts.push([`${at}.note`, rule.note])
      if (!rule.weights) return
      texts.push([`${at}.weights.source`, rule.weights.source])
      texts.push([`${at}.weights.caveat`, rule.weights.caveat])
      const weighted = new Set<string>()
      rule.weights.areas.forEach((weight, i) => {
        const path = `${at}.weights.areas[${i}]`
        if (!areaIds.has(weight.area)) {
          error(
            'unknown-reference',
            file,
            entity,
            `området «${weight.area}» finnes ikke i content/questions/areas.yaml`,
            `${path}.area`,
          )
        }
        if (weighted.has(weight.area)) {
          error('duplicate-id', file, entity, `området «${weight.area}» har to vekter`, path)
        }
        weighted.add(weight.area)
        texts.push([`${path}.theme`, weight.theme])
        if (weight.note) texts.push([`${path}.note`, weight.note])
      })
      rule.weights.unplaced.forEach((entry, i) => {
        texts.push([`${at}.weights.unplaced[${i}].reason`, entry.reason])
      })
    })
    for (const [path, text] of texts) {
      if (hasBareWeek(text)) error('schema', file, 'sets', BARE_WEEK, path)
    }
  }

  return { content, problems }
}

const SETS_FILE = 'content/questions/sets.yaml'

/**
 * Navnene til nodene et stikkord kobler til, med feltsti. En reaksjon har også enzymets navn,
 * fordi teksten oftere nevner enzymet («PFK-2») enn reaksjonen.
 */
function linkNames(
  graph: Graph,
  links: { reactions: string[]; metabolites: string[]; enzymes: string[]; pathways: string[] },
): [path: string, id: string, names: string[]][] {
  const out: [string, string, string[]][] = []
  links.reactions.forEach((id, i) => {
    const reaction = graph.reactions.get(id)
    const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    const names = [
      ...(reaction ? allNames(reaction.name) : []),
      ...(enzyme ? allNames(enzyme.name) : []),
    ]
    out.push([`reactions[${i}]`, id, names])
  })
  links.enzymes.forEach((id, i) => {
    const enzyme = graph.enzymes.get(id)
    out.push([`enzymes[${i}]`, id, enzyme ? allNames(enzyme.name) : []])
  })
  links.metabolites.forEach((id, i) => {
    const metabolite = graph.metabolites.get(id)
    out.push([`metabolites[${i}]`, id, metabolite ? allNames(metabolite.name) : []])
  })
  links.pathways.forEach((id, i) => {
    const pathway = graph.pathways.get(id)
    out.push([`pathways[${i}]`, id, pathway ? allNames(pathway.name) : []])
  })
  return out
}

function findInGraph(graph: Graph, id: string): boolean {
  return (
    graph.sources.has(id) ||
    graph.compartments.has(id) ||
    graph.metabolites.has(id) ||
    graph.enzymes.has(id) ||
    graph.reactions.has(id) ||
    graph.pathways.has(id)
  )
}

const questionFiles = import.meta.glob<string>('/content/questions/**/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** Legger til hvor ofte temaene er spurt om, og melder temaer som ikke finnes. */
function withExamTopics({ content, problems }: QuizLoadResult): QuizLoadResult {
  const { profile, depth } = loadExam().content
  const unknown: Problem[] = []
  const questions = content.questions.map((question) => {
    if (!question.examTopics) return question
    for (const id of question.examTopics) {
      if (profile.topics.has(id)) continue
      unknown.push({
        severity: 'error',
        code: 'unknown-reference',
        file: 'content/questions',
        path: question.id,
        message: `eksamenstemaet «${id}» finnes ikke i content/exam/topics.yaml`,
      })
    }
    return { ...question, examPapers: papersOf(profile, question.examTopics) }
  })
  return {
    content: { ...content, questions, depth: depth.areas },
    problems: [...problems, ...unknown],
  }
}

let cached: QuizLoadResult | undefined

/** Det ekte innholdet i repoet. Regnes bare ut én gang. */
export function loadQuiz(): QuizLoadResult {
  cached ??= withExamTopics(parseQuiz(questionFiles, loadGraph().graph))
  return cached
}
