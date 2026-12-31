// Etappe Ø7: dagens repetisjon på tvers av temaene (SPEC.md §5.2–5.3), knutepunktene i
// helcellevisningen (§2.8), den nye Øv-siden (§4), videresendingen av de gamle adressene
// (§3.5) og innstillingene som er tatt ut av bruk. Oppgavene og navnene kommer fra
// innholdet; testene sjekker at koden velger og ordner dem riktig, ikke hva de er.
import { readdirSync, readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import PracticePanel from '../src/map/rail/PracticePanel.svelte'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { hubMask, maskFor } from '../src/quiz/mask'
import { overviewWeeks, recommendation } from '../src/quiz/overview'
import { OPEN_SESSION_KEY } from '../src/quiz/practice.svelte'
import { parsePracticeLink } from '../src/quiz/practiceLink'
import {
  buildHubRound,
  buildReview,
  buildReviewBlock,
  HUB_SESSION_TASKS,
  reviewContext,
} from '../src/quiz/practiceStart'
import { OV_PAGE, PRACTICE_UI } from '../src/quiz/practiceText'
import {
  dayKey,
  emptyProgress,
  parseProgress,
  type Progress,
  recordAnswers,
  recordShown,
  serializeProgress,
  withSettings,
} from '../src/quiz/progress'
import type { SrsState } from '../src/quiz/scheduler'
import { position } from '../src/quiz/session'
import { buildStairs, type StairTask } from '../src/quiz/stair'
import {
  blocksOf,
  daysToCatchUp,
  dueReviewCount,
  dueReviewTasks,
  minutesOf,
  nextBlockIndex,
  planReview,
  QUESTION_SECONDS_FALLBACK,
  REVIEW_BLOCK_MAX,
  type ReviewEntry,
  reviewKindOf,
  siblingResting,
  stepOfKind,
  taskSeconds,
} from '../src/quiz/todayReview'
import { formatRoute, OLD_QUIZ_TABS, parseHash, quizRedirect } from '../src/store/route'

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const context = reviewContext(graph, catalog, null)
const NOW = new Date(2026, 10, 21, 12)
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** En tilstand som forfalt for `daysLate` dager siden, med intervallet `interval` dager. */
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

/** De første tellende oppgavene i trappen med en gitt familie. */
function counting(family: StairTask['family'], count: number, step?: number): StairTask[] {
  return [...stairs.tasks.values()]
    .filter((task) => task.family === family && task.counts && (step ? task.step === step : true))
    .slice(0, count)
}

describe('dagens repetisjon: hva som er forfalt (SPEC 5.3)', () => {
  test('bare oppgaver som er møtt, har forfalt og teller', () => {
    const [card] = counting('card', 1, 1)
    const notCounting = [...stairs.tasks.values()].find(
      (task) => task.family === 'card' && !task.counts,
    )
    const fresh = counting('map-name', 1)[0]
    expect(notCounting).toBeDefined()
    const progress = withStates({
      [card.key]: dueState(1),
      [notCounting!.key]: dueState(1),
      // Ikke forfalt ennå:
      [fresh.key]: dueState(-3),
    })
    const due = dueReviewTasks(stairs, progress, NOW, context).map((task) => task.key)
    expect(due).toEqual([card.key])
    // Nye oppgaver (uten tilstand) kommer aldri fra dagens repetisjon.
    expect(dueReviewTasks(stairs, emptyProgress(), NOW)).toEqual([])
  })

  test('funn c: et eksamensspørsmål som hviler i tre dager, telles ikke', () => {
    const [question] = counting('question', 1)
    let progress = withStates({ [question.key]: dueState(1) })
    expect(dueReviewCount(stairs, progress, NOW)).toBe(1)
    // Stikkordene ble vist i går: spørsmålet hviler, selv om planleggeren sier forfalt.
    progress = recordShown(progress, question.key, new Date(NOW.getTime() - 86_400_000))
    progress = { ...progress, cards: { ...progress.cards, [question.key]: dueState(1) } }
    expect(dueReviewCount(stairs, progress, NOW)).toBe(0)
    expect(planReview(stairs, progress, NOW, { ...context, minutes: 15 }).entries).toEqual([])
  })

  test('formen per familie: navn stilles i C-form, «Hva skjer når» i B-form', () => {
    expect(stepOfKind('name')).toEqual({ step: 2, round: 'C' })
    expect(stepOfKind('regitem')).toEqual({ step: 3, round: 'B' })
    expect(stepOfKind('card1')).toEqual({ step: 1, round: null })
    expect(stepOfKind('card3')).toEqual({ step: 3, round: 'C' })
    expect(stepOfKind('question')).toEqual({ step: 4, round: null })
    expect(reviewKindOf({ family: 'map-find', step: 2 })).toBeNull()
  })

  test('navn i dagens repetisjon stilles i C-form (økten er trinn 2 runde C)', () => {
    const names = counting('map-name', 3)
    const progress = withStates(Object.fromEntries(names.map((task) => [task.key, dueState(2)])))
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 15 })
    const session = buildReview(stairs, progress, plan, NOW, 1)
    expect(session).not.toBeNull()
    expect(session!.step).toBe(2)
    expect(session!.round).toBe('C')
    expect(session!.review?.total).toBe(3)
    expect(session!.items.map((item) => item.key).sort()).toEqual(
      names.map((task) => task.key).sort(),
    )
  })
})

