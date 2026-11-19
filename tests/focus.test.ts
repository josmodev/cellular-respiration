// Fokus på én vei: hva som er i fokus, hvor merkene står, retning og sammenslåing,
// samspillet med ukevalget og fokus i adressen. Bygger på det ekte innholdet, så testene
// sier noe om kartet studenten faktisk ser (elektrontransportkjeden med skytlene og
// β-oksidasjonen, glykolysen, sitronsyresyklusen og glykogenet).
import { describe, expect, test } from 'vitest'
import {
  type FocusMarks,
  focusablePathways,
  focusChoices,
  focusMarks,
  focusMeetings,
  focusScope,
  type FocusTag,
  focusTags,
  meanAngle,
} from '../src/derive/focus'
import { type Box, boxesOverlap, computeLayout, type MapLayout } from '../src/derive/layout'
import {
  combinedEdgeStates,
  focusTagText,
  pathwayInFocus,
  placeFocusTags,
  stationOutOfFocus,
} from '../src/map/focus'
import { weekEdgeStates, weekMarks } from '../src/map/week'
import { loadGraph } from '../src/model/load'
import { loadQuiz } from '../src/quiz/load'
import {
  hasFocusQuery,
  parseFocusQuery,
  usesFocusQuery,
  withFocusQuery,
  withWeekQuery,
} from '../src/store/route'

const { graph } = loadGraph()
const map = computeLayout(graph)
const areas = loadQuiz().content.areas

function marksFor(...ids: string[]): FocusMarks {
  return focusMarks(graph, map, new Set(ids))
}

function tagsFor(...ids: string[]): FocusTag[] {
  return focusTags(map, focusMeetings(map, marksFor(...ids)))
}

/** «vei@node:retning», sortert, for lesbare forventninger. */
function summary(tags: readonly FocusTag[]): string[] {
  return tags.map((tag) => `${tag.pathway}@${tag.node}:${tag.dir}`).sort()
}

describe('fokus i adressen', () => {
  test('leses fra ?fokus= og ?utvid=omrade', () => {
    expect(parseFocusQuery('#/kart?fokus=oxphos')).toEqual({ pathway: 'oxphos', area: false })
    expect(parseFocusQuery('#/kart?moduluke=14&fokus=oxphos&utvid=omrade')).toEqual({
      pathway: 'oxphos',
      area: true,
    })
    expect(parseFocusQuery('#/r/complex-i?fokus=tca-cycle')).toEqual({
      pathway: 'tca-cycle',
      area: false,
    })
  })

  test('mangler eller ugyldig id gir ingen fokus', () => {
    expect(parseFocusQuery('#/kart')).toBeNull()
    expect(parseFocusQuery('#/kart?fokus=')).toBeNull()
    expect(parseFocusQuery('#/kart?fokus=Ikke%20en%20id')).toBeNull()
    expect(hasFocusQuery('#/kart?fokus=')).toBe(true)
    expect(hasFocusQuery('#/kart?moduluke=14')).toBe(false)
  })

  test('skrives etter ukevalget, og ruten og ukevalget står urørt', () => {
    expect(withFocusQuery('#/kart', { pathway: 'oxphos', area: false })).toBe('#/kart?fokus=oxphos')
    expect(withFocusQuery('#/kart?moduluke=14', { pathway: 'oxphos', area: true })).toBe(
      '#/kart?moduluke=14&fokus=oxphos&utvid=omrade',
    )
    expect(withFocusQuery('#/r/complex-i?moduluke=14&fokus=oxphos&utvid=omrade', null)).toBe(
      '#/r/complex-i?moduluke=14',
    )
    expect(withFocusQuery('', { pathway: 'glycolysis', area: false })).toBe(
      '#/kart?fokus=glycolysis',
    )
    // Ukevalget kan byttes uten at fokus forsvinner.
    expect(withWeekQuery('#/kart?moduluke=13&fokus=oxphos', { week: 14, mode: 'upto' })).toBe(
      '#/kart?moduluke=14&modus=tom&fokus=oxphos',
    )
  })

  test('tur-retur gir samme valg', () => {
    for (const filter of [
      { pathway: 'oxphos', area: false },
      { pathway: 'malate-aspartate-shuttle', area: true },
    ]) {
      expect(parseFocusQuery(withFocusQuery('#/kart?moduluke=14', filter))).toEqual(filter)
    }
  })

  test('bare kartet har fokus i adressen', () => {
    expect(usesFocusQuery({ view: 'map', reaction: null })).toBe(true)
    expect(usesFocusQuery({ view: 'sheet', pathway: null })).toBe(false)
    expect(usesFocusQuery({ view: 'quiz', tab: 'oversikt' })).toBe(false)
    expect(usesFocusQuery({ view: 'kinetics', tab: 'ovelser' })).toBe(false)
  })
})

