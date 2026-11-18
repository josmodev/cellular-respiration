// Kontroll av strukturformlene i structures/.
//
// En gal strukturformel blir en feil som pugges, så hver tegning kontrolleres mot PubChem:
//
//  1. Skjema og kjemi: gyldig YAML, gyldige valenser, komplette fosfatgrupper.
//  2. Summeformel (medregnet H som ikke er tegnet) og ladning er lik den fysiologiske
//     formen i structures/reference.yaml, og lik PubChems nøytrale post når protonene
//     legges tilbake.
//  3. Tegningen skrives som molfil (src/structure/molfile.ts) og RDKit regner ut InChI og
//     InChIKey. De skal være identiske med PubChems, stereolaget medregnet. For sukkerne
//     sammenlignes det med ringformen som faktisk er tegnet (`ringForm` i reference.yaml),
//     ikke med en post der anomeren er udefinert.
//  4. Motprøver: en bevisst feiltegnet OH skal gi en annen InChIKey, ellers beviser
//     punkt 3 ingenting.
//  5. Det InChI ikke ser: karbonnumrene, undertittelen (`drawnAs`), taggene og
//     opphavsnumrene. En struktur med ombyttede karbonnumre har samme InChIKey, så disse
//     kontrolleres for seg mot tabeller skrevet rett fra kjemien, med egne motprøver.
//
// RDKit (@rdkit/rdkit, WebAssembly) er bare en devDependency og brukes ikke i appen.
import initRDKitModule from '@rdkit/rdkit'
import { beforeAll, describe, expect, test } from 'vitest'
import { parse } from 'yaml'
import { z } from 'zod'
import metabolitesRaw from '../content/metabolites.yaml?raw'
import referenceRaw from '../structures/reference.yaml?raw'
import {
  checkChemistry,
  elementCounts,
  hillFormula,
  implicitHydrogens,
  indexStructure,
  molecularFormula,
  netCharge,
  ringAtoms,
} from '../src/structure/chem'
import {
  type Box,
  layoutStructure,
  type LinePrimitive,
  structureBox,
  structureDetail,
  type StructureGeometry,
  type StructureRenderOptions,
  structureTags,
} from '../src/structure/geometry'
import { buildStructures, getStructure, loadStructures } from '../src/structure/load'
import { fischerCentres, toMolfile } from '../src/structure/molfile'
import { Structure } from '../src/structure/schema'

/** Glykolysens stoffer i den rekkefølgen de dannes, pluss laktat. */
const IDS = [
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
  'lactate',
] as const

/** Hvor mange stereosentre tegningen skal ha definert. */
type Id = (typeof IDS)[number]

const STEREOCENTRES: Record<Id, number> = {
  glucose: 5,
  'glucose-6-phosphate': 5,
  'fructose-6-phosphate': 4,
  'fructose-1-6-bisphosphate': 4,
  'dihydroxyacetone-phosphate': 0,
  'glyceraldehyde-3-phosphate': 1,
  '1-3-bisphosphoglycerate': 1,
  '3-phosphoglycerate': 1,
  '2-phosphoglycerate': 1,
  phosphoenolpyruvate: 0,
  pyruvate: 0,
  lactate: 1,
}

/* ---------- fasiten ---------- */

const PubChemRecord = z.looseObject({
  cid: z.number().int(),
  formula: z.string(),
  charge: z.number().int(),
  inchi: z.string().startsWith('InChI=1S/'),
  inchiKey: z.string().regex(/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/),
  smiles: z.string(),
})
type PubChemRecord = z.infer<typeof PubChemRecord>

const ReferenceEntry = z.looseObject({
  id: z.string(),
  ringForm: z.string().optional(),
  pubchem: PubChemRecord,
  physiological: z.looseObject({
    formula: z.string(),
    charge: z.number().int(),
    smiles: z.string(),
  }),
  alternates: z.array(PubChemRecord.extend({ form: z.string() })).default([]),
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
  if (!entry) throw new Error(`structures/reference.yaml mangler ${id}`)
  return entry
}

function alternate(entry: ReferenceEntry, form: string) {
  const found = entry.alternates.find((a) => a.form === form)
  if (!found) throw new Error(`reference.yaml: ${entry.id} mangler alternates.form = ${form}`)
  return found
}

/** PubChem-posten for formen som faktisk er tegnet: ringformen for sukkerne, ellers hovedposten. */
function drawnRecord(entry: ReferenceEntry): PubChemRecord {
  return entry.ringForm ? alternate(entry, entry.ringForm) : entry.pubchem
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

/** InChI uten protonlaget (/p-2), slik at et anion kan sammenlignes med den nøytrale posten. */
const withoutProtonLayer = (inchi: string) => inchi.replace(/\/p[-+]\d+/, '')

/** Laget /t (tetraedriske stereosentre), f.eks. «2-,3-,4+,5-,6+». Tom streng = ingen. */
const stereoLayer = (inchi: string) => /\/t([^/]+)/.exec(inchi)?.[1] ?? ''

/** Siste tegn i InChIKey angir protonering: N = nøytral, M = −1, L = −2, K = −3, J = −4. */
const protonationFlag = (charge: number) => 'NMLKJ'[-charge]

/** Kopi av strukturen med nye koordinater for noen atomer (til motprøvene). */
function moved(structure: Structure, positions: Record<string, [number, number]>): Structure {
  return {
    ...structure,
    atoms: structure.atoms.map((atom) =>
      positions[atom.id] ? { ...atom, x: positions[atom.id][0], y: positions[atom.id][1] } : atom,
    ),
  }
}

const position = (structure: Structure, id: string): [number, number] => {
  const atom = structure.atoms.find((a) => a.id === id)
  if (!atom) throw new Error(`${structure.id} har ikke atomet ${id}`)
  return [atom.x, atom.y]
}

/* ---------- det InChI ikke ser: nummerering, undertittel, tagger ---------- */

/**
 * Hva som sitter på hvert karbon, skrevet rett fra kjemien og ikke fra filene:
 *   C2      nabokarbon (med «=» foran hvis dobbeltbinding)
 *   H1–H3   antall H (tegnede og ikke tegnede)
 *   OH      hydroksylgruppe          Oring   ringoksygenet
 *   =O      karbonyl-oksygen         O-      karboksylat-oksygen med ladning
 *   OP      oksygen som bærer en fosfatgruppe
 * Kildene for hvilket karbon som er nummer 1: sukkerne nummereres fra enden nærmest
 * karbonylgruppen (anomert karbon er C1 i glukose og C2 i fruktose); syrene fra
 * karboksylgruppen; glyseraldehyd-3-fosfat fra aldehydgruppen. Dihydroksyacetonfosfat
 * har fosfatgruppen på C1, slik forelesningen nummererer det i aldolase-trinnet og slik
 * PubChems systematiske navn gjør («(3-hydroxy-2-oxopropyl) dihydrogen phosphate»).
 */
const CARBONS: Record<Id, Record<string, string[]>> = {
  glucose: {
    '1': ['C2', 'H1', 'OH', 'Oring'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'Oring'],
    '6': ['C5', 'H2', 'OH'],
  },
  'glucose-6-phosphate': {
    '1': ['C2', 'H1', 'OH', 'Oring'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'Oring'],
    '6': ['C5', 'H2', 'OP'],
  },
  'fructose-6-phosphate': {
    '1': ['C2', 'H2', 'OH'],
    '2': ['C1', 'C3', 'OH', 'Oring'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'Oring'],
    '6': ['C5', 'H2', 'OP'],
  },
  'fructose-1-6-bisphosphate': {
    '1': ['C2', 'H2', 'OP'],
    '2': ['C1', 'C3', 'OH', 'Oring'],
    '3': ['C2', 'C4', 'H1', 'OH'],
    '4': ['C3', 'C5', 'H1', 'OH'],
    '5': ['C4', 'C6', 'H1', 'Oring'],
    '6': ['C5', 'H2', 'OP'],
  },
  'dihydroxyacetone-phosphate': {
    '1': ['C2', 'H2', 'OP'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'H2', 'OH'],
  },
  'glyceraldehyde-3-phosphate': {
    '1': ['=O', 'C2', 'H1'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'H2', 'OP'],
  },
  '1-3-bisphosphoglycerate': {
    '1': ['=O', 'C2', 'OP'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'H2', 'OP'],
  },
  '3-phosphoglycerate': {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'H2', 'OP'],
  },
  '2-phosphoglycerate': {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'OP'],
    '3': ['C2', 'H2', 'OH'],
  },
  phosphoenolpyruvate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['=C3', 'C1', 'OP'],
    '3': ['=C2', 'H2'],
  },
  pyruvate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['=O', 'C1', 'C3'],
    '3': ['C2', 'H3'],
  },
  lactate: {
    '1': ['=O', 'C2', 'O-'],
    '2': ['C1', 'C3', 'H1', 'OH'],
    '3': ['C2', 'H3'],
  },
}

