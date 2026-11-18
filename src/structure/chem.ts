// Kjemi regnet ut fra en tegnet struktur: naboer, valens, implisitte H, summeformel,
// ladning, ringer og kontroll av fosfatgrupper. Ren kode uten DOM, brukes både av
// tegnekoden (hvor mange H skal stå i etiketten) og av testene.
import type { Atom, Bond, Element, Group, Structure } from './schema'

export interface Neighbour {
  atom: Atom
  bond: Bond
}

export interface StructureIndex {
  atoms: Map<string, Atom>
  neighbours: Map<string, Neighbour[]>
  /** Atom-id → fosfatgruppen atomet er en del av (P og de tre ytre O). */
  groupOf: Map<string, Group>
  /** Atom-id for ester-oksygenet → gruppen det bærer. */
  anchorOf: Map<string, Group>
}

export function indexStructure(structure: Structure): StructureIndex {
  const atoms = new Map(structure.atoms.map((atom) => [atom.id, atom]))
  const neighbours = new Map<string, Neighbour[]>(structure.atoms.map((atom) => [atom.id, []]))
  for (const bond of structure.bonds) {
    const a = atoms.get(bond.a)
    const b = atoms.get(bond.b)
    if (!a || !b) continue
    neighbours.get(a.id)!.push({ atom: b, bond })
    neighbours.get(b.id)!.push({ atom: a, bond })
  }
  const groupOf = new Map<string, Group>()
  const anchorOf = new Map<string, Group>()
  for (const group of structure.groups) {
    for (const id of group.atoms) groupOf.set(id, group)
    anchorOf.set(group.anchor, group)
  }
  return { atoms, neighbours, groupOf, anchorOf }
}

/** Sum av bindingsordener rundt atomet (eksplisitte bindinger). */
export function bondOrderSum(index: StructureIndex, atomId: string): number {
  return (index.neighbours.get(atomId) ?? []).reduce((sum, n) => sum + n.bond.order, 0)
}

/**
 * Hvor mange bindinger atomet skal ha med den formelle ladningen det har.
 * Dekker det som trengs for metabolismen: C, H, O, N, S, P i vanlige tilstander.
 * `null` betyr at kombinasjonen ikke er støttet og regnes som feil.
 */
export function targetValence(el: Element, charge: number): number | null {
  switch (el) {
    case 'H':
      return charge === 0 ? 1 : null
    case 'C':
      return charge === 0 ? 4 : null
    case 'O':
      return charge === 0 ? 2 : charge === -1 ? 1 : charge === 1 ? 3 : null
    case 'N':
      return charge === 0 ? 3 : charge === 1 ? 4 : null
    case 'S':
      return charge === 0 ? 2 : charge === -1 ? 1 : charge === 1 ? 3 : null
    case 'P':
      return charge === 0 ? 5 : null
  }
}

/** Grunnstoffer som kan ha H som ikke er tegnet som eget atom. */
const IMPLICIT_H: ReadonlySet<Element> = new Set(['C', 'O', 'N', 'S'])

/**
 * Antall H som ikke er tegnet som egne atomer. Negativt tall betyr at atomet har
 * for mange bindinger (ugyldig valens); `checkChemistry` melder det.
 */
export function implicitHydrogens(index: StructureIndex, atomId: string): number {
  const atom = index.atoms.get(atomId)
  if (!atom) return 0
  const target = targetValence(atom.el, atom.charge)
  if (target === null) return 0
  const free = target - bondOrderSum(index, atomId)
  return IMPLICIT_H.has(atom.el) ? free : Math.min(free, 0)
}

/** Antall atomer per grunnstoff, medregnet H som ikke er tegnet. */
export function elementCounts(structure: Structure): Record<string, number> {
  const index = indexStructure(structure)
  const counts: Record<string, number> = {}
  for (const atom of structure.atoms) {
    counts[atom.el] = (counts[atom.el] ?? 0) + 1
    const h = Math.max(implicitHydrogens(index, atom.id), 0)
    if (h > 0) counts.H = (counts.H ?? 0) + h
  }
  return counts
}

/** Summeformel i Hill-rekkefølge (C, H, deretter alfabetisk), uten ladning: «C6H11O9P». */
export function hillFormula(counts: Record<string, number>): string {
  const rest = Object.keys(counts)
    .filter((el) => el !== 'C' && el !== 'H')
    .sort()
  const order = counts.C ? ['C', 'H', ...rest] : [...rest, 'H'].sort()
  return order
    .filter((el) => (counts[el] ?? 0) > 0)
    .map((el) => (counts[el] === 1 ? el : `${el}${counts[el]}`))
    .join('')
}

export function molecularFormula(structure: Structure): string {
  return hillFormula(elementCounts(structure))
}

export function netCharge(structure: Structure): number {
  return structure.atoms.reduce((sum, atom) => sum + atom.charge, 0)
}

/**
 * Atomene i ringen, i rekkefølge rundt ringen. Tom liste hvis strukturen ikke har ring.
 * Strukturene her har høyst én ring; finnes det flere, returneres den første som blir funnet.
 */
