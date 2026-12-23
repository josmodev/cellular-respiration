// Strukturformlene koblet til veiene etter glykolysen: tegninger på linje som «før og
// etter» (alignFigures), to former av samme molekyl side om side (pairLayout), navnene ved
// kofaktorbuene som kan velges hver for seg, koenzymene i PDH-komplekset og uthevingene
// på PDH-trinnet, de åtte trinnene i sitronsyresyklusen og pyruvatkarboksylase.
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { computeLayout } from '../src/derive/layout'
import { participantParts, participantsText } from '../src/map/labels'
import MapEdge from '../src/map/MapEdge.svelte'
import CofactorStructures from '../src/map/panel/CofactorStructures.svelte'
import MetaboliteDetail from '../src/map/panel/MetaboliteDetail.svelte'
import { metaboliteOfStructure, PAIR_SIGN_WIDTH, pairLayout } from '../src/map/panel/pair'
import { resetSections, setSectionOpen } from '../src/map/panel/sections.svelte'
import { buildEdgeViews, mapStructureForm } from '../src/map/view'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { app } from '../src/store/app.svelte'
import {
  alignFigures,
  getStructure,
  pairOf,
  Structure,
  structureAtomPoint,
  structureBox,
  type StructureData,
  structureLevels,
  structureTags,
} from '../src/structure'

const { graph } = loadGraph()
const map = computeLayout(graph)
const edgeViews = buildEdgeViews(graph, map)

function structureFor(id: string): StructureData {
  const structure = getStructure(id)
  if (!structure) throw new Error(`structures/${id}.yaml mangler eller er ugyldig`)
  return structure
}

/* ---------- tegninger på linje ---------- */

describe('alignFigures: flere tegninger med hvert sitt atom på felles linje', () => {
  const SCALE = 22
  const item = (id: string, alignAtom?: string) => ({
    structure: structureFor(id),
    options: { scale: SCALE },
    alignAtom,
  })
  /** Avstanden fra toppen av utsnittet ned til atomet. */
  const fromTop = (id: string, atomId: string, frame: { y: number }) =>
    structureAtomPoint(structureFor(id), atomId, SCALE)!.y - frame.y

  test('på rad: alle utsnitt er like høye, og atomene ligger like langt fra toppen', () => {
    const { frames, extent, length } = alignFigures([
      item('alpha-ketoglutarate', 'C2'),
      item('succinate', 'C4'),
    ])
    expect(frames.map((f) => f.height)).toEqual([extent, extent])
    expect(fromTop('alpha-ketoglutarate', 'C2', frames[0])).toBeCloseTo(
      fromTop('succinate', 'C4', frames[1]),
      6,
    )
    // Bredden er tegningens egen, og hele tegningen ligger inne i utsnittet.
    const boxes = (['alpha-ketoglutarate', 'succinate'] as const).map((id) =>
      structureBox(structureFor(id), { scale: SCALE }),
    )
    frames.forEach((frame, i) => {
      expect(frame.x).toBe(boxes[i].x)
      expect(frame.width).toBe(boxes[i].width)
      expect(frame.y).toBeLessThanOrEqual(boxes[i].y + 1e-9)
      expect(frame.y + frame.height).toBeGreaterThanOrEqual(boxes[i].y + boxes[i].height - 1e-9)
    })
    expect(length).toBeCloseTo(boxes[0].width + boxes[1].width, 6)
    // Utsnittet er ikke større enn det må være: minst én tegning når toppen, og én bunnen.
    expect(Math.min(...frames.map((f, i) => boxes[i].y - f.y))).toBeCloseTo(0, 6)
    expect(
      Math.min(...frames.map((f, i) => f.y + f.height - boxes[i].y - boxes[i].height)),
    ).toBeCloseTo(0, 6)
  })

  test('uten alignAtom, eller med et atom som ikke finnes, midtstilles tegningen', () => {
    for (const second of [item('succinate'), item('succinate', 'finnes-ikke')]) {
      const { frames, extent } = alignFigures([item('citrate'), second])
      const boxes = (['citrate', 'succinate'] as const).map((id) =>
        structureBox(structureFor(id), { scale: SCALE }),
      )
      // Den høyeste bestemmer høyden, og den lave står midt i sitt utsnitt.
      expect(extent).toBeCloseTo(Math.max(boxes[0].height, boxes[1].height), 6)
      const centre = frames[1].y + frames[1].height / 2
      expect(centre).toBeCloseTo(boxes[1].y + boxes[1].height / 2, 6)
    }
  })

  test('i kolonne: alle utsnitt er like brede, og atomene ligger like langt fra venstre kant', () => {
    const { frames, extent, length } = alignFigures(
      [item('atp', 'C1R'), item('adp', 'C1R')],
      'column',
    )
    expect(frames.map((f) => f.width)).toEqual([extent, extent])
    const fromLeft = (id: string, frame: { x: number }) =>
      structureAtomPoint(structureFor(id), 'C1R', SCALE)!.x - frame.x
    expect(fromLeft('atp', frames[0])).toBeCloseTo(fromLeft('adp', frames[1]), 6)
    const heights = (['atp', 'adp'] as const).map(
      (id) => structureBox(structureFor(id), { scale: SCALE }).height,
    )
    expect(frames.map((f) => f.height)).toEqual(heights)
    expect(length).toBeCloseTo(heights[0] + heights[1], 6)
  })

  test('tegnevalgene følger med: en forkortet tegning får et mindre utsnitt', () => {
    const acetyl = structureFor('acetyl-coa')
    const whole = alignFigures([{ structure: acetyl, options: { scale: SCALE }, alignAtom: 'C1Y' }])
    const short = alignFigures([
      {
        structure: acetyl,
        options: { scale: SCALE, ...mapStructureForm(acetyl) },
        alignAtom: 'C1Y',
      },
    ])
    expect(short.frames[0].width).toBeLessThan(whole.frames[0].width / 3)
    expect(alignFigures([])).toEqual({ frames: [], extent: 0, length: 0 })
  })

  test('Structure tegner i utsnittet den får (frame), ellers i sin egen boks', () => {
    const pyruvate = structureFor('pyruvate')
    const own = structureBox(pyruvate, { scale: SCALE })
    const viewBox = (props: Record<string, unknown>) => {
      const { body } = render(Structure, { props: { structure: pyruvate, size: SCALE, ...props } })
      return /viewBox="([^"]+)"/.exec(body)?.[1]
    }
    expect(viewBox({})).toBe(`${own.x} ${own.y} ${own.width} ${own.height}`)
    const frame = { x: own.x, y: own.y - 30, width: own.width, height: own.height + 50 }
    expect(viewBox({ frame })).toBe(`${frame.x} ${frame.y} ${frame.width} ${frame.height}`)
  })
})

