// Fokus på én vei: hva som hører til veien man har slått fokus på, og hvor piler fra andre
// veier møter den. Rene funksjoner uten nettleseravhengighet. Kartet (src/map/focus.ts)
// tegner resten nedtonet og setter merker («fra β-oksidasjonen») der de andre veiene møter
// stasjonene i fokus.
//
// Ingenting her kjenner innholdet. Hvilke veier som finnes, hvilke trinn de har og hvor
// de er tegnet, kommer fra grafen og layouten. Et område («Øv»-områdene i
// content/questions/areas.yaml) er den eneste grupperingen av veier som brukes: fokus kan
// utvides fra én vei til hele området veien står i.
//
// Reglene:
//   vei i fokus      veien man slo fokus på og de andre inngangene til den (`entryTo` i
//                    innholdet: kompleks II-veien følger oksidativ fosforylering), eller
//                    alle tegnede veier i området når fokus er utvidet.
//   trinn i fokus    trinn (tegnede reaksjoner) som en vei i fokus har, også der trinnet er
//                    tegnet i en annen vei (malat → oksaloacetat i malat-aspartat-skyttelen
//                    er tegnet i sitronsyresyklusen).
//   stasjon i fokus  en stasjon et trinn i fokus går til eller fra. Delte stasjoner (NADH,
//                    malat) tones derfor ikke ned når de hører til veien i fokus.
//   merke            der et trinn, en ledestrek eller en stubb fra en vei utenfor fokus
//                    møter en stasjon i fokus (focusMeetings). Flere fra samme vei ved samme
//                    stasjon blir ett merke, med retningen fra dataene (inn til stasjonen:
//                    «fra», ut fra den: «til»).
import { ghostViewKey, type MapLayout } from './layout'
import type { Graph } from '../model/graph'

/** Fokusvalget slik det står i adressen: veien, og om det er utvidet til området. */
export interface FocusFilter {
  pathway: string
  /** Utvidet til hele området veien står i (`?utvid=omrade`). */
  area: boolean
}

/** Det fokus trenger å vite om et område: id, navn og veiene i det. */
export interface FocusAreaInput {
  id: string
  name: { nb: string }
  pathways: readonly string[]
}

/** Retningen piler fra en annen vei har ved en stasjon i fokus. */
export type FocusDirection = 'in' | 'out' | 'both'

/** Veiene i fokus og hva valget kan utvides til. */
export interface FocusScope {
  filter: FocusFilter
  /** Veien man slo fokus på. */
  anchor: string
  /** Veiene i fokus (`anchor` og inngangene til den, eller de tegnede veiene i området). */
  pathways: ReadonlySet<string>
  /**
   * Området veien står i, når det har flere tegnede veier enn denne, ellers null. Da kan
   * fokus utvides til hele området (eller snevres inn igjen).
   */
  area: { id: string; name: string; pathways: readonly string[] } | null
  /** Fokus er utvidet til hele området. */
  wide: boolean
}

/**
 * Fokus etter at en vei er valgt (klikk på veinavnet på kartet eller i panelet «Fokus»). Er
 * fokus utvidet til et område veien står i, forblir det utvidet.
 */
export function pickedFocus(scope: FocusScope | null, pathway: string): FocusFilter {
  return {
    pathway,
    area: scope?.wide === true && (scope.area?.pathways.includes(pathway) ?? false),
  }
}

/** Det som er i fokus på kartet. Alt annet tones ned. */
export interface FocusMarks {
  pathways: ReadonlySet<string>
  /** Reaksjons-id-ene til trinnene i fokus, blant dem som er tegnet. */
  reactions: ReadonlySet<string>
  /** Nodenøklene til stasjonene i fokus. */
  nodes: ReadonlySet<string>
  /** Tegnenøklene (ghostViewKey) til de stiplede kopiene et trinn i fokus berører. */
  ghosts: ReadonlySet<string>
  /**
   * Retningen veiene i fokus kjører hvert trinn i, sett i forhold til slik pilen er tegnet
   * (som pathwayFlows i src/map/week.ts): `reverse` når de kjører det baklengs, `none` når
   * de er uenige.
   */
  flows: ReadonlyMap<string, 'forward' | 'reverse' | 'none'>
}

