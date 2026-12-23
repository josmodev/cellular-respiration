// «Følg et molekyl» på kartet: hvor hvert trinn i reisen går, regnet ut fra layouten.
// Rene funksjoner uten nettleser (INTEGRATION.md §7.5 og §7.7).
//
//   stepPaths    banen markøren går langs i hvert trinn, endene og stasjonen den ender ved
//   routeMarks   det reisen går gjennom (alt annet tones ned mens reisen pågår)
//   trailOf      sporet: tilbakelagt, gjeldende steg og resten av ruten
//   stepCamera   boksen kameraet rammer inn for et trinn, og zoomtaket
//   markerOf     det markøren viser: karbontallet fra innholdet, eller trinnets token, og ×n
//
// Ingen biokjemi her: banene kommer fra layouten (kantene, etappene i layout/world.yaml og
// landemerkene), karbontallet fra `carbons` på metabolitten, og ×n fra regnskapsmotoren
// (src/derive/journey.ts).
import type { Graph } from '../model/graph'
import type { Journey, JourneyInnerStep, JourneyStep } from '../model/journey'
import type { Compass } from '../model/schema'
import type { FarLayout } from './far'
import type { FocusMarks } from './focus'
import {
  type Choices,
  chosenOption,
  type JourneyRun,
  pathwayOfEntry,
  reactionOf,
  type RouteEntry,
  type StageSegment,
} from './journey'
import {
  type Box,
  ghostViewKey,
  type MapLayout,
  type PlacedEdge,
  type PlacedGhost,
  type PlacedLink,
  type Point,
  reversePath,
} from './layout'

/** Et sted på kartet: punktet, stasjonen (nodenøkkel) og siden navnet står på. */
export interface JourneyPlace extends Point {
  key: string
  /** Siden stasjonens navn står på. Markøren står på motsatt side. */
  label: Compass
}

/** Banen og stedene for ett trinn i ruten. */
export interface StepPath {
  id: string
  /** Banen markøren går langs (M/L/C i verden), eller '' når trinnet står på ett sted. */
  d: string
  /**
   * Grenene til en reaksjon med flere hovedprodukter eller -substrater (aldolase: grenen til
   * DHAP), som SVG-path. De hører til trinnets spor, men markøren går ikke langs dem.
   */
  branches?: string
  /**
   * Den delen av sporet som også står i nivået «celle»: kanter som fjernlinjene er tegnet
   * av, og etappene. Kantene inne i mitokondriet (skyttlene, kompleksene) har egne, enklere
   * fjernlinjer, og sporet langs dem ville stått som løse gule former der. Utelatt: hele `d`.
   */
  farD?: string
  /** Der markøren starter og ender. */
  from: Point
  to: JourneyPlace
  /** Punkter kameraet skal ha med: endene, grenene og etappen etter reaksjonen. */
  frame: Point[]
  /** Kanten som tegnes for trinnet (reaksjons-id), eller null. */
  reaction: string | null
  /** Det trinnet går gjennom på kartet (til nedtoningen). */
  reactions: string[]
  pathways: string[]
  nodes: string[]
  links: string[]
  /**
   * De stiplede kopiene (ghosts) i endene av trinnet, som tegnenøkler (ghostViewKey) med
   * plassen sin. «Spør meg først» blanker navnene deres som stasjonenes.
   */
  ghosts?: GhostEnd[]
}

/** En stiplet kopi i enden av et trinn: tegnenøkkelen og der den står. */
export interface GhostEnd extends Point {
  view: string
}

const STATION_SIDE: Compass = 'E'

/**
 * Stedet for en nodenøkkel: stasjonen på kartet, et landemerke bare nivået «celle» har
 * (glukose i blodet, ATP til cellens arbeid), eller stasjonen for samme stoff i samme
 * kompartment.
 */
export function placeOf(
  graph: Graph,
  map: MapLayout,
  far: FarLayout,
  key: string,
): JourneyPlace | null {
  const node = map.nodes.get(key)
  if (node) return { key, x: node.x, y: node.y, label: node.label }
  const landmark = far.landmarks.find((candidate) => candidate.key === key)
  if (landmark) {
    const label = graph.layout.world?.landmarks?.[key]?.label ?? STATION_SIDE
    return { key, x: landmark.x, y: landmark.y, label }
  }
  const [metabolite, compartment] = key.split('@')
  for (const candidate of map.nodes.values()) {
    if (candidate.metabolite !== metabolite) continue
    if (compartment && candidate.compartment !== compartment) continue
    return { key: candidate.key, x: candidate.x, y: candidate.y, label: candidate.label }
  }
  return null
}

