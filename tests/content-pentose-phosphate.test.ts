// Fasittester for pentosefosfatveien (content/*/pentose-phosphate.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, etter forelesningen
// «Pentosfosfatshunten» (moduluke 14), slik at en feil i en reaksjon, et glemt `times`
// eller en reaksjon som er snudd blir fanget. Selve regnskapet regnes alltid ut fra
// støkiometrien, aldri fra `net` i veien.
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
  reactionsOfEnzyme,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction, Regulation } from '../src/model/schema'
import { getStructure } from '../src/structure/load'

const { graph, problems } = loadGraph()

/* ---------- fasit ---------- */

const LECTURE = 'lecture-pentose-phosphate-pathway'

/** Fase 1, i rekkefølge. */
const OXIDATIVE = [
  'glucose-6-phosphate-dehydrogenase',
  'lactonase',
  '6-phosphogluconate-dehydrogenase',
]

/** Fase 2, i rekkefølge. */
const NON_OXIDATIVE = [
  'ribose-5-phosphate-isomerase',
  'ribulose-5-phosphate-epimerase',
  'transketolase-1',
  'transaldolase',
  'transketolase-2',
]

const OWN_REACTIONS = [...OXIDATIVE, ...NON_OXIDATIVE]

const OWN_ENZYMES = [
  'glucose-6-phosphate-dehydrogenase-enzyme',
  'lactonase-enzyme',
  '6-phosphogluconate-dehydrogenase-enzyme',
  'ribose-5-phosphate-isomerase-enzyme',
  'ribulose-5-phosphate-epimerase-enzyme',
  'transketolase-enzyme',
  'transaldolase-enzyme',
]

const OXIDATIVE_PHASE = 'pentose-phosphate-oxidative-phase'
const NON_OXIDATIVE_PHASE = 'pentose-phosphate-non-oxidative-phase'
const WHOLE = 'pentose-phosphate-pathway'
const OWN_PATHWAYS = [OXIDATIVE_PHASE, NON_OXIDATIVE_PHASE, WHOLE]

/** Nye metabolitter med antall karbon. Id-ene deles med strukturformlene i structures/. */
const NEW_SUGARS: Record<string, number> = {
  '6-phosphogluconolactone': 6,
  '6-phosphogluconate': 6,
  'ribulose-5-phosphate': 5,
  'ribose-5-phosphate': 5,
  'xylulose-5-phosphate': 5,
  'sedoheptulose-7-phosphate': 7,
  'erythrose-4-phosphate': 4,
}

const OWN_METABOLITES = [
  ...Object.keys(NEW_SUGARS),
  'nadp',
  'nadph',
  'glutathione',
  'glutathione-disulfide',
]

const OWN_FILES = [
  'content/reactions/pentose-phosphate.yaml',
  'content/enzymes/pentose-phosphate.yaml',
  'content/pathways/pentose-phosphate.yaml',
  'content/metabolites/pentose-phosphate.yaml',
]

/**
 * Foreleserens ligning for fase 1 (s. 9):
 * glukose-6-fosfat + 2 NADP⁺ + H₂O → ribulose-5-fosfat + 2 NADPH + 2 H⁺ + CO₂
 */
const LECTURE_PHASE_1: Ledger = {
  'glucose-6-phosphate': -1,
  nadp: -2,
  water: -1,
  'ribulose-5-phosphate': 1,
  nadph: 2,
  proton: 2,
  'carbon-dioxide': 1,
}

/**
 * Foreleserens ligning for fase 2 (s. 9):
 * 3 ribulose-5-fosfat (C5) → 2 fruktose-6-fosfat (C6) + glyseraldehyd-3-fosfat (C3)
 */
const LECTURE_PHASE_2: Ledger = {
  'ribulose-5-phosphate': -3,
  'fructose-6-phosphate': 2,
  'glyceraldehyde-3-phosphate': 1,
}

/**
 * Foreleserens totalligning (s. 9):
 * 3 glukose-6-fosfat + 6 NADP⁺ + 3 H₂O
 *   → 2 fruktose-6-fosfat + glyseraldehyd-3-fosfat + 6 NADPH + 6 H⁺ + 3 CO₂
 */
const LECTURE_TOTAL: Ledger = {
  'glucose-6-phosphate': -3,
  nadp: -6,
  water: -3,
  'fructose-6-phosphate': 2,
  'glyceraldehyde-3-phosphate': 1,
  nadph: 6,
  proton: 6,
  'carbon-dioxide': 3,
}

/** Energibærere som ikke skal forekomme noe sted i veien («No ATP consumed or produced»). */
const ENERGY_CARRIERS = ['atp', 'adp', 'amp', 'gtp', 'gdp', 'utp', 'udp', 'pi', 'ppi']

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

