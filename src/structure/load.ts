// Leser strukturformlene i structures/<metabolitt-id>.yaml og validerer dem mot skjemaet.
// Samme kode kjører i nettleseren og i Vitest: filene hentes med import.meta.glob.
// structures/reference.yaml og structures/reference-*.yaml (PubChem-fasiten) er ikke tegninger
// og leses bare av testene.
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
  /** Metabolitt-id → struktur. Aliaser står her også, og viser til samme struktur. */
  structures: Record<string, Structure>
  /** Annen id (`aliases` i filen) → strukturens egen id. */
  aliases: Record<string, string>
  problems: StructureProblem[]
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function buildStructures(files: RawStructureFiles): StructureLoadResult {
  const structures: Record<string, Structure> = {}
  const aliases: Record<string, string> = {}
  const problems: StructureProblem[] = []

  for (const path of Object.keys(files).sort()) {
    const file = fileName(path)
    if (/^reference(-[a-z0-9-]+)?\.ya?ml$/.test(file)) continue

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

  // Et par må gå begge veier: NAD⁺ peker på NADH, og NADH tilbake på NAD⁺. Et par som
  // ikke gjør det, meldes, og tegnes da uten partneren (se pairOf).
  for (const structure of Object.values(structures)) {
    if (!structure.pair) continue
    const partner = structures[structure.pair.with]
    if (!partner) {
      problems.push({
        file: `${structure.id}.yaml`,
        message: `pair.with: «${structure.pair.with}» har ingen gyldig strukturformel`,
      })
    } else if (partner.pair?.with !== structure.id) {
      problems.push({
        file: `${structure.id}.yaml`,
        message: `pair.with: «${partner.id}» peker ikke tilbake hit (pair.with der skal være ${structure.id})`,
      })
    }
  }

  // Et alias legges også inn i `structures`, slik at alt som slår opp på metabolitt-id
  // (kartet, detaljpanelet, kontrollen av `structureChange`) finner tegningen uten å vite
  // om aliaser. `aliases` sier hvilke nøkler som er aliaser.
  for (const structure of Object.values(structures)) {
    for (const alias of structure.aliases) {
      if (structures[alias]) {
        problems.push({
          file: `${structure.id}.yaml`,
          message: `aliaset «${alias}» er allerede i bruk`,
        })
      } else {
        aliases[alias] = structure.id
      }
    }
  }
  for (const [alias, id] of Object.entries(aliases)) structures[alias] = structures[id]

  return { structures, aliases, problems }
}

const structureFiles = import.meta.glob<string>(
  ['/structures/*.{yaml,yml}', '!/structures/reference.yaml', '!/structures/reference-*.yaml'],
  { query: '?raw', import: 'default', eager: true },
)

let cached: StructureLoadResult | undefined

/** Strukturene i repoet. Regnes ut én gang. */
export function loadStructures(): StructureLoadResult {
  cached ??= buildStructures(structureFiles)
  return cached
}

/**
 * Strukturen for en metabolitt, eller `undefined` hvis den ikke er tegnet (ennå).
 * Slår også opp `aliases` i strukturfilene (f.eks. `coa` for `coenzyme-a`).
 */
export function getStructure(metaboliteId: string): Structure | undefined {
  return loadStructures().structures[metaboliteId]
}

/**
 * Den andre formen i et par (`pair` i strukturfilen), eller `undefined` når strukturen
 * ikke har noen, eller når paret ikke går begge veier. `all` er strukturene det slås opp i
 * (standard: repoets).
 */
export function pairOf(
  structure: Structure,
  all: Readonly<Record<string, Structure>> = loadStructures().structures,
): Structure | undefined {
  if (!structure.pair) return undefined
  const partner = all[structure.pair.with]
  return partner?.pair?.with === structure.id ? partner : undefined
}
