// Banearket som rene data: én rad per trinn, bygget fra innholdsgrafen.
// Ingenting biokjemisk står her. Alt hentes fra content/ gjennom grafen, og
// nettoligningen regnes ut fra støkiometrien (src/derive/energy.ts).
import { ledgerEntries, pathwayCrossings, pathwayLedger } from '../derive/energy'
import { type Graph, pathwaySteps, reactionOnMap } from '../model/graph'
import { fullName, shortName } from '../model/names'
import type {
  Metabolite,
  Participant,
  Pathway,
  PathwayStatus,
  PathwayTopology,
  ReactionFlag,
  Regulation,
  Review,
} from '../model/schema'
import { formatRoute } from '../store/route'

/** Ett stoff i en ligning: «2 pyruvat». */
export interface Term {
  /** Metabolitt-id. Brukes også som nøkkel når navnet er skjult. */
  id: string
  /** Antall (alltid positivt). */
  n: number
  /** Norsk navn. */
  label: string
  /** Forkortelse hvis den finnes og er ulik navnet. */
  abbr?: string
  /** Kortest mulige etikett (forkortelse eller norsk navn). */
  short: string
  /** «norsk (english, FORK)». */
  full: string
  kind: Metabolite['kind'] | 'unknown'
  /**
   * Kompartmentet stoffet står i, når deltakeren oppgir det (`at`). Brukes av transport
   * og protonpumping, der samme stoff står på begge sider: «pyruvat (cytosol) → pyruvat (matriks)».
   */
  at?: { id: string; label: string }
}

export interface Equation {
  left: Term[]
  right: Term[]
}

export interface RegulationItem {
  /** Id-en til regulatoren (en metabolitt eller et signal). */
  by: string
  label: string
  full: string
  effect: Regulation['effect']
  mechanism: Regulation['mechanism']
  /** Navnet på isoenzymet reguleringen gjelder, hvis den bare gjelder ett. */
  isozyme?: string
  /** Vevs-id-er (frie strenger i v1). */
  tissues: string[]
  via?: string
  note: string
}

export interface SourceItem {
  /** Kilde-id, slik den står i content/sources.yaml. */
  source: string
  /** Det som vises: kildens korte navn, ellers hele referansen, ellers id-en. */
  label: string
  loc?: string
  /** Full referanse, hvis kilden finnes. */
  citation?: string
}

export interface SheetRow {
  /** Trinnets nummer i veien (1, 2, 3 …). */
  number: number
  reactionId: string
  /** Navnet på reaksjonen, «norsk (english)». */
  reactionName: string
  /** Hvor mange ganger trinnet går per enhet av veien (2 for trinn 6–10 i glykolysen). */
  times: number
  phase?: string
  /** Veien kjører reaksjonen baklengs (`dir: reverse`). Ligningen i raden er alt snudd. */
  reversed: boolean
  /** Merknad som bare gjelder dette trinnet i denne veien (`steps[].note`). */
  note?: string
  substrates: Term[]
  products: Term[]
  cofactorsIn: Term[]
  cofactorsOut: Term[]
  enzyme: { id: string; label: string } | null
  reversible: boolean
  /**
   * `false`: innholdet sier at forelesningen ikke oppgir reversibiliteten
   * (`reversibleInLecture: false`). Merket får da «Ikke fra forelesning», som på kartet.
   */
  reversibleInLecture: boolean
  rateLimiting: boolean
  flags: ReactionFlag[]
  /** ΔG°′ i kJ/mol, bare der innholdet oppgir det. */
  deltaG0?: number
  activators: RegulationItem[]
  inhibitors: RegulationItem[]
  oneLiner: string
  mustKnow: string[]
  sources: SourceItem[]
  status: Review['status']
  /** Lenken «vis på kart». */
  mapHref: string
  /**
   * Sant når reaksjonen er et trinn i en aktiv vei og dermed kan stå på kartet. Usant for
   * trinn som bare finnes i veier som ikke er tegnet ennå; da vises ingen kartlenke.
   */
  onMap: boolean
}

export interface ReviewTally {
  draft: number
  checked: number
  total: number
}