/* ---------- to former av samme molekyl ---------- */

describe('pairLayout: to former side om side i detaljpanelet', () => {
  const SIZE = 22
  const pair = (id: string) => {
    const first = structureFor(id)
    const second = pairOf(first)
    if (!second) throw new Error(`${id} har ingen partner`)
    return [first, second] as const
  }

  test('begge tegnes forkortet til den delen som er forskjellig, med uthevingen fra filene', () => {
    const [nad, nadh] = pair('nad')
    const layout = pairLayout(nad, nadh, SIZE, 340)
    expect(layout.sides.map((side) => side.structure.id)).toEqual(['nad', 'nadh'])
    for (const side of layout.sides) {
      expect(side.options.abbreviation).toBe(structureLevels(side.structure))
      expect(side.options.scale).toBe(SIZE)
      expect(layout.size).toBe(SIZE)
      expect(side.options.highlightTags).toEqual(side.structure.pair?.highlight)
    }
    expect(layout.sides[0].options.highlightTags).toEqual(['hydride'])
  })

  test('på rad når de får plass: atomet fra pair.atom ligger i samme høyde i begge', () => {
    const [nad, nadh] = pair('nad')
    const layout = pairLayout(nad, nadh, SIZE, 340)
    expect(layout.direction).toBe('row')
    const [a, b] = layout.sides
    expect(a.frame.height).toBe(layout.extent)
    expect(b.frame.height).toBe(layout.extent)
    const fromTop = (side: typeof a) =>
      structureAtomPoint(side.structure, side.structure.pair!.atom, SIZE)!.y - side.frame.y
    expect(fromTop(a)).toBeCloseTo(fromTop(b), 6)
    expect(a.frame.width + b.frame.width + PAIR_SIGN_WIDTH).toBeLessThanOrEqual(340)
  })

  test('under hverandre når raden blir for bred: atomet ligger i samme kolonne', () => {
    const [atp, adp] = pair('atp')
    const narrow = pairLayout(atp, adp, SIZE, 200)
    expect(narrow.direction).toBe('column')
    const [a, b] = narrow.sides
    expect(a.frame.width).toBe(narrow.extent)
    expect(b.frame.width).toBe(narrow.extent)
    const fromLeft = (side: typeof a) =>
      structureAtomPoint(side.structure, side.structure.pair!.atom, SIZE)!.x - side.frame.x
    expect(fromLeft(a)).toBeCloseTo(fromLeft(b), 6)
    // Med plass nok står de samme to på rad.
    expect(pairLayout(atp, adp, SIZE, 2000).direction).toBe('row')
  })

  test('krymper før de stables: side om side i mindre målestokk når det er nok', () => {
    const [fad, fadh2] = pair('fad')
    const rowAt = (size: number) => {
      const layout = pairLayout(fad, fadh2, size, 2000)
      return layout.sides[0].frame.width + layout.sides[1].frame.width + PAIR_SIGN_WIDTH
    }
    // En bredde som rommer raden i 20 piksler per binding, men ikke i 24.
    const width = Math.ceil(rowAt(20)) + 2
    expect(rowAt(24)).toBeGreaterThan(width)
    // Uten minSize krympes det ikke: da står de under hverandre i full størrelse.
    expect(pairLayout(fad, fadh2, 24, width)).toMatchObject({ direction: 'column', size: 24 })
    const shrunk = pairLayout(fad, fadh2, 24, width, 20)
    expect(shrunk.direction).toBe('row')
    expect(shrunk.size).toBeGreaterThanOrEqual(20)
    expect(shrunk.size).toBeLessThan(24)
    for (const side of shrunk.sides) expect(side.options.scale).toBe(shrunk.size)
    expect(
      shrunk.sides[0].frame.width + shrunk.sides[1].frame.width + PAIR_SIGN_WIDTH,
    ).toBeLessThanOrEqual(width)
    // Største målestokk som får plass, velges: med god plass er det full størrelse.
    expect(pairLayout(fad, fadh2, 24, 2000, 20)).toMatchObject({ direction: 'row', size: 24 })
    // Hjelper ikke krympingen, stables de i full størrelse, ikke i den minste.
    const stacked = pairLayout(fad, fadh2, 24, 150, 20)
    expect(stacked).toMatchObject({ direction: 'column', size: 24 })
    for (const side of stacked.sides) expect(side.options.scale).toBe(24)
    // En minSize over size betyr ingen krymping, ikke en større tegning.
    expect(pairLayout(fad, fadh2, 20, 2000, 30).size).toBe(20)
  })

  test('navnet under en tegning lenker til metabolitten tegningen står for', () => {
    // Samme id, eller et alias i strukturfilen (coenzyme-a tegner metabolitten coa).
    expect(metaboliteOfStructure(graph, structureFor('nad'))?.id).toBe('nad')
    expect(structureFor('coenzyme-a').id).toBe('coenzyme-a')
    expect(metaboliteOfStructure(graph, structureFor('coenzyme-a'))?.id).toBe('coa')
    // Lipoamid og TPP har ingen egen innføring: da kan hele molekylet brettes ut i stedet.
    for (const id of ['lipoamide', 'dihydrolipoamide', 'thiamine-pyrophosphate', 'biotin']) {
      expect(graph.metabolites.has(id), id).toBe(false)
      expect(metaboliteOfStructure(graph, structureFor(id)), id).toBeUndefined()
    }
  })

  test('hvert par får plass i et smalt panel (300 piksler) på en av de to måtene', () => {
    for (const id of ['nad', 'fad', 'atp', 'gtp', 'lipoamide'] as const) {
      const [first, second] = pair(id)
      const layout = pairLayout(first, second, 20, 300)
      const widest = Math.max(...layout.sides.map((side) => side.frame.width))
      const total =
        layout.direction === 'row'
          ? layout.sides[0].frame.width + layout.sides[1].frame.width + PAIR_SIGN_WIDTH
          : widest
      expect(total, id).toBeLessThanOrEqual(300)
    }
  })
})

