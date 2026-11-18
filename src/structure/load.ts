// Leser strukturformlene i structures/<metabolitt-id>.yaml og validerer dem mot skjemaet.
// Samme kode kjører i nettleseren og i Vitest: filene hentes med import.meta.glob.
// structures/reference.yaml (PubChem-fasiten) er ikke en tegning og leses bare av testene.
//
// Lasteren kaster aldri. En fil som ikke er gyldig YAML, ikke følger skjemaet, har feil
// filnavn eller er kjemisk ugyldig (valens, ufullstendig fosfatgruppe) hoppes over og
// meldes i `problems`, slik at kartet heller mangler en tegning enn viser en gal.
import { parse } from 'yaml'
import { checkChemistry } from './chem'
import { Structure } from './schema'

/** Sti (`/structures/glucose.yaml`) → filens tekst. */
export type RawStructureFiles = Record<string, string>

export interface StructureProblem {
  file: string
  message: string
}

export interface StructureLoadResult {
  /** Metabolitt-id → struktur. */
  structures: Record<string, Structure>
  problems: StructureProblem[]
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function buildStructures(files: RawStructureFiles): StructureLoadResult {
  const structures: Record<string, Structure> = {}
  const problems: StructureProblem[] = []

  for (const path of Object.keys(files).sort()) {
    const file = fileName(path)
    if (file === 'reference.yaml') continue

    let data: unknown
    try {
      data = parse(files[path])
    } catch (error) {
      problems.push({ file, message: `ugyldig YAML: ${(error as Error).message}` })
      continue
    }

    const result = Structure.safeParse(data)
    if (!result.success) {
      for (const issue of result.error.issues) {
        problems.push({ file, message: `${issue.path.join('.') || '(rot)'}: ${issue.message}` })
      }
      continue
    }

    const structure = result.data
    if (file !== `${structure.id}.yaml`) {
      problems.push({ file, message: `filen skal hete ${structure.id}.yaml (id: ${structure.id})` })
      continue
    }
    const chemistry = checkChemistry(structure)
    if (chemistry.length > 0) {
      for (const message of chemistry) problems.push({ file, message })
      continue
    }
    structures[structure.id] = structure
  }

  return { structures, problems }
}

const structureFiles = import.meta.glob<string>(
  ['/structures/*.{yaml,yml}', '!/structures/reference.yaml'],
  { query: '?raw', import: 'default', eager: true },
)

let cached: StructureLoadResult | undefined

/** Strukturene i repoet. Regnes ut én gang. */
export function loadStructures(): StructureLoadResult {
  cached ??= buildStructures(structureFiles)
  return cached
}

/** Strukturen for en metabolitt, eller `undefined` hvis den ikke er tegnet (ennå). */
export function getStructure(metaboliteId: string): Structure | undefined {
  return loadStructures().structures[metaboliteId]
}
