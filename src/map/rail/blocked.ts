// Hvilke verktøy i skinnen som er slått av en stund, og hvorfor. MapView bruker svaret til
// knappene (MapRail `disabled`), til hurtigtastene, til å lukke et panel som står åpent når
// verktøyet slås av, og til å avvise et valg i et slikt panel.
import { RAIL_UI, type RailTool } from './text'

/** Det som slår av verktøy: kartquizen og en reise. */
export interface RailMode {
  quiz: boolean
  journey: boolean
}

/**
 * Verktøyene som er slått av, med grunnen (tittelen på knappen).
 * - Kartquizen: «Skjul navn» (quizen styrer navnene), «Følg» (reisen forlates) og «Fokus»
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
