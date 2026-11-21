// «Følg et molekyl»: regnskapet regnet ut fra det ekte innholdet (src/derive/journey.ts),
// og reisefilen kontrollert mot innholdet (src/model/journey.ts).
import { describe, expect, test } from 'vitest'
import {
  atpTerms,
  cashTermText,
  carrierValues,
  checksFor,
  type Choices,
  doublingAt,
  mathSoFar,
  mergeCash,
  optionTotals,
  pathwayOfEntry,
  postTermText,
  protonTerms,
  ratesOf,
  reactionOf,
  routeOf,
  rowSettled,
  rowSplit,
  run,
  runChecks,
  sourceRows,
  stageSegments,
  type StepRun,
  sumText,
  totalLecture,
  wholePathwayInRoute,
  worthNote,
} from '../src/derive/journey'
import { formatCoefficient, reactionKind } from '../src/map/nb'
import { loadJourneys, parseJourneys, stepId } from '../src/model/journey'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const { journeys, problems } = loadJourneys(graph)
const glucose = journeys.find((journey) => journey.id === 'glucose')!

const G3P: Choices = { oxygen: 'aerobic', shuttle: 'g3p' }
const MA: Choices = { oxygen: 'aerobic', shuttle: 'ma' }
const ANAEROBIC: Choices = { oxygen: 'anaerobic' }

function walk(choices: Choices, expand: ReadonlySet<string> = new Set()) {
  const route = routeOf(graph, glucose, choices, expand)
  return run(graph, glucose, route, choices)
}

function at(steps: readonly StepRun[], id: string): StepRun {
  const step = steps.find((candidate) => candidate.entry.id === id)
  if (!step) throw new Error(`fant ikke trinnet ${id}`)
  return step
}

describe('reisefilen', () => {
  test('leses uten feil og peker bare på det som finnes i innholdet', () => {
    expect(problems).toEqual([])
    expect(glucose).toBeDefined()
    expect(glucose.review.status).toBe('draft')
  })

  test('omregningstallene og GTP-regelen er forelesningsfakta, og står som utkast', () => {
    const ids = [...Object.values(glucose.rates), ...glucose.ledger.flatMap((row) => row.basis)]
    expect(ids).toEqual(['atp-per-nadh', 'atp-per-fadh2', 'gtp-counted-as-atp'])
    for (const id of ids) {
      const fact = graph.facts.get(id)
      expect(fact?.lecture, id).toBe(true)
      expect(fact?.review.status, id).toBe('draft')
      expect(fact?.review.sources.length, id).toBeGreaterThan(0)
    }
    expect(ratesOf(graph, glucose)).toEqual({ nadh: 2.5, fadh2: 1.5 })
  })

  test('ingen tall for ATP, NADH, FADH₂ eller CO₂ er skrevet inn i trinnene', () => {
    for (const stage of glucose.stages) {
      for (const step of stage.steps) {
        // bare tekst, id-er, kamera og flagg: ingen felt for antall
        expect(Object.keys(step)).not.toContain('times')
        expect(Object.keys(step)).not.toContain('count')
      }
    }
  })

  test('kontrollen finner en reaksjon, en vei, en stasjon og et valg som ikke finnes', () => {
    const broken = `
id: broken
title: T
start: { metabolite: glucose, count: 1 }
ledger: [{ key: atp, label: ATP, from: [atp] }]
rates: { nadh: no-such-fact }
stages:
  - id: a
    title: A
    short: A
    pathway: no-such-pathway
    when: { oxygen: aerobic }
    steps:
      - reaction: no-such-reaction
      - { id: here, kind: place, at: no-such-metabolite@blood, title: Her }
`
    const result = parseJourneys({ 'content/journeys/broken.yaml': broken }, graph)
    const paths = result.problems.map((problem) => problem.path)
    expect(paths).toContain('rates.nadh')
    expect(paths).toContain('stages[0].pathway')
    expect(paths).toContain('stages[0].when.oxygen')
    expect(paths).toContain('stages[0].steps[0].reaction')
    expect(paths).toContain('stages[0].steps[1].at')
  })

  test('filen må hete det samme som reisens id', () => {
    const text =
      'id: other\ntitle: T\nstart: { metabolite: glucose, count: 1 }\nledger: [{ key: atp, label: ATP, from: [atp] }]\nrates: {}\nstages: [{ id: a, title: A, short: A, steps: [{ reaction: hexokinase }] }]\n'
    const result = parseJourneys({ 'content/journeys/glucose.yaml': text }, graph)
    expect(result.problems.map((problem) => problem.path)).toEqual(['id'])
  })

  test('glukoseopptaket er et vanlig reaksjonstrinn (steg 7), og ingen trinn venter lenger', () => {
    const glut = glucose.stages[0].steps.find((step) => stepId(step) === 'glut')
    expect(glut && 'reaction' in glut && glut.reaction).toBe('glucose-uptake')
    expect(glut && 'reaction' in glut && glut.fromLink).toBe('glut')
    expect(graph.reactions.has('glucose-uptake')).toBe(true)
    // Feltet `awaits` (en transport som venter på å bli en reaksjon) er fjernet fra skjemaet.
    const text =
      'id: glucose\ntitle: T\nstart: { metabolite: glucose, count: 1 }\nledger: [{ key: atp, label: ATP, from: [atp] }]\nrates: {}\nstages: [{ id: a, title: A, short: A, steps: [{ id: t, kind: transport, title: T, awaits: glucose-uptake }] }]\n'
    const result = parseJourneys({ 'content/journeys/glucose.yaml': text }, graph)
    expect(JSON.stringify(result.problems)).toMatch(/awaits/)
  })
})

