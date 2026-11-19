/**
 * Rektanglene til elementene som står over kartet og faktisk vises.
 *
 * Et element bundet med `bind:this` blir `null` (ikke `undefined`) når det tas ut av siden,
 * for eksempel knappen over detaljarket på mobil når arket lukkes. Begge må hoppes over,
 * ellers kaster `getBoundingClientRect` og kartet slutter å fly og tilpasse seg.
 */
export function visibleRects(elements: readonly (Element | null | undefined)[]): DOMRect[] {
  return elements
    .filter((el): el is Element => el != null)
    .map((el) => el.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
}