/**
 * Enden av en kant: punktet sporet ender i, med siden navnet står på der. En kant som ender
 * i en stiplet kopi (skyttelen, kompleks II), ender ikke ved stasjonen med samme nøkkel.
 */
function edgeEnd(map: MapLayout, edge: PlacedEdge): JourneyPlace {
  const { x, y } = edge.end
  const near = (p: Point) => Math.hypot(p.x - x, p.y - y) < 1
  const ghost = map.ghosts.find((candidate) => candidate.key === edge.to && near(candidate))
  const node = map.nodes.get(edge.to)
  const label = ghost?.label ?? (node && near(node) ? node.label : (node?.label ?? STATION_SIDE))
  return { key: edge.to, x, y, label }
}

function stepOf(entry: RouteEntry): JourneyStep | null {
  return entry.step
}

function startOf(d: string): Point | null {
  const match = d.match(/^\s*M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/)
  return match ? { x: Number(match[1]), y: Number(match[2]) } : null
}

const near = (a: Point, b: Point, within = 1) => Math.hypot(a.x - b.x, a.y - b.y) < within

function ghostEnd(ghost: PlacedGhost): GhostEnd {
  return { view: ghostViewKey(ghost), x: ghost.x, y: ghost.y }
}

/**
 * Et trinn veien deler med en annen vei (`shared` i layouten: malat → oksaloacetat i
 * malat-aspartat-skyttelen er trinn 8 i sitronsyresyklusen). Vist steg for steg går
 * markøren langs den prikkede streken mellom veiens egne kopier, ikke inn i den andre veien.
 */
function sharedStep(map: MapLayout, id: string, link: PlacedLink, pathway: string): StepPath {
  const ghostAt = (p: Point) =>
    map.ghosts.find((ghost) => ghost.owner === pathway && near(ghost, p))
  const from: Point = { x: link.x1, y: link.y1 }
  const end: Point = { x: link.x2, y: link.y2 }
  const product = ghostAt(end)
  const substrate = ghostAt(from)
  return {
    id,
    d: `M ${from.x} ${from.y} L ${end.x} ${end.y}`,
    from,
    to: { key: product?.key ?? '', x: end.x, y: end.y, label: product?.label ?? STATION_SIDE },
    frame: [from, end],
    reaction: link.reaction,
    reactions: [link.reaction],
    pathways: [pathway],
    nodes: [],
    links: [],
    ghosts: [substrate, product].flatMap((ghost) => (ghost ? [ghostEnd(ghost)] : [])),
  }
}

/**
 * Markøren går videre langs veiens ledestrek til stasjonen der det trinnet leverer, går
 * videre (`endAt` i reisefilen: NADH i matriks, QH₂ til koenzym Q). Banen går langs grenen
 * eller den delen av en delt strek som ledestreken starter fra, så markøren ikke hopper. Det
 * resten av trinnet går gjennom, står i `branches`.
 */
function deliverTo(
  graph: Graph,
  map: MapLayout,
  far: FarLayout,
  path: StepPath,
  pathway: string,
  endAt: string,
  edge: PlacedEdge | undefined,
  shared: boolean,
): StepPath {
  const target = placeOf(graph, map, far, endAt)
  const lead = map.leads.find(
    (candidate) => candidate.owner === pathway && target && candidate.to === target.key,
  )
  if (!lead || !target) return path
  const onward = reversePath(lead.d)
  const start = startOf(onward)
  if (!start) return path
  const parts = [path.d, path.branches ?? ''].filter((d) => d !== '')
  let d = `${path.d} ${onward}`
  let rest = parts.slice(1)
  const branch = edge?.branches.find((candidate) => near(candidate.at, start, 2))
  if (branch) {
    // Grenen starter ved substratet og følger hovedsporet før den svinger ut.
    d = `${branch.d} ${onward}`
    rest = [edge?.d ?? '', ...(edge?.branches ?? []).filter((b) => b !== branch).map((b) => b.d)]
  } else if (shared) {
    // En delt strek: ledestreken starter ved trinnummeret på streken.
    d = `M ${path.from.x} ${path.from.y} L ${start.x} ${start.y} ${onward}`
    rest = [path.d]
  }
  return {
    ...path,
    d,
    branches: rest.filter((part) => part !== '').join(' '),
    to: target,
    frame: [...path.frame, target],
    nodes: [...path.nodes, target.key],
  }
}

/** Det reisefilen sier om et trinn i en vei vist steg for steg, eller null. */
export function innerOf(entry: RouteEntry): JourneyInnerStep | null {
  return entry.sub?.inner ?? null
}

/**
 * Banene for hvert trinn i ruten. Et trinn uten bane (start, veivalg, regnskapet) står ved
 * stasjonen i `at`, og markøren står der. Et trinn kartet ikke kan plassere, står der
 * forrige trinn sluttet.
 */
