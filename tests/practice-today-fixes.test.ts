// Rettelser i etappe Ø7 etter kontrollene: tidsrammen gjelder per dag (SPEC 5.3–5.4),
// anslaget går ikke over rammen, repetisjonen flytter ikke trappen, søskenregelen gjelder
// uansett blokkrekkefølge (5.2), «Neste» peker på det du er i gang med, og tekstene som
// forvirret. Oppgavene kommer fra innholdet; testene sjekker reglene, ikke fagstoffet.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import PracticePanel from '../src/map/rail/PracticePanel.svelte'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { type OverviewRow, type OverviewWeek, recommendation } from '../src/quiz/overview'
import { buildReview, reviewContext } from '../src/quiz/practiceStart'
import { EXAM_UI, OV_PAGE, PRACTICE_UI } from '../src/quiz/practiceText'
import {
  addMinutes,
  dayKey,
  emptyProgress,
  type Progress,
  withSettings,
} from '../src/quiz/progress'
import type { SrsState } from '../src/quiz/scheduler'
import { buildStairs, type StairTask, type StepStatus } from '../src/quiz/stair'
import {
  dueReviewTasks,
  minutesLeftToday,
  minutesOf,
  minutesSpentToday,
  planReview,
  REVIEW_KIND_ORDER,
  siblingCardsOfName,
} from '../src/quiz/todayReview'
import ReviewDone from '../src/quiz/ui/ReviewDone.svelte'
import StepRing from '../src/quiz/ui/StepRing.svelte'

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const context = reviewContext(graph, catalog, null)
const NOW = new Date(2026, 10, 21, 12)
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function dueState(daysLate: number, interval = 4): SrsState {
  return {
    due: new Date(NOW.getTime() - daysLate * 86_400_000).toISOString(),
    stability: interval,
    difficulty: 5,
    scheduledDays: interval,
    reps: 2,
    lapses: 0,
    learningSteps: 0,
    phase: 'review',
  }
}

function withStates(states: Record<string, SrsState>, base: Progress = emptyProgress()): Progress {
  return { ...base, cards: { ...base.cards, ...states } }
}

function counting(family: StairTask['family'], count: number): StairTask[] {
  return [...stairs.tasks.values()]
    .filter((task) => task.family === family && task.counts)
    .slice(0, count)
}

describe('tidsrammen gjelder per dag (SPEC 5.3, 5.4)', () => {
  test('det som er øvd i dag, trekkes fra rammen; brukt ramme gir tom plan, resten venter', () => {
    const names = counting('map-name', 20)
    let progress = withStates(Object.fromEntries(names.map((task) => [task.key, dueState(1)])))
    expect(minutesLeftToday(progress, NOW)).toBe(15)
    progress = addMinutes(progress, 11, NOW)
    expect(minutesSpentToday(progress, NOW)).toBe(11)
    expect(minutesLeftToday(progress, NOW)).toBe(4)
    const plan = planReview(stairs, progress, NOW, {
      ...context,
      minutes: minutesLeftToday(progress, NOW),
    })
    // 4 min = 240 s, navn 20 s: 12 får plass, 8 venter.
    expect(plan.entries).toHaveLength(12)
    expect(plan.waiting).toBe(8)
    progress = addMinutes(progress, 4, NOW)
    const used = planReview(stairs, progress, NOW, {
      ...context,
      minutes: minutesLeftToday(progress, NOW),
    })
    expect(used.entries).toEqual([])
    expect(used.waiting).toBe(20)
    // En ny dag: hele rammen igjen.
    const tomorrow = new Date(NOW.getTime() + 86_400_000)
    expect(minutesLeftToday(progress, tomorrow)).toBe(15)
    expect(minutesLeftToday(withSettings(progress, { minutesPerDay: 10 }), NOW)).toBe(0)
    // En rest under ett minutt regnes som brukt.
    expect(minutesLeftToday(addMinutes(emptyProgress(), 14.5, NOW), NOW)).toBe(0)
  })

  test('kartet fører tiden for hver besvart repetisjonsoppgave og bruker det som er igjen', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('quizProgress.addMinutes(seconds / 60, now)')
    expect(view).toContain('minutes: minutesLeftToday(quizProgress.saved, new Date())')
    expect(view).toContain('more={reviewPlan.due}')
    const page = read('src/views/QuizView.svelte')
    expect(page).toContain('minutes: minutesLeftToday(progress, now)')
    expect(read('src/quiz/progress.svelte.ts')).toContain('addMinutes(minutes: number')
  })
})