/** Én pil (trinn, ledestrek eller stubb) fra en annen vei som møter en stasjon i fokus. */
export interface FocusMeeting {
  node: string
  /** Veien pilen hører til. */
  pathway: string
  dir: 'in' | 'out'
  /** Retningen fra stasjonen og ut langs pilen, i grader (0 = mot høyre, 90 = ned). */
  angle: number
  kind: 'step' | 'lead' | 'port'
}

/** Merket ved en stasjon i fokus: alle pilene fra én annen vei der, slått sammen. */
export interface FocusTag {
  /** «nodenøkkel|vei-id» */
  key: string
  node: string
  /** Stasjonen merket står ved (verdenskoordinater). */
  x: number
  y: number
  pathway: string
  dir: FocusDirection
  /** Gjennomsnittet av retningene til pilene, i grader. Merket legges helst den veien. */
  angle: number
  /** Hvor mange piler merket står for. */
  count: number
}

/** Reaksjons-id-ene som er tegnet på kartet. */
function drawnReactions(map: MapLayout): Set<string> {
  return new Set(map.edges.map((edge) => edge.reaction))
}

/**
 * Veiene fokus kan slås på for: tegnede veier (status active) med minst ett trinn på
 * kartet. En vei uten tegnede trinn har ingenting å vise.
 */
export function focusablePathways(graph: Graph, map: MapLayout): Set<string> {
  const drawn = drawnReactions(map)
  const out = new Set<string>()
  for (const pathway of graph.pathways.values()) {
    if (pathway.status !== 'active') continue
    if (pathway.steps.some((step) => drawn.has(step.reaction))) out.add(pathway.id)
  }
  return out
}

/**
 * Veiene i fokus for et valg, eller null når veien ikke kan ha fokus (finnes ikke, eller
 * er ikke tegnet). `areas` er områdene i filrekkefølge. En vei står i høyst ett område.
 */
export function focusScope(
  graph: Graph,
  map: MapLayout,
  filter: FocusFilter | null,
  areas: readonly FocusAreaInput[],
): FocusScope | null {
  if (!filter) return null
  const focusable = focusablePathways(graph, map)
  if (!focusable.has(filter.pathway)) return null
  const found = areas.find((candidate) => candidate.pathways.includes(filter.pathway))
  const members = found ? found.pathways.filter((id) => focusable.has(id)) : []
  const area =
    found && members.length > 1 ? { id: found.id, name: found.name.nb, pathways: members } : null
  const wide = filter.area && area !== null
  // Andre innganger til den samme kjeden (`entryTo`) følger veien i fokus.
  const entries = [...graph.pathways.values()]
    .filter((pathway) => pathway.entryTo === filter.pathway && focusable.has(pathway.id))
    .map((pathway) => pathway.id)
  return {
    filter,
    anchor: filter.pathway,
    pathways: new Set(wide && area ? [...area.pathways, ...entries] : [filter.pathway, ...entries]),
    area,
    wide,
  }
}

