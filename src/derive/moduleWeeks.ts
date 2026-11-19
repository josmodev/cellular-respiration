// Modulukene innholdet hører til, regnet ut fra kildene. Rene funksjoner uten
// avhengighet til nettleser eller visning.
//
// Moduluke er ukenummeret i blokken (10–30). Ingenting her kjenner kalenderuker, og
// ingenting regnes om til eller fra dem.
//
// Reglene:
//
//   kilde        `moduleWeek` på kilden (content/sources*.yaml). Teksten i `citation`
//                leses aldri for å finne uken. Den brukes bare av valideringen, som
//                krever at feltet og teksten sier det samme.
//
//   reaksjon     Hoveduken er uken til den første forelesningen i `review.sources`.
//                Hovedkilden står først. Senere forelesninger tar gjerne opp igjen et
//                trinn (glukoneogenesen viser til heksokinase), og de ukene er
//                kryssreferanser (`cited`), ikke uker trinnet hører til. Viser reaksjonen
//                ikke til noen forelesning med moduluke, brukes kildene til enzymet.
//                Reaksjonen arver dessuten ukene fra veier med en uttrykkelig overstyring
//                (`moduleWeeks`) som bruker den som trinn (`also`).
//
//   vei          Hoveduken er uken til den første forelesningen i veiens egne
//                `review.sources`. Har veien ingen slik kilde, er det uken flest trinn
//                har som hoveduke (står to likt, den tidligste). Unionen av trinnenes
//                uker er med som kryssreferanser (`cited`). `moduleWeeks` på veien
//                overstyrer hoveduken og legger til uker (`also`).
//
//   enzym        egne kilder, ellers reaksjonene enzymet katalyserer.
//   metabolitt   egne kilder, ellers reaksjonene den er hovedstoff i.
//
//   støtteuke    En uke uten egne veier (`role: support` i content/module-weeks.yaml).
//                Et trinn markeres i en støtteuke når kildene til trinnet eller enzymet
//                viser til en forelesning fra uken, eller når ukens `marks` treffer det
//                (trinn som frakter noe over en membran, i moduluke 11). Det betyr ikke
//                at trinnet er forelest i den uken.
//
// Markeringen på kartet bruker `primary` og `also` (weeksOf) pluss støtteukene.
// Kryssreferansene (`cited`) er bare opplysning i detaljpanelet.
import { type Graph, pathwaysOfReaction, reactionsOfEnzyme } from '../model/graph'
import type {
  Enzyme,
  Metabolite,
  ModuleWeek,
  Pathway,
  Reaction,
  Review,
  Source,
} from '../model/schema'

/* ---------- tekst ---------- */

/**
 * Modulukene en tekst nevner («moduluke 13», også over et linjeskift), i den rekkefølgen
 * de står, uten duplikater. Brukes bare av valideringen.
 */
export function citedModuleWeeks(text: string): number[] {
  const weeks: number[] = []
  for (const match of text.matchAll(/moduluke\s+(\d{1,3})(?!\d)/giu)) {
    const week = Number(match[1])
    if (!weeks.includes(week)) weeks.push(week)
  }
  return weeks
}

/* ---------- ukene til én innføring ---------- */

/** Hva hoveduken er regnet ut fra. */
export type WeekBasis =
  /** innføringens egne kilder */
  | 'sources'
  /** kildene til enzymet (reaksjonen har ingen egne med moduluke) */
  | 'enzyme'
  /** hovedukene til trinnene i veien (veien har ingen egne kilder med moduluke) */
  | 'steps'
  /** reaksjonene et enzym katalyserer eller en metabolitt er hovedstoff i */
  | 'reactions'
  /** `moduleWeeks` på veien, eller på en vei reaksjonen er trinn i */
  | 'override'
  /** ingen kilde sier noe om uken */
  | 'none'

