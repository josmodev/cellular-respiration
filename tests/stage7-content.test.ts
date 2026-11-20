// Steg 7 i omleggingen (INTEGRATION.md §12 punkt 7): glukoseopptaket som egen reaksjon,
// reisens egne tekster lest mot forelesningene, og restene fra steg 6 (bærerne underveis i
// skyttelen, der markøren venter i «Spør meg først»).
import { describe, expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import { type Choices, routeOf, run, runChecks } from '../src/derive/journey'
import { innerOf, recallMask, stepCamera, stepPaths, waitingPlace } from '../src/derive/journeyMap'
import { computeLayout } from '../src/derive/layout'
import { weekIndex } from '../src/derive/moduleWeeks'
import { JOURNEY_UI } from '../src/map/journey/text'
import { loadJourneys, stepId } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import { buildAreaIndex } from '../src/quiz/areas'
import { generateCards } from '../src/quiz/cards'
import { loadQuiz } from '../src/quiz/load'

const { graph } = loadGraph()
const glucose = loadJourneys(graph).journeys.find((journey) => journey.id === 'glucose')!
const map = computeLayout(graph)
const far = farLayout(graph, map)
const G3P: Choices = { oxygen: 'aerobic', shuttle: 'g3p' }

describe('glukoseopptaket (glucose-uptake)', () => {
  const reaction = graph.reactions.get('glucose-uptake')!

  test('er en transport gjennom GLUT i plasmamembranen, fra ekstracellulærvæsken til cytosol', () => {
    expect(reaction.flags).toEqual(['transport'])
    expect(reaction.compartment).toBe('plasma-membrane')
    expect(reaction.participants).toMatchObject([
      { m: 'glucose', side: 'in', role: 'main', at: 'extracellular' },
      { m: 'glucose', side: 'out', role: 'main', at: 'cytosol' },
    ])
    const enzyme = graph.enzymes.get(reaction.enzyme!)!
    expect(enzyme.kind).toBe('transporter')
    expect(enzyme.name.abbr).toBe('GLUT')
    // Isoformene forelesningene nevner. Vev bare der forelesningen sier det (GLUT4 i fettceller).
    expect(enzyme.isozymes.map((iso) => [iso.id, iso.tissues])).toEqual([
      ['glut1', []],
      ['glut2', []],
      ['glut4', ['adipose']],
    ])
  })

  test('er et utkast med forelesningene som kilder, og reversibiliteten er ikke fra forelesning', () => {
    expect(reaction.review.status).toBe('draft')
    expect(graph.enzymes.get('glucose-transporter')!.review.status).toBe('draft')
    expect(reaction.review.sources.map((ref) => ref.source)).toEqual([
      'lecture-glycolysis',
      'lecture-membrane-transport-2',
      'lecture-membrane-transport-1',
      'lecture-lipid-metabolism',
    ])
    for (const ref of reaction.review.sources) expect(ref.loc, ref.source).toMatch(/^s\. \d/)
    expect(reaction.reversibleInLecture).toBe(false)
    expect(reaction.review.note).toContain('Ikke fra forelesning: at GLUT2')
  })

  test('hører til moduluke 13 og markeres i moduluke 11 som transport', () => {
    const index = weekIndex(graph)
    expect(index.reactions.get('glucose-uptake')?.primary).toBe(13)
    expect(graph.pathways.get('membrane-transport')?.status).toBe('active')
  })

  test('er tegnet der reisens GLUT-stopp sto: gjennom plasmamembranen over glukose', () => {
    const edge = map.edges.find((e) => e.reaction === 'glucose-uptake')!
    expect(edge.from).toBe('glucose@extracellular')
    expect(edge.to).toBe('glucose')
    expect([edge.start.x, edge.end.x]).toEqual([1800, 1800])
    expect(edge.start.y).toBeLessThan(358)
    expect(edge.end.y).toBeGreaterThan(358)
    expect(edge.protein?.membrane).toBe('plasma-membrane')
    expect(Math.abs((edge.protein?.y ?? 0) - 358)).toBeLessThan(10)
    // Etappen fra blodet ender ved stasjonen over membranen.
    const link = far.links.find((l) => l.id === 'glut')!
    expect([link.from, link.to]).toEqual(['glucose@blood', 'glucose@extracellular'])
  })

  test('Øv: to kort om transportøren, og kortet «hvor i cellen» for membrantransport er utelatt', () => {
    const { content } = loadQuiz()
    const cards = generateCards(graph, buildAreaIndex(graph, content.areas))
    const ids = cards.map((card) => card.id)
    expect(ids.filter((id) => id.includes('glucose-uptake')).sort()).toEqual([
      'card:enzyme-of:glucose-uptake',
      'card:reaction-of:glucose-uptake',
    ])
    expect(ids).not.toContain('card:compartment-pathway:membrane-transport')
    // En transportør katalyserer ikke, og formene er isoformer, ikke isoenzymer.
    const byId = new Map(cards.map((card) => [card.id, card]))
    const reactionOf = byId.get('card:reaction-of:glucose-uptake')!
    expect(reactionOf.front).toMatch(/^Hvilket trinn står .*GLUT.* for\?$/u)
    const enzymeOf = byId.get('card:enzyme-of:glucose-uptake')!
    expect(enzymeOf.back.join(' ')).toMatch(/Isoformer av glukosetransportør/u)
    expect(JSON.stringify([reactionOf, enzymeOf])).not.toMatch(/katalyserer|Isoenzym/u)
  })
})

describe('reisen med glukoseopptaket', () => {
  test('kontrolltallene er uendret: 2, 10, 30, 32 og 2', () => {
    expect(runChecks(graph, glucose).map((check) => [check.id, check.value, check.ok])).toEqual([
      ['glycolysis', 2, true],
      ['acetyl', 10, true],
      ['g3p', 30, true],
      ['ma', 32, true],
      ['anaerobic', 2, true],
    ])
  })

  test('opptaket endrer ikke regnskapet, og glukosen går videre til heksokinase', () => {
    const route = routeOf(graph, glucose, G3P)
    const result = run(graph, glucose, route, G3P)
    const at = route.findIndex((entry) => entry.id === 'glut')
    expect(at).toBe(1)
    expect(result.steps[at].times).toBe(1)
    expect(Object.values(result.steps[at].delta).every((n) => n === 0)).toBe(true)
    expect(result.stalled).toEqual([])
  })

  test('trinnene med egne tekster har tatt stilling til om tekstene er fra forelesningen', () => {
    for (const stage of glucose.stages) {
      for (const step of stage.steps) {
        // Sluttregnskapet har bare en overskrift: tallene kommer fra regnskapet.
        const own =
          ('kind' in step && step.kind !== 'summary' && 'title' in step) ||
          ('reaction' in step && (step.aside !== undefined || step.ask !== undefined))
        if (own) expect(step.lecture, stepId(step)).toBeDefined()
      }
    }
    // Startteksten («kommer med blodet til cellen») er reisens egen fortelling.
    const start = glucose.stages[0].steps[0]
    expect('lecture' in start && start.lecture).toBe(false)
  })
})

describe('rester fra steg 6', () => {
  test('teksten om bærerne underveis: flertall og entall, og skille etter «Verdt …»', () => {
    expect(JOURNEY_UI.underway('2', 'NADH', 'cytosol', 'malat-aspartat-skyttelen')).toBe(
      'De 2 NADH fra cytosol er underveis i malat-aspartat-skyttelen. De er regnet med i verdien, men står ikke i cellene ennå.',
    )
    expect(JOURNEY_UI.underway('1', 'NADH', 'cytosol', 'skyttelen')).toMatch(
      /^Det ene NADH fra cytosol er underveis i skyttelen\. Det er regnet med/,
    )
    expect(JOURNEY_UI.worthTail.endsWith('.')).toBe(true)
  })

  test('«Spør meg først»: markøren venter ved starten av trinnet når ruten hopper', () => {
    const route = routeOf(graph, glucose, G3P)
    const paths = stepPaths(graph, map, far, glucose, G3P, route)
    const at = (id: string) => route.findIndex((entry) => entry.id === id)
    const wait = (i: number, phone: boolean) =>
      waitingPlace(
        map,
        paths[i - 1],
        paths[i],
        stepCamera(paths[i], route[i].step ?? innerOf(route[i]), phone).box,
      )
    // ATP-syntasen kommer etter kompleks II, som slutter utenfor bildet: markøren venter ved
    // starten av ATP-syntasens bane, inne i bildet kameraet rammer inn.
    const atp = at('atp-synthase')
    const place = wait(atp, false)!
    expect(place).not.toBeNull()
    expect(Math.hypot(place.x - paths[atp].from.x, place.y - paths[atp].from.y)).toBeLessThan(2)
    expect(place.key).not.toBe(paths[atp - 1].to.key)
    // Banen begynner et annet sted enn der trinnet før sluttet, men i bildet: markøren står.
    for (const id of ['triose-phosphate-isomerase', 'citrate-synthase', 'complex-i']) {
      expect(wait(at(id), false), id).toBeNull()
      expect(wait(at(id), true), id).toBeNull()
    }
  })

  test('«Spør meg først»: listen over trinn der markøren flyttes, i alle ruter', () => {
    const moved = new Set<string>()
    for (const choices of [G3P, { oxygen: 'aerobic', shuttle: 'ma' }, { oxygen: 'anaerobic' }]) {
      const route = routeOf(graph, glucose, choices)
      const paths = stepPaths(graph, map, far, glucose, choices, route)
      for (let i = 1; i < paths.length; i++) {
        for (const phone of [false, true]) {
          const box = stepCamera(paths[i], route[i].step ?? innerOf(route[i]), phone).box
          if (waitingPlace(map, paths[i - 1], paths[i], box)) moved.add(route[i].id)
        }
      }
    }
    // Begge viser et tegn (e⁻, H⁺), så markøren viser ikke et karbontall den ikke har ennå.
    expect([...moved].sort()).toEqual(['atp-synthase', 'complex-ii'])
  })

  test('«Spør meg først»: stasjonen markøren venter ved, står med navn', () => {
    const route = routeOf(graph, glucose, G3P)
    const paths = stepPaths(graph, map, far, glucose, G3P, route)
    const atp = route.findIndex((entry) => entry.id === 'atp-synthase')
    const place = waitingPlace(
      map,
      paths[atp - 1],
      paths[atp],
      stepCamera(paths[atp], route[atp].step ?? null, false).box,
    )!
    expect(paths[atp].nodes).toContain(place.key)
    expect(recallMask(paths, atp)!.nodes).toContain(place.key)
    expect(recallMask(paths, atp, place)!.nodes).not.toContain(place.key)
  })
})