describe('hvilke veier som kan ha fokus, og området', () => {
  test('tegnede veier med trinn på kartet, ikke planlagte', () => {
    const focusable = focusablePathways(graph, map)
    for (const id of ['oxphos', 'glycolysis', 'tca-cycle', 'beta-oxidation', 'glycogenolysis']) {
      expect(focusable.has(id)).toBe(true)
    }
    for (const pathway of graph.pathways.values()) {
      if (pathway.status !== 'active') expect(focusable.has(pathway.id)).toBe(false)
    }
  })

  test('en vei som ikke finnes eller ikke er tegnet, gir ingen fokus', () => {
    expect(focusScope(graph, map, { pathway: 'finnes-ikke', area: false }, areas)).toBeNull()
    const planned = [...graph.pathways.values()].find((p) => p.status === 'planned')
    expect(planned).toBeDefined()
    if (planned) {
      expect(focusScope(graph, map, { pathway: planned.id, area: false }, areas)).toBeNull()
    }
    expect(focusScope(graph, map, null, areas)).toBeNull()
  })

  test('elektrontransportkjeden: én vei, og området fra «Øv» kan legges til', () => {
    const scope = focusScope(graph, map, { pathway: 'oxphos', area: false }, areas)
    expect(scope?.pathways).toEqual(new Set(['oxphos']))
    expect(scope?.wide).toBe(false)
    expect(scope?.area?.id).toBe('area-oxphos')
    // Området er gruppen i content/questions/areas.yaml, med bare de tegnede veiene.
    expect(scope?.area?.pathways).toEqual([
      'oxphos',
      'oxphos-succinate',
      'atp-synthesis',
      'glycerol-3-phosphate-shuttle',
      'malate-aspartate-shuttle',
      'uncoupling',
    ])
    const wide = focusScope(graph, map, { pathway: 'oxphos', area: true }, areas)
    expect(wide?.wide).toBe(true)
    expect(wide?.anchor).toBe('oxphos')
    expect(wide?.pathways).toEqual(new Set(scope?.area?.pathways))
  })

  test('et område med bare én tegnet vei kan ikke utvides', () => {
    const lonely = [{ id: 'area-test', name: { nb: 'Test' }, pathways: ['glycolysis', 'nope'] }]
    const scope = focusScope(graph, map, { pathway: 'glycolysis', area: true }, lonely)
    expect(scope?.area).toBeNull()
    expect(scope?.wide).toBe(false)
    expect(scope?.pathways).toEqual(new Set(['glycolysis']))
    // Uten område i det hele tatt er det det samme.
    expect(focusScope(graph, map, { pathway: 'glycolysis', area: true }, [])?.area).toBeNull()
  })
})

