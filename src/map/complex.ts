// Tegnet for et multienzymkompleks på kartet: delenzymene side om side som én kapsel på
// sporet, med koenzymene til hvert delenzym under (eller over). Alt hentes fra enzymets
// `subunits` i innholdet. Ingen Svelte her, slik at layouttesten kan regne på de samme
// boksene som kartet tegner.
import { type Box, GLYPH, type PlacedEdge, textWidth } from '../derive/layout'
import { shortName } from '../model/names'
import type { Enzyme } from '../model/schema'
import { NEAR_LABEL_SCALE } from './lod'

/**
 * Hendelsen kartet sender på `window` når man klikker på tegnet for et kompleks.
 * Detaljpanelet for trinnet ruller da til delenzymene (ReactionDetail.svelte).
 */
export const SHOW_SUBUNITS_EVENT = 'metabolismekart:delenzymer'

/** Mål på tegnet, i etikettenheter. */
export const COMPLEX = {
  /** Høyden på kapselen. Sporet går midt gjennom den. */
  height: 24,
  unitFont: 11.5,
  /** Luft på hver side av forkortelsen i en celle. */
  unitPad: 8,
  cofactorFont: 10,
  cofactorLine: 12.5,
  /** Luft mellom kapselen og første linje med koenzymer. */
  cofactorGap: 3,
  /** Luft som må være fri mellom tegnet og stasjonen, og mellom tegnet og kofaktorbuen. */
  clearance: 16,
} as const

export interface ComplexUnit {
  /** Subenhetens id innenfor enzymet. */
  id: string
  /** Forkortelsen som står i cellen (E1). */
  label: string
  /** Venstre kant og bredde på cellen, regnet fra ankerpunktet. */
  x: number
  w: number
  /** Koenzymene til delenzymet, med korte navn, i den rekkefølgen innholdet har dem. */
  cofactors: string[]
  /** y for midten av hver linje med koenzymer, ovenfra og ned i samme rekkefølge. */
  cofactorY: number[]
}

export interface ComplexGlyph {
  units: ComplexUnit[]
  /** Kapselen, i etikettenheter regnet fra edge.lead. */
  x: number
  y: number
  w: number
  h: number
  /** Koenzymene står under kapselen (ellers over): på motsatt side av enzymnavnet. */
  below: boolean
  /** Alt tegnet fyller, i etikettenheter regnet fra edge.lead. */
  box: Box
}

/**
 * Tegnet for enzymet på en kant, eller null når enzymet ikke er et kompleks med
 * delenzymer, eller når det ikke er plass mellom substratstasjonen og trinnummeret.
 * På en ring er det aldri plass: der står komplekset bare i detaljpanelet.
 */
export function complexGlyph(
  edge: Pick<PlacedEdge, 'start' | 'mid' | 'normal' | 'ring'>,
  enzyme: Enzyme | null,
): ComplexGlyph | null {
  if (!enzyme || enzyme.kind !== 'multienzyme-complex' || enzyme.subunits.length === 0) return null
  if (edge.ring) return null

  const units: ComplexUnit[] = []
  let cursor = 0
  for (const subunit of enzyme.subunits) {
    const label = shortName(subunit.name)
    const cofactors = subunit.cofactors.map((c) => shortName(c.name))
    const w = Math.ceil(
      Math.max(
        textWidth(label, COMPLEX.unitFont) + 2 * COMPLEX.unitPad,
        ...cofactors.map((c) => textWidth(c, COMPLEX.cofactorFont) + 6),
      ),
    )
    units.push({ id: subunit.id, label, x: cursor, w, cofactors, cofactorY: [] })
    cursor += w
  }
  const w = cursor
  for (const unit of units) unit.x -= w / 2

  // Plass: stasjonen i den ene enden, og trinnummeret med kofaktorbuen i den andre.
  const room = Math.hypot(edge.mid.x - edge.start.x, edge.mid.y - edge.start.y) / NEAR_LABEL_SCALE
  const needed = w + GLYPH.hubRadius + GLYPH.arcHalfWide + 2 * COMPLEX.clearance
  if (room < needed) return null

  const h = COMPLEX.height
  const rows = Math.max(0, ...units.map((u) => u.cofactors.length))
  const below = edge.normal.y <= 0
  // Linjene leses ovenfra og ned i innholdets rekkefølge, og står inntil kapselen: under
  // den starter de øverst, over den er det siste linje som står nærmest.
  for (const unit of units) {
    const count = unit.cofactors.length
    unit.cofactorY = unit.cofactors.map((_, i) => {
      const fromBody = below ? i : count - 1 - i
      const offset = h / 2 + COMPLEX.cofactorGap + COMPLEX.cofactorLine * (fromBody + 0.5)
      return below ? offset : -offset
    })
  }
  const labels = rows > 0 ? COMPLEX.cofactorGap + rows * COMPLEX.cofactorLine : 0
  return {
    units,
    x: -w / 2,
    y: -h / 2,
    w,
    h,
    below,
    box: { x: -w / 2, y: below ? -h / 2 : -h / 2 - labels, w, h: h + labels },
  }
}

/** Boksen fra complexGlyph() i verdenskoordinater, ved etikettskala `scale`. */
export function complexBox(
  edge: Pick<PlacedEdge, 'lead'>,
  glyph: ComplexGlyph,
  scale: number,
): Box {
  return {
    x: edge.lead.x + glyph.box.x * scale,
    y: edge.lead.y + glyph.box.y * scale,
    w: glyph.box.w * scale,
    h: glyph.box.h * scale,
  }
}

/** «E1 (TPP), E2 (liponsyre, CoA)»: tegnet som tekst, til skjermlesere. */
export function complexText(glyph: ComplexGlyph): string {
  return glyph.units
    .map((u) => (u.cofactors.length > 0 ? `${u.label} (${u.cofactors.join(', ')})` : u.label))
    .join(', ')
}
