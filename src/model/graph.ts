// Den ferdige, typede grafen og spørringene mot den. Alt her er rene funksjoner uten
// avhengighet til nettleser eller Vite, så det kan brukes likt i appen og i testene.
import type {
  CellLayout,
  Compartment,
  Direction,
  EntityKind,
  Enzyme,
  Fact,
  Histology,
  Metabolite,
  ModuleWeek,
  Participant,
  Pathway,
  PathwayLayout,
  Reaction,
  Regulation,
  Review,
  Source,
  Step,
  WorldLayout,
} from './schema'

/* ---------- data fra lasteren ---------- */

/**
 * Hvor en innføring kommer fra. `layout`, `world` og `cell` er layoutfilene. For en
 * moduluke (`week`) er id-en ukenummeret som tekst.
 */
export interface Origin {
  kind: EntityKind | 'fact' | 'week' | 'layout' | 'world' | 'cell'
  id: string
  file: string
  /** 1-basert linje der innføringen starter. */
  line?: number
}

/**
 * Alt som ble lest og besto skjemaet, som lister i filrekkefølge.
 * Lister (ikke Map) slik at duplikate id-er fortsatt er synlige for valideringen.
 */
export interface ContentData {
  sources: Source[]
  compartments: Compartment[]
  metabolites: Metabolite[]
  enzymes: Enzyme[]
  reactions: Reaction[]
  pathways: Pathway[]
  /** «I mikroskopet» (content/histology.yaml). */
  histology: Histology[]
  /** Tilleggsfakta (content/facts.yaml). */
  facts: Fact[]
  /** Modulukene slik ukevisningen omtaler dem (content/module-weeks.yaml). */
  moduleWeeks: ModuleWeek[]
  world: WorldLayout | null
  /** Celletegningen (layout/cell.yaml), eller null når filen ikke finnes. */
  cell: CellLayout | null
  pathwayLayouts: PathwayLayout[]
  /** Én per innføring over, i samme rekkefølge de ble lest. */
  origins: Origin[]
}

export function emptyData(): ContentData {
  return {
    sources: [],
    compartments: [],
    metabolites: [],
    enzymes: [],
    reactions: [],
    pathways: [],
    histology: [],
    facts: [],
    moduleWeeks: [],
    world: null,
    cell: null,
    pathwayLayouts: [],
    origins: [],
  }
}

/* ---------- grafen ---------- */

export interface Graph {
  sources: ReadonlyMap<string, Source>
  compartments: ReadonlyMap<string, Compartment>
  metabolites: ReadonlyMap<string, Metabolite>
  enzymes: ReadonlyMap<string, Enzyme>
  reactions: ReadonlyMap<string, Reaction>
  pathways: ReadonlyMap<string, Pathway>
  /** «I mikroskopet»: hvordan noe på kartet ser ut i mikroskopet. */
  histology: ReadonlyMap<string, Histology>
  /** Tilleggsfakta som grensesnittet viser (tegnforklaringen). Ikke en del av selve grafen. */
  facts: ReadonlyMap<string, Fact>
  /** Moduluke → tema, rolle og hva en støtteuke markerer. Tom når filen ikke finnes. */
  moduleWeeks: ReadonlyMap<number, ModuleWeek>
  layout: {
    /** null til layout/world.yaml finnes. */
    world: WorldLayout | null
    /** Celletegningen. null = kompartmentene tegnes som enkle rektangler. */
    cell: CellLayout | null
    /** vei-id → layout */
    pathways: ReadonlyMap<string, PathwayLayout>
  }
  /** `type:id` → hvor innføringen står (første forekomst). */
  origins: ReadonlyMap<string, Origin>
}

function indexById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const map = new Map<string, T>()
  // Første forekomst vinner. Duplikater meldes av checkUniqueIds.
  for (const item of items) if (!map.has(item.id)) map.set(item.id, item)
  return map
}

export function buildGraph(data: ContentData): Graph {
  const layouts = new Map<string, PathwayLayout>()
  for (const layout of data.pathwayLayouts) {
    if (!layouts.has(layout.pathway)) layouts.set(layout.pathway, layout)
  }
  const origins = new Map<string, Origin>()
  for (const origin of data.origins) {
    const key = `${origin.kind}:${origin.id}`
    if (!origins.has(key)) origins.set(key, origin)
  }
  const moduleWeeks = new Map<number, ModuleWeek>()
  // Første forekomst vinner. Duplikater meldes av checkModuleWeeks.
  for (const entry of data.moduleWeeks) {
    if (!moduleWeeks.has(entry.week)) moduleWeeks.set(entry.week, entry)
  }
  return {
    sources: indexById(data.sources),
    compartments: indexById(data.compartments),
    metabolites: indexById(data.metabolites),
    enzymes: indexById(data.enzymes),
    reactions: indexById(data.reactions),
    pathways: indexById(data.pathways),
    histology: indexById(data.histology),
    facts: indexById(data.facts),
    moduleWeeks,
    layout: { world: data.world, cell: data.cell, pathways: layouts },
    origins,
  }
}

