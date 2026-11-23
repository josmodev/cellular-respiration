// Øvingen i kartet, etappe Ø3 (SPEC.md §2.0, §2.3, §2.7, §3.1, §3.5, §5.4): økt-logikken,
// rettingen av navn, hva som lagres i runde A, B og C, merkene i statuslinjen og adressene.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { draftChip, goChip, journeyChip, pausedMaskChip, practiceChip } from '../src/map/rail/chips'
import MapPathwayName from '../src/map/MapPathwayName.svelte'
import { FOCUS_UI } from '../src/map/nb'
import { blockedTools, maskBlocked } from '../src/map/rail/blocked'
import { RAIL_UI } from '../src/map/rail/text'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import {
  checkName,
  dontKnow,
  editDistance,
  fullNames,
  gradeClick,
  gradeName,
  hintLetter,
  isNear,
  looksAbbreviated,
  type NameTarget,
} from '../src/quiz/nameCheck'
import { matchesName, normalizeName } from '../src/quiz/mapquiz'
import { recipeMask } from '../src/quiz/maskIndex'
import { practice } from '../src/quiz/practice.svelte'
import { app } from '../src/store/app.svelte'
import {
  allNameTargets,
  examQuestionFor,
  nameTargets,
  pullKeysFor,
  refOf,
  sourceLine,
  stationIn,
  themePathways,
} from '../src/quiz/practiceContext'
import {
  formatPracticeLink,
  hasPracticeParams,
  parsePracticeLink,
  withoutPracticeLink,
} from '../src/quiz/practiceLink'
import { buildRound, offeredRound, stairOfArea, stepValue } from '../src/quiz/practiceStart'
import { displayName, PRACTICE_UI, percentText } from '../src/quiz/practiceText'
import { emptyProgress, type Progress, pullForward, recordPractice } from '../src/quiz/progress'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import type { SrsState } from '../src/quiz/scheduler'
import {
  advance,
  answer,
  chunkFinished,
  chunkSizes,
  chunkTally,
  countsInRound,
  currentItem,
  hasNextChunk,
  nameKindOf,
  nextChunk,
  orderForSession,
  planRound,
  position,
  postpone,
  retry,
  roundFinished,
  roundTally,
  type Session,
  splitChunks,
  startSession,
} from '../src/quiz/session'
import { buildStairs, SESSION_TASKS, type StairTask } from '../src/quiz/stair'
import { computeLayout } from '../src/derive/layout'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const glycolysis = stairOfArea(stairs, 'area-glycolysis')!
const step2 = glycolysis.steps[1]
const now = new Date(2026, 10, 20, 12)
const emptyStair = { results: {}, states: {} }

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const correct = { kind: 'correct', score: 1, abbreviated: false, fullName: true } as const
const wrong = { kind: 'wrong', score: 0, abbreviated: false, fullName: false } as const

/* ---------- økt-logikken ---------- */

