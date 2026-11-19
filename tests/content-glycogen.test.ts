// Fasittester for glykogenmetabolismen (content/*/glycogen.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, ut fra forelesningen om
// glykogenmetabolisme (moduluke 14). Regnskapene regnes alltid ut fra støkiometrien i
// reaksjonene, aldri fra `net` i veien. Glykogen er en polymer, så «glycogen: 1» betyr
// én glukoseenhet i glykogenet.
import { describe, expect, test } from 'vitest'
import { addLedgers, type Ledger, pathwayLedger, reactionLedger } from '../src/derive/energy'
import { pathwaySteps, pathwaysOfReaction, reactionById } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction, Regulation } from '../src/model/schema'

const { graph, problems } = loadGraph()

const PATHWAYS = ['glycogenesis', 'glycogenolysis', 'glycogenolysis-liver', 'glycogen-debranching']

const REACTIONS = [
  'phosphoglucomutase',
  'udp-glucose-pyrophosphorylase',
  'pyrophosphatase',
  'glycogen-synthase',
  'glycogen-branching',
  'glycogen-phosphorylase',
  'debranching-transferase',
  'debranching-glucosidase',
]

const ENZYMES = [
  'phosphoglucomutase-enzyme',
  'udp-glucose-pyrophosphorylase-enzyme',
  'pyrophosphatase-enzyme',
  'glycogen-synthase-enzyme',
  'glycogen-branching-enzyme',
  'glycogen-phosphorylase-enzyme',
  'glycogen-debranching-enzyme',
]

const METABOLITES = [
  'glycogen',
  'glucose-1-phosphate',
  'phosphorylase-kinase',
  'protein-phosphatase-1',
]

const LECTURE = 'lecture-glycogen-metabolism'

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
  return found
}

function stepIds(pathwayId: string): string[] {
  return pathwaySteps(graph, pathwayId).map((s) => s.reaction.id)
}

/** Regulatorene som gjelder i et vev: punkter uten `tissues` gjelder overalt. */
function regulatorsIn(
  reactionId: string,
  effect: Regulation['effect'],
  tissue?: string,
  mechanism?: Regulation['mechanism'],
): string[] {
  const ids = reaction(reactionId)
    .regulation.filter((r) => r.effect === effect)
    .filter((r) => !tissue || !r.tissues || r.tissues.includes(tissue))
    .filter((r) => !mechanism || r.mechanism === mechanism)
    .map((r) => r.by)
  return [...new Set(ids)].sort()
}

function regulation(reactionId: string, by: string): Regulation[] {
  return reaction(reactionId).regulation.filter((r) => r.by === by)
}

/* ---------- validering og status ---------- */

describe('glykogen: innholdet er gyldig', () => {
  test('valideringen gir ingen problemer for glykogenfilene', () => {
    const ids = [...PATHWAYS, ...REACTIONS, ...ENZYMES, ...METABOLITES]
    const mine = problems.filter(
      (p) =>
        (p.file ?? '').endsWith('/glycogen.yaml') ||
        ids.some((id) => (p.entity ?? '').endsWith(`:${id}`)),
    )
    expect(mine.map(formatProblem)).toEqual([])
  })

  test('alle innføringene finnes', () => {
    for (const id of PATHWAYS) expect(graph.pathways.has(id), id).toBe(true)
    for (const id of REACTIONS) expect(graph.reactions.has(id), id).toBe(true)
    for (const id of ENZYMES) expect(graph.enzymes.has(id), id).toBe(true)
    for (const id of METABOLITES) expect(graph.metabolites.has(id), id).toBe(true)
  })

  test('alt er utkast, ingenting er satt til sjekket', () => {
    for (const id of PATHWAYS) expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
    for (const id of REACTIONS) expect(graph.reactions.get(id)?.review.status, id).toBe('draft')
    for (const id of ENZYMES) expect(graph.enzymes.get(id)?.review.status, id).toBe('draft')
    for (const id of METABOLITES) expect(graph.metabolites.get(id)?.review.status, id).toBe('draft')
  })

  test('veiene er tegnet på kartet (active), og den planlagte samleveien er tatt ut', () => {
    for (const id of PATHWAYS) expect(graph.pathways.get(id)?.status, id).toBe('active')
    // Området til den planlagte veien glycogen-metabolism er tatt over av de fire veiene.
    expect(graph.pathways.has('glycogen-metabolism')).toBe(false)
  })

  test('hver reaksjon, hvert enzym og hver vei viser til glykogenforelesningen med side', () => {
    const entries = [
      ...REACTIONS.map((id) => ({ id, review: graph.reactions.get(id)?.review })),
      ...ENZYMES.map((id) => ({ id, review: graph.enzymes.get(id)?.review })),
      ...PATHWAYS.map((id) => ({ id, review: graph.pathways.get(id)?.review })),
      ...METABOLITES.map((id) => ({ id, review: graph.metabolites.get(id)?.review })),
    ]
    for (const { id, review } of entries) {
      const ref = review?.sources.find((s) => s.source === LECTURE)
      expect(ref, id).toBeDefined()
      expect(ref?.loc ?? '', id).toMatch(/^s\. \d/)
    }
  })

  test('alle reaksjonene skjer i cytosol', () => {
    for (const id of REACTIONS) expect(reaction(id).compartment, id).toBe('cytosol')
  })
})