/**
 * Karbonkjeden ovenfra og ned i de åpne kjedene. Dihydroksyacetonfosfat tegnes som i
 * forelesningens figur av triosefosfat-isomerase, med CH₂OH øverst og fosfatgruppen nederst,
 * i samme stilling som glyseraldehyd-3-fosfat. Da står C3 øverst.
 */
const chainTopDown = (id: Id) =>
  id === 'dihydroxyacetone-phosphate' ? ['C3', 'C2', 'C1'] : ['C1', 'C2', 'C3']

/**
 * Hvilket karbon i heksosen (glukose og fruktose har samme nummerering) hvert karbon
 * stammer fra, for de stoffene der det er entydig. Aldolase deler fruktose-1,6-bisfosfat
 * mellom C3 og C4: C1–C3 blir dihydroksyacetonfosfat, C4–C6 glyseraldehyd-3-fosfat
 * (forelesningens figur av aldolase-trinnet nummererer produktene slik). Fra
 * 1,3-bisfosfoglyserat og utover kan molekylet komme fra begge halvdeler, så der er
 * opphavet ikke oppgitt.
 */
const ORIGINS: Partial<Record<Id, Record<string, string>>> = {
  glucose: { C1: '1', C2: '2', C3: '3', C4: '4', C5: '5', C6: '6' },
  'glucose-6-phosphate': { C1: '1', C2: '2', C3: '3', C4: '4', C5: '5', C6: '6' },
  'fructose-6-phosphate': { C1: '1', C2: '2', C3: '3', C4: '4', C5: '5', C6: '6' },
  'fructose-1-6-bisphosphate': { C1: '1', C2: '2', C3: '3', C4: '4', C5: '5', C6: '6' },
  'dihydroxyacetone-phosphate': { C1: '1', C2: '2', C3: '3' },
  'glyceraldehyde-3-phosphate': { C1: '4', C2: '5', C3: '6' },
}

type Index = ReturnType<typeof indexStructure>

const carbonNumber = (atom: { id: string; label?: string }) => atom.label ?? `?${atom.id}`

/** Typen oksygen sett fra karbonet det sitter på (se CARBONS). */
function oxygenKind(index: Index, inRing: ReadonlySet<string>, id: string, order: number) {
  const atom = index.atoms.get(id)!
  if (order === 2) return '=O'
  if (atom.charge === -1) return 'O-'
  if (inRing.has(id)) return 'Oring'
  if (index.neighbours.get(id)!.some((n) => n.atom.el === 'P')) return 'OP'
  return implicitHydrogens(index, id) === 1 ? 'OH' : 'O?'
}

/** Karbonnummer → det som sitter på karbonet, i samme form som CARBONS. */
function carbonSignature(structure: Structure): Record<string, string[]> {
  const index = indexStructure(structure)
  const inRing = new Set(ringAtoms(structure))
  const signature: Record<string, string[]> = {}
  for (const atom of structure.atoms) {
    if (atom.el !== 'C') continue
    const tokens: string[] = []
    let hydrogens = Math.max(implicitHydrogens(index, atom.id), 0)
    for (const n of index.neighbours.get(atom.id)!) {
      if (n.atom.el === 'H') hydrogens += 1
      else if (n.atom.el === 'C')
        tokens.push(`${n.bond.order === 2 ? '=' : ''}C${carbonNumber(n.atom)}`)
      else if (n.atom.el === 'O') tokens.push(oxygenKind(index, inRing, n.atom.id, n.bond.order))
      else tokens.push(n.atom.el)
    }
    if (hydrogens > 0) tokens.push(`H${hydrogens}`)
    signature[carbonNumber(atom)] = tokens.sort()
  }
  return signature
}

const sortedSignature = (signature: Record<string, string[]>) =>
  Object.fromEntries(Object.entries(signature).map(([n, tokens]) => [n, [...tokens].sort()]))

/** Kopi der noen karboner har byttet nummer (id, label og c-tagg), uten at tegningen endres. */
function renumbered(structure: Structure, swap: Record<string, string>): Structure {
  const name = (id: string) => swap[id] ?? id
  return {
    ...structure,
    atoms: structure.atoms.map((atom) =>
      swap[atom.id]
        ? {
            ...atom,
            id: name(atom.id),
            label: name(atom.id).slice(1),
            tags: atom.tags.map((tag) => (/^c\d$/.test(tag) ? `c${name(atom.id).slice(1)}` : tag)),
          }
        : atom,
    ),
    bonds: structure.bonds.map((bond) => ({ ...bond, a: name(bond.a), b: name(bond.b) })),
  }
}

type CarbonClass = 'carbonyl' | 'carboxylate' | 'acyl' | null

/** Karbonylgruppens type: aldehyd/keton, karboksylat eller acylgruppen i et acylfosfat. */
function carbonClass(index: Index, id: string): CarbonClass {
  const oxygens = index.neighbours.get(id)!.filter((n) => n.atom.el === 'O')
  if (oxygens.filter((n) => n.bond.order === 2).length !== 1) return null
  const single = oxygens.filter((n) => n.bond.order === 1)
  if (single.length === 0) return 'carbonyl'
  if (single.some((n) => n.atom.charge === -1)) return 'carboxylate'
  if (single.some((n) => index.neighbours.get(n.atom.id)!.some((m) => m.atom.el === 'P')))
    return 'acyl'
  return null
}

const bondKey = (a: string, b: string) => [a, b].sort().join('–')

/**
 * Taggene hvert atom og hver binding skal ha, regnet ut fra strukturen etter ordforrådet i
 * src/structure/schema.ts. Slik kan ikke en utheving kalle acylfosfatet en ester, eller
 * «phosphate-6» ligge på feil karbon.
 */
