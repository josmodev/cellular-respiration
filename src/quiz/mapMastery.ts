// Kartet farget etter mestring (SPEC.md §5.7) som ren logikk: klassen 0–4 per tema, merket
// ved veinavnet («2/4», «4/4 ✓», klokke), hvilken vei som bærer merket, og hvilke reaksjoner
// som har svake oppgaver (åpen ring ved pilen i nivået «vei»).
//
// Ingen egen beregning av trappen: tilstanden per trinn kommer fra radene på Øv-siden
// (overview.ts, som bruker stairStatus), og verdien per oppgave fra taskValue. Alt her regnes
// når fremdriften eller pensumvalget endres, aldri mens kartet zoomes.
import { overviewWeeks, type OverviewRow } from './overview'
import type { Progress } from './progress'
import {
  atLeast,
  READY_THRESHOLD,
  type Stairs,
  type StepNo,
  type StepStatus,
  taskValue,
} from './stair'

/**
 * Klassen: høyeste trinn som er bestått, under det laveste trinnet som trenger repetisjon
 * (SPEC 5.7: et trinn som trenger repetisjon, senker klassen). 0 = ingen.
 */
export type MasteryClass = 0 | 1 | 2 | 3 | 4

export const MASTERY_CLASSES: readonly MasteryClass[] = [0, 1, 2, 3, 4]

export interface AreaMastery {
  areaId: string
  cls: MasteryClass
  /** Noe er gjort i temaet (som «begynt» på Øv-siden). */
  started: boolean
  /** Trinnene med strek telles ikke: «3/3 ✓» når trinn 2 ikke er tegnet. */
  of: number
  /**
   * Telleren i merket: trinnene (uten strek) som er bestått og ikke trenger repetisjon. Uten
   * hull i trappen er den lik klassen; med hull (trinn 3 bestått, trinn 2 ikke) sier merket
   * hvor mange som faktisk er bestått, mens fargen følger det høyeste.
   */
  reached: number
  /** Alle trinn uten strek er bestått, og ingen trenger repetisjon. */
  done: boolean
  /** Et bestått trinn trenger repetisjon: klokke etter merket. */
  rep: boolean
}

/**
 * Klassen og merket for ett tema ut fra trappens tilstand (stairStatus). Et trinn som trenger
 * repetisjon (`rep`), teller ikke som bestått: klassen er det høyeste trinnet som er bestått
 * og ikke trenger repetisjon (SPEC 5.7). Med trinn 3 og 4 bestått og trinn 1 og 2 til
 * repetisjon er klassen 4, men streken er ikke tykk og merket sier «2/4 ◷»: tykkelsen og
 * haken betyr «alt bestått» (`done`). Et trinn med strek (`na`) teller aldri.
 */
export function masteryOfStatuses(
  areaId: string,
  statuses: readonly StepStatus[],
  started: boolean,
): AreaMastery {
  const live = statuses.filter((status) => status.state !== 'na')
  let cls: MasteryClass = 0
  for (const status of live) {
    if (status.state === 'passed' && status.step > cls) {
      cls = status.step as StepNo
    }
  }
  const rep = live.some((status) => status.state === 'rep')
  const reached = live.filter((status) => status.state === 'passed').length
  const done = live.length > 0 && live.every((status) => status.state === 'passed')
  return { areaId, cls, started, of: live.length, reached, done, rep }
}

function masteryOfRow(row: OverviewRow): AreaMastery {
  return masteryOfStatuses(row.areaId, row.statuses, row.started)
}

/** Klassen per tema, i pensum hittil (samme rader som Øv-siden). */
export function areaMasteries(
  stairs: Pick<Stairs, 'areas'>,
  progress: Progress,
  now: Date,
): Map<string, AreaMastery> {
  const out = new Map<string, AreaMastery>()
  for (const week of overviewWeeks(stairs, progress, now)) {
    for (const row of week.rows) out.set(row.areaId, masteryOfRow(row))
  }
  return out
}

