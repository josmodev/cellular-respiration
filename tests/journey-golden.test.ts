// Gullfiler for reisene: regnskapet, kartbanene og markøren for hver rute. Glukosens ble
// låst før motoren ble utvidet for reise nummer to (palmitat), aminosyrens da reise nummer
// tre (alanin) ble lagt inn. Endres noe av dette, er det en endring i hvordan reisen ser ut,
// og den skal være bevisst.
//
// Fasiten står i tests/golden/journey-<reise>.json. Den skrives på nytt bare med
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
import { type Journey, loadJourneys } from '../src/model/journey'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const journeys = loadJourneys(graph).journeys
const map = computeLayout(graph)
const far = farLayout(graph, map)

/** Rutene og bryterne hver reise låses for. */
const GOLDEN: Record<
  string,
  { routes: Record<string, Choices>; switches: Record<string, ReadonlySet<string>> }
> = {
  glucose: {
    routes: {
      g3p: { oxygen: 'aerobic', shuttle: 'g3p' },
      ma: { oxygen: 'aerobic', shuttle: 'ma' },
      anaerobic: { oxygen: 'anaerobic' },
      none: {},
    },
    switches: { one: new Set(), steps: new Set(['shuttle-steps']) },
  },
  alanine: {
    routes: { glucose: { fate: 'glucose' }, burn: { fate: 'burn' }, none: {} },
    switches: { one: new Set() },
  },
}

const carbon = (n: number) => `${n} C`

function snapshotOf(def: Journey, choices: Choices, expand: ReadonlySet<string>) {
  const route = routeOf(graph, def, choices, expand)
  const result = run(graph, def, route, choices)
  const paths = stepPaths(graph, map, far, def, choices, route)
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
      worthNote: worthNote(graph, def, choices, step),
      split: Object.fromEntries(
        def.ledger.map((row) => [row.key, rowSplit(def, result, step, row.key)]),
      ),
      settled: def.ledger.map((row) => rowSettled(def, result, i, row.key)),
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
    sourceRows: sourceRows(def, result, choices).map((row) => ({
      ...row,
      stage: row.stage?.id ?? null,
    })),
    atpTerms: atpTerms(def, result),
    math: (() => {
      const math = mathSoFar(def, result, result.steps.length - 1)
      return {
        stages: math.stages.map((stage) => ({
          stage: stage.stage.id,
          rows: stage.rows.map((row) => ({ row: row.row.key, terms: row.terms, sum: row.sum })),
        })),
        cash: math.cash,
      }
    })(),
    lecture: totalLecture(def, choices),
  }
}

function snapshotAll(def: Journey) {
  const { routes, switches } = GOLDEN[def.id]
  const out: Record<string, unknown> = {}
  for (const [name, choices] of Object.entries(routes)) {
    for (const [mode, expand] of Object.entries(switches)) {
      out[`${name}/${mode}`] = snapshotOf(def, choices, expand)
    }
  }
  out.checks = runChecks(graph, def).map(({ id, label, expect, value, ok, lecture }) => ({
    id,
    label,
    expect,
    value,
    ok,
    lecture,
  }))
  return JSON.parse(JSON.stringify(out)) as Record<string, unknown>
}

test.each(Object.keys(GOLDEN))('reisen %s er som i gullfilen', (id) => {
  const def = journeys.find((journey) => journey.id === id)!
  const file = new URL(`./golden/journey-${id}.json`, import.meta.url)
  const now = snapshotAll(def)
  if (import.meta.env.JOURNEY_GOLDEN_WRITE) {
    writeFileSync(file.pathname, `${JSON.stringify(now, null, 1)}\n`, 'utf8')
  }
  const golden = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  expect(Object.keys(now).sort()).toEqual(Object.keys(golden).sort())
  for (const key of Object.keys(golden)) expect(now[key], key).toEqual(golden[key])
})