/** Hva som er i fokus på kartet for et sett veier. */
export function focusMarks(
  graph: Graph,
  map: MapLayout,
  pathways: ReadonlySet<string>,
): FocusMarks {
  const drawnAs = new Map(map.edges.map((edge) => [edge.reaction, edge.dir]))
  const flows = new Map<string, 'forward' | 'reverse' | 'none'>()
  for (const id of pathways) {
    const pathway = graph.pathways.get(id)
    if (pathway?.status !== 'active') continue
    for (const step of pathway.steps) {
      const drawn = drawnAs.get(step.reaction)
      if (drawn === undefined) continue
      const flow = step.dir === drawn ? 'forward' : 'reverse'
      const seen = flows.get(step.reaction)
      flows.set(step.reaction, seen === undefined || seen === flow ? flow : 'none')
    }
  }
  const reactions = new Set(flows.keys())
  const nodes = new Set<string>()
  const ghosts = new Set<string>()
  for (const edge of map.edges) {
    if (!reactions.has(edge.reaction)) continue
    for (const key of edge.nodes) nodes.add(key)
    for (const key of edge.ghostEnds) ghosts.add(key)
  }
  // Et delt trinn tegnet som stiplet strek mellom en annen veis kopier (PlacedLink): kopiene
  // i endene hører til trinnet.
  for (const link of map.links) {
    if (!reactions.has(link.reaction)) continue
    for (const ghost of map.ghosts) {
      if (ghost.owner !== link.owner) continue
      const atEnd =
        Math.hypot(ghost.x - link.x1, ghost.y - link.y1) < 1 ||
        Math.hypot(ghost.x - link.x2, ghost.y - link.y2) < 1
      if (atEnd) ghosts.add(ghostViewKey(ghost))
    }
  }
  return { pathways, reactions, nodes, ghosts, flows }
}

/** Retningen til en vektor i grader. */
function degrees(dx: number, dy: number): number {
  return (Math.atan2(dy, dx) * 180) / Math.PI
}

/**
 * Veiene i fokus og forelderen deres i layouten (`within` og `partOf` i layout/world.yaml):
 * glukoneogenesen for glukoneogenese fra laktat. Ledestreker og stubber forelderen har ved
 * en stasjon i fokus, hører til det man ser på, og får ikke merke.
 */
export function focusFamily(map: MapLayout, pathways: ReadonlySet<string>): Set<string> {
  const out = new Set(pathways)
  for (const zone of map.zones) {
    if (!pathways.has(zone.pathway)) continue
    if (zone.within) out.add(zone.within)
    if (zone.partOf) out.add(zone.partOf)
  }
  return out
}

/** Én ende av en tegnet pil: stasjonen, og retningen fra den og ut langs pilen. */
interface EdgeEnd {
  node: string
  angle: number
  /** Sant når pilen slik den er tegnet går inn til stasjonen. */
  drawnIn: boolean
}

/** Endene av en pil som står ved selve stasjonen (ikke ved en stiplet kopi). */
function edgeEnds(edge: MapLayout['edges'][number]): EdgeEnd[] {
  const own = new Set(edge.nodes)
  const ends: EdgeEnd[] = []
  if (own.has(edge.from)) ends.push({ node: edge.from, angle: edge.start.angle, drawnIn: false })
  if (own.has(edge.to)) ends.push({ node: edge.to, angle: edge.end.angle + 180, drawnIn: true })
  for (const branch of edge.branches) {
    if (!own.has(branch.node)) continue
    const inward = branch.role === 'product'
    ends.push({
      node: branch.node,
      angle: inward ? branch.at.angle + 180 : branch.at.angle,
      drawnIn: inward,
    })
  }
  return ends
}

/**
 * Veiene utenfor fokus som kjører et trinn, én per retning: forlengs (slik pilen er
 * tegnet) og baklengs. Veien pilen er tegnet for, går foran; ellers den første i
 * innholdet. Slik får fosfoglukomutase både «til glykogensyntesen» og «fra
 * glykogenolysen» ved G6P, men ikke et merke for hver av de fire glykogenveiene.
 */
function stepRunners(
  graph: Graph,
  edge: MapLayout['edges'][number],
  outside: (id: string) => boolean,
): { pathway: string; reverse: boolean }[] {
  const found: Record<'forward' | 'reverse', string | null> = { forward: null, reverse: null }
  for (const pathway of graph.pathways.values()) {
    if (!outside(pathway.id)) continue
    const step = pathway.steps.find((s) => s.reaction === edge.reaction)
    if (!step) continue
    const way = step.dir === edge.dir ? 'forward' : 'reverse'
    if (found[way] === null || pathway.id === edge.pathway) found[way] = pathway.id
  }
  const out: { pathway: string; reverse: boolean }[] = []
  if (found.forward) out.push({ pathway: found.forward, reverse: false })
  if (found.reverse) out.push({ pathway: found.reverse, reverse: true })
  return out
}

