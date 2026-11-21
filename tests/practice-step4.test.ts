// Etappe Ø6: trinn 4 «Eksamen» i høyre panel (SPEC.md §2.5), forhåndstesten (§2.1), verdien
// (§2.6), koblingen nedover (§2.7) og lagringen (§5.2–5.4). I tillegg rettelsene av småfeilene
// fra Ø4/Ø5. Spørsmålene og stikkordene kommer fra innholdet; testene sjekker at koden leser
// dem riktig, ikke hva de er.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import PracticePanel from '../src/map/rail/PracticePanel.svelte'
import { loadGraph } from '../src/model/load'
import { cardReservations } from '../src/quiz/cardTask'
import { loadCatalog } from '../src/quiz/catalog'
import {
  clipKeyword,
  downwardCandidates,
  downwardFor,
  downwardStart,
  examAvailableFrom,
  examExampleKey,
  examResting,
  initialMarks,
  keywordGroups,
  lastShownDay,
  lookedFor,
  MAX_PULLED_PER_QUESTION,
  missedReactions,
  missingKeywords,
  pickDownward,
  planExamRound,
  pretestKey,
  questionOf,
} from '../src/quiz/examTask'
import { maskFor, recipeOf } from '../src/quiz/mask'
import { practice } from '../src/quiz/practice.svelte'
import { notLecturedParts, regulationReservations } from '../src/quiz/practiceContext'
import {
  buildExamRound,
  buildPretest,
  MAP_STEPS,
  pretestOffered,
  stairOfArea,
} from '../src/quiz/practiceStart'
import { EXAM_UI, PRACTICE_UI } from '../src/quiz/practiceText'
import {
  dayKey,
  emptyProgress,
  markExampleShown,
  type Progress,
  recordAnswers,
  recordShown,
  stairProgressOf,
} from '../src/quiz/progress'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { regItemOf, rowReservationNote, rowReservations, targetRows } from '../src/quiz/regTask'
import { gradeOf } from '../src/quiz/review'
import { markedQuestionScore, questionScore } from '../src/quiz/scoring'
import { guideMinutes, minutesPerPoint } from '../src/quiz/sets'
import type { Question } from '../src/quiz/schema'
import {
  advance,
  examTally,
  exampleNextKeyword,
  exampleSeen,
  noteDownward,
  pickQuestion,
  rateQuestion,
  revealedUnrated,
  revealKeywords,
  type Session,
  setAllMarks,
  setMark,
  skipQuestion,
  startSession,
} from '../src/quiz/session'
import {
  buildStairs,
  EXAM_REPEAT_DELAY_DAYS,
  EXAM_SESSION_QUESTIONS,
  keyQuestionProven,
  stepStatus,
} from '../src/quiz/stair'
import ExamPanel from '../src/quiz/ui/ExamPanel.svelte'
import { mentionsAny } from '../src/quiz/text'
import { allNames } from '../src/model/names'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const now = new Date(2026, 10, 20, 12)
const later = (days: number) => new Date(2026, 10, 20 + days, 12)

const glycolysis = stairOfArea(stairs, 'area-glycolysis')!
const pdh = stairOfArea(stairs, 'area-pdh-tca')!
const F26BP = 'q:q-f26bp-effector'
const PFK1 = 'q:q-pfk1-regulation'
const f26bp = questionOf(catalog, F26BP)!
const pfk1q = questionOf(catalog, PFK1)!

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function examSession(keys: string[], areaId = 'area-glycolysis'): Session {
  return startSession({
    areaId,
    step: 4,
    round: null,
    chunks: [{ keys, names: 'enzymes' }],
    valueBefore: 0,
    seed: 1,
  })!
}

function renderPanel(session: Session): string {
  practice.start(session)
  try {
    return render(ExamPanel, {
      props: {
        graph,
        stairs,
        onstart: () => {},
        onback: () => {},
        onclose: () => {},
        onend: () => {},
      },
    }).body
  } finally {
    practice.end()
  }
}

/* ---------- trinnet i kartet ---------- */

