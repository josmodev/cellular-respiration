// Avspilling, «Spør meg først» og veier vist steg for steg i «Følg et molekyl»: rene
// funksjoner uten nettleser (INTEGRATION.md §7.1, §7.6). Ingen biokjemi her: hva som er et
// reaksjonstrinn og hvilke trinn en vei har, kommer fra ruten (src/derive/journey.ts).
import type { RouteEntry } from './journey'
import { reactionOf } from './journey'

/** Fartene avspillingen kan gå med, i rekkefølgen fartsknappen går gjennom dem. */
export const PLAY_SPEEDS = [0.75, 1, 1.5, 2] as const
export type PlaySpeed = (typeof PLAY_SPEEDS)[number]

/** Ventetiden per steg: 2,4 s pluss 0,17 s per ord i setningen kortet viser, delt på farten. */
export const PLAY_BASE_MS = 2400
export const PLAY_PER_WORD_MS = 170

/** Neste fart etter `speed` (etter 2× kommer 0,75×). Ukjent fart gir 1×. */
export function nextSpeed(speed: number): PlaySpeed {
  const at = PLAY_SPEEDS.findIndex((candidate) => candidate === speed)
  return at < 0 ? 1 : PLAY_SPEEDS[(at + 1) % PLAY_SPEEDS.length]
}

/** Antall ord i en tekst (mellomrom skiller). */
export function wordCount(text: string | null | undefined): number {
  return (text ?? '').split(/\s+/).filter((word) => word !== '').length
}

/** Hvor lenge avspillingen står på et steg med denne setningen, i millisekunder. */
export function playDelay(text: string | null | undefined, speed: number): number {
  const factor = speed > 0 ? speed : 1
  return Math.round((PLAY_BASE_MS + PLAY_PER_WORD_MS * wordCount(text)) / factor)
}

/** Sant når trinnet er et veivalg. */
export function isChoice(entry: RouteEntry | null | undefined): boolean {
  const step = entry?.step
  return !!step && 'kind' in step && step.kind === 'choice'
}

/**
 * Sant når avspillingen skal stoppe på dette trinnet: ved et veivalg som ikke er tatt, og
 * på siste trinn.
 */
export function playStopsAt(
  route: readonly RouteEntry[],
  index: number,
  made: (choiceId: string) => boolean,
): boolean {
  const entry = route[index]
  if (!entry || index >= route.length - 1) return true
  const step = entry.step
  return !!step && 'kind' in step && step.kind === 'choice' && !made(step.id)
}

/**
 * Sant når «Spør meg først» spør før dette trinnet: trinn med en reaksjon (også et trinn i en
 * vei vist steg for steg). Steder, veivalg, en hel vei som ett trinn og regnskapet spørres
 * ikke om.
 */
export function asksFirst(entry: RouteEntry | null | undefined): boolean {
  return !!entry && reactionOf(entry) !== null
}

/** Veitrinnet en bryter gjelder for, og bryteren, når trinnet er en vei eller et trinn i en. */
export function switchOf(entry: RouteEntry | null | undefined): string | null {
  if (!entry) return null
  if (entry.sub) return entry.sub.parent.expand ?? null
  const step = entry.step
  return step && 'kind' in step && step.kind === 'pathway' ? (step.expand ?? null) : null
}

/**
 * Trinnet man skal stå på når en bryter slås av eller på: står man på veien som ett trinn,
 * går man til veiens første trinn; står man på et trinn i veien, går man til veien som ett
 * trinn. Ellers blir man stående. `route` er den nye ruten.
 */
export function stepAfterSwitch(
  here: RouteEntry | null,
  route: readonly RouteEntry[],
  on: boolean,
): string | null {
  if (!here) return route[0]?.id ?? null
  const owner = here.sub?.parent ?? (here.step && 'kind' in here.step ? here.step : null)
  const ownerId = owner && 'kind' in owner && owner.kind === 'pathway' ? owner.id : null
  if (ownerId) {
    const target = on
      ? route.find((entry) => entry.sub?.parent.id === ownerId)
      : route.find((entry) => entry.id === ownerId)
    if (target) return target.id
  }
  return route.some((entry) => entry.id === here.id) ? here.id : (route[0]?.id ?? null)
}

/** Bryterne som et sett, slik `routeOf` tar dem. */
export function switchSet(list: readonly string[] = []): ReadonlySet<string> {
  return new Set(list)
}

/** Et nytt sett med `id` lagt til (settet som var, endres ikke). */
export function withMember(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return new Set([...set, id])
}
