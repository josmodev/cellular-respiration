// Fasittester for kolesterolmetabolismen (content/*/cholesterol.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, etter forelesningen
// «Kolesterolmetabolisme» (moduluke 15), slik at en feil i en reaksjon, et glemt
// `times: 6` eller en kofaktor på feil side blir fanget. Selve regnskapet regnes alltid
// ut fra støkiometrien, aldri fra `net` i veien.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayCrossings,
  pathwayLedger,
  reactionLedger,
  scaleLedger,
} from '../src/derive/energy'
import { pathwaySteps, pathwaysOfReaction, reactionById } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction, Regulation } from '../src/model/schema'

const { graph, problems } = loadGraph()

/* ---------- fasit ---------- */

const LECTURE = 'lecture-cholesterol-metabolism'

/** Trinnene i kolesterolsyntesen, med antall ganger per kolesterol. */
const SYNTHESIS_STEPS: [string, 'forward' | 'reverse', number][] = [
  ['acetoacetyl-coa-thiolase-cytosolic', 'forward', 6],
  ['hmg-coa-synthase-cytosolic', 'forward', 6],
  ['hmg-coa-reductase', 'forward', 6],
  ['mevalonate-kinases', 'forward', 6],
  ['pyrophosphomevalonate-decarboxylase', 'forward', 6],
  ['isopentenyl-pyrophosphate-isomerase', 'forward', 2],
  ['prenyltransferase-geranyl', 'forward', 2],
  ['prenyltransferase-farnesyl', 'forward', 2],
  ['squalene-synthase', 'forward', 1],
  ['squalene-monooxygenase', 'forward', 1],
  ['lanosterol-to-cholesterol', 'forward', 1],
]

/** Reaksjonene dette området eier. */
const OWN_REACTIONS = [
  ...SYNTHESIS_STEPS.map(([id]) => id),
  'npc1l1',
  'acat',
  'cholesterol-7-alpha-hydroxylase',
]

const OWN_ENZYMES = [
  'acetoacetyl-coa-thiolase-cytosolic-enzyme',
  'hmg-coa-synthase-cytosolic-enzyme',
  'hmg-coa-reductase-enzyme',
  'mevalonate-kinases-enzyme',
  'pyrophosphomevalonate-decarboxylase-enzyme',
  'isopentenyl-pyrophosphate-isomerase-enzyme',
  'prenyltransferase-enzyme',
  'squalene-synthase-enzyme',
  'squalene-monooxygenase-enzyme',
  'lanosterol-to-cholesterol-enzyme',
  'npc1l1-enzyme',
  'acat-enzyme',
  'cholesterol-7-alpha-hydroxylase-enzyme',
]

/** Tegnet på kartet (moduluke 15): syntesen, forestringen og første trinn til gallesyrer. */
const DRAWN_PATHWAYS = [
  'cholesterol-synthesis',
  'cholesterol-esterification',
  'bile-acid-synthesis',
]

/** Skrevet, men ikke tegnet: opptaket skjer i tarmcellen, ikke i levercellen kartet viser. */
const DRAFTED_PATHWAYS = ['dietary-cholesterol-uptake']

const OWN_PATHWAYS = [...DRAWN_PATHWAYS, ...DRAFTED_PATHWAYS]

/** Metabolittene i content/metabolites/cholesterol.yaml. */
const OWN_METABOLITES = [
  'nadph',
  'nadp',
  'mevalonate',
  '5-pyrophosphomevalonate',
  'isopentenyl-pyrophosphate',
  'dimethylallyl-pyrophosphate',
  'geranyl-pyrophosphate',
  'farnesyl-pyrophosphate',
  'squalene',
  'lanosterol',
  'cholesterol',
  'cholesteryl-ester',
  '7-alpha-hydroxycholesterol',
  'bile-acids',
  'thyroxine',
  'glucocorticoids',
]

const OWN_FILES = [
  'content/reactions/cholesterol.yaml',
  'content/enzymes/cholesterol.yaml',
  'content/pathways/cholesterol.yaml',
  'content/metabolites/cholesterol.yaml',
]

/** Karbontallene i forelesningens figur (s. 13) og på s. 3. */
const CARBONS: Record<string, number> = {
  mevalonate: 6,
  '5-pyrophosphomevalonate': 6,
  'isopentenyl-pyrophosphate': 5,
  'dimethylallyl-pyrophosphate': 5,
  'geranyl-pyrophosphate': 10,
  'farnesyl-pyrophosphate': 15,
  squalene: 30,
  lanosterol: 30,
  cholesterol: 27,
}

/**
 * Foreleserens regnskap for energikostnaden (s. 14):
 * 6 IPP per kolesterol, 3 ATP og 2 NADPH per IPP,
 * ATP: 6 × 3 = 18, NADPH: (6 × 2) + 2 (vist) + 2 (ikke vist) = 16.
 */
