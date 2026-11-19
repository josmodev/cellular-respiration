// Små teksthjelpere for «Øv»: finne et navn i en tekst, dele en tekst i setninger og
// oppdage et ukenummer som ikke sier «moduluke».

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Sant når `name` står som et eget ord i `text` (uten hensyn til store og små bokstaver).
 * «AMP» finnes ikke i «cAMP», og «sitrat» finnes ikke i «isositrat». En bindestrek teller
 * som ordgrense, så «ATP» finnes i «ATP-syntasen»: det er det forsiktige valget der
 * funksjonen brukes til å utelukke noe.
 */
export function mentionsName(text: string, name: string): boolean {
  if (name.trim().length === 0) return false
  const pattern = new RegExp(escapeRegExp(name), 'giu')
  for (const match of text.matchAll(pattern)) {
    const before = text[match.index - 1]
    const after = text[match.index + match[0].length]
    const freeBefore = before === undefined || !LETTER_OR_DIGIT.test(before)
    const freeAfter = after === undefined || !LETTER_OR_DIGIT.test(after)
    if (freeBefore && freeAfter) return true
  }
  return false
}

export function mentionsAny(text: string, names: readonly string[]): boolean {
  return names.some((name) => mentionsName(text, name))
}

/** Deler en tekst i setninger ved punktum, kolon, spørsmålstegn og utropstegn. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.:?!])\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

/**
 * Sant når teksten sier «uke 13» uten «modul» foran. I dette prosjektet er et ukenummer
 * alltid en moduluke, og det skal stå slik, ellers leses det som kalenderuke.
 */
export function hasBareWeek(text: string): boolean {
  return /(?<![\p{L}])uken?\s+\d/iu.test(text)
}

/** Enkel, stabil hash (FNV-1a) til deterministisk rekkefølge. Ikke til sikkerhet. */
export function stableHash(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Sorterer etter hash av nøkkelen: samme innhold gir alltid samme, men «tilfeldig», rekkefølge. */
export function stableShuffle<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    const ka = keyOf(a)
    const kb = keyOf(b)
    return stableHash(ka) - stableHash(kb) || ka.localeCompare(kb)
  })
}

/** Stor forbokstav, resten urørt («acetyl-CoA» → «Acetyl-CoA»). */
export function capitalize(text: string): string {
  return text.length === 0 ? text : text[0].toLocaleUpperCase('nb') + text.slice(1)
}

/** «a, b og c», eller «a, b eller c» med `word` satt til «eller». */
export function joinList(items: readonly string[], word = 'og'): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`
}
