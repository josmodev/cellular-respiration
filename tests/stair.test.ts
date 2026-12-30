// Tester for trappen (src/quiz/stair.ts): reglene med håndskrevne resultater, og
// strukturen mot det ekte innholdet (hvert tema gir en sammenhengende trapp, ingen
// oppgave står i to trinn, kjernen peker bare på id-er som finnes, pensumfilteret).
import { describe, expect, test } from 'vitest'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { inPensum } from '../src/quiz/areas'
import { CARD_KINDS, countsAsIrreversible } from '../src/quiz/cards'
import { loadCatalog } from '../src/quiz/catalog'
import { hubPosableUpTo } from '../src/quiz/hubs'
import type { SrsState } from '../src/quiz/scheduler'
import type { Question } from '../src/quiz/schema'
import {
  buildStairs,
  CLEARED_SCORE,
  continueStep,
  dayAttempts,
  daysBetween,
  deriveCore,
  isDayAttempt,
  KEY_QUESTION_DELAY_DAYS,
  keyQuestionProven,
  COLD_ATTEMPT_PROVES,
  mapOwner,
  MIN_COUNTING_TASKS,
  MIN_KEY_QUESTIONS,
  NAME_CARD_KINDS,
  nextRound,
  OVERDUE_FACTOR,
  PASS_SHARE,
  READY_THRESHOLD,
  roundAfter,
  type StairProgress,
  type StairStep,
  type StairTask,
  selectKeyQuestions,
  sits,
  type StepNo,
  type StepStatus,
  stepOfCardKind,
  stepStatus,
  STEPS,
  taskValue,
} from '../src/quiz/stair'

const graph = loadGraph().graph
const catalog = loadCatalog()
const all = buildStairs(graph, catalog, null)
/** Reglene for kjernen uten eksamensnivåene (de er dekket i tests/exam-depth.test.ts). */
const unlevelled = { ...catalog, depth: null }
const whole = buildStairs(graph, unlevelled, null)

/* ---------- hjelpere for de håndskrevne testene ---------- */

function task(key: string, overrides: Partial<StairTask> = {}): StairTask {
  return {
    key,
    family: 'card',
    step: 1,
    rounds: [],
    counts: true,
    core: true,
    areaId: 'area-test',
    areaIds: ['area-test'],
    week: 13,
    pathwayIds: [],
    debugLabel: key,
    ...overrides,
  }
}

function stepOf(step: StepNo, tasks: StairTask[], extra: Partial<StairStep> = {}): StairStep {
  const counting = tasks.filter((t) => t.counts)
  return {
    step,
    tasks,
    counting,
    rounds: {},
    unavailable: counting.length < MIN_COUNTING_TASKS ? 'too-few' : null,
    keyQuestions: [],
    fullNameRequired: [],
    ...extra,
  }
}

function history(...entries: [string, number][]): { history: { d: string; s: number }[] } {
  return { history: entries.map(([d, s]) => ({ d, s })) }
}

function progress(
  results: StairProgress['results'],
  states: StairProgress['states'] = {},
): StairProgress {
  return { results, states }
}

const NOW = new Date(2026, 10, 19, 12)

function reviewState(due: Date, scheduledDays: number): SrsState {
  return {
    due: due.toISOString(),
    stability: scheduledDays,
    difficulty: 5,
    scheduledDays,
    reps: 3,
    lapses: 0,
    learningSteps: 0,
    phase: 'review',
  }
}

function question(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    area: 'area-test',
    moduleWeek: 13,
    topic: id,
    type: 'explain',
    points: 3,
    prompt: 'x',
    keywords: [
      { text: 'a', lecture: true, bonus: false },
      { text: 'b', lecture: true, bonus: false },
    ],
    notExpected: [],
    links: { pathways: [], reactions: [], enzymes: [], metabolites: [] },
    askedRepeatedly: false,
    origin: 'lecture',
    review: { status: 'draft', sources: [] },
    ...overrides,
  } as Question
}

/* ---------- dagsforsøk og verdi ---------- */

describe('dagsforsøk', () => {
  test('bare første forsøk hver dag teller, eldste først', () => {
    const attempts = dayAttempts([
      { d: '2026-11-18', s: 0 },
      { d: '2026-11-18', s: 1 },
      { d: '2026-11-17', s: 0.5 },
      { d: '2026-11-19', s: 1 },
    ])
    expect(attempts).toEqual([
      { d: '2026-11-17', s: 0.5 },
      { d: '2026-11-18', s: 0 },
      { d: '2026-11-19', s: 1 },
    ])
  })

  test('et forsøk er dagsforsøk bare når oppgaven ikke er prøvd den dagen', () => {
    expect(isDayAttempt(undefined, '2026-11-19')).toBe(true)
    expect(isDayAttempt(history(['2026-11-18', 1]), '2026-11-19')).toBe(true)
    expect(isDayAttempt(history(['2026-11-19', 0]), '2026-11-19')).toBe(false)
  })

  test('dager mellom to datoer, også over månedsskifte og sommertid', () => {
    expect(daysBetween('2026-11-18', '2026-11-19')).toBe(1)
    expect(daysBetween('2026-02-27', '2026-03-02')).toBe(3)
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2)
  })
})

