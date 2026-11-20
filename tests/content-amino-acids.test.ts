// Fasittester for aminosyre- og nitrogenmetabolismen (content/*/amino-acids.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, etter forelesningen
// «Aminosyremetabolismen» (moduluke 15), slik at en feil i en reaksjon, et trinn i feil
// kompartment eller en reaksjon som er snudd blir fanget. Selve regnskapet regnes alltid
// ut fra støkiometrien, aldri fra `net` i veien.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayCrossings,
  pathwayLedger,
  reactionLedger,
} from '../src/derive/energy'
import {
  originOf,
  pathwaySteps,
  pathwaysOfReaction,
  productsOf,
  reactionById,
  reactionsOfEnzyme,
  substratesOf,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction, Regulation } from '../src/model/schema'

const { graph, problems } = loadGraph()

/* ---------- fasit ---------- */

const LECTURE = 'lecture-amino-acid-metabolism'

/** Reaksjonene dette området eier. */
const OWN_REACTIONS = [
  'glutamate-dehydrogenase',
  'serine-dehydratase',
  'threonine-dehydratase',
  'glutamine-synthetase',
  'glutaminase',
  'carbamoyl-phosphate-synthetase-1',
  'ornithine-transcarbamoylase',
  'citrulline-export',
  'argininosuccinate-synthetase',
  'argininosuccinate-lyase',
  'arginase',
  'ornithine-import',
]

const OWN_ENZYMES = [
  'glutamate-dehydrogenase-enzyme',
  'serine-dehydratase-enzyme',
  'threonine-dehydratase-enzyme',
  'glutamine-synthetase-enzyme',
  'glutaminase-enzyme',
  'carbamoyl-phosphate-synthetase-1-enzyme',
  'ornithine-transcarbamoylase-enzyme',
  'ornithine-citrulline-transporter-enzyme',
  'argininosuccinate-synthetase-enzyme',
  'argininosuccinate-lyase-enzyme',
  'arginase-enzyme',
]

const OWN_PATHWAYS = [
  'amino-acid-metabolism',
  'direct-deamination',
  'glutamine-nitrogen-transport',
  'glucose-alanine-cycle',
  'urea-cycle',
  'aspartate-argininosuccinate-shunt',
  'urea-synthesis-from-glutamate',
]

/** Metabolittene dette området har lagt til, med antall karbonatomer. */
const OWN_METABOLITES: Record<string, number | undefined> = {
  ammonium: 0,
  glutamine: 5,
  'carbamoyl-phosphate': 1,
  ornithine: 5,
  citrulline: 6,
  argininosuccinate: 10,
  arginine: 6,
  urea: 1,
  'n-acetylglutamate': undefined,
  serine: 3,
  threonine: 4,
  'alpha-ketobutyrate': 4,
}

const OWN_FILES = [
  'content/reactions/amino-acids.yaml',
  'content/enzymes/amino-acids.yaml',
  'content/pathways/amino-acids.yaml',
  'content/metabolites/amino-acids.yaml',
]

/** Transamineringene som fantes fra før, og som veiene her gjenbruker. */
const ALT = 'alanine-aminotransferase'
const AST = 'aspartate-aminotransferase-mitochondrial'

/** De sju trinnene i ureasyklusen, i rekkefølge, med kompartmentet enzymet sitter i. */
const UREA_CYCLE: [string, string][] = [
  ['carbamoyl-phosphate-synthetase-1', 'matrix'],
  ['ornithine-transcarbamoylase', 'matrix'],
  ['citrulline-export', 'imm'],
  ['argininosuccinate-synthetase', 'cytosol'],
  ['argininosuccinate-lyase', 'cytosol'],
  ['arginase', 'cytosol'],
  ['ornithine-import', 'imm'],
]

/**
 * Foreleserens totalligning for ureasyklusen (s. 21):
 * aspartat + NH₄⁺ + CO₂ + 3 ATP + H₂O → urea + fumarat + 2 ADP + AMP + 2 Pᵢ + PPᵢ
 */
