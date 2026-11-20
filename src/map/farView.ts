// Nivået «celle» slik komponentene tegner det: navnene samlet per plassering, hodet på et
// returløp, skalaen navnene tegnes i og fremhevingen av hver vei. Rene funksjoner uten
// Svelte og uten biokjemi. Selve plasseringen er regnet ut på forhånd (src/derive/far.ts).
import type { FarLink, FarName, FarNamePlace, FarRoute } from '../derive/far'
import type { FocusMarks } from '../derive/focus'
import { type MapLayout, pathAnchor, pathLength } from '../derive/layout'
import type { Graph } from '../model/graph'
import { NAME_TIER_SCALES } from './lod'
import { pathwayInFocus } from './focus'
import { spaceColour } from './view'
import type { RouteEmphasis } from './week'

/** Én plassering av et navn og trinnene den gjelder for. */
export interface FarPlaceView {
  place: FarNamePlace
  /** Trinnene plasseringen brukes på, stigende. */
  tiers: number[]
  /** Plasseringen gjelder bare når veien er fremhevet (FarName.lit). */
  lit: boolean
  /** Fargen bak teksten: rommet midten av navnet står i. */
  halo: string
}

/** To plasseringer er like når navnet står på samme sted og i samme form. */
function samePlace(a: FarNamePlace, b: FarNamePlace): boolean {
  return (
    a.at.x === b.at.x &&
    a.at.y === b.at.y &&
    a.anchor === b.anchor &&
    a.dx === b.dx &&
    a.dy === b.dy &&
    a.font === b.font &&
    a.spacing === b.spacing &&
    a.lines.join('\n') === b.lines.join('\n') &&
    (a.sub?.text ?? null) === (b.sub?.text ?? null) &&
    (a.sub?.dy ?? null) === (b.sub?.dy ?? null) &&
    a.flag.dy === b.flag.dy
  )
}

/**
 * Fargen bak et navn som står i blodbåndet, ellers rommet punktet ligger i. `blood` er
 * båndet [fra y, til y] (FarLayout.blood).
 */
export function haloAt(
  graph: Graph,
  map: MapLayout,
  blood: readonly [number, number] | null,
  x: number,
  y: number,
): string {
  if (blood && y >= blood[0] && y <= blood[1]) return 'var(--blood)'
  return spaceColour(graph, map, x, y)
}

/**
 * Plasseringene til et navn, slått sammen når den samme gjelder flere trinn etter
 * hverandre. De vanlige først, så de som bare gjelder når veien er fremhevet.
 */
export function farPlaces(name: FarName, halo: (x: number, y: number) => string): FarPlaceView[] {
  const out: FarPlaceView[] = []
  const add = (list: readonly (FarNamePlace | null)[], lit: boolean) => {
    let current: FarPlaceView | null = null
    list.forEach((place, tier) => {
      if (!place) {
        current = null
        return
      }
      if (current && samePlace(current.place, place)) {
        current.tiers.push(tier)
        return
      }
      // Midten av navnet ved den typiske skalaen for trinnet.
      const k = NAME_TIER_SCALES[tier]
      const cx = place.at.x + (place.box.x + place.box.w / 2) / k
      const cy = place.at.y + (place.box.y + place.box.h / 2) / k
      current = { place, tiers: [tier], lit, halo: halo(cx, cy) }
      out.push(current)
    })
  }
  add(name.places, false)
  add(name.lit ?? [], true)
  return out
}

/** Klassene som sier hvilke trinn en plassering gjelder for («mk-p-t0 mk-p-t1»). */
export function tierClasses(tiers: readonly number[], prefix: string): string {
  return tiers.map((tier) => `${prefix}${tier}`).join(' ')
}

/** Hodet i enden av et returløp: punktet og retningen (grader) i enden av siste delbane. */
export function routeEnd(d: string): { x: number; y: number; angle: number } | null {
  const parts = d
    .split(/(?=M)/)
    .map((part) => part.trim())
    .filter((part) => /[LC]/.test(part))
  const last = parts[parts.length - 1]
  if (!last) return null
  const end = pathAnchor(last, pathLength(last))
  return { x: end.x, y: end.y, angle: end.angle }
}