/* ---------- glykogen som polymer ---------- */

describe('glykogen: polymeren regnes per glukoseenhet', () => {
  test('glykogen og glukose-1-fosfat er hovedstoffer med seks karbon per enhet', () => {
    for (const id of ['glycogen', 'glucose-1-phosphate']) {
      expect(graph.metabolites.get(id)).toMatchObject({ kind: 'main', carbons: 6 })
    }
  })

  test('forgrening og flytting av en kjedebit endrer ikke antall glukoseenheter', () => {
    expect(reactionLedger(reaction('glycogen-branching'))).toEqual({})
    expect(reactionLedger(reaction('debranching-transferase'))).toEqual({})
  })

  test('glykogensyntase legger til én enhet, fosforylase og glukosidase fjerner én', () => {
    expect(reactionLedger(reaction('glycogen-synthase'))['glycogen']).toBe(1)
    expect(reactionLedger(reaction('glycogen-phosphorylase'))['glycogen']).toBe(-1)
    expect(reactionLedger(reaction('debranching-glucosidase'))['glycogen']).toBe(-1)
  })
})

/* ---------- glykogensyntesen ---------- */

describe('glykogensyntesen (glykogenesen)', () => {
  const steps = pathwaySteps(graph, 'glycogenesis')

  test('trinnene: fosfoglukomutase, UDP-glukose-pyrofosforylase, pyrofosfatase, syntase, forgrening', () => {
    expect(steps.map((s) => s.reaction.id)).toEqual([
      'phosphoglucomutase',
      'udp-glucose-pyrophosphorylase',
      'pyrophosphatase',
      'glycogen-synthase',
      'glycogen-branching',
    ])
    expect(steps.map((s) => s.step.times)).toEqual([1, 1, 1, 1, 1])
  })

  test('hovedlinjen henger sammen: glukose-6-fosfat → glukose-1-fosfat → UDP-glukose → glykogen', () => {
    // Veien er `branched` (pyrofosfatase er en sidereaksjon), så valideringen sjekker
    // ikke sammenhengen. Her sjekkes hovedlinjen uten sidereaksjonen.
    expect(graph.pathways.get('glycogenesis')?.topology).toBe('branched')
    const main = steps.filter((s) => s.reaction.id !== 'pyrophosphatase')
    const chain = [
      main[0].substrates.map((p) => p.m),
      ...main.map((s) => s.products.map((p) => p.m)),
    ]
    expect(chain).toEqual([
      ['glucose-6-phosphate'],
      ['glucose-1-phosphate'],
      ['udp-glucose'],
      ['glycogen'],
      ['glycogen'],
    ])
    for (let i = 1; i < main.length; i++) {
      const produced = main[i - 1].products.map((p) => p.m)
      expect(
        main[i].substrates.some((p) => produced.includes(p.m)),
        main[i].reaction.id,
      ).toBe(true)
    }
  })

  test('utregnet netto per glukoseenhet: koster én UTP, og pyrofosfatet ender som to fosfat', () => {
    const expected: Ledger = {
      'glucose-6-phosphate': -1,
      glycogen: 1,
      utp: -1,
      udp: 1,
      pi: 2,
      water: -1,
    }
    expect(pathwayLedger(graph, 'glycogenesis')).toEqual(expected)
  })

  test('UDP-glukose er den aktiverte formen: glukose-1-fosfat + UTP → UDP-glukose + PPᵢ', () => {
    expect(reactionLedger(reaction('udp-glucose-pyrophosphorylase'))).toEqual({
      'glucose-1-phosphate': -1,
      utp: -1,
      'udp-glucose': 1,
      ppi: 1,
    })
    expect(reactionLedger(reaction('pyrophosphatase'))).toEqual({ ppi: -1, water: -1, pi: 2 })
  })

  test('pyrofosfatase er irreversibel, og ΔG°′ er tallet fra forelesningen om β-oksidasjon', () => {
    // Reaksjonen deles med aktiveringen av fettsyrer, og har derfor begge forelesningene som kilde.
    const pyrophosphatase = reaction('pyrophosphatase')
    expect(pyrophosphatase.reversible).toBe(false)
    expect(pyrophosphatase.deltaG0).toBe(-19)
    expect(pyrophosphatase.review.sources.map((s) => s.source).sort()).toEqual([
      'lecture-beta-oxidation-ketogenesis',
      LECTURE,
    ])
  })

  test('glykogensyntase: UDP-glukose inn, UDP ut, irreversibel og hastighetsbegrensende', () => {
    const synthase = reaction('glycogen-synthase')
    expect(reactionLedger(synthase)).toEqual({ 'udp-glucose': -1, glycogen: 1, udp: 1 })
    expect(synthase.reversible).toBe(false)
    const rateLimiting = steps
      .filter((s) => s.reaction.flags.includes('rate-limiting'))
      .map((s) => s.reaction.id)
    expect(rateLimiting).toEqual(['glycogen-synthase'])
  })

  test('fosfoglukomutase går baklengs her, med merknad', () => {
    expect(steps[0].step.dir).toBe('reverse')
    expect(steps[0].step.note?.length ?? 0).toBeGreaterThan(0)
    expect(steps.slice(1).every((s) => s.step.dir === 'forward')).toBe(true)
  })

  test('glykogenin er omtalt under glykogensyntase', () => {
    expect(reaction('glycogen-synthase').explanation ?? '').toMatch(/glykogenin/i)
  })
})