describe('hva som er i fokus', () => {
  test('stasjonene og trinnene i elektrontransportkjeden', () => {
    const marks = marksFor('oxphos')
    for (const id of ['complex-i', 'complex-iii', 'complex-iv']) {
      expect(marks.reactions.has(id)).toBe(true)
    }
    expect(marks.reactions.has('complex-ii')).toBe(false)
    expect(marks.nodes.has('nadh@matrix')).toBe(true)
    expect(marks.nodes.has('ubiquinol@imm')).toBe(true)
  })

  test('et delt trinn tegnet i en annen vei er i fokus, med stasjonene sine', () => {
    // Malat → oksaloacetat i malat-aspartat-skyttelen er tegnet i sitronsyresyklusen.
    const marks = marksFor('malate-aspartate-shuttle')
    const edge = map.edges.find((e) => e.reaction === 'malate-dehydrogenase')
    expect(edge).toBeDefined()
    expect(edge?.pathway).not.toBe('malate-aspartate-shuttle')
    expect(marks.reactions.has('malate-dehydrogenase')).toBe(true)
    for (const key of edge?.nodes ?? []) expect(marks.nodes.has(key)).toBe(true)
  })

  test('glukoneogenesen kjører glykolysens reversible trinn baklengs', () => {
    const marks = marksFor('gluconeogenesis')
    expect(marks.flows.get('enolase')).toBe('reverse')
    expect(marks.reactions.has('pyruvate-kinase')).toBe(false)
  })

  test('delte stasjoner tones ikke ned når de hører til veien i fokus', () => {
    const marks = marksFor('oxphos')
    const nadh = map.nodes.get('nadh@matrix')
    expect(nadh).toBeDefined()
    if (nadh) {
      expect(stationOutOfFocus(marks, { key: nadh.key, ghost: false, node: nadh })).toBe(false)
    }
    const pyruvate = map.nodes.get('pyruvate')
    if (pyruvate) {
      expect(stationOutOfFocus(marks, { key: pyruvate.key, ghost: false, node: pyruvate })).toBe(
        true,
      )
    }
    expect(
      stationOutOfFocus(null, { key: 'x', ghost: false, node: { key: 'x', owner: 'y' } }),
    ).toBe(false)
  })

  test('en stiplet kopi følger veien som eier den', () => {
    const ghost = map.ghosts.find((g) => g.owner === 'oxphos-succinate')
    expect(ghost).toBeDefined()
    if (!ghost) return
    const station = {
      key: `ghost:${ghost.owner}:${ghost.index}:${ghost.key}`,
      ghost: true,
      node: ghost,
    }
    expect(stationOutOfFocus(marksFor('oxphos'), station)).toBe(true)
    expect(stationOutOfFocus(marksFor('oxphos', 'oxphos-succinate'), station)).toBe(false)
  })

  test('veikortet til en større vei står med full styrke når et delområde er i fokus', () => {
    const zone = map.zones.find((z) => z.within !== undefined && z.within !== z.pathway)
    expect(zone).toBeDefined()
    if (!zone?.within) return
    const marks = marksFor(zone.pathway)
    expect(pathwayInFocus(marks, map, zone.pathway)).toBe(true)
    expect(pathwayInFocus(marks, map, zone.within)).toBe(true)
    expect(pathwayInFocus(marks, map, 'glycolysis')).toBe(zone.within === 'glycolysis')
    expect(pathwayInFocus(null, map, 'glycolysis')).toBe(true)
  })
})

describe('merkene der andre veier møter veien i fokus', () => {
  test('elektrontransportkjeden: skytlene, β-oksidasjonen og kompleks II, alle inn', () => {
    expect(summary(tagsFor('oxphos'))).toEqual([
      'beta-oxidation@nadh@matrix:in',
      'beta-oxidation@ubiquinol@imm:in',
      'glycerol-3-phosphate-shuttle@ubiquinol@imm:in',
      'malate-aspartate-shuttle@nadh@matrix:in',
      'oxphos-succinate@ubiquinol@imm:in',
    ])
  })

  test('ingen merker fra veier i fokus, og ingen ved stasjoner utenfor fokus', () => {
    const marks = marksFor('oxphos')
    for (const meeting of focusMeetings(map, marks)) {
      expect(marks.pathways.has(meeting.pathway)).toBe(false)
      expect(marks.nodes.has(meeting.node)).toBe(true)
    }
  })

  test('utvidet til området: skytlene er i fokus og får ikke merker', () => {
    const scope = focusScope(graph, map, { pathway: 'oxphos', area: true }, areas)
    if (!scope) throw new Error('fokus mangler')
    const tags = focusTags(map, focusMeetings(map, focusMarks(graph, map, scope.pathways)))
    for (const tag of tags) expect(scope.pathways.has(tag.pathway)).toBe(false)
  })

  test('sitronsyresyklusen: PDH og β-oksidasjonen inn til acetyl-CoA, ketogenesen ut', () => {
    const tags = summary(tagsFor('tca-cycle'))
    expect(tags).toContain('pyruvate-oxidation@acetyl-coa:in')
    expect(tags).toContain('beta-oxidation@acetyl-coa:in')
    expect(tags).toContain('ketogenesis@acetyl-coa:out')
  })

  test('glykolysen: ut til glykogensyntesen og pentosefosfatveien fra glukose-6-fosfat', () => {
    const tags = summary(tagsFor('glycolysis'))
    expect(tags).toContain('glycogenesis@glucose-6-phosphate:out')
    expect(tags).toContain('pentose-phosphate-oxidative-phase@glucose-6-phosphate:out')
    // Stubbene fra pentosefosfatveien starter ved dens egne kopier, ikke ved stasjonene i
    // glykolysen, og gir derfor ikke merker.
    expect(tags.some((tag) => tag.startsWith('pentose-phosphate-pathway@'))).toBe(false)
  })

  test('flere piler fra samme vei ved samme stasjon blir ett merke', () => {
    const tags = tagsFor('glycogenolysis')
    const keys = tags.map((tag) => tag.key)
    expect(new Set(keys).size).toBe(keys.length)
    const glycolysis = tags.find(
      (tag) => tag.pathway === 'glycolysis' && tag.node === 'glucose-6-phosphate',
    )
    // Heksokinase inn og fosfoglukoseisomerase ut: ett merke, begge veier.
    expect(glycolysis?.count).toBe(2)
    expect(glycolysis?.dir).toBe('both')
  })

  test('en stubb mot veien i fokus snus: «til glykolysen» blir «fra …»', () => {
    // Et lite, oppdiktet kart: stubben fra veien «side» står ved stasjonen «a» i veien i
    // fokus, og fører til veien i fokus.
    const fake = {
      ...map,
      nodes: new Map([['a', { ...map.nodes.values().next().value!, key: 'a', x: 0, y: 0 }]]),
      edges: [],
      leads: [],
      ports: [
        {
          owner: 'side',
          from: 'a',
          toPathway: 'main',
          x1: 0,
          y1: 0,
          x2: 0,
          y2: -100,
          label: '',
          dir: 'out' as const,
        },
        {
          owner: 'other',
          from: 'a',
          toPathway: 'elsewhere',
          x1: 0,
          y1: 0,
          x2: 100,
          y2: 0,
          label: '',
          dir: 'out' as const,
        },
        {
          owner: 'ghosted',
          from: 'a',
          toPathway: 'main',
          x1: 500,
          y1: 0,
          x2: 500,
          y2: -100,
          label: '',
          dir: 'out' as const,
        },
      ],
    } satisfies MapLayout
    const marks: FocusMarks = {
      pathways: new Set(['main']),
      reactions: new Set(),
      nodes: new Set(['a']),
      ghosts: new Set(),
      flows: new Map(),
    }
    const meetings = focusMeetings(fake, marks)
    expect(meetings.map((m) => `${m.pathway}:${m.dir}:${Math.round(m.angle)}`)).toEqual([
      'side:in:-90',
      'other:out:0',
    ])
  })

  test('retningen er snittet av pilene, på sirkelen', () => {
    expect(meanAngle([170, -170])).toBeCloseTo(180, 5)
    expect(Math.abs(meanAngle([0, 90]) - 45)).toBeLessThan(1e-9)
    expect(meanAngle([30])).toBeCloseTo(30, 9)
  })

  test('teksten sier retningen', () => {
    expect(focusTagText('in', 'β-oksidasjon')).toBe('fra β-oksidasjon')
    expect(focusTagText('out', 'glykolysen')).toBe('til glykolysen')
    expect(focusTagText('both', 'glykolysen')).toBe('til og fra glykolysen')
  })
})