/** Merket ved veinavnet. */
export interface MasteryBadge {
  /** Klassen til temaet: tallet i merket får klassens farge. */
  cls: MasteryClass
  /** «2/4», «4/4» eller «0/4». */
  count: string
  /** Haken: alle tellende trinn er bestått. */
  check: boolean
  /** Klokken: et bestått trinn trenger repetisjon. */
  clock: boolean
}

/** Merket for et tema, eller null når det ikke er begynt (SPEC 5.7: «Ikke begynt: ingen»). */
export function masteryBadge(mastery: AreaMastery): MasteryBadge | null {
  if (!mastery.started || mastery.of === 0) return null
  return {
    cls: mastery.cls,
    count: `${mastery.reached}/${mastery.of}`,
    check: mastery.done,
    clock: mastery.rep,
  }
}

/** Tegnene i merket. De bredeste merkene (`MASTERY_BADGES_WIDEST`) testes mot ukeflagget. */
export const BADGE_CHECK = '✓'
export const BADGE_CLOCK = '◷'

/**
 * Merket som tekst etter veinavnet: « 2/4», « 4/4 ✓», « 1/4 ◷». Kort form (der bare
 * « · 00» får plass etter navnet): bare tallene. Haken og klokken står da ikke, men
 * skjermleseretiketten sier det samme, og tegnforklaringen sier at kortformen finnes.
 */
export function badgeText(badge: MasteryBadge, short = false): string {
  if (short) return ` ${badge.count}`
  return ` ${badge.count}${badge.check ? ` ${BADGE_CHECK}` : ''}${badge.clock ? ` ${BADGE_CLOCK}` : ''}`
}

/** Det samme på egen linje under navnet (rang 1): uten mellomrom foran. */
export function badgeLineText(badge: MasteryBadge): string {
  return badgeText(badge).trimStart()
}

/**
 * De bredeste merkene som kan stå (tallene har ett siffer: høyst fire trinn). Hake og klokke
 * står aldri sammen: haken krever at ingen trinn trenger repetisjon.
 */
export const MASTERY_BADGES_WIDEST: readonly MasteryBadge[] = [
  { cls: 4, count: '4/4', check: true, clock: false },
  { cls: 3, count: '3/4', check: false, clock: true },
]

/** Klokken tegnes litt større enn tallene (far.css, .mk-far-clock). */
export const BADGE_CLOCK_SCALE = 1.15

/* ---------- veiene på kartet ---------- */

/** Hvordan én tegnet vei (eller planlagt antydning) står med mestringsfargen på. */
export interface RouteMastery {
  /** Klassen til temaet veien hører til, eller null for en vei uten tema (dempet). */
  cls: MasteryClass | null
  /**
   * Alle tellende trinn i temaet er bestått, og ingen trenger repetisjon («4/4 ✓»). Bare da
   * blir streken tykkere: tykkelsen betyr «alt bestått», ikke bare klasse 4.
   */
  done: boolean
  /** Merket, bare på temaets hovedvei, og bare når temaet er begynt. */
  badge: MasteryBadge | null
  /** Temaet (til etiketten for skjermlesere). */
  areaId: string | null
}

/** Et tema slik kartet trenger det: id og veiene i rekkefølgen de gås (`walkOrder`). */
export interface MasteryArea {
  id: string
  /** Veiene i temaet. Den første som står på kartet, bærer merket (SPEC 5.7, 6.1). */
  walkOrder: readonly string[]
}

/**
 * Klassen og merket per vei i nivået «celle». En vei hører til det første temaet som har
 * den (eller en av veiene den står for, `members`) blant veiene sine. Merket står ved navnet
 * til den første veien i temaets `walkOrder` som har et navn på kartet, én gang per tema.
 */