/* ---------- navnene ved kofaktorbuene ---------- */

describe('sidestoffene ved kofaktorbuen kan velges hver for seg', () => {
  const viewOf = (reactionId: string) => {
    const view = edgeViews.find((v) => v.reaction.id === reactionId)
    if (!view) throw new Error(`${reactionId} er ikke tegnet`)
    return view
  }

  test('delene satt sammen gir nøyaktig teksten layouten regner plass til', () => {
    expect(edgeViews.length).toBeGreaterThan(20)
    for (const view of edgeViews) {
      expect(view.inParts.map((part) => part.text).join(' + '), view.reaction.id).toBe(view.inText)
      expect(view.outParts.map((part) => part.text).join(' + '), view.reaction.id).toBe(
        view.outText,
      )
    }
    const step = pathwaySteps(graph, 'tca-cycle').find((s) => s.reaction.id === 'citrate-synthase')
    if (!step) throw new Error('sitratsyntase mangler i sitronsyresyklusen')
    expect(
      participantParts(graph, step.coProducts)
        .map((part) => part.text)
        .join(' + '),
    ).toBe(participantsText(graph, step.coProducts))
  })

  test('hver del bærer metabolitt-id-en og det fulle navnet', () => {
    const pdh = viewOf('pyruvate-dehydrogenase')
    expect(pdh.inParts.map((part) => part.id)).toEqual(['coa', 'nad'])
    expect(pdh.outParts.map((part) => part.id)).toEqual(['carbon-dioxide', 'nadh', 'proton'])
    expect(pdh.inParts[0]).toMatchObject({ text: 'CoA', full: 'koenzym A', station: false })
    const hexokinase = viewOf('hexokinase')
    expect(hexokinase.inParts).toEqual([
      { id: 'atp', text: 'ATP', full: 'ATP', station: false, actor: false },
    ])
  })

  test('et sidestoff er bare en stasjon når det har en node på kartet', () => {
    // Kofaktorer og ioner (ATP, NADH, H⁺, vann) har stasjoner i oksidativ fosforylering,
    // men regnes ikke som stasjoner her: «Skjul navn» skal ikke blanke ut ATP og NADH ved
    // buene i hele kartet (quizStations i src/map/view.ts).
    const stations = new Set(
      [...map.nodes.values(), ...map.ghosts]
        .map((node) => node.metabolite)
        .filter((id) => {
          const kind = graph.metabolites.get(id)?.kind
          return kind !== 'currency' && kind !== 'ion'
        }),
    )
    expect(stations.has('atp')).toBe(false)
    expect(stations.has('ubiquinol')).toBe(true)
    expect([...map.nodes.values()].some((node) => node.metabolite === 'atp')).toBe(true)
    for (const view of edgeViews) {
      for (const part of [...view.inParts, ...view.outParts]) {
        expect(part.station, `${view.reaction.id}: ${part.id}`).toBe(stations.has(part.id))
      }
    }
  })

  test('kofaktorene på glykolysen og ringen har strukturformel i panelet', () => {
    // H⁺, Ca²⁺, elektronbærerne og 2,4-dinitrofenol (frikopleren, som ikke er et stoff
    // kroppen lager) er ikke tegnet. Alt annet ved buene skal ha en tegning.
    const undrawn = new Set<string>()
    for (const view of edgeViews) {
      // Prosesstrinnene (modulukene 16–18) har makromolekyler ved buene.
      if (view.reaction.flags.includes('process')) continue
      for (const part of [...view.inParts, ...view.outParts]) {
        if (!getStructure(part.id)) undrawn.add(part.id)
      }
    }
    // Fra glykogenmetabolismen: UTP og UDP har ingen tegning ennå (ingen filer under
    // structures/). Fra nedbrytningen av fettsyrer: karnitin har heller ingen tegning. CTP,
    // CMP, serin, pyrofosfat og acyl-CoA (med kjeden som plassholderen R) fra lipidsyntesen
    // (moduluke 15) har tegning. Fra kolesterolet (moduluke 15): O₂ ved buene til
    // skvalenmonooksygenase og kolesterol-7α-hydroksylase har ingen tegning (ingen fil under
    // structures/; i elektrontransportkjeden står oksygen som stasjon, ikke ved en bue). Fra
    // purinsyntesen (moduluke 16): glysin, N¹⁰-formyl-THF og THF har ingen tegning, og fra
    // nedbrytningen har H₂O₂ og ribose-1-fosfat ingen. Fra de andre nukleotidveiene: FMN,
    // FMNH₂, metylen-THF, PRPP og tioredoksin har ingen.
    expect([...undrawn].sort()).toEqual([
      '2-4-dinitrophenol',
      'carnitine',
      'fmn',
      'fmnh2',
      'glycine',
      'hydrogen-peroxide',
      'methylene-thf',
      'n10-formyl-thf',
      'oxygen',
      'proton',
      'prpp',
      'ribose-1-phosphate',
      'tetrahydrofolate',
      'thioredoxin-oxidized',
      'thioredoxin-reduced',
      'udp',
      'utp',
    ])
    for (const id of ['atp', 'adp', 'nad', 'nadh', 'fad', 'fadh2', 'gtp', 'gdp', 'coa', 'pi']) {
      expect(getStructure(id), id).toBeDefined()
    }
    expect(getStructure('carbon-dioxide')).toBeDefined()
    expect(getStructure('water')).toBeDefined()
  })
})

