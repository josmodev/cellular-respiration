// Fasittester for nukleotidmetabolismen (content/*/nucleotides.yaml, moduluke 16).
//
// Tallene og listene her er skrevet uavhengig av YAML-filene, etter forelesningene
// «Nukleotidmetabolismen» (Jahnsen, J) og «Nukleotider og DNA» (Sekulić, S), slik at en
// feil i en reaksjon, en kofaktor på feil side eller en regulering på feil trinn blir fanget.
// Regnskapet regnes alltid ut fra støkiometrien, aldri fra `net` i veien.
//
// Grunnstoffregnskapet: ingen andre tester i prosjektet kontrollerer grunnstoff eller ladning
// i reaksjonene (bare karbon, i valideringen). Her kontrolleres karbon, nitrogen, oksygen og
// fosfor for hvert trinn med en egen tabell (ATOMS) over antall atomer, skrevet etter
// molekylformlene i PubChem, ikke etter YAML-filene. Hydrogen og ladning kontrolleres ikke:
// forelesningens figurer skriver ikke H⁺ konsekvent (NH₃ og NH₄⁺, ionisert og ikke), og
// innholdet følger figurene. Trinnene der figuren utelater vann, står i en egen unntaksliste
// (WATER_LEFT_OUT), og hvert unntak må ha et notat i innholdet som sier det.
import { describe, expect, test } from 'vitest'
import { pathwayLedger, type Ledger } from '../src/derive/energy'
import { pathwayWeeks, reactionWeeks, weeksOf } from '../src/derive/moduleWeeks'
import { computeLayout } from '../src/derive/layout'
import { pathwaySteps, pathwaysOfReaction, reactionById } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import type { Reaction } from '../src/model/schema'
import { loadQuiz } from '../src/quiz/load'

const { graph, problems } = loadGraph()

const J = 'lecture-nucleotide-metabolism'
const S = 'lecture-dna-nucleotides'

/* ---------- fasit ---------- */

/** Veiene, trinnene i rekkefølge og antall ganger per gjennomløp. */
const PATHWAYS: Record<string, [string, number][]> = {
  'prpp-synthesis': [['prpp-synthetase', 1]],
  'purine-synthesis': [
    ['glutamine-prpp-amidotransferase', 1],
    ['phosphoribosylamine-to-imp', 1],
  ],
  'amp-from-imp': [
    ['adenylosuccinate-synthetase', 1],
    ['adenylosuccinate-lyase', 1],
  ],
  'gmp-from-imp': [
    ['imp-dehydrogenase', 1],
    ['gmp-synthetase', 1],
  ],
  'nucleotide-phosphorylation': [
    ['adenylate-kinase', 1],
    ['guanylate-kinase', 1],
    ['ndp-kinase-gdp', 1],
    ['ndp-kinase-cdp', 1],
  ],
  'deoxyribonucleotide-synthesis': [
    ['ribonucleotide-reductase', 1],
    ['thioredoxin-reductase', 1],
  ],
  'purine-salvage': [
    ['hgprt-hypoxanthine', 1],
    ['hgprt-guanine', 1],
    ['aprt', 1],
    ['adenosine-kinase', 1],
  ],
  // Tre veier som deler trinnene fra inosin og fra xantin (J s. 32).
  'purine-degradation-amp-via-imp': [
    ['amp-deaminase', 1],
    ['nucleotidase-imp', 1],
    ['pnp-inosine', 1],
    ['xanthine-oxidase-hypoxanthine', 1],
    ['xanthine-oxidase-xanthine', 1],
  ],
  'purine-degradation-amp-via-adenosine': [
    ['nucleotidase-amp', 1],
    ['adenosine-deaminase', 1],
    ['pnp-inosine', 1],
    ['xanthine-oxidase-hypoxanthine', 1],
    ['xanthine-oxidase-xanthine', 1],
  ],
  'purine-degradation-gmp': [
    ['nucleotidase-gmp', 1],
    ['pnp-guanosine', 1],
    ['guanase', 1],
    ['xanthine-oxidase-xanthine', 1],
  ],
  'pyrimidine-synthesis': [
    ['carbamoyl-phosphate-synthetase-2', 1],
    ['aspartate-transcarbamoylase', 1],
    ['dihydroorotase', 1],
    ['dihydroorotate-dehydrogenase', 1],
    ['orotate-phosphoribosyltransferase', 1],
    ['omp-decarboxylase', 1],
    ['ump-kinase', 1],
    ['ndp-kinase-udp', 1],
    ['ctp-synthetase', 1],
  ],
  'thymidylate-synthesis': [
    ['thymidylate-synthase', 1],
    ['dihydrofolate-reductase', 1],
  ],
}

/** Veiene som er tegnet på kartet: nysyntesen og nedbrytningen av puriner. */
const DRAWN_PATHWAYS: readonly string[] = [
  'prpp-synthesis',
  'purine-synthesis',
  'amp-from-imp',
  'gmp-from-imp',
  'purine-degradation-amp-via-imp',
  'purine-degradation-amp-via-adenosine',
  'purine-degradation-gmp',
]

const OWN_PATHWAYS = Object.keys(PATHWAYS)
const OWN_REACTIONS = [...new Set(Object.values(PATHWAYS).flatMap((s) => s.map(([id]) => id)))]

