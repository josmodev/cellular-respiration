// Rettingen av et skrevet navn i trinn 2 (SPEC.md §2.3), som ren logikk.
//
// Grunnregelen er `matchesName`: skrivemåtene innholdet godtar (norsk, engelsk, forkortelse
// og `aliases`). I tillegg:
//
//   forkortelse   godtas, men tilbakemeldingen viser hele navnet. For et kjerneenzym gir den
//                 `hard` til hele navnet er skrevet én gang (`full` i lagringen). Et alias som
//                 ser ut som en forkortelse («PFK», «CPT-1», «CAT I»), eller har en
//                 forkortelse som del («PDH-komplekset», «G6P-dehydrogenase»), regnes også som det.
//   isoenzym      et isoenzymnavn fra innholdet godtas: «Riktig isoenzym. Enzymet heter …»
//   nesten        én eller to bokstaver feil: riktig skrivemåte vises, og det teller som feil.
//                 Sifrene må stemme: «glukose-1-fosfat» er et annet stoff, ikke en skrivefeil.
//   forveksling   navnet på noe annet i samme tema: «Det er trinn 7, …», ett nytt forsøk.
//                 Navnet på noe utenfor temaet: «Det er …», ett nytt forsøk (aldri «nesten»).
//   feil          ett nytt forsøk med første bokstav som hint. Riktig med hint teller som feil.
//   vet ikke      svaret vises, og det teller som feil
//
// Koden kjenner ingen navn: alt kommer fra innholdet via målene som sendes inn.
import { allNames } from '../model/names'
import type { Name } from '../model/schema'
import { matchesName, normalizeName, spelledGreek } from './mapquiz'

/** Høyst så mange bokstaver feil for «nesten». */
export const NEAR_MAX_EDITS = 2
/** «Nesten» gjelder bare navn med minst så mange tegn (normalisert), ellers er alt «nesten». */
export const NEAR_MIN_LENGTH = 5

/** Et navn studenten kan bli bedt om å skrive i trinn 2. */
export interface NameTarget {
  /** Resultatnøkkelen (`map:name:enzyme:<id>`). */
  key: string
  target: 'enzyme' | 'metabolite'
  id: string
  name: Name
  /** Isoenzymnavnene fra innholdet (bare enzymer). */
  isozymes: readonly Name[]
  /** Trinnummeret på kartet (bare enzymer), til «Det er trinn 7, …». */
  step?: number
  /** Enzymtypen fra innholdet (bare enzymer): en transportør spørres som transportør. */
  enzymeKind?: string
}

export type NameVerdict =
  | { kind: 'empty' }
  | { kind: 'correct'; abbreviated: boolean }
  | { kind: 'isozyme'; isozyme: Name }
  | { kind: 'near' }
  | { kind: 'confusion'; other: NameTarget }
  | { kind: 'wrong' }

/** Levenshtein-avstanden mellom to tekster. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost)
    }
    previous = row
  }
  return previous[b.length]
}

/**
 * Sant når et alias ser ut som en forkortelse: det har ingen sammenhengende rekke på tre små
 * bokstaver («PFK», «CPT-1», «CAT I», «α-KGDH», «HMG-CoA»). Innholdet skiller ikke aliasene,
 * så regelen ligger her (SPEC 2.3: hele navnet må skrives for kjerneenzymer).
 */
export function looksAbbreviated(alias: string): boolean {
  return !/\p{Ll}{3}/u.test(alias.normalize('NFKD').replace(/[̀-ͯ]/g, ''))
}

/** Delene av et navn: ordene mellom mellomrom, bindestreker, skråstreker, komma og parenteser. */
export function nameParts(text: string): string[] {
  return text.split(/[\s\-‐‑–—/,:;()[\]]+/u).filter((part) => part !== '')
}

const lettersIn = (text: string) => text.match(/\p{L}/gu)?.length ?? 0

/**
 * Sant når én del av navnet er en forkortelse: minst to bokstaver, og enten to store
 * bokstaver etter hverandre («PDH», «FBPase», «II»), et siffer mellom to bokstaver («G6P»,
 * «P2ase») eller ingen rekke på tre små bokstaver («Fru», «CoA», «OH»). Én bokstav alene er en
 * stedsangivelse («D-β-…», «kompleks I», «cytokrom c»), og tall er tall.
 */
export function looksAbbreviatedPart(part: string): boolean {
  const plain = part.normalize('NFKD').replace(/[̀-ͯ]/g, '')
  if (lettersIn(plain) < 2 || !/\p{Lu}/u.test(plain)) return false
  if (/\p{Lu}{2}/u.test(plain)) return true
  if (/\p{L}\d+\p{L}/u.test(plain)) return true
  return !/\p{Ll}{3}/u.test(plain)
}