/* ---------- koenzymene ---------- */

describe('koenzymene i PDH-komplekset og på enzymene i ringen har strukturformel', () => {
  const enzyme = (id: string) => {
    const found = graph.enzymes.get(id)
    if (!found) throw new Error(`enzymet ${id} mangler`)
    return found
  }
  const structuresOf = (cofactors: readonly { name: { nb: string }; structures: string[] }[]) =>
    Object.fromEntries(cofactors.map((c) => [c.name.nb, c.structures]))

  test('E1, E2 og E3: hvert koenzym viser til tegningen sin', () => {
    const pdh = enzyme('pyruvate-dehydrogenase-enzyme')
    expect(pdh.subunits.map((s) => [s.id, structuresOf(s.cofactors)])).toEqual([
      ['e1', { tiaminpyrofosfat: ['thiamine-pyrophosphate'] }],
      ['e2', { liponsyre: ['lipoamide', 'dihydrolipoamide'], 'koenzym A': ['coenzyme-a'] }],
      ['e3', { FAD: ['fad', 'fadh2'], 'NAD⁺': ['nad', 'nadh'] }],
    ])
  })

  test('to tegninger på ett koenzym er de to formene av et par', () => {
    let pairs = 0
    for (const item of graph.enzymes.values()) {
      const all = [...item.cofactors, ...item.subunits.flatMap((s) => s.cofactors)]
      for (const cofactor of all) {
        for (const id of cofactor.structures) expect(getStructure(id), id).toBeDefined()
        if (cofactor.structures.length !== 2) continue
        const [first, second] = cofactor.structures.map(structureFor)
        expect(pairOf(first), `${item.id}: ${cofactor.name.nb}`).toBe(second)
        pairs += 1
      }
    }
    expect(pairs).toBeGreaterThanOrEqual(3)
  })

  test('biotin på pyruvatkarboksylase, og de samme koenzymene på α-ketoglutaratdehydrogenase', () => {
    expect(structuresOf(enzyme('pyruvate-carboxylase-enzyme').cofactors)).toEqual({
      biotin: ['biotin'],
    })
    expect(structuresOf(enzyme('alpha-ketoglutarate-dehydrogenase-enzyme').cofactors)).toEqual({
      tiaminpyrofosfat: ['thiamine-pyrophosphate'],
      'koenzym A': ['coenzyme-a'],
      'NAD⁺': ['nad', 'nadh'],
      liponsyre: ['lipoamide', 'dihydrolipoamide'],
      FAD: ['fad', 'fadh2'],
    })
    // Et koenzym uten tegning (jern-svovelsentrene) står uten.
    const sdh = structuresOf(enzyme('succinate-dehydrogenase-enzyme').cofactors)
    expect(sdh.FAD).toEqual(['fad', 'fadh2'])
    expect(sdh['jern-svovelsentre']).toEqual([])
  })

  test('store koenzymer har en forkortet form som får plass ved siden av delenzymet', () => {
    for (const id of ['coenzyme-a', 'nad', 'fad', 'thiamine-pyrophosphate', 'lipoamide']) {
      const structure = structureFor(id)
      const level = structureLevels(structure)
      expect(level, id).toBeGreaterThan(0)
      const whole = structureBox(structure, { scale: 20 })
      const short = structureBox(structure, {
        scale: 20,
        abbreviation: level,
        compactCarboxylate: true,
      })
      expect(short.width * short.height, id).toBeLessThan(whole.width * whole.height)
      expect(short.width, id).toBeLessThanOrEqual(250)
    }
  })
})

