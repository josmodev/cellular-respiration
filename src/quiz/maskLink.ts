// MIDLERTIDIG KONTROLLINNGANG til kartmaskene (etappe Ø2), til verktøyet «Øv» finnes (Ø3):
//
//   #/kart?maske=trinn2c&maskeveier=glycolysis
//   #/kart?maske=trinn1&maskeveier=area-glycolysis&maskeskjul=enzymes:hexokinase-enzyme
//
// `maske` er oppskriften (MASK_LINK_WORDS), `maskeveier` temaets veier (vei-id-er eller et
// område fra content/questions/areas.yaml, kommaseparert). Valgfritt: `maskenavn=stoffer`
// (trinn 2 runde A), `maskeskjul` (tillegg) og `maskevis` (unntak), som `gruppe:id`
// kommaseparert. Navnene kolliderer ikke med adressene i SPEC §3.5 (`ov`, `trinn`) eller
// med kartets egne (`tema`, `fokus`, `moduluke`, `reise`).
//
// Rene funksjoner, så de kan testes uten nettleser.
import { type MaskKey, type MaskRecipe, parseMaskKey, type RecipeOptions } from './mask'

export const MASK_PARAM = 'maske'
export const MASK_PATHWAYS_PARAM = 'maskeveier'
export const MASK_NAMES_PARAM = 'maskenavn'
export const MASK_HIDE_PARAM = 'maskeskjul'
export const MASK_SHOW_PARAM = 'maskevis'

const PARAMS = [MASK_PARAM, MASK_PATHWAYS_PARAM, MASK_NAMES_PARAM, MASK_HIDE_PARAM, MASK_SHOW_PARAM]

/** Oppskriftene slik de står i adressen. */
export const MASK_LINK_WORDS: Readonly<Record<string, MaskRecipe>> = {
  trinn1: 'stage-1',
  trinn2a: 'stage-2a',
  trinn2b: 'stage-2b',
  trinn2c: 'stage-2c',
  trinn3: 'stage-3',
  trinn4: 'stage-4',
  eksamen: 'exam-set',
  knutepunkter: 'hubs',
}

export interface MaskLink {
  recipe: MaskRecipe
  /** Vei-id-er eller område-id-er, slik de står i adressen. */
  pathways: string[]
  options: RecipeOptions
  show: MaskKey[]
}

function queryOf(hash: string): URLSearchParams {
  const at = hash.indexOf('?')
  return new URLSearchParams(at < 0 ? '' : hash.slice(at + 1))
}

function keysOf(value: string | null): MaskKey[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => parseMaskKey(part) !== null) as MaskKey[]
}

/** Masken adressen ber om, eller null (ingen, ukjent oppskrift eller ingen veier). */
export function parseMaskLink(hash: string): MaskLink | null {
  const query = queryOf(hash)
  const recipe = MASK_LINK_WORDS[query.get(MASK_PARAM) ?? '']
  const pathways = (query.get(MASK_PATHWAYS_PARAM) ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))
  if (!recipe || pathways.length === 0) return null
  const names = query.get(MASK_NAMES_PARAM)
  const options: RecipeOptions = { asked: keysOf(query.get(MASK_HIDE_PARAM)) }
  if (names === 'stoffer') options.names = 'metabolites'
  else if (names === 'enzymer') options.names = 'enzymes'
  return { recipe, pathways, options, show: keysOf(query.get(MASK_SHOW_PARAM)) }
}

/** Adressen uten maskeparametrene (merket «Maske: … ×» i statuslinjen). */
export function withoutMaskLink(hash: string): string {
  const at = hash.indexOf('?')
  if (at < 0) return hash
  const query = queryOf(hash)
  for (const param of PARAMS) query.delete(param)
  const rest = query.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',')
  return rest ? `${hash.slice(0, at)}?${rest}` : hash.slice(0, at)
}
