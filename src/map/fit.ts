// «Tilpass» med en moduluke valgt, når alt uken har tegnet ikke får plass i vinduet samtidig:
// hvilke veier som da vises sammen. Rene funksjoner uten nettleser, så valget kan
// enhetstestes. MapCanvas gir boksene og avgjør hva som «får plass».

import { type Box, unionBox } from '../derive/layout'

/** En vei slik den er tegnet: boksen som tilpasses vinduet, og delene til sjekken mot knappene. */
export interface FitPathway {
  id: string
  box: Box
  parts: readonly Box[]
}

/**
 * Veier som hører sammen og vises samlet: en vei med delområdene og variantene sine
 * (`within` og `partOf` i layout/world.yaml). Kompleks II alene, uten resten av
 * elektrontransportkjeden, er ikke noe å tilpasse vinduet til.
 */
export interface FitUnit {
  /** Veien de andre hører til. Den er ikke nødvendigvis selv med i `pathways`. */
  id: string
  pathways: string[]
  box: Box
  parts: Box[]
}

/**
 * Slå veiene sammen til enheter. `parentOf` gir veien et delområde eller en variant hører
 * til, eller undefined. Rekkefølgen er rekkefølgen den første veien i hver enhet kom i.
 */
export function fitUnits(
  pathways: readonly FitPathway[],
  parentOf: (id: string) => string | undefined,
): FitUnit[] {
  const rootOf = (id: string): string => {
    let at = id
    // En kjede av delområder er aldri lang. Grensen stopper en ring i layouten.
    for (let round = 0; round < 8; round++) {
      const parent = parentOf(at)
      if (parent === undefined || parent === at) break
      at = parent
    }
    return at
  }
  const units = new Map<string, FitUnit>()
  for (const pathway of pathways) {
    const id = rootOf(pathway.id)
    const unit = units.get(id)
    if (!unit) {
      units.set(id, {
        id,
        pathways: [pathway.id],
        box: pathway.box,
        parts: [...pathway.parts],
      })
      continue
    }
    unit.pathways.push(pathway.id)
    unit.box = unionBox([unit.box, pathway.box]) ?? unit.box
    unit.parts.push(...pathway.parts)
  }
  return [...units.values()]
}

/** Avstanden mellom to bokser i verdensenheter. 0 når de overlapper eller ligger inntil hverandre. */
export function boxGap(a: Box, b: Box): number {
  const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0)
  const dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0)
  return Math.hypot(dx, dy)
}

/**
 * Så langt fra blokken en enhet kan ligge og fortsatt regnes som sammenhengende med den:
 * avstanden mellom to stasjoner på en vei.
 */
export const BLOCK_REACH = 240

/**
 * Den største sammenhengende blokken rundt `anchor` som får plass: enheten selv, og så
 * naboene innenfor `reach`, den nærmeste først, så lenge alt sammen fortsatt får plass. En
 * nabo som ikke får plass, hoppes over, og blokken kan vokse videre forbi den bare gjennom
 * andre naboer. Null når enheten ikke får plass alene: da må starten av veien vises i
 * stedet. Slik vises aldri et utsnitt som kutter sine egne stasjoner.
 */
export function blockAround(
  units: readonly FitUnit[],
  anchor: string,
  fits: (block: readonly FitUnit[]) => boolean,
  reach = BLOCK_REACH,
): FitUnit[] | null {
  const first = units.find((unit) => unit.id === anchor)
  if (!first || !fits([first])) return null
  const block = [first]
  const rest = units.filter((unit) => unit !== first)
  for (;;) {
    const box = unionBox(block.map((unit) => unit.box)) ?? first.box
    const next = rest
      .map((unit) => ({ unit, gap: boxGap(box, unit.box) }))
      .filter(({ gap }) => gap <= reach)
      .sort((a, b) => a.gap - b.gap)
      .find(({ unit }) => fits([...block, unit]))
    if (!next) return block
    block.push(next.unit)
    rest.splice(rest.indexOf(next.unit), 1)
  }
}

/**
 * Blokken «Tilpass» viser når ukens veier ikke får plass samlet. Får enheten man går ut
 * fra (`anchor`) plass, er det blokken rundt den. Er den for stor alene (glukoneogenesen
 * på en liten skjerm: den går fra bunnen av glykolysen til toppen), er det den største
 * blokken rundt en av naboene dens, regnet i antall veier (den nærmeste når to er like
 * store). Null når ingen av dem får plass.
 */
export function blockToFit(
  units: readonly FitUnit[],
  anchor: string,
  fits: (block: readonly FitUnit[]) => boolean,
  reach = BLOCK_REACH,
): FitUnit[] | null {
  const own = blockAround(units, anchor, fits, reach)
  if (own) return own
  const first = units.find((unit) => unit.id === anchor)
  if (!first) return null
  const size = (block: readonly FitUnit[]) =>
    block.reduce((sum, unit) => sum + unit.pathways.length, 0)
  let best: FitUnit[] | null = null
  const neighbours = units
    .filter((unit) => unit !== first)
    .map((unit) => ({ unit, gap: boxGap(first.box, unit.box) }))
    .filter(({ gap }) => gap <= reach)
    .sort((a, b) => a.gap - b.gap)
  for (const { unit } of neighbours) {
    const block = blockAround(units, unit.id, fits, reach)
    if (block && (!best || size(block) > size(best))) best = block
  }
  return best
}