export interface Weeks {
  /** Uken innføringen først og fremst hører til, eller null når ingen kilde sier det. */
  primary: number | null
  /** Andre uker innføringen uttrykkelig er satt opp i (overstyring). Stigende, uten `primary`. */
  also: readonly number[]
  /**
   * Andre uker kildene viser til: kryssreferanser fra senere eller tidligere
   * forelesninger. Stigende, uten `primary` og `also`. Brukes ikke til markering.
   */
  cited: readonly number[]
  basis: WeekBasis
  /**
   * Forelesningene med moduluke som innføringen viser til, i den rekkefølgen de står. For
   * en vei uten egne forelesninger: dem trinnene viser til.
   */
  sources: readonly Source[]
  /** Notatet fra en overstyring: hva ukene bygger på og hva som må bekreftes. */
  note?: string
}

const NO_WEEKS: Weeks = { primary: null, also: [], cited: [], basis: 'none', sources: [] }

/** Ukene innføringen hører til: hoveduken og dem den uttrykkelig er satt opp i. Stigende. */
export function weeksOf(weeks: Weeks): number[] {
  return sorted(weeks.primary === null ? weeks.also : [weeks.primary, ...weeks.also])
}

function sorted(weeks: Iterable<number>): number[] {
  return [...new Set(weeks)].sort((a, b) => a - b)
}

/** Uken flest stemmer peker på. Står to likt, vinner den tidligste. Null uten stemmer. */
export function mostCited(votes: readonly number[]): number | null {
  const counts = new Map<number, number>()
  for (const week of votes) counts.set(week, (counts.get(week) ?? 0) + 1)
  let best: number | null = null
  let bestCount = 0
  for (const [week, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && week < best)) {
      best = week
      bestCount = count
    }
  }
  return best
}

/** Forelesningene med moduluke som en `review` viser til, i rekkefølge og uten duplikater. */
function lectures(graph: Graph, review: Review): Source[] {
  const found: Source[] = []
  for (const ref of review.sources) {
    const source = graph.sources.get(ref.source)
    if (source?.moduleWeek !== undefined && !found.includes(source)) found.push(source)
  }
  return found
}

function weekOf(source: Source): number {
  // Bare kilder med moduluke kommer hit (se lectures).
  return source.moduleWeek ?? Number.NaN
}

/** Ukene rett fra en liste forelesninger: den første er hoveduken, resten kryssreferanser. */
function fromLectures(found: readonly Source[], basis: WeekBasis): Weeks {
  if (found.length === 0) return NO_WEEKS
  const primary = weekOf(found[0])
  return {
    primary,
    also: [],
    cited: sorted(found.map(weekOf)).filter((week) => week !== primary),
    basis,
    sources: found,
  }
}

function unique(sources: readonly Source[]): Source[] {
  return sources.filter((source, index) => sources.indexOf(source) === index)
}

/**
 * Ukene en reaksjon er forelest i, etter kildene alene: reaksjonens egne, eller
 * enzymets når reaksjonen ikke viser til noen forelesning med moduluke.
 */
export function reactionSourceWeeks(graph: Graph, reaction: Reaction): Weeks {
  const own = lectures(graph, reaction.review)
  if (own.length > 0) return fromLectures(own, 'sources')
  const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  return enzyme ? fromLectures(lectures(graph, enzyme.review), 'enzyme') : NO_WEEKS
}

/**
 * Ukene en reaksjon hører til: kildene (reactionSourceWeeks), pluss ukene fra veier som
 * har en uttrykkelig overstyring og bruker reaksjonen som trinn. Slik følger trinnene i
 * β-oksidasjonen med når veien også er satt opp i en senere uke. Uker en vei bare har
 * regnet seg frem til, arves ikke: glykolysens trinn hører ikke til uken glukoneogenesen
 * foreleses i, selv om glukoneogenesen bruker dem baklengs.
 */