/** Trinnene i skalaen navnene i nivået «celle» tegnes i (2,5 % per trinn). */
const NAME_SCALE_STEP = 0.025

/**
 * Verdensenheter per piksel for navnene i nivået «celle», i trinn på 2,5 %. Skalaen settes
 * som én variabel på kartet. Den skifter bare når zoomen krysser et trinn, så navnene
 * tegnes på nytt noen få ganger i sekundet mens man zoomer, ikke i hvert bilde.
 */
export function farNameScale(k: number): number {
  const step = Math.round(Math.log(1 / k) / NAME_SCALE_STEP)
  return Number(Math.exp(step * NAME_SCALE_STEP).toFixed(4))
}

/** Hvordan en vei står i nivået «celle» akkurat nå. */
export interface FarState {
  /** Fremhevet av ukevalget: bånd under linjen, og navnet fra trinn 1. */
  week: boolean
  /** Ukeflagget etter navnet («· uke 13»), eller null. */
  flagWeek: number | null
  /** Tegnes og navngis på alle trinn (fremhevet av ukevalget, eller i fokus). */
  forced: boolean
  /** Tonet ned: utenfor ukevalget eller fokus. Kan fortsatt velges. */
  dimmed: boolean
}

/** En vei uten ukevalg og fokus. */
export const PLAIN_STATE: FarState = { week: false, flagWeek: null, forced: false, dimmed: false }

/**
 * Fremhevingen av en vei (og veiene i området den eier). Uten ukevalg og fokus står alt
 * som vanlig. Med ukevalg er veien fremhevet når én av veiene i området er det. Flagget
 * følger samme regel som uken til én vei (matchedWeek: den seneste uken filteret dekker):
 * er én fremhevet vei i området fra den valgte uken, får området ikke flagg, ellers står
 * den seneste av ukene. Med fokus er veien i fokus når én av veiene i området er det.
 */
export function farState(
  members: readonly string[],
  emphasis: ReadonlyMap<string, RouteEmphasis> | null,
  focus: FocusMarks | null,
  map: MapLayout,
): FarState {
  if (!emphasis && !focus) return PLAIN_STATE
  let week = false
  let flagWeek: number | null = null
  let current = false
  if (emphasis) {
    for (const id of members) {
      const state = emphasis.get(id)
      if (!state?.on) continue
      week = true
      if (state.flagWeek === null) current = true
      else if (flagWeek === null || state.flagWeek > flagWeek) flagWeek = state.flagWeek
    }
  }
  const focused = focus !== null && members.some((id) => pathwayInFocus(focus, map, id))
  return {
    week,
    flagWeek: week && !current ? flagWeek : null,
    forced: week || focused,
    dimmed: (emphasis !== null && !week) || (focus !== null && !focused),
  }
}

/** Fremhevingen av en etappe: som veien den hører til. */
export function farLinkState(
  link: FarLink,
  routes: readonly FarRoute[],
  emphasis: ReadonlyMap<string, RouteEmphasis> | null,
  focus: FocusMarks | null,
  map: MapLayout,
): FarState {
  const owner = routes.find((route) => route.members.includes(link.route))
  return farState(owner?.members ?? [link.route], emphasis, focus, map)
}

/**
 * Veiene et klikk på en etappe avslører når veinavnene er skjult («Skjul navn» → Veinavn):
 * veien etappen hører til (den klikket velger) og veien den står i (eieren), uten dobbelt.
 * Null når ingen av navnene er skjult. Slik krever hver etappe like mange klikk: ett som
 * avslører, og ett som velger veien uten at panelet holder navnet tilbake.
 */
export function linkReveal(
  link: Pick<FarLink, 'route'>,
  routes: readonly Pick<FarRoute, 'pathway' | 'members'>[],
  hidden: (pathway: string) => boolean,
): string[] | null {
  const owner = routes.find((route) => route.members.includes(link.route))?.pathway ?? link.route
  const ids = [...new Set([link.route, owner])]
  return ids.some(hidden) ? ids : null
}