function expectedTags(structure: Structure) {
  const index = indexStructure(structure)
  const inRing = new Set(ringAtoms(structure))
  const atoms = new Map<string, string[]>()
  const bonds = new Map<string, string[]>()
  const carbons = (id: string) => index.neighbours.get(id)!.filter((n) => n.atom.el === 'C')
  const oxygens = (id: string) => index.neighbours.get(id)!.filter((n) => n.atom.el === 'O')
  const isAnomeric = (id: string) => inRing.has(id) && oxygens(id).length === 2
  /** Karbonet fosfatgruppen rundt dette P-atomet sitter på. */
  const phosphateCarbon = (pId: string) => {
    const group = index.groupOf.get(pId)!
    return carbons(group.anchor)[0].atom
  }
  /** Bindingen fra et karbon til oksygenet som bærer fosfatgruppen. */
  const phosphateLink = (carbonId: string) => {
    if (carbonClass(index, carbonId) === 'acyl') return 'acyl-phosphate'
    if (carbons(carbonId).some((n) => n.bond.order === 2)) return 'enol-phosphate'
    return 'ester'
  }

  for (const atom of structure.atoms) {
    const tags: string[] = []
    const around = index.neighbours.get(atom.id)!
    if (atom.el === 'C') {
      tags.push(`c${carbonNumber(atom)}`)
      if (isAnomeric(atom.id)) tags.push('anomeric')
      const kind = carbonClass(index, atom.id)
      if (kind) tags.push(kind)
      const hydrogens =
        implicitHydrogens(index, atom.id) + around.filter((n) => n.atom.el === 'H').length
      if (hydrogens === 3) tags.push('methyl')
    } else if (atom.el === 'H') {
      tags.push(`h${carbonNumber(around[0].atom)}`)
    } else if (atom.el === 'P') {
      tags.push('phosphate', `phosphate-${carbonNumber(phosphateCarbon(atom.id))}`)
    } else if (atom.el === 'O') {
      const onCarbons = carbons(atom.id)
      const phosphorus = around.find((n) => n.atom.el === 'P')
      if (onCarbons.length === 0) {
        // Ytre oksygen i en fosfatgruppe.
        tags.push('phosphate', `phosphate-${carbonNumber(phosphateCarbon(phosphorus!.atom.id))}`)
      } else if (inRing.has(atom.id)) {
        // Ringoksygenet er hydroksyl-oksygenet på det høyest nummererte av de to karbonene.
        const highest = Math.max(...onCarbons.map((n) => Number(n.atom.label)))
        tags.push(`o${highest}`, 'ring-oxygen')
      } else {
        const carbon = onCarbons[0]
        tags.push(`o${carbonNumber(carbon.atom)}`)
        if (phosphorus) tags.push(phosphateLink(carbon.atom.id))
        else if (carbon.bond.order === 2 || atom.charge === -1)
          tags.push(carbonClass(index, carbon.atom.id) ?? 'ukjent-karbonyl')
        else {
          tags.push('hydroxyl')
          if (isAnomeric(carbon.atom.id)) tags.push('anomeric')
        }
      }
    }
    atoms.set(atom.id, tags.sort())
  }

  for (const bond of structure.bonds) {
    const a = index.atoms.get(bond.a)!
    const b = index.atoms.get(bond.b)!
    const tags: string[] = []
    const [carbon, other] = a.el === 'C' ? [a, b] : [b, a]
    if (a.el === 'C' && b.el === 'C') {
      if (bond.order === 2) tags.push('enol')
    } else if (carbon.el === 'C' && other.el === 'O') {
      const kind = carbonClass(index, carbon.id)
      const toPhosphate = index.anchorOf.has(other.id)
      if (toPhosphate && kind === 'acyl') tags.push('acyl-phosphate')
      else if (kind && (bond.order === 2 || other.charge === -1)) tags.push(kind)
    } else if (a.el !== 'C' && b.el !== 'C' && (a.el === 'P' || b.el === 'P')) {
      const [phosphorus, oxygen] = a.el === 'P' ? [a, b] : [b, a]
      if (index.anchorOf.has(oxygen.id))
        tags.push(`phosphate-${carbonNumber(phosphateCarbon(phosphorus.id))}`)
    }
    bonds.set(bondKey(bond.a, bond.b), tags.sort())
  }
  return { atoms, bonds }
}

/**
 * Tagger som hører til ett bestemt reaksjonstrinn utenfor glykolysen (C1 i pyruvat går som
 * CO₂ i PDH-komplekset). De kan ikke regnes ut fra strukturen og kontrolleres atom for atom
 * i tests/structures-more.test.ts.
 */
const REACTION_TAGS = new Set(['leaves-as-co2'])
const structural = (tags: readonly string[]) => tags.filter((tag) => !REACTION_TAGS.has(tag)).sort()

const actualTags = (structure: Structure) => ({
  atoms: new Map(structure.atoms.map((atom) => [atom.id, structural(atom.tags)])),
  bonds: new Map(structure.bonds.map((bond) => [bondKey(bond.a, bond.b), structural(bond.tags)])),
})

/**
 * Anomeren og D/L-formen lest rett av en Haworth-tegning: ringen ligger med det anomere
 * karbonet til høyre og ringoksygenet bak (øverst). Da er sukkeret D når CH₂-gruppen på
 * karbonet ved ringoksygenet peker opp, og α når OH på det anomere karbonet peker motsatt
 * vei av denne gruppen.
 */
function haworthForm(structure: Structure): { series: 'D' | 'L'; anomer: 'α' | 'β' } {
  const index = indexStructure(structure)
  const ring = ringAtoms(structure)
  const inRing = new Set(ring)
  const at = (id: string) => index.atoms.get(id)!
  const centre = {
    x: ring.reduce((sum, id) => sum + at(id).x, 0) / ring.length,
    y: ring.reduce((sum, id) => sum + at(id).y, 0) / ring.length,
  }
  const ringOxygen = at(ring.find((id) => at(id).el === 'O')!)
  const beside = index.neighbours.get(ringOxygen.id)!.map((n) => n.atom)
  const isAnomeric = (id: string) =>
    index.neighbours.get(id)!.filter((n) => n.atom.el === 'O').length === 2
  const anomeric = beside.find((atom) => isAnomeric(atom.id))!
  const last = beside.find((atom) => !isAnomeric(atom.id))!
  if (!(anomeric.x > centre.x && ringOxygen.y < centre.y && last.x < anomeric.x)) {
    throw new Error(`${structure.id}: ringen ligger ikke i standardstilling`)
  }
  const side = (from: { id: string; y: number }, el: 'C' | 'O') => {
    const out = index.neighbours
      .get(from.id)!
      .find((n) => !inRing.has(n.atom.id) && n.atom.el === el)!
    return Math.sign(out.atom.y - from.y)
  }
  const tail = side(last, 'C')
  return { series: tail < 0 ? 'D' : 'L', anomer: side(anomeric, 'O') === tail ? 'β' : 'α' }
}

/** D eller L lest av et Fischer-kryss med C1 øverst: D når oksygenet på C2 står til høyre. */
function fischerSeries(structure: Structure): 'D' | 'L' {
  const index = indexStructure(structure)
  const centre = index.atoms.get(fischerCentres(structure)[0])!
  const oxygen = index.neighbours.get(centre.id)!.find((n) => n.atom.el === 'O')!
  return oxygen.atom.x > centre.x ? 'D' : 'L'
}

