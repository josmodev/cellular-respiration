// Fokus på kartet: hva som tones ned når fokus er slått på (sammen med ukevalget), og hvor
// merkene «fra β-oksidasjonen» står. Rene funksjoner. Hva som er i fokus og hvor andre
// veier møter det, regnes ut i src/derive/focus.ts.
//
// Fokus og ukevalget virker sammen: noe står med full styrke bare når det er med i begge.
// Uten fokus er reglene akkurat ukevisningens (src/map/week.ts).
import { type FocusDirection, focusFamily, type FocusMarks, type FocusTag } from '../derive/focus'
import {
  type Box,
  boxesOverlap,
  type MapLayout,
  type PlacedLink,
  textWidth,
} from '../derive/layout'
import { FOCUS_UI } from './nb'
import type { EdgeState, Flow } from './view'
import type { MapMarks } from './week'

const DIMMED: EdgeState = { dimmed: true }

/**
 * Tilstanden hver pil tegnes i med fokus og ukevalg: nedtonet når trinnet faller utenfor
 * ett av dem. Et trinn som står med full styrke, tegnes i retningen veiene i fokus kjører
 * det (glukoneogenesen bruker glykolysens trinn baklengs), ellers i retningen en tegnet vei
 * i ukevalget kjører det. Uten fokus er svaret det samme som weekEdgeStates.
 */
export function combinedEdgeStates(
  map: MapLayout,
  focus: FocusMarks | null,
  week: MapMarks | null,
): Map<string, EdgeState> {
  const states = new Map<string, EdgeState>()
  if (!focus && !week) return states
  for (const edge of map.edges) {
    const id = edge.reaction
    const outside =
      (week !== null && !week.reactions.has(id)) || (focus !== null && !focus.reactions.has(id))
    if (outside) {
      states.set(id, DIMMED)
      continue
    }
    const flow: Flow | undefined = focus ? focus.flows.get(id) : week?.borrowed.get(id)
    if (flow !== undefined && flow !== 'forward') states.set(id, { flow })
  }
  return states
}

/** Det stationDimmed trenger å vite om en stasjon eller en stiplet kopi. */
export interface FocusStation {
  /** Tegnenøkkelen: nodenøkkelen, eller ghostViewKey for en kopi. */
  key: string
  ghost: boolean
  node: { key: string; owner: string }
}

/**
 * Sant når fokus tones ned stasjonen: den hører ikke til noe trinn i fokus. En stiplet
 * kopi hører til veien som eier den, eller trinnet i fokus som går til eller fra den.
 */
export function stationOutOfFocus(focus: FocusMarks | null, station: FocusStation): boolean {
  if (!focus) return false
  if (station.ghost)
    return !focus.ghosts.has(station.key) && !focus.pathways.has(station.node.owner)
  return !focus.nodes.has(station.node.key)
}

/**
 * Sant når en vei (linjen og navnet i nivået «celle», veinavnet) står med full styrke under fokus:
 * veien er i fokus, eller et delområde av den er det (`within` og `partOf` i
 * layout/world.yaml: kortet til oksidativ fosforylering er inngangen til ATP-syntesen).
 */
export function pathwayInFocus(focus: FocusMarks | null, map: MapLayout, id: string): boolean {
  if (!focus) return true
  return focusFamily(map, focus.pathways).has(id)
}

/**
 * Sant når en ledestrek eller stubb står med full styrke under fokus: veien som har den, er
 * i fokus, eller den er forelderen til en vei i fokus og streken står ved en stasjon i fokus
 * (ledestreken fra glukoneogenesen til G6P i ER-lumen under glukoneogenese fra laktat).
 */
export function ownedInFocus(
  focus: FocusMarks | null,
  map: MapLayout,
  owner: string,
  node: string,
): boolean {
  if (!focus) return true
  if (focus.pathways.has(owner)) return true
  return focusFamily(map, focus.pathways).has(owner) && focus.nodes.has(node)
}

/**
 * Sant når en stiplet strek for et delt trinn (PlacedLink) står med full styrke under
 * fokus: trinnet er i fokus, eller veien som har streken er det.
 */
