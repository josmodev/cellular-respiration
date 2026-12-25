// Reise nummer to: én palmitat fra fettvevet til ATP (content/journeys/palmitate.yaml).
// Regnskapet, kontrollene, banene på kartet, kameraet og koblingen til øvingen, regnet ut
// fra det ekte innholdet. Tallene i forventningene er forelesningens tabell for palmitat
// (β-oksidasjon s. 15), ikke noe motoren har skrevet inn.
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import {
  atpTerms,
  doublingAt,
  mathSoFar,
  perNameOf,
  postTermText,
  routeOf,
  rowSplit,
  run,
  runChecks,
  sourceRows,
  type StepRun,
  totalLecture,
  worthNote,
} from '../src/derive/journey'
import { markerOf, stepCamera, stepPaths } from '../src/derive/journeyMap'
import { computeLayout } from '../src/derive/layout'
import { LOD_LIMITS } from '../src/map/lod'
import JourneyLedger from '../src/map/journey/JourneyLedger.svelte'
import JourneyLog from '../src/map/journey/JourneyLog.svelte'
import JourneySummary from '../src/map/journey/JourneySummary.svelte'
import { loadJourneys, stepId } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { stageAreaAt, stageEndArea } from '../src/quiz/journeyLink'
import { themePathways } from '../src/quiz/practiceContext'
import { journeyStageFor, stairOfArea } from '../src/quiz/practiceStart'
import { buildStairs } from '../src/quiz/stair'
import { app } from '../src/store/app.svelte'
import { journey as store } from '../src/store/journey.svelte'

const { graph } = loadGraph()
const { journeys, problems } = loadJourneys(graph)
const palmitate = journeys.find((journey) => journey.id === 'palmitate')!
const route = routeOf(graph, palmitate, {})
const result = run(graph, palmitate, route, {})
const map = computeLayout(graph)
const far = farLayout(graph, map)
const paths = stepPaths(graph, map, far, palmitate, {}, route)

function at(id: string): StepRun {
  const step = result.steps.find((candidate) => candidate.entry.id === id)
  if (!step) throw new Error(`fant ikke trinnet ${id}`)
  return step
}
const indexOf = (id: string) => route.findIndex((entry) => entry.id === id)

describe('reisefilen', () => {
  test('leses uten feil, er utkast og kommer etter glukose', () => {
    expect(problems).toEqual([])
    expect(palmitate.review.status).toBe('draft')
    expect(journeys.map((journey) => journey.id)).toEqual([
      'glucose',
      'palmitate',
      'alanine',
      'protein',
    ])
  })

  test('regnskapet er per palmitat, ikke per fettsyre', () => {
    expect(palmitate.start.metabolite).toBe('fatty-acid')
    expect(perNameOf(graph, palmitate)).toBe(graph.metabolites.get('palmitate')!.name.nb)
  })

  test('ruten har 33 steg, og ingen trinn står fast', () => {
    expect(route).toHaveLength(33)
    expect(result.stalled).toEqual([])
    expect(route.every((entry) => !entry.provisional)).toBe(true)
  })

  test('alle trinn med egen tekst har lecture satt', () => {
    for (const stage of palmitate.stages) {
      for (const step of stage.steps) {
        const own =
          ('text' in step && step.text) ||
          ('aside' in step && step.aside) ||
          ('ask' in step && step.ask) ||
          ('note' in step && step.note)
        if (own) expect(step.lecture, stepId(step)).toBeTypeOf('boolean')
        if ('kind' in step && step.kind === 'pathway') {
          for (const [id, inner] of Object.entries(step.inner ?? {})) {
            if (inner.aside || inner.ask) expect(inner.lecture, id).toBeTypeOf('boolean')
          }
        }
      }
    }
  })
})