/** Speiler alt som henger vannrett på C2 om karbonkjeden (bytter side på H og OH/O–fosfat). */
function mirroredAtC2(structure: Structure): Structure {
  const index = indexStructure(structure)
  const [axis] = position(structure, 'C2')
  const chain = new Set(structure.atoms.filter((atom) => atom.el === 'C').map((atom) => atom.id))
  const arm = new Set<string>()
  const queue = index.neighbours
    .get('C2')!
    .filter((n) => !chain.has(n.atom.id))
    .map((n) => n.atom.id)
  while (queue.length > 0) {
    const id = queue.pop()!
    if (arm.has(id) || chain.has(id)) continue
    arm.add(id)
    for (const n of index.neighbours.get(id)!) queue.push(n.atom.id)
  }
  const positions: Record<string, [number, number]> = {}
  for (const id of arm) {
    const [x, y] = position(structure, id)
    positions[id] = [2 * axis - x, y]
  }
  return moved(structure, positions)
}

/* ---------- tester ---------- */

describe('fasiten (structures/reference.yaml)', () => {
  test('har alle tolv stoffene', () => {
    expect([...reference.keys()]).toEqual([...IDS])
  })

  test('RDKit regner ut samme InChI og InChIKey som PubChem fra SMILES', () => {
    for (const entry of reference.values()) {
      for (const record of [entry.pubchem, ...entry.alternates]) {
        const { inchi, key } = inchiOf(record.smiles)
        expect(inchi, `${entry.id} CID ${record.cid}`).toBe(record.inchi)
        expect(key, `${entry.id} CID ${record.cid}`).toBe(record.inchiKey)
      }
    }
  })

  test('den fysiologiske formen er hovedposten minus protoner', () => {
    for (const entry of reference.values()) {
      const { inchi, key } = inchiOf(entry.physiological.smiles)
      expect(withoutProtonLayer(inchi), entry.id).toBe(entry.pubchem.inchi)
      expect(key.slice(0, 25), entry.id).toBe(entry.pubchem.inchiKey.slice(0, 25))
      expect(key.at(-1), entry.id).toBe(protonationFlag(entry.physiological.charge))
    }
  })

  test('sukkerne har en ringform å kontrollere tegningen mot', () => {
    for (const id of IDS.slice(0, 4)) {
      const entry = referenceFor(id)
      expect(entry.ringForm, id).toBeDefined()
      const record = drawnRecord(entry)
      expect(stereoLayer(record.inchi), id).not.toContain('?')
      expect(record.inchiKey.slice(0, 14), id).toBe(entry.pubchem.inchiKey.slice(0, 14))
    }
  })
})

describe('strukturfilene', () => {
  test('lastes uten feil', () => {
    expect(loadStructures().problems).toEqual([])
  })

  test('finnes for alle tolv stoffene, og bare for kjente metabolitter', () => {
    // Tegningene som kom etter glykolysen kontrolleres i tests/structures-more.test.ts.
    const drawn = Object.keys(loadStructures().structures).sort()
    expect(drawn).toEqual(expect.arrayContaining([...IDS]))
    const metabolites = new Set(
      (parse(metabolitesRaw) as { id: string }[]).map((metabolite) => metabolite.id),
    )
    for (const id of IDS) expect(metabolites.has(id), `${id} i content/metabolites.yaml`).toBe(true)
  })

  test('lasteren avviser gale filer i stedet for å tegne dem', () => {
    const good = `id: x\nprojection: skeletal\ndrawnAs: test\natoms:\n  - { id: C1, el: C, x: 0, y: 0 }\n`
    expect(buildStructures({ '/structures/x.yaml': good }).problems).toEqual([])
    expect(buildStructures({ '/structures/y.yaml': good }).problems).toHaveLength(1)
    expect(buildStructures({ '/structures/x.yaml': good + 'ukjent: 1\n' }).problems).toHaveLength(1)
    expect(buildStructures({ '/structures/x.yaml': 'id: [x' }).problems).toHaveLength(1)
    const pentavalent =
      good +
      `  - { id: O1, el: O, x: 1, y: 0 }\n  - { id: O2, el: O, x: -1, y: 0 }\n  - { id: O3, el: O, x: 0, y: 1 }\n` +
      `bonds:\n  - { a: C1, b: O1, order: 2 }\n  - { a: C1, b: O2, order: 2 }\n  - { a: C1, b: O3 }\n`
    const result = buildStructures({ '/structures/x.yaml': pentavalent })
    expect(result.structures).toEqual({})
    expect(result.problems[0].message).toContain('høyst 4')
  })
})

