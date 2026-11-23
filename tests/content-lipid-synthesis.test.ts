// Fasittester for lipidmetabolismen (content/*/lipid-synthesis.yaml): syntese av
// triacylglyserol, lipolyse, glyserofosfolipider og fettsyresyntesen.
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, slik at en feil i en
// reaksjon, et glemt `times: 7` eller en kofaktor på feil side blir fanget. Selve
// regnskapet regnes alltid ut fra støkiometrien, aldri fra `net` i veien.
//
// Triacylglyserol, lipolyse og fosfolipider følger forelesningen «Fettmetabolisme /
// Lipid Metabolism» (moduluke 15). Forelesningen oppgir ingen totalligninger, så
// fasiten for dem er summen av reaksjonene slik figurene viser dem.
//
// Fettsyresyntesen følger forelesningen «Fettsyrer og fettsyresyntese» (moduluke 15):
// trinnene, regnskapet (s. 15) og reguleringen (s. 17–18). Forelesningens totalligning
// utelater koenzym A, H⁺ og H₂O. Fasiten her er hele ligningen, regnet ut fra trinnene, og
// testene krever at det som fortsatt ikke står i forelesningen (ordet
// «hastighetsbegrensende», byttet mot malat, skjebnen til oksaloacetat, pantotensyre i
// fosfopantetein, forkortelsene), er merket «Ikke fra forelesning».
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayCrossings,
  pathwayLedger,
  reactionLedger,
} from '../src/derive/energy'
import { pathwaySteps, pathwaysOfReaction, reactionById } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { loadQuiz } from '../src/quiz/load'
import type { Reaction, Regulation } from '../src/model/schema'

const { graph, problems } = loadGraph()

/* ---------- fasit ---------- */

const LECTURE = 'lecture-lipid-metabolism'
const FA_LECTURE = 'lecture-fatty-acid-synthesis'

/** De fire reaksjonene i glatt ER som bygger triacylglyserol av glyserol-3-fosfat. */
const FOUR_REACTIONS = [
  'glycerol-3-phosphate-acyltransferase',
  'lysophosphatidic-acid-acyltransferase',
  'phosphatidic-acid-phosphatase',
  'diacylglycerol-acyltransferase',
]

const LIPOLYSIS = [
  'adipose-triglyceride-lipase',
  'hormone-sensitive-lipase',
  'monoacylglycerol-lipase',
]

const PHOSPHOLIPID = [
  'cdp-diacylglycerol-synthase',
  'phosphatidylserine-synthase',
  'phosphatidylserine-decarboxylase',
  'phosphatidylethanolamine-n-methyltransferase',
]

/** Fettsyresyntesen: forelest i «Fettsyrer og fettsyresyntese» (moduluke 15). */
const FATTY_ACID_SYNTHESIS = [
  'citrate-export',
  'atp-citrate-lyase',
  'acetyl-coa-carboxylase',
  'fatty-acid-synthase-priming',
  'fatty-acid-synthase-elongation',
  'fatty-acid-synthase-release',
]

/** Reaksjonene dette området eier. */
const OWN_REACTIONS = [...FOUR_REACTIONS, ...LIPOLYSIS, ...PHOSPHOLIPID, ...FATTY_ACID_SYNTHESIS]

const OWN_ENZYMES = [
  'glycerol-3-phosphate-acyltransferase-enzyme',
  'lysophosphatidic-acid-acyltransferase-enzyme',
  'phosphatidic-acid-phosphatase-enzyme',
  'diacylglycerol-acyltransferase-enzyme',
  'adipose-triglyceride-lipase-enzyme',
  'hormone-sensitive-lipase-enzyme',
  'monoacylglycerol-lipase-enzyme',
  'citrate-export-enzyme',
  'atp-citrate-lyase-enzyme',
  'acetyl-coa-carboxylase-enzyme',
  'fatty-acid-synthase-enzyme',
  'cdp-diacylglycerol-synthase-enzyme',
  'phosphatidylserine-synthase-enzyme',
  'phosphatidylserine-decarboxylase-enzyme',
  'phosphatidylethanolamine-n-methyltransferase-enzyme',
]

const OWN_METABOLITES = [
  'triacylglycerol',
  'lysophosphatidic-acid',
  'phosphatidic-acid',
  'diacylglycerol',
  'monoacylglycerol',
  'cdp-diacylglycerol',
  'phosphatidylserine',
  'phosphatidylethanolamine',
  'phosphatidylcholine',
  'ctp',
  'cmp',
  'palmitate',
  'acyl-acp',
  'amp-activated-protein-kinase',
]

const OWN_PATHWAYS = [
  'lipid-synthesis',
  'lipid-synthesis-from-glycerol',
  'lipolysis',
  'glycerophospholipid-synthesis',
  'fatty-acid-synthesis',
]

const OWN_FILES = [
  'content/reactions/lipid-synthesis.yaml',
  'content/enzymes/lipid-synthesis.yaml',
  'content/pathways/lipid-synthesis.yaml',
  'content/metabolites/lipid-synthesis.yaml',
]

/** Det som er felles for de to veiene til triacylglyserol, etter glyserol-3-fosfat. */
const ACTIVATION_AND_FOUR: [string, 'forward' | 'reverse', number][] = [
  ['acyl-coa-synthetase', 'forward', 3],
  ['pyrophosphatase', 'forward', 3],
  ['glycerol-3-phosphate-acyltransferase', 'forward', 1],
  ['lysophosphatidic-acid-acyltransferase', 'forward', 1],
  ['phosphatidic-acid-phosphatase', 'forward', 1],
  ['diacylglycerol-acyltransferase', 'forward', 1],
]

/**
 * Triacylglyserol fra dihydroksyacetonfosfat (lever og fettvev), summert fra figurene:
 * DHAP + NADH + H⁺ + 3 fettsyrer + 3 ATP + 4 H₂O → TAG + NAD⁺ + 3 AMP + 7 Pᵢ
 * (1 NADH for glyserol-3-fosfat; 3 × (ATP → AMP + 2 Pᵢ) for fettsyrene; 1 Pᵢ fra fosfatasen)
 */
const TAG_FROM_DHAP: Ledger = {
  'dihydroxyacetone-phosphate': -1,
  nadh: -1,
  proton: -1,
  'fatty-acid': -3,
  atp: -3,
  water: -4,
  triacylglycerol: 1,
  nad: 1,
  amp: 3,
  pi: 7,
}

/**
 * Triacylglyserol fra glyserol (bare lever):
 * glyserol + 3 fettsyrer + 4 ATP + 4 H₂O → TAG + ADP + 3 AMP + 7 Pᵢ
 */
const TAG_FROM_GLYCEROL: Ledger = {
  glycerol: -1,
  'fatty-acid': -3,
  atp: -4,
  water: -4,
  triacylglycerol: 1,
  adp: 1,
  amp: 3,
  pi: 7,
}

/** Lipolyse: TAG + 3 H₂O → glyserol + 3 fettsyrer */
const LIPOLYSIS_NET: Ledger = {
  triacylglycerol: -1,
  water: -3,
  glycerol: 1,
  'fatty-acid': 3,
}

