// Fasittester for PDH-komplekset, sitronsyresyklusen og anaplerosen
// (content/*/tca.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, slik at en feil i en
// reaksjon, en glemt kofaktor eller en reaksjon som er snudd blir fanget. Utbyttet
// regnes alltid ut fra støkiometrien, aldri fra `net` i veien.
//
// Appen har ennå ingen mekanisme for P/O-forhold (2,5 ATP per NADH og 1,5 per FADH₂).
// Testene her teller derfor bare bærerne (NADH, FADH₂, GTP). Kursets «10 ATP per
// acetyl-CoA» testes når energiregnskapet (M5) er bygget.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayLedger,
  reactionLedger,
  scaleLedger,
} from '../src/derive/energy'
import {
  pathwayMetabolites,
  pathwaySteps,
  pathwaysOfReaction,
  reactionById,
  regulatedBy,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { shortName } from '../src/model/names'
import { formatProblem } from '../src/model/problem'
import type { Cofactor, Enzyme, Reaction, Review } from '../src/model/schema'
import { buildSheet } from '../src/sheet/rows'

const { graph, problems } = loadGraph()

/** De åtte trinnene i sitronsyresyklusen i rekkefølge, som reaksjons-id-er. */
const TCA_STEPS = [
  'citrate-synthase',
  'aconitase',
  'isocitrate-dehydrogenase',
  'alpha-ketoglutarate-dehydrogenase',
  'succinyl-coa-synthetase',
  'succinate-dehydrogenase',
  'fumarase',
  'malate-dehydrogenase',
]

/** De tre regulerte trinnene forelesningen nevner (s. 32). */
const REGULATED_STEPS = [
  'citrate-synthase',
  'isocitrate-dehydrogenase',
  'alpha-ketoglutarate-dehydrogenase',
]

const NEW_REACTIONS = [
  'pyruvate-carrier',
  'pyruvate-dehydrogenase',
  ...TCA_STEPS,
  'pyruvate-carboxylase',
]

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
  return found
}

function enzyme(id: string): Enzyme {
  const found = graph.enzymes.get(id)
  if (!found) throw new Error(`enzymet «${id}» finnes ikke i content/`)
  return found
}

function amount(ledger: Ledger, id: string): number {
  return ledger[id] ?? 0
}

function regulators(reactionId: string, effect: 'activates' | 'inhibits'): string[] {
  return reaction(reactionId)
    .regulation.filter((r) => r.effect === effect)
    .map((r) => r.by)
    .sort()
}

function perStep(pathwayId: string, metaboliteId: string): number[] {
  return pathwaySteps(graph, pathwayId).map((s) =>
    amount(reactionLedger(s.reaction, s.step.dir, s.step.times), metaboliteId),
  )
}

function junctions(metaboliteId: string): string[] {
  return (graph.metabolites.get(metaboliteId)?.junctions ?? []).map((j) => j.pathway)
}

/** Koenzymene på et enzym og alle subenhetene, som «forkortelse eller navn → koenzym». */
function cofactorsOf(e: Enzyme): Map<string, Cofactor> {
  const all = [...e.cofactors, ...e.subunits.flatMap((s) => s.cofactors)]
  return new Map(all.map((c) => [c.name.abbr ?? c.name.en, c]))
}

/* ---------- validering ---------- */

describe('innholdet er gyldig', () => {
  test('valideringen gir ingen problemer', () => {
    // Manglende layoutfil er en advarsel som hører til kartet, ikke til innholdet.
    const relevant = problems.filter((p) => p.code !== 'layout-missing')
    expect(relevant.map(formatProblem)).toEqual([])
  })

  test('PDH, sitronsyresyklusen og anaplerosen er aktive veier', () => {
    for (const id of ['pyruvate-oxidation', 'tca-cycle', 'anaplerosis']) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
    }
  })

  test('veiene regnes per pyruvat, per acetyl-CoA og per pyruvat', () => {
    expect(graph.pathways.get('pyruvate-oxidation')?.per).toBe('pyruvate')
    expect(graph.pathways.get('tca-cycle')?.per).toBe('acetyl-coa')
    expect(graph.pathways.get('anaplerosis')?.per).toBe('pyruvate')
  })
})

/* ---------- pyruvat inn i mitokondriet ---------- */

