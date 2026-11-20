// Fasittester for det ekte innholdet under content/.
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene (lærebokfasit), slik at en
// feil i en reaksjon, et glemt `times: 2` eller en reaksjon som er snudd blir fanget.
// Selve utbyttet regnes alltid ut fra støkiometrien, aldri fra `net` i veien.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayLedger,
  reactionLedger,
  runningLedger,
  scaleLedger,
} from '../src/derive/energy'
import {
  pathwayMetabolites,
  pathwaySteps,
  pathwaysOfReaction,
  reactionById,
  regulatedBy,
  type Graph,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction, Review } from '../src/model/schema'

const { graph, problems } = loadGraph()

/** Glykolysens ti trinn i rekkefølge, som reaksjons-id-er. */
const GLYCOLYSIS_STEPS = [
  'hexokinase',
  'phosphoglucose-isomerase',
  'pfk1',
  'aldolase',
  'triose-phosphate-isomerase',
  'gapdh',
  'phosphoglycerate-kinase',
  'phosphoglycerate-mutase',
  'enolase',
  'pyruvate-kinase',
]

/**
 * Innføringer DU har kontrollert og satt til `checked`. Listen er tom i første utkast.
 * Når du setter en innføring til `checked`, legger du id-en inn her. Da feiler testen
 * hvis noe annet (for eksempel en AI-assistent) setter `checked` uten at du har gjort det.
 */
const CHECKED_BY_STUDENT: readonly string[] = []

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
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

function allReviews(g: Graph): { id: string; review: Review }[] {
  return [
    ...[...g.compartments.values()].map((e) => ({ id: e.id, review: e.review })),
    ...[...g.metabolites.values()].map((e) => ({ id: e.id, review: e.review })),
    ...[...g.enzymes.values()].map((e) => ({ id: e.id, review: e.review })),
    ...[...g.reactions.values()].map((e) => ({ id: e.id, review: e.review })),
    // Uthevingen i strukturformlene har egen kontrollstatus.
    ...[...g.reactions.values()].flatMap((e) =>
      e.structureChange
        ? [{ id: `${e.id} (structureChange)`, review: e.structureChange.review }]
        : [],
    ),
    ...[...g.pathways.values()].map((e) => ({ id: e.id, review: e.review })),
  ]
}

/* ---------- validering ---------- */

describe('innholdet er gyldig', () => {
  test('valideringen gir ingen problemer', () => {
    // Manglende layoutfil er en advarsel som hører til kartet, ikke til innholdet.
    const relevant = problems.filter((p) => p.code !== 'layout-missing')
    expect(relevant.map(formatProblem)).toEqual([])
  })

  test('glykolysen og den anaerobe glykolysen er aktive veier', () => {
    expect(graph.pathways.get('glycolysis')?.status).toBe('active')
    expect(graph.pathways.get('anaerobic-glycolysis')?.status).toBe('active')
  })
})

/* ---------- glykolysen: trinn ---------- */