const LECTURE_UREA_NET: Ledger = {
  aspartate: -1,
  ammonium: -1,
  'carbon-dioxide': -1,
  atp: -3,
  water: -1,
  urea: 1,
  fumarate: 1,
  adp: 2,
  amp: 1,
  pi: 2,
  ppi: 1,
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

/** Stoffer med kind `main` som står igjen i et regnskap. */
function mainLeftovers(ledger: Ledger): string[] {
  return Object.keys(ledger).filter((id) => graph.metabolites.get(id)?.kind === 'main')
}

/**
 * Energirike fosfatbindinger som er brukt: ATP → ADP er én, ATP → AMP er to. Regnes fra
 * det som dannes av ADP og AMP, slik at tallet ikke kan skrives inn for hånd.
 */
function phosphateBondsUsed(ledger: Ledger): number {
  return amount(ledger, 'adp') + amount(ledger, 'gdp') + 2 * amount(ledger, 'amp')
}

/** Hvor en deltaker befinner seg: `at` hvis oppgitt, ellers reaksjonens kompartment. */
function placeOf(r: Reaction, metaboliteId: string, side: 'in' | 'out'): string | undefined {
  const p = r.participants.find((x) => x.m === metaboliteId && x.side === side)
  return p ? (p.at ?? r.compartment) : undefined
}

/* ---------- validering ---------- */

describe('aminosyremetabolismen: innholdet er gyldig', () => {
  test('ingen valideringsproblemer for områdets innføringer', () => {
    const entities = new Set([
      ...OWN_REACTIONS.map((id) => `reaction:${id}`),
      ...OWN_ENZYMES.map((id) => `enzyme:${id}`),
      ...OWN_PATHWAYS.map((id) => `pathway:${id}`),
      ...Object.keys(OWN_METABOLITES).map((id) => `metabolite:${id}`),
      `source:${LECTURE}`,
    ])
    const own = problems.filter(
      (p) =>
        (p.entity !== undefined && entities.has(p.entity)) ||
        (p.file !== undefined && OWN_FILES.includes(p.file)),
    )
    expect(own.map(formatProblem)).toEqual([])
  })

  test('alle reaksjoner, enzymer, veier og metabolitter finnes', () => {
    for (const id of OWN_REACTIONS) expect(graph.reactions.has(id), id).toBe(true)
    for (const id of OWN_ENZYMES) expect(graph.enzymes.has(id), id).toBe(true)
    for (const id of OWN_PATHWAYS) expect(graph.pathways.has(id), id).toBe(true)
    for (const id of Object.keys(OWN_METABOLITES)) expect(graph.metabolites.has(id), id).toBe(true)
  })

  test('fem av veiene er tegnet på kartet, to går mellom organer og er bare skrevet', () => {
    // Glutamintransporten og glukose-alanin-syklusen går mellom vevene (glutaminsyntetase i
    // de fleste vev, glukose-alanin-syklusen mellom muskel og lever). Kartet tegner én
    // levercelle, så de står som stubber («fra glutamin», «fra muskel»).
    const drafted = ['glutamine-nitrogen-transport', 'glucose-alanine-cycle']
    for (const id of OWN_PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe(drafted.includes(id) ? 'drafted' : 'active')
    }
  })

  test('de to veiene som var planlagt, er flyttet til områdets egen fil', () => {
    for (const id of ['amino-acid-metabolism', 'urea-cycle']) {
      expect(originOf(graph, 'pathway', id)?.file, id).toBe('content/pathways/amino-acids.yaml')
    }
  })

  test('ingenting er satt til «sjekket»', () => {
    for (const id of OWN_REACTIONS) {
      expect(graph.reactions.get(id)?.review.status, id).toBe('draft')
      expect(graph.reactions.get(id)?.structureChange?.review.status ?? 'draft', id).toBe('draft')
    }
    for (const id of OWN_ENZYMES) expect(graph.enzymes.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_PATHWAYS) expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
    for (const id of Object.keys(OWN_METABOLITES)) {
      expect(graph.metabolites.get(id)?.review.status, id).toBe('draft')
    }
  })

  test('hver reaksjon har kjernesetning, «må kunne» og en side i forelesningen', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      expect(r.core.oneLiner.trim().length, `${id}: oneLiner`).toBeGreaterThan(0)
      expect(r.core.mustKnow.length, `${id}: mustKnow`).toBeGreaterThan(0)
      const lecture = r.review.sources.filter((s) => s.source === LECTURE)
      expect(lecture.length, `${id}: kilde`).toBe(1)
      expect(lecture[0].loc, `${id}: side`).toMatch(/^s\. \d/)
    }
    for (const id of [...OWN_ENZYMES]) {
      const sources = graph.enzymes.get(id)?.review.sources ?? []
      expect(
        sources.map((s) => s.source),
        id,
      ).toContain(LECTURE)
    }
    for (const id of OWN_PATHWAYS) {
      const sources = graph.pathways.get(id)?.review.sources ?? []
      expect(
        sources.map((s) => s.source),
        id,
      ).toContain(LECTURE)
    }
  })

  test('kilden er forelesningen i moduluke 15, og ukenummeret skrives som moduluke', () => {
    const source = graph.sources.get(LECTURE)
    expect(source?.kind).toBe('lecture')
    expect(source?.citation).toContain('Küntziger')
    expect(source?.citation).toContain('moduluke 15')
    expect(source?.short).toContain('moduluke 15')
  })

  test('tekstene skriver «moduluke», aldri bare «uke N»', () => {
    const texts: string[] = []
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      texts.push(r.core.oneLiner, ...r.core.mustKnow, r.explanation ?? '', r.review.note ?? '')
    }
    for (const id of OWN_PATHWAYS) {
      const p = graph.pathways.get(id)
      texts.push(p?.summary ?? '', p?.regulationSummary ?? '', p?.review.note ?? '')
      for (const step of p?.steps ?? []) texts.push(step.note ?? '')
    }
    for (const id of OWN_ENZYMES) {
      const e = graph.enzymes.get(id)
      texts.push(e?.note ?? '', e?.review.note ?? '')
    }
    for (const id of Object.keys(OWN_METABOLITES)) {
      const m = graph.metabolites.get(id)
      texts.push(m?.note ?? '', m?.review.note ?? '', ...(m?.junctions ?? []).map((j) => j.note))
    }
    for (const text of texts) expect(text).not.toMatch(/(^|[^a-zæøå])uke \d/i)
  })
})

/* ---------- metabolitter ---------- */