describe('oppgaveverdi', () => {
  test('usett oppgave er 0', () => {
    expect(taskValue(undefined, undefined, NOW)).toBe(0)
  })

  test('snittet av de tre siste dagsforsøkene; gjentakelser samme dag teller ikke', () => {
    const result = history(
      ['2026-11-10', 0],
      ['2026-11-12', 0],
      ['2026-11-12', 1],
      ['2026-11-14', 1],
      ['2026-11-16', 0.5],
    )
    // Dagsforsøkene er 0, 0, 1, 0,5; de tre siste er 0, 1, 0,5.
    expect(taskValue(result, undefined, NOW)).toBeCloseTo(0.5)
  })

  test('halveres når oppgaven har forfalt med mer enn ett intervall', () => {
    const result = history(['2026-11-01', 1], ['2026-11-05', 1])
    const longOverdue = reviewState(new Date(2026, 10, 10, 12), 4)
    const justDue = reviewState(new Date(2026, 10, 17, 12), 4)
    expect(taskValue(result, longOverdue, NOW)).toBe(OVERDUE_FACTOR)
    expect(taskValue(result, justDue, NOW)).toBe(1)
  })
})

describe('sitter', () => {
  test('krever et klart dagsforsøk minst én dag etter et tidligere forsøk', () => {
    expect(sits('map-name', history(['2026-11-18', 1]))).toBe(false)
    expect(sits('map-name', history(['2026-11-18', 1], ['2026-11-18', 1]))).toBe(false)
    expect(sits('map-name', history(['2026-11-17', 0], ['2026-11-18', 1]))).toBe(true)
    expect(sits('map-name', history(['2026-11-17', 1], ['2026-11-18', 0]))).toBe(false)
  })

  test('«klart» følger oppgavetypen', () => {
    expect(CLEARED_SCORE.card).toBe(0.5)
    expect(sits('card', history(['2026-11-17', 0], ['2026-11-18', 0.5]))).toBe(true)
    expect(sits('regitem', history(['2026-11-17', 1], ['2026-11-18', 0.75]))).toBe(false)
    expect(sits('question', history(['2026-11-17', 1], ['2026-11-18', 0.79]))).toBe(false)
    expect(sits('question', history(['2026-11-17', 0], ['2026-11-18', 0.8]))).toBe(true)
  })
})

describe('nøkkelspørsmål', () => {
  test('et forsøk tidligst tre dager etter at stikkordene sist ble vist', () => {
    const later = `2026-11-${10 + KEY_QUESTION_DELAY_DAYS}`
    expect(keyQuestionProven(history(['2026-11-10', 0.5], [later, 0.75]))).toBe(true)
    expect(keyQuestionProven(history(['2026-11-10', 0.5], ['2026-11-12', 1]))).toBe(false)
    // Forsøket samme dag etter fasit teller ikke, og flytter «sist vist».
    expect(
      keyQuestionProven(history(['2026-11-10', 0.5], ['2026-11-12', 0.2], ['2026-11-13', 1])),
    ).toBe(false)
  })

  test('forhåndstest eller løst eksempel teller som vist', () => {
    expect(keyQuestionProven({ ...history(['2026-11-13', 1]), shown: '2026-11-12' })).toBe(false)
    expect(keyQuestionProven({ ...history(['2026-11-13', 1]), shown: '2026-11-09' })).toBe(true)
  })

  test('første forsøk uten å ha sett stikkordene beviser ikke (spredning, SPEC 1.2)', () => {
    expect(COLD_ATTEMPT_PROVES).toBe(false)
    expect(keyQuestionProven(history(['2026-11-13', 0.75]))).toBe(false)
    expect(keyQuestionProven(history(['2026-11-13', 1]))).toBe(false)
    expect(keyQuestionProven(undefined)).toBe(false)
  })

  test('stikkord vist samme dag (forhåndstest, løst eksempel) regnes som før forsøket', () => {
    expect(keyQuestionProven({ ...history(['2026-11-18', 1]), shown: '2026-11-18' })).toBe(false)
    expect(
      keyQuestionProven({
        ...history(['2026-11-10', 0.2], ['2026-11-18', 1]),
        shown: '2026-11-18',
      }),
    ).toBe(false)
    expect(
      keyQuestionProven({
        ...history(['2026-11-10', 0.2], ['2026-11-18', 1]),
        shown: '2026-11-15',
      }),
    ).toBe(true)
  })

  test('gjengangerne, fylt opp med eksamensomskrevne og deretter høyest vekttall', () => {
    const qs = [
      question('q-a', { points: 2 }),
      question('q-b', { points: 4 }),
      question('q-c', { origin: 'exam-paraphrased', points: 1 }),
      question('q-d', { askedRepeatedly: true }),
    ]
    expect(selectKeyQuestions(qs).map((q) => q.id)).toEqual(['q-d', 'q-c'])
    expect(selectKeyQuestions(qs.slice(0, 2)).map((q) => q.id)).toEqual(['q-b', 'q-a'])
    const many = [
      question('q-x', { askedRepeatedly: true }),
      question('q-y', { askedRepeatedly: true }),
      question('q-z', { askedRepeatedly: true }),
    ]
    expect(selectKeyQuestions(many)).toHaveLength(3)
    expect(MIN_KEY_QUESTIONS).toBe(2)
  })
})