describe('glykolysen: trinn', () => {
  const steps = pathwaySteps(graph, 'glycolysis')

  test('ti trinn i riktig rekkefølge', () => {
    expect(steps.map((s) => s.reaction.id)).toEqual(GLYCOLYSIS_STEPS)
  })

  test('trinn 1–5 går én gang og trinn 6–10 to ganger per glukose', () => {
    expect(steps.map((s) => s.step.times)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2])
    expect(steps.every((s) => s.step.dir === 'forward')).toBe(true)
  })

  test('alle trinn skjer i cytosol', () => {
    expect(steps.map((s) => s.reaction.compartment)).toEqual(steps.map(() => 'cytosol'))
  })

  test('hvert trinn har et enzym', () => {
    for (const s of steps) expect(s.enzyme, s.reaction.id).not.toBeNull()
  })

  test('nøyaktig tre irreversible trinn: heksokinase, PFK-1 og pyruvatkinase', () => {
    const irreversible = steps.filter((s) => !s.reaction.reversible).map((s) => s.reaction.id)
    expect(irreversible).toEqual(['hexokinase', 'pfk1', 'pyruvate-kinase'])
  })

  test('fosfoglyseratkinase er reversibel selv om den danner ATP', () => {
    expect(reaction('phosphoglycerate-kinase').reversible).toBe(true)
    expect(amount(reactionLedger(reaction('phosphoglycerate-kinase')), 'atp')).toBe(1)
  })

  test('substratnivåfosforylering i trinn 7 og 10, og bare der', () => {
    const flagged = steps
      .filter((s) => s.reaction.flags.includes('substrate-level-phosphorylation'))
      .map((s) => s.number)
    expect(flagged).toEqual([7, 10])
  })

  test('PFK-1 er det eneste hastighetsbegrensende trinnet', () => {
    const flagged = steps
      .filter((s) => s.reaction.flags.includes('rate-limiting'))
      .map((s) => s.reaction.id)
    expect(flagged).toEqual(['pfk1'])
  })

  test('hovedstoffene kommer i riktig rekkefølge', () => {
    expect(pathwayMetabolites(graph, 'glycolysis')).toEqual([
      'glucose',
      'glucose-6-phosphate',
      'fructose-6-phosphate',
      'fructose-1-6-bisphosphate',
      'dihydroxyacetone-phosphate',
      'glyceraldehyde-3-phosphate',
      '1-3-bisphosphoglycerate',
      '3-phosphoglycerate',
      '2-phosphoglycerate',
      'phosphoenolpyruvate',
      'pyruvate',
    ])
  })
})

/* ---------- glykolysen: regnskap ---------- */

describe('glykolysen: regnskap regnet ut fra støkiometrien', () => {
  const net = pathwayLedger(graph, 'glycolysis')

  test('netto 2 ATP, 2 NADH og 2 pyruvat per glukose', () => {
    expect(amount(net, 'glucose')).toBe(-1)
    expect(amount(net, 'pyruvate')).toBe(2)
    expect(amount(net, 'atp')).toBe(2)
    expect(amount(net, 'nadh')).toBe(2)
  })

  test('hele totalligningen stemmer, og ingen mellomprodukter blir til overs', () => {
    // Glukose + 2 NAD⁺ + 2 ADP + 2 Pᵢ → 2 pyruvat + 2 NADH + 2 H⁺ + 2 ATP + 2 H₂O
    expect(net).toEqual({
      glucose: -1,
      nad: -2,
      adp: -2,
      pi: -2,
      pyruvate: 2,
      nadh: 2,
      proton: 2,
      atp: 2,
      water: 2,
    })
  })

  test('2 ATP investeres i trinn 1–5, og 4 ATP dannes i trinn 6–10', () => {
    const pathway = graph.pathways.get('glycolysis')
    if (!pathway) throw new Error('veien «glycolysis» finnes ikke')
    const running = runningLedger(graph, pathway.steps)
    expect(amount(running[4], 'atp')).toBe(-2)
    expect(amount(running[9], 'atp') - amount(running[4], 'atp')).toBe(4)
  })

  test('ATP brukes i trinn 1 og 3 og dannes i trinn 7 og 10', () => {
    const perStep = pathwaySteps(graph, 'glycolysis').map((s) =>
      amount(reactionLedger(s.reaction, s.step.dir), 'atp'),
    )
    expect(perStep).toEqual([-1, 0, -1, 0, 0, 0, 1, 0, 0, 1])
  })

  test('NADH dannes bare i trinn 6', () => {
    const perStep = pathwaySteps(graph, 'glycolysis').map((s) =>
      amount(reactionLedger(s.reaction, s.step.dir), 'nadh'),
    )
    expect(perStep).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 0, 0])
  })

  test('karbon: én glukose (6 C) blir til to pyruvat (3 C)', () => {
    expect(graph.metabolites.get('glucose')?.carbons).toBe(6)
    expect(graph.metabolites.get('pyruvate')?.carbons).toBe(3)
    expect(graph.metabolites.get('lactate')?.carbons).toBe(3)
  })
})

/* ---------- anaerob glykolyse ---------- */

