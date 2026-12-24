// Søket i kartet: en indeks over det som er tegnet (veier, trinn, enzymer og stoffer) og
// rangeringen av treffene. Rene funksjoner uten nettleseravhengighet. Panelet «Søk» i
// skinnen (src/map/rail/SearchPanel.svelte) viser treffene, og et valg går gjennom
// app.flyTo, som en dyplenke.
//
// Ingenting her kjenner innholdet. Navnene (norsk, engelsk, forkortelse og aliasene) kommer
// fra grafen, og hva som er tegnet, fra layouten.
//
// Reglene:
//   normalisering  små bokstaver; alt som ikke er bokstav eller tall faller bort
//                  (mellomrom, bindestrek, apostrof, komma, +); senket og hevet skrift blir
//                  vanlige tegn (CO₂ = co2, NAD⁺ = nad+ = nad); greske bokstaver skrives ut
//                  (α = alfa = alpha, β = beta, γ = gamma, Δ = delta); æ, ø og å beholdes,
//                  andre aksenter faller bort.
//   nivåer         0 eksakt, 1 starter med, 2 et ord starter med, 3 inneholder (inne i ett
//                  ord, så «atp» ikke treffer «that phosphorylate»). Korte spørringer gir
//                  færre nivåer, så listen ikke fylles av tilfeldige treff: ett tegn (etter
//                  normaliseringen) bare eksakt, to tegn nivå 0–2, «inneholder» fra tre tegn.
//   rangering      lavest nivå først. Ved likt nivå: feltet som traff (norsk navn >
//                  forkortelse > engelsk navn og alias), så typen (vei > enzym og trinn >
//                  stoff), så alfabetisk (nb), så veien treffet står i. Feltet før typen gjør
//                  at stoffet glukose-6-fosfat (norsk navn) står foran et enzym som bare har
//                  «glukose-6-fosfat-isomerase» som alias, ved «glukose 6».
//   antall         høyst SEARCH_LIMIT treff vises; searchWithTotal sier også hvor mange det
//                  var i alt.
//   stoffer        et stoff som står som stasjon i flere veier, gir én rad per vei (høyst
//                  tre), med veien som undertekst og stasjonen som mål. Valutastoffer,
//                  ioner og elektronbærere (`kind` currency, ion, electron-carrier: ATP,
//                  NADH, CO₂, H⁺, koenzym Q) står som sidebuer ved mange trinn og gir bare
//                  én rad: stasjonen når de har en, ellers ingen stasjon (valget åpner
//                  panelet uten å flytte kartet).
import { enzymeReactionIndex, type Graph, reactionsOfEnzyme } from '../model/graph'
import type { Metabolite, Name, Reaction } from '../model/schema'
import type { MapLayout } from './layout'

export type SearchKind = 'pathway' | 'enzyme' | 'reaction' | 'metabolite' | 'histology'

/** Feltet i navnet som traff. */
export type SearchField = 'nb' | 'abbr' | 'en' | 'alias'

/** Én rad som kan bli et treff. */
export interface SearchEntry {
  kind: SearchKind
  id: string
  name: Name
  /** Stasjonen (nodenøkkel) kartet skal fly til, når et stoff står flere steder. */
  node?: string
  /** Veien raden står i (id), og navnet på den til underteksten. Ikke satt for en vei. */
  pathway?: string
  pathwayName?: string
  /** Trinnummeret i den veien (bare for trinn). */
  number?: number
  /** Et stoff uten stasjon: antall tegnede trinn det står ved (som sidebue). */
  steps?: number
  /** Normaliserte felt, med ordstartene (normalisert rest fra hvert ord). */
  fields: readonly IndexedField[]
}

export interface IndexedField {
  field: SearchField
  text: string
  norm: string
  /** Den normaliserte resten fra hvert ord (wordStarts). */
  words: readonly string[]
  /** Hvert ord mellom mellomrom, normalisert. «Inneholder» leter bare inne i ett av dem. */
  tokens: readonly string[]
}

export interface SearchHit {
  entry: SearchEntry
  /** Feltet som traff best, og teksten i det (til parentesen i listen). */
  field: SearchField
  text: string
  /** 0 eksakt, 1 starter med, 2 et ord starter med, 3 inneholder. */
  tier: 0 | 1 | 2 | 3
}

/** Høyst så mange treff vises. */
export const SEARCH_LIMIT = 12
/** Høyst så mange rader for samme stoff (én per vei). */
export const SEARCH_MAX_PER_METABOLITE = 3

/** Stoffene som står som sidebue nesten overalt: én rad uansett hvor mange veier. */
const ONE_ROW_KINDS: ReadonlySet<Metabolite['kind']> = new Set([
  'currency',
  'ion',
  'electron-carrier',
])

/** Greske bokstaver, skrevet ut. Store bokstaver er gjort små først. */
const GREEK: Readonly<Record<string, string>> = {
  α: 'alfa',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  ε: 'epsilon',
  κ: 'kappa',
  λ: 'lambda',
  μ: 'my',
  ω: 'omega',
}

