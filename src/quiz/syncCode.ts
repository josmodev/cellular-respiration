// Synkkoden: fire ord og to sifre med bindestrek mellom («lampe-skog-tavle-ost-42»). Koden
// lages av tjeneren (worker/), men både tjeneren og siden normaliserer det som skrives inn
// på samme måte, så denne filen brukes av begge.

/** Navnet på adresseparameteren som kobler en enhet: `#/ov?synk=<kode>`. */
export const SYNC_PARAM = 'synk'

/** Antall ord og sifre i en kode. */
export const CODE_WORDS = 4
export const CODE_DIGITS = 2

/** Formen en normalisert kode har. Ordene er bare a–z (ingen æøå), sifrene står til slutt. */
export const CODE_PATTERN = new RegExp(`^(?:[a-z]{2,12}-){${CODE_WORDS}}\\d{${CODE_DIGITS}}$`)

/**
 * Det som skrives inn, gjort om til en kode: små bokstaver, mellomrom, understrek og punktum
 * blir bindestrek, flere bindestreker blir én. En hel lenke (`…#/ov?synk=…`) godtas også.
 * Gir tom tekst når det ikke står noe.
 */
export function normalizeCode(input: string): string {
  let text = input.trim()
  const at = text.search(new RegExp(`[?&]${SYNC_PARAM}=`))
  if (at >= 0) {
    text = text.slice(at + SYNC_PARAM.length + 2).split('&')[0]
    try {
      text = decodeURIComponent(text)
    } catch {
      // Står det noe rart, prøves teksten som den er.
    }
  }
  return text
    .toLowerCase()
    .replace(/[\s_.,/]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Sant når teksten (etter normalisering) har formen til en kode. */
export function isCode(input: string): boolean {
  return CODE_PATTERN.test(normalizeCode(input))
}

/**
 * Tar synkkoden ut av en adresse (`#/ov?synk=…&uke=3`) og gir adressen uten den. Resten av
 * adressen står som den var. `code` er null når adressen ikke har noen kode.
 */
export function takeSyncParam(hash: string): { code: string | null; hash: string } {
  const at = hash.indexOf('?')
  if (at < 0) return { code: null, hash }
  const parts = hash.slice(at + 1).split('&')
  let code: string | null = null
  const rest: string[] = []
  for (const part of parts) {
    if (part.startsWith(`${SYNC_PARAM}=`)) {
      code ??= normalizeCode(safeDecode(part.slice(SYNC_PARAM.length + 1)))
    } else if (part !== '') {
      rest.push(part)
    }
  }
  if (code === null) return { code: null, hash }
  const base = hash.slice(0, at)
  return { code, hash: rest.length > 0 ? `${base}?${rest.join('&')}` : base }
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '))
  } catch {
    return text
  }
}

/** Lenken som kobler en ny enhet, ut fra adressen til siden (`origin + pathname`). */
export function syncLink(pageUrl: string, code: string): string {
  return `${pageUrl}#/ov?${SYNC_PARAM}=${code}`
}