/**
 * Totalligningen for palmitat fra acetyl-CoA i cytosol, med alt som er med i trinnene:
 * 8 acetyl-CoA + 7 ATP + 14 NADPH + 14 H⁺ → palmitat + 8 CoA + 7 ADP + 7 Pᵢ + 14 NADP⁺ + 6 H₂O
 * Forelesningen (fettsyresyntese s. 15) har 8 acetyl-CoA, 7 ATP og 14 NADPH, og utelater
 * koenzym A, H⁺ og H₂O.
 */
const PALMITATE_FROM_ACETYL_COA: Ledger = {
  'acetyl-coa': -8,
  atp: -7,
  nadph: -14,
  proton: -14,
  palmitate: 1,
  coa: 8,
  adp: 7,
  pi: 7,
  nadp: 14,
  water: 6,
}

/**
 * Fettsyresyntasen alene (start, sju runder og avspalting, fettsyresyntese s. 8 og 12–15):
 * acetyl-CoA + 7 malonyl-CoA + 14 NADPH + 14 H⁺ → palmitat + 7 CO₂ + 8 CoA + 14 NADP⁺ + 6 H₂O
 */
const SYNTHASE_ALONE: Ledger = {
  'acetyl-coa': -1,
  'malonyl-coa': -7,
  nadph: -14,
  proton: -14,
  palmitate: 1,
  'carbon-dioxide': 7,
  coa: 8,
  nadp: 14,
  water: 6,
}

/** Fosfatidat → fosfatidylkolin, slik forelesningens figurer viser de fire reaksjonene. */
const PHOSPHOLIPID_NET: Ledger = {
  'phosphatidic-acid': -1,
  ctp: -1,
  serine: -1,
  ppi: 1,
  cmp: 1,
  'carbon-dioxide': 1,
  proton: 2,
  phosphatidylcholine: 1,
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

/** Regnskapet for noen av trinnene i en vei, valgt på reaksjons-id. */
function partialLedger(pathwayId: string, reactionIds: readonly string[]): Ledger {
  return addLedgers(
    ...pathwaySteps(graph, pathwayId)
      .filter((s) => reactionIds.includes(s.reaction.id))
      .map((s) => reactionLedger(s.reaction, s.step.dir, s.step.times)),
  )
}

function regulationBy(reactionId: string, by: string): Regulation[] {
  return reaction(reactionId).regulation.filter((r) => r.by === by)
}

function effectOf(reactionId: string, by: string, mechanism: Regulation['mechanism']): string[] {
  return regulationBy(reactionId, by)
    .filter((r) => r.mechanism === mechanism)
    .map((r) => r.effect)
}

/** `[stoff, side, antall]` for deltakerne i en reaksjon, sortert så rekkefølgen ikke teller. */
function participants(reactionId: string): string[] {
  return reaction(reactionId)
    .participants.map((p) => `${p.side} ${p.n} ${p.m}`)
    .sort()
}

/** Stoffer med kind `main` som står igjen i et regnskap. */
function mainLeftovers(ledger: Ledger): string[] {
  return Object.keys(ledger)
    .filter((id) => graph.metabolites.get(id)?.kind === 'main')
    .sort()
}

function junctions(metaboliteId: string): string[] {
  return (graph.metabolites.get(metaboliteId)?.junctions ?? []).map((j) => j.pathway)
}

/** All tekst i en innføring, til søk etter ord som ikke skal stå der. */
function textOf(value: unknown): string {
  return JSON.stringify(value)
}

/* ---------- validering ---------- */

describe('lipidmetabolismen: innholdet er gyldig', () => {
  test('ingen valideringsproblemer for områdets innføringer', () => {
    const entities = new Set([
      ...OWN_REACTIONS.map((id) => `reaction:${id}`),
      ...OWN_ENZYMES.map((id) => `enzyme:${id}`),
      ...OWN_PATHWAYS.map((id) => `pathway:${id}`),
      ...OWN_METABOLITES.map((id) => `metabolite:${id}`),
      `source:${LECTURE}`,
      `source:${FA_LECTURE}`,
    ])
    const own = problems.filter(
      (p) =>
        (p.entity !== undefined && entities.has(p.entity)) ||
        (p.file !== undefined && OWN_FILES.includes(p.file)),
    )
    expect(own.map(formatProblem)).toEqual([])
  })

  test('alle reaksjoner, enzymer, metabolitter og veier finnes', () => {
    for (const id of OWN_REACTIONS) expect(graph.reactions.has(id), id).toBe(true)
    for (const id of OWN_ENZYMES) expect(graph.enzymes.has(id), id).toBe(true)
    for (const id of OWN_METABOLITES) expect(graph.metabolites.has(id), id).toBe(true)
    for (const id of OWN_PATHWAYS) expect(graph.pathways.has(id), id).toBe(true)
  })

  test('innføringene står i områdets egne filer', () => {
    const fileOf = (key: string) => graph.origins.get(key)?.file
    for (const id of OWN_REACTIONS) expect(fileOf(`reaction:${id}`), id).toBe(OWN_FILES[0])
    for (const id of OWN_ENZYMES) expect(fileOf(`enzyme:${id}`), id).toBe(OWN_FILES[1])
    for (const id of OWN_PATHWAYS) expect(fileOf(`pathway:${id}`), id).toBe(OWN_FILES[2])
    for (const id of OWN_METABOLITES) expect(fileOf(`metabolite:${id}`), id).toBe(OWN_FILES[3])
  })

  test('veiene er tegnet på kartet (active), med en layoutfil hver', () => {
    // Moduluke 15: fettsyresyntesen over mitokondriet, lipidsyntesen og
    // glyserofosfolipidene på glatt ER vest for glykolysen, og lipolysen under dem
    // (tests/layout-lipids.test.ts).
    for (const id of OWN_PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
  })

  test('ingenting er satt til «sjekket»', () => {
    for (const id of OWN_REACTIONS) {
      expect(graph.reactions.get(id)?.review.status, id).toBe('draft')
      expect(graph.reactions.get(id)?.structureChange?.review.status ?? 'draft', id).toBe('draft')
    }
    for (const id of OWN_ENZYMES) expect(graph.enzymes.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_METABOLITES) {
      expect(graph.metabolites.get(id)?.review.status, id).toBe('draft')
    }
    for (const id of OWN_PATHWAYS) expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
  })

  test('hver reaksjon har kjernesetning, «må kunne» og en forelesning med sidetall som kilde', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      expect(r.core.oneLiner.trim().length, `${id}: oneLiner`).toBeGreaterThan(0)
      expect(r.core.mustKnow.length, `${id}: mustKnow`).toBeGreaterThan(0)
      expect(r.review.sources.length, `${id}: kilde`).toBeGreaterThan(0)
      for (const source of r.review.sources) {
        expect(graph.sources.get(source.source)?.kind, `${id}: ${source.source}`).toBe('lecture')
        expect(source.loc, `${id}: side`).toMatch(/^s\. \d/)
      }
    }
    for (const id of OWN_ENZYMES) {
      expect(graph.enzymes.get(id)?.review.sources.length, id).toBeGreaterThan(0)
    }
    for (const id of OWN_PATHWAYS) {
      expect(graph.pathways.get(id)?.review.sources.length, id).toBeGreaterThan(0)
    }
  })

  test('det forelesningen dekker, viser til forelesningen om lipidmetabolisme', () => {
    for (const id of [...FOUR_REACTIONS, ...LIPOLYSIS, ...PHOSPHOLIPID]) {
      const lecture = reaction(id).review.sources.filter((s) => s.source === LECTURE)
      expect(lecture.length, id).toBe(1)
    }
  })

  test('kilden er forelesningen i moduluke 15, og «uke» står aldri uten «modul»', () => {
    const source = graph.sources.get(LECTURE)
    expect(source?.kind).toBe('lecture')
    expect(source?.short).toMatch(/moduluke 15/)
    expect(source?.citation).toMatch(/Küntziger/)
    expect(source?.citation).toMatch(/moduluke 15/)
    // Kildens `note` oppgir mappenavnet til den lokale filen og er derfor ikke med.
    const own = [
      { id: LECTURE, citation: source?.citation, short: source?.short },
      ...OWN_REACTIONS.map((id) => graph.reactions.get(id)),
      ...OWN_ENZYMES.map((id) => graph.enzymes.get(id)),
      ...OWN_METABOLITES.map((id) => graph.metabolites.get(id)),
      ...OWN_PATHWAYS.map((id) => graph.pathways.get(id)),
    ]
    for (const entry of own) {
      expect(textOf(entry), entry?.id).not.toMatch(/(?<!modul)\buke \d/i)
    }
  })

  test('norsk tekst bruker desimalkomma og ingen Markdown', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      for (const text of [r.core.oneLiner, ...r.core.mustKnow, r.explanation ?? '']) {
        expect(text, id).not.toMatch(/\d\.\d/)
        expect(text, id).not.toMatch(/\*\*|<[a-z]+>/)
      }
    }
  })
})