describe('pyruvat inn i mitokondriet', () => {
  const carrier = reaction('pyruvate-carrier')

  test('transport over den indre membranen med en transportør', () => {
    expect(carrier.flags).toEqual(['transport'])
    expect(carrier.compartment).toBe('imm')
    expect(enzyme('pyruvate-carrier-enzyme').kind).toBe('transporter')
    expect(carrier.enzyme).toBe('pyruvate-carrier-enzyme')
  })

  test('pyruvat og H⁺ går samme vei: fra intermembranrommet til matriks (symport)', () => {
    const where = (m: string, side: 'in' | 'out') =>
      carrier.participants.filter((p) => p.m === m && p.side === side).map((p) => p.at)
    for (const m of ['pyruvate', 'proton']) {
      expect(where(m, 'in'), m).toEqual(['ims'])
      expect(where(m, 'out'), m).toEqual(['matrix'])
    }
  })

  test('transporten endrer ingenting i regnskapet', () => {
    expect(reactionLedger(carrier)).toEqual({})
  })
})

/* ---------- PDH-komplekset ---------- */

describe('PDH-komplekset', () => {
  const net = pathwayLedger(graph, 'pyruvate-oxidation')
  const pdh = reaction('pyruvate-dehydrogenase')
  const complex = enzyme('pyruvate-dehydrogenase-enzyme')

  test('veien er transport inn i matriks, så PDH-reaksjonen', () => {
    const steps = pathwaySteps(graph, 'pyruvate-oxidation')
    expect(steps.map((s) => s.reaction.id)).toEqual(['pyruvate-carrier', 'pyruvate-dehydrogenase'])
    expect(steps.map((s) => s.step.times)).toEqual([1, 1])
  })

  test('per pyruvat: 1 NADH og 1 CO₂, og ingen ATP eller GTP', () => {
    expect(amount(net, 'nadh')).toBe(1)
    expect(amount(net, 'carbon-dioxide')).toBe(1)
    expect(amount(net, 'atp')).toBe(0)
    expect(amount(net, 'gtp')).toBe(0)
    expect(amount(net, 'fadh2')).toBe(0)
  })

  test('hele ligningen: pyruvat + CoA + NAD⁺ → acetyl-CoA + CO₂ + NADH + H⁺', () => {
    expect(net).toEqual({
      pyruvate: -1,
      coa: -1,
      nad: -1,
      'acetyl-coa': 1,
      'carbon-dioxide': 1,
      nadh: 1,
      proton: 1,
    })
    expect(reactionLedger(pdh)).toEqual(net)
  })

  test('irreversibel oksidativ dekarboksylering i matriks, med foreleserens ΔG°′', () => {
    expect(pdh.reversible).toBe(false)
    expect(pdh.flags).toContain('oxidative-decarboxylation')
    expect(pdh.compartment).toBe('matrix')
    expect(pdh.deltaG0).toBe(-33.4)
  })

  test('ett multienzymkompleks med subenhetene E1, E2 og E3', () => {
    expect(complex.kind).toBe('multienzyme-complex')
    expect(complex.subunits.map((s) => s.id)).toEqual(['e1', 'e2', 'e3'])
    expect(complex.subunits.map((s) => s.name.abbr)).toEqual(['E1', 'E2', 'E3'])
    expect(pdh.enzyme).toBe(complex.id)
  })

  test('E1 heter pyruvatdekarboksylase hos foreleseren, med lærebokas navn som alias', () => {
    const e1 = complex.subunits[0]
    expect(e1.name.en).toBe('pyruvate decarboxylase')
    expect(e1.name.aliases).toContain('pyruvate dehydrogenase (E1)')
  })

  test('fem koenzymer fordelt på de tre enzymene', () => {
    const names = (index: number) =>
      complex.subunits[index].cofactors.map((c) => c.name.abbr ?? c.name.en)
    expect(names(0)).toEqual(['TPP'])
    expect(names(1)).toEqual(['lipoic acid', 'CoA'])
    expect(names(2)).toEqual(['FAD', 'NAD⁺'])
  })

  test('TPP, liponsyre og FAD er prostetiske grupper, CoA og NAD⁺ er kosubstrater', () => {
    const cofactors = cofactorsOf(complex)
    const role = (name: string) => cofactors.get(name)?.role
    expect(role('TPP')).toBe('prosthetic-group')
    expect(role('lipoic acid')).toBe('prosthetic-group')
    expect(role('FAD')).toBe('prosthetic-group')
    expect(role('CoA')).toBe('cosubstrate')
    expect(role('NAD⁺')).toBe('cosubstrate')
  })

  test('fire B-vitaminer: B1, B5, B2 og B3. Liponsyre er ikke et vitamin', () => {
    const cofactors = cofactorsOf(complex)
    const vitamin = (name: string) => cofactors.get(name)?.vitamin
    expect(vitamin('TPP')).toBe('B1')
    expect(vitamin('CoA')).toBe('B5')
    expect(vitamin('FAD')).toBe('B2')
    expect(vitamin('NAD⁺')).toBe('B3')
    expect(vitamin('lipoic acid')).toBeUndefined()
  })

  test('produktene acetyl-CoA og NADH hemmer, og ATP hemmer', () => {
    expect(regulators('pyruvate-dehydrogenase', 'inhibits')).toEqual(['acetyl-coa', 'atp', 'nadh'])
    for (const by of ['acetyl-coa', 'nadh']) {
      const hit = pdh.regulation.find((r) => r.by === by)
      expect(hit?.mechanism, by).toBe('product-inhibition')
    }
  })

  test('AMP, CoA, NAD⁺ og Ca²⁺ aktiverer', () => {
    expect(regulators('pyruvate-dehydrogenase', 'activates')).toEqual(
      expect.arrayContaining(['amp', 'calcium', 'coa', 'nad']),
    )
  })

  test('Ca²⁺ virker via fosfatasen (kovalent regulering)', () => {
    const calcium = pdh.regulation.find((r) => r.by === 'calcium')
    expect(calcium?.mechanism).toBe('covalent')
    expect(calcium?.via).toMatch(/fosfatase/)
  })

  test('pyruvat, ADP og NAD⁺ aktiverer ved å hemme kinasen, slik figuren på s. 31 viser', () => {
    for (const by of ['pyruvate', 'adp', 'nad']) {
      const hit = pdh.regulation.find((r) => r.by === by)
      expect(hit?.effect, by).toBe('activates')
      expect(hit?.mechanism, by).toBe('covalent')
      expect(hit?.via, by).toMatch(/hemmer PDH-kinasen/)
    }
  })
})