describe('kontrollene', () => {
  const checks = runChecks(graph, palmitate)

  test('alle ni er grønne', () => {
    expect(checks.map((check) => [check.id, check.value])).toEqual([
      ['activation', -2],
      ['beta-fadh2', 7],
      ['beta-nadh', 7],
      ['acetyl', 10],
      ['gtp', 8],
      ['nadh', 31],
      ['fadh2', 15],
      ['palmitate', 106],
      ['co2', 16],
    ])
    for (const check of checks) expect(check.ok, check.id).toBe(true)
  })

  test('hver kontroll står i sin egen enhet', () => {
    const units = Object.fromEntries(checks.map((check) => [check.id, check.unit]))
    expect(units).toEqual({
      activation: 'ATP',
      'beta-fadh2': 'FADH₂',
      'beta-nadh': 'NADH',
      acetyl: 'ATP',
      gtp: 'ATP',
      nadh: 'NADH',
      fadh2: 'FADH₂',
      palmitate: 'ATP',
      co2: 'CO₂',
    })
  })

  test('summen er forelesningens, også når CO₂-kontrollen står først', () => {
    expect(totalLecture(palmitate, {})).toBe(true)
    const co2 = palmitate.checks.find((check) => check.id === 'co2')!
    const moved = {
      ...palmitate,
      checks: [co2, ...palmitate.checks.filter((check) => check !== co2)],
    }
    expect(totalLecture(moved, {})).toBe(true)
  })
})

describe('regnskapet trinn for trinn', () => {
  test('lipasene fører ingenting', () => {
    for (const id of [
      'adipose-triglyceride-lipase',
      'hormone-sensitive-lipase',
      'monoacylglycerol-lipase',
    ]) {
      expect(at(id).terms, id).toEqual([])
      expect(at(id).times, id).toBe(0)
    }
  })

  test('aktiveringen: −2 i ATP-raden, og leddet fra AMP skrives i ATP', () => {
    const step = at('acyl-coa-synthetase')
    expect(step.totals.atp).toBe(-2)
    const amp = step.terms.find((term) => term.metabolite === 'amp')!
    expect(amp).toMatchObject({ row: 'atp', perRun: -1, amount: -1, as: 'atp' })
    expect(postTermText(graph, amp)).toBe('−1 ATP (AMP)')
    // Delingen under tallet går opp i tallet.
    const split = rowSplit(palmitate, result, step, 'atp')
    expect(split.reduce((sum, part) => sum + part.amount, 0)).toBe(-2)
    expect(split.find((part) => part.metabolite === 'amp')?.as).toBe('atp')
    // «Vis regnestykket så langt» viser samme ledd.
    const math = mathSoFar(palmitate, result, indexOf('acyl-coa-synthetase'))
    const terms = math.stages.flatMap((stage) => stage.rows.flatMap((row) => row.terms))
    expect(terms.find((term) => term.metabolite === 'amp')?.as).toBe('atp')
  })

  test('rundene: × 7, 7, 7, 6, 1 fra veien, og én FADH₂ og én NADH per runde', () => {
    const subs = route.filter((entry) => entry.sub?.parent.id === 'beta')
    expect(subs.map((entry) => entry.id)).toEqual([
      'beta/acyl-coa-dehydrogenase',
      'beta/enoyl-coa-hydratase',
      'beta/beta-hydroxyacyl-coa-dehydrogenase',
      'beta/thiolase',
      'beta/thiolase-last-round',
    ])
    const steps = subs.map((entry) => at(entry.id))
    expect(steps.map((step) => step.times)).toEqual([7, 7, 7, 6, 1])
    const rounds = steps[0].times
    const fadh2 = steps.reduce((sum, step) => sum + step.delta.fadh2, 0)
    const nadh = steps.reduce((sum, step) => sum + step.delta.nadh, 0)
    expect(fadh2 / rounds).toBe(1)
    expect(nadh / rounds).toBe(1)
  })

  test('teksten om sju runder og åtte acetyl-CoA stemmer med motoren', () => {
    // Tallene i reisefilens tekst er skrevet for hånd. Endres veien, må teksten endres.
    const beta = palmitate.stages.find((stage) => stage.id === 'beta')!.steps[0]
    const aside = 'inner' in beta ? beta.inner?.['acyl-coa-dehydrogenase']?.aside : undefined
    expect(aside).toMatch(/sju runder/)
    expect(at('beta/acyl-coa-dehydrogenase').times).toBe(7)
    const crossroads = palmitate.stages.find((stage) => stage.id === 'crossroads')!.steps[0]
    expect('text' in crossroads && crossroads.text).toMatch(/åtte acetyl-CoA/)
    expect(at('beta/thiolase-last-round').pool).toEqual({ 'acetyl-coa': 8 })
  })

  test('bassenget har 8 acetyl-CoA og ingen acyl-CoA etter siste runde', () => {
    const amounts = at('beta/thiolase-last-round').amounts
    expect(amounts['acetyl-coa@matrix']).toBe(8)
    expect(Object.keys(amounts).some((key) => key.startsWith('fatty-acyl-coa'))).toBe(false)
  })

  test('«verdt» stiger gjennom β-oksidasjonen og hopper ikke ved CPT-II', () => {
    expect(at('acyl-coa-synthetase').worth).toBe(-2)
    expect(at('cpt2').worth).toBe(-2)
    expect(at('beta/acyl-coa-dehydrogenase').worth).toBe(8.5)
    expect(at('beta/beta-hydroxyacyl-coa-dehydrogenase').worth).toBe(26)
    expect(at('beta/thiolase-last-round').worth).toBe(26)
    expect(at('beta/acyl-coa-dehydrogenase').underway).toBeNull()
    // Ingen åpne bærere er regnet med et valg som ikke er gjort: reisen har ingen valg.
    expect(worthNote(graph, palmitate, {}, at('cpt2')).provisional).toBeNull()
  })

  test('elektronparene: 31 ved kompleks I, 8 ved kompleks II, 46 ved III og IV', () => {
    expect(at('complex-i').pairs).toBe(31)
    expect(at('complex-ii').pairs).toBe(8)
    expect(at('complex-iii').pairs).toBe(46)
    expect(at('complex-iv').pairs).toBe(46)
  })

  test('summen: 106, og tabellen etter kilde går opp uten skyttel', () => {
    expect(result.totals).toEqual({ atp: 106, nadh: 0, fadh2: 0, co2: 16 })
    const rows = sourceRows(palmitate, result)
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(106)
    expect(rows.every((row) => row.via === null)).toBe(true)
    expect(rows.filter((row) => row.kind === 'direct').map((row) => row.metabolite)).toEqual([
      'atp',
      'amp',
      'gtp',
    ])
    expect(atpTerms(palmitate, result).reduce((sum, term) => sum + term.amount, 0)).toBe(106)
  })
})

