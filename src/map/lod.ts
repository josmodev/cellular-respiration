// Zoomnivåer (semantisk zoom) og skalaen tegn og tekst holdes i.
// Rene funksjoner, så hysteresen kan enhetstestes.
import type { ArrowStep } from '../derive/arrows'
import { STRUCTURE } from '../derive/layout'
import {
  STRUCTURE_FULL_PHOSPHATE_SIZE,
  STRUCTURE_MIN_SIZE,
  structureDetail,
} from '../structure/geometry'

/** far = hele cellen, mid = én vei, near = enkeltreaksjoner, atom = strukturformler. */
export type Lod = 'far' | 'mid' | 'near' | 'atom'

/** Nivåene fra grovest til finest. */
export const LODS: readonly Lod[] = ['far', 'mid', 'near', 'atom']

/**
 * Grensene i zoomskala k. Hvert par er [gå ned til grovere nivå, gå opp til finere nivå].
 * Mellom de to tallene beholdes nivået man kom fra, slik at kartet ikke blinker når
 * man står på en grense.
 *
 * Grensen til «atom» følger av tegnestørrelsen: strukturformlene er tegnet i
 * verdensenheter, og under STRUCTURE_MIN_SIZE piksler per binding er de ikke lesbare.
 * De kommer frem når alle atomene i en fosfatgruppe kan tegnes.
 */
export const LOD_LIMITS = {
  farMid: [0.19, 0.215],
  midNear: [0.7, 0.8],
  nearAtom: [STRUCTURE_MIN_SIZE / STRUCTURE.bond, STRUCTURE_FULL_PHOSPHATE_SIZE / STRUCTURE.bond],
} as const

/** Grensene i samme rekkefølge som nivåene: LOD_STEPS[i] skiller LODS[i] og LODS[i + 1]. */
const LOD_STEPS: readonly (readonly [number, number])[] = [
  LOD_LIMITS.farMid,
  LOD_LIMITS.midNear,
  LOD_LIMITS.nearAtom,
]

export const MIN_ZOOM = 0.04

/** Piksler per binding når man har zoomet helt inn: alt i tegningene er lesbart, også karbonnumrene. */
export const STRUCTURE_MAX_SIZE = 32

/**
 * Lenger inn enn dette går det ikke. Helt inne er en binding STRUCTURE_MAX_SIZE piksler,
 * og to stasjoner med hver sin strukturformel får fortsatt plass i samme vindu, slik at
 * substrat og produkt kan sammenlignes.
 */
export const MAX_ZOOM = STRUCTURE_MAX_SIZE / STRUCTURE.bond

/**
 * Minste skala «Strukturformler»-knappen zoomer til: så vidt inne på innerste nivå, med
 * fosfatgruppene tegnet fullt ut. Brukes når tegningene til et trinn ikke får plass i
 * vinduet lenger inne (spaltingen har tre).
 */
export const STRUCTURES_MIN_K = LOD_LIMITS.nearAtom[1] * 1.01

export function nextLod(previous: Lod, k: number): Lod {
  let level = LODS.indexOf(previous)
  while (level < LOD_STEPS.length && k > LOD_STEPS[level][1]) level += 1
  while (level > 0 && k < LOD_STEPS[level - 1][0]) level -= 1
  return LODS[level]
}

/** Nivået et kart som åpnes rett på skala k skal starte i. */
export function initialLod(k: number): Lod {
  return nextLod('mid', k)
}

/**
 * Skalaen der tegn og tekst slutter å følge med ut (de krymper når man zoomer lenger ut).
 * Ligger like over grensen til nivået «celle», slik at teksten har full størrelse i
 * hele nivået «vei», også når kartet er tilpasset en liten skjerm.
 */
export const LABEL_MIN_K = 0.23
/** Skalaen der de begynner å vokse igjen når man zoomer langt inn. */
export const LABEL_MAX_K = 1.4

/** Største etikettskala i nivået «vei». */
export const MID_LABEL_SCALE = 1 / LABEL_MIN_K
/** Største etikettskala i nivået «reaksjon» (på hysteresens nedre grense). */
export const NEAR_LABEL_SCALE = 1 / LOD_LIMITS.midNear[0]

