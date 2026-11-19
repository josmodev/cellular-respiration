// Fasittester for oksidativ fosforylering: elektrontransportkjeden, ATP-syntese,
// skytlene for cytosolisk NADH og frikopling.
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, etter forelesningen
// «Elektrontransportkjeden / Oksydativ fosforylering» (moduluke 14). Sidetallene i
// kommentarene er sidene i forelesnings-PDF-en. Regnskapene regnes alltid ut fra
// støkiometrien, aldri fra `net` i veien.
//
// Forelesningen oppgir IKKE hvor mange H⁺ som trengs per ATP, og heller ikke summen av
// H⁺ per NADH. Der en sum testes her, er den regnet ut fra forelesningens tre ligninger
// (s. 17, 20 og 21), og kommentaren sier det.
import { describe, expect, test } from 'vitest'
import {
  type CompartmentAmount,
  type Ledger,
  pathwayCrossings,
  pathwayLedger,
  reactionLedger,
  stepsLedger,
} from '../src/derive/energy'
import {
  pathwaySteps,
  pathwaysOfReaction,
  reactionById,
  reactionsOfEnzyme,
  regulatedBy,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { shortName } from '../src/model/names'
import { formatProblem } from '../src/model/problem'
import type { Enzyme, Pathway, Reaction, Step } from '../src/model/schema'
import { buildSheet } from '../src/sheet/rows'

const { graph, data, problems } = loadGraph()

/** Filene dette området eier. */
const OWN_FILES = [
  'content/enzymes/oxphos.yaml',
  'content/metabolites/oxphos.yaml',
  'content/pathways/oxphos.yaml',
  'content/reactions/oxphos.yaml',
]

const PATHWAYS = [
  'oxphos',
  'oxphos-succinate',
  'atp-synthesis',
  'glycerol-3-phosphate-shuttle',
  'malate-aspartate-shuttle',
  'uncoupling',
]

const REACTIONS = [
  'complex-i',
  'complex-ii',
  'complex-iii',
  'complex-iv',
  'atp-synthase',
  'adp-atp-translocase',
  'phosphate-translocase',
  'glycerol-3-phosphate-dehydrogenase-cytosolic',
  'glycerol-3-phosphate-dehydrogenase-mitochondrial',
  'malate-dehydrogenase-cytosolic',
  'malate-alpha-ketoglutarate-antiporter',
  'malate-dehydrogenase',
  'aspartate-aminotransferase-mitochondrial',
  'glutamate-aspartate-antiporter',
  'aspartate-aminotransferase-cytosolic',
  'ucp1',
  'dnp-uncoupling',
]

/**
 * Reaksjonen skyttelen deler med sitronsyresyklusen. Den står i content/reactions/tca.yaml
 * (trinn 8 i syklusen), med forelesningen om sitronsyresyklusen som første kilde og ΔG°′
 * derfra.
 */
const SHARED_WITH_TCA = 'malate-dehydrogenase'

/** Foreleserens tall (s. 27, 32 og 33). Står bare i tekst i innholdet, ikke i `times`. */
const ATP_PER_NADH = 2.5
const ATP_PER_QH2_ENTRY = 1.5

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
  return found
}

function pathway(id: string): Pathway {
  const found = graph.pathways.get(id)
  if (!found) throw new Error(`veien «${id}» finnes ikke i content/`)
  return found
}

function enzymeOf(reactionId: string): Enzyme {
  const enzymeId = reaction(reactionId).enzyme
  const found = enzymeId ? graph.enzymes.get(enzymeId) : undefined
  if (!found) throw new Error(`reaksjonen «${reactionId}» har ikke noe enzym`)
  return found
}

function stepIds(pathwayId: string): string[] {
  return pathwaySteps(graph, pathwayId).map((s) => s.reaction.id)
}

/** Netto av ett stoff per kompartment i én reaksjon (forover). */
function perCompartment(reactionId: string, metaboliteId: string): Record<string, number> {
  const r = reaction(reactionId)
  const out: Record<string, number> = {}
  for (const p of r.participants) {
    if (p.m !== metaboliteId) continue
    const where = p.at ?? r.compartment
    out[where] = (out[where] ?? 0) + (p.side === 'out' ? p.n : -p.n)
  }
  return out
}

/** Det som netto er flyttet av ett stoff i en vei, som kompartment → antall. */
function crossing(pathwayId: string, metaboliteId: string): Record<string, number> {
  const rows: CompartmentAmount[] = pathwayCrossings(graph, pathwayId)
  return Object.fromEntries(
    rows.filter((row) => row.id === metaboliteId).map((row) => [row.compartment, row.amount]),
  )
}

function forward(...ids: string[]): Step[] {
  return ids.map((id) => ({ reaction: id, dir: 'forward', times: 1 }))
}