describe('køen og tidsrammen (SPEC 5.3)', () => {
  test('nøkkelspørsmål først, så oppgaver om reaksjoner i et nøkkelspørsmål, så resten', () => {
    const glycolysis = stairs.areas.find((stair) => stair.area.id === 'area-glycolysis')!
    const key = glycolysis.steps[3].keyQuestions[0]
    const keyId = key.slice('q:'.length)
    const linked = glycolysis.core.reactions.find((r) => r.questions.includes(keyId))
    const linkedCard = [...stairs.tasks.values()].find(
      (task) => task.family === 'card' && task.counts && task.reactionId === linked?.id,
    )
    const other = [...stairs.tasks.values()].find(
      (task) =>
        task.family === 'card' &&
        task.counts &&
        task.reactionId !== undefined &&
        !stairs.areas.some((stair) =>
          stair.core.reactions.some(
            (r) =>
              r.id === task.reactionId &&
              r.questions.some((id) =>
                stairs.areas.some((a) => a.steps[3].keyQuestions.includes(`q:${id}`)),
              ),
          ),
        ),
    )
    expect(linkedCard).toBeDefined()
    expect(other).toBeDefined()
    // Resten er mest forfalt, men står likevel sist.
    const progress = withStates({
      [other!.key]: dueState(30),
      [linkedCard!.key]: dueState(1),
      [key]: dueState(1),
    })
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 25 })
    expect(plan.entries.map((entry) => entry.key)).toEqual([key, linkedCard!.key, other!.key])
    expect(plan.entries.map((entry) => entry.group)).toEqual([0, 1, 2])
  })

  test('innen gruppen: mest forfalt i forhold til intervallet først', () => {
    const cards = counting('card', 12, 1)
    const late = [2, 4, 3, 9, 1, 6, 5, 8, 7, 3, 2, 4]
    const progress = withStates(
      Object.fromEntries(cards.map((task, i) => [task.key, dueState(late[i], 1 + (i % 4))])),
    )
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 25 })
    expect(plan.entries).toHaveLength(12)
    for (let i = 1; i < plan.entries.length; i += 1) {
      const a = plan.entries[i - 1]
      const b = plan.entries[i]
      expect(a.group <= b.group).toBe(true)
      if (a.group === b.group) expect(a.overdue).toBeGreaterThanOrEqual(b.overdue)
    }
  })

  test('det som ikke får plass i rammen, venter', () => {
    const names = counting('map-name', 60)
    expect(names.length).toBe(60)
    const progress = withStates(Object.fromEntries(names.map((task) => [task.key, dueState(1)])))
    // 10 min = 600 s, navn 20 s: 30 får plass.
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 10 })
    expect(plan.entries).toHaveLength(30)
    expect(plan.waiting).toBe(30)
    expect(plan.seconds).toBe(600)
    expect(minutesOf(plan.seconds)).toBe(10)
    expect(daysToCatchUp(plan, 10)).toBe(2)
    const wide = planReview(stairs, progress, NOW, { ...context, minutes: 25 })
    expect(wide.waiting).toBe(0)
    expect(daysToCatchUp(wide, 25)).toBe(0)
  })

  test('eksamensspørsmål bruker høyst halve rammen, men minst ett tas med', () => {
    const questions = counting('question', 8)
    const progress = withStates(
      Object.fromEntries(questions.map((task) => [task.key, dueState(1)])),
    )
    // 10 min: halve rammen er 300 s. Uten eksamensformat i innholdet er et spørsmål 180 s
    // (reserven). Formatet står nå i sets.yaml, så reserven settes uttrykkelig her; tiden med
    // formatet er testet i tests/exam-set-run.test.ts.
    const fallback = { ...context, minutesPerPoint: null }
    const plan = planReview(stairs, progress, NOW, { ...fallback, minutes: 10 })
    const taken = plan.entries.filter((entry) => entry.kind === 'question')
    expect(taken).toHaveLength(1)
    expect(taken.reduce((sum, entry) => sum + entry.seconds, 0)).toBeLessThanOrEqual(300)
    const big = planReview(stairs, progress, NOW, { ...fallback, minutes: 25 })
    expect(big.entries.filter((entry) => entry.kind === 'question')).toHaveLength(4)
    // Minst ett, også når rammen er mindre enn ett spørsmål.
    const tiny = planReview(stairs, progress, NOW, { ...fallback, minutes: 1 })
    expect(tiny.entries).toHaveLength(1)
  })

  test('med det ekte eksamensformatet: hvor mange spørsmål 10, 15 og 25 min gir', () => {
    // Dokumenterer følgen av SPEC 5.3 med formatet i sets.yaml (6 timer / 100 vekttall):
    // et spørsmål tar vekttall × 3,6 min, så halve rammen rommer sjelden mer enn ett, og med
    // 10 min får et spørsmål på 3 vekttall eller mer ikke plass når noe kortere har forfalt.
    // Om det skal endres, er studentens avgjørelse (se docs/prosjekt.md, «Dagens repetisjon»).
    expect(context.minutesPerPoint).toBeCloseTo(3.6)
    const names = counting('map-name', 10)
    const questionsOf = (points: number) =>
      [...stairs.tasks.values()]
        .filter((task) => task.family === 'question' && context.pointsOf?.(task.key) === points)
        .slice(0, 4)
    const taken = (points: number, minutes: number): number => {
      const due = [...questionsOf(points), ...names]
      const progress = withStates(Object.fromEntries(due.map((task) => [task.key, dueState(1)])))
      const plan = planReview(stairs, progress, NOW, { ...context, minutes })
      return plan.entries.filter((entry) => entry.kind === 'question').length
    }
    for (const points of [2, 3, 4]) expect(questionsOf(points)).toHaveLength(4)
    expect([10, 15, 25].map((minutes) => taken(2, minutes))).toEqual([1, 1, 1])
    expect([10, 15, 25].map((minutes) => taken(3, minutes))).toEqual([0, 1, 1])
    expect([10, 15, 25].map((minutes) => taken(4, minutes))).toEqual([0, 1, 1])
  })

  test('tidsanslaget per familie; spørsmål regnes av vekttallet når formatet finnes', () => {
    expect(taskSeconds('card1', 'x')).toBe(15)
    expect(taskSeconds('name', 'x')).toBe(20)
    expect(taskSeconds('regitem', 'x')).toBe(60)
    expect(taskSeconds('hub', 'x')).toBe(90)
    expect(taskSeconds('question', 'q:x')).toBe(QUESTION_SECONDS_FALLBACK)
    expect(taskSeconds('question', 'q:x', { minutesPerPoint: 2, pointsOf: () => 3 })).toBe(360)
  })

  test('blokkene: inntil fem fra samme tema, én økt per form, navn før navnekort', () => {
    const entry = (key: string, areaId: string, kind: ReviewEntry['kind']): ReviewEntry => ({
      key,
      areaId,
      kind,
      seconds: 15,
      group: 2,
      overdue: 0,
    })
    const blocks = blocksOf([
      entry('card:enzyme-of:a', 'x', 'card1'),
      entry('b1', 'y', 'card1'),
      entry('map:name:enzyme:a', 'x', 'name'),
      entry('a3', 'x', 'card1'),
      entry('a4', 'x', 'card1'),
      entry('a5', 'x', 'card1'),
      entry('a6', 'x', 'card1'),
    ])
    expect(blocks).toEqual([
      { areaId: 'x', kind: 'name', keys: ['map:name:enzyme:a'] },
      { areaId: 'x', kind: 'card1', keys: ['card:enzyme-of:a', 'a3', 'a4', 'a5'] },
      { areaId: 'y', kind: 'card1', keys: ['b1'] },
      { areaId: 'x', kind: 'card1', keys: ['a6'] },
    ])
    expect(REVIEW_BLOCK_MAX).toBe(5)
  })

  test('økten går blokk for blokk, med plassen i hele repetisjonen', () => {
    const cards = counting('card', 7, 1)
    const progress = withStates(Object.fromEntries(cards.map((task) => [task.key, dueState(1)])))
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 25 })
    const first = buildReview(stairs, progress, plan, NOW, 1)!
    expect(first.review?.at).toBe(0)
    expect(position(first)).toEqual({ at: 1, of: 7 })
    const next = nextBlockIndex(first.review!, () => true)!
    const second = buildReviewBlock(stairs, progress, first.review!, next.at, next.keys, NOW, 2)!
    expect(second.review?.doneBefore).toBe(plan.blocks[0].keys.length)
    expect(position(second)?.at).toBe(plan.blocks[0].keys.length + 1)
  })
})