export function ringAtoms(structure: Structure): string[] {
  const index = indexStructure(structure)
  const state = new Map<string, 'open' | 'done'>()
  const parent = new Map<string, string | null>()
  let cycle: string[] = []

  const visit = (id: string, from: string | null): boolean => {
    state.set(id, 'open')
    parent.set(id, from)
    for (const { atom } of index.neighbours.get(id) ?? []) {
      if (atom.id === from) continue
      if (state.get(atom.id) === 'open') {
        cycle = [atom.id]
        for (let at: string | null = id; at && at !== atom.id; at = parent.get(at) ?? null) {
          cycle.push(at)
        }
        return true
      }
      if (!state.has(atom.id) && visit(atom.id, id)) return true
    }
    state.set(id, 'done')
    return false
  }

  for (const atom of structure.atoms) {
    if (!state.has(atom.id) && visit(atom.id, null)) return cycle
  }
  return []
}

/**
 * Kjemisk kontroll. Tom liste = i orden.
 *  - valens: ingen atomer med for mange bindinger; P og eksplisitt H må gå nøyaktig opp
 *  - hele molekylet henger sammen
 *  - hver fosfatgruppe er komplett: P med fire O, ett ester-O (anchor) som også er bundet
 *    til resten, og tre ytre O som bare er bundet til P; nøyaktig én P=O
 *  - hvert P-atom hører til en gruppe
 */
export function checkChemistry(structure: Structure): string[] {
  const index = indexStructure(structure)
  const problems: string[] = []

  for (const atom of structure.atoms) {
    const target = targetValence(atom.el, atom.charge)
    const sum = bondOrderSum(index, atom.id)
    if (target === null) {
      problems.push(`${atom.id}: ${atom.el} med ladning ${atom.charge} er ikke støttet`)
    } else if (sum > target) {
      problems.push(`${atom.id}: ${atom.el} har ${sum} bindinger, men kan ha høyst ${target}`)
    } else if (!IMPLICIT_H.has(atom.el) && sum !== target) {
      problems.push(`${atom.id}: ${atom.el} har ${sum} bindinger, men skal ha ${target}`)
    }
  }

  const start = structure.atoms[0]
  const reached = new Set<string>([start.id])
  const queue = [start.id]
  while (queue.length > 0) {
    const id = queue.pop()!
    for (const { atom } of index.neighbours.get(id) ?? []) {
      if (!reached.has(atom.id)) {
        reached.add(atom.id)
        queue.push(atom.id)
      }
    }
  }
  if (reached.size !== structure.atoms.length) {
    const loose = structure.atoms.filter((atom) => !reached.has(atom.id)).map((atom) => atom.id)
    problems.push(`molekylet henger ikke sammen: ${loose.join(', ')} mangler binding til resten`)
  }

  for (const group of structure.groups) {
    const where = `fosfatgruppe ${group.id}`
    const [pId, ...outerIds] = group.atoms
    const p = index.atoms.get(pId)
    const anchor = index.atoms.get(group.anchor)
    if (!p || !anchor) continue
    if (p.el !== 'P') problems.push(`${where}: første atom i atoms skal være P, ikke ${p.el}`)
    if (anchor.el !== 'O') problems.push(`${where}: anchor skal være O, ikke ${anchor.el}`)

    const aroundP = index.neighbours.get(pId) ?? []
    const expected = new Set([group.anchor, ...outerIds])
    if (aroundP.length !== 4 || aroundP.some((n) => n.atom.el !== 'O')) {
      problems.push(`${where}: P skal være bundet til nøyaktig fire O`)
    }
    if (aroundP.some((n) => !expected.has(n.atom.id)) || expected.size !== 4) {
      problems.push(`${where}: naboene til P stemmer ikke med anchor + atoms`)
    }
    const aroundAnchor = index.neighbours.get(group.anchor) ?? []
    if (aroundAnchor.length !== 2 || !aroundAnchor.some((n) => n.atom.id !== pId)) {
      problems.push(`${where}: anchor skal binde P til resten av molekylet`)
    }
    if (aroundAnchor.some((n) => n.bond.order !== 1)) {
      problems.push(`${where}: bindingene til anchor skal være enkle`)
    }
    let doubles = 0
    for (const id of outerIds) {
      const outer = index.atoms.get(id)
      const around = index.neighbours.get(id) ?? []
      if (!outer) continue
      if (outer.el !== 'O' || around.length !== 1 || around[0].atom.id !== pId) {
        problems.push(`${where}: ${id} skal være et O som bare er bundet til P`)
        continue
      }
      if (around[0].bond.order === 2) {
        doubles += 1
        if (outer.charge !== 0) problems.push(`${where}: ${id} (P=O) skal ikke ha ladning`)
      }
    }
    if (doubles !== 1) problems.push(`${where}: skal ha nøyaktig én P=O, har ${doubles}`)
  }

  for (const atom of structure.atoms) {
    if (atom.el === 'P' && index.groupOf.get(atom.id)?.atoms[0] !== atom.id) {
      problems.push(`${atom.id}: P-atom uten fosfatgruppe i groups`)
    }
  }

  return problems
}
