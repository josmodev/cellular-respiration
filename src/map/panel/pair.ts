// Oppsettet for to former av samme molekyl ved siden av hverandre (NAD⁺ og NADH, ATP og
// ADP, lipoamid og dihydrolipoamid) i detaljpanelet. Ren funksjon, ingen Svelte.
//
// Begge tegnes forkortet til den delen som er forskjellig (hele molekylet står allerede
// over, i StructureFigure), i samme målestokk og med atomet fra `pair.atom` i samme punkt:
// på rad når de får plass i bredden, ellers under hverandre.
import type { Graph } from '../../model/graph'
import type { Metabolite } from '../../model/schema'
import {
  type AbbreviationLevel,
  alignFigures,
  type Box,
  type StructureData,
  structureLevels,
  type StructureRenderOptions,
} from '../../structure'

/**
 * Metabolitten en strukturformel står for: den med samme id, eller den et alias i
 * strukturfilen peker på (structures/coenzyme-a.yaml tegner metabolitten `coa`). Navnet
 * under tegningen er da en lenke dit. `undefined` når molekylet ikke har egen innføring.
 */
export function metaboliteOfStructure(
  graph: Graph,
  structure: StructureData,
): Metabolite | undefined {
  for (const id of [structure.id, ...structure.aliases]) {
    const metabolite = graph.metabolites.get(id)
    if (metabolite) return metabolite
  }
  return undefined
}

export interface PairSide {
  structure: StructureData
  options: StructureRenderOptions & { scale: number; abbreviation: AbbreviationLevel }
  /** Utsnittet tegningen vises i (se alignFigures). */
  frame: Box
}

export interface PairLayout {
  /** `row`: ved siden av hverandre. `column`: under hverandre, når raden blir for bred. */
  direction: 'row' | 'column'
  /** Piksler per bindingslengde begge tegningene er tegnet i. */
  size: number
  sides: [PairSide, PairSide]
  /** Felles høyde (rad) eller bredde (kolonne) på de to utsnittene. */
  extent: number
}

/** Plassen tegnet mellom de to tegningene tar i en rad, i piksler. */
export const PAIR_SIGN_WIDTH = 34

/**
 * Oppsettet for et par. `size` er piksler per bindingslengde, `maxWidth` bredden som er
 * til rådighet. Uthevingen er taggene fra `pair.highlight` i hver fil.
 *
 * Får de to ikke plass på rad i full størrelse, krympes de trinnvis ned til `minSize` før
 * de legges under hverandre: side om side er lettest å sammenligne. Under hverandre
 * tegnes de i full størrelse igjen. Uten `minSize` krympes det ikke.
 */
export function pairLayout(
  first: StructureData,
  second: StructureData,
  size: number,
  maxWidth: number,
  minSize = size,
): PairLayout {
  const itemsAt = (scale: number) =>
    [first, second].map((structure) => ({
      structure,
      options: {
        scale,
        abbreviation: structureLevels(structure),
        compactCarboxylate: true,
        highlightTags: structure.pair?.highlight ?? [],
      } satisfies PairSide['options'],
      alignAtom: structure.pair?.atom,
    }))
  const build = (
    direction: PairLayout['direction'],
    scale: number,
    items: ReturnType<typeof itemsAt>,
    aligned: ReturnType<typeof alignFigures>,
  ): PairLayout => {
    const side = (i: 0 | 1): PairSide => ({
      structure: items[i].structure,
      options: items[i].options,
      frame: aligned.frames[i],
    })
    return { direction, size: scale, sides: [side(0), side(1)], extent: aligned.extent }
  }
  for (let scale = size; scale >= Math.min(size, minSize); scale -= 1) {
    const items = itemsAt(scale)
    const row = alignFigures(items, 'row')
    if (row.length + PAIR_SIGN_WIDTH <= maxWidth) return build('row', scale, items, row)
  }
  const items = itemsAt(size)
  return build('column', size, items, alignFigures(items, 'column'))
}
