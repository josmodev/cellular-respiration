// Ren logikk for 3D-visningen: hvor koordinatene hentes fra, tekstene visningen selv
// skriver, hva som kan gå galt, og hvor mange visninger som kan være åpne samtidig.
// Ingenting her rører nettverket, DOM-en eller Mol*, så alt kan testes i Vitest.
//
// Biokjemien (hvilken oppføring, hvilke ligander, hva man bør se etter) ligger i
// proteins/*.yaml. Her står bare det som gjelder alle strukturer.
import type { ProteinEntry, ProteinLigand, ResidueRange } from './schema'

/* ---------- kilder ---------- */

/** Hvor modellen kommer fra: målt (PDB) eller forutsagt (AlphaFold DB). */
export type ModelSource = 'pdb' | 'alphafold'

/** Kildene en innføring har, med den eksperimentelle strukturen først. */
export function availableSources(entry: ProteinEntry): ModelSource[] {
  const out: ModelSource[] = []
  if (entry.pdb) out.push('pdb')
  if (entry.alphafold) out.push('alphafold')
  return out
}

/** BinaryCIF fra RCSBs modellserver. Små filer, og serveren tillater henting fra andre nettsteder. */
export function rcsbCoordinateUrl(pdbId: string): string {
  return `https://models.rcsb.org/${pdbId.toLowerCase()}.bcif`
}

export function rcsbEntryUrl(pdbId: string): string {
  return `https://www.rcsb.org/structure/${pdbId.toUpperCase()}`
}

/** AlphaFold DBs API. Svaret sier hvilken fil som er nyeste versjon av modellen. */
export function alphaFoldApiUrl(uniprot: string): string {
  return `https://alphafold.ebi.ac.uk/api/prediction/${uniprot}`
}

export function alphaFoldEntryUrl(uniprot: string): string {
  return `https://alphafold.ebi.ac.uk/entry/${uniprot}`
}

export function uniprotEntryUrl(uniprot: string): string {
  return `https://www.uniprot.org/uniprotkb/${uniprot}/entry`
}

export interface AlphaFoldFile {
  /** Adressen til koordinatfilen (BinaryCIF hvis den finnes, ellers mmCIF). */
  url: string
  binary: boolean
  /** Versjonen av modellen, slik API-et oppgir den. */
  version?: number
  /** Gjennomsnittlig pLDDT for hele modellen (0–100), slik API-et oppgir den. */
  meanPlddt?: number
}

const ALPHAFOLD_FILE = /^https:\/\/alphafold\.ebi\.ac\.uk\/files\/[A-Za-z0-9._-]+$/

/**
 * Plukker koordinatfilen ut av svaret fra AlphaFold DBs API. Svaret er en liste med én
 * modell per fragment eller isoform. Vi vil ha AF-<aksesjonsnummer>-F1. Adressen godtas
 * bare når den peker på AlphaFold DBs egen filserver, så et uventet svar aldri kan sende
 * nettleseren et annet sted.
 */
export function pickAlphaFoldFile(response: unknown, uniprot: string): AlphaFoldFile | null {
  if (!Array.isArray(response)) return null
  const wanted = `AF-${uniprot}-F1`
  const model = response.find(
    (item): item is Record<string, unknown> =>
      typeof item === 'object' &&
      item !== null &&
      (item as { entryId?: unknown }).entryId === wanted,
  )
  if (!model) return null

  const pick = (key: string): string | null => {
    const value = model[key]
    return typeof value === 'string' && ALPHAFOLD_FILE.test(value) ? value : null
  }
  const bcif = pick('bcifUrl')
  const url = bcif ?? pick('cifUrl')
  if (!url) return null

  const out: AlphaFoldFile = { url, binary: bcif !== null }
  if (typeof model.latestVersion === 'number') out.version = model.latestVersion
  if (typeof model.globalMetricValue === 'number') out.meanPlddt = model.globalMetricValue
  return out
}

/* ---------- lisens og kildehenvisning ---------- */

export interface SourceCredit {
  /** Navnet på databasen. */
  database: string
  /** Lisensen dataene er gitt ut under. */
  licence: string
  licenceUrl: string
}

/**
 * Lisensene er kontrollert mot databasenes egne sider (rcsb.org/pages/usage-policy og
 * alphafold.ebi.ac.uk/download) i november 2026.
 */
export const SOURCE_CREDITS: Record<ModelSource, SourceCredit> = {
  pdb: {
    database: 'RCSB Protein Data Bank',
    licence: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.no',
  },
  alphafold: {
    database: 'AlphaFold Protein Structure Database',
    licence: 'CC BY 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/deed.no',
  },
}

