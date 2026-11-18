// Skriver en tegnet struktur som molfil (MDL V2000), slik at et kjemibibliotek kan regne
// ut InChI og InChIKey og sammenligne med PubChem. Brukes av tests/structures.test.ts.
//
// Stereokjemien i tegningene ligger i projeksjonen, ikke i kiler. Her oversettes
// projeksjonen til noe et kjemibibliotek forstår:
//
//   haworth   Ringen legges vannrett i rommet. Det som er tegnet nederst i ringen er
//             nærmest leseren (z mot leseren), og en substituent som er tegnet over
//             ringatomet ligger over ringplanet (y opp). Molfilen blir da en ekte
//             3D-struktur, og biblioteket leser kiraliteten rett fra koordinatene.
//             H-ene på ringkarbonene legges inn på motsatt side av substituenten.
//   fischer   Et karbon med fire tegnede naboer, to vannrette og to loddrette, er et
//             Fischer-kryss: de vannrette bindingene skrives som kiler mot leseren.
//   skeletal  `stereo: wedge | hash` på bindingen skrives som den står.
//
// Reglene er de vanlige lærebokdefinisjonene av projeksjonene. At de er riktig
// oversatt her, vises av at α-D-glukose, L-laktat osv. får PubChems InChIKey.
import { implicitHydrogens, indexStructure, ringAtoms, type StructureIndex } from './chem'
import type { Atom, Structure } from './schema'

export interface MolfileOptions {
  /**
   * Skriv O⁻ som nøytralt O, slik at biblioteket legger på H. Gir den fullt protonerte
   * formen, som er den PubChem lagrer som hovedpost.
   */
  neutralise?: boolean
}

interface MolAtom {
  el: string
  x: number
  y: number
  z: number
  charge: number
}

interface MolBond {
  a: number
  b: number
  order: number
  /** 0 = vanlig, 1 = kile (smal ende ved a), 6 = stiplet. */
  stereo: 0 | 1 | 6
}

const isHorizontal = (from: Atom, to: Atom) => Math.abs(to.x - from.x) > Math.abs(to.y - from.y)

/** Karbonene som er tegnet som Fischer-kryss: fire enkle bindinger, to vannrette og to loddrette. */
export function fischerCentres(structure: Structure, index = indexStructure(structure)): string[] {
  const centres: string[] = []
  for (const atom of structure.atoms) {
    if (atom.el !== 'C') continue
    const around = index.neighbours.get(atom.id) ?? []
    if (around.length !== 4 || around.some((n) => n.bond.order !== 1)) continue
    const horizontal = around.filter((n) => isHorizontal(atom, n.atom))
    const vertical = around.filter((n) => !isHorizontal(atom, n.atom))
    const bothSides = (values: number[]) => values.some((v) => v < 0) && values.some((v) => v > 0)
    if (
      horizontal.length === 2 &&
      vertical.length === 2 &&
      bothSides(horizontal.map((n) => n.atom.x - atom.x)) &&
      bothSides(vertical.map((n) => n.atom.y - atom.y))
    ) {
      centres.push(atom.id)
    }
  }
  return centres
}

/** 3D-koordinater for en Haworth-tegning, pluss H-ene som legges på ringatomene. */
function liftHaworth(structure: Structure, index: StructureIndex) {
  const ring = ringAtoms(structure)
  const inRing = new Set(ring)
  const position = new Map<string, [number, number, number]>()
  const extraHydrogens: { on: string; at: [number, number, number] }[] = []
  if (ring.length === 0) return { position, extraHydrogens }

  const centreY = ring.reduce((sum, id) => sum + index.atoms.get(id)!.y, 0) / ring.length
  for (const id of ring) {
    const atom = index.atoms.get(id)!
    position.set(id, [atom.x, 0, atom.y - centreY])
  }

  // Substituentene rett på ringen: opp eller ned fra ringplanet.
  const queue: string[] = []
  for (const id of ring) {
    const atom = index.atoms.get(id)!
    const [x, , z] = position.get(id)!
    const outside = (index.neighbours.get(id) ?? []).filter((n) => !inRing.has(n.atom.id))
    for (const n of outside) {
      position.set(n.atom.id, [x, n.atom.y < atom.y ? 1 : -1, z])
      queue.push(n.atom.id)
    }
    if (outside.length === 1 && implicitHydrogens(index, id) === 1) {
      const up = outside[0].atom.y < atom.y
      extraHydrogens.push({ on: id, at: [x, up ? -1 : 1, z] })
    }
  }

  // Resten av sidekjedene har ingen stereosentre; de følger tegningen i planet til forelderen.
  while (queue.length > 0) {
    const id = queue.shift()!
    const atom = index.atoms.get(id)!
    const [x, y, z] = position.get(id)!
    for (const n of index.neighbours.get(id) ?? []) {
      if (position.has(n.atom.id)) continue
      position.set(n.atom.id, [x + (n.atom.x - atom.x), y - (n.atom.y - atom.y), z])
      queue.push(n.atom.id)
    }
  }
  return { position, extraHydrogens }
}