describe('metabolittene i nitrogenstoffskiftet', () => {
  test('karbontallene stemmer med molekylene', () => {
    for (const [id, carbons] of Object.entries(OWN_METABOLITES)) {
      expect(graph.metabolites.get(id)?.carbons, id).toBe(carbons)
    }
  })

  test('stoffene som fantes fra før, er gjenbrukt og har riktig karbontall', () => {
    const reused: Record<string, number> = {
      glutamate: 5,
      'alpha-ketoglutarate': 5,
      aspartate: 4,
      oxaloacetate: 4,
      fumarate: 4,
      malate: 4,
      alanine: 3,
      pyruvate: 3,
    }
    for (const [id, carbons] of Object.entries(reused)) {
      expect(graph.metabolites.get(id)?.carbons, id).toBe(carbons)
      expect(originOf(graph, 'metabolite', id)?.file, id).not.toBe(
        'content/metabolites/amino-acids.yaml',
      )
    }
  })

  test('N-acetylglutamat finnes bare som regulator', () => {
    expect(graph.metabolites.get('n-acetylglutamate')?.kind).toBe('regulator-only')
    for (const r of graph.reactions.values()) {
      expect(
        r.participants.map((p) => p.m),
        r.id,
      ).not.toContain('n-acetylglutamate')
    }
  })

  test('ammonium peker videre til ureasyklusen og til glutamin som transportform', () => {
    const junctions = (graph.metabolites.get('ammonium')?.junctions ?? []).map((j) => j.pathway)
    expect(junctions.sort()).toEqual(['glutamine-nitrogen-transport', 'urea-cycle'])
  })

  test('knutepunktene der karbonskjelettene kommer inn, peker til aminosyremetabolismen', () => {
    // Foreleserens figur (s. 25): 20 aminosyrer ender i omtrent sju stoffer.
    const entryPoints = [
      'pyruvate',
      'acetyl-coa',
      'acetoacetyl-coa',
      'oxaloacetate',
      'fumarate',
      'succinyl-coa',
      'alpha-ketoglutarate',
    ]
    expect(entryPoints).toHaveLength(7)
    for (const id of entryPoints) {
      const junctions = (graph.metabolites.get(id)?.junctions ?? []).map((j) => j.pathway)
      expect(junctions, id).toContain('amino-acid-metabolism')
    }
  })
})

/* ---------- transaminering ---------- */

describe('transaminering: ALT og AST', () => {
  test('ALT: alanin + α-ketoglutarat ⇌ pyruvat + glutamat, i cytosol, med PLP (B6)', () => {
    const r = reaction(ALT)
    expect(reactionLedger(r)).toEqual({
      alanine: -1,
      'alpha-ketoglutarate': -1,
      pyruvate: 1,
      glutamate: 1,
    })
    expect(r.reversible).toBe(true)
    expect(r.compartment).toBe('cytosol')
    const cofactors = graph.enzymes.get('alanine-aminotransferase-enzyme')?.cofactors ?? []
    expect(cofactors.map((c) => [c.name.abbr, c.vitamin])).toEqual([['PLP', 'B6']])
  })

  test('AST: oksaloacetat + glutamat ⇌ aspartat + α-ketoglutarat, mitokondriell', () => {
    const r = reaction(AST)
    expect(reactionLedger(r)).toEqual({
      oxaloacetate: -1,
      glutamate: -1,
      aspartate: 1,
      'alpha-ketoglutarate': 1,
    })
    expect(r.reversible).toBe(true)
    expect(r.compartment).toBe('matrix')
    expect(graph.enzymes.get(r.enzyme ?? '')?.name.abbr).toBe('AST')
  })

  test('transamineringene er gjenbrukt, ikke kopiert', () => {
    for (const id of [ALT, AST]) expect(OWN_REACTIONS, id).not.toContain(id)
    const altUsed = pathwaysOfReaction(graph, ALT).map((hit) => hit.pathway.id)
    expect(altUsed).toEqual(
      expect.arrayContaining([
        'gluconeogenesis-from-alanine',
        'amino-acid-metabolism',
        'glucose-alanine-cycle',
      ]),
    )
    const astUsed = pathwaysOfReaction(graph, AST).map((hit) => hit.pathway.id)
    expect(astUsed).toEqual(
      expect.arrayContaining([
        'malate-aspartate-shuttle',
        'amino-acid-metabolism',
        'aspartate-argininosuccinate-shunt',
        'urea-synthesis-from-glutamate',
      ]),
    )
    // Ingen ny reaksjon i dette området er en transaminering mellom de samme stoffene.
    for (const id of OWN_REACTIONS) {
      const ledger = reactionLedger(reaction(id))
      const isTransamination =
        amount(ledger, 'glutamate') !== 0 &&
        amount(ledger, 'alpha-ketoglutarate') !== 0 &&
        amount(ledger, 'ammonium') === 0
      expect(isTransamination, id).toBe(false)
    }
  })

  test('begge har α-ketoglutarat og glutamat som det faste paret', () => {
    for (const id of [ALT, AST]) {
      const ledger = reactionLedger(reaction(id))
      expect(amount(ledger, 'glutamate') + amount(ledger, 'alpha-ketoglutarate'), id).toBe(0)
      expect(Math.abs(amount(ledger, 'glutamate')), id).toBe(1)
      // Ingen energibærere: en transaminering bruker verken ATP eller NADH.
      for (const carrier of ['atp', 'adp', 'nad', 'nadh', 'ammonium']) {
        expect(amount(ledger, carrier), `${id}: ${carrier}`).toBe(0)
      }
    }
  })

  test('trinnene i aminosyremetabolismen forklarer ALT og AST med koenzymet PLP', () => {
    const steps = pathwaySteps(graph, 'amino-acid-metabolism')
    for (const id of [ALT, AST]) {
      const note = steps.find((s) => s.reaction.id === id)?.step.note ?? ''
      expect(note, id).toContain('PLP')
      expect(note, id).toContain('B6')
      expect(note, id).toContain('α-ketoglutarat')
    }
    const astNote = steps.find((s) => s.reaction.id === AST)?.step.note ?? ''
    expect(astNote).toContain('ureasyklusen')
    expect(astNote).toContain('malat-aspartat-skyttelen')
    const altNote = steps.find((s) => s.reaction.id === ALT)?.step.note ?? ''
    expect(altNote).toContain('glukose-alanin-syklusen')
  })
})