describe('søskenregelen (SPEC 5.2)', () => {
  test('navnekortet hviler når navnet på enzymet er svart riktig i dag', () => {
    const card = [...stairs.tasks.values()].find(
      (task) =>
        task.key.startsWith('card:enzyme-of:') &&
        task.counts &&
        stairs.tasks.has(
          `map:name:enzyme:${graph.reactions.get(task.reactionId ?? '')?.enzyme ?? ''}`,
        ),
    )!
    const enzyme = graph.reactions.get(card.reactionId!)!.enzyme!
    const name = `map:name:enzyme:${enzyme}`
    const base = withStates({ [card.key]: dueState(1) })
    expect(siblingResting(card.key, stairs, base, NOW, context)).toBe(false)
    // Feil på navnet (dagsforsøket): kortet står.
    const wrong = recordAnswers(base, { [name]: 0 }, NOW)
    expect(siblingResting(card.key, stairs, wrong, NOW, context)).toBe(false)
    let progress = recordAnswers(base, { [name]: 1 }, NOW)
    progress = { ...progress, cards: { ...progress.cards, [card.key]: dueState(1) } }
    expect(siblingResting(card.key, stairs, progress, NOW, context)).toBe(true)
    expect(dueReviewTasks(stairs, progress, NOW, context).map((t) => t.key)).not.toContain(card.key)
    // I morgen står det igjen (utsatt uten karakter).
    const tomorrow = new Date(NOW.getTime() + 86_400_000)
    expect(siblingResting(card.key, stairs, progress, tomorrow, context)).toBe(false)
  })

  test('reguleringskortet hviler når en «Hva skjer når» med reaksjonen er tatt i dag', () => {
    const regitem = [...stairs.tasks.values()].find((task) => {
      if (task.family !== 'regitem') return false
      return context.reactionsOf!(task).some((r) => stairs.tasks.has(`card:regulators:${r}`))
    })!
    const reaction = context.reactionsOf!(regitem).find((r) =>
      stairs.tasks.has(`card:regulators:${r}`),
    )!
    const card = `card:regulators:${reaction}`
    let progress = withStates({ [card]: dueState(1) })
    expect(siblingResting(card, stairs, progress, NOW, context)).toBe(false)
    progress = recordAnswers(progress, { [regitem.key]: 0 }, NOW)
    expect(siblingResting(card, stairs, progress, NOW, context)).toBe(true)
  })

  test('i samme repetisjon: en blokk som søskenregelen tømmer, hoppes over', () => {
    const review = {
      blocks: [
        { areaId: 'x', kind: 'name' as const, keys: ['a'] },
        { areaId: 'x', kind: 'card1' as const, keys: ['b'] },
        { areaId: 'y', kind: 'card1' as const, keys: ['c', 'd'] },
      ],
      at: 0,
      total: 4,
      doneBefore: 0,
    }
    expect(nextBlockIndex(review, (key) => key !== 'b')).toEqual({ at: 2, keys: ['c', 'd'] })
    expect(nextBlockIndex(review, (key) => key === 'd')).toEqual({ at: 2, keys: ['d'] })
    expect(nextBlockIndex({ ...review, at: 2 }, () => true)).toBeNull()
  })
})