export function reactionWeeks(graph: Graph, reaction: Reaction): Weeks {
  const own = reactionSourceWeeks(graph, reaction)
  const inherited: number[] = []
  for (const hit of pathwaysOfReaction(graph, reaction.id)) {
    const override = hit.pathway.moduleWeeks
    if (override) inherited.push(override.primary, ...override.also)
  }
  if (inherited.length === 0) return own
  const primary = own.primary ?? Math.min(...inherited)
  const also = sorted(inherited).filter((week) => week !== primary)
  return {
    primary,
    also,
    cited: own.cited.filter((week) => !also.includes(week)),
    basis: own.basis === 'none' ? 'override' : own.basis,
    sources: own.sources,
  }
}

/**
 * Ukene en vei hører til. Hoveduken er, i denne rekkefølgen: `moduleWeeks.primary` på
 * veien, uken til den første forelesningen i veiens egne kilder, eller uken flest trinn
 * har som hoveduke (står to likt, den tidligste). `also` kommer bare fra overstyringen.
 * Unionen av ukene til trinnene og veiens øvrige kilder står i `cited`.
 */
export function pathwayWeeks(graph: Graph, pathway: Pathway): Weeks {
  const own = lectures(graph, pathway.review)
  const stepPrimaries: number[] = []
  const stepSources: Source[] = []
  const mentioned: number[] = own.map(weekOf)
  for (const step of pathway.steps) {
    const reaction = graph.reactions.get(step.reaction)
    if (!reaction) continue
    const weeks = reactionSourceWeeks(graph, reaction)
    if (weeks.primary === null) continue
    stepPrimaries.push(weeks.primary)
    mentioned.push(weeks.primary, ...weeks.cited)
    stepSources.push(...weeks.sources)
  }
  const override = pathway.moduleWeeks
  const derived = own.length > 0 ? weekOf(own[0]) : mostCited(stepPrimaries)
  const primary = override?.primary ?? derived
  if (primary === null) return NO_WEEKS
  const also = sorted(override?.also ?? []).filter((week) => week !== primary)
  const weeks: Weeks = {
    primary,
    also,
    cited: sorted(mentioned).filter((week) => week !== primary && !also.includes(week)),
    basis: override ? 'override' : own.length > 0 ? 'sources' : 'steps',
    // Veiens egne forelesninger når den har noen. Ellers dem trinnene viser til.
    sources: own.length > 0 ? own : unique(stepSources),
  }
  if (override) weeks.note = override.note
  return weeks
}

/** Ukene et enzym hører til: egne kilder, ellers reaksjonene det katalyserer. */
export function enzymeWeeks(graph: Graph, enzyme: Enzyme): Weeks {
  const own = lectures(graph, enzyme.review)
  if (own.length > 0) return fromLectures(own, 'sources')
  const reactions = reactionsOfEnzyme(graph, enzyme.id).flatMap((reaction) =>
    lectures(graph, reaction.review),
  )
  return fromLectures(unique(reactions), 'reactions')
}

/**
 * Ukene en metabolitt hører til: egne kilder, ellers reaksjonene den er hovedstoff i (i
 * den rekkefølgen reaksjonene står i innholdet). Kofaktorer (ATP, NADH) er med nesten
 * overalt, og får derfor ingen uke fra reaksjonene.
 */
export function metaboliteWeeks(graph: Graph, metabolite: Metabolite): Weeks {
  const own = lectures(graph, metabolite.review)
  if (own.length > 0) return fromLectures(own, 'sources')
  const found: Source[] = []
  for (const reaction of graph.reactions.values()) {
    if (!reaction.participants.some((p) => p.m === metabolite.id && p.role === 'main')) continue
    found.push(...reactionSourceWeeks(graph, reaction).sources)
  }
  return fromLectures(unique(found), 'reactions')
}

/* ---------- støtteuker ---------- */