/**
 * Verdensenheter per etikettenhet ved zoomskala k. Mellom LABEL_MIN_K og LABEL_MAX_K
 * er tegn og tekst like store på skjermen uansett zoom. Lenger ut krymper de med
 * kartet, og lenger inn vokser de forsiktig.
 */
export function labelScale(k: number): number {
  if (k <= LABEL_MIN_K) return 1 / LABEL_MIN_K
  if (k <= LABEL_MAX_K) return 1 / k
  return Math.sqrt(k / LABEL_MAX_K) / k
}

/**
 * Skalaen for kompartmentnavnene: fast skjermstørrelse. De krymper når hele verden er
 * zoomet så langt ut at navnene ellers ville gå i hverandre (smal skjerm), og vokser
 * litt når man zoomer langt inn.
 */
export function compartmentScale(k: number): number {
  return k <= 1 ? 1 / Math.max(k, 0.09) : Math.sqrt(k) / k
}

/** Største etikettskala i nivået «atom» (på hysteresens nedre grense). */
export const ATOM_LABEL_SCALE = labelScale(LOD_LIMITS.nearAtom[0])
/** Minste etikettskala i nivået «atom» (zoomet helt inn). */
export const ATOM_MIN_LABEL_SCALE = labelScale(MAX_ZOOM)

/* ---------- membranene i celletegningen ---------- */

/** Tallene fra `membrane` i layout/cell.yaml som bestemmer båndets tykkelse. */
export interface MembraneBand {
  thickness: number
  thin: number
  minPx: number
}

const DEFAULT_BAND: MembraneBand = { thickness: 28, thin: 12, minPx: 1.7 }

/** Glatt overgang fra 0 til 1 mens x går fra 0 til 1. */
function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/**
 * Skalaen der membranbåndet begynner å vokse, og skalaen der kjernen begynner å komme
 * frem. Begge er ferdige ved LOD_LIMITS.midNear[0], slik at båndet har full tykkelse i
 * hele nivået «reaksjon», også i hysteresen, og ingenting hopper når nivået skifter.
 */
const BAND_GROWS_FROM = 0.3
const CORE_GROWS_FROM = 0.4

/**
 * Membranbåndets tykkelse i verdensenheter ved zoomskala k. Langt ute er båndet tynt
 * (thin), men aldri under minPx piksler på skjermen. Så vokser det jevnt til full tykkelse.
 */
export function membraneWidth(k: number, m: MembraneBand = DEFAULT_BAND): number {
  const thin = Math.min(m.thickness, Math.max(m.thin, m.minPx / k))
  const full = LOD_LIMITS.midNear[0]
  const t = smoothstep((k - BAND_GROWS_FROM) / (full - BAND_GROWS_FROM))
  return thin + (m.thickness - thin) * t
}

/**
 * Bredden på den lyse (hydrofobe) kjernen i båndet. Null til k = 0,4, slik at alle
 * membraner er én hel strek mens man sammenligner organeller. Deretter vokser den frem,
 * og fra k = 0,7 er membranen to tynne, mørke hodelag med lyst mellom.
 */
export function membraneCore(k: number, m: MembraneBand = DEFAULT_BAND): number {
  const full = LOD_LIMITS.midNear[0]
  return membraneWidth(k, m) * 0.66 * smoothstep((k - CORE_GROWS_FROM) / (full - CORE_GROWS_FROM))
}

/** Under denne skalaen (hele cellen på en smal skjerm) skjules de minst viktige organellnavnene. */
export const TINY_K = 0.1

/**
 * Største synsfelt, i kvadrat-verdensenheter, lipidlaget tegnes for. Antall lipider på
 * skjermen følger arealet som vises, ikke zoomskalaen: på det tetteste stedet (cristae)
 * ligger det rundt 6500 lipider per million kvadratenheter. Et vindu på 1440 × 900 er
 * under grensen i hele nivået «atom». I et større vindu vises det tofargede båndet litt
 * lenger inn, og lipidene kommer når utsnittet er lite nok til å tegnes uten hakking.
 */