describe('knutepunktene, «På tvers» (SPEC 2.8)', () => {
  test('økten har ingen tema, tar inntil fem knutepunkter, nye når ingen har forfalt', () => {
    const session = buildHubRound(stairs, emptyProgress(), NOW, 1)!
    expect(session.across).toBe(true)
    expect(session.areaId).toBe('')
    expect(session.items.length).toBe(Math.min(HUB_SESSION_TASKS, stairs.across.length))
    expect(session.items.every((item) => item.key.startsWith('hub:'))).toBe(true)
  })

  test('forfalte knutepunkter først, og de kommer i dagens repetisjon', () => {
    const hub = stairs.across.at(-1)!
    const progress = withStates({ [hub.key]: dueState(1) })
    expect(buildHubRound(stairs, progress, NOW, 1)!.items[0].key).toBe(hub.key)
    const plan = planReview(stairs, progress, NOW, { ...context, minutes: 15 })
    expect(plan.entries.map((entry) => entry.key)).toEqual([hub.key])
    expect(plan.blocks).toEqual([{ areaId: '', kind: 'hub', keys: [hub.key] }])
    expect(buildReview(stairs, progress, plan, NOW, 1)!.across).toBe(true)
  })

  test('masken: navnene på veiene inn og ut er blanke, fasiten viser dem', () => {
    const hub = stairs.across[0]
    const mask = hubMask(hub.pathwayIds)
    for (const id of hub.pathwayIds) expect(mask.pathways[id]).toContain('routes')
    expect(maskFor('hubs', hub.pathwayIds)).toEqual(mask)
    const shown = maskFor('hubs', hub.pathwayIds, {
      shown: hub.pathwayIds.map((id) => `routes:${id}` as const),
    })
    expect(shown.show).toHaveLength(hub.pathwayIds.length)
  })
})