export function stepPaths(
  graph: Graph,
  map: MapLayout,
  far: FarLayout,
  journey: Journey,
  choices: Choices,
  route: readonly RouteEntry[],
): StepPath[] {
  const edges = new Map(map.edges.map((edge) => [edge.reaction, edge]))
  const links = new Map(far.links.map((link) => [link.id, link]))
  const place = (key: string) => placeOf(graph, map, far, key)
  const farLines = far.routes.map((route) => route.d).filter((d) => d !== '')
  const onFar = (d: string) => (farLines.some((line) => line.includes(d)) ? d : '')
  // En sidevei som er én linje i nivået «celle» (NADH-skyttlene): hele linjen hører til sporet
  // når reisen går gjennom veien, ikke bare de kantene som tilfeldigvis er en del av den (de
  // ville stått som en kort gul stubbe).
  const sideLine = (pathway: string | null): string | null => {
    if (!pathway) return null
    const route = far.routes.find(
      (candidate) =>
        !candidate.mainline && candidate.d !== '' && candidate.members.includes(pathway),
    )
    return route ? route.d : null
  }
  const out: StepPath[] = []
  let last: JourneyPlace | null = null

  for (const entry of route) {
    const step = stepOf(entry)
    const pathway = pathwayOfEntry(journey, choices, entry)
    const reaction = reactionOf(entry)
    let path: StepPath | null = null

    const sub = entry.sub
    const sharedLink =
      sub && reaction && edges.get(reaction)?.pathway !== sub.pathway
        ? map.links.find(
            (link) => link.owner === sub.pathway && link.reaction === reaction && link.badge,
          )
        : undefined
    if (sub && sharedLink) {
      path = sharedStep(map, entry.id, sharedLink, sub.pathway)
      path.farD = sideLine(sub.pathway) ?? ''
    } else if (reaction) {
      const edge = edges.get(reaction)
      if (edge) {
        let d = edge.d
        let to: JourneyPlace | null = edgeEnd(map, edge)
        const frame: Point[] = [edge.start, edge.end, ...edge.branches.map((branch) => branch.at)]
        const nodes = [...edge.nodes]
        const linkIds: string[] = []
        const pathways = [edge.pathway]
        if (pathway) pathways.push(pathway)
        let from: Point = { x: edge.start.x, y: edge.start.y }
        const before = step && 'reaction' in step ? step.fromLink : undefined
        const lead = before ? links.get(before) : undefined
        if (lead) {
          // Etappen før reaksjonen (glukose fra blodet ut til cellen): markøren starter der.
          d = `${lead.d} ${d}`
          from = place(lead.from) ?? startOf(lead.d) ?? from
          linkIds.push(lead.id)
          pathways.push(lead.route)
          nodes.push(lead.from, lead.to)
          frame.push(from)
        }
        const then = step && 'reaction' in step ? step.thenLink : undefined
        const link = then ? links.get(then) : undefined
        if (link) {
          d = `${d} ${link.d}`
          to = place(link.to) ?? to
          linkIds.push(link.id)
          pathways.push(link.route)
          nodes.push(link.from, link.to)
          const end = place(link.to)
          if (end) frame.push(end)
        }
        // Markøren følger grenen til et annet produkt (`follow`: fettsyren fra
        // monoacylglyserollipasen, der hovedsporet ender i glyserol). Hovedsporet og de
        // andre grenene hører fortsatt til trinnets spor.
        const followId = step && 'reaction' in step ? step.follow : undefined
        const followed = followId
          ? edge.branches.find(
              (branch) => branch.role === 'product' && branch.node.split('@')[0] === followId,
            )
          : undefined
        let branchParts = edge.branches.map((branch) => branch.d)
        if (followed && !lead && !link) {
          d = followed.d
          const ghost = map.ghosts.find((candidate) => near(candidate, followed.at, 2))
          to = {
            key: followed.node,
            x: followed.at.x,
            y: followed.at.y,
            label: ghost?.label ?? map.nodes.get(followed.node)?.label ?? STATION_SIDE,
          }
          branchParts = [
            edge.d,
            ...edge.branches.filter((branch) => branch !== followed).map((branch) => branch.d),
          ]
        }
        if (to) {
          path = {
            id: entry.id,
            d,
            branches: branchParts.join(' '),
            farD:
              (entry.sub ? sideLine(entry.sub.pathway) : null) ??
              ([
                lead?.d ?? '',
                onFar(edge.d),
                ...edge.branches.map((branch) => onFar(branch.d)),
                link?.d ?? '',
              ]
                .filter((part) => part !== '')
                .join(' ') ||
                // Ingen av delene står i nivået «celle» (lipolysen, der fjernlinjen er en kort
                // strek ved siden av raden): da hører veiens egen fjernlinje til sporet.
                (sideLine(edge.pathway) ?? '')),
            from,
            to,
            frame,
            reaction,
            reactions: [reaction],
            pathways,
            nodes,
            links: linkIds,
            ghosts: map.ghosts
              .filter((ghost) => edge.ghostEnds.includes(ghostViewKey(ghost)))
              .map(ghostEnd),
          }
        }
      }
    } else if (step && 'kind' in step && step.kind === 'transport' && step.lead) {
      // Ledestreken en vei har tegnet til stasjonen der det den leverer, går videre (NADH og
      // FADH₂ fra β-oksidasjonen til kjeden). Den er lagret baklengs. Den står ikke i nivået
      // «celle» (farD tom), der den ellers ville stått som en løs gul form.
      const target = place(step.lead.to)
      const owner = step.lead.pathway
      const lead = target
        ? map.leads.find((candidate) => candidate.owner === owner && candidate.to === target.key)
        : undefined
      const d = lead ? reversePath(lead.d) : ''
      const from = startOf(d)
      if (lead && target && from) {
        path = {
          id: entry.id,
          d,
          farD: '',
          from,
          to: target,
          frame: [from, target],
          reaction: null,
          reactions: [],
          pathways: [owner],
          nodes: [target.key],
          links: [],
        }
      }
    } else if (step && 'kind' in step && step.kind === 'transport') {
      const link = step.link ? links.get(step.link) : undefined
      const to = link ? place(link.to) : null
      const from = link ? place(link.from) : null
      if (link && to) {
        path = {
          id: entry.id,
          d: link.d,
          from: from ?? startOf(link.d) ?? to,
          to,
          frame: [from ?? to, to],
          reaction: null,
          reactions: [],
          pathways: [link.route],
          nodes: [link.from, link.to],
          links: [link.id],
        }
      }
    } else if (step && 'kind' in step && step.kind === 'pathway' && pathway) {
      // En hel vei som ett trinn (skyttelen): kantene veien selv har tegnet, i trinnenes
      // rekkefølge. Trinn veien deler med en annen vei, er tegnet der og er ikke med.
      const own = (graph.pathways.get(pathway)?.steps ?? []).flatMap((inner) => {
        const edge = edges.get(inner.reaction)
        return edge && edge.pathway === pathway ? [edge] : []
      })
      const first = own[0]
      const final = own.at(-1)
      // Ledestreken fra veien til stasjonen der det den leverer, går videre (QH₂ til koenzym
      // Q, NADH til kompleks I): markøren følger den dit. Den er lagret baklengs.
      const lead = map.leads.find((candidate) => candidate.owner === pathway)
      const leadEnd = lead ? place(lead.to) : null
      const to = leadEnd ?? (final ? edgeEnd(map, final) : null)
      if (first && final && to) {
        const d = own.map((edge) => edge.d)
        if (lead && leadEnd) d.push(reversePath(lead.d))
        path = {
          id: entry.id,
          d: d.join(' '),
          farD:
            sideLine(pathway) ??
            own
              .map((edge) => onFar(edge.d))
              .filter((part) => part !== '')
              .join(' '),
          from: { x: first.start.x, y: first.start.y },
          to,
          frame: [...own.flatMap((edge) => [edge.start, edge.end]), ...(leadEnd ? [leadEnd] : [])],
          reaction: null,
          reactions: own.map((edge) => edge.reaction),
          pathways: [pathway],
          nodes: [...own.flatMap((edge) => edge.nodes), ...(lead ? [lead.to] : [])],
          links: [],
        }
      }
    } else if (step && 'at' in step) {
      const at = place(step.at)
      if (at) {
        path = {
          id: entry.id,
          d: '',
          from: at,
          to: at,
          frame: [at],
          reaction: null,
          reactions: [],
          pathways: pathway ? [pathway] : [],
          nodes: [at.key],
          links: [],
        }
      }
    }

    const endAt = sub?.inner?.endAt
    if (path && sub && endAt) {
      const edge = sharedLink || !reaction ? undefined : edges.get(reaction)
      path = deliverTo(graph, map, far, path, sub.pathway, endAt, edge, !!sharedLink)
    }

    if (!path) {
      const at: JourneyPlace = last ?? { key: '', x: 0, y: 0, label: STATION_SIDE }
      path = {
        id: entry.id,
        d: '',
        from: at,
        to: at,
        frame: [at],
        reaction: null,
        reactions: [],
        pathways: [],
        nodes: [],
        links: [],
      }
    }
    out.push(path)
    last = path.to
  }
  return out
}