/* ---------- glykogenolysen ---------- */

describe('glykogenolysen', () => {
  const steps = pathwaySteps(graph, 'glycogenolysis')

  test('trinnene: glykogenfosforylase, så fosfoglukomutase forover', () => {
    expect(steps.map((s) => s.reaction.id)).toEqual([
      'glycogen-phosphorylase',
      'phosphoglucomutase',
    ])
    expect(steps.every((s) => s.step.dir === 'forward')).toBe(true)
    expect(graph.pathways.get('glycogenolysis')?.topology ?? 'linear').toBe('linear')
  })

  test('utregnet netto per glukoseenhet: glykogen + Pᵢ → glukose-6-fosfat, uten ATP', () => {
    const expected: Ledger = { glycogen: -1, pi: -1, 'glucose-6-phosphate': 1 }
    expect(pathwayLedger(graph, 'glycogenolysis')).toEqual(expected)
  })

  test('fosforolyse, ikke hydrolyse: fosfat inn, ikke vann, og produktet er glukose-1-fosfat', () => {
    const ledger = reactionLedger(reaction('glycogen-phosphorylase'))
    expect(ledger).toEqual({ glycogen: -1, pi: -1, 'glucose-1-phosphate': 1 })
    expect(ledger['water']).toBeUndefined()
    expect(ledger['glucose']).toBeUndefined()
  })

  test('glykogenfosforylase er irreversibel og hastighetsbegrensende', () => {
    const phosphorylase = reaction('glycogen-phosphorylase')
    expect(phosphorylase.reversible).toBe(false)
    expect(phosphorylase.flags).toContain('rate-limiting')
  })

  test('fosfoglukomutase er reversibel og skrevet i nedbrytningens retning', () => {
    const mutase = reaction('phosphoglucomutase')
    expect(mutase.reversible).toBe(true)
    expect(reactionLedger(mutase)).toEqual({ 'glucose-1-phosphate': -1, 'glucose-6-phosphate': 1 })
  })

  test('muskel: veien stopper på glukose-6-fosfat, uten glukose-6-fosfatase', () => {
    expect(stepIds('glycogenolysis')).not.toContain('glucose-6-phosphatase')
    expect(pathwayLedger(graph, 'glycogenolysis')['glucose']).toBeUndefined()
  })
})