describe('ruten', () => {
  test('uten valg gjelder forelesningens: med oksygen og glyserol-3-fosfat-skyttelen', () => {
    const route = routeOf(graph, glucose)
    const ids = route.map((entry) => entry.id)
    expect(ids).toContain('pyruvate-dehydrogenase')
    expect(ids).not.toContain('lactate-dehydrogenase')
    expect(ids.at(-1)).toBe('sum-aerobic')
    // trinnene etter et valg som ikke er gjort, er foreløpige
    expect(route.find((entry) => entry.id === 'pfk1')?.provisional).toBe(false)
    expect(route.find((entry) => entry.id === 'citrate-synthase')?.provisional).toBe(true)
    expect(route.find((entry) => entry.id === 'shuttle-run')?.provisional).toBe(true)
    expect(walk({}).totals.atp).toBe(30)
  })

  test('uten oksygen ender reisen i laktat', () => {
    const ids = routeOf(graph, glucose, ANAEROBIC).map((entry) => entry.id)
    expect(ids).toContain('lactate-dehydrogenase')
    expect(ids).not.toContain('pyruvate-dehydrogenase')
    expect(ids.at(-1)).toBe('sum-anaerobic')
  })

  test('skyttelen trinn for trinn byttes inn for veitrinnet', () => {
    const ids = routeOf(graph, glucose, MA, new Set(['shuttle-steps'])).map((entry) => entry.id)
    expect(ids).not.toContain('shuttle-run')
    expect(ids.filter((id) => id.startsWith('shuttle-run/'))).toEqual(
      graph.pathways.get('malate-aspartate-shuttle')!.steps.map((s) => `shuttle-run/${s.reaction}`),
    )
  })
})

