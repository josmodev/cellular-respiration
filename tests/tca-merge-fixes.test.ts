// Tester for feilene som ble funnet der sporene møttes da sitronsyresyklusen ble flettet
// inn: et enzym med to reaksjoner, en metabolitt med to stasjoner, piltrinnet etter en
// tilpasning, uthevinger per stasjon, layoutskriveren, transportlisten for et
// kompartment og fortegnet på ΔG°′ i et trinn som går baklengs.
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import { parse } from 'yaml'
import { computeLayout } from '../src/derive/layout'
import DetailPanel from '../src/map/DetailPanel.svelte'
import { layoutFileYaml } from '../src/map/layoutMode'
import { landedLevel, LOD_LIMITS, nextArrowStep, nextLod } from '../src/map/lod'
import MapComplex from '../src/map/MapComplex.svelte'
import MapPathwayName from '../src/map/MapPathwayName.svelte'
import MapStructure from '../src/map/MapStructure.svelte'
import ReactionDetail from '../src/map/panel/ReactionDetail.svelte'
import { buildPathwayNames } from '../src/map/pathwayNames'
import {
  buildEdgeViews,
  buildStationViews,
  emphasisNodes,
  selectionDrawings,
  spaceColour,
  structureEmphasis,
  targetOf,
} from '../src/map/view'
import {
  compartmentSteps,
  enzymeReactionIndex,
  reactionOnMap,
  reactionsOfEnzyme,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { PathwayLayout } from '../src/model/schema'
import { buildSheet } from '../src/sheet/rows'
import { app } from '../src/store/app.svelte'
import { getStructure } from '../src/structure'

const { graph } = loadGraph()
const map = computeLayout(graph)
const edgeViews = buildEdgeViews(graph, map)
const stationViews = buildStationViews(graph, map)

afterEach(() => app.select(null))

/* ---------- et enzym med to reaksjoner ---------- */

describe('suksinatdehydrogenase har to reaksjoner, og panelet åpner på den som ble valgt', () => {
  const ENZYME = 'succinate-dehydrogenase-enzyme'
  const reactions = reactionsOfEnzyme(graph, ENZYME)
  const ids = reactions.map((r) => r.id)

  test('enzymet katalyserer trinn 6 i syklusen og kompleks II-trinnet', () => {
    expect([...ids].sort()).toEqual(['complex-ii', 'succinate-dehydrogenase'])
    // Begge er tegnet: trinn 6 på ringen, og kompleks II i den indre membranen.
    expect(reactionOnMap(graph, 'succinate-dehydrogenase')).toBe(true)
    expect(reactionOnMap(graph, 'complex-ii')).toBe(true)
  })

  test('trinnet enzymet ble valgt på, går foran', () => {
    for (const id of ids) {
      expect(reactions[enzymeReactionIndex(graph, reactions, id)].id).toBe(id)
    }
  })

  test('uten trinn (en lenke til enzymet) vises reaksjonen i enzymets eget område', () => {
    // Begge reaksjonene er tegnet. Enzymet står i content/enzymes/tca.yaml, så trinn 6 i
    // sitronsyresyklusen (content/reactions/tca.yaml) går foran kompleks II-trinnet.
    expect(reactions[enzymeReactionIndex(graph, reactions)].id).toBe('succinate-dehydrogenase')
    expect(reactions[enzymeReactionIndex(graph, reactions, 'hexokinase')].id).toBe(
      'succinate-dehydrogenase',
    )
    // Rekkefølgen i innholdet skal ikke avgjøre: også med kompleks II først.
    const reversed = [...reactions].sort((a, b) => a.id.localeCompare(b.id))
    expect(reversed[0].id).toBe('complex-ii')
    expect(reversed[enzymeReactionIndex(graph, reversed)].id).toBe('succinate-dehydrogenase')
  })

  test('et enzym uten tegnet reaksjon faller tilbake på den første', () => {
    expect(enzymeReactionIndex(graph, [], null)).toBe(0)
    const other = reactions.filter((r) => r.id === 'complex-ii')
    expect(enzymeReactionIndex(graph, other)).toBe(0)
    // Glutaminsyntetase hører til glutamintransporten, som går mellom vevene og ikke tegnes i
    // levercellen. (Glutamatdehydrogenase sto her til aminosyremetabolismen ble tegnet.)
    const undrawn = reactionsOfEnzyme(graph, 'glutamine-synthetase-enzyme')
    expect(undrawn.length).toBeGreaterThan(0)
    expect(undrawn.some((r) => reactionOnMap(graph, r.id))).toBe(false)
    expect(enzymeReactionIndex(graph, undrawn)).toBe(0)
  })

  test('klikk på enzymnavnet ved trinn 6 på ringen viser trinn 6, ikke kompleks II', () => {
    // Slik MapCanvas velger et enzym: gjennom trinnet det står på.
    app.select({ kind: 'enzyme', id: ENZYME }, 'succinate-dehydrogenase')
    const { body } = render(DetailPanel, { props: { graph } })
    const step = graph.reactions.get('succinate-dehydrogenase')
    const other = graph.reactions.get('complex-ii')
    if (!step || !other) throw new Error('reaksjonene mangler')
    expect(body).toContain('Trinn 6')
    expect(body).toContain(step.core.oneLiner.slice(0, 40))
    expect(body).not.toContain(other.core.oneLiner.slice(0, 40))
    // Bryteren «Katalyserer» står på samme reaksjon.
    const pressed = /aria-pressed="true"[^>]*>\s*([^<]+?)\s*</.exec(
      body.slice(body.indexOf('ip-switch')),
    )
    expect(pressed?.[1]).toBe(step.name.nb)
  })

  test('valgt gjennom kompleks II-trinnet vises det trinnet', () => {
    app.select({ kind: 'enzyme', id: ENZYME }, 'complex-ii')
    const { body } = render(DetailPanel, { props: { graph } })
    const other = graph.reactions.get('complex-ii')
    expect(body).toContain(other?.core.oneLiner.slice(0, 40))
  })
})

/* ---------- en metabolitt med to stasjoner ---------- */

describe('pyruvat har to stasjoner, og den man klikket på, er den som gjelder', () => {
  const ref = { kind: 'metabolite', id: 'pyruvate' } as const
  const cytosol = map.nodes.get('pyruvate')
  const matrix = map.nodes.get('pyruvate@matrix')
  if (!cytosol || !matrix) throw new Error('pyruvat mangler en av stasjonene')
  const atCytosol = { x: cytosol.x, y: cytosol.y }
  const atMatrix = { x: matrix.x, y: matrix.y }

  test('stasjonen man klikket på, går foran den som ligger nærmest midten av vinduet', () => {
    expect(targetOf(graph, map, ref, atCytosol, 'pyruvate@matrix')).toMatchObject(atMatrix)
    expect(targetOf(graph, map, ref, atMatrix, 'pyruvate')).toMatchObject(atCytosol)
    expect(targetOf(graph, map, ref, undefined, 'pyruvate@matrix')).toMatchObject(atMatrix)
  })

  test('strukturformelen som hører til valget, er den ved stasjonen man klikket på', () => {
    const keys = (near: { x: number; y: number }, prefer?: string) =>
      selectionDrawings(stationViews, undefined, ref, near, prefer).map((s) => s.node.key)
    expect(keys(atCytosol, 'pyruvate@matrix')).toEqual(['pyruvate@matrix'])
    expect(keys(atMatrix, 'pyruvate')).toEqual(['pyruvate'])
  })

  test('uten klikk (lenke i panelet, dyplenke) gjelder fortsatt den nærmeste', () => {
    expect(targetOf(graph, map, ref, atMatrix)).toMatchObject(atMatrix)
    expect(targetOf(graph, map, ref, atCytosol)).toMatchObject(atCytosol)
    // En nøkkel som ikke er en stasjon for stoffet (en skyggestasjon), endrer ingenting.
    expect(targetOf(graph, map, ref, atMatrix, 'glucose')).toMatchObject(atMatrix)
    expect(targetOf(graph, map, ref, atCytosol, 'ghost:x:0:pyruvate')).toMatchObject(atCytosol)
  })

  test('tegningen på kartet bærer nodenøkkelen, så klikk og fokus finner riktig stasjon', () => {
    for (const key of ['pyruvate', 'pyruvate@matrix']) {
      const view = stationViews.find((s) => s.node.key === key)
      if (!view?.structure) throw new Error(`${key} har ingen tegning`)
      const { body } = render(MapStructure, {
        props: {
          view,
          structure: view.structure,
          selected: false,
          nameHidden: false,
          structureHidden: true,
          compactPhosphate: false,
          showNumbers: false,
          numbering: 'own',
          highlightTags: [],
        },
      })
      expect(body).toContain(`data-node="${key}"`)
      expect(body).toContain('data-reveal-group="structures"')
    }
  })
})

/* ---------- uthevinger gjelder stasjonene trinnet går mellom ---------- */

describe('uthevingen i strukturformlene følger stasjonene, ikke metabolitt-id-en', () => {
  test('PDH-trinnet uthever pyruvat i matriks, ikke pyruvat i cytosol', () => {
    const nodes = emphasisNodes(edgeViews, ['pyruvate-dehydrogenase'])
    expect([...nodes].sort()).toEqual(['acetyl-coa', 'pyruvate@matrix'])
    // Uthevingen selv er fortsatt slått opp på metabolitt-id.
    const emphasis = structureEmphasis(graph, ['pyruvate-dehydrogenase'])
    expect(emphasis?.tags.get('pyruvate')).toEqual(['leaves-as-co2'])
  })

  test('pyruvatkinase uthever pyruvat i cytosol, og pyruvatkarboksylase pyruvat i matriks', () => {
    expect(emphasisNodes(edgeViews, ['pyruvate-kinase']).has('pyruvate')).toBe(true)
    expect(emphasisNodes(edgeViews, ['pyruvate-kinase']).has('pyruvate@matrix')).toBe(false)
    expect(emphasisNodes(edgeViews, ['pyruvate-carboxylase']).has('pyruvate@matrix')).toBe(true)
    expect(emphasisNodes(edgeViews, ['pyruvate-carboxylase']).has('pyruvate')).toBe(false)
  })

  test('bæreren går mellom de to stasjonene, og en reaksjon som ikke er tegnet, har ingen', () => {
    expect([...emphasisNodes(edgeViews, ['pyruvate-carrier'])].sort()).toEqual([
      'pyruvate',
      'pyruvate@matrix',
    ])
    // Kompleks II går mellom stiplede kopier av suksinat og fumarat (stasjonene står på
    // ringen), og ender i koenzym Q: bare den er en stasjon her. Kopiene står med
    // tegnenøklene sine, så stasjonene på ringen ikke lyser opp.
    expect([...emphasisNodes(edgeViews, ['complex-ii'])]).toEqual([
      'ubiquinol@imm',
      'ghost:oxphos-succinate:0:succinate',
      'ghost:oxphos-succinate:1:fumarate',
    ])
    expect(emphasisNodes(edgeViews, ['complex-ii']).has('succinate')).toBe(false)
    expect(emphasisNodes(edgeViews, ['glutamine-synthetase']).size).toBe(0)
    expect(emphasisNodes(edgeViews, []).size).toBe(0)
  })

  test('hver utheving på ringen treffer bare stasjoner som har stoffet', () => {
    for (const view of edgeViews) {
      const change = view.reaction.structureChange
      if (!change) continue
      const nodes = emphasisNodes(edgeViews, [view.reaction.id])
      const metabolites = new Set([...nodes].map((key) => map.nodes.get(key)?.metabolite))
      // Et stoff trinnet har som stiplet kopi (oksaloacetat i malat-aspartat-skyttelen
      // står på ringen), har ingen tegning ved dette trinnet, og utheves ikke.
      const copies = new Set(
        map.ghosts.filter((g) => g.owner === view.edge.pathway).map((g) => g.metabolite),
      )
      for (const id of Object.keys(change.highlight)) {
        if (copies.has(id)) continue
        expect(metabolites.has(id), `${view.reaction.id}: ${id}`).toBe(true)
      }
    }
  })
})

/* ---------- nivå og piltrinn etter en tilpasning ---------- */

describe('piltrinnet følger nivået når kartet lander etter en tilpasning', () => {
  const [down, up] = LOD_LIMITS.midNear

  test('fra «reaksjon» til en skala i overgangen: nivået «vei» med pilene for «vei»', () => {
    for (const k of [down + 0.01, 0.717, 0.748, 0.75, up - 0.01]) {
      // Uten tilpasning beholder kartet nivået det kom fra.
      expect(nextLod('near', k)).toBe('near')
      expect(landedLevel('inside', 'near', k)).toEqual({ lod: 'mid', step: 'mid' })
    }
  })

  test('trinnet er alltid det nivået krever, uansett hva det var', () => {
    for (const previous of ['compact', 'mid', 'near', 'atom'] as const) {
      for (const settle of ['inside', 'outside'] as const) {
        for (const k of [0.05, 0.2, 0.3, 0.35, 0.5, 0.75, 0.9, 1.2, 1.7]) {
          const landed = landedLevel(settle, previous, k)
          expect(landed.step, `${previous} ${settle} ${k}`).toBe(
            nextArrowStep(previous, landed.lod, k),
          )
          if (landed.lod === 'near') expect(landed.step).toBe('near')
          if (landed.lod === 'atom') expect(landed.step).toBe('atom')
          if (landed.lod === 'mid') expect(['compact', 'mid']).toContain(landed.step)
        }
      }
    }
  })

  test('hele cellen lander på nivået «celle» i overgangen mellom «celle» og «vei»', () => {
    const k = (LOD_LIMITS.farMid[0] + LOD_LIMITS.farMid[1]) / 2
    expect(landedLevel('outside', 'near', k).lod).toBe('far')
    expect(landedLevel('inside', 'near', k).lod).toBe('mid')
  })
})

/* ---------- layoutskriveren ---------- */

describe('layoutmodus skriver tilbake alt som står i layoutfilene', () => {
  test.each([...graph.layout.pathways.keys()])('%s: YAML-en gir samme layout tilbake', (id) => {
    const layout = graph.layout.pathways.get(id)
    if (!layout) throw new Error(`${id} mangler`)
    const written = PathwayLayout.parse(parse(layoutFileYaml(layout, {})))
    expect(written).toEqual(layout)
  })

  test('nameAt er med for veiene som har navnet sitt på kartet', () => {
    const named = [...graph.layout.pathways.values()].filter((layout) => layout.nameAt)
    expect(named.map((layout) => layout.pathway).sort()).toEqual([
      'anaplerosis',
      'gluconeogenesis',
      'pentose-phosphate-pathway',
      'pyruvate-oxidation',
    ])
    for (const layout of named) {
      expect(layoutFileYaml(layout, {})).toContain(`nameAt: [${layout.nameAt?.join(', ')}]`)
    }
  })
})

/* ---------- transport til og fra et kompartment ---------- */

describe('«Transport til og fra» lister bare trinn som frakter noe over en membran', () => {
  const steps = (id: string) => {
    const compartment = graph.compartments.get(id)
    if (!compartment) throw new Error(`${id} mangler`)
    return compartmentSteps(graph, compartment).map((r) => r.id)
  }

  test('matriks: bæreren er med, membranbundne enzymer med alt i matriks er det ikke', () => {
    const matrix = steps('matrix')
    expect(matrix).toContain('pyruvate-carrier')
    // Substrat og produkt står begge i matriks: `at` fester dem bare til rommet.
    expect(matrix).not.toContain('succinate-dehydrogenase')
    expect(matrix).not.toContain('complex-ii')
    expect(matrix).not.toContain('cpt2')
  })

  test('hvert trinn i listen for et rom har deltakere i minst to rom', () => {
    for (const compartment of graph.compartments.values()) {
      if (compartment.kind !== 'space') continue
      for (const reaction of compartmentSteps(graph, compartment)) {
        const rooms = new Set(
          reaction.participants
            .map((p) => p.at ?? reaction.compartment)
            .filter((id) => graph.compartments.get(id)?.kind === 'space'),
        )
        expect(rooms.size, `${compartment.id}: ${reaction.id}`).toBeGreaterThanOrEqual(2)
        expect(rooms.has(compartment.id), `${compartment.id}: ${reaction.id}`).toBe(true)
      }
    }
  })

  test('cytosol: et trinn med alle deltakere i cytosol er ikke transport', () => {
    expect(steps('cytosol')).not.toContain('acyl-coa-synthetase')
    expect(steps('cytosol')).not.toContain('hexokinase')
  })

  test('en membran lister trinnene som sitter i den', () => {
    const imm = steps('imm')
    expect(imm).toEqual(
      [...graph.reactions.values()].filter((r) => r.compartment === 'imm').map((r) => r.id),
    )
    expect(imm).toContain('pyruvate-carrier')
    expect(imm).toContain('succinate-dehydrogenase')
  })
})

/* ---------- ΔG°′ i et trinn som går baklengs ---------- */

describe('banearket snur fortegnet på ΔG°′ sammen med ligningen', () => {
  const row = (pathwayId: string, reactionId: string) => {
    const found = buildSheet(graph, pathwayId)?.rows.find((r) => r.reactionId === reactionId)
    if (!found) throw new Error(`${reactionId} er ikke et trinn i ${pathwayId}`)
    return found
  }

  test('malatdehydrogenase: +29,7 i sitronsyresyklusen, −29,7 i glukoneogenesen', () => {
    // Forelesningens tall gjelder malat → oksaloacetat (sitronsyresyklus s. 26).
    expect(graph.reactions.get('malate-dehydrogenase')?.deltaG0).toBe(29.7)
    const forward = row('tca-cycle', 'malate-dehydrogenase')
    expect(forward.reversed).toBe(false)
    expect(forward.deltaG0).toBe(29.7)
    const backward = row('gluconeogenesis', 'malate-dehydrogenase')
    expect(backward.reversed).toBe(true)
    expect(backward.substrates.map((t) => t.id)).toEqual(['oxaloacetate'])
    expect(backward.deltaG0).toBe(-29.7)
  })

  test('hvert trinn som går baklengs, har motsatt fortegn av reaksjonen', () => {
    let reversed = 0
    for (const pathway of graph.pathways.values()) {
      for (const r of buildSheet(graph, pathway.id)?.rows ?? []) {
        const deltaG0 = graph.reactions.get(r.reactionId)?.deltaG0
        if (deltaG0 === undefined) {
          expect(r.deltaG0, `${pathway.id}: ${r.reactionId}`).toBeUndefined()
          continue
        }
        expect(r.deltaG0, `${pathway.id}: ${r.reactionId}`).toBe(r.reversed ? -deltaG0 : deltaG0)
        if (r.reversed) reversed += 1
      }
    }
    // Glukoneogenesen og Cori-syklusen går baklengs gjennom glykolysens reversible trinn.
    expect(reversed).toBeGreaterThan(5)
  })
})

/* ---------- små ting i det som tegnes ---------- */

describe('det som tegnes', () => {
  test('fumarase: vann som bare brukes, står som «+ H₂O», ikke foran en pil uten noe etter', () => {
    const fumarase = graph.reactions.get('fumarase')
    if (!fumarase) throw new Error('fumarase mangler')
    const { body } = render(ReactionDetail, { props: { graph, reaction: fumarase } })
    // Likningen i panelet: hovedlinjen (ip-eq-main) og sidestofflinjen (ip-eq-co).
    const rows = body.split(/class="ip-eq-(?:main|co)"/).slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('ip-arrow')
    expect(rows[1].split('</p>')[0]).not.toContain('ip-arrow')
    expect(rows[1].split('</p>')[0]).toContain('(brukes)')
  })

  test('et trinn med sidestoffer på begge sider har pilen som før', () => {
    const synthase = graph.reactions.get('citrate-synthase')
    if (!synthase) throw new Error('sitratsyntase mangler')
    const { body } = render(ReactionDetail, { props: { graph, reaction: synthase } })
    const rows = body.split(/class="ip-eq-(?:main|co)"/).slice(1)
    expect(rows[1].split('</p>')[0]).toContain('ip-arrow')
    expect(rows[1].split('</p>')[0]).not.toContain('(brukes)')
  })

  test('tegnet for PDH-komplekset og veinavnene får fargen på rommet de står i bak teksten', () => {
    const pdh = edgeViews.find((v) => v.reaction.id === 'pyruvate-dehydrogenase')
    if (!pdh?.complex) throw new Error('PDH-komplekset har ikke noe tegn')
    expect(pdh.halo).toContain('--compartment-matrix')
    const complex = render(MapComplex, {
      props: { view: pdh, glyph: pdh.complex, selected: false, nameHidden: false },
    }).body
    expect(complex).toContain(`--mk-halo: ${pdh.halo}`)

    const rooms: Record<string, string> = {}
    for (const name of buildPathwayNames(graph)) {
      const halo = spaceColour(graph, map, name.x, name.y)
      rooms[name.pathway] = halo
      const { body } = render(MapPathwayName, { props: { name, selected: false, halo } })
      expect(body).toContain(`--mk-halo: ${halo}`)
    }
    expect(rooms['tca-cycle']).toContain('--compartment-matrix')
    expect(rooms.anaplerosis).toContain('--compartment-matrix')
    expect(rooms['pyruvate-oxidation']).toContain('--compartment-cytosol')
  })
})

/* ---------- innholdet som ble rettet ---------- */

describe('innholdet etter gjennomgangen', () => {
  const HIGHLIGHTED = [
    'pyruvate-dehydrogenase',
    'citrate-synthase',
    'aconitase',
    'isocitrate-dehydrogenase',
    'alpha-ketoglutarate-dehydrogenase',
    'succinyl-coa-synthetase',
    'succinate-dehydrogenase',
    'fumarase',
    'malate-dehydrogenase',
    'pyruvate-carboxylase',
  ]

  test.each(HIGHLIGHTED)('%s: uthevingen viser til lysbildet den er sammenlignet med', (id) => {
    const review = graph.reactions.get(id)?.structureChange?.review
    expect(review?.status).toBe('draft')
    expect(review?.note).toMatch(/^Ikke fra forelesning/)
    expect(review?.sources).toHaveLength(1)
    expect(review?.sources[0].loc).toMatch(/^s\. \d+$/)
    expect(review?.sources[0].source).toBe(
      id === 'pyruvate-carboxylase' ? 'lecture-gluconeogenesis' : 'lecture-citric-acid-cycle',
    )
  })

  test('FADH₂: bare FADH₂ fra syklusen går via kompleks II', () => {
    const note = graph.metabolites.get('fadh2')?.junctions[0]?.note ?? ''
    expect(note).toMatch(/ikke via kompleks II/)
    expect(note).toMatch(/acyl-CoA-dehydrogenase/)
  })

  test('malatdehydrogenase: sammendraget passer både syklusen og skyttelen', () => {
    const oneLiner = graph.reactions.get('malate-dehydrogenase')?.core.oneLiner ?? ''
    expect(oneLiner).toMatch(/malat-aspartat-skyttelen/)
    expect(oneLiner).not.toMatch(/ny acetylgruppe/)
  })

  test('sammendraget sier ikke at CO₂ kommer fra acetylgruppen', () => {
    const tca = graph.pathways.get('tca-cycle')
    expect(tca?.summary).not.toMatch(/oksideres til to CO₂/)
    expect(tca?.review.note).toMatch(/Ikke fra forelesning: de to CO₂/)
  })

  test('strukturformlene skriver suksinat og suksinyl med k, som resten av innholdet', () => {
    for (const id of graph.metabolites.keys()) {
      const structure = getStructure(id)
      if (!structure) continue
      for (const text of [structure.drawnAs ?? '', structure.note ?? '']) {
        expect(text, id).not.toMatch(/succin(at|yl)/i)
        expect(text, id).not.toMatch(/(isositrat|ketoglutarat|malat|suksinat)-dehydrogenase/)
      }
    }
  })
})
