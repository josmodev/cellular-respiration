// Reise nummer tre: ett alanin fra muskelen til urea (content/journeys/alanine.yaml).
// Regnskapet, kontrollene, banene på kartet, kameraet, «Spør meg først» og koblingen til
// øvingen, regnet ut fra det ekte innholdet. Tallene i forventningene er forelesningens
// (aminosyremetabolisme s. 18, 21 og 22) og appens netto, ikke noe motoren har skrevet inn.
import { describe, expect, test } from 'vitest'
import { farLayout } from '../src/derive/far'
import {
  type Choices,
  perNameOf,
  postTermText,
  routeOf,
  rowSplit,
  run,
  runChecks,
  sourceRows,
  type StepRun,
  totalLecture,
} from '../src/derive/journey'
import { markerOf, stepCamera, stepPaths, timesHiddenOn } from '../src/derive/journeyMap'
import { computeLayout } from '../src/derive/layout'
import { LOD_LIMITS } from '../src/map/lod'
import { type JourneyStep, loadJourneys, parseJourneys, stepId } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { stageAreaAt, stageEndArea } from '../src/quiz/journeyLink'
import { themePathways } from '../src/quiz/practiceContext'
import { journeyStageFor, stairOfArea } from '../src/quiz/practiceStart'
import { buildStairs } from '../src/quiz/stair'
import { getStructure } from '../src/structure/load'

const { graph } = loadGraph()
const { journeys, problems } = loadJourneys(graph)
const alanine = journeys.find((journey) => journey.id === 'alanine')!
const map = computeLayout(graph)
const far = farLayout(graph, map)

const GLUCOSE: Choices = {}
const BURN: Choices = { fate: 'burn' }

function scene(choices: Choices) {
  const route = routeOf(graph, alanine, choices)
  const result = run(graph, alanine, route, choices)
  const paths = stepPaths(graph, map, far, alanine, choices, route)
  return { route, result, paths }
}
const main = scene(GLUCOSE)
const burn = scene(BURN)

function at(id: string, result = main.result): StepRun {
  const step = result.steps.find((candidate) => candidate.entry.id === id)
  if (!step) throw new Error(`fant ikke trinnet ${id}`)
  return step
}
const indexOf = (id: string) => main.route.findIndex((entry) => entry.id === id)

/** Trinnets egne tekster, de «Spør meg først» og «Skjul navn» ikke kan holde tilbake. */
function ownTexts(step: JourneyStep): string[] {
  const out: string[] = []
  if ('title' in step && step.title) out.push(step.title)
  if ('text' in step && step.text) out.push(step.text)
  if ('points' in step) out.push(...(step.points ?? []))
  // På et sted står `aside` rett under teksten, også mens «Spør meg først» venter.
  if ('kind' in step && step.kind === 'place' && step.aside) out.push(step.aside)
  if ('kind' in step && step.kind === 'choice') {
    for (const option of step.options) {
      out.push(option.label, ...(option.sub ? [option.sub] : []))
      if (option.hint) out.push(option.hint)
    }
  }
  return out
}

const enzymeNames = (reaction: string): string[] => {
  const enzyme = graph.enzymes.get(graph.reactions.get(reaction)?.enzyme ?? '')
  return enzyme ? [enzyme.name.nb, ...(enzyme.name.abbr ? [enzyme.name.abbr] : [])] : []
}
const productNames = (reaction: string): string[] =>
  (graph.reactions.get(reaction)?.participants ?? [])
    .filter((p) => p.side === 'out' && p.role === 'main')
    .flatMap((p) => {
      const name = graph.metabolites.get(p.m)?.name
      return name ? [name.nb, ...(name.abbr ? [name.abbr] : [])] : []
    })
const lower = (text: string) => text.toLowerCase()

