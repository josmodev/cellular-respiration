// Det cellen viser mens man øver i «Lyset»: hvilke veier som er tegnet i detalj, hvor det spørres,
// og hvor kameraet ser. Ren geometri uten nettleser.
import type { Box, MapLayout, PlacedEdge, Point } from '../derive/layout'
import { reversePath } from '../derive/layout'
import { type Graph, pathwaySteps } from '../model/graph'
import type { Change, ExamAlarm } from './schema'

export interface ScenePin {
  reaction: string
  letter: string
  state: 'idle' | 'right' | 'wrong'
}

export interface SceneMark {
  x: number
  y: number
  name: string
  /** null = pilen vises ikke ennå (man har ikke svart). */
  change: Change | null
}

export interface Traveller {
  x: number
  y: number
  count: number
}

export interface Scene {
  /** Reaksjonene som er tegnet i detalj. */
  reactions: readonly string[]
  /** Trinnet det spørres om. */
  target: string | null
  pins: readonly ScenePin[]
  marks: readonly SceneMark[]
  /** Reaksjonene som er stanset av en alarm. */
  stopped: readonly string[]
  /** Portene i «Reisen». */
  gates: readonly { reaction: string; open: boolean; now: boolean }[]
  traveller: Traveller | null
  frame: Box | null
}

export const EMPTY_SCENE: Scene = {
  reactions: [],
  target: null,
  pins: [],
  marks: [],
  stopped: [],
  gates: [],
  traveller: null,
  frame: null,
}

export type EdgeIndex = ReadonlyMap<string, PlacedEdge>

export function edgeIndex(map: Pick<MapLayout, 'edges'>): EdgeIndex {
  const index = new Map<string, PlacedEdge>()
  for (const edge of map.edges) if (!index.has(edge.reaction)) index.set(edge.reaction, edge)
  return index
}

/** Reaksjonene i veiene som er tegnet på kartet. */
export function drawnReactions(
  graph: Graph,
  edges: EdgeIndex,
  pathways: readonly string[],
): string[] {
  const all = pathways.flatMap((id) => pathwaySteps(graph, id).map((step) => step.reaction.id))
  return [...new Set(all)].filter((id) => edges.has(id))
}

export function boxOf(points: readonly Point[]): Box | null {
  if (points.length === 0) return null
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Boksen rundt trinnene, med luft, og aldri mindre enn `min` (så navnene rundt er med). */
export function frameOf(
  edges: EdgeIndex,
  reactions: readonly string[],
  extra: readonly Point[] = [],
  min: readonly [number, number] = [1100, 720],
  pad = 160,
): Box | null {
  const points = reactions.flatMap((id) => {
    const edge = edges.get(id)
    return edge ? [edge.start, edge.mid, edge.end] : []
  })
  const box = boxOf([...points, ...extra])
  if (!box) return null
  const w = Math.max(box.w + 2 * pad, min[0])
  const h = Math.max(box.h + 2 * pad, min[1])
  return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h }
}

/** Banen man reiser gjennom et trinn, i retningen veien går. Tom når trinnet ikke er tegnet. */
export function tripPath(edges: EdgeIndex, reaction: string, dir: PlacedEdge['dir']): string {
  const edge = edges.get(reaction)
  if (!edge) return ''
  return edge.dir === dir ? edge.d : reversePath(edge.d)
}

/** Stoffene i alarmen som finnes på kartet, med navnet utfallet har. */
export function alarmMarks(
  map: Pick<MapLayout, 'nodes' | 'edges'>,
  graph: Graph,
  alarm: ExamAlarm,
  near: readonly string[],
): { name: string; at: Point | null }[] {
  const nodes = [...map.nodes.values()]
  const reactions = new Set(near)
  const taken = new Set<string>()
  return alarm.outcomes.map((outcome) => {
    if (!outcome.mark || taken.has(outcome.mark)) return { name: outcome.name, at: null }
    const mark = outcome.mark
    const node = map.nodes.get(mark) ?? nodes.find((candidate) => candidate.metabolite === mark)
    if (node) {
      taken.add(mark)
      return { name: outcome.name, at: { x: node.x, y: node.y } }
    }
    // En kofaktor har ingen stasjon: pilen står ved et trinn den er med i.
    const metabolite = mark.split('@')[0]
    const edge = map.edges.find(
      (candidate) =>
        reactions.has(candidate.reaction) &&
        graph.reactions.get(candidate.reaction)?.participants.some((p) => p.m === metabolite),
    )
    if (!edge) return { name: outcome.name, at: null }
    taken.add(mark)
    const side = edge.normal
    return {
      name: outcome.name,
      at: { x: edge.mid.x - side.x * 90, y: edge.mid.y - side.y * 90 },
    }
  })
}

/* ---------- navnene i cellen ---------- */

export interface LabelInput {
  id: string
  /** Punktet navnet hører til, i piksler. */
  x: number
  y: number
  text: string
  size: number
  /** Høyest først. */
  priority: number
  /** Radien til merket i piksler, når det er større enn et vanlig punkt. */
  radius?: number
}

export interface PlacedLabel {
  dx: number
  dy: number
  anchor: 'start' | 'middle' | 'end'
}

export interface PixelBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

const overlaps = (a: PixelBox, b: PixelBox) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0

/** Plasserer navnene uten at de dekker hverandre, punktene eller `blocked`. Får ikke alle plass,
 *  utelates de med lavest prioritet. */
export function placeLabels(
  labels: readonly LabelInput[],
  width: number,
  height: number,
  blocked: readonly PixelBox[] = [],
): Map<string, PlacedLabel> {
  const out = new Map<string, PlacedLabel>()
  const boxes: PixelBox[] = [...blocked]
  const inside = labels.filter(
    (l) => l.x > -40 && l.y > -40 && l.x < width + 40 && l.y < height + 40,
  )
  for (const label of [...inside].sort((a, b) => b.priority - a.priority)) {
    const w = label.text.length * label.size * 0.54
    const gap = Math.max(label.size * 0.9, (label.radius ?? 0) + 6)
    const tries: PlacedLabel[] = [
      { dx: gap, dy: label.size * 0.34, anchor: 'start' },
      { dx: -gap, dy: label.size * 0.34, anchor: 'end' },
      { dx: 0, dy: -gap, anchor: 'middle' },
      { dx: 0, dy: gap + label.size * 0.8, anchor: 'middle' },
    ]
    for (const place of tries) {
      const x0 =
        label.x + place.dx - (place.anchor === 'end' ? w : place.anchor === 'middle' ? w / 2 : 0)
      const box = {
        x0: x0 - 3,
        x1: x0 + w + 3,
        y0: label.y + place.dy - label.size,
        y1: label.y + place.dy + label.size * 0.3,
      }
      if (box.x0 < 6 || box.x1 > width - 6 || box.y0 < 4 || box.y1 > height - 4) continue
      if (boxes.some((other) => overlaps(box, other))) continue
      const covers = inside.some(
        (other) =>
          other.id !== label.id &&
          other.x > box.x0 - 5 &&
          other.x < box.x1 + 5 &&
          other.y > box.y0 - 3 &&
          other.y < box.y1 + 3,
      )
      if (covers) continue
      out.set(label.id, place)
      boxes.push(box)
      break
    }
  }
  return out
}