function perStep(pathwayId: string, metaboliteId: string): number[] {
  return pathwaySteps(graph, pathwayId).map((s) =>
    amount(reactionLedger(s.reaction, s.step.dir, s.step.times), metaboliteId),
  )
}

function regulationBy(reactionId: string, by: string): Regulation[] {
  return reaction(reactionId).regulation.filter((r) => r.by === by)
}

/** Stoffer med kind `main` som står igjen i et regnskap. */
function mainLeftovers(ledger: Ledger): string[] {
  return Object.keys(ledger).filter((id) => graph.metabolites.get(id)?.kind === 'main')
}

/** Antall karbon i hovedstoffene på hver side, f.eks. [[5, 5], [3, 7]]. */
function carbonShape(reactionId: string): [number[], number[]] {
  const side = (which: 'in' | 'out') =>
    reaction(reactionId)
      .participants.filter((p) => p.side === which && p.role === 'main')
      .flatMap((p) => Array<number>(p.n).fill(graph.metabolites.get(p.m)?.carbons ?? NaN))
      .sort((a, b) => a - b)
  return [side('in'), side('out')]
}

/** All tekst i en innføring, for kontroll av ordbruk. */
function textOf(entry: unknown): string {
  return JSON.stringify(entry)
}

/* ---------- validering ---------- */