export function linkInFocus(
  focus: FocusMarks | null,
  _map: MapLayout,
  link: Pick<PlacedLink, 'reaction' | 'owner'>,
): boolean {
  if (!focus) return true
  return focus.reactions.has(link.reaction) || focus.pathways.has(link.owner)
}

/** Luft rundt stasjonene i fokus for navnene i celletegningen (verdensenheter). */
const EXTENT_PAD = 160

/**
 * Flaten stasjonene i fokus dekker, med litt luft, eller null uten fokus. Navnene i
 * celletegningen («MITOKONDRIEMATRIKS») som står her, hører til det man ser på og tones
 * ikke ned.
 */
export function focusExtent(map: MapLayout, focus: FocusMarks | null): Box | null {
  if (!focus) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const key of focus.nodes) {
    const node = map.nodes.get(key)
    if (!node) continue
    x0 = Math.min(x0, node.x)
    y0 = Math.min(y0, node.y)
    x1 = Math.max(x1, node.x)
    y1 = Math.max(y1, node.y)
  }
  if (x0 > x1) return null
  return {
    x: x0 - EXTENT_PAD,
    y: y0 - EXTENT_PAD,
    w: x1 - x0 + 2 * EXTENT_PAD,
    h: y1 - y0 + 2 * EXTENT_PAD,
  }
}

/** Sant når punktet ligger i flaten. */
export function insideExtent(box: Box, x: number, y: number): boolean {
  return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h
}

/* ---------- merkene ---------- */

/** Mål på merket, i etikettenheter (skaleres med --ls som navnene). */
export const FOCUS_TAG = {
  font: 10.5,
  /**
   * Kartets kursiv (Source Sans 3, SPEC trinn 8a) er smalere enn textWidth() regner med.
   * Målt på alle merkene: tekst / textWidth ca. 0,78 i median og høyst 0,90. Med faktoren
   * får merkene samme luft som med systemfonten før.
   */
  textScale: 0.92,
  /** Luft mellom teksten og kanten av rammen. */
  pad: 5,
  height: 15,
  /** Luft mellom stasjonen og merket, og mellom merket og det det går utenom. */
  gap: 5,
} as const

/** Teksten på merket: «fra β-oksidasjon», «til glykolysen», «til og fra …». */
export function focusTagText(dir: FocusDirection, name: string): string {
  // «fra elektrontransportkjeden fra suksinat» leses som en feil: et navn som selv har
  // «fra» eller «til» i seg, settes i anførselstegn.
  const shown = /(^|\s)(fra|til)(\s|$)/.test(name) ? FOCUS_UI.quoted(name) : name
  if (dir === 'in') return FOCUS_UI.tagFrom(shown)
  if (dir === 'out') return FOCUS_UI.tagTo(shown)
  return FOCUS_UI.tagBoth(shown)
}

/** Bredden på merket (etikettenheter). */
export function focusTagWidth(text: string): number {
  return textWidth(text, FOCUS_TAG.font) * FOCUS_TAG.textScale + 2 * FOCUS_TAG.pad
}

/** Et merke klart til å tegnes. */
export interface PlacedFocusTag {
  tag: FocusTag
  text: string
  /** Midten av merket (verdenskoordinater). */
  x: number
  y: number
  /** Bredden i etikettenheter. */
  w: number
  /** Flaten merket dekker ved etikettskalaen det ble plassert for. */
  box: Box
  /**
   * Står merket et stykke fra stasjonen (det måtte vike for noe), går en stiplet strek fra
   * kanten av stasjonen til merket: her er starten. Null når merket står inntil stasjonen.
   */
  lead: { x: number; y: number } | null
}

/** Det placeFocusTags trenger for hvert merke. */
export interface FocusTagInput {
  tag: FocusTag
  text: string
  /** Radien på stasjonen merket står ved (etikettenheter). */
  radius: number
}

/** Vinklene (grader, regnet fra pilens retning) merket prøves i, i rekkefølge. */
const TURNS = [0, 28, -28, 56, -56, 90, -90, 125, -125, 160, -160, 180] as const
/** Avstandene fra stasjonen, i hele merkehøyder ut over den første plassen. */
const REACH = [0, 1.4, 2.8] as const