describe('reisefilen', () => {
  test('leses uten feil, er utkast og kommer etter glukose og fettsyre', () => {
    expect(problems).toEqual([])
    expect(alanine.review.status).toBe('draft')
    expect(journeys.map((journey) => journey.id)).toEqual([
      'glucose',
      'palmitate',
      'alanine',
      'protein',
    ])
  })

  test('`order` bestemmer rekkefølgen i «Følg», så filnavnet; uten feltet kommer reisen sist', () => {
    const file = (id: string, order: string) =>
      `id: ${id}\n${order}title: T\nstart: { metabolite: glucose, count: 1 }\nledger: [{ key: atp, label: ATP, from: [atp] }]\nrates: {}\nstages: [{ id: a, title: A, short: A, steps: [{ reaction: hexokinase }] }]\n`
    const load = parseJourneys(
      {
        'content/journeys/a.yaml': file('a', ''),
        'content/journeys/b.yaml': file('b', 'order: 2\n'),
        'content/journeys/c.yaml': file('c', 'order: 1\n'),
        'content/journeys/d.yaml': file('d', 'order: 2\n'),
        'content/journeys/e.yaml': file('e', ''),
      },
      graph,
    )
    expect(load.problems).toEqual([])
    expect(load.journeys.map((journey) => journey.id)).toEqual(['c', 'b', 'd', 'a', 'e'])
    expect(journeys.map((journey) => journey.order)).toEqual([1, 2, 3, 4])
    const bad = parseJourneys({ 'content/journeys/a.yaml': file('a', 'order: 1.5\n') }, graph)
    expect(bad.problems.map((problem) => problem.path)).toEqual(['order'])
  })

  test('regnskapet er per urea, ikke per alanin', () => {
    expect(alanine.start.metabolite).toBe('alanine')
    expect(perNameOf(graph, alanine)).toBe(graph.metabolites.get('urea')!.name.nb)
  })

  test('ruten har 23 steg med begge valg, og ingen trinn står fast', () => {
    for (const { route, result } of [main, burn, scene({ fate: 'glucose' })]) {
      expect(route).toHaveLength(23)
      expect(result.stalled).toEqual([])
    }
    // Med et valg gjort er ingenting stiplet. Uten står trinnene etter valget stiplet.
    expect(burn.route.every((entry) => !entry.provisional)).toBe(true)
    expect(scene({ fate: 'glucose' }).route.every((entry) => !entry.provisional)).toBe(true)
    expect(main.route.findIndex((entry) => entry.provisional)).toBe(indexOf('fate') + 1)
    expect(main.route.map((entry) => entry.id)).toContain('pyruvate-carboxylase')
    expect(burn.route.map((entry) => entry.id)).toContain('pyruvate-dehydrogenase')
    // Før valget er tatt, går ruten med forhåndsvalget (glukoneogenese).
    expect(
      alanine.stages.flatMap((stage) => stage.steps).find((s) => stepId(s) === 'fate'),
    ).toMatchObject({ preset: 'glucose' })
  })

  test('alle trinn med egen tekst har lecture satt, og de som ikke er fra forelesning', () => {
    const notLecture: string[] = []
    const asideNotLecture: string[] = []
    for (const stage of alanine.stages) {
      for (const step of stage.steps) {
        const own =
          ('text' in step && step.text) ||
          ('aside' in step && step.aside) ||
          ('ask' in step && step.ask) ||
          ('note' in step && step.note)
        if (own) expect(step.lecture, stepId(step)).toBeTypeOf('boolean')
        if (step.lecture === false) notLecture.push(stepId(step))
        if (step.asideLecture === false) {
          expect('aside' in step && step.aside, stepId(step)).toBeTruthy()
          asideNotLecture.push(stepId(step))
        }
      }
    }
    // Ingen trinn er uforelest i sin helhet: det uforeleste står i `aside`, merket for seg.
    expect(notLecture).toEqual([])
    // Opptaket av alanin, glutamat og fumarat inn i mitokondriet, at AMP teller som ett ATP
    // til og den løpende summen, og at det andre glutamatet kommer fra en annen aminosyre.
    expect(asideNotLecture).toEqual([
      'start',
      'glutamate',
      'argininosuccinate-synthetase',
      'fumarate',
      'aspartate-aminotransferase-mitochondrial',
    ])
  })
})