const KEEP = new Set(['æ', 'ø', 'å'])
const ALNUM = /[\p{L}\p{N}]/u

/** Teksten slik søket sammenligner den (se reglene øverst). */
export function normalize(text: string): string {
  let out = ''
  for (const ch of text.toLowerCase()) {
    if (KEEP.has(ch)) out += ch
    else if (GREEK[ch] !== undefined) out += GREEK[ch]
    else for (const part of ch.normalize('NFKD')) if (ALNUM.test(part)) out += part
  }
  return out.replaceAll('alpha', 'alfa')
}

const isGreek = (ch: string) => GREEK[ch.toLowerCase()] !== undefined

/**
 * De normaliserte restene fra hvert ord i teksten: «L-β-hydroksyacyl-CoA» gir
 * «lbetahydroksyacylcoa», «betahydroksyacylcoa», «hydroksyacylcoa» og «coa». Et ord starter
 * etter noe som ikke er bokstav eller tall, og ved en gresk bokstav («7α-…»).
 */
function wordStarts(text: string): string[] {
  const chars = [...text]
  const out: string[] = []
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (!ALNUM.test(ch)) continue
    const prev = chars[i - 1]
    const start = prev === undefined || !ALNUM.test(prev) || (isGreek(ch) && !isGreek(prev))
    if (start) {
      const rest = normalize(chars.slice(i).join(''))
      if (rest !== '') out.push(rest)
    }
  }
  return out
}

/** Navnefeltene slik søket leter i dem: normalisert, med ordstarter og ord. */
export function indexName(name: Name): IndexedField[] {
  const raw: [SearchField, string][] = [
    ['nb', name.nb],
    ...(name.abbr ? ([['abbr', name.abbr]] as [SearchField, string][]) : []),
    ['en', name.en],
    ...name.aliases.map((alias): [SearchField, string] => ['alias', alias]),
  ]
  return raw.map(([field, text]) => ({
    field,
    text,
    norm: normalize(text),
    words: wordStarts(text),
    tokens: text.split(/\s+/).map(normalize),
  }))
}

const collator = new Intl.Collator('nb')

/**
 * Indeksen over det som er tegnet på kartet og kan velges derfra: veiene med minst ett
 * tegnet trinn, de tegnede trinnene (også vedheng ved en kofaktorbue), enzymene på dem og
 * stoffene (stasjonene, og stoffer som bare står ved tegnede trinn).
 */
export function buildSearchIndex(graph: Graph, map: MapLayout): SearchEntry[] {
  const entries: SearchEntry[] = []
  const pathwayName = (id: string) => graph.pathways.get(id)?.name.nb ?? id

  /* trinn: hovedsporene og vedhengene */
  const drawn = new Map<string, { pathway: string; number: number }>()
  for (const edge of map.edges) {
    if (!drawn.has(edge.reaction))
      drawn.set(edge.reaction, { pathway: edge.pathway, number: edge.number })
  }
  for (const pendant of map.pendants) {
    if (!drawn.has(pendant.reaction))
      drawn.set(pendant.reaction, { pathway: pendant.pathway, number: pendant.number })
  }
  const drawnReactions: Reaction[] = []
  for (const [id, at] of drawn) {
    const reaction = graph.reactions.get(id)
    if (!reaction) continue
    drawnReactions.push(reaction)
    entries.push({
      kind: 'reaction',
      id,
      name: reaction.name,
      pathway: at.pathway,
      pathwayName: pathwayName(at.pathway),
      number: at.number,
      fields: indexName(reaction.name),
    })
  }

  /* veier: minst ett trinn tegnet */
  for (const pathway of graph.pathways.values()) {
    const own = [...drawn.values()].some((at) => at.pathway === pathway.id)
    if (!own && !pathway.steps.some((step) => drawn.has(step.reaction))) continue
    entries.push({
      kind: 'pathway',
      id: pathway.id,
      name: pathway.name,
      fields: indexName(pathway.name),
    })
  }

  /* enzymer: på et tegnet trinn. Veien er den kartet flyr til (som targetOf). */
  const enzymes = new Set(drawnReactions.flatMap((r) => (r.enzyme ? [r.enzyme] : [])))
  for (const id of enzymes) {
    const enzyme = graph.enzymes.get(id)
    if (!enzyme) continue
    const reactions = reactionsOfEnzyme(graph, id)
    const first = reactions[enzymeReactionIndex(graph, reactions)]
    const home = [first, ...reactions].find((r) => r !== undefined && drawn.has(r.id))
    const pathway = home ? drawn.get(home.id)?.pathway : undefined
    entries.push({
      kind: 'enzyme',
      id,
      name: enzyme.name,
      ...(pathway ? { pathway, pathwayName: pathwayName(pathway) } : {}),
      fields: indexName(enzyme.name),
    })
  }

  /* stoffer: stasjonene, gruppert etter veien som tegner dem */
  const stations = new Map<string, Map<string, string>>()
  for (const node of map.nodes.values()) {
    const byPathway = stations.get(node.metabolite) ?? new Map<string, string>()
    if (!byPathway.has(node.owner)) byPathway.set(node.owner, node.key)
    stations.set(node.metabolite, byPathway)
  }
  const sideSteps = new Map<string, number>()
  for (const reaction of drawnReactions) {
    for (const id of new Set(reaction.participants.map((p) => p.m))) {
      sideSteps.set(id, (sideSteps.get(id) ?? 0) + 1)
    }
  }
  for (const metabolite of graph.metabolites.values()) {
    const fields = indexName(metabolite.name)
    const base = { kind: 'metabolite' as const, id: metabolite.id, name: metabolite.name, fields }
    const at = stations.get(metabolite.id)
    if (at && at.size > 0) {
      const rows = [...at]
        .sort(([a], [b]) => collator.compare(pathwayName(a), pathwayName(b)))
        .slice(0, ONE_ROW_KINDS.has(metabolite.kind) ? 1 : SEARCH_MAX_PER_METABOLITE)
      for (const [pathway, node] of rows)
        entries.push({ ...base, node, pathway, pathwayName: pathwayName(pathway) })
      continue
    }
    const steps = sideSteps.get(metabolite.id)
    if (steps) entries.push({ ...base, steps })
  }

  /* «I mikroskopet» */
  for (const entry of graph.histology.values()) {
    entries.push({
      kind: 'histology',
      id: entry.id,
      name: entry.name,
      fields: indexName(entry.name),
    })
  }
  return entries
}

