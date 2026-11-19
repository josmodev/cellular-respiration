// Kontroll av strukturformlene som kom etter glykolysen: sitronsyresyklusen, energibærerne,
// redoks-koenzymene, koenzymene i PDH-komplekset, regulatorer og aminosyrer.
//
// Samme metode som tests/structures.test.ts, og samme krav: ingen tegning er riktig før
// den gir PubChems InChI og InChIKey, stereokjemi og dobbeltbindingsgeometri medregnet.
//
//  1. Fasiten (structures/reference-more.yaml) er intern konsistent og leses likt av RDKit.
//  2. Hver tegning: gyldig kjemi, summeformel og ladning lik den fysiologiske formen, og
//     InChI lik PubChem. Kontrollen går alltid på hele atomsettet, også for molekylene som
//     kan tegnes forkortet. I tillegg kanonisk SMILES lik pH 7-formen i fasiten: InChI ser
//     ikke tautomerer (laktam/laktim, amid/iminol) eller hvilket atom som bærer ladningen.
//  3. Motprøver: speilbilde, feil anomer, cis i stedet for trans osv. skal gi en annen nøkkel,
//     og feil tautomer en annen SMILES.
//  4. Det InChI ikke ser: karbonnumre, tagger, og at par (NAD⁺/NADH, ATP/ADP/AMP,
//     CoA/acetyl-CoA, naboer i syklusen) er tegnet i samme stilling.
//  5. Tegnekoden: forkortingsnivåer (bokser), «COO⁻», dobbeltbindinger i ringer, og at
//     ingenting overlapper på noe nivå.
//  6. Plassering på kartet: med `alignAtom` ligger de felles atomene i et par i samme punkt.
import initRDKitModule from '@rdkit/rdkit'
import { render } from 'svelte/server'
import { beforeAll, describe, expect, test } from 'vitest'
import { parse } from 'yaml'
import { z } from 'zod'
import referenceRaw from '../structures/reference-more.yaml?raw'
import glycolysisReferenceRaw from '../structures/reference.yaml?raw'
import {
  checkChemistry,
  elementCounts,
  hillFormula,
  implicitHydrogens,
  indexStructure,
  molecularFormula,
  netCharge,
  smallestRingThrough,
} from '../src/structure/chem'
import {
  type AbbreviationLevel,
  type Box,
  layoutStructure,
  type LinePrimitive,
  structureAtomPoint,
  structureBox,
  structureDetail,
  structureLevels,
  structureOffset,
  type StructureRenderOptions,
} from '../src/structure/geometry'
import { loadGraph } from '../src/model/load'
import { buildStructures, getStructure, loadStructures, pairOf } from '../src/structure/load'
import { toMolfile } from '../src/structure/molfile'
import { Structure } from '../src/structure/schema'
import StructureG from '../src/structure/StructureG.svelte'

/** Alle stoffene denne filen kontrollerer, gruppert som på forhåndsvisningssiden. */
const TCA = [
  'citrate',
  'cis-aconitate',
  'isocitrate',
  'alpha-ketoglutarate',
  'succinate',
  'fumarate',
  'malate',
  'oxaloacetate',
] as const
const SMALL = ['carbon-dioxide', 'water', 'pi'] as const
const NUCLEOTIDES = ['atp', 'adp', 'amp', 'gtp', 'gdp'] as const
const REDOX = ['nad', 'nadh', 'nadp', 'nadph', 'fad', 'fadh2'] as const
const COA = ['coenzyme-a', 'acetyl-coa', 'succinyl-coa'] as const
const PDH = ['thiamine-pyrophosphate', 'lipoamide', 'dihydrolipoamide', 'biotin'] as const
const OTHER = ['fructose-2-6-bisphosphate', 'alanine', 'glutamate', 'aspartate'] as const
/** Pentosefosfatveien (moduluke 14), i den rekkefølgen stoffene dannes. */
const PPP = [
  '6-phosphogluconolactone',
  '6-phosphogluconate',
  'ribulose-5-phosphate',
  'ribose-5-phosphate',
  'ribose-5-phosphate-furanose',
  'xylulose-5-phosphate',
  'sedoheptulose-7-phosphate',
  'erythrose-4-phosphate',
] as const
/** Glutation, som NADPH fra pentosefosfatveien holder redusert. */
const GLUTATHIONE = ['glutathione', 'glutathione-disulfide'] as const
const IDS = [
  ...TCA,
  ...SMALL,
  ...NUCLEOTIDES,
  ...REDOX,
  ...COA,
  ...PDH,
  ...OTHER,
  ...PPP,
  ...GLUTATHIONE,
] as const
type Id = (typeof IDS)[number]

/**
 * Stoffer som har tegning, men som ennå ikke er en metabolitt i content/ (i
 * content/metabolites.yaml eller en av filene i content/metabolites/). De fire siste er
 * koenzymer som bare står som kofaktor på et enzym (PDH-komplekset og pyruvatkarboksylase).
 * Når et stoff kommer inn i content/, skal det strykes herfra; testen under sier fra.
 */
const NOT_YET_IN_CONTENT: readonly string[] = [
  'thiamine-pyrophosphate',
  'lipoamide',
  'dihydrolipoamide',
  'biotin',
]

/**
 * Tegninger av en annen form av en metabolitt som allerede har tegning: ekstra tegning →
 * metabolittens id. Forelesningen viser ribose-5-fosfat både som åpen kjede og som ring.
 * Disse id-ene er ikke metabolitter og skal aldri stå i content/.
 */
const ALTERNATE_FORMS: Readonly<Record<string, Id>> = {
  'ribose-5-phosphate-furanose': 'ribose-5-phosphate',
}

const MINUS = '−'

/* ---------- fasiten ---------- */

const ReferenceEntry = z.looseObject({
  id: z.string(),
  pubchem: z.looseObject({
    cid: z.number().int(),
    formula: z.string(),
    charge: z.number().int(),
    inchi: z.string().startsWith('InChI=1S/'),
    inchiKey: z.string().regex(/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/),
    smiles: z.string(),
  }),
  stereocentres: z.number().int(),
  doubleBondStereo: z.number().int(),
  physiological: z.looseObject({
    formula: z.string(),
    charge: z.number().int(),
    /** pH 7-formen som SMILES: PubChems SMILES med protonene flyttet etter regelen. */
    smiles: z.string().min(1),
    derivation: z.string().min(1),
  }),
})
type ReferenceEntry = z.infer<typeof ReferenceEntry>

const reference = new Map(
  z
    .array(ReferenceEntry)
    .parse(parse(referenceRaw))
    .map((entry) => [entry.id, entry]),
)

function referenceFor(id: string): ReferenceEntry {
  const entry = reference.get(id)
  if (!entry) throw new Error(`structures/reference-more.yaml mangler ${id}`)
  return entry
}

function structureFor(id: string): Structure {
  const structure = getStructure(id)
  if (!structure) throw new Error(`structures/${id}.yaml mangler eller er ugyldig`)
  return structure
}

/* ---------- InChI ---------- */

type RDKit = Awaited<ReturnType<typeof initRDKitModule>>
let rdkit: RDKit

beforeAll(async () => {
  rdkit = await initRDKitModule()
})

function inchiOf(input: string): { inchi: string; key: string } {
  const mol = rdkit.get_mol(input)
  if (!mol) throw new Error(`RDKit kunne ikke lese:\n${input}`)
  try {
    const inchi = mol.get_inchi()
    return { inchi, key: rdkit.get_inchikey_for_inchi(inchi) }
  } finally {
    mol.delete()
  }
}

const withoutProtonLayer = (inchi: string) => inchi.replace(/\/p[-+]\d+/, '')
const layer = (inchi: string, name: string) => new RegExp(`/${name}([^/]+)`).exec(inchi)?.[1] ?? ''
const count = (text: string) => (text === '' ? 0 : text.split(',').length)
/** Siste tegn i InChIKey: N = nøytral, M = −1, L = −2 … I = −5. */
const protonationFlag = (protons: number) => 'NMLKJI'[-protons]

/**
 * Kanonisk SMILES. I motsetning til InChI skiller den tautomerer (laktam/laktim, amid/iminol)
 * og sier hvilket atom som bærer ladningen. Går to ganger gjennom RDKit, slik at H som er
 * tegnet som egne atomer ikke gir en annen streng enn H som følger av valensen.
 */
function canonicalSmiles(input: string): string {
  const once = (text: string) => {
    const mol = rdkit.get_mol(text)
    if (!mol) throw new Error(`RDKit kunne ikke lese:\n${text}`)
    try {
      return mol.get_smiles()
    } finally {
      mol.delete()
    }
  }
  // En Haworth-tegning løftes til 3D med fosfatgruppen flat; RDKit leser den da som plankvadratisk
  // fosfor («[P@SP1]»). Det er en bivirkning av løftet, ikke kjemi, og strykes.
  return once(once(input).replace(/\[P@(?:SP|TB|OH)\d+\]/g, 'P'))
}

/** Fullt protonert: O⁻ → OH og –NH₃⁺ → –NH₂. Faste ladninger (N⁺ uten H) blir stående. */
const reprotonated = (smiles: string) => smiles.replaceAll('[O-]', 'O').replaceAll('[NH3+]', 'N')

/** Samme tegning med andre bindingsordener og ladninger (for å lage en feil tautomer). */
function retyped(
  structure: Structure,
  bonds: Record<string, 1 | 2>,
  charges: Record<string, number> = {},
): Structure {
  const keys = new Set(structure.bonds.map((bond) => [bond.a, bond.b].sort().join('–')))
  for (const key of Object.keys(bonds)) {
    if (!keys.has(key)) throw new Error(`${structure.id} har ikke bindingen ${key}`)
  }
  for (const atomId of Object.keys(charges)) at(structure, atomId)
  return {
    ...structure,
    atoms: structure.atoms.map((atom) =>
      atom.id in charges ? { ...atom, charge: charges[atom.id] } : atom,
    ),
    bonds: structure.bonds.map((bond) => {
      const order = bonds[[bond.a, bond.b].sort().join('–')]
      return order ? { ...bond, order } : bond
    }),
  }
}

function moved(structure: Structure, positions: Record<string, [number, number]>): Structure {
  return {
    ...structure,
    atoms: structure.atoms.map((atom) =>
      positions[atom.id] ? { ...atom, x: positions[atom.id][0], y: positions[atom.id][1] } : atom,
    ),
  }
}

const at = (structure: Structure, id: string) => {
  const atom = structure.atoms.find((a) => a.id === id)
  if (!atom) throw new Error(`${structure.id} har ikke atomet ${id}`)
  return atom
}

/** Speilbildet av tegningen (x → −x). Kiler og opp/ned beholdes, så det er enantiomeren. */
const mirrored = (structure: Structure): Structure => ({
  ...structure,
  atoms: structure.atoms.map((atom) => ({ ...atom, x: -atom.x })),
})

/** Bytter plass på to atomer i tegningen. */
const swapped = (structure: Structure, a: string, b: string) =>
  moved(structure, {
    [a]: [at(structure, b).x, at(structure, b).y],
    [b]: [at(structure, a).x, at(structure, a).y],
  })

/* ---------- tester: fasiten ---------- */

describe('fasiten (structures/reference-more.yaml)', () => {
  test('har nøyaktig stoffene som kontrolleres her', () => {
    expect([...reference.keys()].sort()).toEqual([...IDS].sort())
  })

  test('RDKit regner ut samme InChI og InChIKey som PubChem fra SMILES', () => {
    for (const entry of reference.values()) {
      const { inchi, key } = inchiOf(entry.pubchem.smiles)
      expect(inchi, `${entry.id} CID ${entry.pubchem.cid}`).toBe(entry.pubchem.inchi)
      expect(key, `${entry.id} CID ${entry.pubchem.cid}`).toBe(entry.pubchem.inchiKey)
    }
  })

  test('antall stereosentre og dobbeltbindinger med geometri er talt opp fra InChI', () => {
    for (const entry of reference.values()) {
      expect(count(layer(entry.pubchem.inchi, 't')), entry.id).toBe(entry.stereocentres)
      expect(layer(entry.pubchem.inchi, 't'), entry.id).not.toContain('?')
      expect(count(layer(entry.pubchem.inchi, 'b')), entry.id).toBe(entry.doubleBondStereo)
    }
    // Stikkprøver mot det lærebøkene sier.
    expect(referenceFor('citrate').stereocentres).toBe(0)
    expect(referenceFor('isocitrate').stereocentres).toBe(2)
    expect(referenceFor('malate').stereocentres).toBe(1)
    expect(referenceFor('fumarate').doubleBondStereo).toBe(1)
    expect(referenceFor('cis-aconitate').doubleBondStereo).toBe(1)
    expect(referenceFor('nad').stereocentres).toBe(8)
    expect(referenceFor('fad').stereocentres).toBe(7)
    expect(referenceFor('biotin').stereocentres).toBe(3)
    // Sukkerfosfatene i pentosefosfatveien: ett stereosenter per CHOH i kjeden.
    expect(referenceFor('6-phosphogluconolactone').stereocentres).toBe(4)
    expect(referenceFor('6-phosphogluconate').stereocentres).toBe(4)
    expect(referenceFor('ribulose-5-phosphate').stereocentres).toBe(2)
    expect(referenceFor('xylulose-5-phosphate').stereocentres).toBe(2)
    expect(referenceFor('ribose-5-phosphate').stereocentres).toBe(3)
    expect(referenceFor('ribose-5-phosphate-furanose').stereocentres).toBe(4)
    expect(referenceFor('sedoheptulose-7-phosphate').stereocentres).toBe(4)
    expect(referenceFor('erythrose-4-phosphate').stereocentres).toBe(2)
    // Glutation: Cα i glutamat og i cystein (glysin har ikke stereosenter).
    expect(referenceFor('glutathione').stereocentres).toBe(2)
    expect(referenceFor('glutathione-disulfide').stereocentres).toBe(4)
  })

  test('den fysiologiske formen er PubChem-posten med protonene flyttet', () => {
    const hydrogens = (formula: string) => Number(/H(\d*)/.exec(formula)?.[1] || 1)
    for (const entry of reference.values()) {
      const shift = entry.physiological.charge - entry.pubchem.charge
      const before = entry.pubchem.formula.replace(/[+-]\d*$/, '')
      if (shift === 0) expect(entry.physiological.formula, entry.id).toBe(before)
      else expect(hydrogens(entry.physiological.formula), entry.id).toBe(hydrogens(before) + shift)
    }
  })
})

describe('fasiten: pH 7-formen som SMILES', () => {
  test('er PubChems SMILES med bare protonene flyttet (samme tautomer)', () => {
    for (const entry of reference.values()) {
      const { smiles } = entry.physiological
      // Legg protonene tilbake: da står PubChems egen streng igjen, tegn for tegn.
      expect(reprotonated(smiles), entry.id).toBe(reprotonated(entry.pubchem.smiles))
      // Ladningen er summen av ladningene som står i strengen.
      const charge = (smiles.match(/\+\]/g) ?? []).length - (smiles.match(/-\]/g) ?? []).length
      expect(charge, entry.id).toBe(entry.physiological.charge)
      // Og InChI er PubChems, pluss protonlaget.
      const protons = entry.physiological.charge - entry.pubchem.charge
      const { inchi } = inchiOf(smiles)
      expect(withoutProtonLayer(inchi), entry.id).toBe(entry.pubchem.inchi)
      if (protons !== 0) expect(inchi, entry.id).toMatch(new RegExp(`/p${protons}(/|$)`))
      else expect(inchi, entry.id).not.toContain('/p')
    }
  })

  test('følger regelen: ingen fri syre, og aminosyrene er zwitterioner', () => {
    const matches = (smiles: string, smarts: string) => {
      const mol = rdkit.get_mol(smiles)!
      const query = rdkit.get_qmol(smarts)!
      try {
        // RDKit svarer «{}» uten treff, ellers en liste med ett objekt per treff.
        const found: unknown = JSON.parse(mol.get_substruct_matches(query))
        return Array.isArray(found) ? found.length : 0
      } finally {
        mol.delete()
        query.delete()
      }
    }
    for (const entry of reference.values()) {
      const { smiles } = entry.physiological
      expect(matches(smiles, '[CX3](=O)[OX2H1]'), `${entry.id}: –COOH`).toBe(0)
      // Bare uorganisk fosfat (HPO₄²⁻) har en P–OH.
      expect(matches(smiles, 'P[OX2H1]'), `${entry.id}: P–OH`).toBe(entry.id === 'pi' ? 1 : 0)
      // Et alifatisk amin med to H (aminosyrene) er protonert; amidene og basene er det ikke.
      expect(matches(smiles, '[NX3;H2][CX4]'), `${entry.id}: –NH₂ på mettet karbon`).toBe(0)
    }
    for (const id of ['alanine', 'glutamate', 'aspartate']) {
      expect(matches(referenceFor(id).physiological.smiles, '[NX4+;H3][CX4]C(=O)[O-]'), id).toBe(1)
    }
    // Mønstrene finner det de skal i PubChems egne (fullt protonerte) poster.
    expect(matches(referenceFor('citrate').pubchem.smiles, '[CX3](=O)[OX2H1]')).toBe(3)
    expect(matches(referenceFor('atp').pubchem.smiles, 'P[OX2H1]')).toBe(4)
    expect(matches(referenceFor('alanine').pubchem.smiles, '[NX3;H2][CX4]')).toBe(1)
  })
})

/* ---------- tester: filene ---------- */

describe('strukturfilene', () => {
  test('lastes uten feil, og alle stoffene har tegning', () => {
    const { structures, problems } = loadStructures()
    expect(problems).toEqual([])
    for (const id of IDS) expect(structures[id], id).toBeDefined()
  })

  test('hver tegning hører til en metabolitt i content/, eller venter på at den legges inn', () => {
    // Alle metabolittene i innholdet, fra content/metabolites.yaml og content/metabolites/.
    const metabolites = new Set(loadGraph().graph.metabolites.keys())
    expect(metabolites.has('citrate')).toBe(true)
    for (const id of IDS) {
      if (id in ALTERNATE_FORMS) {
        // En ekstra form er ikke en metabolitt; den hører til en som har sin egen tegning.
        expect(metabolites.has(id), `${id} skal ikke være en metabolitt`).toBe(false)
        expect(NOT_YET_IN_CONTENT, id).not.toContain(id)
        expect(structureFor(ALTERNATE_FORMS[id]).id).toBe(ALTERNATE_FORMS[id])
        continue
      }
      const pending = NOT_YET_IN_CONTENT.includes(id)
      const aliases = structureFor(id).aliases
      const known = metabolites.has(id) || aliases.some((alias) => metabolites.has(alias))
      // Enten–eller: står stoffet i content/, skal det strykes fra ventelisten.
      expect(known !== pending, `${id}: i content = ${known}, på ventelisten = ${pending}`).toBe(
        true,
      )
    }
  })

  test('et alias gir samme tegning som strukturens egen id', () => {
    expect(getStructure('coa')).toBe(getStructure('coenzyme-a'))
    expect(getStructure('coa')?.id).toBe('coenzyme-a')
    expect(loadStructures().aliases).toEqual({ coa: 'coenzyme-a' })
    // Et alias som krasjer med en annen fil blir meldt.
    const file = (id: string, aliases: string) =>
      `id: ${id}\n${aliases}projection: skeletal\ndrawnAs: test\natoms:\n  - { id: C1, el: C, x: 0, y: 0 }\n`
    const clash = buildStructures({
      '/structures/x.yaml': file('x', 'aliases: [y]\n'),
      '/structures/y.yaml': file('y', ''),
    })
    expect(clash.problems).toHaveLength(1)
    expect(clash.problems[0].message).toContain('allerede i bruk')
    expect(clash.structures.y.id).toBe('y')
    // Aliaset står også i `structures`, så oppslag på metabolitt-id finner tegningen.
    const ok = buildStructures({ '/structures/x.yaml': file('x', 'aliases: [z]\n') })
    expect(ok.problems).toEqual([])
    expect(ok.structures.z).toBe(ok.structures.x)
    expect(ok.aliases).toEqual({ z: 'x' })
  })

  test('reference-*.yaml leses ikke som tegning', () => {
    const result = buildStructures({ '/structures/reference-more.yaml': '- id: x\n' })
    expect(result).toEqual({ structures: {}, aliases: {}, problems: [] })
  })

  test('en metylgruppe er alltid skrevet ut («CH₃»), aldri bare en strek-ende', () => {
    // Gjelder alle tegningene, også glykolysen: samme gruppe skal ikke tegnes på to måter.
    for (const structure of new Set(Object.values(loadStructures().structures))) {
      const index = indexStructure(structure)
      for (const atom of structure.atoms.filter((a) => a.el === 'C')) {
        const drawnH = index.neighbours.get(atom.id)!.filter((n) => n.atom.el === 'H').length
        if (implicitHydrogens(index, atom.id) + drawnH !== 3) continue
        expect(atom.show, `${structure.id}: ${atom.id}`).toBe(true)
        // Og den blir faktisk tegnet som C, H og ₃.
        const texts = layoutStructure(structure).texts.filter((text) => text.atom === atom.id)
        expect(texts.map((text) => text.text).sort(), `${structure.id}: ${atom.id}`).toEqual([
          '3',
          'C',
          'H',
        ])
      }
    }
  })

  test('notatet handler om stoffet det står ved (ikke kopiert fra tvillingen)', () => {
    const note = (id: Id) => structureFor(id).note ?? ''
    for (const id of ['nadp', 'nadph'] as const) {
      // Det som skiller NADP fra NAD skal stå i teksten studenten ser.
      expect(note(id), id).toContain('NADP⁺ blir til NADPH')
      expect(note(id), id).not.toContain('NAD⁺ blir til NADH')
      expect(note(id), id).toMatch(/fosfatgruppen på 2′/)
      expect(note(id), id).toContain('ikke står i forelesningen')
    }
    for (const id of ['nad', 'nadh'] as const) {
      expect(note(id), id).toContain('NAD⁺ blir til NADH')
      expect(note(id), id).not.toContain('NADP')
    }
    // Glutamat står opp ned i forhold til α-ketoglutarat; det skal stå der.
    expect(note('glutamate')).toContain('opp ned')
  })
})

