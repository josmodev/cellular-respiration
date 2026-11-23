// Hvilke verktøy i skinnen som er slått av en stund, og hvorfor. MapView bruker svaret til
// knappene (MapRail `disabled`), til hurtigtastene, til å lukke et panel som står åpent når
// verktøyet slås av, og til å avvise et valg i et slikt panel.
import type { HideGroup } from '../../store/app.svelte'
import { RAIL_UI, type RailTool } from './text'

/** Det som slår av verktøy: en øvingsøkt (`quiz`, tidligere kartquizen) og en reise. */
export interface RailMode {
  quiz: boolean
  journey: boolean
}

/**
 * Verktøyene som er slått av, med grunnen (tittelen på knappen).
 * - En økt: «Skjul navn» (øvingen styrer navnene), «Følg» (reisen settes på pause) og «Fokus»
 *   (nedtoningen ville vist hvor svaret står).
 * - En reise: «Fokus». Reisen toner ned kartet selv, og fokus venter til reisen forlates.
 */
export function blockedTools(mode: RailMode): Partial<Record<RailTool, string>> {
  if (mode.quiz) {
    return { hide: RAIL_UI.hideInQuiz, follow: RAIL_UI.followInQuiz, focus: RAIL_UI.focusInQuiz }
  }
  if (mode.journey) return { focus: RAIL_UI.focusInJourney }
  return {}
}

/** Panelet som står åpent, eller null når verktøyet er slått av (da skal panelet lukkes). */
export function openTool(
  tool: RailTool | null,
  blocked: Partial<Record<RailTool, string>>,
): RailTool | null {
  return tool !== null && blocked[tool] !== undefined ? null : tool
}

/**
 * Verktøyene som i tillegg er slått av mens en øktmaske står (src/quiz/mask.ts): «Skjul
 * navn» (masken styrer hva som er skjult), «Følg» (reisen og øvingen deler kartet),
 * «Fokus» (kartet viser temaet det øves på) og «Moduluke» (ukevalget virker ikke under
 * masken, og panelet lister veinavnene i klartekst). Uten maske: `blocked` uendret.
 */
export function maskBlocked(
  blocked: Partial<Record<RailTool, string>>,
  masked: boolean,
): Partial<Record<RailTool, string>> {
  if (!masked) return blocked
  return {
    ...blocked,
    hide: RAIL_UI.hideInMask,
    follow: RAIL_UI.followInMask,
    focus: RAIL_UI.focusInMask,
    week: RAIL_UI.weekInMask,
  }
}

/** Det som slår av «Søk». */
export interface SearchMode {
  /** En øvingsøkt går. */
  quiz: boolean
  /** En øktmaske står på kartet. */
  mask: boolean
  /** Et eksamenssett før levering eller dagens repetisjon står (også på pause): journeyLock. */
  locked: 'set' | 'review' | null
  /** En reise («Følg») pågår. Med «Spør meg først» ville søket røpe svaret. */
  journey: boolean
  /** Minst én navnegruppe (stoffer, enzymer, veinavn) er skjult med «Skjul navn». */
  names: boolean
}

/**
 * Grunnen til at «Søk» er slått av, eller null når det kan brukes. Treffene viser navnene
 * (norsk, engelsk, forkortelse), så søket er av når noe skjuler dem eller spør etter dem, og
 * mens en reise pågår (et valg ville flydd kartet bort fra reisen).
 */
export function searchBlocked(mode: SearchMode): string | null {
  if (mode.quiz) return RAIL_UI.searchInQuiz
  if (mode.mask) return RAIL_UI.searchInMask
  if (mode.locked) return RAIL_UI.searchLocked[mode.locked]
  if (mode.journey) return RAIL_UI.searchInJourney
  if (mode.names) return RAIL_UI.searchNamesHidden
  return null
}

/**
 * Sant når «Skjul navn» skjuler navn søket ville vist: stoffer, enzymer eller veinavn.
 * Strukturformlene (og kolonnene i banearket) er ikke navn: de alene slår ikke av søket.
 */
export function nameGroupsHidden(hidden: Readonly<Record<HideGroup, boolean>>): boolean {
  return hidden.metabolites || hidden.enzymes || hidden.routes
}