describe('anaerob glykolyse: glukose til 2 laktat', () => {
  const net = pathwayLedger(graph, 'anaerobic-glycolysis')

  test('de ti første trinnene er glykolysen, og trinn 11 er laktatdehydrogenase', () => {
    const steps = pathwaySteps(graph, 'anaerobic-glycolysis')
    expect(steps.map((s) => s.reaction.id)).toEqual([...GLYCOLYSIS_STEPS, 'lactate-dehydrogenase'])
    expect(steps[10].step.times).toBe(2)
    expect(steps[10].step.dir).toBe('forward')
  })

  test('netto 2 ATP og 0 NADH per glukose', () => {
    expect(amount(net, 'atp')).toBe(2)
    expect(amount(net, 'nadh')).toBe(0)
    expect(amount(net, 'nad')).toBe(0)
  })

  test('glukose blir til 2 laktat, og ingen pyruvat blir til overs', () => {
    // Glukose + 2 ADP + 2 Pᵢ → 2 laktat + 2 ATP + 2 H₂O
    expect(net).toEqual({ glucose: -1, adp: -2, pi: -2, lactate: 2, atp: 2, water: 2 })
  })

  test('er lik glykolysen pluss to ganger laktatdehydrogenase', () => {
    const combined = addLedgers(
      pathwayLedger(graph, 'glycolysis'),
      scaleLedger(reactionLedger(reaction('lactate-dehydrogenase')), 2),
    )
    expect(net).toEqual(combined)
  })

  test('laktatdehydrogenase er reversibel, bruker NADH og gir ingen ATP', () => {
    const ldh = reaction('lactate-dehydrogenase')
    expect(ldh.reversible).toBe(true)
    expect(reactionLedger(ldh)).toEqual({ pyruvate: -1, nadh: -1, proton: -1, lactate: 1, nad: 1 })
  })

  test('de to veiene deler de samme reaksjonene', () => {
    for (const id of GLYCOLYSIS_STEPS) {
      // Andre veier kan også bruke trinnene (glukoneogenesen kjører de reversible baklengs).
      const used = pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
      expect(used, id).toEqual(expect.arrayContaining(['glycolysis', 'anaerobic-glycolysis']))
    }
  })
})

/* ---------- regulering ---------- */

describe('regulering', () => {
  test('PFK-1: ATP og sitrat hemmer, AMP og fruktose-2,6-bisfosfat aktiverer', () => {
    expect(regulators('pfk1', 'inhibits')).toEqual(expect.arrayContaining(['atp', 'citrate']))
    expect(regulators('pfk1', 'activates')).toEqual(
      expect.arrayContaining(['amp', 'fructose-2-6-bisphosphate']),
    )
  })

  test('pyruvatkinase: fruktose-1,6-bisfosfat aktiverer, ATP og alanin hemmer', () => {
    expect(regulators('pyruvate-kinase', 'activates')).toContain('fructose-1-6-bisphosphate')
    expect(regulators('pyruvate-kinase', 'inhibits')).toEqual(
      expect.arrayContaining(['atp', 'alanine']),
    )
  })

  test('glukose-6-fosfat hemmer heksokinase, men ikke glukokinase', () => {
    const hits = reaction('hexokinase').regulation.filter((r) => r.by === 'glucose-6-phosphate')
    expect(hits.map((r) => [r.effect, r.isozyme])).toEqual([['inhibits', 'hexokinase-1-3']])
  })

  test('insulin fremmer og glukagon bremser de tre irreversible trinnene', () => {
    // Bare glykolysens egne trinn: andre veier (glukoneogenese, glykogen) har også
    // hormonregulering, med motsatt fortegn.
    const targets = (hormone: string, effect: 'activates' | 'inhibits') =>
      regulatedBy(graph, hormone)
        .filter((hit) => hit.regulation.effect === effect)
        .map((hit) => hit.reaction.id)
        .filter((id) => GLYCOLYSIS_STEPS.includes(id))
        .sort()
    const three = ['hexokinase', 'pfk1', 'pyruvate-kinase']
    expect(targets('insulin', 'activates')).toEqual(three)
    expect(targets('glucagon', 'inhibits')).toEqual(three)
    expect(targets('insulin', 'inhibits')).toEqual([])
    expect(targets('glucagon', 'activates')).toEqual([])
  })
})

