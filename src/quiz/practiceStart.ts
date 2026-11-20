// Å starte en runde i trappen: oppgavene velges og ordnes (session.ts), og trinnverdien før
// runden huskes til oppsummeringen. Ren logikk, så den kan testes uten nettleser.
import type { Progress } from './progress'
import { stairProgressOf } from './progress'
import { planRound, type Session, startSession } from './session'
import {
  type AreaStair,
  nextRound,
  type Round,
  stepStatus,
  type Stairs,
  type StepNo,
} from './stair'

/** Trinnene som kan øves i kartet nå (Ø3: bare trinn 2). */
export const MAP_STEPS: readonly StepNo[] = [2]

export function stairOfArea(stairs: Stairs, areaId: string): AreaStair | undefined {
  return stairs.areas.find((stair) => stair.area.id === areaId)
}

/** Runden som tilbys i trinn 2 for temaet (høyeste nådd, ellers A). */
export function offeredRound(progress: Progress, areaId: string, step: 2 | 3 = 2): Round {
  const stored = Object.hasOwn(progress.stairs, areaId) ? progress.stairs[areaId] : undefined
  return nextRound(step, stored?.round?.[step]) ?? 'A'
}

/** Trinnverdien nå (0–1) for et trinn i et tema. */
export function stepValue(stair: AreaStair, step: StepNo, progress: Progress, now: Date): number {
  const own = stairProgressOf(progress, stair.area.id)
  return stepStatus(stair.steps[step - 1], own, now, own.passed?.[step]).value
}

/**
 * En ny runde i trinn 2 for temaet, eller null når temaet ikke finnes i pensum hittil, eller
 * runden ikke har noen oppgaver.
 */
export function buildRound(
  stairs: Stairs,
  progress: Progress,
  areaId: string,
  round: Round,
  now: Date,
  seed: number,
): Session | null {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return null
  const step = stair.steps[1]
  const chunks = planRound(step, round, stairProgressOf(progress, areaId), now, seed)
  return startSession({
    areaId,
    step: 2,
    round,
    chunks,
    valueBefore: stepValue(stair, 2, progress, now),
    seed,
  })
}