/* ---------- gjenbruk av det som finnes fra før ---------- */

describe('gjenbruk: ingenting som finnes fra før, er skrevet på nytt', () => {
  test('felles stoffer hentes fra de andre områdene', () => {
    const fileOf = (id: string) => graph.origins.get(`metabolite:${id}`)?.file
    expect(fileOf('malonyl-coa')).toBe('content/metabolites/beta-oxidation.yaml')
    expect(fileOf('fatty-acid')).toBe('content/metabolites/beta-oxidation.yaml')
    expect(fileOf('fatty-acyl-coa')).toBe('content/metabolites/beta-oxidation.yaml')
    expect(fileOf('glycerol')).toBe('content/metabolites/shared-next.yaml')
    expect(fileOf('glycerol-3-phosphate')).toBe('content/metabolites/shared-next.yaml')
    expect(fileOf('citrate')).toBe('content/metabolites.yaml')
    expect(fileOf('acetyl-coa')).toBe('content/metabolites/tca.yaml')
    expect(fileOf('oxaloacetate')).toBe('content/metabolites/tca.yaml')
    for (const id of ['nadph', 'nadp']) expect(graph.metabolites.has(id), id).toBe(true)
  })

  test('aktiveringen av fettsyrer og veiene til glyserol-3-fosfat er de samme reaksjonene som før', () => {
    const usedBy = (id: string) => pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
    expect(usedBy('acyl-coa-synthetase')).toEqual(
      expect.arrayContaining(['fatty-acid-activation', 'lipid-synthesis']),
    )
    expect(usedBy('glycerol-kinase')).toEqual(
      expect.arrayContaining(['gluconeogenesis-from-glycerol', 'lipid-synthesis-from-glycerol']),
    )
    expect(usedBy('glycerol-3-phosphate-dehydrogenase-cytosolic')).toEqual(
      expect.arrayContaining(['glycerol-3-phosphate-shuttle', 'lipid-synthesis']),
    )
  })

  test('de to overtatte veiene har beholdt navnet de hadde som planlagte veier', () => {
    expect(graph.pathways.get('lipid-synthesis')?.name).toMatchObject({
      nb: 'lipidsyntese',
      en: 'lipid synthesis',
    })
    const fat = graph.pathways.get('fatty-acid-synthesis')?.name
    expect(fat).toMatchObject({ nb: 'fettsyresyntese', en: 'fatty acid synthesis' })
    expect(fat?.aliases).toEqual(
      expect.arrayContaining(['FA synthesis', 'lipogenese', 'lipogenesis']),
    )
  })

  test('forgreningene som pekte hit fra før, peker fortsatt på veier som finnes', () => {
    expect(junctions('dihydroxyacetone-phosphate')).toContain('lipid-synthesis')
    expect(junctions('citrate')).toContain('fatty-acid-synthesis')
    expect(junctions('acetyl-coa')).toContain('fatty-acid-synthesis')
    for (const id of OWN_METABOLITES) {
      for (const pathwayId of junctions(id)) {
        expect(graph.pathways.has(pathwayId), `${id} → ${pathwayId}`).toBe(true)
      }
    }
  })
})

/* ---------- syntese av triacylglyserol ---------- */

