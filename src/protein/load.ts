// Leser proteinstrukturene i proteins/*.yaml og validerer dem mot skjemaet og mot resten
// av innholdet. Samme kode kjører i nettleseren og i Vitest (import.meta.glob).
//
// Filene er YAML-lister, som innholdsfilene under content/. Lasteren kaster aldri: en
// ugyldig innføring hoppes over og meldes i `problems`, slik at appen heller mangler en
// 3D-struktur enn viser en gal.
import { parse } from 'yaml'
import no from 'zod/v4/locales/no.js'
import type { Graph } from '../model/graph'
import { formatPath } from '../model/problem'
import { ProteinEntry } from './schema'

/** Sti (`/proteins/glycolysis.yaml`) → filens tekst. */
export type RawProteinFiles = Record<string, string>

export interface ProteinProblem {
  severity: 'error' | 'warning'
  code:
    | 'yaml-syntax'
    | 'wrong-root'
    | 'schema'
    | 'duplicate-id'
    | 'unknown-source'
    | 'unknown-metabolite'
    | 'unknown-isozyme'
    | 'target-missing'
  file?: string
  /** Innføringens id. */
  entry?: string
  /** Feltsti inne i innføringen, f.eks. `pdb.id`. */
  path?: string
  /** Norsk, lesbar uten de andre feltene. */
  message: string
}

export interface ProteinLoadResult {
  entries: ProteinEntry[]
  /** Filen hver innføring står i (`proteins/glycolysis.yaml`), etter innføringens id. */
  files: Record<string, string>
  problems: ProteinProblem[]
}

const localeError = no().localeError
const fileName = (path: string) => path.replace(/^(\.\/|\/)+/, '')

/** Parser og skjemavaliderer filene. Reglene mot resten av innholdet står i validateProteins. */
export function buildProteins(files: RawProteinFiles): ProteinLoadResult {
  const entries: ProteinEntry[] = []
  const problems: ProteinProblem[] = []
  const seen = new Map<string, string>()

  for (const path of Object.keys(files).sort()) {
    const file = fileName(path)
    let data: unknown
    try {
      data = parse(files[path])
    } catch (error) {
      problems.push({
        severity: 'error',
        code: 'yaml-syntax',
        file,
        message: `YAML-feil: ${(error as Error).message.split('\n')[0]}`,
      })
      continue
    }
    if (data === null || data === undefined) continue // tom fil eller bare kommentarer
    if (!Array.isArray(data)) {
      problems.push({
        severity: 'error',
        code: 'wrong-root',
        file,
        message: 'filen skal være en liste der hver innføring starter med «- id: ...»',
      })
      continue
    }

    data.forEach((raw: unknown, index) => {
      const rawId =
        typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string'
          ? raw.id
          : `nr. ${index + 1} i filen`
      const parsed = ProteinEntry.safeParse(raw, { error: localeError })
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const problem: ProteinProblem = {
            severity: 'error',
            code: 'schema',
            file,
            entry: rawId,
            message: issue.message,
          }
          const issuePath = formatPath(issue.path)
          if (issuePath) problem.path = issuePath
          problems.push(problem)
        }
        return
      }
      const entry = parsed.data
      const first = seen.get(entry.id)
      if (first !== undefined) {
        problems.push({
          severity: 'error',
          code: 'duplicate-id',
          file,
          entry: entry.id,
          path: 'id',
          message: `id «${entry.id}» er allerede brukt i ${first}`,
        })
        return
      }
      seen.set(entry.id, file)
      entries.push(entry)
    })
  }

  return { entries, files: Object.fromEntries(seen), problems }
}

/**
 * Enzymet en innføring hører til. `target.enzyme` er enzymets id. Som reserve godtas
 * id-en til reaksjonen enzymet katalyserer, slik at en innføring skrevet før enzymet
 * fantes, finner frem når veien er lagt inn.
 */
export function resolveEnzymeId(graph: Graph, target: ProteinEntry['target']): string | null {
  if (target.enzyme === undefined) return null
  if (graph.enzymes.has(target.enzyme)) return target.enzyme
  return graph.reactions.get(target.enzyme)?.enzyme ?? null
}

/**
 * Reglene mot resten av innholdet. Et enzym som ikke finnes (ennå) er en advarsel og
 * ikke en feil: strukturene for PDH og sitronsyresyklusen er slått opp før veiene er
 * lagt inn. En ukjent metabolitt, isoform eller kilde er en feil.
 */