describe('glykogenolysen i lever', () => {
  test('de samme to trinnene, og så glukose-6-fosfatase', () => {
    expect(stepIds('glycogenolysis-liver')).toEqual([
      ...stepIds('glycogenolysis'),
      'glucose-6-phosphatase',
    ])
  })

  test('utregnet netto: glykogen + vann → fri glukose, fosfatet går i null, ingen ATP', () => {
    const ledger = pathwayLedger(graph, 'glycogenolysis-liver')
    const expected: Ledger = { glycogen: -1, water: -1, glucose: 1 }
    expect(ledger).toEqual(expected)
    expect(ledger['pi']).toBeUndefined()
  })

  test('glukose-6-fosfatase er glukoneogenesens reaksjon, i ER-lumen, og er irreversibel', () => {
    const g6pase = reaction('glucose-6-phosphatase')
    expect(g6pase.compartment).toBe('er-lumen')
    expect(g6pase.reversible).toBe(false)
    const users = pathwaysOfReaction(graph, 'glucose-6-phosphatase').map((hit) => hit.pathway.id)
    expect(users).toContain('glycogenolysis-liver')
  })
})

describe('avgrening av glykogen', () => {
  test('to trinn med ett og samme enzym: transferase, så glukosidase', () => {
    const steps = pathwaySteps(graph, 'glycogen-debranching')
    expect(steps.map((s) => s.reaction.id)).toEqual([
      'debranching-transferase',
      'debranching-glucosidase',
    ])
    expect(steps.map((s) => s.enzyme?.id)).toEqual([
      'glycogen-debranching-enzyme',
      'glycogen-debranching-enzyme',
    ])
  })

  test('utregnet netto per forgreningspunkt: fri glukose ved hydrolyse, ikke glukose-1-fosfat', () => {
    const ledger = pathwayLedger(graph, 'glycogen-debranching')
    const expected: Ledger = { glycogen: -1, water: -1, glucose: 1 }
    expect(ledger).toEqual(expected)
    expect(ledger['glucose-1-phosphate']).toBeUndefined()
    expect(ledger['pi']).toBeUndefined()
  })
})

/* ---------- syntese mot nedbrytning ---------- */

describe('glykogen: syntese og nedbrytning bruker hvert sitt sett enzymer', () => {
  test('bare fosfoglukomutase er felles, og den går motsatt vei i de to veiene', () => {
    const synthesis = pathwaySteps(graph, 'glycogenesis')
    const breakdown = pathwaySteps(graph, 'glycogenolysis')
    const shared = synthesis
      .map((s) => s.reaction.id)
      .filter((id) => breakdown.some((b) => b.reaction.id === id))
    expect(shared).toEqual(['phosphoglucomutase'])
    const dir = (steps: typeof synthesis) =>
      steps.find((s) => s.reaction.id === 'phosphoglucomutase')?.step.dir
    expect(dir(synthesis)).toBe('reverse')
    expect(dir(breakdown)).toBe('forward')
  })

  test('de regulerte trinnene er irreversible, så ingen av dem brukes baklengs', () => {
    for (const id of ['glycogen-synthase', 'glycogen-phosphorylase']) {
      expect(reaction(id).reversible, id).toBe(false)
      for (const hit of pathwaysOfReaction(graph, id)) {
        expect(hit.step.dir, `${id} i ${hit.pathway.id}`).toBe('forward')
      }
    }
  })

  test('én runde lagring og nedbrytning koster netto én UTP (UTP + H₂O → UDP + Pᵢ)', () => {
    const cycle = addLedgers(
      pathwayLedger(graph, 'glycogenesis'),
      pathwayLedger(graph, 'glycogenolysis'),
    )
    expect(cycle).toEqual({ utp: -1, water: -1, udp: 1, pi: 1 })
  })

  test('ingen av veiene har ATP, ADP eller NADH i regnskapet (forelesningen gir ikke noe utbytte)', () => {
    for (const id of PATHWAYS) {
      const ledger = pathwayLedger(graph, id)
      for (const cofactor of ['atp', 'adp', 'nad', 'nadh']) {
        expect(ledger[cofactor], `${id}: ${cofactor}`).toBeUndefined()
      }
      expect(Object.keys(graph.pathways.get(id)?.net ?? {}).sort(), id).toEqual(
        Object.keys(ledger).sort(),
      )
    }
  })
})