/* ---------- tilstand ---------- */

describe('tilstanden til et trinn', () => {
  const tasks = ['card:a', 'card:b', 'card:c', 'card:d', 'card:e'].map((key) => task(key))
  const step1 = stepOf(1, [...tasks, task('card:rest', { counts: false, core: false })])

  test('ikke begynt, i gang, klar for neste', () => {
    expect(stepStatus(step1, progress({}), NOW).state).toBe('none')
    // Den som ikke teller, gjør ikke trinnet «i gang».
    expect(
      stepStatus(step1, progress({ 'card:rest': history(['2026-11-18', 1]) }), NOW).state,
    ).toBe('none')
    expect(stepStatus(step1, progress({ 'card:a': history(['2026-11-18', 1]) }), NOW).state).toBe(
      'ongoing',
    )
    const ready = Object.fromEntries(tasks.map((t) => [t.key, history(['2026-11-18', 1])]))
    const status = stepStatus(step1, progress(ready), NOW)
    expect(status.value).toBeGreaterThanOrEqual(READY_THRESHOLD)
    expect(status.state).toBe('ready')
    expect(status.passesNow).toBe(false)
  })

  test(`bestått når minst ${PASS_SHARE * 100} % sitter`, () => {
    const results = Object.fromEntries(
      tasks.map((t, at) => [
        t.key,
        at < 4 ? history(['2026-11-17', 1], ['2026-11-18', 1]) : history(['2026-11-18', 0]),
      ]),
    )
    const status = stepStatus(step1, progress(results), NOW)
    expect(status.sitting).toBe(4)
    expect(status.passesNow).toBe(true)
    expect(status.state).toBe('passed')
  })

  test('trenger repetisjon når et bestått trinn har falt under 60 % over det som er sett', () => {
    const results = Object.fromEntries(
      tasks.map((t) => [t.key, history(['2026-11-10', 1], ['2026-11-15', 0], ['2026-11-18', 0])]),
    )
    expect(stepStatus(step1, progress(results), NOW, '2026-11-12').state).toBe('rep')
  })

  test('nye oppgaver senker ikke et bestått trinn', () => {
    const results = { 'card:a': history(['2026-11-10', 1], ['2026-11-12', 1]) }
    const status = stepStatus(step1, progress(results), NOW, '2026-11-12')
    expect(status.state).toBe('passed')
    expect(status.untried).toBe(4)
  })

  test('strek ved færre enn tre tellende oppgaver eller når veien ikke er tegnet', () => {
    const few = stepOf(1, [task('card:a'), task('card:b')])
    expect(stepStatus(few, progress({}), NOW).state).toBe('na')
    const notDrawn = { ...stepOf(2, tasks), unavailable: 'not-drawn' as const }
    expect(stepStatus(notDrawn, progress({}), NOW).state).toBe('na')
  })

  test('trinn 2 krever fullt navn på hvert kjerneenzym', () => {
    const names = ['map:name:enzyme:x', 'map:name:enzyme:y', 'map:name:metabolite:z'].map((key) =>
      task(key, { family: 'map-name', step: 2 }),
    )
    const step2 = stepOf(2, names, { fullNameRequired: ['map:name:enzyme:x', 'map:name:enzyme:y'] })
    const sitting = Object.fromEntries(
      names.map((t) => [t.key, history(['2026-11-17', 1], ['2026-11-18', 1])]),
    )
    const without = stepStatus(step2, progress(sitting), NOW)
    expect(without.passesNow).toBe(false)
    expect(without.missingFullNames).toEqual(['map:name:enzyme:x', 'map:name:enzyme:y'])
    const withFull = {
      ...sitting,
      'map:name:enzyme:x': { ...sitting['map:name:enzyme:x'], full: '2026-11-17' },
      'map:name:enzyme:y': { ...sitting['map:name:enzyme:y'], full: '2026-11-18' },
    }
    expect(stepStatus(step2, progress(withFull), NOW).passesNow).toBe(true)
  })

  test('trinn 4: verdi og nøkkelspørsmål, ikke 80 %-regelen', () => {
    const qs = ['q:a', 'q:b', 'q:c'].map((key) => task(key, { family: 'question', step: 4 }))
    const step4 = stepOf(4, qs, { keyQuestions: ['q:a', 'q:b'] })
    // Ett forsøk første dag beviser ingenting: trinnet kan ikke bestås på én økt.
    const once = Object.fromEntries(qs.map((t) => [t.key, history(['2026-11-18', 1])]))
    const first = stepStatus(step4, progress(once), NOW)
    expect(first.passesNow).toBe(false)
    expect(first.missingKeyQuestions).toEqual(['q:a', 'q:b'])
    // Tre dager senere, uten å ha sett stikkordene imellom: bevist. Ingen av dem «sitter»
    // etter 80 %-regelen, men den gjelder ikke trinn 4.
    const later = Object.fromEntries(
      qs.map((t) => [t.key, history(['2026-11-12', 0.5], ['2026-11-15', 1])]),
    )
    const status = stepStatus(step4, progress(later), NOW)
    expect(status.passesNow).toBe(true)
    const shortGap = { ...later, 'q:a': history(['2026-11-14', 0.5], ['2026-11-15', 1]) }
    const missing = stepStatus(step4, progress(shortGap), NOW)
    expect(missing.passesNow).toBe(false)
    expect(missing.missingKeyQuestions).toEqual(['q:a'])
  })
})