describe('kontrollene', () => {
  const checks = runChecks(graph, alanine)

  test('alle seks er grønne', () => {
    expect(checks.map((check) => [check.id, check.value])).toEqual([
      ['cps', -2],
      ['urea-atp', -4],
      ['nadh', 2],
      ['nadh-atp', 5],
      ['co2', -1],
      ['net', 1],
    ])
    for (const check of checks) expect(check.ok, check.id).toBe(true)
  })

  test('hver kontroll står i sin egen enhet', () => {
    expect(Object.fromEntries(checks.map((check) => [check.id, check.unit]))).toEqual({
      cps: 'ATP',
      'urea-atp': 'ATP',
      nadh: 'NADH',
      'nadh-atp': 'ATP',
      co2: 'CO₂',
      net: 'ATP',
    })
  })

  test('nettotallet er appens utregning, ikke forelesningens', () => {
    expect(alanine.checks.find((check) => check.id === 'net')?.lecture).toBe(false)
    expect(totalLecture(alanine, {})).toBe(false)
  })
})

describe('regnskapet trinn for trinn', () => {
  test('karbonvalget endrer ikke summen', () => {
    expect(main.result.totals).toEqual({ atp: 1, nadh: 0, co2: -1 })
    expect(burn.result.totals).toEqual(main.result.totals)
    for (const [id, result] of [
      ['pyruvate-carrier', main.result],
      ['pyruvate-carboxylase', main.result],
      ['pyruvate-dehydrogenase', burn.result],
    ] as const) {
      expect(at(id, result).terms, id).toEqual([])
      expect(at(id, result).times, id).toBe(0)
    }
  })

  test('ATP: −2 ved karbamylfosfat og −2 ved argininosuksinat, der AMP teller −1', () => {
    expect(at('carbamoyl-phosphate-synthetase-1').delta.atp).toBe(-2)
    const step = at('argininosuccinate-synthetase')
    expect(step.delta.atp).toBe(-2)
    const amp = step.terms.find((term) => term.metabolite === 'amp')!
    expect(amp).toMatchObject({ row: 'atp', perRun: -1, amount: -1, as: 'atp' })
    expect(postTermText(graph, amp)).toBe('−1 ATP (AMP)')
    expect(rowSplit(alanine, main.result, step, 'atp').reduce((sum, p) => sum + p.amount, 0)).toBe(
      -4,
    )
  })

  test('ett NADH fra glutamatdehydrogenase og ett fra malatdehydrogenase', () => {
    expect(at('glutamate-dehydrogenase').delta.nadh).toBe(1)
    expect(at('malate-dehydrogenase').delta.nadh).toBe(1)
    expect(at('atp-synthase').delta).toEqual({ atp: 5, nadh: -2, co2: 0 })
  })

  test('ornitinet føres ikke, og trinnet står ikke fast', () => {
    expect(at('ornithine-import').times).toBe(0)
    expect(at('ornithine-transcarbamoylase').times).toBe(1)
  })

  test('begge nitrogenene kommer til slutt fra glutamat: −1 glutamat, +1 α-ketoglutarat', () => {
    // Det første glutamatet kom fra alaninet, det andre gir aminogruppen til aspartatet.
    expect(at('sum-urea').pool).toEqual({
      pyruvate: 1,
      glutamate: -1,
      'alpha-ketoglutarate': 1,
      urea: 1,
    })
  })

  test('tabellen etter kilde går opp i 1', () => {
    const rows = sourceRows(alanine, main.result, {})
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(1)
  })
})