/* ---------- uthevingene ---------- */

describe('structureChange på PDH-trinnet, ringen og pyruvatkarboksylase', () => {
  const STEPS = [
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
  ] as const
  const change = (id: string) => {
    const found = graph.reactions.get(id)?.structureChange
    if (!found) throw new Error(`${id} mangler structureChange`)
    return found
  }
  /** Atomene taggene treffer i en metabolitts tegning. */
  const atoms = (metaboliteId: string, tags: readonly string[]) =>
    structureFor(metaboliteId)
      .atoms.filter((atom) => atom.tags.some((tag) => tags.includes(tag)))
      .map((atom) => atom.id)
      .sort()
  const lit = (reactionId: string, metaboliteId: string) =>
    atoms(metaboliteId, change(reactionId).highlight[metaboliteId] ?? [])

  test('alle ti trinnene har utheving på substrat og produkt, som utkast og tillegg', () => {
    for (const id of STEPS) {
      const reaction = graph.reactions.get(id)
      if (!reaction) throw new Error(`${id} mangler`)
      const main = reaction.participants.filter((p) => p.role === 'main').map((p) => p.m)
      expect(Object.keys(change(id).highlight).sort(), id).toEqual([...new Set(main)].sort())
      expect(change(id).review.status, id).toBe('draft')
      expect(change(id).review.note ?? '', id).toMatch(/^Ikke fra forelesning/)
      expect(change(id).note, id).toBeTruthy()
      for (const [metaboliteId, tags] of Object.entries(change(id).highlight)) {
        const known = structureTags(structureFor(metaboliteId))
        for (const tag of tags) expect(known, `${id}: ${metaboliteId}`).toContain(tag)
      }
    }
    // Transporten av pyruvat endrer ingenting i molekylet.
    expect(graph.reactions.get('pyruvate-carrier')?.structureChange).toBeUndefined()
  })

  test('karboksylgruppen i pyruvat utheves som CO₂ bare i PDH-trinnet', () => {
    const using = [...graph.reactions.values()]
      .filter((r) => r.structureChange?.highlight.pyruvate?.includes('leaves-as-co2'))
      .map((r) => r.id)
    expect(using).toEqual(['pyruvate-dehydrogenase'])
    expect(lit('pyruvate-dehydrogenase', 'pyruvate')).toEqual(['C1', 'O1a', 'O1b'])
    // Pyruvatkarboksylase uthever metylkarbonet, som får den nye karboksylgruppen.
    expect(lit('pyruvate-carboxylase', 'pyruvate')).toEqual(['C3'])
    expect(lit('pyruvate-carboxylase', 'oxaloacetate')).toEqual(['C4', 'O4a', 'O4b'])
  })

  test('de to dekarboksyleringene i ringen: karboksylgruppen som går, og ikke de andre', () => {
    // Isositrat: karboksylgruppen på C3 (C6) går, og CHOH på C2 oksideres.
    expect(lit('isocitrate-dehydrogenase', 'isocitrate')).toEqual([
      'C2',
      'C6',
      'H2',
      'O2',
      'O6a',
      'O6b',
    ])
    expect(lit('isocitrate-dehydrogenase', 'alpha-ketoglutarate')).toEqual(['C2', 'O2'])
    // α-ketoglutarat: karboksylgruppen ved siden av ketogruppen (C1) går.
    expect(lit('alpha-ketoglutarate-dehydrogenase', 'alpha-ketoglutarate')).toEqual([
      'C1',
      'O1a',
      'O1b',
    ])
  })

  test('tioesteren: dannes i PDH og α-ketoglutaratdehydrogenase, spaltes i trinn 5', () => {
    // Bare den nye bindingen utheves, ikke hele acyl-gruppen: da synes det hvor den sitter.
    expect(lit('pyruvate-dehydrogenase', 'acetyl-coa')).toEqual(['C1Y', 'O1Y', 'S1P'])
    expect(lit('alpha-ketoglutarate-dehydrogenase', 'succinyl-coa')).toEqual(['C4Y', 'O4Y', 'S1P'])
    expect(lit('succinyl-coa-synthetase', 'succinyl-coa')).toEqual(['C4Y', 'O4Y', 'S1P'])
    // Tioesterkarbonet blir den frie karboksylgruppen på C4 i suksinat.
    expect(lit('succinyl-coa-synthetase', 'succinate')).toEqual(['C4', 'O4a', 'O4b'])
    expect(change('succinyl-coa-synthetase').align).toEqual({
      'succinyl-coa': 'C4Y',
      succinate: 'C4',
    })
  })

  test('sitratsyntase og akonitase: acetylarmen og OH-gruppen', () => {
    expect(lit('citrate-synthase', 'acetyl-coa')).toEqual(['C1Y', 'C2Y', 'O1Y'])
    expect(lit('citrate-synthase', 'oxaloacetate')).toEqual(['C2', 'O2'])
    expect(lit('citrate-synthase', 'citrate')).toEqual(['C4', 'C5', 'O3', 'O5a', 'O5b'])
    expect(lit('aconitase', 'citrate')).toEqual(['O3'])
    expect(lit('aconitase', 'isocitrate')).toEqual(['O2'])
  })

  test('trinn 6 til 8: dobbeltbindingen, vannet og OH-gruppen som oksideres', () => {
    expect(lit('succinate-dehydrogenase', 'succinate')).toEqual(['C2', 'C3'])
    expect(lit('succinate-dehydrogenase', 'fumarate')).toEqual(['C2', 'C3'])
    // Dobbeltbindingen i fumarat er tegnet som trans og bærer taggen på selve bindingen.
    const fumarate = structureFor('fumarate')
    const double = fumarate.bonds.find((bond) => bond.tags.includes('trans'))
    expect(double).toMatchObject({ order: 2 })
    expect(lit('fumarase', 'fumarate')).toEqual(['C2', 'C3'])
    expect(lit('fumarase', 'malate')).toEqual(['O2'])
    expect(lit('malate-dehydrogenase', 'malate')).toEqual(['C2', 'H2', 'O2'])
    expect(lit('malate-dehydrogenase', 'oxaloacetate')).toEqual(['C2', 'O2'])
  })
})

