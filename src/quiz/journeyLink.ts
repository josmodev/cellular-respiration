// Koblingen mellom reisen («Følg et molekyl») og øvingen (SPEC 2.0, 2.1, 3.3, etappe Ø10).
//
//  - «Kunne det / Kunne det ikke» etter «Vis svaret» i «Spør meg først» lagres under reisens
//    egen nøkkel (`journey:<reise>:<steg>` i `journey`, SPEC 5.4). Uten repetisjon, og uten å
//    telle i trappen: bare til å vise hvilke steg du har vært gjennom.
//  - Når en etappe i reisen er ferdig, tilbyr reisen én linje inn til temaet etappen hører
//    til («Øv glykolysen: trinn 1 →»). Temaet utledes av etappens vei, ikke skrevet for hånd.
//  - Reisen viser navnene på kartet og i loggen. Under et eksamenssett og dagens repetisjon
//    kan den derfor ikke startes: det ville røpe svar på oppgaver som ikke er stilt ennå.
//
// Rene funksjoner, så de kan testes uten nettleser.
import type { JourneyEntry } from './progress'

/** Nøkkelen et reisesteg lagres under: `journey:<reise>:<steg>`. */
export function journeyStepKey(journeyId: string, stepId: string): string {
  return `journey:${journeyId}:${stepId}`
}

/**
 * Svarene som er lagret for reisens steg, per steg-id (bare stegene i `stepIds`, så et steg
 * som ikke står i ruten nå, ikke telles).
 */
export function journeyAnswers(
  saved: Readonly<Record<string, JourneyEntry>>,
  journeyId: string,
  stepIds: readonly string[],
): Map<string, JourneyEntry> {
  const out = new Map<string, JourneyEntry>()
  for (const id of stepIds) {
    const key = journeyStepKey(journeyId, id)
    if (Object.hasOwn(saved, key)) out.set(id, saved[key])
  }
  return out
}

/**
 * Det et steg i ruten trenger å vise for koblingen: id-en og etappens vei. En etappe med
 * `practice: false` (lipolysen i fettreisen) kobles ikke til noe tema.
 */
export interface LinkedEntry {
  id: string
  stage: { pathway?: string; practice?: boolean; practiceLine?: boolean }
}

/** Veien etappen kobles til øvingen gjennom, eller undefined. */
function linkedPathway(entry: LinkedEntry | undefined): string | undefined {
  return entry?.stage.practice === false ? undefined : entry?.stage.pathway
}

/**
 * Temaet en etappe som slutter på steg `index`, hører til, eller null. En etappe er ferdig på
 * siste steg før ruten går over til et annet tema (eller til et steg uten vei: veivalget,
 * regnskapet). Glykolysens to etapper (forberedelse og utbytte) er samme tema, så linjen
 * kommer først etter utbyttefasen.
 */
export function stageEndArea(
  route: readonly LinkedEntry[],
  index: number,
  areaOf: (pathwayId: string) => string | null,
): string | null {
  // En etappe med `practiceLine: false` tilbyr ingen linje, men teller som tema for steget før.
  if (route[index]?.stage.practiceLine === false) return null
  const here = linkedPathway(route[index])
  const area = here ? areaOf(here) : null
  if (!area) return null
  const next = linkedPathway(route[index + 1])
  const nextArea = next ? areaOf(next) : null
  return nextArea === area ? null : area
}

/**
 * Temaet steg `index` hører til, og om etappen slutter der (`end`), eller null for et steg
 * uten vei eller utenfor temaene. På telefon skjuler reisearket skinnen med «Øv», så reisen
 * tilbyr linjen inn til temaet også midt i etappen (kontrollen av Ø10); på bred skjerm bare
 * når etappen er ferdig.
 */
export function stageAreaAt(
  route: readonly LinkedEntry[],
  index: number,
  areaOf: (pathwayId: string) => string | null,
): { area: string; end: boolean } | null {
  if (route[index]?.stage.practiceLine === false) return null
  const here = linkedPathway(route[index])
  const area = here ? areaOf(here) : null
  if (!area) return null
  return { area, end: stageEndArea(route, index, areaOf) === area }
}

/** Det som stenger reisen: et eksamenssett før fasit, eller dagens repetisjon som går. */
export type JourneyLock = 'set' | 'review'

/** Det øktsjekken trenger å vite om økten (også på pause). */
export interface LockSession {
  set?: { phase: string }
  review?: unknown
}

/**
 * Kan reisen ikke startes nå? Et eksamenssett i fasen der du svarer, og dagens repetisjon
 * (alle blokkene, også på pause), stenger reisen: den viser navnene på kartet og i loggen, og
 * oppgavene som venter, kan ikke flyttes bakerst slik en temaøkt gjør. Null ellers (en
 * temaøkt settes på pause, og oppgaven som ble vist, kommer bakerst). Når repetisjonen er
 * ferdig (`reviewDone`, oppsummeringen står), er det ingen oppgaver igjen å røpe, og reisen
 * slippes slik den gjør når et sett er levert.
 */
export function journeyLock(
  session: LockSession | null | undefined,
  reviewDone = false,
): JourneyLock | null {
  if (!session) return null
  if (session.set) return session.set.phase === 'answer' ? 'set' : null
  if (session.review !== undefined && !reviewDone) return 'review'
  return null
}

/** «Glykolysen» → «glykolysen», men «PDH og …» står (forkortelser beholdes). */
export function inSentence(name: string): string {
  const [first, second] = [...name]
  if (!first || !second) return name
  return second === second.toLowerCase() && second !== second.toUpperCase()
    ? first.toLowerCase() + name.slice(first.length)
    : name
}
