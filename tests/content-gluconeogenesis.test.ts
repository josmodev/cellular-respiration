// Fasittester for glukoneogenesen og veiene som hører til den
// (content/*/gluconeogenesis.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, etter forelesningen om
// glukoneogenesen (moduluke 14), slik at en feil i en reaksjon, et glemt `times: 2`
// eller en reaksjon som er snudd blir fanget. Selve regnskapet regnes alltid ut fra
// støkiometrien, aldri fra `net` i veien.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayCrossings,
  pathwayLedger,
  reactionLedger,
  scaleLedger,
} from '../src/derive/energy'
import {
  pathwayMetabolites,
  pathwaySteps,
  pathwaysOfReaction,
  reactionById,
  reactionsOfEnzyme,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction, Regulation } from '../src/model/schema'

const { graph, problems } = loadGraph()

/* ---------- fasit ---------- */

/** Reaksjonene dette området eier. */
const OWN_REACTIONS = [
  'pyruvate-carboxylase',
  'malate-export',
  'pep-carboxykinase',
  'pep-carboxykinase-mitochondrial',
  'pep-export',
  'fbpase1',
  'glucose-6-phosphatase',
  'pfk2',
  'fbpase2',
  'alanine-aminotransferase',
  'glycerol-kinase',
]

const OWN_ENZYMES = [
  'pyruvate-carboxylase-enzyme',
  'malate-export-enzyme',
  'pep-carboxykinase-enzyme',
  'pep-export-enzyme',
  'fbpase1-enzyme',
  'glucose-6-phosphatase-enzyme',
  'pfk2-fbpase2-enzyme',
  'alanine-aminotransferase-enzyme',
  'glycerol-kinase-enzyme',
]

const OWN_PATHWAYS = [
  'gluconeogenesis',
  'gluconeogenesis-from-lactate',
  'gluconeogenesis-from-alanine',
  'gluconeogenesis-from-glycerol',
  'cori-cycle',
  'f26bp-regulation',
]

const OWN_FILES = [
  'content/reactions/gluconeogenesis.yaml',
  'content/enzymes/gluconeogenesis.yaml',
  'content/pathways/gluconeogenesis.yaml',
  'content/metabolites/gluconeogenesis.yaml',
]

/** De sju reversible trinnene i glykolysen, som glukoneogenesen kjører baklengs. */
const SHARED_REVERSIBLE = [
  'phosphoglucose-isomerase',
  'aldolase',
  'triose-phosphate-isomerase',
  'gapdh',
  'phosphoglycerate-kinase',
  'phosphoglycerate-mutase',
  'enolase',
]

/** De tre irreversible trinnene i glykolysen, som må omgås. */
const GLYCOLYSIS_IRREVERSIBLE = ['hexokinase', 'pfk1', 'pyruvate-kinase']

/** De fire omgåelsesreaksjonene («three bypass reactions», den første har to reaksjoner). */
const BYPASS = ['pyruvate-carboxylase', 'pep-carboxykinase', 'fbpase1', 'glucose-6-phosphatase']

/** Fra fosfoenolpyruvat til glukose: felles for veiene fra pyruvat, laktat og alanin. */
const PEP_TO_GLUCOSE: [string, 'forward' | 'reverse', number][] = [
  ['enolase', 'reverse', 2],
  ['phosphoglycerate-mutase', 'reverse', 2],
  ['phosphoglycerate-kinase', 'reverse', 2],
  ['gapdh', 'reverse', 2],
  ['triose-phosphate-isomerase', 'reverse', 1],
  ['aldolase', 'reverse', 1],
  ['fbpase1', 'forward', 1],
  ['phosphoglucose-isomerase', 'reverse', 1],
  ['glucose-6-phosphatase', 'forward', 1],
]

/** Fra pyruvat til fosfoenolpyruvat med malatveien ut av mitokondriet. */
const PYRUVATE_TO_PEP: [string, 'forward' | 'reverse', number][] = [
  ['pyruvate-carboxylase', 'forward', 2],
  ['malate-dehydrogenase', 'reverse', 2],
  ['malate-export', 'forward', 2],
  ['malate-dehydrogenase-cytosolic', 'reverse', 2],
  ['pep-carboxykinase', 'forward', 2],
]

/**
 * Foreleserens totalligning, slik den står på lysbildene:
 * 2 pyruvat + 2 NADH + 4 ATP + 2 GTP + 4 H₂O → glukose + 2 NAD⁺ + 4 ADP + 2 GDP + 6 Pᵢ
 */
const LECTURE_NET: Ledger = {
  pyruvate: -2,
  nadh: -2,
  atp: -4,
  gtp: -2,
  water: -4,
  glucose: 1,
  nad: 2,
  adp: 4,
  gdp: 2,
  pi: 6,
}

/* ---------- hjelpere ---------- */

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
  return found
}

function amount(ledger: Ledger, id: string): number {
  return ledger[id] ?? 0
}

function stepList(pathwayId: string): [string, string, number][] {
  return pathwaySteps(graph, pathwayId).map((s) => [s.reaction.id, s.step.dir, s.step.times])
}

function regulationBy(reactionId: string, by: string): Regulation[] {
  return reaction(reactionId).regulation.filter((r) => r.by === by)
}