const KIND_RANK: Readonly<Record<SearchKind, number>> = {
  pathway: 0,
  enzyme: 1,
  reaction: 1,
  metabolite: 2,
  histology: 3,
}

/** Rangen til feltet som traff, ved likt nivå: norsk navn > forkortelse > engelsk og alias. */
const FIELD_RANK: Readonly<Record<SearchField, number>> = { nb: 0, abbr: 1, en: 2, alias: 2 }

/** Det høyeste nivået en spørring av denne lengden (normalisert) kan treffe på. */
export function maxTier(query: string): SearchHit['tier'] {
  const length = [...query].length
  return length <= 1 ? 0 : length === 2 ? 2 : 3
}

/** Det beste feltet i en rad for spørringen, eller null når ingenting treffer. */
function matchEntry(entry: SearchEntry, query: string): Omit<SearchHit, 'entry'> | null {
  const top = maxTier(query)
  let best: Omit<SearchHit, 'entry'> | null = null
  for (const f of entry.fields) {
    const tier =
      f.norm === query
        ? 0
        : top >= 1 && f.norm.startsWith(query)
          ? 1
          : top >= 2 && f.words.some((w) => w.startsWith(query))
            ? 2
            : top >= 3 && f.tokens.some((t) => t.includes(query))
              ? 3
              : null
    // Feltene står i rekkefølgen nb, forkortelse, engelsk, alias: ved likt vinner det første.
    if (tier !== null && (best === null || tier < best.tier))
      best = { field: f.field, text: f.text, tier }
  }
  return best
}

/**
 * Treffene for en spørring, best først (se reglene øverst), høyst `limit`, og antallet i
 * alt. Tom spørring (eller bare tegn som faller bort) gir ingen treff.
 */
export function searchWithTotal(
  index: readonly SearchEntry[],
  query: string,
  limit = SEARCH_LIMIT,
): { hits: SearchHit[]; total: number } {
  const q = normalize(query)
  if (q === '') return { hits: [], total: 0 }
  const hits: SearchHit[] = []
  for (const entry of index) {
    const match = matchEntry(entry, q)
    if (match) hits.push({ entry, ...match })
  }
  hits.sort(
    (a, b) =>
      a.tier - b.tier ||
      FIELD_RANK[a.field] - FIELD_RANK[b.field] ||
      KIND_RANK[a.entry.kind] - KIND_RANK[b.entry.kind] ||
      collator.compare(a.entry.name.nb, b.entry.name.nb) ||
      collator.compare(a.entry.pathwayName ?? '', b.entry.pathwayName ?? ''),
  )
  return { hits: hits.slice(0, limit), total: hits.length }
}

/** Treffene for en spørring, best først, høyst `limit` (se searchWithTotal). */
export function search(
  index: readonly SearchEntry[],
  query: string,
  limit = SEARCH_LIMIT,
): SearchHit[] {
  return searchWithTotal(index, query, limit).hits
}

/**
 * Teksten i parentes bak det norske navnet: det som traff, når det ikke var det norske
 * navnet og ikke står i det (ATP heter ATP også på engelsk). Ellers null.
 */
export function matchedAlso(hit: SearchHit): string | null {
  if (hit.field === 'nb') return null
  // Står det som traff, allerede i det norske navnet («cytosolisk HMG-CoA-syntase» og
  // aliaset «HMG-CoA-syntase»), sier parentesen ingenting nytt.
  return normalize(hit.entry.name.nb).includes(normalize(hit.text)) ? null : hit.text
}