/* ---------- oksidativ deaminering ---------- */

describe('oksidativ deaminering: glutamatdehydrogenase', () => {
  const r = reaction('glutamate-dehydrogenase')

  test('glutamat + NAD⁺ + H₂O ⇌ α-ketoglutarat + NADH + H⁺ + NH₄⁺', () => {
    expect(reactionLedger(r)).toEqual({
      glutamate: -1,
      nad: -1,
      water: -1,
      'alpha-ketoglutarate': 1,
      ammonium: 1,
      nadh: 1,
      proton: 1,
    })
  })

  test('i mitokondriematriks, reversibel, med NAD⁺ som koenzym', () => {
    expect(r.compartment).toBe('matrix')
    expect(r.reversible).toBe(true)
    const cofactors = graph.enzymes.get('glutamate-dehydrogenase-enzyme')?.cofactors ?? []
    expect(cofactors.map((c) => c.name.nb)).toEqual(['NAD⁺'])
  })

  test('frigjør fritt ammonium, i motsetning til transamineringene', () => {
    expect(
      productsOf(r, 'forward', 'main')
        .map((p) => p.m)
        .sort(),
    ).toEqual(['alpha-ketoglutarate', 'ammonium'])
    expect(amount(reactionLedger(reaction(ALT)), 'ammonium')).toBe(0)
    expect(amount(reactionLedger(reaction(AST)), 'ammonium')).toBe(0)
  })

  test('aktiveres av lav energiladning: ADP og GDP aktiverer, ATP og GTP hemmer', () => {
    const effects = Object.fromEntries(r.regulation.map((reg) => [reg.by, reg.effect]))
    expect(effects).toEqual({
      adp: 'activates',
      gdp: 'activates',
      atp: 'inhibits',
      gtp: 'inhibits',
    })
  })

  test('er ikke hastighetsbegrensende og ikke et transporttrinn', () => {
    expect(r.flags).toEqual([])
  })
})

describe('aminosyremetabolismen: aminogruppen fjernes i to steg', () => {
  const net = pathwayLedger(graph, 'amino-acid-metabolism')

  test('transaminering (ALT og AST), deretter oksidativ deaminering', () => {
    expect(stepList('amino-acid-metabolism')).toEqual([
      [ALT, 'forward', 1],
      [AST, 'reverse', 1],
      ['glutamate-dehydrogenase', 'forward', 2],
    ])
    expect(graph.pathways.get('amino-acid-metabolism')?.topology).toBe('branched')
  })

  test('hver aminosyre gir sin α-ketosyre, ett ammonium og ett NADH', () => {
    expect(net).toEqual({
      alanine: -1,
      aspartate: -1,
      pyruvate: 1,
      oxaloacetate: 1,
      ammonium: 2,
      nad: -2,
      nadh: 2,
      proton: 2,
      water: -2,
    })
  })

  test('α-ketoglutarat og glutamat går i null: α-ketoglutarat dannes på nytt', () => {
    expect(amount(net, 'alpha-ketoglutarate')).toBe(0)
    expect(amount(net, 'glutamate')).toBe(0)
  })

  test('bruker ikke ATP', () => {
    expect(amount(net, 'atp')).toBe(0)
    expect(phosphateBondsUsed(net)).toBe(0)
  })
})

/* ---------- direkte deaminering ---------- */

describe('direkte deaminering av serin og treonin', () => {
  test('serin → pyruvat + NH₄⁺, uten glutamat og uten koenzymer i ligningen', () => {
    expect(reactionLedger(reaction('serine-dehydratase'))).toEqual({
      serine: -1,
      pyruvate: 1,
      ammonium: 1,
    })
  })

  test('treonin → α-ketobutyrat + NH₄⁺', () => {
    expect(reactionLedger(reaction('threonine-dehydratase'))).toEqual({
      threonine: -1,
      'alpha-ketobutyrate': 1,
      ammonium: 1,
    })
  })

  test('veien har de to reaksjonene som hver sin gren', () => {
    expect(graph.pathways.get('direct-deamination')?.topology).toBe('branched')
    expect(stepList('direct-deamination')).toEqual([
      ['serine-dehydratase', 'forward', 1],
      ['threonine-dehydratase', 'forward', 1],
    ])
    expect(pathwayLedger(graph, 'direct-deamination')).toEqual({
      serine: -1,
      threonine: -1,
      pyruvate: 1,
      'alpha-ketobutyrate': 1,
      ammonium: 2,
    })
  })
})

/* ---------- glutamin ---------- */