const IPP_PER_CHOLESTEROL = 6
const ATP_PER_IPP = 3
const NADPH_PER_IPP = 2
const LECTURE_ATP = 18
const LECTURE_NADPH = 16
/** Tre acetyl-CoA per HMG-CoA (s. 9), og ett HMG-CoA per IPP. */
const ACETYL_COA_PER_IPP = 3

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

function ids(reactionId: string, side: 'in' | 'out'): string[] {
  return reaction(reactionId)
    .participants.filter((p) => p.side === side)
    .map((p) => p.m)
    .sort()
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
  return Object.keys(ledger)
    .filter((id) => graph.metabolites.get(id)?.kind === 'main')
    .sort()
}

function junctions(metaboliteId: string): string[] {
  return (graph.metabolites.get(metaboliteId)?.junctions ?? []).map((j) => j.pathway)
}

/** All norsk tekst på en reaksjon, til søk etter stikkord. */
function textOf(reactionId: string): string {
  const r = reaction(reactionId)
  return [r.core.oneLiner, ...r.core.mustKnow, r.explanation ?? ''].join(' ')
}

const SYNTHESIS = pathwayLedger(graph, 'cholesterol-synthesis')

/* ---------- validering ---------- */

describe('kolesterol: innholdet er gyldig', () => {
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

  test('hvert enzym brukes av minst én reaksjon, og hver reaksjon av minst én vei', () => {
    const used = new Set(OWN_REACTIONS.map((id) => reaction(id).enzyme))
    for (const id of OWN_ENZYMES) expect(used.has(id), id).toBe(true)
    for (const id of OWN_REACTIONS) {
      expect(pathwaysOfReaction(graph, id).length, id).toBeGreaterThan(0)
    }
  })

  test('syntesen, forestringen og gallesyrene er tegnet (active), opptaket fra kosten ikke', () => {
    for (const id of DRAWN_PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
    // Opptaket i tarmcellen (NPC1L1) tegnes ikke i levercellen og står som skrevet.
    for (const id of DRAFTED_PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe('drafted')
      expect(graph.layout.pathways.has(id), id).toBe(false)
    }
  })

  test('steroidhormonene er ikke en egen vei: de står i notatet på kolesterol', () => {
    // En planlagt vei (planned) må ha et reservert område i layout/world.yaml.
    expect(graph.pathways.has('steroid-hormone-synthesis')).toBe(false)
    const note = graph.metabolites.get('cholesterol')?.note ?? ''
    for (const word of [/steroidhormoner/, /binyrebarken/, /eggstokkene/, /testiklene/]) {
      expect(note).toMatch(word)
    }
    expect(note).toMatch(/vitamin D/)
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
    for (const id of [...OWN_ENZYMES, ...OWN_PATHWAYS, ...OWN_METABOLITES]) {
      const entity = graph.enzymes.get(id) ?? graph.pathways.get(id) ?? graph.metabolites.get(id)
      const lecture = entity?.review.sources.filter((s) => s.source === LECTURE) ?? []
      expect(lecture.length, `${id}: kilde`).toBe(1)
      expect(lecture[0].loc, `${id}: side`).toMatch(/^s\. \d/)
    }
  })

  test('kilden er forelesningen i moduluke 15, og ingen tekst sier bare «uke N»', () => {
    const source = graph.sources.get(LECTURE)
    expect(source?.kind).toBe('lecture')
    expect(source?.citation ?? '').toMatch(/Küntziger/)
    expect(source?.citation ?? '').toMatch(/moduluke 15/)
    expect(source?.short ?? '').toMatch(/moduluke 15/)
    const texts: string[] = [source?.citation ?? '', source?.short ?? '', source?.note ?? '']
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      texts.push(
        textOf(id),
        r.review.note ?? '',
        ...r.regulation.map((x) => x.note + (x.via ?? '')),
      )
    }
    for (const id of OWN_PATHWAYS) {
      const p = graph.pathways.get(id)
      texts.push(p?.summary ?? '', p?.regulationSummary ?? '', p?.review.note ?? '')
    }
    for (const id of OWN_METABOLITES) {
      const m = graph.metabolites.get(id)
      texts.push(m?.note ?? '', m?.review.note ?? '')
    }
    for (const id of OWN_ENZYMES) {
      const e = graph.enzymes.get(id)
      texts.push(e?.note ?? '', e?.review.note ?? '')
    }
    // «SkoleForelesninger/Uke 15» er mappenavnet og er lov i kildens notat.
    for (const text of texts) {
      expect(text.replace(/SkoleForelesninger\/Uke \d+/g, '')).not.toMatch(/(?<!modul)\buke \d/i)
    }
  })
})

/* ---------- kolesterolsyntesen: trinn ---------- */