function cofactorNames(reactionId: string): string[] {
  return enzymeOf(reactionId).cofactors.map((c) => c.name.abbr ?? c.name.en)
}

/* ---------- gyldig innhold ---------- */

describe('oksidativ fosforylering: innholdet er gyldig', () => {
  test('valideringen gir ingen problemer i områdets filer', () => {
    const ownEntities = new Set(
      data.origins.filter((o) => OWN_FILES.includes(o.file)).map((o) => `${o.kind}:${o.id}`),
    )
    const own = problems.filter(
      (p) =>
        (p.file !== undefined && OWN_FILES.includes(p.file)) ||
        (p.entity !== undefined && ownEntities.has(p.entity)),
    )
    expect(own.map(formatProblem)).toEqual([])
  })

  test('alle veiene og reaksjonene finnes, og veiene er tegnet på kartet', () => {
    for (const id of PATHWAYS) {
      expect(pathway(id).status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
    for (const id of REACTIONS) expect(reaction(id).id).toBe(id)
    // Den planlagte veien «oxphos» er tatt over: den står bare i områdets egen fil.
    expect(graph.origins.get('pathway:oxphos')?.file).toBe('content/pathways/oxphos.yaml')
    expect(pathway('oxphos').name.nb).toBe('oksidativ fosforylering')
  })

  test('hver reaksjon brukes i minst én vei', () => {
    for (const id of REACTIONS) {
      expect(pathwaysOfReaction(graph, id).length, id).toBeGreaterThan(0)
    }
  })

  test('alt er utkast, og alt viser til en forelesningsside', () => {
    const own = [
      ...REACTIONS.map((id) => ({ id, review: reaction(id).review })),
      ...PATHWAYS.map((id) => ({ id, review: pathway(id).review })),
      ...[...graph.enzymes.values()]
        .filter((e) => graph.origins.get(`enzyme:${e.id}`)?.file === 'content/enzymes/oxphos.yaml')
        .map((e) => ({ id: e.id, review: e.review })),
      ...[...graph.metabolites.values()]
        .filter(
          (m) =>
            graph.origins.get(`metabolite:${m.id}`)?.file === 'content/metabolites/oxphos.yaml',
        )
        .map((m) => ({ id: m.id, review: m.review })),
    ]
    expect(own.length).toBeGreaterThan(REACTIONS.length + PATHWAYS.length)
    for (const { id, review } of own) {
      expect(review.status, id).toBe('draft')
      expect(review.sources.length, id).toBeGreaterThan(0)
      if (id === SHARED_WITH_TCA) {
        expect(review.sources.map((ref) => ref.source)).toContain(
          'lecture-electron-transport-chain',
        )
      } else {
        expect(review.sources[0].source, id).toBe('lecture-electron-transport-chain')
      }
      for (const ref of review.sources) {
        expect(graph.sources.get(ref.source)?.kind, id).toBe('lecture')
        expect(ref.loc, id).toMatch(/^s\. \d/)
      }
    }
  })

  test('hvert enzym følger navneregelen reaksjons-id + -enzyme', () => {
    for (const id of REACTIONS) {
      const r = reaction(id)
      // Kompleks II er suksinatdehydrogenase: ett enzym for begge reaksjonene.
      const expected = id === 'complex-ii' ? 'succinate-dehydrogenase-enzyme' : `${id}-enzyme`
      if (r.enzyme !== null) expect(r.enzyme, id).toBe(expected)
    }
  })

  test('kompleks II og trinn 6 i sitronsyresyklusen deler ett enzym', () => {
    expect(reaction('complex-ii').enzyme).toBe('succinate-dehydrogenase-enzyme')
    expect(reaction('succinate-dehydrogenase').enzyme).toBe('succinate-dehydrogenase-enzyme')
    expect(graph.enzymes.has('complex-ii-enzyme')).toBe(false)
    const enzyme = enzymeOf('complex-ii')
    expect(enzyme.kind).toBe('respiratory-complex')
    expect(enzyme.name.nb).toBe('suksinatdehydrogenase')
    expect(shortName(enzyme.name)).toBe('kompleks II')
    expect(enzyme.name.aliases).toEqual(
      expect.arrayContaining(['SDH', 'complex II', 'suksinat-Q-reduktase']),
    )
    expect(
      reactionsOfEnzyme(graph, enzyme.id)
        .map((r) => r.id)
        .sort(),
    ).toEqual(['complex-ii', 'succinate-dehydrogenase'])
  })

  test('banearket kan bygges for hver vei', () => {
    for (const id of PATHWAYS) {
      const sheet = buildSheet(graph, id)
      expect(sheet, id).not.toBeNull()
      expect(sheet!.rows.length, id).toBe(pathway(id).steps.length)
    }
  })
})

/* ---------- elektrontransportkjeden fra NADH ---------- */

describe('elektrontransportkjeden fra NADH', () => {
  test('rekkefølgen er kompleks I, III og IV (s. 12)', () => {
    expect(stepIds('oxphos')).toEqual(['complex-i', 'complex-iii', 'complex-iv'])
    expect(pathway('oxphos').steps.every((s) => s.dir === 'forward' && s.times === 1)).toBe(true)
    expect(pathway('oxphos').topology ?? 'linear').toBe('linear')
  })

  test('bærerne mellom kompleksene: koenzym Q og så cytokrom c (s. 12–14)', () => {
    const steps = pathwaySteps(graph, 'oxphos')
    expect(steps[0].substrates.map((p) => p.m)).toEqual(['nadh'])
    expect(steps[0].products.map((p) => p.m)).toEqual(['ubiquinol'])
    expect(steps[1].substrates.map((p) => p.m)).toEqual(['ubiquinol'])
    expect(steps[1].products.map((p) => p.m)).toEqual(['cytochrome-c-reduced'])
    expect(steps[2].substrates.map((p) => p.m).sort()).toEqual(['cytochrome-c-reduced', 'oxygen'])
    expect(steps[2].products.map((p) => p.m)).toEqual(['water'])
    expect(graph.metabolites.get('coenzyme-q')?.kind).toBe('electron-carrier')
    expect(graph.metabolites.get('cytochrome-c-oxidized')?.kind).toBe('electron-carrier')
  })

  test('netto: NADH + H⁺ + ½ O₂ → NAD⁺ + H₂O (s. 6 og 26)', () => {
    expect(pathwayLedger(graph, 'oxphos')).toEqual({
      nadh: -1,
      proton: -1,
      oxygen: -0.5,
      nad: 1,
      water: 1,
    })
  })

  test('kompleks I: NADH + Q + 5 H⁺ (matriks) → NAD⁺ + QH₂ + 4 H⁺ (utsiden) (s. 17)', () => {
    expect(reactionLedger(reaction('complex-i'))).toEqual({
      nadh: -1,
      'coenzyme-q': -1,
      proton: -1,
      nad: 1,
      ubiquinol: 1,
    })
    expect(perCompartment('complex-i', 'proton')).toEqual({ matrix: -5, ims: 4 })
  })

  test('kompleks III: QH₂ + 2 Cyt c (ox) + 2 H⁺ (matriks) → Q + 2 Cyt c (red) + 4 H⁺ (utsiden) (s. 20)', () => {
    expect(reactionLedger(reaction('complex-iii'))).toEqual({
      ubiquinol: -1,
      'cytochrome-c-oxidized': -2,
      'coenzyme-q': 1,
      'cytochrome-c-reduced': 2,
      proton: 2,
    })
    expect(perCompartment('complex-iii', 'proton')).toEqual({ matrix: -2, ims: 4 })
  })

  test('kompleks IV: 2 Cyt c (red) + 4 H⁺ (matriks) + ½ O₂ → 2 Cyt c (ox) + 2 H⁺ (utsiden) + H₂O (s. 21)', () => {
    expect(reactionLedger(reaction('complex-iv'))).toEqual({
      'cytochrome-c-reduced': -2,
      oxygen: -0.5,
      proton: -2,
      'cytochrome-c-oxidized': 2,
      water: 1,
    })
    expect(perCompartment('complex-iv', 'proton')).toEqual({ matrix: -4, ims: 2 })
  })

  test('kompleks I, III og IV flytter protoner, kompleks II gjør det ikke (s. 17–21)', () => {
    const pumping = ['complex-i', 'complex-ii', 'complex-iii', 'complex-iv'].filter((id) =>
      reaction(id).flags.includes('proton-pumping'),
    )
    expect(pumping).toEqual(['complex-i', 'complex-iii', 'complex-iv'])
    expect(perCompartment('complex-ii', 'proton')).toEqual({})
  })

  test('de fire kompleksene sitter i den indre membranen og er respirasjonskomplekser', () => {
    for (const id of ['complex-i', 'complex-ii', 'complex-iii', 'complex-iv']) {
      expect(reaction(id).compartment, id).toBe('imm')
      expect(enzymeOf(id).kind, id).toBe('respiratory-complex')
      // I en membran må hver deltaker si hvor den er.
      expect(
        reaction(id).participants.every((p) => p.at !== undefined),
        id,
      ).toBe(true)
    }
    expect(enzymeOf('atp-synthase').kind).toBe('enzyme')
  })

  test('prostetiske grupper slik forelesningen fører dem opp (s. 17, 18, 20 og 21)', () => {
    expect(cofactorNames('complex-i')).toEqual(['FMN', 'Fe-S'])
    expect(cofactorNames('complex-ii')).toEqual(['FAD', 'Fe-S'])
    expect(cofactorNames('complex-iii')).toEqual(['hemes b and c', 'Fe-S'])
    expect(cofactorNames('complex-iv')).toEqual(['hemes a', 'Cu'])
    for (const id of ['complex-i', 'complex-ii', 'complex-iii', 'complex-iv']) {
      expect(
        enzymeOf(id).cofactors.every((c) => c.role === 'prosthetic-group'),
        id,
      ).toBe(true)
    }
  })

  test('cytokrom c ligger i intermembranrommet, koenzym Q i membranen', () => {
    const where = (reactionId: string, m: string) =>
      reaction(reactionId)
        .participants.filter((p) => p.m === m)
        .map((p) => p.at)
    expect(where('complex-iii', 'cytochrome-c-reduced')).toEqual(['ims'])
    expect(where('complex-iv', 'cytochrome-c-reduced')).toEqual(['ims'])
    expect(where('complex-i', 'ubiquinol')).toEqual(['imm'])
    expect(where('complex-i', 'nadh')).toEqual(['matrix'])
    expect(where('complex-iv', 'oxygen')).toEqual(['matrix'])
  })

  test('bærerne går i null: Q og cytokrom c brukes om igjen', () => {
    const ledger = pathwayLedger(graph, 'oxphos')
    for (const id of ['coenzyme-q', 'ubiquinol', 'cytochrome-c-oxidized', 'cytochrome-c-reduced']) {
      expect(ledger[id] ?? 0, id).toBe(0)
    }
  })

  test('protoner flyttet per NADH er summen av de tre ligningene (ikke oppgitt samlet i forelesningen)', () => {
    // Utsiden: 4 (I) + 4 (III) + 2 (IV). Matriks: 5 + 2 + 4.
    expect(crossing('oxphos', 'proton')).toEqual({ matrix: -(5 + 2 + 4), ims: 4 + 4 + 2 })
  })

  test('ingen ATP i selve kjeden: ATP dannes av ATP-syntasen', () => {
    const ledger = pathwayLedger(graph, 'oxphos')
    expect(ledger.atp ?? 0).toBe(0)
    expect(ledger.adp ?? 0).toBe(0)
  })
})

/* ---------- elektrontransportkjeden fra suksinat ---------- */

describe('elektrontransportkjeden fra suksinat (FADH₂): hvorfor mindre ATP', () => {
  test('går inn ved kompleks II og hopper over kompleks I (s. 12 og 18)', () => {
    expect(stepIds('oxphos-succinate')).toEqual(['complex-ii', 'complex-iii', 'complex-iv'])
    expect(stepIds('oxphos-succinate')).not.toContain('complex-i')
  })

  test('kompleks II: suksinat + Q → fumarat + QH₂, uten protoner og uten fritt FADH₂', () => {
    expect(reactionLedger(reaction('complex-ii'))).toEqual({
      succinate: -1,
      'coenzyme-q': -1,
      fumarate: 1,
      ubiquinol: 1,
    })
    const members = reaction('complex-ii').participants.map((p) => p.m)
    expect(members).not.toContain('fadh2')
    expect(members).not.toContain('proton')
    // FAD er prostetisk gruppe i enzymet (s. 10 og 18).
    expect(cofactorNames('complex-ii')).toContain('FAD')
    expect(graph.metabolites.get('fadh2')?.enzymeBound).toBe(true)
  })

  test('netto: suksinat + ½ O₂ → fumarat + H₂O', () => {
    expect(pathwayLedger(graph, 'oxphos-succinate')).toEqual({
      succinate: -1,
      fumarate: 1,
      oxygen: -0.5,
      water: 1,
    })
  })

  test('færre protoner flyttes enn fra NADH, og forskjellen er kompleks I', () => {
    const fromNadh = crossing('oxphos', 'proton').ims
    const fromSuccinate = crossing('oxphos-succinate', 'proton').ims
    // Bare kompleks III (4) og IV (2). Summen står ikke i forelesningen.
    expect(fromSuccinate).toBe(4 + 2)
    expect(fromNadh - fromSuccinate).toBe(4)
    expect(fromSuccinate).toBeLessThan(fromNadh)
    // Foreleserens tall følger samme rekkefølge (s. 18 og 27).
    expect(ATP_PER_QH2_ENTRY).toBeLessThan(ATP_PER_NADH)
  })

  test('de to veiene deler kompleks III og IV', () => {
    for (const id of ['complex-iii', 'complex-iv']) {
      const users = pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
      expect(users, id).toEqual(expect.arrayContaining(['oxphos', 'oxphos-succinate']))
    }
  })
})

/* ---------- ATP-syntese ---------- */

describe('ATP-syntese og translokasene', () => {
  test('ATP-syntase: ADP + Pᵢ → ATP + H₂O i matriks (s. 26)', () => {
    expect(reactionLedger(reaction('atp-synthase'))).toEqual({ adp: -1, pi: -1, atp: 1, water: 1 })
    expect(reaction('atp-synthase').compartment).toBe('imm')
    expect(reaction('atp-synthase').participants.map((p) => p.at)).toEqual([
      'matrix',
      'matrix',
      'matrix',
      'matrix',
    ])
  })

  test('ingen H⁺ per ATP: forelesningen oppgir ikke tallet, så protonene står ikke i ligningen', () => {
    expect(reaction('atp-synthase').participants.map((p) => p.m)).not.toContain('proton')
    // P/O-forholdet er ikke bakt inn i `times` noe sted.
    for (const id of PATHWAYS) {
      for (const step of pathway(id).steps) expect(step.times, `${id}: ${step.reaction}`).toBe(1)
    }
  })

  test('ATP-syntasen har en F₁-del og en F₀-del (s. 24)', () => {
    expect(
      enzymeOf('atp-synthase')
        .subunits.map((s) => s.id)
        .sort(),
    ).toEqual(['f0', 'f1'])
  })

  test('ADP/ATP-translokasen bytter ATP ut mot ADP inn (antiport, s. 30)', () => {
    expect(reactionLedger(reaction('adp-atp-translocase'))).toEqual({})
    expect(perCompartment('adp-atp-translocase', 'atp')).toEqual({ matrix: -1, ims: 1 })
    expect(perCompartment('adp-atp-translocase', 'adp')).toEqual({ ims: -1, matrix: 1 })
    expect(reaction('adp-atp-translocase').flags).toContain('transport')
    expect(enzymeOf('adp-atp-translocase').kind).toBe('transporter')
  })

  test('fosfattranslokasen frakter fosfat og H⁺ samme vei inn (symport, s. 30)', () => {
    expect(reactionLedger(reaction('phosphate-translocase'))).toEqual({})
    expect(perCompartment('phosphate-translocase', 'pi')).toEqual({ ims: -1, matrix: 1 })
    expect(perCompartment('phosphate-translocase', 'proton')).toEqual({ ims: -1, matrix: 1 })
    expect(reaction('phosphate-translocase').flags).toContain('transport')
    expect(enzymeOf('phosphate-translocase').kind).toBe('transporter')
  })

  test('veien: fosfat inn, ATP dannes, ATP ut', () => {
    expect(stepIds('atp-synthesis')).toEqual([
      'phosphate-translocase',
      'atp-synthase',
      'adp-atp-translocase',
    ])
    expect(pathwayLedger(graph, 'atp-synthesis')).toEqual({ adp: -1, pi: -1, atp: 1, water: 1 })
  })

  test('det eneste H⁺ som flyttes i veien, er det som følger fosfat inn', () => {
    expect(crossing('atp-synthesis', 'proton')).toEqual({ ims: -1, matrix: 1 })
  })

  test('respirasjonskontroll: ADP driver ATP-syntasen og de tre protonpumpene (s. 29)', () => {
    const hits = regulatedBy(graph, 'adp')
      .filter((hit) => hit.regulation.mechanism === 'respiratory-control')
      .map((hit) => [hit.reaction.id, hit.regulation.effect])
      .sort()
    expect(hits).toEqual([
      ['atp-synthase', 'activates'],
      ['complex-i', 'activates'],
      ['complex-iii', 'activates'],
      ['complex-iv', 'activates'],
    ])
  })
})

/* ---------- glyserol-3-fosfat-skyttelen ---------- */

describe('glyserol-3-fosfat-skyttelen', () => {
  const ledger: Ledger = pathwayLedger(graph, 'glycerol-3-phosphate-shuttle')

  test('to trinn i ring: cytosolisk og mitokondriell dehydrogenase (s. 32)', () => {
    expect(pathway('glycerol-3-phosphate-shuttle').topology).toBe('cycle')
    expect(stepIds('glycerol-3-phosphate-shuttle')).toEqual([
      'glycerol-3-phosphate-dehydrogenase-cytosolic',
      'glycerol-3-phosphate-dehydrogenase-mitochondrial',
    ])
  })

  test('cytosolisk trinn: DHAP + NADH + H⁺ → glyserol-3-fosfat + NAD⁺', () => {
    const r = reaction('glycerol-3-phosphate-dehydrogenase-cytosolic')
    expect(reactionLedger(r)).toEqual({
      'dihydroxyacetone-phosphate': -1,
      nadh: -1,
      proton: -1,
      'glycerol-3-phosphate': 1,
      nad: 1,
    })
    expect(r.compartment).toBe('cytosol')
    // Glukoneogenesen bruker den baklengs for glyserol.
    expect(r.reversible).toBe(true)
  })

  test('mitokondrielt trinn: FAD-enzym som leverer til koenzym Q, ikke til NAD⁺', () => {
    const r = reaction('glycerol-3-phosphate-dehydrogenase-mitochondrial')
    expect(reactionLedger(r)).toEqual({
      'glycerol-3-phosphate': -1,
      'coenzyme-q': -1,
      'dihydroxyacetone-phosphate': 1,
      ubiquinol: 1,
    })
    expect(r.compartment).toBe('imm')
    expect(r.reversible).toBe(false)
    expect(cofactorNames('glycerol-3-phosphate-dehydrogenase-mitochondrial')).toEqual(['FAD'])
    expect(r.participants.map((p) => p.m)).not.toContain('nadh')
  })

  test('utfall: cytosolisk NADH blir til QH₂, og karbonskjelettet går i null', () => {
    expect(ledger).toEqual({ nadh: -1, proton: -1, nad: 1, 'coenzyme-q': -1, ubiquinol: 1 })
    expect(ledger['glycerol-3-phosphate'] ?? 0).toBe(0)
    expect(ledger['dihydroxyacetone-phosphate'] ?? 0).toBe(0)
  })

  test('NADH kommer aldri inn i matriks', () => {
    expect(crossing('glycerol-3-phosphate-shuttle', 'nadh')).toEqual({})
    const inMatrix = pathwaySteps(graph, 'glycerol-3-phosphate-shuttle').flatMap((s) =>
      s.reaction.participants.filter((p) => (p.at ?? s.reaction.compartment) === 'matrix'),
    )
    expect(inMatrix).toEqual([])
  })

  test('elektronene kommer inn ved koenzym Q og hopper over kompleks I: 1,5 ATP (s. 32)', () => {
    // Skyttelen pluss resten av kjeden fra QH₂.
    const route = [
      ...pathway('glycerol-3-phosphate-shuttle').steps,
      ...forward('complex-iii', 'complex-iv'),
    ]
    expect(stepsLedger(graph, route)).toEqual({
      nadh: -1,
      proton: -1,
      oxygen: -0.5,
      nad: 1,
      water: 1,
    })
    expect(route.map((s) => s.reaction)).not.toContain('complex-i')
    // Samme inngang som suksinat, og dermed foreleserens tall for FADH₂.
    expect(ledger.ubiquinol).toBe(reactionLedger(reaction('complex-ii')).ubiquinol)
  })
})

/* ---------- malat-aspartat-skyttelen ---------- */

describe('malat-aspartat-skyttelen', () => {
  const STEPS = [
    'malate-dehydrogenase-cytosolic',
    'malate-alpha-ketoglutarate-antiporter',
    'malate-dehydrogenase',
    'aspartate-aminotransferase-mitochondrial',
    'glutamate-aspartate-antiporter',
    'aspartate-aminotransferase-cytosolic',
  ]

  test('seks trinn i ring, i samme rekkefølge som tallene i forelesningens figur (s. 33)', () => {
    expect(pathway('malate-aspartate-shuttle').topology).toBe('cycle')
    expect(stepIds('malate-aspartate-shuttle')).toEqual(STEPS)
    expect(
      pathwaySteps(graph, 'malate-aspartate-shuttle').map((s) => s.reaction.compartment),
    ).toEqual(['cytosol', 'imm', 'matrix', 'matrix', 'imm', 'cytosol'])
  })

  test('hele skyttelen er reversibel (s. 33)', () => {
    for (const id of STEPS) expect(reaction(id).reversible, id).toBe(true)
  })

  test('de to malatdehydrogenasene går hver sin vei', () => {
    expect(reactionLedger(reaction('malate-dehydrogenase-cytosolic'))).toEqual({
      oxaloacetate: -1,
      nadh: -1,
      proton: -1,
      malate: 1,
      nad: 1,
    })
    expect(reactionLedger(reaction('malate-dehydrogenase'))).toEqual({
      malate: -1,
      nad: -1,
      oxaloacetate: 1,
      nadh: 1,
      proton: 1,
    })
    expect(reaction('malate-dehydrogenase').compartment).toBe('matrix')
  })

  test('de to transaminasene bytter aminogruppe mellom aspartat og glutamat', () => {
    expect(reactionLedger(reaction('aspartate-aminotransferase-mitochondrial'))).toEqual({
      oxaloacetate: -1,
      glutamate: -1,
      aspartate: 1,
      'alpha-ketoglutarate': 1,
    })
    expect(reactionLedger(reaction('aspartate-aminotransferase-cytosolic'))).toEqual({
      aspartate: -1,
      'alpha-ketoglutarate': -1,
      oxaloacetate: 1,
      glutamate: 1,
    })
  })

  test('to antiportere i den indre membranen: malat inn mot α-ketoglutarat ut, aspartat ut mot glutamat inn', () => {
    expect(perCompartment('malate-alpha-ketoglutarate-antiporter', 'malate')).toEqual({
      cytosol: -1,
      matrix: 1,
    })
    expect(perCompartment('malate-alpha-ketoglutarate-antiporter', 'alpha-ketoglutarate')).toEqual({
      matrix: -1,
      cytosol: 1,
    })
    expect(perCompartment('glutamate-aspartate-antiporter', 'aspartate')).toEqual({
      matrix: -1,
      cytosol: 1,
    })
    expect(perCompartment('glutamate-aspartate-antiporter', 'glutamate')).toEqual({
      cytosol: -1,
      matrix: 1,
    })
    for (const id of ['malate-alpha-ketoglutarate-antiporter', 'glutamate-aspartate-antiporter']) {
      expect(reaction(id).flags, id).toContain('transport')
      expect(enzymeOf(id).kind, id).toBe('transporter')
      expect(reactionLedger(reaction(id)), id).toEqual({})
    }
  })

  test('nettoligningen er tom: alle mellomprodukter går i null', () => {
    expect(pathwayLedger(graph, 'malate-aspartate-shuttle')).toEqual({})
  })

  test('utfall: ett NADH forsvinner i cytosol og ett oppstår i matriks', () => {
    expect(crossing('malate-aspartate-shuttle', 'nadh')).toEqual({ cytosol: -1, matrix: 1 })
    expect(crossing('malate-aspartate-shuttle', 'nad')).toEqual({ matrix: -1, cytosol: 1 })
    // Karbonskjelettene er tilbake der de startet, i begge kompartmenter.
    for (const id of ['malate', 'oxaloacetate', 'aspartate', 'glutamate', 'alpha-ketoglutarate']) {
      expect(crossing('malate-aspartate-shuttle', id), id).toEqual({})
    }
  })

  test('oksaloacetat krysser aldri membranen', () => {
    for (const id of ['malate-alpha-ketoglutarate-antiporter', 'glutamate-aspartate-antiporter']) {
      expect(
        reaction(id).participants.map((p) => p.m),
        id,
      ).not.toContain('oxaloacetate')
    }
    expect(graph.metabolites.get('oxaloacetate')?.cannotCross).toContain('imm')
  })

  test('elektronene går inn ved kompleks I som vanlig mitokondrielt NADH: 2,5 ATP (s. 33)', () => {
    const route = [...pathway('malate-aspartate-shuttle').steps, ...pathway('oxphos').steps]
    expect(route.map((s) => s.reaction)).toContain('complex-i')
    expect(stepsLedger(graph, route)).toEqual(pathwayLedger(graph, 'oxphos'))
  })
})

/* ---------- 2,5 mot 1,5 ---------- */

describe('reoksidasjon av cytosolisk NADH og foreleserens regnskap', () => {
  const glycolysis = pathwayLedger(graph, 'glycolysis')

  test('uten oksygen: laktatdehydrogenase bruker opp NADH, og bare 2 ATP står igjen', () => {
    const anaerobic = pathwayLedger(graph, 'anaerobic-glycolysis')
    expect(anaerobic.nadh ?? 0).toBe(0)
    expect(anaerobic.atp).toBe(2)
  })

  test('med oksygen gir glykolysen 5 eller 7 ATP, etter hvilken skyttel som brukes (glykolyse s. 7)', () => {
    expect(glycolysis.atp).toBe(2)
    expect(glycolysis.nadh).toBe(2)
    // Glyserol-3-fosfat-skyttelen leverer QH₂ (1,5), malat-aspartat-skyttelen NADH i matriks (2,5).
    expect(glycolysis.atp + glycolysis.nadh * ATP_PER_QH2_ENTRY).toBe(5)
    expect(glycolysis.atp + glycolysis.nadh * ATP_PER_NADH).toBe(7)
  })

  test('hver skyttel tar ett NADH per runde, så to runder dekker glykolysens to NADH', () => {
    expect(pathwayLedger(graph, 'glycerol-3-phosphate-shuttle').nadh).toBe(-1)
    expect(crossing('malate-aspartate-shuttle', 'nadh').cytosol).toBe(-1)
  })

  test('foreleserens regnskap for glukose: ca. 30 ATP med glyserol-3-fosfat-skyttelen (s. 27)', () => {
    // Det som kan regnes ut fra innholdet i dag: glykolysens ATP og NADH.
    const substrateLevelGlycolysis = glycolysis.atp
    const fromGlycolyticNadh = glycolysis.nadh * ATP_PER_QH2_ENTRY
    // Skrevet av fra forelesningens tabell (s. 27), til PDH og sitronsyresyklusen er lagt
    // inn: 2 GTP, 2 NADH fra pyruvat, 2 FADH₂ og 6 NADH fra sitronsyresyklusen.
    const gtp = 2
    const fromPyruvateNadh = 2 * ATP_PER_NADH
    const fromFadh2 = 2 * ATP_PER_QH2_ENTRY
    const fromCycleNadh = 6 * ATP_PER_NADH
    expect([fromGlycolyticNadh, fromPyruvateNadh, fromFadh2, fromCycleNadh]).toEqual([3, 5, 3, 15])
    expect(
      substrateLevelGlycolysis +
        gtp +
        fromGlycolyticNadh +
        fromPyruvateNadh +
        fromFadh2 +
        fromCycleNadh,
    ).toBe(30)
  })
})

/* ---------- frikopling ---------- */

describe('frikopling', () => {
  test('UCP-1 og 2,4-dinitrofenol slipper H⁺ tilbake til matriks utenom ATP-syntasen (s. 34 og 35)', () => {
    for (const id of ['ucp1', 'dnp-uncoupling']) {
      const r = reaction(id)
      expect(r.flags, id).toContain('uncoupling')
      expect(perCompartment(id, 'proton'), id).toEqual({ ims: -1, matrix: 1 })
      expect(reactionLedger(r), id).toEqual({})
      const members = r.participants.map((p) => p.m)
      expect(members, id).not.toContain('atp')
      expect(members, id).not.toContain('adp')
    }
    expect(reaction('atp-synthase').flags).not.toContain('uncoupling')
  })

  test('protonene går motsatt vei av pumpene', () => {
    const pumped = perCompartment('complex-i', 'proton')
    const leaked = perCompartment('ucp1', 'proton')
    expect(Math.sign(pumped.ims)).toBe(1)
    expect(Math.sign(leaked.ims)).toBe(-1)
  })

  test('UCP-1 er et frikoplingsprotein som aktiveres av fettsyrer (s. 34)', () => {
    expect(enzymeOf('ucp1').kind).toBe('uncoupling-protein')
    expect(reaction('ucp1').regulation.map((r) => [r.by, r.effect])).toEqual([
      ['fatty-acid', 'activates'],
    ])
  })

  test('2,4-dinitrofenol er ikke et enzym: reaksjonen er spontan, og stoffet brukes ikke opp', () => {
    const r = reaction('dnp-uncoupling')
    expect(r.enzyme).toBeNull()
    expect(r.participants.filter((p) => p.m === '2-4-dinitrophenol').map((p) => p.side)).toEqual([
      'in',
      'out',
    ])
    expect(graph.metabolites.get('2-4-dinitrophenol')?.name.abbr).toBe('DNP')
  })

  test('veien «frikopling» samler de to, uten krav om at de henger sammen', () => {
    expect(pathway('uncoupling').topology).toBe('branched')
    expect(stepIds('uncoupling')).toEqual(['ucp1', 'dnp-uncoupling'])
    expect(pathwayLedger(graph, 'uncoupling')).toEqual({})
  })

  test('eksamens ord «frikopler» finnes som synonym', () => {
    expect(pathway('uncoupling').name.aliases).toEqual(
      expect.arrayContaining(['frikopler', 'frikobler']),
    )
    expect(enzymeOf('ucp1').name.abbr).toBe('UCP-1')
  })
})

/* ---------- det som bevisst ikke er lagt inn som regulering ---------- */

describe('hemmere og regulering', () => {
  test('hemmerne av elektrontransporten står bare i forklaringsteksten (s. 36)', () => {
    // Skjemaet har ingen mekanisme som passer for gifter, så de er ikke reguleringsinnføringer.
    const regulators = new Set(REACTIONS.flatMap((id) => reaction(id).regulation.map((r) => r.by)))
    expect([...regulators].sort()).toEqual(['adp', 'fatty-acid'])
    expect(reaction('complex-i').explanation).toMatch(/[Rr]otenon/)
    expect(reaction('complex-i').explanation).toMatch(/amytal/)
    expect(reaction('complex-iii').explanation).toMatch(/[Aa]ntimycin A/)
    expect(reaction('complex-iv').explanation).toMatch(/CN⁻/)
    expect(reaction('complex-iv').explanation).toMatch(/N₃⁻/)
    expect(reaction('complex-iv').explanation).toMatch(/CO/)
  })

  test('kompleks I, III og IV er ikke reversible, kompleks II er det, og ingen ΔG°′ er lagt inn', () => {
    for (const id of ['complex-i', 'complex-iii', 'complex-iv']) {
      expect(reaction(id).reversible, id).toBe(false)
    }
    // Suksinat/fumarat og Q/QH₂ har nesten samme reduksjonspotensial (forelesningen
    // s. 7), og sitronsyresyklus-forelesningen (s. 26) gir ΔG ≈ 0 for
    // suksinatdehydrogenase.
    expect(reaction('complex-ii').reversible).toBe(true)
    // Malatdehydrogenase deles med sitronsyresyklusen og har ΔG°′ fra den forelesningen.
    expect(reaction(SHARED_WITH_TCA).deltaG0).toBe(29.7)
    for (const id of REACTIONS.filter((r) => r !== SHARED_WITH_TCA)) {
      expect(reaction(id).deltaG0, id).toBeUndefined()
    }
  })
})