describe('økten (session.ts)', () => {
  test('bolkene er like store og høyst SESSION_TASKS', () => {
    expect(SESSION_TASKS).toBe(12)
    expect(chunkSizes(0)).toEqual([])
    expect(chunkSizes(12)).toEqual([12])
    expect(chunkSizes(13)).toEqual([7, 6])
    expect(chunkSizes(24)).toEqual([12, 12])
    expect(chunkSizes(21)).toEqual([11, 10])
    expect(splitChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })

  test('runde A går langs veien, én navnetype om gangen: enzymene først', () => {
    const chunks = planRound(step2, 'A', emptyStair, now, 1)
    expect(chunks.length).toBeGreaterThan(1)
    const kinds = chunks.map((chunk) => chunk.names)
    expect(kinds[0]).toBe('enzymes')
    expect(kinds.indexOf('metabolites')).toBeGreaterThan(0)
    for (const chunk of chunks) {
      expect(chunk.keys.length).toBeLessThanOrEqual(SESSION_TASKS)
      expect(chunk.keys.every((key) => nameKindOf(key) === chunk.names)).toBe(true)
      expect(chunk.keys.every((key) => key.startsWith('map:find:'))).toBe(true)
    }
    // Langs veien: rekkefølgen i trappen (trinnrekkefølgen i content/pathways).
    const path = (step2.rounds.A ?? [])
      .map((task) => task.key)
      .filter((key) => nameKindOf(key) === 'enzymes')
    expect(chunks.filter((c) => c.names === 'enzymes').flatMap((c) => c.keys)).toEqual(path)
  })

  test('runde B går hele veien, i bolker på inntil 12, i trinnrekkefølge', () => {
    const chunks = planRound(step2, 'B', emptyStair, now, 1)
    const all = (step2.rounds.B ?? []).map((task) => task.key)
    expect(chunks.flatMap((chunk) => chunk.keys)).toEqual(all)
    expect(all.length).toBeGreaterThan(SESSION_TASKS)
    expect(chunks.every((chunk) => chunk.keys.length <= SESSION_TASKS)).toBe(true)
  })

  test('runde C: inntil 12, forfalte først, så nye, så de svakeste, stabilt stokket', () => {
    const tasks = step2.rounds.C ?? []
    const a = planRound(step2, 'C', emptyStair, now, 7)
    expect(a).toHaveLength(1)
    expect(a[0].keys).toHaveLength(Math.min(SESSION_TASKS, tasks.length))
    // Samme frø gir samme rekkefølge, et annet frø en annen.
    expect(planRound(step2, 'C', emptyStair, now, 7)[0].keys).toEqual(a[0].keys)
    expect(planRound(step2, 'C', emptyStair, now, 8)[0].keys).not.toEqual(a[0].keys)
    // Uten fremdrift er alle nye: kjernen først.
    const core = new Set(tasks.filter((task) => task.core).map((task) => task.key))
    const firstNonCore = a[0].keys.findIndex((key) => !core.has(key))
    if (firstNonCore >= 0)
      expect(a[0].keys.slice(firstNonCore).some((key) => core.has(key))).toBe(false)

    // Én forfalt, én prøvd og svak (ikke forfalt), resten nye.
    const [dueTask, weakTask] = tasks
    const state = (due: string): SrsState => ({
      due,
      stability: 1,
      difficulty: 5,
      scheduledDays: 1,
      reps: 1,
      lapses: 0,
      learningSteps: 0,
      phase: 'review',
    })
    const progress = {
      results: {
        [dueTask.key]: { history: [{ d: '2026-11-18', s: 1 }] },
        [weakTask.key]: { history: [{ d: '2026-11-19', s: 0 }] },
      },
      states: {
        [dueTask.key]: state('2026-11-19T10:00:00.000Z'),
        [weakTask.key]: state('2026-12-30T10:00:00.000Z'),
      },
    }
    const ordered = orderForSession(tasks, progress, now, 3).map((task) => task.key)
    expect(ordered[0]).toBe(dueTask.key)
    // Den svake (prøvd, ikke forfalt) kommer etter alle de nye.
    expect(ordered.at(-1)).toBe(weakTask.key)
  })

  function session(keys: string[], round: 'A' | 'B' | 'C' = 'C', more: string[][] = []): Session {
    return startSession({
      areaId: 'area-glycolysis',
      step: 2,
      round,
      chunks: [keys, ...more].map((k) => ({ keys: k, names: 'enzymes' as const })),
      valueBefore: 0.25,
      seed: 1,
    })!
  }

  test('feil kommer igjen sist, én gang, og teller ikke i oppsummeringen', () => {
    let s = session(['k1', 'k2', 'k3'])
    expect(position(s)).toEqual({ at: 1, of: 3 })
    s = answer(s, wrong, 'x')
    expect(s.items.map((item) => item.key)).toEqual(['k1', 'k2', 'k3', 'k1'])
    s = advance(s)
    s = advance(answer(s, correct, 'y'))
    s = advance(answer(s, correct, 'z'))
    // Gjentakelsen: «kommer igjen», ingen plass i tellingen.
    expect(currentItem(s)).toEqual({ key: 'k1', repeat: true })
    expect(position(s)).toBeNull()
    s = answer(s, wrong, 'x')
    // En feil gjentakelse kommer ikke igjen enda en gang.
    expect(s.items).toHaveLength(4)
    s = advance(s)
    expect(chunkFinished(s)).toBe(true)
    expect(roundFinished(s)).toBe(true)
    expect(chunkTally(s)).toEqual({ correct: 2, total: 3 })
    expect(roundTally(s)).toEqual({ correct: 2, total: 3 })
  })

  test('et nytt forsøk med hint endrer ikke plassen, og et svar etter svar ignoreres', () => {
    let s = session(['k1'])
    s = retry(s, 'Det er trinn 7, …')
    expect(s.phase).toEqual({ kind: 'ask', tries: 1, confusion: 'Det er trinn 7, …' })
    expect(s.at).toBe(0)
    s = answer(s, wrong, null)
    expect(answer(s, correct, null)).toBe(s)
    expect(advance(advance(s))).toEqual(advance(s))
  })

  test('runde B: riktige blir stående over bolkene, runde C fyller ikke inn', () => {
    let b = session(['k1', 'k2'], 'B', [['k3']])
    b = advance(answer(b, correct, 'a'))
    b = advance(answer(b, wrong, 'b'))
    b = advance(answer(b, correct, 'b'))
    expect(chunkFinished(b)).toBe(true)
    expect(hasNextChunk(b)).toBe(true)
    expect(roundFinished(b)).toBe(false)
    b = nextChunk(b)
    expect(currentItem(b)).toEqual({ key: 'k3', repeat: false })
    b = advance(answer(b, correct, 'c'))
    expect(b.filled).toEqual(['k1', 'k2', 'k3'])
    expect(roundTally(b)).toEqual({ correct: 2, total: 3 })
    const c = answer(session(['k1']), correct, 'a')
    expect(c.filled).toEqual([])
  })

  test('bare runde C teller i trinn 2', () => {
    expect(countsInRound(2, 'A')).toBe(false)
    expect(countsInRound(2, 'B')).toBe(false)
    expect(countsInRound(2, 'C')).toBe(true)
  })

  test('en runde uten oppgaver startes ikke', () => {
    expect(
      startSession({ areaId: 'a', step: 2, round: 'C', chunks: [], valueBefore: 0, seed: 1 }),
    ).toBeNull()
  })
})

/* ---------- rettingen ---------- */

describe('rettingen av navn (SPEC 2.3)', () => {
  const stepNumbers = new Map(computeLayout(graph, {}).edges.map((e) => [e.reaction, e.number]))
  const targets = nameTargets(graph, glycolysis, stepNumbers)
  const others = (step2.rounds.B ?? []).flatMap((task) => targets.get(task.key) ?? [])
  const enzymeTarget = [...targets.values()].find(
    (t) =>
      t.target === 'enzyme' &&
      t.key.startsWith('map:name:') &&
      t.name.abbr &&
      t.isozymes.length > 0,
  )!
  const plain = [...targets.values()].find(
    (t) =>
      t.key.startsWith('map:name:') &&
      t.target === 'enzyme' &&
      t.key !== enzymeTarget.key &&
      t.step !== undefined,
  )!
  const ctx = { tries: 0 as const, coreEnzyme: true, fullBefore: false }

  test('målene kommer fra innholdet', () => {
    expect(enzymeTarget).toBeDefined()
    expect(plain).toBeDefined()
    expect(others.length).toBeGreaterThan(10)
  })

  test('hele navnet er riktig, gir `good` og regnes som skrevet helt', () => {
    const graded = gradeName(checkName(enzymeTarget.name.nb, enzymeTarget, others), ctx)
    expect(graded).toEqual({
      done: true,
      outcome: { kind: 'correct', score: 1, abbreviated: false, fullName: true },
    })
    // Store bokstaver, bindestreker og mellomrom betyr ingenting (matchesName).
    expect(checkName(` ${enzymeTarget.name.nb.toUpperCase()} `, enzymeTarget, others).kind).toBe(
      'correct',
    )
  })

  test('forkortelse: riktig, men `hard` for et kjerneenzym til hele navnet er skrevet', () => {
    const abbr = enzymeTarget.name.abbr!
    const verdict = checkName(abbr, enzymeTarget, others)
    expect(verdict).toEqual({ kind: 'correct', abbreviated: true })
    const hard = gradeName(verdict, ctx)
    expect(hard).toEqual({
      done: true,
      outcome: { kind: 'abbreviated', score: 1, abbreviated: true, fullName: false },
    })
    // Hele navnet er skrevet før: ikke lenger `hard`.
    expect(gradeName(verdict, { ...ctx, fullBefore: true })).toMatchObject({
      outcome: { abbreviated: false },
    })
    // Ikke kjerneenzym: forkortelsen er god nok.
    expect(gradeName(verdict, { ...ctx, coreEnzyme: false })).toMatchObject({
      outcome: { abbreviated: false, score: 1 },
    })
  })

  test('isoenzymnavn godtas: «Riktig isoenzym», men regnes ikke som hele navnet', () => {
    const isozyme = enzymeTarget.isozymes.find(
      (name) =>
        !others.some((other) => other.key !== enzymeTarget.key && other.name.nb === name.nb),
    )!
    const verdict = checkName(isozyme.nb, enzymeTarget, others)
    expect(verdict).toEqual({ kind: 'isozyme', isozyme })
    expect(gradeName(verdict, ctx)).toMatchObject({
      done: true,
      outcome: { kind: 'isozyme', score: 1, fullName: false },
    })
    expect(PRACTICE_UI.isozyme).toContain('Riktig isoenzym. Enzymet heter')
  })

  test('nesten (én eller to bokstaver feil) viser skrivemåten og teller som feil', () => {
    const name = plain.name.nb
    const typo = `${name.slice(0, -1)}x`
    expect(editDistance(typo.toLowerCase(), name.toLowerCase())).toBe(1)
    const verdict = checkName(typo, plain, others)
    expect(verdict).toEqual({ kind: 'near' })
    expect(gradeName(verdict, ctx)).toEqual({
      done: true,
      outcome: { kind: 'near', score: 0, abbreviated: false, fullName: false },
    })
    // Tre bokstaver feil er ikke «nesten».
    expect(checkName(`${name.slice(0, -3)}xyz`, plain, others).kind).toBe('wrong')
    expect(editDistance('kitten', 'sitting')).toBe(3)
  })

  test('forveksling innen temaet: «Det er trinn 7, …», og ett forsøk til', () => {
    const verdict = checkName(plain.name.nb, enzymeTarget, others)
    expect(verdict).toEqual({ kind: 'confusion', other: plain })
    expect(gradeName(verdict, ctx)).toEqual({ done: false, confusion: plain })
    expect(PRACTICE_UI.confusionStep(7, 'X')).toBe('Det er trinn 7, X.')
    // Målets egen kopi i runde A (`map:find:…`) er ikke en forveksling.
    const twin = [...targets.values()].find(
      (t) => t.key === enzymeTarget.key.replace('map:name:', 'map:find:'),
    )
    if (twin)
      expect(checkName(enzymeTarget.name.nb, enzymeTarget, [...others, twin]).kind).toBe('correct')
  })

  test('feil: ett forsøk til med første bokstav som hint; riktig med hint teller som feil', () => {
    const first = gradeName(checkName('qqqqqqqq', plain, others), ctx)
    expect(first).toEqual({ done: false, confusion: null })
    expect(hintLetter(plain.name)).toBe([...plain.name.nb][0])
    const hinted = gradeName(checkName(plain.name.nb, plain, others), { ...ctx, tries: 1 })
    expect(hinted).toEqual({
      done: true,
      outcome: { kind: 'hinted', score: 0, abbreviated: false, fullName: false },
    })
    const twice = gradeName(checkName('qqqqqqqq', plain, others), { ...ctx, tries: 1 })
    expect(twice).toEqual({
      done: true,
      outcome: { kind: 'wrong', score: 0, abbreviated: false, fullName: false },
    })
  })

  test('«Vet ikke» teller som feil, og et tomt svar gjør ingenting', () => {
    expect(dontKnow()).toEqual({ kind: 'dontknow', score: 0, abbreviated: false, fullName: false })
    expect(gradeName(checkName('   ', plain, others), ctx)).toEqual({ done: false, empty: true })
  })

  test('runde A: to bom er feil, treff etter ett bom teller som feil', () => {
    expect(gradeClick(true, 0)).toMatchObject({ done: true, outcome: { score: 1 } })
    expect(gradeClick(false, 0)).toEqual({ done: false, confusion: null })
    expect(gradeClick(true, 1)).toMatchObject({ done: true, outcome: { kind: 'hinted', score: 0 } })
    expect(gradeClick(false, 1)).toMatchObject({ done: true, outcome: { kind: 'wrong', score: 0 } })
  })

  test('tilbakemeldingen viser alltid hele navnet med forkortelsen', () => {
    expect(displayName({ nb: 'a-b', en: 'x', abbr: 'AB', aliases: [] })).toBe('a-b (AB)')
    expect(displayName({ nb: 'laktat', en: 'lactate', aliases: [] })).toBe('laktat')
    expect(percentText(0.315)).toBe('32 %')
  })
})

/* ---------- hva som lagres ---------- */

describe('runde A og B lagres ikke som resultat, runde C gjør det (SPEC 2.3, 5.4)', () => {
  const key = 'map:name:enzyme:pfk1-enzyme'

  test('A og B: bare dagstelleren, én gang per oppgave og dag', () => {
    const session = new ProgressSession(memoryStorage())
    session.practice([key], now)
    session.practice(['map:find:enzyme:pfk1-enzyme'], now)
    session.practice([key], now)
    expect(session.progress.results).toEqual({})
    expect(session.progress.cards).toEqual({})
    expect(session.progress.days['2026-11-20'].done).toBe(2)
    // Ren funksjon: uten minnet teller samme nøkkel igjen.
    expect(recordPractice(emptyProgress(), [key], now).days['2026-11-20'].done).toBe(1)
  })

  test('C: `map:name:…` får resultat, forfall og (hele navnet) `full`', () => {
    const session = new ProgressSession(memoryStorage())
    session.answer({ [key]: 1 }, now, { [key]: { fullName: true } })
    expect(session.progress.results[key].history).toEqual([{ d: '2026-11-20', s: 1 }])
    expect(session.progress.results[key].full).toBe('2026-11-20')
    expect(session.progress.cards[key]).toBeDefined()
    // Gjentakelsen samme dag endrer ikke dagsforsøket.
    session.answer({ [key]: 0 }, new Date(2026, 10, 20, 13))
    expect(session.progress.results[key].history).toEqual([{ d: '2026-11-20', s: 1 }])
  })

  test('høyeste runde lagres per tema, og et bestått trinn får dagen', () => {
    const session = new ProgressSession(memoryStorage())
    session.reachRound('area-glycolysis', 2, 'B', now)
    session.reachRound('area-glycolysis', 2, 'A', now)
    expect(session.progress.stairs['area-glycolysis'].round).toEqual({ '2': 'B' })
    expect(offeredRound(session.progress, 'area-glycolysis')).toBe('B')
    expect(offeredRound(session.progress, 'area-pdh-tca')).toBe('A')
    session.passStep('area-glycolysis', 2, now)
    expect(session.progress.stairs['area-glycolysis'].passed).toEqual({ '2': '2026-11-20' })
  })

  test('feil navn i runde C henter frem navnekortet, bare når det er møtt før (SPEC 2.7)', () => {
    const task = (step2.rounds.C ?? []).find((t) => t.key.includes(':enzyme:'))!
    const keys = pullKeysFor(task)
    expect(keys).toEqual([`card:enzyme-of:${task.reactionId}`])
    expect(stairs.tasks.has(keys[0])).toBe(true)
    // Ikke møtt: ingenting hentes frem.
    expect(pullForward(emptyProgress(), keys, now).pulled).toEqual([])
    const met: Progress = {
      ...emptyProgress(),
      cards: {
        [keys[0]]: {
          due: '2026-12-24T10:00:00.000Z',
          stability: 10,
          difficulty: 5,
          scheduledDays: 34,
          reps: 2,
          lapses: 0,
          learningSteps: 0,
          phase: 'review',
        },
      },
    }
    const outcome = pullForward(met, keys, now)
    expect(outcome.pulled).toEqual(keys)
    expect(new Date(outcome.progress.cards[keys[0]].due).getTime()).toBe(now.getTime())
    // Et stoff har ingen navnekort å hente frem.
    const metabolite = (step2.rounds.C ?? []).find((t) => t.key.includes(':metabolite:'))!
    expect(pullKeysFor(metabolite)).toEqual([])
  })

  test('en runde bygges fra trappen med trinnverdien før', () => {
    const progress = emptyProgress()
    const c = buildRound(stairs, progress, 'area-glycolysis', 'C', now, 5)!
    expect(c.round).toBe('C')
    expect(c.items).toHaveLength(SESSION_TASKS)
    expect(c.valueBefore).toBe(0)
    expect(stepValue(glycolysis, 2, progress, now)).toBe(0)
    expect(buildRound(stairs, progress, 'area-ukjent', 'C', now, 5)).toBeNull()
    const b = buildRound(stairs, progress, 'area-glycolysis', 'B', now, 5)!
    expect(b.chunks.flatMap((chunk) => chunk.keys)).toHaveLength(step2.rounds.B?.length ?? 0)
  })
})

/* ---------- innholdet i tilbakemeldingen ---------- */

describe('tilbakemeldingen henter alt fra innholdet', () => {
  const enzymeTask = (step2.rounds.C ?? []).find((t) => t.key.includes(':enzyme:')) as StairTask

  test('kilde med sted, målet på kartet og temaets veier', () => {
    const line = sourceLine(graph, enzymeTask)
    expect(line).not.toBeNull()
    expect(line).not.toMatch(/undefined/)
    expect(refOf(enzymeTask)).toEqual({ kind: 'reaction', id: enzymeTask.reactionId })
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    expect(theme.length).toBeGreaterThan(0)
    expect(theme.every((id) => graph.pathways.has(id))).toBe(true)
  })

  test('et stoff som står flere steder, flys til stasjonen i temaet', () => {
    const map = computeLayout(graph, {})
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    const counts = new Map<string, number>()
    for (const node of map.nodes.values())
      counts.set(node.metabolite, (counts.get(node.metabolite) ?? 0) + 1)
    const multi = (step2.rounds.C ?? []).find(
      (t) => t.key.includes(':metabolite:') && (counts.get(t.targetId!) ?? 0) > 1,
    )
    if (!multi) return
    const key = stationIn(map, multi.targetId!, theme)
    expect(theme).toContain(map.nodes.get(key!)!.owner)
  })

  test('linjen om eksamensspørsmål: gjengangere først, og aldri emnet', () => {
    const linked = catalog.questions.find((q) => q.links.reactions.length > 0)!
    const found = examQuestionFor(catalog, linked.links.reactions[0], null)!
    expect(found).toBeDefined()
    expect(Object.keys(found).sort()).toEqual(['askedRepeatedly', 'points'])
    expect(PRACTICE_UI.examLine(true, 4)).toBe(
      'Brukes i et eksamensspørsmål (gjenganger, 4 vekttall).',
    )
    expect(PRACTICE_UI.examLine(false, 2.5)).toBe('Brukes i et eksamensspørsmål (2,5 vekttall).')
    expect(examQuestionFor(catalog, undefined, null)).toBeNull()
  })

  test('oppsummeringen sier riktige på første forsøk og trinnverdien før og etter', () => {
    expect(PRACTICE_UI.summaryCounting(9, 12, 2, 0.31, 0.52)).toBe(
      '9 av 12 riktige på første forsøk. Trinn 2: 31 % → 52 %.',
    )
    expect(PRACTICE_UI.summaryRound('B', 19, 23)).toBe(
      'Runde B ferdig: 19 av 23. Runde C er den som teller.',
    )
  })
})

/* ---------- merkene i statuslinjen ---------- */

describe('merkene med handling (SPEC 2.0)', () => {
  const noop = () => {}

  test('«Øv: Glykolysen · trinn 2 ×» mens økten går, «Fortsett øvingen →» på pause', () => {
    const running = practiceChip({
      session: { area: 'Glykolysen', step: 2 },
      paused: false,
      onend: noop,
      onresume: noop,
    })!
    expect(running.label).toBe('Øv: Glykolysen · trinn 2')
    expect(running.go).toBeUndefined()
    expect(running.ariaLabel).toBe('Avslutt økten: Glykolysen · trinn 2')
    const paused = practiceChip({
      session: { area: 'Glykolysen', step: 2 },
      paused: true,
      onend: noop,
      onresume: noop,
    })!
    expect(paused.label).toBe('Fortsett øvingen →')
    expect(paused.go).toBe(true)
    expect(practiceChip({ session: null, paused: false, onend: noop, onresume: noop })).toBeNull()
  })

  test('«Fortsett reisen · steg n →» og «Fortsett øvingen →» er samme merketype', () => {
    let resumed = 0
    const journey = journeyChip(11, () => (resumed += 1))
    expect(journey).toEqual({
      ...goChip(
        'journey',
        RAIL_UI.followChip(11),
        RAIL_UI.followChipTitle,
        'journey',
        journey.onremove,
      ),
    })
    journey.onremove()
    expect(resumed).toBe(1)
    expect(journey.label).toBe('Fortsett reisen · steg 11 →')
    const paused = practiceChip({
      session: { area: 'A', step: 2 },
      paused: true,
      onend: noop,
      onresume: noop,
    })!
    expect(Object.keys(paused).sort()).toEqual(Object.keys(journey).sort())
  })

  test('«Fortsett reisen» har en egen × som bare fjerner merket', () => {
    let resumed = 0
    let dismissed = 0
    const chip = journeyChip(
      11,
      () => (resumed += 1),
      undefined,
      () => (dismissed += 1),
    )
    // Selve merket er det samme «gå»-merket: et klikk fortsetter reisen.
    expect(chip.go).toBe(true)
    expect(chip.label).toBe('Fortsett reisen · steg 11 →')
    expect(chip.dismiss).toMatchObject({
      label: RAIL_UI.followChipDismiss,
      title: RAIL_UI.followChipDismiss,
    })
    chip.dismiss!.onclick()
    expect(dismissed).toBe(1)
    expect(resumed).toBe(0)
    chip.onremove()
    expect(resumed).toBe(1)
    expect(dismissed).toBe(1)
  })

  test('StatusLine tegner × ved merket som egen knapp, med tekst til skjermlesere', async () => {
    const StatusLine = (await import('../src/map/rail/StatusLine.svelte')).default
    const body = render(StatusLine, {
      props: { lod: 'mid', chips: [journeyChip(4, noop, undefined, noop)] },
    }).body
    const close = body.match(/<button[^>]*data-chip-dismiss="journey"[^>]*>/)?.[0] ?? ''
    expect(close).toContain(`aria-label="${RAIL_UI.followChipDismiss}"`)
    expect(close).toContain(`title="${RAIL_UI.followChipDismiss}"`)
    // Merket selv er fortsatt én knapp uten × inni.
    const go = body.match(/<button[^>]*data-chip="journey"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? ''
    expect(go).toContain('Fortsett reisen · steg 4 →')
    expect(go).not.toContain('×')
    // Minst 44 × 44 px på berøringsskjerm.
    const css = read('src/map/rail/StatusLine.svelte')
    expect(css).toMatch(
      /@media \(pointer: coarse\) \{\s*\.chip\.close \{\s*min-width: 44px;\s*min-height: 44px/,
    )
  })

  test('«utkast» er ett merke uten knapp', () => {
    expect(draftChip()).toMatchObject({ id: 'draft', label: 'utkast', info: true })
    const status = read('src/map/rail/StatusLine.svelte')
    expect(status).toContain('{#if chip.info}')
  })

  test('MapView: merket «Fortsett reisen» setter en økt som går, på pause først (Ø2-funn a)', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toMatch(
      /function resumeJourney\(\): void \{\s*if \(practice\.active\) pausePractice\(\)\s*journey\.resume\(\)/,
    )
    expect(view).toContain('journeyChip(resumeAt, resumeJourney, title, dismissJourneyChip)')
    // Starter en reise (eller står den i adressen), settes økten på pause.
    expect(view).toMatch(
      /if \(!journey\.active\) return\s*untrack\(\(\) => \{\s*if \(practice\.active\) practice\.pause\(\)/,
    )
    // En økt som starter, setter reisen på pause.
    expect(view).toMatch(/function startPractice[^]*?if \(journey\.active\) journey\.leave\(\)/)
  })
})

/* ---------- adressene ---------- */

describe('adressene (SPEC 3.5)', () => {
  test('temaøkt, dagens repetisjon, knutepunkter og sett', () => {
    expect(parsePracticeLink('#/kart?ov=area-glycolysis&trinn=2')).toEqual({
      kind: 'area',
      areaId: 'area-glycolysis',
      step: 2,
    })
    expect(parsePracticeLink('#/kart?ov=area-glycolysis')).toEqual({
      kind: 'area',
      areaId: 'area-glycolysis',
      step: null,
    })
    expect(parsePracticeLink('#/kart?ov=area-glycolysis&trinn=9')).toMatchObject({ step: null })
    expect(parsePracticeLink('#/kart?ov=idag')).toEqual({ kind: 'today' })
    expect(parsePracticeLink('#/kart?ov=knutepunkter')).toEqual({ kind: 'hubs' })
    expect(parsePracticeLink('#/kart?ov=sett:gjengangere')).toEqual({
      kind: 'set',
      setId: 'gjengangere',
    })
    expect(parsePracticeLink('#/kart?ov=sett:')).toBeNull()
    expect(parsePracticeLink('#/kart?ov=<script>')).toBeNull()
    expect(parsePracticeLink('#/kart')).toBeNull()
    expect(parsePracticeLink('#/kart?moduluke=13')).toBeNull()
  })

  test('lenken lages og tas ut igjen uten å røre resten av adressen', () => {
    expect(formatPracticeLink('area-glycolysis', 2)).toBe('#/kart?ov=area-glycolysis&trinn=2')
    expect(formatPracticeLink('area-glycolysis')).toBe('#/kart?ov=area-glycolysis')
    expect(withoutPracticeLink('#/kart?ov=area-glycolysis&trinn=2')).toBe('#/kart')
    expect(withoutPracticeLink('#/kart?moduluke=13&ov=idag&fokus=glycolysis')).toBe(
      '#/kart?moduluke=13&fokus=glycolysis',
    )
    expect(withoutPracticeLink('#/kart?reise=glucose')).toBe('#/kart?reise=glucose')
  })

  test('Øv-siden lenker inn til trappen i kartet i stedet for den gamle kartquizen (Ø7)', () => {
    const page = read('src/views/QuizView.svelte')
    expect(page).toContain('formatPracticeLink(row.areaId, row.next)')
    expect(page).not.toContain('mapQuiz')
  })
})

/* ---------- skinnen og hurtigtastene ---------- */

describe('verktøyet «Øv» og hurtigtastene under en maske', () => {
  const view = read('src/views/MapView.svelte')

  test('Ø og O åpner panelet, og «Øv» er ikke sperret av en maske eller en reise', () => {
    expect(view).toMatch(
      /case 'ø':\s*case 'Ø':\s*case 'o':\s*case 'O':\s*if \(blocked\.practice\) return\s*void toggleTool\('practice'\)/,
    )
    const masked = maskBlocked(blockedTools({ quiz: true, journey: true }), true)
    expect(masked.practice).toBeUndefined()
    expect(RAIL_UI.tools.practice.title).toMatch(/\(Ø eller O\)$/)
  })

  test('alle hurtigtaster til verktøy som kan sperres, sjekker sperringen (Ø2-funn d)', () => {
    const masked = maskBlocked(blockedTools({ quiz: true, journey: false }), true)
    const keyed: Record<string, string> = { m: 'week', f: 'follow', v: 'focus', l: 'layers' }
    for (const [key, tool] of Object.entries(keyed)) {
      const block = view.match(
        new RegExp(`case '${key}':\\s*case '${key.toUpperCase()}':([^]*?)break`),
      )
      expect(block, key).not.toBeNull()
      if (tool in masked) expect(block![1]).toContain(`blocked.${tool}`)
    }
    // «Skjul navn» har ingen hurtigtast å sperre.
    expect(masked.hide).toBe(RAIL_UI.hideInMask)
  })

  test('Esc under en økt lukker «Les mer», så økten (med «Fortsett»), før noe annet', () => {
    expect(view).toMatch(/if \(practice\.active\) \{\s*escapePractice\(\)/)
    expect(view).toMatch(
      /function escapePractice\(\): void \{\s*if \(app\.maskPanel && app\.selected\) app\.setMaskPanel\(false\)\s*else pausePractice\(\)/,
    )
    expect(view).toContain('onescape={escapePractice}')
  })
})

/* ---------- Ø2-funnene b og c ---------- */

describe('funnene fra Ø2', () => {
  test('b: strømningsetikettene gjennom membranproteiner blankes under masken', () => {
    const edge = read('src/map/MapEdge.svelte')
    expect(edge).toContain(
      "((f.station || app.mask !== null) && app.isHidden('metabolites', f.flow.metabolite))",
    )
    expect(edge).toContain('app.mentionsHidden(f.label)')
  })

  test('c: veinavnet lover ikke fokus når fokus er av', () => {
    const name = { pathway: 'glycolysis', text: 'glykolysen', x: 0, y: 0, spin: null } as never
    const on = render(MapPathwayName, { props: { name, selected: false, halo: '#fff' } }).body
    const off = render(MapPathwayName, {
      props: { name, selected: false, halo: '#fff', focusable: false },
    }).body
    expect(on).toContain(FOCUS_UI.nameLabel('glykolysen'))
    expect(off).toContain(`aria-label="${FOCUS_UI.namePlain('glykolysen')}"`)
    expect(off).not.toContain('Klikk for fokus')
    expect(read('src/map/MapCanvas.svelte')).toContain('focusable={focusEnabled}')
  })
})

/* ---------- funnene fra kontrollen av Ø3 ---------- */

describe('funnene fra Ø3', () => {
  const known = allNameTargets(graph)
  const byName = (nb: string, target: 'enzyme' | 'metabolite'): NameTarget => {
    const found = known.find((t) => t.target === target && t.name.nb === nb)
    expect(found, nb).toBeDefined()
    return found!
  }
  const ctx = { tries: 0 as const, coreEnzyme: true, fullBefore: false }

  test('adressen røper ikke enzymnavnet under en maske (#/r/<id> blir #/kart)', () => {
    const theme = glycolysis.area.pathways
    const reaction = (step2.rounds.C ?? []).find((t) => t.reactionId)!.reactionId!
    try {
      app.flyTo({ kind: 'reaction', id: reaction })
      expect(app.route).toEqual({ view: 'map', reaction })
      // Masken kommer: ruten går til #/kart med en gang.
      app.setMask(recipeMask(graph, 'stage-2c', theme))
      expect(app.route).toEqual({ view: 'map', reaction: null })
      app.flyTo({ kind: 'reaction', id: reaction })
      expect(app.route).toEqual({ view: 'map', reaction: null })
      expect(app.selected).toEqual({ kind: 'reaction', id: reaction })
      expect(app.focusRequest?.ref).toEqual({ kind: 'reaction', id: reaction })
      app.select({ kind: 'reaction', id: reaction })
      expect(app.route).toEqual({ view: 'map', reaction: null })
    } finally {
      app.setMask(null)
      app.select(null)
    }
  })

  test('aliaser som ser ut som forkortelser, regnes ikke som hele navnet', () => {
    expect(looksAbbreviated('PFK')).toBe(true)
    expect(looksAbbreviated('CPT-1')).toBe(true)
    expect(looksAbbreviated('CAT I')).toBe(true)
    expect(looksAbbreviated('α-KGDH')).toBe(true)
    expect(looksAbbreviated('HMG-CoA')).toBe(true)
    expect(looksAbbreviated('fosfofruktokinase')).toBe(false)
    expect(looksAbbreviated('alpha-ketoglutarate dehydrogenase')).toBe(false)

    const pfk = byName('fosfofruktokinase-1', 'enzyme')
    const ldh = byName('laktatdehydrogenase', 'enzyme')
    for (const [target, answer] of [
      [pfk, 'PFK'],
      [pfk, 'PFK-1'],
      [ldh, 'LD'],
      [ldh, 'LDH'],
    ] as const) {
      const verdict = checkName(answer, target, [], known)
      expect(verdict, answer).toEqual({ kind: 'correct', abbreviated: true })
      expect(gradeName(verdict, ctx)).toMatchObject({
        outcome: { kind: 'abbreviated', abbreviated: true, fullName: false },
      })
    }
    // Hele navnet (også et alias som er et helt ord) er hele navnet.
    expect(checkName('fosfofruktokinase', pfk, [], known)).toEqual({
      kind: 'correct',
      abbreviated: false,
    })
    // Over hele innholdet: ingen forkortelse i `aliases` gir `fullName`.
    for (const enzyme of graph.enzymes.values()) {
      const target = byName(enzyme.name.nb, 'enzyme')
      for (const alias of enzyme.name.aliases.filter(looksAbbreviated)) {
        if (fullNames(enzyme.name).some((f) => normalizeName(f) === normalizeName(alias))) continue
        expect(checkName(alias, target, [], known), `${enzyme.id}: ${alias}`).toEqual({
          kind: 'correct',
          abbreviated: true,
        })
      }
    }
  })

  test('greske bokstaver kan skrives ut: alfa, alpha, beta …', () => {
    expect(normalizeName('α-ketoglutarat')).toBe(normalizeName('alfa-ketoglutarat'))
    expect(normalizeName('alpha-ketoglutarate')).toBe(normalizeName('alfa-ketoglutarate'))
    expect(normalizeName('β-oksidasjon')).toBe(normalizeName('beta-oksidasjon'))
    const kgdh = byName('α-ketoglutaratdehydrogenasekomplekset', 'enzyme')
    expect(matchesName('alfa-ketoglutaratdehydrogenasekomplekset', kgdh.name)).toBe(true)
    expect(checkName('alfa-KGDH', kgdh, [], known)).toEqual({ kind: 'correct', abbreviated: true })
    // Hintet gir bokstaven slik den skrives på et vanlig tastatur.
    expect(hintLetter(kgdh.name)).toBe('alfa')
    expect(hintLetter({ nb: 'laktat', en: 'lactate', aliases: [] })).toBe('l')
  })

  test('navnet på et annet stoff eller enzym er ikke «nesten», og sifrene må stemme', () => {
    const g6p = byName('glukose-6-fosfat', 'metabolite')
    const g1p = byName('glukose-1-fosfat', 'metabolite')
    expect(isNear('glukose-1-fosfat', g6p.name)).toBe(false)
    expect(checkName('glukose-1-fosfat', g6p, [], known)).toEqual({
      kind: 'confusion',
      other: { ...g1p, step: undefined },
    })
    // Uten innholdet å sammenligne med: vanlig feil (nytt forsøk), ikke «nesten».
    expect(checkName('glukose-1-fosfat', g6p, [], []).kind).toBe('wrong')
    const pfk = byName('fosfofruktokinase-1', 'enzyme')
    expect(checkName('fosfofruktokinase-2', pfk, [], known).kind).not.toBe('near')
    // En ekte skrivefeil er fortsatt «nesten».
    expect(checkName('glukose-6-fosfta', g6p, [], known).kind).toBe('near')
    expect(PRACTICE_UI.near).toContain('teller som feil')
    expect(PRACTICE_UI.nearFree).not.toContain('teller')
  })

  test('runde A: et klikk fra før linjen ble montert, rettes ikke på nytt', () => {
    const task = read('src/quiz/ui/RecallTask.svelte')
    expect(task).toContain('let lastClick = untrack(() => app.maskClick?.seq ?? 0)')
    expect(task).not.toMatch(/let lastClick = 0\b/)
  })

  test('«Fortsett øvingen» fjerner en maske fra adressen, som en ny runde gjør', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toMatch(/function resumePractice\(\): void \{\s*if \(maskFromLink\) clearMask\(\)/)
  })

  test('pause: masken står, kladden tas vare på, og en oppgave kartet viste svaret på, flyttes', () => {
    const view = read('src/views/MapView.svelte')
    // Masken følger økten (også på pause), ikke `practice.active`.
    expect(view).toContain(
      'const session = practice.session && !journey.active && !maskFromLink ? practice.session : null',
    )
    expect(view).toContain('out.push(pausedMaskChip(endPractice))')
    const chip = pausedMaskChip(() => {})
    expect(chip.label).toBe(PRACTICE_UI.pausedMaskChip)
    expect(chip.go).toBeUndefined()

    const session = startSession({
      areaId: 'area-glycolysis',
      step: 2,
      round: 'C',
      chunks: [{ keys: ['a', 'b', 'c'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    const moved = postpone(retry(session))
    expect(moved.items.map((item) => item.key)).toEqual(['b', 'c', 'a'])
    expect(moved.phase).toEqual({ kind: 'ask', tries: 0, confusion: null })
    expect(moved.at).toBe(0)
    // Etter svar flyttes ingenting.
    const answered = answer(session, correct, 'x')
    expect(postpone(answered)).toBe(answered)

    practice.start(session)
    practice.keepDraft('1:C:0:0', 'abc')
    expect(practice.takeDraft('1:C:0:1')).toBe('')
    practice.keepDraft('1:C:0:0', 'abc')
    expect(practice.takeDraft('1:C:0:0')).toBe('abc')
    expect(practice.takeDraft('1:C:0:0')).toBe('')
    practice.end()
  })

  test('§7: oppgavelinjen løftes over skjermtastaturet (visualViewport)', () => {
    const bar = read('src/quiz/ui/TaskBar.svelte')
    expect(bar).toContain("viewport.addEventListener('resize', measure)")
    expect(bar).toContain("viewport.removeEventListener('resize', measure)")
    expect(bar).toContain('inset = height > 0 ? height + lift : 0')
  })

  test('berøringsmål på 44 px for rundeknappene på telefon', () => {
    expect(read('src/map/rail/PracticePanel.svelte')).toMatch(
      /\.rounds button \{\s*min-height: 44px;/,
    )
    // I oppgavelinjen på telefon står rundevalget ikke (foten og panelet har det).
    expect(read('src/quiz/ui/RecallTask.svelte')).toMatch(
      /@media \(max-width: 720px\) \{\s*\.rounds \{\s*display: none;/,
    )
  })

  test('adresser: et ugyldig trinn sies fra om, og en ugyldig `ov` tas ut av adressen', () => {
    expect(parsePracticeLink('#/kart?ov=area-glycolysis&trinn=9')).toEqual({
      kind: 'area',
      areaId: 'area-glycolysis',
      step: null,
      stepInvalid: true,
    })
    expect(parsePracticeLink('#/kart?ov=area-glycolysis&trinn=2')).not.toHaveProperty('stepInvalid')
    expect(parsePracticeLink('#/kart?ov=Area_X')).toBeNull()
    expect(hasPracticeParams('#/kart?ov=Area_X')).toBe(true)
    expect(hasPracticeParams('#/kart?moduluke=13')).toBe(false)
    expect(withoutPracticeLink('#/kart?ov=Area_X')).toBe('#/kart')
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('if (!hasPracticeParams(window.location.hash)) return')
    expect(view).toContain('PRACTICE_UI.notBuilt.badStep')
  })

  test('første oppgave flyr til stasjonen i temaet, også før masken er satt', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('stationOf={(id) => stationIn(map, id, practiceTheme)}')
    const map = computeLayout(graph, {})
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    const glucose = byName('glukose', 'metabolite')
    const key = stationIn(map, glucose.id, theme)
    expect(theme).toContain(map.nodes.get(key!)!.owner)
    // Målet er tydelig markert under masken.
    expect(read('src/map/map.css')).toContain(
      '.mk-mask-on .mk-station.mk-selected .mk-station-halo',
    )
  })

  test('hint og «teller som feil» bare der runden teller; runde A har ingen hint', () => {
    expect(PRACTICE_UI.hint('f')).toContain('Teller som feil')
    expect(PRACTICE_UI.hint('f', false)).toBe('Hint: første bokstav er «f».')
    expect(PRACTICE_UI.hintedFind).toBe('✓ Riktig på andre forsøk:')
    expect(PRACTICE_UI.hintedFree).not.toContain('teller')
    const task = read('src/quiz/ui/RecallTask.svelte')
    expect(task).toContain('PRACTICE_UI.hint(hintLetter(target.name), counting)')
  })

  test('oppsummeringen nevner kjerneenzymene som mangler hele navnet', () => {
    expect(PRACTICE_UI.summaryFullNames(1, ['heksokinase (HK)'])).toBe(
      'Ett kjerneenzym mangler fortsatt hele navnet. Skriv det helt ut én gang: heksokinase (HK).',
    )
    expect(PRACTICE_UI.summaryFullNames(2)).toBe(
      '2 kjerneenzymer mangler fortsatt hele navnet. Skriv dem helt ut én gang.',
    )
  })

  test('transportører spørres som transportører, og «Anbefalt neste» er en lenke (Ø4: til trinn 1 i kartet)', () => {
    const transporter = known.find((t) => t.enzymeKind === 'transporter')
    expect(transporter).toBeDefined()
    const task = read('src/quiz/ui/RecallTask.svelte')
    expect(task).toContain("target?.enzymeKind === 'transporter'")
    expect(PRACTICE_UI.namePromptTransporter).toContain('transportøren')
    // Ø4: trinn 1 er i kartet, så lenken starter trinn 1 der i stedet for å gå til Øv-siden.
    expect(task).toMatch(
      /PRACTICE_UI\.recommended\}[\s\S]{0,300}onclick=\{\(\) => onstepone\?\.\(session\.areaId\)\}/,
    )
    expect(task).not.toContain('stepOneHref')
  })

  test('«Kart» står som valgt mens øvingen går på kartet', () => {
    const shell = read('src/App.svelte')
    expect(shell).toContain("aria-current={app.route.view === 'map' ? 'page' : undefined}")
    expect(shell).toContain("aria-current={app.route.view === 'quiz' ? 'page' : undefined}")
  })
})
