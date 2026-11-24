// Koblingen mellom reisen og øvingen, etappe Ø10 (SPEC.md §2.0, §2.1, §3.3, §5.4):
// «Kunne det / Kunne det ikke» under reisens egen nøkkel, uten repetisjon og uten å telle i
// trappen; linjen «Øv <tema>: trinn N →» når en etappe er ferdig; og at reisen ikke kan
// startes under et eksamenssett eller dagens repetisjon.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { routeOf } from '../src/derive/journey'
import { asksFirst } from '../src/derive/journeyPlay'
import { loadJourneys } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import {
  inSentence,
  journeyAnswers,
  journeyLock,
  journeyStepKey,
  stageAreaAt,
  stageEndArea,
} from '../src/quiz/journeyLink'
import { mapMastery } from '../src/quiz/mapMastery'
import { themePathways } from '../src/quiz/practiceContext'
import { journeyStageFor, reviewContext, stairOfArea } from '../src/quiz/practiceStart'
import { PRACTICE_UI } from '../src/quiz/practiceText'
import {
  emptyProgress,
  parseProgress,
  type Progress,
  recordJourney,
  serializeProgress,
  stairProgressOf,
} from '../src/quiz/progress'
import { JOURNEY_KEY } from '../src/quiz/progressSchema'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import type { SrsState } from '../src/quiz/scheduler'
import { buildStairs, continueStep, stairStatus } from '../src/quiz/stair'
import { dueReviewTasks, planReview } from '../src/quiz/todayReview'

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const context = reviewContext(graph, catalog, null)
const journeys = loadJourneys(graph).journeys
const glucose = journeys.find((def) => def.id === 'glucose')!
const NOW = new Date(2026, 10, 21, 12)
const areaOf = (pathway: string): string | null => catalog.index.ofPathway.get(pathway)?.id ?? null

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** En tilstand som forfalt for en dag siden. */
function dueState(): SrsState {
  return {
    due: new Date(NOW.getTime() - 86_400_000).toISOString(),
    stability: 4,
    difficulty: 5,
    scheduledDays: 4,
    reps: 2,
    lapses: 0,
    learningSteps: 0,
    phase: 'review',
  }
}

/** Fremdrift med noe i alle delene: forfalte kort, resultater, trinn og en dag. */
function busyProgress(): Progress {
  const tasks = [...stairs.tasks.values()].filter((task) => task.counts).slice(0, 6)
  const base = emptyProgress()
  return {
    ...base,
    cards: Object.fromEntries(tasks.map((task) => [task.key, dueState()])),
    results: Object.fromEntries(
      tasks.map((task) => [task.key, { n: 2, history: [{ d: '2026-11-17', s: 1 }] }]),
    ),
    stairs: { 'area-glycolysis': { passed: { '1': '2026-11-17' } } },
    days: { '2026-11-21': { done: 3, newCards: 1, goal: 20, min: 4 } },
  }
}

describe('reisens nøkkel (SPEC 5.4)', () => {
  test('journey:<reise>:<steg>, også for et steg i en vei vist steg for steg', () => {
    expect(journeyStepKey('glucose', 'glut')).toBe('journey:glucose:glut')
    expect(JOURNEY_KEY.test(journeyStepKey('glucose', 'glut'))).toBe(true)
    // Skyttelen steg for steg: «<veitrinn>/<reaksjon>» (src/derive/journey.ts).
    expect(JOURNEY_KEY.test('journey:glucose:shuttle-run/malate-dehydrogenase')).toBe(true)
    expect(JOURNEY_KEY.test('journey:glucose:a/b/c')).toBe(false)
    expect(JOURNEY_KEY.test('journey:glucose:/b')).toBe(false)
    expect(JOURNEY_KEY.test('journey:uten-steg')).toBe(false)
  })

  test('hvert spørsmålssteg i reisen gir en nøkkel lagringen godtar', () => {
    const route = routeOf(graph, glucose, {}, new Set(['shuttle-steps']))
    const asked = route.filter((entry) => asksFirst(entry))
    expect(asked.length).toBeGreaterThan(10)
    expect(asked.some((entry) => entry.id.includes('/'))).toBe(true)
    for (const entry of asked) {
      expect(JOURNEY_KEY.test(journeyStepKey(glucose.id, entry.id)), entry.id).toBe(true)
    }
  })

  test('svarene tåler lagring og innlesing uendret', () => {
    let progress = emptyProgress()
    progress = recordJourney(progress, 'journey:glucose:glut', true, NOW)
    progress = recordJourney(progress, 'journey:glucose:shuttle-run/x', false, NOW)
    const back = parseProgress(serializeProgress(progress))
    expect(back.progress.journey).toEqual(progress.journey)
  })

  test('journeyAnswers gir bare stegene i ruten', () => {
    const saved = {
      'journey:glucose:a': { d: '2026-11-21', ok: true },
      'journey:glucose:b': { d: '2026-11-20', ok: false },
      'journey:other:a': { d: '2026-11-21', ok: false },
    }
    const answers = journeyAnswers(saved, 'glucose', ['a', 'c'])
    expect([...answers]).toEqual([['a', { d: '2026-11-21', ok: true }]])
  })
})