export function validateProteins(entries: readonly ProteinEntry[], graph: Graph): ProteinProblem[] {
  const problems: ProteinProblem[] = []

  for (const entry of entries) {
    const { target } = entry

    if (target.metabolite !== undefined && !graph.metabolites.has(target.metabolite)) {
      problems.push({
        severity: 'error',
        code: 'unknown-metabolite',
        entry: entry.id,
        path: 'target.metabolite',
        message: `metabolitten «${target.metabolite}» finnes ikke i content/metabolites`,
      })
    }

    if (target.enzyme !== undefined) {
      const enzymeId = resolveEnzymeId(graph, target)
      const enzyme = enzymeId ? graph.enzymes.get(enzymeId) : undefined
      if (!enzyme) {
        problems.push({
          severity: 'warning',
          code: 'target-missing',
          entry: entry.id,
          path: 'target.enzyme',
          message: `enzymet «${target.enzyme}» finnes ikke (ennå). Strukturen vises i forhåndsvisningen, men ikke i detaljpanelet`,
        })
      } else {
        target.isozymes.forEach((isozymeId, index) => {
          if (enzyme.isozymes.some((isozyme) => isozyme.id === isozymeId)) return
          problems.push({
            severity: 'error',
            code: 'unknown-isozyme',
            entry: entry.id,
            path: `target.isozymes[${index}]`,
            message: `enzymet «${enzyme.id}» har ingen isoform «${isozymeId}»`,
          })
        })
      }
    }

    entry.review.sources.forEach((ref, index) => {
      if (graph.sources.has(ref.source)) return
      problems.push({
        severity: 'error',
        code: 'unknown-source',
        entry: entry.id,
        path: `review.sources[${index}].source`,
        message: `kilden «${ref.source}» finnes ikke i content/sources`,
      })
    })
  }

  return problems
}

/** `proteins/x.yaml › hexokinase-1 › pdb.id: melding` */
export function formatProteinProblem(problem: ProteinProblem): string {
  const where = [problem.file, problem.entry, problem.path].filter((part): part is string => !!part)
  const prefix = problem.severity === 'warning' ? 'advarsel: ' : ''
  return where.length > 0
    ? `${prefix}${where.join(' › ')}: ${problem.message}`
    : `${prefix}${problem.message}`
}

export interface ProteinIndex {
  /** Enzym-id → strukturene som hører til enzymet, i filrekkefølge. */
  byEnzyme: ReadonlyMap<string, readonly ProteinEntry[]>
  /** Metabolitt-id → strukturene som hører til metabolitten (hormoner). */
  byMetabolite: ReadonlyMap<string, readonly ProteinEntry[]>
}

/** Slår opp hvilke strukturer som hører til hvert enzym og hver metabolitt i grafen. */
export function indexProteins(entries: readonly ProteinEntry[], graph: Graph): ProteinIndex {
  const byEnzyme = new Map<string, ProteinEntry[]>()
  const byMetabolite = new Map<string, ProteinEntry[]>()
  const add = (map: Map<string, ProteinEntry[]>, key: string, entry: ProteinEntry) => {
    const list = map.get(key)
    if (list) list.push(entry)
    else map.set(key, [entry])
  }
  for (const entry of entries) {
    const enzymeId = resolveEnzymeId(graph, entry.target)
    if (enzymeId) add(byEnzyme, enzymeId, entry)
    const metaboliteId = entry.target.metabolite
    if (metaboliteId !== undefined && graph.metabolites.has(metaboliteId)) {
      add(byMetabolite, metaboliteId, entry)
    }
  }
  return { byEnzyme, byMetabolite }
}

const proteinFiles = import.meta.glob<string>('/proteins/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: ProteinLoadResult | undefined

/** Proteinstrukturene i repoet. Regnes ut én gang. */
export function loadProteins(): ProteinLoadResult {
  cached ??= buildProteins(proteinFiles)
  return cached
}

const indexes = new WeakMap<Graph, ProteinIndex>()

/** Oppslaget for repoets strukturer mot en graf. Regnes ut én gang per graf. */
export function proteinIndex(graph: Graph): ProteinIndex {
  let index = indexes.get(graph)
  if (!index) {
    index = indexProteins(loadProteins().entries, graph)
    indexes.set(graph, index)
  }
  return index
}
