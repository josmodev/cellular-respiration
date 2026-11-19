// Tegnene for proteiner som sitter i en membran og tegnes av en vei: respirasjonskompleksene,
// ATP-syntasen og transportørene. Bare former og mål, ingen navn og ingen biokjemi: hvilket
// enzym som får hvilket tegn, står i layoutfilen (`edges.<reaksjon>.protein`), og alt som
// skrives ved tegnet (navn, protontall), kommer fra innholdet.
//
// Formene står i en lokal ramme, som proteinene i celletegningen (src/cell/build.ts):
// x langs membranen, y tvers gjennom den, +y UT av formen membranen omslutter (for den
// indre mitokondriemembranen: mot intermembranrommet, −y er matriks). Membranen dekker y
// fra −14 til 14 (GLYPH_THICKNESS). Er membranen i layout/cell.yaml tykkere eller tynnere,
// skaleres rammen med, så tegnet alltid spenner over membranen.
//
// Tegnene er tegnet i verdensenheter og vokser med kartet, slik membranen gjør. Størrelsene
// følger omtrent de virkelige forholdene mellom proteinene og et lipidlag på 5 nm.
import type { ProteinGlyph } from '../model/schema'
import type { GlyphShape } from './build'

/** En bane tvers gjennom tegnet, der noe fraktes over membranen (H⁺ i en protonpumpe). */
export interface GlyphLane {
  /** Der banen står langs membranen. */
  x: number
  /** Hvor langt enden står fra midten av membranen på innsiden (−y) og utsiden (+y). */
  inside: number
  outside: number
}

export interface ProteinGlyphDef {
  /** Halv bredde i membranen, der lipidene utelates. 0 = proteinet går ikke gjennom membranen. */
  half: number
  shapes: GlyphShape[]
  /** Omsluttende boks i den lokale rammen: [x1, y1, x2, y2]. */
  box: readonly [number, number, number, number]
  /**
   * Boksene tegnet faktisk fyller, i den lokale rammen: en L-form eller et hode på en stilk
   * fyller ikke hele den omsluttende boksen. Brukes til å sjekke at ingenting annet står
   * oppå tegnet.
   */
  parts: readonly (readonly [number, number, number, number])[]
  /** Banene for det som fraktes tvers gjennom, i den rekkefølgen de tas i bruk. */
  lanes: readonly GlyphLane[]
  /** Der merket (romertallet) står, og skriftstørrelsen, i den lokale rammen. */
  mark: { x: number; y: number; size: number }
}