/** Hovedsubstrat → hovedprodukt og sidestoffene, slik figurene viser trinnet. */
const EQUATIONS: Record<string, { in: Record<string, number>; out: Record<string, number> }> = {
  // J s. 23, S s. 69
  'prpp-synthetase': {
    in: { 'ribose-5-phosphate': 1, atp: 1 },
    out: { prpp: 1, amp: 1 },
  },
  // J s. 25
  'glutamine-prpp-amidotransferase': {
    in: { prpp: 1, glutamine: 1, water: 1 },
    out: { '5-phosphoribosylamine': 1, glutamate: 1, ppi: 1 },
  },
  // J s. 25: summen av de ni trinnene. Figuren tegner H₂O inn ved syntetasen som henter
  // nitrogen fra glutamin og ved adenylosuksinatlyasen, og ut ved syklohydrolasen. Vannet ved
  // lyasen er utelatt (spaltingen bruker ikke vann, notatet på reaksjonen), så vannet går i
  // null. Oksygenregnskapet under (ATOMS) bekrefter at summen uten vann går opp.
  'phosphoribosylamine-to-imp': {
    in: {
      '5-phosphoribosylamine': 1,
      glycine: 1,
      glutamine: 1,
      aspartate: 1,
      'carbon-dioxide': 1,
      'n10-formyl-thf': 2,
      atp: 4,
    },
    out: { imp: 1, glutamate: 1, fumarate: 1, tetrahydrofolate: 2, adp: 4, pi: 4 },
  },
  // J s. 27
  'adenylosuccinate-synthetase': {
    in: { imp: 1, aspartate: 1, gtp: 1 },
    out: { adenylosuccinate: 1, gdp: 1, pi: 1 },
  },
  'adenylosuccinate-lyase': { in: { adenylosuccinate: 1 }, out: { amp: 1, fumarate: 1 } },
  'imp-dehydrogenase': {
    in: { imp: 1, nad: 1, water: 1 },
    out: { xmp: 1, nadh: 1, proton: 1 },
  },
  // J s. 27: ATP → AMP + PPᵢ, uten vann.
  'gmp-synthetase': {
    in: { xmp: 1, glutamine: 1, atp: 1 },
    out: { gmp: 1, glutamate: 1, amp: 1, ppi: 1 },
  },
  // J s. 28, S s. 71 og 75
  'adenylate-kinase': { in: { amp: 1, atp: 1 }, out: { adp: 2 } },
  'guanylate-kinase': { in: { gmp: 1, atp: 1 }, out: { gdp: 1, adp: 1 } },
  'ndp-kinase-gdp': { in: { gdp: 1, atp: 1 }, out: { gtp: 1, adp: 1 } },
  'ndp-kinase-cdp': { in: { cdp: 1, atp: 1 }, out: { ctp: 1, adp: 1 } },
  'ndp-kinase-udp': { in: { udp: 1, atp: 1 }, out: { utp: 1, adp: 1 } },
  'ump-kinase': { in: { ump: 1, atp: 1 }, out: { udp: 1, adp: 1 } },
  // J s. 30, S s. 78
  'ribonucleotide-reductase': {
    in: { 'ribonucleoside-diphosphate': 1, 'thioredoxin-reduced': 1 },
    out: { 'deoxyribonucleoside-diphosphate': 1, 'thioredoxin-oxidized': 1, water: 1 },
  },
  'thioredoxin-reductase': {
    in: { 'thioredoxin-oxidized': 1, nadph: 1, proton: 1 },
    out: { 'thioredoxin-reduced': 1, nadp: 1 },
  },
  // J s. 35 og 36, S s. 72
  'hgprt-hypoxanthine': { in: { hypoxanthine: 1, prpp: 1 }, out: { imp: 1, ppi: 1 } },
  'hgprt-guanine': { in: { guanine: 1, prpp: 1 }, out: { gmp: 1, ppi: 1 } },
  aprt: { in: { adenine: 1, prpp: 1 }, out: { amp: 1, ppi: 1 } },
  'adenosine-kinase': { in: { adenosine: 1, atp: 1 }, out: { amp: 1, adp: 1 } },
  // J s. 32 (NH₃ er ført som ammonium)
  'amp-deaminase': { in: { amp: 1, water: 1 }, out: { imp: 1, ammonium: 1 } },
  'nucleotidase-amp': { in: { amp: 1, water: 1 }, out: { adenosine: 1, pi: 1 } },
  'nucleotidase-imp': { in: { imp: 1, water: 1 }, out: { inosine: 1, pi: 1 } },
  'nucleotidase-gmp': { in: { gmp: 1, water: 1 }, out: { guanosine: 1, pi: 1 } },
  'adenosine-deaminase': { in: { adenosine: 1, water: 1 }, out: { inosine: 1, ammonium: 1 } },
  'pnp-inosine': {
    in: { inosine: 1, pi: 1 },
    out: { hypoxanthine: 1, 'ribose-1-phosphate': 1 },
  },
  'pnp-guanosine': { in: { guanosine: 1, pi: 1 }, out: { guanine: 1, 'ribose-1-phosphate': 1 } },
  guanase: { in: { guanine: 1, water: 1 }, out: { xanthine: 1, ammonium: 1 } },
  'xanthine-oxidase-hypoxanthine': {
    in: { hypoxanthine: 1, oxygen: 1, water: 1 },
    out: { xanthine: 1, 'hydrogen-peroxide': 1 },
  },
  'xanthine-oxidase-xanthine': {
    in: { xanthine: 1, oxygen: 1, water: 1 },
    out: { 'uric-acid': 1, 'hydrogen-peroxide': 1 },
  },
  // J s. 45 og 46: CO₂ og ingen vann (Sekulić skriver HCO₃⁻ og H₂O)
  'carbamoyl-phosphate-synthetase-2': {
    in: { glutamine: 1, 'carbon-dioxide': 1, atp: 2 },
    out: { 'carbamoyl-phosphate': 1, glutamate: 1, adp: 2, pi: 1 },
  },
  'aspartate-transcarbamoylase': {
    in: { 'carbamoyl-phosphate': 1, aspartate: 1 },
    out: { 'carbamoyl-aspartate': 1, pi: 1 },
  },
  dihydroorotase: { in: { 'carbamoyl-aspartate': 1 }, out: { dihydroorotate: 1, water: 1 } },
  'dihydroorotate-dehydrogenase': {
    in: { dihydroorotate: 1, fmn: 1 },
    out: { orotate: 1, fmnh2: 1 },
  },
  'orotate-phosphoribosyltransferase': { in: { orotate: 1, prpp: 1 }, out: { omp: 1, ppi: 1 } },
  'omp-decarboxylase': { in: { omp: 1 }, out: { ump: 1, 'carbon-dioxide': 1 } },
  // J s. 47, S s. 75
  'ctp-synthetase': {
    in: { utp: 1, glutamine: 1, atp: 1 },
    out: { ctp: 1, glutamate: 1, adp: 1, pi: 1 },
  },
  // J s. 48 og 51, S s. 79
  'thymidylate-synthase': {
    in: { dump: 1, 'methylene-thf': 1 },
    out: { dtmp: 1, dihydrofolate: 1 },
  },
  'dihydrofolate-reductase': {
    in: { dihydrofolate: 1, nadph: 1, proton: 1 },
    out: { tetrahydrofolate: 1, nadp: 1 },
  },
}