/* ---------- sitronsyresyklusen: trinn ---------- */

describe('sitronsyresyklusen: trinn', () => {
  const steps = pathwaySteps(graph, 'tca-cycle')

  test('åtte trinn i riktig rekkefølge, én gang hver per acetyl-CoA', () => {
    expect(steps.map((s) => s.reaction.id)).toEqual(TCA_STEPS)
    expect(steps.map((s) => s.step.times)).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
    expect(steps.every((s) => s.step.dir === 'forward')).toBe(true)
  })

  test('hvert trinn har sitt eget enzym', () => {
    const enzymes = steps.map((s) => s.enzyme?.id)
    expect(enzymes.every((id) => !!id)).toBe(true)
    expect(new Set(enzymes).size).toBe(8)
  })

  test('hovedstoffene kommer i riktig rekkefølge', () => {
    expect(pathwayMetabolites(graph, 'tca-cycle')).toEqual([
      'acetyl-coa',
      'oxaloacetate',
      'citrate',
      'isocitrate',
      'alpha-ketoglutarate',
      'succinyl-coa',
      'succinate',
      'fumarate',
      'malate',
    ])
  })

  test('ringen lukkes: siste trinn danner oksaloacetat, som første trinn bruker', () => {
    expect(steps[7].products.map((p) => p.m)).toEqual(['oxaloacetate'])
    expect(steps[0].substrates.map((p) => p.m).sort()).toEqual(['acetyl-coa', 'oxaloacetate'])
  })

  test('karbon: C₂ + C₄ → C₆ → C₆ → C₅ → C₄ → C₄ → C₄ → C₄ → C₄', () => {
    const carbons = (id: string) => graph.metabolites.get(id)?.carbons
    expect(carbons('acetyl-coa')).toBe(2)
    expect(
      [
        'oxaloacetate',
        'citrate',
        'isocitrate',
        'alpha-ketoglutarate',
        'succinyl-coa',
        'succinate',
        'fumarate',
        'malate',
      ].map(carbons),
    ).toEqual([4, 6, 6, 5, 4, 4, 4, 4])
  })

  test('nøyaktig tre irreversible trinn: trinn 1, 3 og 4', () => {
    const irreversible = steps.filter((s) => !s.reaction.reversible).map((s) => s.number)
    expect(irreversible).toEqual([1, 3, 4])
  })

  test('nøyaktig de tre trinnene forelesningen nevner, er regulert', () => {
    const regulated = steps
      .filter((s) => s.reaction.regulation.length > 0)
      .map((s) => s.reaction.id)
    expect(regulated).toEqual(REGULATED_STEPS)
    // De regulerte trinnene er de samme som de irreversible.
    for (const id of REGULATED_STEPS) expect(reaction(id).reversible, id).toBe(false)
  })

  test('isositratdehydrogenase er det eneste trinnet foreleseren kaller hastighetsbegrensende', () => {
    const flagged = steps
      .filter((s) => s.reaction.flags.includes('rate-limiting'))
      .map((s) => s.reaction.id)
    expect(flagged).toEqual(['isocitrate-dehydrogenase'])
  })

  test('to oksidative dekarboksyleringer: trinn 3 og 4', () => {
    const flagged = steps
      .filter((s) => s.reaction.flags.includes('oxidative-decarboxylation'))
      .map((s) => s.number)
    expect(flagged).toEqual([3, 4])
  })

  test('substratnivåfosforylering bare i trinn 5', () => {
    const flagged = steps
      .filter((s) => s.reaction.flags.includes('substrate-level-phosphorylation'))
      .map((s) => s.number)
    expect(flagged).toEqual([5])
  })

  test('suksinatdehydrogenase sitter i den indre membranen, resten i matriks', () => {
    expect(steps.map((s) => s.reaction.compartment)).toEqual([
      'matrix',
      'matrix',
      'matrix',
      'matrix',
      'matrix',
      'imm',
      'matrix',
      'matrix',
    ])
    // Substrat og produkt er likevel i matriks.
    const sdh = reaction('succinate-dehydrogenase')
    for (const p of sdh.participants.filter((x) => x.role === 'main')) {
      expect(p.at, p.m).toBe('matrix')
    }
  })

  test('hvert trinn har ΔG°′ fra forelesningen, med riktig fortegn', () => {
    // Fortegnene i forelesningens tabell (s. 26): − + − − − + − +
    const signs = steps.map((s) => Math.sign(s.reaction.deltaG0 ?? 0))
    expect(signs).toEqual([-1, 1, -1, -1, -1, 1, -1, 1])
  })

  test('α-ketoglutaratdehydrogenase er et multienzymkompleks med TPP, som PDH', () => {
    const akgdh = enzyme('alpha-ketoglutarate-dehydrogenase-enzyme')
    expect(akgdh.kind).toBe('multienzyme-complex')
    const tpp = cofactorsOf(akgdh).get('TPP')
    expect(tpp?.role).toBe('prosthetic-group')
    expect(tpp?.vitamin).toBe('B1')
  })

  test('FAD er prostetisk gruppe i suksinatdehydrogenase og tegnes aldri fritt', () => {
    const fad = cofactorsOf(enzyme('succinate-dehydrogenase-enzyme')).get('FAD')
    expect(fad?.role).toBe('prosthetic-group')
    expect(fad?.vitamin).toBe('B2')
    expect(graph.metabolites.get('fad')?.enzymeBound).toBe(true)
    expect(graph.metabolites.get('fadh2')?.enzymeBound).toBe(true)
  })
})