describe('glutamin som transportform for ammoniakk', () => {
  test('glutaminsyntetase: glutamat + NH₄⁺ + ATP → glutamin + ADP + Pᵢ', () => {
    const r = reaction('glutamine-synthetase')
    expect(reactionLedger(r)).toEqual({
      glutamate: -1,
      ammonium: -1,
      atp: -1,
      glutamine: 1,
      adp: 1,
      pi: 1,
    })
    expect(r.reversible).toBe(false)
  })

  test('glutaminase: glutamin + H₂O → glutamat + NH₄⁺, uten ATP', () => {
    const r = reaction('glutaminase')
    expect(reactionLedger(r)).toEqual({
      glutamine: -1,
      water: -1,
      glutamate: 1,
      ammonium: 1,
    })
    expect(r.reversible).toBe(false)
  })

  test('glutaminase er ikke glutaminsyntetase baklengs: to enzymer, to reaksjoner', () => {
    expect(reaction('glutaminase').enzyme).not.toBe(reaction('glutamine-synthetase').enzyme)
    const steps = stepList('glutamine-nitrogen-transport')
    expect(steps).toEqual([
      ['glutamine-synthetase', 'forward', 1],
      ['glutaminase', 'forward', 1],
    ])
  })

  test('å frakte ett ammonium som glutamin koster ett ATP, og alt annet går i null', () => {
    const net = pathwayLedger(graph, 'glutamine-nitrogen-transport')
    expect(net).toEqual({ atp: -1, adp: 1, pi: 1, water: -1 })
    expect(mainLeftovers(net)).toEqual([])
  })

  test('fasene sier hvilket vev trinnet skjer i', () => {
    const phases = pathwaySteps(graph, 'glutamine-nitrogen-transport').map((s) => s.step.phase)
    expect(phases[0]).toContain('de fleste vev')
    expect(phases[1]).toContain('lever')
  })
})

/* ---------- glukose-alanin-syklusen ---------- */

describe('glukose-alanin-syklusen (Cahill-syklusen)', () => {
  const net = pathwayLedger(graph, 'glucose-alanine-cycle')
  const steps = stepList('glucose-alanine-cycle')

  test('en lukket ring: glykolyse og ALT i muskel, så glukoneogenese fra alanin i lever', () => {
    expect(graph.pathways.get('glucose-alanine-cycle')?.topology).toBe('cycle')
    expect(steps).toEqual([
      ...stepList('glycolysis'),
      [ALT, 'reverse', 2],
      ...stepList('gluconeogenesis-from-alanine'),
    ])
    expect(steps).toHaveLength(26)
  })

  test('fasene sier hvilket organ trinnet skjer i', () => {
    const phases = pathwaySteps(graph, 'glucose-alanine-cycle').map((s) => s.step.phase ?? '')
    expect(phases.slice(0, 11).every((p) => p.startsWith('I muskel'))).toBe(true)
    expect(phases.slice(11).every((p) => p.startsWith('I lever'))).toBe(true)
  })

  test('ALT går begge veier: pyruvat til alanin i muskel, alanin til pyruvat i lever', () => {
    const alt = pathwaySteps(graph, 'glucose-alanine-cycle').filter((s) => s.reaction.id === ALT)
    expect(alt.map((s) => s.step.dir)).toEqual(['reverse', 'forward'])
    expect(alt[0].products.map((p) => p.m)).toEqual(['alanine'])
    expect(alt[1].products.map((p) => p.m)).toEqual(['pyruvate'])
  })

  test('karbonet og aminogruppen går i ring, og regnskapet er som for Cori-syklusen', () => {
    expect(net).toEqual({ atp: -2, adp: 2, gtp: -2, gdp: 2, water: -2, pi: 4 })
    expect(net).toEqual(pathwayLedger(graph, 'cori-cycle'))
    expect(mainLeftovers(net)).toEqual([])
    for (const id of ['alanine', 'pyruvate', 'glucose', 'glutamate', 'alpha-ketoglutarate']) {
      expect(amount(net, id), id).toBe(0)
    }
  })
})

/* ---------- ureasyklusen ---------- */

