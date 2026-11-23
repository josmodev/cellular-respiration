// Tekstene som står på selve kartet, bygget fra innholdet. Egen modul uten Svelte, slik
// at layouttesten kan regne på nøyaktig de samme tekstene som kartet tegner.
import type { Graph } from '../model/graph'
import { shortName } from '../model/names'
import type { Enzyme, Metabolite, Participant, Regulation } from '../model/schema'
import { type BlockRing, GLYPH, isStraight, type PlacedEdge, textWidth } from '../derive/layout'
import { NEAR_LABEL_SCALE } from './lod'
import { formatCoefficient, tissueLabel } from './nb'

/**
 * Stasjonsnavnet: norsk navn, og forkortelsen som vises i tillegg på nærmeste nivå. Med
 * `short` (satt i layouten) står forkortelsen alene, der det er trangt og forkortelsen er
 * det figurene bruker (QH₂, O₂). Med `short: mid` gjelder det bare i nivået «vei»
 * (`level`): uten nivå, eller fra «reaksjon» og innover, står navnet som ellers.
 */
export function stationTexts(
  metabolite: Metabolite,
  short: boolean | 'mid' = false,
  level?: 'far' | 'mid' | 'near' | 'atom',
): { name: string; abbr: string | null } {
  const { nb, abbr } = metabolite.name
  if (short === true || (short === 'mid' && (level === 'mid' || level === 'far'))) {
    return { name: abbr ?? nb, abbr: null }
  }
  return { name: nb, abbr: abbr && abbr !== nb ? abbr : null }
}

/**
 * Det som står ved stasjonen i nivået «vei» i stedet for navnet (`short: mid`), eller null
 * når det er navnet selv.
 */
export function stationMidName(
  metabolite: Metabolite,
  short: boolean | 'mid' = false,
): string | null {
  if (short !== 'mid') return null
  return metabolite.name.abbr ?? null
}

/** Bredden på stasjonsnavnet i etikettenheter, med eller uten forkortelsen. */
export function stationTextWidth(
  metabolite: Metabolite,
  withAbbr: boolean,
  short: boolean | 'mid' = false,
): number {
  const { name, abbr } = stationTexts(metabolite, short)
  const base = textWidth(name, GLYPH.stationFont)
  return withAbbr && abbr ? base + 6 + textWidth(abbr, GLYPH.abbrFont) : base
}

/** Navn uten forkortelse brytes over flere linjer når de er så lange, og linjene blir så lange. */
const WRAP_FROM = 25
const WRAP_LINE = 21

/**
 * Bryter et langt enzymnavn ved mellomrom og etter bindestrek («cytosolisk» /
 * «glyserol-3-fosfat-» / «dehydrogenase»). Korte navn står på én linje.
 */
export function wrapEnzymeName(name: string): string[] {
  if ([...name].length < WRAP_FROM) return [name]
  const pieces: { text: string; space: boolean }[] = []
  for (const word of name.split(/\s+/).filter((w) => w.length > 0)) {
    // Korte biter («3-») følger biten foran, så et tall ikke blir stående alene.
    const merged: string[] = []
    for (const part of word.split(/(?<=-)/)) {
      if (merged.length > 0 && part.length < 4) merged[merged.length - 1] += part
      else merged.push(part)
    }
    merged.forEach((text, i) => pieces.push({ text, space: i === 0 }))
  }
  const lines: string[] = []
  for (const piece of pieces) {
    const current = lines[lines.length - 1]
    const joined =
      current === undefined ? piece.text : current + (piece.space ? ' ' : '') + piece.text
    if (current !== undefined && [...joined].length <= WRAP_LINE) lines[lines.length - 1] = joined
    else lines.push(piece.text)
  }
  return lines
}

/**
 * Enzymnavnet på kartet: forkortelsen øverst og det norske navnet under, eller bare navnet
 * (brutt over flere linjer når det er langt). `name` er hvor mange av linjene som er selve
 * navnet og skrives med navnets skrift. Resten er undertekst.
 */
export function enzymeText(enzyme: Enzyme): { lines: string[]; name: number } {
  const short = shortName(enzyme.name)
  if (short !== enzyme.name.nb) return { lines: [short, enzyme.name.nb], name: 1 }
  const lines = wrapEnzymeName(short)
  return { lines, name: lines.length }
}

/** Tallene 0–9 som senket skrift (C₅). */
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉'

/**
 * Karbonregnskapet for et trinn, «C₅ + C₅ ⇌ C₃ + C₇», regnet ut fra `carbons` på
 * hovedstoffene i den retningen veien kjører trinnet. Null når et hovedstoff mangler tallet.
 */
export function carbonLine(
  graph: Graph,
  step: { reaction: { reversible: boolean }; substrates: Participant[]; products: Participant[] },
): string | null {
  const side = (participants: readonly Participant[]) => {
    const parts: string[] = []
    for (const p of participants) {
      const carbons = graph.metabolites.get(p.m)?.carbons
      if (carbons === undefined) return null
      const c = `C${[...String(carbons)].map((d) => SUBSCRIPT[Number(d)]).join('')}`
      parts.push(`${formatCoefficient(p.n)}${c}`)
    }
    return parts.join(' + ')
  }
  const used = side(step.substrates)
  const made = side(step.products)
  if (!used || !made) return null
  return `${used} ${step.reaction.reversible ? '⇌' : '→'} ${made}`
}