describe('markøren', () => {
  /**
   * Stoffene i reisen markøren kan stå ved som ikke er tegnet som strukturformel: om de har
   * nitrogen. Strukturformlene (structures/) avgjør for resten.
   */
  const NITROGEN: Record<string, boolean> = { 'alpha-ketoglutarate': false, nadh: false }
  const hasNitrogen = (metabolite: string): boolean | undefined => {
    const structure = getStructure(metabolite)
    return structure ? structure.atoms.some((atom) => atom.el === 'N') : NITROGEN[metabolite]
  }

  test('«N» står bare ved et stoff som har nitrogen', () => {
    for (const { route, result, paths } of [main, burn]) {
      for (const [i, entry] of route.entries()) {
        const face = markerOf(graph, result, i, paths[i], (n) => `${n} C`)
        if (face.text !== 'N') continue
        const metabolite = paths[i].to.key.split('@')[0]
        expect(hasNitrogen(metabolite), `${entry.id}: ${metabolite}`).toBe(true)
      }
    }
  })

  test('etter ALT står markøren ved pyruvat og viser karbontallet', () => {
    const i = indexOf('alanine-aminotransferase')
    expect(main.paths[i].to.key.split('@')[0]).toBe('pyruvate')
    expect(markerOf(graph, main.result, i, main.paths[i], (n) => `${n} C`).text).toBe('3 C')
  })

  // Veiens «×2» ved ALT og glutamatdehydrogenase er per urea (to aminosyrer), mens reisen
  // følger ett alanin. Glukosereisens «×2» i glykolysen stemmer med reisen og står.
  test('veienes «×n» skjules der reisen selv har et annet tall', () => {
    const map = computeLayout(graph)
    expect([...timesHiddenOn(map, main.result)].sort()).toEqual([
      'alanine-aminotransferase',
      'glutamate-dehydrogenase',
    ])
    for (const def of journeys.filter((journey) => journey.id !== 'alanine')) {
      const route = routeOf(graph, def, {})
      expect([...timesHiddenOn(map, run(graph, def, route, {}))], def.id).toEqual([])
    }
  })
})

describe('kartet', () => {
  test('hvert steg har en bane eller et sted, med begge valg', () => {
    for (const { route, paths } of [main, burn]) {
      expect(paths).toHaveLength(route.length)
      for (const [i, path] of paths.entries()) expect(path.to.key, route[i].id).not.toBe('')
    }
  })

  test('markøren følger ammonium fra glutamatdehydrogenase og urea fra arginase', () => {
    expect(main.paths[indexOf('glutamate-dehydrogenase')].to.key.split('@')[0]).toBe('ammonium')
    expect(main.paths[indexOf('arginase')].to.key.split('@')[0]).toBe('urea')
  })

  test('flagget står ved alanin, til høyre for stasjonen', () => {
    expect(alanine.flag).toMatchObject({ at: 'alanine', align: 'right' })
    expect(map.nodes.has('alanine')).toBe(true)
  })

  // Den frie delen av kartet på telefon over bunnarket, som i palmitatreisen: omtrent
  // 378 × 300 piksler på 390 × 844 og 308 × 132 på 320 × 568.
  test('telefon: alle steg unntatt regnskapet står i nivået «vei», med begge valg', () => {
    for (const { route, paths } of [main, burn]) {
      for (const [i, entry] of route.entries()) {
        if (entry.id === 'sum-urea') continue
        const { box } = stepCamera(paths[i], entry.step ?? null, true)
        for (const [w, h] of [
          [378, 300],
          [308, 132],
        ]) {
          const k = Math.min(w / box.w, h / box.h)
          expect(k, `${entry.id} ${w}×${h}`).toBeGreaterThanOrEqual(LOD_LIMITS.farMid[1])
        }
      }
    }
  })
})