/* ---------- sitronsyresyklusen: regnskap ---------- */

describe('sitronsyresyklusen: regnskap regnet ut fra støkiometrien', () => {
  const net = pathwayLedger(graph, 'tca-cycle')

  test('per acetyl-CoA: 3 NADH, 1 FADH₂, 1 GTP og 2 CO₂', () => {
    expect(amount(net, 'acetyl-coa')).toBe(-1)
    expect(amount(net, 'nadh')).toBe(3)
    expect(amount(net, 'fadh2')).toBe(1)
    expect(amount(net, 'gtp')).toBe(1)
    expect(amount(net, 'carbon-dioxide')).toBe(2)
    expect(amount(net, 'atp')).toBe(0)
  })

  test('hele totalligningen stemmer, og ingen mellomprodukter blir til overs', () => {
    // Acetyl-CoA + 2 H₂O + GDP + Pᵢ + 3 NAD⁺ + FAD
    //   → 2 CO₂ + GTP + CoA + 3 NADH + 3 H⁺ + FADH₂   (foreleserens ligning)
    expect(net).toEqual({
      'acetyl-coa': -1,
      water: -2,
      gdp: -1,
      pi: -1,
      nad: -3,
      fad: -1,
      'carbon-dioxide': 2,
      gtp: 1,
      coa: 1,
      nadh: 3,
      proton: 3,
      fadh2: 1,
    })
  })

  test('oksaloacetat brukes i trinn 1 og dannes igjen i trinn 8', () => {
    expect(perStep('tca-cycle', 'oxaloacetate')).toEqual([-1, 0, 0, 0, 0, 0, 0, 1])
    expect(amount(net, 'oxaloacetate')).toBe(0)
  })

  test('NADH dannes i trinn 3, 4 og 8', () => {
    expect(perStep('tca-cycle', 'nadh')).toEqual([0, 0, 1, 1, 0, 0, 0, 1])
  })

  test('FADH₂ dannes bare i trinn 6', () => {
    expect(perStep('tca-cycle', 'fadh2')).toEqual([0, 0, 0, 0, 0, 1, 0, 0])
  })

  test('GTP dannes bare i trinn 5, og ingen trinn bruker eller danner ATP', () => {
    expect(perStep('tca-cycle', 'gtp')).toEqual([0, 0, 0, 0, 1, 0, 0, 0])
    expect(perStep('tca-cycle', 'atp')).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
  })

  test('CO₂ avgis i trinn 3 og 4', () => {
    expect(perStep('tca-cycle', 'carbon-dioxide')).toEqual([0, 0, 1, 1, 0, 0, 0, 0])
  })

  test('vann brukes i trinn 1 og 7', () => {
    expect(perStep('tca-cycle', 'water')).toEqual([-1, 0, 0, 0, 0, 0, -1, 0])
  })

  test('koenzym A frigjøres i trinn 1 og 5 og bindes i trinn 4', () => {
    expect(perStep('tca-cycle', 'coa')).toEqual([1, 0, 0, -1, 1, 0, 0, 0])
  })

  test('per glukose: glykolyse + 2 × PDH + 2 × syklus gir 6 CO₂, 10 NADH og 2 FADH₂', () => {
    const total = addLedgers(
      pathwayLedger(graph, 'glycolysis'),
      scaleLedger(pathwayLedger(graph, 'pyruvate-oxidation'), 2),
      scaleLedger(net, 2),
    )
    expect(amount(total, 'glucose')).toBe(-1)
    expect(amount(total, 'carbon-dioxide')).toBe(6)
    expect(amount(total, 'nadh')).toBe(10)
    expect(amount(total, 'fadh2')).toBe(2)
    expect(amount(total, 'atp')).toBe(2)
    expect(amount(total, 'gtp')).toBe(2)
    // Alt karbonet er blitt til CO₂: ingen pyruvat eller acetyl-CoA til overs.
    expect(amount(total, 'pyruvate')).toBe(0)
    expect(amount(total, 'acetyl-coa')).toBe(0)
    expect(amount(total, 'coa')).toBe(0)
  })
})