describe('anslaget holder seg innenfor rammen (SPEC 5.3)', () => {
  test('et eksamensspørsmål sist i køen tar plass fra de korte, ikke utover rammen', () => {
    const keyQuestions = new Set(stairs.areas.flatMap((stair) => stair.steps[3].keyQuestions))
    const question = [...stairs.tasks.values()].find(
      (task) => task.family === 'question' && task.counts && !keyQuestions.has(task.key),
    )
    expect(question).toBeDefined()
    const names = counting('map-name', 60)
    const progress = withStates({
      ...Object.fromEntries(names.map((task) => [task.key, dueState(5)])),
      [question!.key]: dueState(0),
    })
    // Reserven (180 s per spørsmål): formatet i sets.yaml gir lengre spørsmål, se
    // tests/exam-set-run.test.ts for rammen med formatet.
    for (const minutes of [10, 15, 25]) {
      const plan = planReview(stairs, progress, NOW, { ...context, minutesPerPoint: null, minutes })
      expect(plan.seconds, `${minutes} min`).toBeLessThanOrEqual(minutes * 60)
      expect(minutesOf(plan.seconds)).toBeLessThanOrEqual(minutes)
      expect(plan.entries.filter((entry) => entry.kind === 'question')).toHaveLength(1)
    }
  })

  test('med to minutter igjen fylles resten med korte oppgaver, ikke et spørsmål', () => {
    const question = [...stairs.tasks.values()].find(
      (task) => task.family === 'question' && task.counts,
    )
    const names = counting('map-name', 20)
    const progress = withStates({
      ...Object.fromEntries(names.map((task) => [task.key, dueState(5)])),
      [question!.key]: dueState(0),
    })
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 2 })
    expect(plan.entries.length).toBeGreaterThan(0)
    expect(plan.seconds).toBeLessThanOrEqual(120)
    expect(plan.entries.some((entry) => entry.kind === 'question')).toBe(false)
  })

  test('minutesOf runder opp', () => {
    expect(minutesOf(0)).toBe(0)
    expect(minutesOf(61)).toBe(2)
    expect(minutesOf(89)).toBe(2)
    expect(minutesOf(600)).toBe(10)
  })

  test('i blokken kommer eksamensspørsmålet etter de korte oppgavene', () => {
    expect(REVIEW_KIND_ORDER.indexOf('question')).toBeGreaterThan(
      REVIEW_KIND_ORDER.indexOf('card1'),
    )
  })

  test('eksamensspørsmål i repetisjonen heter «Oppgave n av m», ikke «Spørsmål n av m»', () => {
    expect(EXAM_UI.reviewTitle(1, 19)).toBe('Oppgave 1 av 19 i dagens repetisjon')
    expect(read('src/quiz/ui/ExamPanel.svelte')).toMatch(
      /session\.review\s*\?\s*EXAM_UI\.reviewTitle\(at, of\)/,
    )
  })
})

describe('dagens repetisjon flytter ikke trappen', () => {
  test('runden lagres bare i temaøkter, ikke i repetisjonsblokkene', () => {
    for (const path of [
      'src/quiz/ui/RecallTask.svelte',
      'src/quiz/ui/RegTask.svelte',
      'src/quiz/ui/CardTask.svelte',
    ]) {
      const source = read(path)
      const calls = source.match(/^.*quizProgress\.reachRound\(.*$/gm) ?? []
      expect(calls.length, path).toBeGreaterThan(0)
      for (const call of calls) expect(call, path).toContain('!session.review')
    }
  })

  test('en repetisjonsblokk i trinn 2 er runde C, og økten bærer `review`', () => {
    const names = counting('map-name', 2)
    const progress = withStates(Object.fromEntries(names.map((task) => [task.key, dueState(1)])))
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 15 })
    const session = buildReview(stairs, progress, plan, NOW, 1)!
    expect(session.round).toBe('C')
    expect(session.review).toBeDefined()
    // Ingen runde er lagret før økten, og planen rører ikke trappen.
    expect(progress.stairs).toEqual({})
  })
})