describe('kartet', () => {
  test('hvert steg har en bane eller et sted', () => {
    expect(paths).toHaveLength(route.length)
    for (const [i, path] of paths.entries()) {
      expect(path.to.key, route[i].id).not.toBe('')
    }
  })

  test('alle reiser: en ledestrek gir en bane, og `follow` ender i stoffet den nevner', () => {
    let seen = 0
    for (const trip of journeys) {
      const tripRoute = routeOf(graph, trip, {})
      const tripPaths = stepPaths(graph, map, far, trip, {}, tripRoute)
      tripRoute.forEach((entry, i) => {
        const step = entry.sub ? null : entry.step
        if (!step) return
        if ('kind' in step && step.kind === 'transport' && step.lead) {
          expect(tripPaths[i].d, `${trip.id}/${entry.id}`).not.toBe('')
          expect(tripPaths[i].to.key, `${trip.id}/${entry.id}`).toBe(step.lead.to)
          seen++
        }
        if ('reaction' in step && step.follow) {
          expect(tripPaths[i].to.key.split('@')[0], `${trip.id}/${entry.id}`).toBe(step.follow)
          seen++
        }
      })
    }
    // nadh-in og fadh2-in (lead), monoacylglyserollipasen og kompleks II (follow), og i
    // aminosyrereisen glutamatdehydrogenase og arginase (follow).
    expect(seen).toBe(6)
  })

  test('markøren følger fettsyren fra monoacylglyserollipasen, ikke glyserolen', () => {
    expect(paths[indexOf('monoacylglycerol-lipase')].to.key).toBe('fatty-acid')
  })

  test('ledestrekene: acetyl-CoA, NADH til kompleks I og FADH₂ til koenzym Q', () => {
    expect(paths[indexOf('beta/thiolase-last-round')].to.key).toBe('acetyl-coa')
    const nadh = paths[indexOf('nadh-in')]
    const fadh2 = paths[indexOf('fadh2-in')]
    expect(nadh.to.key).toBe('nadh@matrix')
    expect(fadh2.to.key).toBe('ubiquinol@imm')
    for (const path of [nadh, fadh2]) {
      expect(path.d).not.toBe('')
      expect(path.farD).toBe('')
    }
  })

  test('markøren viser «2 C ×8» ved siste tiolyse og aldri et negativt antall', () => {
    const last = indexOf('beta/thiolase-last-round')
    expect(markerOf(graph, result, last, paths[last], (n) => `${n} C`)).toEqual({
      text: '2 C',
      count: 8,
    })
    expect(doublingAt(result, last)).toEqual({ metabolite: 'acetyl-coa', count: 8 })
    for (let i = 0; i < route.length; i++) {
      const face = markerOf(graph, result, i, paths[i], (n) => `${n} C`)
      if (face.count !== null) expect(face.count, route[i].id).toBeGreaterThan(1)
    }
    // Midt i rundene er bassenget blandet: ingen «× n» der.
    expect(doublingAt(result, indexOf('beta/thiolase'))).toBeNull()
  })

  test('flagget står ved triacylglyserolet', () => {
    expect(palmitate.flag?.at).toBe('triacylglycerol@cytosol')
    expect(map.nodes.has('triacylglycerol@cytosol')).toBe(true)
  })

  // Den frie delen av kartet på telefon over bunnarket i vanlig høyde, målt i nettleseren:
  // omtrent 378 × 300 piksler på 390 × 844 og 308 × 132 på 320 × 568.
  test('telefon: alle steg unntatt elektronene og regnskapet står i nivået «vei»', () => {
    const spare = new Set(['carriers', 'sum-palmitate'])
    for (const [i, entry] of route.entries()) {
      if (spare.has(entry.id)) continue
      const { box } = stepCamera(paths[i], entry.step ?? entry.sub?.inner ?? null, true)
      for (const [w, h] of [
        [378, 300],
        [308, 132],
      ]) {
        const k = Math.min(w / box.w, h / box.h)
        expect(k, `${entry.id} ${w}×${h}`).toBeGreaterThanOrEqual(LOD_LIMITS.farMid[1])
      }
    }
  })
})