describe('syntese av triacylglyserol (lipid-synthesis)', () => {
  const pathway = graph.pathways.get('lipid-synthesis')
  const ledger = pathwayLedger(graph, 'lipid-synthesis')

  test('glyserol-3-fosfat fra DHAP, tre aktiverte fettsyrer og de fire reaksjonene', () => {
    expect(stepList('lipid-synthesis')).toEqual([
      ['glycerol-3-phosphate-dehydrogenase-cytosolic', 'forward', 1],
      ...ACTIVATION_AND_FOUR,
    ])
    expect(pathway?.per).toBe('triacylglycerol')
  })

  test('DHAP + NADH + H⁺ + 3 fettsyrer + 3 ATP + 4 H₂O → TAG + NAD⁺ + 3 AMP + 7 Pᵢ', () => {
    expect(ledger).toEqual(TAG_FROM_DHAP)
    expect(pathway?.net).toEqual(TAG_FROM_DHAP)
  })

  test('ingen mellomprodukter blir til overs', () => {
    expect(mainLeftovers(ledger)).toEqual([
      'dihydroxyacetone-phosphate',
      'fatty-acid',
      'triacylglycerol',
    ])
    for (const id of [
      'glycerol-3-phosphate',
      'fatty-acyl-coa',
      'lysophosphatidic-acid',
      'phosphatidic-acid',
      'diacylglycerol',
      'coa',
      'ppi',
    ]) {
      expect(amount(ledger, id), id).toBe(0)
    }
  })

  test('hver fettsyre koster ett ATP som blir til AMP + 2 Pᵢ: seks energirike bindinger for tre', () => {
    const activation = partialLedger('lipid-synthesis', ['acyl-coa-synthetase', 'pyrophosphatase'])
    expect(activation).toEqual({
      'fatty-acid': -3,
      coa: -3,
      atp: -3,
      water: -3,
      'fatty-acyl-coa': 3,
      amp: 3,
      pi: 6,
    })
    // ATP blir til AMP, ikke ADP, i hele veien fra DHAP.
    expect(amount(ledger, 'adp')).toBe(0)
  })

  test('de fire reaksjonene: glyserol-3-fosfat + 3 acyl-CoA + H₂O → TAG + 3 CoA + Pᵢ', () => {
    expect(partialLedger('lipid-synthesis', FOUR_REACTIONS)).toEqual({
      'glycerol-3-phosphate': -1,
      'fatty-acyl-coa': -3,
      water: -1,
      triacylglycerol: 1,
      coa: 3,
      pi: 1,
    })
  })

  test('to fettsyrer gir fosfatidat, så fjernes fosfatgruppen, så kommer den tredje fettsyren', () => {
    const mains = FOUR_REACTIONS.map((id) => {
      const r = reaction(id)
      const main = (side: 'in' | 'out') =>
        r.participants.filter((p) => p.side === side && p.role === 'main').map((p) => p.m)
      return [main('in'), main('out')]
    })
    expect(mains).toEqual([
      [['glycerol-3-phosphate'], ['lysophosphatidic-acid']],
      [['lysophosphatidic-acid'], ['phosphatidic-acid']],
      [['phosphatidic-acid'], ['diacylglycerol']],
      [['diacylglycerol'], ['triacylglycerol']],
    ])
  })

  test('acyltransferasene bruker acyl-CoA og frigjør CoA, fosfatasen bruker vann og frigjør Pᵢ', () => {
    for (const id of [
      'glycerol-3-phosphate-acyltransferase',
      'lysophosphatidic-acid-acyltransferase',
      'diacylglycerol-acyltransferase',
    ]) {
      const own = reactionLedger(reaction(id))
      expect(amount(own, 'fatty-acyl-coa'), id).toBe(-1)
      expect(amount(own, 'coa'), id).toBe(1)
      expect(amount(own, 'atp'), id).toBe(0)
      expect(graph.enzymes.get(`${id}-enzyme`)?.name.aliases, id).toContain('acyltransferase')
    }
    expect(participants('phosphatidic-acid-phosphatase')).toEqual([
      'in 1 phosphatidic-acid',
      'in 1 water',
      'out 1 diacylglycerol',
      'out 1 pi',
    ])
  })

  test('de fire reaksjonene er irreversible og skjer i glatt ER', () => {
    for (const id of FOUR_REACTIONS) {
      const r = reaction(id)
      expect(r.reversible, id).toBe(false)
      expect(r.compartment, id).toBe('er-membrane')
      // Enzymet sitter i en membran, så hver deltaker sier hvor den er.
      for (const p of r.participants) expect(p.at, `${id}: ${p.m}`).toBeDefined()
      expect(r.flags, id).toEqual([])
      expect(r.regulation, id).toEqual([])
    }
    expect(graph.compartments.get('er-membrane')?.organelle).toBe('er')
    expect(pathwayCrossings(graph, 'lipid-synthesis')).toEqual([])
  })

  test('glyserol-3-fosfat lages av DHAP med NADH: samme reaksjon som i skyttelen, forover', () => {
    const step = pathwaySteps(graph, 'lipid-synthesis')[0]
    expect(step.substrates.map((p) => p.m)).toEqual(['dihydroxyacetone-phosphate'])
    expect(step.products.map((p) => p.m)).toEqual(['glycerol-3-phosphate'])
    expect(step.step.note ?? '').toMatch(/GLUT4/)
    expect(step.step.note ?? '').toMatch(/insulin/)
  })

  test('fosfatidat er veiskillet mellom lagerfett og membranlipider', () => {
    expect(junctions('phosphatidic-acid')).toEqual(['glycerophospholipid-synthesis'])
    const consumers = [...graph.reactions.values()]
      .filter((r) => r.participants.some((p) => p.m === 'phosphatidic-acid' && p.side === 'in'))
      .map((r) => r.id)
      .sort()
    expect(consumers).toEqual(['cdp-diacylglycerol-synthase', 'phosphatidic-acid-phosphatase'])
  })

  test('triacylglyserol er ikke et membranlipid, og det står i teksten', () => {
    expect(graph.metabolites.get('triacylglycerol')?.note ?? '').toMatch(
      /aldri i\s+biologiske membraner/,
    )
    expect(junctions('triacylglycerol')).toEqual(['lipolysis'])
  })

  test('sammendraget sier hvor, og reguleringen sier insulin, GLUT4 og glyserolkinase', () => {
    expect(pathway?.summary ?? '').toMatch(/glatt ER/)
    expect(pathway?.summary ?? '').toMatch(/lever og fettvev/)
    expect(pathway?.summary ?? '').toMatch(/VLDL/)
    expect(pathway?.regulationSummary ?? '').toMatch(/insulin/)
    expect(pathway?.regulationSummary ?? '').toMatch(/GLUT4/)
    expect(pathway?.regulationSummary ?? '').toMatch(/glyserolkinase/)
  })
})

describe('triacylglyserol fra glyserol: leverens ekstra vei', () => {
  const ledger = pathwayLedger(graph, 'lipid-synthesis-from-glycerol')

  test('glyserolkinase i stedet for glyserol-3-fosfatdehydrogenase, resten er likt', () => {
    expect(stepList('lipid-synthesis-from-glycerol')).toEqual([
      ['glycerol-kinase', 'forward', 1],
      ...ACTIVATION_AND_FOUR,
    ])
    expect(stepList('lipid-synthesis-from-glycerol').slice(1)).toEqual(
      stepList('lipid-synthesis').slice(1),
    )
  })

  test('glyserol + 3 fettsyrer + 4 ATP + 4 H₂O → TAG + ADP + 3 AMP + 7 Pᵢ', () => {
    expect(ledger).toEqual(TAG_FROM_GLYCEROL)
    expect(graph.pathways.get('lipid-synthesis-from-glycerol')?.net).toEqual(TAG_FROM_GLYCEROL)
  })

  test('forskjellen fra veien fra DHAP er ett ATP i stedet for ett NADH', () => {
    expect(amount(ledger, 'atp') - amount(pathwayLedger(graph, 'lipid-synthesis'), 'atp')).toBe(-1)
    expect(amount(ledger, 'nadh')).toBe(0)
    expect(amount(ledger, 'dihydroxyacetone-phosphate')).toBe(0)
  })

  test('glyserolkinase er irreversibel, og merknaden sier at bare leveren har den', () => {
    expect(reaction('glycerol-kinase').reversible).toBe(false)
    const step = pathwaySteps(graph, 'lipid-synthesis-from-glycerol')[0]
    expect(step.step.note ?? '').toMatch(/Fettvevet har ikke/)
    expect(step.step.phase ?? '').toMatch(/lever/)
  })
})

/* ---------- lipolyse ---------- */