/* ---------- utheving i strukturformlene ---------- */

describe('strukturformler: hva hvert trinn endrer', () => {
  const highlight = (reactionId: string, metaboliteId: string) =>
    reaction(reactionId).structureChange?.highlight[metaboliteId] ?? []

  test('hvert trinn uthever noe på både substrat og produkt', () => {
    for (const id of [...GLYCOLYSIS_STEPS, 'lactate-dehydrogenase']) {
      const step = reaction(id)
      const main = step.participants.filter((p) => p.role === 'main').map((p) => p.m)
      expect(Object.keys(step.structureChange?.highlight ?? {}).sort(), id).toEqual(
        [...main].sort(),
      )
    }
  })

  test('alle uthevinger er utkast', () => {
    for (const reaction of graph.reactions.values()) {
      if (!reaction.structureChange) continue
      expect(reaction.structureChange.review.status, reaction.id).toBe('draft')
    }
  })

  test('en utheving uten kilder er merket som tillegg («Ikke fra forelesning»)', () => {
    // Uthevingene er utledet fra tegningene, ikke hentet fra forelesningen. Notatet vises
    // nederst i panelet, så de ikke kan forveksles med forelesningsstoff.
    for (const reaction of graph.reactions.values()) {
      const review = reaction.structureChange?.review
      if (!review || review.sources.length > 0) continue
      expect(review.note ?? '', reaction.id).toMatch(/^Ikke fra forelesning/)
    }
  })

  test('isomerasen i trinn 2: ringoksygenet er med, siden ringen går fra seks til fem atomer', () => {
    for (const id of ['glucose-6-phosphate', 'fructose-6-phosphate']) {
      expect(highlight('phosphoglucose-isomerase', id)).toEqual(
        expect.arrayContaining(['c1', 'c2', 'ring-oxygen']),
      )
    }
  })

  test('kinasene i investeringsfasen: OH-gruppen som fosforyleres, og fosfatgruppen som kommer', () => {
    expect(highlight('hexokinase', 'glucose')).toEqual(['o6'])
    expect(highlight('hexokinase', 'glucose-6-phosphate')).toContain('phosphate-6')
    expect(highlight('pfk1', 'fructose-6-phosphate')).toEqual(['o1'])
    expect(highlight('pfk1', 'fructose-1-6-bisphosphate')).toContain('phosphate-1')
    // Fosfatgruppen som allerede sitter på C6, er uendret i trinn 3.
    expect(highlight('pfk1', 'fructose-1-6-bisphosphate')).not.toContain('phosphate-6')
  })

  test('aldolase bryter bindingen mellom C3 og C4, og er det eneste trinnet med heksosens numre', () => {
    expect(highlight('aldolase', 'fructose-1-6-bisphosphate').sort()).toEqual(['c3', 'c4'])
    for (const reaction of graph.reactions.values()) {
      // Reaksjoner uten utheving (stoffene mangler utheving ennå) har ingen tegninger å nummerere.
      if (!reaction.structureChange) continue
      const numbering = reaction.structureChange.numbering
      expect(numbering, reaction.id).toBe(reaction.id === 'aldolase' ? 'origin' : 'own')
    }
  })

  test('mutasen flytter fosfatgruppen fra C3 til C2, og OH-gruppen bytter plass med den', () => {
    expect(highlight('phosphoglycerate-mutase', '3-phosphoglycerate')).toContain('phosphate-3')
    expect(highlight('phosphoglycerate-mutase', '2-phosphoglycerate')).toContain('phosphate-2')
    // Begge oksygenene er uthevet på begge sider: det ene bærer fosfatgruppen, det andre H.
    for (const id of ['3-phosphoglycerate', '2-phosphoglycerate']) {
      expect(highlight('phosphoglycerate-mutase', id)).toEqual(expect.arrayContaining(['o2', 'o3']))
    }
  })

  test('enolase: begge karbonene i den nye dobbeltbindingen er uthevet', () => {
    expect(highlight('enolase', 'phosphoenolpyruvate').sort()).toEqual(['c2', 'c3', 'enol'])
  })

  test('trinnene som danner ATP: fosfatgruppen som gis bort, er uthevet på substratet', () => {
    expect(highlight('phosphoglycerate-kinase', '1-3-bisphosphoglycerate')).toContain('phosphate-1')
    expect(highlight('phosphoglycerate-kinase', '1-3-bisphosphoglycerate')).not.toContain(
      'phosphate-3',
    )
    // Bindingen mellom C1 og oksygenet brytes ikke: oksygenet blir stående som karboksylat.
    expect(highlight('phosphoglycerate-kinase', '1-3-bisphosphoglycerate')).not.toContain(
      'acyl-phosphate',
    )
    expect(highlight('pyruvate-kinase', 'phosphoenolpyruvate')).toContain('phosphate-2')
  })
})