describe('regnskapet', () => {
  test('×2 følger av aldolase og triosefosfatisomerase: 1 til og med TPI, 2 fra GAPDH', () => {
    const { steps } = walk(G3P)
    for (const id of [
      'hexokinase',
      'phosphoglucose-isomerase',
      'pfk1',
      'aldolase',
      'triose-phosphate-isomerase',
    ]) {
      expect(at(steps, id).times, id).toBe(1)
    }
    // aldolase etterlater én av hver, TPI gjør dem til to G3P
    expect(at(steps, 'aldolase').pool).toEqual({
      'dihydroxyacetone-phosphate': 1,
      'glyceraldehyde-3-phosphate': 1,
    })
    expect(at(steps, 'triose-phosphate-isomerase').pool).toEqual({
      'glyceraldehyde-3-phosphate': 2,
    })
    for (const id of ['gapdh', 'phosphoglycerate-kinase', 'pyruvate-kinase', 'citrate-synthase']) {
      expect(at(steps, id).times, id).toBe(2)
    }
    expect(
      postTermText(
        graph,
        at(steps, 'gapdh').terms.find((t) => t.row === 'nadh')!,
      ),
    ).toBe('+1 NADH × 2 = +2')
    expect(
      postTermText(
        graph,
        at(steps, 'pfk1').terms.find((t) => t.row === 'atp')!,
      ),
    ).toBe('−1 ATP')
  })

  test('tallene underveis (som i tabellen i INTEGRATION.md 7.2)', () => {
    const { steps } = walk(G3P)
    expect(at(steps, 'pfk1').totals).toEqual({ atp: -2, nadh: 0, fadh2: 0, co2: 0 })
    expect(at(steps, 'pyruvate-kinase').totals).toEqual({ atp: 2, nadh: 2, fadh2: 0, co2: 0 })
    expect(at(steps, 'pyruvate-dehydrogenase').totals).toEqual({
      atp: 2,
      nadh: 4,
      fadh2: 0,
      co2: 2,
    })
    const ring = at(steps, 'malate-dehydrogenase')
    expect(ring.totals).toEqual({ atp: 4, nadh: 10, fadh2: 2, co2: 6 })
    // 2 ATP + 2 GTP, og 2 NADH i cytosol + 8 i matriks før skyttelen
    expect(ring.amounts['gtp@matrix']).toBe(2)
    expect(ring.amounts['nadh@cytosol']).toBe(2)
    expect(ring.amounts['nadh@matrix']).toBe(8)
    // så mange CO₂ som glukose har karbon
    expect(ring.totals.co2).toBe(graph.metabolites.get('glucose')?.carbons)
  })

  test('glykolysen gir netto 2 ATP', () => {
    expect(runChecks(graph, glucose).find((c) => c.id === 'glycolysis')?.value).toBe(2)
  })

  test('én runde i sitronsyresyklusen er verdt 10 ATP per acetyl-CoA', () => {
    expect(runChecks(graph, glucose).find((c) => c.id === 'acetyl')?.value).toBe(10)
  })

  test('alle kontrollene i reisefilen stemmer: 2, 10, 30, 32 og 2', () => {
    const checks = runChecks(graph, glucose)
    expect(checks.map((check) => [check.id, check.value])).toEqual([
      ['glycolysis', 2],
      ['acetyl', 10],
      ['g3p', 30],
      ['ma', 32],
      ['anaerobic', 2],
    ])
    expect(checks.every((check) => check.ok)).toBe(true)
  })

  test('glyserol-3-fosfat-skyttelen: 0 + 8 NADH og 2 QH₂, og 30 ATP til slutt', () => {
    const result = walk(G3P)
    const shuttle = at(result.steps, 'shuttle-run')
    expect(shuttle.times).toBe(2)
    expect(shuttle.amounts['nadh@cytosol'] ?? 0).toBe(0)
    expect(shuttle.amounts['nadh@matrix']).toBe(8)
    expect(shuttle.amounts['ubiquinol@imm']).toBe(2)
    expect(shuttle.totals).toEqual({ atp: 4, nadh: 8, fadh2: 4, co2: 6 })
    expect(result.totals).toEqual({ atp: 30, nadh: 0, fadh2: 0, co2: 6 })
    expect(result.stalled).toEqual([])
  })

  test('malat-aspartat-skyttelen: 0 + 10 NADH, og 32 ATP til slutt', () => {
    const result = walk(MA)
    const shuttle = at(result.steps, 'shuttle-run')
    expect(shuttle.amounts['nadh@cytosol'] ?? 0).toBe(0)
    expect(shuttle.amounts['nadh@matrix']).toBe(10)
    expect(shuttle.totals.fadh2).toBe(2)
    expect(result.totals).toEqual({ atp: 32, nadh: 0, fadh2: 0, co2: 6 })
  })

  test('skyttelen trinn for trinn gir de samme tallene', () => {
    for (const choices of [G3P, MA]) {
      const whole = walk(choices)
      const expanded = walk(choices, new Set(['shuttle-steps']))
      expect(expanded.totals).toEqual(whole.totals)
      const last = expanded.steps.filter((step) => step.entry.sub).at(-1)!
      expect(last.totals).toEqual(at(whole.steps, 'shuttle-run').totals)
      expect(atpTerms(glucose, expanded).map((t) => t.amount)).toEqual(
        atpTerms(glucose, whole).map((t) => t.amount),
      )
      // Midt i veien: de to NADH fra cytosol er underveis (regnet med i «Verdt») bare så
      // lenge de mangler i cellene, fra trinnet som oksiderer dem til trinnet som leverer
      // nye bærere. Etter leveringen er ingenting underveis.
      const inner = expanded.steps.filter((step) => step.entry.sub)
      const pathway = choices === G3P ? 'glycerol-3-phosphate-shuttle' : 'malate-aspartate-shuttle'
      const away = inner.filter((step) => step.underway !== null).map((step) => step.entry.id)
      expect(away).toEqual(
        choices === G3P
          ? ['shuttle-run/glycerol-3-phosphate-dehydrogenase-cytosolic']
          : [
              'shuttle-run/malate-dehydrogenase-cytosolic',
              'shuttle-run/malate-alpha-ketoglutarate-antiporter',
            ],
      )
      for (const step of inner.filter((s) => s.underway !== null)) {
        expect(step.underway).toEqual({ count: 2, carrier: 'nadh@cytosol', pathway })
      }
      expect(last.underway).toBeNull()
      expect(at(whole.steps, 'shuttle-run').underway).toBeNull()
    }
  })

  test('uten oksygen: 2 ATP, og NADH fra glykolysen er brukt opp av laktatdehydrogenase', () => {
    const result = walk(ANAEROBIC)
    expect(result.totals).toEqual({ atp: 2, nadh: 0, fadh2: 0, co2: 0 })
    expect(at(result.steps, 'lactate-dehydrogenase').pool).toEqual({ lactate: 2 })
  })

  test('ATP-syntase gjør bærerne om, og cellene flytter seg: 30 (+26), NADH −8, FADH₂ −4', () => {
    const synthase = at(walk(G3P).steps, 'atp-synthase')
    expect(synthase.delta).toEqual({ atp: 26, nadh: -8, fadh2: -4, co2: 0 })
    expect(synthase.cash.map((cash) => cashTermText(graph, cash))).toEqual([
      '2 NADH × 2,5 = +5',
      '6 NADH × 2,5 = +15',
      '2 FADH₂ × 1,5 = +3',
      '2 QH₂ × 1,5 = +3',
    ])
  })

  test('summen leddet ut etter kilde: 30 = −2 + 4 + 2 + 5 + 15 + 3 + 3', () => {
    const result = walk(G3P)
    const terms = atpTerms(glucose, result)
    expect(terms.map((term) => [term.source, term.metabolite, term.amount])).toEqual([
      ['glykolysen', 'atp', -2],
      ['glykolysen', 'atp', 4],
      ['sitronsyresyklusen', 'gtp', 2],
      ['PDH', 'nadh', 5],
      ['sitronsyresyklusen', 'nadh', 15],
      ['sitronsyresyklusen', 'fadh2', 3],
      ['glykolysen', 'ubiquinol', 3],
    ])
    expect(
      sumText(
        result.totals.atp,
        terms.map((term) => term.amount),
      ),
    ).toBe('30 = −2 + 4 + 2 + 5 + 15 + 3 + 3')
    const ma = walk(MA)
    expect(
      sumText(
        ma.totals.atp,
        atpTerms(glucose, ma).map((t) => t.amount),
      ),
    ).toBe('32 = −2 + 4 + 2 + 5 + 15 + 5 + 3')
  })

  test('«verdt N ATP» underveis: åpne bærere regnet om med skyttelen som gjelder', () => {
    // NADH i cytosol er verdt det skyttelen gjør det om til: 1,5 (QH₂) eller 2,5 (NADH i matriks)
    const values = (choices: Choices) =>
      carrierValues(graph, glucose, choices, ratesOf(graph, glucose)).find(
        (rule) => rule.pattern === 'nadh@cytosol',
      )?.value
    expect(values(G3P)).toBe(1.5)
    expect(values(MA)).toBe(2.5)
    // etter ringen er alt regnet med: det samme som summen til slutt
    expect(at(walk(G3P).steps, 'malate-dehydrogenase').worth).toBe(30)
    expect(at(walk(MA).steps, 'malate-dehydrogenase').worth).toBe(32)
    expect(at(walk(G3P).steps, 'pyruvate-kinase').worth).toBe(5)
  })

  test('kjedetrinnene fører ingenting, men går for antall bærere', () => {
    const { steps } = walk(G3P)
    for (const id of ['complex-i', 'complex-iii', 'complex-iv', 'complex-ii']) {
      expect(at(steps, id).delta, id).toEqual({ atp: 0, nadh: 0, fadh2: 0, co2: 0 })
    }
    expect(at(steps, 'complex-i').pairs).toBe(8)
    expect(at(steps, 'complex-iii').pairs).toBe(12)
    expect(at(steps, 'complex-ii').pairs).toBe(2)
  })

  test('H⁺ per bærer leses fra reaksjonene: 4 + 4 + 2 = 10 og 0 + 4 + 2 = 6', () => {
    const pumped = glucose.pumped!
    const nadh = protonTerms(graph, 'oxphos', pumped).map((t) => t.count)
    const fadh2 = protonTerms(graph, 'oxphos-succinate', pumped).map((t) => t.count)
    expect(nadh).toEqual([4, 4, 2])
    expect(fadh2).toEqual([0, 4, 2])
    expect(sumText(10, nadh)).toBe('10 = 4 + 4 + 2')
    expect(sumText(6, fadh2)).toBe('6 = 0 + 4 + 2')
  })
})