/**
 * Alle pilene fra veier utenfor fokus som møter en stasjon i fokus:
 *
 *   trinn       et trinn utenfor fokus som går til (inn) eller fra (ut) stasjonen, også
 *               gjennom en gren. Kjører andre veier trinnet hver sin vei, får hver retning
 *               sin vei (stepRunners). Står begge ender i fokus (PFK-1 under
 *               glukoneogenesen), blir det ett merke: der pilen går ut fra fokus.
 *   ledestrek   en ledestrek fra en annen vei som ender i stasjonen (inn).
 *   stubb       en stubb fra en annen vei som fører til en vei i fokus, sett fra fokus
 *               (snudd). En stubb til en tredje vei har sin egen tekst og får ikke merke.
 *               En stubb som starter ved en stiplet kopi av stasjonen, er ikke med.
 *
 * Forelderen til en vei i fokus (focusFamily) gir ikke merker. En ende som er en stiplet
 * kopi, står et annet sted enn stasjonen og er ikke med. Bare veier som kan ha fokus, får
 * merke, så et klikk på merket alltid flytter fokus.
 */
export function focusMeetings(graph: Graph, map: MapLayout, marks: FocusMarks): FocusMeeting[] {
  const out: FocusMeeting[] = []
  const meets = (key: string) => marks.nodes.has(key)
  const focusable = focusablePathways(graph, map)
  const family = focusFamily(map, marks.pathways)
  const outside = (id: string) => focusable.has(id) && !family.has(id)
  for (const edge of map.edges) {
    if (marks.reactions.has(edge.reaction)) continue
    const ends = edgeEnds(edge).filter((end) => meets(end.node))
    if (ends.length === 0) continue
    for (const runner of stepRunners(graph, edge, outside)) {
      const found = ends.map((end) => ({
        node: end.node,
        pathway: runner.pathway,
        dir: end.drawnIn !== runner.reverse ? ('in' as const) : ('out' as const),
        angle: end.angle,
        kind: 'step' as const,
      }))
      const leaving = found.filter((m) => m.dir === 'out')
      out.push(...(leaving.length > 0 ? leaving : found))
    }
  }
  for (const lead of map.leads) {
    if (!outside(lead.owner) || !meets(lead.to)) continue
    out.push({
      node: lead.to,
      pathway: lead.owner,
      dir: 'in',
      angle: lead.end.angle + 180,
      kind: 'lead',
    })
  }
  for (const port of map.ports) {
    if (!outside(port.owner) || !meets(port.from)) continue
    if (!marks.pathways.has(port.toPathway)) continue
    // En stubb som starter ved en stiplet kopi av stasjonen, står et annet sted.
    const node = map.nodes.get(port.from)
    if (!node || Math.hypot(port.x1 - node.x, port.y1 - node.y) > 1) continue
    // Stubbens retning gjelder veien den fører til, altså veien i fokus. Sett fra fokus
    // går stoffet motsatt vei: «til glykolysen» fra pentosefosfatveien er «fra
    // pentosefosfatveien» for glykolysen.
    out.push({
      node: port.from,
      pathway: port.owner,
      dir: port.dir === 'out' ? 'in' : 'out',
      angle: degrees(port.x2 - port.x1, port.y2 - port.y1),
      kind: 'port',
    })
  }
  return out
}

/** Gjennomsnittet av retninger i grader (på sirkelen, så 170° og −170° gir 180°). */
export function meanAngle(angles: readonly number[]): number {
  let x = 0
  let y = 0
  for (const a of angles) {
    x += Math.cos((a * Math.PI) / 180)
    y += Math.sin((a * Math.PI) / 180)
  }
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return angles[0] ?? 0
  return degrees(x, y)
}