describe('kolesterolsyntesen: trinn', () => {
  const steps = pathwaySteps(graph, 'cholesterol-synthesis')
  const pathway = graph.pathways.get('cholesterol-synthesis')

  test('11 trinn fra acetyl-CoA til kolesterol, i riktig rekkefølge og alle forover', () => {
    expect(stepList('cholesterol-synthesis')).toEqual(SYNTHESIS_STEPS)
  })

  test('lineær vei regnet per kolesterol, i cytosol og ER-membranen', () => {
    expect(pathway?.topology).toBe('linear')
    expect(pathway?.per).toBe('cholesterol')
    expect([...(pathway?.compartments ?? [])].sort()).toEqual(['cytosol', 'er-membrane'])
  })

  test('seks IPP per kolesterol: trinnene frem til IPP går seks ganger', () => {
    expect(steps.slice(0, 5).map((s) => s.step.times)).toEqual([6, 6, 6, 6, 6])
    expect(steps[4].products.map((p) => p.m)).toEqual(['isopentenyl-pyrophosphate'])
    expect(steps[4].step.times).toBe(IPP_PER_CHOLESTEROL)
  })

  test('to av seks IPP isomeriseres, og fire kobles på: 2 + 2 + 2 = 6', () => {
    const isomerised = steps[5].step.times
    const added = steps[6].step.times + steps[7].step.times
    expect(isomerised).toBe(2)
    expect(added).toBe(4)
    expect(isomerised + added).toBe(IPP_PER_CHOLESTEROL)
  })

  test('hovedstoffene kommer i riktig rekkefølge', () => {
    expect(steps.map((s) => s.products.map((p) => p.m))).toEqual([
      ['acetoacetyl-coa'],
      ['hmg-coa'],
      ['mevalonate'],
      ['5-pyrophosphomevalonate'],
      ['isopentenyl-pyrophosphate'],
      ['dimethylallyl-pyrophosphate'],
      ['geranyl-pyrophosphate'],
      ['farnesyl-pyrophosphate'],
      ['squalene'],
      ['lanosterol'],
      ['cholesterol'],
    ])
  })

  test('hvert trinn har et enzym', () => {
    for (const s of steps) expect(s.enzyme, s.reaction.id).not.toBeNull()
  })

  test('de to transferasetrinnene deler ett enzym, slik figuren skriver «Transferase» to ganger', () => {
    expect(reaction('prenyltransferase-geranyl').enzyme).toBe('prenyltransferase-enzyme')
    expect(reaction('prenyltransferase-farnesyl').enzyme).toBe('prenyltransferase-enzyme')
  })

  test('karbontallene følger forelesningens figur: 6, 5, 10, 15, 30, 30 og 27', () => {
    for (const [id, carbons] of Object.entries(CARBONS)) {
      expect(graph.metabolites.get(id)?.carbons, id).toBe(carbons)
    }
  })

  test('reversibilitet: bare tiolase og isomerase har dobbel pil', () => {
    const reversible = SYNTHESIS_STEPS.map(([id]) => id).filter((id) => reaction(id).reversible)
    expect(reversible).toEqual([
      'acetoacetyl-coa-thiolase-cytosolic',
      'isopentenyl-pyrophosphate-isomerase',
    ])
  })
})

/* ---------- kolesterolsyntesen: regnskap ---------- */