describe('«Spør meg først» og «Skjul navn»', () => {
  const route = [...main.route, ...burn.route]
  const reactions = [
    ...new Set(
      route.flatMap((entry) =>
        entry.step && 'reaction' in entry.step ? [entry.step.reaction] : [],
      ),
    ),
  ]
  const allEnzymes = reactions.flatMap(enzymeNames)

  test('et sted eller veivalg nevner ikke enzymet eller produktet i neste trinn', () => {
    for (const { route } of [main, burn]) {
      route.forEach((entry, i) => {
        const step = entry.step
        const next = route[i + 1]?.step
        if (!step || !next || !('kind' in step) || !('reaction' in next)) return
        const texts = ownTexts(step).map(lower)
        for (const name of [...enzymeNames(next.reaction), ...productNames(next.reaction)]) {
          for (const text of texts) expect(text, `${entry.id} → ${name}`).not.toContain(lower(name))
        }
      })
    }
  })

  test('spørsmålet på et reaksjonstrinn nevner ikke enzymet eller produktet', () => {
    for (const entry of route) {
      const step = entry.step
      if (!step || !('reaction' in step) || !step.ask) continue
      for (const name of [...enzymeNames(step.reaction), ...productNames(step.reaction)]) {
        expect(lower(step.ask), `${entry.id}: ${name}`).not.toContain(lower(name))
      }
    }
  })

  test('etappetitler, kortformer, kilder, alternativer og sidetekster nevner ingen enzymer', () => {
    const texts: string[] = []
    for (const stage of alanine.stages) {
      texts.push(stage.title, stage.short, ...(stage.source ? [stage.source] : []))
      for (const step of stage.steps) {
        if ('aside' in step && step.aside) texts.push(step.aside)
        if ('kind' in step && step.kind === 'choice') {
          texts.push(step.title, ...step.options.map((option) => option.label))
        }
      }
    }
    for (const text of texts) {
      for (const name of allEnzymes) expect(text, name).not.toContain(name)
    }
  })
})

/**
 * Det «Spør meg først» ikke kan holde tilbake, mot svarene i reisen (alle reisene):
 *
 *   - etappens tittel, kortform og kilde står i tidslinjen og på kartet mens spørsmålet
 *     venter. De skal ikke nevne et hovedprodukt i etappens egne reaksjonstrinn, eller
 *     kompartmentet trinnene skjer i;
 *   - teksten på et sted eller et veivalg skal ikke nevne enzymet, hovedproduktene eller de
 *     andre substratene i reaksjonstrinnet etter (stoffet markøren står ved, er unntatt).
 *
 * Gir en liste over funn, «reise/etappe eller steg: navn».
 */
/** Ordet står som eget ord i teksten (ikke «urea» i «ureasyklusen»). */
const hasWord = (text: string, word: string): boolean => {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'iu').test(text)
}

function leaksOf(id: string): string[] {
  const def = journeys.find((journey) => journey.id === id)!
  const out = new Set<string>()
  const names = (metabolite: string): string[] => {
    const name = graph.metabolites.get(metabolite)?.name
    return name ? [name.nb, ...(name.abbr ? [name.abbr] : [])] : []
  }
  const compartmentNames = (compartment: string): string[] => {
    const name = graph.compartments.get(compartment)?.name.nb
    if (!name) return []
    return compartment === 'matrix' ? [name, 'matriks'] : [name]
  }
  for (const stage of def.stages) {
    const words = new Set<string>()
    for (const step of stage.steps) {
      if (!('reaction' in step)) continue
      const reaction = graph.reactions.get(step.reaction)
      if (!reaction) continue
      for (const p of reaction.participants) {
        if (p.side === 'out' && p.role === 'main') names(p.m).forEach((n) => words.add(n))
        compartmentNames(p.at ?? reaction.compartment).forEach((n) => words.add(n))
      }
    }
    for (const text of [stage.title, stage.short, ...(stage.source ? [stage.source] : [])]) {
      for (const word of words) {
        if (hasWord(text, word)) out.add(`${id}/${stage.id}: «${text}» nevner ${word}`)
      }
    }
  }
  const choiceSets: Choices[] =
    id === 'glucose'
      ? [
          {},
          { oxygen: 'aerobic', shuttle: 'g3p' },
          { oxygen: 'aerobic', shuttle: 'ma' },
          { oxygen: 'anaerobic' },
        ]
      : id === 'alanine'
        ? [GLUCOSE, BURN]
        : id === 'protein'
          ? [{ destination: 'secretory' }, { destination: 'cytosolic' }]
          : [{}]
  for (const choices of choiceSets) {
    const route = routeOf(graph, def, choices)
    route.forEach((entry, i) => {
      const step = entry.step
      const next = route[i + 1]?.step
      if (!step || !next || !('kind' in step) || !('reaction' in next)) return
      const reaction = graph.reactions.get(next.reaction)
      if (!reaction) return
      // Stoffet markøren står ved (eller følger langs en ledestrek), også når det er
      // produktet i en transport (glukose inn gjennom GLUT).
      const own =
        'at' in step
          ? step.at.split('@')[0]
          : step.kind === 'transport'
            ? (step.lead?.to.split('@')[0] ?? '')
            : ''
      const words = [
        ...enzymeNames(next.reaction),
        ...reaction.participants
          .filter((p) => p.m !== own && (p.side === 'in' || p.role === 'main'))
          .flatMap((p) => names(p.m)),
      ]
      for (const text of ownTexts(step)) {
        for (const word of words) {
          if (hasWord(text, word)) out.add(`${id}/${entry.id}: nevner ${word}`)
        }
      }
    })
  }
  return [...out]
}

