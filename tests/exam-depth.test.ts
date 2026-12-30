// Eksamensnivåene (content/exam/depth.yaml): hvert trinn står ett sted, og trappen følger dem.
import { describe, expect, test } from 'vitest'
import { loadExam } from '../src/exam/load'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { depthOf, depthSummary } from '../src/quiz/depth'
import { recommendation, type OverviewRow } from '../src/quiz/overview'
import { buildStairs, isNeverAsked, MIN_COUNTING_TASKS, shownNames } from '../src/quiz/stair'

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const areas = loadExam().content.depth.areas
const stairOf = (id: string) => stairs.areas.find((stair) => stair.area.id === id)!
const keysOf = (id: string) =>
  stairOf(id).steps.flatMap((step) => [
    ...step.tasks.map((task) => task.key),
    ...Object.values(step.rounds).flatMap((tasks) => tasks.map((task) => task.key)),
  ])

describe('innholdet', () => {
  test('hvert trinn i hvert område står på nøyaktig ett nivå', () => {
    expect(areas.map((area) => area.area).sort()).toEqual(
      catalog.index.areas.map((area) => area.id).sort(),
    )
    for (const area of areas) {
      const listed = [...area.know, ...area.recognise, ...area.orient]
      expect(listed.toSorted(), area.area).toEqual(stairOf(area.area).reactionIds.toSorted())
    }
  })

  test('stoffene som må kunnes, er hovedstoffer i en av områdets veier', () => {
    for (const area of areas) {
      const main = new Set(
        stairOf(area.area).area.pathways.flatMap((id) =>
          pathwaySteps(graph, id).flatMap((s) => [...s.substrates, ...s.products].map((p) => p.m)),
        ),
      )
      for (const id of area.enzymes ?? []) expect(graph.enzymes.has(id), id).toBe(true)
      for (const id of area.metabolites ?? [])
        expect(main.has(id), `${area.area}: ${id}`).toBe(true)
    }
  })
})

describe('trappen', () => {
  test('ingen navneoppgaver, kort eller rader om trinn som er til orientering', () => {
    for (const [id, level] of catalog.depth!.reactions) {
      if (level !== 'orient') continue
      expect(stairs.tasks.has(`card:enzyme-of:${id}`), id).toBe(false)
      expect(stairs.tasks.has(`card:reaction-of:${id}`), id).toBe(false)
      expect(stairs.tasks.has(`card:regulators:${id}`), id).toBe(false)
    }
    for (const item of catalog.regulation) {
      expect(item.rows.some((row) => row.expected !== 'none')).toBe(true)
      for (const row of item.rows)
        expect(depthOf(catalog.depth, row.reaction.id)).not.toBe('orient')
    }
  })

  test('bare enzymer i trinn under «know» må skrives', () => {
    for (const stair of stairs.areas) {
      for (const task of stair.steps[1].rounds.B ?? []) {
        expect(task.counts, task.key).toBe(true)
        if (!task.key.includes(':enzyme:')) continue
        const levels = [...graph.reactions.values()]
          .filter((reaction) => reaction.enzyme === task.targetId)
          .map((reaction) => catalog.depth!.reactions.get(reaction.id))
        expect(levels, task.key).toContain('know')
      }
    }
  })

  test('kolesterol: HMG-CoA-reduktase må kunnes, skvalen og lanosterol øves ikke', () => {
    const keys = keysOf('area-cholesterol')
    expect(keys).toContain('map:name:enzyme:hmg-coa-reductase-enzyme')
    expect(keys.filter((key) => /squalene|lanosterol|farnesyl|geranyl|prenyl/.test(key))).toEqual(
      [],
    )
    expect(stairOf('area-cholesterol').steps[1].rounds.B?.length).toBeLessThanOrEqual(5)
  })

  test('et tema spør ikke om hele veien til et annet tema en gang til', () => {
    const names = (id: string) =>
      (stairOf(id).steps[1].rounds.B ?? []).map((task) => task.targetId ?? '')
    expect(names('area-gluconeogenesis')).toContain('pyruvate-carboxylase-enzyme')
    for (const id of ['area-gluconeogenesis', 'area-amino-acids']) {
      for (const enzyme of ['enolase-enzyme', 'aldolase-enzyme', 'gapdh-enzyme']) {
        expect(names(id), id).not.toContain(enzyme)
      }
    }
  })

  test('glykolysen og sitronsyresyklusen øves i sin helhet', () => {
    for (const id of ['area-glycolysis', 'area-pdh-tca']) {
      const stair = stairOf(id)
      const names = new Set((stair.steps[1].rounds.B ?? []).map((task) => task.targetId))
      for (const reaction of catalog.depth!.areas.get(id)!.know) {
        expect(names.has(graph.reactions.get(reaction)!.enzyme!), reaction).toBe(true)
      }
      for (const metabolite of stair.metaboliteIds) {
        expect(names.has(metabolite), metabolite).toBe(true)
      }
    }
  })

  test('navn som ikke spørres om, står på kartet, og ingen navn som spørres om', () => {
    const stair = stairOf('area-cholesterol')
    const shown = shownNames(graph, stair, 'B')
    expect(shown).toContain('metabolites:squalene')
    expect(shown).toContain('enzymes:squalene-synthase-enzyme')
    expect(shown).not.toContain('metabolites:mevalonate')
    for (const area of stairs.areas) {
      for (const round of ['A', 'B', 'C'] as const) {
        const visible = new Set<string>(shownNames(graph, area, round))
        for (const task of area.steps[1].rounds[round] ?? []) {
          const [, , kind, id] = task.key.split(':')
          expect(visible.has(`${kind}s:${id}`), `${task.key} ${round}`).toBe(false)
        }
      }
    }
  })

  test('spørsmål om det som aldri er spurt om, teller bare når temaet har for få', () => {
    const byKey = new Map(catalog.questions.map((question) => [`q:${question.id}`, question]))
    for (const stair of stairs.areas) {
      const { tasks, counting } = stair.steps[3]
      const asked = tasks.filter((task) => !isNeverAsked(byKey.get(task.key)!))
      expect(asked.every((task) => task.counts)).toBe(true)
      if (asked.length >= MIN_COUNTING_TASKS) expect(counting).toHaveLength(asked.length)
      else expect(counting).toHaveLength(Math.min(tasks.length, MIN_COUNTING_TASKS))
    }
  })
})

test('oppsummeringen gir hvert navn ett nivå', () => {
  for (const area of areas) {
    const { names, demand } = depthSummary(graph, catalog.depth, area.area)!
    const all = [...names.know, ...names.recognise, ...names.orient]
    expect(new Set(all).size).toBe(all.length)
    expect(demand.length).toBeGreaterThan(0)
  }
})

test('«Neste» tar temaet med mest å hente, ikke det med lavest trinn', () => {
  const row = (areaId: string, next: 1 | 3, value: number) =>
    ({
      areaId,
      name: areaId,
      week: 15,
      open: true,
      next,
      started: false,
      statuses: [{ state: 'ongoing', value }],
    }) as unknown as OverviewRow
  const weeks = [
    { week: 15, rows: [row('light', 1, 0), row('heavy', 3, 0.5)], atStep3: 0, open: 2 },
  ]
  const weights = new Map([
    ['light', 0.2],
    ['heavy', 2.4],
  ])
  expect(recommendation(weeks, new Map(), weights)?.areaId).toBe('heavy')
})