/* ---------- regulering: kaskaden ---------- */

describe('glykogen: hormonkaskaden (kovalent regulering)', () => {
  const UP = ['adrenaline', 'camp', 'glucagon', 'protein-kinase-a']
  const DOWN = ['insulin', 'protein-phosphatase-1']

  test('glykogenfosforylase: slås på av glukagon, adrenalin, cAMP, PKA, fosforylasekinase og Ca²⁺', () => {
    expect(regulatorsIn('glycogen-phosphorylase', 'activates', undefined, 'covalent')).toEqual(
      [...UP, 'calcium', 'phosphorylase-kinase'].sort(),
    )
    expect(regulatorsIn('glycogen-phosphorylase', 'inhibits', undefined, 'covalent')).toEqual(DOWN)
  })

  test('glykogensyntase: slås av av de samme signalene, og på av insulin og proteinfosfatase 1', () => {
    expect(regulatorsIn('glycogen-synthase', 'inhibits', undefined, 'covalent')).toEqual(UP)
    expect(regulatorsIn('glycogen-synthase', 'activates', undefined, 'covalent')).toEqual(DOWN)
  })

  test('resiprok regulering: hvert ledd i kaskaden virker motsatt på de to enzymene', () => {
    for (const by of [...UP, ...DOWN]) {
      const onPhosphorylase = regulation('glycogen-phosphorylase', by)
        .filter((r) => r.mechanism === 'covalent')
        .map((r) => r.effect)
      const onSynthase = regulation('glycogen-synthase', by)
        .filter((r) => r.mechanism === 'covalent')
        .map((r) => r.effect)
      expect(onPhosphorylase, by).toHaveLength(1)
      expect(onSynthase, by).toHaveLength(1)
      expect(onPhosphorylase[0], by).not.toBe(onSynthase[0])
    }
  })

  test('fosforylasekinase og Ca²⁺ virker bare på fosforylasen', () => {
    expect(regulation('glycogen-synthase', 'phosphorylase-kinase')).toEqual([])
    expect(regulation('glycogen-synthase', 'calcium')).toEqual([])
  })

  test('PKA virker direkte på syntasen, men via fosforylasekinase på fosforylasen', () => {
    const [onSynthase] = regulation('glycogen-synthase', 'protein-kinase-a')
    const [onPhosphorylase] = regulation('glycogen-phosphorylase', 'protein-kinase-a')
    expect(onSynthase.via).toBeUndefined()
    expect(onPhosphorylase.via ?? '').toMatch(/fosforylasekinase/)
    // Det siste leddet, fosforylasekinase, virker direkte.
    expect(regulation('glycogen-phosphorylase', 'phosphorylase-kinase')[0].via).toBeUndefined()
  })

  test('hormonene har hele kjeden i `via`, i riktig rekkefølge', () => {
    const order = ['reseptor', 'Gs', 'adenylylsyklase', 'cAMP', 'proteinkinase A']
    for (const hormone of ['glucagon', 'adrenaline']) {
      for (const [id, last] of [
        ['glycogen-phosphorylase', ['fosforylasekinase', 'glykogenfosforylase b']],
        ['glycogen-synthase', ['glykogensyntase a']],
      ] as const) {
        const via = regulation(id, hormone)[0].via ?? ''
        const positions = [...order, ...last].map((word) => via.indexOf(word))
        expect(
          positions.every((p) => p >= 0),
          `${hormone} → ${id}: ${via}`,
        ).toBe(true)
        expect(positions, `${hormone} → ${id}`).toEqual([...positions].sort((a, b) => a - b))
      }
    }
    for (const id of ['glycogen-phosphorylase', 'glycogen-synthase']) {
      const covalent = regulation(id, 'insulin').find((r) => r.mechanism === 'covalent')
      expect(covalent?.via ?? '', id).toMatch(/proteinfosfatase 1/)
    }
  })

  test('glukagon virker bare på lever, adrenalin på lever og muskel', () => {
    for (const id of ['glycogen-phosphorylase', 'glycogen-synthase']) {
      expect(regulation(id, 'glucagon')[0].tissues, id).toEqual(['liver'])
      expect([...(regulation(id, 'adrenaline')[0].tissues ?? [])].sort(), id).toEqual([
        'liver',
        'skeletal-muscle',
      ])
    }
  })

  test('det som ikke står i forelesningen (reseptor, Gs, adenylylsyklase, vev), er merket som tillegg', () => {
    for (const id of ['glycogen-phosphorylase', 'glycogen-synthase']) {
      const note = reaction(id).review.note ?? ''
      expect(note, id).toMatch(/Ikke fra forelesning/)
      expect(note, id).toMatch(/adenylylsyklase/)
    }
  })

  test('insulin øker også mengden glykogensyntase (induksjon)', () => {
    const mechanisms = regulation('glycogen-synthase', 'insulin').map((r) => r.mechanism)
    expect(mechanisms.sort()).toEqual(['covalent', 'induction'])
    expect(regulation('glycogen-synthase', 'insulin').every((r) => r.effect === 'activates')).toBe(
      true,
    )
  })

  test('signalene i kjeden finnes som signaler', () => {
    for (const id of [
      'glucagon',
      'adrenaline',
      'insulin',
      'protein-kinase-a',
      'phosphorylase-kinase',
      'protein-phosphatase-1',
    ]) {
      expect(graph.metabolites.get(id)?.kind, id).toBe('signal')
    }
  })
})

