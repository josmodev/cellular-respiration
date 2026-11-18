// Henter koordinatene til én struktur fra RCSB eller AlphaFold DB. Kalles bare når
// brukeren har bedt om 3D-visningen: siden henter aldri noe fra databasene av seg selv.
//
// fetch() tas inn som argument, slik at logikken kan testes uten nett. Forespørslene
// sendes uten informasjonskapsler og uten henvisning til siden de kommer fra.
import {
  type AlphaFoldFile,
  alphaFoldApiUrl,
  httpErrorKind,
  type ModelSource,
  pickAlphaFoldFile,
  ProteinLoadError,
  rcsbCoordinateUrl,
} from './helpers'
import type { ProteinEntry } from './schema'

export interface FetchedModel {
  /** BinaryCIF som bytes, eller mmCIF som tekst. */
  data: Uint8Array<ArrayBuffer> | string
  /** Navnet oppføringen har i databasen: `1CZA` eller `AF-P19367-F1`. */
  label: string
  /** Adressen filen ble hentet fra. */
  url: string
  /** Bare for AlphaFold: versjon og gjennomsnittlig pLDDT fra API-et. */
  alphafold?: AlphaFoldFile
}

export interface FetchOptions {
  fetch: typeof fetch
  /** navigator.onLine. Er den usann, forsøkes ingen forespørsel. */
  online: boolean
  /** Avbryter hentingen (komponenten fjernes eller brukeren lukker visningen). */
  signal?: AbortSignal
  /** Avbryter og melder tidsavbrudd etter så mange millisekunder. Standard 45 s. */
  timeoutMs?: number
}

const REQUEST: RequestInit = {
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
  mode: 'cors',
}

/**
 * Henter koordinatfilen for `source`. Kaster ProteinLoadError med årsak ('offline',
 * 'not-found', 'server', 'timeout', 'bad-data'), eller en AbortError når `signal` avbryter.
 */
export async function fetchModel(
  entry: ProteinEntry,
  source: ModelSource,
  options: FetchOptions,
): Promise<FetchedModel> {
  if (!options.online) throw new ProteinLoadError('offline')

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, options.timeoutMs ?? 45_000)
  const onAbort = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  options.signal?.addEventListener('abort', onAbort, { once: true })

  const get = async (url: string): Promise<Response> => {
    const response = await options.fetch(url, { ...REQUEST, signal: controller.signal })
    if (!response.ok)
      throw new ProteinLoadError(httpErrorKind(response.status), `${response.status}`)
    return response
  }

  try {
    if (source === 'pdb') {
      if (!entry.pdb) throw new ProteinLoadError('not-found')
      const url = rcsbCoordinateUrl(entry.pdb.id)
      const response = await get(url)
      return { data: new Uint8Array(await response.arrayBuffer()), label: entry.pdb.id, url }
    }

    if (!entry.alphafold) throw new ProteinLoadError('not-found')
    const { uniprot } = entry.alphafold
    let listing: unknown
    try {
      listing = await (await get(alphaFoldApiUrl(uniprot))).json()
    } catch (error) {
      if (error instanceof SyntaxError) throw new ProteinLoadError('bad-data', 'AlphaFold-API')
      throw error
    }
    const file = pickAlphaFoldFile(listing, uniprot)
    if (!file) throw new ProteinLoadError('not-found', 'AlphaFold-API')
    const response = await get(file.url)
    const data = file.binary ? new Uint8Array(await response.arrayBuffer()) : await response.text()
    return { data, label: `AF-${uniprot}-F1`, url: file.url, alphafold: file }
  } catch (error) {
    // Vår egen tidsgrense ser ut som et avbrudd. Meld den som tidsavbrudd.
    if (timedOut) throw new ProteinLoadError('timeout')
    throw error
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }
}