/* ---------- sitronsyresyklusen: regulering ---------- */

describe('sitronsyresyklusen: regulering', () => {
  test('sitratsyntase: NADH, suksinyl-CoA, sitrat og ATP hemmer, ADP aktiverer', () => {
    expect(regulators('citrate-synthase', 'inhibits')).toEqual([
      'atp',
      'citrate',
      'nadh',
      'succinyl-coa',
    ])
    expect(regulators('citrate-synthase', 'activates')).toEqual(['adp'])
  })

  test('sitratsyntase hemmes av sitt eget produkt', () => {
    const citrate = reaction('citrate-synthase').regulation.find((r) => r.by === 'citrate')
    expect(citrate?.mechanism).toBe('product-inhibition')
  })

  test('isositratdehydrogenase: ATP hemmer, ADP og Ca²⁺ aktiverer', () => {
    expect(regulators('isocitrate-dehydrogenase', 'inhibits')).toContain('atp')
    expect(regulators('isocitrate-dehydrogenase', 'activates')).toEqual(['adp', 'calcium'])
  })

  test('NADH som hemmer av isositratdehydrogenase er merket som tillegg', () => {
    // Forelesningens figur (s. 32) viser bare ATP som hemmer av dette enzymet.
    const nadh = reaction('isocitrate-dehydrogenase').regulation.find((r) => r.by === 'nadh')
    expect(nadh?.effect).toBe('inhibits')
    expect(nadh?.note).toMatch(/^Ikke fra forelesning/)
  })

  test('α-ketoglutaratdehydrogenase: produktene suksinyl-CoA og NADH hemmer, Ca²⁺ aktiverer', () => {
    expect(regulators('alpha-ketoglutarate-dehydrogenase', 'inhibits')).toEqual([
      'nadh',
      'succinyl-coa',
    ])
    expect(regulators('alpha-ketoglutarate-dehydrogenase', 'activates')).toEqual(['calcium'])
    for (const r of reaction('alpha-ketoglutarate-dehydrogenase').regulation) {
      if (r.effect === 'inhibits') expect(r.mechanism, r.by).toBe('product-inhibition')
    }
  })

  test('høyt NADH/NAD⁺ hemmer alle tre, og høyt ADP/ATP stimulerer trinn 1 og 3', () => {
    const targets = (by: string, effect: 'activates' | 'inhibits') =>
      regulatedBy(graph, by)
        .filter((hit) => hit.regulation.effect === effect && TCA_STEPS.includes(hit.reaction.id))
        .map((hit) => hit.reaction.id)
        .sort()
    expect(targets('nadh', 'inhibits')).toEqual([...REGULATED_STEPS].sort())
    expect(targets('adp', 'activates')).toEqual(['citrate-synthase', 'isocitrate-dehydrogenase'])
    expect(targets('atp', 'inhibits')).toEqual(['citrate-synthase', 'isocitrate-dehydrogenase'])
    expect(targets('succinyl-coa', 'inhibits')).toEqual([
      'alpha-ketoglutarate-dehydrogenase',
      'citrate-synthase',
    ])
  })
})