describe('plasseringen av merkene', () => {
  const tag = (key: string, angle: number, x = 0, y = 0): FocusTag => ({
    key,
    node: 'n',
    x,
    y,
    pathway: key,
    dir: 'in',
    angle,
    count: 1,
  })
  const input = (t: FocusTag, text = 'fra noe') => ({ tag: t, text, radius: 6.5 })

  test('helst rett ut langs pilen', () => {
    const [right] = placeFocusTags([input(tag('a', 0))], { hard: [], soft: [] }, 1)
    expect(right.x).toBeGreaterThan(0)
    expect(Math.abs(right.y)).toBeLessThan(1e-9)
    expect(right.lead).toBeNull()
    const [down] = placeFocusTags([input(tag('a', 90))], { hard: [], soft: [] }, 1)
    expect(down.y).toBeGreaterThan(0)
    expect(Math.abs(down.x)).toBeLessThan(1e-6)
  })

  test('to merker ved samme stasjon legges aldri oppå hverandre', () => {
    const placed = placeFocusTags(
      [input(tag('a', 0)), input(tag('b', 0)), input(tag('c', 0))],
      { hard: [], soft: [] },
      1,
    )
    expect(placed).toHaveLength(3)
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(boxesOverlap(placed[i].box, placed[j].box)).toBe(false)
      }
    }
  })

  test('går utenom navn og stasjoner, og dreies helst lite', () => {
    const wall: Box = { x: 5, y: -30, w: 400, h: 60 }
    const [spot] = placeFocusTags([input(tag('a', 0))], { hard: [wall], soft: [] }, 1)
    expect(boxesOverlap(spot.box, wall)).toBe(false)
    expect(spot.lead).not.toBeNull()
  })

  test('dekker heller noe nedtonet enn å snu', () => {
    const faded: Box = { x: 20, y: -5, w: 20, h: 10 }
    const [spot] = placeFocusTags([input(tag('a', 0))], { hard: [], soft: [faded] }, 1)
    expect(spot.x).toBeGreaterThan(0)
  })

  test('et merke uten fri plass tegnes ikke', () => {
    const everything: Box = { x: -1000, y: -1000, w: 2000, h: 2000 }
    expect(placeFocusTags([input(tag('a', 0))], { hard: [everything], soft: [] }, 1)).toEqual([])
  })

  test('skalaen følger etikettene: dobbel skala gir dobbelt så stort merke', () => {
    const [one] = placeFocusTags([input(tag('a', 0))], { hard: [], soft: [] }, 1)
    const [two] = placeFocusTags([input(tag('a', 0))], { hard: [], soft: [] }, 2)
    expect(two.box.w).toBeCloseTo(one.box.w * 2, 6)
    expect(two.x).toBeCloseTo(one.x * 2, 6)
  })

  test('merkene for elektrontransportkjeden får plass ved stasjonene', () => {
    const tags = tagsFor('oxphos')
    const placed = placeFocusTags(
      tags.map((t) => input(t, focusTagText(t.dir, graph.pathways.get(t.pathway)?.name.nb ?? ''))),
      { hard: [], soft: [] },
      1,
    )
    expect(placed).toHaveLength(tags.length)
  })
})

