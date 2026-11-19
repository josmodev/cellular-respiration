// Signalkaskaden slik kartet tegner den: leddene som merker, pilene mellom dem, og pilene
// inn til enzymene med formen enzymet ender i. Ingen Svelte og ingen biokjemi her: hva som
// er ledd og piler, kommer fra innholdet (src/derive/cascade.ts), og hvor leddene står, fra
// layouten (`cascade` i layout/<vei>.yaml).
//
// Kaskaden står i VERDENSENHETER, som strukturformlene: den er en liten figur som vokser
// med kartet, og vises fra nivået «reaksjon». Geometrien regnes ut én gang.
import { type CascadeModel, cascadeModel, type Effect } from '../derive/cascade'
import type { Box, MapLayout, PlacedCascade, Point } from '../derive/layout'
import type { Graph } from '../model/graph'
import { shortName } from '../model/names'
import type { EnzymeForm } from '../model/schema'
import { chipTextWidth } from './labels'
import { tissueLabel } from './nb'

/**
 * Kaskaden vises fra denne zoomen (og skjules under den nedre grensen). Den er en detalj i
 * nivået «reaksjon»: helt ute i nivået ville teksten i verdensenheter blitt for liten.
 */
export const CASCADE_LIMITS = [0.96, 1] as const

/** Sant når kaskaden skal vises ved zoom k, med `previous` som svaret sist (hysterese). */
export function cascadeShown(previous: boolean, k: number): boolean {
  return previous ? k >= CASCADE_LIMITS[0] : k >= CASCADE_LIMITS[1]
}

/** Mål på kaskaden, i verdensenheter. */
export const CASCADE = {
  /** Skriften i et ledd, og høyden og sidemargen på merket. */
  font: 11,
  height: 19,
  padX: 7,
  /** Luft mellom enden av en pil og merket den går til. */
  gap: 5,
  /** Pilspissen (aktiverer): lengde og halve bredde. */
  head: 9,
  headHalf: 5,
  /** Tverrstreken (hemmer): halve lengden. */
  bar: 7,
  /** Skiven med + eller ⊣ midt på pilen. */
  disc: 7,
  /** Formmerket på sporet (a eller b): radius. */
  token: 9.5,
  /** Fosfatmerket på en fosforylert form. */
  phospho: 5.6,
  /** Strekbredden på pilene. */
  stroke: 2,
} as const

export interface CascadeNodeView {
  id: string
  label: string
  /** Fullt navn, til skjermlesere. */
  full: string
  x: number
  y: number
  w: number
  h: number
  /**
   * Vevene leddet gjelder i utenom cellen kartet tegner («også skjelettmuskel»), når
   * innholdet sier det. Står i navnet til skjermlesere og i verktøytipset, ikke på kartet:
   * det er ikke plass mellom leddene.
   */
  tissues: string | null
  /**
   * Gruppen i «Skjul navn» leddet følger, eller null når navnet alltid står. Regnes ut av
   * kaskaden selv (se hideGroupOf): et ledd som endrer enzymet kovalent, er en kinase
   * eller en fosfatase og følger «Enzymer». Et ledd midt i kjeden (cAMP) følger
   * «Metabolitter». Signalene kjeden starter i (hormonene, Ca²⁺), står synlig: de er
   * utgangspunktet for spørsmålet, ikke svaret.
   */
  hide: 'enzymes' | 'metabolites' | null
}

/** En pil: enden ved det første leddet, enden ved målet, og skiven med fortegnet. */
export interface CascadeArrowView {
  from: string
  /** Leddet eller trinnet (reaksjons-id) pilen går til. */
  to: string
  effect: Effect
  /** Banen fra start til ende, i verdenskoordinater (med eventuelle knekkpunkter). */
  points: Point[]
  /** Retningen i enden (grader), til pilspissen eller tverrstreken. */
  angle: number
  /** Der skiven med + eller ⊣ står, eller null når pilen er for kort til den. */
  disc: Point | null
}

/** Formen enzymet ender i, som et merke på sporet der en pil fra kaskaden ender. */
export interface CascadeTokenView {
  x: number
  y: number
  label: string
  active: boolean
  phosphorylated: boolean
  /** «glykogenfosforylase a (aktiv, fosforylert)», til skjermlesere. */
  full: string
}

export interface CascadeTargetView extends CascadeArrowView {
  /** Trinnet pilen ender i. */
  reaction: string
  /** Formen enzymet ender i, som et merke på sporet, eller null. */
  token: CascadeTokenView | null
}

