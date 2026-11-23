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
//   skeletal  `stereo: wedge | hash` på bindingen skrives som den står. I de store
//             molekylene kan en strekformel i tillegg inneholde
//               - Haworth-ringer (`haworthRings`, ribosen i nukleotidene): tegningen av
//                 ringen er det samme som ringen sett rett ovenfra, så en substituent som er
//                 tegnet høyere enn ringatomet skrives som kile (mot leseren) og en som er
//                 tegnet lavere som stiplet binding. I molfilen flyttes substituenten (med
//                 alt som henger på den) ut fra ringen, slik at kilen ikke blir liggende
//                 inni ringen der kjemibibliotekene tolker den ulikt;
//               - Fischer-kryss (`fischerCentres`, ribitolkjeden i FAD), som over.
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

/**
 * Haworth-ringene i en strekformel (`haworthRings`): hvilke bindinger som blir kile eller
 * stiplet, og hvor substituentene flyttes i molfilen. Nøkkelen i `wedges` er
 * «ringatom|substituent».
 */
function embeddedHaworth(structure: Structure, index: StructureIndex) {
  const wedges = new Map<string, 1 | 6>()
  const shift = new Map<string, [number, number]>()
  for (const ring of structure.haworthRings) {
    const inRing = new Set(ring)
    const members = ring.map((id) => index.atoms.get(id)!)
    const centre = {
      x: members.reduce((sum, atom) => sum + atom.x, 0) / members.length,
      y: members.reduce((sum, atom) => sum + atom.y, 0) / members.length,
    }
    for (const atom of members) {
      const outside = (index.neighbours.get(atom.id) ?? []).filter((n) => !inRing.has(n.atom.id))
      const length = Math.hypot(atom.x - centre.x, atom.y - centre.y) || 1
      const out = { x: (atom.x - centre.x) / length, y: (atom.y - centre.y) / length }
      outside.forEach((n, i) => {
        wedges.set(`${atom.id}|${n.atom.id}`, n.atom.y < atom.y ? 1 : 6)
        // Én substituent rett ut fra ringen, to substituenter 40° til hver side.
        const angle = outside.length === 1 ? 0 : ((i === 0 ? -40 : 40) * Math.PI) / 180
        const target = {
          x: atom.x + out.x * Math.cos(angle) - out.y * Math.sin(angle),
          y: atom.y + out.x * Math.sin(angle) + out.y * Math.cos(angle),
        }
        const dx = target.x - n.atom.x
        const dy = target.y - n.atom.y
        // Alt som henger på substituenten flyttes like langt (bindingen til ringen er en bro).
        const reached = new Set<string>([atom.id, n.atom.id])
        const queue = [n.atom.id]
        while (queue.length > 0) {
          const id = queue.pop()!
          const [sx, sy] = shift.get(id) ?? [0, 0]
          shift.set(id, [sx + dx, sy + dy])
          for (const next of index.neighbours.get(id) ?? []) {
            if (!reached.has(next.atom.id)) {
              reached.add(next.atom.id)
              queue.push(next.atom.id)
            }
          }
        }
      })
    }
  }
  return { wedges, shift }
}

export function toMolfile(structure: Structure, options: MolfileOptions = {}): string {
  const placeholder = structure.atoms.find((atom) => atom.el === 'R')
  if (placeholder) {
    // En generisk gruppe (R₁, ACP) er ikke et atom; molfilen og InChI ville blitt feil.
    throw new Error(
      `${structure.id}: ${placeholder.id} er en plassholder (R) og kan ikke skrives som molfil`,
    )
  }
  const index = indexStructure(structure)
  const numberOf = new Map(structure.atoms.map((atom, i) => [atom.id, i + 1]))
  const threeD = structure.projection === 'haworth'
  const lifted = threeD ? liftHaworth(structure, index) : null
  const embedded = structure.haworthRings.length > 0 ? embeddedHaworth(structure, index) : null

  const atoms: MolAtom[] = structure.atoms.map((atom) => {
    const [sx, sy] = embedded?.shift.get(atom.id) ?? [0, 0]
    const [x, y, z] = lifted?.position.get(atom.id) ?? [atom.x + sx, -(atom.y + sy), 0]
    const charge = options.neutralise && atom.el === 'O' && atom.charge === -1 ? 0 : atom.charge
    return { el: atom.el, x, y, z, charge }
  })

  const fischer = new Set(
    structure.projection === 'fischer'
      ? fischerCentres(structure, index)
      : structure.fischerCentres,
  )
  const bonds: MolBond[] = structure.bonds.map((bond) => {
    let a = numberOf.get(bond.a)!
    let b = numberOf.get(bond.b)!
    let stereo: MolBond['stereo'] = 0
    const fromRing =
      embedded?.wedges.get(`${bond.a}|${bond.b}`) ?? embedded?.wedges.get(`${bond.b}|${bond.a}`)
    if (fromRing) {
      // Den smale enden skal ligge ved ringatomet.
      if (!embedded!.wedges.has(`${bond.a}|${bond.b}`)) [a, b] = [b, a]
      stereo = fromRing
    } else if (structure.projection === 'skeletal' && bond.stereo) {
      stereo = bond.stereo === 'wedge' ? 1 : 6
    } else if (fischer.size > 0) {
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