describe('kolesterolsyntesen: regnskap regnet ut fra støkiometrien', () => {
  test('det håndskrevne nettoregnskapet er det samme som det utregnede', () => {
    expect(graph.pathways.get('cholesterol-synthesis')?.net).toEqual(SYNTHESIS)
  })

  test('foreleserens tall: 18 ATP og 16 NADPH per kolesterol', () => {
    expect(amount(SYNTHESIS, 'atp')).toBe(-LECTURE_ATP)
    expect(amount(SYNTHESIS, 'adp')).toBe(LECTURE_ATP)
    expect(amount(SYNTHESIS, 'nadph')).toBe(-LECTURE_NADPH)
    expect(amount(SYNTHESIS, 'nadp')).toBe(LECTURE_NADPH)
    expect(IPP_PER_CHOLESTEROL * ATP_PER_IPP).toBe(LECTURE_ATP)
    expect(IPP_PER_CHOLESTEROL * NADPH_PER_IPP + 2 + 2).toBe(LECTURE_NADPH)
  })

  test('per IPP: 3 acetyl-CoA inn, 3 ATP og 2 NADPH brukt, 1 CO₂ ut', () => {
    const perIpp = addLedgers(
      ...SYNTHESIS_STEPS.slice(0, 5).map(([id]) => reactionLedger(reaction(id))),
    )
    expect(amount(perIpp, 'acetyl-coa')).toBe(-ACETYL_COA_PER_IPP)
    expect(amount(perIpp, 'atp')).toBe(-ATP_PER_IPP)
    expect(amount(perIpp, 'nadph')).toBe(-NADPH_PER_IPP)
    expect(amount(perIpp, 'carbon-dioxide')).toBe(1)
    expect(amount(perIpp, 'coa')).toBe(3)
    expect(amount(perIpp, 'isopentenyl-pyrophosphate')).toBe(1)
    expect(mainLeftovers(perIpp)).toEqual(['acetyl-coa', 'isopentenyl-pyrophosphate'])
  })

  test('18 acetyl-CoA blir til 1 kolesterol, og ingen mellomprodukter blir til overs', () => {
    expect(amount(SYNTHESIS, 'acetyl-coa')).toBe(-IPP_PER_CHOLESTEROL * ACETYL_COA_PER_IPP)
    expect(amount(SYNTHESIS, 'cholesterol')).toBe(1)
    expect(amount(SYNTHESIS, 'coa')).toBe(18)
    expect(mainLeftovers(SYNTHESIS)).toEqual(['acetyl-coa', 'cholesterol'])
  })

  test('karbon: 36 inn, 6 ut som CO₂ og 30 i skvalen. De tre siste er ikke bokført', () => {
    const carbonIn = -amount(SYNTHESIS, 'acetyl-coa') * 2
    const co2 = amount(SYNTHESIS, 'carbon-dioxide')
    expect(carbonIn).toBe(36)
    expect(co2).toBe(6)
    expect(carbonIn - co2).toBe(CARBONS.squalene)
    expect(CARBONS.lanosterol - CARBONS.cholesterol).toBe(3)
    const last = reaction('lanosterol-to-cholesterol')
    expect(last.skipChecks?.which).toEqual(['carbon'])
    expect(last.skipChecks?.reason ?? '').toMatch(/30 karbon/)
    // Ingen andre trinn slår av en sjekk.
    for (const [id] of SYNTHESIS_STEPS.slice(0, -1)) {
      expect(reaction(id).skipChecks, id).toBeUndefined()
    }
  })

  test('NADPH brukes av reduktasen (2 × 6), skvalensyntase (1), monooksygenasen (1) og de siste trinnene (2)', () => {
    const use = Object.fromEntries(
      SYNTHESIS_STEPS.map(([id, , times]) => [
        id,
        -amount(reactionLedger(reaction(id)), 'nadph') * times,
      ]),
    )
    expect(use['hmg-coa-reductase']).toBe(12)
    expect(use['squalene-synthase']).toBe(1)
    expect(use['squalene-monooxygenase']).toBe(1)
    expect(use['lanosterol-to-cholesterol']).toBe(2)
    const others = Object.entries(use).filter(([, n]) => n !== 0).length
    expect(others).toBe(4)
  })

  test('ATP brukes bare av kinasene (2) og dekarboksylasen (1), og ingen trinn danner ATP', () => {
    for (const [id] of SYNTHESIS_STEPS) {
      const atp = amount(reactionLedger(reaction(id)), 'atp')
      const expected =
        id === 'mevalonate-kinases' ? -2 : id === 'pyrophosphomevalonate-decarboxylase' ? -1 : 0
      expect(atp, id).toBe(expected)
    }
  })

  test('NADH og NAD⁺ er ikke med: NADPH er den eneste elektrongiveren', () => {
    for (const id of OWN_REACTIONS) {
      const participants = reaction(id).participants.map((p) => p.m)
      expect(participants, id).not.toContain('nadh')
      expect(participants, id).not.toContain('nad')
    }
    expect(graph.metabolites.get('nadph')?.pairedWith).toBe('nadp')
    expect(graph.metabolites.get('nadp')?.pairedWith).toBe('nadph')
  })

  test('pyrofosfat spaltes av fire steder, til sammen 6 PPᵢ per kolesterol', () => {
    const ppi = (id: string) => amount(reactionLedger(reaction(id)), 'ppi')
    expect(ppi('prenyltransferase-geranyl')).toBe(1)
    expect(ppi('prenyltransferase-farnesyl')).toBe(1)
    expect(ppi('squalene-synthase')).toBe(2)
    expect(amount(SYNTHESIS, 'ppi')).toBe(6)
    // Trinnene der pyrofosfat spaltes av, er irreversible.
    for (const id of [
      'prenyltransferase-geranyl',
      'prenyltransferase-farnesyl',
      'squalene-synthase',
    ]) {
      expect(reaction(id).reversible, id).toBe(false)
    }
  })

  test('ett O₂ brukes, av skvalenmonooksygenase', () => {
    expect(amount(SYNTHESIS, 'oxygen')).toBe(-1)
    expect(amount(reactionLedger(reaction('squalene-monooxygenase')), 'oxygen')).toBe(-1)
  })

  test('5 + 5 = 10, 10 + 5 = 15 og 15 + 15 = 30', () => {
    expect(ids('prenyltransferase-geranyl', 'in')).toEqual([
      'dimethylallyl-pyrophosphate',
      'isopentenyl-pyrophosphate',
    ])
    expect(ids('prenyltransferase-farnesyl', 'in')).toEqual([
      'geranyl-pyrophosphate',
      'isopentenyl-pyrophosphate',
    ])
    const squalene = reactionLedger(reaction('squalene-synthase'))
    expect(amount(squalene, 'farnesyl-pyrophosphate')).toBe(-2)
    expect(amount(squalene, 'squalene')).toBe(1)
  })
})

