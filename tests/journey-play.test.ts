// Avspilling, «Spør meg først» og skyttelen steg for steg (src/derive/journeyPlay.ts), og
// det kartet gjør med dem (src/derive/journeyMap.ts): rene funksjoner.
import { describe, expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import { type Choices, pathwayOfEntry, routeOf, run } from '../src/derive/journey'
import { markerOf, markerSide, recallMask, stepPaths, trailOf } from '../src/derive/journeyMap'
import {
  asksFirst,
  nextSpeed,
  PLAY_BASE_MS,
  PLAY_PER_WORD_MS,
  PLAY_SPEEDS,
  playDelay,
  playStopsAt,
  stepAfterSwitch,
  switchOf,
  wordCount,
} from '../src/derive/journeyPlay'
import { computeLayout } from '../src/derive/layout'
import { loadJourneys, switchesOf } from '../src/model/journey'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const glucose = loadJourneys(graph).journeys.find((journey) => journey.id === 'glucose')!
const map = computeLayout(graph)
const far = farLayout(graph, map)
const G3P: Choices = { oxygen: 'aerobic', shuttle: 'g3p' }
const MA: Choices = { oxygen: 'aerobic', shuttle: 'ma' }
const STEPS = new Set(['shuttle-steps'])

describe('farten og ventetiden', () => {
  test('fartsknappen går 0,75× → 1× → 1,5× → 2× → 0,75×', () => {
    expect(PLAY_SPEEDS).toEqual([0.75, 1, 1.5, 2])
    expect(nextSpeed(0.75)).toBe(1)
    expect(nextSpeed(1)).toBe(1.5)
    expect(nextSpeed(1.5)).toBe(2)
    expect(nextSpeed(2)).toBe(0.75)
    expect(nextSpeed(3)).toBe(1)
  })

  test('2,4 s pluss 0,17 s per ord, delt på farten', () => {
    expect(wordCount('  Glukose får en  fosfatgruppe ')).toBe(4)
    expect(wordCount(null)).toBe(0)
    expect(playDelay('a b c d', 1)).toBe(PLAY_BASE_MS + 4 * PLAY_PER_WORD_MS)
    expect(playDelay('a b c d', 2)).toBe((2400 + 4 * 170) / 2)
    expect(playDelay('', 0.75)).toBe(3200)
    // Ugyldig fart regnes som 1×.
    expect(playDelay('', 0)).toBe(2400)
  })
})

describe('hvor avspillingen stopper, og hva som spørres om', () => {
  test('ved et veivalg som ikke er tatt og på siste trinn, ellers ikke', () => {
    const route = routeOf(graph, glucose, {})
    const none = () => false
    const oxygen = route.findIndex((entry) => entry.id === 'oxygen')
    expect(playStopsAt(route, oxygen, none)).toBe(true)
    expect(playStopsAt(route, oxygen, (id) => id === 'oxygen')).toBe(false)
    expect(playStopsAt(route, 0, none)).toBe(false)
    expect(playStopsAt(route, route.length - 1, none)).toBe(true)
    expect(playStopsAt(route, route.length + 3, none)).toBe(true)
  })

  test('«Spør meg først» spør før reaksjonstrinn, også i skyttelen steg for steg', () => {
    const route = routeOf(graph, glucose, G3P, STEPS)
    const ids = (pred: (i: number) => boolean) =>
      route.filter((_, i) => pred(i)).map((entry) => entry.id)
    const asked = ids((i) => asksFirst(route[i]))
    expect(asked).toContain('pfk1')
    expect(asked).toContain('complex-i')
    expect(asked).toContain('shuttle-run/glycerol-3-phosphate-dehydrogenase-cytosolic')
    // Glukoseopptaket er et vanlig reaksjonstrinn (GLUT) og spørres om som de andre.
    expect(asked).toContain('glut')
    for (const id of ['start', 'oxygen', 'carriers', 'shuttle', 'sum-aerobic']) {
      expect(asked).not.toContain(id)
    }
    // Veien som ett trinn spørres ikke om: den er en oversikt, ikke ett enzym.
    const whole = routeOf(graph, glucose, G3P)
    expect(asksFirst(whole.find((entry) => entry.id === 'shuttle-run'))).toBe(false)
    expect(asksFirst(null)).toBe(false)
  })
})

describe('skyttelen steg for steg', () => {
  test('bryteren står i reisen, og hører til skyttelen og trinnene i den', () => {
    expect(switchesOf(glucose)).toEqual(['shuttle-steps'])
    const whole = routeOf(graph, glucose, G3P)
    const steps = routeOf(graph, glucose, G3P, STEPS)
    expect(switchOf(whole.find((entry) => entry.id === 'shuttle-run'))).toBe('shuttle-steps')
    expect(switchOf(steps.find((entry) => entry.sub))).toBe('shuttle-steps')
    expect(switchOf(whole.find((entry) => entry.id === 'pfk1'))).toBeNull()
    expect(switchOf(null)).toBeNull()
  })

  test('på: fra veien til dens første trinn; av: fra et trinn i veien til veien', () => {
    for (const choices of [G3P, MA]) {
      const whole = routeOf(graph, glucose, choices)
      const steps = routeOf(graph, glucose, choices, STEPS)
      const run = whole.find((entry) => entry.id === 'shuttle-run')!
      const first = steps.find((entry) => entry.sub)!
      expect(stepAfterSwitch(run, steps, true)).toBe(first.id)
      const last = steps.filter((entry) => entry.sub).at(-1)!
      expect(stepAfterSwitch(last, whole, false)).toBe('shuttle-run')
      // Andre steder blir man stående.
      const pfk = whole.find((entry) => entry.id === 'pfk1')!
      expect(stepAfterSwitch(pfk, steps, true)).toBe('pfk1')
      expect(stepAfterSwitch(null, steps, true)).toBe(steps[0].id)
    }
  })

  test('«Verdt N ATP» står stille inne i skyttelen, og sluttsummen er den samme (30 og 32)', () => {
    for (const [choices, total] of [
      [G3P, 30],
      [MA, 32],
    ] as const) {
      const whole = run(graph, glucose, routeOf(graph, glucose, choices), choices)
      const route = routeOf(graph, glucose, choices, STEPS)
      const steps = run(graph, glucose, route, choices)
      expect(steps.totals).toEqual(whole.totals)
      expect(steps.totals.atp).toBe(total)
      const inside = steps.steps.filter((step) => step.entry.sub)
      expect(inside.length).toBeGreaterThan(1)
      const before = steps.steps[steps.steps.indexOf(inside[0]) - 1].worth
      for (const step of inside) expect(step.worth).toBe(before)
      const afterWhole = whole.steps.find((step) => step.entry.id === 'shuttle-run')!
      expect(inside.at(-1)!.totals).toEqual(afterWhole.totals)
    }
  })
})

describe('kartet under «Spør meg først» og skyttelen steg for steg', () => {
  test('blankt: kanten og det trinnet danner, ikke stasjonen markøren venter ved', () => {
    const route = routeOf(graph, glucose, G3P)
    const paths = stepPaths(graph, map, far, glucose, G3P, route)
    const i = route.findIndex((entry) => entry.id === 'pfk1')
    const mask = recallMask(paths, i)!
    expect(mask.reaction).toBe('pfk1')
    expect(mask.nodes).not.toContain(paths[i - 1].to.key)
    expect(mask.nodes).toContain(paths[i].to.key)
    expect(recallMask(paths, paths.length + 1)).toBeNull()
  })

  test('markøren viser e⁻ i skyttelen steg for steg, som i skyttelen som ett trinn', () => {
    const route = routeOf(graph, glucose, G3P, STEPS)
    const paths = stepPaths(graph, map, far, glucose, G3P, route)
    const result = run(graph, glucose, route, G3P)
    route.forEach((entry, i) => {
      if (!entry.sub) return
      expect(markerOf(graph, result, i, paths[i], (n) => `${n} C`).text).toBe('e⁻')
    })
  })

  test('skyttelen steg for steg: e⁻ til det trinnet leverer, så karbonskjelettet tilbake', () => {
    const faces = (choices: Choices) => {
      const route = routeOf(graph, glucose, choices, STEPS)
      const paths = stepPaths(graph, map, far, glucose, choices, route)
      const result = run(graph, glucose, route, choices)
      return route.flatMap((entry, i) =>
        entry.sub
          ? [
              {
                reaction: entry.sub.reaction,
                text: markerOf(graph, result, i, paths[i], (n) => `${n} C`).text,
                to: paths[i].to.key,
                path: paths[i],
              },
            ]
          : [],
      )
    }
    // Glyserol-3-fosfat: trinn 2 ender ved QH₂ i kjeden (ledestreken), ikke ved DHAP.
    const g3p = faces(G3P)
    expect(g3p.map((f) => f.text)).toEqual(['e⁻', 'e⁻'])
    expect(g3p[1].to).toBe('ubiquinol@imm')
    // Malat-aspartat: trinn 3 ender ved NADH i matriks, og returen viser karbontallet.
    const ma = faces(MA)
    expect(ma.map((f) => f.reaction)).toEqual([
      'malate-dehydrogenase-cytosolic',
      'malate-alpha-ketoglutarate-antiporter',
      'malate-dehydrogenase',
      'aspartate-aminotransferase-mitochondrial',
      'glutamate-aspartate-antiporter',
      'aspartate-aminotransferase-cytosolic',
    ])
    expect(ma.slice(0, 3).map((f) => f.text)).toEqual(['e⁻', 'e⁻', 'e⁻'])
    expect(ma[2].to).toBe('nadh@matrix')
    for (const face of ma.slice(3)) {
      const carbons = graph.metabolites.get(face.to.split('@')[0])?.carbons
      expect(carbons).toBeDefined()
      expect(face.text).toBe(`${carbons} C`)
    }
  })

  test('trinn 3 i malat-aspartat-skyttelen går langs skyttelens egen strek, ikke i ringen', () => {
    const route = routeOf(graph, glucose, MA, STEPS)
    const paths = stepPaths(graph, map, far, glucose, MA, route)
    const i = route.findIndex((entry) => entry.sub?.reaction === 'malate-dehydrogenase')
    const link = map.links.find(
      (l) => l.owner === 'malate-aspartate-shuttle' && l.reaction === 'malate-dehydrogenase',
    )!
    const ring = map.edges.find((edge) => edge.reaction === 'malate-dehydrogenase')!
    expect(ring.pathway).not.toBe('malate-aspartate-shuttle')
    expect(paths[i].d.startsWith(`M ${link.x1} ${link.y1}`)).toBe(true)
    expect(paths[i].d).not.toContain(ring.d)
    // Kameraet rammer inn skyttelen: ingen punkter fra ringen.
    for (const p of paths[i].frame) {
      expect(Math.hypot(p.x - ring.mid.x, p.y - ring.mid.y)).toBeGreaterThan(300)
    }
  })

  test('mens spørsmålet venter: kopiene i produktenden og veiene foran står blanke', () => {
    const route = routeOf(graph, glucose, G3P, STEPS)
    const paths = stepPaths(graph, map, far, glucose, G3P, route)
    const i = route.findIndex(
      (entry) => entry.sub?.reaction === 'glycerol-3-phosphate-dehydrogenase-mitochondrial',
    )
    const mask = recallMask(paths, i)!
    // DHAP og QH₂ er kopier i skyttelen: begge blanke, og stasjonen QH₂ i kjeden.
    expect(mask.ghosts.length).toBeGreaterThanOrEqual(2)
    expect(mask.nodes).toContain('ubiquinol@imm')
    // Ved pyruvatkinase: veien etter (oksidativ dekarboksylering av pyruvat) står blank,
    // glykolysen (som ruten alt har gått i) står.
    const plain = routeOf(graph, glucose, G3P)
    const plainPaths = stepPaths(graph, map, far, glucose, G3P, plain)
    const pk = plain.findIndex((entry) => entry.id === 'pyruvate-kinase')
    const pkMask = recallMask(plainPaths, pk)!
    expect(pkMask.pathways).toContain('pyruvate-oxidation')
    expect(pkMask.pathways).not.toContain('glycolysis')
  })

  test('nivået «celle»: skyttelen er hele linjen til NADH-skyttlene, ikke en stubbe', () => {
    for (const choices of [G3P, MA]) {
      const route = routeOf(graph, glucose, choices)
      const paths = stepPaths(graph, map, far, glucose, choices, route)
      const shuttle = paths.find((path) => path.id === 'shuttle-run')!
      const entry = route.find((e) => e.id === 'shuttle-run')!
      const pathway = pathwayOfEntry(glucose, choices, entry)!
      const line = far.routes.find((r) => !r.mainline && r.d !== '' && r.members.includes(pathway))
      expect(line).toBeDefined()
      expect(shuttle.farD).toBe(line!.d)
      // Steg for steg: samme linje ved hvert trinn i skyttelen.
      const steps = routeOf(graph, glucose, choices, STEPS)
      const stepped = stepPaths(graph, map, far, glucose, choices, steps)
      for (const [i, entry] of steps.entries()) {
        if (entry.sub) expect(stepped[i].farD).toBe(line!.d)
      }
      expect(trailOf(paths, paths.length - 1).doneFar).toContain(line!.d)
    }
  })

  test('markøren unngår enzymnavnet når det står der kanten ikke går (kompleks II)', () => {
    const at = { x: 0, y: 0 }
    // Navnet til høyre, kanten kom fra venstre, enzymnavnet står over: ned.
    expect(markerSide('E', { x: -100, y: 0 }, at, { x: -10, y: -40 })).toEqual({ x: 0, y: 1 })
    // Uten enzymnavn: den første siden på tvers (opp), som før.
    expect(markerSide('E', { x: -100, y: 0 }, at)).toEqual({ x: 0, y: -1 })
    // Bare enzymnavnet å unngå, og den vanlige siden peker ikke mot det: den vanlige.
    expect(markerSide('E', undefined, at, { x: 40, y: 0 })).toEqual({ x: -1, y: 0 })
  })
})