/**
 * Linjene i enzymblokken ved et trinn: enzymets navn (enzymeText), aktiviteten når
 * reaksjonen oppgir den (`activity`: avgreningsenzymet gjør to trinn), og karbonregnskapet
 * som en linje til under når layouten ber om det (`carbons`). `name` er antall navnelinjer.
 */
export function blockLines(
  graph: Graph,
  edge: Pick<PlacedEdge, 'carbons'>,
  step: {
    enzyme: Enzyme | null
    reaction: { reversible: boolean; activity?: string }
    substrates: Participant[]
    products: Participant[]
  },
): { lines: string[]; name: number } {
  if (!step.enzyme) return { lines: [], name: 0 }
  const text = enzymeText(step.enzyme)
  const activity = step.reaction.activity ? [step.reaction.activity] : []
  const carbons = edge.carbons ? carbonLine(graph, step) : null
  const extra = [...activity, ...(carbons ? [carbons] : [])]
  return extra.length > 0 ? { lines: [...text.lines, ...extra], name: text.name } : text
}

/**
 * Teksten delt i biter, med tall i senket skrift (₀–₉) som egne biter med vanlige sifre, så
 * kartet kan tegne dem som senket skrift i en størrelse som kan leses (C₅ i karbonregnskapet).
 */
export function subscriptParts(text: string): { text: string; sub: boolean }[] {
  const parts: { text: string; sub: boolean }[] = []
  for (const char of text) {
    const digit = SUBSCRIPT.indexOf(char)
    const sub = digit >= 0
    const shown = sub ? String(digit) : char
    const last = parts[parts.length - 1]
    if (last && last.sub === sub) last.text += shown
    else parts.push({ text: shown, sub })
  }
  return parts
}

/** Linjene fra enzymeText(). */
export function enzymeLines(enzyme: Enzyme): string[] {
  return enzymeText(enzyme).lines
}

/** Bredden på hver linje. De første `nameLines` linjene er navnet, resten undertekst. */
export function enzymeLineWidths(lines: readonly string[], nameLines = 1): number[] {
  return lines.map((line, i) =>
    textWidth(line, i < nameLines ? GLYPH.enzymeFont : GLYPH.enzymeSubFont),
  )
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
  const name = metabolite ? shortName(metabolite.name) : regulation.by
  // Kartet tegner én celletype (`tissue` i layout/world.yaml). En regulering som bare gjelder
  // i andre vev (AMP på glykogenfosforylase i muskel), får vevet i parentes.
  const here = graph.layout.world?.tissue
  const tissues = regulation.tissues
  if (here === undefined || tissues === undefined || tissues.includes(here)) return name
  return `${name} (${tissues.map(tissueLabel).join(', ')})`
}

/**
 * Tabellen i chipTextWidth() ble målt mot systemfonten. Kartets tekst står nå i Source
 * Sans 3 (SPEC trinn 8a), som er smalere: målt tekst / tabell ca. 0,92 i median og høyst
 * 1,0. Faktoren gir merkene omtrent samme luft til høyre som før.
 */
const CHIP_TEXT_SCALE = 0.95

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
  return units * GLYPH.chipFont * CHIP_TEXT_SCALE
}

/** Bredden på et reguleringsmerke: skiven med tegnet (+ eller ⊣), teksten og luft. */
export function chipWidth(label: string): number {
  return Math.ceil(chipTextWidth(label)) + GLYPH.chipTextX + 9
}

/**
 * Så skrått (sinus til vinkelen fra nærmeste akse) må en rett kant stå før enzymnavnet
 * skyves ut langs normalen: ca. 17°.
 */
const SKEW_FROM = 0.3

/**
 * Ringen en kant ligger på, slik enzymeBlock() vil ha den, eller undefined for en kant
 * utenfor en ring. Radien regnes om til etikettenheter på nivået «reaksjon» der
 * etikettene er størst: får blokken plass der, får den plass lenger inne også.
 */
export function blockRing(
  edge: Pick<PlacedEdge, 'ring' | 'mid' | 'normal'> & Partial<Pick<PlacedEdge, 'd' | 'protein'>>,
): BlockRing | undefined {
  // En rett kant som står på skrå: blokken skyves rett ut langs normalen til hjørnet går
  // klar av sporet, som på en ring uten krumning.
  if (!edge.ring && !edge.protein && edge.d !== undefined && isStraight(edge.d)) {
    const skew = Math.min(Math.abs(edge.normal.x), Math.abs(edge.normal.y))
    return skew > SKEW_FROM ? { radius: Infinity, inside: false } : undefined
  }
  if (!edge.ring) return undefined
  const inward =
    (edge.ring.x - edge.mid.x) * edge.normal.x + (edge.ring.y - edge.mid.y) * edge.normal.y
  return { radius: edge.ring.r / NEAR_LABEL_SCALE, inside: inward > 0 }
}