/* ---------- HMG-CoA: cytosol mot mitokondrie ---------- */

describe('HMG-CoA i cytosol og i mitokondriene', () => {
  test('cytosolutgavene er egne reaksjoner med egne enzymer, og går i cytosol', () => {
    expect(reaction('acetoacetyl-coa-thiolase-cytosolic').compartment).toBe('cytosol')
    expect(reaction('hmg-coa-synthase-cytosolic').compartment).toBe('cytosol')
    expect(reaction('acetoacetyl-coa-thiolase').compartment).toBe('matrix')
    expect(reaction('hmg-coa-synthase').compartment).toBe('matrix')
    expect(reaction('hmg-coa-synthase-cytosolic').enzyme).not.toBe(
      reaction('hmg-coa-synthase').enzyme,
    )
    expect(reaction('acetoacetyl-coa-thiolase-cytosolic').enzyme).not.toBe(
      reaction('acetoacetyl-coa-thiolase').enzyme,
    )
  })

  test('samme kjemi som i ketogenesen: 3 acetyl-CoA + H₂O → HMG-CoA + 2 CoA', () => {
    const cytosol = addLedgers(
      reactionLedger(reaction('acetoacetyl-coa-thiolase-cytosolic')),
      reactionLedger(reaction('hmg-coa-synthase-cytosolic')),
    )
    const matrix = addLedgers(
      reactionLedger(reaction('acetoacetyl-coa-thiolase'), 'reverse'),
      reactionLedger(reaction('hmg-coa-synthase')),
    )
    expect(cytosol).toEqual({ 'acetyl-coa': -3, water: -1, 'hmg-coa': 1, coa: 2 })
    expect(cytosol).toEqual(matrix)
  })

  test('kolesterolsyntesen bruker ikke mitokondrienes utgaver, og ketogenesen ikke cytosolens', () => {
    const synthesis = stepList('cholesterol-synthesis').map(([id]) => id)
    const ketogenesis = stepList('ketogenesis').map(([id]) => id)
    expect(synthesis).not.toContain('hmg-coa-synthase')
    expect(synthesis).not.toContain('acetoacetyl-coa-thiolase')
    expect(synthesis).not.toContain('hmg-coa-lyase')
    expect(ketogenesis).not.toContain('hmg-coa-synthase-cytosolic')
    expect(ketogenesis).not.toContain('hmg-coa-reductase')
  })

  test('HMG-CoA-syntase er irreversibel, og er ikke det hastighetsbegrensende trinnet', () => {
    expect(reaction('hmg-coa-synthase-cytosolic').reversible).toBe(false)
    expect(reaction('hmg-coa-synthase-cytosolic').flags).not.toContain('rate-limiting')
  })

  test('HMG-CoA og de to stoffene før gjenbrukes fra ketogenesen (samme id)', () => {
    for (const id of ['acetyl-coa', 'acetoacetyl-coa', 'hmg-coa']) {
      expect(graph.metabolites.get(id)?.kind, id).toBe('main')
    }
    expect(junctions('hmg-coa')).toContain('cholesterol-synthesis')
  })
})

/* ---------- HMG-CoA-reduktase ---------- */

