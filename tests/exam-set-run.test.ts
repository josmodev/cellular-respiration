// Etappe Ø9: eksamenssettene (SPEC.md §4.3, §2.5, §2.7, §3.5, §5.4, §6.2). Trekningen
// (src/quiz/sets.ts), settet som tilstand og utkastet i sessionStorage (src/quiz/setRun.ts),
// resultatlagringen, tiden per vekttall i dagens repetisjon, og at settet står i kartet.
// Spørsmålene og tallene kommer fra innholdet; testene sjekker at koden leser dem riktig.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { examResting, questionOf } from '../src/quiz/examTask'
import { parsePracticeLink } from '../src/quiz/practiceLink'
import { practice } from '../src/quiz/practice.svelte'
import { buildSetSession, reviewContext } from '../src/quiz/practiceStart'
import { PRACTICE_UI, SET_UI, setResultText } from '../src/quiz/practiceText'
import {
  dayKey,
  emptyProgress,
  exportProgress,
  MAX_SET_RESULTS,
  type Progress,
  recordAnswers,
  recordShown,
} from '../src/quiz/progress'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import type { SrsState } from '../src/quiz/scheduler'
import type { ExamSetRule } from '../src/quiz/schema'
import { markedQuestionScore } from '../src/quiz/scoring'
import {
  answered,
  blankAnswer,
  canReview,
  clearDraft,
  type DraftStorage,
  elapsedMs,
  goTo,
  markAll,
  markKeyword,
  minutesUsed,
  parseRun,
  rateCurrent,
  readDraft,
  resumeTimer,
  revealedInReview,
  runScore,
  serializeRun,
  SET_DRAFT_KEY,
  setPaper,
  setSuggestions,
  startRun,
  stopTimer,
  submit,
  toggleTimer,
  unanswered,
  writeAnswer,
  writeDraft,
} from '../src/quiz/setRun'
import {
  filterCandidates,
  findSet,
  guideMinutes,
  minutesPerPoint,
  planSet,
  setCandidates,
  setWeights,
} from '../src/quiz/sets'
import { buildStairs } from '../src/quiz/stair'
import { planReview, taskSeconds } from '../src/quiz/todayReview'
import SetPanel from '../src/quiz/ui/SetPanel.svelte'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const sets = catalog.sets!
const stairs14 = buildStairs(graph, catalog, 14)
const stairsAll = buildStairs(graph, catalog, null)
const now = new Date(2026, 10, 21, 12)
const later = (days: number) => new Date(2026, 10, 21 + days, 12)
const pointsOf = (key: string) => questionOf(catalog, key)?.points ?? 0
const sum = (keys: readonly string[]) => keys.reduce((total, key) => total + pointsOf(key), 0)
const rule = (id: string): ExamSetRule => findSet(sets, id)!

function memory(): DraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** Alle spørsmålene i settet besvart som et forsøk i dag (de hviler da i tre dager). */
function answeredAll(progress: Progress, keys: readonly string[], at: Date): Progress {
  return recordAnswers(progress, Object.fromEntries(keys.map((key) => [key, 0.5])), at)
}

/* ---------- trekningen (sets.ts) ---------- */