describe('ureasyklusen: trinn og kompartmenter', () => {
  const steps = pathwaySteps(graph, 'urea-cycle')

  test('sju trinn i riktig rekkefølge, alle forover og én gang per urea', () => {
    expect(stepList('urea-cycle')).toEqual(UREA_CYCLE.map(([id]) => [id, 'forward', 1]))
    expect(graph.pathways.get('urea-cycle')?.per).toBe('urea')
  })

  test('to trinn i mitokondriematriks, tre i cytosol og to transporter over membranen', () => {
    expect(steps.map((s) => [s.reaction.id, s.reaction.compartment])).toEqual(UREA_CYCLE)
    expect(graph.pathways.get('urea-cycle')?.compartments.sort()).toEqual([
      'cytosol',
      'imm',
      'matrix',
    ])
  })

  test('citrullin fraktes ut av matriks og ornitin inn, og bare de to er transporttrinn', () => {
    const out = reaction('citrulline-export')
    expect(placeOf(out, 'citrulline', 'in')).toBe('matrix')
    expect(placeOf(out, 'citrulline', 'out')).toBe('cytosol')
    const into = reaction('ornithine-import')
    expect(placeOf(into, 'ornithine', 'in')).toBe('cytosol')
    expect(placeOf(into, 'ornithine', 'out')).toBe('matrix')
    const transports = steps.filter((s) => s.reaction.flags.includes('transport'))
    expect(transports.map((s) => s.reaction.id)).toEqual(['citrulline-export', 'ornithine-import'])
    for (const s of transports) expect(s.enzyme?.kind, s.reaction.id).toBe('transporter')
  })

  test('ingen stoffer er netto flyttet over membranen etter en hel runde', () => {
    expect(pathwayCrossings(graph, 'urea-cycle')).toEqual([])
  })

  test('ringen er lukket: de seks trinnene etter karbamylfosfat henger sammen i ring', () => {
    const ring = steps.slice(1)
    expect(ring).toHaveLength(6)
    ring.forEach((step, i) => {
      const next = ring[(i + 1) % ring.length]
      const produced = productsOf(step.reaction, 'forward', 'main').map((p) => p.m)
      const consumed = substratesOf(next.reaction, 'forward', 'main').map((p) => p.m)
      expect(
        consumed.some((m) => produced.includes(m)),
        `${step.reaction.id} → ${next.reaction.id}`,
      ).toBe(true)
    })
    // Karbamylfosfat mater ringen fra utsiden.
    const first = steps[0].reaction
    expect(productsOf(first, 'forward', 'main').map((p) => p.m)).toEqual(['carbamoyl-phosphate'])
    expect(
      substratesOf(ring[0].reaction, 'forward', 'main')
        .map((p) => p.m)
        .sort(),
    ).toEqual(['carbamoyl-phosphate', 'ornithine'])
  })

  test('ornitin er bæreren: brukes i matriks og dannes på nytt i cytosol', () => {
    expect(placeOf(reaction('ornithine-transcarbamoylase'), 'ornithine', 'in')).toBe('matrix')
    expect(placeOf(reaction('arginase'), 'ornithine', 'out')).toBe('cytosol')
    const net = pathwayLedger(graph, 'urea-cycle')
    for (const id of [
      'ornithine',
      'citrulline',
      'argininosuccinate',
      'arginine',
      'carbamoyl-phosphate',
    ]) {
      expect(amount(net, id), id).toBe(0)
    }
  })
})

describe('ureasyklusen: de to reaksjonene som fører nitrogen inn', () => {
  const cps = reaction('carbamoyl-phosphate-synthetase-1')
  const ass = reaction('argininosuccinate-synthetase')

  test('nitrogen 1: NH₄⁺ + CO₂ + 2 ATP → karbamylfosfat + 2 ADP + Pᵢ, i matriks', () => {
    expect(reactionLedger(cps)).toEqual({
      ammonium: -1,
      'carbon-dioxide': -1,
      atp: -2,
      'carbamoyl-phosphate': 1,
      adp: 2,
      pi: 1,
    })
    expect(cps.compartment).toBe('matrix')
    expect(graph.enzymes.get(cps.enzyme ?? '')?.name.abbr).toBe('CPS I')
  })

  test('nitrogen 2: citrullin + aspartat + ATP → argininosuksinat + AMP + PPᵢ, i cytosol', () => {
    expect(reactionLedger(ass)).toEqual({
      citrulline: -1,
      aspartate: -1,
      atp: -1,
      argininosuccinate: 1,
      amp: 1,
      ppi: 1,
    })
    expect(ass.compartment).toBe('cytosol')
    // ATP → AMP + PPᵢ: paret ATP/ADP går ikke opp, og sjekken er slått av med begrunnelse.
    expect(ass.skipChecks?.which).toEqual(['pairs'])
  })

  test('bare disse to trinnene tar inn nitrogen: fritt ammonium og aspartat', () => {
    const nitrogenIn = pathwaySteps(graph, 'urea-cycle')
      .filter((s) =>
        s.substrates.some((p) => p.m === 'ammonium' || p.m === 'aspartate' || p.m === 'glutamine'),
      )
      .map((s) => s.reaction.id)
    expect(nitrogenIn).toEqual(['carbamoyl-phosphate-synthetase-1', 'argininosuccinate-synthetase'])
  })

  test('tekstene sier at dette er nitrogen nummer 1 og 2, og nevner bikarbonat', () => {
    expect(cps.core.mustKnow.join(' ')).toContain('Nitrogen nummer 1')
    expect(cps.core.mustKnow.join(' ')).toContain('HCO₃⁻')
    expect(ass.core.mustKnow.join(' ')).toContain('Nitrogen nummer 2')
    expect(ass.core.mustKnow.join(' ')).toContain('AMP + PPᵢ')
  })

  test('karbonet i urea kommer fra CO₂ via karbamylfosfat', () => {
    expect(graph.metabolites.get('urea')?.carbons).toBe(1)
    expect(graph.metabolites.get('carbamoyl-phosphate')?.carbons).toBe(1)
    expect(amount(reactionLedger(cps), 'carbon-dioxide')).toBe(-1)
    expect(amount(reactionLedger(cps), 'bicarbonate')).toBe(0)
  })

  test('aspartat går ut igjen som fumarat i neste trinn, og urea spaltes av til slutt', () => {
    expect(reactionLedger(reaction('argininosuccinate-lyase'))).toEqual({
      argininosuccinate: -1,
      arginine: 1,
      fumarate: 1,
    })
    expect(reactionLedger(reaction('arginase'))).toEqual({
      arginine: -1,
      water: -1,
      urea: 1,
      ornithine: 1,
    })
    expect(reactionLedger(reaction('ornithine-transcarbamoylase'))).toEqual({
      'carbamoyl-phosphate': -1,
      ornithine: -1,
      citrulline: 1,
      pi: 1,
    })
  })
})