describe('«Fortsett»', () => {
  const status = (step: StepNo, state: StepStatus['state']): StepStatus => ({
    step,
    state,
    unavailable: state === 'na' ? 'too-few' : null,
    value: 0,
    seenValue: 0,
    counting: 0,
    tried: 0,
    sitting: 0,
    passesNow: false,
    untried: 0,
    missingKeyQuestions: [],
    missingFullNames: [],
  })

  test('laveste trinn under 60 % eller som trenger repetisjon', () => {
    expect(
      continueStep([
        status(1, 'passed'),
        status(2, 'ongoing'),
        status(3, 'none'),
        status(4, 'none'),
      ]),
    ).toBe(2)
    expect(
      continueStep([status(1, 'rep'), status(2, 'ongoing'), status(3, 'none'), status(4, 'none')]),
    ).toBe(1)
    expect(
      continueStep([status(1, 'ready'), status(2, 'passed'), status(3, 'none'), status(4, 'none')]),
    ).toBe(3)
  })

  test('er alle over 60 %, det laveste som ikke er bestått', () => {
    expect(
      continueStep([
        status(1, 'passed'),
        status(2, 'ready'),
        status(3, 'ready'),
        status(4, 'passed'),
      ]),
    ).toBe(2)
  })

  test('strek hoppes over, og alt bestått gir ingenting', () => {
    expect(
      continueStep([status(1, 'passed'), status(2, 'na'), status(3, 'none'), status(4, 'none')]),
    ).toBe(3)
    expect(
      continueStep([
        status(1, 'passed'),
        status(2, 'na'),
        status(3, 'passed'),
        status(4, 'passed'),
      ]),
    ).toBe(null)
  })

  test('rundene tilbys i rekkefølge, og C er der man blir', () => {
    expect(nextRound(1)).toBe(null)
    expect(nextRound(4, 'C')).toBe(null)
    // `reached` er den høyeste runden nådd (SPEC 5.4): den tilbys til den er fullført.
    expect(nextRound(2)).toBe('A')
    expect(nextRound(2, 'A')).toBe('A')
    expect(nextRound(3, 'B')).toBe('B')
    expect(nextRound(3, 'C')).toBe('C')
    // Når en runde er fullført, er neste runde nådd.
    expect(roundAfter(2, 'A')).toBe('B')
    expect(roundAfter(3, 'B')).toBe('C')
    expect(roundAfter(3, 'C')).toBe('C')
    expect(roundAfter(1, 'A')).toBe(null)
  })
})

/* ---------- mot det ekte innholdet ---------- */