/**
 * Antall C, N, O og P, etter molekylformlene i PubChem (oppslag på stoffnavn, ikke etter
 * YAML-filene). Ionisering endrer bare H og ladning, så formelen for den nøytrale syren
 * gir de samme tallene. Folatene regnes bare med det ene karbonfragmentet de bærer, fordi
 * resten av molekylet går i null: N¹⁰-formyl-THF (C20H23N7O7) minus THF (C19H23N7O6) er
 * C1 O1, metylen-THF (C20H23N7O6) minus THF er C1, og dihydrofolat (C19H21N7O6) er THF
 * med to H færre. Kofaktorpar som bare flytter hydrogen (NAD⁺/NADH, NADP⁺/NADPH,
 * FMN/FMNH₂) står med 0, fordi de går i null.
 */
const ATOMS: Record<string, { C: number; N: number; O: number; P: number }> = {
  'ribose-5-phosphate': { C: 5, N: 0, O: 8, P: 1 }, // C5H11O8P
  prpp: { C: 5, N: 0, O: 14, P: 3 }, // C5H13O14P3
  '5-phosphoribosylamine': { C: 5, N: 1, O: 7, P: 1 }, // C5H12NO7P
  glycine: { C: 2, N: 1, O: 2, P: 0 }, // C2H5NO2
  glutamine: { C: 5, N: 2, O: 3, P: 0 }, // C5H10N2O3
  glutamate: { C: 5, N: 1, O: 4, P: 0 }, // C5H9NO4
  aspartate: { C: 4, N: 1, O: 4, P: 0 }, // C4H7NO4
  fumarate: { C: 4, N: 0, O: 4, P: 0 }, // C4H4O4
  'carbon-dioxide': { C: 1, N: 0, O: 2, P: 0 },
  ammonium: { C: 0, N: 1, O: 0, P: 0 },
  'n10-formyl-thf': { C: 1, N: 0, O: 1, P: 0 }, // formylgruppen
  'methylene-thf': { C: 1, N: 0, O: 0, P: 0 }, // metylengruppen
  tetrahydrofolate: { C: 0, N: 0, O: 0, P: 0 },
  dihydrofolate: { C: 0, N: 0, O: 0, P: 0 },
  imp: { C: 10, N: 4, O: 8, P: 1 }, // C10H13N4O8P
  xmp: { C: 10, N: 4, O: 9, P: 1 }, // C10H13N4O9P
  gmp: { C: 10, N: 5, O: 8, P: 1 }, // C10H14N5O8P
  amp: { C: 10, N: 5, O: 7, P: 1 }, // C10H14N5O7P
  adenylosuccinate: { C: 14, N: 5, O: 11, P: 1 }, // C14H18N5O11P
  atp: { C: 10, N: 5, O: 13, P: 3 }, // C10H16N5O13P3
  adp: { C: 10, N: 5, O: 10, P: 2 }, // C10H15N5O10P2
  gtp: { C: 10, N: 5, O: 14, P: 3 }, // C10H16N5O14P3
  gdp: { C: 10, N: 5, O: 11, P: 2 }, // C10H15N5O11P2
  adenine: { C: 5, N: 5, O: 0, P: 0 }, // C5H5N5
  guanine: { C: 5, N: 5, O: 1, P: 0 }, // C5H5N5O
  hypoxanthine: { C: 5, N: 4, O: 1, P: 0 }, // C5H4N4O
  xanthine: { C: 5, N: 4, O: 2, P: 0 }, // C5H4N4O2
  'uric-acid': { C: 5, N: 4, O: 3, P: 0 }, // C5H4N4O3
  adenosine: { C: 10, N: 5, O: 4, P: 0 }, // C10H13N5O4
  inosine: { C: 10, N: 4, O: 5, P: 0 }, // C10H12N4O5
  guanosine: { C: 10, N: 5, O: 5, P: 0 }, // C10H13N5O5
  'ribose-1-phosphate': { C: 5, N: 0, O: 8, P: 1 }, // C5H11O8P
  'carbamoyl-phosphate': { C: 1, N: 1, O: 5, P: 1 }, // CH4NO5P
  'carbamoyl-aspartate': { C: 5, N: 2, O: 5, P: 0 }, // C5H8N2O5
  dihydroorotate: { C: 5, N: 2, O: 4, P: 0 }, // C5H6N2O4
  orotate: { C: 5, N: 2, O: 4, P: 0 }, // C5H4N2O4
  omp: { C: 10, N: 2, O: 11, P: 1 }, // C10H13N2O11P
  ump: { C: 9, N: 2, O: 9, P: 1 }, // C9H13N2O9P
  udp: { C: 9, N: 2, O: 12, P: 2 }, // C9H14N2O12P2
  utp: { C: 9, N: 2, O: 15, P: 3 }, // C9H15N2O15P3
  cdp: { C: 9, N: 3, O: 11, P: 2 }, // C9H15N3O11P2
  ctp: { C: 9, N: 3, O: 14, P: 3 }, // C9H16N3O14P3
  dump: { C: 9, N: 2, O: 8, P: 1 }, // C9H13N2O8P
  dtmp: { C: 10, N: 2, O: 8, P: 1 }, // C10H15N2O8P
  pi: { C: 0, N: 0, O: 4, P: 1 }, // H3PO4
  ppi: { C: 0, N: 0, O: 7, P: 2 }, // H4P2O7
  water: { C: 0, N: 0, O: 1, P: 0 },
  proton: { C: 0, N: 0, O: 0, P: 0 },
  oxygen: { C: 0, N: 0, O: 2, P: 0 },
  'hydrogen-peroxide': { C: 0, N: 0, O: 2, P: 0 },
  nad: { C: 0, N: 0, O: 0, P: 0 },
  nadh: { C: 0, N: 0, O: 0, P: 0 },
  nadp: { C: 0, N: 0, O: 0, P: 0 },
  nadph: { C: 0, N: 0, O: 0, P: 0 },
  fmn: { C: 0, N: 0, O: 0, P: 0 },
  fmnh2: { C: 0, N: 0, O: 0, P: 0 },
}

const ELEMENTS = ['C', 'N', 'O', 'P'] as const