/** Oppføringens id og siden den kan slås opp på. */
export function sourceLink(
  entry: ProteinEntry,
  source: ModelSource,
): { id: string; url: string } | null {
  if (source === 'pdb') {
    return entry.pdb ? { id: entry.pdb.id, url: rcsbEntryUrl(entry.pdb.id) } : null
  }
  return entry.alphafold
    ? { id: `AF-${entry.alphafold.uniprot}-F1`, url: alphaFoldEntryUrl(entry.alphafold.uniprot) }
    : null
}

/* ---------- tekster ---------- */

const numberFormat = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 2 })
const integerFormat = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 0 })

export const METHOD_LABELS: Record<NonNullable<ProteinEntry['pdb']>['method'], string> = {
  'x-ray': 'røntgenkrystallografi (X-ray)',
  'cryo-em': 'kryoelektronmikroskopi (cryo-EM)',
  nmr: 'NMR-spektroskopi',
}

export const LIGAND_ROLE_LABELS: Record<ProteinLigand['role'], string> = {
  substrate: 'substrat',
  product: 'produkt',
  'substrate-analog': 'substratanalog',
  cofactor: 'kofaktor',
  'metal-ion': 'metallion',
  'allosteric-effector': 'allosterisk effektor',
  inhibitor: 'hemmer',
  other: 'annet',
}

/** «1,9 Å» (desimalkomma, hardt mellomrom). */
export function formatResolution(angstrom: number): string {
  return `${numberFormat.format(angstrom)}\u00a0Å`
}

/** «95,4» (desimalkomma, høyst to desimaler). */
export function formatDecimal(value: number): string {
  return numberFormat.format(value)
}

/** «105 600» */
export function formatCount(value: number): string {
  return integerFormat.format(value)
}

/** «1 kjede», «4 kjeder». */
export function chainCountLabel(count: number): string {
  return count === 1 ? '1 kjede' : `${formatCount(count)} kjeder`
}

/** Linjen under navnet: metode, oppløsning, organisme og antall kjeder for en kilde. */
export function modelFacts(entry: ProteinEntry, source: ModelSource): string[] {
  if (source === 'pdb' && entry.pdb) {
    const { pdb } = entry
    const facts = [METHOD_LABELS[pdb.method]]
    if (pdb.resolution !== undefined) facts.push(formatResolution(pdb.resolution))
    facts.push(pdb.organism, chainCountLabel(pdb.chainCount))
    return facts
  }
  if (source === 'alphafold' && entry.alphafold) {
    return ['forutsagt modell (AlphaFold), ikke målt', entry.alphafold.organism, chainCountLabel(1)]
  }
  return []
}

/** «A, C» eller «60 kopier av kjede 0». */
export function chainsLabel(chains: readonly string[]): string {
  return chains.join(', ')
}

/** «A 6–11», «O 152». */
export function rangeLabel(range: ResidueRange): string {
  return range.from === range.to
    ? `${range.chain} ${range.from}`
    : `${range.chain} ${range.from}–${range.to}`
}

/* ---------- valg i visningen ---------- */

export type Representation = 'cartoon' | 'surface'
export type Coloring = 'chain' | 'secondary-structure'

export const REPRESENTATION_LABELS: Record<Representation, string> = {
  cartoon: 'Bånd',
  surface: 'Overflate',
}

export const COLORING_LABELS: Record<Coloring, string> = {
  chain: 'Kjede',
  'secondary-structure': 'Sekundærstruktur',
}

/**
 * Over denne størrelsen tegnes overflaten som en glattet tetthetsflate i stedet for en
 * nøyaktig molekyloverflate. Den nøyaktige tar for lang tid for store komplekser.
 */
export const EXACT_SURFACE_MAX_ATOMS = 20_000

export function surfaceKind(atomCount: number): 'molecular-surface' | 'gaussian-surface' {
  return atomCount <= EXACT_SURFACE_MAX_ATOMS ? 'molecular-surface' : 'gaussian-surface'
}

/* ---------- farger fra temaet ---------- */

/**
 * Tolker en ferdig utregnet CSS-farge (slik getComputedStyle gir den) til 0xRRGGBB.
 * Gjennomsiktighet ses bort fra. Returnerer null for former vi ikke kjenner, slik at
 * den som kaller kan falle tilbake på en fast farge.
 */