describe('koblingen til øvingen', () => {
  const catalog = loadCatalog()
  const stairs = buildStairs(graph, catalog, null)
  const areaOf = (pathway: string): string | null =>
    catalog.index.ofPathway.get(pathway)?.id ?? null
  const stageFor = (areaId: string) =>
    journeyStageFor(
      graph,
      journeys,
      themePathways(graph, catalog, stairOfArea(stairs, areaId)!.area, null),
    )

  test('fettsyrenedbrytningen åpner palmitatreisen ved aktiveringen', () => {
    expect(stageFor('area-fat')).toEqual({ journey: 'palmitate', step: 'acyl-coa-synthetase' })
  })

  test('lipidtemaet åpner ikke reisen: lipolysen er uten øvingskobling', () => {
    expect(stageFor('area-lipids')).toBeNull()
  })

  test('glukosetemaene åpner fortsatt glukosereisen', () => {
    for (const area of ['area-glycolysis', 'area-pdh-tca', 'area-oxphos']) {
      expect(stageFor(area)?.journey, area).toBe('glucose')
    }
  })

  test('ingen linje til øvingen i lipolyseetappen', () => {
    for (const [i, entry] of route.entries()) {
      if (entry.stage.id !== 'fat') continue
      expect(stageEndArea(route, i, areaOf), entry.id).toBeNull()
      expect(stageAreaAt(route, i, areaOf), entry.id).toBeNull()
    }
    // Etter β-oksidasjonen er fettsyretemaet ferdig.
    expect(stageEndArea(route, indexOf('beta/thiolase-last-round'), areaOf)).toBe('area-fat')
  })
})

