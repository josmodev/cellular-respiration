// Flere strukturformler ved siden av hverandre som «før og etter»: hver tegning får sitt
// eget utsnitt (viewBox), og utsnittene er laget slik at atomene som svarer til hverandre,
// havner på samme linje når tegningene stilles opp på rad (eller i samme kolonne når de
// stables). Rene funksjoner, ingen Svelte: detaljpanelet tegner hver tegning i sin egen
// <svg> med utsnittet herfra, så navnene under kan være vanlige lenker.
import { type Box, structureAtomPoint, structureBox, type StructureRenderOptions } from './geometry'
import type { Structure } from './schema'

export interface FigureItem {
  structure: Structure
  /** Tegnevalgene, med `scale` (piksler per bindingslengde). Samme som tegningen får. */
  options: StructureRenderOptions
  /**
   * Atomet som skal stå på felles linje med de andre tegningenes. Utelatt, eller et atom
   * som ikke finnes: midten av tegningen brukes.
   */
  alignAtom?: string | undefined
}

export interface AlignedFigures {
  /** Utsnittet hver tegning vises i, i tegningens egne koordinater. Samme rekkefølge som inn. */
  frames: Box[]
  /** Den felles høyden (rad) eller bredden (kolonne) alle utsnittene har. */
  extent: number
  /** Summen av tegningenes størrelse langs raden eller kolonnen, uten mellomrom. */
  length: number
}

/**
 * Utsnitt for tegninger som stilles opp på rad (`row`: ved siden av hverandre, toppene på
 * linje) eller i kolonne (`column`: under hverandre, venstrekantene på linje). På tvers av
 * retningen er alle utsnittene like store, og i hvert av dem ligger tegningens `alignAtom`
 * like langt fra kanten. Dermed står atomene på samme linje i det ferdige oppsettet.
 */
export function alignFigures(
  items: readonly FigureItem[],
  direction: 'row' | 'column' = 'row',
): AlignedFigures {
  const row = direction === 'row'
  const measured = items.map((item) => {
    const scale = item.options.scale ?? 1
    const box = structureBox(item.structure, item.options)
    const point =
      item.alignAtom === undefined
        ? null
        : structureAtomPoint(item.structure, item.alignAtom, scale)
    // Stedet på tvers av retningen som skal ligge på den felles linjen.
    const centre = row ? box.y + box.height / 2 : box.x + box.width / 2
    const at = point ? (row ? point.y : point.x) : centre
    const from = row ? box.y : box.x
    const size = row ? box.height : box.width
    return { box, at, before: at - from, after: from + size - at }
  })
  const before = Math.max(0, ...measured.map((m) => m.before))
  const after = Math.max(0, ...measured.map((m) => m.after))
  return {
    frames: measured.map(({ box, at }) =>
      row
        ? { x: box.x, y: at - before, width: box.width, height: before + after }
        : { x: at - before, y: box.y, width: before + after, height: box.height },
    ),
    extent: before + after,
    length: measured.reduce((sum, m) => sum + (row ? m.box.width : m.box.height), 0),
  }
}