export interface Sheet {
  pathwayId: string
  /** «glykolyse (glycolysis)». */
  title: string
  /** active = tegnet på kartet. drafted = innholdet finnes, men veien er ikke tegnet ennå. */
  pathwayStatus: PathwayStatus
  /** Formen på veien (utelatt i innholdet = linear). */
  topology: PathwayTopology
  /** Navn på kompartmentene veien går i. */
  compartments: string[]
  /** Stoffet regnskapet er regnet per, hvis veien oppgir det. */
  per?: string
  /** Metabolitt-id-en til `per`, så navnet kan holdes tilbake mens det er skjult. */
  perId?: string
  /** Nettoligningen, utledet fra trinnene. */
  net: Equation
  /** Nettoregnskapet for alt som ikke er hovedstoffer (ATP, NADH …), utledet. */
  ledger: { id: string; label: string; full: string; amount: number }[]
  /**
   * Det som netto er flyttet mellom kompartmenter (transport, skytler, protonpumping),
   * utledet. Nettoligningen ser ikke dette, fordi stoffet går i null når kompartmentene
   * slås sammen. Tom for veier som holder seg i ett kompartment.
   */
  crossings: {
    id: string
    label: string
    full: string
    amount: number
    kind: Term['kind']
    at: { id: string; label: string }
  }[]
  summary?: string
  regulationSummary?: string
  status: Review['status']
  /** Kontrollstatus for veien, reaksjonene, enzymene og metabolittene den bruker. */
  review: ReviewTally
  rows: SheetRow[]
}

function term(graph: Graph, id: string, n: number): Term {
  const m = graph.metabolites.get(id)
  if (!m) return { id, n, label: id, short: id, full: id, kind: 'unknown' }
  const abbr = m.name.abbr && m.name.abbr !== m.name.nb ? m.name.abbr : undefined
  return {
    id,
    n,
    label: m.name.nb,
    abbr,
    short: shortName(m.name),
    full: fullName(m.name),
    kind: m.kind,
  }
}

function terms(graph: Graph, participants: readonly Participant[], times = 1): Term[] {
  return participants.map((p) => {
    const t = term(graph, p.m, p.n * times)
    if (p.at) {
      const compartment = graph.compartments.get(p.at)
      t.at = { id: p.at, label: compartment ? shortName(compartment.name) : p.at }
    }
    return t
  })
}

function regulationItem(graph: Graph, r: Regulation, isozymeNames: Map<string, string>) {
  const m = graph.metabolites.get(r.by)
  const item: RegulationItem = {
    by: r.by,
    label: m ? shortName(m.name) : r.by,
    full: m ? fullName(m.name) : r.by,
    effect: r.effect,
    mechanism: r.mechanism,
    tissues: r.tissues ?? [],
    note: r.note,
  }
  if (r.isozyme) item.isozyme = isozymeNames.get(r.isozyme) ?? r.isozyme
  if (r.via) item.via = r.via
  return item
}

/** Kildenavn uten punktum til slutt, slik at «, s. 8» kan henges på. */
export function sourceLabel(text: string): string {
  return text.trim().replace(/[.\s]+$/, '')
}

function tally(statuses: Iterable<Review['status']>): ReviewTally {
  const out: ReviewTally = { draft: 0, checked: 0, total: 0 }
  for (const status of statuses) {
    out[status] += 1
    out.total += 1
  }
  return out
}

/** Radene i banearket for én vei, i veiens rekkefølge og retning. */
export function buildRows(graph: Graph, pathwayId: string): SheetRow[] {
  return pathwaySteps(graph, pathwayId).map((s) => {
    const { reaction, enzyme, step } = s
    const isozymeNames = new Map(
      (enzyme?.isozymes ?? []).map((i) => [i.id, shortName(i.name)] as const),
    )
    const regulation = reaction.regulation.map((r) => regulationItem(graph, r, isozymeNames))
    const row: SheetRow = {
      number: s.number,
      reactionId: reaction.id,
      reactionName: fullName(reaction.name),
      times: step.times,
      reversed: step.dir === 'reverse',
      substrates: terms(graph, s.substrates),
      products: terms(graph, s.products),
      cofactorsIn: terms(graph, s.coSubstrates),
      cofactorsOut: terms(graph, s.coProducts),
      enzyme: enzyme ? { id: enzyme.id, label: fullName(enzyme.name) } : null,
      reversible: reaction.reversible,
      reversibleInLecture: reaction.reversibleInLecture !== false,
      rateLimiting: reaction.flags.includes('rate-limiting'),
      flags: [...reaction.flags],
      activators: regulation.filter((r) => r.effect === 'activates'),
      inhibitors: regulation.filter((r) => r.effect === 'inhibits'),
      oneLiner: reaction.core.oneLiner,
      mustKnow: [...reaction.core.mustKnow],
      sources: reaction.review.sources.map((ref) => {
        const source = graph.sources.get(ref.source)
        const item: SourceItem = {
          source: ref.source,
          label: sourceLabel(source?.short ?? source?.citation ?? ref.source),
        }
        if (ref.loc) item.loc = ref.loc
        if (source) item.citation = source.citation
        return item
      }),
      status: reaction.review.status,
      mapHref: formatRoute({ view: 'map', reaction: reaction.id }),
      onMap: reactionOnMap(graph, reaction.id),
    }
    if (step.phase) row.phase = step.phase
    if (step.note) row.note = step.note
    // ΔG°′ gjelder reaksjonen slik den er skrevet. Går trinnet baklengs her, snus fortegnet
    // sammen med ligningen.
    if (reaction.deltaG0 !== undefined) {
      row.deltaG0 = step.dir === 'reverse' ? -reaction.deltaG0 : reaction.deltaG0
    }
    return row
  })
}