/** Sant når ukens `marks` (content/module-weeks.yaml) treffer reaksjonen. */
export function weekMarksReaction(graph: Graph, entry: ModuleWeek, reaction: Reaction): boolean {
  const marks = entry.marks
  if (!marks) return false
  if (reaction.flags.some((flag) => marks.reactionFlags.includes(flag))) return true
  const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  return enzyme !== undefined && marks.enzymeKinds.includes(enzyme.kind)
}

/**
 * Støtteukene som angår en reaksjon uten at den er forelest der: ukens `marks` treffer
 * den (membrantransporten i moduluke 11 for et trinn som frakter noe over en membran),
 * eller kildene til reaksjonen eller enzymet viser til en forelesning fra en uke med
 * `role: support` (PFK-1 som eksempel på allosterisk regulering i moduluke 12). Uker
 * reaksjonen allerede hører til, er ikke med. Stigende.
 */
export function supportWeeks(graph: Graph, reaction: Reaction): number[] {
  const own = weeksOf(reactionWeeks(graph, reaction))
  const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  const cited = new Set(
    [...lectures(graph, reaction.review), ...(enzyme ? lectures(graph, enzyme.review) : [])].map(
      weekOf,
    ),
  )
  return sorted(
    [...graph.moduleWeeks.values()]
      .filter(
        (entry) =>
          !own.includes(entry.week) &&
          (weekMarksReaction(graph, entry, reaction) ||
            (entry.role === 'support' && cited.has(entry.week))),
      )
      .map((entry) => entry.week),
  )
}

/** Støtteukene som markerer et kompartment (plasmamembranen i moduluke 11). Stigende. */
export function compartmentSupportWeeks(graph: Graph, compartmentId: string): number[] {
  return sorted(
    [...graph.moduleWeeks.values()]
      .filter((entry) => entry.marks?.compartments.includes(compartmentId))
      .map((entry) => entry.week),
  )
}

/* ---------- filteret ---------- */

/** `only` = bare denne uken. `upto` = alt til og med uken. */
export const WEEK_MODES = ['only', 'upto'] as const
export type WeekMode = (typeof WEEK_MODES)[number]

/** Valget i ukevisningen. Null = alle uker, ingenting er tonet ned. */
export interface WeekFilter {
  week: number
  mode: WeekMode
}

/** Sant når en av ukene treffer filteret. Uten filter treffer alt, også det som ikke har noen uke. */
export function weekMatches(weeks: readonly number[], filter: WeekFilter | null): boolean {
  if (!filter) return true
  return filter.mode === 'only'
    ? weeks.includes(filter.week)
    : weeks.some((week) => week <= filter.week)
}

/** Den av `weeks` som treffer filteret og skal stå på merket: den seneste. Null uten treff. */
export function matchedWeek(weeks: readonly number[], filter: WeekFilter): number | null {
  const hits = weeks.filter((week) => weekMatches([week], filter))
  return hits.length > 0 ? Math.max(...hits) : null
}

/* ---------- hele innholdet ---------- */

/**
 * Alt ukevisningen trenger om innholdet, regnet ut én gang per graf: ukene til hver vei
 * og hver reaksjon, støtteukene, og hvilke uker som kan velges.
 */
export interface WeekIndex {
  /** Ukene som kan velges: de som har innhold, og de som står i content/module-weeks.yaml. */
  weeks: readonly number[]
  pathways: ReadonlyMap<string, Weeks>
  reactions: ReadonlyMap<string, Weeks>
  /** Reaksjons-id → støtteukene som markerer den. Bare reaksjoner som har minst én. */
  support: ReadonlyMap<string, readonly number[]>
  /** Kompartment-id → støtteukene som markerer det. Bare kompartmenter som har minst én. */
  compartments: ReadonlyMap<string, readonly number[]>
}

const indexCache = new WeakMap<Graph, WeekIndex>()