/** Generiske stoffer uten bestemt formel: trinnene med dem kontrolleres ikke for grunnstoff. */
const GENERIC: Record<string, string> = {
  'ribonucleotide-reductase': 'NDP → dNDP, og tioredoksin er et protein',
  'thioredoxin-reductase': 'tioredoksin er et protein',
}

/**
 * Trinnene der forelesningens figur utelater vann, og innholdet følger figuren. C, N og P
 * går opp, men oksygenet mangler så mange O som det står her (ett per H₂O som er utelatt).
 * Hvert unntak skal ha et notat på reaksjonen som sier at vannet er utelatt.
 */
const WATER_LEFT_OUT: Record<string, { missingO: number; note: RegExp }> = {
  // J s. 27: ATP → AMP + PPᵢ uten vann (S s. 70 har vann). Glutamin hydrolyseres.
  'gmp-synthetase': { missingO: 1, note: /uten vann/ },
  // J s. 45 og 46: CO₂ og ingen vann. Sekulić skriver HCO₃⁻ og H₂O. Med CO₂ i stedet for
  // HCO₃⁻ mangler to H₂O.
  'carbamoyl-phosphate-synthetase-2': { missingO: 2, note: /ingen vann/ },
  // J s. 47 og S s. 75: ingen av figurene har vann. Glutamin hydrolyseres.
  'ctp-synthetase': { missingO: 1, note: /utelater vann/ },
}

/** Netto per gjennomløp, skrevet etter fasiten over (ikke etter `net` i veiene). */
const NETS: Record<string, Ledger> = {
  'prpp-synthesis': { 'ribose-5-phosphate': -1, atp: -1, prpp: 1, amp: 1 },
  // Fra PRPP til IMP: 4 ATP til ADP og Pᵢ (J s. 25).
  'purine-synthesis': {
    prpp: -1,
    glutamine: -2,
    water: -1,
    glycine: -1,
    aspartate: -1,
    'carbon-dioxide': -1,
    'n10-formyl-thf': -2,
    atp: -4,
    imp: 1,
    glutamate: 2,
    fumarate: 1,
    tetrahydrofolate: 2,
    adp: 4,
    pi: 4,
    ppi: 1,
  },
  'amp-from-imp': { imp: -1, aspartate: -1, gtp: -1, amp: 1, fumarate: 1, gdp: 1, pi: 1 },
  'gmp-from-imp': {
    imp: -1,
    nad: -1,
    water: -1,
    glutamine: -1,
    atp: -1,
    gmp: 1,
    nadh: 1,
    proton: 1,
    glutamate: 1,
    amp: 1,
    ppi: 1,
  },
  // Vann: deaminering, 5′-nukleotidase og ett i hvert av de to xantinoksidasetrinnene.
  'purine-degradation-amp-via-imp': {
    amp: -1,
    water: -4,
    oxygen: -2,
    'uric-acid': 1,
    ammonium: 1,
    'ribose-1-phosphate': 1,
    'hydrogen-peroxide': 2,
  },
  'purine-degradation-amp-via-adenosine': {
    amp: -1,
    water: -4,
    oxygen: -2,
    'uric-acid': 1,
    ammonium: 1,
    'ribose-1-phosphate': 1,
    'hydrogen-peroxide': 2,
  },
  'purine-degradation-gmp': {
    gmp: -1,
    water: -3,
    oxygen: -1,
    'uric-acid': 1,
    ammonium: 1,
    'ribose-1-phosphate': 1,
    'hydrogen-peroxide': 1,
  },
  // Per CTP: 2 ATP i CPS II, og ett hver i UMP-kinasen, NDP-kinasen og CTP-syntetase.
  'pyrimidine-synthesis': {
    glutamine: -2,
    aspartate: -1,
    prpp: -1,
    atp: -5,
    fmn: -1,
    ctp: 1,
    glutamate: 2,
    adp: 5,
    pi: 3,
    ppi: 1,
    fmnh2: 1,
    water: 1,
  },
  'thymidylate-synthesis': {
    dump: -1,
    'methylene-thf': -1,
    nadph: -1,
    proton: -1,
    dtmp: 1,
    tetrahydrofolate: 1,
    nadp: 1,
  },
}

/** Reguleringene og legemidlene, slik forelesningene viser dem: [regulator, virkning, mekanisme]. */
const REGULATION: Record<string, [string, 'activates' | 'inhibits', string][]> = {
  'prpp-synthetase': [
    ['pi', 'activates', 'allosteric'],
    ['purine-ribonucleotides', 'inhibits', 'allosteric'],
  ],
  'glutamine-prpp-amidotransferase': [
    ['amp', 'inhibits', 'allosteric'],
    ['gmp', 'inhibits', 'allosteric'],
    ['imp', 'inhibits', 'allosteric'],
    ['prpp', 'activates', 'allosteric'],
  ],
  'adenylosuccinate-synthetase': [['amp', 'inhibits', 'allosteric']],
  'imp-dehydrogenase': [
    ['gmp', 'inhibits', 'allosteric'],
    ['mycophenolic-acid', 'inhibits', 'drug'],
  ],
  'ribonucleotide-reductase': [
    ['atp', 'activates', 'allosteric'],
    ['datp', 'inhibits', 'allosteric'],
    ['hydroxyurea', 'inhibits', 'drug'],
  ],
  'xanthine-oxidase-hypoxanthine': [['allopurinol', 'inhibits', 'drug']],
  'xanthine-oxidase-xanthine': [['allopurinol', 'inhibits', 'drug']],
  'carbamoyl-phosphate-synthetase-2': [
    ['utp', 'inhibits', 'allosteric'],
    ['prpp', 'activates', 'allosteric'],
    ['atp', 'activates', 'allosteric'],
  ],
  'thymidylate-synthase': [['5-fluorouracil', 'inhibits', 'drug']],
  'dihydrofolate-reductase': [['methotrexate', 'inhibits', 'drug']],
}

const DRUGS = ['allopurinol', 'methotrexate', '5-fluorouracil', 'mycophenolic-acid', 'hydroxyurea']