export function routeMasteries(
  routes: readonly { pathway: string; members: readonly string[]; named: boolean }[],
  areas: readonly MasteryArea[],
  masteries: ReadonlyMap<string, AreaMastery>,
): Map<string, RouteMastery> {
  const areaOfPathway = new Map<string, string>()
  for (const area of areas) {
    for (const pathway of area.walkOrder) {
      if (!areaOfPathway.has(pathway)) areaOfPathway.set(pathway, area.id)
    }
  }
  const out = new Map<string, RouteMastery>()
  const routeOfPathway = new Map<string, string>()
  for (const route of routes) {
    const ids = [route.pathway, ...route.members]
    for (const id of ids) if (!routeOfPathway.has(id)) routeOfPathway.set(id, route.pathway)
    const areaId = ids.map((id) => areaOfPathway.get(id)).find((id) => id !== undefined) ?? null
    const mastery = areaId ? masteries.get(areaId) : undefined
    out.set(route.pathway, {
      cls: mastery ? mastery.cls : null,
      done: mastery ? mastery.done : false,
      badge: null,
      areaId,
    })
  }
  const named = new Set(routes.filter((route) => route.named).map((route) => route.pathway))
  for (const area of areas) {
    const mastery = masteries.get(area.id)
    if (!mastery) continue
    const badge = masteryBadge(mastery)
    if (!badge) continue
    const main = area.walkOrder
      .map((id) => routeOfPathway.get(id))
      .find((route) => route !== undefined && named.has(route))
    const entry = main ? out.get(main) : undefined
    // Én merkeplass per vei: har et annet tema alt satt merket der, står det.
    if (entry && entry.badge === null) entry.badge = badge
  }
  return out
}

/** Det kartet får når mestringsfargen er på (MapCanvas). */
export interface MapMastery {
  areas: readonly MasteryArea[]
  masteries: ReadonlyMap<string, AreaMastery>
  /** Reaksjonene med svake oppgaver (weakReactions). */
  weak: ReadonlySet<string>
}

/**
 * Alt kartet trenger for mestringsfargen, regnet én gang per endring i fremdriften eller
 * pensumvalget. Temaets `walkOrder` er rekkefølgen veiene står i temaet (SPEC 6.1: standard
 * når feltet ikke finnes i innholdet).
 */
export function mapMastery(stairs: Stairs, progress: Progress, now: Date): MapMastery {
  return {
    areas: stairs.areas.map((stair) => ({ id: stair.area.id, walkOrder: stair.area.pathways })),
    masteries: areaMasteries(stairs, progress, now),
    weak: weakReactions(stairs, progress, now),
  }
}

/* ---------- svake reaksjoner (nivået «vei» og innover) ---------- */

/**
 * Reaksjonene med svake oppgaver: snittet av oppgaveverdiene (taskValue) for oppgavene med
 * reaksjonens `reactionId` er under `READY_THRESHOLD`. Bare oppgaver du har prøvd, er med i
 * snittet: en usett oppgave er ikke svak, bare ny (ellers ville hele kartet vært merket før
 * første økt).
 */
export function weakReactions(
  stairs: Pick<Stairs, 'tasks'>,
  progress: Pick<Progress, 'results' | 'cards'>,
  now: Date,
): Set<string> {
  const sums = new Map<string, { sum: number; n: number }>()
  for (const task of stairs.tasks.values()) {
    if (!task.reactionId) continue
    const result = Object.hasOwn(progress.results, task.key)
      ? progress.results[task.key]
      : undefined
    if (!result || result.history.length === 0) continue
    const state = Object.hasOwn(progress.cards, task.key) ? progress.cards[task.key] : undefined
    const entry = sums.get(task.reactionId) ?? { sum: 0, n: 0 }
    entry.sum += taskValue(result, state, now)
    entry.n += 1
    sums.set(task.reactionId, entry)
  }
  const out = new Set<string>()
  for (const [reaction, { sum, n }] of sums) {
    if (!atLeast(sum / n, READY_THRESHOLD)) out.add(reaction)
  }
  return out
}