function effectOf(reactionId: string, by: string, mechanism: Regulation['mechanism']): string[] {
  return regulationBy(reactionId, by)
    .filter((r) => r.mechanism === mechanism)
    .map((r) => r.effect)
}

/** Regnskapet for ett stoff delt på kompartment (nuller er fjernet). */
function perCompartment(pathwayId: string, metaboliteId: string): Record<string, number> {
  const sums = new Map<string, number>()
  for (const { reaction: r, step } of pathwaySteps(graph, pathwayId)) {
    const sign = step.dir === 'forward' ? 1 : -1
    for (const p of r.participants) {
      if (p.m !== metaboliteId) continue
      const where = p.at ?? r.compartment
      const delta = (p.side === 'out' ? p.n : -p.n) * sign * step.times
      sums.set(where, (sums.get(where) ?? 0) + delta)
    }
  }
  return Object.fromEntries([...sums].filter(([, value]) => Math.abs(value) > 1e-9))
}

/** Stoffer med kind `main` som står igjen i et regnskap. */
function mainLeftovers(ledger: Ledger): string[] {
  return Object.keys(ledger).filter((id) => graph.metabolites.get(id)?.kind === 'main')
}

/* ---------- validering ---------- */

describe('glukoneogenesen: innholdet er gyldig', () => {
  test('ingen valideringsproblemer for områdets innføringer', () => {
    const entities = new Set([
      ...OWN_REACTIONS.map((id) => `reaction:${id}`),
      ...OWN_ENZYMES.map((id) => `enzyme:${id}`),
      ...OWN_PATHWAYS.map((id) => `pathway:${id}`),
    ])
    const own = problems.filter(
      (p) =>
        (p.entity !== undefined && entities.has(p.entity)) ||
        (p.file !== undefined && OWN_FILES.includes(p.file)),
    )
    expect(own.map(formatProblem)).toEqual([])
  })

  test('alle reaksjoner, enzymer og veier finnes', () => {
    for (const id of OWN_REACTIONS) expect(graph.reactions.has(id), id).toBe(true)
    for (const id of OWN_ENZYMES) expect(graph.enzymes.has(id), id).toBe(true)
    for (const id of OWN_PATHWAYS) expect(graph.pathways.has(id), id).toBe(true)
  })

  test('veiene er tegnet på kartet (active), bortsett fra Cori-syklusen', () => {
    // Cori-syklusen går mellom to organer og tegnes ikke i levercellen: muskelens halvdel
    // er glykolysen i en annen celle. Den står som skrevet (drafted), og vises på kartet
    // som stubber ved laktat og ved glukosen som forlater ER.
    for (const id of OWN_PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe(id === 'cori-cycle' ? 'drafted' : 'active')
    }
  })

  test('ingenting er satt til «sjekket»', () => {
    for (const id of OWN_REACTIONS) {
      expect(graph.reactions.get(id)?.review.status, id).toBe('draft')
      expect(graph.reactions.get(id)?.structureChange?.review.status ?? 'draft', id).toBe('draft')
    }
    for (const id of OWN_ENZYMES) expect(graph.enzymes.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_PATHWAYS) expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
  })

  test('hver reaksjon har kjernesetning, «må kunne» og en side i forelesningen', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      expect(r.core.oneLiner.trim().length, `${id}: oneLiner`).toBeGreaterThan(0)
      expect(r.core.mustKnow.length, `${id}: mustKnow`).toBeGreaterThan(0)
      const lecture = r.review.sources.filter((s) => s.source === 'lecture-gluconeogenesis')
      expect(lecture.length, `${id}: kilde`).toBe(1)
      expect(lecture[0].loc, `${id}: side`).toMatch(/^s\. \d/)
    }
    for (const id of OWN_ENZYMES) {
      expect(graph.enzymes.get(id)?.review.sources.length, id).toBeGreaterThan(0)
    }
  })
})

/* ---------- glukoneogenesen fra pyruvat: trinn ---------- */