export function emptyGraph(): Graph {
  return buildGraph(emptyData())
}

export function originOf(graph: Graph, kind: Origin['kind'], id: string): Origin | undefined {
  return graph.origins.get(`${kind}:${id}`)
}

/* ---------- oppslag på id ---------- */

export type Entity =
  | { kind: 'source'; id: string; value: Source }
  | { kind: 'compartment'; id: string; value: Compartment }
  | { kind: 'metabolite'; id: string; value: Metabolite }
  | { kind: 'enzyme'; id: string; value: Enzyme }
  | { kind: 'reaction'; id: string; value: Reaction }
  | { kind: 'pathway'; id: string; value: Pathway }
  | { kind: 'histology'; id: string; value: Histology }

export function reactionById(graph: Graph, id: string): Reaction | undefined {
  return graph.reactions.get(id)
}

/** Id-er er unike på tvers av typer (se checkUniqueIds), så én id gir høyst ett treff. */
export function findEntity(graph: Graph, id: string): Entity | undefined {
  const metabolite = graph.metabolites.get(id)
  if (metabolite) return { kind: 'metabolite', id, value: metabolite }
  const enzyme = graph.enzymes.get(id)
  if (enzyme) return { kind: 'enzyme', id, value: enzyme }
  const reaction = graph.reactions.get(id)
  if (reaction) return { kind: 'reaction', id, value: reaction }
  const pathway = graph.pathways.get(id)
  if (pathway) return { kind: 'pathway', id, value: pathway }
  const compartment = graph.compartments.get(id)
  if (compartment) return { kind: 'compartment', id, value: compartment }
  const histology = graph.histology.get(id)
  if (histology) return { kind: 'histology', id, value: histology }
  const source = graph.sources.get(id)
  if (source) return { kind: 'source', id, value: source }
  return undefined
}

/* ---------- reaksjoner ---------- */

type Role = Participant['role']

/**
 * Substratene slik reaksjonen kjøres i retningen `dir`
 * (ved `reverse` er det de som står med `side: out`).
 */
export function substratesOf(
  reaction: Reaction,
  dir: Direction = 'forward',
  role?: Role,
): Participant[] {
  const side = dir === 'forward' ? 'in' : 'out'
  return reaction.participants.filter((p) => p.side === side && (!role || p.role === role))
}

/** Produktene slik reaksjonen kjøres i retningen `dir`. */
export function productsOf(
  reaction: Reaction,
  dir: Direction = 'forward',
  role?: Role,
): Participant[] {
  const side = dir === 'forward' ? 'out' : 'in'
  return reaction.participants.filter((p) => p.side === side && (!role || p.role === role))
}

interface Indexes {
  producers: Map<string, Reaction[]>
  consumers: Map<string, Reaction[]>
  byEnzyme: Map<string, Reaction[]>
  byRegulator: Map<string, RegulationHit[]>
  byReaction: Map<string, PathwayHit[]>
}

export interface RegulationHit {
  reaction: Reaction
  regulation: Regulation
}

export interface PathwayHit {
  pathway: Pathway
  /** 0-basert plass i pathway.steps */
  index: number
  step: Step
}

const indexCache = new WeakMap<Graph, Indexes>()

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

function indexesOf(graph: Graph): Indexes {
  const cached = indexCache.get(graph)
  if (cached) return cached
  const idx: Indexes = {
    producers: new Map(),
    consumers: new Map(),
    byEnzyme: new Map(),
    byRegulator: new Map(),
    byReaction: new Map(),
  }
  for (const reaction of graph.reactions.values()) {
    for (const p of reaction.participants) {
      const target = p.side === 'out' ? idx.producers : idx.consumers
      if (!target.get(p.m)?.includes(reaction)) push(target, p.m, reaction)
    }
    if (reaction.enzyme) push(idx.byEnzyme, reaction.enzyme, reaction)
    for (const regulation of reaction.regulation) {
      push(idx.byRegulator, regulation.by, { reaction, regulation })
    }
  }
  for (const pathway of graph.pathways.values()) {
    pathway.steps.forEach((step, index) => {
      push(idx.byReaction, step.reaction, { pathway, index, step })
    })
  }
  indexCache.set(graph, idx)
  return idx
}

/** Reaksjoner der metabolitten er produkt slik reaksjonen er skrevet (forover). */
export function producersOf(graph: Graph, metaboliteId: string): Reaction[] {
  return indexesOf(graph).producers.get(metaboliteId) ?? []
}

