// Layoutmodus (?layout=1 under `npm run dev`): gjør flyttede stasjoner om til YAML som
// kan limes inn i layout/<vei-id>.yaml. Appen skriver ingenting til disk selv.
import { Document, isPair, isScalar, visit } from 'yaml'
import type { NodeOverrides } from '../derive/layout'
import { type Graph, placedNodeKeys } from '../model/graph'
import type { EdgeLayout, NodeLayout, PathwayLayout } from '../model/schema'

function cleanNode(node: NodeLayout): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (node.at) out.at = [...node.at]
  if (node.beside) out.beside = node.beside
  if (node.offset) out.offset = [...node.offset]
  if (node.label !== 'E') out.label = node.label
  if (node.labelOffset) out.labelOffset = [...node.labelOffset]
  if (node.short) out.short = node.short
  const structure = cleanStructure(node)
  if (structure) out.structure = structure
  if (node.glyph) out.glyph = node.glyph
  return out
}

/** Plasseringen av strukturformelen, slik den står i filen (uten tomme felt). */
function cleanStructure(
  node: Pick<NodeLayout, 'structure'> | undefined,
): Record<string, unknown> | null {
  const out: Record<string, unknown> = {}
  if (node?.structure?.side) out.side = node.structure.side
  if (node?.structure?.offset) out.offset = [...node.structure.offset]
  if (node?.structure?.atom) out.atom = node.structure.atom
  if (node?.structure?.atomAt) out.atomAt = [...node.structure.atomAt]
  return Object.keys(out).length > 0 ? out : null
}

function cleanEdge(edge: EdgeLayout): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (edge.route !== 'straight') out.route = edge.route
  if (edge.via.length > 0) out.via = edge.via.map((p) => [...p])
  if (edge.enzymeAt !== 0.5) out.enzymeAt = edge.enzymeAt
  if (edge.side !== 'right') out.side = edge.side
  if (edge.forkAt !== 135) out.forkAt = edge.forkAt
  if (edge.forkBadge !== undefined) out.forkBadge = edge.forkBadge
  if (edge.corner !== undefined) out.corner = edge.corner
  if (edge.arcAt !== undefined) out.arcAt = edge.arcAt
  if (!edge.crowd) out.crowd = false
  if (edge.returnHead !== 'normal') out.returnHead = edge.returnHead
  if (edge.toCopy) out.toCopy = true
  if (edge.fromCopy) out.fromCopy = true
  if (!edge.badgeAside) out.badgeAside = false
  if (edge.carbons) out.carbons = true
  if (edge.pendantOf) out.pendantOf = edge.pendantOf
  if (edge.protein) {
    const { glyph, at, mark, badge, label, labelOffset, flip } = edge.protein
    out.protein = {
      glyph,
      at: [...at],
      ...(mark !== undefined ? { mark } : {}),
      ...(badge ? {} : { badge: false }),
      ...(label !== 'N' ? { label } : {}),
      ...(labelOffset ? { labelOffset: [...labelOffset] } : {}),
      ...(flip ? { flip: true } : {}),
    }
  }
  return out
}