function reviewTally(graph: Graph, pathway: Pathway): ReviewTally {
  // Én stemme per innføring, også når samme metabolitt er med i flere trinn.
  const statuses = new Map<string, Review['status']>()
  statuses.set(pathway.id, pathway.review.status)
  for (const s of pathwaySteps(graph, pathway.id)) {
    statuses.set(s.reaction.id, s.reaction.review.status)
    if (s.enzyme) statuses.set(s.enzyme.id, s.enzyme.review.status)
    for (const p of s.reaction.participants) {
      const m = graph.metabolites.get(p.m)
      if (m) statuses.set(m.id, m.review.status)
    }
  }
  return tally(statuses.values())
}

/** Hele banearket for én vei, eller null hvis veien ikke finnes. */
export function buildSheet(graph: Graph, pathwayId: string): Sheet | null {
  const pathway = graph.pathways.get(pathwayId)
  if (!pathway) return null

  const entries = ledgerEntries(graph, pathwayLedger(graph, pathwayId))
  const net: Equation = {
    left: entries.filter((e) => e.amount < 0).map((e) => term(graph, e.id, -e.amount)),
    right: entries.filter((e) => e.amount > 0).map((e) => term(graph, e.id, e.amount)),
  }
  const ledger = entries
    .filter((e) => e.metabolite?.kind !== 'main')
    .map((e) => {
      const t = term(graph, e.id, Math.abs(e.amount))
      return { id: e.id, label: t.short, full: t.full, amount: e.amount }
    })

  const sheet: Sheet = {
    pathwayId,
    title: fullName(pathway.name),
    pathwayStatus: pathway.status,
    topology: pathway.topology ?? 'linear',
    compartments: pathway.compartments.map((id) => {
      const c = graph.compartments.get(id)
      return c ? fullName(c.name) : id
    }),
    net,
    ledger,
    crossings: pathwayCrossings(graph, pathwayId).map((c) => {
      const t = term(graph, c.id, Math.abs(c.amount))
      const compartment = graph.compartments.get(c.compartment)
      return {
        id: c.id,
        label: t.short,
        full: t.full,
        amount: c.amount,
        kind: t.kind,
        at: {
          id: c.compartment,
          label: compartment ? shortName(compartment.name) : c.compartment,
        },
      }
    }),
    status: pathway.review.status,
    review: reviewTally(graph, pathway),
    rows: buildRows(graph, pathwayId),
  }
  const per = pathway.per ? graph.metabolites.get(pathway.per) : undefined
  if (per) {
    sheet.per = per.name.nb
    sheet.perId = per.id
  }
  if (pathway.summary) sheet.summary = pathway.summary
  if (pathway.regulationSummary) sheet.regulationSummary = pathway.regulationSummary
  return sheet
}

/** Radene delt i faser, i rekkefølge. Rader uten fase havner i en gruppe uten navn. */
export function groupByPhase(rows: readonly SheetRow[]): { phase?: string; rows: SheetRow[] }[] {
  const groups: { phase?: string; rows: SheetRow[] }[] = []
  for (const row of rows) {
    const last = groups.at(-1)
    if (last && last.phase === row.phase) last.rows.push(row)
    else groups.push(row.phase ? { phase: row.phase, rows: [row] } : { rows: [row] })
  }
  return groups
}

/* ---------- skjulte kolonner (selvtest) ---------- */

/** Kolonnene som kan skjules for selvtesting. */
export const HIDEABLE_COLUMNS = ['equation', 'cofactors', 'enzyme', 'regulation'] as const
export type HideableColumn = (typeof HIDEABLE_COLUMNS)[number]
export type HiddenColumns = Record<HideableColumn, boolean>