describe('det reiseloggen viser', () => {
  const indexOf = (steps: readonly StepRun[], id: string) =>
    steps.findIndex((step) => step.entry.id === id)

  test('«Dette steget» ved ATP-syntasen: bærerne slått sammen, 8 NADH × 2,5 = +20', () => {
    const synthase = at(walk(G3P).steps, 'atp-synthase')
    expect(mergeCash(synthase.cash).map((cash) => cashTermText(graph, cash))).toEqual([
      '8 NADH × 2,5 = +20',
      '2 FADH₂ × 1,5 = +3',
      '2 QH₂ × 1,5 = +3',
    ])
    // de opprinnelige leddene er urørt
    expect(synthase.cash).toHaveLength(4)
  })

  test('hvert ledd vet hvilken reaksjon det kom fra', () => {
    const gapdh = at(walk(G3P).steps, 'gapdh')
    expect(gapdh.terms.every((term) => term.reaction === 'gapdh')).toBe(true)
  })

  test('småskriften i cellene: 2 ATP + 2 GTP, 2 cytosol · 8 matriks, 2 FADH₂ + 2 QH₂', () => {
    const result = walk(G3P)
    const split = (id: string, row: string) =>
      rowSplit(glucose, result, at(result.steps, id), row).map((part) => [
        part.metabolite ?? part.compartment ?? (part.settled ? 'settled' : ''),
        part.amount,
      ])
    expect(split('malate-dehydrogenase', 'atp')).toEqual([
      ['atp', 2],
      ['gtp', 2],
    ])
    expect(split('malate-dehydrogenase', 'nadh')).toEqual([
      ['cytosol', 2],
      ['matrix', 8],
    ])
    // NADH bare i cytosol: én del, uten nullen for matriks
    expect(split('gapdh', 'nadh')).toEqual([['cytosol', 2]])
    expect(split('shuttle-run', 'fadh2')).toEqual([
      ['fadh2', 2],
      ['ubiquinol', 2],
    ])
    // ett stoff i bare ett kompartment (CO₂): ingen småskrift
    expect(split('malate-dehydrogenase', 'co2')).toEqual([])
    // ved ATP-syntasen: det trinnene ga, og det bærerne ga
    expect(split('atp-synthase', 'atp')).toEqual([
      ['atp', 2],
      ['gtp', 2],
      ['settled', 26],
    ])
    expect(rowSettled(glucose, result, indexOf(result.steps, 'atp-synthase'), 'nadh')).toBe(true)
    expect(rowSettled(glucose, result, indexOf(result.steps, 'complex-iv'), 'nadh')).toBe(false)
  })

  test('× 2 vises der bassenget blir to like molekyler: ved triosefosfatisomerase', () => {
    const result = walk(G3P)
    const doubled = result.steps
      .map((_, i) => [result.steps[i].entry.id, doublingAt(result, i)] as const)
      .filter(([, d]) => d !== null)
    expect(doubled).toEqual([
      ['triose-phosphate-isomerase', { metabolite: 'glyceraldehyde-3-phosphate', count: 2 }],
    ])
  })

  test('«Verdt N ATP»: åpne bærere, og NADH i cytosol regnet med skyttelen til man velger', () => {
    const before = walk({ oxygen: 'aerobic' })
    const note = worthNote(
      graph,
      glucose,
      { oxygen: 'aerobic' },
      at(before.steps, 'pyruvate-kinase'),
    )
    expect(note).toEqual({
      worth: 5,
      open: true,
      provisional: { choice: 'shuttle', option: 'g3p' },
    })
    const chosen = worthNote(graph, glucose, G3P, at(walk(G3P).steps, 'pyruvate-kinase'))
    expect(chosen.provisional).toBeNull()
    expect(worthNote(graph, glucose, G3P, at(walk(G3P).steps, 'pfk1')).open).toBe(false)
    expect(worthNote(graph, glucose, G3P, at(walk(G3P).steps, 'sum-aerobic')).open).toBe(false)
  })

  test('regnestykket så langt: ett ledd per enzym med gangetall, gruppert etter etappe', () => {
    const result = walk(G3P)
    const math = mathSoFar(glucose, result, indexOf(result.steps, 'pyruvate-kinase'))
    expect(math.stages.map((group) => group.stage.id)).toEqual(['invest', 'payoff'])
    const atp = (stage: number) =>
      math.stages[stage].rows
        .find((row) => row.row.key === 'atp')
        ?.terms.map((t) => [t.reaction, t.perRun, t.times])
    expect(atp(0)).toEqual([
      ['hexokinase', -1, 1],
      ['pfk1', -1, 1],
    ])
    expect(atp(1)).toEqual([
      ['phosphoglycerate-kinase', 1, 2],
      ['pyruvate-kinase', 1, 2],
    ])
    expect(math.stages[1].rows.map((row) => [row.row.key, row.sum])).toEqual([
      ['atp', 4],
      ['nadh', 2],
    ])
    expect(math.cash).toEqual([])
    const all = mathSoFar(glucose, result, result.steps.length - 1)
    expect(all.cash.reduce((sum, cash) => sum + cash.amount, 0)).toBe(26)
  })

  test('tabellen etter kilde: 30 = −2 + 4 + 2 + 5 + 15 + 3 + 3, med skyttelen nevnt', () => {
    const result = walk(G3P)
    const rows = sourceRows(glucose, result, G3P)
    expect(rows.map((row) => [row.kind, row.source, row.metabolite, row.amount, row.via])).toEqual([
      ['direct', 'glykolysen', 'atp', -2, null],
      ['direct', 'glykolysen', 'atp', 4, null],
      ['direct', 'sitronsyresyklusen', 'gtp', 2, null],
      ['cash', 'PDH', 'nadh', 5, null],
      ['cash', 'sitronsyresyklusen', 'nadh', 15, null],
      ['cash', 'sitronsyresyklusen', 'fadh2', 3, null],
      ['cash', 'glykolysen', 'ubiquinol', 3, 'glycerol-3-phosphate-shuttle'],
    ])
    expect(rows.map((row) => row.stage?.id ?? null).slice(0, 3)).toEqual([
      'invest',
      'payoff',
      'tca',
    ])
    expect(rows[0].amounts).toEqual([-1, -1])
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(30)
    const ma = walk(MA)
    const maRows = sourceRows(glucose, ma, MA)
    expect(
      maRows.filter((row) => row.via).map((row) => [row.source, row.metabolite, row.count]),
    ).toEqual([['glykolysen', 'nadh', 2]])
    expect(maRows.find((row) => row.source === 'PDH')?.via).toBeNull()
    expect(maRows.reduce((sum, row) => sum + row.amount, 0)).toBe(32)
  })

  test('summen med hvert alternativ: skyttelen 30 eller 32, oksygen 30 eller 2', () => {
    expect(optionTotals(graph, glucose, G3P, 'shuttle')).toEqual([
      { option: 'g3p', total: 30 },
      { option: 'ma', total: 32 },
    ])
    expect(optionTotals(graph, glucose, {}, 'oxygen')).toEqual([
      { option: 'aerobic', total: 30 },
      { option: 'anaerobic', total: 2 },
    ])
  })

  test('kontrollene som hører til der man er', () => {
    const route = routeOf(graph, glucose, G3P)
    const ids = (upto: number) => checksFor(graph, glucose, route, upto).map((c) => c.id)
    const index = (id: string) => route.findIndex((entry) => entry.id === id)
    expect(ids(index('pfk1'))).toEqual([])
    expect(ids(index('pyruvate-kinase'))).toEqual(['glycolysis'])
    expect(ids(index('malate-dehydrogenase'))).toEqual(['glycolysis', 'acetyl'])
    expect(ids(route.length - 1)).toEqual(['glycolysis', 'acetyl', 'g3p', 'ma'])
    const anaerobic = routeOf(graph, glucose, ANAEROBIC)
    expect(checksFor(graph, glucose, anaerobic, anaerobic.length - 1).map((c) => c.id)).toEqual([
      'glycolysis',
      'anaerobic',
    ])
  })

  test('tidslinjen: etappene som felt, valg som Y, regnskapet som Σ, stiplet uten valg', () => {
    const segments = stageSegments(routeOf(graph, glucose))
    expect(segments.map((s) => [s.stage.id, s.kind, s.number, s.count])).toEqual([
      ['blood', 'stage', 1, 2],
      ['invest', 'stage', 2, 5],
      ['payoff', 'stage', 3, 5],
      ['fork', 'choice', null, 1],
      ['mito', 'stage', 4, 2],
      ['tca', 'stage', 5, 8],
      ['chain', 'stage', 6, 7],
      ['atp', 'stage', 7, 2],
      ['sum', 'summary', null, 1],
    ])
    expect(segments.filter((s) => s.provisional).map((s) => s.stage.id)).toEqual([
      'mito',
      'tca',
      'chain',
      'atp',
      'sum',
    ])
    expect(stageSegments(routeOf(graph, glucose, G3P)).some((s) => s.provisional)).toBe(false)
  })

  test('reaksjonen og veien til hvert trinn (for kartet)', () => {
    const route = routeOf(graph, glucose, G3P)
    const find = (id: string) => route.find((entry) => entry.id === id)!
    expect(reactionOf(find('pfk1'))).toBe('pfk1')
    expect(reactionOf(find('oxygen'))).toBeNull()
    expect(pathwayOfEntry(glucose, G3P, find('pfk1'))).toBe('glycolysis')
    expect(pathwayOfEntry(glucose, G3P, find('complex-ii'))).toBe('oxphos-succinate')
    expect(pathwayOfEntry(glucose, G3P, find('shuttle-run'))).toBe('glycerol-3-phosphate-shuttle')
    expect(
      pathwayOfEntry(
        glucose,
        MA,
        routeOf(graph, glucose, MA).find((e) => e.id === 'shuttle-run')!,
      ),
    ).toBe('malate-aspartate-shuttle')
  })

  test('valget ved pyruvat og skyttelvalget har et forhåndsvalg', () => {
    const presets = glucose.stages
      .flatMap((stage) => stage.steps)
      .filter((step) => 'kind' in step && step.kind === 'choice')
      .map((step) => ('preset' in step ? [step.id, step.preset] : []))
    expect(presets).toEqual([
      ['oxygen', 'aerobic'],
      ['shuttle', 'g3p'],
    ])
  })
})