/** Delene av navnene, med små bokstaver: det som er navn, ikke forkortelse (se under). */
export function standardParts(names: readonly string[]): Set<string> {
  return new Set(names.flatMap(nameParts).map((part) => part.toLocaleLowerCase('nb')))
}

const NO_PARTS: ReadonlySet<string> = new Set()

/**
 * Sant når et alias inneholder en forkortelse som del («PDH-komplekset», «G6P-dehydrogenase»,
 * «Fru 1,6-P2ase», «FBPase-2»). En del som også står i det norske eller engelske navnet, er en
 * del av navnet («ATP» i ATP-syntase, «HMG» i HMG-CoA-reduktase). Det samme gjelder delene i
 * `standard`: de norske stoffnavnene i innholdet («CoA» i acetyl-CoA, «NADH»), fordi et stoff
 * som heter det, ikke kan skrives lenger.
 */
export function hasAbbreviatedPart(
  alias: string,
  name: Pick<Name, 'nb' | 'en'>,
  standard: ReadonlySet<string> = NO_PARTS,
): boolean {
  const own = standardParts([name.nb, name.en])
  return nameParts(alias).some((part) => {
    const lower = part.toLocaleLowerCase('nb')
    return (
      looksAbbreviatedPart(part) && !isRomanNumeral(part) && !own.has(lower) && !standard.has(lower)
    )
  })
}

/**
 * Et romertall («II», «III», «IV») er et nummer i navnet, som «kompleks I», og ikke en
 * forkortelse. Alene som hele aliaset er det likevel ikke et navn (looksAbbreviated).
 */
export function isRomanNumeral(part: string): boolean {
  return /^[IVX]+$/.test(part)
}

/**
 * Skrivemåtene som regnes som hele navnet: norsk, engelsk og aliaser uten forkortelser, verken
 * hele aliaset («PFK») eller en del av det («PDH-komplekset»). `standard`: se hasAbbreviatedPart.
 */
export function fullNames(name: Name, standard: ReadonlySet<string> = NO_PARTS): string[] {
  return [
    name.nb,
    name.en,
    ...name.aliases.filter(
      (alias) => !looksAbbreviated(alias) && !hasAbbreviatedPart(alias, name, standard),
    ),
  ]
}

const standardCache = new WeakMap<readonly NameTarget[], ReadonlySet<string>>()

/** Delene av de norske stoffnavnene blant `known` (se hasAbbreviatedPart). */
export function standardOf(known: readonly NameTarget[]): ReadonlySet<string> {
  const cached = standardCache.get(known)
  if (cached) return cached
  const parts = standardParts(
    known.filter((target) => target.target === 'metabolite').map((target) => target.name.nb),
  )
  standardCache.set(known, parts)
  return parts
}

/** Sant når svaret bare er en forkortelse (ikke samtidig hele navnet). */
function onlyAbbreviation(answer: string, name: Name, standard: ReadonlySet<string>): boolean {
  const wanted = normalizeName(answer)
  return !fullNames(name, standard).some((candidate) => normalizeName(candidate) === wanted)
}

const digitsOf = (text: string) => text.replace(/\D/g, '')

/**
 * Sant når svaret er én eller to bokstaver fra en av skrivemåtene (ikke lik noen). Sifrene må
 * være de samme: et annet tall er et annet stoff eller enzym, ikke en skrivefeil.
 */
export function isNear(answer: string, name: Name): boolean {
  const wanted = normalizeName(answer)
  if (wanted.length < NEAR_MIN_LENGTH - 1) return false
  return allNames(name).some((candidate) => {
    const norm = normalizeName(candidate)
    if (norm.length < NEAR_MIN_LENGTH) return false
    if (digitsOf(norm) !== digitsOf(wanted)) return false
    const distance = editDistance(wanted, norm)
    return distance >= 1 && distance <= NEAR_MAX_EDITS
  })
}

/**
 * Hva svaret er, rettet mot målet. `others` er de andre navnene i samme tema (stoffer og
 * enzymer langs veien), til forvekslingen. `known` er alle navnene i innholdet: et navn på
 * noe utenfor temaet er en forveksling uten trinnummer, aldri «nesten».
 */