describe('lipolyse', () => {
  const pathway = graph.pathways.get('lipolysis')
  const ledger = pathwayLedger(graph, 'lipolysis')

  test('tre lipaser i rekkefølge: ATGL, hormonsensitiv lipase, monoacylglyserollipase', () => {
    expect(stepList('lipolysis')).toEqual(LIPOLYSIS.map((id) => [id, 'forward', 1]))
    expect(pathway?.topology).toBe('linear')
    expect(pathway?.per).toBe('triacylglycerol')
  })

  test('TAG + 3 H₂O → glyserol + 3 fettsyrer', () => {
    expect(ledger).toEqual(LIPOLYSIS_NET)
    expect(pathway?.net).toEqual(LIPOLYSIS_NET)
  })

  test('hvert trinn er en hydrolyse som frigjør én fettsyre, uten ATP', () => {
    for (const id of LIPOLYSIS) {
      const own = reactionLedger(reaction(id))
      expect(amount(own, 'water'), id).toBe(-1)
      expect(amount(own, 'fatty-acid'), id).toBe(1)
      expect(amount(own, 'atp'), id).toBe(0)
      expect(reaction(id).reversible, id).toBe(false)
      expect(reaction(id).compartment, id).toBe('cytosol')
    }
  })

  test('TAG → DAG → MAG → glyserol', () => {
    const mains = pathwaySteps(graph, 'lipolysis').map((s) => [
      s.substrates.map((p) => p.m),
      s.products.map((p) => p.m).filter((m) => m !== 'fatty-acid'),
    ])
    expect(mains).toEqual([
      [['triacylglycerol'], ['diacylglycerol']],
      [['diacylglycerol'], ['monoacylglycerol']],
      [['monoacylglycerol'], ['glycerol']],
    ])
  })

  test('hormonsensitiv lipase er det hastighetsbegrensende trinnet, og det eneste med det merket', () => {
    for (const id of LIPOLYSIS) {
      expect(reaction(id).flags.includes('rate-limiting'), id).toBe(
        id === 'hormone-sensitive-lipase',
      )
    }
    expect(graph.enzymes.get('hormone-sensitive-lipase-enzyme')?.name.abbr).toBe('HSL')
    // Avviket fra nyere lærebøker (ATGL) er ført i notatet.
    expect(reaction('hormone-sensitive-lipase').review.note ?? '').toMatch(/ATGL/)
  })

  test('adrenalin og glukagon aktiverer via cAMP og proteinkinase A, insulin hemmer', () => {
    const id = 'hormone-sensitive-lipase'
    expect(effectOf(id, 'adrenaline', 'covalent')).toEqual(['activates'])
    expect(effectOf(id, 'glucagon', 'covalent')).toEqual(['activates'])
    expect(effectOf(id, 'protein-kinase-a', 'covalent')).toEqual(['activates'])
    expect(effectOf(id, 'insulin', 'covalent')).toEqual(['inhibits'])
    for (const hormone of ['adrenaline', 'glucagon']) {
      const via = regulationBy(id, hormone)[0].via ?? ''
      expect(via, hormone).toMatch(/cAMP/)
      expect(via, hormone).toMatch(/proteinkinase A/)
      expect(via, hormone).toMatch(/fosforylerer/)
    }
    // Insulin virker ikke gjennom cAMP-kaskaden, men får cAMP brutt ned.
    expect(regulationBy(id, 'insulin')[0].via ?? '').toMatch(/cAMP brytes ned/)
    for (const r of reaction(id).regulation) expect(r.tissues, r.by).toEqual(['adipose'])
  })

  test('bare hormonsensitiv lipase har regulering, og ingen regulator er udefinert', () => {
    expect(reaction('adipose-triglyceride-lipase').regulation).toEqual([])
    expect(reaction('monoacylglycerol-lipase').regulation).toEqual([])
    for (const r of reaction('hormone-sensitive-lipase').regulation) {
      expect(graph.metabolites.has(r.by), r.by).toBe(true)
    }
  })

  test('produktene går videre: glyserol til glukoneogenesen i lever, fettsyrene til aktivering', () => {
    const first = (pathwayId: string) => pathwaySteps(graph, pathwayId)[0]
    expect(first('gluconeogenesis-from-glycerol').substrates.map((p) => p.m)).toEqual(['glycerol'])
    expect(first('fatty-acid-activation').substrates.map((p) => p.m)).toEqual(['fatty-acid'])
    expect(pathway?.summary ?? '').toMatch(/albumin/)
    expect(pathway?.summary ?? '').toMatch(/glukoneogenesen/)
  })

  test('lagring og lipolyse samtidig bruker bare opp ATP (leverens vei fra glyserol)', () => {
    const cycle = addLedgers(pathwayLedger(graph, 'lipid-synthesis-from-glycerol'), ledger)
    expect(cycle).toEqual({ atp: -4, water: -7, adp: 1, amp: 3, pi: 7 })
    expect(mainLeftovers(cycle)).toEqual([])
  })
})

/* ---------- glyserofosfolipider ---------- */

describe('syntese av glyserofosfolipider', () => {
  const pathway = graph.pathways.get('glycerophospholipid-synthesis')
  const ledger = pathwayLedger(graph, 'glycerophospholipid-synthesis')

  test('fire trinn fra fosfatidat til fosfatidylkolin', () => {
    expect(stepList('glycerophospholipid-synthesis')).toEqual(
      PHOSPHOLIPID.map((id) => [id, 'forward', 1]),
    )
    expect(pathway?.topology).toBe('linear')
  })

  test('fosfatidat + CTP + serin → fosfatidylkolin + PPᵢ + CMP + CO₂ (+ 2 H⁺)', () => {
    expect(ledger).toEqual(PHOSPHOLIPID_NET)
    expect(pathway?.net).toEqual(PHOSPHOLIPID_NET)
  })

  test('fosfatidat → CDP-diacylglyserol → fosfatidylserin → fosfatidyletanolamin → fosfatidylkolin', () => {
    const chain = pathwaySteps(graph, 'glycerophospholipid-synthesis').flatMap((s, i) => [
      ...(i === 0 ? s.substrates.map((p) => p.m) : []),
      ...s.products.map((p) => p.m),
    ])
    expect(chain).toEqual([
      'phosphatidic-acid',
      'cdp-diacylglycerol',
      'phosphatidylserine',
      'phosphatidylethanolamine',
      'phosphatidylcholine',
    ])
  })

  test('aktivering med CTP gir pyrofosfat, og serin bindes mens CMP frigjøres', () => {
    expect(participants('cdp-diacylglycerol-synthase')).toEqual([
      'in 1 ctp',
      'in 1 phosphatidic-acid',
      'out 1 cdp-diacylglycerol',
      'out 1 ppi',
    ])
    expect(participants('phosphatidylserine-synthase')).toEqual([
      'in 1 cdp-diacylglycerol',
      'in 1 serine',
      'out 1 cmp',
      'out 1 phosphatidylserine',
    ])
  })

  test('dekarboksyleringen frigjør CO₂, og metyleringen er merket som leverens vei til kolin', () => {
    expect(
      amount(reactionLedger(reaction('phosphatidylserine-decarboxylase')), 'carbon-dioxide'),
    ).toBe(1)
    const methylation = reaction('phosphatidylethanolamine-n-methyltransferase')
    expect(methylation.core.oneLiner).toMatch(/Tre metylgrupper/)
    expect(methylation.core.oneLiner).toMatch(/leveren/)
    expect(methylation.core.mustKnow.join(' ')).toMatch(/essensielt/)
    // Metylgiveren står ikke på lysbildet og er ikke deltaker.
    expect(methylation.review.note ?? '').toMatch(/Ikke fra forelesning/)
  })

  test('alle trinnene er i glatt ER, og enzymnavnene er merket som tillegg', () => {
    for (const id of PHOSPHOLIPID) {
      expect(reaction(id).compartment, id).toBe('er-membrane')
      expect(reaction(id).reversible, id).toBe(false)
      expect(graph.enzymes.get(`${id}-enzyme`)?.review.note ?? '', id).toMatch(
        /Ikke fra forelesning: enzymnavnet/,
      )
    }
  })

  test('sammendraget har fosfolipasene og signalveien fra PIP₂', () => {
    const summary = pathway?.summary ?? ''
    expect(summary).toMatch(/amfipatiske/)
    expect(summary).toMatch(/Fosfolipase A₂ frigjør arakidonsyre/)
    expect(summary).toMatch(/Fosfolipase C/)
    expect(summary).toMatch(/IP₃ og diacylglyserol/)
    expect(summary).toMatch(/proteinkinase C/)
  })
})