describe.each(IDS)('%s', (id) => {
  test('er merket som utkast', () => {
    expect(structureFor(id).review.status).toBe('draft')
  })

  test('har gyldige valenser og komplette fosfatgrupper', () => {
    const structure = structureFor(id)
    expect(checkChemistry(structure)).toEqual([])

    const phosphorus = structure.atoms.filter((atom) => atom.el === 'P')
    expect(structure.groups).toHaveLength(phosphorus.length)
    const index = indexStructure(structure)
    for (const group of structure.groups) {
      const outer = group.atoms.slice(1).map((atomId) => index.atoms.get(atomId)!)
      // Fysiologisk form: dianion, én P=O og to O⁻.
      expect(outer.map((atom) => atom.charge).sort(), group.id).toEqual([-1, -1, 0])
      expect(index.atoms.get(group.anchor)!.charge, group.id).toBe(0)
    }
  })

  test('summeformel og ladning stemmer med fysiologisk form og med PubChem', () => {
    const structure = structureFor(id)
    const entry = referenceFor(id)
    const charge = netCharge(structure)
    expect(molecularFormula(structure)).toBe(entry.physiological.formula)
    expect(charge).toBe(entry.physiological.charge)

    // Legg protonene tilbake: da skal formelen være PubChems nøytrale post.
    const counts = elementCounts(structure)
    counts.H = (counts.H ?? 0) - charge
    expect(hillFormula(counts)).toBe(entry.pubchem.formula)
    expect(hillFormula(counts)).toBe(drawnRecord(entry).formula)
  })

  test('InChI og InChIKey er lik PubChem, med stereokjemi', () => {
    const structure = structureFor(id)
    const entry = referenceFor(id)
    const record = drawnRecord(entry)
    const charge = netCharge(structure)

    // Fullt protonert: skal være nøyaktig PubChem-posten.
    const neutral = inchiOf(toMolfile(structure, { neutralise: true }))
    expect(neutral.inchi).toBe(record.inchi)
    expect(neutral.key).toBe(record.inchiKey)

    // Slik det er tegnet (anion): samme InChI med protonlag, samme nøkkel bortsett fra
    // siste tegn, som angir antall protoner som er fjernet.
    const drawn = inchiOf(toMolfile(structure))
    expect(withoutProtonLayer(drawn.inchi)).toBe(record.inchi)
    expect(drawn.inchi.includes('/p')).toBe(charge !== 0)
    if (charge !== 0) expect(drawn.inchi).toMatch(new RegExp(`/p${charge}(/|$)`))
    expect(drawn.key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(drawn.key.slice(15, 25)).toBe(record.inchiKey.slice(15, 25))
    expect(drawn.key.at(-1)).toBe(protonationFlag(charge))

    // Bindingene (første blokk i nøkkelen) er de samme som i hovedposten.
    expect(drawn.key.slice(0, 14)).toBe(entry.pubchem.inchiKey.slice(0, 14))

    // Alle stereosentre er definert, ingen er udefinert («?»).
    const centres = stereoLayer(drawn.inchi)
    expect(centres).not.toContain('?')
    expect(centres === '' ? 0 : centres.split(',').length).toBe(STEREOCENTRES[id])

    // Der PubChem har en egen post for anionet, skal tegningen være nøyaktig den.
    const anion = entry.alternates.find((a) => a.form === 'anion')
    if (anion) {
      expect(drawn.inchi).toBe(anion.inchi)
      expect(drawn.key).toBe(anion.inchiKey)
      expect(charge).toBe(anion.charge)
    }
  })

  test('projeksjonen er tegnet etter regelen', () => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    if (structure.projection === 'haworth') {
      const ring = ringAtoms(structure)
      expect(ring.length).toBeGreaterThanOrEqual(5)
      const inRing = new Set(ring)
      for (const ringId of ring) {
        const atom = index.atoms.get(ringId)!
        const outside = index.neighbours.get(ringId)!.filter((n) => !inRing.has(n.atom.id))
        // Substituenter står rett opp eller rett ned, og aldri to på samme side.
        for (const n of outside) {
          expect(
            Math.abs(n.atom.x - atom.x),
            `${n.atom.id} rett over/under ${ringId}`,
          ).toBeLessThan(0.01)
          expect(Math.abs(n.atom.y - atom.y)).toBeGreaterThan(0.5)
        }
        if (outside.length === 2) {
          const [first, second] = outside.map((n) => Math.sign(n.atom.y - atom.y))
          expect(first, `${ringId} har to substituenter på samme side`).toBe(-second)
        }
      }
      // Perspektivstrekene ligger på forkanten (nederst i tegningen).
      const centreY =
        ring.reduce((sum, ringId) => sum + index.atoms.get(ringId)!.y, 0) / ring.length
      const front = structure.bonds.filter((bond) => bond.perspective)
      expect(front).toHaveLength(3)
      for (const bond of front) expect(index.atoms.get(bond.b)!.y).toBeGreaterThan(centreY)
    } else {
      expect(ringAtoms(structure)).toEqual([])
      // Karbonkjeden står loddrett, med C1 øverst (unntatt DHAP, se CHAIN_TOP_DOWN).
      const chain = structure.atoms.filter((atom) => atom.el === 'C').sort((a, b) => a.y - b.y)
      expect(chain.map((atom) => atom.id)).toEqual(chainTopDown(id))
      expect(new Set(chain.map((atom) => atom.x)).size).toBe(1)
      expect(new Set(chain.map((atom) => atom.y)).size).toBe(3)
      expect(fischerCentres(structure)).toHaveLength(STEREOCENTRES[id])
    }
  })

  test('karbonene er nummerert', () => {
    const carbons = structureFor(id).atoms.filter((atom) => atom.el === 'C')
    expect(carbons.map((atom) => atom.label).sort()).toEqual(
      carbons.map((_, i) => String(i + 1)).sort(),
    )
    for (const atom of carbons) {
      expect(atom.id).toBe(`C${atom.label}`)
      expect(atom.tags).toContain(`c${atom.label}`)
    }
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
      expect(length, `${bond.a}–${bond.b}`).toBeLessThanOrEqual(1.5)
    }
  })
})