describe('trappen for det ekte innholdet', () => {
  test('hvert tema har fire trinn med oppgaver bare fra temaet', () => {
    expect(all.areas.map((stair) => stair.area.id)).toEqual(
      catalog.index.areas.map((area) => area.id),
    )
    for (const stair of all.areas) {
      expect(stair.steps.map((step) => step.step)).toEqual([...STEPS])
      for (const step of stair.steps) {
        for (const t of step.tasks) {
          expect(t.step, t.key).toBe(step.step)
          expect(t.areaId, t.key).toBe(stair.area.id)
        }
        expect(step.counting.every((t) => t.counts && step.tasks.includes(t))).toBe(true)
        expect(step.counting).toHaveLength(step.tasks.filter((t) => t.counts).length)
        const expected =
          step.step === 2 && !stair.drawn
            ? 'not-drawn'
            : step.counting.length < MIN_COUNTING_TASKS
              ? 'too-few'
              : null
        expect(step.unavailable, `${stair.area.id} trinn ${step.step}`).toBe(expected)
      }
    }
  })

  test('ingen oppgave står i to trinn eller i to temaer', () => {
    const seen = new Map<string, string>()
    for (const stair of all.areas) {
      for (const step of stair.steps) {
        for (const t of step.tasks) {
          const where = `${stair.area.id}/${step.step}`
          expect(seen.get(t.key), `${t.key} i ${where}`).toBeUndefined()
          seen.set(t.key, where)
        }
      }
    }
    for (const t of all.across) {
      expect(seen.has(t.key), t.key).toBe(false)
      seen.set(t.key, 'across')
    }
    expect(seen.size).toBe(all.tasks.size)
  })

  test('rundene i trinn 2 og 3 peker bare på oppgaver som finnes', () => {
    for (const stair of all.areas) {
      for (const step of stair.steps) {
        for (const [round, list] of Object.entries(step.rounds)) {
          for (const t of list ?? []) {
            expect(all.tasks.get(t.key), `${stair.area.id} ${step.step}${round} ${t.key}`).toBe(t)
            expect(t.rounds, t.key).toContain(round)
          }
        }
      }
      const [, step2, step3] = stair.steps
      // Runde C i trinn 2 er temaets egne navn; A og B kan gå over andres stoffer.
      expect(
        step2.rounds.C?.every((t) => t.areaId === stair.area.id && t.family === 'map-name'),
      ).toBe(true)
      expect(step2.rounds.A?.every((t) => t.family === 'map-find')).toBe(true)
      expect(step2.rounds.B?.every((t) => t.family === 'map-name')).toBe(true)
      expect(step2.counting.every((t) => t.family === 'map-name' && t.core)).toBe(true)
      expect(step3.rounds.A).toEqual(step3.rounds.B)
      expect(step3.rounds.C?.every((t) => t.family === 'card')).toBe(true)
    }
  })

  test('kortene deles mellom trinn 1 og trinn 3 runde C', () => {
    expect(CARD_KINDS.filter((kind) => stepOfCardKind(kind) === 1)).toEqual([...NAME_CARD_KINDS])
    for (const card of catalog.cards) {
      const t = whole.tasks.get(card.id)
      expect(t, card.id).toBeDefined()
      expect(t?.step, card.id).toBe(stepOfCardKind(card.kind))
      expect(t?.areaId).toBe(card.area.id)
    }
    for (const stair of [...all.areas, ...whole.areas]) {
      const [step1, , step3] = stair.steps
      // I trinn 1 teller bare kjernen, og kjernen står først.
      expect(step1.counting.every((t) => t.core)).toBe(true)
      const firstRest = step1.tasks.findIndex((t) => !t.core)
      if (firstRest >= 0) expect(step1.tasks.slice(firstRest).every((t) => !t.core)).toBe(true)
      expect(step3.tasks.filter((t) => t.family === 'card').every((t) => t.counts)).toBe(true)
    }
  })

  test('«Hva skjer når» er trinn 3, knutepunktene står utenfor trappen', () => {
    for (const item of catalog.regulation) {
      const t = all.tasks.get(item.id)
      expect(t?.step, item.id).toBe(3)
      expect(t?.rounds).toEqual(['A', 'B'])
    }
    for (const hub of catalog.hubs) expect(all.tasks.get(hub.key)?.step, hub.key).toBe('across')
    expect(all.across).toHaveLength(catalog.hubs.length)
  })

  test('trinn 4 er alle spørsmålene i temaet, gjengangerne først', () => {
    for (const stair of all.areas) {
      const step4 = stair.steps[3]
      const own = catalog.questions.filter((q) => q.area === stair.area.id)
      expect(step4.tasks.map((t) => t.key).sort()).toEqual(own.map((q) => `q:${q.id}`).sort())
      const repeated = own.filter((q) => q.askedRepeatedly).length
      expect(
        step4.tasks
          .slice(0, repeated)
          .every((t) => own.find((q) => `q:${q.id}` === t.key)?.askedRepeatedly),
      ).toBe(true)
      expect(step4.keyQuestions.every((key) => step4.tasks.some((t) => t.key === key))).toBe(true)
      expect(step4.keyQuestions.length).toBeGreaterThanOrEqual(
        Math.min(MIN_KEY_QUESTIONS, own.length),
      )
    }
  })

  test('en kartoppgave eies av det første temaet (områdefilen) som har målet på veien', () => {
    const order = catalog.index.areas.map((area) => area.id)
    for (const prompt of catalog.mapPrompts) {
      const t = whole.tasks.get(prompt.key)
      const areas = prompt.pathwayIds
        .map((id) => catalog.index.ofPathway.get(id)?.id)
        .filter((id) => id !== undefined)
      if (areas.length === 0) {
        expect(t, prompt.key).toBeUndefined()
        continue
      }
      const first = [...areas].sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]
      expect(t?.areaId, prompt.key).toBe(first)
      expect(mapOwner(graph, catalog, prompt)?.areaId).toBe(t?.areaId)
    }
  })

  test('kjernen peker bare på id-er som finnes, og hvert innslag har en grunn', () => {
    const questions = new Map(catalog.questions.map((q) => [q.id, q]))
    for (const stair of all.areas) {
      const { core } = stair
      for (const entry of core.reactions) {
        expect(graph.reactions.has(entry.id), entry.id).toBe(true)
        expect(catalog.index.ofReaction.get(entry.id)?.id, entry.id).toBe(stair.area.id)
        expect(entry.reasons.length, entry.id).toBeGreaterThan(0)
        expect(entry.reasons.includes('exam-link')).toBe(entry.questions.length > 0)
        for (const id of entry.questions) {
          const links = questions.get(id)?.links
          const viaEnzyme = entry.enzymeId !== undefined && links?.enzymes.includes(entry.enzymeId)
          expect(links?.reactions.includes(entry.id) || viaEnzyme, id).toBe(true)
        }
        if (entry.enzymeId) expect(core.enzymeIds.has(entry.enzymeId)).toBe(true)
      }
      for (const entry of core.metabolites) {
        expect(graph.metabolites.has(entry.id), entry.id).toBe(true)
        expect(entry.reasons.length, entry.id).toBeGreaterThan(0)
        for (const id of entry.via)
          expect(core.reactionIds.has(id), `${entry.id} via ${id}`).toBe(true)
        if (entry.reasons.includes('hub')) expect(graph.metabolites.get(entry.id)?.hub).toBe(true)
        expect(entry.reasons.includes('exam-link')).toBe(entry.questions.length > 0)
        for (const id of entry.questions) {
          expect(questions.get(id)?.links.metabolites, id).toContain(entry.id)
        }
      }
      for (const id of core.enzymes) expect(graph.enzymes.has(id), id).toBe(true)
      // Hele veien = det temaet eier som ikke er kjerne.
      expect(stair.reactionIds.filter((id) => core.reactionIds.has(id))).toHaveLength(
        core.reactions.length,
      )
    }
  })

  test('kjerneenzymene i trinn 2 står på listen over fullt navn', () => {
    for (const stair of all.areas) {
      const step2 = stair.steps[1]
      for (const key of step2.fullNameRequired) {
        expect(
          step2.counting.some((t) => t.key === key),
          key,
        ).toBe(true)
        // Kjerne i et tema; oppgaven eies av det første temaet som har enzymet på veien.
        const id = key.replace('map:name:enzyme:', '')
        expect(
          all.areas.some((other) => other.core.enzymeIds.has(id)),
          key,
        ).toBe(true)
      }
    }
  })
})