/* ---------- fettsyresyntesen ---------- */

describe('fettsyresyntesen (forelest i moduluke 15)', () => {
  const pathway = graph.pathways.get('fatty-acid-synthesis')
  const ledger = pathwayLedger(graph, 'fatty-acid-synthesis')

  test('åtte acetylgrupper ut som sitrat, sju blir til malonyl-CoA, sju runder i syntasen', () => {
    expect(stepList('fatty-acid-synthesis')).toEqual([
      ['citrate-export', 'forward', 8],
      ['atp-citrate-lyase', 'forward', 8],
      ['acetyl-coa-carboxylase', 'forward', 7],
      ['fatty-acid-synthase-priming', 'forward', 1],
      ['fatty-acid-synthase-elongation', 'forward', 7],
      ['fatty-acid-synthase-release', 'forward', 1],
    ])
    expect(pathway?.per).toBe('palmitate')
  })

  test('fra acetyl-CoA i cytosol: totalligningen for palmitat (forelesningen s. 15, med CoA, H⁺ og H₂O)', () => {
    const fromAcetylCoa = partialLedger('fatty-acid-synthesis', [
      'acetyl-coa-carboxylase',
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ])
    expect(fromAcetylCoa).toEqual(PALMITATE_FROM_ACETYL_COA)
  })

  test('fettsyresyntasen alene: 1 acetyl-CoA + 7 malonyl-CoA + 14 NADPH → palmitat + 7 CO₂', () => {
    const synthase = partialLedger('fatty-acid-synthesis', [
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ])
    expect(synthase).toEqual(SYNTHASE_ALONE)
  })

  test('regnet fra sitrat kommer 8 ATP til, og 8 oksaloacetat blir igjen i cytosol', () => {
    const expected: Ledger = {
      citrate: -8,
      oxaloacetate: 8,
      palmitate: 1,
      atp: -(7 + 8),
      adp: 7 + 8,
      pi: 7 + 8,
      nadph: -14,
      nadp: 14,
      proton: -14,
      water: 6,
    }
    expect(ledger).toEqual(expected)
    expect(pathway?.net).toEqual(expected)
    expect(mainLeftovers(ledger)).toEqual(['citrate', 'oxaloacetate', 'palmitate'])
  })

  test('16 karbon: 8 acetylgrupper à 2 karbon, og CO₂ fra karboksylasen spaltes av igjen', () => {
    expect(graph.metabolites.get('palmitate')?.carbons).toBe(16)
    expect(8 * (graph.metabolites.get('acetyl-coa')?.carbons ?? 0)).toBe(16)
    expect(
      amount(reactionLedger(reaction('acetyl-coa-carboxylase'), 'forward', 7), 'carbon-dioxide'),
    ).toBe(-7)
    expect(
      amount(
        reactionLedger(reaction('fatty-acid-synthase-elongation'), 'forward', 7),
        'carbon-dioxide',
      ),
    ).toBe(7)
    expect(amount(ledger, 'carbon-dioxide')).toBe(0)
    for (const id of ['acetyl-coa', 'malonyl-coa', 'acyl-acp', 'coa']) {
      expect(amount(ledger, id), id).toBe(0)
    }
  })

  test('acetyl-CoA-karboksylase: acetyl-CoA + CO₂ + ATP → malonyl-CoA + ADP + Pᵢ, irreversibel', () => {
    expect(participants('acetyl-coa-carboxylase')).toEqual([
      'in 1 acetyl-coa',
      'in 1 atp',
      'in 1 carbon-dioxide',
      'out 1 adp',
      'out 1 malonyl-coa',
      'out 1 pi',
    ])
    expect(reaction('acetyl-coa-carboxylase').reversible).toBe(false)
  })

  test('acetyl-CoA-karboksylase er det regulerte trinnet, og det eneste med merkene', () => {
    for (const id of FATTY_ACID_SYNTHESIS) {
      const flags = reaction(id).flags
      const isCarboxylase = id === 'acetyl-coa-carboxylase'
      expect(flags.includes('rate-limiting'), id).toBe(isCarboxylase)
      expect(flags.includes('committed'), id).toBe(isCarboxylase)
    }
    // «Commitment step» og irreversibel er forelest (s. 10, 17 og 18). Ordet
    // «hastighetsbegrensende» står ikke i forelesningen, og flagget er merket som tillegg.
    const note = reaction('acetyl-coa-carboxylase').review.note ?? ''
    expect(note).toMatch(/commitment step/)
    expect(note).toMatch(/Ikke fra forelesning: at trinnet er hastighetsbegrensende/)
  })

  test('acetyl-CoA-karboksylase har biotin (vitamin B7) som prostetisk gruppe', () => {
    const cofactors = graph.enzymes.get('acetyl-coa-carboxylase-enzyme')?.cofactors ?? []
    expect(cofactors.map((c) => [c.name.nb, c.role, c.vitamin])).toEqual([
      ['biotin', 'prosthetic-group', 'B7'],
    ])
    // Forelest: «Biotin prosthetic group» (s. 10) og biotin som vitamin B7 (s. 11).
    expect(cofactors[0].note ?? '').not.toMatch(/^Ikke fra forelesning/)
    // Samme vitamin som den andre karboksylasen i innholdet.
    const pc = graph.enzymes.get('pyruvate-carboxylase-enzyme')?.cofactors ?? []
    expect(pc.map((c) => c.vitamin)).toContain('B7')
  })

  test('syntasen bruker NADPH, ikke NADH: 2 per runde og 14 per palmitat', () => {
    const round = reactionLedger(reaction('fatty-acid-synthase-elongation'))
    expect(amount(round, 'nadph')).toBe(-2)
    expect(amount(round, 'nadp')).toBe(2)
    expect(amount(round, 'malonyl-coa')).toBe(-1)
    expect(amount(round, 'water')).toBe(1)
    expect(amount(ledger, 'nadph')).toBe(-14)
    for (const id of FATTY_ACID_SYNTHESIS) {
      const used = reaction(id).participants.map((p) => p.m)
      expect(used, id).not.toContain('nadh')
      expect(used, id).not.toContain('nad')
      expect(used, id).not.toContain('fadh2')
    }
    const nadph = graph.enzymes
      .get('fatty-acid-synthase-enzyme')
      ?.cofactors.find((c) => c.name.nb === 'NADPH')
    expect(nadph).toMatchObject({ role: 'cosubstrate', vitamin: 'B3' })
    expect(pathway?.summary ?? '').toMatch(/pentosefosfatveien/)
    expect(pathway?.summary ?? '').toMatch(/malatenzymet/)
  })

  test('én syntase gjør alle de tre delene: start, sju runder og avspalting', () => {
    for (const id of [
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ]) {
      expect(reaction(id).enzyme, id).toBe('fatty-acid-synthase-enzyme')
    }
    expect(graph.metabolites.get('acyl-acp')?.enzymeBound).toBe(true)
  })

  test('kompartment: sitrat ut av matriks, resten i cytosol, mens β-oksidasjonen går i matriks', () => {
    const exportStep = reaction('citrate-export')
    expect(exportStep.compartment).toBe('imm')
    expect(exportStep.flags).toContain('transport')
    expect(exportStep.participants.map((p) => [p.m, p.side, p.at])).toEqual([
      ['citrate', 'in', 'matrix'],
      ['citrate', 'out', 'cytosol'],
    ])
    for (const id of FATTY_ACID_SYNTHESIS.slice(1)) {
      expect(reaction(id).compartment, id).toBe('cytosol')
    }
    for (const { reaction: r } of pathwaySteps(graph, 'beta-oxidation')) {
      expect(r.compartment, r.id).toBe('matrix')
    }
  })

  test('ATP-sitratlyase: sitrat + ATP + CoA → acetyl-CoA + oksaloacetat + ADP + Pᵢ', () => {
    expect(participants('atp-citrate-lyase')).toEqual([
      'in 1 atp',
      'in 1 citrate',
      'in 1 coa',
      'out 1 acetyl-coa',
      'out 1 adp',
      'out 1 oxaloacetate',
      'out 1 pi',
    ])
    // Oksaloacetat kan ikke krysse den indre membranen, og veien tilbake er ikke lagt inn.
    expect(graph.metabolites.get('oxaloacetate')?.cannotCross).toContain('imm')
    expect(pathway?.review.note ?? '').toMatch(/Oksaloacetatet som blir igjen i cytosol/)
  })

  test('syntesen er ikke β-oksidasjonen baklengs: ingen felles reaksjoner eller enzymer', () => {
    const breakdown = pathwaySteps(graph, 'beta-oxidation')
    const breakdownReactions = breakdown.map((s) => s.reaction.id)
    const breakdownEnzymes = breakdown.map((s) => s.reaction.enzyme)
    for (const id of FATTY_ACID_SYNTHESIS) {
      expect(breakdownReactions, id).not.toContain(id)
      expect(breakdownEnzymes, id).not.toContain(reaction(id).enzyme)
    }
  })
})

