// Reise nummer fire: fra gen til ferdig protein (content/journeys/protein.yaml). Den første
// reisen uten regnskap: hvert trinn går én gang, og sluttkortet oppsummerer etappene.
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import {
  type Choices,
  optionTotals,
  reactionOf,
  recapOf,
  routeOf,
  run,
  runChecks,
} from '../src/derive/journey'
import { markerOf, stepCamera, stepPaths, timesHiddenOn } from '../src/derive/journeyMap'
import { computeLayout } from '../src/derive/layout'
import JourneyLog from '../src/map/journey/JourneyLog.svelte'
import { JOURNEY_UI } from '../src/map/journey/text'
import { LOD_LIMITS } from '../src/map/lod'
import { hasLedger, loadJourneys, parseJourneys } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { stageEndArea } from '../src/quiz/journeyLink'
import { app } from '../src/store/app.svelte'
import { journey } from '../src/store/journey.svelte'

const { graph } = loadGraph()
const { journeys, problems } = loadJourneys(graph)
const protein = journeys.find((candidate) => candidate.id === 'protein')!
const map = computeLayout(graph)
const far = farLayout(graph, map)

function scene(choices: Choices) {
  const route = routeOf(graph, protein, choices)
  const result = run(graph, protein, route, choices)
  return { route, result, paths: stepPaths(graph, map, far, protein, choices, route) }
}
const secretory = scene({ destination: 'secretory' })
const cytosolic = scene({ destination: 'cytosolic' })
const both = [secretory, cytosolic]
const reactionsOf = ({ route }: typeof secretory) =>
  route.map(reactionOf).filter((id): id is string => id !== null)

describe('reisefilen', () => {
  test('leses uten feil, er utkast og har ikke noe regnskap', () => {
    expect(problems).toEqual([])
    expect(protein.review.status).toBe('draft')
    expect(hasLedger(protein)).toBe(false)
    for (const other of journeys.filter((j) => j !== protein)) expect(hasLedger(other)).toBe(true)
  })

  test('en reise uten regnskap kan ikke ha kontroller', () => {
    const text = `id: a\ntitle: T\nstart: { metabolite: glucose, count: 1 }\nledger: []\nchecks: [{ id: x, label: X, expect: 1, total: {} }]\nstages: [{ id: a, title: A, short: A, steps: [{ reaction: hexokinase }] }]\n`
    const load = parseJourneys({ 'content/journeys/a.yaml': text }, graph)
    expect(load.problems.map((problem) => problem.path)).toEqual(['checks'])
  })
})

describe('ruten', () => {
  test('går gjennom hele veiene fra gen til protein, med begge valg', () => {
    const steps = (...ids: string[]) =>
      ids.flatMap((id) => graph.pathways.get(id)!.steps.map((step) => step.reaction))
    const shared = steps(
      'transcription',
      'mrna-processing',
      'trna-charging',
      'translation-initiation',
      'translation-elongation',
    )
    expect(reactionsOf(secretory)).toEqual([
      ...shared,
      ...steps('er-targeting', 'secretory-protein-modification'),
    ])
    expect(reactionsOf(cytosolic)).toEqual([...shared, ...steps('translation-termination')])
  })

  test('signalsekvensen er forhåndsvalgt', () => {
    expect(routeOf(graph, protein, {}).map((entry) => entry.id)).toEqual(
      secretory.route.map((entry) => entry.id),
    )
  })

  test('uten regnskap går hvert trinn én gang, og ingen tall føres', () => {
    for (const { result } of both) {
      expect(result.stalled).toEqual([])
      expect(result.totals).toEqual({})
      for (const step of result.steps) {
        expect(step.times).toBe(reactionOf(step.entry) ? 1 : 0)
        expect([step.terms, step.cash]).toEqual([[], []])
      }
    }
    expect(runChecks(graph, protein)).toEqual([])
    expect(optionTotals(graph, protein, {}, 'destination')).toEqual([])
    expect([...timesHiddenOn(map, secretory.result)]).toEqual([])
  })

  test('oppsummeringen har en rad per etappe, og ender i det ferdige proteinet', () => {
    const rows = recapOf(graph, secretory.route)
    expect(rows.map((row) => row.stage.id)).toEqual([
      'transcription',
      'processing',
      'charging',
      'initiation',
      'elongation',
      'targeting',
      'modification',
    ])
    expect(rows[0]).toMatchObject({ compartments: ['nucleus'], product: 'pre-mrna' })
    expect(rows[1].compartments).toEqual(['nucleus', 'nuclear-envelope', 'cytosol'])
    expect(rows.at(-1)!.product).toBe('mature-secretory-protein')
    expect(recapOf(graph, cytosolic.route).at(-1)!.product).toBe('polypeptide')
  })
})

describe('kartet', () => {
  test('hvert reaksjonstrinn har en bane, og markøren har alltid en tekst', () => {
    for (const { route, result, paths } of both) {
      route.forEach((entry, i) => {
        expect(paths[i].to.key, entry.id).not.toBe('')
        if (reactionOf(entry)) expect(paths[i].d, entry.id).not.toBe('')
        expect(markerOf(graph, result, i, paths[i], String).text, entry.id).not.toBe('')
      })
    }
  })

  test('telefon: alle steg unntatt oppsummeringen står i nivået «vei»', () => {
    for (const { route, paths } of both) {
      for (const [i, entry] of route.entries()) {
        if (entry.id.startsWith('sum-')) continue
        const { box } = stepCamera(paths[i], entry.step ?? null, true)
        for (const [w, h] of [
          [378, 300],
          [308, 132],
        ]) {
          expect(Math.min(w / box.w, h / box.h), `${entry.id} ${w}×${h}`).toBeGreaterThanOrEqual(
            LOD_LIMITS.farMid[1],
          )
        }
      }
    }
  })
})

test('linjen til øvingen kommer én gang per tema', () => {
  const catalog = loadCatalog()
  const areaOf = (pathway: string) => catalog.index.ofPathway.get(pathway)?.id ?? null
  const ends = ({ route }: typeof secretory) =>
    route.flatMap((entry, i) => {
      const area = stageEndArea(route, i, areaOf)
      return area ? [[entry.id, area]] : []
    })
  const first = ['trna-aminoacylation', areaOf('transcription')]
  expect(ends(secretory)).toEqual([
    first,
    ['cotranslational-translocation', 'area-translation'],
    ['secreted', 'area-protein-modification'],
  ])
  expect(ends(cytosolic)).toEqual([first, ['in-cytosol', 'area-translation']])
})

describe('reiseloggen', () => {
  afterEach(() => app.setTrip(null))
  const html = (step: string, choices: Record<string, string> = {}) => {
    journey.attach(graph, journeys)
    app.setTrip({ id: 'protein', step, choices })
    return render(JourneyLog, { props: { graph } }).body
  }

  test('viser ikke noe regnskap underveis', () => {
    const body = html('pre-mrna-splicing')
    expect(body).toContain('spleisosom')
    expect(body).not.toContain(JOURNEY_UI.ledgerSub)
  })

  test('slutter med oppsummeringen, ikke et ATP-tall', () => {
    const body = html('sum-cytosolic', { destination: 'cytosolic' })
    expect(body).toContain(JOURNEY_UI.recapStages)
    expect(body).toContain('ferdig polypeptidkjede')
    expect(body).toContain('Signalsekvensen avgjør')
    expect(body).not.toContain(JOURNEY_UI.table)
    expect(body).not.toContain('ATP per')
  })
})