describe('glukoneogenesen: trinn', () => {
  const steps = pathwaySteps(graph, 'gluconeogenesis')
  const pathway = graph.pathways.get('gluconeogenesis')

  test('14 trinn fra pyruvat til glukose, i riktig rekkefølge og retning', () => {
    expect(stepList('gluconeogenesis')).toEqual([...PYRUVATE_TO_PEP, ...PEP_TO_GLUCOSE])
    expect(steps).toHaveLength(14)
  })

  test('lineær vei regnet per glukose', () => {
    expect(pathway?.topology ?? 'linear').toBe('linear')
    expect(pathway?.per).toBe('glucose')
  })

  test('trinnene frem til triosefosfatene går to ganger per glukose, resten én gang', () => {
    expect(steps.map((s) => s.step.times)).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1])
  })

  test('de sju reversible trinnene i glykolysen gjenbrukes baklengs, ikke kopiert', () => {
    const reversedShared = steps
      .filter((s) => s.step.dir === 'reverse' && SHARED_REVERSIBLE.includes(s.reaction.id))
      .map((s) => s.reaction.id)
    expect([...reversedShared].sort()).toEqual([...SHARED_REVERSIBLE].sort())
    for (const id of SHARED_REVERSIBLE) {
      expect(reaction(id).reversible, id).toBe(true)
      // Samme reaksjonsinnføring som glykolysen bruker, ikke en egen kopi.
      const used = pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
      expect(used, id).toEqual(expect.arrayContaining(['glycolysis', 'gluconeogenesis']))
    }
  })

  test('de tre irreversible trinnene i glykolysen brukes ikke', () => {
    const ids = steps.map((s) => s.reaction.id)
    for (const id of GLYCOLYSIS_IRREVERSIBLE) {
      expect(ids, id).not.toContain(id)
      expect(reaction(id).reversible, id).toBe(false)
    }
  })

  test('tre irreversible trinn, og alle de fire omgåelsesreaksjonene går forover', () => {
    // PEP-karboksykinase er reversibel: forelesningen om sitronsyresyklusen (s. 35)
    // tegner den med likevektspiler, som anaplerotisk reaksjon motsatt vei. Omgåelsen av
    // pyruvatkinase er irreversibel fordi pyruvatkarboksylase er det.
    const irreversible = steps.filter((s) => !s.reaction.reversible)
    expect(irreversible.map((s) => s.reaction.id)).toEqual([
      'pyruvate-carboxylase',
      'fbpase1',
      'glucose-6-phosphatase',
    ])
    expect(reaction('pep-carboxykinase').reversible).toBe(true)
    expect(reaction('pep-carboxykinase-mitochondrial').reversible).toBe(true)
    const bypass = steps.filter((s) => BYPASS.includes(s.reaction.id))
    expect(bypass.map((s) => s.reaction.id)).toEqual(BYPASS)
    expect(bypass.every((s) => s.step.dir === 'forward')).toBe(true)
    // Ingen vei bruker PEP-karboksykinase baklengs.
    for (const id of ['pep-carboxykinase', 'pep-carboxykinase-mitochondrial']) {
      for (const hit of pathwaysOfReaction(graph, id)) {
        const dirs = pathwaySteps(graph, hit.pathway.id)
          .filter((s) => s.reaction.id === id)
          .map((s) => s.step.dir)
        expect(
          dirs.every((d) => d === 'forward'),
          `${hit.pathway.id}: ${id}`,
        ).toBe(true)
      }
    }
  })

  test('hvert trinn som går baklengs, har en merknad for denne retningen', () => {
    for (const id of OWN_PATHWAYS) {
      for (const s of pathwaySteps(graph, id)) {
        if (s.step.dir !== 'reverse') continue
        expect(s.step.note?.trim().length ?? 0, `${id}: ${s.reaction.id}`).toBeGreaterThan(0)
      }
    }
  })

  test('hvert trinn har et enzym eller en transportør', () => {
    for (const s of steps) expect(s.enzyme, s.reaction.id).not.toBeNull()
  })

  test('kompartment: start i matriks, resten i cytosol, siste trinn i ER-lumen', () => {
    expect(steps.map((s) => s.reaction.compartment)).toEqual([
      'matrix',
      'matrix',
      'imm',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'cytosol',
      'er-lumen',
    ])
    expect(pathway?.compartments).toEqual(expect.arrayContaining(['matrix', 'cytosol', 'er-lumen']))
  })

  test('hovedstoffene kommer i riktig rekkefølge', () => {
    expect(pathwayMetabolites(graph, 'gluconeogenesis')).toEqual([
      'pyruvate',
      'oxaloacetate',
      'malate',
      'phosphoenolpyruvate',
      '2-phosphoglycerate',
      '3-phosphoglycerate',
      '1-3-bisphosphoglycerate',
      'glyceraldehyde-3-phosphate',
      'dihydroxyacetone-phosphate',
      'fructose-1-6-bisphosphate',
      'fructose-6-phosphate',
      'glucose-6-phosphate',
      'glucose',
    ])
  })
})

/* ---------- glukoneogenesen fra pyruvat: regnskap ---------- */

