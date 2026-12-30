// «Lyset» (src/light/): innholdet i content/exam/places.yaml og alarms.yaml mot kartet, og logikken
// for lys, plan, runder og reise.
import { describe, expect, test } from 'vitest'
import { addLedgers, reactionLedger } from '../src/derive/energy'
import { computeLayout } from '../src/derive/layout'
import { loadExam } from '../src/exam/load'
import type { Results } from '../src/exam/session'
import {
  alarmKey,
  buildLightPlaces,
  daysLeft,
  itemValue,
  type LightItem,
  lightOf,
  litPoints,
  planPlaces,
} from '../src/light/light'
import {
  enzymeOptions,
  planRound,
  questionScore,
  questionTask,
  ROUND_SIZE,
  tripLedger,
  tripStops,
} from '../src/light/round'
import { alarmMarks, drawnReactions, edgeIndex, frameOf, placeLabels } from '../src/light/scene'
import { createRng } from '../src/kinetics/rng'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { buildStairs } from '../src/quiz/stair'

const graph = loadGraph().graph
const map = computeLayout(graph)
const { content: exam, problems } = loadExam()
const catalog = loadCatalog()
const places = exam.places!.places
const models = buildLightPlaces(graph, catalog, buildStairs(graph, catalog, null), exam)
const edges = edgeIndex(map)
const NOW = new Date('2026-12-30T12:00:00')
const model = (id: string) => models.find((m) => m.place.id === id)!
const light = (id: string, results: Results = {}, now = NOW) =>
  lightOf(model(id), exam, results, now)
const answers = (...history: [string, number][]) => ({
  history: history.map(([d, s]) => ({ d, s })),
})
const asResults = (value: Record<string, unknown>) => value as unknown as Results

describe('innholdet', () => {
  test('leses uten feil, og alt er utkast', () => {
    expect(problems).toEqual([])
    expect(exam.places!.review.status).toBe('draft')
    for (const alarm of exam.alarms) expect(alarm.review.status, alarm.id).toBe('draft')
  })

  test('hvert eksamenstema med poeng står på nøyaktig ett sted', () => {
    const placed = places.flatMap((place) => place.topics)
    expect(new Set(placed).size).toBe(placed.length)
    const missing = [...exam.profile.topics]
      .filter(([id, stat]) => stat.points > 0 && !placed.includes(id))
      .map(([id]) => id)
    expect(missing).toEqual([])
  })

  test('områdene og veiene finnes, og veiene er tegnet på kartet', () => {
    const areas = new Set(buildStairs(graph, catalog, null).areas.map((a) => a.area.id))
    for (const place of places) {
      for (const id of place.areas) expect(areas.has(id), `${place.id}: ${id}`).toBe(true)
      for (const id of [...place.routes, ...place.trip]) {
        expect(graph.pathways.has(id), `${place.id}: ${id}`).toBe(true)
      }
      for (const id of place.trip) {
        expect(drawnReactions(graph, edges, [id]).length, `${place.id}: ${id}`).toBeGreaterThan(0)
      }
    }
    for (const id of exam.places!.ledger) expect(graph.metabolites.has(id), id).toBe(true)
  })

  test('alarmene stanser veier og peker på stoffer som finnes', () => {
    for (const alarm of exam.alarms) {
      for (const id of alarm.stops) {
        expect(graph.pathways.has(id), `${alarm.id}: ${id}`).toBe(true)
      }
      for (const { mark } of alarm.outcomes) {
        if (!mark) continue
        expect(graph.metabolites.has(mark.split('@')[0]), `${alarm.id}: ${mark}`).toBe(true)
      }
      const place = places.find((candidate) => candidate.id === alarm.place)!
      const near = drawnReactions(graph, edges, [...alarm.stops, ...place.routes])
      const marks = alarmMarks(map, graph, alarm, near)
      expect(marks).toHaveLength(alarm.outcomes.length)
    }
  })
})

describe('lyset', () => {
  const item: LightItem = { kind: 'alarm', key: 'alarm:x', alarm: exam.alarms[0] }
  const value = (today: string, ...history: [string, number][]) =>
    itemValue(item, asResults({ 'alarm:x': answers(...history) }), today).value

  test('klart én dag er halvt, klart en dag til er helt, og bommen slukker', () => {
    expect(value('2026-12-30')).toBe(0)
    expect(value('2026-12-30', ['2026-12-30', 1])).toBe(0.5)
    expect(value('2026-12-30', ['2026-12-28', 1], ['2026-12-30', 1])).toBe(1)
    expect(value('2026-12-30', ['2026-12-28', 1], ['2026-12-30', 0.2])).toBe(0)
  })

  test('det som ikke øves på, blir svakere', () => {
    expect(value('2026-12-14', ['2026-12-10', 1])).toBe(0.5)
    expect(value('2026-12-15', ['2026-12-10', 1])).toBe(0.25)
  })

  test('alle oppgavene klart to dager gir fullt lys og alle poengene', () => {
    const place = model('place-glycolysis')
    const all = answers(['2026-12-29', 1], ['2026-12-30', 1])
    const results = asResults(
      Object.fromEntries(
        place.items.flatMap((i) => (i.kind === 'step' ? i.keys : [i.key])).map((key) => [key, all]),
      ),
    )
    const lit = light('place-glycolysis', results)
    expect(lit.state).toBe('lit')
    expect(lit.practised).toBe(true)
    expect(litPoints([lit]).lit).toBeCloseTo(place.points)
  })

  test('ett svar er ikke en runde', () => {
    const key = alarmKey(exam.alarms.find((a) => a.place === 'place-glycolysis')!)
    const one = light('place-glycolysis', asResults({ [key]: answers(['2026-12-30', 1]) }))
    expect(one.state).toBe('weak')
    expect(one.practised).toBe(false)
  })

  test('steder i kommende uker er låst til uken begynner, og er ikke i planen', () => {
    const lights = models.map((m) => lightOf(m, exam, {}, NOW))
    const locked = lights.filter((p) => p.state === 'locked')
    expect(locked.length).toBeGreaterThan(0)
    const plan = planPlaces(lights)
    for (const place of locked) expect(plan).not.toContain(place)
    const later = new Date(`${locked[0].opensOn}T12:00:00`)
    expect(light(locked[0].place.id, {}, later).state).toBe('dark')
  })

  test('dagene til eksamen', () => {
    expect(daysLeft(exam, NOW)).toBe(99)
    expect(daysLeft(exam, new Date('2027-05-01T12:00:00'))).toBe(0)
  })
})

