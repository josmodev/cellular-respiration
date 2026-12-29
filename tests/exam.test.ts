import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { answerText, checkAnswer, makeProblem, translate } from '../src/exam/generate'
import { loadExam, parseExam } from '../src/exam/load'
import { papersOf, pointsPerArea, REPEATED_FROM } from '../src/exam/profile'
import { CALCULATIONS, EXAM_FIGURES, type ExamTask } from '../src/exam/schema'
import {
  drawSession,
  examKey,
  MAX_PER_GROUP,
  needOf,
  orderScore,
  pickOptions,
  scramble,
  SESSION_SIZE,
  tasksIn,
} from '../src/exam/session'
import { EXAM_MARKS } from '../src/exam/ui/ExamFigure.svelte'
import { EXAM_PAGE } from '../src/exam/text'
import ExamTaskPanel from '../src/exam/ui/ExamTaskPanel.svelte'
import { createRng } from '../src/kinetics/rng'
import { SECTION_MARKS } from '../src/map/panel/SectionFigure.svelte'
import { loadCatalog } from '../src/quiz/catalog'
import { emptyProgress } from '../src/quiz/progress'
import { filterCandidates, rankCandidates } from '../src/quiz/sets'
import { isNeverAsked, selectKeyQuestions } from '../src/quiz/stair'
import { formatRoute, parseHash, quizRedirect } from '../src/store/route'

const { content, problems } = loadExam()
const { profile, tasks, code } = content
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const NOW = new Date(2026, 11, 29, 12)
const ALL = { only: null, uptoWeek: null }

describe('innholdet', () => {
  test('lastes uten feil', () => {
    expect(problems).toEqual([])
  })

  test('hvert sett har 100 vekttall, og settene er i alt 540 spørsmål', async () => {
    const { parse } = await import('yaml')
    const { readFileSync } = await import('node:fs')
    const raw = parse(
      readFileSync(new URL('../content/exam/papers.yaml', import.meta.url), 'utf8'),
    ) as { papers: { name: string; questions: { points: number }[] }[] }
    expect(raw.papers).toHaveLength(18)
    for (const paper of raw.papers) {
      expect(
        paper.questions.reduce((sum, question) => sum + question.points, 0),
        paper.name,
      ).toBe(100)
    }
    expect(profile.questions).toBe(540)
  })

  test('hver gjenganger har minst én oppgave, her eller i kartet', () => {
    const covered = new Set([
      ...tasks.flatMap((task) => task.topics),
      ...loadCatalog().questions.flatMap((question) => question.examTopics ?? []),
    ])
    const missing = [...profile.topics.values()].filter(
      (stat) => stat.papers >= REPEATED_FROM && !covered.has(stat.topic.id),
    )
    expect(missing.map((stat) => stat.topic.id)).toEqual([])
  })

  test('alt er utkast, og hver oppgave har kilde', () => {
    for (const task of tasks) {
      expect(task.review.status, task.id).toBe('draft')
      expect(task.review.sources.length, task.id).toBeGreaterThan(0)
    }
  })

  test('tegneoppgavene har ett navn per tall, og alle tegningene er i bruk', () => {
    const marks: Record<string, readonly unknown[]> = { ...EXAM_MARKS, ...SECTION_MARKS }
    for (const task of tasks) {
      if (task.type === 'label') {
        expect(task.labels.length, task.id).toBe(marks[task.figure].length)
      }
    }
    const used = new Set(tasks.map((task) => task.figure))
    expect(EXAM_FIGURES.filter((figure) => !used.has(figure))).toEqual([])
  })

  test('lasteren melder ukjent tema, flere riktige svar og ukjent plassholder', () => {
    const base = 'week: 12\n  prompt: P {feil}\n  review: { status: draft }\n'
    const result = parseExam({
      'content/exam/tasks/a.yaml':
        `- id: exam-task-a\n  type: choice\n  topics: [mangler]\n  ${base}` +
        '  options: [{ text: a, correct: true }, { text: b, correct: true }]\n' +
        `- id: exam-task-b\n  type: calculate\n  calculation: amount\n  topics: [mangler]\n  ${base}` +
        '  solution: [x]\n',
    })
    const messages = result.problems.map((problem) => problem.message).join('\n')
    expect(messages).toContain('temaet «mangler» finnes ikke')
    expect(messages).toContain('nøyaktig ett riktig')
    expect(messages).toContain('{feil}')
  })
})