/** Reaksjoner der metabolitten er substrat slik reaksjonen er skrevet (forover). */
export function consumersOf(graph: Graph, metaboliteId: string): Reaction[] {
  return indexesOf(graph).consumers.get(metaboliteId) ?? []
}

/** Alle reaksjoner metabolitten deltar i, uten duplikater. */
export function reactionsOfMetabolite(graph: Graph, metaboliteId: string): Reaction[] {
  return [...new Set([...consumersOf(graph, metaboliteId), ...producersOf(graph, metaboliteId)])]
}

export function reactionsOfEnzyme(graph: Graph, enzymeId: string): Reaction[] {
  return indexesOf(graph).byEnzyme.get(enzymeId) ?? []
}

/**
 * Reaksjonen et valgt enzym vises som når det katalyserer flere: helst `preferred`
 * (trinnet enzymet ble valgt på, som står i adressefeltet), ellers en som er et trinn i en
 * aktiv vei (tegnet på kartet), ellers den første i innholdet. Er flere tegnet, går den
 * som står i samme innholdsområde som enzymet foran (samme filnavn under content/enzymes/
 * og content/reactions/): suksinatdehydrogenase står i sitronsyresyklusen og åpner på
 * trinn 6 der, selv om enzymet også er tegnet som kompleks II.
 */
export function enzymeReactionIndex(
  graph: Graph,
  reactions: readonly Reaction[],
  preferred: string | null = null,
): number {
  const chosen = preferred ? reactions.findIndex((r) => r.id === preferred) : -1
  if (chosen >= 0) return chosen
  const area = (kind: 'enzyme' | 'reaction', id: string | null) =>
    id === null ? undefined : originOf(graph, kind, id)?.file.split('/').pop()
  const home = reactions.findIndex(
    (r) =>
      reactionOnMap(graph, r.id) &&
      area('reaction', r.id) !== undefined &&
      area('reaction', r.id) === area('enzyme', r.enzyme),
  )
  if (home >= 0) return home
  const drawn = reactions.findIndex((r) => reactionOnMap(graph, r.id))
  return Math.max(drawn, 0)
}

/**
 * Trinnene som hører til et kompartment uten å ligge i en vei der. For en membran er det
 * trinnene som sitter i den. For et rom er det transporten til og fra det: reaksjoner
 * med deltakere i minst to forskjellige rom, der dette er ett av dem. En reaksjon som
 * bare fester deltakerne sine til ett rom med `at` (et membranbundet enzym som
 * suksinatdehydrogenase, med substrat og produkt i matriks), frakter ingenting.
 */
export function compartmentSteps(graph: Graph, compartment: Compartment): Reaction[] {
  const isSpace = (id: string) => graph.compartments.get(id)?.kind === 'space'
  return [...graph.reactions.values()].filter((reaction) => {
    if (compartment.kind === 'membrane') return reaction.compartment === compartment.id
    const rooms = new Set(
      reaction.participants.map((p) => p.at ?? reaction.compartment).filter(isSpace),
    )
    return rooms.size >= 2 && rooms.has(compartment.id)
  })
}

/** Alle reguleringer der `regulatorId` står i `regulation.by`. */
export function regulatedBy(graph: Graph, regulatorId: string): RegulationHit[] {
  return indexesOf(graph).byRegulator.get(regulatorId) ?? []
}

/** Veiene (og trinnene) en reaksjon brukes i. */
export function pathwaysOfReaction(graph: Graph, reactionId: string): PathwayHit[] {
  return indexesOf(graph).byReaction.get(reactionId) ?? []
}

/* ---------- veier ---------- */

export interface ResolvedStep {
  /** 0-basert plass i pathway.steps */
  index: number
  /** Trinnummeret som vises (index + 1) */
  number: number
  step: Step
  reaction: Reaction
  enzyme: Enzyme | null
  /** Hovedstoffer, i den retningen veien kjører reaksjonen. */
  substrates: Participant[]
  products: Participant[]
  /** Kofaktorer og andre sidestoffer (`role: co`), i veiens retning. */
  coSubstrates: Participant[]
  coProducts: Participant[]
}

export function activePathways(graph: Graph): Pathway[] {
  return [...graph.pathways.values()].filter((p) => p.status === 'active')
}

/**
 * Sant for veier som har innhold: `active` (tegnet på kartet) og `drafted` (innholdet
 * finnes, men veien er ikke tegnet ennå). Usant for `planned`, som bare er et navn.
 * Innholdsreglene (sammenheng, hovedstoffer, nettoregnskap) og banearket gjelder disse.
 */
export function hasContent(pathway: Pathway): boolean {
  return pathway.status === 'active' || pathway.status === 'drafted'
}

/**
 * Veiene som har et baneark: de aktive først, så de som er skrevet men ikke tegnet
 * (`drafted`), hver gruppe i den rekkefølgen de står i innholdet.
 */