/** Sant når nøkkelen i denne kolonnen er avslørt. */
export type Revealed = (column: HideableColumn, key: string) => boolean

/** En blank rute: kolonnen den hører til og nøkkelen som avslører den. */
export interface BlankKey {
  column: HideableColumn
  key: string
}

export function noHiddenColumns(): HiddenColumns {
  return { equation: false, cofactors: false, enzyme: false, regulation: false }
}

/** Nøkkelen for kofaktorene i nettoligningen (de avsløres samlet). */
export const NET_COFACTORS_KEY = 'net:cofactors'

/**
 * Nøklene til det som blir blankt i én celle når kolonnen er skjult.
 *
 * Enzymer og metabolitter bruker sin egen id, den samme nøkkelen som «Skjul navn» på
 * kartet. Et navn som er avslørt ett sted er dermed avslørt overalt, også i neste trinn
 * der produktet er substrat. Kofaktorer og regulering avsløres per rad.
 */
export function cellKeys(row: SheetRow, column: HideableColumn): string[] {
  switch (column) {
    case 'equation':
      return [...new Set([...row.substrates, ...row.products].map((t) => t.id))]
    case 'enzyme':
      return [row.enzyme?.id ?? `${row.reactionId}:enzyme`]
    case 'cofactors':
      return [`${row.reactionId}:cofactors`]
    case 'regulation':
      return [`${row.reactionId}:regulation`]
  }
}

/**
 * Nøklene til det som blir blankt i nettoligningen. Hovedstoffene deler nøkkel med
 * tabellen (metabolitt-id). Kofaktorene (ATP, NADH …) har én felles nøkkel, og regnskapet
 * under ligningen følger den.
 */
export function netKeys(net: Equation, column: HideableColumn): string[] {
  const terms = [...net.left, ...net.right]
  if (column === 'equation') {
    return [...new Set(terms.filter((t) => t.kind === 'main').map((t) => t.id))]
  }
  if (column === 'cofactors') {
    return terms.some((t) => t.kind !== 'main') ? [NET_COFACTORS_KEY] : []
  }
  return []
}

/** Kolonnen og nøkkelen som skjuler ett ledd i nettoligningen. */
export function netTermKey(term: Term): BlankKey {
  return term.kind === 'main'
    ? { column: 'equation', key: term.id }
    : { column: 'cofactors', key: NET_COFACTORS_KEY }
}

/**
 * Alt som hører til kolonnene som er skjult akkurat nå, uten duplikater. Med `net`
 * telles også leddene i nettoligningen, slik at «Vis alle» og telleren får med dem.
 */
export function hiddenKeys(
  rows: readonly SheetRow[],
  hidden: HiddenColumns,
  net?: Equation,
): BlankKey[] {
  const seen = new Set<string>()
  const keys: BlankKey[] = []
  const add = (column: HideableColumn, key: string) => {
    const id = `${column}\u0000${key}`
    if (seen.has(id)) return
    seen.add(id)
    keys.push({ column, key })
  }
  for (const column of HIDEABLE_COLUMNS) {
    if (!hidden[column]) continue
    for (const row of rows) for (const key of cellKeys(row, column)) add(column, key)
    if (net) for (const key of netKeys(net, column)) add(column, key)
  }
  return keys
}

/** Skal dette vises som en blank rute? */
export function isBlank(
  hidden: HiddenColumns,
  revealed: Revealed,
  column: HideableColumn,
  key: string,
): boolean {
  return hidden[column] && !revealed(column, key)
}

/**
 * Sant så lenge raden har minst én blank rute. Da holdes også reaksjonsnavnet og
 * «Må kunnes» tilbake, fordi de nevner det som er skjult.
 */
export function rowHasBlank(row: SheetRow, hidden: HiddenColumns, revealed: Revealed): boolean {
  return HIDEABLE_COLUMNS.some((column) =>
    cellKeys(row, column).some((key) => isBlank(hidden, revealed, column, key)),
  )
}

/** Hvor mange blanke ruter som gjenstår, og hvor mange det er i alt. */
export function blankProgress(
  rows: readonly SheetRow[],
  hidden: HiddenColumns,
  revealed: Revealed,
  net?: Equation,
): { remaining: number; total: number } {
  const keys = hiddenKeys(rows, hidden, net)
  return {
    remaining: keys.filter((k) => !revealed(k.column, k.key)).length,
    total: keys.length,
  }
}
