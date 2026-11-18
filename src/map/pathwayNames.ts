// Navnene på de byggede veiene slik de står på selve kartet i nivået «vei»: midt i ringen
// for en syklus (sammen med en liten rundpil som viser hvilken vei syklusen går), ellers
// der layoutfilen sier (`nameAt`). Navnene hjelper en til å se hvilken vei et trinnummer
// hører til der flere veier møtes. Ingen Svelte her, slik at layouttesten kan regne på de
// samme boksene som kartet tegner.
import { type Box, textWidth } from '../derive/layout'
import { activePathways, type Graph } from '../model/graph'

/** Mål på navnet, i etikettenheter. */
export const PATHWAY_NAME = {
  font: 11.5,
  /** Høyden på tekstlinjen. */
  line: 15,
  /** Radius på rundpilen i en syklus. */
  spinRadius: 11,
  /** Luft mellom rundpilen og teksten under den. */
  spinGap: 7,
} as const

export interface PathwayNameView {
  pathway: string
  /** Veiens norske navn. */
  text: string
  /** Der navnet står (verdenskoordinater, midten av teksten). */
  x: number
  y: number
  /** Satt for en syklus: rundpilen står over navnet og peker den veien syklusen går. */
  spin: { clockwise: boolean } | null
}

export function buildPathwayNames(graph: Graph): PathwayNameView[] {
  const names: PathwayNameView[] = []
  for (const pathway of activePathways(graph)) {
    const layout = graph.layout.pathways.get(pathway.id)
    if (!layout) continue
    const cycle = layout.template.kind === 'cycle' ? layout.template : null
    if (!layout.nameAt && !cycle) continue
    const [dx, dy] = layout.nameAt ?? [0, 0]
    names.push({
      pathway: pathway.id,
      text: pathway.name.nb,
      x: layout.origin[0] + dx,
      y: layout.origin[1] + dy,
      spin: cycle ? { clockwise: cycle.clockwise } : null,
    })
  }
  return names
}

/** y for midten av rundpilen, i etikettenheter regnet fra navnets midtpunkt. */
export function spinCentreY(): number {
  return -(PATHWAY_NAME.line / 2 + PATHWAY_NAME.spinGap + PATHWAY_NAME.spinRadius)
}

/**
 * Rundpilen som SVG-path i etikettenheter rundt origo: en bue på 290° som starter øverst
 * til venstre og går den veien syklusen går, og pilspissen i enden av buen.
 */
export function spinPaths(clockwise: boolean): { arc: string; head: string } {
  const r = PATHWAY_NAME.spinRadius
  const sign = clockwise ? 1 : -1
  const at = (degrees: number) => {
    const a = (degrees * Math.PI) / 180
    return { x: r * Math.cos(a), y: r * Math.sin(a) }
  }
  const start = at(-90 - sign * 35)
  const end = at(-90 - sign * 35 + sign * 290)
  const f = (v: number) => Math.round(v * 100) / 100
  const arc = `M ${f(start.x)} ${f(start.y)} A ${r} ${r} 0 1 ${clockwise ? 1 : 0} ${f(end.x)} ${f(end.y)}`
  // Spissen peker langs tangenten der buen ender.
  const endAngle = ((-90 - sign * 35 + sign * 290) * Math.PI) / 180
  const tangent = { x: -Math.sin(endAngle) * sign, y: Math.cos(endAngle) * sign }
  const normal = { x: -tangent.y, y: tangent.x }
  const tip = { x: end.x + tangent.x * 5, y: end.y + tangent.y * 5 }
  const base = (side: number) => ({
    x: end.x - tangent.x * 1.5 + normal.x * 4 * side,
    y: end.y - tangent.y * 1.5 + normal.y * 4 * side,
  })
  const a = base(1)
  const b = base(-1)
  const head = `M ${f(tip.x)} ${f(tip.y)} L ${f(a.x)} ${f(a.y)} L ${f(b.x)} ${f(b.y)} Z`
  return { arc, head }
}

/**
 * Boksen rundt navnet (og rundpilen over det) i verdenskoordinater, ved etikettskala
 * `scale`. Med `withText: false` er det boksen rundt rundpilen alene, slik den står på
 * nivåene innenfor «vei»: midt i ringen, der teksten ellers står.
 */
export function pathwayNameBox(name: PathwayNameView, scale: number, withText = true): Box {
  // Rundpilen med pilspissen, som stikker litt utenfor buen.
  const reach = PATHWAY_NAME.spinRadius + 5
  if (!withText) {
    return {
      x: name.x - reach * scale,
      y: name.y - reach * scale,
      w: 2 * reach * scale,
      h: 2 * reach * scale,
    }
  }
  const half = textWidth(name.text, PATHWAY_NAME.font) / 2
  const top = name.spin ? spinCentreY() - reach : -PATHWAY_NAME.line / 2
  return {
    x: name.x - half * scale,
    y: name.y + top * scale,
    w: 2 * half * scale,
    h: (PATHWAY_NAME.line / 2 - top) * scale,
  }
}