describe('«Kunne det» teller ikke i trappen og gir ingen repetisjon (SPEC 3.3)', () => {
  test('bare `journey` endres: trinn, forfall, dagens repetisjon og mestring står', () => {
    const before = busyProgress()
    const after = recordJourney(
      recordJourney(before, 'journey:glucose:glut', false, NOW),
      'journey:glucose:hexokinase',
      true,
      NOW,
    )
    expect({ ...after, journey: {} }).toEqual({ ...before, journey: {} })
    expect(Object.keys(after.journey)).toHaveLength(2)
    for (const stair of stairs.areas) {
      const id = stair.area.id
      expect(stairStatus(stair, stairProgressOf(after, id), NOW)).toEqual(
        stairStatus(stair, stairProgressOf(before, id), NOW),
      )
    }
    expect(dueReviewTasks(stairs, after, NOW, context)).toEqual(
      dueReviewTasks(stairs, before, NOW, context),
    )
    expect(planReview(stairs, after, NOW, { ...context, minutes: 15 })).toEqual(
      planReview(stairs, before, NOW, { ...context, minutes: 15 }),
    )
    expect(mapMastery(stairs, after, NOW)).toEqual(mapMastery(stairs, before, NOW))
  })

  test('lagringen skriver svaret og lar dagens antall stå', () => {
    const storage = memoryStorage()
    const session = new ProgressSession(storage)
    session.load()
    session.recordJourney('journey:glucose:glut', true, NOW)
    session.recordJourney('journey:glucose:glut', false, NOW)
    const stored = parseProgress(storage.getItem('metabolismekart:ov') ?? '').progress
    expect(stored.journey).toEqual({ 'journey:glucose:glut': { d: '2026-11-21', ok: false } })
    expect(stored.days).toEqual({})
    expect(stored.cards).toEqual({})
    expect(stored.results).toEqual({})
    expect(stored.stairs).toEqual({})
  })
})

describe('«Se veien først» åpner reisen på temaets etappe (SPEC 2.1)', () => {
  const route = routeOf(graph, glucose, {})
  const stageOf = (areaId: string): string | null => {
    const stair = stairOfArea(stairs, areaId)!
    const stage = journeyStageFor(graph, journeys, themePathways(graph, catalog, stair.area, null))
    return stage ? (route.find((entry) => entry.id === stage.step)?.stage.id ?? null) : null
  }

  test('glykolysen, PDH og sitronsyresyklusen og oksidativ fosforylering har en etappe', () => {
    expect(stageOf('area-glycolysis')).toBe('invest')
    expect(stageOf('area-pdh-tca')).toBe('mito')
    expect(stageOf('area-oxphos')).toBe('chain')
    expect(stageOf('area-gluconeogenesis')).toBeNull()
  })
})

describe('reise nummer tre (alanin): «Se veien først» for aminosyrene', () => {
  const stageFor = (areaId: string) =>
    journeyStageFor(
      graph,
      journeys,
      themePathways(graph, catalog, stairOfArea(stairs, areaId)!.area, null),
    )

  test('aminosyretemaet åpner aminosyrereisen ved starten', () => {
    expect(stageFor('area-amino-acids')).toEqual({ journey: 'alanine', step: 'start' })
  })

  test('de andre temaene åpner det samme som før', () => {
    for (const area of ['area-glycolysis', 'area-pdh-tca', 'area-oxphos']) {
      expect(stageFor(area)?.journey, area).toBe('glucose')
    }
    expect(stageFor('area-fat')).toEqual({ journey: 'palmitate', step: 'acyl-coa-synthetase' })
    for (const area of ['area-gluconeogenesis', 'area-lipids', 'area-glycogen']) {
      expect(stageFor(area), area).toBeNull()
    }
  })
})