export function sheetPathways(graph: Graph): Pathway[] {
  const all = [...graph.pathways.values()]
  return [...all.filter((p) => p.status === 'active'), ...all.filter((p) => p.status === 'drafted')]
}

/** Sant når reaksjonen er et trinn i minst én aktiv vei, altså kan være tegnet på kartet. */
export function reactionOnMap(graph: Graph, reactionId: string): boolean {
  return pathwaysOfReaction(graph, reactionId).some((hit) => hit.pathway.status === 'active')
}

/**
 * Trinnene i en vei i rekkefølge, med reaksjon og enzym slått opp.
 * Trinn som peker på en reaksjon som ikke finnes hoppes over (valideringen melder dem).
 */
export function pathwaySteps(graph: Graph, pathwayId: string): ResolvedStep[] {
  const pathway = graph.pathways.get(pathwayId)
  if (!pathway) return []
  const out: ResolvedStep[] = []
  pathway.steps.forEach((step, index) => {
    const reaction = graph.reactions.get(step.reaction)
    if (!reaction) return
    out.push({
      index,
      number: index + 1,
      step,
      reaction,
      enzyme: reaction.enzyme ? (graph.enzymes.get(reaction.enzyme) ?? null) : null,
      substrates: substratesOf(reaction, step.dir, 'main'),
      products: productsOf(reaction, step.dir, 'main'),
      coSubstrates: substratesOf(reaction, step.dir, 'co'),
      coProducts: productsOf(reaction, step.dir, 'co'),
    })
  })
  return out
}

/** Metabolitt-id-ene en vei bruker, i den rekkefølgen de først dukker opp. Standard: bare hovedstoffer. */
export function pathwayMetabolites(graph: Graph, pathwayId: string, role: Role = 'main'): string[] {
  const seen = new Set<string>()
  for (const { reaction, step } of pathwaySteps(graph, pathwayId)) {
    for (const p of substratesOf(reaction, step.dir, role)) seen.add(p.m)
    for (const p of productsOf(reaction, step.dir, role)) seen.add(p.m)
  }
  return [...seen]
}

/* ---------- layout ---------- */

/** `pyruvate@matrix` → { id: 'pyruvate', compartment: 'matrix' } */
export function parseNodeKey(key: string): { id: string; compartment?: string } {
  const at = key.indexOf('@')
  return at < 0 ? { id: key } : { id: key.slice(0, at), compartment: key.slice(at + 1) }
}

/** Nodene en layout selv plasserer: kjeden pluss alle nøkler i `nodes`, uten duplikater. */
export function placedNodeKeys(layout: PathwayLayout): string[] {
  return [...new Set([...layout.chain, ...Object.keys(layout.nodes)])]
}

/* ---------- mikroskopi ---------- */

/** Innføringene i «I mikroskopet» som hører til et kompartment eller et stoff. */
export function histologyOf(
  graph: Graph,
  group: 'compartments' | 'metabolites',
  id: string,
): Histology[] {
  return [...graph.histology.values()].filter((h) => h[group].includes(id))
}

/* ---------- kontrollstatus ---------- */

export const REVIEWED_KINDS = [
  'compartment',
  'metabolite',
  'enzyme',
  'reaction',
  'pathway',
  'histology',
] as const
export type ReviewedKind = (typeof REVIEWED_KINDS)[number]

export interface ReviewCounts {
  draft: number
  checked: number
  total: number
  byKind: Record<ReviewedKind, { draft: number; checked: number }>
}

/**
 * Teller utkast og sjekket over alt innhold som har `review`. Planlagte veier telles ikke.
 * Veier som er skrevet men ikke tegnet (`drafted`) telles, fordi de har innhold å kontrollere.
 */
export function reviewCounts(graph: Graph): ReviewCounts {
  const counts: ReviewCounts = {
    draft: 0,
    checked: 0,
    total: 0,
    byKind: {
      compartment: { draft: 0, checked: 0 },
      metabolite: { draft: 0, checked: 0 },
      enzyme: { draft: 0, checked: 0 },
      reaction: { draft: 0, checked: 0 },
      pathway: { draft: 0, checked: 0 },
      histology: { draft: 0, checked: 0 },
    },
  }
  const add = (kind: ReviewedKind, review: Review) => {
    counts[review.status] += 1
    counts.byKind[kind][review.status] += 1
    counts.total += 1
  }
  for (const c of graph.compartments.values()) add('compartment', c.review)
  for (const m of graph.metabolites.values()) add('metabolite', m.review)
  for (const e of graph.enzymes.values()) add('enzyme', e.review)
  for (const r of graph.reactions.values()) add('reaction', r.review)
  for (const p of graph.pathways.values()) if (hasContent(p)) add('pathway', p.review)
  for (const h of graph.histology.values()) add('histology', h.review)
  return counts
}