export function parseCssColor(value: string): number | null {
  const text = value.trim().toLowerCase()

  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(text)
  if (hex) return Number.parseInt(hex[1], 16)
  const shortHex = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text)
  if (shortHex) {
    return Number.parseInt(
      shortHex
        .slice(1)
        .map((digit) => digit + digit)
        .join(''),
      16,
    )
  }

  const pack = (channels: number[]): number | null => {
    if (channels.length < 3 || channels.slice(0, 3).some((c) => !Number.isFinite(c))) return null
    const [r, g, b] = channels.map((c) => Math.min(255, Math.max(0, Math.round(c))))
    return (r << 16) | (g << 8) | b
  }
  const numbers = (body: string): number[] =>
    body
      .split(/[\s,/]+/)
      .filter((part) => part.length > 0)
      .map((part) => Number.parseFloat(part))

  // rgb(31, 35, 40), rgba(31, 35, 40, 0.5), rgb(31 35 40 / 50%)
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text)
  if (rgb) return pack(numbers(rgb[1]))

  // color(srgb 0.12 0.14 0.16)
  const srgb = /^color\(srgb\s+([^)]+)\)$/.exec(text)
  if (srgb) return pack(numbers(srgb[1]).map((c, index) => (index < 3 ? c * 255 : c)))

  return null
}

/** «#rrggbb» for en farge på formen 0xRRGGBB. */
export function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`
}

/* ---------- feil ---------- */

export type LoadErrorKind =
  'offline' | 'network' | 'timeout' | 'not-found' | 'server' | 'no-webgl' | 'bad-data' | 'unknown'

/** Feil med kjent årsak, kastet av henting og visning. */
export class ProteinLoadError extends Error {
  readonly kind: LoadErrorKind

  constructor(kind: LoadErrorKind, message?: string) {
    super(message ?? kind)
    this.name = 'ProteinLoadError'
    this.kind = kind
  }
}

/** Feilen en HTTP-status betyr. */
export function httpErrorKind(status: number): LoadErrorKind {
  if (status === 404 || status === 410) return 'not-found'
  return 'server'
}

/**
 * Hva som gikk galt. `online` er nettleserens navigator.onLine da feilen kom: fetch()
 * kaster samme TypeError for «ikke på nett» og «serveren svarte ikke».
 */
export function classifyLoadError(error: unknown, online: boolean): LoadErrorKind {
  if (error instanceof ProteinLoadError) return error.kind
  if (!online) return 'offline'
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return 'timeout'
    // fetch() kaster TypeError når forespørselen ikke kom frem (nett, DNS, CORS).
    if (error instanceof TypeError) return 'network'
  }
  return 'unknown'
}

/** Avbrutt med vilje (komponenten ble fjernet eller brukeren valgte noe annet). Ikke en feil. */
export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export const LOAD_ERROR_TEXT: Record<LoadErrorKind, string> = {
  offline:
    'Du er ikke på nett. 3D-strukturen hentes fra en åpen database når du ber om den, så den kan ikke vises uten nettforbindelse.',
  network:
    'Fikk ikke kontakt med databasen. Sjekk nettforbindelsen og prøv igjen, eller åpne oppføringen på databasens egen side.',
  timeout: 'Databasen brukte for lang tid på å svare. Prøv igjen om litt.',
  'not-found':
    'Databasen har ingen fil for denne oppføringen. Id-en kan være feil eller oppføringen kan være erstattet.',
  server: 'Databasen svarte med en feil. Prøv igjen om litt.',
  'no-webgl':
    'Nettleseren kan ikke tegne 3D her (WebGL er slått av eller mangler). Strukturen kan sees på databasens egen side.',
  'bad-data': 'Filen fra databasen kunne ikke leses som en struktur.',
  unknown: 'Noe gikk galt da 3D-strukturen skulle vises.',
}

/* ---------- samtidige visninger ---------- */

/**
 * Holder styr på hvilke 3D-visninger som er åpne. Hver visning bruker en WebGL-kontekst
 * og en del minne, og nettlesere tillater bare et begrenset antall kontekster. Når en ny
 * åpnes og grensen er nådd, lukkes den som har vært åpen lengst.
 */
export class ViewerSlots {
  private readonly open: { key: symbol; close: () => void }[] = []
  readonly limit: number

  constructor(limit: number) {
    this.limit = Math.max(1, limit)
  }

  /** Tar en plass. `close` kalles hvis visningen senere må vike for en nyere. */
  claim(close: () => void): symbol {
    const key = Symbol('protein-viewer')
    while (this.open.length >= this.limit) {
      this.open.shift()?.close()
    }
    this.open.push({ key, close })
    return key
  }

  /** Gir plassen tilbake. Trygt å kalle flere ganger. */
  release(key: symbol): void {
    const index = this.open.findIndex((slot) => slot.key === key)
    if (index >= 0) this.open.splice(index, 1)
  }

  get count(): number {
    return this.open.length
  }
}

/** To samtidige visninger: nok til å sammenligne to former av samme enzym. */
export const viewerSlots = new ViewerSlots(2)