/**
 * Det merkene går utenom. `hard` dekkes aldri: stasjonene, navn, trinnummer, rammene til
 * stubbene, og sporene og pilhodene i fokus. `soft` (spor som er tonet ned) kan dekkes, men
 * det koster (SOFT_COST).
 */
export interface FocusObstacles {
  hard: readonly Box[]
  soft: readonly Box[]
}

/** Hva det koster å dekke noe som er tonet ned, målt i trinn av TURNS. */
const SOFT_COST = 2.5
/** Hva det koster å flytte merket ett trinn i REACH lenger ut. */
const REACH_COST = 1.5

/** Én plass et merke kan stå på: midten, flaten og retningen ut fra stasjonen. */
function tagSpot(
  input: FocusTagInput,
  reach: number,
  turn: number,
  scale: number,
): { x: number; y: number; w: number; box: Box; ux: number; uy: number } {
  const w = focusTagWidth(input.text)
  const size = { w: w * scale, h: FOCUS_TAG.height * scale }
  const base = (input.radius + FOCUS_TAG.gap) * scale
  const angle = ((input.tag.angle + turn) * Math.PI) / 180
  const ux = Math.cos(angle)
  const uy = Math.sin(angle)
  // Midten flyttes ut så langt at kanten av merket nærmest stasjonen står `base` unna.
  const out = base + reach * size.h + (Math.abs(ux) * size.w) / 2 + (Math.abs(uy) * size.h) / 2
  const x = input.tag.x + ux * out
  const y = input.tag.y + uy * out
  return { x, y, w, box: { x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h }, ux, uy }
}

/**
 * Plasser merkene ved etikettskala `scale`. Hver plass får en kostnad: hvor langt den er
 * dreid bort fra pilen fra den andre veien, hvor langt ut fra stasjonen den står, og om den
 * dekker noe som er tonet ned (`obstacles.soft`). Den billigste plassen som ikke dekker et
 * annet merke eller noe i `obstacles.hard`, velges. Slik står merket helst rett ut langs
 * pilen det hører til. Et merke som ikke får noen fri plass, tegnes ikke: kartet hoper ikke
 * opp merker der det er trangt.
 *
 * Merkene som har plassen rett ut langs pilen ledig, plasseres først, så de andre ikke tar
 * den. Deretter merket for veien med flest piler.
 */
export function placeFocusTags(
  inputs: readonly FocusTagInput[],
  obstacles: FocusObstacles,
  scale: number,
): PlacedFocusTag[] {
  const margin = 2 * scale
  const blocked = (box: Box) => obstacles.hard.some((o) => boxesOverlap(box, o, margin))
  const ideal = new Map(inputs.map((input) => [input, !blocked(tagSpot(input, 0, 0, scale).box)]))
  const ordered = [...inputs].sort(
    (a, b) =>
      Number(ideal.get(b)) - Number(ideal.get(a)) ||
      b.tag.count - a.tag.count ||
      a.tag.key.localeCompare(b.tag.key),
  )
  const placed: PlacedFocusTag[] = []
  for (const input of ordered) {
    let best: { spot: PlacedFocusTag; cost: number } | null = null
    for (const [r, reach] of REACH.entries()) {
      for (const [t, turn] of TURNS.entries()) {
        const cost0 = Math.ceil(t / 2) + r * REACH_COST
        if (best && cost0 >= best.cost) continue
        const { x, y, w, box, ux, uy } = tagSpot(input, reach, turn, scale)
        const hits = (o: Box) => boxesOverlap(box, o, margin)
        if (blocked(box) || placed.some((p) => hits(p.box))) continue
        const cost = cost0 + (obstacles.soft.some(hits) ? SOFT_COST : 0)
        if (best && cost >= best.cost) continue
        const edge = (input.radius + 1.5) * scale
        const lead =
          reach > 0 || Math.abs(turn) > 30
            ? { x: input.tag.x + ux * edge, y: input.tag.y + uy * edge }
            : null
        best = { spot: { tag: input.tag, text: input.text, x, y, w, box, lead }, cost }
      }
    }
    if (best) placed.push(best.spot)
  }
  return placed
}