describe('pensum hittil', () => {
  const weeks = catalog.weeks

  test('alt i trappen er fra en moduluke som er med', () => {
    for (const week of weeks) {
      const stairs = buildStairs(graph, catalog, week)
      for (const t of stairs.tasks.values())
        expect(inPensum(t.week, week), `${t.key} i ${week}`).toBe(true)
      for (const stair of stairs.areas) {
        for (const entry of [...stair.core.reactions, ...stair.core.metabolites]) {
          expect(entry.week, entry.id).toBeLessThanOrEqual(week)
        }
      }
    }
  })

  test('en senere moduluke tar med alt fra en tidligere, og kjernen vokser', () => {
    let previous = new Set<string>()
    let previousCore = new Set<string>()
    for (const week of [...weeks, null]) {
      const stairs = buildStairs(graph, catalog, week)
      const keys = new Set(stairs.tasks.keys())
      for (const key of previous) expect(keys.has(key), `${key} fra før ${week}`).toBe(true)
      const core = new Set(
        stairs.areas.flatMap((s) => [
          ...s.core.reactions.map((r) => `${s.area.id}:r:${r.id}`),
          ...s.core.metabolites.map((m) => `${s.area.id}:m:${m.id}`),
        ]),
      )
      for (const key of previousCore) expect(core.has(key), key).toBe(true)
      previous = keys
      previousCore = core
    }
    expect(previous.size).toBe(all.tasks.size)
  })

  test('temaene åpnes etter moduluken de foreleses i', () => {
    const first = buildStairs(graph, catalog, weeks[0])
    expect(first.areas.some((stair) => !stair.open)).toBe(true)
    expect(all.areas.every((stair) => stair.open)).toBe(true)
    for (const stair of first.areas) {
      if (!stair.open) expect(stair.steps.every((step) => step.tasks.length === 0)).toBe(true)
    }
  })

  test('kjernen tar bare med spørsmålslenker fra spørsmål i pensum', () => {
    for (const week of weeks) {
      for (const area of catalog.index.areas) {
        const core = deriveCore(graph, catalog, area, week)
        for (const entry of core.reactions) {
          for (const id of entry.questions) {
            const q = catalog.questions.find((candidate) => candidate.id === id)
            expect(q && inPensum(q.moduleWeek, week), id).toBe(true)
          }
        }
      }
    }
  })
})

/* ---------- funn fra gjennomgangen av etappe Ø0 ---------- */