describe('fokus sammen med ukevalget', () => {
  const week14 = weekMarks(graph, map, { week: 14, mode: 'only' })

  test('uten fokus er det akkurat ukevisningen', () => {
    expect(combinedEdgeStates(map, null, week14)).toEqual(weekEdgeStates(map, week14))
    expect(combinedEdgeStates(map, null, null).size).toBe(0)
  })

  test('bare fokus: alt utenfor veien er nedtonet, veiens egne trinn står', () => {
    const marks = marksFor('oxphos')
    const states = combinedEdgeStates(map, marks, null)
    for (const edge of map.edges) {
      expect(states.get(edge.reaction)?.dimmed ?? false).toBe(!marks.reactions.has(edge.reaction))
    }
  })

  test('full styrke bare når trinnet er med i begge', () => {
    if (!week14) throw new Error('moduluke 14 mangler')
    const marks = marksFor('glycolysis')
    const states = combinedEdgeStates(map, marks, week14)
    let lit = 0
    for (const edge of map.edges) {
      const both = marks.reactions.has(edge.reaction) && week14.reactions.has(edge.reaction)
      expect(states.get(edge.reaction)?.dimmed ?? false).toBe(!both)
      if (both) lit++
    }
    // Glukoneogenesen (moduluke 14) bruker glykolysens reversible trinn: de står, resten
    // av glykolysen (moduluke 13) er nedtonet.
    expect(lit).toBeGreaterThan(0)
    expect(states.get('hexokinase')?.dimmed).toBe(true)
    expect(states.get('enolase')?.dimmed ?? false).toBe(false)
  })

  test('retningen er veien i fokus sin', () => {
    if (!week14) throw new Error('moduluke 14 mangler')
    // Uten fokus tegnes enolase baklengs i moduluke 14 (glukoneogenesen).
    expect(weekEdgeStates(map, week14).get('enolase')?.flow).toBe('reverse')
    // Med fokus på glykolysen går den forlengs.
    expect(combinedEdgeStates(map, marksFor('glycolysis'), week14).get('enolase')).toBeUndefined()
    expect(combinedEdgeStates(map, marksFor('gluconeogenesis'), week14).get('enolase')?.flow).toBe(
      'reverse',
    )
  })
})

describe('fokus fra det som er valgt', () => {
  test('en vei gir seg selv, en vei uten tegning ingenting', () => {
    expect(focusChoices(graph, map, { kind: 'pathway', id: 'glycolysis' })).toEqual(['glycolysis'])
    const planned = [...graph.pathways.values()].find((p) => p.status === 'planned')
    if (planned) expect(focusChoices(graph, map, { kind: 'pathway', id: planned.id })).toEqual([])
  })

  test('et delt trinn gir alle veiene det står i', () => {
    const choices = focusChoices(graph, map, { kind: 'reaction', id: 'malate-dehydrogenase' })
    expect(choices).toContain('tca-cycle')
    expect(choices).toContain('malate-aspartate-shuttle')
    const focusable = focusablePathways(graph, map)
    for (const id of choices) expect(focusable.has(id)).toBe(true)
  })

  test('et stoff gir veiene med et tegnet trinn til eller fra det', () => {
    const choices = focusChoices(graph, map, { kind: 'metabolite', id: 'nadh' })
    expect(choices).toContain('oxphos')
    expect(focusChoices(graph, map, { kind: 'compartment', id: 'cytosol' })).toEqual([])
  })
})
