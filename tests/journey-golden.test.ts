// Gullfil for glukosereisen: regnskapet, kartbanene og markøren for hver rute, låst før
// motoren ble utvidet for reise nummer to (palmitat). Endres noe av dette for glukose, er
// det en endring i hvordan glukosereisen ser ut, og den skal være bevisst.
//
// Fasiten står i tests/golden/journey-glucose.json. Den skrives på nytt bare med
//
//   JOURNEY_GOLDEN_WRITE=1 npx vitest run tests/journey-golden.test.ts
//
// og skal da leses gjennom før den sjekkes inn.
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import {
  atpTerms,
  type Choices,
  doublingAt,
  mathSoFar,
  rowSettled,
  rowSplit,
  routeOf,
  run,
  runChecks,
  sourceRows,
  totalLecture,
  worthNote,
} from '../src/derive/journey'
import { markerOf, stepCamera, stepPaths } from '../src/derive/journeyMap'
import { computeLayout } from '../src/derive/layout'
import { loadJourneys } from '../src/model/journey'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const glucose = loadJourneys(graph).journeys.find((journey) => journey.id === 'glucose')!
const map = computeLayout(graph)
const far = farLayout(graph, map)

const ROUTES: Record<string, Choices> = {
  g3p: { oxygen: 'aerobic', shuttle: 'g3p' },
  ma: { oxygen: 'aerobic', shuttle: 'ma' },
  anaerobic: { oxygen: 'anaerobic' },
  none: {},
}
const SWITCHES: Record<string, ReadonlySet<string>> = {
  one: new Set(),
  steps: new Set(['shuttle-steps']),
}

const carbon = (n: number) => `${n} C`

function snapshotOf(choices: Choices, expand: ReadonlySet<string>) {
  const route = routeOf(graph, glucose, choices, expand)
  const result = run(graph, glucose, route, choices)
  const paths = stepPaths(graph, map, far, glucose, choices, route)
  return {
    totals: result.totals,
    stalled: result.stalled,
    steps: result.steps.map((step, i) => ({
      id: step.entry.id,
      provisional: step.entry.provisional,
      times: step.times,
      pairs: step.pairs,
      delta: step.delta,
      totals: step.totals,
      worth: step.worth,
      underway: step.underway,
      pool: step.pool,
      terms: step.terms,
      cash: step.cash,
      worthNote: worthNote(graph, glucose, choices, step),
      split: Object.fromEntries(
        glucose.ledger.map((row) => [row.key, rowSplit(glucose, result, step, row.key)]),
      ),
      settled: glucose.ledger.map((row) => rowSettled(glucose, result, i, row.key)),
      doubling: doublingAt(result, i),
      marker: markerOf(graph, result, i, paths[i], carbon),
      path: {
        d: paths[i].d,
        farD: paths[i].farD ?? null,
        branches: paths[i].branches ?? null,
        to: paths[i].to,
        from: paths[i].from,
      },
      camera: stepCamera(paths[i], step.entry.step ?? step.entry.sub?.inner ?? null, false),
      cameraPhone: stepCamera(paths[i], step.entry.step ?? step.entry.sub?.inner ?? null, true),
    })),
    sourceRows: sourceRows(glucose, result, choices).map((row) => ({
      ...row,
      stage: row.stage?.id ?? null,
    })),
    atpTerms: atpTerms(glucose, result),
    math: (() => {
      const math = mathSoFar(glucose, result, result.steps.length - 1)
      return {
        stages: math.stages.map((stage) => ({
          stage: stage.stage.id,
          rows: stage.rows.map((row) => ({ row: row.row.key, terms: row.terms, sum: row.sum })),
        })),
        cash: math.cash,
      }
    })(),
    lecture: totalLecture(glucose, choices),
  }
}

function snapshotAll() {
  const out: Record<string, unknown> = {}
  for (const [name, choices] of Object.entries(ROUTES)) {
    for (const [mode, expand] of Object.entries(SWITCHES)) {
      out[`${name}/${mode}`] = snapshotOf(choices, expand)
    }
  }
  out.checks = runChecks(graph, glucose).map(({ id, label, expect, value, ok, lecture }) => ({
    id,
    label,
    expect,
    value,
    ok,
    lecture,
  }))
  return JSON.parse(JSON.stringify(out)) as Record<string, unknown>
}

const FILE = new URL('./golden/journey-glucose.json', import.meta.url)

test('glukosereisen er som i gullfilen', () => {
  const now = snapshotAll()
  if (import.meta.env.JOURNEY_GOLDEN_WRITE) {
    writeFileSync(FILE.pathname, `${JSON.stringify(now, null, 1)}\n`, 'utf8')
  }
  const golden = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, unknown>
  expect(Object.keys(now).sort()).toEqual(Object.keys(golden).sort())
  for (const key of Object.keys(golden)) expect(now[key], key).toEqual(golden[key])
})
