// Leser YAML under content/ og layout/, validerer mot skjemaet og bygger grafen.
// Samme kode kjører i nettleseren og i Vitest: filene hentes med import.meta.glob,
// som Vite løser i begge tilfeller. Det finnes ingen egen plugin og ingen egen CLI-laster.
//
// Hvilket skjema en fil leses med bestemmes av plasseringen:
//
//   content/sources.yaml       eller content/sources/**/*.yaml       liste av Source
//   content/compartments.yaml  eller content/compartments/**/*.yaml  liste av Compartment
//   content/metabolites.yaml   eller content/metabolites/**/*.yaml   liste av Metabolite
//   content/enzymes.yaml       eller content/enzymes/**/*.yaml       liste av Enzyme
//   content/reactions.yaml     eller content/reactions/**/*.yaml     liste av Reaction
//   content/pathways.yaml      eller content/pathways/**/*.yaml      liste av Pathway
//   content/facts.yaml                                               liste av Fact (tilleggsfakta)
//   content/module-weeks.yaml                                        liste av ModuleWeek (moduluker)
//   layout/world.yaml                                                ett WorldLayout-objekt
//   layout/cell.yaml                                                 ett CellLayout-objekt (celletegningen)
//   layout/<vei-id>.yaml                                             ett PathwayLayout-objekt
//
// Alt annet under content/ og layout/ er en feil, slik at en feilstavet mappe ikke
// blir stille oversett. Lasteren kaster aldri: ugyldige innføringer hoppes over og
// meldes som problemer med fil, innføring og feltsti.
import { isMap, isSeq, LineCounter, parseDocument } from 'yaml'
import type { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import { buildGraph, type ContentData, emptyData, type Graph, type Origin } from './graph'
import { formatPath, type Problem } from './problem'
import {
  CellLayout,
  Compartment,
  type EntityKind,
  Enzyme,
  Fact,
  Histology,
  Metabolite,
  ModuleWeek,
  Pathway,
  PathwayLayout,
  Reaction,
  Source,
  WorldLayout,
} from './schema'
import { structureTags } from '../structure/geometry'
import { loadStructures } from '../structure/load'
import {
  type StructureAtomIndex,
  type StructureOriginIndex,
  type StructureTagIndex,
  validateAll,
} from './validate'

/** Sti fra repo-roten (`content/reactions/glycolysis.yaml`) → filens tekst. */
export type RawFiles = Record<string, string>

export interface LoadResult {
  graph: Graph
  /** Listene grafen er bygget av (med eventuelle duplikater). */
  data: ContentData
  /** YAML-feil, skjemafeil og regelbrudd samlet. Tom liste = alt i orden. */
  problems: Problem[]
}

type FileKind =
  | { type: 'list'; kind: EntityKind }
  | { type: 'facts' }
  | { type: 'weeks' }
  | { type: 'world' }
  | { type: 'cell' }
  | { type: 'layout' }
  // Innhold som ikke er en del av grafen og leses et annet sted (se SEPARATE_GROUPS).
  | { type: 'separate' }

const CONTENT_GROUPS: Record<string, EntityKind> = {
  sources: 'source',
  compartments: 'compartment',
  metabolites: 'metabolite',
  enzymes: 'enzyme',
  reactions: 'reaction',
  pathways: 'pathway',
  histology: 'histology',
}

/**
 * Mapper under content/ som har sin egen laster og sitt eget skjema: begrepskort og
 * kinetikkøvelser leses i src/kinetics/load.ts, spørsmålene til «Øv» i src/quiz/load.ts,
 * reisene («Følg et molekyl») i src/model/journey.ts, eksamensøvingen i src/exam/load.ts, «Vev» og
 * vevstabellen i src/tissue/ og bildene av ekte snitt i src/micrograph/. Her hoppes de bare over.
 */
const SEPARATE_GROUPS: ReadonlySet<string> = new Set([
  'concepts',
  'kinetics',
  'questions',
  'journeys',
  'tissue',
  'tissue-activity',
  'exam',
  'micrographs',
])

const YAML_EXT = /\.ya?ml$/

function normalizePath(path: string): string {
  return path.replace(/^(\.\/|\/)+/, '')
}

export function classifyFile(path: string): FileKind | null {
  const parts = normalizePath(path).split('/')
  if (parts.length < 2 || !YAML_EXT.test(parts[parts.length - 1])) return null
  if (parts[0] === 'content') {
    const group = parts.length === 2 ? parts[1].replace(YAML_EXT, '') : parts[1]
    if (parts.length === 2 && group === 'facts') return { type: 'facts' }
    if (parts.length === 2 && group === 'module-weeks') return { type: 'weeks' }
    if (parts.length > 2 && SEPARATE_GROUPS.has(group)) return { type: 'separate' }
    const kind = CONTENT_GROUPS[group]
    return kind ? { type: 'list', kind } : null
  }
  if (parts[0] === 'layout') {
    const name = parts.length === 2 ? parts[1].replace(YAML_EXT, '') : ''
    if (name === 'world') return { type: 'world' }
    // Celletegningen er ikke en vei: uten dette ville den blitt lest som en veilayout.
    if (name === 'cell') return { type: 'cell' }
    return { type: 'layout' }
  }
  return null
}

const localeError = no().localeError

function schemaProblems(
  error: z.ZodError,
  file: string,
  line: number | undefined,
  entity: string,
): Problem[] {
  return error.issues.map((issue) => {
    const out: Problem = {
      severity: 'error',
      code: 'schema',
      message: issue.message,
      file,
      entity,
    }
    if (line !== undefined) out.line = line
    const path = formatPath(issue.path)
    if (path) out.path = path
    return out
  })
}

/**
 * Parser og skjemavaliderer filene. Kjører ikke reglene på tvers av innføringer
 * (se validateAll), og bygger ikke grafen.
 */
export function parseContent(files: RawFiles): { data: ContentData; problems: Problem[] } {
  const data = emptyData()
  const problems: Problem[] = []

  const addList = <T extends { id: string }>(
    schema: z.ZodType<T>,
    kind: EntityKind | 'fact',
    target: T[],
    file: string,
    items: readonly unknown[],
    lineOf: (index: number) => number | undefined,
  ) => {
    items.forEach((raw, index) => {
      const line = lineOf(index)
      const rawId =
        typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string'
          ? raw.id
          : `nr. ${index + 1} i filen`
      const parsed = schema.safeParse(raw, { error: localeError })
      if (!parsed.success) {
        problems.push(...schemaProblems(parsed.error, file, line, `${kind}:${rawId}`))
        return
      }
      target.push(parsed.data)
      const origin: Origin = { kind, id: parsed.data.id, file }
      if (line !== undefined) origin.line = line
      data.origins.push(origin)
    })
  }

  for (const rawPath of Object.keys(files).sort()) {
    const file = normalizePath(rawPath)
    const fileKind = classifyFile(file)
    if (fileKind?.type === 'separate') continue
    if (!fileKind) {
      problems.push({
        severity: 'error',
        code: 'unknown-file',
        file,
        message:
          'filen hører ikke til noen kjent type. Gyldige plasseringer: content/{sources,compartments,metabolites,enzymes,reactions,pathways,histology}(.yaml eller mappe), content/facts.yaml, content/module-weeks.yaml, layout/world.yaml, layout/cell.yaml og layout/<vei-id>.yaml',
      })
      continue
    }

    const lineCounter = new LineCounter()
    const doc = parseDocument(files[rawPath], { lineCounter, prettyErrors: true })
    if (doc.errors.length > 0) {
      for (const err of doc.errors) {
        const out: Problem = {
          severity: 'error',
          code: 'yaml-syntax',
          file,
          message: `YAML-feil: ${err.message.split('\n')[0]}`,
        }
        const line = err.linePos?.[0].line
        if (line !== undefined) out.line = line
        problems.push(out)
      }
      continue
    }

    const root = doc.contents
    const lineAt = (offset: number | undefined) =>
      offset === undefined ? undefined : lineCounter.linePos(offset).line

    if (fileKind.type === 'list' || fileKind.type === 'facts' || fileKind.type === 'weeks') {
      if (root === null) continue // tom fil eller bare kommentarer
      if (!isSeq(root)) {
        problems.push({
          severity: 'error',
          code: 'wrong-root',
          file,
          message:
            fileKind.type === 'weeks'
              ? 'filen skal være en liste der hver innføring starter med «- week: ...»'
              : 'filen skal være en liste der hver innføring starter med «- id: ...»',
        })
        continue
      }
      const items = doc.toJS() as unknown[]
      const lineOf = (index: number) => {
        const node = root.items[index] as { range?: [number, number, number] | null } | null
        return lineAt(node?.range?.[0])
      }
      if (fileKind.type === 'facts') {
        addList(Fact, 'fact', data.facts, file, items, lineOf)
        continue
      }
      if (fileKind.type === 'weeks') {
        // Modulukene har ukenummeret som nøkkel, ikke en id.
        items.forEach((raw, index) => {
          const line = lineOf(index)
          const rawWeek =
            typeof raw === 'object' && raw !== null && 'week' in raw && typeof raw.week === 'number'
              ? String(raw.week)
              : `nr. ${index + 1} i filen`
          const parsed = ModuleWeek.safeParse(raw, { error: localeError })
          if (!parsed.success) {
            problems.push(...schemaProblems(parsed.error, file, line, `week:${rawWeek}`))
            return
          }
          data.moduleWeeks.push(parsed.data)
          const origin: Origin = { kind: 'week', id: String(parsed.data.week), file }
          if (line !== undefined) origin.line = line
          data.origins.push(origin)
        })
        continue
      }
      switch (fileKind.kind) {
        case 'source':
          addList(Source, 'source', data.sources, file, items, lineOf)
          break
        case 'compartment':
          addList(Compartment, 'compartment', data.compartments, file, items, lineOf)
          break
        case 'metabolite':
          addList(Metabolite, 'metabolite', data.metabolites, file, items, lineOf)
          break
        case 'enzyme':
          addList(Enzyme, 'enzyme', data.enzymes, file, items, lineOf)
          break
        case 'reaction':
          addList(Reaction, 'reaction', data.reactions, file, items, lineOf)
          break
        case 'pathway':
          addList(Pathway, 'pathway', data.pathways, file, items, lineOf)
          break
        case 'histology':
          addList(Histology, 'histology', data.histology, file, items, lineOf)
          break
      }
      continue
    }

    // layoutfiler er ett objekt, ikke en liste
    if (root === null) continue
    if (!isMap(root)) {
      problems.push({
        severity: 'error',
        code: 'wrong-root',
        file,
        message: 'layoutfilen skal være ett objekt med nøkler, ikke en liste',
      })
      continue
    }
    const raw: unknown = doc.toJS()
    if (fileKind.type === 'world') {
      const parsed = WorldLayout.safeParse(raw, { error: localeError })
      if (!parsed.success) {
        problems.push(...schemaProblems(parsed.error, file, undefined, 'world:world'))
        continue
      }
      data.world = parsed.data
      data.origins.push({ kind: 'world', id: 'world', file })
    } else if (fileKind.type === 'cell') {
      const parsed = CellLayout.safeParse(raw, { error: localeError })
      if (!parsed.success) {
        problems.push(...schemaProblems(parsed.error, file, undefined, 'cell:cell'))
        continue
      }
      data.cell = parsed.data
      data.origins.push({ kind: 'cell', id: 'cell', file })
    } else {
      const parsed = PathwayLayout.safeParse(raw, { error: localeError })
      if (!parsed.success) {
        const rawId =
          typeof raw === 'object' &&
          raw !== null &&
          'pathway' in raw &&
          typeof raw.pathway === 'string'
            ? raw.pathway
            : '?'
        problems.push(...schemaProblems(parsed.error, file, undefined, `layout:${rawId}`))
        continue
      }
      data.pathwayLayouts.push(parsed.data)
      data.origins.push({ kind: 'layout', id: parsed.data.pathway, file })
      const baseName = (file.split('/').pop() ?? '').replace(YAML_EXT, '')
      if (baseName !== parsed.data.pathway) {
        problems.push({
          severity: 'error',
          code: 'layout-file-name',
          file,
          entity: `layout:${parsed.data.pathway}`,
          path: 'pathway',
          message: `filen heter «${baseName}», men inneholder layouten for veien «${parsed.data.pathway}». Layoutfilen skal hete layout/${parsed.data.pathway}.yaml`,
        })
      }
    }
  }

  return { data, problems }
}

/**
 * Hele løpet for et sett filer: parse → skjema → graf → regler. Ren funksjon, brukes i tester.
 * `structures` (metabolitt-id → tagger i strukturformelen) trengs for å kontrollere
 * taggene i `structureChange`. Uten den sjekkes bare at metabolittene er hovedstoffer.
 * `origins` (metabolittene med opphavsnumre i tegningen) trengs for `numbering: origin`.
 * `atoms` (atom-id-ene i hver strukturformel) trengs for `structureChange.align`,
 * `structure.atom` i layoutene og `structures` på koenzymene.
 */
export function buildFromFiles(
  files: RawFiles,
  structures?: StructureTagIndex,
  origins?: StructureOriginIndex,
  atoms?: StructureAtomIndex,
): LoadResult {
  const { data, problems } = parseContent(files)
  const graph = buildGraph(data)
  return {
    graph,
    data,
    problems: [...problems, ...validateAll(data, graph, structures, origins, atoms)],
  }
}

/** Atom-id-ene i hver gyldige strukturformel under structures/ (aliaser medregnet). */
export function structureAtomIndex(): StructureAtomIndex {
  const index = new Map<string, ReadonlySet<string>>()
  for (const [id, structure] of Object.entries(loadStructures().structures)) {
    index.set(id, new Set(structure.atoms.map((atom) => atom.id)))
  }
  return index
}

/** Taggene i hver gyldige strukturformel under structures/. */
export function structureTagIndex(): StructureTagIndex {
  const index = new Map<string, ReadonlySet<string>>()
  for (const [id, structure] of Object.entries(loadStructures().structures)) {
    index.set(id, new Set(structureTags(structure)))
  }
  return index
}

/** Metabolittene der strukturformelen har opphavsnumre (heksosens karbonnumre). */
export function structureOriginIndex(): StructureOriginIndex {
  const index = new Set<string>()
  for (const [id, structure] of Object.entries(loadStructures().structures)) {
    if (structure.atoms.some((atom) => atom.origin !== undefined)) index.add(id)
  }
  return index
}

const contentFiles = import.meta.glob<string>('/content/**/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const layoutFiles = import.meta.glob<string>('/layout/**/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

let cached: LoadResult | undefined

/** Det ekte innholdet i repoet. Resultatet er det samme hver gang og regnes bare ut én gang. */
export function loadGraph(): LoadResult {
  cached ??= buildFromFiles(
    { ...contentFiles, ...layoutFiles },
    structureTagIndex(),
    structureOriginIndex(),
    structureAtomIndex(),
  )
  return cached
}