describe('HMG-CoA-reduktase: det hastighetsbegrensende og regulerte trinnet', () => {
  const r = reaction('hmg-coa-reductase')

  test('HMG-CoA + 2 NADPH + 2 H⁺ → mevalonat + 2 NADP⁺ + CoA', () => {
    expect(reactionLedger(r)).toEqual({
      'hmg-coa': -1,
      nadph: -2,
      proton: -2,
      mevalonate: 1,
      nadp: 2,
      coa: 1,
    })
  })

  test('irreversibel, og det eneste hastighetsbegrensende trinnet i området', () => {
    expect(r.reversible).toBe(false)
    const rateLimiting = OWN_REACTIONS.filter((id) => reaction(id).flags.includes('rate-limiting'))
    expect(rateLimiting).toEqual(['hmg-coa-reductase'])
  })

  test('sitter i ER-membranen, med substrat og produkt i cytosol', () => {
    expect(r.compartment).toBe('er-membrane')
    for (const p of r.participants) expect(p.at, p.m).toBe('cytosol')
    expect(textOf('hmg-coa-reductase')).toMatch(/cytosol/)
  })

  test('NADPH er kofaktor, lagt inn med vitaminet niacin (B3)', () => {
    const cofactors = graph.enzymes.get('hmg-coa-reductase-enzyme')?.cofactors ?? []
    expect(cofactors.map((c) => [c.name.nb, c.vitamin])).toEqual([['NADPH', 'B3']])
  })

  test('kolesterol hemmer ved å senke genuttrykket (SREBP og SCAP)', () => {
    expect(effectOf('hmg-coa-reductase', 'cholesterol', 'repression')).toEqual(['inhibits'])
    const [entry] = regulationBy('hmg-coa-reductase', 'cholesterol')
    expect(entry.via ?? '').toMatch(/SREBP/)
    expect(entry.via ?? '').toMatch(/SCAP/)
    expect(entry.note).toMatch(/brytes raskere ned/)
  })

  test('AMP hemmer kovalent via AMPK: fosforylert enzym er inaktivt', () => {
    expect(effectOf('hmg-coa-reductase', 'amp', 'covalent')).toEqual(['inhibits'])
    const [entry] = regulationBy('hmg-coa-reductase', 'amp')
    expect(entry.via ?? '').toMatch(/AMPK/)
    expect(entry.via ?? '').toMatch(/inaktiv/)
  })

  test('insulin og tyroksin øker genuttrykket, glukagon og glukokortikoider senker det', () => {
    expect(effectOf('hmg-coa-reductase', 'insulin', 'induction')).toEqual(['activates'])
    expect(effectOf('hmg-coa-reductase', 'thyroxine', 'induction')).toEqual(['activates'])
    expect(effectOf('hmg-coa-reductase', 'glucagon', 'repression')).toEqual(['inhibits'])
    expect(effectOf('hmg-coa-reductase', 'glucocorticoids', 'repression')).toEqual(['inhibits'])
    expect(graph.metabolites.get('thyroxine')?.kind).toBe('signal')
    expect(graph.metabolites.get('glucocorticoids')?.kind).toBe('signal')
  })

  test('nøyaktig seks regulatorer, og ingen av dem er oppgitt med vev', () => {
    expect(r.regulation.map((x) => x.by).sort()).toEqual([
      'amp',
      'cholesterol',
      'glucagon',
      'glucocorticoids',
      'insulin',
      'thyroxine',
    ])
    for (const entry of r.regulation) expect(entry.tissues, entry.by).toBeUndefined()
  })

  test('statiner står i «må kunne» som kompetitive hemmere', () => {
    expect(r.core.mustKnow.join(' ')).toMatch(/[Ss]tatiner er kompetitive hemmere/)
    expect(graph.pathways.get('cholesterol-synthesis')?.regulationSummary ?? '').toMatch(
      /[Ss]tatiner/,
    )
  })

  test('ingen andre trinn i syntesen har regulering i forelesningen', () => {
    for (const [id] of SYNTHESIS_STEPS) {
      if (id === 'hmg-coa-reductase') continue
      expect(reaction(id).regulation, id).toEqual([])
    }
  })
})

/* ---------- kompartment og kofaktorer ---------- */