describe('linjen til øvingen når en etappe er ferdig (SPEC 3.3)', () => {
  const route = routeOf(graph, glucose, {})
  const lastOf = (stage: string): number => route.findLastIndex((entry) => entry.stage.id === stage)

  test('glykolysen: linjen kommer etter utbyttefasen, ikke etter forberedelsen', () => {
    expect(stageEndArea(route, lastOf('invest'), areaOf)).toBeNull()
    expect(stageEndArea(route, lastOf('payoff'), areaOf)).toBe('area-glycolysis')
  })

  test('PDH og sitronsyresyklusen er ett tema: linjen kommer etter syklusen', () => {
    expect(stageEndArea(route, lastOf('mito'), areaOf)).toBeNull()
    expect(stageEndArea(route, lastOf('tca'), areaOf)).toBe('area-pdh-tca')
  })

  test('bare på siste steg i etappen, og aldri på steg uten vei', () => {
    const hits = route
      .map((_, i) => stageEndArea(route, i, areaOf))
      .filter((area): area is string => area !== null)
    expect(new Set(hits).size).toBe(hits.length)
    expect(hits).toContain('area-oxphos')
    const first = route.findIndex((entry) => entry.stage.id === 'payoff')
    expect(stageEndArea(route, first, areaOf)).toBeNull()
    expect(stageEndArea(route, 0, areaOf)).toBeNull()
    expect(stageEndArea(route, route.length, areaOf)).toBeNull()
  })

  test('uten oksygen: melkesyreetappen er også glykolysetemaet', () => {
    const anaerobic = routeOf(graph, glucose, { oxygen: 'anaerobic' })
    const last = anaerobic.findLastIndex((entry) => entry.stage.id === 'lactate')
    expect(last).toBeGreaterThan(0)
    expect(stageEndArea(anaerobic, last, areaOf)).toBe('area-glycolysis')
  })

  test('trinnet i linjen er det samme som «Fortsett» i skinnen', () => {
    const stair = stairOfArea(stairs, 'area-glycolysis')!
    expect(
      continueStep(stairStatus(stair, stairProgressOf(emptyProgress(), stair.area.id), NOW)),
    ).toBe(1)
    const source = read('src/views/MapView.svelte')
    expect(source).toMatch(/const journeyPractice[\s\S]*continueStep\(statuses\)/)
  })

  test('midt i etappen: temaet står, men ikke som etappeslutt (telefon, kontrollen av Ø10)', () => {
    // Reisearket skjuler skinnen med «Øv» på telefon: linjen inn til temaet tilbys også midt i
    // etappen, men «Se veien først» regnes bare som gjort når etappen er sett til ende.
    const first = route.findIndex((entry) => entry.stage.id === 'invest')
    expect(stageAreaAt(route, first, areaOf)).toEqual({ area: 'area-glycolysis', end: false })
    expect(stageAreaAt(route, lastOf('payoff'), areaOf)).toEqual({
      area: 'area-glycolysis',
      end: true,
    })
    expect(stageAreaAt(route, route.length, areaOf)).toBeNull()
    const source = read('src/views/MapView.svelte')
    expect(source).toContain('if (!at || (!at.end && !narrow)) return null')
    expect(source).toContain('if (target.end && stair && isFirstVisit(stair, quizProgress.saved))')
  })

  test('temaets navn i setningen', () => {
    expect(inSentence('Glykolysen')).toBe('glykolysen')
    expect(inSentence('PDH og sitronsyresyklusen')).toBe('PDH og sitronsyresyklusen')
    expect(inSentence('Oksidativ fosforylering')).toBe('oksidativ fosforylering')
    expect(inSentence('')).toBe('')
  })
})