/* ---------- regulering: allosterisk, lever mot muskel ---------- */

describe('glykogen: allosterisk regulering er ulik i lever og muskel', () => {
  test('lever: glukose-6-fosfat, ATP og fri glukose hemmer fosforylasen, ingen allosterisk aktivator', () => {
    expect(regulatorsIn('glycogen-phosphorylase', 'inhibits', 'liver', 'allosteric')).toEqual([
      'atp',
      'glucose',
      'glucose-6-phosphate',
    ])
    expect(regulatorsIn('glycogen-phosphorylase', 'activates', 'liver', 'allosteric')).toEqual([])
  })

  test('muskel: glukose-6-fosfat og ATP hemmer fosforylasen, AMP aktiverer', () => {
    expect(
      regulatorsIn('glycogen-phosphorylase', 'inhibits', 'skeletal-muscle', 'allosteric'),
    ).toEqual(['atp', 'glucose-6-phosphate'])
    expect(
      regulatorsIn('glycogen-phosphorylase', 'activates', 'skeletal-muscle', 'allosteric'),
    ).toEqual(['amp'])
  })

  test('fri glukose gjelder bare lever, AMP bare muskel', () => {
    expect(regulation('glycogen-phosphorylase', 'glucose')[0].tissues).toEqual(['liver'])
    expect(regulation('glycogen-phosphorylase', 'amp')[0].tissues).toEqual(['skeletal-muscle'])
  })

  test('glukose-6-fosfat aktiverer syntasen og hemmer fosforylasen, i begge vev', () => {
    for (const tissue of ['liver', 'skeletal-muscle']) {
      expect(regulatorsIn('glycogen-synthase', 'activates', tissue, 'allosteric')).toEqual([
        'glucose-6-phosphate',
      ])
      expect(regulatorsIn('glycogen-synthase', 'inhibits', tissue, 'allosteric')).toEqual([])
    }
    expect(regulation('glycogen-synthase', 'glucose-6-phosphate')[0].tissues).toBeUndefined()
    expect(regulation('glycogen-phosphorylase', 'glucose-6-phosphate')[0].tissues).toBeUndefined()
  })

  test('bare glykogensyntase og glykogenfosforylase er regulert', () => {
    const regulated = REACTIONS.filter((id) => reaction(id).regulation.length > 0)
    expect(regulated.sort()).toEqual(['glycogen-phosphorylase', 'glycogen-synthase'])
  })
})