describe('gjennomgangen av Ø0', () => {
  const weeks = catalog.weeks

  test('runde A og B går bare langs temaets veier som er i pensum (spec M1)', () => {
    for (const week of [...weeks, null]) {
      const stairs = buildStairs(graph, catalog, week)
      for (const stair of stairs.areas) {
        const step2 = stair.steps[1]
        const inPensumPaths = stair.area.pathways.filter((id) =>
          inPensum(catalog.index.weekOfPathway.get(id) ?? stair.area.moduleWeek, week),
        )
        // Tegnet på en vei i pensum, eller hovedstoff/enzym i et trinn på en slik vei (en
        // delt stasjon tegnet på en annen vei, se «runde B går hele veien»).
        const onSteps = new Set<string>()
        for (const id of inPensumPaths) {
          for (const s of pathwaySteps(graph, id)) {
            for (const p of [...s.substrates, ...s.products]) onSteps.add(`metabolite:${p.m}`)
            if (s.enzyme) onSteps.add(`enzyme:${s.enzyme.id}`)
          }
        }
        for (const round of ['A', 'B'] as const) {
          for (const t of step2.rounds[round] ?? []) {
            expect(
              t.pathwayIds.some((id) => inPensumPaths.includes(id)) ||
                onSteps.has(t.key.replace(/^map:(name|find):/, '')),
              `${stair.area.id} ${round} ${t.key} i ${week}`,
            ).toBe(true)
          }
        }
        if (!stair.open) {
          expect(step2.rounds.A ?? [], `${stair.area.id} i ${week}`).toEqual([])
          expect(step2.rounds.B ?? [], `${stair.area.id} i ${week}`).toEqual([])
        }
      }
    }
  })

  test('enzymer eies som stoffer: første tema i områdefilen, tidligste uke der (spec M2)', () => {
    for (const prompt of catalog.mapPrompts.filter((p) => p.target === 'enzyme')) {
      const owner = mapOwner(graph, catalog, prompt)
      if (!owner) continue
      // Uken er den tidligste av enzymets trinn i eiertemaet.
      const ownerArea = catalog.index.byId.get(owner.areaId)
      const weeksInOwner = prompt.pathwayIds
        .filter((id) => catalog.index.ofPathway.get(id)?.id === owner.areaId)
        .flatMap((id) => pathwaySteps(graph, id))
        .filter((step) => step.enzyme?.id === prompt.id)
        .map(
          (step) =>
            catalog.index.weekOfReaction.get(step.reaction.id) ??
            ownerArea?.moduleWeek ??
            Number.MAX_SAFE_INTEGER,
        )
      expect(owner.week, prompt.key).toBe(Math.min(...weeksInOwner))
    }
    // Et enzym som står i et tema fra moduluke 13, er med når pensum er moduluke 13.
    const early = buildStairs(graph, catalog, weeks[0])
    for (const stair of early.areas) {
      for (const id of stair.core.enzymes) {
        const key = `map:name:enzyme:${id}`
        if (!catalog.mapPrompts.some((p) => p.key === key)) continue
        expect(early.tasks.has(key), `${key} i ${weeks[0]}`).toBe(true)
      }
    }
  })

  test('kjernenavn med kartoppgave i pensum teller i trinn 2 (spec m2, biokjemi M4)', () => {
    for (const week of [...weeks, null]) {
      const stairs = buildStairs(graph, catalog, week)
      for (const stair of stairs.areas) {
        const targets = [
          ...stair.core.metabolites.map((m) => `map:name:metabolite:${m.id}`),
          ...stair.core.enzymes.map((id) => `map:name:enzyme:${id}`),
        ]
        for (const key of targets) {
          const prompt = catalog.mapPrompts.find((p) => p.key === key)
          if (!prompt) continue
          const owner = mapOwner(graph, catalog, prompt)
          if (!owner || !inPensum(owner.week, week)) continue
          const t = stairs.tasks.get(key)
          expect(t?.counts, `${key} (${stair.area.id}) i ${week}`).toBe(true)
          const ownerStep2 = stairs.areas.find((s) => s.area.id === t?.areaId)?.steps[1]
          expect(ownerStep2?.counting.includes(t as StairTask), key).toBe(true)
        }
      }
    }
  })

  test('et trinn med lav verdi er ikke bestått selv om 80 % «sitter» (spec M4)', () => {
    const cards = ['card:a', 'card:b', 'card:c'].map((key) => task(key))
    const step = stepOf(1, cards)
    const results = Object.fromEntries(
      cards.map((t) => [t.key, history(['2026-11-10', 0], ['2026-11-12', 0], ['2026-11-14', 0.5])]),
    )
    const status = stepStatus(step, progress(results), NOW)
    expect(status.sitting).toBe(3)
    expect(status.value).toBeLessThan(READY_THRESHOLD)
    expect(status.passesNow).toBe(false)
    expect(status.state).toBe('ongoing')
    const statuses = [status, ...[2, 3, 4].map((n) => ({ ...status, step: n as StepNo }))]
    expect(continueStep(statuses)).toBe(1)
  })

  test('60 % nås også når flyttallene havner rett under (spec m3)', () => {
    const scores = [0.5, 0.9, 0.7, 0.3]
    const tasks = scores.map((_, at) => task(`regitem:${at}`, { family: 'regitem', step: 3 }))
    const results = Object.fromEntries(
      tasks.map((t, at) => [t.key, history(['2026-11-18', scores[at]])]),
    )
    const status = stepStatus(stepOf(3, tasks), progress(results), NOW)
    expect(status.value).toBeCloseTo(READY_THRESHOLD, 12)
    expect(status.state).toBe('ready')
  })

  test('knutepunktene i «På tvers» er bare dem som kan stilles i pensum (spec m1)', () => {
    for (const week of [...weeks, null]) {
      const stairs = buildStairs(graph, catalog, week)
      const expected = catalog.hubs.filter(
        (hub) => inPensum(hub.week, week) && hubPosableUpTo(hub, week),
      )
      expect(stairs.across.map((t) => t.key)).toEqual(expected.map((hub) => hub.key))
    }
    // Pensum til og med første moduluke tar ikke med knutepunkter med for få innganger.
    const early = buildStairs(graph, catalog, weeks[0])
    const tooThin = catalog.hubs.filter(
      (hub) => inPensum(hub.week, weeks[0]) && !hubPosableUpTo(hub, weeks[0]),
    )
    for (const hub of tooThin) expect(early.tasks.has(hub.key), hub.key).toBe(false)
  })

  test('oppgavene har ingen etikett som kan vises før svaret (spec m4)', () => {
    for (const t of all.tasks.values()) {
      expect('label' in t, t.key).toBe(false)
      expect(typeof t.debugLabel).toBe('string')
    }
  })

  test('et bestått trinn som får strek, viser strek (spec m7, godtatt)', () => {
    const few = stepOf(1, [task('card:a'), task('card:b')])
    const status = stepStatus(few, progress({}), NOW, '2026-11-12')
    expect(status.state).toBe('na')
  })

  test('transport over en membran gir ikke grunnen «irreversibel» (biokjemi M1)', () => {
    for (const stair of all.areas) {
      for (const entry of stair.core.reactions) {
        const reaction = graph.reactions.get(entry.id)
        if (!reaction) continue
        expect(entry.reasons.includes('irreversible'), entry.id).toBe(
          countsAsIrreversible(reaction),
        )
        if (reaction.flags.includes('transport')) {
          expect(entry.reasons.includes('irreversible'), entry.id).toBe(false)
        }
      }
    }
  })

  test('stoff- og enzymlenker fra spørsmål i pensum gir kjerne (biokjemi M3)', () => {
    for (const week of [...weeks, null]) {
      const stairs = buildStairs(graph, unlevelled, week)
      for (const stair of stairs.areas) {
        const paths = stair.area.pathways.filter((id) =>
          inPensum(catalog.index.weekOfPathway.get(id) ?? stair.area.moduleWeek, week),
        )
        const main = new Set(
          paths.flatMap((id) =>
            pathwaySteps(graph, id).flatMap((s) =>
              [...s.substrates, ...s.products].map((p) => p.m),
            ),
          ),
        )
        for (const q of catalog.questions) {
          if (!inPensum(q.moduleWeek, week)) continue
          for (const id of q.links.metabolites) {
            if (!main.has(id)) continue
            const entry = stair.core.metabolites.find((m) => m.id === id)
            expect(entry?.questions, `${id} fra ${q.id} i ${stair.area.id}, ${week}`).toContain(
              q.id,
            )
          }
          for (const enzymeId of q.links.enzymes) {
            for (const id of stair.reactionIds) {
              if (graph.reactions.get(id)?.enzyme !== enzymeId) continue
              const w = catalog.index.weekOfReaction.get(id) ?? stair.area.moduleWeek
              if (!inPensum(w, week)) continue
              const entry = stair.core.reactions.find((r) => r.id === id)
              expect(entry?.questions, `${id} fra ${q.id}, ${week}`).toContain(q.id)
            }
          }
        }
      }
    }
  })
})