/**
 * Det reisen går gjennom, som fokus (src/derive/focus.ts): alt annet tones ned mens reisen
 * pågår. Veiene er de trinnene tegnes i, og etappene (layout/world.yaml) hører til veien sin.
 */
export function routeMarks(map: MapLayout, paths: readonly StepPath[]): FocusMarks {
  const reactions = new Set<string>()
  const pathways = new Set<string>()
  const nodes = new Set<string>()
  for (const path of paths) {
    for (const id of path.reactions) reactions.add(id)
    for (const id of path.pathways) pathways.add(id)
    for (const key of path.nodes) nodes.add(key)
  }
  const ghosts = new Set<string>()
  const flows = new Map<string, 'forward' | 'reverse' | 'none'>()
  for (const edge of map.edges) {
    if (!reactions.has(edge.reaction)) continue
    flows.set(edge.reaction, 'forward')
    for (const key of edge.nodes) nodes.add(key)
    for (const key of edge.ghostEnds) ghosts.add(key)
  }
  for (const ghost of map.ghosts) {
    if (nodes.has(ghost.key) && pathways.has(ghost.owner)) ghosts.add(ghostViewKey(ghost))
  }
  return { pathways, reactions, nodes, ghosts, flows }
}

/** Sporet: tilbakelagt rute, gjeldende steg og resten, som SVG-baner. */
export interface Trail {
  done: string
  /** Det tilbakelagte slik nivået «celle» viser det (bare det som står der). */
  doneFar: string
  now: string
  next: string
}