export interface CascadeView {
  owner: string
  steps: string[]
  nodes: CascadeNodeView[]
  links: CascadeArrowView[]
  targets: CascadeTargetView[]
  /**
   * Det et ledd setter i gang videre ned i kaskaden: leddene, pilene («fra>til») og
   * pilene inn til trinnene («fra>reaksjon») det når. Kartet lyser dem opp når man peker på
   * eller velger leddet, så man ser hvilke former enzymene ender i når signalet er på.
   */
  reach: Map<string, Set<string>>
  /** Boksen rundt det hele. */
  box: Box
}

const DEG = Math.PI / 180

function round(v: number): number {
  return Math.round(v * 100) / 100
}

/** Hvor langt fra midten av en boks (halve mål) kanten er i retningen (ux, uy). */
function reach(hw: number, hh: number, ux: number, uy: number): number {
  const tx = Math.abs(ux) > 1e-9 ? hw / Math.abs(ux) : Infinity
  const ty = Math.abs(uy) > 1e-9 ? hh / Math.abs(uy) : Infinity
  return Math.min(tx, ty)
}

function unit(a: Point, b: Point): Point {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }
}

/** Pilen må være så lang før skiven med fortegnet får plass midt på den. */
const DISC_FROM = 34

/** Midtpunktet der skiven står, eller null når pilen er for kort (tegnet i enden sier nok). */
function discAt(points: readonly Point[]): Point | null {
  const length = points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)
  return length >= DISC_FROM ? midway(points) : null
}

/** Punktet midt på en bane av rette stykker, målt langs banen. */
function midway(points: readonly Point[]): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))
  let left = lengths.reduce((sum, l) => sum + l, 0) / 2
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const t = lengths[i] > 0 ? left / lengths[i] : 0
      return {
        x: round(points[i].x + (points[i + 1].x - points[i].x) * t),
        y: round(points[i].y + (points[i + 1].y - points[i].y) * t),
      }
    }
    left -= lengths[i]
  }
  return points[points.length - 1]
}

/** Bredden på teksten i et ledd. Samme anslag som reguleringsmerkene, skalert til skriften. */
export function cascadeTextWidth(label: string): number {
  return chipTextWidth(label) * (CASCADE.font / 11)
}

/** Gruppen i «Skjul navn» et ledd følger (se CascadeNodeView.hide). */
export function hideGroupOf(model: CascadeModel, id: string): 'enzymes' | 'metabolites' | null {
  // Kovalent endring av et enzym (fosforylering, defosforylering) gjøres av et enzym.
  if (model.targets.some((t) => t.from === id && t.mechanism === 'covalent')) return 'enzymes'
  if (model.links.some((l) => l.to === id)) return 'metabolites'
  return null
}

function nodeView(graph: Graph, model: CascadeModel, id: string, at: Point): CascadeNodeView {
  const metabolite = graph.metabolites.get(id)
  const label = metabolite ? shortName(metabolite.name) : id
  // Kartet tegner én celletype (`tissue` i layout/world.yaml). Til leddet hører bare de
  // andre vevene det virker i: «også skjelettmuskel» for adrenalin, ingenting for glukagon.
  const here = graph.layout.world?.tissue
  const tissues = model.tissues.get(id) ?? []
  const others = tissues.filter((t) => t !== here)
  const caption =
    others.length === 0
      ? null
      : `${here !== undefined && tissues.includes(here) ? 'også ' : ''}${others.map(tissueLabel).join(', ')}`
  return {
    id,
    label,
    full: metabolite?.name.nb ?? id,
    x: at.x,
    y: at.y,
    w: Math.ceil(cascadeTextWidth(label) + 2 * CASCADE.padX),
    h: CASCADE.height,
    tissues: caption,
    hide: hideGroupOf(model, id),
  }
}

function formLabel(enzymeName: string, form: EnzymeForm): string {
  const state = [form.active ? 'aktiv' : 'inaktiv', form.phosphorylated ? 'fosforylert' : null]
    .filter(Boolean)
    .join(', ')
  return `${enzymeName} ${form.label} (${state})`
}

/** Boksen rundt skiven med fortegnet. */
export function discBox(at: Point): Box {
  return {
    x: at.x - CASCADE.disc,
    y: at.y - CASCADE.disc,
    w: 2 * CASCADE.disc,
    h: 2 * CASCADE.disc,
  }
}

/** Boksen rundt et formmerke med P-merket. */
export function tokenBox(token: CascadeTokenView): Box {
  const r = CASCADE.token
  const lift = token.phosphorylated ? CASCADE.phospho : 0
  return { x: token.x - r - 1, y: token.y - r - lift - 1, w: 2 * r + lift + 2, h: 2 * r + lift + 2 }
}

/** Boksen rundt et ledd. */
export function cascadeNodeBox(node: CascadeNodeView): Box {
  return { x: node.x - node.w / 2, y: node.y - node.h / 2, w: node.w, h: node.h }
}