const rrect = (x: number, y: number, w: number, h: number, r: number): string =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
const ellipse = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`

export const PROTEIN_GLYPHS: Record<ProteinGlyph, ProteinGlyphDef> = {
  // Kompleks I: L-form. Membranarmen ligger i membranen, og den perifere armen stikker
  // ned i matriks i den ene enden (der NADH bindes). Sporet går opp gjennom den perifere
  // armen (x = −60) og ut i enden av membranarmen.
  'complex-i': {
    half: 90,
    shapes: [
      {
        d:
          'M-78 30H78A12 12 0 0 0 90 18V-18A12 12 0 0 0 78 -30H-30V-126' +
          'A24 24 0 0 0 -54 -150H-66A24 24 0 0 0 -90 -126V18A12 12 0 0 0 -78 30Z',
      },
    ],
    box: [-90, -150, 90, 30],
    parts: [
      [-90, -30, 90, 30],
      [-90, -150, -30, -30],
    ],
    lanes: [{ x: 22, inside: 82, outside: 88 }],
    mark: { x: 58, y: 0, size: 36 },
  },
  // Kompleks II: sitter på matrikssiden, inntil det indre bladet. Går ikke gjennom
  // membranen, og har ingen bane tvers gjennom.
  'complex-ii': {
    half: 0,
    shapes: [{ d: rrect(-26, -56, 52, 42, 9) }, { d: ellipse(0, -104, 50, 54) }],
    box: [-50, -158, 50, -14],
    parts: [
      [-26, -56, 26, -14],
      [-50, -158, 50, -50],
    ],
    lanes: [],
    mark: { x: 0, y: -104, size: 34 },
  },
  // Kompleks III: stikker ut på begge sider, mest i matriks. Sporet kommer inn i membranen
  // (y = 0) og går ut på utsiden (y = 40), der cytokrom c ligger.
  'complex-iii': {
    half: 52,
    shapes: [
      {
        d:
          'M-36 72H36A16 16 0 0 0 52 56V-68A22 22 0 0 0 30 -90H-30A22 22 0 0 0 -52 -68V56' +
          'A16 16 0 0 0 -36 72Z',
      },
    ],
    box: [-52, -90, 52, 72],
    parts: [[-52, -90, 52, 72]],
    lanes: [{ x: 22, inside: 132, outside: 120 }],
    mark: { x: -16, y: -46, size: 32 },
  },
  // Kompleks IV. Sporet kommer inn på utsiden (y = 40) og går ned gjennom komplekset i
  // x = −20.
  'complex-iv': {
    half: 50,
    shapes: [{ d: rrect(-50, -72, 100, 144, 18) }],
    box: [-50, -72, 50, 72],
    parts: [[-50, -72, 50, 72]],
    lanes: [{ x: 28, inside: 114, outside: 120 }],
    mark: { x: -15, y: -42, size: 32 },
  },
  // ATP-syntase: F0 i membranen, stilk og hode (F1) inne i matriks, og stator på siden.
  // Hodet har sentrum i y = −136: der går sporet for ADP + fosfat → ATP gjennom.
  'atp-synthase': {
    half: 40,
    shapes: [
      { d: rrect(-40, -26, 80, 52, 12) },
      { d: rrect(-8, -86, 16, 62, 3) },
      { d: ellipse(0, -136, 56, 52) },
      { d: 'M40 -6H63V-136H56', cls: 'arm' },
    ],
    box: [-56, -188, 66, 26],
    parts: [
      [-40, -26, 40, 26],
      [-8, -86, 8, -26],
      [-56, -188, 56, -84],
      [56, -136, 66, -6],
    ],
    lanes: [{ x: -24, inside: 72, outside: 86 }],
    mark: { x: 0, y: -136, size: 26 },
  },
  // Transportør (bærer): én kropp gjennom membranen, med to baner. Hovedstoffet går i
  // x = −16, og det som fraktes sammen med det (eller motsatt vei), i x = 16.
  carrier: {
    half: 36,
    shapes: [{ d: rrect(-36, -31, 72, 62, 17) }],
    box: [-36, -31, 36, 31],
    parts: [[-36, -31, 36, 31]],
    lanes: [{ x: 16, inside: 84, outside: 84 }],
    mark: { x: 0, y: 0, size: 22 },
  },
  // Kanal: to halvdeler med en åpen pore mellom. Sporet går gjennom poren (x = 0).
  channel: {
    half: 37,
    shapes: [{ d: rrect(-37, -33, 26, 66, 10) }, { d: rrect(11, -33, 26, 66, 10) }],
    box: [-37, -33, 37, 33],
    parts: [
      [-37, -33, -11, 33],
      [11, -33, 37, 33],
    ],
    lanes: [],
    mark: { x: 0, y: 0, size: 22 },
  },
  // Perifert enzym på utsiden av membranen, forankret i det ytre bladet.
  peripheral: {
    half: 0,
    shapes: [{ d: rrect(-20, 4, 40, 30, 8) }, { d: ellipse(0, 64, 46, 38) }],
    box: [-46, 4, 46, 102],
    parts: [
      [-20, 4, 20, 34],
      [-46, 26, 46, 102],
    ],
    lanes: [],
    mark: { x: 0, y: 64, size: 24 },
  },
  // Perifert enzym på innsiden av membranen (for den indre mitokondriemembranen: matrikssiden),
  // forankret i det indre bladet. Samme form som `peripheral`, speilet tvers over membranen.
  'peripheral-inside': {
    half: 0,
    shapes: [{ d: rrect(-20, -34, 40, 30, 8) }, { d: ellipse(0, -64, 46, 38) }],
    box: [-46, -102, 46, -4],
    parts: [
      [-20, -34, 20, -4],
      [-46, -102, 46, -26],
    ],
    lanes: [],
    mark: { x: 0, y: -64, size: 24 },
  },
}
