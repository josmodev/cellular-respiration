// «Følg et molekyl» på kartet (src/derive/journeyMap.ts): banene, markøren, sporet og
// kameraet regnet ut fra den ekte layouten, uten nettleser.
import { describe, expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import { type Choices, doublingAt, routeOf, run, stageSegments } from '../src/derive/journey'
import {
  CAMERA_K,
  CAMERA_PAD,
  choiceSigns,
  markerOf,
  markerSide,
  routeMarks,
  stageMarks,
  stepCamera,
  stepPaths,
  trailOf,
} from '../src/derive/journeyMap'
import { computeLayout, pathWalker } from '../src/derive/layout'
import { checkJourney, loadJourneys } from '../src/model/journey'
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

const carbon = (n: number) => `${n} C`

function scene(choices: Choices) {
  const route = routeOf(graph, glucose, choices)
  const paths = stepPaths(graph, map, far, glucose, choices, route)
  const result = run(graph, glucose, route, choices)
  return { route, paths, result }
}

describe('banene på kartet', () => {
  for (const [name, choices] of Object.entries(ROUTES)) {
    test(`hvert trinn har en plass på kartet (${name})`, () => {
      const { route, paths } = scene(choices)
      expect(paths).toHaveLength(route.length)
      for (const [i, path] of paths.entries()) {
        const entry = route[i]
        const step = entry.step
        // Ingen trinn faller tilbake til forrige sted: alle har sin egen plass.
        expect(path.to.key, entry.id).not.toBe('')
        expect(path.frame.length, entry.id).toBeGreaterThan(0)
        const placeOnly =
          step && 'kind' in step && ['place', 'choice', 'summary'].includes(step.kind)
        if (placeOnly) {
          expect(path.d, entry.id).toBe('')
          continue
        }
        // Reaksjonene, etappene og skyttelen har en bane markøren kan gå langs.
        expect(path.d, entry.id).not.toBe('')
        const walker = pathWalker(path.d)
        expect(walker.length, entry.id).toBeGreaterThan(0)
        const start = walker.at(0)
        expect(Math.hypot(start.x - path.from.x, start.y - path.from.y), entry.id).toBeLessThan(1)
        // Markøren ender der banen ender: ved stasjonen den står ved etterpå.
        const end = walker.at(walker.length)
        expect(Math.hypot(end.x - path.to.x, end.y - path.to.y), entry.id).toBeLessThan(1)
      }
    })
  }

  test('reaksjonstrinnene går langs sin egen kant og ender ved produktet', () => {
    const { paths } = scene(ROUTES.g3p)
    const pfk = paths.find((path) => path.id === 'pfk1')!
    const edge = map.edges.find((e) => e.reaction === 'pfk1')!
    expect(pfk.d).toBe(edge.d)
    expect(pfk.to.key).toBe(edge.to)
    const end = pathWalker(pfk.d).at(Infinity)
    expect(Math.hypot(end.x - pfk.to.x, end.y - pfk.to.y)).toBeLessThan(1)
  })

  test('glukose kommer fra blodet langs etappen glut, og ATP går ut langs atp-out', () => {
    const { paths } = scene(ROUTES.g3p)
    const start = paths[0]
    expect(start.to.key).toBe('glucose@blood')
    // Glukoseopptaket er reaksjonen: etappen fra blodet (fromLink) og så GLUT-trinnet.
    const glut = paths.find((path) => path.id === 'glut')!
    expect(glut.reaction).toBe('glucose-uptake')
    expect(glut.links).toEqual(['glut'])
    expect(glut.to.key).toBe('glucose')
    expect(glut.nodes).toEqual(expect.arrayContaining(['glucose@blood', 'glucose@extracellular']))
    // Markøren starter i blodet, der forrige trinn sluttet, og banen går helt til glukose i
    // cytosol.
    expect(glut.from.x).toBeCloseTo(start.to.x, 0)
    expect(glut.from.y).toBeCloseTo(start.to.y, 0)
    const end = pathWalker(glut.d).at(Infinity)
    expect(Math.hypot(end.x - glut.to.x, end.y - glut.to.y)).toBeLessThan(1)
    const out = paths.find((path) => path.id === 'adp-atp-translocase')!
    expect(out.links).toEqual(['atp-out'])
    expect(out.to.key).toBe('atp@cytosol')
    expect(paths.at(-1)!.to.key).toBe('atp@cytosol')
  })

  test('ledestreken til kjeden er etappen carriers, ikke en reaksjon', () => {
    const { paths } = scene(ROUTES.g3p)
    const carriers = paths.find((path) => path.id === 'carriers')!
    expect(carriers.reaction).toBeNull()
    expect(carriers.reactions).toEqual([])
    expect(carriers.links).toEqual(['carriers'])
  })

  test('uten oksygen ender ruten i laktat', () => {
    const { route, paths } = scene(ROUTES.anaerobic)
    expect(route.at(-1)!.id).toBe('sum-anaerobic')
    expect(paths.at(-1)!.to.key.split('@')[0]).toBe('lactate')
    expect(paths.at(-2)!.reaction).toBe('lactate-dehydrogenase')
    expect(paths.at(-2)!.to.key.split('@')[0]).toBe('lactate')
  })

  test('skyttelen leverer elektronene der ledestreken ender, kompleks II ved sin egen kant', () => {
    expect(scene(ROUTES.g3p).paths.find((p) => p.id === 'shuttle-run')!.to.key).toBe(
      'ubiquinol@imm',
    )
    expect(scene(ROUTES.ma).paths.find((p) => p.id === 'shuttle-run')!.to.key).toBe('nadh@matrix')
    const ii = scene(ROUTES.g3p).paths.find((p) => p.id === 'complex-ii')!
    const edge = map.edges.find((e) => e.reaction === 'complex-ii')!
    expect([ii.to.x, ii.to.y]).toEqual([edge.end.x, edge.end.y])
  })

  test('skyttelen tegnes med veiens egne kanter', () => {
    for (const shuttle of ['g3p', 'ma']) {
      const { paths } = scene(ROUTES[shuttle])
      const step = paths.find((path) => path.id === 'shuttle-run')!
      expect(step.reactions.length, shuttle).toBeGreaterThan(0)
      for (const id of step.reactions) {
        expect(map.edges.find((edge) => edge.reaction === id)?.pathway, shuttle).toBe(
          step.pathways[0],
        )
      }
    }
  })
})

describe('markøren', () => {
  test('viser karbontallet, og ×2 kommer når det er to G3P (triosefosfatisomerase)', () => {
    const { route, paths, result } = scene(ROUTES.g3p)
    const faces = route.map((entry, i) => [entry.id, markerOf(graph, result, i, paths[i], carbon)])
    const face = (id: string) =>
      faces.find(([step]) => step === id)![1] as ReturnType<typeof markerOf>
    expect(face('start')).toEqual({ text: '6 C', count: null })
    expect(face('pfk1')).toEqual({ text: '6 C', count: null })
    expect(face('aldolase').count).toBeNull()
    // Samme trinn som kortet sier «× 2: nå er det 2 like molekyler G3P i omløp» ved.
    expect(face('triose-phosphate-isomerase')).toEqual({ text: '3 C', count: 2 })
    expect(face('gapdh')).toEqual({ text: '3 C', count: 2 })
    expect(face('oxygen')).toEqual({ text: '3 C', count: 2 })
    expect(face('pyruvate-dehydrogenase')).toEqual({ text: '2 C', count: 2 })
    expect(face('complex-i')).toEqual({ text: 'e⁻', count: null })
    expect(face('atp-synthase')).toEqual({ text: 'H⁺', count: null })
    expect(face('sum-aerobic')).toEqual({ text: 'ATP', count: null })
    const first = faces.findIndex(([, f]) => (f as ReturnType<typeof markerOf>).count !== null)
    expect(route[first].id).toBe('triose-phosphate-isomerase')
    const tpi = route.findIndex((entry) => entry.id === 'triose-phosphate-isomerase')
    expect(doublingAt(result, tpi)?.count).toBe(2)
  })

  test('uten oksygen: laktat ×2, og ingen ×2 på regnskapet', () => {
    const { route, paths, result } = scene(ROUTES.anaerobic)
    const i = route.findIndex((entry) => entry.id === 'lactate-dehydrogenase')
    expect(markerOf(graph, result, i, paths[i], carbon)).toEqual({ text: '3 C', count: 2 })
    const end = route.length - 1
    expect(markerOf(graph, result, end, paths[end], carbon)).toEqual({ text: '3 C', count: null })
  })

  test('står på motsatt side av stasjonens navn', () => {
    expect(markerSide('E')).toEqual({ x: -1, y: 0 })
    expect(markerSide('SW')).toEqual({ x: 1, y: 0 })
    expect(markerSide('N')).toEqual({ x: 0, y: 1 })
    expect(markerSide('S')).toEqual({ x: 0, y: -1 })
  })

  test('peker ikke inn mot kanten trinnet kom langs (der enzymnavnet står)', () => {
    const at = { x: 0, y: 0 }
    // Navnet står til venstre, kanten kom fra høyre og litt nedenfra: ikke høyre, ikke venstre.
    const side = markerSide('W', { x: 100, y: 60 }, at)
    expect(side).toEqual({ x: 0, y: -1 })
    // Kanten kom ovenfra: den vanlige siden (motsatt navnet) peker ikke mot den og står.
    expect(markerSide('E', { x: 0, y: -100 }, at)).toEqual({ x: -1, y: 0 })
    // Alle trinn på ruten: markøren står aldri på samme side som stasjonens navn.
    const { paths } = scene(ROUTES.g3p)
    for (const path of paths) {
      const s = markerSide(path.to.label, path.from, path.to)
      const plain = markerSide(path.to.label)
      expect(s.x * plain.x + s.y * plain.y).toBeGreaterThan(-0.01)
    }
  })
})

describe('sporet, nedtoningen og skiltene', () => {
  test('tilbakelagt, gjeldende og resten deler ruten mellom seg', () => {
    const { paths } = scene(ROUTES.g3p)
    const i = paths.findIndex((path) => path.id === 'gapdh')
    const trail = trailOf(paths, i)
    expect(trail.now).toBe(paths[i].d)
    expect(trail.done).toContain(paths[i - 1].d)
    expect(trail.done).not.toContain(paths[i].d)
    expect(trail.next).toContain(paths[i + 1].d)
    expect(trailOf(paths, 0).done).toBe('')
    expect(trailOf(paths, paths.length - 1).next).toBe('')
  })

  test('nivået «celle» viser bare det tilbakelagte som står der (ikke skyttelens kanter)', () => {
    const { paths } = scene(ROUTES.g3p)
    const end = trailOf(paths, paths.length - 1)
    const shuttle = paths.find((path) => path.id === 'shuttle-run')!
    const pfk = paths.find((path) => path.id === 'pfk1')!
    expect(end.done).toContain(shuttle.d)
    expect(end.doneFar).not.toContain(shuttle.d)
    expect(end.doneFar).toContain(pfk.d)
    expect(far.routes.some((route) => route.d.includes(pfk.d))).toBe(true)
  })

  test('grenen til det andre produktet hører til trinnets spor (aldolase: DHAP)', () => {
    const { paths } = scene(ROUTES.g3p)
    const i = paths.findIndex((path) => path.id === 'aldolase')
    const branches = map.edges.find((edge) => edge.reaction === 'aldolase')!.branches
    expect(branches.length).toBeGreaterThan(0)
    const trail = trailOf(paths, i)
    for (const branch of branches) {
      expect(trail.now).toContain(branch.d)
      expect(trailOf(paths, i + 1).done).toContain(branch.d)
    }
  })

  test('nedtoningen holder hele ruten oppe og ingenting annet', () => {
    const { paths } = scene(ROUTES.anaerobic)
    const marks = routeMarks(map, paths)
    expect(marks.reactions.has('pfk1')).toBe(true)
    expect(marks.reactions.has('lactate-dehydrogenase')).toBe(true)
    expect(marks.reactions.has('pyruvate-dehydrogenase')).toBe(false)
    expect(marks.nodes.has('glucose@blood')).toBe(true)
    expect(marks.pathways.has('membrane-transport')).toBe(true)
  })

  test('veivalget ved pyruvat har to skilt og to stiplede forhåndsvisninger', () => {
    const { route } = scene(ROUTES.none)
    const step = route.find((entry) => entry.id === 'oxygen')!.step
    const signs = choiceSigns(map, glucose, {}, step)
    expect(signs.map((sign) => [sign.key, sign.option, sign.current, sign.chosen])).toEqual([
      ['A', 'aerobic', true, false],
      ['B', 'anaerobic', false, false],
    ])
    expect(signs.every((sign) => sign.preview !== '')).toBe(true)
    // Når valget er gjort, står bare det valgte stiplet.
    const made = choiceSigns(map, glucose, { oxygen: 'anaerobic' }, step)
    expect(made.map((sign) => sign.preview !== '')).toEqual([false, true])
    expect(made[1].chosen).toBe(true)
  })

  test('etappetallene står der reisefilen sier, ferdig, gjeldende eller foran', () => {
    const { route } = scene(ROUTES.g3p)
    const i = route.findIndex((entry) => entry.id === 'pfk1')
    const marks = stageMarks(stageSegments(route), i)
    expect(marks.map((mark) => [mark.stage, mark.number, mark.state])).toEqual([
      ['blood', 1, 'done'],
      ['invest', 2, 'current'],
      ['payoff', 3, 'todo'],
      ['mito', 4, 'todo'],
      ['tca', 5, 'todo'],
      ['chain', 6, 'todo'],
      ['atp', 7, 'todo'],
    ])
    expect(route[marks[1].start].id).toBe('hexokinase')
  })
})

describe('kameraet', () => {
  test('rammer inn endene av trinnet med luft, eller boksen i reisefilen', () => {
    const { route, paths } = scene(ROUTES.g3p)
    const i = route.findIndex((entry) => entry.id === 'pfk1')
    const camera = stepCamera(paths[i], route[i].step, false)
    const edge = map.edges.find((e) => e.reaction === 'pfk1')!
    expect(camera.maxK).toBe(CAMERA_K.max)
    expect(camera.box.x).toBeCloseTo(Math.min(edge.start.x, edge.end.x) - CAMERA_PAD.wide)
    const phone = stepCamera(paths[i], route[i].step, true)
    expect(phone.box.w).toBeLessThan(camera.box.w)

    const choice = route.findIndex((entry) => entry.id === 'oxygen')
    expect(stepCamera(paths[choice], route[choice].step, false).box).toEqual({
      x: 1380,
      y: 2600,
      w: 2060,
      h: 520,
    })
    expect(stepCamera(paths[choice], route[choice].step, true).box.w).toBe(1120)

    const end = route.length - 1
    expect(stepCamera(paths[end], route[end].step, false).maxK).toBe(CAMERA_K.summary)
    const glut = route.findIndex((entry) => entry.id === 'glut')
    expect(stepCamera(paths[glut], route[glut].step, false).maxK).toBe(CAMERA_K.atom)
  })
})

describe('reisefilen mot kartet', () => {
  test('en etappe som ikke står i layout/world.yaml, gir en feil', () => {
    const broken = structuredClone(glucose)
    const step = broken.stages[0].steps[1]
    if (!('reaction' in step)) throw new Error('ventet glucose-uptake')
    step.fromLink = 'finnes-ikke'
    const chain = broken.stages.findIndex((s) => s.id === 'chain')
    const carriers = broken.stages[chain].steps[0]
    if (!('kind' in carriers) || carriers.kind !== 'transport') throw new Error('ventet carriers')
    carriers.link = 'finnes-ikke'
    const paths = checkJourney(broken, graph).map((problem) => problem.path)
    expect(paths).toContain('stages[0].steps[1].fromLink')
    expect(paths).toContain(`stages[${chain}].steps[0].link`)
  })

  test('`inner` på skyttelen nevner bare trinn i skyttlene, og «må kunne» som finnes', () => {
    expect(checkJourney(glucose, graph)).toEqual([])
    const broken = structuredClone(glucose)
    const stage = broken.stages.findIndex((s) => s.id === 'chain')
    const at = broken.stages[stage].steps.findIndex((s) => 'kind' in s && s.kind === 'pathway')
    const step = broken.stages[stage].steps[at]
    if (!('kind' in step) || step.kind !== 'pathway') throw new Error('ventet shuttle-run')
    step.inner = { ...step.inner, pfk1: { token: false }, 'malate-dehydrogenase': { know: [99] } }
    const paths = checkJourney(broken, graph).map((problem) => problem.path)
    const base = `stages[${stage}].steps[${at}].inner`
    expect(paths).toContain(`${base}.pfk1`)
    expect(paths).toContain(`${base}.malate-dehydrogenase.know[0]`)
  })
})