/** Hele layoutfilen for én vei, med de flyttede nodene skrevet som `at` (lokale koordinater). */
export function layoutFileYaml(layout: PathwayLayout, overrides: NodeOverrides): string {
  const [ox, oy] = layout.origin
  const nodes: Record<string, Record<string, unknown>> = {}
  for (const [key, node] of Object.entries(layout.nodes)) {
    const cleaned = cleanNode(node)
    if (Object.keys(cleaned).length > 0) nodes[key] = cleaned
  }
  for (const key of placedNodeKeys(layout)) {
    const moved = overrides[key]
    if (!moved) continue
    const label = layout.nodes[key]?.label ?? 'E'
    const labelOffset = layout.nodes[key]?.labelOffset
    const structure = cleanStructure(layout.nodes[key])
    nodes[key] = {
      at: [moved[0] - ox, moved[1] - oy],
      ...(label !== 'E' ? { label } : {}),
      ...(labelOffset ? { labelOffset: [...labelOffset] } : {}),
      ...(layout.nodes[key]?.short ? { short: layout.nodes[key]?.short } : {}),
      ...(structure ? { structure } : {}),
      ...(layout.nodes[key]?.glyph ? { glyph: layout.nodes[key]?.glyph } : {}),
    }
  }
  const edges: Record<string, Record<string, unknown>> = {}
  for (const [id, edge] of Object.entries(layout.edges)) {
    const cleaned = cleanEdge(edge)
    if (Object.keys(cleaned).length > 0) edges[id] = cleaned
  }

  const file: Record<string, unknown> = {
    pathway: layout.pathway,
    origin: [...layout.origin],
    template: { ...layout.template },
  }
  if (layout.nameAt) file.nameAt = [...layout.nameAt]
  if (layout.chain.length > 0) file.chain = [...layout.chain]
  if (Object.keys(nodes).length > 0) file.nodes = nodes
  if (Object.keys(edges).length > 0) file.edges = edges
  if (layout.ghosts.length > 0) {
    file.ghosts = layout.ghosts.map((g) => {
      // En kopi med `structure` har tegningen sin, også når feltet er tomt (standardplass).
      const structure = g.structure ? (cleanStructure(g) ?? {}) : null
      return {
        node: g.node,
        at: [...g.at],
        ...(g.label !== 'E' ? { label: g.label } : {}),
        ...(g.short ? { short: true } : {}),
        ...(g.labelOffset ? { labelOffset: [...g.labelOffset] } : {}),
        ...(g.steps ? { steps: [...g.steps] } : {}),
        ...(structure ? { structure } : {}),
      }
    })
  }
  if (layout.ghostsFrom) file.ghostsFrom = layout.ghostsFrom
  if (layout.shared.length > 0) file.shared = [...layout.shared]
  if (layout.sharedJoins.length > 0) file.sharedJoins = [...layout.sharedJoins]
  if (layout.leads.length > 0) {
    file.leads = layout.leads.map((lead) => ({
      from: typeof lead.from === 'string' ? lead.from : [...lead.from],
      to: lead.to,
      ...(lead.carries ? { carries: lead.carries } : {}),
      ...(lead.via.length > 0 ? { via: lead.via.map((p) => [...p]) } : {}),
      ...(lead.corner !== undefined ? { corner: lead.corner } : {}),
      ...(lead.label ? { label: true } : {}),
      ...(lead.labelAt !== 0.5 ? { labelAt: lead.labelAt } : {}),
    }))
  }
  if (layout.cascade) {
    const { steps, nodes: at, targets, via } = layout.cascade
    file.cascade = {
      steps: [...steps],
      nodes: Object.fromEntries(Object.entries(at).map(([id, p]) => [id, [...p]])),
      ...(Object.keys(targets).length > 0 ? { targets: { ...targets } } : {}),
      ...(Object.keys(via).length > 0
        ? {
            via: Object.fromEntries(
              Object.entries(via).map(([id, points]) => [id, points.map((p) => [...p])]),
            ),
          }
        : {}),
    }
  }
  if (layout.ports.length > 0) {
    file.ports = layout.ports.map((p) => ({
      from: p.from,
      toPathway: p.toPathway,
      at: [...p.at],
      label: p.label,
      ...(p.dir !== 'out' ? { dir: p.dir } : {}),
      ...(p.copy !== undefined ? { copy: p.copy } : {}),
    }))
  }
  if (layout.far !== undefined) file.far = layout.far
  if (layout.farStyle !== undefined) file.farStyle = layout.farStyle

  const doc = new Document(file)
  // Koordinater og små innføringer (mal, node, kant) på én linje, slik layoutfilene er
  // skrevet for hånd. Kjeden og stubbene står som vanlige lister.
  visit(doc, {
    Seq(_, node) {
      if (node.items.every((item) => isScalar(item) && typeof item.value === 'number')) {
        node.flow = true
      }
    },
    Map(_, node, path) {
      const keys = path.filter(isPair).map((pair) => (isScalar(pair.key) ? pair.key.value : null))
      if (keys[0] === 'template' || keys[0] === 'nodes' || keys[0] === 'edges') node.flow = true
    },
  })
  return doc.toString({ lineWidth: 100, flowCollectionPadding: false })
}

/** YAML for alle layoutfilene som har minst én flyttet node, med filnavnet som overskrift. */
export function layoutYaml(graph: Graph, overrides: NodeOverrides): string {
  const files: string[] = []
  for (const layout of graph.layout.pathways.values()) {
    if (!placedNodeKeys(layout).some((key) => overrides[key])) continue
    files.push(`# layout/${layout.pathway}.yaml\n${layoutFileYaml(layout, overrides)}`)
  }
  return files.join('\n')
}