export function weekIndex(graph: Graph): WeekIndex {
  const cached = indexCache.get(graph)
  if (cached) return cached
  const pathways = new Map<string, Weeks>()
  const reactions = new Map<string, Weeks>()
  const support = new Map<string, readonly number[]>()
  const compartments = new Map<string, readonly number[]>()
  const seen = new Set<number>(graph.moduleWeeks.keys())
  for (const pathway of graph.pathways.values()) {
    const weeks = pathwayWeeks(graph, pathway)
    pathways.set(pathway.id, weeks)
    for (const week of weeksOf(weeks)) seen.add(week)
  }
  for (const reaction of graph.reactions.values()) {
    const weeks = reactionWeeks(graph, reaction)
    reactions.set(reaction.id, weeks)
    for (const week of weeksOf(weeks)) seen.add(week)
    const marked = supportWeeks(graph, reaction)
    if (marked.length > 0) support.set(reaction.id, marked)
  }
  for (const id of graph.compartments.keys()) {
    const marked = compartmentSupportWeeks(graph, id)
    if (marked.length > 0) compartments.set(id, marked)
  }
  const index: WeekIndex = { weeks: sorted(seen), pathways, reactions, support, compartments }
  indexCache.set(graph, index)
  return index
}

/** Ukene en vei markeres i: hoveduken og dem den uttrykkelig er satt opp i. */
export function pathwayLitWeeks(index: WeekIndex, pathwayId: string): number[] {
  const weeks = index.pathways.get(pathwayId)
  return weeks ? weeksOf(weeks) : []
}

/** Ukene en reaksjon markeres i: de den hører til, og støtteukene som angår den. */
export function reactionLitWeeks(index: WeekIndex, reactionId: string): number[] {
  const weeks = index.reactions.get(reactionId)
  return sorted([...(weeks ? weeksOf(weeks) : []), ...(index.support.get(reactionId) ?? [])])
}

/** Sant når veien hører til en uke filteret dekker. Uten filter: alltid. */
export function pathwayInFilter(
  index: WeekIndex,
  pathwayId: string,
  filter: WeekFilter | null,
): boolean {
  return weekMatches(pathwayLitWeeks(index, pathwayId), filter)
}

/** Sant når reaksjonen hører til, eller markeres av, en uke filteret dekker. Uten filter: alltid. */
export function reactionInFilter(
  index: WeekIndex,
  reactionId: string,
  filter: WeekFilter | null,
): boolean {
  return weekMatches(reactionLitWeeks(index, reactionId), filter)
}

/** Én vei i oppsummeringen for en uke. */
export interface WeekPathway {
  pathway: Pathway
  weeks: Weeks
  /** Uken som traff filteret er ikke veiens hoveduke: veien er «også» med her. */
  secondary: boolean
}

/**
 * Veiene filteret dekker, i den rekkefølgen de står i innholdet: de som har en hoveduke
 * filteret dekker først, så de som bare er «også» med.
 */
export function pathwaysInFilter(graph: Graph, filter: WeekFilter): WeekPathway[] {
  const index = weekIndex(graph)
  const hits: WeekPathway[] = []
  for (const pathway of graph.pathways.values()) {
    const weeks = index.pathways.get(pathway.id)
    if (!weeks || !weekMatches(weeksOf(weeks), filter)) continue
    const secondary = weeks.primary === null || !weekMatches([weeks.primary], filter)
    hits.push({ pathway, weeks, secondary })
  }
  return [...hits.filter((hit) => !hit.secondary), ...hits.filter((hit) => hit.secondary)]
}

/**
 * Trinnene en støtteuke markerer uten at de hører til uken: reaksjons-id-er i den
 * rekkefølgen de står i innholdet. Tom for en uke uten `marks` og uten kryssreferanser.
 */
export function supportReactions(graph: Graph, week: number): string[] {
  const index = weekIndex(graph)
  return [...graph.reactions.keys()].filter((id) => index.support.get(id)?.includes(week))
}
