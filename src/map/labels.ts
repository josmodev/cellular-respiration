// Tekstene som står på selve kartet, bygget fra innholdet. Egen modul uten Svelte, slik
// at layouttesten kan regne på nøyaktig de samme tekstene som kartet tegner.
import type { Graph } from '../model/graph'
import { shortName } from '../model/names'
import type { Enzyme, Metabolite, Participant, Regulation } from '../model/schema'
import { type BlockRing, GLYPH, type PlacedEdge, textWidth } from '../derive/layout'
import { NEAR_LABEL_SCALE } from './lod'
import { formatCoefficient } from './nb'

/** Stasjonsnavnet: norsk navn, og forkortelsen som vises i tillegg på nærmeste nivå. */
export function stationTexts(metabolite: Metabolite): { name: string; abbr: string | null } {
  const { nb, abbr } = metabolite.name
  return { name: nb, abbr: abbr && abbr !== nb ? abbr : null }
}

/** Bredden på stasjonsnavnet i etikettenheter, med eller uten forkortelsen. */
export function stationTextWidth(metabolite: Metabolite, withAbbr: boolean): number {
  const { name, abbr } = stationTexts(metabolite)
  const base = textWidth(name, GLYPH.stationFont)
  return withAbbr && abbr ? base + 6 + textWidth(abbr, GLYPH.abbrFont) : base
}

/** Enzymnavnet på kartet: forkortelsen øverst og det norske navnet under, eller bare navnet. */
export function enzymeLines(enzyme: Enzyme): string[] {
  const short = shortName(enzyme.name)
  return short === enzyme.name.nb ? [short] : [short, enzyme.name.nb]
}

export function enzymeLineWidths(lines: readonly string[]): number[] {
  return lines.map((line, i) => textWidth(line, i === 0 ? GLYPH.enzymeFont : GLYPH.enzymeSubFont))
}

/** «NAD⁺ + Pᵢ»: sidestoffene på én side av en reaksjon, med korte navn. */
export function participantsText(graph: Graph, participants: readonly Participant[]): string {
  return participants
    .map((p) => {
      const metabolite = graph.metabolites.get(p.m)
      return `${formatCoefficient(p.n)}${metabolite ? shortName(metabolite.name) : p.m}`
    })
    .join(' + ')
}

/** Ett sidestoff i teksten ved en kofaktorbue: «2 ATP» med metabolitten det står for. */
export interface CofactorPart {
  /** Metabolitt-id. Et klikk på navnet åpner den i detaljpanelet. */
  id: string
  /** Teksten på kartet: koeffisient og kort navn. */
  text: string
  /** Fullt navn, til skjermlesere. */
  full: string
}

/**
 * Sidestoffene på én side av en reaksjon, ett for ett. Satt sammen med « + » gir tekstene
 * det samme som participantsText(), så boksene layouttestene regner med, stemmer.
 */
export function participantParts(
  graph: Graph,
  participants: readonly Participant[],
): CofactorPart[] {
  return participants.map((p) => {
    const metabolite = graph.metabolites.get(p.m)
    return {
      id: p.m,
      text: `${formatCoefficient(p.n)}${metabolite ? shortName(metabolite.name) : p.m}`,
      full: metabolite ? metabolite.name.nb : p.m,
    }
  })
}

/** Navnet på regulatoren i et reguleringsmerke. */
export function chipLabel(graph: Graph, regulation: Regulation): string {
  const metabolite = graph.metabolites.get(regulation.by)
  return metabolite ? shortName(metabolite.name) : regulation.by
}

/**
 * Anslått bredde på teksten i et reguleringsmerke. Merkene er korte, og en fast bredde
 * per tegn (textWidth) bommer da synlig: «NADH» ble for trangt og «sitrat» fikk en tom
 * hale. Her regnes store bokstaver og tall bredere enn små, og smale tegn smalere.
 */
export function chipTextWidth(label: string): number {
  let units = 0
  for (const char of label) {
    if (/[ilj.,:;'’‑-]/.test(char)) units += 0.3
    else if (/[frt ⁺⁻²³¹⁰₀-₉ᵢ]/.test(char)) units += 0.4
    else if (/[mwMW]/.test(char)) units += 0.88
    else if (/[A-ZÆØÅΑ-Ω]/.test(char)) units += 0.74
    else if (/[0-9α-ω]/.test(char)) units += 0.64
    else units += 0.58
  }
  return units * GLYPH.chipFont
}

/** Bredden på et reguleringsmerke: skiven med tegnet (+ eller ⊣), teksten og luft. */
export function chipWidth(label: string): number {
  return Math.ceil(chipTextWidth(label)) + GLYPH.chipTextX + 9
}

/**
 * Ringen en kant ligger på, slik enzymeBlock() vil ha den, eller undefined for en kant
 * utenfor en ring. Radien regnes om til etikettenheter på nivået «reaksjon» der
 * etikettene er størst: får blokken plass der, får den plass lenger inne også.
 */
export function blockRing(
  edge: Pick<PlacedEdge, 'ring' | 'mid' | 'normal'>,
): BlockRing | undefined {
  if (!edge.ring) return undefined
  const inward =
    (edge.ring.x - edge.mid.x) * edge.normal.x + (edge.ring.y - edge.mid.y) * edge.normal.y
  return { radius: edge.ring.r / NEAR_LABEL_SCALE, inside: inward > 0 }
}