export function checkName(
  answer: string,
  target: NameTarget,
  others: readonly NameTarget[],
  known: readonly NameTarget[] = [],
): NameVerdict {
  if (normalizeName(answer).length === 0) return { kind: 'empty' }
  if (matchesName(answer, target.name)) {
    return {
      kind: 'correct',
      abbreviated: onlyAbbreviation(answer, target.name, standardOf(known)),
    }
  }
  const isozyme = target.isozymes.find((candidate) => matchesName(answer, candidate))
  if (isozyme) return { kind: 'isozyme', isozyme }
  const other = others.find(
    (candidate) =>
      (candidate.id !== target.id || candidate.target !== target.target) &&
      matchesName(answer, candidate.name),
  )
  // Et navn på noe annet i temaet er en forveksling, ikke en skrivefeil, også når det ligner.
  if (other) return { kind: 'confusion', other }
  const outside = known.find(
    (candidate) =>
      (candidate.id !== target.id || candidate.target !== target.target) &&
      !target.isozymes.some((isozyme) => isozyme.nb === candidate.name.nb) &&
      matchesName(answer, candidate.name),
  )
  if (outside) return { kind: 'confusion', other: { ...outside, step: undefined } }
  if (isNear(answer, target.name)) return { kind: 'near' }
  return { kind: 'wrong' }
}

/** Utfallet av en oppgave i trinn 2 slik tilbakemeldingen og lagringen trenger det. */
export type OutcomeKind =
  'correct' | 'abbreviated' | 'isozyme' | 'hinted' | 'near' | 'wrong' | 'dontknow'

export interface NameOutcome {
  kind: OutcomeKind
  /** Resultatet som lagres (runde C): 1 eller 0 (SPEC 5.2). */
  score: 0 | 1
  /** Kjerneenzym, riktig bare med forkortelse og hele navnet aldri skrevet: `hard`. */
  abbreviated: boolean
  /** Hele navnet er skrevet (lagres som første dag i `full`). */
  fullName: boolean
  /** Isoenzymet som ble skrevet. */
  isozyme?: Name
}

/** Svaret etter første forsøk: enten et utfall, eller et nytt forsøk med hint. */
export type NameStep =
  | { done: true; outcome: NameOutcome }
  | { done: false; confusion: NameTarget | null }
  | { done: false; empty: true }

export interface GradeContext {
  /** 0 = første forsøk, 1 = forsøket med hint. */
  tries: 0 | 1
  /** Målet er et kjerneenzym (forkortelsen gir da `hard` til hele navnet er skrevet). */
  coreEnzyme: boolean
  /** Hele navnet er skrevet før (`full` i lagringen). */
  fullBefore: boolean
}

const WRONG = { score: 0, abbreviated: false, fullName: false } as const

/** Vurderingen av et svar etter reglene i SPEC 2.3 og 5.2. */
export function gradeName(verdict: NameVerdict, context: GradeContext): NameStep {
  switch (verdict.kind) {
    case 'empty':
      return { done: false, empty: true }
    case 'correct':
    case 'isozyme': {
      // Riktig med hint er hjelp til å lære, ikke til å bestå: teller som feil (`again`).
      if (context.tries > 0) return { done: true, outcome: { kind: 'hinted', ...WRONG } }
      if (verdict.kind === 'isozyme') {
        return {
          done: true,
          outcome: {
            kind: 'isozyme',
            score: 1,
            abbreviated: false,
            fullName: false,
            isozyme: verdict.isozyme,
          },
        }
      }
      const abbreviated = verdict.abbreviated
      return {
        done: true,
        outcome: {
          kind: abbreviated ? 'abbreviated' : 'correct',
          score: 1,
          abbreviated: abbreviated && context.coreEnzyme && !context.fullBefore,
          fullName: !abbreviated,
        },
      }
    }
    case 'near':
      return { done: true, outcome: { kind: 'near', ...WRONG } }
    case 'confusion':
    case 'wrong':
      if (context.tries > 0) return { done: true, outcome: { kind: 'wrong', ...WRONG } }
      return { done: false, confusion: verdict.kind === 'confusion' ? verdict.other : null }
  }
}

/** «Vet ikke»: svaret vises, og det teller som feil. */
export function dontKnow(): NameOutcome {
  return { kind: 'dontknow', ...WRONG }
}

/** Runde A: klikket traff (eller ikke) etter `tries` bom. To bom er feil. */
export function gradeClick(hit: boolean, tries: 0 | 1): NameStep {
  if (hit) {
    return tries === 0
      ? { done: true, outcome: { kind: 'correct', score: 1, abbreviated: false, fullName: false } }
      : { done: true, outcome: { kind: 'hinted', ...WRONG } }
  }
  if (tries === 0) return { done: false, confusion: null }
  return { done: true, outcome: { kind: 'wrong', ...WRONG } }
}

/**
 * Første bokstav i det norske navnet, til hintet. En gresk bokstav gis skrevet ut («alfa»),
 * fordi den skrives slik på et vanlig tastatur.
 */
export function hintLetter(name: Name): string {
  const first = [...name.nb.trim()][0] ?? ''
  return spelledGreek(first) ?? first
}
