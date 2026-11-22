// Felles visning av navn, slik at kart, panel og baneark skriver dem likt.
import type { Name } from './schema'

function same(a: string, b: string): boolean {
  return a.localeCompare(b, 'nb', { sensitivity: 'base' }) === 0
}

/**
 * «fosfofruktokinase-1 (phosphofructokinase-1, PFK-1)».
 * Det engelske navnet utelates når det er likt det norske («cytosol»).
 */
export function fullName(name: Name): string {
  const extra: string[] = []
  if (!same(name.nb, name.en)) extra.push(name.en)
  if (name.abbr && !same(name.abbr, name.nb)) extra.push(name.abbr)
  return extra.length > 0 ? `${name.nb} (${extra.join(', ')})` : name.nb
}

/**
 * Det fullName setter i parentes: «phosphofructokinase-1, PFK-1». Tom når navnet bare har
 * den norske formen. Undertittelen i informasjonspanelet viser det i tertiær farge.
 */
export function nameTerm(name: Name): string {
  const extra: string[] = []
  if (!same(name.nb, name.en)) extra.push(name.en)
  if (name.abbr && !same(name.abbr, name.nb)) extra.push(name.abbr)
  return extra.join(', ')
}

/** Kortest mulige etikett: forkortelsen hvis den finnes, ellers det norske navnet. */
export function shortName(name: Name): string {
  return name.abbr ?? name.nb
}

/** Alle skrivemåter som regnes som riktig svar eller søketreff. */
export function allNames(name: Name): string[] {
  const all = [name.nb, name.en, ...(name.abbr ? [name.abbr] : []), ...name.aliases]
  return all.filter((n, i) => all.findIndex((other) => same(other, n)) === i)
}