describe('adressene (SPEC 3.5)', () => {
  test('ov=idag og ov=knutepunkter starter det de skal i kartet', () => {
    expect(parsePracticeLink('#/kart?ov=idag')).toEqual({ kind: 'today' })
    expect(parsePracticeLink('#/kart?ov=knutepunkter')).toEqual({ kind: 'hubs' })
    const view = read('src/views/MapView.svelte')
    expect(view).toMatch(/link\.kind === 'today'\) \{\s*if \(!startReview\(\)\)/)
    expect(view).toMatch(/link\.kind === 'hubs'\) \{\s*if \(!startHubs\(\)\)/)
    expect(PRACTICE_UI.notBuilt).not.toHaveProperty('today')
    expect(PRACTICE_UI.notBuilt).not.toHaveProperty('hubs')
  })

  test('hver gammel fane i Øv sendes videre til #/ov, med en beskjed', () => {
    for (const tab of ['forklar', 'regulering', 'knutepunkter', 'kort', 'oversikt'] as const) {
      expect(OLD_QUIZ_TABS).toContain(tab)
      expect(quizRedirect(`#/ov/${tab}`)).toBe('#/ov')
      expect(parseHash(`#/ov/${tab}`)).toEqual({ view: 'quiz', moved: tab })
      if (tab !== 'oversikt') expect(OV_PAGE.moved(tab)).toContain('kartet')
    }
    expect(OV_PAGE.moved('kort')).toContain('«Kort»')
    expect(formatRoute({ view: 'quiz' })).toBe('#/ov')
    const store = read('src/store/app.svelte.ts')
    expect(store).toContain('quizRedirect(window.location.hash)')
    expect(store).toContain("window.history.replaceState(window.history.state, '', redirect)")
  })
})