describe('ureasyklusen: regnskap regnet ut fra støkiometrien', () => {
  const net = pathwayLedger(graph, 'urea-cycle')

  test('summen av trinnene er foreleserens totalligning', () => {
    expect(net).toEqual(LECTURE_UREA_NET)
  })

  test('det håndskrevne nettoregnskapet er det samme', () => {
    expect(graph.pathways.get('urea-cycle')?.net).toEqual(LECTURE_UREA_NET)
  })

  test('3 ATP-molekyler, men 4 energirike fosfatbindinger («4 ATP»)', () => {
    expect(amount(net, 'atp')).toBe(-3)
    expect(phosphateBondsUsed(net)).toBe(4)
    // 2 i karbamylfosfatsyntetase I og 2 i argininosuksinatsyntetase.
    expect(phosphateBondsUsed(reactionLedger(reaction('carbamoyl-phosphate-synthetase-1')))).toBe(2)
    expect(phosphateBondsUsed(reactionLedger(reaction('argininosuccinate-synthetase')))).toBe(2)
    for (const [id] of UREA_CYCLE.filter(
      ([id]) => !['carbamoyl-phosphate-synthetase-1', 'argininosuccinate-synthetase'].includes(id),
    )) {
      expect(phosphateBondsUsed(reactionLedger(reaction(id))), id).toBe(0)
    }
  })

  test('ATP brukes, men ingen reduserte koenzymer dannes i selve syklusen', () => {
    for (const id of ['nadh', 'nad', 'fadh2', 'fad', 'nadph', 'nadp']) {
      expect(amount(net, id), id).toBe(0)
    }
  })

  test('inn går ett ammonium, ett aspartat og ett CO₂, ut går ett urea og ett fumarat', () => {
    expect(mainLeftovers(net).sort()).toEqual(['ammonium', 'aspartate', 'fumarate', 'urea'])
    expect(amount(net, 'carbon-dioxide')).toBe(-1)
  })

  test('sammendraget gjengir foreleserens totalligning og «4 ATP»', () => {
    const summary = graph.pathways.get('urea-cycle')?.summary ?? ''
    expect(summary).toContain(
      'aspartat + NH₄⁺ + CO₂ + 3 ATP + H₂O → urea + fumarat + 2 ADP + AMP + 2 Pᵢ + PPᵢ',
    )
    expect(summary).toContain('4 ATP')
  })
})

describe('ureasyklusen: regulering', () => {
  test('karbamylfosfatsyntetase I er det eneste hastighetsbegrensende trinnet', () => {
    const limiting = pathwaySteps(graph, 'urea-cycle')
      .filter((s) => s.reaction.flags.includes('rate-limiting'))
      .map((s) => s.reaction.id)
    expect(limiting).toEqual(['carbamoyl-phosphate-synthetase-1'])
  })

  test('N-acetylglutamat aktiverer enzymet allosterisk', () => {
    const regs = regulationBy('carbamoyl-phosphate-synthetase-1', 'n-acetylglutamate')
    expect(regs.map((r) => [r.effect, r.mechanism])).toEqual([['activates', 'allosteric']])
    expect(regs[0].tissues).toEqual(['liver'])
  })

  test('arginin virker indirekte, gjennom syntesen av N-acetylglutamat', () => {
    const regs = regulationBy('carbamoyl-phosphate-synthetase-1', 'arginine')
    expect(regs.map((r) => [r.effect, r.mechanism])).toEqual([['activates', 'indirect']])
    expect(regs[0].via).toContain('N-acetylglutamat')
  })

  test('ingen andre trinn i syklusen har regulering lagt inn', () => {
    for (const [id] of UREA_CYCLE.slice(1)) expect(reaction(id).regulation, id).toEqual([])
  })

  test('enzymet brukes bare av dette ene trinnet', () => {
    expect(
      reactionsOfEnzyme(graph, 'carbamoyl-phosphate-synthetase-1-enzyme').map((r) => r.id),
    ).toEqual(['carbamoyl-phosphate-synthetase-1'])
    expect(
      reactionsOfEnzyme(graph, 'ornithine-citrulline-transporter-enzyme')
        .map((r) => r.id)
        .sort(),
    ).toEqual(['citrulline-export', 'ornithine-import'])
  })
})

/* ---------- koblingen til sitronsyresyklusen ---------- */

describe('aspartat-argininosuksinat-shunten: fumarat tilbake til aspartat', () => {
  const net = pathwayLedger(graph, 'aspartate-argininosuccinate-shunt')

  test('fumarase, malatdehydrogenase og AST, alle gjenbrukt fra andre veier', () => {
    expect(stepList('aspartate-argininosuccinate-shunt')).toEqual([
      ['fumarase', 'forward', 1],
      ['malate-dehydrogenase', 'forward', 1],
      [AST, 'forward', 1],
    ])
    expect(pathwaysOfReaction(graph, 'fumarase').map((hit) => hit.pathway.id)).toContain(
      'tca-cycle',
    )
    expect(
      pathwaysOfReaction(graph, 'malate-dehydrogenase').map((hit) => hit.pathway.id),
    ).toContain('tca-cycle')
  })

  test('fumarat + glutamat gir aspartat + α-ketoglutarat og ett NADH', () => {
    expect(net).toEqual({
      fumarate: -1,
      water: -1,
      nad: -1,
      glutamate: -1,
      aspartate: 1,
      'alpha-ketoglutarate': 1,
      nadh: 1,
      proton: 1,
    })
  })

  test('malatdehydrogenase i mitokondriematriks gir NADH-et', () => {
    const mdh = reaction('malate-dehydrogenase')
    expect(mdh.compartment).toBe('matrix')
    expect(amount(reactionLedger(mdh), 'nadh')).toBe(1)
  })

  test('shunten tar akkurat det ureasyklusen gir, og gir akkurat det den tar', () => {
    const urea = pathwayLedger(graph, 'urea-cycle')
    expect(amount(urea, 'fumarate') + amount(net, 'fumarate')).toBe(0)
    expect(amount(urea, 'aspartate') + amount(net, 'aspartate')).toBe(0)
  })
})