describe('kompartment og kofaktorer', () => {
  test('frem til farnesylpyrofosfat i cytosol, unntatt reduktasen. Fra skvalensyntase i ER-membranen', () => {
    const where = Object.fromEntries(SYNTHESIS_STEPS.map(([id]) => [id, reaction(id).compartment]))
    expect(where).toEqual({
      'acetoacetyl-coa-thiolase-cytosolic': 'cytosol',
      'hmg-coa-synthase-cytosolic': 'cytosol',
      'hmg-coa-reductase': 'er-membrane',
      'mevalonate-kinases': 'cytosol',
      'pyrophosphomevalonate-decarboxylase': 'cytosol',
      'isopentenyl-pyrophosphate-isomerase': 'cytosol',
      'prenyltransferase-geranyl': 'cytosol',
      'prenyltransferase-farnesyl': 'cytosol',
      'squalene-synthase': 'er-membrane',
      'squalene-monooxygenase': 'er-membrane',
      'lanosterol-to-cholesterol': 'er-membrane',
    })
  })

  test('enzymene i ER-membranen arbeider på cytosolsiden: ingenting flyttes over membranen', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      if (r.compartment !== 'er-membrane') continue
      for (const p of r.participants) expect(p.at, `${id}: ${p.m}`).toBe('cytosol')
    }
    expect(pathwayCrossings(graph, 'cholesterol-synthesis')).toEqual([])
  })

  test('plasseringen i ER-membranen utover reduktasen er merket som tillegg', () => {
    for (const id of [
      'squalene-synthase',
      'squalene-monooxygenase',
      'lanosterol-to-cholesterol',
      'acat',
      'cholesterol-7-alpha-hydroxylase',
    ]) {
      expect(reaction(id).review.note ?? '', id).toMatch(/Ikke fra forelesning/)
      expect(reaction(id).review.note ?? '', id).toMatch(/ER-membranen/)
    }
  })

  test('alle enzymene som bruker NADPH, har det som kofaktor med vitamin B3', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      const usesNadph = r.participants.some((p) => p.m === 'nadph' && p.side === 'in')
      const cofactors = graph.enzymes.get(r.enzyme ?? '')?.cofactors ?? []
      const nadph = cofactors.filter((c) => c.name.nb === 'NADPH')
      expect(nadph.length, id).toBe(usesNadph ? 1 : 0)
      if (usesNadph) expect(nadph[0].vitamin, id).toBe('B3')
    }
  })

  test('NADPH føres alltid sammen med H⁺, så regnskapet har like mange H⁺ som NADPH', () => {
    // Forelesningen skriver «NADPH + H⁺» overalt der den tegner NADPH (s. 11, 13 og 18).
    // Ingen automatisk sjekk fanger en reaksjon som fører NADPH uten H⁺.
    for (const r of graph.reactions.values()) {
      if (!r.review.sources.some((ref) => ref.source === LECTURE)) continue
      const ledger = reactionLedger(r)
      if (amount(ledger, 'nadph') === 0) continue
      expect(amount(ledger, 'proton'), r.id).toBe(amount(ledger, 'nadph'))
      expect(amount(ledger, 'nadp'), r.id).toBe(-amount(ledger, 'nadph'))
    }
    expect(amount(SYNTHESIS, 'proton')).toBe(-LECTURE_NADPH)
  })

  test('de tre monooksygenase- og reduktasetrinnene med figur bruker NADPH + H⁺', () => {
    for (const id of [
      'squalene-synthase',
      'squalene-monooxygenase',
      'cholesterol-7-alpha-hydroxylase',
    ]) {
      const ledger = reactionLedger(reaction(id))
      expect(amount(ledger, 'nadph'), id).toBe(-1)
      expect(amount(ledger, 'proton'), id).toBe(-1)
      expect(amount(ledger, 'nadp'), id).toBe(1)
    }
  })
})

/* ---------- forgreninger ---------- */

describe('forgreninger til andre veier', () => {
  test('farnesylpyrofosfat er et forgreningspunkt (ubikinon, hem A, dolikol, prenylerte proteiner)', () => {
    expect(junctions('farnesyl-pyrophosphate')).toContain('oxphos')
    const note = graph.metabolites.get('farnesyl-pyrophosphate')?.note ?? ''
    for (const word of [/ubikinon/, /hem A/, /dolikol/, /prenylerte proteiner/]) {
      expect(note).toMatch(word)
    }
  })

  test('kolesterol peker mot forestring, opptak fra kosten og gallesyrer', () => {
    expect(junctions('cholesterol').sort()).toEqual([
      'bile-acid-synthesis',
      'cholesterol-esterification',
      'dietary-cholesterol-uptake',
    ])
    expect(graph.metabolites.get('cholesterol')?.hub).toBe(true)
  })

  test('alle forgreningene peker på veier som finnes', () => {
    for (const id of [...OWN_METABOLITES, 'hmg-coa']) {
      for (const pathwayId of junctions(id)) {
        expect(graph.pathways.has(pathwayId), `${id} → ${pathwayId}`).toBe(true)
      }
    }
  })
})

/* ---------- opptak fra kosten og forestring ---------- */