describe('ingen oppgaver utenfor kartet (kontrollpunktet i §8)', () => {
  test('Øv-siden har ingen oppgaver og ingen faner', () => {
    const page = read('src/views/QuizView.svelte')
    for (const forbidden of [
      'quizProgress.answer',
      'quizProgress.card(',
      'ui/Explain',
      'ui/Regulation',
      'ui/Hubs',
      'ui/Cards',
      'ui/Overview',
      'QUIZ_TABS',
      'class="tabs"',
      'TaskBar',
      'CardTask',
      'RecallTask',
      'RegTask',
      'ExamPanel',
    ]) {
      expect(page, forbidden).not.toContain(forbidden)
    }
    expect(page).toContain('formatPracticeLink(')
    expect(page).toContain('=idag`')
    expect(page).toContain('=knutepunkter`')
  })

  test('oppgavekomponentene brukes bare i kartet', () => {
    const tasks = readdirSync(new URL('../src/quiz/ui/', import.meta.url), {
      recursive: true,
      encoding: 'utf8',
    }).filter((name) => name.endsWith('.svelte'))
    expect(tasks.sort()).toEqual([
      'CardTask.svelte',
      'ExamPanel.svelte',
      'HubTask.svelte',
      'RecallTask.svelte',
      'RegTask.svelte',
      'ReviewDone.svelte',
      'SetPanel.svelte',
      'StepRing.svelte',
      'TaskBar.svelte',
    ])
    const users = (name: string) =>
      [
        'src/App.svelte',
        'src/views/QuizView.svelte',
        'src/views/SheetView.svelte',
        'src/views/KineticsView.svelte',
      ].filter((path) => read(path).includes(`ui/${name}`))
    for (const name of tasks.filter((n) => n !== 'StepRing.svelte'))
      expect(users(name), name).toEqual([])
    // Alle som lagrer svar, er i kartet.
    const map = read('src/views/MapView.svelte')
    for (const name of ['CardTask', 'ExamPanel', 'HubTask', 'RecallTask', 'RegTask']) {
      expect(map).toContain(`<${name}`)
    }
  })
})