describe('søskenregelen i køen (SPEC 5.2)', () => {
  const pair = (() => {
    for (const task of stairs.tasks.values()) {
      if (!task.key.startsWith('card:enzyme-of:') || !task.counts) continue
      const enzyme = context.enzymeOfReaction?.(task.key.slice('card:enzyme-of:'.length))
      const name = enzyme ? `map:name:enzyme:${enzyme}` : ''
      if (stairs.tasks.get(name)?.counts) return { card: task.key, name }
    }
    return null
  })()

  test('navn og navnekort forfalt samme dag: bare navnet tas, uansett blokk', () => {
    expect(pair).not.toBeNull()
    const progress = withStates({ [pair!.card]: dueState(9), [pair!.name]: dueState(0) })
    const due = dueReviewTasks(stairs, progress, NOW, context).map((task) => task.key)
    expect(due).toContain(pair!.name)
    expect(due).not.toContain(pair!.card)
    // Uten navnet i køen tas kortet.
    const alone = withStates({ [pair!.card]: dueState(9) })
    expect(dueReviewTasks(stairs, alone, NOW, context).map((task) => task.key)).toContain(
      pair!.card,
    )
  })

  test('riktig navn: det forfalte navnekortet regnes som repetert (kartet gir det `good`)', () => {
    const progress = withStates({ [pair!.card]: dueState(9), [pair!.name]: dueState(0) })
    expect(siblingCardsOfName(pair!.name, stairs, progress, NOW, context)).toContain(pair!.card)
    const notDue = withStates({ [pair!.card]: dueState(-3) })
    expect(siblingCardsOfName(pair!.name, stairs, notDue, NOW, context)).not.toContain(pair!.card)
    expect(siblingCardsOfName('card:x', stairs, progress, NOW, context)).toEqual([])
    // Karakteren settes der navnet lagres (RecallTask), i alle økter, ikke i MapView (Ø8).
    const recall = read('src/quiz/ui/RecallTask.svelte')
    expect(recall).toMatch(/creditNameSiblings\(item\.key, stairs, quizProgress, now,/)
    expect(read('src/quiz/todayReview.ts')).toMatch(
      /scheduler\.grade\(previous, 'good', now\), 'good', now/,
    )
    expect(read('src/views/MapView.svelte')).not.toContain('siblingCardsOfName')
  })

  test('«Hva skjer når» og reguleringskortet for samme reaksjon: bare oppgaven tas', () => {
    let found: { card: string; regitem: string } | null = null
    for (const task of stairs.tasks.values()) {
      if (task.family !== 'regitem' || !task.counts) continue
      for (const reaction of context.reactionsOf?.(task) ?? []) {
        const card = `card:regulators:${reaction}`
        if (stairs.tasks.get(card)?.counts) found = { card, regitem: task.key }
      }
      if (found) break
    }
    expect(found).not.toBeNull()
    const progress = withStates({ [found!.card]: dueState(9), [found!.regitem]: dueState(0) })
    const due = dueReviewTasks(stairs, progress, NOW, context).map((task) => task.key)
    expect(due).toContain(found!.regitem)
    expect(due).not.toContain(found!.card)
  })
})

describe('«Neste» på Øv-siden', () => {
  const status = (step: 1 | 2 | 3 | 4): StepStatus =>
    ({ step, state: 'none', value: 0 }) as unknown as StepStatus
  const row = (areaId: string, week: number, next: 1 | 2, started: boolean): OverviewRow => ({
    areaId,
    name: areaId,
    week,
    open: true,
    statuses: [status(1), status(2), status(3), status(4)],
    next,
    started,
    today: 0,
    notDrawn: false,
  })
  const weeks = (rows: OverviewRow[]): OverviewWeek[] =>
    [13, 14].map((week) => ({
      week,
      rows: rows.filter((r) => r.week === week),
      atStep3: 0,
      open: rows.filter((r) => r.week === week).length,
    }))
  const points = new Map([
    [13, 1],
    [14, 100],
  ])

  test('ved likt trinn kommer temaet du er i gang med, foran et nytt i en tyngre uke', () => {
    const pick = recommendation(
      weeks([row('a-started', 13, 1, true), row('b-new', 14, 1, false)]),
      points,
    )
    expect(pick?.areaId).toBe('a-started')
  })

  test('uten eksamensvekter går lavest trinn foran; uten påbegynte avgjør den tyngste uken', () => {
    expect(
      recommendation(weeks([row('a', 13, 2, true), row('b', 14, 1, false)]), points)?.areaId,
    ).toBe('b')
    expect(
      recommendation(weeks([row('a', 13, 1, false), row('b', 14, 1, false)]), points)?.areaId,
    ).toBe('b')
    expect(OV_PAGE.nextWhy).toContain('mest å hente')
  })
})

describe('skinnen, oppsummeringen og ringene', () => {
  const base = {
    stairs,
    progress: emptyProgress(),
    areaId: 'area-glycolysis',
    paused: false,
    onpick: () => {},
    onstart: () => {},
    onresume: () => {},
  }

  test('brukt ramme: «venter til i morgen», «Gjort i dag» og en runde til', () => {
    const { body } = render(PracticePanel, {
      props: { ...base, due: 0, minutes: 0, waiting: 3, spent: 15, onreview: () => {} },
    })
    expect(body).toContain(PRACTICE_UI.todayFrameUsed(3))
    expect(body).toContain(PRACTICE_UI.todaySpent(15))
    expect(body).toContain(PRACTICE_UI.todayExtra)
  })

  test('«På tvers»: knutepunktene kan startes fra skinnen', () => {
    let hubs = 0
    const { body } = render(PracticePanel, {
      props: { ...base, due: 0, onhubs: () => (hubs += 1) },
    })
    expect(body).toContain(PRACTICE_UI.acrossHubs)
    expect(body).toContain(`>${PRACTICE_UI.acrossStart}</button>`)
    expect(read('src/views/MapView.svelte')).toContain('onhubs={stairs.across.length > 0')
    expect(hubs).toBe(0)
  })

  test('oppsummeringen: det som får plass i dag, eller det som venter til i morgen', () => {
    const props = {
      answered: 19,
      correct: 12,
      backTo: null,
      onmore: () => {},
      onback: () => {},
      onclose: () => {},
    }
    const left = render(ReviewDone, { props: { ...props, left: 2, more: 5 } }).body
    expect(left).toContain(PRACTICE_UI.reviewLeft(2))
    expect(left).toContain(PRACTICE_UI.reviewContinue)
    expect(left).not.toContain(PRACTICE_UI.reviewWaiting(5))
    const used = render(ReviewDone, { props: { ...props, left: 0, more: 5 } }).body
    expect(used).toContain(PRACTICE_UI.reviewWaiting(5))
    expect(used).toContain(PRACTICE_UI.reviewMore)
  })

  test('ring i gang på 0 % har et merke, ring som ikke er begynt har det ikke', () => {
    const ongoing = render(StepRing, { props: { step: 2, state: 'ongoing', value: 0 } }).body
    const none = render(StepRing, { props: { step: 2, state: 'none', value: 0 } }).body
    expect(ongoing).toContain('class="started')
    expect(none).not.toContain('class="started')
  })
})

describe('tekstene', () => {
  test('«Sist eksportert» får ikke dobbelt punktum', () => {
    expect(OV_PAGE.lastBackup('22.11.')).toBe('Sist eksportert 22.11.')
    expect(OV_PAGE.lastBackup(dayKey(NOW))).toBe(`Sist eksportert ${dayKey(NOW)}.`)
  })

  test('«Se veien først» teller steg, ikke trinn', () => {
    expect(PRACTICE_UI.walkPosition(1, 14)).toBe('steg 1 av 14')
  })

  test('beskjeden etter omlasting sier ikke «pause»', () => {
    expect(PRACTICE_UI.lostAfterReload).not.toMatch(/pause/i)
  })

  test('grensen for nye kort sies å gjelde alle temaene', () => {
    expect(PRACTICE_UI.newLimitReached(10)).toContain('alle temaene')
  })

  test('knutepunktene: oppsummeringen sier hvor mange som satt helt', () => {
    expect(PRACTICE_UI.hubDoneAll(3, 5)).toBe('3 av 5 med alle veiene.')
    expect(read('src/quiz/ui/HubTask.svelte')).toContain('PRACTICE_UI.hubDoneAll(allRight, done)')
  })

  test('trinn 2 i et tema uten tegnet vei gir beskjed i stedet for en økt', () => {
    // Alle temaene har nå minst én tegnet vei. Kartet slik det var før kolesterolet (moduluke
    // 15) og nukleotidene (moduluke 16) ble tegnet, har to uten.
    expect(
      stairs.areas
        .filter((stair) => stair.steps[1].unavailable === 'not-drawn')
        .map((s) => s.area.id),
    ).toEqual([])
    const undrawn = new Set([
      'cholesterol-synthesis',
      'cholesterol-esterification',
      'bile-acid-synthesis',
      'prpp-synthesis',
      'purine-synthesis',
      'amp-from-imp',
      'gmp-from-imp',
      'purine-degradation-amp-via-imp',
      'purine-degradation-amp-via-adenosine',
      'purine-degradation-gmp',
      'pyrimidine-synthesis',
      'thymidylate-synthesis',
      'deoxyribonucleotide-synthesis',
      'purine-salvage',
      'nucleotide-phosphorylation',
    ])
    const before = {
      ...graph,
      pathways: new Map(
        [...graph.pathways].map(([id, p]) => [
          id,
          undrawn.has(id) ? { ...p, status: 'drafted' as const } : p,
        ]),
      ),
    }
    const old = buildStairs(before, catalog, null)
    expect(
      old.areas.filter((stair) => stair.steps[1].unavailable === 'not-drawn').map((s) => s.area.id),
    ).toEqual(['area-cholesterol', 'area-nucleotides'])
    const view = read('src/views/MapView.svelte')
    expect(view).toMatch(
      /step === 2 && stair\?\.steps\[1\]\.unavailable === 'not-drawn'\) \{\s*showNotice\(PRACTICE_UI\.notBuilt\.notDrawn\)/,
    )
  })
})