/** Det som bare står hos Sekulić og ikke er lagt inn: veien notatet står på, og ordet. */
const ONLY_SEKULIC: [string, RegExp][] = [
  ['pyrimidine-synthesis', /gjenbruk og nedbrytning av pyrimidiner[^.]*S s\. 76, 86 og 87/],
  ['purine-salvage', /gjenbruk av pyrimidiner[^.]*S s\. 76/],
  ['purine-degradation-amp-via-imp', /nedbrytningen av pyrimidiner[^.]*S s\. 76, 86 og 87/],
  ['purine-salvage', /transportørene[^.]*S s\. 63/],
  ['pyrimidine-synthesis', /S s\. 73 tegner karbamylfosfat fra bikarbonat og NH₃/],
  ['purine-synthesis', /purinnukleotidsyklusen[^.]*S s\. 83/],
  ['thymidylate-synthesis', /serinhydroksymetyltransferase[^.]*S s\. 79/],
  ['pyrimidine-synthesis', /Sekulić sin versjon med kinon er ikke lagt\s+inn/],
]

const OWN_FILES = [
  'content/reactions/nucleotides.yaml',
  'content/enzymes/nucleotides.yaml',
  'content/pathways/nucleotides.yaml',
  'content/metabolites/nucleotides.yaml',
  'content/questions/nucleotides.yaml',
]

/* ---------- hjelpere ---------- */

