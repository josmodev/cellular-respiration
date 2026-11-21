// Fasittester for fettsyrenedbrytningen og ketonlegemene (content/*/beta-oxidation.yaml).
//
// Tallene og navnene her er skrevet uavhengig av YAML-filene, ut fra forelesningen
// «β-oksidasjon og ketogenese» (moduluke 14): de tre trinnene (aktivering, transport,
// β-oksidasjon), tabellen for palmitat på s. 15 og figurene av ketogenesen (s. 21) og
// bruken av ketonlegemer (s. 22). Regnskapene regnes alltid ut fra støkiometrien i
// reaksjonene, aldri fra `net` i veien.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  type Ledger,
  pathwayCrossings,
  pathwayLedger,
  reactionLedger,
} from '../src/derive/energy'
import {
  pathwaySteps,
  pathwaysOfReaction,
  reactionById,
  reactionsOfEnzyme,
  regulatedBy,
} from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction } from '../src/model/schema'
import { buildSheet } from '../src/sheet/rows'

const { graph, problems } = loadGraph()

const PATHWAYS = [
  'fatty-acid-activation',
  'carnitine-shuttle',
  'beta-oxidation',
  'ketogenesis',
  'acetone-formation',
  'ketone-body-utilization',
]

/** De fire reaksjonene som gjentas i hver runde, i rekkefølge. */
const ROUND = [
  'acyl-coa-dehydrogenase',
  'enoyl-coa-hydratase',
  'beta-hydroxyacyl-coa-dehydrogenase',
  'thiolase',
]

const REACTIONS = [
  'acyl-coa-synthetase',
  'cpt1',
  'carnitine-acylcarnitine-translocase',
  'cpt2',
  ...ROUND,
  'thiolase-last-round',
  'acetoacetyl-coa-thiolase',
  'hmg-coa-synthase',
  'hmg-coa-lyase',
  'acetoacetate-decarboxylase',
  'beta-hydroxybutyrate-dehydrogenase',
  'beta-ketoacyl-coa-transferase',
]

const ENZYMES = [
  'acyl-coa-synthetase-enzyme',
  'cpt1-enzyme',
  'carnitine-acylcarnitine-translocase-enzyme',
  'cpt2-enzyme',
  'acyl-coa-dehydrogenase-enzyme',
  'enoyl-coa-hydratase-enzyme',
  'beta-hydroxyacyl-coa-dehydrogenase-enzyme',
  'thiolase-enzyme',
  'hmg-coa-synthase-enzyme',
  'hmg-coa-lyase-enzyme',
  'acetoacetate-decarboxylase-enzyme',
  'beta-hydroxybutyrate-dehydrogenase-enzyme',
  'beta-ketoacyl-coa-transferase-enzyme',
]

const METABOLITES = [
  'fatty-acid',
  'fatty-acyl-coa',
  'carnitine',
  'fatty-acyl-carnitine',
  'enoyl-coa',
  'beta-hydroxyacyl-coa',
  'beta-ketoacyl-coa',
  'malonyl-coa',
  'propionyl-coa',
  'succinyl-coa',
  'acetoacetyl-coa',
  'hmg-coa',
  'acetoacetate',
  'beta-hydroxybutyrate',
  'acetone',
]

const LECTURE = 'lecture-beta-oxidation-ketogenesis'
/** Forelesningen har 23 sider. */
const LECTURE_PAGES = 23

/* Foreleserens tall (s. 9 og 15). Brukes bare til å regne etter tabellen for palmitat. */
const ATP_PER_NADH = 2.5
const ATP_PER_FADH2 = 1.5
/** Sitronsyresyklusen per acetyl-CoA, slik tabellen på s. 15 regner. */
const TCA_PER_ACETYL_COA = { nadh: 3, fadh2: 1, gtp: 1 }
/** Forelesningens tellemåte for aktiveringen: «2 molecules of ATP are consumed». */
const ACTIVATION_COST_AS_COUNTED = 2

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
  return found
}

function stepIds(pathwayId: string): string[] {
  return pathwaySteps(graph, pathwayId).map((s) => s.reaction.id)
}

function amount(ledger: Ledger, id: string): number {
  return ledger[id] ?? 0
}

/** Kompartmentet hver deltaker står i: `at`, ellers reaksjonens kompartment. */
function placements(id: string): string[] {
  const r = reaction(id)
  return r.participants.map((p) => `${p.side} ${p.m} @ ${p.at ?? r.compartment}`)
}

/* ---------- validering og status ---------- */