describe('eksisterende spørsmål', () => {
  const { questions, sets } = loadCatalog()

  test('alle er vurdert mot settene', () => {
    expect(questions.filter((question) => question.examPapers === undefined)).toEqual([])
    expect(questions.some(isNeverAsked)).toBe(true)
  })

  test('nøkkelspørsmålene er spurt om når temaet har slike', () => {
    for (const area of new Set(questions.map((question) => question.area))) {
      const own = questions.filter((question) => question.area === area)
      const keys = selectKeyQuestions(own)
      const asked = own.filter((question) => !isNeverAsked(question))
      if (asked.length >= keys.length) expect(keys.filter(isNeverAsked), area).toEqual([])
    }
  })

  test('et sett trekker det som aldri er spurt om, sist', () => {
    const candidates = questions.map((question, order) => ({
      key: `q:${question.id}`,
      question,
      order,
    }))
    const ranked = rankCandidates(
      filterCandidates({ filter: { kind: 'pensum' } }, candidates as never),
      emptyProgress(),
    )
    const first = ranked.findIndex((candidate) => isNeverAsked(candidate.question))
    expect(ranked.slice(first).every((candidate) => isNeverAsked(candidate.question))).toBe(true)
  })

  test('vektene i «Metabolismedelen» er de som regnes ut av settene', () => {
    const weights = sets?.sets.find((set) => set.id === 'metabolism')?.weights
    const computed = pointsPerArea(profile)
    expect(Object.fromEntries(weights?.areas.map((a) => [a.area, a.points]) ?? [])).toEqual(
      Object.fromEntries(computed),
    )
  })
})

describe('øktene', () => {
  test('en blandet økt gjentar ikke hovedtema og holder grensen per gruppe', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const session = drawSession(tasks, profile, {}, ALL, NOW, seed)
      expect(session).toHaveLength(SESSION_SIZE)
      expect(new Set(session.map((task) => task.topics[0])).size).toBe(SESSION_SIZE)
      const groups = session.map((task) => profile.topics.get(task.topics[0])?.topic.group)
      for (const group of groups) {
        expect(groups.filter((other) => other === group).length).toBeLessThanOrEqual(MAX_PER_GROUP)
      }
    }
  })

  test('gjengangere kommer oftere enn sjeldne temaer', () => {
    const drawn = new Map<string, number>()
    for (let seed = 1; seed <= 400; seed += 1) {
      for (const task of drawSession(tasks, profile, {}, ALL, NOW, seed)) {
        drawn.set(task.id, (drawn.get(task.id) ?? 0) + 1)
      }
    }
    const mean = (list: ExamTask[]) =>
      list.reduce((sum, task) => sum + (drawn.get(task.id) ?? 0), 0) / list.length
    const often = tasks.filter((task) => papersOf(profile, task.topics) >= 8)
    const rare = tasks.filter((task) => papersOf(profile, task.topics) <= 3)
    expect(mean(often)).toBeGreaterThan(mean(rare) * 1.5)
  })

  test('pensum og filter følges', () => {
    for (const task of tasksIn(tasks, profile, { only: 'histology', uptoWeek: 19 })) {
      expect(task.week).toBeLessThanOrEqual(19)
      expect(task.topics.some((id) => profile.topics.get(id)?.topic.group === 'histology')).toBe(
        true,
      )
    }
  })

  test('en feil kommer igjen før en ny oppgave, og det som sitter, hviler', () => {
    const wrong = needOf({ d: '2026-12-27', s: 0 }, '2026-12-29')
    const right = needOf({ d: '2026-12-27', s: 1 }, '2026-12-29')
    expect(wrong).toBeGreaterThan(needOf(undefined, '2026-12-29'))
    expect(right).toBeLessThan(needOf(undefined, '2026-12-29'))
  })

  test('nøklene passer i fremdriften', () => {
    for (const task of tasks) expect(examKey(task)).toMatch(/^[a-z]+:[A-Za-z0-9:@._-]{1,200}$/)
  })

  test('rekkefølgen gir poeng etter hvor riktig den er', () => {
    const key = ['a', 'b', 'c', 'd']
    expect(orderScore(key, key)).toBe(1)
    expect(orderScore([...key].reverse(), key)).toBe(0)
    expect(orderScore(['b', 'a', 'c', 'd'], key)).toBeCloseTo(2 / 3)
    for (let seed = 0; seed < 50; seed += 1) {
      expect(scramble(key, createRng(seed))).not.toEqual(key)
    }
  })

  test('det riktige alternativet er alltid med', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ text: `${i}`, correct: i === 5 }))
    for (let seed = 0; seed < 30; seed += 1) {
      const shown = pickOptions(many, createRng(seed))
      expect(shown).toHaveLength(4)
      expect(shown.filter((option) => option.correct)).toHaveLength(1)
    }
  })
})