describe('merkene «ikke fra forelesning» og «trinn n av m»', () => {
  test('32 (malat-aspartat) er merket som appens utregning, 30 og 2 er ikke', () => {
    expect(totalLecture(glucose, MA)).toBe(false)
    expect(totalLecture(glucose, G3P)).toBeUndefined()
    expect(totalLecture(glucose, ANAEROBIC)).toBeUndefined()
    // Ved skyttelvalget før noe er valgt: summen for hvert alternativ.
    expect(totalLecture(glucose, { oxygen: 'aerobic' }, 'shuttle', 'ma')).toBe(false)
    expect(totalLecture(glucose, { oxygen: 'aerobic' }, 'shuttle', 'g3p')).toBeUndefined()
    expect(runChecks(graph, glucose).find((check) => check.id === 'ma')?.lecture).toBe(false)
    expect(glucose.pumped?.lecture).toBe(false)
  })

  test('«trinn n av m» bare der hele veien står i reisen', () => {
    const route = routeOf(graph, glucose, G3P)
    const whole = (id: string) => wholePathwayInRoute(graph, glucose, G3P, route, id)
    expect(whole('glycolysis')).toBe(true)
    expect(whole('tca-cycle')).toBe(true)
    expect(whole('oxphos')).toBe(true)
    // Fosfattranslokasen er ikke med, og kompleks II står alene i veien fra suksinat.
    expect(whole('atp-synthesis')).toBe(false)
    expect(whole('oxphos-succinate')).toBe(false)
  })
})