export function buildCascadeView(
  graph: Graph,
  map: MapLayout,
  placed: PlacedCascade,
): CascadeView | null {
  const model = cascadeModel(graph, placed.steps)
  const nodes: CascadeNodeView[] = []
  for (const id of model.nodes) {
    const at = placed.nodes.get(id)
    if (at) nodes.push(nodeView(graph, model, id, at))
  }
  if (nodes.length === 0) return null
  const byId = new Map(nodes.map((n) => [n.id, n]))
  /** Punktet på kanten av et ledd i retningen mot `toward`, med luft. */
  const rim = (node: CascadeNodeView, toward: Point, gap: number): Point => {
    const u = unit(node, toward)
    const r = reach(node.w / 2, node.h / 2, u.x, u.y) + gap
    return { x: round(node.x + u.x * r), y: round(node.y + u.y * r) }
  }

  const links: CascadeArrowView[] = []
  for (const link of model.links) {
    const a = byId.get(link.from)
    const b = byId.get(link.to)
    if (!a || !b) continue
    const via = placed.via.get(`${link.from}>${link.to}`) ?? []
    const start = rim(a, via[0] ?? b, CASCADE.gap * 0.4)
    const end = rim(b, via[via.length - 1] ?? a, CASCADE.gap)
    const points = [start, ...via, end]
    const last = unit(points[points.length - 2], end)
    links.push({
      from: link.from,
      to: link.to,
      effect: link.effect,
      points,
      angle: round(Math.atan2(last.y, last.x) / DEG),
      disc: discAt(points),
    })
  }

  // Hver pil inn til et trinn ender i formen enzymet får: et merke midt på sporet, der
  // trinnet har sitt punkt (`targets` i layouten). Uten former ender pilen like ved sporet.
  const targets: CascadeTargetView[] = []
  for (const target of model.targets) {
    const a = byId.get(target.from)
    const anchor =
      placed.targets.get(`${target.from}>${target.reaction}`) ?? placed.targets.get(target.reaction)
    if (!a || !anchor) continue
    const via = placed.via.get(`${target.from}>${target.reaction}`) ?? []
    const u = unit(anchor, via[via.length - 1] ?? a)
    const stop = (target.form ? CASCADE.token : 0) + CASCADE.gap
    const end = { x: round(anchor.x + u.x * stop), y: round(anchor.y + u.y * stop) }
    const start = rim(a, via[0] ?? end, CASCADE.gap * 0.4)
    const points = [start, ...via, end]
    const last = unit(points[points.length - 2], end)
    const reaction = graph.reactions.get(target.reaction)
    const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    targets.push({
      from: target.from,
      to: target.reaction,
      reaction: target.reaction,
      effect: target.effect,
      points,
      angle: round(Math.atan2(last.y, last.x) / DEG),
      disc: discAt(points),
      token: target.form
        ? {
            x: round(anchor.x),
            y: round(anchor.y),
            label: target.form.label,
            active: target.form.active,
            phosphorylated: target.form.phosphorylated,
            full: formLabel(enzyme?.name.nb ?? target.reaction, target.form),
          }
        : null,
    })
  }

  const boxes: Box[] = [
    ...nodes.map(cascadeNodeBox),
    ...[...links, ...targets].flatMap((arrow) =>
      arrow.points.map((p) => ({ x: p.x - 6, y: p.y - 6, w: 12, h: 12 })),
    ),
    ...[...links, ...targets].flatMap((arrow) => (arrow.disc ? [discBox(arrow.disc)] : [])),
    ...targets.flatMap((t) => (t.token ? [tokenBox(t.token)] : [])),
  ]
  // Alt nedstrøms for hvert ledd, regnet ut én gang.
  const downstream = new Map<string, Set<string>>()
  for (const node of nodes) {
    const found = new Set<string>([node.id])
    const queue = [node.id]
    while (queue.length > 0) {
      const at = queue.shift() as string
      for (const link of links) {
        if (link.from !== at) continue
        found.add(`${link.from}>${link.to}`)
        if (!found.has(link.to)) {
          found.add(link.to)
          queue.push(link.to)
        }
      }
      for (const target of targets) {
        if (target.from === at) found.add(`${target.from}>${target.reaction}`)
      }
    }
    downstream.set(node.id, found)
  }

  const x0 = Math.min(...boxes.map((b) => b.x))
  const y0 = Math.min(...boxes.map((b) => b.y))
  const x1 = Math.max(...boxes.map((b) => b.x + b.w))
  const y1 = Math.max(...boxes.map((b) => b.y + b.h))
  return {
    owner: placed.owner,
    steps: placed.steps,
    nodes,
    links,
    targets,
    reach: downstream,
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
  }
}

export function buildCascadeViews(graph: Graph, map: MapLayout): CascadeView[] {
  return map.cascades.flatMap((placed) => buildCascadeView(graph, map, placed) ?? [])
}