describe('pentosefosfatveien: innholdet er gyldig', () => {
  test('ingen valideringsproblemer for områdets innføringer', () => {
    const entities = new Set([
      ...OWN_REACTIONS.map((id) => `reaction:${id}`),
      ...OWN_ENZYMES.map((id) => `enzyme:${id}`),
      ...OWN_PATHWAYS.map((id) => `pathway:${id}`),
      ...OWN_METABOLITES.map((id) => `metabolite:${id}`),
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
    for (const id of OWN_METABOLITES) expect(graph.metabolites.has(id), id).toBe(true)
  })

  test('områdets filer inneholder akkurat disse innføringene', () => {
    const inFile = (file: string, kind: string) =>
      [...graph.origins.values()]
        .filter((o) => o.file === file && o.kind === kind)
        .map((o) => o.id)
        .sort()
    expect(inFile(OWN_FILES[0], 'reaction')).toEqual([...OWN_REACTIONS].sort())
    expect(inFile(OWN_FILES[1], 'enzyme')).toEqual([...OWN_ENZYMES].sort())
    expect(inFile(OWN_FILES[2], 'pathway')).toEqual([...OWN_PATHWAYS].sort())
    expect(inFile(OWN_FILES[3], 'metabolite')).toEqual([...OWN_METABOLITES].sort())
  })

  test('veiene er tegnet på kartet (active), hver med sin layoutfil', () => {
    // Tegningen er testet for seg i tests/layout-pentose-phosphate.test.ts.
    for (const id of OWN_PATHWAYS) expect(graph.pathways.get(id)?.status, id).toBe('active')
    for (const id of OWN_PATHWAYS) expect(graph.layout.pathways.has(id), id).toBe(true)
  })

  test('ingenting er satt til «sjekket»', () => {
    for (const id of OWN_REACTIONS) {
      expect(graph.reactions.get(id)?.review.status, id).toBe('draft')
      expect(graph.reactions.get(id)?.structureChange?.review.status ?? 'draft', id).toBe('draft')
    }
    for (const id of OWN_ENZYMES) expect(graph.enzymes.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_PATHWAYS) expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_METABOLITES) {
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
  })

  test('enzymer, veier og metabolitter viser til en side i forelesningen', () => {
    const reviews = [
      ...OWN_ENZYMES.map((id) => [id, graph.enzymes.get(id)?.review] as const),
      ...OWN_PATHWAYS.map((id) => [id, graph.pathways.get(id)?.review] as const),
      ...OWN_METABOLITES.map((id) => [id, graph.metabolites.get(id)?.review] as const),
    ]
    for (const [id, review] of reviews) {
      const lecture = review?.sources.filter((s) => s.source === LECTURE) ?? []
      expect(lecture.length, `${id}: kilde`).toBe(1)
      expect(lecture[0].loc, `${id}: side`).toMatch(/^s\. \d/)
    }
  })

  test('forelesningen er lagt inn som kilde, med moduluke 14', () => {
    const source = graph.sources.get(LECTURE)
    expect(source?.kind).toBe('lecture')
    expect(source?.citation).toContain('Pentose Phosphate Pathway')
    expect(source?.citation).toContain('moduluke 14')
    expect(source?.short).toMatch(/, moduluke 14$/)
  })

  test('teksten sier «moduluke», aldri bare «uke»', () => {
    const entries = [
      ...OWN_REACTIONS.map((id) => graph.reactions.get(id)),
      ...OWN_ENZYMES.map((id) => graph.enzymes.get(id)),
      ...OWN_PATHWAYS.map((id) => graph.pathways.get(id)),
      ...OWN_METABOLITES.map((id) => graph.metabolites.get(id)),
    ]
    for (const entry of entries) expect(textOf(entry)).not.toMatch(/\buke \d/i)
  })
})

/* ---------- fase 1: trinn ---------- */

describe('oksidativ fase: trinn', () => {
  const steps = pathwaySteps(graph, OXIDATIVE_PHASE)
  const pathway = graph.pathways.get(OXIDATIVE_PHASE)

  test('tre trinn i riktig rekkefølge, én gang hver', () => {
    expect(stepList(OXIDATIVE_PHASE)).toEqual(OXIDATIVE.map((id) => [id, 'forward', 1]))
  })

  test('lineær vei regnet per glukose-6-fosfat, i cytosol', () => {
    expect(pathway?.topology ?? 'linear').toBe('linear')
    expect(pathway?.per).toBe('glucose-6-phosphate')
    expect(pathway?.compartments).toEqual(['cytosol'])
    expect(steps.map((s) => s.reaction.compartment)).toEqual(['cytosol', 'cytosol', 'cytosol'])
  })

  test('hovedstoffene kommer i riktig rekkefølge', () => {
    expect(pathwayMetabolites(graph, OXIDATIVE_PHASE)).toEqual([
      'glucose-6-phosphate',
      '6-phosphogluconolactone',
      '6-phosphogluconate',
      'ribulose-5-phosphate',
    ])
  })

  test('hele fasen er irreversibel, slik foreleseren sier («Phase 1: irreversible»)', () => {
    for (const id of OXIDATIVE) expect(reaction(id).reversible, id).toBe(false)
  })

  test('avviket mellom foreleserens ord og likevektspilene i figuren er ført i notatet', () => {
    for (const id of OXIDATIVE) {
      expect(reaction(id).review.note, id).toMatch(/likevektspiler/)
    }
    expect(pathway?.review.note).toMatch(/likevektspiler/)
  })

  test('hvert trinn har et enzym, og de tre enzymene er ulike', () => {
    const enzymes = steps.map((s) => s.enzyme?.id)
    expect(enzymes).toEqual(OWN_ENZYMES.slice(0, 3))
  })

  test('siste trinn er en oksidativ dekarboksylering, og bare det', () => {
    const flagged = OWN_REACTIONS.filter((id) =>
      reaction(id).flags.includes('oxidative-decarboxylation'),
    )
    expect(flagged).toEqual(['6-phosphogluconate-dehydrogenase'])
  })
})

/* ---------- fase 1: regnskap ---------- */

describe('oksidativ fase: regnskap regnet ut fra støkiometrien', () => {
  const net = pathwayLedger(graph, OXIDATIVE_PHASE)

  test('summen er foreleserens ligning for fase 1', () => {
    expect(net).toEqual(LECTURE_PHASE_1)
    expect(graph.pathways.get(OXIDATIVE_PHASE)?.net).toEqual(LECTURE_PHASE_1)
  })

  test('2 NADPH per glukose-6-fosfat: ett i trinn 1 og ett i trinn 3', () => {
    expect(perStep(OXIDATIVE_PHASE, 'nadph')).toEqual([1, 0, 1])
    expect(perStep(OXIDATIVE_PHASE, 'nadp')).toEqual([-1, 0, -1])
    expect(amount(net, 'nadph')).toBe(2)
  })

  test('CO₂ spaltes av i trinn 3, og vann brukes i trinn 2', () => {
    expect(perStep(OXIDATIVE_PHASE, 'carbon-dioxide')).toEqual([0, 0, 1])
    expect(perStep(OXIDATIVE_PHASE, 'water')).toEqual([0, -1, 0])
  })

  test('2 H⁺: ett fra dehydrogenasen i trinn 1 og ett fra laktonasen, som i figuren på s. 10', () => {
    expect(perStep(OXIDATIVE_PHASE, 'proton')).toEqual([1, 1, 0])
  })

  test('en heksose (6 C) blir til en pentose (5 C) og CO₂ (1 C)', () => {
    expect(mainLeftovers(net).sort()).toEqual(['glucose-6-phosphate', 'ribulose-5-phosphate'])
    expect(graph.metabolites.get('glucose-6-phosphate')?.carbons).toBe(6)
    expect(graph.metabolites.get('ribulose-5-phosphate')?.carbons).toBe(5)
    expect(graph.metabolites.get('carbon-dioxide')?.carbons).toBe(1)
  })

  test('elektronene går til NADP⁺, ikke til NAD⁺ eller FAD', () => {
    for (const id of OWN_REACTIONS) {
      const used = reaction(id).participants.map((p) => p.m)
      for (const other of ['nad', 'nadh', 'fad', 'fadh2']) expect(used, id).not.toContain(other)
    }
  })
})

/* ---------- regulering ---------- */

describe('pentosefosfatveien: regulering', () => {
  test('glukose-6-fosfat-dehydrogenase er det eneste hastighetsbegrensende trinnet', () => {
    const flagged = OWN_REACTIONS.filter((id) => reaction(id).flags.includes('rate-limiting'))
    expect(flagged).toEqual(['glucose-6-phosphate-dehydrogenase'])
    for (const pathwayId of OWN_PATHWAYS) {
      const inPathway = pathwaySteps(graph, pathwayId)
        .filter((s) => s.reaction.flags.includes('rate-limiting'))
        .map((s) => s.reaction.id)
      const expected =
        pathwayId === NON_OXIDATIVE_PHASE ? [] : ['glucose-6-phosphate-dehydrogenase']
      expect(inPathway, pathwayId).toEqual(expected)
    }
  })

  test('forholdet NADPH/NADP⁺ styrer enzymet: NADPH hemmer, NADP⁺ aktiverer', () => {
    const effects = (by: string) =>
      regulationBy('glucose-6-phosphate-dehydrogenase', by).map((r) => r.effect)
    expect(effects('nadph')).toEqual(['inhibits'])
    expect(effects('nadp')).toEqual(['activates'])
  })

  test('ingen annen regulering er lagt inn: forelesningen nevner ingen hormoner', () => {
    const regulators = reaction('glucose-6-phosphate-dehydrogenase')
      .regulation.map((r) => r.by)
      .sort()
    expect(regulators).toEqual(['nadp', 'nadph'])
    for (const id of OWN_REACTIONS.slice(1)) expect(reaction(id).regulation, id).toEqual([])
  })

  test('«må kunne» på første trinn dekker det eksamen spør om', () => {
    const text = reaction('glucose-6-phosphate-dehydrogenase').core.mustKnow.join(' ')
    expect(text).toMatch(/hastighetsbegrensende/)
    expect(text).toMatch(/NADPH\/NADP⁺/)
    expect(text).toMatch(/cytosol/)
    expect(text).toMatch(/verken bruker eller danner ATP/)
    expect(text).toMatch(/ribose-5-fosfat/)
    expect(text).toMatch(/[Rr]øde blodceller/)
    expect(text).toMatch(/glutation/)
  })

  test('to eksempler på bruk av NADPH står i «må kunne» på trinnet som fullfører fasen', () => {
    const text = reaction('6-phosphogluconate-dehydrogenase').core.mustKnow.join(' ')
    expect(text).toMatch(/fettsyrer/)
    expect(text).toMatch(/glutationreduktase/)
  })
})

/* ---------- fase 2 ---------- */

describe('ikke-oksidativ fase', () => {
  const pathway = graph.pathways.get(NON_OXIDATIVE_PHASE)
  const net = pathwayLedger(graph, NON_OXIDATIVE_PHASE)

  test('fem trinn: isomerase, epimerase to ganger, transketolase, transaldolase, transketolase', () => {
    expect(stepList(NON_OXIDATIVE_PHASE)).toEqual([
      ['ribose-5-phosphate-isomerase', 'forward', 1],
      ['ribulose-5-phosphate-epimerase', 'forward', 2],
      ['transketolase-1', 'forward', 1],
      ['transaldolase', 'forward', 1],
      ['transketolase-2', 'forward', 1],
    ])
  })

  test('forgrenet vei i cytosol, uten `per` (regnskapet gjelder tre ribulose-5-fosfat)', () => {
    expect(pathway?.topology).toBe('branched')
    expect(pathway?.per).toBeUndefined()
    expect(pathway?.compartments).toEqual(['cytosol'])
    for (const id of NON_OXIDATIVE) expect(reaction(id).compartment, id).toBe('cytosol')
  })

  test('hele fasen er reversibel («Phase 2: reversible»)', () => {
    for (const id of NON_OXIDATIVE) expect(reaction(id).reversible, id).toBe(true)
  })

  test('summen er foreleserens ligning for fase 2', () => {
    expect(net).toEqual(LECTURE_PHASE_2)
    expect(pathway?.net).toEqual(LECTURE_PHASE_2)
  })

  test('fasen flytter bare karbon: ingen kofaktorer, ingen CO₂, ingen NADPH', () => {
    for (const id of NON_OXIDATIVE) {
      expect(
        reaction(id).participants.every((p) => p.role === 'main'),
        id,
      ).toBe(true)
    }
  })

  test('karbonregnskapet i de tre reaksjonene som kobler veien til glykolysen', () => {
    // C5 + C5 ⇄ C3 + C7, C3 + C7 ⇄ C4 + C6, C4 + C5 ⇄ C6 + C3 (s. 12)
    expect(carbonShape('transketolase-1')).toEqual([
      [5, 5],
      [3, 7],
    ])
    expect(carbonShape('transaldolase')).toEqual([
      [3, 7],
      [4, 6],
    ])
    expect(carbonShape('transketolase-2')).toEqual([
      [4, 5],
      [3, 6],
    ])
    expect(carbonShape('ribose-5-phosphate-isomerase')).toEqual([[5], [5]])
    expect(carbonShape('ribulose-5-phosphate-epimerase')).toEqual([[5], [5]])
  })

  test('3 × C5 = 2 × C6 + C3, og ingen mellomprodukter blir til overs', () => {
    expect(mainLeftovers(net).sort()).toEqual([
      'fructose-6-phosphate',
      'glyceraldehyde-3-phosphate',
      'ribulose-5-phosphate',
    ])
    for (const id of [
      'ribose-5-phosphate',
      'xylulose-5-phosphate',
      'sedoheptulose-7-phosphate',
      'erythrose-4-phosphate',
    ]) {
      expect(amount(net, id), id).toBe(0)
    }
    const carbons = Object.entries(net).reduce(
      (sum, [id, n]) => sum + n * (graph.metabolites.get(id)?.carbons ?? NaN),
      0,
    )
    expect(carbons).toBe(0)
  })

  test('xylulose-5-fosfat brukes i begge transketolasereaksjonene, ribose-5-fosfat i den første', () => {
    expect(perStep(NON_OXIDATIVE_PHASE, 'xylulose-5-phosphate')).toEqual([0, 2, -1, 0, -1])
    expect(perStep(NON_OXIDATIVE_PHASE, 'ribose-5-phosphate')).toEqual([1, 0, -1, 0, 0])
    expect(perStep(NON_OXIDATIVE_PHASE, 'sedoheptulose-7-phosphate')).toEqual([0, 0, 1, -1, 0])
    expect(perStep(NON_OXIDATIVE_PHASE, 'erythrose-4-phosphate')).toEqual([0, 0, 0, 1, -1])
  })

  test('produktene er glykolysens egne metabolitter, ikke kopier', () => {
    const glycolysis = pathwayMetabolites(graph, 'glycolysis')
    expect(glycolysis).toEqual(
      expect.arrayContaining(['fructose-6-phosphate', 'glyceraldehyde-3-phosphate']),
    )
    expect(perStep(NON_OXIDATIVE_PHASE, 'fructose-6-phosphate')).toEqual([0, 0, 0, 1, 1])
    expect(perStep(NON_OXIDATIVE_PHASE, 'glyceraldehyde-3-phosphate')).toEqual([0, 0, 1, -1, 1])
  })

  test('transketolase er ett enzym med to reaksjoner, og trenger TPP fra vitamin B1', () => {
    expect(reactionsOfEnzyme(graph, 'transketolase-enzyme').map((r) => r.id)).toEqual([
      'transketolase-1',
      'transketolase-2',
    ])
    const cofactors = graph.enzymes.get('transketolase-enzyme')?.cofactors ?? []
    expect(cofactors).toHaveLength(1)
    expect(cofactors[0].name.abbr).toBe('TPP')
    expect(cofactors[0].name.en).toBe('thiamine pyrophosphate')
    expect(cofactors[0].vitamin).toBe('B1')
    // Forelesningen nevner ingen kofaktor, så dette er merket som tillegg.
    expect(cofactors[0].note).toMatch(/^Ikke fra forelesning/)
  })

  test('transaldolase har ingen kofaktor', () => {
    expect(graph.enzymes.get('transaldolase-enzyme')?.cofactors).toEqual([])
    expect(reactionsOfEnzyme(graph, 'transaldolase-enzyme').map((r) => r.id)).toEqual([
      'transaldolase',
    ])
  })
})

/* ---------- hele veien ---------- */

describe('hele pentosefosfatveien: foreleserens totalligning', () => {
  const pathway = graph.pathways.get(WHOLE)
  const net = pathwayLedger(graph, WHOLE)

  test('fase 1 tre ganger, så fase 2', () => {
    expect(stepList(WHOLE)).toEqual([
      ['glucose-6-phosphate-dehydrogenase', 'forward', 3],
      ['lactonase', 'forward', 3],
      ['6-phosphogluconate-dehydrogenase', 'forward', 3],
      ...stepList(NON_OXIDATIVE_PHASE),
    ])
  })

  test('forgrenet vei i cytosol, uten `per` (regnskapet gjelder tre glukose-6-fosfat)', () => {
    expect(pathway?.topology).toBe('branched')
    expect(pathway?.per).toBeUndefined()
    expect(pathway?.compartments).toEqual(['cytosol'])
  })

  test('summen er foreleserens totalligning', () => {
    expect(net).toEqual(LECTURE_TOTAL)
    expect(pathway?.net).toEqual(LECTURE_TOTAL)
  })

  test('totalen er tre ganger fase 1 pluss fase 2', () => {
    const phases = addLedgers(
      scaleLedger(pathwayLedger(graph, OXIDATIVE_PHASE), 3),
      pathwayLedger(graph, NON_OXIDATIVE_PHASE),
    )
    expect(net).toEqual(phases)
    expect(addLedgers(scaleLedger(LECTURE_PHASE_1, 3), LECTURE_PHASE_2)).toEqual(LECTURE_TOTAL)
  })

  test('6 NADPH og 3 CO₂ per tre glukose-6-fosfat', () => {
    expect(amount(net, 'nadph')).toBe(6)
    expect(amount(net, 'carbon-dioxide')).toBe(3)
    expect(amount(net, 'proton')).toBe(6)
  })

  test('18 karbon inn og 18 ut: 3 × C6 = 2 × C6 + C3 + 3 × C1', () => {
    expect(mainLeftovers(net).sort()).toEqual([
      'fructose-6-phosphate',
      'glucose-6-phosphate',
      'glyceraldehyde-3-phosphate',
    ])
    const carbons = Object.entries(net).reduce((sum, [id, n]) => {
      const metabolite = graph.metabolites.get(id)
      // NADP⁺/NADPH, vann og H⁺ telles ikke i karbonregnskapet.
      if (!metabolite || metabolite.carbons === undefined || metabolite.pairedWith) return sum
      return sum + n * metabolite.carbons
    }, 0)
    expect(carbons).toBe(0)
  })

  test('alle de åtte reaksjonene brukes av hele veien og av sin egen fase', () => {
    // Samme reaksjonsinnføring i fasen og i hele veien, ikke en kopi. En senere vei kan
    // gjerne bruke reaksjonene i tillegg.
    for (const id of OXIDATIVE) {
      const used = pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
      expect(used, id).toEqual(expect.arrayContaining([OXIDATIVE_PHASE, WHOLE]))
      expect(used, id).not.toContain(NON_OXIDATIVE_PHASE)
    }
    for (const id of NON_OXIDATIVE) {
      const used = pathwaysOfReaction(graph, id).map((hit) => hit.pathway.id)
      expect(used, id).toEqual(expect.arrayContaining([NON_OXIDATIVE_PHASE, WHOLE]))
      expect(used, id).not.toContain(OXIDATIVE_PHASE)
    }
  })
})

/* ---------- ingen ATP ---------- */

describe('pentosefosfatveien: «No ATP consumed or produced»', () => {
  test('ingen reaksjon har ATP, ADP eller en annen energibærer som deltaker', () => {
    for (const id of OWN_REACTIONS) {
      const used = reaction(id).participants.map((p) => p.m)
      for (const carrier of ENERGY_CARRIERS)
        expect(used, `${id}: ${carrier}`).not.toContain(carrier)
    }
  })

  test('ingen av de tre regnskapene inneholder en energibærer', () => {
    for (const pathwayId of OWN_PATHWAYS) {
      const net = pathwayLedger(graph, pathwayId)
      for (const carrier of ENERGY_CARRIERS) expect(amount(net, carrier), pathwayId).toBe(0)
    }
  })

  test('ingen substratnivåfosforylering', () => {
    for (const id of OWN_REACTIONS) {
      expect(reaction(id).flags, id).not.toContain('substrate-level-phosphorylation')
    }
  })
})

/* ---------- metabolitter ---------- */

describe('pentosefosfatveien: metabolitter', () => {
  test('de sju nye sukkerfosfatene har riktig antall karbon', () => {
    for (const [id, carbons] of Object.entries(NEW_SUGARS)) {
      const metabolite = graph.metabolites.get(id)
      expect(metabolite?.kind, id).toBe('main')
      expect(metabolite?.carbons, id).toBe(carbons)
    }
  })

  test('NADP⁺ og NADPH er et konservert par, tegnet som redoksbue', () => {
    const nadp = graph.metabolites.get('nadp')
    const nadph = graph.metabolites.get('nadph')
    expect(nadp?.pairedWith).toBe('nadph')
    expect(nadph?.pairedWith).toBe('nadp')
    for (const m of [nadp, nadph]) {
      expect(m?.kind).toBe('currency')
      expect(m?.arc).toBe('redox')
    }
    // Paret går opp i hver reaksjon: ett NADPH dannet per NADP⁺ brukt.
    for (const id of OWN_REACTIONS) {
      const ledger = reactionLedger(reaction(id))
      expect(amount(ledger, 'nadp') + amount(ledger, 'nadph'), id).toBe(0)
    }
  })

  test('NADPH og NAD-paret er ulike stoffer', () => {
    expect(graph.metabolites.get('nad')?.pairedWith).toBe('nadh')
    expect(graph.metabolites.get('nadh')?.pairedWith).toBe('nad')
  })

  test('glutation finnes i redusert og oksidert form, med foreleserens to ligninger', () => {
    const reduced = graph.metabolites.get('glutathione')
    const oxidized = graph.metabolites.get('glutathione-disulfide')
    expect(reduced?.name.abbr).toBe('GSH')
    expect(oxidized?.name.abbr).toBe('GSSG')
    expect(reduced?.note).toContain('2 GSH + H₂O₂ → GSSG + 2 H₂O')
    expect(reduced?.note).toContain('GSSG + NADPH + H⁺ → 2 GSH + NADP⁺')
  })

  test('den ubalanserte ligningen for NADPH-oksidase er ført som avvik', () => {
    expect(graph.metabolites.get('nadph')?.review.note).toMatch(/NADPH-oksidase.*ikke balansert/s)
  })
})

/* ---------- forgreninger og kartet ---------- */

describe('pentosefosfatveien: koblinger til resten av kartet', () => {
  const junctions = (id: string) =>
    (graph.metabolites.get(id)?.junctions ?? []).map((j) => j.pathway)

  test('glukose-6-fosfat, fruktose-6-fosfat og glyseraldehyd-3-fosfat peker på veien', () => {
    for (const id of [
      'glucose-6-phosphate',
      'fructose-6-phosphate',
      'glyceraldehyde-3-phosphate',
    ]) {
      expect(junctions(id), id).toContain(WHOLE)
    }
    const note = graph.metabolites
      .get('glucose-6-phosphate')
      ?.junctions.find((j) => j.pathway === WHOLE)?.note
    expect(note).toMatch(/oksidative fasen/)
    expect(note).toMatch(/glukose-6-fosfat-dehydrogenase/)
  })

  test('NADPH peker på syntesene som bruker det, og alle forgreninger peker på veier som finnes', () => {
    // Forgreningen pekte på `lipid-synthesis` mens den bare var et planlagt område. Den
    // veien er nå syntesen av triacylglyserol, som ikke bruker NADPH. Forbrukerne som
    // finnes som veier, er fettsyresyntesen og kolesterolsyntesen (moduluke 15). Den siste
    // forgreningen sier hvor NADPH kommer fra.
    expect(junctions('nadph')).toEqual([
      'fatty-acid-synthesis',
      'cholesterol-synthesis',
      'pentose-phosphate-pathway',
    ])
    expect(junctions('nadph')).not.toContain('lipid-synthesis')
    for (const id of ['fatty-acid-synthesis', 'cholesterol-synthesis']) {
      expect(graph.pathways.get(id)?.net.nadph, id).toBeLessThan(0)
    }
    expect(graph.pathways.get('lipid-synthesis')?.net.nadph ?? 0).toBe(0)
    for (const id of OWN_METABOLITES) {
      for (const pathwayId of junctions(id)) {
        expect(graph.pathways.has(pathwayId), `${id} → ${pathwayId}`).toBe(true)
      }
    }
  })

  test('veien er tatt over fra planlagt, med samme id, og står bare ett sted', () => {
    expect(graph.pathways.get(WHOLE)?.status).toBe('active')
    expect(graph.origins.get(`pathway:${WHOLE}`)?.file).toBe(OWN_FILES[2])
    expect(problems.filter((p) => p.code === 'duplicate-id').map(formatProblem)).toEqual([])
  })

  test('veien har det reserverte området, og stubben fra glukose-6-fosfat er blitt en ekte linje', () => {
    const zones = graph.layout.world?.zones ?? []
    expect(zones.map((z) => z.pathway)).toContain(WHOLE)
    // De to fasene ligger inne i området til hele veien og har ikke egne veikort.
    for (const id of [OXIDATIVE_PHASE, NON_OXIDATIVE_PHASE]) {
      expect(zones.find((z) => z.pathway === id)?.within, id).toBe(WHOLE)
    }
    // Stubben «til pentosefosfatveien» ved glukose-6-fosfat er borte: første trinn går
    // fra stasjonen i glykolysen (tests/layout-pentose-phosphate.test.ts).
    const ports = [...graph.layout.pathways.values()].flatMap((layout) => layout.ports)
    expect(ports.filter((p) => OWN_PATHWAYS.includes(p.toPathway))).toEqual([])
  })
})

/* ---------- strukturformler og utheving ---------- */

describe('pentosefosfatveien: strukturformler og utheving', () => {
  test('hver ny metabolitt har en strukturformel med samme id', () => {
    for (const id of OWN_METABOLITES) expect(getStructure(id)?.id, id).toBe(id)
  })

  test('fase 1: uthevingen følger C1 fra H og OH til C=O, karboksylat og CO₂', () => {
    expect(reaction('glucose-6-phosphate-dehydrogenase').structureChange?.highlight).toEqual({
      'glucose-6-phosphate': ['c1', 'o1'],
      '6-phosphogluconolactone': ['c1', 'o1'],
    })
    expect(reaction('lactonase').structureChange?.highlight).toEqual({
      '6-phosphogluconolactone': ['lactone'],
      '6-phosphogluconate': ['carboxylate', 'o5'],
    })
    expect(reaction('6-phosphogluconate-dehydrogenase').structureChange?.highlight).toEqual({
      '6-phosphogluconate': ['leaves-as-co2', 'oxidised'],
      'ribulose-5-phosphate': ['carbonyl'],
    })
  })

  test('isomerasen flytter karbonylgruppen, og epimerasen snur bare C3', () => {
    expect(reaction('ribose-5-phosphate-isomerase').structureChange?.highlight).toEqual({
      'ribulose-5-phosphate': ['c1', 'o1', 'carbonyl'],
      'ribose-5-phosphate': ['carbonyl', 'c2', 'o2'],
    })
    expect(reaction('ribulose-5-phosphate-epimerase').structureChange?.highlight).toEqual({
      'ribulose-5-phosphate': ['epimerised'],
      'xylulose-5-phosphate': ['epimerised'],
    })
  })

  test('uthevingene er utkast uten kilde og merket som tillegg', () => {
    const highlighted = [
      ...OXIDATIVE,
      'ribose-5-phosphate-isomerase',
      'ribulose-5-phosphate-epimerase',
    ]
    for (const id of highlighted) {
      const review = reaction(id).structureChange?.review
      expect(review?.status, id).toBe('draft')
      expect(review?.sources, id).toEqual([])
      expect(review?.note, id).toMatch(/^Ikke fra forelesning/)
      expect(reaction(id).structureChange?.numbering, id).toBe('own')
    }
    // Transketolase og transaldolase: fruktose-6-fosfat og glyseraldehyd-3-fosfat har ikke
    // tagger for enhetene som flyttes, så disse trinnene står uten utheving.
    for (const id of ['transketolase-1', 'transaldolase', 'transketolase-2']) {
      expect(reaction(id).structureChange, id).toBeUndefined()
    }
  })
})

/* ---------- kildehenvisninger ---------- */

describe('pentosefosfatveien: kildehenvisninger', () => {
  /** Sidetallene i «s. 2, 4 og 10» eller «s. 14–16». */
  const pages = (text: string): number[] =>
    [...text.matchAll(/s\. (\d+(?:–\d+)?(?:(?:, | og )\d+(?:–\d+)?)*)/g)].flatMap((match) =>
      match[1].split(/, | og /).flatMap((part) => {
        const [from, to = from] = part.split('–').map(Number)
        return Array.from({ length: to - from + 1 }, (_, i) => from + i)
      }),
    )

  test('sidetallsleseren forstår lister og intervaller', () => {
    expect(pages('se (s. 6, 12, 15 og 22) og s. 14–16.')).toEqual([6, 12, 15, 22, 14, 15, 16])
  })

  test('hver side som nevnes i tekstene til en reaksjon, står i reaksjonens kilde', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      const cited = new Set(r.review.sources.flatMap((s) => pages(s.loc ?? '')))
      const text = [r.core.oneLiner, ...r.core.mustKnow, r.explanation ?? ''].join(' ')
      for (const page of pages(text)) expect(cited.has(page), `${id}: s. ${page}`).toBe(true)
    }
  })

  test('giver og mottaker i fase 2 er ført som vist i figuren på s. 12, ikke som tillegg', () => {
    for (const id of ['transketolase-1', 'transaldolase', 'transketolase-2']) {
      const note = reaction(id).review.note ?? ''
      expect(note, id).toMatch(/figuren på s\. 12 viser/)
      expect(note, id).not.toMatch(/Ikke fra forelesning: hvilket/)
    }
    for (const note of [
      reaction('ribulose-5-phosphate-epimerase').review.note,
      graph.enzymes.get('transaldolase-enzyme')?.review.note,
      graph.metabolites.get('xylulose-5-phosphate')?.review.note,
    ]) {
      expect(note).toMatch(/figuren på s\. 12/)
    }
  })

  test('eksamens ordbruk om reguleringen står ved enzymet', () => {
    const r = reaction('glucose-6-phosphate-dehydrogenase')
    expect(r.review.note).toMatch(/«allosterisk aktivering»/)
    expect(r.regulation.find((entry) => entry.by === 'nadp')?.note).toMatch(
      /«allosterisk aktivering»/,
    )
    for (const id of OWN_PATHWAYS) {
      const pathway = graph.pathways.get(id)
      const text = [pathway?.summary, pathway?.regulationSummary, pathway?.review.note].join(' ')
      expect(text, id).not.toMatch(/hastighetsbestemmende/)
    }
  })
})