describe('malonyl-CoA: bryteren mellom syntese og nedbrytning av fettsyrer', () => {
  test('malonyl-CoA lages av acetyl-CoA-karboksylase og brukes av fettsyresyntasen', () => {
    const touching = (side: 'in' | 'out') =>
      [...graph.reactions.values()]
        .filter((r) => r.participants.some((p) => p.m === 'malonyl-coa' && p.side === side))
        .map((r) => r.id)
    expect(touching('out')).toEqual(['acetyl-coa-carboxylase'])
    expect(touching('in')).toEqual(['fatty-acid-synthase-elongation'])
  })

  test('den samme malonyl-CoA hemmer CPT-I, det viktigste kontrollpunktet i β-oksidasjonen', () => {
    expect(effectOf('cpt1', 'malonyl-coa', 'allosteric')).toEqual(['inhibits'])
    expect(reaction('cpt1').flags).toContain('rate-limiting')
    // Bare CPT-I reguleres av malonyl-CoA.
    const regulated = [...graph.reactions.values()]
      .filter((r) => r.regulation.some((reg) => reg.by === 'malonyl-coa'))
      .map((r) => r.id)
    expect(regulated).toEqual(['cpt1'])
  })

  test('det står i «må kunne» for karboksylasen og i sammendraget for veien', () => {
    const mustKnow = reaction('acetyl-coa-carboxylase').core.mustKnow.join(' ')
    expect(mustKnow).toMatch(/acetyl-CoA → malonyl-CoA →\s+palmitat/)
    expect(mustKnow).toMatch(/Malonyl-CoA hemmer CPT-I/)
    expect(mustKnow).toMatch(/cytosol/)
    expect(mustKnow).toMatch(/leveren/)
    expect(mustKnow).toMatch(/mett tilstand/)
    const summary = graph.pathways.get('fatty-acid-synthesis')?.summary ?? ''
    expect(summary).toMatch(/Malonyl-CoA hemmer CPT-I/)
    expect(summary).toMatch(/acetyl-CoA → malonyl-CoA → palmitat/)
  })

  test('reguleringen av acetyl-CoA-karboksylase følger forelesningen (s. 17 og 18)', () => {
    const id = 'acetyl-coa-carboxylase'
    // Allosterisk (s. 17): sitrat aktiverer, palmitoyl-CoA (langkjedet acyl-CoA) hemmer.
    expect(effectOf(id, 'citrate', 'allosteric')).toEqual(['activates'])
    expect(effectOf(id, 'fatty-acyl-coa', 'allosteric')).toEqual(['inhibits'])
    // Kovalent (s. 18): AMPK fosforylerer og hemmer. Glukagon og adrenalin virker gjennom
    // AMPK (via AMPK-kinaser), ikke gjennom cAMP. Insulin aktiverer via en proteinfosfatase.
    expect(effectOf(id, 'amp-activated-protein-kinase', 'covalent')).toEqual(['inhibits'])
    for (const hormone of ['glucagon', 'adrenaline']) {
      const [entry] = regulationBy(id, hormone)
      expect([entry.effect, entry.mechanism, entry.through], hormone).toEqual([
        'inhibits',
        'covalent',
        'amp-activated-protein-kinase',
      ])
      expect(entry.via ?? '', hormone).toMatch(/AMPK-kinaser/)
    }
    expect(effectOf(id, 'insulin', 'covalent')).toEqual(['activates'])
    expect(regulationBy(id, 'insulin').find((r) => r.mechanism === 'covalent')?.via).toMatch(
      /proteinfosfatase/,
    )
    // Enzymmengden (s. 18): insulin øker den.
    expect(effectOf(id, 'insulin', 'induction')).toEqual(['activates'])
    // Alt dette er forelest, og ingen av reguleringene er merket som tillegg. cAMP og
    // proteinkinase A står ikke i forelesningen og er bare nevnt som tillegg i notatet.
    for (const regulation of reaction(id).regulation) {
      expect(regulation.note, regulation.by).not.toMatch(/Ikke fra forelesning/)
      expect(regulation.via ?? '', regulation.by).not.toMatch(/cAMP/)
    }
    expect(reaction(id).review.note ?? '').toMatch(
      /Ikke fra forelesning: at glukagon og adrenalin også virker gjennom cAMP/,
    )
    expect(graph.metabolites.get('amp-activated-protein-kinase')?.kind).toBe('signal')
    // Insulin på sitratlyasen står bare i en figur, uten mekanisme: i teksten, ikke som
    // regulering.
    expect(reaction('atp-citrate-lyase').regulation).toEqual([])
    expect(reaction('atp-citrate-lyase').explanation ?? '').toMatch(/insulin aktiverer/)
  })

  test('trinnene viser først til forelesningen om fettsyresyntese, og det som ikke står der, er merket', () => {
    for (const id of FATTY_ACID_SYNTHESIS) {
      expect(reaction(id).review.sources[0]?.source, id).toBe(FA_LECTURE)
    }
    const note = (id: string) => (reaction(id).review.note ?? '').replace(/\s+/g, ' ')
    expect(note('citrate-export')).toMatch(
      /Ikke fra forelesning: navnet på transportøren, og at den bytter sitrat mot malat/,
    )
    expect(note('atp-citrate-lyase')).toMatch(
      /Ikke fra forelesning:[^.]*hvordan oksaloacetatet kommer tilbake/,
    )
    expect(note('acetyl-coa-carboxylase')).toMatch(
      /Ikke fra forelesning: at trinnet er hastighetsbegrensende/,
    )
    // Delreaksjonene, regnskapet per runde og avspaltingen er forelest (s. 8 og 12–15).
    for (const id of [
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ]) {
      expect(note(id), id).not.toMatch(/Ikke fra forelesning/)
    }
    const pathway = graph.pathways.get('fatty-acid-synthesis')
    const pathwayNote = (pathway?.review.note ?? '').replace(/\s+/g, ' ')
    expect(pathwayNote).not.toMatch(/^Ikke fra forelesning/)
    expect(pathwayNote).toMatch(/Ikke fra forelesning: at det reduseres til malat/)
    expect(pathway?.review.sources[0]?.source).toBe(FA_LECTURE)
    // Reguleringen i veien følger s. 17–18 og er ikke lenger merket som tillegg.
    const regulationSummary = (pathway?.regulationSummary ?? '').replace(/\s+/g, ' ')
    expect(regulationSummary).not.toMatch(/Ikke fra forelesning/)
    for (const word of [
      /commitment step/,
      /sitrat aktiverer/,
      /adrenalin/,
      /proteinfosfatase/,
      /lavkalori- eller fettrik kost/,
      /sitratlyasen/,
    ]) {
      expect(regulationSummary).toMatch(word)
    }
    // Enzymene: det som er forelest, er ikke lenger merket. Det som ikke er det, er merket.
    const fas = graph.enzymes.get('fatty-acid-synthase-enzyme')
    // Fosfopantetein står i tabellen på s. 21, men ikke at den kommer fra vitamin B5. Kortet
    // sier «fra vitamin B5», så notatet begynner fortsatt med merket.
    const ppant = (fas?.cofactors.find((c) => c.name.nb === 'fosfopantetein')?.note ?? '').replace(
      /\s+/g,
      ' ',
    )
    expect(ppant).toMatch(/^Ikke fra forelesning: at armen er laget av pantotensyre/)
    expect(ppant).toMatch(/bærere med fosfopantetein/)
    expect(fas?.review.sources[0]?.source).toBe(FA_LECTURE)
    const acc = graph.enzymes.get('acetyl-coa-carboxylase-enzyme')
    expect(acc?.review.note ?? '').toMatch(/Ikke fra forelesning: forkortelsen ACC/)
    expect(acc?.review.sources[0]?.source).toBe(FA_LECTURE)
  })

  test('regnskapsspørsmålet bruker tallene som regnes ut fra trinnene', () => {
    // Forelesningens tall (s. 15) er de samme som utregningen fra acetyl-CoA i cytosol.
    // Spørsmålet skriver dem i stikkordene, og her kontrolleres de mot støkiometrien.
    const { content } = loadQuiz()
    const question = content.questions.find((q) => q.id === 'q-palmitate-synthesis-balance')
    if (!question) throw new Error('q-palmitate-synthesis-balance finnes ikke')
    const text = question.keywords.map((k) => k.text).join(' | ')
    const fromAcetylCoa = partialLedger('fatty-acid-synthesis', [
      'acetyl-coa-carboxylase',
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ])
    const rounds = pathwaySteps(graph, 'fatty-acid-synthesis').find(
      (s) => s.reaction.id === 'fatty-acid-synthase-elongation',
    )?.step.times
    const malonyl = pathwaySteps(graph, 'fatty-acid-synthesis').find(
      (s) => s.reaction.id === 'acetyl-coa-carboxylase',
    )?.step.times
    expect(text).toContain(`${rounds} runder`)
    expect(text).toContain(`${malonyl} malonyl-CoA`)
    expect(text).toContain(`${-amount(fromAcetylCoa, 'acetyl-coa')} acetyl-CoA`)
    expect(text).toContain(`${-amount(fromAcetylCoa, 'atp')} ATP`)
    expect(text).toContain(`${-amount(fromAcetylCoa, 'nadph')} NADPH`)
  })

  /** Tallord slik teksten skriver dem (én/ett for 1, sju for 7). */
  const WORDS: Record<number, readonly string[]> = { 1: ['én', 'ett'], 7: ['sju'] }
  const spelled = (n: number) => WORDS[n] ?? [String(n)]
  const timesOf = (reactionId: string) => {
    const step = pathwaySteps(graph, 'fatty-acid-synthesis').find(
      (s) => s.reaction.id === reactionId,
    )
    if (!step) throw new Error(`${reactionId} er ikke et trinn i fettsyresyntesen`)
    return step.step.times
  }
  const oneLine = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ')

  test('sammendraget for fettsyresyntesen bruker tallene som regnes ut fra trinnene', () => {
    const summary = oneLine(graph.pathways.get('fatty-acid-synthesis')?.summary)
    const fromAcetylCoa = partialLedger('fatty-acid-synthesis', [
      'acetyl-coa-carboxylase',
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ])
    // «8 acetyl-CoA, 7 ATP og 14 NADPH per palmitat» (forelesningen s. 15).
    expect(summary).toContain(
      `${-amount(fromAcetylCoa, 'acetyl-coa')} acetyl-CoA, ${-amount(fromAcetylCoa, 'atp')} ATP og ${-amount(fromAcetylCoa, 'nadph')} NADPH per palmitat`,
    )
    // «av én acetyl-CoA og sju malonyl-CoA i sju runder».
    const primer = spelled(timesOf('fatty-acid-synthase-priming'))
    const malonyl = spelled(timesOf('acetyl-coa-carboxylase'))
    const rounds = spelled(timesOf('fatty-acid-synthase-elongation'))
    const phrase = primer.flatMap((p) =>
      malonyl.flatMap((m) =>
        rounds.map((r) => `${p} acetyl-CoA og ${m} malonyl-CoA i ${r} runder`),
      ),
    )
    expect(
      phrase.some((p) => summary.includes(p)),
      phrase.join(' | '),
    ).toBe(true)
    // «ett ATP per sitrat» for ATP-sitratlyase, og forskjellen mellom de to regnskapene.
    const lyase = reactionLedger(reaction('atp-citrate-lyase'), 'forward', 1)
    expect(lyase.citrate).toBe(-1)
    const perCitrate = spelled(-amount(lyase, 'atp'))
    expect(perCitrate.some((w) => summary.includes(`${w} ATP per sitrat`))).toBe(true)
    const whole = pathwayLedger(graph, 'fatty-acid-synthesis')
    expect(-amount(whole, 'atp')).toBe(
      -amount(fromAcetylCoa, 'atp') - amount(lyase, 'atp') * timesOf('atp-citrate-lyase'),
    )
  })

  test('forlengelsestrinnet: «2 NADPH per runde, altså 14 NADPH» regnes ut fra trinnet', () => {
    const elongation = reaction('fatty-acid-synthase-elongation')
    const perRound = -amount(reactionLedger(elongation, 'forward', 1), 'nadph')
    const total = perRound * timesOf('fatty-acid-synthase-elongation')
    const mustKnow = elongation.core?.mustKnow.map(oneLine) ?? []
    const line = mustKnow.find((m) => m.includes('NADPH per palmitat'))
    expect(line).toBeDefined()
    expect(line).toContain(`Hver runde koster ${perRound} NADPH, altså ${total} NADPH per palmitat`)
  })
})