/**
 * Merkene: pilene fra samme vei ved samme stasjon slått sammen til ett. Går noen inn og
 * noen ut, er retningen `both`. Rekkefølgen er stasjon for stasjon i den rekkefølgen
 * pilene ble funnet, så merkene plasseres likt hver gang.
 */
export function focusTags(map: MapLayout, meetings: readonly FocusMeeting[]): FocusTag[] {
  const groups = new Map<string, FocusMeeting[]>()
  for (const meeting of meetings) {
    const key = `${meeting.node}|${meeting.pathway}`
    const group = groups.get(key)
    if (group) group.push(meeting)
    else groups.set(key, [meeting])
  }
  const tags: FocusTag[] = []
  for (const [key, group] of groups) {
    const node = map.nodes.get(group[0].node)
    if (!node) continue
    const dirs = new Set(group.map((m) => m.dir))
    tags.push({
      key,
      node: node.key,
      x: node.x,
      y: node.y,
      pathway: group[0].pathway,
      dir: dirs.size > 1 ? 'both' : group[0].dir,
      angle: meanAngle(group.map((m) => m.angle)),
      count: group.length,
    })
  }
  return tags
}

/**
 * Veiene man kan slå fokus på fra noe som er valgt: veiene et trinn står i, veiene med et
 * tegnet trinn til eller fra en stasjon for stoffet, eller veien selv. Bare veier som kan
 * ha fokus (focusablePathways), i rekkefølgen veiene står i innholdet.
 */
export function focusChoices(
  graph: Graph,
  map: MapLayout,
  ref: { kind: string; id: string },
): string[] {
  const focusable = focusablePathways(graph, map)
  const reactions = new Set<string>()
  if (ref.kind === 'pathway') return focusable.has(ref.id) ? [ref.id] : []
  if (ref.kind === 'reaction') reactions.add(ref.id)
  else if (ref.kind === 'enzyme') {
    for (const reaction of graph.reactions.values()) {
      if (reaction.enzyme === ref.id) reactions.add(reaction.id)
    }
  } else if (ref.kind === 'metabolite') {
    for (const edge of map.edges) {
      const touches = edge.nodes.some((key) => map.nodes.get(key)?.metabolite === ref.id)
      if (touches) reactions.add(edge.reaction)
    }
  } else return []
  const out: string[] = []
  for (const pathway of graph.pathways.values()) {
    if (!focusable.has(pathway.id)) continue
    if (pathway.steps.some((step) => reactions.has(step.reaction))) out.push(pathway.id)
  }
  return out
}

/** Én gruppe i listen over veier fokus kan slås på for (knappen «Fokus» i skinnen). */
export interface FocusMenuGroup {
  /** Område-id-en, eller null for veiene som ikke står i noe område. */
  area: string | null
  /** Navnet på området, eller null for restgruppen (grensesnittet gir den navn). */
  name: string | null
  /** Veiene i gruppen som kan ha fokus, i rekkefølgen området (ellers innholdet) har dem. */
  pathways: string[]
}

/**
 * Veiene fokus kan slås på for, gruppert etter områdene i «Øv» (samme gruppering som
 * «hele området» i fokus). Områdene står i filrekkefølge, og et område uten tegnede veier
 * er utelatt. Tegnede veier som ikke står i noe område, kommer sist, i
 * innholdsrekkefølge. Hver vei står én gang.
 */
export function focusMenu(
  graph: Graph,
  map: MapLayout,
  areas: readonly FocusAreaInput[],
): FocusMenuGroup[] {
  const focusable = focusablePathways(graph, map)
  const placed = new Set<string>()
  const groups: FocusMenuGroup[] = []
  for (const area of areas) {
    const pathways = area.pathways.filter((id) => focusable.has(id) && !placed.has(id))
    if (pathways.length === 0) continue
    for (const id of pathways) placed.add(id)
    groups.push({ area: area.id, name: area.name.nb, pathways })
  }
  const rest = [...graph.pathways.keys()].filter((id) => focusable.has(id) && !placed.has(id))
  if (rest.length > 0) groups.push({ area: null, name: null, pathways: rest })
  return groups
}