describe('Øv-siden (SPEC 4)', () => {
  test('én rad per tema i pensum, gruppert per moduluke, med «Fortsett» og summen', () => {
    const weeks = overviewWeeks(stairs, emptyProgress(), NOW)
    expect(weeks.map((week) => week.week)).toEqual(
      [...weeks.map((week) => week.week)].sort((a, b) => a - b),
    )
    const rows = weeks.flatMap((week) => week.rows)
    expect(rows.map((row) => row.areaId).sort()).toEqual(stairs.areas.map((s) => s.area.id).sort())
    for (const week of weeks) {
      expect(week.atStep3).toBe(0)
      for (const row of week.rows) {
        expect(row.statuses).toHaveLength(4)
        if (row.open) expect(row.next).not.toBeNull()
      }
    }
    // Tema uten tegnet vei: trinn 2 er strek.
    for (const row of rows.filter((r) => r.notDrawn)) {
      expect(row.statuses[1].state).toBe('na')
    }
  })

  test('anbefalingen: lavest «Fortsett»-trinn, tyngste moduluke først', () => {
    const weeks = overviewWeeks(stairs, emptyProgress(), NOW)
    const points = new Map([
      [13, 1],
      [14, 100],
    ])
    const pick = recommendation(weeks, points)!
    expect(pick.step).toBe(1)
    const row = weeks.flatMap((w) => w.rows).find((r) => r.areaId === pick.areaId)!
    expect(row.week).toBe(14)
  })

  test('skinnens «I dag» er en startknapp med anslått tid (funn b)', () => {
    let started = 0
    const { body } = render(PracticePanel, {
      props: {
        stairs,
        progress: emptyProgress(),
        areaId: 'area-glycolysis',
        due: 14,
        minutes: 15,
        waiting: 18,
        onreview: () => (started += 1),
        paused: false,
        onpick: () => {},
        onstart: () => {},
        onresume: () => {},
      },
    })
    expect(body).toContain(PRACTICE_UI.todaySummary(14, 15))
    expect(body).toContain(PRACTICE_UI.todayWaiting(18))
    expect(body).toContain(`>${PRACTICE_UI.todayStart}</button>`)
    expect(body).not.toContain('ikke bygget ennå')
  })

  test('funn e: en økt som går tapt ved omlasting, sies fra om', () => {
    expect(OPEN_SESSION_KEY).toBe('metabolismekart:ov:okt')
    const store = read('src/quiz/practice.svelte.ts')
    expect(store).toContain('window.sessionStorage.setItem(OPEN_SESSION_KEY')
    expect(read('src/views/MapView.svelte')).toContain('practice.takeLostOnReload()')
  })

  test('funn a: «Lagt til i dagens repetisjon» kan startes, og veien tilbake til trinn 4', () => {
    const panel = read('src/quiz/ui/ExamPanel.svelte')
    expect(panel).toContain('onreview?.(pulledKeys, session.areaId)')
    expect(panel).toContain('onreview?.(reviewable, session.areaId)')
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('onreview={(keys, id) => void startReview(keys, id)}')
    expect(view).toMatch(/if \(id\) void startPractice\(id, 4\)/)
    // Det som hentes frem, tas uansett tidsramme.
    const card = counting('card', 1, 3)[0]
    const progress = withStates({ [card.key]: dueState(0) })
    const plan = planReview(stairs, progress, NOW, {
      ...context,
      minutes: 0.01,
      only: new Set([card.key]),
    })
    const session = buildReview(stairs, progress, plan, NOW, 1, 'area-glycolysis')!
    expect(session.review?.returnTo).toBe('area-glycolysis')
  })
})

describe('innstillingene som er tatt ut av bruk (Ø7)', () => {
  test('settings.area og repeatedOnly blir liggende urørt i lagringen og eksporten', () => {
    const stored = withSettings(emptyProgress(), { area: 'area-glycolysis', repeatedOnly: true })
    const text = serializeProgress(stored)
    const parsed = parseProgress(text)
    expect(parsed.status).toBe('ok')
    expect(parsed.progress.settings.area).toBe('area-glycolysis')
    expect(parsed.progress.settings.repeatedOnly).toBe(true)
    expect(JSON.parse(serializeProgress(parsed.progress)).settings).toEqual(
      JSON.parse(text).settings,
    )
  })

  test('ingenting i grensesnittet leser eller skriver dem, og milepælene stemples ikke', () => {
    for (const path of [
      'src/views/QuizView.svelte',
      'src/views/MapView.svelte',
      'src/map/rail/PracticePanel.svelte',
    ]) {
      const source = read(path)
      expect(source, path).not.toMatch(/settings\.area\b|setSettings\(\{ area|repeatedOnly/)
    }
    const store = read('src/quiz/progress.svelte.ts')
    expect(store).not.toContain('stamp')
    expect(store).not.toContain('milestonesOf')
    // Lagrede milepæler røres ikke.
    const withMilestones = { ...emptyProgress(), milestones: { 'ms:x': dayKey(NOW) } }
    expect(parseProgress(serializeProgress(withMilestones)).progress.milestones).toEqual({
      'ms:x': dayKey(NOW),
    })
  })
})