export function trailOf(paths: readonly StepPath[], index: number): Trail {
  const join = (list: readonly StepPath[]) =>
    list
      .flatMap((path) => [path.d, path.branches ?? ''])
      .filter((d) => d !== '')
      .join(' ')
  return {
    done: join(paths.slice(0, index)),
    doneFar: paths
      .slice(0, index)
      .map((path) => path.farD ?? path.d)
      .filter((d) => d !== '')
      .join(' '),
    now: join(paths.slice(index, index + 1)),
    next: join(paths.slice(index + 1)),
  }
}

/** A/B-skiltet ved et veivalg, og banen alternativet forhåndsvises med. */
export interface ChoiceSign extends Point {
  choice: string
  option: string
  /** «A», «B» … */
  key: string
  label: string
  /** Alternativet er valgt av studenten. */
  chosen: boolean
  /** Alternativet gjelder (valgt eller forhåndsvalgt). */
  current: boolean
  /** Reaksjonen som forhåndsvises (stiplet bånd), som bane. '' uten. */
  preview: string
  /** Skiltet henger under punktet (`signBelow` i reisefilen). */
  below: boolean
}

/**
 * Skiltene og forhåndsvisningene ved et veivalg. Er valget gjort, står bare det valgte
 * alternativet stiplet. Tom for et trinn som ikke er et valg.
 */
export function choiceSigns(
  map: MapLayout,
  journey: Journey,
  choices: Choices,
  step: JourneyStep | null,
): ChoiceSign[] {
  if (!step || !('kind' in step) || step.kind !== 'choice') return []
  const made = choices[step.id]
  const current = chosenOption(journey, choices, step.id)
  return step.options.flatMap((option, i) => {
    const edge = option.preview ? map.edges.find((e) => e.reaction === option.preview) : undefined
    const shown = made === undefined || made === option.id
    const preview = shown && edge ? edge.d : ''
    if (!option.signAt && preview === '') return []
    const [x, y] = option.signAt ?? [edge?.mid.x ?? 0, edge?.mid.y ?? 0]
    return [
      {
        x,
        y,
        choice: step.id,
        option: option.id,
        key: String.fromCharCode(65 + i),
        label: option.label,
        chosen: made === option.id,
        current: current === option.id,
        preview,
        below: option.signBelow === true,
      },
    ]
  })
}

/**
 * Der markøren venter mens «Spør meg først» venter på svaret. Som regel står den der trinnet
 * før sluttet, og da gir funksjonen null. Bare når det stedet ligger utenfor bildet kameraet
 * rammer inn for trinnet (`box`, fra stepCamera), venter markøren ved starten av trinnets
 * bane, så den står i bildet: ATP-syntasen etter kompleks IV eller II, og kompleks II etter
 * kompleks IV. Begynner banen et annet sted enn der trinnet før sluttet, men inne i bildet
 * (triosefosfatisomerase, sitratsyntase, kompleks I), står markøren der den sto.
 */