/* ---------- anaplerose ---------- */

describe('anaplerose: pyruvatkarboksylase', () => {
  const pc = reaction('pyruvate-carboxylase')

  test('veien har ett trinn, merket som anaplerotisk', () => {
    const steps = pathwaySteps(graph, 'anaplerosis')
    expect(steps.map((s) => s.reaction.id)).toEqual(['pyruvate-carboxylase'])
    expect(pc.flags).toEqual(['anaplerotic'])
  })

  test('pyruvat + CO₂ + ATP → oksaloacetat + ADP + Pᵢ, og foreleserens HCO₃⁻ står i teksten', () => {
    // Samme reaksjon er første trinn i glukoneogenesen. Den er ført med CO₂, slik at CO₂
    // går i null mot PEP-karboksykinase der (tests/content-gluconeogenesis.test.ts).
    const net = pathwayLedger(graph, 'anaplerosis')
    expect(net).toEqual({
      pyruvate: -1,
      'carbon-dioxide': -1,
      atp: -1,
      oxaloacetate: 1,
      adp: 1,
      pi: 1,
    })
    expect(reactionLedger(pc)).toEqual(net)
    // Foreleserens ligning har HCO₃⁻ (glukoneogenese s. 9, sitronsyresyklus s. 35).
    expect(pc.core.mustKnow.join(' ')).toMatch(/HCO₃⁻/)
    expect(pc.review.note).toMatch(/HCO₃⁻/)
    expect(graph.metabolites.get('bicarbonate')?.name.abbr).toBe('HCO₃⁻')
  })

  test('én reaksjon for anaplerosen og glukoneogenesen', () => {
    expect(pathwaysOfReaction(graph, 'pyruvate-carboxylase').map((hit) => hit.pathway.id)).toEqual(
      expect.arrayContaining(['anaplerosis', 'gluconeogenesis']),
    )
    expect(graph.origins.get('reaction:pyruvate-carboxylase')?.file).toBe(
      'content/reactions/tca.yaml',
    )
  })

  test('irreversibel, i matriks, og uten ΔG°′ (forelesningen oppgir ingen)', () => {
    expect(pc.reversible).toBe(false)
    expect(pc.compartment).toBe('matrix')
    expect(pc.deltaG0).toBeUndefined()
  })

  test('biotin (vitamin B7) er prostetisk gruppe', () => {
    const biotin = cofactorsOf(enzyme('pyruvate-carboxylase-enzyme')).get('biotin')
    expect(biotin?.role).toBe('prosthetic-group')
    expect(biotin?.vitamin).toBe('B7')
  })

  test('acetyl-CoA aktiverer pyruvatkarboksylase allosterisk og hemmer PDH', () => {
    expect(pc.regulation.map((r) => [r.by, r.effect, r.mechanism])).toEqual([
      ['acetyl-coa', 'activates', 'allosteric'],
    ])
    const hits = regulatedBy(graph, 'acetyl-coa').map(
      (hit) => `${hit.reaction.id}: ${hit.regulation.effect}`,
    )
    expect(hits.sort()).toEqual([
      'pyruvate-carboxylase: activates',
      'pyruvate-dehydrogenase: inhibits',
    ])
  })
})

/* ---------- knutepunkter og forgreninger ---------- */