describe('kortet for et delsteg i β-oksidasjonen', () => {
  afterEach(() => app.setTrip(null))
  store.attach(graph)

  test('tekst, spørsmål og merking kommer fra `inner`', () => {
    app.setTrip({ id: 'palmitate', step: 'beta/acyl-coa-dehydrogenase', choices: {} })
    const body = render(JourneyLog, { props: { graph, narrow: false } }).body
    expect(body).toContain('sju runder')
    expect(body).toContain('× 7')
    expect(body).toContain('per palmitat')
  })

  test('merkingen følger `inner.lecture`: «Ikke fra forelesning» bare når den er false', () => {
    app.setTrip({ id: 'palmitate', step: 'beta/acyl-coa-dehydrogenase', choices: {} })
    const owner = store.def?.stages
      .flatMap((stage) => stage.steps)
      .find((step) => stepId(step) === 'beta')
    const inner =
      owner && 'kind' in owner && owner.kind === 'pathway'
        ? owner.inner?.['acyl-coa-dehydrogenase']
        : undefined
    expect(inner?.lecture).toBe(true)
    const tags = () =>
      render(JourneyLog, { props: { graph, narrow: false } }).body.split('Ikke fra forelesning')
        .length - 1
    const marked = tags()
    try {
      inner!.lecture = false
      expect(tags()).toBe(marked + 1)
    } finally {
      inner!.lecture = true
    }
  })

  test('spørsmålet fra reisen står på spørsmålskortet', () => {
    app.setTrip({
      id: 'palmitate',
      step: 'beta/thiolase',
      choices: {},
      recall: true,
    })
    expect(store.asking).toBe(true)
    const body = render(JourneyLog, { props: { graph, narrow: false } }).body
    expect(body).toContain('Hva er de to produktene?')
  })

  test('siste tiolyse sier at det nå er 8 like molekyler', () => {
    app.setTrip({ id: 'palmitate', step: 'beta/thiolase-last-round', choices: {} })
    const body = render(JourneyLog, { props: { graph, narrow: false } }).body
    expect(body).toMatch(/Nå er det 8 like molekyler/)
  })
})

describe('teksten i regnskapet', () => {
  afterEach(() => app.setTrip(null))
  store.attach(graph)
  const text = (html: string) =>
    html
      .replace(/<!--[^]*?-->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')

  test('ATP-cellen: skilletegnet følger fortegnet, aldri «+ −»', () => {
    app.setTrip({ id: 'palmitate', step: 'cpt1', choices: {} })
    const early = text(render(JourneyLedger, { props: { graph } }).body)
    expect(early).toContain('−1 ATP − 1 (AMP)')
    app.setTrip({ id: 'palmitate', step: 'adp-atp-translocase', choices: {} })
    const late = text(render(JourneyLedger, { props: { graph } }).body)
    expect(late).toMatch(/−1 ATP \+ 8 GTP − 1 \(AMP\)/)
    expect(late).not.toContain('+ −')
  })

  test('«Vis regnestykket så langt» skriver AMP-leddet i ATP', () => {
    app.setTrip({ id: 'palmitate', step: 'cpt1', choices: {} })
    expect(text(render(JourneyLedger, { props: { graph } }).body)).toMatch(/ATP \(AMP\)/)
  })

  test('sluttkortet skiller radene for aktiveringen: ATP og AMP', () => {
    app.setTrip({ id: 'palmitate', step: 'sum-palmitate', choices: {} })
    const body = text(render(JourneySummary, { props: { graph, title: 'T', headingId: 'h' } }).body)
    expect(body).toContain('Aktiveringen (ATP)')
    expect(body).toContain('Aktiveringen (AMP)')
  })
})