export function waitingPlace(
  map: MapLayout,
  previous: StepPath | undefined,
  current: StepPath | undefined,
  box: Box,
): JourneyPlace | null {
  if (!previous || !current || current.d === '') return null
  if (near(previous.to, current.from, 2)) return null
  const { x, y } = previous.to
  if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return null
  const station = [...map.nodes.values(), ...map.ghosts].find((node) => near(node, current.from, 2))
  if (station) return { key: station.key, x: station.x, y: station.y, label: station.label }
  return { ...previous.to, x: current.from.x, y: current.from.y }
}

/** Etappenummeret på kartet (`mark` i reisefilen). */
export interface StageMark extends Point {
  stage: string
  number: number
  title: string
  /** Indeksen til etappens første trinn i ruten (et klikk går dit). */
  start: number
  state: 'done' | 'current' | 'todo'
}

export function stageMarks(segments: readonly StageSegment[], index: number): StageMark[] {
  return segments.flatMap((segment) => {
    const mark = segment.stage.mark
    if (!mark || segment.number === null) return []
    const end = segment.start + segment.count - 1
    const state = index > end ? 'done' : index >= segment.start ? 'current' : 'todo'
    return [
      {
        x: mark[0],
        y: mark[1],
        stage: segment.stage.id,
        number: segment.number,
        title: segment.stage.title,
        start: segment.start,
        state,
      },
    ]
  })
}

/** Luften rundt endene av et trinn (verdensenheter): bredt vindu og telefon. */
export const CAMERA_PAD = { wide: 330, phone: 210 } as const
/** Zoomtaket: vanlig, `zoom: atom` og sluttregnskapet. Gulvet gjelder alle. */
export const CAMERA_K = { max: 0.6, atom: 1.32, summary: 0.2, min: 0.05 } as const

/** Boksen kameraet rammer inn for et trinn, og zoomtaket (INTEGRATION.md §7.7). */
export function stepCamera(
  path: StepPath,
  step: JourneyStep | JourneyInnerStep | null,
  phone: boolean,
): { box: Box; maxK: number; minK: number } {
  const summary = !!step && 'kind' in step && step.kind === 'summary'
  const atom = !!step && 'zoom' in step && step.zoom === 'atom'
  const maxK = summary ? CAMERA_K.summary : atom ? CAMERA_K.atom : CAMERA_K.max
  const frame = step ? (phone && step.framePhone) || step.frame : undefined
  if (frame) {
    const [[x1, y1], [x2, y2]] = frame
    return {
      box: { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) },
      maxK,
      minK: CAMERA_K.min,
    }
  }
  const pad = phone ? CAMERA_PAD.phone : CAMERA_PAD.wide
  const points = path.frame.length > 0 ? path.frame : [path.to]
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x0 = Math.min(...xs) - pad
  const y0 = Math.min(...ys) - pad * 0.8
  return {
    box: { x: x0, y: y0, w: Math.max(...xs) + pad - x0, h: Math.max(...ys) + pad * 0.8 - y0 },
    maxK,
    minK: CAMERA_K.min,
  }
}

/** Det markøren viser, og ×n når to like molekyler går videre. */
export interface MarkerFace {
  text: string
  /** Antallet like molekyler (2 fra GAPDH), eller null. */
  count: number | null
}

/**
 * Markøren: trinnets `token` (e⁻, H⁺, ATP), ellers karbontallet til stoffet ved stasjonen
 * den står ved (`carbons` i innholdet). ×n kommer fra regnskapet: et reaksjonstrinn som går
 * mer enn én gang per molekyl som følges (GAPDH og videre: 2), ellers når bassenget holder
 * flere like molekyler (to G3P etter triosefosfatisomerase, pyruvat ved veivalget), slik
 * INTEGRATION.md §7.5 sier. Aldri ved et token eller regnskapet til slutt.
 */
export function markerOf(
  graph: Graph,
  result: JourneyRun,
  index: number,
  path: StepPath | undefined,
  carbonUnit: (n: number) => string,
): MarkerFace {
  const run = result.steps[index]
  const step = run?.entry.step ?? null
  const token = markerToken(result, index)
  if (token) return { text: token, count: null }
  const metabolite = path?.to.key.split('@')[0]
  const carbons = metabolite ? graph.metabolites.get(metabolite)?.carbons : undefined
  const text = carbons !== undefined ? carbonUnit(carbons) : ''
  // Et trinn i en fast vei (β-oksidasjonen): ×n bare når bassenget holder flere like
  // molekyler (8 acetyl-CoA etter siste tiolyse). Midt i rundene er bassenget blandet.
  const sub = run?.entry.sub
  if (run && !step && sub?.parent.unfold) {
    const pool = Object.values(run.pool)
    return { text, count: pool.length === 1 && pool[0] > 1 ? pool[0] : null }
  }
  if (!run || !step) return { text, count: null }
  if ('kind' in step && step.kind === 'summary') return { text, count: null }
  if ('reaction' in step && step.account && run.times > 1) return { text, count: run.times }
  // Bassenget holder flere like molekyler: etter triosefosfatisomerase (to G3P, samme trinn
  // som kortet sier «× 2» ved) og ved pyruvat i veivalget.
  const pool = Object.values(run.pool)
  return { text, count: pool.length === 1 && pool[0] > 1 ? pool[0] : null }
}