describe('knutepunkter og forgreninger', () => {
  test('pyruvat, acetyl-CoA, α-ketoglutarat og oksaloacetat er knutepunkter', () => {
    for (const id of ['pyruvate', 'acetyl-coa', 'alpha-ketoglutarate', 'oxaloacetate']) {
      expect(graph.metabolites.get(id)?.hub, id).toBe(true)
      expect(graph.metabolites.get(id)?.kind, id).toBe('main')
    }
  })

  test('acetyl-CoA: β-oksidasjon, ketonlegemer, fettsyresyntese og aminosyrer', () => {
    expect(junctions('acetyl-coa').sort()).toEqual([
      'amino-acid-metabolism',
      'beta-oxidation',
      'fatty-acid-synthesis',
      'ketogenesis',
    ])
  })

  test('utgangene fra ringen: sitrat, α-ketoglutarat, suksinyl-CoA, malat og oksaloacetat', () => {
    expect(junctions('citrate')).toContain('fatty-acid-synthesis')
    expect(junctions('alpha-ketoglutarate')).toContain('amino-acid-metabolism')
    expect(junctions('succinyl-coa')).toContain('heme-synthesis')
    expect(junctions('malate')).toContain('gluconeogenesis')
    expect(junctions('oxaloacetate').sort()).toEqual(['amino-acid-metabolism', 'gluconeogenesis'])
  })

  test('NADH, FADH₂ og suksinat peker videre til elektrontransportkjeden, malat til skyttelen', () => {
    // NADH går inn ved kompleks I (oxphos), FADH₂ og suksinat ved kompleks II
    // (oxphos-succinate). De tre veiene er tegnet på kartet. Ketogenesen er skrevet
    // (drafted), men ikke tegnet.
    expect(junctions('nadh')).toContain('oxphos')
    expect(junctions('fadh2')).toContain('oxphos-succinate')
    expect(junctions('succinate')).toContain('oxphos-succinate')
    expect(junctions('malate')).toContain('malate-aspartate-shuttle')
    for (const id of ['oxphos', 'oxphos-succinate', 'malate-aspartate-shuttle']) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
    }
    expect(graph.pathways.get('ketogenesis')?.status).toBe('drafted')
  })

  test('alle forgreninger fra stoffene i tca-filene peker på veier som finnes', () => {
    for (const m of graph.metabolites.values()) {
      for (const junction of m.junctions) {
        expect(graph.pathways.has(junction.pathway), `${m.id} → ${junction.pathway}`).toBe(true)
      }
    }
  })

  test('pyruvat har veier til PDH og anaplerosen, og begge er bygget', () => {
    expect(junctions('pyruvate')).toEqual(
      expect.arrayContaining(['pyruvate-oxidation', 'anaplerosis']),
    )
    // Pyruvat går ikke rett inn i sitronsyresyklusen: påfyllet er en egen vei.
    expect(junctions('pyruvate')).not.toContain('tca-cycle')
    for (const id of ['pyruvate-oxidation', 'anaplerosis']) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
    }
  })

  test('oksaloacetat, acetyl-CoA og NADH kan ikke krysse den indre mitokondriemembranen', () => {
    expect(graph.metabolites.get('oxaloacetate')?.cannotCross).toEqual(['imm'])
    expect(graph.metabolites.get('acetyl-coa')?.cannotCross).toEqual(['imm'])
    // Forelesningen sier det rett ut for NADH (elektrontransportkjeden s. 31), og det er
    // grunnen til skytlene. Ingen reaksjon flytter NADH over membranen.
    const nadh = graph.metabolites.get('nadh')
    expect(nadh?.cannotCross).toEqual(['imm'])
    expect(nadh?.review.sources.map((s) => s.source)).toContain('lecture-electron-transport-chain')
    for (const r of graph.reactions.values()) {
      const rooms = new Set(
        r.participants.filter((p) => p.m === 'nadh').map((p) => p.at ?? r.compartment),
      )
      expect(rooms.size, r.id).toBeLessThanOrEqual(1)
    }
  })

  test('GTP/GDP og FAD/FADH₂ er konserverte par', () => {
    expect(graph.metabolites.get('gtp')?.pairedWith).toBe('gdp')
    expect(graph.metabolites.get('gdp')?.pairedWith).toBe('gtp')
    expect(graph.metabolites.get('fad')?.pairedWith).toBe('fadh2')
    expect(graph.metabolites.get('fadh2')?.pairedWith).toBe('fad')
  })
})

/* ---------- tekst, kilder og kontrollstatus ---------- */