/* ---------- tekst og kontrollstatus ---------- */

describe('tekst og kontrollstatus', () => {
  test('hver reaksjon har en kjernesetning og minst ett «må kunne»-punkt', () => {
    expect(graph.reactions.size).toBeGreaterThanOrEqual(11)
    for (const r of graph.reactions.values()) {
      expect(r.core.oneLiner.trim().length, `${r.id}: oneLiner`).toBeGreaterThan(0)
      expect(r.core.mustKnow.length, `${r.id}: mustKnow`).toBeGreaterThan(0)
      for (const point of r.core.mustKnow) {
        expect(point.trim().length, `${r.id}: tomt mustKnow-punkt`).toBeGreaterThan(0)
      }
    }
  })

  test('hver reaksjon og hvert enzym viser til minst én kilde', () => {
    for (const r of graph.reactions.values()) {
      expect(r.review.sources.length, r.id).toBeGreaterThan(0)
    }
    for (const e of graph.enzymes.values()) {
      expect(e.review.sources.length, e.id).toBeGreaterThan(0)
    }
  })

  test('ingen innføring er «sjekket» uten at studenten har ført den opp', () => {
    const checked = allReviews(graph)
      .filter((entry) => entry.review.status === 'checked')
      .map((entry) => entry.id)
      .sort()
    expect(checked).toEqual([...CHECKED_BY_STUDENT].sort())
  })

  test('forgreningene fra glukose-6-fosfat og pyruvat peker på veier som finnes', () => {
    // PDH, sitronsyresyklusen og anaplerosen er bygget (tests/content-tca.test.ts),
    // glukoneogenesen (tests/layout-gluconeogenesis.test.ts), glykogenmetabolismen og
    // pentosefosfatveien, og aminosyremetabolismen (moduluke 15). Resten er enten bare navn
    // (planned) eller skrevet uten å være tegnet (drafted).
    const built = [
      'pyruvate-oxidation',
      'tca-cycle',
      'anaplerosis',
      'gluconeogenesis',
      'glycogenesis',
      'glycogenolysis',
      'pentose-phosphate-pathway',
      'amino-acid-metabolism',
    ]
    const junctions = (id: string) =>
      (graph.metabolites.get(id)?.junctions ?? []).map((j) => j.pathway)
    // Glykogen står som de to veiene som er skrevet (glykogensyntesen og glykogenolysen),
    // ikke som den planlagte samleveien: «Knutepunkter» i Øv viste den ellers som en vei
    // som ikke er lagt inn.
    expect(junctions('glucose-6-phosphate')).toEqual(
      expect.arrayContaining(['glycogenesis', 'glycogenolysis', 'pentose-phosphate-pathway']),
    )
    expect(junctions('glucose-6-phosphate')).not.toContain('glycogen-metabolism')
    expect(junctions('pyruvate')).toEqual(
      expect.arrayContaining(['pyruvate-oxidation', 'gluconeogenesis']),
    )
    for (const id of ['glucose-6-phosphate', 'pyruvate']) {
      for (const pathwayId of junctions(id)) {
        const expected = built.includes(pathwayId) ? ['active'] : ['planned', 'drafted']
        expect(expected, pathwayId).toContain(graph.pathways.get(pathwayId)?.status)
      }
    }
  })
})
