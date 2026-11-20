// Kartets side av øktmaskene (src/quiz/mask.ts): det tegnekoden trenger utover
// `app.isHidden`. Rene funksjoner, så de kan testes uten nettleser.
import type { MaskGroup } from '../quiz/mask'
import { GLYPH } from '../derive/layout'
import type { EdgeState } from './view'

/**
 * Lengden på en blank etikett når masken ber om fast lengde (etikettenheter). Samme bredde
 * for alle blanke av samme type, så lengden ikke røper navnet. Enzymnavnene har alltid fast
 * bredde (GLYPH.hiddenWidth), også uten maske.
 */
export const FIXED_BLANK = {
  /** Stoffnavn ved stasjonene: den korte bredden, som får plass også der stasjonene står tett. */
  station: GLYPH.hiddenShortWidth,
  /** Veinavn på kartet (nivået «vei»). */
  pathwayName: 120,
  /** Teksten i en stubb («til lipidsyntese»). */
  port: 72,
  /** Navn i nivået «celle» (veinavn og landemerker), i navnets egen skala. */
  far: 90,
} as const

/** Spør-funksjonen tegnekoden får (app.isHidden). */
export type HiddenQuery = (group: MaskGroup, id: string) => boolean

/**
 * Tilstanden hvert trinn tegnes i med masken: det masken skjuler ved pilen, lagt til den
 * tilstanden trinnet ellers har (fokus, ukevalg). Uten noe skjult er svaret `base` selv.
 *
 *   irreversible   tegnes som et reversibelt trinn (hode i begge ender, åpent trinnummer)
 *   rate-limiting  romben blir en vanlig ring
 *   neutral        i tillegg enkelt spor i stedet for dobbeltsporet, og én nøytral strek:
 *                  uten pilhoder og uten trinnummer (ellers ville tomme ringer vist hvor
 *                  mange trinn veien har)
 */
export function maskEdgeStates(
  reactions: readonly string[],
  base: ReadonlyMap<string, EdgeState>,
  hidden: HiddenQuery,
): ReadonlyMap<string, EdgeState> {
  let out: Map<string, EdgeState> | null = null
  for (const id of reactions) {
    const neutral = hidden('neutral', id)
    const irreversible = neutral || hidden('irreversible', id)
    const rateLimiting = neutral || hidden('rate-limiting', id)
    if (!irreversible && !rateLimiting && !neutral) continue
    out ??= new Map(base)
    out.set(id, {
      ...base.get(id),
      plain: { irreversible, rateLimiting, multiple: neutral, bare: neutral },
    })
  }
  return out ?? base
}

/**
 * Venstre kant på en blank stubbetikett med fast bredde `width`, i samme ende av stubben
 * som etiketten ellers står: forankret i venstre kant, i høyre kant, eller midt på.
 */
export function fixedPillX(pill: { x: number; w: number }, width: number): number {
  if (pill.x >= -1) return pill.x
  if (pill.x + pill.w <= 1) return pill.x + pill.w - width
  return pill.x + pill.w / 2 - width / 2
}