describe('glukoneogenesen: regnskap regnet ut fra støkiometrien', () => {
  const net = pathwayLedger(graph, 'gluconeogenesis')
  const steps = pathwaySteps(graph, 'gluconeogenesis')
  const perStep = (id: string) =>
    steps.map((s) => amount(reactionLedger(s.reaction, s.step.dir, s.step.times), id))

  test('summen er foreleserens totalligning, pluss de 2 H⁺ som følger NADH', () => {
    const { proton, ...rest } = net
    expect(rest).toEqual(LECTURE_NET)
    expect(proton).toBe(-2)
  })

  test('koster 4 ATP + 2 GTP = 6 energirike fosfatbindinger, og 2 NADH', () => {
    expect(amount(net, 'atp')).toBe(-4)
    expect(amount(net, 'gtp')).toBe(-2)
    expect(-(amount(net, 'atp') + amount(net, 'gtp'))).toBe(6)
    expect(amount(net, 'nadh')).toBe(-2)
  })

  test('2 pyruvat (3 C) blir til 1 glukose (6 C), og ingen mellomprodukter blir til overs', () => {
    expect(mainLeftovers(net).sort()).toEqual(['glucose', 'pyruvate'])
    expect(graph.metabolites.get('pyruvate')?.carbons).toBe(3)
    expect(graph.metabolites.get('glucose')?.carbons).toBe(6)
    expect(graph.metabolites.get('oxaloacetate')?.carbons).toBe(4)
  })

  test('CO₂ settes på av pyruvatkarboksylase og spaltes av igjen av PEP-karboksykinase', () => {
    expect(perStep('carbon-dioxide')).toEqual([-2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(amount(net, 'carbon-dioxide')).toBe(0)
  })

  test('ATP brukes av pyruvatkarboksylase og fosfoglyseratkinase, GTP av PEP-karboksykinase', () => {
    expect(perStep('atp')).toEqual([-2, 0, 0, 0, 0, 0, 0, -2, 0, 0, 0, 0, 0, 0])
    expect(perStep('gtp')).toEqual([0, 0, 0, 0, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  })

  test('ingen trinn danner ATP eller GTP', () => {
    expect(perStep('atp').every((n) => n <= 0)).toBe(true)
    expect(perStep('gtp').every((n) => n <= 0)).toBe(true)
  })

  test('NADH brukes i matriks, dannes i cytosol og brukes der av trinnet til GAPDH', () => {
    expect(perStep('nadh')).toEqual([0, -2, 0, 2, 0, 0, 0, 0, -2, 0, 0, 0, 0, 0])
  })

  test('6 Pᵢ frigjøres: 2 + 2 + 1 + 1', () => {
    expect(perStep('pi')).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 1, 0, 1])
  })

  test('4 H₂O brukes: 2 av enolase baklengs og 1 i hver av de to fosfatasene', () => {
    expect(perStep('water')).toEqual([0, 0, 0, 0, 0, -2, 0, 0, 0, 0, 0, -1, 0, -1])
  })

  test('glykolyse og glukoneogenese samtidig bruker bare opp energi', () => {
    // Glykolysen gir 2 ATP, glukoneogenesen koster 4 ATP + 2 GTP. Alt annet går i null.
    const both = addLedgers(pathwayLedger(graph, 'glycolysis'), net)
    expect(both).toEqual({ atp: -2, adp: 2, gtp: -2, gdp: 2, water: -2, pi: 4 })
  })
})

/* ---------- malatveien ut av mitokondriet ---------- */

describe('glukoneogenesen: oksaloacetat og NADH ut av mitokondriet', () => {
  test('oksaloacetat kan ikke krysse den indre mitokondriemembranen', () => {
    expect(graph.metabolites.get('oxaloacetate')?.cannotCross).toContain('imm')
    // Ingen transportreaksjon frakter oksaloacetat.
    for (const r of graph.reactions.values()) {
      if (!r.flags.includes('transport')) continue
      expect(
        r.participants.map((p) => p.m),
        r.id,
      ).not.toContain('oxaloacetate')
    }
  })

  test('malat fraktes fra matriks til cytosol', () => {
    const r = reaction('malate-export')
    expect(r.flags).toContain('transport')
    expect(r.compartment).toBe('imm')
    expect(r.participants.map((p) => [p.m, p.side, p.at])).toEqual([
      ['malate', 'in', 'matrix'],
      ['malate', 'out', 'cytosol'],
    ])
  })

  test('utfall: 2 NADH tas fra matriks, og cytosol går i null', () => {
    expect(perCompartment('gluconeogenesis', 'nadh')).toEqual({ matrix: -2 })
    expect(perCompartment('gluconeogenesis', 'nad')).toEqual({ matrix: 2 })
  })

  test('malat og oksaloacetat går i null i begge kompartmentene', () => {
    expect(perCompartment('gluconeogenesis', 'malate')).toEqual({})
    expect(perCompartment('gluconeogenesis', 'oxaloacetate')).toEqual({})
    const moved = pathwayCrossings(graph, 'gluconeogenesis').map((c) => c.id)
    expect(moved).not.toContain('malate')
    expect(moved).not.toContain('oxaloacetate')
  })

  test('ATP brukes både i matriks og i cytosol, GTP bare i cytosol', () => {
    expect(perCompartment('gluconeogenesis', 'atp')).toEqual({ matrix: -2, cytosol: -2 })
    expect(perCompartment('gluconeogenesis', 'gtp')).toEqual({ cytosol: -2 })
  })

  test('«flyttet mellom kompartmenter» lister ikke stoffer som bare brukes eller dannes flere steder', () => {
    const moved = pathwayCrossings(graph, 'gluconeogenesis').map((c) => c.id)
    // ATP, ADP, Pᵢ og vann brukes eller dannes i flere kompartmenter, men flyttes ikke.
    for (const id of ['atp', 'adp', 'pi', 'water']) expect(moved, id).not.toContain(id)
    // Glukose-6-fosfat lages i cytosol og brukes i ER-lumen: transporten mangler som trinn.
    expect(moved).toContain('glucose-6-phosphate')
  })

  test('glukose-6-fosfat lages i cytosol og spaltes i ER-lumen, der glukosen dannes', () => {
    expect(perCompartment('gluconeogenesis', 'glucose-6-phosphate')).toEqual({
      cytosol: 1,
      'er-lumen': -1,
    })
    expect(perCompartment('gluconeogenesis', 'glucose')).toEqual({ 'er-lumen': 1 })
  })
})

/* ---------- omgåelsesreaksjonene ---------- */

describe('omgåelsesreaksjonene', () => {
  test('pyruvatkarboksylase: pyruvat + CO₂ + ATP → oksaloacetat + ADP + Pᵢ, i matriks', () => {
    const r = reaction('pyruvate-carboxylase')
    expect(reactionLedger(r)).toEqual({
      pyruvate: -1,
      'carbon-dioxide': -1,
      atp: -1,
      oxaloacetate: 1,
      adp: 1,
      pi: 1,
    })
    expect(r.compartment).toBe('matrix')
    expect(r.flags).toContain('anaplerotic')
  })

  test('pyruvatkarboksylase har biotin (vitamin B7) som prostetisk gruppe', () => {
    const cofactors = graph.enzymes.get('pyruvate-carboxylase-enzyme')?.cofactors ?? []
    expect(cofactors.map((c) => [c.name.nb, c.role, c.vitamin])).toEqual([
      ['biotin', 'prosthetic-group', 'B7'],
    ])
  })

  test('PEP-karboksykinase: oksaloacetat + GTP → PEP + CO₂ + GDP, uten Pᵢ', () => {
    const expected = {
      oxaloacetate: -1,
      gtp: -1,
      phosphoenolpyruvate: 1,
      'carbon-dioxide': 1,
      gdp: 1,
    }
    expect(reactionLedger(reaction('pep-carboxykinase'))).toEqual(expected)
    expect(reactionLedger(reaction('pep-carboxykinase-mitochondrial'))).toEqual(expected)
    expect(amount(reactionLedger(reaction('pep-carboxykinase')), 'atp')).toBe(0)
  })

  test('PEP-karboksykinase finnes i cytosol og i matriks, som samme enzym', () => {
    expect(reaction('pep-carboxykinase').compartment).toBe('cytosol')
    expect(reaction('pep-carboxykinase-mitochondrial').compartment).toBe('matrix')
    const ids = reactionsOfEnzyme(graph, 'pep-carboxykinase-enzyme').map((r) => r.id)
    expect(ids.sort()).toEqual(['pep-carboxykinase', 'pep-carboxykinase-mitochondrial'])
  })

  test('omgåelse 1 koster 1 ATP + 1 GTP per pyruvat, der pyruvatkinase gir 1 ATP', () => {
    const bypass = addLedgers(
      reactionLedger(reaction('pyruvate-carboxylase')),
      reactionLedger(reaction('pep-carboxykinase')),
    )
    expect(bypass).toEqual({
      pyruvate: -1,
      atp: -1,
      gtp: -1,
      phosphoenolpyruvate: 1,
      adp: 1,
      gdp: 1,
      pi: 1,
    })
    expect(amount(reactionLedger(reaction('pyruvate-kinase')), 'atp')).toBe(1)
  })

  test('FBPase-1: hydrolyse av fruktose-1,6-bisfosfat, ingen ATP dannes', () => {
    const r = reaction('fbpase1')
    expect(reactionLedger(r)).toEqual({
      'fructose-1-6-bisphosphate': -1,
      water: -1,
      'fructose-6-phosphate': 1,
      pi: 1,
    })
    expect(r.compartment).toBe('cytosol')
  })

  test('glukose-6-fosfatase: hydrolyse av glukose-6-fosfat i ER-lumen', () => {
    const r = reaction('glucose-6-phosphatase')
    expect(reactionLedger(r)).toEqual({
      'glucose-6-phosphate': -1,
      water: -1,
      glucose: 1,
      pi: 1,
    })
    expect(r.compartment).toBe('er-lumen')
    expect(graph.compartments.get('er-lumen')?.organelle).toBe('er')
  })

  test('hvert omgåelsespar er en substratsyklus som bare spalter ATP', () => {
    const atpHydrolysis = { atp: -1, water: -1, adp: 1, pi: 1, proton: 1 }
    expect(
      addLedgers(reactionLedger(reaction('pfk1')), reactionLedger(reaction('fbpase1'))),
    ).toEqual(atpHydrolysis)
    expect(
      addLedgers(
        reactionLedger(reaction('hexokinase')),
        reactionLedger(reaction('glucose-6-phosphatase')),
      ),
    ).toEqual(atpHydrolysis)
  })

  test('uthevingen i strukturformlene: fosfatgruppen som spaltes av', () => {
    expect(reaction('fbpase1').structureChange?.highlight).toEqual({
      'fructose-1-6-bisphosphate': ['o1', 'phosphate-1'],
      'fructose-6-phosphate': ['o1'],
    })
    expect(reaction('glucose-6-phosphatase').structureChange?.highlight).toEqual({
      'glucose-6-phosphate': ['o6', 'phosphate-6'],
      glucose: ['o6'],
    })
    for (const id of ['fbpase1', 'glucose-6-phosphatase']) {
      expect(reaction(id).structureChange?.review.note, id).toMatch(/^Ikke fra forelesning/)
    }
  })
})

/* ---------- regulering ---------- */

describe('regulering av glukoneogenesen', () => {
  test('FBPase-1 er det viktigste kontrollenzymet, og det eneste med det merket', () => {
    const flagged = pathwaySteps(graph, 'gluconeogenesis')
      .filter((s) => s.reaction.flags.includes('rate-limiting'))
      .map((s) => s.reaction.id)
    expect(flagged).toEqual(['fbpase1'])
  })

  test('FBPase-1: AMP og fruktose-2,6-bisfosfat hemmer, sitrat aktiverer (allosterisk)', () => {
    expect(effectOf('fbpase1', 'amp', 'allosteric')).toEqual(['inhibits'])
    expect(effectOf('fbpase1', 'fructose-2-6-bisphosphate', 'allosteric')).toEqual(['inhibits'])
    expect(effectOf('fbpase1', 'citrate', 'allosteric')).toEqual(['activates'])
  })

  test('resiprok regulering: de samme stoffene virker motsatt på PFK-1', () => {
    expect(effectOf('pfk1', 'amp', 'allosteric')).toEqual(['activates'])
    expect(effectOf('pfk1', 'fructose-2-6-bisphosphate', 'allosteric')).toEqual(['activates'])
    expect(effectOf('pfk1', 'citrate', 'allosteric')).toEqual(['inhibits'])
  })

  test('hormonene virker indirekte på FBPase-1: glukagon fremmer, insulin bremser', () => {
    expect(effectOf('fbpase1', 'glucagon', 'indirect')).toEqual(['activates'])
    expect(effectOf('fbpase1', 'insulin', 'indirect')).toEqual(['inhibits'])
    for (const hormone of ['glucagon', 'insulin']) {
      const [entry] = regulationBy('fbpase1', hormone)
      expect(entry.tissues, hormone).toEqual(['liver'])
      expect(entry.via, hormone).toMatch(/fruktose-2,6-bisfosfat/)
    }
    // Motsatt fortegn av det samme hormonet på PFK-1.
    expect(effectOf('pfk1', 'glucagon', 'indirect')).toEqual(['inhibits'])
    expect(effectOf('pfk1', 'insulin', 'indirect')).toEqual(['activates'])
  })

  test('acetyl-CoA aktiverer pyruvatkarboksylase allosterisk, og er eneste regulator', () => {
    const regulation = reaction('pyruvate-carboxylase').regulation
    expect(regulation.map((r) => [r.by, r.effect, r.mechanism])).toEqual([
      ['acetyl-coa', 'activates', 'allosteric'],
    ])
  })

  test('glukose-6-fosfatase har ingen regulering i forelesningen', () => {
    expect(reaction('glucose-6-phosphatase').regulation).toEqual([])
  })

  test('regulering av PEP-karboksykinase er merket som tillegg til forelesningen', () => {
    for (const id of ['pep-carboxykinase', 'pep-carboxykinase-mitochondrial']) {
      for (const r of reaction(id).regulation) {
        expect(r.note, `${id}: ${r.by}`).toMatch(/^Ikke fra forelesning/)
      }
    }
  })
})

/* ---------- PFK-2/FBPase-2 og fruktose-2,6-bisfosfat ---------- */

describe('styring av fruktose-2,6-bisfosfat', () => {
  test('ett bifunksjonelt enzym katalyserer begge reaksjonene', () => {
    expect(reaction('pfk2').enzyme).toBe('pfk2-fbpase2-enzyme')
    expect(reaction('fbpase2').enzyme).toBe('pfk2-fbpase2-enzyme')
    const ids = reactionsOfEnzyme(graph, 'pfk2-fbpase2-enzyme').map((r) => r.id)
    expect(ids.sort()).toEqual(['fbpase2', 'pfk2'])
  })

  test('PFK-2 lager fruktose-2,6-bisfosfat med ATP, FBPase-2 spalter det med vann', () => {
    expect(reactionLedger(reaction('pfk2'))).toEqual({
      'fructose-6-phosphate': -1,
      atp: -1,
      'fructose-2-6-bisphosphate': 1,
      adp: 1,
    })
    expect(reactionLedger(reaction('fbpase2'))).toEqual({
      'fructose-2-6-bisphosphate': -1,
      water: -1,
      'fructose-6-phosphate': 1,
      pi: 1,
    })
    expect(reaction('pfk2').compartment).toBe('cytosol')
    expect(reaction('fbpase2').compartment).toBe('cytosol')
  })

  test('glukagon: PFK-2 av og FBPase-2 på. Insulin: motsatt. Kovalent i begge tilfeller', () => {
    expect(effectOf('pfk2', 'glucagon', 'covalent')).toEqual(['inhibits'])
    expect(effectOf('fbpase2', 'glucagon', 'covalent')).toEqual(['activates'])
    expect(effectOf('pfk2', 'insulin', 'covalent')).toEqual(['activates'])
    expect(effectOf('fbpase2', 'insulin', 'covalent')).toEqual(['inhibits'])
  })

  test('glukagon virker via cAMP og proteinkinase A, insulin via en proteinfosfatase', () => {
    for (const id of ['pfk2', 'fbpase2']) {
      const [glucagon] = regulationBy(id, 'glucagon')
      expect(glucagon.via, id).toMatch(/cAMP/)
      expect(glucagon.via, id).toMatch(/proteinkinase A/)
      const [insulin] = regulationBy(id, 'insulin')
      expect(insulin.via, id).toMatch(/proteinfosfatase/)
    }
  })

  test('veien er en ring med to trinn, og fruktose-2,6-bisfosfat er ikke et mellomprodukt i glykolysen', () => {
    const pathway = graph.pathways.get('f26bp-regulation')
    expect(pathway?.topology).toBe('cycle')
    expect(stepList('f26bp-regulation')).toEqual([
      ['pfk2', 'forward', 1],
      ['fbpase2', 'forward', 1],
    ])
    expect(pathwayLedger(graph, 'f26bp-regulation')).toEqual({ atp: -1, adp: 1, water: -1, pi: 1 })
    expect(graph.metabolites.get('fructose-2-6-bisphosphate')?.kind).toBe('regulator-only')
    expect(pathwayMetabolites(graph, 'glycolysis')).not.toContain('fructose-2-6-bisphosphate')
    expect(pathwayMetabolites(graph, 'gluconeogenesis')).not.toContain('fructose-2-6-bisphosphate')
  })
})

/* ---------- innganger: laktat, alanin og glyserol ---------- */

describe('glukoneogenese fra laktat', () => {
  const net = pathwayLedger(graph, 'gluconeogenesis-from-lactate')

  test('laktatdehydrogenase baklengs, så PEP-karboksykinase i mitokondriet og PEP ut', () => {
    expect(stepList('gluconeogenesis-from-lactate')).toEqual([
      ['lactate-dehydrogenase', 'reverse', 2],
      ['pyruvate-carboxylase', 'forward', 2],
      ['pep-carboxykinase-mitochondrial', 'forward', 2],
      ['pep-export', 'forward', 2],
      ...PEP_TO_GLUCOSE,
    ])
  })

  test('2 laktat + 4 ATP + 2 GTP + 4 H₂O → glukose + 4 ADP + 2 GDP + 6 Pᵢ', () => {
    expect(net).toEqual({
      lactate: -2,
      atp: -4,
      gtp: -2,
      water: -4,
      glucose: 1,
      adp: 4,
      gdp: 2,
      pi: 6,
    })
  })

  test('NADH fra laktatdehydrogenase dekker behovet i cytosol, så malatveien trengs ikke', () => {
    expect(amount(net, 'nadh')).toBe(0)
    expect(perCompartment('gluconeogenesis-from-lactate', 'nadh')).toEqual({})
    const ids = stepList('gluconeogenesis-from-lactate').map(([id]) => id)
    expect(ids).not.toContain('malate-export')
    expect(ids).not.toContain('malate-dehydrogenase')
  })

  test('fosfoenolpyruvat fraktes fra matriks til cytosol', () => {
    const r = reaction('pep-export')
    expect(r.flags).toContain('transport')
    expect(r.participants.map((p) => [p.m, p.side, p.at])).toEqual([
      ['phosphoenolpyruvate', 'in', 'matrix'],
      ['phosphoenolpyruvate', 'out', 'cytosol'],
    ])
    expect(perCompartment('gluconeogenesis-from-lactate', 'phosphoenolpyruvate')).toEqual({})
  })

  test('samme regnskap som fra pyruvat pluss to ganger laktat → pyruvat', () => {
    const viaPyruvate = addLedgers(
      pathwayLedger(graph, 'gluconeogenesis'),
      reactionLedger(reaction('lactate-dehydrogenase'), 'reverse', 2),
    )
    expect(net).toEqual(viaPyruvate)
  })
})

describe('glukoneogenese fra alanin', () => {
  test('alaninaminotransferase: alanin + α-ketoglutarat ⇌ pyruvat + glutamat, med PLP', () => {
    const r = reaction('alanine-aminotransferase')
    expect(reactionLedger(r)).toEqual({
      alanine: -1,
      'alpha-ketoglutarate': -1,
      pyruvate: 1,
      glutamate: 1,
    })
    expect(r.reversible).toBe(true)
    const cofactors = graph.enzymes.get('alanine-aminotransferase-enzyme')?.cofactors ?? []
    expect(cofactors.map((c) => c.name.abbr)).toEqual(['PLP'])
  })

  test('transaminering først, deretter samme vei som fra pyruvat', () => {
    expect(stepList('gluconeogenesis-from-alanine')).toEqual([
      ['alanine-aminotransferase', 'forward', 2],
      ...PYRUVATE_TO_PEP,
      ...PEP_TO_GLUCOSE,
    ])
  })

  test('regnskapet er glukoneogenesen pluss to transamineringer', () => {
    const expected = addLedgers(
      pathwayLedger(graph, 'gluconeogenesis'),
      scaleLedger(reactionLedger(reaction('alanine-aminotransferase')), 2),
    )
    const net = pathwayLedger(graph, 'gluconeogenesis-from-alanine')
    expect(net).toEqual(expected)
    expect(amount(net, 'alanine')).toBe(-2)
    expect(amount(net, 'glutamate')).toBe(2)
    expect(amount(net, 'pyruvate')).toBe(0)
  })
})

describe('glukoneogenese fra glyserol', () => {
  const net = pathwayLedger(graph, 'gluconeogenesis-from-glycerol')
  const ids = stepList('gluconeogenesis-from-glycerol').map(([id]) => id)

  test('glyserol → glyserol-3-fosfat → DHAP, og inn i veien ved triosefosfatene', () => {
    expect(stepList('gluconeogenesis-from-glycerol')).toEqual([
      ['glycerol-kinase', 'forward', 2],
      ['glycerol-3-phosphate-dehydrogenase-cytosolic', 'reverse', 2],
      ['triose-phosphate-isomerase', 'forward', 1],
      ['aldolase', 'reverse', 1],
      ['fbpase1', 'forward', 1],
      ['phosphoglucose-isomerase', 'reverse', 1],
      ['glucose-6-phosphatase', 'forward', 1],
    ])
  })

  test('glyserolkinase bruker ATP og er irreversibel', () => {
    const r = reaction('glycerol-kinase')
    expect(reactionLedger(r)).toEqual({
      glycerol: -1,
      atp: -1,
      'glycerol-3-phosphate': 1,
      adp: 1,
    })
    expect(r.reversible).toBe(false)
  })

  test('2 glyserol + 2 ATP + 2 NAD⁺ + 2 H₂O → glukose + 2 ADP + 2 NADH + 2 H⁺ + 2 Pᵢ', () => {
    expect(net).toEqual({
      glycerol: -2,
      atp: -2,
      nad: -2,
      water: -2,
      glucose: 1,
      adp: 2,
      nadh: 2,
      proton: 2,
      pi: 2,
    })
  })

  test('glyserol kommer inn etter omgåelse 1, men trenger omgåelse 2 og 3', () => {
    expect(ids).not.toContain('pyruvate-carboxylase')
    expect(ids).not.toContain('pep-carboxykinase')
    expect(ids).toContain('fbpase1')
    expect(ids).toContain('glucose-6-phosphatase')
    expect(amount(net, 'gtp')).toBe(0)
  })

  test('glyserol-3-fosfat er ikke glyseraldehyd-3-fosfat', () => {
    expect(pathwayMetabolites(graph, 'gluconeogenesis-from-glycerol').slice(0, 4)).toEqual([
      'glycerol',
      'glycerol-3-phosphate',
      'dihydroxyacetone-phosphate',
      'glyceraldehyde-3-phosphate',
    ])
  })
})

describe('fettsyrer kan ikke bli til glukose', () => {
  test('ingen av veiene til glukose bruker acetyl-CoA eller fettsyrer som substrat', () => {
    for (const id of OWN_PATHWAYS) {
      for (const s of pathwaySteps(graph, id)) {
        const participants = s.reaction.participants.map((p) => p.m)
        expect(participants, `${id}: ${s.reaction.id}`).not.toContain('acetyl-coa')
        expect(participants, `${id}: ${s.reaction.id}`).not.toContain('fatty-acid')
        expect(participants, `${id}: ${s.reaction.id}`).not.toContain('fatty-acyl-coa')
      }
    }
  })

  test('acetyl-CoA er bare regulator i glukoneogenesen', () => {
    const regulated = pathwaySteps(graph, 'gluconeogenesis')
      .filter((s) => s.reaction.regulation.some((r) => r.by === 'acetyl-coa'))
      .map((s) => s.reaction.id)
    expect(regulated).toEqual(['pyruvate-carboxylase'])
  })

  test('det står uttrykkelig i «må kunne» og i sammendragene', () => {
    expect(reaction('glycerol-kinase').core.mustKnow.join(' ')).toMatch(/Fettsyrene kan ikke/)
    expect(graph.pathways.get('gluconeogenesis')?.summary).toMatch(/Fettsyrer kan ikke/)
    expect(graph.pathways.get('gluconeogenesis-from-glycerol')?.summary).toMatch(
      /Fettsyrene kan ikke/,
    )
  })
})

/* ---------- Cori-syklusen ---------- */

describe('Cori-syklusen', () => {
  const net = pathwayLedger(graph, 'cori-cycle')
  const steps = stepList('cori-cycle')

  test('en lukket ring: anaerob glykolyse i muskel, så glukoneogenese fra laktat i lever', () => {
    expect(graph.pathways.get('cori-cycle')?.topology).toBe('cycle')
    expect(steps).toEqual([
      ...stepList('anaerobic-glycolysis'),
      ...stepList('gluconeogenesis-from-lactate'),
    ])
    expect(steps).toHaveLength(24)
  })

  test('fasene sier hvilket organ trinnet skjer i', () => {
    const phases = pathwaySteps(graph, 'cori-cycle').map((s) => s.step.phase ?? '')
    expect(phases.slice(0, 11).every((p) => p.startsWith('I muskel'))).toBe(true)
    expect(phases.slice(11).every((p) => p.startsWith('I lever'))).toBe(true)
  })

  test('muskelen får 2 ATP, leveren bruker 6 energirike fosfatbindinger', () => {
    const muscle = pathwayLedger(graph, 'anaerobic-glycolysis')
    const liver = pathwayLedger(graph, 'gluconeogenesis-from-lactate')
    expect(amount(muscle, 'atp')).toBe(2)
    expect(-(amount(liver, 'atp') + amount(liver, 'gtp'))).toBe(6)
    expect(net).toEqual(addLedgers(muscle, liver))
  })

  test('én runde koster netto 4 energirike fosfatbindinger, og karbonet går i ring', () => {
    expect(net).toEqual({ atp: -2, adp: 2, gtp: -2, gdp: 2, water: -2, pi: 4 })
    expect(mainLeftovers(net)).toEqual([])
    expect(amount(net, 'nadh')).toBe(0)
  })
})