describe('trekningen av settene (SPEC 4.3, 6.2)', () => {
  test('innholdet har de fem settene, og ingen tall i koden', () => {
    expect(sets.sets.map((r) => r.id)).toEqual([
      'repeated',
      'module-week-13',
      'module-week-14',
      'module-week-15',
      'metabolism',
    ])
    // Tallene står i innholdet, ikke i sets.ts eller i grensesnittet.
    for (const path of ['src/quiz/sets.ts', 'src/quiz/setRun.ts', 'src/quiz/ui/SetPanel.svelte']) {
      expect(read(path), path).not.toMatch(/\b(360|3[.,]6|59|66)\b/)
    }
  })

  test('«Gjengangere»: alle gjengangerne i pensum hittil, uten mål', () => {
    const plan = planSet(rule('repeated'), stairs14, catalog, emptyProgress(), now)
    const expected = setCandidates(stairs14, catalog)
      .filter((c) => c.question.askedRepeatedly)
      .map((c) => c.key)
    expect(plan.keys.length).toBeGreaterThan(5)
    expect([...plan.keys].sort()).toEqual([...expected].sort())
    expect(plan.points).toBe(sum(plan.keys))
    // Pensum hittil: ingen gjenganger fra moduluke 15 når pensum står på 14.
    for (const key of plan.keys)
      expect(questionOf(catalog, key)!.moduleWeek).toBeLessThanOrEqual(14)
  })

  test('spørsmål som hviler, er ikke med, og tallet står i planen', () => {
    const first = planSet(rule('repeated'), stairs14, catalog, emptyProgress(), now)
    const progress = answeredAll(emptyProgress(), first.keys.slice(0, 3), now)
    const next = planSet(rule('repeated'), stairs14, catalog, progress, later(1))
    expect(next.resting).toBe(3)
    for (const key of first.keys.slice(0, 3)) expect(next.keys).not.toContain(key)
    // Etter tre dager er de med igjen.
    expect(planSet(rule('repeated'), stairs14, catalog, progress, later(3)).resting).toBe(0)
  })

  test('«Moduluke 14»: ukens spørsmål, gjengangere og eksamensbaserte først, opp til målet', () => {
    const target = rule('module-week-14').targetPoints!
    const plan = planSet(rule('module-week-14'), stairs14, catalog, emptyProgress(), now)
    expect(plan.points).toBe(sum(plan.keys))
    expect(plan.points).toBeLessThanOrEqual(target)
    expect(plan.points).toBeGreaterThan(target - 4)
    for (const key of plan.keys) expect(questionOf(catalog, key)!.moduleWeek).toBe(14)
    // Ingen spørsmål med lavere prioritet er tatt før et med høyere som fikk plass.
    const week = filterCandidates(rule('module-week-14'), setCandidates(stairs14, catalog))
    const repeated = week.filter((c) => c.question.askedRepeatedly)
    const fitsAll = sum(repeated.map((c) => c.key)) <= target
    if (fitsAll) for (const c of repeated) expect(plan.keys).toContain(c.key)
    else for (const key of plan.keys) expect(questionOf(catalog, key)!.askedRepeatedly).toBe(true)
  })

  test('et nytt sett tar først det som er øvd minst nylig', () => {
    const first = planSet(rule('module-week-14'), stairs14, catalog, emptyProgress(), now)
    const progress = answeredAll(emptyProgress(), first.keys, now)
    // Fire dager senere hviler ingen, men de andre er aldri øvd og kommer foran.
    const second = planSet(rule('module-week-14'), stairs14, catalog, progress, later(4))
    expect(second.resting).toBe(0)
    expect(second.keys).not.toEqual(first.keys)
  })

  test('«Moduluke 15» med pensum til 14: ingen spørsmål', () => {
    const plan = planSet(rule('module-week-15'), stairs14, catalog, emptyProgress(), now)
    expect(plan.keys).toEqual([])
    expect(plan.available).toBe(0)
  })

  test('«Metabolismedelen»: vektet etter sets.yaml, opp til målet, temaene uten vekt bare som fyll', () => {
    const metabolism = rule('metabolism')
    const target = metabolism.targetPoints!
    const weights = setWeights(metabolism)!
    const plan = planSet(metabolism, stairs14, catalog, emptyProgress(), now)
    expect(plan.points).toBeLessThanOrEqual(target)
    expect(plan.points).toBeGreaterThan(target - 3)
    const areas = plan.keys.map((key) => stairs14.tasks.get(key)!.areaId)
    // Fyller temaene med vekt målet, kommer ingen fra temaene uten vekt.
    for (const area of areas) expect(weights.has(area)).toBe(true)
    // Temaet med størst vekt i pensum hittil får minst ett spørsmål.
    const heaviest = [...weights.entries()]
      .filter(([area]) => areas.length > 0 && stairs14.areas.some((s) => s.area.id === area))
      .sort((a, b) => b[1] - a[1])[0][0]
    expect(areas).toContain(heaviest)
    // Temaene i pensum hittil som ikke har vekt, står i planen (Øv-siden sier det).
    // Alle metabolismetemaene har vekt nå, så regelen prøves med én vekt tatt bort.
    expect(plan.unweighted).toEqual([])
    const without = {
      ...metabolism,
      weights: {
        ...metabolism.weights!,
        areas: metabolism.weights!.areas.filter((entry) => entry.area !== 'area-gluconeogenesis'),
      },
    }
    expect(planSet(without, stairs14, catalog, emptyProgress(), now).unweighted).toEqual([
      'area-gluconeogenesis',
    ])
    // Spørsmålene står tema for tema i trappens rekkefølge.
    const order = setCandidates(stairs14, catalog).map((c) => c.key)
    const at = plan.keys.map((key) => order.indexOf(key))
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  test('uten vekter trekker settet jevnt, og temaene uten vekt fyller når de andre er tomme', () => {
    const even: ExamSetRule = { ...rule('metabolism'), weights: undefined }
    expect(setWeights(even)).toBeNull()
    const plan = planSet(even, stairsAll, catalog, emptyProgress(), now)
    const areas = new Set(plan.keys.map((key) => stairsAll.tasks.get(key)!.areaId))
    expect(areas.size).toBeGreaterThan(2)
    expect(plan.points).toBeLessThanOrEqual(even.targetPoints!)
    // Alle spørsmål i temaene med vekt hviler: da fylles målet fra temaene uten vekt.
    const weights = setWeights(rule('metabolism'))!
    const weighted = setCandidates(stairsAll, catalog)
      .filter((c) => weights.has(c.areaId))
      .map((c) => c.key)
    const rested = answeredAll(emptyProgress(), weighted, now)
    const fill = planSet(rule('metabolism'), stairsAll, catalog, rested, later(1))
    expect(fill.keys.length).toBeGreaterThan(0)
    for (const key of fill.keys) expect(weights.has(stairsAll.tasks.get(key)!.areaId)).toBe(false)
  })

  test('veiledende tid: vekttall × minutter per vekttall fra innholdet', () => {
    const perPoint = minutesPerPoint(sets)!
    expect(perPoint).toBe(sets.examFormat!.minutes / sets.examFormat!.totalPoints)
    expect(guideMinutes(15, perPoint)).toBe(Math.round(15 * perPoint))
    expect(guideMinutes(15, null)).toBeNull()
  })
})

/* ---------- settet som tilstand (setRun.ts) ---------- */

const KEYS = planSet(rule('module-week-14'), stairs14, catalog, emptyProgress(), now).keys

describe('settet: svar først, fasit til slutt (SPEC 4.3)', () => {
  test('svar i vilkårlig rekkefølge, papir teller som svar, «Lever» går til gjennomgangen', () => {
    let run = startRun('module-week-14', KEYS, now)
    expect(run.phase).toBe('answer')
    run = writeAnswer(run, KEYS[0], 'Mitt svar')
    run = goTo(run, 2)
    expect(run.at).toBe(2)
    run = setPaper(run, KEYS[1], true)
    expect(answered(run, KEYS[0])).toBe(true)
    expect(answered(run, KEYS[1])).toBe(true)
    expect(unanswered(run)).toEqual(KEYS.slice(2))
    // Gjennomgangen kan ikke merkes før settet er levert.
    expect(markKeyword(run, catalog, KEYS[0], 0, 'yes')).toBe(run)
    run = submit(run, 0)
    expect(run.phase).toBe('review')
    expect(run.at).toBe(0)
    // Svarene er låst etter levering.
    expect(writeAnswer(run, KEYS[0], 'endret')).toBe(run)
  })

  test('gjennomgangen: tre stillinger, «Ferdig vurdert» låser, og resultatet summeres i halve', () => {
    let run = submit(startRun('module-week-14', KEYS, now), 0)
    const first = questionOf(catalog, KEYS[0])!
    run = markKeyword(run, catalog, KEYS[0], 0, 'yes')
    run = markKeyword(run, catalog, KEYS[0], 1, 'partly')
    const expected = markedQuestionScore(first, { 0: 'yes', 1: 'partly' })
    run = rateCurrent(run, catalog)
    expect(run.scores[KEYS[0]]).toBeCloseTo(expected.fraction)
    expect(run.at).toBe(1)
    // Et vurdert spørsmål kan ikke endres.
    expect(markKeyword(run, catalog, KEYS[0], 2, 'yes')).toBe(run)
    for (let i = 1; i < KEYS.length; i++) {
      run = markAll(run, catalog, KEYS[i], [0], 'yes')
      run = rateCurrent(run, catalog)
    }
    expect(run.phase).toBe('done')
    const score = runScore(run, catalog)
    expect(score.max).toBe(sum(KEYS))
    const perQuestion = KEYS.map((key) =>
      markedQuestionScore(questionOf(catalog, key)!, run.marks[key]),
    ).reduce((total, s) => total + s.points, 0)
    expect(score.points).toBe(perQuestion)
    expect(Number.isInteger(score.points * 2)).toBe(true)
  })

  test('gjennomgangen åpner bare vurderte og det første uvurderte; det som står, er vist', () => {
    // Funnet: levert tomt kunne hele fasiten leses ved å bla, og forkast merket bare ett som vist.
    let run = submit(startRun('module-week-14', KEYS, now), 0)
    expect(KEYS.length).toBeGreaterThan(2)
    expect(revealedInReview(run)).toBe(KEYS[0])
    expect(canReview(run, 2)).toBe(false)
    expect(goTo(run, 2)).toBe(run)
    expect(goTo(run, KEYS.length - 1)).toBe(run)
    run = rateCurrent(run, catalog)
    expect(revealedInReview(run)).toBe(KEYS[1])
    // Tilbake til det vurderte går, og der er ingenting nytt vist.
    const back = goTo(run, 0)
    expect(back.at).toBe(0)
    expect(revealedInReview(back)).toBeNull()
    expect(goTo(back, 1).at).toBe(1)
    expect(goTo(back, 2)).toBe(back)
    // Mens du svarer, er ingenting vist.
    expect(revealedInReview(startRun('module-week-14', KEYS, now))).toBeNull()
  })

  test('spørsmål som er vist i gjennomgangen og så forkastet, trekkes ikke på nytt', () => {
    let run = submit(startRun('module-week-14', KEYS, now), 0)
    let progress = emptyProgress()
    // Panelet merker det som står, som vist; bla så langt du kan uten å vurdere.
    for (let i = 0; i < KEYS.length; i++) {
      const shown = revealedInReview(run)
      if (shown) progress = recordShown(progress, shown, now)
      run = goTo(run, i)
    }
    const again = planSet(rule('module-week-14'), stairs14, catalog, progress, now).keys
    expect(again).not.toContain(KEYS[0])
    // Bare det første var vist: resten er ikke åpnet og kan trekkes.
    expect(Object.keys(progress.results)).toEqual([KEYS[0]])
  })

  test('«skrev det» på et spørsmål uten svar: tomt felt og ikke papir', () => {
    let run = startRun('module-week-14', KEYS, now)
    run = writeAnswer(run, KEYS[0], '  ')
    run = setPaper(run, KEYS[1], true)
    run = writeAnswer(run, KEYS[2], 'svar')
    run = submit(run, 0)
    expect(blankAnswer(run, KEYS[0])).toBe(true)
    expect(blankAnswer(run, KEYS[1])).toBe(false)
    expect(blankAnswer(run, KEYS[2])).toBe(false)
  })

  test('«Dette bør du se på»: stikkordene som manglet, og høyst to oppgaver, uten kø', () => {
    let run = submit(startRun('module-week-14', KEYS, now), 0)
    for (let i = 0; i < KEYS.length; i++) run = rateCurrent(run, catalog)
    const list = setSuggestions(run, catalog, (key) => stairs14.tasks.has(key))
    expect(list.length).toBe(KEYS.length)
    for (const entry of list) {
      expect(entry.missing.length).toBeGreaterThan(0)
      expect(entry.tasks.length).toBeLessThanOrEqual(2)
      for (const task of entry.tasks) expect(stairs14.tasks.has(task)).toBe(true)
    }
    // Minst ett spørsmål i uken har stikkordkoblinger, og gir da noe å øve på.
    expect(list.some((entry) => entry.tasks.length > 0)).toBe(true)
    // Settet henter ingenting frem: panelet kaller aldri pullForward.
    expect(read('src/quiz/ui/SetPanel.svelte')).not.toContain('pullForward')
  })

  test('tidtakeren er av som standard, teller bare i svardelen og står når settet legges bort', () => {
    let run = startRun('repeated', KEYS, now)
    expect(run.timer.on).toBe(false)
    expect(minutesUsed(run)).toBeUndefined()
    run = toggleTimer(run, true, 1_000)
    expect(elapsedMs(run, 61_000)).toBe(60_000)
    run = stopTimer(run, 61_000)
    expect(elapsedMs(run, 999_000)).toBe(60_000)
    run = resumeTimer(run, 100_000)
    run = submit(run, 160_000)
    expect(run.timer.since).toBeNull()
    expect(minutesUsed(run)).toBe(2)
    // I gjennomgangen går den ikke.
    expect(resumeTimer(run, 200_000).timer.since).toBeNull()
  })
})

/* ---------- utkastet: omlasting (SPEC 4.3) ---------- */

describe('utkastet i sessionStorage', () => {
  test('tåler omlasting: skrevet, lest tilbake likt, tidtakeren står', () => {
    const storage = memory()
    let run = startRun('module-week-14', KEYS, now)
    run = writeAnswer(run, KEYS[0], 'Et svar som ikke skal gå tapt')
    run = toggleTimer(run, true, 5_000)
    expect(writeDraft(run, storage)).toBe(true)
    const back = readDraft(storage)!
    expect(back.answers[KEYS[0]]).toBe('Et svar som ikke skal gå tapt')
    expect(back.keys).toEqual(KEYS)
    expect(back.timer.since).toBeNull()
    // Midt i gjennomgangen: det som er vurdert, står (lagres ikke på nytt).
    let review = rateCurrent(markKeyword(submit(run, 9_000), catalog, KEYS[0], 0, 'yes'), catalog)
    writeDraft(review, storage)
    review = readDraft(storage)!
    expect(review.phase).toBe('review')
    expect(Object.keys(review.scores)).toEqual([KEYS[0]])
    expect(review.at).toBe(1)
  })

  test('slettes når settet er vurdert, og forkastes når det ikke kan tolkes', () => {
    const storage = memory()
    let run = submit(startRun('repeated', KEYS, now), 0)
    writeDraft(run, storage)
    for (let i = 0; i < KEYS.length; i++) run = rateCurrent(run, catalog)
    expect(run.phase).toBe('done')
    writeDraft(run, storage)
    expect(storage.data.has(SET_DRAFT_KEY)).toBe(false)
    expect(parseRun('{"setId":"x"}')).toBeNull()
    expect(parseRun('ikke json')).toBeNull()
    expect(parseRun(serializeRun({ ...run, phase: 'review', at: 99 }))).toBeNull()
    writeDraft(startRun('repeated', KEYS, now), storage)
    expect(clearDraft(storage)).toBe(true)
    expect(readDraft(storage)).toBeNull()
  })

  test('lagring som kaster eller mangler, gir ingen feil', () => {
    const broken: DraftStorage = {
      getItem: () => {
        throw new Error('blokkert')
      },
      setItem: () => {
        throw new Error('full')
      },
      removeItem: () => {
        throw new Error('blokkert')
      },
    }
    const run = startRun('repeated', KEYS, now)
    expect(writeDraft(run, broken)).toBe(false)
    expect(readDraft(broken)).toBeNull()
    expect(clearDraft(broken)).toBe(false)
    expect(writeDraft(run, null)).toBe(false)
    expect(readDraft(null)).toBeNull()
  })
})

/* ---------- resultatet og forsøkene (SPEC 4.3, 5.4) ---------- */

function memoryKv(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

describe('resultatlagringen', () => {
  test('resultatet lagres per sett, de seks siste, og vises med desimalkomma', () => {
    const storage = memoryKv()
    const session = new ProgressSession(storage)
    session.load()
    for (let i = 0; i < MAX_SET_RESULTS + 2; i++) {
      session.recordSet('repeated', { points: i + 0.5, max: 15 }, later(i))
    }
    const list = session.progress.sets.repeated
    expect(list).toHaveLength(MAX_SET_RESULTS)
    expect(list.at(-1)).toEqual({ d: dayKey(later(MAX_SET_RESULTS + 1)), points: 7.5, max: 15 })
    expect(setResultText({ d: '2026-11-19', points: 11.5, max: 15 })).toBe(
      '11,5 av 15 vekttall, 19.11.',
    )
    // Lest på nytt fra lagringen: samme resultater (skjemaet fra Ø1).
    const again = new ProgressSession(storage)
    again.load()
    expect(again.progress.sets).toEqual(session.progress.sets)
  })

  test('hvert spørsmål teller som et vanlig forsøk og hviler; settet fører ikke days.min', () => {
    const session = new ProgressSession(memoryKv())
    session.load()
    const key = KEYS[0]
    session.answer({ [key]: 0.75 }, now)
    session.recordSet('module-week-14', { points: 3, max: 4, minutes: 12 }, now)
    const progress = session.progress
    expect(progress.results[key].history.at(-1)).toEqual({ d: dayKey(now), s: 0.75 })
    expect(progress.cards[key]).toBeDefined()
    expect(examResting(progress.results[key], later(1))).toBe(true)
    expect(progress.days[dayKey(now)]?.min).toBeUndefined()
    expect(progress.sets['module-week-14']).toEqual([
      { d: dayKey(now), points: 3, max: 4, minutes: 12 },
    ])
  })

  test('svarteksten står aldri i fremdriften eller eksporten', () => {
    const progress = emptyProgress()
    const text = exportProgress(progress, now)
    expect(text).not.toContain('answers')
    expect(read('src/quiz/progress.ts')).not.toContain(SET_DRAFT_KEY)
    expect(SET_DRAFT_KEY).not.toBe('metabolismekart:ov')
    expect(read('src/quiz/setRun.ts')).toContain('sessionStorage')
    expect(read('src/quiz/setRun.ts')).not.toContain('localStorage')
  })
})

/* ---------- dagens repetisjon: tiden fra eksamensformatet (SPEC 5.3, 6.2) ---------- */

describe('minutter per vekttall i dagens repetisjon', () => {
  const context = reviewContext(graph, catalog, null)

  test('reviewContext leser formatet fra sets.yaml i stedet for reserven', () => {
    expect(context.minutesPerPoint).toBe(minutesPerPoint(sets))
    const key = KEYS[0]
    expect(taskSeconds('question', key, context)).toBe(pointsOf(key) * minutesPerPoint(sets)! * 60)
    // Uten format i innholdet: reserven.
    const without = reviewContext(graph, { ...catalog, sets: null }, null)
    expect(without.minutesPerPoint).toBeNull()
  })

  test('rammen holdes: et spørsmål som er lengre enn rammen, venter', () => {
    const due = (): SrsState => ({
      due: new Date(now.getTime() - 86_400_000).toISOString(),
      stability: 4,
      difficulty: 5,
      scheduledDays: 4,
      reps: 2,
      lapses: 0,
      learningSteps: 0,
      phase: 'review',
    })
    const question = [...stairsAll.tasks.values()].find((task) => task.family === 'question')!
    const names = [...stairsAll.tasks.values()]
      .filter((task) => task.family === 'map-name' && task.counts)
      .slice(0, 10)
    const progress: Progress = {
      ...emptyProgress(),
      cards: Object.fromEntries([question, ...names].map((task) => [task.key, due()])),
    }
    const seconds = taskSeconds('question', question.key, context)
    for (const minutes of [10, 15, 25]) {
      const plan = planReview(stairsAll, progress, now, { ...context, minutes })
      expect(plan.seconds).toBeLessThanOrEqual(minutes * 60)
      const taken = plan.entries.some((entry) => entry.key === question.key)
      expect(taken, `${minutes} min`).toBe(seconds <= minutes * 60)
    }
    // Er spørsmålet det eneste som har forfalt, tas det likevel med (minst én oppgave).
    const alone = { ...emptyProgress(), cards: { [question.key]: due() } }
    expect(planReview(stairsAll, alone, now, { ...context, minutes: 10 }).entries).toHaveLength(1)
  })
})

/* ---------- i kartet og på Øv-siden (SPEC 3.5, 4.3) ---------- */

describe('settet i kartet og på Øv-siden', () => {
  test('adressen ov=sett:<id> starter settet, og panelet viser lukket bok', () => {
    expect(parsePracticeLink('#/kart?ov=sett:repeated')).toEqual({ kind: 'set', setId: 'repeated' })
    const view = read('src/views/MapView.svelte')
    expect(view).toContain("link.kind === 'set'")
    expect(view).toContain('startSet(link.setId)')
    expect(view).toMatch(/<SetPanel/)
    // Omlasting: utkastet hentes frem igjen.
    expect(view).toContain('readDraft()')
    expect(PRACTICE_UI.notBuilt.set).not.toContain('ikke bygget')
    const run = startRun('repeated', KEYS, now)
    const session = buildSetSession(run, 1)!
    expect(session.step).toBe(4)
    expect(session.set).toBe(run)
    practice.start(session)
    try {
      const body = render(SetPanel, {
        props: {
          graph,
          stairs: stairs14,
          onstart: () => {},
          onclose: () => {},
          ondiscard: () => {},
          onend: () => {},
        },
      }).body
      const first = questionOf(catalog, KEYS[0])!
      expect(body).toContain(SET_UI.titleAnswer(1, KEYS.length))
      expect(body).toContain(SET_UI.submit)
      // Emnet vises ikke før gjennomgangen.
      expect(body).not.toContain(first.topic)
      expect(body).not.toContain(first.keywords[0].text)
    } finally {
      practice.end()
    }
  })

  test('nedrivingen av panelet skriver bare utkastet, aldri økten', () => {
    // I nedrivingen leser Svelte siste verdi av tilstanden: en oppdatering av økten der ville
    // hentet frem igjen et sett som nettopp er forkastet (funnet i nettleseren i Ø9).
    const panel = read('src/quiz/ui/SetPanel.svelte')
    const teardown = panel.slice(
      panel.indexOf('return () => {'),
      panel.indexOf('function setTimer'),
    )
    expect(teardown).toContain('leave()')
    expect(teardown).not.toContain('commit(')
    expect(teardown).not.toContain('practice.update')
    expect(panel).toMatch(/ended = true\s*clearDraft\(\)/)
  })

  test('× ber om bekreftelse: legg bort eller forkast', () => {
    const panel = read('src/quiz/ui/SetPanel.svelte')
    expect(panel).toContain('SET_UI.quitAsk')
    expect(panel).toContain('SET_UI.quitDiscard')
    expect(read('src/views/MapView.svelte')).toContain('function endFromChip')
  })

  test('Øv-siden viser settene med antall, vekttall, tid, resultater og lenke inn i kartet', () => {
    const page = read('src/views/QuizView.svelte')
    expect(page).toContain('planSet(rule, stairs, catalog, progress, now)')
    expect(page).toContain('setResultText(')
    expect(page).toContain('guideMinutes(plan.points, perPoint)')
    expect(page).toContain('=sett:${id}')
  })
})