describe('rundene', () => {
  test('hvert åpent sted med oppgaver gir en runde, og første runde på en vei er reisen', () => {
    for (const m of models) {
      const place = lightOf(m, exam, {}, NOW)
      const round = planRound(graph, place, null, createRng(1))
      expect(round === null, m.place.id).toBe(m.items.length === 0)
      if (round?.kind === 'mix') {
        expect(round.items.length).toBe(Math.min(ROUND_SIZE, m.items.length))
        expect(new Set(round.items).size).toBe(round.items.length)
      }
    }
    expect(planRound(graph, light('place-glycolysis'), null, createRng(1))?.kind).toBe('trip')
  })

  test('etter reisen kommer en blandet runde', () => {
    const step = model('place-glycolysis').items.find((i) => i.kind === 'step')!
    const place = light('place-glycolysis', asResults({ [step.key]: answers(['2026-12-29', 1]) }))
    expect(planRound(graph, place, null, createRng(1))?.kind).toBe('mix')
  })

  test('regnskapet i reisen er summen av støkiometrien', () => {
    for (const place of places.filter((p) => p.trip.length > 0)) {
      const stops = tripStops(graph, place.trip, model(place.id), null)
      const sum = addLedgers(
        ...place.trip.flatMap((id) =>
          pathwaySteps(graph, id).map(({ reaction, step }) =>
            reactionLedger(reaction, step.dir, step.times),
          ),
        ),
      )
      const shown = exam.places!.ledger
      expect(tripLedger(stops, stops.length, shown), place.id).toEqual(
        shown.filter((id) => sum[id]).map((id) => ({ id, amount: sum[id] })),
      )
    }
  })

  test('fire ulike enzymer å velge i, ett riktig', () => {
    for (const m of models) {
      for (const item of m.items) {
        if (item.kind !== 'step') continue
        const options = enzymeOptions(graph, item.reaction, m, createRng(3))
        expect(new Set(options.map((o) => o.id)).size, item.reaction).toBe(4)
        expect(options.filter((o) => o.correct)).toEqual([
          { id: graph.reactions.get(item.reaction)!.enzyme, correct: true },
        ])
      }
    }
  })

  test('et spørsmål som ber om noen av stikkordene, gir full uttelling for dem', () => {
    const question = catalog.questions.find(
      (q) => q.need !== undefined && q.need < questionTask(q).keywords.length,
    )
    if (question) {
      const count = questionTask(question).keywords.length
      expect(questionScore(question, question.need! / count)).toBe(1)
    }
    const plain = catalog.questions.find((q) => q.need === undefined)!
    expect(questionScore(plain, 0.5)).toBe(0.5)
  })
})

describe('scenen', () => {
  test('rammen rommer trinnene', () => {
    const ids = drawnReactions(graph, edges, ['glycolysis'])
    const frame = frameOf(edges, ids)!
    for (const id of ids) {
      const { mid } = edges.get(id)!
      expect(mid.x).toBeGreaterThan(frame.x)
      expect(mid.x).toBeLessThan(frame.x + frame.w)
      expect(mid.y).toBeGreaterThan(frame.y)
      expect(mid.y).toBeLessThan(frame.y + frame.h)
    }
  })

  test('navn dekker ikke hverandre, og det viktigste får plass', () => {
    const at = { x: 100, y: 100, text: 'Glykolysen', size: 16 }
    const placed = placeLabels(
      Array.from({ length: 8 }, (_, i) => ({ ...at, y: 100 + i, id: `${i}`, priority: i })),
      400,
      300,
    )
    expect(placed.has('7')).toBe(true)
    expect(placed.size).toBeLessThan(8)
  })

  test('navnet går klar av et stort merke', () => {
    const label = { id: 'a', x: 100, y: 100, text: 'ATP', size: 17, priority: 1, radius: 16 }
    expect(placeLabels([label], 400, 300).get('a')!.dx).toBeGreaterThan(16)
  })
})