describe('ureasyntese med nitrogen fra glutamat', () => {
  const net = pathwayLedger(graph, 'urea-synthesis-from-glutamate')

  test('glutamatdehydrogenase, de sju trinnene i ureasyklusen og de tre i shunten', () => {
    expect(stepList('urea-synthesis-from-glutamate')).toEqual([
      ['glutamate-dehydrogenase', 'forward', 1],
      ...stepList('urea-cycle'),
      ...stepList('aspartate-argininosuccinate-shunt'),
    ])
  })

  test('regnskapet er summen av de tre delene', () => {
    expect(net).toEqual(
      addLedgers(
        reactionLedger(reaction('glutamate-dehydrogenase')),
        pathwayLedger(graph, 'urea-cycle'),
        pathwayLedger(graph, 'aspartate-argininosuccinate-shunt'),
      ),
    )
  })

  test('begge nitrogenatomene kommer til sist fra glutamat', () => {
    expect(amount(net, 'glutamate')).toBe(-2)
    expect(amount(net, 'alpha-ketoglutarate')).toBe(2)
    expect(amount(net, 'urea')).toBe(1)
    for (const id of ['ammonium', 'aspartate', 'fumarate', 'oxaloacetate', 'malate']) {
      expect(amount(net, id), id).toBe(0)
    }
    expect(mainLeftovers(net).sort()).toEqual(['alpha-ketoglutarate', 'glutamate', 'urea'])
  })

  test('2 NADH i mitokondriet per runde, mot 4 energirike fosfatbindinger brukt', () => {
    expect(amount(net, 'nadh')).toBe(2)
    expect(amount(net, 'nad')).toBe(-2)
    expect(phosphateBondsUsed(net)).toBe(4)
    // De to NADH kommer fra glutamatdehydrogenase og malatdehydrogenase, begge i matriks.
    const makers = pathwaySteps(graph, 'urea-synthesis-from-glutamate')
      .filter((s) => s.coProducts.some((p) => p.m === 'nadh'))
      .map((s) => [s.reaction.id, s.reaction.compartment])
    expect(makers).toEqual([
      ['glutamate-dehydrogenase', 'matrix'],
      ['malate-dehydrogenase', 'matrix'],
    ])
  })

  test('hele regnskapet', () => {
    expect(net).toEqual({
      glutamate: -2,
      'alpha-ketoglutarate': 2,
      'carbon-dioxide': -1,
      atp: -3,
      water: -3,
      nad: -2,
      urea: 1,
      nadh: 2,
      proton: 2,
      adp: 2,
      amp: 1,
      pi: 2,
      ppi: 1,
    })
  })
})

/* ---------- enzymene ---------- */

describe('enzymene i nitrogenstoffskiftet', () => {
  test('hvert enzym brukes av minst én reaksjon', () => {
    for (const id of OWN_ENZYMES) {
      expect(reactionsOfEnzyme(graph, id).length, id).toBeGreaterThan(0)
    }
  })

  test('ingen EC-numre eller gennavn er skrevet inn uten å være slått opp', () => {
    for (const id of OWN_ENZYMES) {
      expect(graph.enzymes.get(id)?.ec, id).toBeUndefined()
      expect(graph.enzymes.get(id)?.genes, id).toEqual([])
    }
  })

  test('ingen ΔG-verdier: forelesningen oppgir ingen', () => {
    for (const id of OWN_REACTIONS) expect(reaction(id).deltaG0, id).toBeUndefined()
  })

  test('hver reaksjon ligger i kompartmentet forelesningen eller læreboka oppgir', () => {
    const where = Object.fromEntries(OWN_REACTIONS.map((id) => [id, reaction(id).compartment]))
    expect(where).toEqual({
      'glutamate-dehydrogenase': 'matrix',
      'serine-dehydratase': 'cytosol',
      'threonine-dehydratase': 'cytosol',
      'glutamine-synthetase': 'cytosol',
      glutaminase: 'matrix',
      'carbamoyl-phosphate-synthetase-1': 'matrix',
      'ornithine-transcarbamoylase': 'matrix',
      'citrulline-export': 'imm',
      'argininosuccinate-synthetase': 'cytosol',
      'argininosuccinate-lyase': 'cytosol',
      arginase: 'cytosol',
      'ornithine-import': 'imm',
    })
  })

  test('kompartmenter som ikke står i forelesningen, er merket «Ikke fra forelesning»', () => {
    for (const id of ['serine-dehydratase', 'threonine-dehydratase', 'glutamine-synthetase']) {
      expect(reaction(id).review.note, id).toContain('Ikke fra forelesning: kompartmentet')
    }
    expect(reaction('glutaminase').review.note).toContain('Ikke fra forelesning: kompartmentet')
  })
})