/* ---------- det som tegnes ---------- */

describe('det ferdige oppsettet (tegnet på tjeneren)', () => {
  const viewOf = (reactionId: string) => {
    const view = edgeViews.find((v) => v.reaction.id === reactionId)
    if (!view) throw new Error(`${reactionId} er ikke tegnet`)
    return view
  }
  const edgeMarkup = (reactionId: string) =>
    render(MapEdge, {
      props: {
        view: viewOf(reactionId),
        selected: false,
        enzymeSelected: false,
        nameHidden: false,
        step: 'atom',
      },
    }).body
  /** Navnene ved kofaktorbuen, med attributtene MapCanvas og tastaturet trenger. */
  const cofactorNames = (markup: string) =>
    [...markup.matchAll(/<tspan([^>]*mk-cofactor-name[^>]*)>([^<]*)<\/tspan>/g)].map(
      ([, attributes, text]) => ({
        id: /data-id="([^"]+)"/.exec(attributes)?.[1],
        kind: /data-kind="([^"]+)"/.exec(attributes)?.[1],
        label: /aria-label="([^"]+)"/.exec(attributes)?.[1],
        button: attributes.includes('role="button"') && attributes.includes('tabindex="0"'),
        reveal: /data-reveal="([^"]+)"/.exec(attributes)?.[1],
        text,
      }),
    )
  const svgs = (markup: string) => markup.match(/<svg[^>]*structure-svg[^>]*>/g) ?? []

  test('hvert navn ved en kofaktorbue er en knapp som peker på metabolitten', () => {
    for (const id of ['hexokinase', 'gapdh', 'pyruvate-dehydrogenase', 'succinate-dehydrogenase']) {
      const view = viewOf(id)
      const names = cofactorNames(edgeMarkup(id))
      expect(
        names.map((name) => name.id),
        id,
      ).toEqual([...view.inParts, ...view.outParts].map((part) => part.id))
      for (const name of names) {
        expect(name, `${id}: ${name.id}`).toMatchObject({ kind: 'metabolite', button: true })
        expect(name.reveal, `${id}: ${name.id}`).toBeUndefined()
      }
    }
    const pdh = cofactorNames(edgeMarkup('pyruvate-dehydrogenase'))
    expect(pdh.map((name) => `${name.label} = ${name.text}`)).toEqual([
      'Brukes: koenzym A = CoA',
      'Brukes: NAD⁺ = NAD⁺',
      'Dannes: karbondioksid = CO₂',
      'Dannes: NADH = NADH',
      'Dannes: H⁺ = H⁺',
    ])
  })

  test('«Skjul navn» gjelder stasjonene: et sidestoff uten stasjon står med navnet sitt', () => {
    app.setHidden('metabolites', true)
    try {
      const view = viewOf('pyruvate-dehydrogenase')
      const names = cofactorNames(edgeMarkup('pyruvate-dehydrogenase'))
      for (const part of [...view.inParts, ...view.outParts]) {
        const name = names.find((n) => n.id === part.id)
        // Regelen er den samme som for reguleringsmerkene: bare stoffer som også er en
        // stasjon på kartet, blir «?» og må avsløres før de kan velges.
        expect(name?.text, part.id).toBe(part.station ? '?' : part.text)
        expect(name?.reveal, part.id).toBe(part.station ? part.id : undefined)
      }
      // Et tenkt sidestoff som også er en stasjon, skjules og kan avsløres.
      const masked = {
        ...view,
        inParts: view.inParts.map((part) => ({ ...part, station: true })),
      }
      const markup = render(MapEdge, {
        props: {
          view: masked,
          selected: false,
          enzymeSelected: false,
          nameHidden: false,
          step: 'atom',
        },
      }).body
      const hidden = cofactorNames(markup).filter((name) => name.reveal !== undefined)
      expect(hidden.map((name) => [name.id, name.text])).toEqual(
        view.inParts.map((part) => [part.id, '?']),
      )
      for (const name of hidden) expect(name.label).not.toContain('NAD')
    } finally {
      app.setHidden('metabolites', false)
    }
  })

  test('panelet for NAD⁺ tegner NAD⁺ og NADH side om side, og sitrat har ikke noe par', () => {
    // Strukturformelen står i en sammenleggbar seksjon som tegnes når den åpnes
    // (design/SPEC.md 3.4). Lukket står bare raden, uten tegning.
    const panel = (id: string) => {
      const metabolite = graph.metabolites.get(id)
      if (!metabolite) throw new Error(`${id} mangler`)
      return render(MetaboliteDetail, { props: { graph, metabolite } }).body
    }
    resetSections()
    const closed = panel('nad')
    expect(closed).toContain('data-section="structure"')
    expect(closed).not.toContain('md-pair')
    expect(svgs(closed)).toHaveLength(0)
    setSectionOpen('structure', true)
    const nad = panel('nad')
    const pair = nad.slice(nad.indexOf('md-pair'))
    expect(nad).toContain('md-pair')
    expect(
      svgs(pair)
        .slice(0, 2)
        .map((svg) => /aria-label="([^"]+)"/.exec(svg)?.[1]),
    ).toEqual(['Strukturformel for NAD⁺', 'Strukturformel for NADH'])
    // Partneren er en lenke, og paret har sitt eget utkastmerke.
    expect(pair).toContain('Åpne NADH')
    expect(pair).not.toContain('Åpne NAD⁺')
    expect(pair).toMatch(/ip-flag tone-amber[^>]*>[\s\S]*?utkast/)
    for (const id of ['nadh', 'atp', 'adp', 'gtp', 'gdp', 'fad', 'fadh2']) {
      expect(panel(id), id).toContain('md-pair')
    }
    for (const id of ['citrate', 'coa', 'carbon-dioxide', 'water', 'pi']) {
      expect(panel(id), id).not.toContain('md-pair')
      expect(svgs(panel(id)).length, id).toBe(1)
    }
    resetSections()
  })

  test('koenzymene i PDH-komplekset: en tegning eller et par ved hvert, merket som utkast', () => {
    const pdh = graph.enzymes.get('pyruvate-dehydrogenase-enzyme')
    if (!pdh) throw new Error('PDH-komplekset mangler')
    const drawn = pdh.subunits.flatMap((subunit) =>
      subunit.cofactors.map((cofactor) => {
        const { body } = render(CofactorStructures, { props: { graph, cofactor } })
        return {
          name: cofactor.name.nb,
          drawings: svgs(body.split('<details')[0]).length,
          draft: body.includes('badge-draft') && !body.includes('badge-checked'),
          whole: body.includes('<details'),
          links: [...body.matchAll(/title="Åpne ([^"]+)"/g)].map((m) => m[1]),
        }
      }),
    )
    expect(drawn).toEqual([
      { name: 'tiaminpyrofosfat', drawings: 1, draft: true, whole: true, links: [] },
      { name: 'liponsyre', drawings: 2, draft: true, whole: true, links: [] },
      { name: 'koenzym A', drawings: 1, draft: true, whole: false, links: ['CoA'] },
      { name: 'FAD', drawings: 2, draft: true, whole: false, links: ['FAD', 'FADH₂'] },
      { name: 'NAD⁺', drawings: 2, draft: true, whole: false, links: ['NAD⁺', 'NADH'] },
    ])
    // Uten `structures` tegnes ingenting, og er «Strukturer» skjult, holdes tegningen tilbake.
    const none = { ...pdh.subunits[0].cofactors[0], structures: [] }
    expect(render(CofactorStructures, { props: { graph, cofactor: none } }).body).not.toContain(
      '<svg',
    )
    app.setHidden('structures', true)
    try {
      const { body } = render(CofactorStructures, {
        props: { graph, cofactor: pdh.subunits[2].cofactors[1] },
      })
      expect(body).not.toContain('<svg')
    } finally {
      app.setHidden('structures', false)
    }
  })
})