describe('motprøver: en feiltegnet struktur blir oppdaget', () => {
  test('glukose med OH på C1 opp er β-D-glukose, ikke α', () => {
    const glucose = structureFor('glucose')
    const [x, y] = position(glucose, 'C1')
    const flipped = moved(glucose, { O1: [x, y - 0.95] })
    const entry = referenceFor('glucose')
    const { key } = inchiOf(toMolfile(flipped))
    expect(key).toBe(alternate(entry, 'beta-anomer').inchiKey)
    expect(key).not.toBe(alternate(entry, 'alpha-anomer').inchiKey)
  })

  test('glukose med OH på C4 opp er ikke glukose (det er galaktose)', () => {
    const glucose = structureFor('glucose')
    const [x, y] = position(glucose, 'C4')
    const { key } = inchiOf(toMolfile(moved(glucose, { O4: [x, y - 0.95] })))
    const record = drawnRecord(referenceFor('glucose'))
    expect(key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(key).not.toBe(record.inchiKey)
  })

  test.each(['fructose-6-phosphate', 'fructose-1-6-bisphosphate'] as const)(
    '%s med C1 ned og OH opp på C2 er β-anomeren',
    (id) => {
      const fructose = structureFor(id)
      const entry = referenceFor(id)
      const c1 = position(fructose, 'C1')
      const o2 = position(fructose, 'O2')
      // Speil hele C1-armen og OH-gruppen om C2.
      const [, y2] = position(fructose, 'C2')
      const index = indexStructure(fructose)
      const arm = new Set(['C1'])
      const queue = ['C1']
      while (queue.length > 0) {
        for (const n of index.neighbours.get(queue.pop()!)!) {
          if (n.atom.id !== 'C2' && !arm.has(n.atom.id)) {
            arm.add(n.atom.id)
            queue.push(n.atom.id)
          }
        }
      }
      const positions: Record<string, [number, number]> = { O2: [o2[0], 2 * y2 - o2[1]] }
      for (const atomId of arm) {
        const [x, y] = position(fructose, atomId)
        positions[atomId] = [x, y + 2 * (y2 - c1[1])]
      }
      const { key } = inchiOf(toMolfile(moved(fructose, positions)))
      expect(key.slice(0, 25)).toBe(alternate(entry, 'beta-anomer').inchiKey.slice(0, 25))
      expect(key.slice(0, 25)).not.toBe(alternate(entry, 'alpha-anomer').inchiKey.slice(0, 25))
    },
  )

  test.each([
    'glyceraldehyde-3-phosphate',
    '1-3-bisphosphoglycerate',
    '3-phosphoglycerate',
    '2-phosphoglycerate',
    'lactate',
  ] as const)('%s med H og O byttet om på C2 er speilbildet', (id) => {
    const structure = structureFor(id)
    const record = referenceFor(id).pubchem
    const drawn = inchiOf(toMolfile(structure, { neutralise: true }))
    const { inchi, key } = inchiOf(toMolfile(mirroredAtC2(structure), { neutralise: true }))
    expect(key.slice(0, 14)).toBe(record.inchiKey.slice(0, 14))
    expect(key).not.toBe(record.inchiKey)
    // Samme stereosenter, motsatt fortegn: bare /m-laget er forskjellig.
    expect(stereoLayer(inchi)).toBe(stereoLayer(drawn.inchi))
    const swapSign = (text: string) =>
      text.replace(/\/m([01])\//, (_, m: string) => `/m${m === '0' ? '1' : '0'}/`)
    expect(inchi).not.toBe(drawn.inchi)
    expect(swapSign(inchi)).toBe(drawn.inchi)
    expect(fischerSeries(mirroredAtC2(structure))).not.toBe(fischerSeries(structure))
  })

  test('fosfat på feil karbon gir en annen forbindelse', () => {
    // 3-fosfoglyserat og 2-fosfoglyserat har samme summeformel, men ulik InChIKey.
    const three = inchiOf(toMolfile(structureFor('3-phosphoglycerate')))
    const two = inchiOf(toMolfile(structureFor('2-phosphoglycerate')))
    expect(molecularFormula(structureFor('3-phosphoglycerate'))).toBe(
      molecularFormula(structureFor('2-phosphoglycerate')),
    )
    expect(three.key.slice(0, 14)).not.toBe(two.key.slice(0, 14))
  })
})

describe.each(IDS)('nummerering, undertittel og tagger: %s', (id) => {
  test('hvert karbonnummer sitter på riktig karbon', () => {
    const structure = structureFor(id)
    expect(carbonSignature(structure)).toEqual(sortedSignature(CARBONS[id]))
    // Nummereringen følger kjeden: karbon n er bundet til karbon n + 1.
    const index = indexStructure(structure)
    const carbons = structure.atoms.filter((atom) => atom.el === 'C')
    for (let n = 1; n < carbons.length; n++) {
      const next = index.neighbours.get(`C${n}`)!.map((neighbour) => neighbour.atom.id)
      expect(next, `C${n}–C${n + 1}`).toContain(`C${n + 1}`)
    }
  })

  test('fosfatgruppene heter etter karbonet de sitter på', () => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    for (const group of structure.groups) {
      const carbon = index.neighbours.get(group.anchor)!.find((n) => n.atom.el === 'C')!.atom
      expect(group.id).toBe(`p${carbon.label}`)
      // «O1b» i 1,3-bisfosfoglyserat: C1 har to oksygener, a og b.
      expect(group.anchor).toMatch(new RegExp(`^O${carbon.label}[a-z]?$`))
      expect(group.atoms[0]).toBe(`P${carbon.label}`)
    }
  })

  test('taggene følger ordforrådet og sitter på riktige atomer', () => {
    const structure = structureFor(id)
    const expected = expectedTags(structure)
    const actual = actualTags(structure)
    expect(Object.fromEntries(actual.atoms)).toEqual(Object.fromEntries(expected.atoms))
    expect(Object.fromEntries(actual.bonds)).toEqual(Object.fromEntries(expected.bonds))
  })

  test('undertittelen (drawnAs) sier det samme som tegningen', () => {
    const structure = structureFor(id)
    const entry = referenceFor(id)
    const text = structure.drawnAs
    if (structure.projection === 'haworth') {
      const form = haworthForm(structure)
      expect(entry.ringForm).toBe(form.anomer === 'α' ? 'alpha-anomer' : 'beta-anomer')
      expect(text).toContain(form.anomer)
      expect(text).not.toContain(form.anomer === 'α' ? 'β' : 'α')
      expect(text).toContain(`${form.series}-`)
      expect(text).not.toContain(form.series === 'D' ? 'L-' : 'D-')
      expect(text).toContain(ringAtoms(structure).length === 6 ? 'pyranose' : 'furanose')
      expect(text).toContain('Haworth')
      // Avviket mellom tegnet anomer og løsningens blanding skal stå i notatet.
      expect(structure.note ?? '').toMatch(/α- og β-anomer/)
    } else {
      expect(text).not.toMatch(/[αβ]/)
      if (STEREOCENTRES[id] > 0) {
        const series = fischerSeries(structure)
        expect(text).toContain(`${series}-`)
        expect(text).not.toContain(series === 'D' ? 'L-' : 'D-')
        expect(text).toContain('Fischer')
      } else {
        expect(text).not.toMatch(/\b[DL]-/)
        expect(text).not.toContain('Fischer')
      }
    }
  })

  test('opphavsnumrene (origin) følger karbonene gjennom aldolase-trinnet', () => {
    const structure = structureFor(id)
    const origins = Object.fromEntries(
      structure.atoms.filter((atom) => atom.origin).map((atom) => [atom.id, atom.origin]),
    )
    expect(origins).toEqual(ORIGINS[id] ?? {})
  })
})

describe('motprøver: det InChI ikke ser', () => {
  test('glukose nummerert baklengs i ringen har samme InChIKey, men blir avvist', () => {
    const glucose = structureFor('glucose')
    const wrong = renumbered(glucose, { C1: 'C5', C5: 'C1', C2: 'C4', C4: 'C2' })
    expect(checkChemistry(wrong)).toEqual([])
    expect(inchiOf(toMolfile(wrong)).key).toBe(inchiOf(toMolfile(glucose)).key)
    expect(carbonSignature(wrong)).not.toEqual(sortedSignature(CARBONS.glucose))
  })

  test('dihydroksyacetonfosfat med fosfat på «C3» er samme stoff, men feil nummerert', () => {
    const dhap = structureFor('dihydroxyacetone-phosphate')
    const wrong = renumbered(dhap, { C1: 'C3', C3: 'C1' })
    expect(inchiOf(toMolfile(wrong)).key).toBe(inchiOf(toMolfile(dhap)).key)
    expect(carbonSignature(wrong)).not.toEqual(
      sortedSignature(CARBONS['dihydroxyacetone-phosphate']),
    )
  })

  test('en feil tagg blir oppdaget', () => {
    const bpg = structureFor('1-3-bisphosphoglycerate')
    // Acylfosfatet kalt «ester», slik det sto i første utkast.
    const wrong: Structure = {
      ...bpg,
      atoms: bpg.atoms.map((atom) =>
        atom.id === 'O1b' ? { ...atom, tags: ['o1', 'ester'] } : atom,
      ),
    }
    expect(Object.fromEntries(actualTags(wrong).atoms)).not.toEqual(
      Object.fromEntries(expectedTags(wrong).atoms),
    )
    // Fosfatgruppen på C6 merket som om den satt på C1.
    const g6p = structureFor('glucose-6-phosphate')
    const misplaced: Structure = {
      ...g6p,
      atoms: g6p.atoms.map((atom) => ({
        ...atom,
        tags: atom.tags.map((tag) => (tag === 'phosphate-6' ? 'phosphate-1' : tag)),
      })),
    }
    expect(Object.fromEntries(actualTags(misplaced).atoms)).not.toEqual(
      Object.fromEntries(expectedTags(misplaced).atoms),
    )
  })

  test('en tegning snudd til β leses som β, så undertittelen «α» ville blitt avvist', () => {
    const glucose = structureFor('glucose')
    expect(haworthForm(glucose)).toEqual({ series: 'D', anomer: 'α' })
    const [x, y] = position(glucose, 'C1')
    expect(haworthForm(moved(glucose, { O1: [x, y - 0.95] })).anomer).toBe('β')

    const fructose = structureFor('fructose-6-phosphate')
    expect(haworthForm(fructose)).toEqual({ series: 'D', anomer: 'α' })
    const [, y2] = position(fructose, 'C2')
    const [ox, oy] = position(fructose, 'O2')
    const [cx, cy] = position(fructose, 'C1')
    const [hx, hy] = position(fructose, 'O1')
    const flipped = moved(fructose, {
      O2: [ox, 2 * y2 - oy],
      C1: [cx, 2 * y2 - cy],
      O1: [hx, 2 * y2 - hy],
    })
    expect(haworthForm(flipped).anomer).toBe('β')
  })

  test('karbonene i triosene går opp mot heksosen', () => {
    const origin = (id: Id) =>
      structureFor(id)
        .atoms.filter((atom) => atom.el === 'C')
        .map((atom) => atom.origin)
    const halves = [
      ...origin('dihydroxyacetone-phosphate'),
      ...origin('glyceraldehyde-3-phosphate'),
    ]
    expect([...halves].sort()).toEqual(['1', '2', '3', '4', '5', '6'])

    // Karbonene som bærer fosfat i fruktose-1,6-bisfosfat (1 og 6) bærer fosfat i triosene også,
    // og ketogruppen (C2) og det karbonet som blir aldehyd (C4) havner riktig.
    const carrying = (id: Id, token: string) => {
      const structure = structureFor(id)
      const signature = carbonSignature(structure)
      return structure.atoms
        .filter((atom) => atom.el === 'C' && signature[atom.label!].includes(token))
        .map((atom) => atom.origin)
        .sort()
    }
    expect(carrying('fructose-1-6-bisphosphate', 'OP')).toEqual(['1', '6'])
    expect(carrying('dihydroxyacetone-phosphate', 'OP')).toEqual(['1'])
    expect(carrying('glyceraldehyde-3-phosphate', 'OP')).toEqual(['6'])
    expect(carrying('dihydroxyacetone-phosphate', '=O')).toEqual(['2'])
    expect(carrying('glyceraldehyde-3-phosphate', '=O')).toEqual(['4'])
  })
})

/* ---------- tegningen ---------- */

const RENDER_VARIANTS: { name: string; options: StructureRenderOptions }[] = [
  { name: 'alle atomer', options: {} },
  { name: 'alle atomer med nummer', options: { showNumbers: true } },
  { name: 'opphavsnumre', options: { showNumbers: true, numbering: 'origin' } },
  {
    name: 'opphavsnumre, forkortet fosfat',
    options: { showNumbers: true, numbering: 'origin', compactPhosphate: true },
  },
  { name: 'forkortet fosfat', options: { compactPhosphate: true, showNumbers: true } },
  {
    name: 'fosfat som symbol',
    options: { compactPhosphate: true, phosphateStyle: 'symbol', showNumbers: true },
  },
]

const overlaps = (a: Box, b: Box, slack: number) =>
  a.x + slack < b.x + b.width &&
  b.x + slack < a.x + a.width &&
  a.y + slack < b.y + b.height &&
  b.y + slack < a.y + a.height

/** Sant hvis linjestykket går gjennom boksen (krympet med `slack`). */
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

describe.each(IDS)('tegningen av %s', (id) => {
  test.each(RENDER_VARIANTS)(
    '$name: ingenting overlapper, og alt ligger i boksen',
    ({ options }) => {
      const geometry = layoutStructure(structureFor(id), options)
      const { box } = geometry

      for (const text of geometry.texts) {
        for (const value of [text.x, text.y, text.size, text.box.x, text.box.y]) {
          expect(Number.isFinite(value)).toBe(true)
        }
        expect(text.box.x).toBeGreaterThanOrEqual(box.x)
        expect(text.box.y).toBeGreaterThanOrEqual(box.y)
        expect(text.box.x + text.box.width).toBeLessThanOrEqual(box.x + box.width)
        expect(text.box.y + text.box.height).toBeLessThanOrEqual(box.y + box.height)
      }
      for (const line of geometry.lines) {
        for (const value of [line.x1, line.y1, line.x2, line.y2]) {
          expect(Number.isFinite(value)).toBe(true)
        }
        for (const [x, y] of [
          [line.x1, line.y1],
          [line.x2, line.y2],
        ]) {
          expect(x).toBeGreaterThanOrEqual(box.x)
          expect(x).toBeLessThanOrEqual(box.x + box.width)
          expect(y).toBeGreaterThanOrEqual(box.y)
          expect(y).toBeLessThanOrEqual(box.y + box.height)
        }
      }

      // Ingen tekstbiter oppå hverandre.
      for (const [i, a] of geometry.texts.entries()) {
        for (const b of geometry.texts.slice(i + 1)) {
          expect(overlaps(a.box, b.box, 0.005), `«${a.text}» og «${b.text}»`).toBe(false)
        }
      }
      // Ingen strek gjennom en bokstav eller et tall.
      for (const line of geometry.lines) {
        for (const text of geometry.texts) {
          expect(crosses(line, text.box, 0.01), `strek gjennom «${text.text}»`).toBe(false)
        }
      }
    },
  )

  test('valgene styrer hva som tegnes', () => {
    const structure = structureFor(id)
    const count = (geometry: StructureGeometry, text: string) =>
      geometry.texts.filter((t) => t.text === text && t.kind !== 'number').length
    const phosphates = structure.groups.length
    const numbered = structure.atoms.filter((atom) => atom.label).length

    const full = layoutStructure(structure)
    expect(full.texts.filter((t) => t.kind === 'number')).toHaveLength(0)
    expect(count(full, 'P')).toBe(phosphates)
    expect(count(full, 'O')).toBe(structure.atoms.filter((atom) => atom.el === 'O').length)
    expect(full.halos).toHaveLength(0)
    expect(full.circles).toHaveLength(0)

    const numbers = layoutStructure(structure, { showNumbers: true })
    expect(numbers.texts.filter((t) => t.kind === 'number')).toHaveLength(numbered)

    // Forkortet: «OPO₃²⁻» = to O-biter per gruppe i stedet for fire.
    const compact = layoutStructure(structure, { compactPhosphate: true })
    expect(count(compact, 'P')).toBe(phosphates)
    expect(count(compact, 'O')).toBe(count(full, 'O') - 2 * phosphates)
    expect(compact.texts.filter((t) => t.text === '2−')).toHaveLength(phosphates)
    expect(compact.lines.length).toBe(full.lines.length - 5 * phosphates)

    const symbol = layoutStructure(structure, { compactPhosphate: true, phosphateStyle: 'symbol' })
    expect(symbol.circles).toHaveLength(phosphates)
    expect(symbol.texts.filter((t) => t.kind === 'symbol')).toHaveLength(phosphates)

    // Utheving: bare når det er bedt om det, og bare for tagger som finnes.
    const tag = structureTags(structure)[0]
    const lit = layoutStructure(structure, { highlightTags: [tag] })
    expect(lit.halos.length).toBeGreaterThan(0)
    expect(lit.texts.some((t) => t.highlight) || lit.lines.some((l) => l.highlight)).toBe(true)
    expect(layoutStructure(structure, { highlightTags: ['finnes-ikke'] }).halos).toHaveLength(0)

    // Målestokken er lineær.
    const big = layoutStructure(structure, { scale: 30 })
    expect(big.box.width).toBeCloseTo(full.box.width * 30, 1)
    expect(big.box.height).toBeCloseTo(full.box.height * 30, 1)
    expect(structureBox(structure, { scale: 30 })).toEqual(big.box)
  })
})

describe('karbonnumrene i tegningen', () => {
  const FISCHER = IDS.filter((id) => structureFor(id).projection === 'fischer')
  const numbersOf = (id: Id, options: StructureRenderOptions) => {
    const structure = structureFor(id)
    const index = indexStructure(structure)
    return layoutStructure(structure, { showNumbers: true, ...options })
      .texts.filter((t) => t.kind === 'number')
      .map((t) => {
        const atom = index.atoms.get(t.atom)!
        return {
          text: t.text,
          atom,
          dx: t.box.x + t.box.width / 2 - atom.x,
          dy: t.box.y + t.box.height / 2 - atom.y,
          right: t.box.x + t.box.width,
        }
      })
  }

  test('hvert nummer vet hvilket karbon det hører til', () => {
    for (const id of IDS) {
      for (const number of numbersOf(id, {})) {
        expect(number.atom.el).toBe('C')
        expect(number.text).toBe(number.atom.label)
      }
    }
  })

  test.each(FISCHER)('%s: numrene har fast plass tett ved sitt eget karbon', (id) => {
    const chain = structureFor(id).atoms.filter((atom) => atom.el === 'C')
    for (const variant of RENDER_VARIANTS) {
      for (const number of numbersOf(id, variant.options)) {
        const where = `${variant.name}: «${number.text}»`
        // Til venstre for kjeden, og aldri i mellomrommet under karbonet.
        expect(number.right, where).toBeLessThan(number.atom.x)
        expect(number.dy, where).toBeLessThanOrEqual(0.15)
        expect(number.dy, where).toBeGreaterThanOrEqual(-0.5)
        // Klart nærmere sitt eget karbon enn noe annet karbon i kjeden.
        const own = Math.hypot(number.dx, number.dy)
        for (const other of chain) {
          if (other.id === number.atom.id) continue
          const away = Math.hypot(
            number.atom.x + number.dx - other.x,
            number.atom.y + number.dy - other.y,
          )
          expect(away - own, `${where} mot ${other.id}`).toBeGreaterThan(0.25)
        }
      }
    }
  })

  test('samme karbon står likt nummerert i alle kjedene', () => {
    const round2 = (value: number) => Math.round(value * 100) / 100
    const slots = new Set<string>()
    const middle = new Set<string>()
    for (const id of FISCHER) {
      for (const number of numbersOf(id, {})) {
        const slot = `${round2(number.dx)},${round2(number.dy)}`
        slots.add(slot)
        if (number.atom.id === 'C2') middle.add(slot)
      }
    }
    // To faste plasser: oppe til venstre for C-en, eller rett til venstre når en binding
    // går skrått opp mot venstre. C2 står likt i alle åtte.
    expect(slots.size).toBe(2)
    expect(middle.size).toBe(1)
  })

  test('opphavsnumrene vises i parentes bare der de avviker fra molekylets egne', () => {
    const topDown = (id: Id, numbering: 'own' | 'origin') =>
      numbersOf(id, { numbering })
        .sort((a, b) => a.atom.y - b.atom.y)
        .map((number) => number.text)
    expect(topDown('glyceraldehyde-3-phosphate', 'own')).toEqual(['1', '2', '3'])
    expect(topDown('glyceraldehyde-3-phosphate', 'origin')).toEqual(['(4)', '(5)', '(6)'])
    // DHAP: CH₂OH (C3) øverst, fosfatkarbonet (C1) nederst, likt i begge nummereringer.
    expect(topDown('dihydroxyacetone-phosphate', 'own')).toEqual(['3', '2', '1'])
    expect(topDown('dihydroxyacetone-phosphate', 'origin')).toEqual(['3', '2', '1'])
    for (const id of IDS.slice(0, 4)) {
      expect(numbersOf(id, { numbering: 'origin' }).map((n) => n.text)).toEqual(
        numbersOf(id, {}).map((n) => n.text),
      )
    }
    // Etter glyseraldehyd-3-fosfat er opphavet ikke entydig, og ingen numre vises.
    for (const id of IDS.slice(6)) expect(numbersOf(id, { numbering: 'origin' })).toEqual([])
  })

  test('structureDetail slår av det som ikke er lesbart ved størrelsen', () => {
    expect(structureDetail(16)).toEqual({
      draw: false,
      compactPhosphate: true,
      showNumbers: false,
    })
    expect(structureDetail(20)).toEqual({ draw: true, compactPhosphate: true, showNumbers: false })
    expect(structureDetail(24)).toEqual({
      draw: true,
      compactPhosphate: false,
      showNumbers: false,
    })
    expect(structureDetail(28)).toEqual({ draw: true, compactPhosphate: false, showNumbers: true })
    // Karbonnumrene er minst 9 px høye i skrift når de vises.
    const number = layoutStructure(structureFor('glucose'), { scale: 28, showNumbers: true }).texts
    expect(number.find((t) => t.kind === 'number')!.size).toBeGreaterThanOrEqual(9)
  })
})

describe('tegnekoden', () => {
  test('uthever fosfatgruppen som legges på i første trinn', () => {
    const lit = layoutStructure(structureFor('glucose-6-phosphate'), {
      highlightTags: ['phosphate-6'],
    })
    // P og tre O med ladninger, pluss bindingen O6–P.
    expect(
      lit.texts
        .filter((t) => t.highlight)
        .map((t) => t.text)
        .sort(),
    ).toEqual(['O', 'O', 'O', 'P', '−', '−'].sort())
    expect(lit.lines.filter((l) => l.highlight)).toHaveLength(5)
    expect(structureTags(structureFor('glucose'))).not.toContain('phosphate-6')
  })

  test('H skrives på den ledige siden', () => {
    const texts = (id: string) =>
      layoutStructure(structureFor(id))
        .texts.slice()
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((t) => t.text)
        .join('')
    // Øverste linje i glukose er «HO–CH₂», i DHAP «H₂C–OH».
    expect(texts('glucose').startsWith('HOCH2')).toBe(true)
    expect(texts('lactate')).toContain('HOCH')
  })

  test('skeletal: kile og stiplet binding gir hvert sitt speilbilde', () => {
    const lactate = (stereo: 'wedge' | 'hash') =>
      Structure.parse({
        id: 'lactate',
        projection: 'skeletal',
        drawnAs: 'test',
        atoms: [
          { id: 'C1', el: 'C', x: 0.87, y: -0.5 },
          { id: 'O1a', el: 'O', x: 0.87, y: -1.5 },
          { id: 'O1b', el: 'O', x: 1.73, y: 0, charge: -1 },
          { id: 'C2', el: 'C', x: 0, y: 0 },
          { id: 'O2', el: 'O', x: 0, y: 1 },
          { id: 'C3', el: 'C', x: -0.87, y: -0.5 },
        ],
        bonds: [
          { a: 'C1', b: 'O1a', order: 2 },
          { a: 'C1', b: 'O1b' },
          { a: 'C1', b: 'C2' },
          { a: 'C2', b: 'O2', stereo },
          { a: 'C2', b: 'C3' },
        ],
      })
    const expected = alternate(referenceFor('lactate'), 'anion').inchiKey
    const keys = [inchiOf(toMolfile(lactate('wedge'))).key, inchiOf(toMolfile(lactate('hash'))).key]
    expect(keys[0]).not.toBe(keys[1])
    expect(keys.filter((key) => key === expected)).toHaveLength(1)
    expect(layoutStructure(lactate('wedge')).polygons).toHaveLength(1)
    expect(layoutStructure(lactate('hash')).lines.length).toBeGreaterThan(5)
  })

  test('skjemaet avviser kiler i en projeksjon der stereo følger av tegningen', () => {
    const result = Structure.safeParse({
      id: 'x',
      projection: 'fischer',
      drawnAs: 'test',
      atoms: [
        { id: 'C1', el: 'C', x: 0, y: 0 },
        { id: 'C2', el: 'C', x: 0, y: 1 },
      ],
      bonds: [{ a: 'C1', b: 'C2', stereo: 'wedge' }],
    })
    expect(result.success).toBe(false)
  })
})