/**
 * Tegnet markøren viser ved trinnet `index` (e⁻, H⁺, ATP), eller undefined når den viser
 * karbontallet. Et trinn i en vei vist steg for steg viser det reisefilen sier om trinnet
 * (`inner`), ellers det veien som ett trinn viser (e⁻). `token: false` gir karbontallet.
 */
export function markerToken(result: JourneyRun, index: number): string | undefined {
  const run = result.steps[index]
  const inner = run?.entry.sub?.inner?.token
  const owner = run?.entry.step ?? run?.entry.sub?.parent ?? null
  if (inner === false) return undefined
  return inner ?? (owner && 'token' in owner ? owner.token : undefined)
}

const COMPASS: Record<Compass, Point> = {
  E: { x: 1, y: 0 },
  NE: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
  SE: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  W: { x: -1, y: 0 },
  NW: { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  SW: { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  N: { x: 0, y: -1 },
  S: { x: 0, y: 1 },
}

function opposite(label: Compass): Point {
  switch (label) {
    case 'E':
    case 'NE':
    case 'SE':
      return { x: -1, y: 0 }
    case 'W':
    case 'NW':
    case 'SW':
      return { x: 1, y: 0 }
    case 'N':
      return { x: 0, y: 1 }
    case 'S':
      return { x: 0, y: -1 }
  }
}

/**
 * Retningen markøren står fra stasjonen: motsatt av siden navnet står på. Med `from` (der
 * trinnets kant begynner) unngås også kanten markøren kom langs, for der står enzymnavnet
 * og trinnummeret: peker den vanlige siden inn mot kanten, velges en side på tvers som
 * verken peker mot stasjonens navn eller kanten. Med `avoid` (der enzymnavnet faktisk står,
 * f.eks. ved kompleks II, der navnet står over enden og ikke langs kanten) unngås også det.
 */
export function markerSide(label: Compass, from?: Point, at?: Point, avoid?: Point): Point {
  const plain = opposite(label)
  if (!at || (!from && !avoid)) return plain
  const unit = (p: Point | undefined): Point | null => {
    if (!p) return null
    const dx = p.x - at.x
    const dy = p.y - at.y
    const length = Math.hypot(dx, dy)
    return length < 1 ? null : { x: dx / length, y: dy / length }
  }
  const edge = unit(from)
  const name = unit(avoid)
  if (!edge && !name) return plain
  const dot = (a: Point, b: Point | null) => (b ? a.x * b.x + a.y * b.y : 0)
  // Hvor mye en side peker mot det som skal unngås: kanten og enzymnavnet.
  const cost = (p: Point) => Math.max(0, dot(p, edge)) + Math.max(0, dot(p, name))
  if (cost(plain) <= 0.3) return plain
  const station = COMPASS[label]
  const candidates: Point[] = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ].filter((p) => p.x * station.x + p.y * station.y <= 0.01)
  let best = plain
  for (const candidate of candidates) {
    if (cost(candidate) < cost(best) - 0.01) best = candidate
  }
  return best
}

/** Det «Spør meg først» holder tilbake på kartet: enzymnavnet og buen ved kanten, og produktene. */
export interface RecallMask {
  /** Kanten (reaksjons-id) der enzymnavnet og kofaktorbuen står blanke. */
  reaction: string | null
  /** Stasjonene med blankt navn: det trinnet går til, ikke stasjonen markøren venter ved. */
  nodes: string[]
  /** De stiplede kopiene med blankt navn (tegnenøkler): de i produktenden av trinnet. */
  ghosts: string[]
  /**
   * Veiene med blankt navn på kartet: veien trinnet går i, og veiene ruten først når etter
   * det. Navnet ville svare på «Hva skjer nå?» eller røpe produktet («oksidativ
   * dekarboksylering av pyruvat» ved pyruvatkinase). Veier ruten alt har gått gjennom, står.
   */
  pathways: string[]
}

/**
 * Det som står blankt mens spørsmålet for trinnet `index` venter. Markøren venter ved
 * stasjonen forrige trinn endte i (substratet), eller ved `waitsAt` når den er flyttet
 * (waitingPlace). Den stasjonen er ikke blank.
 */
export function recallMask(
  paths: readonly StepPath[],
  index: number,
  waitsAt: JourneyPlace | null = null,
): RecallMask | null {
  const path = paths[index]
  if (!path) return null
  const before = waitsAt ?? paths[index - 1]?.to
  const waitKey = before?.key
  const walked = new Set(paths.slice(0, index).flatMap((p) => p.pathways))
  // Kopien markøren venter ved, og kopien trinnet starter fra (substratet), står med navn.
  const shown = (ghost: GhostEnd) =>
    near(ghost, path.from, 2) || (!!before && near(ghost, before, 2))
  return {
    reaction: path.reaction,
    nodes: [...new Set(path.nodes)].filter((key) => key !== waitKey),
    ghosts: (path.ghosts ?? []).filter((ghost) => !shown(ghost)).map((ghost) => ghost.view),
    pathways: [...new Set(paths.slice(index).flatMap((p) => p.pathways))].filter(
      (id) => !walked.has(id),
    ),
  }
}

/**
 * Kantene der veiens eget «×n»-merke skjules mens reisen pågår: trinn reisen går gjennom,
 * der merket sier noe annet enn reisen selv. Veiens `times` er per enhet av veien (to
 * aminosyrer per urea ved ALT), mens reisen følger ett molekyl, og merket ville stått rett
 * ved markøren. Reisens eget tall er det kortet viser: ganger trinnet går (`times`) for et
 * trinn i regnskapet, ellers 1. Der tallene er like (de nedre trinnene i glykolysen, × 2 per
 * glukose), står merket. Trinn i en vei vist steg for steg (β-oksidasjonen) røres ikke.
 */
export function timesHiddenOn(map: MapLayout, result: JourneyRun): Set<string> {
  const marked = new Map<string, number>()
  for (const edge of map.edges) if (edge.showTimes) marked.set(edge.reaction, edge.times)
  const out = new Set<string>()
  for (const run of result.steps) {
    const step = run.entry.step
    if (!step || !('reaction' in step)) continue
    const times = marked.get(step.reaction)
    if (times === undefined) continue
    const own = step.account ? run.times : 1
    if (own !== times) out.add(step.reaction)
  }
  return out
}

/** Alt kartet tegner for reisen som pågår. */
export interface TripScene {
  paths: readonly StepPath[]
  index: number
  /** Det reisen går gjennom: alt annet tones ned (som fokus). */
  marks: FocusMarks
  trail: Trail
  signs: ChoiceSign[]
  stages: StageMark[]
  marker: MarkerFace
  /**
   * Trinnet markøren står ved: trinnet man er på, eller trinnet før mens «Spør meg først»
   * venter på svaret (markøren venter ved substratet).
   */
  markerIndex: number
  /**
   * Der markøren venter mens «Spør meg først» venter (waitingPlace), når det ikke er der
   * trinnet før sluttet. Ellers null: markøren står ved enden av trinnet `markerIndex`.
   */
  markerAt: JourneyPlace | null
  /** Kanten for trinnet man står på: enzymnavnet og buen vises uansett zoom. Null uten. */
  reaction: string | null
  /** Det som står blankt mens spørsmålet venter, eller null. */
  mask: RecallMask | null
  /** Reaksjonene der veiens «×n» ikke vises (timesHiddenOn). */
  timesHidden: ReadonlySet<string>
}

/** «Følg glukosen» ved landemerket reisen starter fra (`flag` i reisefilen). */
export interface StartFlag extends Point {
  journey: string
  text: string
  /**
   * `start`: flagget står til høyre fra stasjonen, ellers midt over den. `right`: flagget
   * begynner et stykke til høyre for stasjonen. `left`: flagget slutter ved stasjonen (på en
   * smal skjerm som `start`).
   */
  align?: 'center' | 'start' | 'right' | 'left'
}

/** Det et klikk på kartet ber reisen om: start, gå til et trinn, eller velg. */
export type JourneyAction =
  | { kind: 'start'; journey: string }
  | { kind: 'go'; index: number }
  | { kind: 'choose'; choice: string; option: string }

/** Verdien i data-journey på kartet. */
export function journeyActionValue(action: JourneyAction): string {
  switch (action.kind) {
    case 'start':
      return `start:${action.journey}`
    case 'go':
      return `go:${action.index}`
    case 'choose':
      return `choose:${action.choice}:${action.option}`
  }
}

export function journeyActionOf(value: string | null | undefined): JourneyAction | null {
  const [kind, a, b] = (value ?? '').split(':')
  if (kind === 'start' && a) return { kind, journey: a }
  if (kind === 'go' && a !== undefined && /^\d+$/.test(a)) return { kind, index: Number(a) }
  if (kind === 'choose' && a && b) return { kind, choice: a, option: b }
  return null
}