function reaction(id: string): Reaction {
  const found = reactionById(graph, id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke i content/`)
  return found
}

function sideOf(r: Reaction, side: 'in' | 'out'): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of r.participants.filter((p) => p.side === side)) out[p.m] = (out[p.m] ?? 0) + p.n
  return out
}

function idsInFile(kind: string, file: string): string[] {
  return [...graph.origins.entries()]
    .filter(([key, origin]) => key.startsWith(`${kind}:`) && origin.file === file)
    .map(([key]) => key.slice(kind.length + 1))
}

const OWN_ENZYMES = idsInFile('enzyme', 'content/enzymes/nucleotides.yaml')
const OWN_METABOLITES = idsInFile('metabolite', 'content/metabolites/nucleotides.yaml')

function clean(ledger: Ledger): Ledger {
  return Object.fromEntries(Object.entries(ledger).filter(([, n]) => Math.abs(n) > 1e-9))
}

/** All norsk tekst på en reaksjon. */
function textOf(r: Reaction): string {
  return [r.core.oneLiner, ...r.core.mustKnow, r.explanation ?? ''].join(' ')
}

/* ---------- validering og status ---------- */

describe('nukleotider: innholdet er gyldig', () => {
  test('ingen valideringsproblemer for områdets innføringer', () => {
    const own = problems.filter((p) => p.file !== undefined && OWN_FILES.includes(p.file))
    expect(own.map(formatProblem)).toEqual([])
    expect(problems.map(formatProblem)).toEqual([])
  })

  test('alle veier, reaksjoner og enzymer finnes, og hvert enzym brukes', () => {
    for (const id of OWN_PATHWAYS) expect(graph.pathways.has(id), id).toBe(true)
    for (const id of OWN_REACTIONS) expect(graph.reactions.has(id), id).toBe(true)
    expect(OWN_REACTIONS).toHaveLength(38)
    expect(OWN_ENZYMES).toHaveLength(30)
    expect(OWN_METABOLITES).toHaveLength(42)
    const used = new Set(OWN_REACTIONS.map((id) => reaction(id).enzyme))
    for (const id of OWN_ENZYMES) expect(used.has(id), id).toBe(true)
    // Alle reaksjonene i filen står i en av veiene.
    expect(idsInFile('reaction', 'content/reactions/nucleotides.yaml').sort()).toEqual(
      [...OWN_REACTIONS].sort(),
    )
  })

  test('nysyntesen og nedbrytningen av puriner er tegnet, resten er skrevet: drafted og uten layoutfil', () => {
    for (const id of OWN_PATHWAYS) {
      const drawn = DRAWN_PATHWAYS.includes(id)
      expect(graph.pathways.get(id)?.status, id).toBe(drawn ? 'active' : 'drafted')
      expect(graph.layout.pathways.has(id), id).toBe(drawn)
    }
  })

  test('ingenting er satt til «sjekket»', () => {
    for (const id of OWN_REACTIONS) expect(reaction(id).review.status, id).toBe('draft')
    for (const id of OWN_ENZYMES) expect(graph.enzymes.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_PATHWAYS) expect(graph.pathways.get(id)?.review.status, id).toBe('draft')
    for (const id of OWN_METABOLITES) {
      expect(graph.metabolites.get(id)?.review.status, id).toBe('draft')
    }
  })

  test('alt har en forelesning fra moduluke 16 som kilde, med sidetall', () => {
    for (const id of [J, S]) {
      const source = graph.sources.get(id)
      expect(source?.kind, id).toBe('lecture')
      expect(source?.moduleWeek, id).toBe(16)
      expect(source?.citation, id).toMatch(/moduluke 16/)
      expect(source?.short, id).toMatch(/, moduluke 16$/)
    }
    expect(graph.sources.get(J)?.citation).toMatch(/Jahnsen/)
    expect(graph.sources.get(S)?.citation).toMatch(/Sekulić/)
    const entries = [
      ...OWN_REACTIONS.map((id) => [id, reaction(id).review.sources] as const),
      ...OWN_ENZYMES.map((id) => [id, graph.enzymes.get(id)!.review.sources] as const),
      ...OWN_PATHWAYS.map((id) => [id, graph.pathways.get(id)!.review.sources] as const),
      ...OWN_METABOLITES.map((id) => [id, graph.metabolites.get(id)!.review.sources] as const),
    ]
    for (const [id, sources] of entries) {
      const lectures = sources.filter((s) => s.source === J || s.source === S)
      expect(lectures.length, id).toBeGreaterThan(0)
      for (const ref of lectures) expect(ref.loc, id).toMatch(/^s\. \d/)
    }
  })

  test('Jahnsen er hovedkilden der han viser trinnet, Sekulić der bare hun gjør det', () => {
    // Bare Sekulić skriver UMP → UDP og UDP → UTP som ligninger (S s. 75).
    const sekulicFirst = new Set(['ump-kinase', 'ndp-kinase-udp'])
    for (const id of OWN_REACTIONS) {
      expect(reaction(id).review.sources[0].source, id).toBe(sekulicFirst.has(id) ? S : J)
    }
    // Hydroksyurea står bare hos Sekulić.
    expect(graph.metabolites.get('hydroxyurea')?.review.sources.map((s) => s.source)).toEqual([S])
  })

  test('veiene og trinnene hører til moduluke 16', () => {
    for (const id of OWN_PATHWAYS) {
      expect(weeksOf(pathwayWeeks(graph, graph.pathways.get(id)!)), id).toEqual([16])
    }
    for (const id of OWN_REACTIONS)
      expect(weeksOf(reactionWeeks(graph, reaction(id))), id).toEqual([16])
  })

  test('hver reaksjon har kjernesetning og «må kunne»', () => {
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      expect(r.core.oneLiner.trim().length, id).toBeGreaterThan(0)
      expect(r.core.mustKnow.length, id).toBeGreaterThan(0)
    }
  })

  test('ingen tekst sier bare «uke N»', () => {
    const texts: string[] = []
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      texts.push(textOf(r), r.review.note ?? '', ...r.regulation.map((x) => x.note + (x.via ?? '')))
    }
    for (const id of OWN_PATHWAYS) {
      const p = graph.pathways.get(id)!
      texts.push(p.summary ?? '', p.regulationSummary ?? '', p.review.note ?? '')
    }
    for (const id of [...OWN_METABOLITES, ...OWN_ENZYMES]) {
      const e = graph.metabolites.get(id) ?? graph.enzymes.get(id)
      texts.push(e?.note ?? '', e?.review.note ?? '')
    }
    for (const id of [J, S]) texts.push(graph.sources.get(id)?.note ?? '')
    for (const text of texts) {
      expect(text.replace(/SkoleForelesninger\/Uke \d+/g, '')).not.toMatch(/(?<!modul)\buke \d/i)
    }
  })
})

/* ---------- trinn og støkiometri ---------- */

describe('nukleotider: trinn og støkiometri', () => {
  test.each(OWN_PATHWAYS)('%s: trinnene i riktig rekkefølge, alle forover', (id) => {
    const steps = pathwaySteps(graph, id).map((s) => [s.reaction.id, s.step.times, s.step.dir])
    expect(steps).toEqual(PATHWAYS[id].map(([r, times]) => [r, times, 'forward']))
  })

  test.each(Object.keys(EQUATIONS))('%s: deltakerne slik figuren viser trinnet', (id) => {
    const r = reaction(id)
    expect(sideOf(r, 'in'), `${id} inn`).toEqual(EQUATIONS[id].in)
    expect(sideOf(r, 'out'), `${id} ut`).toEqual(EQUATIONS[id].out)
  })

  test('fasiten dekker hver reaksjon', () => {
    expect(Object.keys(EQUATIONS).sort()).toEqual([...OWN_REACTIONS].sort())
  })

  test.each(OWN_REACTIONS.filter((id) => !(id in GENERIC)))(
    '%s: C, N, O og P går opp (med unntakene for utelatt vann)',
    (id) => {
      const r = reaction(id)
      for (const element of ELEMENTS) {
        const sum = (side: 'in' | 'out') =>
          r.participants
            .filter((p) => p.side === side)
            .reduce((acc, p) => {
              const counts = ATOMS[p.m]
              if (!counts) throw new Error(`${id}: ${p.m} mangler i tabellen ATOMS`)
              return acc + p.n * counts[element]
            }, 0)
        const missing = element === 'O' ? (WATER_LEFT_OUT[id]?.missingO ?? 0) : 0
        expect(sum('out') - sum('in'), `${id}: ${element}`).toBe(missing)
      }
    },
  )

  test('unntakene for vann og de generiske trinnene er begrunnet i innholdet', () => {
    for (const [id, { note }] of Object.entries(WATER_LEFT_OUT)) {
      const r = reaction(id)
      expect(OWN_REACTIONS, id).toContain(id)
      // Unntaket gjelder bare så lenge vannet faktisk mangler.
      expect(
        r.participants.some((p) => p.m === 'water'),
        id,
      ).toBe(false)
      expect(r.review.note ?? '', id).toMatch(note)
    }
    // Samlereaksjonen til IMP er ikke et unntak: vannet er utelatt der fordi det går i null,
    // og notatet sier det.
    expect(reaction('phosphoribosylamine-to-imp').review.note).toMatch(/adenylosuksinatlyasen/)
    expect(reaction('phosphoribosylamine-to-imp').review.note).toMatch(/Ikke fra forelesning/)
    expect(reaction('ribonucleotide-reductase').review.note).toMatch(/generisk/)
    expect(graph.metabolites.get('thioredoxin-reduced')?.review.note).toMatch(/protein/)
    expect(Object.keys(GENERIC).sort()).toEqual([
      'ribonucleotide-reductase',
      'thioredoxin-reductase',
    ])
  })

  test('karbonsjekken er slått av bare der folatet bærer karbon, med begrunnelse', () => {
    const skipped = OWN_REACTIONS.filter((id) => reaction(id).skipChecks?.which.includes('carbon'))
    expect(skipped.sort()).toEqual(['phosphoribosylamine-to-imp', 'thymidylate-synthase'])
    for (const id of skipped) expect(reaction(id).skipChecks?.reason, id).toMatch(/folat/i)
  })

  test('parsjekken er slått av bare der ATP blir til AMP eller et difosfat lages av et monofosfat', () => {
    const skipped = OWN_REACTIONS.filter((id) => reaction(id).skipChecks?.which.includes('pairs'))
    expect(skipped.sort()).toEqual([
      'adenylate-kinase',
      'gmp-synthetase',
      'guanylate-kinase',
      'prpp-synthetase',
    ])
  })

  test('samlereaksjonen for de ni trinnene til IMP er begrunnet i notatet', () => {
    const r = reaction('phosphoribosylamine-to-imp')
    expect(r.review.note).toMatch(/Samlereaksjon for ni trinn/)
    expect(r.review.note).toMatch(/lanosterol/)
    expect(r.explanation).toMatch(/syklohydrolase/)
  })

  test.each(Object.keys(NETS))('%s: regnskapet regnet ut fra trinnene', (id) => {
    expect(clean(pathwayLedger(graph, id))).toEqual(NETS[id])
  })

  test('kinasene er reversible, alle andre trinn irreversible (piler i figurene)', () => {
    const kinases = new Set([
      'adenylate-kinase',
      'guanylate-kinase',
      'ndp-kinase-gdp',
      'ndp-kinase-cdp',
      'ndp-kinase-udp',
      'ump-kinase',
    ])
    for (const id of OWN_REACTIONS) expect(reaction(id).reversible, id).toBe(kinases.has(id))
  })

  test('flaggene: hastighetsbegrensende og forpliktende trinn slik forelesningene sier', () => {
    const flagged = OWN_REACTIONS.filter((id) => reaction(id).flags.length > 0)
      .map((id) => `${id}: ${reaction(id).flags.join(', ')}`)
      .sort()
    expect(flagged).toEqual([
      'carbamoyl-phosphate-synthetase-2: rate-limiting',
      'glutamine-prpp-amidotransferase: committed',
      'prpp-synthetase: rate-limiting',
    ])
  })

  test('dihydroorotatdehydrogenase er det eneste trinnet utenfor cytosol', () => {
    const outside = OWN_REACTIONS.filter((id) => reaction(id).compartment !== 'cytosol')
    expect(outside).toEqual(['dihydroorotate-dehydrogenase'])
    expect(reaction('dihydroorotate-dehydrogenase').compartment).toBe('imm')
    // Hovedstoffene står i cytosol (som suksinat og fumarat i matriks ved
    // suksinatdehydrogenase), så ingen transport over membranen oppstår i regnskapet.
    const main = reaction('dihydroorotate-dehydrogenase').participants.filter(
      (p) => p.role === 'main',
    )
    expect(main.map((p) => p.at)).toEqual(['cytosol', 'cytosol'])
  })
})

/* ---------- tall i teksten ---------- */

describe('nukleotider: tall i teksten er låst mot støkiometrien', () => {
  test('«N ATP» i teksten på et trinn er antallet ATP trinnet bruker', () => {
    let checked = 0
    for (const id of OWN_REACTIONS) {
      const r = reaction(id)
      const atp = r.participants.find((p) => p.m === 'atp' && p.side === 'in')?.n ?? 0
      for (const match of textOf(r).matchAll(/(\d+) ATP/g)) {
        expect(Number(match[1]), id).toBe(atp)
        checked++
      }
    }
    // «2 ATP» i karbamylfosfatsyntetase II (to ganger) og «4 ATP» i de ni trinnene til IMP.
    expect(checked).toBe(3)
  })

  test('veiene og sammendragene skriver ingen tall for ATP, NADH eller FADH₂', () => {
    for (const id of OWN_PATHWAYS) {
      const p = graph.pathways.get(id)!
      for (const text of [p.summary ?? '', p.regulationSummary ?? '']) {
        expect(text, id).not.toMatch(/\d+\s*(ATP|NADH|FADH|NADPH|GTP)/)
      }
    }
  })

  test('Sekulić sine ATP-tall står bare som sitater i notatene', () => {
    const note = reaction('phosphoribosylamine-to-imp').review.note ?? ''
    expect(note).toMatch(/«8 to 9 ATP»/)
    expect(graph.pathways.get('pyrimidine-synthesis')?.review.note).toMatch(/«4 to 7 ATP»/)
  })
})

/* ---------- regulering og legemidler ---------- */

describe('nukleotider: regulering og legemidler', () => {
  test('reguleringen og legemidlene står på riktige trinn', () => {
    for (const id of OWN_REACTIONS) {
      const actual = reaction(id).regulation.map((x) => [x.by, x.effect, x.mechanism])
      expect(actual, id).toEqual(REGULATION[id] ?? [])
    }
  })

  test('legemidlene er regulatorer med mekanismen «legemiddel», og hemmer bare', () => {
    for (const id of DRUGS) {
      expect(graph.metabolites.get(id)?.kind, id).toBe('regulator-only')
      const uses = [...graph.reactions.values()].flatMap((r) =>
        r.regulation.filter((x) => x.by === id).map((x) => [x.effect, x.mechanism]),
      )
      expect(uses.length, id).toBeGreaterThan(0)
      for (const use of uses) expect(use, id).toEqual(['inhibits', 'drug'])
    }
    // Ingen andre bruker mekanismen.
    const others = [...graph.reactions.values()].flatMap((r) =>
      r.regulation.filter((x) => x.mechanism === 'drug' && !DRUGS.includes(x.by)),
    )
    expect(others).toEqual([])
  })

  test('trimetoprim og sulfonamider er ikke lagt inn som regulatorer, men står i teksten', () => {
    expect(graph.metabolites.has('trimethoprim')).toBe(false)
    expect(graph.enzymes.get('dihydrofolate-reductase-enzyme')?.review.note).toMatch(/Trimetoprim/)
    expect(reaction('phosphoribosylamine-to-imp').explanation).toMatch(/Sulfonamider/)
  })

  test('sykdommene står i «må kunne» på trinnet de gjelder', () => {
    const mustKnow = (id: string) => reaction(id).core.mustKnow.join(' ')
    expect(mustKnow('hgprt-hypoxanthine')).toMatch(/Lesch–Nyhan/)
    expect(mustKnow('adenosine-deaminase')).toMatch(/SCID/)
    expect(mustKnow('adenosine-deaminase')).toMatch(/dATP/)
    expect(mustKnow('pnp-inosine')).toMatch(/PNP-mangel/)
    expect(mustKnow('xanthine-oxidase-xanthine')).toMatch(/urinsyregikt/i)
    expect(mustKnow('xanthine-oxidase-hypoxanthine')).toMatch(/Allopurinol/)
    expect(mustKnow('orotate-phosphoribosyltransferase')).toMatch(/Orotsyreuri/)
    expect(mustKnow('omp-decarboxylase')).toMatch(/orotsyreuri/)
    expect(mustKnow('ribonucleotide-reductase')).toMatch(/ADA-mangel/)
  })

  test('CPS I og CPS II er sammenlignet der forelesningen gjør det (J s. 44, S s. 74)', () => {
    const cps2 = reaction('carbamoyl-phosphate-synthetase-2')
    const text = cps2.core.mustKnow.join(' ')
    for (const word of [
      /cytosol/,
      /mitokondriene/,
      /glutamin/,
      /ammonium/,
      /UTP/,
      /N-acetylglutamat/,
    ]) {
      expect(text).toMatch(word)
    }
    const cps1 = graph.enzymes.get('carbamoyl-phosphate-synthetase-1-enzyme')
    expect(cps1?.review.sources.map((s) => s.source)).toEqual(['lecture-amino-acid-metabolism', J])
    // Karbamylfosfat er samme stoff i matriks (CPS I) og cytosol (CPS II).
    expect(reaction('carbamoyl-phosphate-synthetase-1').compartment).toBe('matrix')
    expect(cps2.compartment).toBe('cytosol')
  })
})

/* ---------- avvik mellom foreleserne ---------- */

describe('nukleotider: avvik og det som bare står hos Sekulić', () => {
  test('avvikene mellom foreleserne står i notatene', () => {
    const cps2 = reaction('carbamoyl-phosphate-synthetase-2').review.note ?? ''
    expect(cps2).toMatch(/HCO₃⁻ og H₂O/)
    expect(cps2).toMatch(/ATP/)
    expect(cps2).toMatch(/PRPP/)
    expect(reaction('dihydroorotate-dehydrogenase').review.note).toMatch(/FMN[\s\S]*kinon/)
    expect(graph.metabolites.get('dump')?.review.note).toMatch(/skrivefeil/)
    expect(graph.metabolites.get('purine-ribonucleotides')?.review.note).toMatch(/Pyrimidine/)
    expect(reaction('gmp-synthetase').review.note).toMatch(/S s\. 70/)
  })

  test.each(ONLY_SEKULIC)('%s: nevner %s som ikke lagt inn', (id, pattern) => {
    expect(graph.pathways.get(id)?.review.note ?? '').toMatch(pattern)
  })

  test('det som bare står hos Sekulić, er ikke lagt inn som reaksjoner', () => {
    for (const id of [
      'thymidine-kinase',
      'serine-hydroxymethyltransferase',
      'dutpase',
      'uricase',
      'thymine',
      'thymidine',
      'beta-alanine',
      'allantoin',
    ]) {
      expect(
        graph.reactions.has(id) || graph.metabolites.has(id) || graph.enzymes.has(id),
        id,
      ).toBe(false)
    }
  })
})

/* ---------- AMP, ribose-5-fosfat og stubben ---------- */

describe('nukleotider: koblingene til det som fantes fra før', () => {
  test('AMP er deltaker (kofaktor) med samme id, og fortsatt regulator', () => {
    const amp = graph.metabolites.get('amp')
    expect(amp?.kind).toBe('currency')
    expect(amp?.carbons).toBeUndefined()
    expect(graph.origins.get('metabolite:amp')?.file).toBe('content/metabolites.yaml')
    expect(reaction('pfk1').regulation.find((x) => x.by === 'amp')?.effect).toBe('activates')
    expect(reaction('adenylosuccinate-lyase').participants).toContainEqual(
      expect.objectContaining({ m: 'amp', side: 'out', role: 'main' }),
    )
    // Trinnene som fra før lager AMP, er uendret.
    for (const id of ['acyl-coa-synthetase', 'argininosuccinate-synthetase']) {
      expect(
        reaction(id).participants.filter((p) => p.m === 'amp'),
        id,
      ).toEqual([expect.objectContaining({ side: 'out', role: 'co', n: 1 })])
    }
  })

  test('ribose-5-fosfat har forgreningen til PRPP-syntesen, og stubben står på kartet', () => {
    const r5p = graph.metabolites.get('ribose-5-phosphate')
    expect(r5p?.junctions.map((j) => j.pathway)).toEqual(['prpp-synthesis'])
    expect(r5p?.review.note).not.toMatch(/ikke noen vei/)
    const map = computeLayout(graph)
    const port = map.ports.find((p) => p.toPathway === 'prpp-synthesis')
    expect(port?.owner).toBe('pentose-phosphate-pathway')
    expect(port?.from).toBe('ribose-5-phosphate')
    expect(port?.label).toBe('til nukleotidsyntese')
    // Bare nysyntesen og nedbrytningen av puriner har spor på kartet.
    const drawn = new Set(map.edges.map((e) => e.pathway))
    expect(OWN_PATHWAYS.filter((id) => drawn.has(id)).sort()).toEqual([...DRAWN_PATHWAYS].sort())
  })

  test('PRPP-syntesen er den eneste nukleotidveien som bruker ribose-5-fosfat', () => {
    const users = [...graph.pathways.values()]
      .filter((p) => OWN_PATHWAYS.includes(p.id))
      .filter((p) =>
        pathwaySteps(graph, p.id).some((s) =>
          s.reaction.participants.some((x) => x.m === 'ribose-5-phosphate'),
        ),
      )
      .map((p) => p.id)
    expect(users).toEqual(['prpp-synthesis'])
    expect(pathwaysOfReaction(graph, 'prpp-synthetase').map((hit) => hit.pathway.id)).toEqual([
      'prpp-synthesis',
    ])
  })
})

/* ---------- Øv ---------- */

describe('nukleotider: øvingsområdet og spørsmålene', () => {
  const { content, problems: quizProblems } = loadQuiz()
  const area = content.areas.find((a) => a.id === 'area-nucleotides')
  const questions = content.questions.filter((q) => q.area === 'area-nucleotides')

  test('området har alle veiene og moduluke 16', () => {
    expect(quizProblems ?? []).toEqual([])
    expect(area?.moduleWeek).toBe(16)
    expect([...(area?.pathways ?? [])].sort()).toEqual([...OWN_PATHWAYS].sort())
    expect(area?.review.status).toBe('draft')
  })

  test('11 spørsmål i området, alle utkast med forelesningene som kilde', () => {
    expect(questions.map((q) => q.id)).toEqual([
      'q-nucleoside-nucleotide',
      'q-nucleotide-functions',
      'q-de-novo-vs-salvage',
      'q-purine-synthesis-regulation',
      'q-ribonucleotide-reductase',
      'q-thymidylate-folate-drugs',
      'q-purine-degradation',
      'q-gout-allopurinol',
      'q-lesch-nyhan',
      'q-ada-scid',
      'q-cps1-vs-cps2',
    ])
    for (const q of questions) {
      expect(q.moduleWeek, q.id).toBe(16)
      expect(q.review.status, q.id).toBe('draft')
      expect(q.origin, q.id).toBe('lecture')
      expect(q.review.sources.length, q.id).toBeGreaterThan(0)
      for (const ref of q.review.sources) {
        expect([J, S], q.id).toContain(ref.source)
        expect(ref.loc, q.id).toMatch(/^s\. \d/)
      }
    }
  })
})