export const LIPID_MAX_AREA = 1.3e6

/** Slakk i grensen når lipidene allerede vises, så laget ikke blinker på grensen. */
const LIPID_HYSTERESIS = 1.1

/**
 * Skal de enkelte lipidene tegnes? Bare på innerste nivå, og bare når utsnittet
 * (w × h piksler ved skala k) er lite nok. `previous` er svaret fra forrige bilde.
 */
export function lipidsShown(previous: boolean, lod: Lod, k: number, w: number, h: number): boolean {
  if (lod !== 'atom' || w <= 0 || h <= 0) return false
  return (w / k) * (h / k) <= LIPID_MAX_AREA * (previous ? LIPID_HYSTERESIS : 1)
}

/* ---------- pilenes størrelsestrinn ---------- */

/**
 * I den ytterste delen av nivået «vei» står stasjonene tett på skjermen. Under denne
 * skalaen tegnes pilene på det minste trinnet («compact»): [ned, opp], med samme slags
 * hysterese som zoomnivåene. Over grensen går trinnummeret ved siden av sporet klar av
 * mothakene på de større hodene, også på et dobbeltspor.
 */
export const COMPACT_LIMIT = [0.34, 0.36] as const

/**
 * Trinnet pilene tegnes i (src/derive/arrows.ts). Nivåene «reaksjon» og «atom» har hvert
 * sitt trinn. Nivået «vei» har to, og mellom de to grensene beholdes det man kom fra.
 * I nivået «celle» tegnes ingen pilhoder, så der spiller trinnet ingen rolle.
 */
export function nextArrowStep(previous: ArrowStep, lod: Lod, k: number): ArrowStep {
  if (lod === 'atom') return 'atom'
  if (lod === 'near') return 'near'
  if (k < COMPACT_LIMIT[0]) return 'compact'
  if (k > COMPACT_LIMIT[1]) return 'mid'
  return previous === 'compact' ? 'compact' : 'mid'
}

/**
 * Nivået og piltrinnet kartet lander i etter en tilpasning til vinduet (goTo i
 * MapCanvas.svelte). I overgangen mellom to nivåer regnes nivået som om man kom innenfra
 * (`inside`: veiene med stasjoner og navn) eller utenfra (`outside`: hele cellen).
 * Piltrinnet følger alltid med nivået: lander man på nivået «vei» etter å ha stått på
 * «reaksjon», skal ikke pilene stå igjen i størrelsen for «reaksjon».
 */
export function landedLevel(
  settle: 'inside' | 'outside',
  previousStep: ArrowStep,
  k: number,
): { lod: Lod; step: ArrowStep } {
  const lod = nextLod(settle === 'inside' ? 'mid' : 'far', k)
  return { lod, step: nextArrowStep(previousStep, lod, k) }
}

/** Trinnet et kart som åpnes rett på skala k skal starte i. */
export function initialArrowStep(lod: Lod, k: number): ArrowStep {
  return nextArrowStep(k < (COMPACT_LIMIT[0] + COMPACT_LIMIT[1]) / 2 ? 'compact' : 'mid', lod, k)
}

/**
 * En typisk etikettskala for hvert trinn (midt mellom ytterpunktene). Brukes til å sikte
 * pilhoder som står i enden av en buet bane: hodet legges langs korden over den delen av
 * banen det dekker, og korden regnes ut for denne skalaen.
 */
export const STEP_LABEL_SCALE: Record<ArrowStep, number> = {
  compact: (labelScale(LABEL_MIN_K) + labelScale(COMPACT_LIMIT[1])) / 2,
  mid: (labelScale(COMPACT_LIMIT[0]) + labelScale(LOD_LIMITS.midNear[1])) / 2,
  near: (labelScale(LOD_LIMITS.midNear[0]) + labelScale(LOD_LIMITS.nearAtom[1])) / 2,
  atom: (labelScale(LOD_LIMITS.nearAtom[0]) + labelScale(MAX_ZOOM)) / 2,
}