describe('tekst, kilder og kontrollstatus', () => {
  test('hver nye reaksjon har kjernesetning, minst to «må kunne»-punkter og kilde med sidetall', () => {
    for (const id of NEW_REACTIONS) {
      const r = reaction(id)
      expect(r.core.oneLiner.trim().length, `${id}: oneLiner`).toBeGreaterThan(0)
      expect(r.core.mustKnow.length, `${id}: mustKnow`).toBeGreaterThanOrEqual(2)
      expect(r.review.sources.length, `${id}: kilder`).toBeGreaterThan(0)
      for (const ref of r.review.sources) {
        expect(ref.loc, `${id}: ${ref.source}`).toMatch(/^s\. \d/)
      }
    }
  })

  test('forelesningen om sitronsyresyklusen er kilde for hver nye reaksjon', () => {
    for (const id of NEW_REACTIONS) {
      const sources = reaction(id).review.sources.map((ref) => ref.source)
      expect(sources, id).toContain('lecture-citric-acid-cycle')
    }
  })

  test('ingen innføring fra tca-filene er «sjekket»', () => {
    const reviews: { id: string; review: Review }[] = []
    const fromTcaFile = (kind: string, id: string) =>
      graph.origins.get(`${kind}:${id}`)?.file.endsWith('/tca.yaml') ?? false
    for (const m of graph.metabolites.values()) {
      if (fromTcaFile('metabolite', m.id)) reviews.push({ id: m.id, review: m.review })
    }
    for (const e of graph.enzymes.values()) {
      if (fromTcaFile('enzyme', e.id)) reviews.push({ id: e.id, review: e.review })
    }
    for (const r of graph.reactions.values()) {
      if (fromTcaFile('reaction', r.id)) reviews.push({ id: r.id, review: r.review })
    }
    for (const p of graph.pathways.values()) {
      if (fromTcaFile('pathway', p.id)) reviews.push({ id: p.id, review: p.review })
    }
    // 17 metabolitter, 11 enzymer, 11 reaksjoner og 4 veier (3 aktive og 1 planlagt).
    // Ketogenesen er skrevet og står i content/pathways/beta-oxidation.yaml, og
    // fettsyresyntesen i content/pathways/lipid-synthesis.yaml.
    expect(reviews).toHaveLength(17 + 11 + 11 + 4)
    for (const entry of reviews) expect(entry.review.status, entry.id).toBe('draft')
    // Sitrat og NADH ble endret i den felles filen og er fortsatt utkast.
    expect(graph.metabolites.get('citrate')?.review.status).toBe('draft')
    expect(graph.metabolites.get('nadh')?.review.status).toBe('draft')
  })

  test('banearkene kan bygges, med åtte rader for sitronsyresyklusen', () => {
    expect(buildSheet(graph, 'pyruvate-oxidation')?.rows).toHaveLength(2)
    expect(buildSheet(graph, 'tca-cycle')?.rows).toHaveLength(8)
    expect(buildSheet(graph, 'anaplerosis')?.rows).toHaveLength(1)
    const sheet = buildSheet(graph, 'tca-cycle')
    expect(sheet?.per).toBe('acetyl-CoA')
    expect(sheet?.perId).toBe('acetyl-coa')
    expect(sheet?.net.left[0]?.id).toBe('acetyl-coa')
  })

  test('transporttrinnet i banearket sier hvilket kompartment pyruvat er i på hver side', () => {
    const carrier = buildSheet(graph, 'pyruvate-oxidation')?.rows[0]
    expect(carrier?.reactionId).toBe('pyruvate-carrier')
    expect(carrier?.substrates.map((t) => [t.id, t.at?.id])).toEqual([['pyruvate', 'ims']])
    expect(carrier?.products.map((t) => [t.id, t.at?.id])).toEqual([['pyruvate', 'matrix']])
    expect(carrier?.cofactorsIn[0]?.at?.id).toBe('ims')
    const ims = graph.compartments.get('ims')
    if (!ims) throw new Error('intermembranrommet mangler')
    expect(carrier?.substrates[0]?.at?.label).toBe(shortName(ims.name))
    // Vanlige trinn har ikke noe kompartment på leddene.
    const pdhRow = buildSheet(graph, 'pyruvate-oxidation')?.rows[1]
    expect(pdhRow?.substrates[0]?.at).toBeUndefined()
  })
})

/* ---------- ordbruk ---------- */

describe('norske fagord', () => {
  /** All norsk tekst i en innføring, uten id-er og kilder. */
  const prose = (value: unknown): string => {
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value.map(prose).join(' ')
    if (value && typeof value === 'object') return Object.values(value).map(prose).join(' ')
    return ''
  }

  test('fumarase legger til vann: «hydratisering», ikke «hydrering» (som er hydrogenering)', () => {
    for (const id of NEW_REACTIONS) {
      expect(prose(reaction(id)), id).not.toMatch(/\bhydrering/i)
    }
    expect(reaction('fumarase').name.nb).toMatch(/addisjon av vann/)
    expect(prose(reaction('fumarase').core)).toMatch(/hydratisering/i)
  })

  test('CO₂ kalles ikke kullsyre (som er H₂CO₃)', () => {
    const co2 = graph.metabolites.get('carbon-dioxide')
    expect(co2?.name.aliases).toContain('CO2')
    expect(co2?.name.aliases).not.toContain('kullsyre')
  })

  test('syklusen er amfibolsk, ikke «amfibol» (som er et mineral)', () => {
    const summary = graph.pathways.get('tca-cycle')?.summary ?? ''
    expect(summary).toMatch(/amfibolsk/)
    expect(summary).not.toMatch(/amfibol\b/)
  })

  test('intermembranrommet har en beskrivelse, siden pyruvat fraktes derfra', () => {
    expect(graph.compartments.get('ims')?.note).toMatch(/pyruvat/)
    expect(graph.compartments.get('ims')?.review.status).toBe('draft')
  })
})