describe('kolesterol fra kosten og kolesterolester', () => {
  test('NPC1L1 frakter kolesterol fra tarmlumen inn i cellen', () => {
    const r = reaction('npc1l1')
    expect(r.flags).toEqual(['transport'])
    expect(r.compartment).toBe('plasma-membrane')
    expect(graph.enzymes.get('npc1l1-enzyme')?.kind).toBe('transporter')
    expect(r.participants.map((p) => [p.m, p.side, p.at])).toEqual([
      ['cholesterol', 'in', 'extracellular'],
      ['cholesterol', 'out', 'cytosol'],
    ])
    expect(textOf('npc1l1')).toMatch(/ezetimib/)
    expect(textOf('npc1l1')).toMatch(/[Gg]allesyrer/)
  })

  test('opptaket: NPC1L1 og så ACAT, og kolesterolet er flyttet inn i cellen', () => {
    expect(stepList('dietary-cholesterol-uptake')).toEqual([
      ['npc1l1', 'forward', 1],
      ['acat', 'forward', 1],
    ])
    // Kolesterolet forsvinner fra tarmlumen. I cellen går det i null, fordi ACAT bruker det.
    expect(perCompartment('dietary-cholesterol-uptake', 'cholesterol')).toEqual({
      extracellular: -1,
    })
    expect(perCompartment('dietary-cholesterol-uptake', 'cholesteryl-ester')).toEqual({
      cytosol: 1,
    })
    expect(graph.pathways.get('dietary-cholesterol-uptake')?.summary ?? '').toMatch(/kylomikroner/)
  })

  test('ACAT: kolesterol + acyl-CoA → kolesterolester + CoA', () => {
    const expected = { cholesterol: -1, 'fatty-acyl-coa': -1, 'cholesteryl-ester': 1, coa: 1 }
    expect(reactionLedger(reaction('acat'))).toEqual(expected)
    expect(pathwayLedger(graph, 'cholesterol-esterification')).toEqual(expected)
    expect(pathwayLedger(graph, 'dietary-cholesterol-uptake')).toEqual(expected)
    expect(graph.pathways.get('cholesterol-esterification')?.net).toEqual(expected)
    expect(graph.pathways.get('dietary-cholesterol-uptake')?.net).toEqual(expected)
  })

  test('ACAT2 er isoformen i tarmcellen', () => {
    const isozymes = graph.enzymes.get('acat-enzyme')?.isozymes ?? []
    expect(isozymes.map((i) => [i.id, i.tissues])).toEqual([['acat2', ['small-intestine']]])
  })

  test('kolesterolester er generisk (ingen carbons) og finnes aldri i membraner', () => {
    expect(graph.metabolites.get('cholesteryl-ester')?.carbons).toBeUndefined()
    expect(graph.metabolites.get('cholesteryl-ester')?.note ?? '').toMatch(
      /aldri i biologiske membraner/,
    )
    expect(textOf('acat')).toMatch(/aldri i biologiske membraner/)
  })
})

/* ---------- gallesyrer ---------- */

describe('nedbrytning til gallesyrer', () => {
  test('kolesterol + O₂ + NADPH + H⁺ → 7α-hydroksykolesterol + H₂O + NADP⁺', () => {
    const expected = {
      cholesterol: -1,
      oxygen: -1,
      nadph: -1,
      proton: -1,
      '7-alpha-hydroxycholesterol': 1,
      water: 1,
      nadp: 1,
    }
    expect(reactionLedger(reaction('cholesterol-7-alpha-hydroxylase'))).toEqual(expected)
    expect(pathwayLedger(graph, 'bile-acid-synthesis')).toEqual(expected)
    expect(graph.pathways.get('bile-acid-synthesis')?.net).toEqual(expected)
  })

  test('27 karbon inn og 27 ut: steroidkjernen brytes ikke ned', () => {
    expect(graph.metabolites.get('7-alpha-hydroxycholesterol')?.carbons).toBe(CARBONS.cholesterol)
    expect(reaction('cholesterol-7-alpha-hydroxylase').skipChecks).toBeUndefined()
  })

  test('gallesyrene hemmer kolesterol-7α-hydroksylase, i leveren', () => {
    const regulation = reaction('cholesterol-7-alpha-hydroxylase').regulation
    expect(regulation.map((x) => [x.by, x.effect, x.tissues])).toEqual([
      ['bile-acids', 'inhibits', ['liver']],
    ])
    expect(graph.metabolites.get('bile-acids')?.kind).toBe('regulator-only')
  })

  test('hvordan hemmingen skjer, er merket som tillegg til forelesningen', () => {
    expect(reaction('cholesterol-7-alpha-hydroxylase').review.note ?? '').toMatch(
      /Ikke fra forelesning: at hemmingen går på\s+genuttrykket/,
    )
  })

  test('bare i leveren, og enzymet er en cytokrom P450-monooksygenase', () => {
    expect(textOf('cholesterol-7-alpha-hydroxylase')).toMatch(/bare ned i leveren/)
    expect(textOf('cholesterol-7-alpha-hydroxylase')).toMatch(/cytokrom\s+P450-monooksygenase/)
  })
})

/* ---------- to veier må ikke summeres feil ---------- */

describe('sammenheng mellom veiene', () => {
  test('syntese og forestring etter hverandre: 18 acetyl-CoA + 1 acyl-CoA → 1 kolesterolester', () => {
    const both = addLedgers(SYNTHESIS, pathwayLedger(graph, 'cholesterol-esterification'))
    expect(mainLeftovers(both)).toEqual(['acetyl-coa', 'cholesteryl-ester', 'fatty-acyl-coa'])
    expect(amount(both, 'coa')).toBe(19)
  })

  test('to kolesterol koster det dobbelte', () => {
    const two = scaleLedger(SYNTHESIS, 2)
    expect(amount(two, 'atp')).toBe(-2 * LECTURE_ATP)
    expect(amount(two, 'nadph')).toBe(-2 * LECTURE_NADPH)
  })
})