describe('gjennomgangen av kjerne.md', () => {
  const stairOf = (id: string) => {
    const stair = all.areas.find((candidate) => candidate.area.id === id)
    if (!stair) throw new Error(id)
    return stair
  }

  // Funn 1: eksamenssvaret nevner acetoacetat og β-hydroksybutyrat.
  test('ketonlegemene acetoacetat og β-hydroksybutyrat er kjerne i fett', () => {
    const fat = stairOf('area-fat')
    expect(fat.core.metaboliteIds.has('acetoacetate')).toBe(true)
    expect(fat.core.metaboliteIds.has('beta-hydroxybutyrate')).toBe(true)
  })

  // Funn 4: runde A og B går hele veien, også stasjonene veien deler med et annet tema.
  test('runde B går hele veien, også delte stasjoner', () => {
    // Regelen uten eksamensnivåer. Med dem: tests/exam-depth.test.ts.
    const wholeOf = (id: string) => whole.areas.find((stair) => stair.area.id === id)!
    const roundB = (id: string) => new Set((wholeOf(id).steps[1].rounds.B ?? []).map((t) => t.key))
    const fat = roundB('area-fat')
    expect(fat.has('map:name:metabolite:acetyl-coa')).toBe(true)
    const ppp = roundB('area-pentose-phosphate')
    for (const id of [
      'glucose-6-phosphate',
      'fructose-6-phosphate',
      'glyceraldehyde-3-phosphate',
    ]) {
      expect(ppp.has(`map:name:metabolite:${id}`), id).toBe(true)
    }
    // Delte stasjoner teller hos eieren, ikke her.
    for (const task of wholeOf('area-pentose-phosphate').steps[1].rounds.B ?? []) {
      if (task.areaId !== 'area-pentose-phosphate') {
        expect(wholeOf('area-pentose-phosphate').steps[1].counting).not.toContain(task)
      }
    }
  })

  test('runde B tar bare med stoffer og enzymer som står på en vei i pensum', () => {
    for (const stair of all.areas) {
      const onPath = new Set<string>()
      for (const id of stair.area.pathways) {
        for (const step of pathwaySteps(graph, id)) {
          for (const p of [...step.substrates, ...step.products]) onPath.add(`metabolite:${p.m}`)
          if (step.enzyme) onPath.add(`enzyme:${step.enzyme.id}`)
        }
      }
      for (const task of stair.steps[1].rounds.B ?? []) {
        const target = task.key.replace(/^map:name:/, '')
        const drawnHere = task.pathwayIds.some((id) => stair.area.pathways.includes(id))
        expect(drawnHere || onPath.has(target), `${task.key} i ${stair.area.id}`).toBe(true)
      }
    }
  })
})