const pad = (value: number | string, width: number) => String(value).padStart(width)
const coord = (value: number) => pad((Object.is(value, -0) ? 0 : value).toFixed(4), 10)

export function toMolfile(structure: Structure, options: MolfileOptions = {}): string {
  const index = indexStructure(structure)
  const numberOf = new Map(structure.atoms.map((atom, i) => [atom.id, i + 1]))
  const threeD = structure.projection === 'haworth'
  const lifted = threeD ? liftHaworth(structure, index) : null

  const atoms: MolAtom[] = structure.atoms.map((atom) => {
    const [x, y, z] = lifted?.position.get(atom.id) ?? [atom.x, -atom.y, 0]
    const charge = options.neutralise && atom.el === 'O' && atom.charge === -1 ? 0 : atom.charge
    return { el: atom.el, x, y, z, charge }
  })

  const fischer = new Set(
    structure.projection === 'fischer' ? fischerCentres(structure, index) : [],
  )
  const bonds: MolBond[] = structure.bonds.map((bond) => {
    let a = numberOf.get(bond.a)!
    let b = numberOf.get(bond.b)!
    let stereo: MolBond['stereo'] = 0
    if (structure.projection === 'skeletal' && bond.stereo) {
      stereo = bond.stereo === 'wedge' ? 1 : 6
    } else if (structure.projection === 'fischer') {
      const atomA = index.atoms.get(bond.a)!
      const atomB = index.atoms.get(bond.b)!
      if (fischer.has(bond.a) && isHorizontal(atomA, atomB)) {
        stereo = 1
      } else if (fischer.has(bond.b) && isHorizontal(atomB, atomA)) {
        ;[a, b] = [b, a]
        stereo = 1
      }
    }
    return { a, b, order: bond.order, stereo }
  })

  for (const h of lifted?.extraHydrogens ?? []) {
    atoms.push({ el: 'H', x: h.at[0], y: h.at[1], z: h.at[2], charge: 0 })
    bonds.push({ a: numberOf.get(h.on)!, b: atoms.length, order: 1, stereo: 0 })
  }

  const lines: string[] = [
    structure.id,
    `  MetabKrt${'0'.repeat(10)}${threeD ? '3D' : '2D'}`,
    '',
    `${pad(atoms.length, 3)}${pad(bonds.length, 3)}  0  0  0  0  0  0  0  0999 V2000`,
  ]
  for (const atom of atoms) {
    lines.push(
      `${coord(atom.x)}${coord(atom.y)}${coord(atom.z)} ${atom.el.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`,
    )
  }
  for (const bond of bonds) {
    lines.push(`${pad(bond.a, 3)}${pad(bond.b, 3)}${pad(bond.order, 3)}${pad(bond.stereo, 3)}`)
  }
  const charged = atoms
    .map((atom, i) => ({ n: i + 1, charge: atom.charge }))
    .filter((c) => c.charge)
  for (let i = 0; i < charged.length; i += 8) {
    const chunk = charged.slice(i, i + 8)
    lines.push(
      `M  CHG${pad(chunk.length, 3)}${chunk.map((c) => `${pad(c.n, 4)}${pad(c.charge, 4)}`).join('')}`,
    )
  }
  lines.push('M  END', '')
  return lines.join('\n')
}