describe('kortreglene (INTEGRATION.md 7.4)', () => {
  test('halve koeffisienter som brøk: ½ oksygen', () => {
    expect(formatCoefficient(0.5)).toBe('½ ')
    expect(formatCoefficient(1.5)).toBe('1½ ')
    expect(formatCoefficient(1)).toBe('')
    expect(formatCoefficient(2)).toBe('2 ')
    const complexIv = graph.reactions.get('complex-iv')!
    expect(complexIv.participants.some((p) => p.n === 0.5)).toBe(true)
  })

  test('transportører og ATP-syntasen er ikke «irreversibel»', () => {
    const kind = (id: string) => reactionKind(graph.reactions.get(id)!)
    expect(kind('pyruvate-carrier')).toBe('transport')
    expect(kind('adp-atp-translocase')).toBe('transport')
    expect(kind('atp-synthase')).toBe('driven')
    expect(kind('pfk1')).toBe('irreversible')
    expect(kind('aldolase')).toBe('reversible')
  })
})

describe('skjemaet for reise nummer to (palmitat)', () => {
  /** En liten reise med ett veitrinn og det som ellers trengs, som YAML. */
  const file = (step: string, extra = '') =>
    [
      'id: test',
      'title: T',
      'start: { metabolite: fatty-acid, count: 1, as: palmitate }',
      'ledger:',
      '  - { key: atp, label: ATP, from: [atp], minus: [{ metabolite: amp, basis: fatty-acid-activation-two-atp }] }',
      'rates: {}',
      'stages:',
      '  - id: a',
      '    title: A',
      '    short: A',
      '    practice: false',
      '    steps:',
      '      - { id: pick, kind: choice, at: pyruvate, title: V, options: [{ id: x, label: X, pathway: glycerol-3-phosphate-shuttle }, { id: y, label: Y, pathway: malate-aspartate-shuttle }] }',
      `      - ${step}`,
      extra,
    ].join('\n')
  const problemsOf = (step: string, extra = '') =>
    parseJourneys({ 'content/journeys/test.yaml': file(step, extra) }, graph).problems

  test('godtar et veitrinn fra et valg og en fast vei', () => {
    expect(problemsOf('{ id: s, kind: pathway, from: pick, per: nadh@cytosol }')).toEqual([])
    expect(
      problemsOf(
        '{ id: s, kind: pathway, pathway: beta-oxidation, unfold: true, per: fatty-acyl-coa@matrix, inner: { thiolase: { aside: Tekst., ask: Spørsmål?, lecture: true } } }',
      ),
    ).toEqual([])
  })

  test('avviser blandingene, hver på sitt felt', () => {
    const at = (field: string) => `stages[0].steps[1].${field}`
    for (const [bad, field] of [
      [
        '{ id: s, kind: pathway, pathway: beta-oxidation, unfold: true, expand: b, per: fatty-acyl-coa@matrix }',
        'expand',
      ],
      ['{ id: s, kind: pathway, pathway: beta-oxidation, per: fatty-acyl-coa@matrix }', 'unfold'],
      ['{ id: s, kind: pathway, from: pick, unfold: true, per: nadh@cytosol }', 'unfold'],
      [
        '{ id: s, kind: pathway, from: pick, pathway: beta-oxidation, unfold: true, per: nadh@cytosol }',
        'from',
      ],
      ['{ id: s, kind: pathway, per: nadh@cytosol }', 'from'],
      [
        '{ id: s, kind: transport, title: T, link: carriers, lead: { pathway: beta-oxidation, to: nadh@matrix } }',
        'lead',
      ],
      ['{ reaction: monoacylglycerol-lipase, follow: fatty-acid, thenLink: atp-out }', 'follow'],
      ['{ reaction: monoacylglycerol-lipase, follow: fatty-acid, fromLink: glut }', 'follow'],
    ]) {
      expect(
        problemsOf(bad).map((problem) => problem.path),
        bad,
      ).toEqual([at(field)])
    }
  })

  test('et stoff som trekkes fra, kan ikke også stå under `from` eller to ganger', () => {
    const withLedger = (ledger: string) =>
      parseJourneys(
        {
          'content/journeys/test.yaml': file('{ reaction: hexokinase }').replace(
            /ledger:\n {2}- \{[^\n]*\n/,
            `ledger:\n${ledger}\n`,
          ),
        },
        graph,
      ).problems.map((problem) => problem.path)
    const amp = '{ metabolite: amp, basis: fatty-acid-activation-two-atp }'
    // Samme rad: AMP både lagt til og trukket fra.
    expect(withLedger(`  - { key: atp, label: ATP, from: [atp, amp], minus: [${amp}] }`)).toEqual([
      'ledger[0].minus[0].metabolite',
    ])
    // En annen rad: NADH trukket fra ATP og ført i sin egen rad.
    expect(
      withLedger(
        [
          '  - { key: atp, label: ATP, from: [atp], minus: [{ metabolite: nadh, basis: fatty-acid-activation-two-atp }] }',
          '  - { key: nadh, label: NADH, from: [nadh] }',
        ].join('\n'),
      ),
    ).toEqual(['ledger[0].minus[0].metabolite'])
    // To ganger under `minus`.
    expect(
      withLedger(`  - { key: atp, label: ATP, from: [atp], minus: [${amp}, ${amp}] }`),
    ).toEqual(['ledger[0].minus[0].metabolite', 'ledger[0].minus[1].metabolite'])
    // Som i palmitatreisen: godtas.
    expect(withLedger(`  - { key: atp, label: ATP, from: [atp, gtp], minus: [${amp}] }`)).toEqual(
      [],
    )
  })

  test('kontrollerer veien, `inner`, `lead`, `follow`, `minus` og `start.as` mot innholdet', () => {
    const paths = (step: string) => problemsOf(step).map((problem) => problem.path)
    expect(
      paths('{ id: s, kind: pathway, pathway: no-such-way, unfold: true, per: fatty-acyl-coa }'),
    ).toContain('stages[0].steps[1].pathway')
    expect(
      paths(
        '{ id: s, kind: pathway, pathway: beta-oxidation, unfold: true, per: fatty-acyl-coa, inner: { hexokinase: {} } }',
      ),
    ).toContain('stages[0].steps[1].inner.hexokinase')
    expect(
      paths('{ id: s, kind: transport, title: T, lead: { pathway: nope, to: no-such-thing } }'),
    ).toEqual(
      expect.arrayContaining(['stages[0].steps[1].lead.pathway', 'stages[0].steps[1].lead.to']),
    )
    expect(paths('{ reaction: monoacylglycerol-lipase, follow: fatty-acid }')).toEqual([])
    expect(paths('{ reaction: monoacylglycerol-lipase, follow: pyruvate }')).toContain(
      'stages[0].steps[1].follow',
    )
    const broken = file('{ reaction: hexokinase }')
      .replace('basis: fatty-acid-activation-two-atp', 'basis: no-such-fact')
      .replace('as: palmitate', 'as: no-such-thing')
    const found = parseJourneys({ 'content/journeys/test.yaml': broken }, graph).problems.map(
      (problem) => problem.path,
    )
    expect(found).toEqual(expect.arrayContaining(['ledger[0].minus[0].basis', 'start.as']))
  })

  test('standardverdiene: practice sann, minus tom, unfold usann', () => {
    expect(glucose.stages.every((stage) => stage.practice)).toBe(true)
    expect(glucose.ledger.every((row) => row.minus.length === 0)).toBe(true)
    const shuttle = glucose.stages
      .flatMap((stage) => stage.steps)
      .find((s) => stepId(s) === 'shuttle-run')
    expect(shuttle && 'unfold' in shuttle && shuttle.unfold).toBe(false)
  })

  test('postTermText skriver et ledd fra `minus` i radens stoff', () => {
    expect(
      postTermText(graph, {
        row: 'atp',
        reaction: 'acyl-coa-synthetase',
        metabolite: 'amp',
        compartment: 'cytosol',
        perRun: -1,
        times: 7,
        amount: -7,
        as: 'atp',
      }),
    ).toBe('−1 ATP (AMP) × 7 = −7')
  })

  test('for begge reisene: delingen under en celle går opp i tallet', () => {
    for (const def of journeys) {
      const route = routeOf(graph, def, {})
      const result = run(graph, def, route, {})
      for (const step of result.steps) {
        for (const row of def.ledger) {
          const split = rowSplit(def, result, step, row.key)
          if (split.length === 0) continue
          const sum = split.reduce((total, part) => total + part.amount, 0)
          expect(Math.round(sum * 1e9) / 1e9, `${def.id} ${step.entry.id} ${row.key}`).toBe(
            step.totals[row.key],
          )
        }
      }
    }
  })
})