describe('«Spør meg først»: titler og steder røper ikke svaret', () => {
  test('aminosyrereisen har ingen funn', () => {
    expect(leaksOf('alanine')).toEqual([])
  })

  test('reisen fra gen til protein har ingen funn', () => {
    expect(leaksOf('protein')).toEqual([])
  })

  // Funnene i de to andre reisene er ikke rettet (titlene er en del av glukosens gullfil og
  // fettreisens kontroller). De står her så en ny lekkasje ikke kommer inn ubemerket.
  test('glukose- og fettreisen har bare de kjente funnene', () => {
    expect({ glucose: leaksOf('glucose'), palmitate: leaksOf('palmitate') }).toEqual(KNOWN_LEAKS)
  })
})

/**
 * Kjente funn i glukose- og fettreisen. Ikke rettet: glukosens titler og veivalg står i
 * gullfilen, og ATP-syntasens navn har ATP i seg uansett. To rene tekstfunn i fettreisen
 * (DAG ved starten, kompleks III i teksten før kompleks III) er rettet.
 */
const KNOWN_LEAKS = {
  glucose: [
    'glucose/lactate: «Laktat» nevner laktat',
    'glucose/atp: «ATP-syntase og ATP ut» nevner ATP',
    'glucose/atp: «ATP-syntase» nevner ATP',
    'glucose/oxygen: nevner NADH',
    'glucose/oxygen: nevner laktat',
  ],
  palmitate: [
    'palmitate/atp: «ATP-syntase og ATP ut» nevner ATP',
    'palmitate/atp: «ATP-syntase» nevner ATP',
  ],
}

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

  // At aminosyretemaet åpner denne reisen ved starten, og at de andre temaene er som før,
  // står i tests/journey-link.test.ts.
  test('aminosyretemaet kommer én gang: når ureasyklusen er ferdig', () => {
    for (const { route } of [main, burn]) {
      const ends = route.flatMap((entry, i) => {
        const area = stageEndArea(route, i, areaOf)
        return area ? [[entry.id, area]] : []
      })
      expect(ends).toEqual([['ornithine-import', 'area-amino-acids']])
      // Ingen linje midt i første etappe heller (knappen «Øv» på telefon).
      expect(stageAreaAt(route, 0, areaOf)).toBeNull()
      expect(stageAreaAt(route, indexOf('alanine-aminotransferase'), areaOf)).toBeNull()
    }
    expect(stageFor('area-amino-acids')).toEqual({ journey: 'alanine', step: 'start' })
  })

  test('ingen linje til øvingen fra karbonskjelettet, fumaratets vei eller ATP-etappen', () => {
    for (const { route } of [main, burn]) {
      for (const [i, entry] of route.entries()) {
        if (!['carbon', 'to-glucose', 'to-tca', 'bicycle', 'atp'].includes(entry.stage.id)) continue
        expect(stageEndArea(route, i, areaOf), entry.id).toBeNull()
        expect(stageAreaAt(route, i, areaOf), entry.id).toBeNull()
      }
    }
  })
})