describe.each(IDS)('%s', (id) => {
  test('er merket som utkast', () => {
    expect(structureFor(id).review.status).toBe('draft')
  })

  test('har gyldige valenser, og fosfatgruppene er deprotonert etter regelen', () => {
    const structure = structureFor(id)
    expect(checkChemistry(structure)).toEqual([])
    const index = indexStructure(structure)
    for (const atom of structure.atoms.filter((a) => a.el === 'P')) {
      const around = index.neighbours.get(atom.id)!
      const terminal = around.filter((n) => index.neighbours.get(n.atom.id)!.length === 1)
      const charges = terminal.map((n) => n.atom.charge).sort()
      // Én P=O; resten av de ytre oksygenene har ladning, unntatt OH-gruppen i HPO₄²⁻.
      const expected: Record<number, number[]> = { 2: [-1, 0], 3: [-1, -1, 0], 4: [-1, -1, 0, 0] }
      expect(charges, `${atom.id}`).toEqual(expected[terminal.length])
      expect(terminal.filter((n) => n.bond.order === 2)).toHaveLength(1)
    }
  })

  test('summeformel og ladning stemmer med fysiologisk form og med PubChem', () => {
    const structure = structureFor(id)
    const entry = referenceFor(id)
    expect(molecularFormula(structure)).toBe(entry.physiological.formula)
    expect(netCharge(structure)).toBe(entry.physiological.charge)
    // Legg protonene tilbake: da skal formelen være PubChems.
    const counts = elementCounts(structure)
    counts.H = (counts.H ?? 0) - (netCharge(structure) - entry.pubchem.charge)
    if (counts.H === 0) delete counts.H
    expect(hillFormula(counts)).toBe(entry.pubchem.formula.replace(/[+-]\d*$/, ''))
  })

  test('InChI og InChIKey er lik PubChem, med stereokjemi og dobbeltbindingsgeometri', () => {
    const structure = structureFor(id)
    const entry = referenceFor(id)
    const record = entry.pubchem
    const protons = netCharge(structure) - record.charge

    const drawn = inchiOf(toMolfile(structure))
    expect(withoutProtonLayer(drawn.inchi)).toBe(record.inchi)
    expect(drawn.inchi.includes('/p')).toBe(protons !== 0)
    if (protons !== 0) expect(drawn.inchi).toMatch(new RegExp(`/p${protons}(/|$)`))
    expect(drawn.key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(drawn.key.slice(15, 25)).toBe(record.inchiKey.slice(15, 25))
    expect(drawn.key.at(-1)).toBe(protonationFlag(protons))

    // Alle stereosentre og dobbeltbindinger er definert i tegningen.
    expect(layer(drawn.inchi, 't')).not.toContain('?')
    expect(count(layer(drawn.inchi, 't'))).toBe(entry.stereocentres)
    expect(count(layer(drawn.inchi, 'b'))).toBe(entry.doubleBondStereo)
    expect(layer(drawn.inchi, 'b')).not.toContain('?')

    // Uten faste positive ladninger gir «alle O⁻ som OH» nøyaktig PubChems nøytrale post.
    if (record.charge === 0 && structure.atoms.every((atom) => atom.charge <= 0)) {
      const neutral = inchiOf(toMolfile(structure, { neutralise: true }))
      expect(neutral.inchi).toBe(record.inchi)
      expect(neutral.key).toBe(record.inchiKey)
    }
  })

  test('tautomeren og ladningenes plass er som i pH 7-formen (kanonisk SMILES)', () => {
    // InChI slår sammen tautomerer og sier ikke hvor en ladning sitter. SMILES gjør det.
    const drawn = canonicalSmiles(toMolfile(structureFor(id)))
    expect(drawn).toBe(canonicalSmiles(referenceFor(id).physiological.smiles))
  })

  test('ingen atomer ligger oppå hverandre, og bindingene har fornuftig lengde', () => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    for (const [i, a] of structure.atoms.entries()) {
      for (const b of structure.atoms.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} og ${b.id}`).toBeGreaterThan(0.66)
      }
    }
    for (const bond of structure.bonds) {
      const a = index.atoms.get(bond.a)!
      const b = index.atoms.get(bond.b)!
      const length = Math.hypot(a.x - b.x, a.y - b.y)
      expect(length, `${bond.a}–${bond.b}`).toBeGreaterThanOrEqual(0.8)
      expect(length, `${bond.a}–${bond.b}`).toBeLessThanOrEqual(1.55)
    }
  })

  test('Haworth-ringer og Fischer-kryss midt i en strekformel er tegnet etter regelen', () => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    for (const ring of structure.haworthRings) {
      const inRing = new Set(ring)
      const members = ring.map((atomId) => index.atoms.get(atomId)!)
      const centreY = members.reduce((sum, atom) => sum + atom.y, 0) / members.length
      // Ringoksygenet ligger bakerst (øverst), og de fete strekene foran (nederst).
      const oxygen = members.find((atom) => atom.el === 'O')!
      expect(oxygen.y).toBeLessThan(centreY)
      const front = structure.bonds.filter(
        (bond) => bond.perspective && inRing.has(bond.a) && inRing.has(bond.b),
      )
      expect(front).toHaveLength(3)
      for (const bond of front) expect(index.atoms.get(bond.b)!.y).toBeGreaterThan(centreY)
      // Hver substituent står tydelig over eller under ringatomet.
      for (const atom of members) {
        for (const n of index.neighbours.get(atom.id)!.filter((m) => !inRing.has(m.atom.id))) {
          expect(Math.abs(n.atom.y - atom.y), `${n.atom.id} på ${atom.id}`).toBeGreaterThan(0.5)
        }
      }
    }
    for (const centreId of structure.fischerCentres) {
      const centre = index.atoms.get(centreId)!
      const around = index.neighbours.get(centreId)!
      expect(around).toHaveLength(4)
      const horizontal = around.filter((n) => Math.abs(n.atom.y - centre.y) < 0.01)
      const vertical = around.filter((n) => Math.abs(n.atom.x - centre.x) < 0.01)
      expect(horizontal.map((n) => Math.sign(n.atom.x - centre.x)).sort()).toEqual([-1, 1])
      expect(vertical.map((n) => Math.sign(n.atom.y - centre.y)).sort()).toEqual([-1, 1])
    }
  })
})

describe('glykolysefilene: ladningene sitter der pH 7-formen har dem', () => {
  // Stereokjemien i glykolysen kontrolleres i tests/structures.test.ts (mot den anomeren som
  // er tegnet). Her strykes den, og bare hvilke atomer som bærer ladning sammenlignes med
  // `physiological.smiles` i structures/reference.yaml: InChI skiller ikke en alkoksid fra
  // et karboksylat eller et fosfat-O⁻.
  const entries = z
    .array(z.looseObject({ id: z.string(), physiological: z.looseObject({ smiles: z.string() }) }))
    .parse(parse(glycolysisReferenceRaw))
  const flat = (smiles: string) =>
    canonicalSmiles(smiles.replace(/\[C@+H?\]/g, 'C').replace(/[\\/]/g, ''))

  test('alle tolv er med', () => {
    expect(entries).toHaveLength(12)
  })

  test.each(entries.map((entry) => entry.id))('%s', (id) => {
    const entry = entries.find((candidate) => candidate.id === id)!
    const drawn = flat(canonicalSmiles(toMolfile(structureFor(id))))
    expect(drawn).toBe(flat(entry.physiological.smiles))
    expect(drawn).not.toContain('@')
  })

  test('motprøve: laktat med ladningen på OH-gruppen i stedet for karboksylgruppen', () => {
    const lactate = structureFor('lactate')
    const entry = entries.find((candidate) => candidate.id === 'lactate')!
    const wrong: Structure = {
      ...lactate,
      atoms: lactate.atoms.map((atom) =>
        atom.id === 'O1b'
          ? { ...atom, charge: 0 }
          : atom.id === 'O2'
            ? { ...atom, charge: -1 }
            : atom,
      ),
    }
    expect(checkChemistry(wrong)).toEqual([])
    expect(netCharge(wrong)).toBe(netCharge(lactate))
    expect(flat(canonicalSmiles(toMolfile(wrong)))).not.toBe(flat(entry.physiological.smiles))
  })
})

/* ---------- motprøver ---------- */

describe('motprøver: en feiltegnet struktur blir oppdaget', () => {
  const CHIRAL = IDS.filter((id) => referenceFor(id).stereocentres > 0)

  test.each(CHIRAL)('%s speilvendt er et annet stoff (enantiomeren)', (id) => {
    const structure = structureFor(id)
    const record = referenceFor(id).pubchem
    const mirror = inchiOf(toMolfile(mirrored(structure), { neutralise: true }))
    expect(mirror.key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(mirror.key.slice(15, 25)).not.toBe(record.inchiKey.slice(15, 25))
    // Like mange stereosentre, alle definert: det er speilbildet, ikke en udefinert tegning.
    expect(count(layer(mirror.inchi, 't'))).toBe(referenceFor(id).stereocentres)
  })

  test('isositrat med OH og H byttet om på C2 er en diastereomer', () => {
    const isocitrate = structureFor('isocitrate')
    const record = referenceFor('isocitrate').pubchem
    const wrong = inchiOf(toMolfile(swapped(isocitrate, 'O2', 'H2'), { neutralise: true }))
    const mirror = inchiOf(toMolfile(mirrored(isocitrate), { neutralise: true }))
    expect(wrong.key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(wrong.key).not.toBe(record.inchiKey)
    expect(wrong.key).not.toBe(mirror.key)
  })

  test('D-malat (OH til høyre) er ikke L-malat', () => {
    const malate = structureFor('malate')
    expect(at(malate, 'O2').x).toBeLessThan(at(malate, 'C2').x)
    const right = inchiOf(toMolfile(malate, { neutralise: true }))
    const wrong = inchiOf(toMolfile(swapped(malate, 'O2', 'H2'), { neutralise: true }))
    expect(right.key).toBe(referenceFor('malate').pubchem.inchiKey)
    expect(wrong.key).not.toBe(right.key)
    expect(layer(wrong.inchi, 't')).toBe(layer(right.inchi, 't'))
    expect(layer(wrong.inchi, 'm')).not.toBe(layer(right.inchi, 'm'))
  })

  test('fumarat tegnet cis er maleat, og cis-akonitat tegnet trans er trans-akonitat', () => {
    const fumarate = structureFor('fumarate')
    const record = referenceFor('fumarate').pubchem
    expect(layer(inchiOf(toMolfile(fumarate)).inchi, 'b')).toBe('2-1+')
    // Speil H og karboksylgruppen på C3 om dobbeltbindingen: begge karboksylgruppene på samme side.
    const index = indexStructure(fumarate)
    const c3 = at(fumarate, 'C3')
    const group = ['H3', 'C4', ...index.neighbours.get('C4')!.map((n) => n.atom.id)].filter(
      (atomId) => atomId !== 'C3',
    )
    const positions: Record<string, [number, number]> = {}
    for (const atomId of group) {
      const atom = at(fumarate, atomId)
      positions[atomId] = [2 * c3.x - atom.x, atom.y]
    }
    expect(Math.sign(positions.C4[0])).toBe(Math.sign(at(fumarate, 'C1').x))
    const cis = inchiOf(toMolfile(moved(fumarate, positions)))
    expect(layer(cis.inchi, 'b')).toBe('2-1-')
    expect(cis.key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(cis.key.slice(15, 25)).not.toBe(record.inchiKey.slice(15, 25))

    const aconitate = structureFor('cis-aconitate')
    const c2 = at(aconitate, 'C2')
    const flip: Record<string, [number, number]> = {}
    for (const atomId of ['C1', 'O1a', 'O1b', 'H2']) {
      const atom = at(aconitate, atomId)
      flip[atomId] = [2 * c2.x - atom.x, atom.y]
    }
    const trans = inchiOf(toMolfile(moved(aconitate, flip)))
    expect(trans.key.slice(0, 14)).toBe(referenceFor('cis-aconitate').pubchem.inchiKey.slice(0, 14))
    expect(layer(trans.inchi, 'b')).not.toBe(layer(inchiOf(toMolfile(aconitate)).inchi, 'b'))
  })

  test('ATP med OH på C2′ tegnet opp er ikke ATP (arabinose i stedet for ribose)', () => {
    const atp = structureFor('atp')
    const c2 = at(atp, 'C2R')
    const wrong = inchiOf(toMolfile(moved(atp, { O2R: [c2.x, c2.y - 0.95] })))
    const right = inchiOf(toMolfile(atp))
    expect(wrong.key.slice(0, 14)).toBe(right.key.slice(0, 14))
    expect(wrong.key).not.toBe(right.key)
    expect(count(layer(wrong.inchi, 't'))).toBe(4)
  })

  test('NAD⁺ med nikotinamid under ringplanet (α) er ikke NAD⁺', () => {
    const nad = structureFor('nad')
    const index = indexStructure(nad)
    const c1 = at(nad, 'C1D')
    // Speil hele nikotinamiddelen om C1′ loddrett: da henger den under ringen.
    const part = nad.atoms.filter((atom) => atom.tags.includes('nicotinamide'))
    expect(index.neighbours.get('C1D')!.some((n) => n.atom.id === 'N1N')).toBe(true)
    const positions: Record<string, [number, number]> = {}
    for (const atom of part) positions[atom.id] = [atom.x, 2 * c1.y - atom.y]
    const wrong = inchiOf(toMolfile(moved(nad, positions)))
    const right = inchiOf(toMolfile(nad))
    expect(wrong.key.slice(0, 14)).toBe(right.key.slice(0, 14))
    expect(wrong.key).not.toBe(right.key)
  })

  test('FAD med én OH på feil side i ribitolkjeden er ikke FAD', () => {
    const fad = structureFor('fad')
    const right = inchiOf(toMolfile(fad))
    for (const n of ['2', '3', '4']) {
      const wrong = inchiOf(toMolfile(swapped(fad, `O${n}T`, `H${n}T`)))
      expect(wrong.key.slice(0, 14), n).toBe(right.key.slice(0, 14))
      expect(wrong.key, n).not.toBe(right.key)
    }
    // D-ribitol: alle tre OH på samme side.
    const sides = ['2', '3', '4'].map((n) => Math.sign(at(fad, `O${n}T`).x - at(fad, `C${n}T`).x))
    expect(new Set(sides).size).toBe(1)
  })

  test.each([
    ['coenzyme-a', 'C10P', 'O10P'],
    ['lipoamide', 'C6', 'C5'],
    ['dihydrolipoamide', 'C6', 'C5'],
    ['biotin', 'C4B', 'C5V'],
    ['biotin', 'C3aB', 'H3aB'],
    ['biotin', 'C6aB', 'H6aB'],
    ['glutathione', 'C2E', 'N2E'],
    ['glutathione', 'C2C', 'C3C'],
    ['glutathione-disulfide', 'C2E2', 'N2E2'],
    ['glutathione-disulfide', 'C2C2', 'C3C2'],
  ] as const)('%s: kilen %s–%s snudd gir et annet stoff', (id, a, b) => {
    const structure = structureFor(id)
    const bond = structure.bonds.find((candidate) => candidate.a === a && candidate.b === b)!
    expect(bond.stereo).toBeDefined()
    const flipped: Structure = {
      ...structure,
      bonds: structure.bonds.map((candidate) =>
        candidate === bond
          ? { ...candidate, stereo: candidate.stereo === 'wedge' ? 'hash' : 'wedge' }
          : candidate,
      ),
    }
    const right = inchiOf(toMolfile(structure))
    const wrong = inchiOf(toMolfile(flipped))
    expect(wrong.key.slice(0, 14)).toBe(right.key.slice(0, 14))
    expect(wrong.key).not.toBe(right.key)
  })

  test('lipoamid og dihydrolipoamid har samme kile: reduksjonen rører ikke stereosenteret', () => {
    const stereo = (id: Id) =>
      structureFor(id).bonds.find((bond) => bond.a === 'C6' && bond.b === 'C5')!.stereo
    expect(stereo('lipoamide')).toBe(stereo('dihydrolipoamide'))
  })

  test('fruktose-2,6-bisfosfat er β-anomeren: fosfat opp og C1 ned på C2', () => {
    const f26bp = structureFor('fructose-2-6-bisphosphate')
    const c2 = at(f26bp, 'C2')
    expect(at(f26bp, 'O2').y).toBeLessThan(c2.y)
    expect(at(f26bp, 'C1').y).toBeGreaterThan(c2.y)
    // Byttes de to substituentene på C2, er det α-anomeren.
    const index = indexStructure(f26bp)
    const arm = (start: string) => {
      const seen = new Set([start])
      const queue = [start]
      while (queue.length > 0) {
        for (const n of index.neighbours.get(queue.pop()!)!) {
          if (n.atom.id !== 'C2' && !seen.has(n.atom.id)) {
            seen.add(n.atom.id)
            queue.push(n.atom.id)
          }
        }
      }
      return [...seen]
    }
    const positions: Record<string, [number, number]> = {}
    for (const atomId of [...arm('O2'), ...arm('C1')]) {
      const atom = at(f26bp, atomId)
      positions[atomId] = [atom.x, 2 * c2.y - atom.y]
    }
    const alpha = inchiOf(toMolfile(moved(f26bp, positions)))
    const beta = inchiOf(toMolfile(f26bp))
    expect(alpha.key.slice(0, 14)).toBe(beta.key.slice(0, 14))
    expect(alpha.key).not.toBe(beta.key)
  })

  /**
   * Feil tautomer eller ladning på feil atom: samme atomer, samme summeformel, samme InChI
   * som PubChem. Bare SMILES-kontrollen ser forskjellen.
   */
  const WRONG_FORMS: {
    id: Id
    what: string
    bonds: Record<string, 1 | 2>
    charges?: Record<string, number>
  }[] = [
    { id: 'gtp', what: 'guanin som laktim (C6–OH)', bonds: { 'C6G–O6G': 1, 'C6G–N1G': 2 } },
    { id: 'gdp', what: 'guanin som laktim (C6–OH)', bonds: { 'C6G–O6G': 1, 'C6G–N1G': 2 } },
    { id: 'atp', what: 'adenin som imin (N1–H, C6=NH)', bonds: { 'C6A–N1A': 1, 'C6A–N6A': 2 } },
    { id: 'nad', what: 'amidet som iminol', bonds: { 'C7N–O7N': 1, 'C7N–N7N': 2 } },
    { id: 'nadh', what: 'amidet som iminol', bonds: { 'C7N–O7N': 1, 'C7N–N7N': 2 } },
    { id: 'biotin', what: 'ureidogruppen som isourea', bonds: { 'C2B–O2B': 1, 'C2B–N1B': 2 } },
    {
      id: 'thiamine-pyrophosphate',
      what: 'pyrimidinringen som imin (N1–H, C4=NH)',
      bonds: { 'C4Q–N4Q': 2, 'C4Q–C5Q': 1, 'C5Q–C6Q': 2, 'C6Q–N1Q': 1 },
    },
    { id: 'fadh2', what: 'H på O2 i stedet for N1', bonds: { 'C2F–O2F': 1, 'C2F–N1F': 2 } },
    { id: 'fad', what: 'H på O4 i stedet for N3', bonds: { 'C4F–O4F': 1, 'C4F–N3F': 2 } },
    {
      id: 'alanine',
      what: 'uten zwitterion (–NH₂ og –COOH)',
      bonds: {},
      charges: { N2: 0, O1b: 0 },
    },
    { id: 'glutamate', what: '–NH₂ og én –COOH', bonds: {}, charges: { N2: 0, O1b: 0 } },
    { id: 'aspartate', what: '–NH₂ og én –COOH', bonds: {}, charges: { N2: 0, O4b: 0 } },
    {
      id: 'glutathione',
      what: 'uten zwitterion (–NH₂ og –COOH i glutamat)',
      bonds: {},
      charges: { N2E: 0, O1Eb: 0 },
    },
    {
      id: 'glutathione',
      what: 'peptidbindingen som iminol',
      bonds: { 'C5E–O5E': 1, 'C5E–N2C': 2 },
    },
    {
      id: 'glutathione',
      what: 'tiolat (S⁻) og –COOH i glysin',
      bonds: {},
      charges: { S3C: -1, O1Gb: 0 },
    },
  ]

  test.each(WRONG_FORMS)('$id: $what har samme InChI, men en annen SMILES', (wrong) => {
    const structure = structureFor(wrong.id)
    const entry = referenceFor(wrong.id)
    const other = retyped(structure, wrong.bonds, wrong.charges)
    // Gyldig kjemi, samme summeformel og ladning: de andre kontrollene slipper den gjennom.
    expect(checkChemistry(other)).toEqual([])
    expect(molecularFormula(other)).toBe(entry.physiological.formula)
    expect(netCharge(other)).toBe(entry.physiological.charge)
    expect(withoutProtonLayer(inchiOf(toMolfile(other)).inchi)).toBe(entry.pubchem.inchi)
    // SMILES-kontrollen gjør det ikke.
    expect(canonicalSmiles(toMolfile(other))).not.toBe(canonicalSmiles(entry.physiological.smiles))
    expect(canonicalSmiles(toMolfile(structure))).toBe(canonicalSmiles(entry.physiological.smiles))
  })

  test('sitrat er prokiralt: armen øverst (fra acetyl-CoA) er pro-S', () => {
    // Merk ett karbon i en av armene som ¹³C. Da blir C3 et stereosenter, og CIP-regelen
    // (høyere masse går foran) gir armens betegnelse direkte.
    const citrate = structureFor('citrate')
    const mark = (atomId: string) => {
      const n = citrate.atoms.findIndex((atom) => atom.id === atomId) + 1
      const iso = `M  ISO  1${String(n).padStart(4)}  13\n`
      const mol = rdkit.get_mol(toMolfile(citrate).replace('M  END', `${iso}M  END`))!
      try {
        const tags = JSON.parse(mol.get_stereo_tags()) as { CIP_atoms: [number, string][] }
        return tags.CIP_atoms.map(([, label]) => label)
      } finally {
        mol.delete()
      }
    }
    expect(mark('C4')).toEqual(['(S)'])
    expect(mark('C2')).toEqual(['(R)'])
    const tagged = (tag: string) =>
      citrate.atoms.filter((atom) => atom.tags.includes(tag)).map((atom) => atom.id)
    expect(tagged('pro-s-arm')).toContain('C4')
    expect(tagged('pro-r-arm')).toContain('C2')
    // Uten merking har sitrat ingen stereosentre.
    expect(layer(inchiOf(toMolfile(citrate)).inchi, 't')).toBe('')
  })
})

/* ---------- det InChI ikke ser: karbonnumre ---------- */

/**
 * Hva som sitter på hvert karbon, skrevet rett fra kjemien (samme form som CARBONS i
 * tests/structures.test.ts). Sitrat og isositrat nummereres fra armen der OH-gruppen
 * havner (C1 nederst i tegningen), slik at (2R,3S)-isositrat har OH på C2 og
 * karboksylgruppen (C6) på C3. Syrene ellers nummereres fra karboksylgruppen nærmest
 * den funksjonelle gruppen; lipoamid som lipoinsyre (6,8-ditiooktansyre).
 */
const CARBONS: Partial<Record<Id, Record<string, string[]>>> = {
  citrate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H2'],
    '3': ['C2', 'C4', 'C6', 'OH'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['=O', 'C4', 'O-'],
    '6': ['=O', 'C3', 'O-'],
  },
  'cis-aconitate': {
    '1': ['=O', 'C2', 'O-'],
    '2': ['=C3', 'C1', 'H1'],
    '3': ['=C2', 'C4', 'C6'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['=O', 'C4', 'O-'],
    '6': ['=O', 'C3', 'O-'],
  },
  isocitrate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'C6', 'H1'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['=O', 'C4', 'O-'],
    '6': ['=O', 'C3', 'O-'],
  },
  'alpha-ketoglutarate': {
    '1': ['=O', 'C2', 'O-'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['=O', 'C4', 'O-'],
  },
  succinate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H2'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['=O', 'C3', 'O-'],
  },
  fumarate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['=C3', 'C1', 'H1'],
    '3': ['=C2', 'C4', 'H1'],
    '4': ['=O', 'C3', 'O-'],
  },
  malate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['=O', 'C3', 'O-'],
  },
  oxaloacetate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['=O', 'C3', 'O-'],
  },
  alanine: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'N'],
    '3': ['C2', 'H3'],
  },
  glutamate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'N'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['=O', 'C4', 'O-'],
  },
  aspartate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'N'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['=O', 'C3', 'O-'],
  },
  lipoamide: {
    '1': ['=O', 'C2', 'N'],
    '2': ['C1', 'C3', 'H2'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['C4', 'C6', 'H2'],
    '6': ['C5', 'C7', 'H1', 'S'],
    '7': ['C6', 'C8', 'H2'],
    '8': ['C7', 'H2', 'S'],
  },
  dihydrolipoamide: {
    '1': ['=O', 'C2', 'N'],
    '2': ['C1', 'C3', 'H2'],
    '3': ['C2', 'C4', 'H2'],
    '4': ['C3', 'C5', 'H2'],
    '5': ['C4', 'C6', 'H2'],
    '6': ['C5', 'C7', 'H1', 'S'],
    '7': ['C6', 'C8', 'H2'],
    '8': ['C7', 'H2', 'S'],
  },
  'fructose-2-6-bisphosphate': {
    '1': ['C2', 'H2', 'OH'],
    '2': ['C1', 'C3', 'OP', 'Oring'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'Oring'],
    '6': ['C5', 'H2', 'OP'],
  },
  // Pentosefosfatveien. Sukkerne nummereres fra enden nærmest karbonylgruppen, syren fra
  // karboksylgruppen; fosfatgruppen sitter på det siste karbonet.
  '6-phosphogluconolactone': {
    '1': ['=O', 'C2', 'Oring'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'Oring'],
    '6': ['C5', 'H2', 'OP'],
  },
  '6-phosphogluconate': {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'OH'],
    '6': ['C5', 'H2', 'OP'],
  },
  'ribulose-5-phosphate': {
    '1': ['C2', 'H2', 'OH'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'H2', 'OP'],
  },
  'xylulose-5-phosphate': {
    '1': ['C2', 'H2', 'OH'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'H2', 'OP'],
  },
  'ribose-5-phosphate': {
    '1': ['=O', 'C2', 'H1'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'H2', 'OP'],
  },
  'ribose-5-phosphate-furanose': {
    '1': ['C2', 'H1', 'OH', 'Oring'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'Oring'],
    '5': ['C4', 'H2', 'OP'],
  },
  'sedoheptulose-7-phosphate': {
    '1': ['C2', 'H2', 'OH'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'OH'],
    '6': ['C5', 'C7', 'H1', 'OH'],
    '7': ['C6', 'H2', 'OP'],
  },
  'erythrose-4-phosphate': {
    '1': ['=O', 'C2', 'H1'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'H2', 'OP'],
  },
}
const NUMBERED = Object.keys(CARBONS) as Id[]

type Index = ReturnType<typeof indexStructure>

function carbonSignature(structure: Structure): Record<string, string[]> {
  const index = indexStructure(structure)
  const inRing = (a: string, b: string) => smallestRingThrough(index, a, b) !== null
  const signature: Record<string, string[]> = {}
  for (const atom of structure.atoms) {
    if (atom.el !== 'C') continue
    const tokens: string[] = []
    let hydrogens = Math.max(implicitHydrogens(index, atom.id), 0)
    for (const n of index.neighbours.get(atom.id)!) {
      if (n.atom.el === 'H') hydrogens += 1
      else if (n.atom.el === 'C') tokens.push(`${n.bond.order === 2 ? '=' : ''}C${n.atom.label}`)
      else if (n.atom.el === 'O') {
        if (n.bond.order === 2) tokens.push('=O')
        else if (n.atom.charge === -1) tokens.push('O-')
        else if (inRing(atom.id, n.atom.id)) tokens.push('Oring')
        else if (index.neighbours.get(n.atom.id)!.some((m) => m.atom.el === 'P')) tokens.push('OP')
        else tokens.push('OH')
      } else tokens.push(n.atom.el)
    }
    if (hydrogens > 0) tokens.push(`H${hydrogens}`)
    signature[atom.label ?? `?${atom.id}`] = tokens.sort()
  }
  return signature
}

describe.each(NUMBERED)('nummerering: %s', (id) => {
  test('hvert karbonnummer sitter på riktig karbon', () => {
    const structure = structureFor(id)
    const expected = Object.fromEntries(
      Object.entries(CARBONS[id]!).map(([n, tokens]) => [n, [...tokens].sort()]),
    )
    expect(carbonSignature(structure)).toEqual(expected)
    for (const atom of structure.atoms.filter((a) => a.el === 'C')) {
      expect(atom.id).toBe(`C${atom.label}`)
      expect(atom.tags).toContain(`c${atom.label}`)
    }
  })

  test('O, N, S og H heter etter karbonet de sitter på', () => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    for (const atom of structure.atoms) {
      if (atom.el === 'C' || atom.el === 'P') continue
      const carbons = index.neighbours
        .get(atom.id)!
        .filter((n) => n.atom.el === 'C')
        .map((n) => Number(n.atom.label))
      if (carbons.length === 0) continue
      // Ringoksygenet hører til det høyest nummererte av de to karbonene.
      const tag = `${atom.el.toLowerCase()}${Math.max(...carbons)}`
      expect(atom.tags, atom.id).toContain(tag)
      expect(atom.id.startsWith(`${atom.el}${Math.max(...carbons)}`), atom.id).toBe(true)
    }
  })
})

/* ---------- det InChI ikke ser: tagger ---------- */

const bondKey = (a: string, b: string) => [a, b].sort().join('–')

const elementCountsOf = (elements: string[]) => {
  const counts: Record<string, number> = {}
  for (const el of elements) counts[el] = (counts[el] ?? 0) + 1
  return counts
}

/** Taggene som regnes ut fra strukturen alene (se ordforrådet i src/structure/schema.ts). */
const GENERIC = new Set([
  'carboxylate',
  'thioester',
  'carbonyl',
  'methyl',
  'hydroxyl',
  'anhydride',
  'ester',
  'phosphate',
  'disulfide',
  'thiol',
  'amino',
])

function genericTags(structure: Structure) {
  const index = indexStructure(structure)
  const atoms = new Map<string, Set<string>>(structure.atoms.map((atom) => [atom.id, new Set()]))
  const bonds = new Map<string, Set<string>>(
    structure.bonds.map((bond) => [bondKey(bond.a, bond.b), new Set()]),
  )
  const tagAtoms = (ids: string[], tag: string) =>
    ids.forEach((atomId) => atoms.get(atomId)!.add(tag))
  const tagBonds = (pairs: [string, string][], tag: string) =>
    pairs.forEach(([a, b]) => bonds.get(bondKey(a, b))!.add(tag))
  const degree = (atomId: string) => index.neighbours.get(atomId)!.length

  for (const atom of structure.atoms) {
    const around = index.neighbours.get(atom.id)!
    const of = (el: string) => around.filter((n) => n.atom.el === el)
    if (atom.el === 'C') {
      const terminal = of('O').filter((n) => degree(n.atom.id) === 1)
      const double = terminal.filter((n) => n.bond.order === 2)
      const charged = terminal.filter((n) => n.bond.order === 1 && n.atom.charge === -1)
      if (around.length === 3 && double.length === 1 && charged.length === 1) {
        tagAtoms([atom.id, double[0].atom.id, charged[0].atom.id], 'carboxylate')
        tagBonds(
          [
            [atom.id, double[0].atom.id],
            [atom.id, charged[0].atom.id],
          ],
          'carboxylate',
        )
      } else if (double.length === 1 && of('S').length === 1 && of('O').length === 1) {
        tagAtoms([atom.id, double[0].atom.id, of('S')[0].atom.id], 'thioester')
        tagBonds(
          [
            [atom.id, double[0].atom.id],
            [atom.id, of('S')[0].atom.id],
          ],
          'thioester',
        )
      } else if (
        double.length === 1 &&
        of('O').length === 1 &&
        of('N').length === 0 &&
        of('S').length === 0 &&
        around.length === 3
      ) {
        // Keton eller aldehyd. Amider, tioestere og karboksylat er ikke «carbonyl».
        tagAtoms([atom.id, double[0].atom.id], 'carbonyl')
        tagBonds([[atom.id, double[0].atom.id]], 'carbonyl')
      }
      if (implicitHydrogens(index, atom.id) + of('H').length === 3) tagAtoms([atom.id], 'methyl')
    } else if (atom.el === 'O') {
      if (
        around.length === 1 &&
        around[0].atom.el === 'C' &&
        around[0].bond.order === 1 &&
        atom.charge === 0
      ) {
        tagAtoms([atom.id], 'hydroxyl')
      }
      if (of('P').length === 2) {
        tagAtoms([atom.id], 'anhydride')
        tagBonds(
          of('P').map((n): [string, string] => [atom.id, n.atom.id]),
          'anhydride',
        )
      }
      if (of('P').length === 1 && of('C').length === 1) tagAtoms([atom.id], 'ester')
      if (of('P').length === 1 && around.length === 1) tagAtoms([atom.id], 'phosphate')
    } else if (atom.el === 'P') {
      tagAtoms([atom.id], 'phosphate')
    } else if (atom.el === 'S') {
      if (of('S').length === 1) {
        tagAtoms([atom.id], 'disulfide')
        tagBonds([[atom.id, of('S')[0].atom.id]], 'disulfide')
      } else if (implicitHydrogens(index, atom.id) === 1) tagAtoms([atom.id], 'thiol')
    } else if (atom.el === 'N') {
      if (atom.charge === 1 && implicitHydrogens(index, atom.id) === 3) tagAtoms([atom.id], 'amino')
    }
  }
  return { atoms, bonds }
}

/** Fosfatgruppene i en kjede regnes fra oksygenet på dette karbonet: α, β, γ. */
const CHAIN_START: Partial<Record<Id, string>> = {
  atp: 'C5R',
  adp: 'C5R',
  amp: 'C5R',
  gtp: 'C5R',
  gdp: 'C5R',
  nad: 'C5R',
  nadh: 'C5R',
  nadp: 'C5R',
  nadph: 'C5R',
  fad: 'C5R',
  fadh2: 'C5R',
  'coenzyme-a': 'C5R',
  'acetyl-coa': 'C5R',
  'succinyl-coa': 'C5R',
  'thiamine-pyrophosphate': 'C7T',
}

/** P-atomene i kjeden i rekkefølge fra startkarbonet. */
function phosphateChain(index: Index, start: string): string[] {
  const chain: string[] = []
  const phosphorusOn = (oxygen: string, not: string) =>
    index.neighbours.get(oxygen)!.find((n) => n.atom.el === 'P' && n.atom.id !== not)?.atom.id
  let oxygen = index.neighbours.get(start)!.find((n) => n.atom.el === 'O')?.atom.id
  let previous = start
  while (oxygen) {
    const phosphorus = phosphorusOn(oxygen, previous)
    if (!phosphorus) break
    chain.push(phosphorus)
    const from: string = oxygen
    // Neste brooksygen: bundet til dette P-atomet og til ett P-atom til.
    oxygen = index.neighbours
      .get(phosphorus)!
      .map((n) => n.atom.id)
      .find((candidate) => candidate !== from && phosphorusOn(candidate, phosphorus) !== undefined)
    previous = phosphorus
  }
  return chain
}

type Tagged = { atoms: string[]; bonds?: [string, string][] }

/** Fosfatgruppen på karbon n: P og de tre ytre O, og bindingen fra ester-oksygenet til P. */
const phosphateOn = (n: string): Tagged => ({
  atoms: [`OP${n}a`, `OP${n}b`, `OP${n}c`, `P${n}`],
  bonds: [[`O${n}`, `P${n}`]],
})

/** Tokarbonenheten transketolase flytter: CH₂OH–C(=O)– øverst i en ketose (C1 og C2). */
const TWO_CARBON_UNIT: Tagged = {
  atoms: ['C1', 'C2', 'O1', 'O2'],
  bonds: [
    ['C1', 'O1'],
    ['C1', 'C2'],
    ['C2', 'O2'],
  ],
}

/** Tagger med en bestemt betydning i reaksjonene: tagg → atomer, og bindinger der det er oppgitt. */
const SEMANTIC: Partial<Record<Id, Record<string, Tagged>>> = {
  citrate: {
    'pro-s-arm': { atoms: ['C4', 'C5', 'O5a', 'O5b'] },
    'pro-r-arm': { atoms: ['C1', 'C2', 'O1a', 'O1b'] },
  },
  'cis-aconitate': { cis: { atoms: ['C2', 'C3'], bonds: [['C2', 'C3']] } },
  isocitrate: {
    // β-karboksylgruppen (på C3) går som CO₂; OH på C2 oksideres.
    'leaves-as-co2': {
      atoms: ['C6', 'O6a', 'O6b'],
      bonds: [
        ['C6', 'O6a'],
        ['C6', 'O6b'],
        ['C3', 'C6'],
      ],
    },
    oxidised: { atoms: ['C2', 'H2', 'O2'] },
  },
  'alpha-ketoglutarate': {
    // Karboksylgruppen ved siden av ketogruppen (α-ketosyre), som C1 i pyruvat.
    'leaves-as-co2': {
      atoms: ['C1', 'O1a', 'O1b'],
      bonds: [
        ['C1', 'O1a'],
        ['C1', 'O1b'],
        ['C1', 'C2'],
      ],
    },
  },
  succinate: { oxidised: { atoms: ['C2', 'C3'], bonds: [['C2', 'C3']] } },
  fumarate: { trans: { atoms: ['C2', 'C3'], bonds: [['C2', 'C3']] } },
  malate: { oxidised: { atoms: ['C2', 'H2', 'O2'] } },
  nad: { hydride: { atoms: ['C4N'] } },
  nadp: { hydride: { atoms: ['C4N'] } },
  nadh: { hydride: { atoms: ['C4N', 'H4a'] } },
  nadph: { hydride: { atoms: ['C4N', 'H4a'] } },
  fad: { n1: { atoms: ['N1F'] }, n5: { atoms: ['N5F'] }, n10: { atoms: ['N10F'] } },
  fadh2: { n1: { atoms: ['N1F'] }, n5: { atoms: ['N5F'] }, n10: { atoms: ['N10F'] } },
  'acetyl-coa': { acetyl: { atoms: ['C1Y', 'C2Y', 'O1Y'] } },
  'succinyl-coa': {
    succinyl: { atoms: ['C1Y', 'C2Y', 'C3Y', 'C4Y', 'O1Ya', 'O1Yb', 'O4Y'] },
  },
  'thiamine-pyrophosphate': { 'reactive-carbon': { atoms: ['C2T', 'H2T'] } },
  biotin: { 'carboxylation-site': { atoms: ['N1B'] } },
  lipoamide: { dithiolane: { atoms: ['C6', 'C7', 'C8', 'S6', 'S8'] } },
  dihydrolipoamide: { dithiolane: { atoms: ['C6', 'C7', 'C8', 'S6', 'S8'] } },
  'fructose-2-6-bisphosphate': {
    anomeric: { atoms: ['C2'] },
    'ring-oxygen': { atoms: ['O5'] },
    'phosphate-2': { atoms: ['OP2a', 'OP2b', 'OP2c', 'P2'], bonds: [['O2', 'P2']] },
    'phosphate-6': { atoms: ['OP6a', 'OP6b', 'OP6c', 'P6'], bonds: [['O6', 'P6']] },
  },
  // Pentosefosfatveien (ordforrådet står i src/structure/schema.ts).
  '6-phosphogluconolactone': {
    // Den sykliske esteren: C1 med karbonyl-O og ringoksygenet. Laktonase spalter C1–O5.
    lactone: {
      atoms: ['C1', 'O1', 'O5'],
      bonds: [
        ['C1', 'O1'],
        ['C1', 'O5'],
      ],
    },
    'ring-oxygen': { atoms: ['O5'] },
    anomeric: { atoms: [] },
    'phosphate-6': phosphateOn('6'),
  },
  '6-phosphogluconate': {
    // C1 går som CO₂; OH på C3 oksideres og blir ketogruppen (C2) i ribulose-5-fosfat.
    'leaves-as-co2': {
      atoms: ['C1', 'O1a', 'O1b'],
      bonds: [
        ['C1', 'O1a'],
        ['C1', 'O1b'],
        ['C1', 'C2'],
      ],
    },
    oxidised: { atoms: ['C3', 'H3', 'O3'] },
    'phosphate-6': phosphateOn('6'),
  },
  'ribulose-5-phosphate': {
    epimerised: { atoms: ['C3', 'H3', 'O3'] },
    'two-carbon-unit': { atoms: [] },
    'three-carbon-unit': { atoms: [] },
    'phosphate-5': phosphateOn('5'),
  },
  'xylulose-5-phosphate': {
    epimerised: { atoms: ['C3', 'H3', 'O3'] },
    'two-carbon-unit': TWO_CARBON_UNIT,
    'three-carbon-unit': { atoms: [] },
    'phosphate-5': phosphateOn('5'),
  },
  'ribose-5-phosphate': {
    epimerised: { atoms: [] },
    'two-carbon-unit': { atoms: [] },
    'three-carbon-unit': { atoms: [] },
    'phosphate-5': phosphateOn('5'),
  },
  'ribose-5-phosphate-furanose': {
    anomeric: { atoms: ['C1', 'O1'] },
    'ring-oxygen': { atoms: ['O4'] },
    'phosphate-5': phosphateOn('5'),
  },
  'sedoheptulose-7-phosphate': {
    // C1–C2 kom fra xylulose-5-fosfat (transketolase); C1–C3 flyttes videre av transaldolase.
    'two-carbon-unit': TWO_CARBON_UNIT,
    'three-carbon-unit': {
      atoms: ['C1', 'C2', 'C3', 'H3', 'O1', 'O2', 'O3'],
      bonds: [
        ['C1', 'O1'],
        ['C1', 'C2'],
        ['C2', 'O2'],
        ['C2', 'C3'],
        ['C3', 'H3'],
        ['C3', 'O3'],
      ],
    },
    epimerised: { atoms: [] },
    'phosphate-7': phosphateOn('7'),
  },
  'erythrose-4-phosphate': {
    'two-carbon-unit': { atoms: [] },
    'three-carbon-unit': { atoms: [] },
    'phosphate-4': phosphateOn('4'),
  },
  // Glutation: de to peptidbindingene (C og N i amidet, og bindingen mellom dem).
  glutathione: {
    'peptide-bond': {
      atoms: ['C1C', 'C5E', 'N2C', 'N2G'],
      bonds: [
        ['C5E', 'N2C'],
        ['C1C', 'N2G'],
      ],
    },
  },
  'glutathione-disulfide': {
    'peptide-bond': {
      atoms: ['C1C', 'C1C2', 'C5E', 'C5E2', 'N2C', 'N2C2', 'N2G', 'N2G2'],
      bonds: [
        ['C5E', 'N2C'],
        ['C1C', 'N2G'],
        ['C5E2', 'N2C2'],
        ['C1C2', 'N2G2'],
      ],
    },
  },
}

/** Delene av de store molekylene: tagg → grunnstoffene delen består av (tegnede atomer). */
const PARTS: Record<string, string> = {
  adenine: 'C5N5',
  guanine: 'C5N5O',
  ribose: 'C5O4',
  nicotinamide: 'C6N2O',
  isoalloxazine: 'C12N4O2',
  ribitol: 'C5H3O4',
  thiazolium: 'C6HNOS',
  pyrimidine: 'C6N3',
  pantothenate: 'C9NO4',
  cysteamine: 'C2NS',
  dithiolane: 'C3S2',
  ureido: 'C3N2O',
  thiophane: 'C4S',
  // De tre aminosyrerestene i glutation (GSSG har to av hver).
  glutamate: 'C5NO3',
  cysteine: 'C3NOS',
  glycine: 'C2NO2',
}

describe.each(IDS)('tagger: %s', (id) => {
  test('funksjonelle grupper er merket etter regelen', () => {
    const structure = structureFor(id)
    const expected = genericTags(structure)
    for (const atom of structure.atoms) {
      const actual = atom.tags.filter((tag) => GENERIC.has(tag)).sort()
      expect(actual, atom.id).toEqual([...expected.atoms.get(atom.id)!].sort())
    }
    for (const bond of structure.bonds) {
      const actual = bond.tags.filter((tag) => GENERIC.has(tag)).sort()
      expect(actual, `${bond.a}–${bond.b}`).toEqual(
        [...expected.bonds.get(bondKey(bond.a, bond.b))!].sort(),
      )
    }
  })

  test('tagger med betydning i reaksjonene sitter på riktige atomer', () => {
    const structure = structureFor(id)
    for (const [tag, where] of Object.entries(SEMANTIC[id] ?? {})) {
      const atoms = structure.atoms.filter((atom) => atom.tags.includes(tag)).map((atom) => atom.id)
      expect(atoms.sort(), tag).toEqual([...where.atoms].sort())
      const bonds = structure.bonds
        .filter((bond) => bond.tags.includes(tag))
        .map((bond) => bondKey(bond.a, bond.b))
      expect(bonds.sort(), tag).toEqual((where.bonds ?? []).map(([a, b]) => bondKey(a, b)).sort())
    }
  })

  test('fosfatgruppene i kjeden heter α, β, γ regnet fra ribosen', () => {
    const structure = structureFor(id)
    const start = CHAIN_START[id]
    const greek = ['alpha', 'beta', 'gamma']
    const tagged = (tag: string) =>
      structure.atoms
        .filter((atom) => atom.tags.includes(tag))
        .map((atom) => atom.id)
        .sort()
    if (!start) {
      for (const name of greek) expect(tagged(`phosphate-${name}`)).toEqual([])
      return
    }
    const index = indexStructure(structure)
    const chain = phosphateChain(index, start)
    expect(chain.length).toBeGreaterThan(0)
    greek.forEach((name, i) => {
      const phosphorus = chain[i]
      const expected = phosphorus
        ? [
            phosphorus,
            ...index.neighbours
              .get(phosphorus)!
              .filter((n) => index.neighbours.get(n.atom.id)!.length === 1)
              .map((n) => n.atom.id),
          ].sort()
        : []
      expect(tagged(`phosphate-${name}`), name).toEqual(expected)
    })
  })

  test('delene av molekylet har riktig sammensetning og henger sammen', () => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    for (const [tag, composition] of Object.entries(PARTS)) {
      const atoms = structure.atoms.filter((atom) => atom.tags.includes(tag))
      if (atoms.length === 0) continue
      // Sammenhengende biter (NAD⁺ har to riboser).
      const ids = new Set(atoms.map((atom) => atom.id))
      const pieces: string[][] = []
      const seen = new Set<string>()
      for (const atom of atoms) {
        if (seen.has(atom.id)) continue
        const piece: string[] = []
        const queue = [atom.id]
        seen.add(atom.id)
        while (queue.length > 0) {
          const current = queue.pop()!
          piece.push(current)
          for (const n of index.neighbours.get(current)!) {
            // Disulfidbindingen i GSSG binder to cysteinrester sammen; de er hver sin del.
            if (tag === 'cysteine' && n.bond.tags.includes('disulfide')) continue
            if (ids.has(n.atom.id) && !seen.has(n.atom.id)) {
              seen.add(n.atom.id)
              queue.push(n.atom.id)
            }
          }
        }
        pieces.push(piece)
      }
      for (const piece of pieces) {
        const counts: Record<string, number> = {}
        for (const atomId of piece) {
          const el = index.atoms.get(atomId)!.el
          // H-ene på C4 i NADH regnes ikke med i ringens sammensetning.
          if (tag === 'nicotinamide' && el === 'H') continue
          counts[el] = (counts[el] ?? 0) + 1
        }
        expect(hillFormula(counts), `${tag}: ${piece.join(' ')}`).toBe(composition)
      }
    }
  })
})

describe('tagger på veien fra pyruvat inn i syklusen', () => {
  test('karboksylgruppene som går som CO₂ er merket: pyruvat, isositrat, α-ketoglutarat, 6-fosfoglukonat', () => {
    // C1 i pyruvat forlater molekylet i PDH-komplekset (ikke på veien til laktat, alanin
    // eller oksaloacetat; kartet uthever taggen bare i PDH-trinnet). C1 i 6-fosfoglukonat
    // går som CO₂ i 6-fosfoglukonat-dehydrogenase-trinnet i pentosefosfatveien.
    const expected: Record<string, { atoms: string[]; bonds: [string, string][] }> = {
      pyruvate: {
        atoms: ['C1', 'O1a', 'O1b'],
        bonds: [
          ['C1', 'O1a'],
          ['C1', 'O1b'],
          ['C1', 'C2'],
        ],
      },
      isocitrate: {
        atoms: ['C6', 'O6a', 'O6b'],
        bonds: [
          ['C6', 'O6a'],
          ['C6', 'O6b'],
          ['C3', 'C6'],
        ],
      },
      'alpha-ketoglutarate': {
        atoms: ['C1', 'O1a', 'O1b'],
        bonds: [
          ['C1', 'O1a'],
          ['C1', 'O1b'],
          ['C1', 'C2'],
        ],
      },
      '6-phosphogluconate': {
        atoms: ['C1', 'O1a', 'O1b'],
        bonds: [
          ['C1', 'O1a'],
          ['C1', 'O1b'],
          ['C1', 'C2'],
        ],
      },
    }
    const tag = 'leaves-as-co2'
    for (const [id, where] of Object.entries(expected)) {
      const structure = structureFor(id)
      const atoms = structure.atoms.filter((atom) => atom.tags.includes(tag)).map((atom) => atom.id)
      expect(atoms.sort(), id).toEqual([...where.atoms].sort())
      const bonds = structure.bonds
        .filter((bond) => bond.tags.includes(tag))
        .map((bond) => bondKey(bond.a, bond.b))
      expect(bonds.sort(), id).toEqual(where.bonds.map(([a, b]) => bondKey(a, b)).sort())
      // Det som går er en hel karboksylatgruppe: ett C og to O, altså CO₂.
      const index = indexStructure(structure)
      expect(hillFormula(elementCountsOf(atoms.map((atomId) => index.atoms.get(atomId)!.el)))).toBe(
        'CO2',
      )
      for (const atomId of atoms) expect(at(structure, atomId).tags).toContain('carboxylate')
      // I α-ketosyrene (pyruvat, α-ketoglutarat) sitter gruppen ved siden av ketogruppen.
      if (id === 'pyruvate' || id === 'alpha-ketoglutarate') {
        const next = index.neighbours.get('C1')!.find((n) => n.atom.el === 'C')!.atom
        expect(next.tags, id).toContain('carbonyl')
      }
      // I isositrat og 6-fosfoglukonat er det karbonet to plasser unna (β) som oksideres:
      // OH-gruppen der blir en ketogruppe, og først da kan karboksylgruppen gå som CO₂.
      if (id === 'isocitrate' || id === '6-phosphogluconate') {
        const leaving = atoms.find((atomId) => index.atoms.get(atomId)!.el === 'C')!
        const alpha = index.neighbours.get(leaving)!.find((n) => n.atom.el === 'C')!.atom
        const beta = index.neighbours
          .get(alpha.id)!
          .filter((n) => n.atom.el === 'C' && n.atom.id !== leaving)
          .map((n) => n.atom)
          .filter((atom) => atom.tags.includes('oxidised'))
        expect(beta, id).toHaveLength(1)
        expect(
          index.neighbours.get(beta[0].id)!.some((n) => n.atom.tags.includes('hydroxyl')),
          id,
        ).toBe(true)
      }
    }
    // Ingen andre tegninger har taggen.
    for (const structure of new Set(Object.values(loadStructures().structures))) {
      if (structure.id in expected) continue
      expect(
        structure.atoms.some((atom) => atom.tags.includes(tag)),
        structure.id,
      ).toBe(false)
    }
  })
})

/* ---------- par og naboer er tegnet i samme stilling ---------- */

interface Difference {
  onlyFirst: string[]
  onlySecond: string[]
  moved: string[]
  changed: string[]
  bonds: string[]
}

/** Forskjellen mellom to tegninger som bruker samme atom-id-er. */
function difference(first: Structure, second: Structure): Difference {
  const a = new Map(first.atoms.map((atom) => [atom.id, atom]))
  const b = new Map(second.atoms.map((atom) => [atom.id, atom]))
  const shared = [...a.keys()].filter((atomId) => b.has(atomId))
  const bondsOf = (structure: Structure) =>
    new Map(structure.bonds.map((bond) => [bondKey(bond.a, bond.b), bond.order]))
  const bondsA = bondsOf(first)
  const bondsB = bondsOf(second)
  const bonds = [...new Set([...bondsA.keys(), ...bondsB.keys()])].filter(
    (key) => bondsA.get(key) !== bondsB.get(key),
  )
  return {
    onlyFirst: [...a.keys()].filter((atomId) => !b.has(atomId)).sort(),
    onlySecond: [...b.keys()].filter((atomId) => !a.has(atomId)).sort(),
    moved: shared
      .filter(
        (atomId) =>
          Math.abs(a.get(atomId)!.x - b.get(atomId)!.x) > 1e-9 ||
          Math.abs(a.get(atomId)!.y - b.get(atomId)!.y) > 1e-9,
      )
      .sort(),
    changed: shared
      .filter(
        (atomId) =>
          a.get(atomId)!.el !== b.get(atomId)!.el ||
          a.get(atomId)!.charge !== b.get(atomId)!.charge,
      )
      .sort(),
    bonds: bonds.sort(),
  }
}

/** Sant hvis atomene i `map` (første → andre) ligger likt, bortsett fra en felles forskyvning. */
function sameShape(first: Structure, second: Structure, map: Record<string, string>) {
  const pairs = Object.entries(map).map(([a, b]) => [at(first, a), at(second, b)] as const)
  const [dx, dy] = [pairs[0][1].x - pairs[0][0].x, pairs[0][1].y - pairs[0][0].y]
  // Koordinatene i filene er avrundet til to desimaler.
  return pairs.every(([a, b]) => Math.abs(b.x - a.x - dx) < 0.02 && Math.abs(b.y - a.y - dy) < 0.02)
}

describe('par er tegnet i samme stilling, så bare det som endres er forskjellig', () => {
  const ring = ['C2N–C3N', 'C3N–C4N', 'C4N–C5N', 'C5N–C6N', 'C6N–N1N', 'C2N–N1N']

  test.each([
    ['nad', 'nadh'],
    ['nadp', 'nadph'],
  ] as const)('%s og %s: bare nikotinamidringen', (oxidised, reduced) => {
    const d = difference(structureFor(oxidised), structureFor(reduced))
    expect(d.onlyFirst).toEqual([])
    expect(d.onlySecond).toEqual(['H4a', 'H4b'])
    expect(d.moved).toEqual([])
    // N1 mister ladningen; dobbeltbindingene flytter seg i ringen.
    expect(d.changed).toEqual(['N1N'])
    for (const bond of d.bonds) expect([...ring, 'C4N–H4a', 'C4N–H4b']).toContain(bond)
    expect(d.bonds).toContain('C4N–C5N')
    // C4 har ett H i NAD⁺ og to i NADH.
    const h = (id: Id) => {
      const index = indexStructure(structureFor(id))
      return (
        implicitHydrogens(index, 'C4N') +
        index.neighbours.get('C4N')!.filter((n) => n.atom.el === 'H').length
      )
    }
    expect([h(oxidised), h(reduced)]).toEqual([1, 2])
  })

  test.each([
    ['nad', 'nadp'],
    ['nadh', 'nadph'],
  ] as const)('%s og %s: bare fosfatgruppen på C2′', (without, withPhosphate) => {
    const d = difference(structureFor(without), structureFor(withPhosphate))
    expect(d.onlyFirst).toEqual([])
    expect(d.onlySecond).toEqual(['OP2a', 'OP2b', 'OP2c', 'P2'])
    expect(d.moved).toEqual([])
    expect(d.changed).toEqual([])
  })

  test('FAD og FADH₂: samme atomer, bare bindingene i flavinringen og H på N1 og N5', () => {
    const fad = structureFor('fad')
    const fadh2 = structureFor('fadh2')
    const d = difference(fad, fadh2)
    expect(d).toEqual({
      onlyFirst: [],
      onlySecond: [],
      moved: [],
      changed: [],
      bonds: ['C10aF–C4aF', 'C10aF–N1F', 'C4aF–N5F'],
    })
    const h = (structure: Structure, atomId: string) =>
      implicitHydrogens(indexStructure(structure), atomId)
    expect([h(fad, 'N1F'), h(fad, 'N5F'), h(fad, 'N3F')]).toEqual([0, 0, 1])
    expect([h(fadh2, 'N1F'), h(fadh2, 'N5F'), h(fadh2, 'N3F')]).toEqual([1, 1, 1])
  })

  test('NAD og FAD deler ADP-delen (adenosin og de to fosfatgruppene) atom for atom', () => {
    const nad = structureFor('nad')
    const fad = structureFor('fad')
    const shared = nad.atoms
      .filter((atom) => atom.tags.some((tag) => ['adenine', 'phosphate-alpha'].includes(tag)))
      .map((atom) => atom.id)
    expect(shared.length).toBe(13)
    const map = Object.fromEntries(
      [...shared, 'C1R', 'C2R', 'C3R', 'C4R', 'O4R', 'C5R', 'O5R', 'O2R', 'O3R'].map((atomId) => [
        atomId,
        atomId,
      ]),
    )
    expect(sameShape(nad, fad, { ...map, OAN: 'OAF', PN: 'PF', ON1: 'OF1', ON2: 'OF2' })).toBe(true)
    expect(at(nad, 'N9A').x).toBe(at(fad, 'N9A').x)
  })

  test('ATP, ADP og AMP: bare fosfatgruppene ytterst', () => {
    const atp = structureFor('atp')
    const adp = structureFor('adp')
    const amp = structureFor('amp')
    const first = difference(atp, adp)
    expect(first.onlyFirst).toEqual(['OBG', 'OG1', 'OG2', 'OG3', 'PG'])
    expect(first.onlySecond).toEqual(['OB3'])
    expect([first.moved, first.changed]).toEqual([[], []])
    // Det ytterste O⁻ i ADP står i kjedens høyde, der brooksygenet står i ATP.
    expect(at(adp, 'OB3').y).toBe(at(atp, 'OBG').y)
    const second = difference(adp, amp)
    expect(second.onlyFirst).toEqual(['OAB', 'OB1', 'OB2', 'OB3', 'PB'])
    expect(second.onlySecond).toEqual(['OA3'])
    expect([second.moved, second.changed]).toEqual([[], []])
  })

  test('GTP og GDP, og GTP mot ATP: bare γ-fosfatet, og bare basen', () => {
    const gtp = structureFor('gtp')
    const atp = structureFor('atp')
    const first = difference(gtp, structureFor('gdp'))
    expect(first.onlyFirst).toEqual(['OBG', 'OG1', 'OG2', 'OG3', 'PG'])
    expect(first.onlySecond).toEqual(['OB3'])
    expect([first.moved, first.changed]).toEqual([[], []])
    const second = difference(atp, gtp)
    expect(second.moved).toEqual([])
    expect(second.onlyFirst.every((atomId) => atomId.endsWith('A'))).toBe(true)
    expect(second.onlySecond.every((atomId) => atomId.endsWith('G'))).toBe(true)
    // Purinringen ligger på samme sted.
    for (const name of ['N9', 'C8', 'N7', 'C5', 'C6', 'N1', 'C2', 'N3', 'C4']) {
      expect(at(gtp, `${name}G`).x, name).toBe(at(atp, `${name}A`).x)
      expect(at(gtp, `${name}G`).y, name).toBe(at(atp, `${name}A`).y)
    }
  })

  test('CoA, acetyl-CoA og succinyl-CoA: bare acylgruppen på svovelet', () => {
    const coa = structureFor('coenzyme-a')
    const acetyl = difference(coa, structureFor('acetyl-coa'))
    expect(acetyl.onlyFirst).toEqual([])
    expect(acetyl.onlySecond).toEqual(['C1Y', 'C2Y', 'O1Y'])
    expect([acetyl.moved, acetyl.changed]).toEqual([[], []])
    const succinyl = difference(coa, structureFor('succinyl-coa'))
    expect(succinyl.onlyFirst).toEqual([])
    expect(succinyl.onlySecond).toEqual(['C1Y', 'C2Y', 'C3Y', 'C4Y', 'O1Ya', 'O1Yb', 'O4Y'])
    expect([succinyl.moved, succinyl.changed]).toEqual([[], []])
    // ADP-delen av CoA ligger som i ADP.
    const adp = difference(structureFor('adp'), coa)
    expect(adp.onlyFirst).toEqual(['OB3'])
    expect([adp.moved, adp.changed]).toEqual([[], []])
  })

  test('lipoamid og dihydrolipoamid: bare bindingen mellom svovelatomene', () => {
    const d = difference(structureFor('lipoamide'), structureFor('dihydrolipoamide'))
    expect(d).toEqual({ onlyFirst: [], onlySecond: [], moved: [], changed: [], bonds: ['S6–S8'] })
  })

  test('pyruvat → acetyl-CoA → sitrat: acetylgruppen står likt', () => {
    const pyruvate = structureFor('pyruvate')
    const acetyl = structureFor('acetyl-coa')
    const citrate = structureFor('citrate')
    // Tioesteren (S) har tatt plassen til karboksylgruppen (C1) i pyruvat.
    expect(sameShape(pyruvate, acetyl, { C1: 'S1P', C2: 'C1Y', O2: 'O1Y', C3: 'C2Y' })).toBe(true)
    // I sitrat er tioester-karbonet blitt karboksylat (C5) og metylgruppen CH₂ (C4).
    expect(sameShape(acetyl, citrate, { C1Y: 'C5', C2Y: 'C4' })).toBe(true)
  })

  test('oksaloacetat → sitrat → isositrat → α-ketoglutarat: samme rader', () => {
    const oxaloacetate = structureFor('oxaloacetate')
    const citrate = structureFor('citrate')
    const isocitrate = structureFor('isocitrate')
    const ketoglutarate = structureFor('alpha-ketoglutarate')
    // Ketokarbonet i oksaloacetat blir C3 i sitrat; CH₂–COO⁻ under det står stille.
    expect(sameShape(oxaloacetate, citrate, { C2: 'C3', C3: 'C2', C4: 'C1' })).toBe(true)

    const first = difference(citrate, isocitrate)
    expect(first.onlyFirst).toEqual(['O3'])
    expect(first.onlySecond).toEqual(['H2', 'H3', 'O2'])
    expect([first.moved, first.changed]).toEqual([[], []])

    const second = difference(isocitrate, ketoglutarate)
    // Karboksylgruppen på C3 (C6) er borte, og OH på C2 er blitt =O (tegnet til høyre).
    expect(second.onlyFirst).toEqual(['C6', 'H2', 'H3', 'O6a', 'O6b'])
    expect(second.onlySecond).toEqual([])
    expect(second.moved).toEqual(['O2'])
  })

  test('α-ketoglutarat → succinyl-CoA → succinat → fumarat → malat → oksaloacetat', () => {
    const ketoglutarate = structureFor('alpha-ketoglutarate')
    const succinylCoa = structureFor('succinyl-coa')
    const succinate = structureFor('succinate')
    // Svovelet har tatt plassen til karboksylgruppen (C1) som gikk som CO₂.
    expect(
      sameShape(ketoglutarate, succinylCoa, {
        C5: 'C1Y',
        O5a: 'O1Ya',
        O5b: 'O1Yb',
        C4: 'C2Y',
        C3: 'C3Y',
        C2: 'C4Y',
        O2: 'O4Y',
        C1: 'S1P',
      }),
    ).toBe(true)
    expect(sameShape(succinylCoa, succinate, { C1Y: 'C1', C2Y: 'C2', C3Y: 'C3', C4Y: 'C4' })).toBe(
      true,
    )

    expect(difference(succinate, structureFor('malate')).moved).toEqual([])
    expect(difference(succinate, structureFor('oxaloacetate')).moved).toEqual([])
    expect(difference(structureFor('malate'), structureFor('oxaloacetate')).moved).toEqual(['O2'])
    // Fumarat: C2 og C3 står stille, karboksylgruppene svinger ut til hver sin side.
    const fumarate = structureFor('fumarate')
    expect(difference(succinate, fumarate).moved).toEqual(['C1', 'C4', 'O1a', 'O1b', 'O4a', 'O4b'])
    expect(Math.sign(at(fumarate, 'C1').x)).toBe(-Math.sign(at(fumarate, 'C4').x))
  })

  test('alanin og aspartat ligger som ketosyrene de lages av; alle tre har aminogruppen til venstre (L)', () => {
    const three = { C1: 'C1', C2: 'C2', C3: 'C3' }
    expect(sameShape(structureFor('pyruvate'), structureFor('alanine'), three)).toBe(true)
    expect(
      sameShape(structureFor('oxaloacetate'), structureFor('aspartate'), { ...three, C4: 'C4' }),
    ).toBe(true)
    // Glutamat er med vilje IKKE lagt som α-ketoglutarat: i syklusen står α-ketoglutarat med
    // C1 nederst, mens en L-aminosyre leses med C1 øverst og aminogruppen til venstre.
    // Tegningene står derfor opp ned i forhold til hverandre (og notatet sier det).
    const glutamate = structureFor('glutamate')
    const ketoglutarate = structureFor('alpha-ketoglutarate')
    const five = { ...three, C4: 'C4', C5: 'C5' }
    expect(sameShape(ketoglutarate, glutamate, five)).toBe(false)
    expect(at(ketoglutarate, 'C1').y).toBeGreaterThan(at(ketoglutarate, 'C5').y)
    expect(at(glutamate, 'C1').y).toBeLessThan(at(glutamate, 'C5').y)
    // Snudd 180° i planet (lov i en Fischer-projeksjon) faller karbonkjedene sammen.
    const turned = moved(
      glutamate,
      Object.fromEntries(glutamate.atoms.map((atom) => [atom.id, [-atom.x, -atom.y]])),
    )
    expect(sameShape(ketoglutarate, turned, five)).toBe(true)
    expect(at(turned, 'N2').x).toBeGreaterThan(at(turned, 'C2').x)
    for (const id of ['alanine', 'glutamate', 'aspartate'] as const) {
      const aminoAcid = structureFor(id)
      expect(at(aminoAcid, 'N2').charge).toBe(1)
      expect(at(aminoAcid, 'N2').x, id).toBeLessThan(at(aminoAcid, 'C2').x)
      expect(at(aminoAcid, 'C1').y).toBeLessThan(at(aminoAcid, 'C2').y)
    }
  })
})

/* ---------- glutation ---------- */

describe('glutation: GSH og GSSG', () => {
  const gsh = () => structureFor('glutathione')
  const gssg = () => structureFor('glutathione-disulfide')

  test('GSH er øvre halvdel av GSSG; det eneste nye er bindingen mellom svovelatomene', () => {
    const d = difference(gsh(), gssg())
    expect(d.onlyFirst).toEqual([])
    expect([d.moved, d.changed]).toEqual([[], []])
    // Av bindingene som rører GSH-halvdelen er bare disulfidbindingen ny.
    const own = new Set(gsh().atoms.map((atom) => atom.id))
    expect(d.bonds.filter((key) => key.split('–').some((atomId) => own.has(atomId)))).toEqual([
      'S3C–S3C2',
    ])
    // Den andre halvdelen har de samme atomene med «2» i navnet, speilet om disulfidbindingen.
    const second = gssg()
      .atoms.map((atom) => atom.id)
      .filter((atomId) => !gsh().atoms.some((atom) => atom.id === atomId))
    expect(second).toHaveLength(gsh().atoms.length)
    const axis = (at(gssg(), 'S3C').y + at(gssg(), 'S3C2').y) / 2
    const twin = (atomId: string) => atomId.replace(/^([A-Z]\d[A-Z])/, '$12')
    for (const atom of gsh().atoms) {
      const other = at(gssg(), twin(atom.id))
      expect(other.el, atom.id).toBe(atom.el)
      expect(other.charge, atom.id).toBe(atom.charge)
      expect(other.x, atom.id).toBe(atom.x)
      expect(other.y, atom.id).toBeCloseTo(2 * axis - atom.y, 6)
    }
    // Kilene er snudd i den speilede halvdelen, så begge halvdelene er L-aminosyrer.
    const wedge = (structure: Structure, a: string, b: string) =>
      structure.bonds.find((bond) => bond.a === a && bond.b === b)!.stereo
    expect(wedge(gssg(), 'C2E', 'N2E')).toBe(wedge(gsh(), 'C2E', 'N2E'))
    expect(wedge(gssg(), 'C2E2', 'N2E2')).not.toBe(wedge(gssg(), 'C2E', 'N2E'))
    expect(wedge(gssg(), 'C2C2', 'C3C2')).not.toBe(wedge(gssg(), 'C2C', 'C3C'))
  })

  test('2 GSH → GSSG + 2 H: svovelet mister H-en, ingenting annet endres', () => {
    const h = (structure: Structure, atomId: string) =>
      implicitHydrogens(indexStructure(structure), atomId)
    expect(h(gsh(), 'S3C')).toBe(1)
    expect([h(gssg(), 'S3C'), h(gssg(), 'S3C2')]).toEqual([0, 0])
    expect(at(gsh(), 'S3C').tags).toContain('thiol')
    expect(at(gssg(), 'S3C').tags).toContain('disulfide')
    const counts = elementCounts(gsh())
    const doubled = Object.fromEntries(Object.entries(counts).map(([el, n]) => [el, 2 * n]))
    doubled.H -= 2
    expect(hillFormula(doubled)).toBe(molecularFormula(gssg()))
    expect(netCharge(gssg())).toBe(2 * netCharge(gsh()))
  })

  test('tripeptidet: γ-glutamyl–cysteinyl–glysin, med L-aminosyrer', () => {
    const structure = gsh()
    const index = indexStructure(structure)
    const bonded = (a: string, b: string) => index.neighbours.get(a)!.some((n) => n.atom.id === b)
    // Peptidbindingen fra glutamat går fra sidekjedens karboksylgruppe (C5, γ-karboksyl),
    // og α-karboksylgruppen (C1) og aminogruppen på C2 er frie.
    expect(bonded('C5E', 'N2C')).toBe(true)
    expect(bonded('C1E', 'N2C')).toBe(false)
    expect(at(structure, 'C1E').tags).toContain('carboxylate')
    expect(at(structure, 'N2E').charge).toBe(1)
    expect(
      ['C1E', 'C2E', 'C3E', 'C4E', 'C5E'].every(
        (id, i, all) => !all[i + 1] || bonded(id, all[i + 1]),
      ),
    ).toBe(true)
    // Cystein i midten, glysin med fri karboksylatgruppe til slutt.
    expect(bonded('C1C', 'N2G')).toBe(true)
    expect(at(structure, 'C1G').tags).toContain('carboxylate')
    expect(bonded('C3C', 'S3C')).toBe(true)
    // Rekkefølgen i tegningen er som i forelesningens figur: Glu – Cys – Gly fra venstre.
    const centre = (tag: string) => {
      const atoms = structure.atoms.filter((atom) => atom.tags.includes(tag))
      return atoms.reduce((sum, atom) => sum + atom.x, 0) / atoms.length
    }
    expect(centre('glutamate')).toBeLessThan(centre('cysteine'))
    expect(centre('cysteine')).toBeLessThan(centre('glycine'))
    // L-glutamat er (S); L-cystein er (R), fordi svovelet går foran karbonylkarbonet.
    const mol = rdkit.get_mol(toMolfile(structure))!
    try {
      const tags = JSON.parse(mol.get_stereo_tags()) as { CIP_atoms: [number, string][] }
      expect(
        Object.fromEntries(tags.CIP_atoms.map(([i, label]) => [structure.atoms[i].id, label])),
      ).toEqual({ C2E: '(S)', C2C: '(R)' })
    } finally {
      mol.delete()
    }
    expect(String(referenceFor('glutathione').pubchem.iupacName)).toMatch(/^\(2S\).*\(2R\)/)
  })

  test('forkortet: «G» er alt unntatt svovelet, og tegningen leses G–SH og G–S–S–G', () => {
    for (const [id, abbreviationIds] of [
      ['glutathione', ['g']],
      ['glutathione-disulfide', ['g', 'g2']],
    ] as const) {
      const structure = structureFor(id)
      const index = indexStructure(structure)
      for (const abbreviationId of abbreviationIds) {
        const abbreviation = structure.abbreviations.find((a) => a.id === abbreviationId)!
        expect(abbreviation.label).toBe('G')
        const counts: Record<string, number> = {}
        for (const atomId of abbreviation.atoms) {
          const atom = index.atoms.get(atomId)!
          counts[atom.el] = (counts[atom.el] ?? 0) + 1
          const hydrogens = implicitHydrogens(index, atomId)
          if (hydrogens > 0) counts.H = (counts.H ?? 0) + hydrogens
        }
        // Glutation (C10H16N3O6S⁻ ved pH 7) uten SH-gruppen.
        expect(hillFormula(counts), `${id} ${abbreviationId}`).toBe('C10H15N3O6')
      }
      const geometry = layoutStructure(structure, { abbreviation: 2 })
      const visible = geometry.texts.filter((text) => text.kind !== 'group').map((t) => t.text)
      expect(visible.sort().join('')).toBe(id === 'glutathione' ? 'HS' : 'SS')
      // Boksene står til venstre for hvert sitt svovel, i samme høyde.
      for (const group of geometry.boxes) {
        const sulfur = at(structure, group.attach)
        expect(group.x + group.width).toBeLessThan(sulfur.x)
        expect(group.y).toBeLessThan(sulfur.y)
        expect(group.y + group.height).toBeGreaterThan(sulfur.y)
      }
    }
    // Uthevet tiol og disulfid synes også forkortet.
    const lit = layoutStructure(gssg(), { abbreviation: 2, highlightTags: ['disulfide'] })
    expect(lit.lines.filter((line) => line.highlight)).toHaveLength(1)
    expect(lit.texts.filter((text) => text.highlight).map((text) => text.text)).toEqual(['S', 'S'])
  })

  test('notatene skiller forelesningens figur fra tillegg', () => {
    for (const id of GLUTATHIONE) {
      const note = structureFor(id).note ?? ''
      expect(note, id).toContain('moduluke 14')
      expect(note, id).not.toMatch(/(?<!modul)uke \d/i)
      expect(note, id).toContain('Ikke fra forelesning')
    }
    expect(gsh().note ?? '').toContain('γ-glutamyl')
    expect(gssg().note ?? '').toContain('ikke tegnet')
  })
})

/* ---------- pentosefosfatveien ---------- */

describe('pentosefosfatveien: stereokjemi, former og karbonflytting', () => {
  type PppId = (typeof PPP)[number]
  const CHAINS = PPP.filter((id) => structureFor(id).projection === 'fischer')

  /**
   * R/S for hvert stereosenter, etter sukkerets egen nummerering. `locants` oversetter
   * nummeret i PubChems systematiske navn til sukkerkarbonet: fosfatesterne er navngitt som
   * substituerte alkylgrupper og telles fra fosfat-enden, ringene som oksan/oksolan fra
   * ringoksygenet. Slik kan tabellen leses mot navnet i fasiten, tegn for tegn.
   */
  const CIP: Record<PppId, { locants: Record<string, string>; cip: Record<string, 'R' | 'S'> }> = {
    '6-phosphogluconolactone': {
      locants: { '2': 'C5', '3': 'C4', '4': 'C3', '5': 'C2' },
      cip: { C2: 'R', C3: 'S', C4: 'S', C5: 'R' },
    },
    '6-phosphogluconate': {
      locants: { '2': 'C2', '3': 'C3', '4': 'C4', '5': 'C5' },
      cip: { C2: 'R', C3: 'S', C4: 'R', C5: 'R' },
    },
    'ribulose-5-phosphate': { locants: { '2': 'C4', '3': 'C3' }, cip: { C3: 'R', C4: 'R' } },
    'xylulose-5-phosphate': { locants: { '2': 'C4', '3': 'C3' }, cip: { C3: 'S', C4: 'R' } },
    'ribose-5-phosphate': {
      locants: { '2': 'C4', '3': 'C3', '4': 'C2' },
      cip: { C2: 'R', C3: 'R', C4: 'R' },
    },
    'ribose-5-phosphate-furanose': {
      locants: { '2': 'C4', '3': 'C3', '4': 'C2', '5': 'C1' },
      cip: { C1: 'S', C2: 'R', C3: 'S', C4: 'R' },
    },
    'sedoheptulose-7-phosphate': {
      locants: { '2': 'C6', '3': 'C5', '4': 'C4', '5': 'C3' },
      cip: { C3: 'S', C4: 'R', C5: 'R', C6: 'R' },
    },
    'erythrose-4-phosphate': { locants: { '2': 'C3', '3': 'C2' }, cip: { C2: 'R', C3: 'R' } },
  }

  /** R/S lest av tegningen (RDKit), atom-id → «R» eller «S». */
  function cipLabels(structure: Structure): Record<string, string> {
    // Uten removeHs ville H-ene i Fischer-kryssene blitt fjernet og atomene nummerert om.
    const mol = rdkit.get_mol(toMolfile(structure), JSON.stringify({ removeHs: false }))
    if (!mol) throw new Error(`RDKit kunne ikke lese ${structure.id}`)
    try {
      const tags = JSON.parse(mol.get_stereo_tags()) as { CIP_atoms: [number, string][] }
      return Object.fromEntries(
        tags.CIP_atoms.map(([i, label]) => [structure.atoms[i].id, label.replace(/[()]/g, '')]),
      )
    } finally {
      mol.delete()
    }
  }

  const neutralKey = (structure: Structure) => inchiOf(toMolfile(structure, { neutralise: true }))

  test.each(PPP)('%s: hvert stereosenter har konfigurasjonen i PubChems navn', (id) => {
    const { locants, cip } = CIP[id]
    expect(cipLabels(structureFor(id))).toEqual(cip)
    expect(Object.keys(cip)).toHaveLength(referenceFor(id).stereocentres)
    // «(2R,3S,4R,5R)» bygget fra tabellen står i det systematiske navnet.
    const descriptor = `(${Object.keys(locants)
      .sort()
      .map((locant) => `${locant}${cip[locants[locant]]}`)
      .join(',')})`
    expect(String(referenceFor(id).pubchem.iupacName)).toContain(descriptor)
  })

  test('ribulose-5-fosfat er (3R,4R) og xylulose-5-fosfat (3S,4R): bare C3 skiller dem', () => {
    const ribulose = structureFor('ribulose-5-phosphate')
    const xylulose = structureFor('xylulose-5-phosphate')
    expect(cipLabels(ribulose)).toEqual({ C3: 'R', C4: 'R' })
    expect(cipLabels(xylulose)).toEqual({ C3: 'S', C4: 'R' })
    // I tegningen har bare H og OH på C3 byttet plass.
    expect(difference(ribulose, xylulose)).toEqual({
      onlyFirst: [],
      onlySecond: [],
      moved: ['H3', 'O3'],
      changed: [],
      bonds: [],
    })
    expect(at(ribulose, 'O3').x).toBeGreaterThan(0)
    expect(at(xylulose, 'O3').x).toBeLessThan(0)
    expect([at(xylulose, 'O3').x, at(xylulose, 'H3').x]).toEqual([
      at(ribulose, 'H3').x,
      at(ribulose, 'O3').x,
    ])
    // Byttes de om, er den ene tegningen nøyaktig det andre stoffet.
    expect(neutralKey(swapped(ribulose, 'O3', 'H3')).key).toBe(
      referenceFor('xylulose-5-phosphate').pubchem.inchiKey,
    )
    expect(neutralKey(swapped(xylulose, 'O3', 'H3')).key).toBe(
      referenceFor('ribulose-5-phosphate').pubchem.inchiKey,
    )
    // Samme atomer og bindinger (epimerer): første del av nøkkelen er lik.
    expect(referenceFor('ribulose-5-phosphate').pubchem.inchiKey.slice(0, 14)).toBe(
      referenceFor('xylulose-5-phosphate').pubchem.inchiKey.slice(0, 14),
    )
  })

  test.each(CHAINS)('%s: D-form, og OH på feil side på ett karbon gir et annet stoff', (id) => {
    const structure = structureFor(id)
    const record = referenceFor(id).pubchem
    const centres = Object.keys(CIP[id].cip)
    // D-sukker: OH på det nest siste karbonet (det siste stereosenteret) står til høyre.
    const carbons = structure.atoms.filter((atom) => atom.el === 'C')
    const penultimate = `C${carbons.length - 1}`
    expect(centres.at(-1)).toBe(penultimate)
    expect(at(structure, `O${carbons.length - 1}`).x).toBeGreaterThan(at(structure, penultimate).x)
    expect(CIP[id].cip[penultimate]).toBe('R')
    expect(structure.drawnAs).toContain('D-')
    expect(structure.drawnAs).toContain('Fischer')
    // Kjeden står loddrett med C1 øverst og lik avstand mellom karbonene.
    expect(new Set(carbons.map((atom) => atom.x))).toEqual(new Set([0]))
    carbons.forEach((atom, i) => {
      expect(atom.id).toBe(`C${i + 1}`)
      expect(atom.y).toBeCloseTo(1.1 * i, 6)
    })
    const mirror = neutralKey(mirrored(structure)).key
    const keys = new Set<string>()
    for (const centre of centres) {
      const n = centre.slice(1)
      const wrong = neutralKey(swapped(structure, `O${n}`, `H${n}`))
      expect(wrong.key.slice(0, 14), centre).toBe(record.inchiKey.slice(0, 14))
      expect(wrong.key, centre).not.toBe(record.inchiKey)
      expect(count(layer(wrong.inchi, 't')), centre).toBe(centres.length)
      keys.add(wrong.key)
    }
    // Hvert karbon gir sin egen diastereomer, og ingen av dem er speilbildet av stoffet selv.
    expect(keys.size).toBe(centres.length)
    expect(keys.has(mirror)).toBe(false)
  })

  test('6-fosfoglukonolakton er ringen i glukose-6-fosfat med C1 som karbonyl', () => {
    const g6p = structureFor('glucose-6-phosphate')
    const lactone = structureFor('6-phosphogluconolactone')
    // Samme atomer på samme plass; bare O1 er flyttet ut i ringplanet og bundet dobbelt.
    expect(difference(g6p, lactone)).toEqual({
      onlyFirst: [],
      onlySecond: [],
      moved: ['O1'],
      changed: [],
      bonds: ['C1–O1'],
    })
    expect(at(lactone, 'O1').y).toBe(at(lactone, 'C1').y)
    expect(at(lactone, 'O1').x).toBeGreaterThan(at(lactone, 'C1').x)
    // To H mindre enn glukose-6-fosfat (oksidasjonen), og C1 har ingen H igjen.
    const h = (structure: Structure) => elementCounts(structure).H ?? 0
    expect(h(g6p) - h(lactone)).toBe(2)
    const index = indexStructure(lactone)
    expect(implicitHydrogens(index, 'C1')).toBe(0)
    expect(implicitHydrogens(indexStructure(g6p), 'C1')).toBe(1)
    // Lakton = syklisk ester: C1 har C=O og ringoksygenet, i en seksring (δ-lakton).
    expect(smallestRingThrough(index, 'C1', 'O5')).toHaveLength(6)
    expect(
      index.neighbours
        .get('C1')!
        .map((n) => `${n.atom.id}:${n.bond.order}`)
        .sort(),
    ).toEqual(['C2:1', 'O1:2', 'O5:1'])
    // De andre substituentene står rett opp eller ned, som i glukose-6-fosfat.
    for (const [carbon, oxygen] of [
      ['C2', 'O2'],
      ['C3', 'O3'],
      ['C4', 'O4'],
      ['C5', 'C6'],
    ]) {
      expect(at(lactone, oxygen).x).toBe(at(lactone, carbon).x)
    }
    // Stereosentrene C2–C5 er glukosens: OH ned, opp, ned og CH₂-gruppen opp.
    const side = (carbon: string, other: string) =>
      Math.sign(at(lactone, other).y - at(lactone, carbon).y)
    expect([side('C2', 'O2'), side('C3', 'O3'), side('C4', 'O4'), side('C5', 'C6')]).toEqual([
      1, -1, 1, -1,
    ])
    // Med OH på C2 opp er det mannonolaktonet, et annet stoff.
    const c2 = at(lactone, 'C2')
    const wrong = neutralKey(moved(lactone, { O2: [c2.x, c2.y - 0.95] }))
    const record = referenceFor('6-phosphogluconolactone').pubchem
    expect(wrong.key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(wrong.key).not.toBe(record.inchiKey)
  })

  test('6-fosfoglukonat har glukosens OH-grupper: høyre, venstre, høyre, høyre', () => {
    const gluconate = structureFor('6-phosphogluconate')
    const sides = ['2', '3', '4', '5'].map((n) =>
      Math.sign(at(gluconate, `O${n}`).x - at(gluconate, `C${n}`).x),
    )
    expect(sides).toEqual([1, -1, 1, 1])
    // Karboksylatgruppen står øverst, fosfatgruppen nederst.
    expect(at(gluconate, 'C1').y).toBeLessThan(at(gluconate, 'C2').y)
    expect(at(gluconate, 'C1').tags).toContain('carboxylate')
    expect(at(gluconate, 'P6').y).toBe(at(gluconate, 'C6').y)
    // Uten C1 (CO₂) er OH-gruppene på C4 og C5 de to i ribulose-5-fosfat (C3 og C4).
    const ribulose = structureFor('ribulose-5-phosphate')
    expect(
      sameShape(gluconate, ribulose, {
        C2: 'C1',
        C3: 'C2',
        C4: 'C3',
        O4: 'O3',
        H4: 'H3',
        C5: 'C4',
        O5: 'O4',
        H5: 'H4',
        C6: 'C5',
        O6: 'O5',
        P6: 'P5',
      }),
    ).toBe(true)
    // Karbonet som oksideres (C3) er det som blir ketogruppen (C2) i ribulose-5-fosfat.
    expect(at(gluconate, 'C3').tags).toContain('oxidised')
    expect(at(ribulose, 'C2').tags).toContain('carbonyl')
  })

  test('ribose-5-fosfat: åpen kjede og ring er samme stoff i to former', () => {
    const chain = structureFor('ribose-5-phosphate')
    const ring = structureFor('ribose-5-phosphate-furanose')
    expect(molecularFormula(ring)).toBe(molecularFormula(chain))
    expect(netCharge(ring)).toBe(netCharge(chain))
    expect(chain.projection).toBe('fischer')
    expect(ring.projection).toBe('haworth')
    // Alle tre OH i kjeden til høyre (D-ribose); i ringen står OH på C2 og C3 ned.
    for (const n of ['2', '3', '4']) {
      expect(at(chain, `O${n}`).x, n).toBeGreaterThan(at(chain, `C${n}`).x)
    }
    expect(at(ring, 'O2').y).toBeGreaterThan(at(ring, 'C2').y)
    expect(at(ring, 'O3').y).toBeGreaterThan(at(ring, 'C3').y)
    // Femring med ringoksygenet mellom C1 og C4, og C5 over ringen (D).
    const index = indexStructure(ring)
    expect(smallestRingThrough(index, 'C1', 'O4')).toHaveLength(5)
    expect(at(ring, 'C5').y).toBeLessThan(at(ring, 'C4').y)
    // α som i forelesningen: OH på C1 ned. Undertittelen og notatet sier det samme.
    expect(at(ring, 'O1').y).toBeGreaterThan(at(ring, 'C1').y)
    expect(ring.drawnAs).toContain('α-D-ribofuranose')
    expect(ring.drawnAs).toContain('Haworth')
    expect(ring.note ?? '').toMatch(/α- og β-anomer/)
    expect(ring.note ?? '').toContain('nukleotidene')
    expect(chain.note ?? '').toContain('β-D-ribofuranose')
    // Snus OH på C1 opp, er det β-anomeren: formen ribosen har i nukleotidene.
    const beta = z
      .object({ form: z.string(), inchiKey: z.string(), inchi: z.string(), smiles: z.string() })
      .parse(
        (referenceFor('ribose-5-phosphate-furanose').alternates as { form: string }[]).find(
          (alternate) => alternate.form === 'beta-anomer',
        ),
      )
    expect(inchiOf(beta.smiles)).toEqual({ inchi: beta.inchi, key: beta.inchiKey })
    const c1 = at(ring, 'C1')
    const flipped = moved(ring, { O1: [c1.x, 2 * c1.y - at(ring, 'O1').y] })
    expect(neutralKey(flipped).key).toBe(beta.inchiKey)
    expect(neutralKey(ring).key).not.toBe(beta.inchiKey)
    // Ringen ligger som ribosen i ATP, så de to kan sammenlignes direkte.
    expect(
      sameShape(ring, structureFor('atp'), {
        C1: 'C1R',
        C2: 'C2R',
        C3: 'C3R',
        C4: 'C4R',
        O4: 'O4R',
        O2: 'O2R',
        O3: 'O3R',
      }),
    ).toBe(true)
  })

  test('enhetene som flyttes: to karboner (transketolase) og tre karboner (transaldolase)', () => {
    const unit = (id: PppId, tag: string) => {
      const structure = structureFor(id)
      const index = indexStructure(structure)
      const counts: Record<string, number> = {}
      for (const atom of structure.atoms.filter((a) => a.tags.includes(tag))) {
        counts[atom.el] = (counts[atom.el] ?? 0) + 1
        const h = implicitHydrogens(index, atom.id)
        if (h > 0) counts.H = (counts.H ?? 0) + h
      }
      return hillFormula(counts)
    }
    // CH₂OH–C(=O)– og CH₂OH–C(=O)–CH(OH)–.
    expect(unit('xylulose-5-phosphate', 'two-carbon-unit')).toBe('C2H3O2')
    expect(unit('sedoheptulose-7-phosphate', 'two-carbon-unit')).toBe('C2H3O2')
    expect(unit('sedoheptulose-7-phosphate', 'three-carbon-unit')).toBe('C3H5O3')
    // Bindingen som brytes er den fra enheten til resten av kjeden, og den er ikke merket.
    const bondTags = (id: PppId, a: string, b: string) =>
      structureFor(id).bonds.find((bond) => bondKey(bond.a, bond.b) === bondKey(a, b))!.tags
    expect(bondTags('xylulose-5-phosphate', 'C2', 'C3')).toEqual([])
    expect(bondTags('sedoheptulose-7-phosphate', 'C3', 'C4')).toEqual([])
    // Giveren er en ketose med OH på C3 til venstre, både for to- og trekarbonenheten.
    for (const id of ['xylulose-5-phosphate', 'sedoheptulose-7-phosphate'] as const) {
      const structure = structureFor(id)
      expect(at(structure, 'C2').tags, id).toContain('carbonyl')
      expect(at(structure, 'O3').x, id).toBeLessThan(at(structure, 'C3').x)
    }
    // Mottakeren er en aldose: aldehydgruppen (C1) er merket `carbonyl`.
    for (const id of ['ribose-5-phosphate', 'erythrose-4-phosphate'] as const) {
      expect(at(structureFor(id), 'C1').tags, id).toContain('carbonyl')
      expect(at(structureFor(id), 'H1').el, id).toBe('H')
    }
    // Taggene finnes bare der de skal.
    const expected: Record<string, string[]> = {
      lactone: ['6-phosphogluconolactone'],
      epimerised: ['ribulose-5-phosphate', 'xylulose-5-phosphate'],
      'two-carbon-unit': ['sedoheptulose-7-phosphate', 'xylulose-5-phosphate'],
      'three-carbon-unit': ['sedoheptulose-7-phosphate'],
    }
    for (const [tag, ids] of Object.entries(expected)) {
      const found = [...new Set(Object.values(loadStructures().structures))]
        .filter((structure) => structure.atoms.some((atom) => atom.tags.includes(tag)))
        .map((structure) => structure.id)
        .sort()
      expect(found, tag).toEqual(ids)
    }
  })

  test('atomregnskapet går opp i hvert trinn (forelesningens C5 + C5 ⇌ C3 + C7 osv.)', () => {
    /** Summen av atomer (med H) og ladning for stoffene på én side av reaksjonen. */
    const side = (ids: string[], extra: Record<string, number> = {}, charge = 0) => {
      const counts: Record<string, number> = { ...extra }
      let total = charge
      for (const id of ids) {
        const structure = structureFor(id)
        for (const [el, n] of Object.entries(elementCounts(structure))) {
          counts[el] = (counts[el] ?? 0) + n
        }
        total += netCharge(structure)
      }
      return { formula: hillFormula(counts), charge: total }
    }
    const carbons = (id: string) => elementCounts(structureFor(id)).C
    const HYDRIDE = { H: 1 } // H⁻ som går til NADP⁺: ett H og ladning −1
    // Oksidativ fase.
    expect(side(['glucose-6-phosphate'])).toEqual(
      // … → lakton + H⁻ (til NADP⁺) + H⁺
      side(['6-phosphogluconolactone'], { H: 2 }, 0),
    )
    expect(side(['6-phosphogluconolactone', 'water'])).toEqual(
      side(['6-phosphogluconate'], { H: 1 }, 1),
    )
    expect(side(['6-phosphogluconate'])).toEqual(
      side(['ribulose-5-phosphate', 'carbon-dioxide'], HYDRIDE, -1),
    )
    // Isomerase og epimerase: samme summeformel.
    for (const id of ['ribose-5-phosphate', 'xylulose-5-phosphate'] as const) {
      expect(side([id])).toEqual(side(['ribulose-5-phosphate']))
    }
    // Ikke-oksidativ fase: C5 + C5 ⇌ C3 + C7, C3 + C7 ⇌ C4 + C6, C4 + C5 ⇌ C6 + C3.
    const steps: [string[], string[], number[], number[]][] = [
      [
        ['xylulose-5-phosphate', 'ribose-5-phosphate'],
        ['glyceraldehyde-3-phosphate', 'sedoheptulose-7-phosphate'],
        [5, 5],
        [3, 7],
      ],
      [
        ['glyceraldehyde-3-phosphate', 'sedoheptulose-7-phosphate'],
        ['erythrose-4-phosphate', 'fructose-6-phosphate'],
        [3, 7],
        [4, 6],
      ],
      [
        ['erythrose-4-phosphate', 'xylulose-5-phosphate'],
        ['fructose-6-phosphate', 'glyceraldehyde-3-phosphate'],
        [4, 5],
        [6, 3],
      ],
    ]
    for (const [left, right, leftCarbons, rightCarbons] of steps) {
      expect(left.map(carbons)).toEqual(leftCarbons)
      expect(right.map(carbons)).toEqual(rightCarbons)
      expect(side(left), left.join(' + ')).toEqual(side(right))
    }
  })

  test('notatene sier hvilken form som er tegnet, og viser til moduluke 14', () => {
    for (const id of PPP) {
      const note = structureFor(id).note ?? ''
      expect(note, id).toContain('moduluke 14')
      // «Uke N» alene er kalenderuke i dagligtale; her skal det stå moduluke.
      expect(note, id).not.toMatch(/(?<!modul)uke \d/i)
      expect(note, id).toContain('Forelesningen')
    }
    for (const id of CHAINS) expect(structureFor(id).note ?? '', id).toContain('åpen kjede')
    expect(structureFor('6-phosphogluconolactone').note ?? '').toContain('glukose-6-fosfat')
    // Det som ikke står i forelesningen, er merket.
    for (const id of [
      '6-phosphogluconolactone',
      '6-phosphogluconate',
      'ribulose-5-phosphate',
      'ribose-5-phosphate',
      'ribose-5-phosphate-furanose',
      'xylulose-5-phosphate',
      'sedoheptulose-7-phosphate',
    ] as const) {
      expect(structureFor(id).note ?? '', id).toContain('Ikke fra forelesning')
    }
    // CO₂-uthevingen gjelder bare ett trinn; det står der studenten ser det.
    expect(structureFor('6-phosphogluconate').note ?? '').toMatch(/gjelder bare det trinnet/)
  })
})

/* ---------- par lagt oppå hverandre på kartet ---------- */

/**
 * Atomene som svarer til hverandre i hvert par: legges disse i samme punkt (`alignAtom`),
 * dekker de felles atomene hverandre. `shared` er atomene som da skal ligge likt
 * (første → andre). Dette er tabellen kartet trenger for å vise et par som «før og etter».
 */
const ALIGN: {
  first: string
  second: string
  atoms: [string, string]
  shared: Record<string, string>
}[] = [
  {
    first: 'atp',
    second: 'adp',
    atoms: ['C1R', 'C1R'],
    shared: { PA: 'PA', PB: 'PB', N9A: 'N9A', OAB: 'OAB' },
  },
  {
    first: 'adp',
    second: 'amp',
    atoms: ['C1R', 'C1R'],
    shared: { PA: 'PA', O5R: 'O5R', N6A: 'N6A' },
  },
  {
    first: 'gtp',
    second: 'gdp',
    atoms: ['C1R', 'C1R'],
    shared: { PA: 'PA', PB: 'PB', O6G: 'O6G' },
  },
  {
    first: 'nad',
    second: 'nadh',
    atoms: ['N1N', 'N1N'],
    shared: { C4N: 'C4N', N7N: 'N7N', PN: 'PN', N9A: 'N9A' },
  },
  {
    first: 'nadp',
    second: 'nadph',
    atoms: ['N1N', 'N1N'],
    shared: { C4N: 'C4N', P2: 'P2', N9A: 'N9A' },
  },
  {
    first: 'fad',
    second: 'fadh2',
    atoms: ['N10F', 'N10F'],
    shared: { N1F: 'N1F', N5F: 'N5F', N9A: 'N9A' },
  },
  {
    first: 'lipoamide',
    second: 'dihydrolipoamide',
    atoms: ['C6', 'C6'],
    shared: { S6: 'S6', S8: 'S8', N1: 'N1' },
  },
  {
    first: 'coenzyme-a',
    second: 'acetyl-coa',
    atoms: ['S1P', 'S1P'],
    shared: { C2P: 'C2P', PA: 'PA', N9A: 'N9A' },
  },
  {
    first: 'coenzyme-a',
    second: 'succinyl-coa',
    atoms: ['S1P', 'S1P'],
    shared: { C2P: 'C2P', PA: 'PA', N9A: 'N9A' },
  },
  // Veien fra pyruvat inn i syklusen og rundt.
  {
    first: 'pyruvate',
    second: 'acetyl-coa',
    atoms: ['C2', 'C1Y'],
    shared: { O2: 'O1Y', C3: 'C2Y', C1: 'S1P' },
  },
  { first: 'acetyl-coa', second: 'citrate', atoms: ['C1Y', 'C5'], shared: { C2Y: 'C4' } },
  { first: 'oxaloacetate', second: 'citrate', atoms: ['C2', 'C3'], shared: { C3: 'C2', C4: 'C1' } },
  {
    first: 'citrate',
    second: 'isocitrate',
    atoms: ['C3', 'C3'],
    shared: { C1: 'C1', C2: 'C2', C4: 'C4', C5: 'C5', C6: 'C6' },
  },
  {
    first: 'isocitrate',
    second: 'alpha-ketoglutarate',
    atoms: ['C3', 'C3'],
    shared: { C1: 'C1', C2: 'C2', C4: 'C4', C5: 'C5' },
  },
  {
    first: 'alpha-ketoglutarate',
    second: 'succinyl-coa',
    atoms: ['C2', 'C4Y'],
    shared: { C3: 'C3Y', C4: 'C2Y', C5: 'C1Y', O2: 'O4Y', C1: 'S1P' },
  },
  {
    first: 'succinyl-coa',
    second: 'succinate',
    atoms: ['C4Y', 'C4'],
    shared: { C3Y: 'C3', C2Y: 'C2', C1Y: 'C1' },
  },
  { first: 'succinate', second: 'fumarate', atoms: ['C2', 'C2'], shared: { C3: 'C3' } },
  { first: 'fumarate', second: 'malate', atoms: ['C2', 'C2'], shared: { C3: 'C3' } },
  {
    first: 'malate',
    second: 'oxaloacetate',
    atoms: ['C2', 'C2'],
    shared: { C1: 'C1', C3: 'C3', C4: 'C4' },
  },
  { first: 'pyruvate', second: 'alanine', atoms: ['C2', 'C2'], shared: { C1: 'C1', C3: 'C3' } },
  // Pyruvatkarboksylase: de tre karbonene i pyruvat er C1 til C3 i oksaloacetat.
  {
    first: 'pyruvate',
    second: 'oxaloacetate',
    atoms: ['C2', 'C2'],
    shared: { C1: 'C1', C3: 'C3' },
  },
  {
    first: 'oxaloacetate',
    second: 'aspartate',
    atoms: ['C2', 'C2'],
    shared: { C1: 'C1', C3: 'C3', C4: 'C4' },
  },
  // Pentosefosfatveien. Glukose-6-fosfat og laktonet er samme ring; kjedene står rad for rad.
  {
    first: 'glucose-6-phosphate',
    second: '6-phosphogluconolactone',
    atoms: ['C1', 'C1'],
    shared: { C2: 'C2', C3: 'C3', C4: 'C4', C5: 'C5', O5: 'O5', C6: 'C6', P6: 'P6', O2: 'O2' },
  },
  {
    // C1 er borte som CO₂: C2–C6 i 6-fosfoglukonat er C1–C5 i ribulose-5-fosfat.
    first: '6-phosphogluconate',
    second: 'ribulose-5-phosphate',
    atoms: ['C3', 'C2'],
    shared: { C2: 'C1', C4: 'C3', O4: 'O3', C5: 'C4', O5: 'O4', C6: 'C5', P6: 'P5' },
  },
  {
    first: 'ribulose-5-phosphate',
    second: 'ribose-5-phosphate',
    atoms: ['C2', 'C2'],
    shared: { C1: 'C1', C3: 'C3', O3: 'O3', C4: 'C4', O4: 'O4', C5: 'C5', P5: 'P5' },
  },
  {
    first: 'ribulose-5-phosphate',
    second: 'xylulose-5-phosphate',
    atoms: ['C3', 'C3'],
    shared: { C1: 'C1', O1: 'O1', C2: 'C2', O2: 'O2', C4: 'C4', O4: 'O4', C5: 'C5', P5: 'P5' },
  },
  {
    // Transketolase: tokarbonenheten (C1–C2) fra xylulose-5-fosfat står øverst i sedoheptulose-7-fosfat.
    first: 'xylulose-5-phosphate',
    second: 'sedoheptulose-7-phosphate',
    atoms: ['C2', 'C2'],
    shared: { C1: 'C1', O1: 'O1', O2: 'O2', C3: 'C3', O3: 'O3', H3: 'H3' },
  },
  {
    // … og de fem karbonene fra ribose-5-fosfat er C3–C7.
    first: 'ribose-5-phosphate',
    second: 'sedoheptulose-7-phosphate',
    atoms: ['C1', 'C3'],
    shared: { C2: 'C4', O2: 'O4', C3: 'C5', O3: 'O5', C4: 'C6', O4: 'O6', C5: 'C7', P5: 'P7' },
  },
  {
    // Transaldolase tar C1–C3; C4–C7 står igjen som erytrose-4-fosfat.
    first: 'sedoheptulose-7-phosphate',
    second: 'erythrose-4-phosphate',
    atoms: ['C4', 'C1'],
    shared: { C5: 'C2', O5: 'O2', C6: 'C3', O6: 'O3', C7: 'C4', O7: 'O4', P7: 'P4' },
  },
  {
    // GSH ligger som den øverste halvdelen av GSSG.
    first: 'glutathione',
    second: 'glutathione-disulfide',
    atoms: ['S3C', 'S3C'],
    shared: { C3C: 'C3C', N2E: 'N2E', C1G: 'C1G', O1C: 'O1C' },
  },
]

describe('plassering av par på kartet (alignAtom)', () => {
  const SCALE = 24
  const PLACE = { x: 300, y: 200 }

  test('structureAtomPoint gir atomets sted i tegningen, også når det er skjult i en boks', () => {
    const atp = structureFor('atp')
    const n9 = at(atp, 'N9A')
    expect(structureAtomPoint(atp, 'N9A')).toEqual({ x: n9.x, y: n9.y })
    const scaled = structureAtomPoint(atp, 'N9A', SCALE)!
    expect(scaled.x).toBeCloseTo(n9.x * SCALE, 6)
    expect(scaled.y).toBeCloseTo(n9.y * SCALE, 6)
    expect(structureAtomPoint(atp, 'finnes-ikke')).toBeNull()
    // Bokstaven til et synlig atom står på punktet, på alle forkortingsnivåer.
    for (const level of LEVELS) {
      const geometry = layoutStructure(atp, { scale: SCALE, abbreviation: level })
      const point = structureAtomPoint(atp, 'PA', SCALE)!
      const label = geometry.texts.find((text) => text.atom === 'PA' && text.kind === 'element')!
      expect(point.x).toBeGreaterThan(label.box.x)
      expect(point.x).toBeLessThan(label.box.x + label.box.width)
      expect(point.y).toBeGreaterThan(label.box.y)
      expect(point.y).toBeLessThan(label.box.y + label.box.height)
    }
  })

  test('structureOffset: center, origin og alignAtom', () => {
    const atp = structureFor('atp')
    const box = structureBox(atp, { scale: SCALE })
    expect(structureOffset(atp, box, { ...PLACE, anchor: 'origin' })).toEqual(PLACE)
    const centred = structureOffset(atp, box, PLACE)
    expect(centred.x + box.x + box.width / 2).toBeCloseTo(PLACE.x, 6)
    expect(centred.y + box.y + box.height / 2).toBeCloseTo(PLACE.y, 6)
    const aligned = structureOffset(atp, box, { ...PLACE, alignAtom: 'PA', scale: SCALE })
    const point = structureAtomPoint(atp, 'PA', SCALE)!
    expect({ x: aligned.x + point.x, y: aligned.y + point.y }).toEqual(PLACE)
    // alignAtom går foran anchor; et ukjent atom faller tilbake på anchor.
    expect(
      structureOffset(atp, box, { ...PLACE, anchor: 'origin', alignAtom: 'PA', scale: SCALE }),
    ).toEqual(aligned)
    expect(structureOffset(atp, box, { ...PLACE, anchor: 'origin', alignAtom: 'nei' })).toEqual(
      PLACE,
    )
  })

  test.each(ALIGN)(
    '$first → $second: med alignAtom ligger de felles atomene i samme punkt',
    ({ first, second, atoms, shared }) => {
      const a = structureFor(first)
      const b = structureFor(second)
      for (const level of LEVELS) {
        for (const compactCarboxylate of [false, true]) {
          const options = { scale: SCALE, abbreviation: level, compactCarboxylate }
          const offsetA = structureOffset(a, structureBox(a, options), {
            ...PLACE,
            alignAtom: atoms[0],
            scale: SCALE,
          })
          const offsetB = structureOffset(b, structureBox(b, options), {
            ...PLACE,
            alignAtom: atoms[1],
            scale: SCALE,
          })
          const placed = (
            structure: Structure,
            offset: { x: number; y: number },
            atomId: string,
          ) => {
            const point = structureAtomPoint(structure, atomId, SCALE)!
            return { x: point.x + offset.x, y: point.y + offset.y }
          }
          expect(
            Math.hypot(
              placed(a, offsetA, atoms[0]).x - PLACE.x,
              placed(a, offsetA, atoms[0]).y - PLACE.y,
            ),
          ).toBeLessThan(1e-6)
          expect(
            Math.hypot(
              placed(b, offsetB, atoms[1]).x - PLACE.x,
              placed(b, offsetB, atoms[1]).y - PLACE.y,
            ),
          ).toBeLessThan(1e-6)
          for (const [fromId, toId] of Object.entries(shared)) {
            const p = placed(a, offsetA, fromId)
            const q = placed(b, offsetB, toId)
            // Koordinatene i filene er avrundet til to desimaler: under en halv piksel.
            expect(Math.abs(p.x - q.x), `${fromId} → ${toId} (x)`).toBeLessThan(0.5)
            expect(Math.abs(p.y - q.y), `${fromId} → ${toId} (y)`).toBeLessThan(0.5)
          }
        }
      }
    },
  )

  test('midtstilt (anchor="center") flytter de felles atomene: derfor trengs alignAtom', () => {
    const atp = structureFor('atp')
    const adp = structureFor('adp')
    const centre = (structure: Structure) => {
      const offset = structureOffset(structure, structureBox(structure, { scale: SCALE }), PLACE)
      const point = structureAtomPoint(structure, 'C1R', SCALE)!
      return point.x + offset.x
    }
    // Ribosen havner en halv fosfatgruppe (ca. én bindingslengde) til siden.
    expect(Math.abs(centre(atp) - centre(adp))).toBeGreaterThan(0.5 * SCALE)
  })

  test('StructureG flytter tegningen slik structureOffset sier', () => {
    const adp = structureFor('adp')
    const transform = (props: Record<string, unknown>) => {
      const { body } = render(StructureG, { props: { structure: adp, size: SCALE, ...props } })
      const match = /data-structure="adp" transform="translate\(([-\d.]+) ([-\d.]+)\)"/.exec(body)
      if (!match) throw new Error(`fant ikke transform i:\n${body.slice(0, 300)}`)
      return { x: Number(match[1]), y: Number(match[2]) }
    }
    const box = structureBox(adp, { scale: SCALE })
    expect(transform({ ...PLACE, anchor: 'origin' })).toEqual(PLACE)
    expect(transform({ ...PLACE })).toEqual(structureOffset(adp, box, PLACE))
    const point = structureAtomPoint(adp, 'PB', SCALE)!
    expect(transform({ ...PLACE, alignAtom: 'PB' })).toEqual({
      x: PLACE.x - point.x,
      y: PLACE.y - point.y,
    })
  })
})

/* ---------- tegnekoden: forkortingsnivåer ---------- */

/** Boksene som skal tegnes på nivå 1 og 2: forkortelsens id → atomet boksen henger på. */
const BOXES: Partial<Record<Id, [Record<string, string>, Record<string, string>]>> = {
  atp: [{ adenine: 'C1R' }, { adenosine: 'O5R' }],
  adp: [{ adenine: 'C1R' }, { adenosine: 'O5R' }],
  amp: [{ adenine: 'C1R' }, { adenosine: 'O5R' }],
  gtp: [{ guanine: 'C1R' }, { guanosine: 'O5R' }],
  gdp: [{ guanine: 'C1R' }, { guanosine: 'O5R' }],
  nad: [{ adenosine: 'O5R' }, { 'adp-ribose': 'N1N' }],
  nadh: [{ adenosine: 'O5R' }, { 'adp-ribose': 'N1N' }],
  nadp: [{ adenosine: 'O5R' }, { 'adp-ribose': 'N1N' }],
  nadph: [{ adenosine: 'O5R' }, { 'adp-ribose': 'N1N' }],
  fad: [{ adenosine: 'O5R' }, { 'ribitol-adp': 'N10F' }],
  fadh2: [{ adenosine: 'O5R' }, { 'ribitol-adp': 'N10F' }],
  'coenzyme-a': [{ 'adp-3-phosphate': 'O12P' }, { coa: 'S1P' }],
  'acetyl-coa': [{ 'adp-3-phosphate': 'O12P' }, { coa: 'S1P' }],
  'succinyl-coa': [{ 'adp-3-phosphate': 'O12P' }, { coa: 'S1P' }],
  // CH₂-broen (CB) er tegnet også på nivå 2, så ringen ikke ser ut til å sitte rett på N⁺.
  'thiamine-pyrophosphate': [{ diphosphate: 'O7T' }, { diphosphate: 'O7T', pyrimidine: 'CB' }],
  lipoamide: [{}, { 'amide-arm': 'C5' }],
  dihydrolipoamide: [{}, { 'amide-arm': 'C5' }],
  // «G–SH» og «G–S–S–G», slik forelesningen skriver glutation.
  glutathione: [{}, { g: 'S3C' }],
  'glutathione-disulfide': [{}, { g: 'S3C', g2: 'S3C2' }],
}

/** Det som må være synlig også på det mest forkortede nivået: der reaksjonen skjer. */
const BUSINESS_END: Partial<Record<Id, string[]>> = {
  atp: ['PA', 'PB', 'PG', 'OAB', 'OBG', 'OG1', 'OG2', 'OG3'],
  adp: ['PA', 'PB', 'OAB', 'OB3'],
  gtp: ['PA', 'PB', 'PG', 'OBG'],
  nad: ['N1N', 'O7N', 'N7N'],
  nadh: ['N1N', 'H4a', 'H4b'],
  nadp: ['N1N'],
  nadph: ['N1N', 'H4a'],
  fad: ['N1F', 'N5F', 'N10F', 'N3F', 'O2F', 'O4F'],
  fadh2: ['N1F', 'N5F', 'N10F'],
  'coenzyme-a': ['S1P'],
  'acetyl-coa': ['S1P', 'C1Y', 'O1Y', 'C2Y'],
  'succinyl-coa': ['S1P', 'C4Y', 'O4Y', 'C1Y'],
  'thiamine-pyrophosphate': ['S1T', 'N3T', 'H2T'],
  lipoamide: ['S6', 'S8'],
  dihydrolipoamide: ['S6', 'S8'],
  glutathione: ['S3C'],
  'glutathione-disulfide': ['S3C', 'S3C2'],
}

const overlaps = (a: Box, b: Box, slack: number) =>
  a.x + slack < b.x + b.width &&
  b.x + slack < a.x + a.width &&
  a.y + slack < b.y + b.height &&
  b.y + slack < a.y + a.height

function crosses(line: LinePrimitive, box: Box, slack: number): boolean {
  const steps = 40
  for (let i = 0; i <= steps; i++) {
    const x = line.x1 + ((line.x2 - line.x1) * i) / steps
    const y = line.y1 + ((line.y2 - line.y1) * i) / steps
    if (
      x > box.x + slack &&
      x < box.x + box.width - slack &&
      y > box.y + slack &&
      y < box.y + box.height - slack
    ) {
      return true
    }
  }
  return false
}

const LEVELS: AbbreviationLevel[] = [0, 1, 2]
const VARIANTS: { name: string; options: StructureRenderOptions }[] = LEVELS.flatMap((level) => [
  { name: `nivå ${level}`, options: { abbreviation: level } },
  {
    name: `nivå ${level}, COO⁻ og fosfat forkortet`,
    options: { abbreviation: level, compactCarboxylate: true, compactPhosphate: true },
  },
  {
    name: `nivå ${level}, fosfat som symbol`,
    options: { abbreviation: level, compactPhosphate: true, phosphateStyle: 'symbol' },
  },
])

describe.each(IDS)('tegningen av %s', (id) => {
  test.each(VARIANTS)('$name: ingenting overlapper, og alt ligger i boksen', ({ options }) => {
    const geometry = layoutStructure(structureFor(id), options)
    const { box } = geometry
    const inside = (inner: Box, what: string) => {
      expect(inner.x, what).toBeGreaterThanOrEqual(box.x)
      expect(inner.y, what).toBeGreaterThanOrEqual(box.y)
      expect(inner.x + inner.width, what).toBeLessThanOrEqual(box.x + box.width)
      expect(inner.y + inner.height, what).toBeLessThanOrEqual(box.y + box.height)
    }
    for (const text of geometry.texts) {
      for (const value of [text.x, text.y, text.size]) expect(Number.isFinite(value)).toBe(true)
      inside(text.box, `«${text.text}»`)
    }
    for (const group of geometry.boxes) inside(group, `boksen ${group.id}`)
    for (const line of geometry.lines) {
      for (const [x, y] of [
        [line.x1, line.y1],
        [line.x2, line.y2],
      ]) {
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
        expect(x).toBeGreaterThanOrEqual(box.x)
        expect(x).toBeLessThanOrEqual(box.x + box.width)
        expect(y).toBeGreaterThanOrEqual(box.y)
        expect(y).toBeLessThanOrEqual(box.y + box.height)
      }
    }
    // Ingen tekstbiter oppå hverandre, og ingen bokstav inni en boks.
    const labels = geometry.texts.filter((text) => text.kind !== 'group')
    for (const [i, a] of labels.entries()) {
      for (const b of labels.slice(i + 1)) {
        expect(
          overlaps(a.box, b.box, 0.005),
          `«${a.text}» (${a.atom}) og «${b.text}» (${b.atom})`,
        ).toBe(false)
      }
      for (const group of geometry.boxes) {
        expect(overlaps(a.box, group, 0.005), `«${a.text}» (${a.atom}) i boksen ${group.id}`).toBe(
          false,
        )
      }
    }
    for (const [i, a] of geometry.boxes.entries()) {
      for (const b of geometry.boxes.slice(i + 1)) expect(overlaps(a, b, 0)).toBe(false)
    }
    // Ingen strek gjennom en bokstav eller gjennom en boks.
    for (const line of geometry.lines) {
      for (const text of labels) {
        expect(crosses(line, text.box, 0.01), `strek gjennom «${text.text}» (${text.atom})`).toBe(
          false,
        )
      }
      for (const group of geometry.boxes) {
        expect(crosses(line, group, 0.02), `strek gjennom boksen ${group.id}`).toBe(false)
      }
    }
  })

  test('forkortingsnivåene gir de riktige boksene, og tegningen krymper', () => {
    const structure = structureFor(id)
    const expected = BOXES[id]
    expect(structureLevels(structure)).toBe(expected ? 2 : 0)
    const full = layoutStructure(structure)
    expect(full.boxes).toEqual([])
    expect(full.texts.filter((text) => text.kind === 'group')).toEqual([])
    if (!expected) {
      // Uten forkortelser tegnes molekylet likt på alle nivåer.
      expect(layoutStructure(structure, { abbreviation: 2 })).toEqual(full)
      return
    }

    let previous = full
    for (const level of [1, 2] as const) {
      const geometry = layoutStructure(structure, { abbreviation: level })
      expect(
        Object.fromEntries(geometry.boxes.map((group) => [group.id, group.attach])),
        `nivå ${level}`,
      ).toEqual(expected[level - 1])

      const hidden = new Set(
        structure.abbreviations
          .filter((abbreviation) => abbreviation.level <= level)
          .flatMap((abbreviation) => abbreviation.atoms),
      )
      for (const group of geometry.boxes) {
        const abbreviation = structure.abbreviations.find((a) => a.id === group.id)!
        expect(group.label).toBe(abbreviation.label)
        // Atomet boksen henger på er synlig og ligger utenfor forkortelsen.
        expect(hidden.has(group.attach)).toBe(false)
        // Teksten står midt i boksen og får boksens bredde å fylle.
        // To bokser kan ha samme tekst («G» to ganger i GSSG): teksten hører til boksens egne atomer.
        const label = geometry.texts.find(
          (t) =>
            t.kind === 'group' && t.text === group.label && abbreviation.atoms.includes(t.atom),
        )!
        expect(label.x).toBeCloseTo(group.x + group.width / 2, 2)
        expect(label.length).toBeGreaterThan(0)
        expect(label.box.x).toBeGreaterThan(group.x)
        expect(label.box.x + label.box.width).toBeLessThan(group.x + group.width)
        expect(label.box.y).toBeGreaterThan(group.y)
        expect(label.box.y + label.box.height).toBeLessThan(group.y + group.height)
        // Én strek går fra atomet og ender på kanten av boksen.
        const attach = at(structure, group.attach)
        const onEdge = (x: number, y: number) =>
          x >= group.x - 0.01 &&
          x <= group.x + group.width + 0.01 &&
          y >= group.y - 0.01 &&
          y <= group.y + group.height + 0.01
        const link = geometry.lines.filter(
          (line) =>
            onEdge(line.x2, line.y2) && Math.hypot(line.x1 - attach.x, line.y1 - attach.y) < 0.6,
        )
        expect(link, `strek fra ${group.attach} til boksen ${group.id}`).toHaveLength(1)
        // Boksen ligger tett ved atomet, ikke der de skjulte atomene var.
        const nearest = Math.hypot(
          Math.max(group.x - attach.x, 0, attach.x - group.x - group.width),
          Math.max(group.y - attach.y, 0, attach.y - group.y - group.height),
        )
        expect(nearest).toBeGreaterThan(0.4)
        expect(nearest).toBeLessThan(1.1)
      }
      // Ingen bokstav hører til et skjult atom.
      for (const text of geometry.texts.filter((t) => t.kind !== 'group')) {
        expect(hidden.has(text.atom), `${text.atom} skal være skjult på nivå ${level}`).toBe(false)
      }
      // Det som reagerer er fortsatt tegnet.
      const drawn = new Set(geometry.texts.map((text) => text.atom))
      for (const atomId of BUSINESS_END[id] ?? []) {
        expect(drawn.has(atomId), `${atomId} på nivå ${level}`).toBe(true)
      }
      // Tegningen blir ikke større for hvert nivå.
      expect(geometry.box.width * geometry.box.height).toBeLessThanOrEqual(
        previous.box.width * previous.box.height,
      )
      expect(geometry.lines.length).toBeLessThanOrEqual(previous.lines.length)
      previous = geometry
    }
    // På nivå 2 er molekylet lite nok til en stasjon på kartet, og klart mindre enn hele.
    expect(previous.box.width).toBeLessThanOrEqual(11)
    expect(previous.box.height).toBeLessThanOrEqual(7)
    // Armen i lipoamid er skrevet som formel («(CH₂)₃–CO–NH₂») for å si hva som er skjult;
    // den boksen er bred, så gevinsten er mindre der.
    const shrink = id === 'lipoamide' || id === 'dihydrolipoamide' ? 0.85 : 0.75
    expect(previous.box.width * previous.box.height).toBeLessThan(
      shrink * full.box.width * full.box.height,
    )
  })
})

/* ---------- innholdet bruker de samme atomparene ---------- */

describe('structureChange.align: substrat og produkt på linje i detaljpanelet', () => {
  const { graph } = loadGraph()
  /** Loddrett avstand (bindingslengder) fra atomet tegningen stilles opp etter. */
  const row = (structure: Structure, atomId: string, anchorId: string) =>
    at(structure, atomId).y - at(structure, anchorId).y

  test('med atomene fra align ligger alt som er felles før og etter, i samme høyde', () => {
    const checked: string[] = []
    for (const reaction of graph.reactions.values()) {
      const align = reaction.structureChange?.align ?? {}
      if (Object.keys(align).length === 0) continue
      const mains = (side: 'in' | 'out') =>
        reaction.participants.filter((p) => p.role === 'main' && p.side === side).map((p) => p.m)
      // Hvert hovedstoff med tegning er med, så ingen tegning står midtstilt ved en feil.
      for (const id of [...mains('in'), ...mains('out')]) {
        if (getStructure(id)) expect(align[id], `${reaction.id}: ${id}`).toBeDefined()
      }
      let pairs = 0
      for (const { first, second, atoms, shared } of ALIGN) {
        if (!mains('in').includes(first) || !mains('out').includes(second)) continue
        const a = structureFor(first)
        const b = structureFor(second)
        const where = `${reaction.id}: ${first} → ${second}`
        expect(row(a, atoms[0], align[first]), where).toBeCloseTo(
          row(b, atoms[1], align[second]),
          2,
        )
        for (const [fromId, toId] of Object.entries(shared)) {
          expect(row(a, fromId, align[first]), `${where} (${fromId} → ${toId})`).toBeCloseTo(
            row(b, toId, align[second]),
            2,
          )
        }
        pairs += 1
      }
      // Hver reaksjon med align er dekket av minst ett par i tabellen.
      expect(pairs, reaction.id).toBeGreaterThanOrEqual(1)
      checked.push(reaction.id)
    }
    expect(checked.sort()).toEqual([
      'aconitase',
      'alpha-ketoglutarate-dehydrogenase',
      'citrate-synthase',
      'fumarase',
      'isocitrate-dehydrogenase',
      'malate-dehydrogenase',
      'pyruvate-carboxylase',
      'pyruvate-dehydrogenase',
      'succinate-dehydrogenase',
      'succinyl-coa-synthetase',
    ])
  })

  test('sitratsyntase: acetylgruppen havner øverst i sitrat og oksaloacetat nederst', () => {
    const align = graph.reactions.get('citrate-synthase')?.structureChange?.align
    if (!align) throw new Error('citrate-synthase mangler align')
    const acetyl = structureFor('acetyl-coa')
    const oxaloacetate = structureFor('oxaloacetate')
    const citrate = structureFor('citrate')
    // Karbonylkarbonet i acetyl-CoA står i høyde med C5 i sitrat, metylkarbonet med C4.
    expect(row(acetyl, 'C1Y', align['acetyl-coa'])).toBeCloseTo(
      row(citrate, 'C5', align.citrate),
      2,
    )
    // Ketokarbonet i oksaloacetat står i høyde med C3 i sitrat (karbonet med OH-gruppen).
    expect(row(oxaloacetate, 'C2', align.oxaloacetate)).toBeCloseTo(
      row(citrate, 'C3', align.citrate),
      2,
    )
    expect(row(oxaloacetate, 'C4', align.oxaloacetate)).toBeCloseTo(
      row(citrate, 'C1', align.citrate),
      2,
    )
  })
})

describe('pair: to former av samme molekyl', () => {
  const paired = Object.values(loadStructures().structures).filter(
    (structure, i, all) => structure.pair && all.indexOf(structure) === i,
  )

  test('parene som er lagt inn', () => {
    expect(paired.map((s) => `${s.id} ⇌ ${s.pair?.with}`).sort()).toEqual([
      'adp ⇌ atp',
      'atp ⇌ adp',
      'dihydrolipoamide ⇌ lipoamide',
      'fad ⇌ fadh2',
      'fadh2 ⇌ fad',
      'gdp ⇌ gtp',
      'gtp ⇌ gdp',
      'lipoamide ⇌ dihydrolipoamide',
      'nad ⇌ nadh',
      'nadh ⇌ nad',
      'nadp ⇌ nadph',
      'nadph ⇌ nadp',
    ])
    expect(loadStructures().problems).toEqual([])
  })

  test('partneren peker tilbake, og atomet er det samme som i ALIGN', () => {
    for (const structure of paired) {
      const partner = pairOf(structure)
      if (!partner) throw new Error(`${structure.id}: paret går ikke begge veier`)
      expect(pairOf(partner)).toBe(structure)
      const entry = ALIGN.find(
        (a) =>
          (a.first === structure.id && a.second === partner.id) ||
          (a.first === partner.id && a.second === structure.id),
      )
      if (!entry) throw new Error(`${structure.id} ⇌ ${partner.id} står ikke i ALIGN`)
      const own = entry.first === structure.id ? entry.atoms[0] : entry.atoms[1]
      expect(structure.pair?.atom, structure.id).toBe(own)
    }
  })

  test('paret er det samme som pairedWith på metabolittene', () => {
    const { graph } = loadGraph()
    let checked = 0
    for (const structure of paired) {
      const metabolite = graph.metabolites.get(structure.id)
      if (!metabolite) continue
      expect(metabolite.pairedWith, structure.id).toBe(structure.pair?.with)
      checked += 1
    }
    // NAD⁺/NADH, NADP⁺/NADPH, FAD/FADH₂, ATP/ADP og GTP/GDP er metabolitter. Lipoamid er det ikke ennå.
    expect(checked).toBe(10)
  })

  test('uthevingen merker det som skiller formene, og ikke noe annet', () => {
    const highlighted = (id: string) => {
      const structure = structureFor(id)
      const tags = new Set(structure.pair?.highlight ?? [])
      return structure.atoms
        .filter((atom) => atom.tags.some((tag) => tags.has(tag)))
        .map((atom) => atom.id)
        .sort()
    }
    // Hydridet: C4 i nikotinamidringen, og H-en som er kommet til i den reduserte formen.
    expect(highlighted('nad')).toEqual(['C4N'])
    expect(highlighted('nadh')).toEqual(['C4N', 'H4a'])
    expect(highlighted('nadp')).toEqual(['C4N'])
    expect(highlighted('nadph')).toEqual(['C4N', 'H4a'])
    // De to nitrogenene i flavinringen som tar opp hvert sitt hydrogenatom.
    expect(highlighted('fad')).toEqual(['N1F', 'N5F'])
    expect(highlighted('fadh2')).toEqual(['N1F', 'N5F'])
    for (const id of ['fad', 'fadh2'] as const) {
      const h = (atomId: string) => implicitHydrogens(indexStructure(structureFor(id)), atomId)
      expect(h('N1F') + h('N5F'), id).toBe(id === 'fad' ? 0 : 2)
    }
    // γ-fosfatet finnes bare i trifosfatet. Difosfatet har ingenting å utheve.
    for (const [tri, di] of [
      ['atp', 'adp'],
      ['gtp', 'gdp'],
    ] as const) {
      expect(highlighted(tri)).toEqual(['OG1', 'OG2', 'OG3', 'PG'])
      expect(highlighted(di)).toEqual([])
      const inDi = new Set(structureFor(di).atoms.map((atom) => atom.id))
      expect(highlighted(tri).filter((atomId) => inDi.has(atomId))).toEqual([])
    }
    // Svovelatomene: disulfid i den oksiderte formen, to tiolgrupper i den reduserte.
    expect(highlighted('lipoamide')).toEqual(['S6', 'S8'])
    expect(highlighted('dihydrolipoamide')).toEqual(['S6', 'S8'])
  })

  test('uthevingen synes på det mest forkortede nivået, som er det panelet tegner', () => {
    for (const structure of paired) {
      const tags = structure.pair?.highlight ?? []
      if (tags.length === 0) continue
      const geometry = layoutStructure(structure, {
        scale: 22,
        abbreviation: structureLevels(structure),
        compactCarboxylate: true,
        highlightTags: tags,
      })
      const lit =
        geometry.halos.length +
        geometry.texts.filter((text) => text.highlight).length +
        geometry.lines.filter((line) => line.highlight).length
      expect(lit, structure.id).toBeGreaterThan(0)
      // Ingen av de uthevede atomene er skjult i en boks.
      const hidden = new Set(structure.abbreviations.flatMap((a) => a.atoms))
      const marked = structure.atoms.filter((atom) => atom.tags.some((tag) => tags.includes(tag)))
      expect(
        marked.filter((atom) => hidden.has(atom.id)).map((atom) => atom.id),
        structure.id,
      ).toEqual([])
    }
  })

  test('skjemaet og lasteren avviser et par som ikke henger sammen', () => {
    const file = (id: string, pair: string) =>
      `id: ${id}\nprojection: skeletal\ndrawnAs: test\n${pair}atoms:\n  - { id: C1, el: C, x: 0, y: 0, tags: [c1] }\n`
    const ok = buildStructures({
      '/structures/x.yaml': file('x', 'pair: { with: y, atom: C1, highlight: [c1] }\n'),
      '/structures/y.yaml': file('y', 'pair: { with: x, atom: C1 }\n'),
    })
    expect(ok.problems).toEqual([])
    expect(pairOf(ok.structures.x, ok.structures)).toBe(ok.structures.y)
    expect(ok.structures.y.pair?.highlight).toEqual([])
    // Ukjent atom, ukjent tagg, og et par med seg selv: filen leses ikke.
    for (const bad of [
      'pair: { with: y, atom: C9 }\n',
      'pair: { with: y, atom: C1, highlight: [nope] }\n',
      'pair: { with: x, atom: C1 }\n',
      'pair: { with: y }\n',
    ]) {
      const result = buildStructures({
        '/structures/x.yaml': file('x', bad),
        '/structures/y.yaml': file('y', 'pair: { with: x, atom: C1 }\n'),
      })
      expect(result.structures.x, bad).toBeUndefined()
      expect(result.problems.length, bad).toBeGreaterThan(0)
    }
    // Partneren finnes ikke, eller peker ikke tilbake: meldes, og paret tegnes ikke.
    const lonely = buildStructures({
      '/structures/x.yaml': file('x', 'pair: { with: z, atom: C1 }\n'),
    })
    expect(lonely.problems.map((p) => p.message)).toEqual([
      'pair.with: «z» har ingen gyldig strukturformel',
    ])
    expect(pairOf(lonely.structures.x, lonely.structures)).toBeUndefined()
    const oneWay = buildStructures({
      '/structures/x.yaml': file('x', 'pair: { with: y, atom: C1 }\n'),
      '/structures/y.yaml': file('y', ''),
    })
    expect(oneWay.problems).toHaveLength(1)
    expect(oneWay.problems[0].message).toContain('peker ikke tilbake')
    expect(pairOf(oneWay.structures.x, oneWay.structures)).toBeUndefined()
    expect(pairOf(oneWay.structures.y, oneWay.structures)).toBeUndefined()
  })
})

describe('forkortingsmekanismen', () => {
  const texts = (id: string, options: StructureRenderOptions = {}) =>
    layoutStructure(structureFor(id), options).texts

  test('acetyl-CoA på nivå 2: «CoA»-boksen henger på svovelet, og tioesteren er tegnet', () => {
    const structure = structureFor('acetyl-coa')
    const geometry = layoutStructure(structure, { abbreviation: 2 })
    expect(geometry.boxes).toHaveLength(1)
    const [group] = geometry.boxes
    expect(group).toMatchObject({ id: 'coa', label: 'CoA', attach: 'S1P' })
    // Boksen står til høyre for S, i samme høyde.
    const sulfur = at(structure, 'S1P')
    expect(group.x).toBeGreaterThan(sulfur.x)
    expect(group.y).toBeLessThan(sulfur.y)
    expect(group.y + group.height).toBeGreaterThan(sulfur.y)
    // Synlig: S, C=O, CH₃ og boksen. Ingenting annet.
    expect(
      geometry.texts
        .map((text) => text.text)
        .sort()
        .join(' '),
    ).toBe('3 C C CoA H O S')
    // Omsluttende boks: fra metylgruppen nederst til boksen øverst til høyre.
    expect(geometry.box.width).toBeLessThan(4)
    expect(geometry.box.height).toBeLessThan(4)
    expect(geometry.box.x + geometry.box.width).toBeGreaterThanOrEqual(group.x + group.width)
    // Hele molekylet er over fem ganger så bredt.
    expect(structureBox(structure).width).toBeGreaterThan(5 * geometry.box.width)
  })

  test('navnet i boksen sier hva som er skjult', () => {
    /** Summeformelen (med H) til atomene en forkortelse skjuler. */
    const hidden = (id: Id, abbreviationId: string) => {
      const structure = structureFor(id)
      const index = indexStructure(structure)
      const abbreviation = structure.abbreviations.find((a) => a.id === abbreviationId)!
      const counts: Record<string, number> = {}
      for (const atomId of abbreviation.atoms) {
        const atom = index.atoms.get(atomId)!
        counts[atom.el] = (counts[atom.el] ?? 0) + 1
        const h = implicitHydrogens(index, atomId)
        if (h > 0) counts.H = (counts.H ?? 0) + h
      }
      return { label: abbreviation.label, formula: hillFormula(counts) }
    }
    // Armen i lipoamid: tre CH₂ og amidgruppen, skrevet som formel.
    for (const id of ['lipoamide', 'dihydrolipoamide'] as const) {
      expect(hidden(id, 'amide-arm')).toEqual({ label: '(CH₂)₃–CO–NH₂', formula: 'C4H8NO' })
    }
    // Pyrimidinboksen i TPP er bare ringen med –NH₂ og –CH₃ (4-amino-2-metylpyrimidin),
    // ikke CH₂-broen til tiazoliumringen.
    expect(hidden('thiamine-pyrophosphate', 'pyrimidine')).toEqual({
      label: 'aminopyrimidin',
      formula: 'C5H6N3',
    })
    expect(hidden('thiamine-pyrophosphate', 'diphosphate')).toEqual({
      label: 'difosfat',
      formula: 'O6P2',
    })
    // Nukleotidene og CoA: navnene er stoffnavn, og boksen inneholder akkurat det stoffet.
    expect(hidden('atp', 'adenine')).toEqual({ label: 'adenin', formula: 'C5H4N5' })
    expect(hidden('atp', 'adenosine')).toEqual({ label: 'adenosin', formula: 'C10H12N5O3' })
    expect(hidden('gtp', 'guanine')).toEqual({ label: 'guanin', formula: 'C5H4N5O' })
  })

  test('indre forkortelser tegnes ikke når en ytre dekker dem', () => {
    const atp = structureFor('atp')
    expect(layoutStructure(atp, { abbreviation: 1 }).boxes.map((group) => group.id)).toEqual([
      'adenine',
    ])
    expect(layoutStructure(atp, { abbreviation: 2 }).boxes.map((group) => group.id)).toEqual([
      'adenosine',
    ])
    // Nivå 1: ribosen er tegnet, adenin er ikke. Nivå 2: ribosen er også borte.
    const level1 = texts('atp', { abbreviation: 1 })
    expect(level1.filter((text) => text.text === 'N')).toHaveLength(0)
    expect(level1.some((text) => text.atom === 'O4R')).toBe(true)
    expect(texts('atp', { abbreviation: 2 }).some((text) => text.atom === 'O4R')).toBe(false)
  })

  test('boksen utheves med forkortelsens egne tagger, og bare da', () => {
    const atp = structureFor('atp')
    const plain = layoutStructure(atp, { abbreviation: 2 })
    expect(plain.boxes[0].highlight).toBe(false)
    expect(plain.halos).toHaveLength(0)
    const lit = layoutStructure(atp, { abbreviation: 2, highlightTags: ['adenine'] })
    expect(lit.boxes[0].highlight).toBe(true)
    expect(lit.halos).toHaveLength(1)
    expect(lit.texts.find((text) => text.kind === 'group')!.highlight).toBe(true)
    // Fosfoanhydridbindingene kan fortsatt utheves når adenosin er forkortet.
    const anhydride = layoutStructure(atp, { abbreviation: 2, highlightTags: ['anhydride'] })
    expect(anhydride.boxes[0].highlight).toBe(false)
    expect(anhydride.lines.filter((line) => line.highlight)).toHaveLength(4)
  })

  const synthetic = (extra: object) =>
    Structure.safeParse({
      id: 'x',
      projection: 'skeletal',
      drawnAs: 'test',
      atoms: [
        { id: 'S1', el: 'S', x: 0, y: 0 },
        { id: 'C1', el: 'C', x: 1, y: 0 },
        { id: 'C2', el: 'C', x: 2, y: 0 },
        { id: 'O1', el: 'O', x: 3, y: 0 },
      ],
      bonds: [
        { a: 'S1', b: 'C1' },
        { a: 'C1', b: 'C2' },
        { a: 'C2', b: 'O1' },
      ],
      ...extra,
    })

  test('skjemaet krever nøyaktig én binding ut av en forkortelse', () => {
    const abbreviation = (atoms: string[]) => ({
      abbreviations: [{ id: 'rest', label: 'R', level: 1, atoms }],
    })
    expect(synthetic(abbreviation(['C1', 'C2', 'O1'])).success).toBe(true)
    // To bindinger ut (C1 er midt i kjeden), ingen binding ut (hele molekylet), ukjent atom.
    expect(synthetic(abbreviation(['C1'])).success).toBe(false)
    expect(synthetic(abbreviation(['S1', 'C1', 'C2', 'O1'])).success).toBe(false)
    expect(synthetic(abbreviation(['C2', 'O1', 'X9'])).success).toBe(false)
    // Samme id to ganger.
    expect(
      synthetic({
        abbreviations: [
          { id: 'rest', label: 'R', level: 1, atoms: ['O1'] },
          { id: 'rest', label: 'R', level: 2, atoms: ['C2', 'O1'] },
        ],
      }).success,
    ).toBe(false)
    // Ringatomene må stå i rekkefølge, og Haworth-ringer hører bare hjemme i strekformler.
    expect(synthetic({ haworthRings: [['S1', 'C1', 'C2', 'O1', 'C1']] }).success).toBe(false)
    expect(synthetic({ projection: 'fischer', fischerCentres: ['C1'] }).success).toBe(false)
    expect(synthetic({ fischerCentres: ['C1'] }).success).toBe(true)
  })

  test('boksen legges i forlengelsen av bindingen, eller der `at` sier', () => {
    const parsed = synthetic({
      abbreviations: [{ id: 'rest', label: 'R', level: 1, atoms: ['C1', 'C2', 'O1'] }],
    })
    expect(parsed.success).toBe(true)
    const structure = parsed.data!
    const [group] = layoutStructure(structure, { abbreviation: 1 }).boxes
    expect(group.attach).toBe('S1')
    // Til høyre for S, midtstilt på bindingens høyde.
    expect(group.x).toBeGreaterThan(0.5)
    expect(group.y + group.height / 2).toBeCloseTo(0, 2)
    // Målestokken gjelder boksen også.
    const [scaled] = layoutStructure(structure, { abbreviation: 1, scale: 20 }).boxes
    expect(scaled.width).toBeCloseTo(group.width * 20, 0)
    expect(scaled.x).toBeCloseTo(group.x * 20, 0)

    const placed = synthetic({
      abbreviations: [{ id: 'rest', label: 'R', level: 1, atoms: ['C1', 'C2', 'O1'], at: [0, -2] }],
    }).data!
    const [above] = layoutStructure(placed, { abbreviation: 1 }).boxes
    expect(above.x + above.width / 2).toBeCloseTo(0, 2)
    expect(above.y + above.height / 2).toBeCloseTo(-2, 2)
    // Kontrollen av kjemien ser fortsatt hele molekylet.
    expect(molecularFormula(placed)).toBe('C2H6OS')
  })

  test('structureDetail velger nivå etter plassen, og er uendret uten plassangivelse', () => {
    expect(structureDetail(24)).toEqual({ draw: true, compactPhosphate: false, showNumbers: false })
    const structure = structureFor('acetyl-coa')
    const widths = LEVELS.map(
      (abbreviation) => structureBox(structure, { scale: 24, abbreviation }).width,
    )
    expect(widths[0]).toBeGreaterThan(400)
    expect(widths[0]).toBeGreaterThan(widths[1])
    expect(widths[1]).toBeGreaterThan(widths[2])
    const roomy = structureDetail(24, { structure, maxWidth: 2000, maxHeight: 2000 })
    expect(roomy).toMatchObject({ abbreviation: 0, compactCarboxylate: false, fits: true })
    const medium = structureDetail(24, { structure, maxWidth: widths[1] })
    expect(medium).toMatchObject({ abbreviation: 1, fits: true })
    const station = structureDetail(24, { structure, maxWidth: 120, maxHeight: 120 })
    expect(station).toMatchObject({ abbreviation: 2, fits: true })
    const tiny = structureDetail(24, { structure, maxWidth: 30, maxHeight: 30 })
    expect(tiny).toMatchObject({ abbreviation: 2, fits: false })
    // Det valgte nivået får faktisk plass.
    const box = structureBox(structure, { scale: 24, abbreviation: 2, compactCarboxylate: true })
    expect(box.width).toBeLessThanOrEqual(120)
    expect(box.height).toBeLessThanOrEqual(120)

    // Små molekyler: «COO⁻» prøves før noe annet, og nivået blir 0.
    const citrate = structureFor('citrate')
    const full = structureBox(citrate, { scale: 24 })
    const compact = structureBox(citrate, { scale: 24, compactCarboxylate: true })
    expect(compact.height).toBeLessThan(full.height)
    expect(
      structureDetail(24, { structure: citrate, maxWidth: full.width, maxHeight: full.height }),
    ).toMatchObject({ abbreviation: 0, compactCarboxylate: false, fits: true })
    expect(
      structureDetail(24, { structure: citrate, maxHeight: (full.height + compact.height) / 2 }),
    ).toMatchObject({ abbreviation: 0, compactCarboxylate: true, fits: true })
    expect(structureDetail(24, { structure: citrate, maxWidth: 1 }).fits).toBe(false)
  })
})

describe('tegnekoden', () => {
  test('«COO⁻» erstatter de to oksygenene, og speilvendes når gruppen peker mot venstre', () => {
    const citrate = structureFor('citrate')
    const full = layoutStructure(citrate)
    const compact = layoutStructure(citrate, { compactCarboxylate: true })
    // Tre karboksylatgrupper: tre streker mindre per gruppe (dobbeltbinding + enkeltbinding).
    expect(compact.lines.length).toBe(full.lines.length - 9)
    expect(compact.texts.filter((text) => text.text === 'O')).toHaveLength(7)
    expect(compact.texts.filter((text) => text.kind === 'charge')).toHaveLength(3)
    const row = (id: string, carbon: string) =>
      layoutStructure(structureFor(id), { compactCarboxylate: true })
        .texts.filter((text) => text.atom.startsWith(`O${carbon.slice(1)}`) || text.atom === carbon)
        .sort((a, b) => a.x - b.x)
        .map((text) => text.text)
        .join('')
    expect(row('citrate', 'C6')).toBe(`COO${MINUS}`)
    expect(row('fumarate', 'C1')).toBe(`COO${MINUS}`)
    expect(row('fumarate', 'C4')).toBe(`${MINUS}OOC`)
    // Karbonet står på atomets plass, så kjeden treffer C-en.
    const carbon = compact.texts.find((text) => text.atom === 'C5' && text.text === 'C')!
    expect(carbon.x).toBeCloseTo(at(citrate, 'C5').x, 2)
    // Utheving følger med: karboksylgruppen som går som CO₂ i isositrat.
    const lit = layoutStructure(structureFor('isocitrate'), {
      compactCarboxylate: true,
      highlightTags: ['leaves-as-co2'],
    })
    expect(
      lit.texts
        .filter((text) => text.highlight)
        .map((text) => text.text)
        .join(''),
    ).toBe(`COO${MINUS}`)
    // Glykolysens tegninger kan forkortes på samme måte uten endringer i filene.
    const pyruvate = layoutStructure(getStructure('pyruvate')!, { compactCarboxylate: true })
    expect(pyruvate.texts.filter((text) => text.text === 'O')).toHaveLength(3)
    // En tioester eller et amid er ikke et karboksylat.
    const acetyl = structureFor('acetyl-coa')
    expect(layoutStructure(acetyl, { compactCarboxylate: true })).toEqual(layoutStructure(acetyl))
  })

  test('dobbeltbindinger i en ring har den andre streken på innsiden', () => {
    const atp = structureFor('atp')
    const index = indexStructure(atp)
    const geometry = layoutStructure(atp)
    const length = (line: LinePrimitive) => Math.hypot(line.x2 - line.x1, line.y2 - line.y1)
    for (const bond of atp.bonds.filter((b) => b.order === 2)) {
      const ring = smallestRingThrough(index, bond.a, bond.b)
      if (!ring) continue
      const centre = {
        x: ring.reduce((sum, atomId) => sum + at(atp, atomId).x, 0) / ring.length,
        y: ring.reduce((sum, atomId) => sum + at(atp, atomId).y, 0) / ring.length,
      }
      const a = at(atp, bond.a)
      const b = at(atp, bond.b)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      // To streker ved bindingen; den ene nærmere ringens midte enn den andre.
      const near = geometry.lines.filter(
        (line) =>
          Math.hypot((line.x1 + line.x2) / 2 - mid.x, (line.y1 + line.y2) / 2 - mid.y) < 0.3,
      )
      expect(near.length, `${bond.a}=${bond.b}`).toBe(2)
      const distance = (line: LinePrimitive) =>
        Math.hypot((line.x1 + line.x2) / 2 - centre.x, (line.y1 + line.y2) / 2 - centre.y)
      const [inner, outer] = near.sort((p, q) => distance(p) - distance(q))
      expect(distance(inner)).toBeLessThan(distance(outer) - 0.1)
      expect(length(inner)).toBeLessThanOrEqual(length(outer) + 0.2)
    }
    // Adenin har fire dobbeltbindinger i ringene; P=O står ikke i en ring.
    expect(
      atp.bonds.filter((b) => b.order === 2 && smallestRingThrough(index, b.a, b.b)),
    ).toHaveLength(4)
    expect(smallestRingThrough(index, 'PA', 'OA2')).toBeNull()
    expect(smallestRingThrough(index, 'C4R', 'O4R')).toHaveLength(5)
  })

  test('H kan stå over eller under bokstaven (N–H i flavinringen)', () => {
    const geometry = layoutStructure(structureFor('fadh2'))
    const part = (atomId: string, kind: string) =>
      geometry.texts.find((text) => text.atom === atomId && text.kind === kind)!
    // N5 øverst i ringen: H over. N1 nederst: H under. Begge rett over/under N.
    expect(part('N5F', 'hydrogen').y).toBeLessThan(part('N5F', 'element').y - 0.3)
    expect(part('N1F', 'hydrogen').y).toBeGreaterThan(part('N1F', 'element').y + 0.3)
    expect(part('N5F', 'hydrogen').x).toBeCloseTo(part('N5F', 'element').x, 2)
    // I FAD har de ikke H, og tegnes som bare «N».
    const fad = layoutStructure(structureFor('fad'))
    expect(fad.texts.filter((text) => text.atom === 'N5F').map((text) => text.text)).toEqual(['N'])
  })

  test('aminogruppen skrives «⁺H₃N» med ladningen ytterst', () => {
    const cells = layoutStructure(structureFor('alanine'))
      .texts.filter((text) => text.atom === 'N2')
      .sort((a, b) => a.x - b.x)
    expect(cells.map((text) => text.text).join('')).toBe('+H3N')
    const water = layoutStructure(structureFor('water')).texts.map((text) => text.text)
    expect(water.join('')).toBe('H2O')
  })

  test('uthever der hydridionet lander, og fosfoanhydridbindingene i ATP', () => {
    const lit = (id: string, tag: string) =>
      layoutStructure(structureFor(id), { highlightTags: [tag] })
    // C4 i NAD⁺ er et hjørne uten bokstav: en flekk. I NADH også H-en.
    expect(lit('nad', 'hydride').halos).toHaveLength(1)
    expect(lit('nad', 'hydride').texts.filter((text) => text.highlight)).toHaveLength(0)
    expect(
      lit('nadh', 'hydride')
        .texts.filter((text) => text.highlight)
        .map((text) => text.text),
    ).toEqual(['H'])
    expect(lit('atp', 'anhydride').lines.filter((line) => line.highlight)).toHaveLength(4)
    expect(lit('adp', 'anhydride').lines.filter((line) => line.highlight)).toHaveLength(2)
    expect(lit('amp', 'anhydride').halos).toHaveLength(0)
    expect(
      lit('atp', 'phosphate-gamma')
        .texts.filter((text) => text.highlight && text.kind === 'element')
        .map((text) => text.text)
        .sort()
        .join(''),
    ).toBe('OOOP')
  })
})