describe('trinn 4 i kartet (SPEC 2.5, 3.1)', () => {
  test('alle fire trinn øves i kartet, og trinn 4 startes fra Øv-panelet', () => {
    expect(MAP_STEPS).toEqual([1, 2, 3, 4])
    const starts: unknown[][] = []
    const { body } = render(PracticePanel, {
      props: {
        stairs,
        progress: emptyProgress(),
        areaId: 'area-glycolysis',
        due: 0,
        paused: false,
        onpick: () => {},
        onstart: (...args: unknown[]) => void starts.push(args),
        onresume: () => {},
      },
    })
    expect(body).toMatch(/aria-label="Trinn 4 Eksamen[^"]*\. Start\."/)
    expect(body).not.toContain('href="#/ov/forklar"')
  })

  test('q-f26bp-effector hører til glykolysen, er gjenganger og nøkkelspørsmål', () => {
    expect(f26bp.area).toBe('area-glycolysis')
    expect(f26bp.askedRepeatedly).toBe(true)
    expect(glycolysis.steps[3].tasks.map((task) => task.key)).toContain(F26BP)
    expect(glycolysis.steps[3].keyQuestions).toContain(F26BP)
  })

  test('kartet før fasit er stage-4: alt i temaets veier skjult, veien én nøytral strek', () => {
    expect(recipeOf(4)).toBe('stage-4')
    const mask = maskFor('stage-4', ['glycolysis'])
    expect(mask.pathways.glycolysis).toEqual(['neutral'])
    const view = read('src/views/MapView.svelte')
    // Etter «Vis sensorstikkord» står navnene igjen (stage-3), ikke før.
    expect(view).toContain("session.phase.kind === 'keys'")
    expect(view).toContain("(examOpen ? 'stage-3' : recipeOf(own.step, own.round))")
    // Høyre plass er én: trinn 4 står der detaljpanelet ellers står.
    expect(view).toMatch(/\{#if examShown\}[\s\S]*<ExamPanel[\s\S]*\{:else\}[\s\S]*<DetailPanel/)
    // Trinn 4 har ingen oppgavelinje.
    expect(view).toContain('practice.session?.step !== 4')
  })
})

/* ---------- økten ---------- */

describe('økten i trinn 4 (SPEC 2.0, 2.5, 5.3)', () => {
  test('inntil tre spørsmål, gjengangerne først', () => {
    const own = stairProgressOf(emptyProgress(), glycolysis.area.id)
    const keys = planExamRound(glycolysis.steps[3], own, now, 1)
    expect(keys.length).toBeLessThanOrEqual(EXAM_SESSION_QUESTIONS)
    expect(keys.length).toBeGreaterThan(0)
    const repeated = keys.map((key) => questionOf(catalog, key)!.askedRepeatedly)
    // Ingen gjenganger etter et spørsmål som ikke er gjenganger.
    expect(
      repeated.indexOf(false) === -1 || !repeated.slice(repeated.indexOf(false)).includes(true),
    ).toBe(true)
    expect(keys).toContain(F26BP)
  })

  test('første gang: ett spørsmål løst først (lavest vekttall, ikke nøkkelspørsmål), ikke stilt etterpå', () => {
    const session = buildExamRound(stairs, catalog, emptyProgress(), 'area-glycolysis', now, 1)!
    expect(session.intro?.kind).toBe('example')
    const key = session.intro?.kind === 'example' ? session.intro.key : ''
    expect(glycolysis.steps[3].keyQuestions).not.toContain(key)
    const points = questionOf(catalog, key)!.points
    for (const task of glycolysis.steps[3].tasks) {
      if (glycolysis.steps[3].keyQuestions.includes(task.key)) continue
      expect(questionOf(catalog, task.key)!.points).toBeGreaterThanOrEqual(points)
    }
    expect(session.items.map((item) => item.key)).not.toContain(key)
    expect(
      examExampleKey(catalog, glycolysis.steps[3], stairProgressOf(emptyProgress(), ''), now),
    ).toBe(key)
    // Når eksempelet er vist, kommer det ikke igjen.
    const shown = markExampleShown(emptyProgress(), 'area-glycolysis', 4, now)
    expect(buildExamRound(stairs, catalog, shown, 'area-glycolysis', now, 1)!.intro).toBeNull()
  })

  test('q-f26bp-effector kan besvares: vis stikkord, tre stillinger, ferdig vurdert, lagret', () => {
    const base = markExampleShown(emptyProgress(), 'area-glycolysis', 4, now)
    let session = buildExamRound(stairs, catalog, base, 'area-glycolysis', now, 1)!
    session = pickQuestion(session, F26BP)
    expect(session.items[session.at].key).toBe(F26BP)
    session = revealKeywords(session, initialMarks(f26bp))
    expect(session.phase.kind).toBe('keys')
    const { counting } = keywordGroups(f26bp)
    session = setAllMarks(
      session,
      counting.map((entry) => entry.index),
      'yes',
    )
    session = setMark(session, counting[2].index, 'partly')
    session = setMark(session, counting[1].index, 'no')
    const marks = session.phase.kind === 'keys' ? session.phase.marks : {}
    const score = markedQuestionScore(f26bp, marks)
    // Eksempelet i SPEC 10.1: 3 skrev det, 1 delvis, 1 ikke → 3,5 av 5 → 3 av 4 vekttall.
    expect(score.ticked).toBe(3.5)
    expect(score.points).toBe(3)
    expect(gradeOf('question', score.fraction)).toBe('again')
    session = rateQuestion(session, score.fraction)
    expect(session.phase.kind).toBe('rated')
    expect(examTally(session)?.rated).toBe(1)
    const saved = recordAnswers(base, { [F26BP]: score.fraction }, now)
    expect(saved.results[F26BP].history).toEqual([{ d: dayKey(now), s: 0.7 }])
    expect(saved.cards[F26BP]).toBeDefined()
    // Neste dag hviler spørsmålet (tre dager), og kommer igjen på dag tre.
    expect(examResting(saved.results[F26BP], later(1))).toBe(true)
    expect(examResting(saved.results[F26BP], later(EXAM_REPEAT_DELAY_DAYS))).toBe(false)
    const own = stairProgressOf(saved, glycolysis.area.id)
    expect(planExamRound(glycolysis.steps[3], own, later(1), 1)).not.toContain(F26BP)
    // Videre etter vurderingen.
    const moved = advance(session)
    expect(moved.at).toBe(session.at + 1)
  })

  test('hopp over teller ikke, og fritt valg legger spørsmålet foran resten', () => {
    let session = examSession([F26BP, PFK1])
    session = skipQuestion(session)
    expect(session.at).toBe(1)
    expect(session.first).toEqual({})
    expect(examTally(session)).toBeNull()
    session = pickQuestion(examSession([F26BP]), PFK1)
    expect(session.items.map((item) => item.key)).toEqual([PFK1, F26BP])
    expect(session.chunks[0].keys).toContain(PFK1)
  })
})

/* ---------- lukket bok ---------- */

describe('lukket bok (SPEC 2.5): fasit og emne finnes ikke i siden før «Vis sensorstikkord»', () => {
  test('før: oppgaveteksten og «Sensor ser etter N», ingen stikkord, ingen emner', () => {
    const body = renderPanel(examSession([PFK1, F26BP]))
    expect(body).toContain(pfk1q.prompt.split(' ').slice(0, 4).join(' '))
    expect(body).toContain(EXAM_UI.lookedFor(lookedFor(pfk1q)))
    for (const keyword of pfk1q.keywords) expect(body).not.toContain(keyword.text)
    for (const keyword of f26bp.keywords) expect(body).not.toContain(keyword.text)
    for (const text of [...pfk1q.notExpected, ...f26bp.notExpected])
      expect(body).not.toContain(text)
    // Emnene står hverken i hodet eller i listen (unntatt der emnet står i en oppgavetekst).
    for (const task of glycolysis.steps[3].tasks) {
      const topic = questionOf(catalog, task.key)!.topic
      if (pfk1q.prompt.includes(topic)) continue
      expect(body, topic).not.toContain(topic)
    }
    expect(body).toContain(EXAM_UI.reveal)
    expect(body).toContain('textarea')
  })

  test('etter: emnet, stikkordene med tre stillinger, «Sensor krever ikke» og ærlighetslinjen', () => {
    const session = revealKeywords(examSession([F26BP]), initialMarks(f26bp))
    const body = renderPanel(session)
    expect(body).toContain(f26bp.topic)
    for (const keyword of f26bp.keywords) expect(body).toContain(keyword.text)
    for (const text of f26bp.notExpected) expect(body).toContain(text)
    expect(body).toContain(EXAM_UI.honest)
    expect(body).toContain(EXAM_UI.marks.yes)
    expect(body).toContain(EXAM_UI.marks.partly)
    expect(body).toContain(EXAM_UI.marks.no)
    expect(body).toContain(EXAM_UI.rate)
  })

  test('tilbakemeldingen nevner det som mangler og det som er delvis, uten ros', () => {
    let session = revealKeywords(examSession([F26BP]), initialMarks(f26bp))
    const { counting } = keywordGroups(f26bp)
    session = setAllMarks(
      session,
      counting.map((entry) => entry.index),
      'yes',
    )
    session = setMark(session, counting[1].index, 'no')
    session = setMark(session, counting[2].index, 'partly')
    const marks = session.phase.kind === 'keys' ? session.phase.marks : {}
    session = rateQuestion(session, markedQuestionScore(f26bp, marks).fraction)
    const body = renderPanel(session)
    expect(body).toContain(EXAM_UI.feedbackPoints('3', '4'))
    expect(body).toContain('Mangler: «')
    expect(body).toContain('Delvis: «')
    expect(body).toContain(clipKeyword(counting[1].keyword.text))
    expect(body).toContain(EXAM_UI.feedbackBack(EXAM_REPEAT_DELAY_DAYS))
    expect(body).not.toMatch(/bra|flott|godt jobbet/i)
  })
})

/* ---------- verdien (SPEC 2.6) ---------- */

describe('tre stillinger → verdi (SPEC 2.5 punkt 6, 2.6, 5.2)', () => {
  const sample = {
    points: 4,
    keywords: [
      { bonus: false },
      { bonus: false },
      { bonus: false },
      { bonus: false },
      { bonus: true },
    ],
  }

  test('«delvis» teller halvt, tillegg teller ikke, poengene rundes til nærmeste halve', () => {
    const score = markedQuestionScore(sample, { 0: 'yes', 1: 'partly', 2: 'no', 4: 'yes' })
    expect(score.ticked).toBe(1.5)
    expect(score.total).toBe(4)
    expect(score.fraction).toBeCloseTo(0.375)
    expect(score.points).toBe(1.5)
    // Uten «delvis» gir det samme som dagens questionScore.
    expect(markedQuestionScore(sample, { 0: 'yes', 1: 'yes' })).toEqual(
      questionScore(sample, [0, 1]),
    )
  })

  test('`need`: N avkryssede gir full uttelling, også med halve', () => {
    const need = { ...sample, need: 2 }
    expect(markedQuestionScore(need, { 0: 'yes', 3: 'yes' }).fraction).toBe(1)
    expect(markedQuestionScore(need, { 0: 'yes', 3: 'partly' }).fraction).toBe(0.75)
  })

  test('karakteren følger 5.2: 100 % good, 80–99 % hard, under 80 % again', () => {
    expect(gradeOf('question', 1)).toBe('good')
    expect(gradeOf('question', 0.875)).toBe('hard')
    expect(gradeOf('question', 0.75)).toBe('again')
  })

  test('verdien i trinnet er snittet av dagsforsøkene; nøkkelspørsmål krever et forsinket forsøk', () => {
    let progress = recordAnswers(emptyProgress(), { [F26BP]: 1 }, now)
    const status = stepStatus(
      glycolysis.steps[3],
      stairProgressOf(progress, glycolysis.area.id),
      now,
    )
    expect(status.value).toBeCloseTo(1 / glycolysis.steps[3].counting.length)
    expect(keyQuestionProven(progress.results[F26BP])).toBe(false)
    progress = recordAnswers(progress, { [F26BP]: 0.75 }, later(EXAM_REPEAT_DELAY_DAYS))
    expect(keyQuestionProven(progress.results[F26BP])).toBe(true)
  })
})

/* ---------- forhåndstesten (SPEC 2.1) ---------- */

describe('forhåndstesten «Prøv et eksamensspørsmål først» (SPEC 2.1)', () => {
  test('glykolysen tilbyr den med en gjenganger; et tema uten gjenganger gjør det ikke', () => {
    expect(pretestOffered(stairs, catalog, emptyProgress(), 'area-glycolysis')).toBe(true)
    const key = pretestKey(catalog, glycolysis, stairProgressOf(emptyProgress(), ''))!
    expect(questionOf(catalog, key)!.askedRepeatedly).toBe(true)
    const session = buildPretest(stairs, catalog, emptyProgress(), 'area-glycolysis', now, 1)!
    expect(session.intro).toEqual({ kind: 'pretest', key })
    expect(session.items).toEqual([])
    for (const stair of stairs.areas.filter((entry) => entry.open)) {
      const repeated = stair.steps[3].tasks.some(
        (task) => questionOf(catalog, task.key)!.askedRepeatedly,
      )
      expect(pretestOffered(stairs, catalog, emptyProgress(), stair.area.id), stair.area.id).toBe(
        repeated,
      )
    }
  })

  test('gir verken poeng eller forfall: bare `shown` og `stairs[tema].pretest`', () => {
    const session = new ProgressSession(memoryStorage())
    session.load()
    const key = pretestKey(catalog, glycolysis, stairProgressOf(emptyProgress(), ''))!
    session.markShown(key, now)
    session.markDay('area-glycolysis', 'pretest', now)
    const saved = session.progress
    expect(saved.results[key].history).toEqual([])
    expect(saved.results[key].shown).toBe(dayKey(now))
    expect(saved.cards).toEqual({})
    expect(Object.values(saved.days).every((day) => day.done === 0)).toBe(true)
    expect(saved.stairs['area-glycolysis'].pretest).toBe(dayKey(now))
    const own = stairProgressOf(saved, 'area-glycolysis')
    const status = stepStatus(glycolysis.steps[3], own, now)
    expect(status.tried).toBe(0)
    expect(status.value).toBe(0)
    // Spørsmålet kommer tidligst i trinn 4 tre dager senere.
    expect(planExamRound(glycolysis.steps[3], own, later(2), 1)).not.toContain(key)
    expect(planExamRound(glycolysis.steps[3], own, later(3), 1)).toContain(key)
    expect(examAvailableFrom(saved.results[key])).toBe(dayKey(later(3)))
    // Og den tilbys ikke igjen.
    expect(pretestOffered(stairs, catalog, saved, 'area-glycolysis')).toBe(false)
  })

  test('panelet: lukket bok uten stillinger, så stikkordene uten vurdering', () => {
    const key = pretestKey(catalog, glycolysis, stairProgressOf(emptyProgress(), ''))!
    const question = questionOf(catalog, key)!
    const session = buildPretest(stairs, catalog, emptyProgress(), 'area-glycolysis', now, 1)!
    const before = renderPanel(session)
    expect(before).toContain(EXAM_UI.pretestKicker)
    for (const keyword of question.keywords) expect(before).not.toContain(keyword.text)
    const after = renderPanel(revealKeywords(session, initialMarks(question)))
    for (const keyword of question.keywords) expect(after).toContain(keyword.text)
    expect(after).not.toContain(EXAM_UI.rate)
    expect(after).not.toContain(EXAM_UI.marks.partly)
    expect(after).toContain(EXAM_UI.pretestBack)
  })

  test('valget står i midten av «Første gang i temaet», og MapView merker forhåndstesten', () => {
    const task = read('src/quiz/ui/CardTask.svelte')
    expect(task.indexOf('PRACTICE_UI.introPretest')).toBeGreaterThan(
      task.indexOf('PRACTICE_UI.introSeeFirst'),
    )
    expect(task.indexOf('PRACTICE_UI.introStart')).toBeGreaterThan(
      task.indexOf('PRACTICE_UI.introPretest'),
    )
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain("quizProgress.markDay(stair.area.id, 'pretest')")
    expect(panel).toContain('quizProgress.markShown(pretest)')
    expect(PRACTICE_UI.introPretest).toBe('Prøv et eksamensspørsmål først')
  })
})

/* ---------- koblingen nedover (SPEC 2.7) ---------- */

describe('koblingen nedover (SPEC 2.7): et stikkord satt til «ikke» henter frem høyst to', () => {
  const exists = (key: string) => stairs.tasks.has(key)

  test('spørsmålet har én reaksjon: den brukes; «delvis» henter ingenting', () => {
    const { counting } = keywordGroups(pfk1q)
    const none = { ...initialMarks(pfk1q) }
    for (const entry of counting) none[entry.index] = 'yes'
    expect(missedReactions(pfk1q, none)).toEqual([])
    expect(missedReactions(pfk1q, { ...none, [counting[0].index]: 'partly' })).toEqual([])
    expect(missedReactions(pfk1q, { ...none, [counting[0].index]: 'no' })).toEqual(['pfk1'])
  })

  test('flere reaksjoner og ingen stikkordkoblinger: ingenting hentes frem (q-f26bp-effector)', () => {
    expect(f26bp.links.reactions.length).toBeGreaterThan(1)
    // Uten stikkordkoblingene: spørsmålets egne reaksjoner er flere enn én, så ingenting.
    const unlinked = {
      ...f26bp,
      keywords: f26bp.keywords.map(({ text, lecture, bonus }) => ({ text, lecture, bonus })),
    }
    expect(missedReactions(unlinked, initialMarks(unlinked))).toEqual([])
    // Med koblingene i innholdet (ØI): bare reaksjonene stikkordene selv peker på.
    expect(missedReactions(f26bp, initialMarks(f26bp))).toEqual(['pfk1', 'fbpase1'])
  })

  test('stikkordets egne koblinger går foran spørsmålets', () => {
    const question = {
      keywords: [
        {
          text: 'a',
          lecture: true,
          bonus: false,
          links: { reactions: ['fbpase1'], metabolites: [], enzymes: [], pathways: [] },
        },
        { text: 'b', lecture: true, bonus: false },
      ],
      links: { reactions: ['pfk1'], pathways: [], enzymes: [], metabolites: [] },
    } as unknown as Question
    expect(missedReactions(question, { 0: 'no', 1: 'yes' })).toEqual(['fbpase1'])
    expect(missedReactions(question, { 0: 'yes', 1: 'no' })).toEqual(['pfk1'])
  })

  test('kandidatene finnes i trappen: reguleringskortet først, så «Hva skjer når»', () => {
    const candidates = downwardCandidates(['pfk1'], catalog, exists)
    expect(candidates[0]).toBe('card:regulators:pfk1')
    expect(candidates.length).toBeGreaterThan(MAX_PULLED_PER_QUESTION)
    for (const key of candidates.slice(1)) {
      expect(key.startsWith('regitem:')).toBe(true)
      const item = regItemOf(catalog, key, null)!
      expect(targetRows(item).some((row) => row.reaction.id === 'pfk1')).toBe(true)
    }
  })

  test('høyst to: bare kjente hentes frem, resten anbefales, til sammen høyst to', () => {
    const candidates = downwardCandidates(['pfk1'], catalog, exists)
    const all = pickDownward(candidates, () => true)
    expect(all.pull.length).toBe(MAX_PULLED_PER_QUESTION)
    expect(all.recommend).toEqual([])
    const none = pickDownward(candidates, () => false)
    expect(none.pull).toEqual([])
    expect(none.recommend.length).toBe(MAX_PULLED_PER_QUESTION)
    const one = pickDownward(candidates, (key) => key === candidates[2])
    expect(one.pull).toEqual([candidates[2]])
    expect(one.pull.length + one.recommend.length).toBeLessThanOrEqual(MAX_PULLED_PER_QUESTION)
  })

  test('i fremdriften: kjente oppgaver settes forfalt i dag, høyst to', () => {
    const candidates = downwardCandidates(['pfk1'], catalog, exists)
    const session = new ProgressSession(memoryStorage())
    session.load()
    // Tre kjente oppgaver (har repetisjonstilstand), forfall langt frem.
    for (const key of candidates.slice(0, 3)) {
      session.answer({ [key]: 1 }, later(-10))
    }
    const met = (key: string) => Object.hasOwn(session.progress.cards, key)
    const picked = pickDownward(candidates, met)
    const pulled = session.pullForward(picked.pull, now)
    expect(pulled.length).toBeLessThanOrEqual(MAX_PULLED_PER_QUESTION)
    expect(pulled.length).toBe(2)
    for (const key of pulled) {
      expect(new Date(session.progress.cards[key].due).getTime()).toBeLessThanOrEqual(now.getTime())
    }
  })

  test('panelet bruker koblingen og sier det med ord', () => {
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain('missedReactions(question, marks)')
    expect(panel).toContain('pickDownward(')
    expect(panel).toContain('quizProgress.pullForward(')
    expect(EXAM_UI.pulled('reguleringskortet for PFK-1 (trinn 3)')).toBe(
      'Lagt til i dagens repetisjon: reguleringskortet for PFK-1 (trinn 3).',
    )
  })
})

/* ---------- fritekst lagres ikke (SPEC 8.2) ---------- */

describe('fritekstsvaret lagres ikke i fremdriften (SPEC 8.2)', () => {
  test('panelet lagrer bare andelen; teksten går aldri til quizProgress', () => {
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    const calls = [...panel.matchAll(/quizProgress\.\w+\(([^)]*)\)/g)].map((match) => match[1])
    expect(calls.length).toBeGreaterThan(0)
    for (const args of calls) expect(args).not.toMatch(/\banswer\b/)
    expect(panel).toContain('quizProgress.answer({ [item.key]: result.fraction }, now)')
    // Kladden holdes bare i minnet (practice.svelte.ts), ikke i lagringen.
    expect(read('src/quiz/practice.svelte.ts')).not.toMatch(/localStorage\.setItem\([^)]*draft/i)
  })

  test('det som lagres for et svar, er dag og andel', () => {
    const progress: Progress = recordAnswers(emptyProgress(), { [F26BP]: 0.7 }, now)
    const text = JSON.stringify(progress)
    expect(text).not.toContain('Fruktose-2,6-bisfosfat aktiverer')
    expect(Object.keys(progress.results[F26BP]).sort()).toEqual(['history', 'n'])
    const shown = recordShown(emptyProgress(), F26BP, now)
    expect(Object.keys(shown.results[F26BP]).sort()).toEqual(['history', 'n', 'shown'])
    expect(lastShownDay(shown.results[F26BP])).toBe(dayKey(now))
  })
})

/* ---------- PDH og sitronsyresyklusen ---------- */

describe('PDH og sitronsyresyklusen har trinn 4', () => {
  test('økten bygges, og eksempelet er ikke et nøkkelspørsmål', () => {
    const session = buildExamRound(stairs, catalog, emptyProgress(), 'area-pdh-tca', now, 1)!
    expect(session.step).toBe(4)
    const example = session.intro?.kind === 'example' ? session.intro.key : null
    expect(example).not.toBeNull()
    expect(pdh.steps[3].keyQuestions).not.toContain(example)
    expect(session.items.length).toBeGreaterThan(0)
  })
})

/* ---------- rettelsene fra Ø4/Ø5 ---------- */

describe('rettelser fra Ø4/Ø5', () => {
  const pepck = graph.reactions.get('pep-carboxykinase')!

  test('(a) bare hele setninger: et sitat av uttrykket blir ikke et bruddstykke', () => {
    const parts = notLecturedParts(pepck.review.note)
    expect(parts.length).toBeGreaterThan(0)
    for (const part of parts) {
      expect(part).toMatch(/^Ikke fra forelesning[: ]/)
      expect(part.length).toBeGreaterThan('Ikke fra forelesning».'.length)
    }
    expect(parts).not.toContain('Ikke fra forelesning».')
    expect(notLecturedParts('Merket viser «Ikke fra forelesning». Resten.')).toEqual([])
  })

  test('(a) bare forbehold om reguleringen står på rader og reguleringskort', () => {
    expect(
      regulationReservations(
        'Ikke fra forelesning: at vann inngår. Ikke fra forelesning: mekanismen (allosterisk).',
      ).lines,
    ).toEqual(['Ikke fra forelesning: mekanismen (allosterisk).'])
    // Navnet på en regulator teller som at forbeholdet gjelder.
    expect(
      regulationReservations('Ikke fra forelesning: at Ca²⁺ særlig gjelder muskel.', ['Ca²⁺'])
        .lines,
    ).toHaveLength(1)
    // Kan det ikke avgjøres, vises hele notatet bak «Les mer» (unclear).
    const unclear = regulationReservations('Ikke fra forelesning: siste setning i forklaringen.')
    expect(unclear).toEqual({ lines: [], unclear: true })
    // cpt1: forbeholdet om at reaksjonen er reversibel, står ikke på reguleringsradene.
    const cpt1 = graph.reactions.get('cpt1')!
    for (const line of regulationReservations(cpt1.review.note).lines) {
      expect(line).not.toMatch(/reversibel/)
    }
    const card = catalog.cards.find((entry) => entry.id === 'card:regulators:pep-carboxykinase')
    if (card) {
      for (const line of cardReservations(graph, card)) expect(line).not.toMatch(/»\.$/)
    }
  })

  test('(a) radene i «Hva skjer når» bruker filteret, og «Les mer» bærer hele notatet', () => {
    const glucagon = regItemOf(catalog, 'regitem:glucagon:area-glycolysis', null)!
    for (const row of targetRows(glucagon)) {
      for (const part of rowReservations(row)) expect(part).toMatch(/^Ikke fra forelesning/)
      const note = rowReservationNote(row)
      if (note) expect(note).toBe(row.reaction.review.note)
    }
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('rowReservationNote(row, names)')
    expect(task).toContain('PRACTICE_UI.reservationMore')
  })

  test('(b) runde B: når radene ikke får plass i bildet, sier linjen det', () => {
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('offscreen = onfitreactions?.(ids) === false')
    expect(task).toContain('PRACTICE_UI.offscreen')
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain("return fits ? 'all' : 'some'")
    expect(read('src/views/MapView.svelte')).toContain("return fit !== 'some'")
  })

  test('(c) telefon: utzoomingen etter «Vis svar» venter på linjens nye høyde', () => {
    const view = read('src/views/MapView.svelte')
    const zoom = view.slice(view.indexOf('function zoomOutForAnswer'))
    expect(zoom.slice(0, 400)).toContain('requestAnimationFrame')
    expect(view).toContain('if (current && Math.abs(inset - zoomedInset) >= 1)')
  })

  test('(d) etter «Svar» rulles de rettede radene øverst i linjen', () => {
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('bind:this={rowsBox}')
    const check = task.slice(task.indexOf('function check()'), task.indexOf('function revealWhy()'))
    expect(check).toContain('bringRows()')
    expect(check).not.toContain('bringWhy()')
  })

  test('(e) runde A: «Hopp over» lover ikke at noe står lagret eller teller', () => {
    expect(PRACTICE_UI.whySkippedFree).not.toMatch(/teller|lagret/)
    expect(PRACTICE_UI.whySkipTitleFree).not.toMatch(/står lagret/)
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('counting ? PRACTICE_UI.whySkipped : PRACTICE_UI.whySkippedFree')
    expect(task).toContain('counting ? PRACTICE_UI.whySkipTitle : PRACTICE_UI.whySkipTitleFree')
  })
})

/* ---------- rettelsene etter kontrollen av Ø6 ---------- */

describe('rettelser etter kontrollen av Ø6', () => {
  function rated(session: Session, question: Question): Session {
    const revealed = revealKeywords(session, initialMarks(question))
    const marks = revealed.phase.kind === 'keys' ? revealed.phase.marks : {}
    return rateQuestion(revealed, markedQuestionScore(question, marks).fraction)
  }

  test('et vurdert spørsmål stilles ikke igjen når et annet velges fra listen (SPEC 5.3)', () => {
    let session = rated(examSession([F26BP, PFK1]), f26bp)
    expect(session.phase.kind).toBe('rated')
    const other = glycolysis.steps[3].tasks.find((task) => task.key !== F26BP && task.key !== PFK1)!
    session = pickQuestion(session, other.key)
    // Det vurderte er ferdig, det valgte står som nummer 2.
    expect(session.at).toBe(1)
    expect(session.items[0].key).toBe(F26BP)
    expect(session.items[1].key).toBe(other.key)
    session = skipQuestion(session)
    expect(session.items[session.at].key).toBe(PFK1)
    expect(session.items.slice(session.at).map((item) => item.key)).not.toContain(F26BP)
    // Det vurderte kan ikke velges på nytt i økten.
    expect(pickQuestion(session, F26BP)).toBe(session)
  })

  test('stikkord vist uten vurdering: spørsmålet regnes som ferdig og lagres som vist', () => {
    const revealed = revealKeywords(examSession([PFK1, F26BP]), initialMarks(pfk1q))
    expect(revealedUnrated(revealed)).toBe(PFK1)
    expect(revealedUnrated(examSession([PFK1]))).toBeNull()
    expect(revealedUnrated(rated(examSession([PFK1]), pfk1q))).toBeNull()
    const picked = skipQuestion(pickQuestion(revealed, F26BP))
    expect(picked.items.slice(picked.at).map((item) => item.key)).not.toContain(PFK1)
    // Panelet lagrer «vist» ved valg fra listen; kartet når økten avsluttes, byttes eller
    // siden lukkes.
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain('if (left && left !== taskKey) quizProgress.markShown(left)')
    const view = read('src/views/MapView.svelte')
    expect(view).toMatch(/function endPractice\(\): void \{\s*settleExam\(\)/)
    expect(view).toMatch(/settleExam\(\)\s*practice\.start\(session\)/)
    // Lytteren står også når kartet er forlatt for en annen visning (økten er da på pause).
    expect(view).toContain('settleOnPageHide(settleExam)')
    expect(view).not.toContain("removeEventListener('pagehide'")
    expect(read('src/quiz/practice.svelte.ts')).toContain(
      "window.addEventListener('pagehide', () => onLeave?.())",
    )
    // «Vist» hviler spørsmålet i tre dager.
    const shown = recordShown(emptyProgress(), PFK1, now)
    expect(examResting(shown.results[PFK1], later(1))).toBe(true)
  })

  test('løst eksempel: listen står ikke, og et påbegynt eksempel lagres når det forlates', () => {
    const session = buildExamRound(stairs, catalog, emptyProgress(), 'area-glycolysis', now, 1)!
    expect(session.intro?.kind).toBe('example')
    const body = renderPanel(session)
    expect(body).not.toContain(EXAM_UI.list(glycolysis.steps[3].tasks.length))
    expect(exampleSeen(session)).toBeNull()
    const key = session.intro?.kind === 'example' ? session.intro.key : ''
    expect(exampleSeen(exampleNextKeyword(session, 5))).toBe(key)
    expect(read('src/views/MapView.svelte')).toContain(
      'quizProgress.markExample(session.areaId, 4)',
    )
  })

  test('stillingene: piltastene flytter valget i gruppen, og «ikke» skilles fra «skrev det»', () => {
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain('onkeydown={(event) => onMarkKey(event, entry.index)}')
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])
      expect(panel).toContain(`'${key}'`)
    expect(panel).toContain(".tri button.no[aria-checked='true']")
  })

  test('stillingene forklares, og 0 krever et ekstra trykk', () => {
    const body = renderPanel(revealKeywords(examSession([F26BP]), initialMarks(f26bp)))
    expect(body).toContain(EXAM_UI.markLegend.replace(/«/g, '«'))
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain('if (result.ticked === 0 && !confirmZero)')
    expect(EXAM_UI.scoreDetail('4', 2, true)).toBe(
      'vekttall · oppgaven ber om 2: 4 skrevet, 2 teller',
    )
    expect(EXAM_UI.scoreDetail('1', 2, false)).toBe('vekttall · 1 av 2 stikkord')
    // Karakterlinjen lover ikke «kommer igjen» ved siden av «tidligst om 3 dager».
    expect(EXAM_UI.grades.again).not.toMatch(/kommer igjen/)
  })

  test('`need` oppfylt: ingenting «mangler», og ingenting hentes frem', () => {
    const exists = (key: string) => stairs.tasks.has(key)
    const withNeed = catalog.questions.filter((question) => question.need !== undefined)
    expect(withNeed.length).toBeGreaterThan(0)
    for (const question of withNeed) {
      const { counting } = keywordGroups(question)
      const marks = initialMarks(question)
      for (const entry of counting.slice(0, question.need)) marks[entry.index] = 'yes'
      expect(markedQuestionScore(question, marks).fraction, question.id).toBe(1)
      expect(missingKeywords(question, marks), question.id).toEqual([])
      expect(missedReactions(question, marks), question.id).toEqual([])
      expect(downwardFor(question, marks, catalog, exists), question.id).toEqual([])
    }
  })

  test('reserveregelen henter bare frem når stikkordet handler om styring og nevner regulatoren', () => {
    const exists = (key: string) => stairs.tasks.has(key)
    const missingOnly = (question: Question, index: number) => {
      const marks = initialMarks(question)
      for (const entry of keywordGroups(question).counting) marks[entry.index] = 'yes'
      marks[index] = 'no'
      return downwardFor(question, marks, catalog, exists)
    }
    // Spørsmål med én reaksjon der ingen stikkord handler om styringen av den: ingenting.
    for (const id of ['q-pdh-coenzymes', 'q-chemiosmosis', 'q-anaplerosis']) {
      const question = questionOf(catalog, `q:${id}`)
      if (!question) continue
      expect(question.links.reactions.length, id).toBe(1)
      for (const entry of keywordGroups(question).counting)
        expect(missingOnly(question, entry.index), `${id} ${entry.index}`).toEqual([])
    }
    // PFK-1: stikkordet om en regulator henter frem oppgaven om akkurat den regulatoren.
    const items = catalog.regulation.filter((item) =>
      item.rows.some((row) => row.reaction.id === 'pfk1' && row.expected !== 'none'),
    )
    let checked = 0
    for (const entry of keywordGroups(pfk1q).counting) {
      const own = items.filter((item) =>
        mentionsAny(entry.keyword.text, allNames(item.regulator.name)),
      )
      const out = missingOnly(pfk1q, entry.index)
      // Et stikkord som nevner et stoff uten å handle om styringen (reaksjonsligningen),
      // henter ingenting frem.
      if (own.length === 0 || out.length === 0) continue
      checked += 1
      const picked = pickDownward(out, () => true).pull
      expect(picked[0]).toBe('card:regulators:pfk1')
      expect(own.map((item) => item.id)).toContain(picked[1])
    }
    expect(checked).toBeGreaterThan(0)
  })

  test('det som hentes frem, kan øves fra oppsummeringen (trinn 3)', () => {
    expect(downwardStart(['card:regulators:pfk1'], stairs.tasks)).toEqual({
      areaId: 'area-glycolysis',
      round: 'C',
    })
    const regitem = [...stairs.tasks.values()].find((task) => task.key.startsWith('regitem:'))!
    expect(downwardStart([regitem.key], stairs.tasks)?.round).toBe('B')
    expect(downwardStart(['q:none'], stairs.tasks)).toBeNull()
    let session = advance(rated(examSession([F26BP]), f26bp))
    session = noteDownward(session, ['card:regulators:pfk1'])
    expect(noteDownward(session, ['card:regulators:pfk1'])).toBe(session)
    const body = renderPanel(session)
    expect(body).toContain(EXAM_UI.downwardGo(glycolysis.area.name.nb, 'C'))
    expect(body).toContain(EXAM_UI.summaryValue(glycolysis.steps[3].tasks.length))
  })

  test('tilbakemeldingen: «ingen kobling» uansett reserveregel, og kutt som ikke villeder', () => {
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).not.toContain('fallbackLink')
    expect(clipKeyword('Første del er lang nok. Andre del (med parentes) her.')).toBe(
      'Første del er lang nok. Andre del (med parentes) her.',
    )
    expect(clipKeyword('Forholdet styrer det hele: lavt forhold (forklaring).')).toBe(
      'Forholdet styrer det hele: lavt forhold (forklaring).',
    )
    expect(clipKeyword('En lang nok første del (forklaring).')).toBe('En lang nok første del …')
  })

  test('veiledende tid: vekttall × minutter per vekttall fra innholdet, ellers ærlig mangel', () => {
    // Eksamensformatet står i sets.yaml (ØI): merket viser tiden, regnet av vekttallene.
    const perPoint = minutesPerPoint(loadCatalog().sets)
    expect(perPoint).not.toBeNull()
    const question = loadCatalog().questions.find((q) => `q:${q.id}` === F26BP)!
    const body = renderPanel(examSession([F26BP]))
    expect(body).toContain(EXAM_UI.timeTag(guideMinutes(question.points, perPoint)!))
    expect(body).not.toContain(EXAM_UI.noTimeTag)
    // Uten format vises mangelen (koden har reserven, se ExamPanel).
    expect(read('src/quiz/ui/ExamPanel.svelte')).toContain('EXAM_UI.noTimeTag')
    expect(guideMinutes(4, null)).toBeNull()
  })

  test('forbehold som ordstammene ikke treffer, går bak «Les mer» i stedet for å falle bort', () => {
    expect(regulationReservations('Ikke fra forelesning: at vann inngår.')).toEqual({
      lines: [],
      unclear: true,
    })
  })

  test('telefon: senket ark flytter kartet når den nye høyden er målt, og merkene står over arket', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('if (examFitPending && Math.abs(inset - examInset) >= 1) fitExamNow()')
    expect(view).toContain('class:above-sheet={statusAboveSheet}')
    expect(view).toContain('.status-slot.above-sheet')
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain('onclick={() => (lowered = true)}')
    expect(panel).toContain('EXAM_UI.seeMap')
  })

  test('Øv-panelet: trinn 4-raden ser ut som en startknapp', () => {
    const { body } = render(PracticePanel, {
      props: {
        stairs,
        progress: emptyProgress(),
        areaId: 'area-glycolysis',
        due: 0,
        paused: false,
        onpick: () => {},
        onstart: () => {},
        onresume: () => {},
      },
    })
    expect(body).toContain(PRACTICE_UI.stepStartPanel)
  })

  test('trinn 1 og 3: kompartmentlinjen står på telefon, og radnavn brytes ved stavelser', () => {
    const card = read('src/quiz/ui/CardTask.svelte')
    expect(card).toContain("class:keep={card.kind.startsWith('compartment')}")
    expect(card).toContain('.note:not(.keep)')
    expect(read('src/quiz/ui/RegTask.svelte')).not.toContain('overflow-wrap: anywhere')
    expect(PRACTICE_UI.pausedMaskChip).toMatch(/Avslutt/)
  })
})