describe('regneoppgavene', () => {
  const calculations = tasks.filter((task) => task.type === 'calculate')

  test('alle generatorene er i bruk, og fasiten godtas', () => {
    expect(new Set(calculations.map((task) => task.calculation))).toEqual(new Set(CALCULATIONS))
    for (const task of calculations) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const problem = makeProblem(task, seed, code)
        const { answer } = problem
        const written =
          answer.kind === 'option'
            ? answer.correct
            : answer.kind === 'peptide'
              ? answer.three
              : answerText(answer)
        expect(checkAnswer(written, answer), `${task.id} ${seed} ${written}`).toBe('right')
        if (answer.kind === 'number') {
          expect(Number.isFinite(answer.value)).toBe(true)
          expect(checkAnswer(String(answer.value * 1.2), answer)).toBe('wrong')
        }
      }
    }
  })

  test('den genetiske koden har 64 kodoner', () => {
    const codons = [...code.aminoAcids.flatMap((acid) => acid.codons), ...code.stop]
    expect(new Set(codons).size).toBe(64)
    expect(codons).toHaveLength(64)
    expect(code.aminoAcids).toHaveLength(20)
  })

  test('translasjonen følger leserammen fra første AUG', () => {
    expect(translate('AUGGAUGAUGAUAUCGCCGCGCUC', code).one).toBe('MDDDIAAL')
    expect(translate('CGUAGCCAGAAUGAGCAAGUUUUACAUC', code).three).toBe('Met-Ser-Lys-Phe-Tyr-Ile')
    expect(translate('AUGUAAGCU', code)).toEqual({ one: 'M', three: 'Met', stop: 'UAA' })
  })

  test('svar leses med komma, enhet og feil enhet', () => {
    const answer = { kind: 'number', value: 2.5, unit: 'ml' } as const
    expect(checkAnswer('2,5', answer)).toBe('right')
    expect(checkAnswer('2.55 ml', answer)).toBe('right')
    expect(checkAnswer('2,5 l', answer)).toBe('unit')
    expect(checkAnswer('vet ikke', answer)).toBe('unreadable')
    expect(checkAnswer('−20', { kind: 'number', value: -20, unit: 'mV' })).toBe('right')
    expect(checkAnswer('mddd', { kind: 'peptide', one: 'MDDD', three: 'Met-Asp-Asp-Asp' })).toBe(
      'right',
    )
  })
})

test('adressen til eksamensøvingen', () => {
  expect(parseHash('#/ov/eksamen')).toEqual({ view: 'exam', only: null })
  expect(parseHash('#/ov/eksamen/histology')).toEqual({ view: 'exam', only: 'histology' })
  expect(formatRoute({ view: 'exam', only: 'histology' })).toBe('#/ov/eksamen/histology')
  expect(quizRedirect('#/ov/eksamen/histology')).toBeNull()
  expect(quizRedirect('#/ov/kort')).toBe('#/ov')
})

test('oppgavene vises uten å røpe svaret', () => {
  for (const task of tasks) {
    const { body } = render(ExamTaskPanel, { props: { task, seed: 3, code, onanswer: () => {} } })
    if (task.type !== 'calculate') expect(body, task.id).toContain(escapeHtml(task.prompt))
    if (task.explain) expect(body, task.id).not.toContain(escapeHtml(task.explain))
    if (task.type === 'open') expect(body, task.id).not.toContain(escapeHtml(task.keywords[0]))
    if (task.type === 'label') {
      expect(body.match(/<select/g), task.id).toHaveLength(task.labels.length)
    }
    expect(body, task.id).toContain('<button')
  }
})

test('lenkene til annen øving gjelder grupper som finnes', () => {
  const ids = profile.groups.map((group) => group.id)
  for (const id of Object.keys(EXAM_PAGE.more)) expect(ids).toContain(id)
})