/* ---------- detaljer i strukturformlene ---------- */

/** Hvor mye av en strukturformel som tegnes ved gjeldende zoom. */
export interface StructureLod {
  /** Fosfatgrupper tegnes forkortet (for smått til å tegne alle atomene). */
  compactPhosphate: boolean
  /** Karbonnumrene er store nok til å leses. */
  showNumbers: boolean
}

/** Piksler per binding på skjermen ved zoomskala k. */
export function structurePixels(k: number): number {
  return k * STRUCTURE.bond
}

/** Så mye lenger ut holder en detalj seg når man zoomer ut igjen (hysterese). */
const STRUCTURE_HOLD = 1.05

/**
 * Detaljnivået i strukturformlene, med grensene fra structureDetail(). På vei inn kommer
 * en detalj på grensen. På vei ut blir den stående litt lenger, slik at tegningene ikke
 * blinker mellom to varianter når man står på en grense.
 */
export function nextStructureLod(previous: StructureLod, k: number): StructureLod {
  const px = structurePixels(k)
  const fresh = structureDetail(px)
  const held = structureDetail(px * STRUCTURE_HOLD)
  return {
    compactPhosphate: previous.compactPhosphate ? fresh.compactPhosphate : held.compactPhosphate,
    showNumbers: previous.showNumbers ? held.showNumbers : fresh.showNumbers,
  }
}

/** Detaljnivået et kart som åpnes rett på skala k skal starte i. */
export function initialStructureLod(k: number): StructureLod {
  const { compactPhosphate, showNumbers } = structureDetail(structurePixels(k))
  return { compactPhosphate, showNumbers }
}

/* ---------- navnetrinnene i nivået «celle» ---------- */

/** Navnetrinnet i nivået «celle»: 0 telefon, 1 lite vindu, 2 1280 × 720, 3 1440 × 900. */
export type NameTierValue = 0 | 1 | 2 | 3

/** Grensene i zoomskala k mellom trinn 0–1, 1–2 og 2–3. */
export const NAME_TIER_LIMITS = [0.085, 0.1, 0.125] as const

/**
 * En typisk skala for hvert trinn: hele cellen på en telefon, i et lite vindu, på 1280 × 720
 * og på 1440 × 900. Navnene plasseres og kontrolleres for overlapp ved disse skalaene
 * (src/derive/far.ts).
 */
export const NAME_TIER_SCALES = [0.055, 0.09, 0.11, 0.137] as const

/**
 * Den minste skalaen nivået «celle» vises i i praksis: hele cellen på en telefon som er
 * 390 piksler bred (fitWorld i MapCanvas gir 0,0514).
 */
export const PHONE_MIN_K = 0.05

/**
 * Skalaene hvert trinn kontrolleres ved: nedre grense, den typiske skalaen og like under
 * øvre grense (for trinn 3: grensen til nivået «vei», med hysteresen). Et navn får en plass
 * på trinnet bare når plassen er ledig ved alle tre: navnene har fast størrelse på skjermen
 * og tar mest plass i verden ved den minste skalaen.
 */
export const NAME_TIER_CHECKS: readonly (readonly number[])[] = [
  [PHONE_MIN_K, NAME_TIER_SCALES[0], NAME_TIER_LIMITS[0] - 1e-4],
  [NAME_TIER_LIMITS[0], NAME_TIER_SCALES[1], NAME_TIER_LIMITS[1] - 1e-4],
  [NAME_TIER_LIMITS[1], NAME_TIER_SCALES[2], NAME_TIER_LIMITS[2] - 1e-4],
  [NAME_TIER_LIMITS[2], NAME_TIER_SCALES[3], LOD_LIMITS.farMid[1]],
]

/** Navnetrinnet ved zoomskala k. Trinnene gjelder bare i nivået «celle». */
export function nameTier(k: number): NameTierValue {
  if (k < NAME_TIER_LIMITS[0]) return 0
  if (k < NAME_TIER_LIMITS[1]) return 1
  if (k < NAME_TIER_LIMITS[2]) return 2
  return 3
}