describe('reisen og øvingen deler høyre plass (SPEC 2.0)', () => {
  test('eksamenssett før fasit og dagens repetisjon stenger reisen; en temaøkt gjør det ikke', () => {
    expect(journeyLock(null)).toBeNull()
    expect(journeyLock({})).toBeNull()
    expect(journeyLock({ set: { phase: 'answer' } })).toBe('set')
    expect(journeyLock({ set: { phase: 'review' } })).toBeNull()
    expect(journeyLock({ set: { phase: 'done' } })).toBeNull()
    expect(journeyLock({ review: { answered: 0 } })).toBe('review')
    expect(PRACTICE_UI.journeyLocked.set).toMatch(/Reisen venter/)
    expect(PRACTICE_UI.journeyLocked.review).toMatch(/Reisen venter/)
  })

  test('dagens repetisjon som er ferdig (oppsummeringen står), stenger ikke reisen lenger', () => {
    // Kontrollen av Ø10: «Dagens repetisjon er ferdig: 4 oppgaver» sto, men «Følg» var avslått
    // med «Reisen venter til dagens repetisjon er ferdig». Det er ingen oppgaver igjen å røpe.
    expect(journeyLock({ review: { answered: 4 } }, false)).toBe('review')
    expect(journeyLock({ review: { answered: 4 } }, true)).toBeNull()
    // Flagget gjelder bare repetisjonen: et sett i svarfasen er stengt uansett.
    expect(journeyLock({ set: { phase: 'answer' } }, true)).toBe('set')
  })

  test('MapView: beskjeden er deklarert før effekten som stenger reisen når kartet åpnes', () => {
    // Kontrollen av Ø10: `$effect.pre` kjører allerede når kartet monteres (en adresse med
    // ?reise= fra en annen visning mens et sett eller repetisjonen står på pause), og kalte
    // showNotice før `let notice` var nådd: «Cannot access 'notice' before initialization»,
    // og kartet kom ikke opp.
    const source = read('src/views/MapView.svelte')
    const script = source.slice(0, source.indexOf('</script>'))
    const declared = script.indexOf('let notice = $state')
    const timer = script.indexOf('let noticeTimer')
    const firstEffect = script.search(/\$effect\.pre\(/)
    const firstCall = script.search(/(?<!function )showNotice\(/)
    expect(declared).toBeGreaterThan(-1)
    expect(firstEffect).toBeGreaterThan(-1)
    expect(declared).toBeLessThan(firstEffect)
    expect(timer).toBeLessThan(firstEffect)
    expect(declared).toBeLessThan(firstCall)
  })

  test('en reise som starter midt i en oppgave, går til trinnet i adressen (kontrollen av Ø10)', () => {
    // Det oppgaven hadde valgt, ble stående, og «valgt på ruten» flyttet reisen dit.
    const source = read('src/views/MapView.svelte')
    expect(source).toMatch(
      /if \(!journey\.active\) return\s*untrack\(\(\) => \{\s*if \(practice\.active\) practice\.pause\(\)\s*else return\s*app\.select\(null\)/,
    )
    const pause = source.search(/practice\.pause\(\)\s*else return\s*app\.select\(null\)/)
    const pick = source.indexOf('untrack(() => pickOnRoute(ref))')
    expect(pause).toBeGreaterThan(-1)
    expect(pause).toBeLessThan(pick)
  })

  test('omlasting midt i øvingen nevner reisen som er husket (kontrollen av Ø10)', () => {
    expect(PRACTICE_UI.lostAfterReloadJourney(12)).toContain('«Fortsett fra steg 12»')
    expect(PRACTICE_UI.lostAfterReloadJourney(12)).toContain(PRACTICE_UI.lostAfterReload)
    const source = read('src/views/MapView.svelte')
    expect(source).toMatch(/tripAt !== null\s*\? PRACTICE_UI\.lostAfterReloadJourney\(tripAt\)/)
  })

  test('MapView: stengt reise har ikke merket, og kan ikke startes fra flagget, adressen eller «Følg»', () => {
    const source = read('src/views/MapView.svelte')
    expect(source).toContain(
      'const journeyLocked = $derived.by(() => journeyLock(practice.session, reviewFinished))',
    )
    // «Fortsett reisen» står ikke mens reisen er stengt.
    expect(source).toContain('!journey.active && !journeyLocked && journey.left && journey.saved')
    expect(source).toMatch(/action\.kind === 'start'\) \{\s*if \(journeyLocked\)/)
    expect(source).toMatch(
      /\$effect\.pre\(\(\) => \{\s*if \(!journey\.active\) return\s*untrack\(\(\) => \{\s*if \(!journeyLocked\) return\s*journey\.leave\(\)/,
    )
    expect(source).toContain('follow: PRACTICE_UI.journeyLocked[journeyLocked]')
    // En økt som starter, setter reisen på pause; en reise som starter, setter økten på pause.
    expect(source).toMatch(
      /function startPractice[\s\S]*?if \(journey\.active\) journey\.leave\(\)/,
    )
    expect(source).toMatch(/if \(practice\.active\) practice\.pause\(\)/)
    // Oppgaven som ble vist under pausen, flyttes bakerst (fra Ø3).
    expect(source).toContain(
      'if (practice.exposed && practice.session) practice.update(postpone(practice.session))',
    )
  })
})