/** En flate på skjermen, i piksler. */
export interface ScreenRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Hva kameraet gjør når fokus slås på fra knappen «Fokus» i skinnen (focusCamera). */
export type FocusCamera =
  | { move: 'stay' }
  /** Tilpass kartet til veien (som «Tilpass»). */
  | { move: 'fit' }
  /** Bli på samme skala, og la verdenspunktet (x, y) stå midt i den frie flaten. */
  | { move: 'pan'; x: number; y: number }

/**
 * Hvor kameraet skal når fokus slås på fra knappen «Fokus» i skinnen, med visningen
 * `view` og den frie flaten `rect` (piksler).
 *
 * - Står minst halvparten av stasjonene i fokus i flaten, og minst to når veien har flere,
 *   blir kartet stående.
 * - Ellers, med `keepScale` (nivåene «reaksjon» og «atom», der hele veien sjelden får plass):
 *   kartet panoreres på samme skala dit flest mulig av stasjonene står i flaten, og blant
 *   like gode steder til det som ligger nærmest. Står noe av veien i bildet, letes det bare
 *   i nærheten. Får hele veien plass, står den midt i flaten.
 * - Ellers tilpasses kartet til veien.
 */
export function focusCamera(
  map: MapLayout,
  focus: FocusMarks | null,
  view: { x: number; y: number; k: number },
  rect: ScreenRect,
  keepScale: boolean,
): FocusCamera {
  if (!focus) return { move: 'stay' }
  const points: { x: number; y: number }[] = []
  for (const key of focus.nodes) {
    const node = map.nodes.get(key)
    if (node) points.push({ x: node.x, y: node.y })
  }
  if (points.length === 0) return { move: 'stay' }
  const k = view.k
  // Den frie flaten i verdenskoordinater, sett fra et midtpunkt.
  const halfW = (rect.x1 - rect.x0) / 2 / k
  const halfH = (rect.y1 - rect.y0) / 2 / k
  const centre = {
    x: ((rect.x0 + rect.x1) / 2 - view.x) / k,
    y: ((rect.y0 + rect.y1) / 2 - view.y) / k,
  }
  const seen = (c: { x: number; y: number }, share = 1) =>
    points.filter(
      (p) => Math.abs(p.x - c.x) <= halfW * share && Math.abs(p.y - c.y) <= halfH * share,
    ).length
  const visible = seen(centre)
  if (visible * 2 >= points.length && visible >= Math.min(2, points.length)) return { move: 'stay' }
  if (!keepScale) return { move: 'fit' }
  const x0 = Math.min(...points.map((p) => p.x))
  const x1 = Math.max(...points.map((p) => p.x))
  const y0 = Math.min(...points.map((p) => p.y))
  const y1 = Math.max(...points.map((p) => p.y))
  // Litt luft, så stasjonene og navnene deres ikke står helt i kanten.
  const MARGIN = 0.8
  if (x1 - x0 <= 2 * halfW * MARGIN && y1 - y0 <= 2 * halfH * MARGIN)
    return { move: 'pan', x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
  // Står noe av veien i bildet, flyttes kartet bare et lite stykke: til en stasjon innen
  // omtrent én skjermbredde, så man ikke havner i den andre enden av en lang vei.
  const reach = 2 * Math.hypot(halfW, halfH)
  const close = points.filter((p) => Math.hypot(p.x - centre.x, p.y - centre.y) <= reach)
  const candidates = visible > 0 && close.length > 0 ? close : points
  let best = { x: centre.x, y: centre.y, count: -1, distance: Infinity }
  for (const p of candidates) {
    // Et nytt utsnitt teller bare stasjonene godt innenfor kanten, så de står med navnet.
    const count = seen(p, MARGIN)
    const distance = Math.hypot(p.x - centre.x, p.y - centre.y)
    if (count > best.count || (count === best.count && distance < best.distance))
      best = { x: p.x, y: p.y, count, distance }
  }
  return { move: 'pan', x: best.x, y: best.y }
}