describe('fettsyrer og ketonlegemer: innholdet er gyldig', () => {
  test('valideringen gir ingen problemer for filene til dette området', () => {
    const ids = [...PATHWAYS, ...REACTIONS, ...ENZYMES, ...METABOLITES]
    const mine = problems.filter(
      (p) =>
        (p.file ?? '').endsWith('/beta-oxidation.yaml') ||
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

  test('veiene i leveren er tegnet (active), bruken av ketonlegemer i andre vev er det ikke', () => {
    // Aktiveringen, karnitinskyttelen, β-oksidasjonen, ketogenesen og acetonet er tegnet på
    // kartet (moduluke 14). Bruken av ketonlegemer skjer i vev utenfor leveren og står som en
    // stubb fra β-hydroksybutyrat (layout/ketogenesis.yaml).
    for (const id of PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe(
        id === 'ketone-body-utilization' ? 'drafted' : 'active',
      )
    }
    // Lipidsyntesen (triacylglyserol, moduluke 15) står i content/pathways/lipid-synthesis.yaml
    // og er tegnet på kartet (layout/lipid-synthesis.yaml).
    expect(graph.pathways.get('lipid-synthesis')?.status).toBe('active')
  })

  test('β-oksidasjonen har beholdt navnet og aliasene den hadde som planlagt vei', () => {
    expect(graph.pathways.get('beta-oxidation')?.name).toMatchObject({
      nb: 'β-oksidasjon av fettsyrer',
      en: 'β-oxidation of fatty acids',
      aliases: ['beta-oksidasjon', 'beta-oxidation', 'fettsyreoksidasjon'],
    })
  })

  test('hver reaksjon, hvert enzym og hver vei viser til forelesningen med sider som finnes', () => {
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
      for (const page of (ref?.loc ?? '').match(/\d+/g) ?? []) {
        expect(Number(page), `${id}: side ${page}`).toBeGreaterThanOrEqual(1)
        expect(Number(page), `${id}: side ${page}`).toBeLessThanOrEqual(LECTURE_PAGES)
      }
    }
  })

  test('hver reaksjon har «må kunne»-punkter, og hver vei har sammendrag', () => {
    for (const id of REACTIONS) {
      expect(reaction(id).core.mustKnow.length, id).toBeGreaterThanOrEqual(2)
    }
    for (const id of PATHWAYS) {
      expect(graph.pathways.get(id)?.summary?.length ?? 0, id).toBeGreaterThan(100)
    }
  })

  test('hver vei har et baneark med én rad per trinn', () => {
    for (const id of PATHWAYS) {
      const sheet = buildSheet(graph, id)
      expect(sheet?.pathwayStatus, id).toBe(id === 'ketone-body-utilization' ? 'drafted' : 'active')
      expect(sheet?.rows.length, id).toBe(graph.pathways.get(id)?.steps.length)
    }
  })

  test('trinn som går baklengs, har en merknad, og reaksjonen er reversibel', () => {
    const reversed = PATHWAYS.flatMap((id) =>
      pathwaySteps(graph, id)
        .filter((s) => s.step.dir === 'reverse')
        .map((s) => ({ pathway: id, ...s })),
    )
    expect(reversed.map((s) => `${s.pathway}: ${s.reaction.id}`)).toEqual([
      'ketogenesis: acetoacetyl-coa-thiolase',
      'ketogenesis: beta-hydroxybutyrate-dehydrogenase',
    ])
    for (const s of reversed) {
      expect(s.reaction.reversible, s.reaction.id).toBe(true)
      expect(s.step.note?.length ?? 0, s.reaction.id).toBeGreaterThan(20)
    }
  })
})

/* ---------- reversibilitet og regulering samlet ---------- */

describe('fettsyrer og ketonlegemer: reversibilitet og regulering', () => {
  test('reversible: forelesningens doble piler, og læreboka der veien bare er tegnet én vei', () => {
    const reversible = REACTIONS.filter((id) => reaction(id).reversible).sort()
    expect(reversible).toEqual(
      [
        // Tegnet med dobbel pil i forelesningen (s. 10, 21 og 22).
        'acetoacetyl-coa-thiolase',
        'acyl-coa-synthetase',
        'beta-hydroxybutyrate-dehydrogenase',
        // Enkel pil i veifigurene (s. 9, 12 og 14), men reversible etter læreboka. Hver
        // av dem sier det i review.note.
        'beta-hydroxyacyl-coa-dehydrogenase',
        'carnitine-acylcarnitine-translocase',
        'cpt1',
        'cpt2',
        'enoyl-coa-hydratase',
        'thiolase',
        'thiolase-last-round',
      ].sort(),
    )
    for (const id of [
      'beta-hydroxyacyl-coa-dehydrogenase',
      'carnitine-acylcarnitine-translocase',
      'cpt1',
      'cpt2',
      'enoyl-coa-hydratase',
      'thiolase',
      'thiolase-last-round',
    ]) {
      expect(reaction(id).review.note ?? '', id).toMatch(/ført\s+som\s+reversibel/)
      expect(reaction(id).review.note ?? '', id).toMatch(/Ikke\s+fra\s+forelesning/)
    }
    // Samme enzym og samme reaksjon skal ha samme verdi.
    expect(reaction('thiolase-last-round').reversible).toBe(
      reaction('acetoacetyl-coa-thiolase').reversible,
    )
    // Enveistrinnene.
    for (const id of [
      'acyl-coa-dehydrogenase',
      'hmg-coa-synthase',
      'hmg-coa-lyase',
      'acetoacetate-decarboxylase',
      'beta-ketoacyl-coa-transferase',
    ]) {
      expect(reaction(id).reversible, id).toBe(false)
    }
  })

  test('CPT-I er det eneste regulerte og det eneste hastighetsbegrensende trinnet', () => {
    const regulated = REACTIONS.filter((id) => reaction(id).regulation.length > 0)
    expect(regulated).toEqual(['cpt1'])
    const rateLimiting = REACTIONS.filter((id) => reaction(id).flags.includes('rate-limiting'))
    expect(rateLimiting).toEqual(['cpt1'])
  })

  test('malonyl-CoA hemmer CPT-I, og bare CPT-I', () => {
    // Malonyl-CoA er også hovedstoff nå: acetyl-CoA-karboksylase og fettsyresyntasen står i
    // content/reactions/lipid-synthesis.yaml (moduluke 15).
    expect(graph.metabolites.get('malonyl-coa')?.kind).toBe('main')
    const hits = regulatedBy(graph, 'malonyl-coa')
    expect(hits.map((hit) => hit.reaction.id)).toEqual(['cpt1'])
    expect(hits[0].regulation).toMatchObject({ effect: 'inhibits', mechanism: 'allosteric' })
    // CPT-II hemmes ikke.
    expect(reaction('cpt2').regulation).toEqual([])
  })

  test('lite energi (AMP) letter hemmingen indirekte, via AMPK og acetyl-CoA-karboksylase', () => {
    const amp = reaction('cpt1').regulation.find((r) => r.by === 'amp')
    expect(amp).toMatchObject({ effect: 'activates', mechanism: 'indirect' })
    expect(amp?.via ?? '').toMatch(/AMPK/)
    expect(amp?.via ?? '').toMatch(/acetyl-CoA-karboksylase/)
    // Ingen hormoner på CPT-I: forelesningen viser ikke insulin eller glukagon her.
    expect(
      reaction('cpt1')
        .regulation.map((r) => r.by)
        .sort(),
    ).toEqual(['amp', 'malonyl-coa'])
  })

  test('CPT-I har begge navnene eksamen bruker (CPT I og CAT I)', () => {
    const name = graph.enzymes.get('cpt1-enzyme')?.name
    expect(name?.abbr).toBe('CPT-I')
    expect(name?.aliases).toEqual(expect.arrayContaining(['CAT I', 'CPT-1', 'CPT I']))
    expect(name?.aliases).toEqual(
      expect.arrayContaining(['karnitin-acyltransferase I', 'carnitine acyltransferase I']),
    )
    const second = graph.enzymes.get('cpt2-enzyme')?.name
    expect(second?.abbr).toBe('CPT-II')
    expect(second?.aliases).toEqual(expect.arrayContaining(['CAT II', 'CPT-2']))
  })
})

/* ---------- trinn 1: aktivering ---------- */

describe('trinn 1: aktivering av fettsyren', () => {
  test('fettsyre + CoA + ATP gir acyl-CoA + AMP + PPᵢ', () => {
    expect(reactionLedger(reaction('acyl-coa-synthetase'))).toEqual({
      'fatty-acid': -1,
      coa: -1,
      atp: -1,
      'fatty-acyl-coa': 1,
      amp: 1,
      ppi: 1,
    })
  })

  test('ATP blir til AMP, ikke ADP, og parsjekken er slått av med begrunnelse', () => {
    const synthetase = reaction('acyl-coa-synthetase')
    expect(synthetase.participants.some((p) => p.m === 'adp')).toBe(false)
    expect(synthetase.skipChecks?.which).toEqual(['pairs'])
    expect(synthetase.skipChecks?.reason.length ?? 0).toBeGreaterThan(20)
  })

  test('enzymet sitter i ytre mitokondriemembran, og alt skjer på cytosolsiden', () => {
    const synthetase = reaction('acyl-coa-synthetase')
    expect(synthetase.compartment).toBe('omm')
    expect(synthetase.participants.map((p) => p.at)).toEqual(
      synthetase.participants.map(() => 'cytosol'),
    )
    expect(pathwayCrossings(graph, 'fatty-acid-activation')).toEqual([])
  })

  test('ΔG°′ er forelesningens tall: −15 for syntetasen og −19 for pyrofosfatasen', () => {
    expect(reaction('acyl-coa-synthetase').deltaG0).toBe(-15)
    expect(reaction('pyrophosphatase').deltaG0).toBe(-19)
  })

  test('veien er aktivering og så spalting av pyrofosfat, som går bare én vei', () => {
    expect(stepIds('fatty-acid-activation')).toEqual(['acyl-coa-synthetase', 'pyrophosphatase'])
    expect(reaction('pyrophosphatase').reversible).toBe(false)
    expect(
      pathwaySteps(graph, 'fatty-acid-activation').every((s) => s.step.dir === 'forward'),
    ).toBe(true)
  })

  test('netto: ett ATP blir til AMP + 2 Pᵢ, altså to energirike bindinger', () => {
    expect(pathwayLedger(graph, 'fatty-acid-activation')).toEqual({
      'fatty-acid': -1,
      coa: -1,
      atp: -1,
      water: -1,
      'fatty-acyl-coa': 1,
      amp: 1,
      pi: 2,
    })
    // Forelesningens tabell teller de to fosfatene som «2 ATP».
    expect(amount(pathwayLedger(graph, 'fatty-acid-activation'), 'pi')).toBe(
      ACTIVATION_COST_AS_COUNTED,
    )
    expect(graph.pathways.get('fatty-acid-activation')?.summary ?? '').toMatch(/2 ATP/)
  })
})

/* ---------- trinn 2: karnitinskyttelen ---------- */

describe('trinn 2: karnitinskyttelen', () => {
  const steps = pathwaySteps(graph, 'carnitine-shuttle')

  test('CPT-I, translokasen og CPT-II, i den rekkefølgen', () => {
    expect(steps.map((s) => s.reaction.id)).toEqual([
      'cpt1',
      'carnitine-acylcarnitine-translocase',
      'cpt2',
    ])
    expect(steps.every((s) => s.step.dir === 'forward' && s.step.times === 1)).toBe(true)
  })

  test('CPT-I sitter i ytre membran, translokasen og CPT-II i indre', () => {
    expect(steps.map((s) => s.reaction.compartment)).toEqual(['omm', 'imm', 'imm'])
    expect(graph.enzymes.get('carnitine-acylcarnitine-translocase-enzyme')?.kind).toBe(
      'transporter',
    )
    expect(reaction('carnitine-acylcarnitine-translocase').flags).toContain('transport')
  })

  test('hver deltaker i membranreaksjonene har et kompartment', () => {
    for (const s of steps) {
      for (const p of s.reaction.participants)
        expect(p.at, `${s.reaction.id}: ${p.m}`).toBeDefined()
    }
  })

  test('CPT-I: acyl-CoA og CoA på cytosolsiden, karnitin og acylkarnitin på innsiden', () => {
    expect(placements('cpt1').sort()).toEqual([
      'in carnitine @ ims',
      'in fatty-acyl-coa @ cytosol',
      'out coa @ cytosol',
      'out fatty-acyl-carnitine @ ims',
    ])
  })

  test('translokasen bytter acylkarnitin inn mot karnitin ut', () => {
    expect(placements('carnitine-acylcarnitine-translocase').sort()).toEqual([
      'in carnitine @ matrix',
      'in fatty-acyl-carnitine @ ims',
      'out carnitine @ ims',
      'out fatty-acyl-carnitine @ matrix',
    ])
    expect(reactionLedger(reaction('carnitine-acylcarnitine-translocase'))).toEqual({})
  })

  test('CPT-II gir acyl-CoA og fritt karnitin i matriks', () => {
    expect(placements('cpt2').sort()).toEqual([
      'in coa @ matrix',
      'in fatty-acyl-carnitine @ matrix',
      'out carnitine @ matrix',
      'out fatty-acyl-coa @ matrix',
    ])
  })

  test('nettoligningen er tom: skyttelen bruker ingen energi og ingen stoffer', () => {
    expect(pathwayLedger(graph, 'carnitine-shuttle')).toEqual({})
    expect(graph.pathways.get('carnitine-shuttle')?.net).toEqual({})
    for (const s of steps) {
      for (const id of ['atp', 'adp', 'gtp', 'nadh', 'fadh2']) {
        expect(amount(reactionLedger(s.reaction), id), `${s.reaction.id}: ${id}`).toBe(0)
      }
    }
  })

  test('utfallet: acyl-CoA er flyttet fra cytosol til matriks, og karnitinet er brukt om igjen', () => {
    expect(pathwayCrossings(graph, 'carnitine-shuttle')).toEqual([
      { id: 'fatty-acyl-coa', compartment: 'cytosol', amount: -1 },
      { id: 'fatty-acyl-coa', compartment: 'matrix', amount: 1 },
      // CoA krysser ikke membranen: ett frigjøres i cytosol, ett brukes i matriks.
      { id: 'coa', compartment: 'matrix', amount: -1 },
      { id: 'coa', compartment: 'cytosol', amount: 1 },
    ])
    const moved = pathwayCrossings(graph, 'carnitine-shuttle').map((c) => c.id)
    expect(moved).not.toContain('carnitine')
    expect(moved).not.toContain('fatty-acyl-carnitine')
  })

  test('karnitin er en bærer (sidebue), acylkarnitin er på linjen', () => {
    expect(graph.metabolites.get('carnitine')?.kind).toBe('currency')
    expect(graph.metabolites.get('fatty-acyl-carnitine')?.kind).toBe('main')
  })
})

/* ---------- trinn 3: β-oksidasjonen ---------- */

describe('trinn 3: β-oksidasjonen', () => {
  const steps = pathwaySteps(graph, 'beta-oxidation')

  test('fire reaksjoner som gjentas: oksidasjon, hydratisering, oksidasjon, tiolyse', () => {
    expect(steps.map((s) => s.reaction.id)).toEqual([...ROUND, 'thiolase-last-round'])
    expect(graph.pathways.get('beta-oxidation')?.topology).toBe('spiral')
  })

  test('alt skjer i mitokondriematriks, og alle trinn går forover', () => {
    expect(steps.map((s) => s.reaction.compartment)).toEqual(steps.map(() => 'matrix'))
    expect(steps.every((s) => s.step.dir === 'forward')).toBe(true)
    expect(graph.pathways.get('beta-oxidation')?.compartments).toEqual(['matrix'])
  })

  test('den første oksidasjonen bruker FAD, den andre NAD⁺', () => {
    expect(reactionLedger(reaction('acyl-coa-dehydrogenase'))).toEqual({
      'fatty-acyl-coa': -1,
      fad: -1,
      'enoyl-coa': 1,
      fadh2: 1,
    })
    expect(reactionLedger(reaction('beta-hydroxyacyl-coa-dehydrogenase'))).toEqual({
      'beta-hydroxyacyl-coa': -1,
      nad: -1,
      'beta-ketoacyl-coa': 1,
      nadh: 1,
      proton: 1,
    })
  })

  test('hydratiseringen bruker vann, og tiolysen bruker koenzym A', () => {
    expect(reactionLedger(reaction('enoyl-coa-hydratase'))).toEqual({
      'enoyl-coa': -1,
      water: -1,
      'beta-hydroxyacyl-coa': 1,
    })
    expect(reactionLedger(reaction('thiolase'))).toEqual({
      'beta-ketoacyl-coa': -1,
      coa: -1,
      'fatty-acyl-coa': 1,
      'acetyl-coa': 1,
    })
  })

  test('én runde gir 1 FADH₂, 1 NADH og 1 acetyl-CoA, og kjeden er to karbon kortere', () => {
    const round = addLedgers(...ROUND.map((id) => reactionLedger(reaction(id))))
    expect(round).toEqual({
      fad: -1,
      fadh2: 1,
      water: -1,
      nad: -1,
      nadh: 1,
      proton: 1,
      coa: -1,
      'acetyl-coa': 1,
    })
    // Acyl-CoA går inn og kommer ut igjen (to karbon kortere), så det går i null her.
    expect(amount(round, 'fatty-acyl-coa')).toBe(0)
    expect(graph.metabolites.get('acetyl-coa')?.carbons).toBe(2)
  })

  test('hver runde henger sammen: produktet i ett trinn er substratet i det neste', () => {
    const chain = ROUND.map((id) =>
      pathwaySteps(graph, 'beta-oxidation').find((s) => s.reaction.id === id)!,
    )
    for (let i = 0; i < chain.length - 1; i++) {
      const produced = chain[i].products.map((p) => p.m)
      const consumed = chain[i + 1].substrates.map((p) => p.m)
      expect(
        consumed.some((m) => produced.includes(m)),
        chain[i + 1].reaction.id,
      ).toBe(true)
    }
    // Tiolysen gir tilbake det stoffet runden startet med.
    expect(chain[3].products.map((p) => p.m)).toContain(chain[0].substrates[0].m)
  })

  test('palmitoyl-CoA (16 karbon) går sju runder: seks vanlige tiolyser og én siste', () => {
    const carbons = 16
    const rounds = carbons / 2 - 1
    expect(rounds).toBe(7)
    expect(steps.map((s) => s.step.times)).toEqual([rounds, rounds, rounds, rounds - 1, 1])
  })

  test('den siste tiolysen gir to acetyl-CoA', () => {
    expect(reactionLedger(reaction('thiolase-last-round'))).toEqual({
      'beta-ketoacyl-coa': -1,
      coa: -1,
      'acetyl-coa': 2,
    })
  })

  test('forelesningens tabell: palmitoyl-CoA gir 8 acetyl-CoA, 7 FADH₂ og 7 NADH', () => {
    expect(pathwayLedger(graph, 'beta-oxidation')).toEqual({
      'fatty-acyl-coa': -1,
      'acetyl-coa': 8,
      coa: -7,
      fad: -7,
      fadh2: 7,
      nad: -7,
      nadh: 7,
      proton: 7,
      water: -7,
    })
  })

  test('alle 16 karbon ender i acetyl-CoA, og ingen mellomprodukter står igjen', () => {
    const net = pathwayLedger(graph, 'beta-oxidation')
    expect(amount(net, 'acetyl-coa') * 2).toBe(16)
    for (const id of ['enoyl-coa', 'beta-hydroxyacyl-coa', 'beta-ketoacyl-coa']) {
      expect(amount(net, id), id).toBe(0)
    }
  })

  test('β-oksidasjonen selv danner og bruker ingen ATP', () => {
    const net = pathwayLedger(graph, 'beta-oxidation')
    for (const id of ['atp', 'adp', 'gtp', 'amp', 'pi']) expect(amount(net, id), id).toBe(0)
  })

  test('ingen av de fire enzymene i runden er regulert, og ingen brukes baklengs', () => {
    for (const id of [...ROUND, 'thiolase-last-round']) {
      expect(reaction(id).regulation, id).toEqual([])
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

  test('acyl-CoA-dehydrogenase har FAD som prostetisk gruppe og MCAD som navngitt variant', () => {
    const enzyme = graph.enzymes.get('acyl-coa-dehydrogenase-enzyme')
    expect(enzyme?.cofactors.map((c) => [c.name.nb, c.role, c.vitamin])).toEqual([
      ['FAD', 'prosthetic-group', 'B2'],
    ])
    expect(enzyme?.isozymes.map((i) => [i.id, i.name.abbr])).toEqual([['mcad', 'MCAD']])
    expect(enzyme?.isozymes[0].properties ?? '').toMatch(/nyfødtscreening/)
  })

  test('de tre trinnene samlet: fra fettsyre i cytosol til 8 acetyl-CoA i matriks', () => {
    const total = addLedgers(
      pathwayLedger(graph, 'fatty-acid-activation'),
      pathwayLedger(graph, 'carnitine-shuttle'),
      pathwayLedger(graph, 'beta-oxidation'),
    )
    expect(total).toEqual({
      'fatty-acid': -1,
      'acetyl-coa': 8,
      atp: -1,
      amp: 1,
      pi: 2,
      coa: -8,
      water: -8,
      fad: -7,
      fadh2: 7,
      nad: -7,
      nadh: 7,
      proton: 7,
    })
  })

  test('foreleserens regnestykke for palmitat går opp med det utregnede: ca. 106 ATP', () => {
    const net = pathwayLedger(graph, 'beta-oxidation')
    const acetylCoa = amount(net, 'acetyl-coa')
    const fadh2 = amount(net, 'fadh2') + acetylCoa * TCA_PER_ACETYL_COA.fadh2
    const nadh = amount(net, 'nadh') + acetylCoa * TCA_PER_ACETYL_COA.nadh
    const gtp = acetylCoa * TCA_PER_ACETYL_COA.gtp
    expect([fadh2, nadh, gtp]).toEqual([15, 31, 8])
    expect(fadh2 * ATP_PER_FADH2).toBe(22.5)
    expect(nadh * ATP_PER_NADH).toBe(77.5)
    const total = -ACTIVATION_COST_AS_COUNTED + gtp + fadh2 * ATP_PER_FADH2 + nadh * ATP_PER_NADH
    expect(total).toBe(106)
    // Tallet regnes ikke ut av appen. Det står i sammendraget, med forelesningens ord.
    const summary = graph.pathways.get('beta-oxidation')?.summary ?? ''
    expect(summary).toMatch(/ca\. 106 ATP/)
    expect(summary).toMatch(/22,5/)
    expect(summary).toMatch(/77,5/)
  })

  test('ingen P/O-forhold er bakt inn i times', () => {
    for (const id of PATHWAYS) {
      for (const s of pathwaySteps(graph, id)) {
        expect(Number.isInteger(s.step.times), `${id}: ${s.reaction.id}`).toBe(true)
      }
    }
  })
})

/* ---------- ketonlegemer ---------- */

describe('ketogenesen', () => {
  const steps = pathwaySteps(graph, 'ketogenesis')

  test('tiolase, HMG-CoA-syntase, HMG-CoA-lyase og β-hydroksybutyratdehydrogenase', () => {
    expect(steps.map((s) => [s.reaction.id, s.step.dir])).toEqual([
      ['acetoacetyl-coa-thiolase', 'reverse'],
      ['hmg-coa-synthase', 'forward'],
      ['hmg-coa-lyase', 'forward'],
      ['beta-hydroxybutyrate-dehydrogenase', 'reverse'],
    ])
  })

  test('skjer i mitokondriematriks', () => {
    expect(steps.map((s) => s.reaction.compartment)).toEqual(steps.map(() => 'matrix'))
  })

  test('de tre første trinnene: to acetyl-CoA blir til ett acetoacetat', () => {
    const toAcetoacetate = addLedgers(
      reactionLedger(reaction('acetoacetyl-coa-thiolase'), 'reverse'),
      reactionLedger(reaction('hmg-coa-synthase')),
      reactionLedger(reaction('hmg-coa-lyase')),
    )
    expect(toAcetoacetate).toEqual({ 'acetyl-coa': -2, acetoacetate: 1, coa: 2, water: -1 })
  })

  test('HMG-CoA-syntase bruker en tredje acetyl-CoA, og lyasen gir én tilbake', () => {
    expect(reactionLedger(reaction('hmg-coa-synthase'))).toEqual({
      'acetoacetyl-coa': -1,
      'acetyl-coa': -1,
      water: -1,
      'hmg-coa': 1,
      coa: 1,
    })
    expect(reactionLedger(reaction('hmg-coa-lyase'))).toEqual({
      'hmg-coa': -1,
      acetoacetate: 1,
      'acetyl-coa': 1,
    })
  })

  test('netto: 2 acetyl-CoA + NADH + H⁺ + H₂O gir β-hydroksybutyrat + NAD⁺ + 2 CoA', () => {
    expect(pathwayLedger(graph, 'ketogenesis')).toEqual({
      'acetyl-coa': -2,
      'beta-hydroxybutyrate': 1,
      coa: 2,
      nadh: -1,
      proton: -1,
      nad: 1,
      water: -1,
    })
  })

  test('karbonene: 2 + 2 = 4, og HMG-CoA har 6', () => {
    const carbons = (id: string) => graph.metabolites.get(id)?.carbons
    expect(carbons('acetoacetyl-coa')).toBe(4)
    expect(carbons('hmg-coa')).toBe(6)
    expect(carbons('acetoacetate')).toBe(4)
    expect(carbons('beta-hydroxybutyrate')).toBe(4)
    expect(carbons('acetone')).toBe(3)
    expect(carbons('succinyl-coa')).toBe(4)
    expect(carbons('propionyl-coa')).toBe(3)
  })

  test('aceton dannes fra acetoacetat ved at CO₂ spaltes av (egen vei)', () => {
    expect(stepIds('acetone-formation')).toEqual(['acetoacetate-decarboxylase'])
    expect(pathwayLedger(graph, 'acetone-formation')).toEqual({
      acetoacetate: -1,
      acetone: 1,
      'carbon-dioxide': 1,
    })
    expect(reaction('acetoacetate-decarboxylase').reversible).toBe(false)
  })

  test('aceton: forelesningens enzymnavn er fulgt, og avviket fra læreboka står i notatet', () => {
    expect(reaction('acetoacetate-decarboxylase').enzyme).toBe('acetoacetate-decarboxylase-enzyme')
    expect(graph.enzymes.get('acetoacetate-decarboxylase-enzyme')?.note ?? '').toMatch(/spontan/)
    expect(reaction('acetoacetate-decarboxylase').review.note ?? '').toMatch(/spontan/)
  })

  test('hvorfor ketonlegemer dannes ved faste står som «må kunne», merket som tillegg', () => {
    const synthase = reaction('hmg-coa-synthase')
    const point = synthase.core.mustKnow.find((p) => /faste/.test(p)) ?? ''
    expect(point).toMatch(/oksaloacetat/)
    expect(point).toMatch(/glukoneogenese/)
    expect(point).toMatch(/sitronsyresyklusen/)
    expect(synthase.review.note ?? '').toMatch(/Ikke fra forelesning/)
    expect(synthase.review.sources.map((s) => s.source)).toContain('lecture-gluconeogenesis')
    expect(graph.pathways.get('ketogenesis')?.summary ?? '').toMatch(/oksaloacetat/)
  })
})

describe('bruk av ketonlegemer i vev utenfor leveren', () => {
  const steps = pathwaySteps(graph, 'ketone-body-utilization')

  test('β-hydroksybutyratdehydrogenase, β-ketoacyl-CoA-transferase og tiolase', () => {
    expect(steps.map((s) => [s.reaction.id, s.step.dir])).toEqual([
      ['beta-hydroxybutyrate-dehydrogenase', 'forward'],
      ['beta-ketoacyl-coa-transferase', 'forward'],
      ['acetoacetyl-coa-thiolase', 'forward'],
    ])
    expect(steps.map((s) => s.reaction.compartment)).toEqual(steps.map(() => 'matrix'))
  })

  test('koenzym A til acetoacetat kommer fra suksinyl-CoA, ikke fra ATP', () => {
    expect(reactionLedger(reaction('beta-ketoacyl-coa-transferase'))).toEqual({
      acetoacetate: -1,
      'succinyl-coa': -1,
      'acetoacetyl-coa': 1,
      succinate: 1,
    })
    expect(reaction('beta-ketoacyl-coa-transferase').reversible).toBe(false)
  })

  test('netto: β-hydroksybutyrat gir 2 acetyl-CoA og 1 NADH, og koster ett suksinyl-CoA', () => {
    expect(pathwayLedger(graph, 'ketone-body-utilization')).toEqual({
      'beta-hydroxybutyrate': -1,
      'acetyl-coa': 2,
      nad: -1,
      nadh: 1,
      proton: 1,
      'succinyl-coa': -1,
      succinate: 1,
      coa: -1,
    })
  })

  test('ketonlegemet frakter både acetylgruppene og reduksjonskraften fra lever til vev', () => {
    // Leveren legger inn 2 acetyl-CoA og 1 NADH, vevet får ut 2 acetyl-CoA og 1 NADH.
    // Det eneste som går med på rundturen, er CoA fra ett suksinyl-CoA.
    const roundTrip = addLedgers(
      pathwayLedger(graph, 'ketogenesis'),
      pathwayLedger(graph, 'ketone-body-utilization'),
    )
    expect(roundTrip).toEqual({ 'succinyl-coa': -1, succinate: 1, coa: 1, water: -1 })
  })

  test('samme dehydrogenase og samme tiolase som i ketogenesen, i motsatt retning', () => {
    const users = (id: string) =>
      pathwaysOfReaction(graph, id)
        .map((hit) => `${hit.pathway.id}: ${hit.step.dir}`)
        .sort()
    expect(users('beta-hydroxybutyrate-dehydrogenase')).toEqual([
      'ketogenesis: reverse',
      'ketone-body-utilization: forward',
    ])
    expect(users('acetoacetyl-coa-thiolase')).toEqual([
      'ketogenesis: reverse',
      'ketone-body-utilization: forward',
    ])
  })

  test('forelesningen bruker navnet tiolase om tre reaksjoner, og de deler ett enzym', () => {
    const reactions = reactionsOfEnzyme(graph, 'thiolase-enzyme')
      .map((r) => r.id)
      .sort()
    expect(reactions).toEqual(['acetoacetyl-coa-thiolase', 'thiolase', 'thiolase-last-round'])
    expect(graph.enzymes.get('thiolase-enzyme')?.name.aliases).toEqual(
      expect.arrayContaining(['acyl-CoA-acetyltransferase']),
    )
  })

  test('det som ikke står i forelesningen, er merket: hvorfor leveren ikke bruker ketonlegemer', () => {
    expect(graph.enzymes.get('beta-ketoacyl-coa-transferase-enzyme')?.review.note ?? '').toMatch(
      /Ikke fra forelesning/,
    )
    expect(graph.pathways.get('ketone-body-utilization')?.review.note ?? '').toMatch(
      /Ikke fra forelesning/,
    )
  })
})

/* ---------- sidegreiner ---------- */

describe('forgreninger til andre veier', () => {
  const junctions = (id: string) =>
    (graph.metabolites.get(id)?.junctions ?? []).map((j) => j.pathway)

  test('oddetallsfettsyrer: propionyl-CoA peker mot sitronsyresyklusen, og B12 er nevnt', () => {
    expect(junctions('propionyl-coa')).toEqual(['tca-cycle'])
    expect(graph.metabolites.get('propionyl-coa')?.junctions[0].note ?? '').toMatch(/B12/)
    expect(graph.pathways.get('beta-oxidation')?.summary ?? '').toMatch(/propionyl-CoA/)
  })

  test('malonyl-CoA peker mot fettsyresyntesen', () => {
    // `lipid-synthesis` er syntesen av triacylglyserol (området vest for DHAP). Malonyl-CoA
    // brukes i fettsyresyntesen, samme vei som acetyl-CoA og sitrat peker på
    // (content/metabolites/tca.yaml).
    expect(junctions('malonyl-coa')).toEqual(['fatty-acid-synthesis'])
    expect(junctions('fatty-acid')).toEqual(['lipid-synthesis', 'fatty-acid-synthesis'])
    expect(junctions('acetyl-coa')).toContain('fatty-acid-synthesis')
  })

  test('alle forgreningene peker på veier som finnes', () => {
    for (const id of METABOLITES) {
      for (const pathwayId of junctions(id)) {
        expect(graph.pathways.has(pathwayId), `${id} → ${pathwayId}`).toBe(true)
      }
    }
  })

  test('umettede og svært langkjedede fettsyrer er beskrevet i sammendraget', () => {
    const summary = graph.pathways.get('beta-oxidation')?.summary ?? ''
    expect(summary).toMatch(/isomerase/)
    expect(summary).toMatch(/reduktase/)
    expect(summary).toMatch(/peroksisomene/)
    expect(summary).toMatch(/H₂O₂/)
  })
})
