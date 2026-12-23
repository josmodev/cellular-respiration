// Nivået «celle» uten bokser: hver vei som én linje (fjernlinje), en antydning for veiene som
// ikke er tegnet ennå, hovedlinjen fra glukose i blodet til ATP, landemerkene og navnene i
// landskapet med plass regnet ut på forhånd for hvert navnetrinn.
//
// Ren funksjon uten nettleser eller Svelte. Ingenting leses tilbake fra DOM: alle bokser
// regnes ut fra tekstbredden (textWidth) og zoomskalaen for trinnet.
//
// Mål:
//   verdensenheter   linjene og punktene navnene henger i
//   skjermpiksler    skrift, forskyvninger og bokser i navnene (fast størrelse ved all zoom).
//                    En boks i piksler blir verdensenheter ved å dele på zoomskalaen k.
//
// Navnene plasseres i prioritetsrekkefølge (rang 1, landemerker, rang 2, rang 3, planlagte)
// ved skalaene i NAME_TIER_CHECKS: nedre grense, typisk skala og øvre grense for hvert trinn.
// Et navn tar den første kandidaten som ved alle tre ikke overlapper et plassert navn, en
// landemerkeprikk, et kompartmentnavn, en tegnet linje eller cellemembranen og
// mitokondriemembranene (også de håndsatte, unntatt `overMembrane`). Finnes ingen
// ledig kandidat på trinnet, vises navnet først fra neste trinn. Finnes ingen på trinn 3,
// eller mister et navn plassen på et høyere trinn enn der det først ble vist, står det i
// `conflicts` (layouttesten krever at listen er tom).
import { cellArtFor } from '../cell/build'
import { type Graph, parseNodeKey } from '../model/graph'
import type { Compass, RouteFamily, RouteName, RouteRank } from '../model/schema'
import {
  compartmentScale,
  NAME_TIER_CHECKS,
  nameTier,
  type NameTierValue,
  TINY_K,
} from '../map/lod'
import { mainEquation } from '../map/view'
import {
  type Box,
  boxesOverlap,
  type MapLayout,
  pathAnchor,
  pathLength,
  type Point,
  type TextAnchor,
  textWidth,
} from './layout'

/* ---------- typer ---------- */

export type FarTier = NameTierValue

export const FAR_TIERS: readonly FarTier[] = [0, 1, 2, 3]

/** Hvordan en fjernlinje tegnes. */
export type FarStyle = 'main' | 'line' | 'quiet' | 'return'

/** Slaget navn: bestemmer skrift og rekkefølgen navnene plasseres i. */
export type FarNameKind = 'rank1' | 'landmark' | 'rank2' | 'rank3' | 'planned'

/** Ett navn plassert på ett trinn. Alle mål i skjermpiksler regnet fra `at`. */
export interface FarNamePlace {
  /** Punktet i verden navnet henger i. */
  at: Point
  /** text-anchor for linjene (og undertittelen). */
  anchor: TextAnchor
  /** Fra `at` til ankeret på første linje, midt i linjehøyden (dominant-baseline: central). */
  dx: number
  dy: number
  lines: string[]
  font: number
  /** Store bokstaver (rang 1) med sperringen `spacing` i em. Ellers 0. */
  caps: boolean
  spacing: number
  /** Avstanden mellom linjene. */
  lineHeight: number
  /** Undertittelen under rang 1-navn: midten av linjen, samme dx og anker. Null uten. */
  sub: { text: string; dy: number; font: number } | null
  /** Midten av familietegnet (13 px), eller null uten tegn. */
  glyph: { dx: number; dy: number } | null
  /**
   * Hvor ukeflagget («· uke 13») står: etter navnet på siste linje (`name`, vokser bort fra
   * ankeret), eller på linjen under navnet (`line`, rang 1): i stedet for undertittelen når
   * den vises, ellers på en egen linje. `dy` er midten av linjen flagget står på.
   */
  flag: { on: 'name' | 'line'; dy: number; short?: boolean }
  /** Boksen rundt navnet uten flagg. */
  box: Box
  /** Boksen med det bredeste ukeflagget. */
  flagBox: Box
  /**
   * Plasseringen er kontrollert med ukeflagget (flagBox), så flagget kan stå. Alltid sant for
   * de vanlige plassene. En plass for en fremhevet vei (FarName.lit) har flagget etter navnet,
   * på en egen linje under navnet, eller kort etter navnet («· 13», `flag.short`). Usann
   * bare der ingen av dem fikk plass: da står flagget under navnet uten at plassen er
   * kontrollert med det (testene i far.test.ts holder listen kort).
   */
  flagRoom: boolean
}

/** Et rektangel fra layoutfilene som boks. */
const rectBox = (r: readonly [number, number, number, number] | undefined): Box | null =>
  r ? { x: r[0], y: r[1], w: r[2], h: r[3] } : null

/** Boksen en plassering tar: med ukeflagget når det er plass til det (flagRoom). */
export function takenBox(place: Pick<FarNamePlace, 'box' | 'flagBox' | 'flagRoom'>): Box {
  return place.flagRoom ? place.flagBox : place.box
}

export interface FarName {
  /** Vei-id (for en vei) eller nodenøkkel (for et landemerke). */
  id: string
  kind: FarNameKind
  /** Navnet slik det står på kartet (uten linjedeling). */
  text: string
  /** Undertittelen (rang 1), fra innholdet. Vises fra trinn 2. */
  sub: string | null
  /** Laveste trinn navnet vises på, etter kollisjonssjekken. */
  from: FarTier
  /** Trinnet navnet var ment å vises fra (rang eller `name.from`), før kollisjonssjekken. */
  wanted: FarTier
  /** Plasseringen på hvert trinn (indeks = trinn), null der navnet ikke vises. */
  places: (FarNamePlace | null)[]
  /**
   * Plasseringen når veien er fremhevet (moduluke eller fokus) på et trinn der navnet ellers
   * ikke vises (indeks = trinn, fra trinn 1). Kontrollert mot navnene som vises på trinnet og
   * de andre slike plasseringene, så flere fremhevede veier kan stå samtidig. Null der navnet
   * vises uansett, der det ikke fikk plass, og alltid på trinn 0.
   */
  lit: (FarNamePlace | null)[]
}

export interface FarHint {
  /** Stasjonen streken går fra (nodenøkkel) og punktet der. */
  from: string
  start: Point
  shape: 'line' | 'ring' | 'spiral'
  /** Hele antydningen som SVG-path (M/L/C), strek og eventuell ring eller spiral. */
  d: string
  /** Enden av streken (der ringen eller spiralen begynner). */
  end: Point
  /** Ringen eller spiralen: sentrum og radius. */
  circle: { x: number; y: number; r: number } | null
}

/** Én vei i nivået «celle»: en tegnet vei med fjernlinje, eller en planlagt med antydning. */
export interface FarRoute {
  /** Veien som eier området (navnet og linjen gjelder hele gruppen). */
  pathway: string
  /** Veiene linjen står for: eieren og veiene i området (`within`) eller som hører til (`partOf`). */
  members: string[]
  family: RouteFamily
  rank: RouteRank
  mainline: boolean
  status: 'drawn' | 'planned'
  /** Fjernlinjen (SVG-path i verden). Tom for en planlagt vei. */
  d: string
  style: FarStyle
  /** Laveste trinn linjen tegnes på: hovedlinjen alltid, ellers trinnet der navnet vises. */
  from: FarTier
  hint: FarHint | null
  name: FarName | null
}

/** Familietegnet står ved sideveiene og de planlagte veiene, ikke ved hovedlinjen. */
export function hasFamilyGlyph(kind: FarNameKind, mainline: boolean): boolean {
  return kind !== 'rank1' && !mainline
}

export interface FarLink {
  id: string
  route: string
  from: string
  to: string
  d: string
  /** Teksten ved etappen (`inflow` på veien i innholdet), eller null. */
  text: string | null
}

export interface FarLandmark {
  key: string
  metabolite: string
  x: number
  y: number
  role: 'start' | 'goal' | null
  /** Laveste trinn prikken vises på. */
  from: FarTier
  name: FarName
}

export interface FarConflict {
  /** Navnet som ikke fikk plass, og navnet (eller etiketten) som sto i veien. */
  name: string
  blocker: string
  tier: FarTier
}

export interface FarLayout {
  routes: FarRoute[]
  links: FarLink[]
  landmarks: FarLandmark[]
  /** Hovedlinjen i rekkefølge: vei-id-er og etappe-id-er fra start til mål, eller [] uten sammenheng. */
  mainline: string[]
  /** Blodbåndet [fra y, til y] og boksen «hele cellen» tilpasses (fra layout/world.yaml). */
  blood: [number, number] | null
  fit: Box | null
  /** Boksen på en smal skjerm (fitNarrow), eller den samme som `fit`. */
  fitNarrow: Box | null
  /** Navn som ikke fikk plass. Skal være tom. */
  conflicts: FarConflict[]
  /** Feil i dataene (ukjent stasjon, antydning uten stasjon). Skal være tom. */
  problems: string[]
}

/* ---------- typografi (skjermpiksler) ---------- */

export const FAR_TYPE = {
  rank1: { font: 12.5, phone: 10, ring: 11 },
  /** Sperringen i store bokstaver (em): rang 1, og tettere inne i ringen. */
  spacing: { rank1: 0.15, ring: 0.07 },
  sub: { font: 10.5, line: 11.5, ring: 9.5 },
  rank2: 11.5,
  rank3: 10.5,
  planned: 10.5,
  plannedRank2: 11,
  landmark: 11.5,
  /** Familietegnet: bredde med luft, mot linjen. */
  glyph: 17,
  /** Luft rundt hver boks når overlapp sjekkes. */
  margin: 3,
  /**
   * Så langt (piksler) et navn kan stikke utenfor boksen «hele cellen» tilpasses: tilpasningen
   * har alltid litt luft rundt boksen.
   */
  slack: 20,
  /** Luft mellom linjen (eller punktet) og navnet. */
  gap: 10,
  /** Halv bredde på en landemerkeprikk. */
  dot: 9,
  /** Halv bredde på en linje når et navn skal gå klar av den. */
  line: 2,
  /** Ukeflagget med to sifre: det bredeste det kan bli. */
  flag: ' · uke 00',
  /** Det samme på egen linje under navnet. */
  flagLine: 'uke 00',
  /** Det korte flagget etter navnet, der det lange ikke får plass. */
  flagShort: ' · 00',
} as const

/**
 * Merket på en linje som bare tegnes når veien er fremhevet (moduluke eller fokus): de
 * vanlige navnene går utenom den når de kan, plassene for fremhevede veier alltid.
 */
const HIGHLIT = 'fremhevet linje'

/**
 * Merket på membranene (membraneObstacles). Ingen plassering krysser dem, heller ikke en
 * håndsatt (`name.at`, `alt`, `label`), på noen av skalaene trinnet sjekkes ved. Unntaket er
 * en plassering med `overMembrane` i layout/world.yaml (oksidativ fosforylering, der
 * intermembranrommet er smalere enn navnet). Testene i far.test.ts sjekker det.
 */
const MEMBRANE = 'membranen'

/** Avstanden mellom punktene en linje prøves mot navnene i, i verdensenheter. */
const LINE_STEP = 20

const lineHeightOf = (font: number) => Math.round(font * 1.2 * 10) / 10

/**
 * Bredden på en linje i navnet, i piksler. Rang 1 står i store bokstaver med sperringen
 * `spacing` (em): 0,15 ellers, 0,07 inne i ringen.
 */
export function farTextWidth(
  text: string,
  font: number,
  caps: boolean,
  spacing: number = FAR_TYPE.spacing.rank1,
): number {
  if (!caps) return textWidth(text, font)
  // Som kompartmentnavnene (textWidth × 1,22 gir store bokstaver med 0,09 em sperring), og
  // forskjellen opp eller ned til sperringen i tillegg.
  return textWidth(text.toUpperCase(), font) * 1.22 + [...text].length * (spacing - 0.09) * font
}

/* ---------- hjelpere ---------- */

const r1 = (v: number) => Math.round(v * 10) / 10

function subpaths(d: string): string[] {
  return d
    .split(/(?=M)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && /[LC]/.test(part))
}

/** Punkter langs en bane (alle delbanene), med retningen der. */
function sample(d: string, step = 40): { x: number; y: number; angle: number }[] {
  const out: { x: number; y: number; angle: number }[] = []
  for (const part of subpaths(d)) {
    const length = pathLength(part)
    const n = Math.max(1, Math.ceil(length / step))
    for (let i = 0; i <= n; i++) out.push(pathAnchor(part, (length * i) / n))
  }
  return out
}

function nearestOnRect(p: Point, rect: Box): Point {
  const x = Math.min(Math.max(p.x, rect.x), rect.x + rect.w)
  const y = Math.min(Math.max(p.y, rect.y), rect.y + rect.h)
  if (x !== p.x || y !== p.y) return { x, y }
  // Punktet ligger inne i området: nærmeste kant.
  const d = [p.x - rect.x, rect.x + rect.w - p.x, p.y - rect.y, rect.y + rect.h - p.y]
  const i = d.indexOf(Math.min(...d))
  return [
    { x: rect.x, y: p.y },
    { x: rect.x + rect.w, y: p.y },
    { x: p.x, y: rect.y },
    { x: p.x, y: rect.y + rect.h },
  ][i]
}

/** En sirkel som fire kubiske kurver, startet i vinkelen `start` (radianer). */
function circlePath(cx: number, cy: number, r: number, start: number): string {
  const k = 0.5523 * r
  let out = ''
  for (let i = 0; i < 4; i++) {
    const a0 = start + (i * Math.PI) / 2
    const a1 = a0 + Math.PI / 2
    const p0 = { x: cx + r * Math.cos(a0), y: cy + r * Math.sin(a0) }
    const p1 = { x: cx + r * Math.cos(a1), y: cy + r * Math.sin(a1) }
    const c1 = { x: p0.x - k * Math.sin(a0), y: p0.y + k * Math.cos(a0) }
    const c2 = { x: p1.x + k * Math.sin(a1), y: p1.y - k * Math.cos(a1) }
    if (i === 0) out += `M ${r1(p0.x)} ${r1(p0.y)}`
    out += ` C ${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(p1.x)} ${r1(p1.y)}`
  }
  return out
}

/** En spiral med 2,6 omdreininger innover fra radius r, startet i vinkelen `start`. */
function spiralPath(cx: number, cy: number, r: number, start: number): string {
  const turns = 2.6
  const n = 120
  const points: string[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const a = start + t * turns * 2 * Math.PI
    const rr = r * (1 - 0.82 * t)
    points.push(`${r1(cx + rr * Math.cos(a))} ${r1(cy + rr * Math.sin(a))}`)
  }
  return (
    `M ${points[0]}` +
    points
      .slice(1)
      .map((p) => ` L ${p}`)
      .join('')
  )
}

/* ---------- navnebokser ---------- */

type Side = Compass | 'C'

/** Ett forslag til plassering. Enten en side av et punkt, eller håndsatt anker og forskyvning. */
interface Candidate {
  at: Point
  side?: Side
  /** Ekstra luft (piksler) utenfor punktet, f.eks. for en landemerkeprikk. */
  clear?: number
  anchor?: TextAnchor
  offset?: readonly [number, number]
  lines?: readonly string[]
  /** Navnet står inne i ringen, eller trangt: tettere skrift (rang 1). */
  ring?: boolean
  /**
   * Uten undertittel (rang 1), der det ikke er plass til den. Ukeflagget står da etter
   * navnet på samme linje.
   */
  noSub?: boolean
  /** Håndsatt i layout/world.yaml (`at`, `alt`). */
  manual?: boolean
  /**
   * Siden er valgt i layout/world.yaml (`label` på et landemerke): prøves først, også når den
   * krysser en linje som bare tegnes fremhevet.
   */
  firm?: boolean
  /**
   * Får berøre en membran (`overMembrane` i layout/world.yaml). Alle andre plasseringer, også
   * de håndsatte og de valgte sidene, går klar av membranene på alle skalaene trinnet sjekkes
   * ved. Står plassen på en membran ved én av dem, prøves neste kandidat.
   */
  overMembrane?: boolean
}

interface NameSpec {
  id: string
  kind: FarNameKind
  text: string
  /** Kort tekst på trinn 0 (landemerker). */
  short?: string
  sub: string | null
  glyph: boolean
  /** Kan få ukeflagg (alle veier). */
  flaggable: boolean
  wanted: FarTier
  /** Kandidatene per trinn. */
  candidates: (tier: FarTier) => Candidate[]
  /**
   * Flere kandidater for plassen en fremhevet vei får (FarName.lit): langs hele linjen
   * eller antydningen, på alle sider og med mer luft. Prøves etter de vanlige.
   */
  more?: () => Candidate[]
}

function fontOf(spec: NameSpec, tier: FarTier, ring: boolean, rank: RouteRank | null): number {
  switch (spec.kind) {
    case 'rank1':
      // Telefonen (trinn 0) har den minste skriften, også tett satt (ring).
      return tier === 0 ? FAR_TYPE.rank1.phone : ring ? FAR_TYPE.rank1.ring : FAR_TYPE.rank1.font
    case 'rank2':
      return FAR_TYPE.rank2
    case 'rank3':
      return FAR_TYPE.rank3
    case 'planned':
      return rank === 2 ? FAR_TYPE.plannedRank2 : FAR_TYPE.planned
    case 'landmark':
      return FAR_TYPE.landmark
  }
}

/** Bygger plasseringen (og boksene) for et forslag på et trinn. */
function layoutCandidate(
  spec: NameSpec,
  tier: FarTier,
  c: Candidate,
  rank: RouteRank | null,
  flagForm: 'after' | 'below' | 'short' = 'after',
): FarNamePlace {
  const caps = spec.kind === 'rank1'
  const font = fontOf(spec, tier, c.ring === true, rank)
  const lh = lineHeightOf(font)
  const text = tier === 0 && spec.short ? spec.short : spec.text
  const lines = c.lines ? [...c.lines] : [text]
  const ring = c.ring === true
  const spacing = ring ? FAR_TYPE.spacing.ring : FAR_TYPE.spacing.rank1
  const W = Math.max(...lines.map((line) => farTextWidth(line, font, caps, spacing)))
  const showSub = spec.kind === 'rank1' && spec.sub !== null && tier >= 2 && c.noSub !== true
  const subFont = ring ? FAR_TYPE.sub.ring : FAR_TYPE.sub.font
  const subW = showSub && spec.sub ? farTextWidth(spec.sub, subFont, false) : 0
  const textH = lines.length * lh
  const subH = showSub ? FAR_TYPE.sub.line : 0
  const H = textH + subH
  const g = spec.glyph ? FAR_TYPE.glyph : 0
  const blockW = Math.max(W, subW) + g
  const gap = FAR_TYPE.gap + (c.clear ?? 0)

  // Øvre venstre hjørne av blokken (tegn + tekst + undertittel), og ankeret.
  let anchor: TextAnchor
  let dx: number
  let top: number
  let glyphDx: number | null = null
  if (c.side === undefined) {
    const [ox, oy] = c.offset ?? [0, 0]
    anchor = c.anchor ?? 'start'
    top = oy - lh / 2
    dx = ox
    if (g > 0) {
      if (anchor === 'end') glyphDx = ox + g / 2 + 1.5
      else if (anchor === 'start') glyphDx = ox - g / 2 - 1.5
      else {
        // Midtstilt med tegn: legges ut fra venstre kant, så flagget bare vokser mot høyre.
        anchor = 'start'
        dx = ox - (W + g) / 2 + g
        glyphDx = dx - g / 2 - 1.5
      }
    }
  } else {
    const s = c.side
    const diag = 0.72
    const east = s === 'E' || s === 'NE' || s === 'SE'
    const west = s === 'W' || s === 'NW' || s === 'SW'
    const north = s === 'N' || s === 'NE' || s === 'NW'
    const south = s === 'S' || s === 'SE' || s === 'SW'
    const dg = east || west ? (north || south ? gap * diag : gap) : 0
    let left: number
    if (east) left = dg
    else if (west) left = -dg - blockW
    else left = -blockW / 2
    if (north) top = -(east || west ? gap * diag : gap) - H
    else if (south) top = east || west ? gap * diag : gap
    else top = -H / 2
    if (g > 0 && west) {
      anchor = 'end'
      dx = left + blockW - g
      glyphDx = dx + g / 2 + 1.5
    } else if (g > 0) {
      anchor = 'start'
      dx = left + g
      glyphDx = dx - g / 2 - 1.5
    } else if (east) {
      anchor = 'start'
      dx = left
    } else if (west) {
      anchor = 'end'
      dx = left + blockW
    } else {
      anchor = 'middle'
      dx = left + blockW / 2
    }
  }
  const dy = top + lh / 2

  const span = (w: number): [number, number] =>
    anchor === 'start' ? [dx, dx + w] : anchor === 'end' ? [dx - w, dx] : [dx - w / 2, dx + w / 2]
  const [tx0, tx1] = span(W)
  const [sx0, sx1] = showSub ? span(subW) : [tx0, tx1]
  let x0 = Math.min(tx0, sx0)
  let x1 = Math.max(tx1, sx1)
  if (glyphDx !== null) {
    x0 = Math.min(x0, glyphDx - 7)
    x1 = Math.max(x1, glyphDx + 7)
  }
  const box: Box = { x: x0, y: top, w: x1 - x0, h: H }

  // Ukeflagget: etter navnet (vokser bort fra ankeret), eller på undertittellinjen (rang 1).
  let flag: FarNamePlace['flag']
  let flagBox = box
  if (spec.kind === 'rank1' && c.noSub !== true) {
    // Rang 1: flagget står på linjen under navnet, i undertittelens skrift, så navnet ikke
    // blir bredere. Med undertittel står flagget i stedet for den (undertittelen skjules
    // mens flagget vises), ellers på en egen linje.
    const fw = farTextWidth(FAR_TYPE.flag, subFont, false)
    const [a, b] = span(fw)
    if (showSub) {
      flag = { on: 'line', dy: r1(top + textH + subH / 2) }
      flagBox = { x: Math.min(x0, a), y: top, w: Math.max(x1, b) - Math.min(x0, a), h: H }
    } else {
      flag = { on: 'line', dy: r1(top + H + FAR_TYPE.sub.line / 2) }
      flagBox = {
        x: Math.min(x0, a),
        y: top,
        w: Math.max(x1, b) - Math.min(x0, a),
        h: H + FAR_TYPE.sub.line,
      }
    }
  } else if (flagForm === 'below' && spec.flaggable) {
    // Ukeflagget på en egen linje under navnet, i undertittelens skrift («uke 13»): for en
    // fremhevet vei der flagget ikke får plass etter navnet.
    const fw = farTextWidth(FAR_TYPE.flagLine, FAR_TYPE.sub.font, false)
    const [a, b] = span(fw)
    flag = { on: 'line', dy: r1(top + H + FAR_TYPE.sub.line / 2) }
    flagBox = {
      x: Math.min(x0, a),
      y: top,
      w: Math.max(x1, b) - Math.min(x0, a),
      h: H + FAR_TYPE.sub.line,
    }
  } else {
    flag = { on: 'name', dy: dy + (lines.length - 1) * lh }
    if (flagForm === 'short') flag.short = true
    if (spec.flaggable) {
      const fw = farTextWidth(
        flagForm === 'short' ? FAR_TYPE.flagShort : FAR_TYPE.flag,
        font,
        false,
      )
      flagBox =
        anchor === 'end'
          ? { x: box.x - fw, y: box.y, w: box.w + fw, h: box.h }
          : { x: box.x, y: box.y, w: box.w + fw, h: box.h }
    }
  }

  return {
    at: c.at,
    anchor,
    dx: r1(dx),
    dy: r1(dy),
    lines,
    font,
    caps,
    spacing: caps ? spacing : 0,
    lineHeight: lh,
    sub:
      showSub && spec.sub
        ? { text: spec.sub, dy: r1(top + textH + subH / 2), font: subFont }
        : null,
    glyph: glyphDx !== null ? { dx: r1(glyphDx), dy: r1(dy) } : null,
    flag,
    box,
    flagBox,
    flagRoom: true,
  }
}

/** En boks i piksler rundt `at`, gjort om til verden ved skala k. */
export function worldBox(place: Pick<FarNamePlace, 'at'>, box: Box, k: number): Box {
  return { x: place.at.x + box.x / k, y: place.at.y + box.y / k, w: box.w / k, h: box.h / k }
}

/* ---------- hindringene: kompartmentnavn og navn i celletegningen ---------- */

interface Obstacle {
  label: string
  box: Box
  /** En membran (membraneObstacles). */
  membrane?: boolean
  /** En linje som bare tegnes når veien er fremhevet (HIGHLIT). */
  highlit?: boolean
}

/**
 * Hindringene sortert i ruter, så et navn bare sjekkes mot det som ligger i nærheten.
 * Ruten er i verdensenheter. Et stort navn langt ute dekker flere ruter.
 */
class ObstacleGrid {
  static readonly CELL = 400
  readonly #cells = new Map<string, Obstacle[]>()

  #keys(box: Box, margin = 0): string[] {
    const c = ObstacleGrid.CELL
    const x0 = Math.floor((box.x - margin) / c)
    const x1 = Math.floor((box.x + box.w + margin) / c)
    const y0 = Math.floor((box.y - margin) / c)
    const y1 = Math.floor((box.y + box.h + margin) / c)
    const keys: string[] = []
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(`${x} ${y}`)
    return keys
  }

  add(o: Obstacle): void {
    for (const key of this.#keys(o.box)) {
      const cell = this.#cells.get(key)
      if (cell) cell.push(o)
      else this.#cells.set(key, [o])
    }
  }

  /**
   * Rutene boksen (med luft) berører. En hindring som dekker flere ruter, står i flere av
   * dem: raskere enn en mengde, og det spiller ingen rolle for overlappet.
   */
  cells(box: Box, margin: number): Obstacle[][] {
    const out: Obstacle[][] = []
    for (const key of this.#keys(box, margin)) {
      const cell = this.#cells.get(key)
      if (cell) out.push(cell)
    }
    return out
  }
}

/**
 * Kompartmentnavnene og navnene i celletegningen som står i nivået «celle», ved skala k.
 * Et kompartmentnavn med `nameFrom` (layout/world.yaml) står først fra det navnetrinnet,
 * eller (`mid`) ikke i nivået «celle» i det hele tatt.
 */
export function cellLabelBoxes(
  graph: Graph,
  map: MapLayout,
  k: number,
  tier: FarTier = nameTier(k),
): Obstacle[] {
  const out: Obstacle[] = []
  const cs = compartmentScale(k)
  for (const c of map.compartments) {
    const compartment = graph.compartments.get(c.id)
    // Membrannavnene vises først i nivået «vei».
    if (compartment?.kind === 'membrane') continue
    const nameFrom = c.shape.nameFrom ?? 0
    if (nameFrom === 'mid' || nameFrom > tier) continue
    const name = (compartment?.name.nb ?? c.id).toUpperCase()
    const rect = c.shape.rect
    const at = c.shape.labelAt ?? (rect ? [rect[0] + 60, rect[1] + 90] : [0, 0])
    out.push({
      label: `kompartment ${c.id}`,
      box: { x: at[0], y: at[1] - 8 * cs, w: textWidth(name, 11.5) * 1.22 * cs, h: 16 * cs },
    })
  }
  // Navnet på blodbåndet står som et kompartmentnavn.
  const blood = graph.layout.world?.blood
  if (blood?.name && blood.labelAt) {
    const [x, y] = blood.labelAt
    out.push({
      label: 'blodbåndet',
      box: {
        x,
        y: y - 8 * cs,
        w: textWidth(blood.name.toUpperCase(), 11.5) * 1.22 * cs,
        h: 16 * cs,
      },
    })
  }
  const art = cellArtFor(graph)?.art
  for (const label of art?.labels ?? []) {
    if (label.lod !== 'far') continue
    // De minste organellnavnene vises først fra k = 0,1 (TINY_K).
    if (label.minor && k < TINY_K) continue
    const text = label.kind === 'organelle' ? label.text.toUpperCase() : label.text
    const w = textWidth(text, 10.5) * (label.kind === 'organelle' ? 1.22 : 1) * cs
    const x0 = label.x + label.dx * cs
    const x = label.anchor === 'start' ? x0 : label.anchor === 'end' ? x0 - w : x0 - w / 2
    out.push({
      label: `cellenavn ${label.text}`,
      box: { x, y: label.y + (label.dy - 10) * cs, w, h: 13 * cs },
    })
  }
  return out
}

/**
 * Membrangruppene i celletegningen et navn ikke står oppå: ER, Golgi-apparatet,
 * kjernehylsteret, lysosomene og peroksisomene. Mitokondriet er ikke med: der står veiene.
 */
const ART_OBSTACLE_GROUPS = ['er', 'golgi', 'envelope', 'lysosome', 'peroxisome'] as const

/**
 * Membranene et navn ikke krysser, på alle trinn: omrisset av cellen, den ytre membranen og
 * omrisset av matriks i mitokondriet (uten eksocytosen, cristae og de små mitokondriene).
 * Et navn står på hver side av dem, men ikke oppå: da stikker det ut av rommet det hører
 * til.
 */
export function membraneObstacles(graph: Graph): Obstacle[] {
  const art = cellArtFor(graph)?.art
  if (!art) return []
  const half = art.thickness / 2 + (8 * ART_SAMPLE) / 2
  const out: Obstacle[] = []
  const add = (label: string, pts: readonly (readonly [number, number])[]) =>
    pts.forEach(([x, y], i) => {
      if (i % ART_SAMPLE !== 0) return
      out.push({
        label,
        box: { x: x - half, y: y - half, w: 2 * half, h: 2 * half },
        membrane: true,
      })
    })
  add(`${MEMBRANE} cellemembranen`, art.cellPlain)
  for (const m of art.groups['mito-outer']) if (!m.mini) add(`${MEMBRANE} mitokondriet`, m.pts)
  add(`${MEMBRANE} matriks`, art.matrixPlain)
  return out
}

/**
 * Trinnene organellene er hindringer på. Ikke trinn 1 (k 0,085–0,1, små vinduer): der er
 * hovedveinavnet for stort til å stå mellom det glatte ER-et og kjeden, og det står med
 * glorie over den nederste kanten av ER-et. På telefonen (trinn 0) er det plass ved siden av.
 */
export const ART_TIERS: readonly FarTier[] = [0, 2, 3]

/** En organell som er mindre enn dette (verdensenheter) på begge ledd, er ingen hindring. */
const ART_MIN_SIZE = 260

/** Hvert n-te punkt på en membran blir en hindring (punktene ligger 8 enheter fra hverandre). */
const ART_SAMPLE = 3

/**
 * Organellene i celletegningen (layout/cell.yaml) som hindringer: små bokser langs
 * membranene, i verdensenheter (tegningen vokser med kartet). Et navn som står oppå
 * omrisset av ER-et, blir vanskelig å lese. `phone`: navnetrinn 0, der rørene med
 * hideOnPhone ikke tegnes.
 */
export function artObstacles(graph: Graph, phone = false): Obstacle[] {
  const art = cellArtFor(graph)?.art
  if (!art) return []
  const out: Obstacle[] = []
  // Halv membrantykkelse og halve avstanden mellom punktene.
  const half = art.thickness / 2 + (8 * ART_SAMPLE) / 2
  for (const group of ART_OBSTACLE_GROUPS) {
    for (const membrane of art.groups[group] ?? []) {
      // De små runde organellene (de små lysosomene og peroksisomene) er pynt et navn kan
      // stå over.
      const { bbox } = membrane
      // Et rør som ikke tegnes på telefonen (hideOnPhone i layout/cell.yaml), er ingen
      // hindring der.
      if (phone && membrane.hideOnPhone) continue
      if (bbox[2] - bbox[0] < ART_MIN_SIZE && bbox[3] - bbox[1] < ART_MIN_SIZE) continue
      membrane.pts.forEach(([x, y], i) => {
        if (i % ART_SAMPLE !== 0) return
        out.push({
          label: `tegningen ${group}`,
          box: { x: x - half, y: y - half, w: 2 * half, h: 2 * half },
        })
      })
    }
  }
  return out
}

/* ---------- gruppene: én linje og ett navn per område ---------- */

interface Group {
  owner: string
  members: string[]
}

/** Eieren for hver vei med område: veien selv, eller den den ligger i (`within`) eller hører til (`partOf`). */
function groupsOf(map: MapLayout): Group[] {
  const groups = new Map<string, Group>()
  for (const zone of map.zones) {
    const owner =
      zone.within ?? (zone.partOf && zone.partOf !== zone.pathway ? zone.partOf : zone.pathway)
    const group = groups.get(owner) ?? { owner, members: [owner] }
    if (!group.members.includes(zone.pathway)) group.members.push(zone.pathway)
    groups.set(owner, group)
  }
  return [...groups.values()]
}

/** Hovedområdet til en vei: det første uten `within` og `partOf`. */
function mainZone(graph: Graph, pathway: string) {
  return graph.layout.world?.zones.find(
    (zone) => zone.pathway === pathway && !zone.within && !zone.partOf,
  )
}

/* ---------- utledningen ---------- */

const cache = new WeakMap<MapLayout, FarLayout>()

/** Nivået «celle» for kartet. Regnes ut én gang per plassert kart. */
export function farLayout(graph: Graph, map: MapLayout): FarLayout {
  const cached = cache.get(map)
  if (cached) return cached
  const result = computeFar(graph, map)
  cache.set(map, result)
  return result
}

export function computeFar(graph: Graph, map: MapLayout): FarLayout {
  const world = graph.layout.world
  const problems: string[] = []
  const stationAt = (key: string): Point | null => {
    const node = map.nodes.get(key)
    if (node) return { x: node.x, y: node.y }
    const at = world?.landmarks[key]?.at
    return at ? { x: at[0], y: at[1] } : null
  }

  /* ---------- landemerkene ---------- */
  const landmarkSpecs: { lm: FarLandmark; spec: NameSpec; dotFrom: FarTier }[] = []
  for (const [key, entry] of Object.entries(world?.landmarks ?? {})) {
    const p = stationAt(key)
    if (!p) {
      problems.push(`landemerket «${key}» er ingen stasjon på kartet og har ikke at`)
      continue
    }
    const metabolite = parseNodeKey(key).id
    const text = entry.name ?? graph.metabolites.get(metabolite)?.name.nb ?? metabolite
    const first: Compass = entry.label ?? map.nodes.get(key)?.label ?? 'E'
    const order: Compass[] = [first, 'E', 'SE', 'NE', 'W', 'SW', 'NW', 'S', 'N']
    const sides = order.filter((side, i) => order.indexOf(side) === i)
    const dotFrom = entry.from as FarTier
    const wanted = Math.max(dotFrom, entry.minor ? 1 : 0) as FarTier
    const spec: NameSpec = {
      id: key,
      kind: 'landmark',
      text,
      short: entry.short,
      sub: null,
      glyph: false,
      flaggable: false,
      wanted,
      // Siden som står i world.yaml (`label`), går foran også når den krysser en linje som
      // bare tegnes når en vei er fremhevet.
      candidates: () =>
        sides.map((side, i) => ({
          at: p,
          side,
          clear: FAR_TYPE.dot - 4,
          firm: i === 0 && entry.label !== undefined,
        })),
    }
    const lm: FarLandmark = {
      key,
      metabolite,
      x: p.x,
      y: p.y,
      role: entry.role ?? null,
      from: dotFrom,
      name: {
        id: key,
        kind: 'landmark',
        text,
        sub: null,
        from: wanted,
        wanted,
        places: [],
        lit: [],
      },
    }
    landmarkSpecs.push({ lm, spec, dotFrom })
  }

  /* ---------- veiene ---------- */
  const routes: FarRoute[] = []
  const routeSpecs: { route: FarRoute; spec: NameSpec }[] = []
  for (const group of groupsOf(map)) {
    const pathway = graph.pathways.get(group.owner)
    const zone = mainZone(graph, group.owner)
    if (!pathway || !zone) continue
    const drawn = pathway.status === 'active'
    const family: RouteFamily = zone.family ?? 'other'
    const rank: RouteRank = zone.rank ?? 3
    const layout = graph.layout.pathways.get(group.owner)
    let d = ''
    let style: FarStyle = zone.mainline ? 'main' : 'line'
    let hint: FarHint | null = null
    if (drawn) {
      if (layout?.far) d = layout.far
      else {
        const parts: string[] = []
        for (const edge of map.edges) {
          if (!group.members.includes(edge.pathway)) continue
          parts.push(edge.d)
          for (const branch of edge.branches) parts.push(branch.d)
        }
        d = parts.join(' ')
      }
      if (layout?.farStyle) style = layout.farStyle
      if (d === '') problems.push(`veien «${group.owner}» er tegnet, men har ingen fjernlinje`)
    } else {
      hint = hintOf(graph, map, group.owner, zone, problems)
    }
    const route: FarRoute = {
      pathway: group.owner,
      members: group.members,
      family,
      rank,
      mainline: zone.mainline,
      status: drawn ? 'drawn' : 'planned',
      d,
      style,
      from: 0,
      hint,
      name: null,
    }
    routes.push(route)
    const spec = routeNameSpec(graph, map, route, zone.name, zone.hint?.name)
    if (spec) routeSpecs.push({ route, spec })
  }

  /* ---------- etappene ---------- */
  const links: FarLink[] = []
  for (const link of world?.links ?? []) {
    const a = stationAt(link.from)
    const b = stationAt(link.to)
    if (!a || !b) {
      problems.push(`etappen «${link.id}» går mellom stasjoner som ikke finnes`)
      continue
    }
    links.push({
      id: link.id,
      route: link.route,
      from: link.from,
      to: link.to,
      d: link.d ?? `M ${a.x} ${a.y} L ${b.x} ${b.y}`,
      text: graph.pathways.get(link.route)?.inflow ?? null,
    })
  }

  /* ---------- navneplasseringen ---------- */
  const rankOf = new Map(routeSpecs.map(({ route, spec }) => [spec.id, route.rank]))
  const order: FarNameKind[] = ['rank1', 'landmark', 'rank2', 'rank3', 'planned']
  const specs = [...routeSpecs.map((r) => r.spec), ...landmarkSpecs.map((l) => l.spec)].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind),
  )
  const priority = (id: string) => {
    const spec = specs.find((s) => s.id === id)
    return spec ? order.indexOf(spec.kind) : -1
  }
  // Navnene står innenfor boksen «hele cellen» tilpasses (eller verden uten den). Kanten av
  // telefonutsnittet (fitNarrow) krysses heller ikke: et navn er helt innenfor eller helt utenfor.
  const frame: Box = rectBox(world?.fit) ?? {
    x: map.origin[0],
    y: map.origin[1],
    w: map.size[0],
    h: map.size[1],
  }
  const phoneFrame = rectBox(world?.fitNarrow) ?? frame
  const within = (b: Box, f: Box, slack: number) =>
    b.x >= f.x - slack &&
    b.y >= f.y - slack &&
    b.x + b.w <= f.x + f.w + slack &&
    b.y + b.h <= f.y + f.h + slack
  const crossesPhone = (name: Box) => boxesOverlap(name, phoneFrame) && !within(name, phoneFrame, 0)
  const mainline = new Set(routeSpecs.filter((r) => r.route.mainline).map((r) => r.spec.id))

  // Punktene langs linjene, regnet ut én gang: et navn står aldri oppå en linje.
  const routeSamples = routeSpecs.map(({ route }) =>
    route.status === 'drawn' ? sample(route.d, LINE_STEP) : [],
  )
  const linkSamples = links.map((link) => ({ id: link.id, points: sample(link.d, LINE_STEP) }))
  const art = artObstacles(graph)
  const artPhone = artObstacles(graph, true)
  const membranes = membraneObstacles(graph)

  /**
   * Det navnene går utenom på et trinn ved skala k: kompartmentnavn og navn i
   * celletegningen, organellene (artObstacles), landemerkeprikkene og linjene som tegnes.
   * `lineShown` sier om linjen til en vei tegnes. Linjene som bare tegnes når veien er
   * fremhevet, står som «fremhevet linje»: et navn går utenom dem når det kan (HIGHLIT).
   * Antydningene er svake prikker og regnes ikke med: navnene kan krysse dem.
   */
  /**
   * Det som står fast på et trinn ved skala k, uansett hvilke linjer som tegnes: navnene i
   * celletegningen, organellene, membranene og landemerkeprikkene. Regnes ut én gang.
   */
  const fixed = new Map<string, Obstacle[]>()
  const fixedAt = (tier: FarTier, k: number): Obstacle[] => {
    const key = `${tier} ${k}`
    const known = fixed.get(key)
    if (known) return known
    const out: Obstacle[] = [...cellLabelBoxes(graph, map, k, tier), ...membranes]
    if (ART_TIERS.includes(tier)) out.push(...(tier === 0 ? artPhone : art))
    for (const { lm, dotFrom } of landmarkSpecs) {
      if (dotFrom > tier) continue
      const half = FAR_TYPE.dot / k
      out.push({
        label: `prikken ${lm.key}`,
        box: { x: lm.x - half, y: lm.y - half, w: 2 * half, h: 2 * half },
      })
    }
    fixed.set(key, out)
    return out
  }

  const obstaclesAt = (
    tier: FarTier,
    k: number,
    lineShown: (index: number) => boolean,
  ): ObstacleGrid => {
    const grid = new ObstacleGrid()
    for (const o of fixedAt(tier, k)) grid.add(o)
    const half = FAR_TYPE.line / k
    const dot = (label: string, p: Point, highlit = false) =>
      grid.add({
        label,
        box: { x: p.x - half, y: p.y - half, w: 2 * half, h: 2 * half },
        highlit,
      })
    routeSpecs.forEach(({ route }, index) => {
      const shown = lineShown(index)
      const label = `${shown ? 'linjen' : HIGHLIT} ${route.pathway}`
      for (const p of routeSamples[index]) dot(label, p, !shown)
    })
    for (const link of linkSamples) for (const p of link.points) dot(`etappen ${link.id}`, p)
    return grid
  }

  interface Check {
    k: number
    margin: number
    grid: ObstacleGrid
  }

  /**
   * Det en plassering treffer ved skalaene i `checks` (tom = ledig). Uten `strict` regnes
   * ikke linjene som bare tegnes når veien er fremhevet (HIGHLIT).
   */
  const hitsOf = (
    place: FarNamePlace,
    checks: readonly Check[],
    own: string,
    strict = true,
    membranes = true,
  ): Obstacle[] => {
    const hits: Obstacle[] = []
    for (const c of checks) {
      const box = worldBox(place, takenBox(place), c.k)
      // Mot membranene gjelder selve navnet: ukeflagget kan stå over en membran.
      const name = worldBox(place, place.box, c.k)
      for (const cell of c.grid.cells(box, c.margin)) {
        for (const o of cell) {
          if ((!strict && o.highlit) || (o.membrane && !membranes) || o.label === own) continue
          if (o.membrane ? boxesOverlap(o.box, name, 0) : boxesOverlap(o.box, box, c.margin))
            hits.push(o)
        }
      }
      if (!within(box, frame, FAR_TYPE.slack / c.k) || crossesPhone(name))
        hits.push({ label: 'kanten av kartet', box })
    }
    return hits
  }

  /** Legg et plassert navn inn som hindring ved alle skalaene. */
  const occupy = (id: string, place: FarNamePlace, checks: readonly Check[]) => {
    for (const c of checks) {
      c.grid.add({ label: `navnet ${id}`, box: worldBox(place, takenBox(place), c.k) })
    }
  }

  /**
   * Én runde av plasseringen. `bumped` er sideveier som er flyttet opp et trinn fordi de sto
   * i veien for et navn som alt var vist. Returnerer en ny vei å flytte når et vist navn
   * mister plassen til en sidevei som først kommer på dette trinnet.
   */
  const run = (bumped: ReadonlyMap<string, FarTier>) => {
    const from = new Map(
      specs.map((spec) => [spec.id, Math.max(spec.wanted, bumped.get(spec.id) ?? 0) as FarTier]),
    )
    const places = new Map<string, (FarNamePlace | null)[]>(
      specs.map((s) => [s.id, [null, null, null, null]]),
    )
    const chosen = new Map<string, number>()
    const conflicts: FarConflict[] = []
    for (const tier of FAR_TIERS) {
      // Linjene som tegnes på trinnet. Kommer det en linje der et navn sto på trinnet under,
      // flyttes navnet til en annen kandidat.
      const checks: Check[] = NAME_TIER_CHECKS[tier].map((k) => ({
        k,
        margin: FAR_TYPE.margin / k,
        grid: obstaclesAt(tier, k, (index) => {
          const { route, spec } = routeSpecs[index]
          return route.mainline || (from.get(spec.id) ?? 3) <= tier
        }),
      }))
      // Navn som alt vises, plasseres først, så de beholder plassen sin.
      const due = specs.filter((spec) => (from.get(spec.id) ?? 3) <= tier)
      const shownBefore = due.filter((spec) => (from.get(spec.id) ?? 3) < tier)
      const fresh = due.filter((spec) => (from.get(spec.id) ?? 3) === tier)
      for (const spec of [...shownBefore, ...fresh]) {
        const rank = rankOf.get(spec.id) ?? null
        const candidates = spec.candidates(tier)
        const previous = chosen.get(spec.id)
        // Plassen fra trinnet under prøves først, så navnet ikke flytter seg når man zoomer.
        // En side som er valgt i world.yaml (firm), går likevel foran.
        const all = candidates.map((_, i) => i)
        const firm = all.filter((i) => candidates[i].firm === true)
        const head = [
          ...firm,
          ...(previous !== undefined && previous < candidates.length ? [previous] : []),
        ]
        const tryOrder = [...new Set([...head, ...all])]
        let placed: { index: number; place: FarNamePlace } | null = null
        const blockers = new Set<string>()
        // Et landemerke regnes ikke mot sin egen prikk: luften til den er i kandidaten.
        const own = `prikken ${spec.id}`
        // Først en plass som også går klar av linjene som bare tegnes når veien er
        // fremhevet, så en som bare går klar av linjene som alltid tegnes på trinnet.
        // Ukeflagget står etter navnet. En håndsatt plass prøves også med flagget på en
        // egen linje under navnet før de utledede. De utledede prøves med flagget under
        // bare når ingen plass har det etter navnet.
        const attempts = (late: boolean) =>
          tryOrder.flatMap((index) => {
            const manual = candidates[index].manual === true
            const forms: ('after' | 'below')[] = late
              ? manual
                ? []
                : ['below']
              : manual
                ? ['after', 'below']
                : ['after']
            return forms.map((form) => ({ index, form }))
          })
        search: for (const strict of [true, false]) {
          for (const late of [false, true]) {
            for (const { index, form } of attempts(late)) {
              const candidate = candidates[index]
              const place = layoutCandidate(spec, tier, candidate, rank, form)
              const hits = hitsOf(
                place,
                checks,
                own,
                strict && candidate.firm !== true && candidate.manual !== true,
                candidate.overMembrane !== true,
              )
              if (hits.length === 0) {
                placed = { index, place }
                break search
              }
              for (const hit of hits) if (!hit.highlit) blockers.add(hit.label)
            }
          }
        }
        if (placed) {
          places.get(spec.id)![tier] = placed.place
          chosen.set(spec.id, placed.index)
          occupy(spec.id, placed.place, checks)
          continue
        }
        const shown = (from.get(spec.id) ?? 3) < tier
        if (!shown && tier < 3) {
          from.set(spec.id, (tier + 1) as FarTier)
          continue
        }
        // En sidevei som først kommer på dette trinnet og står i veien, flyttes opp i stedet.
        if (tier < 3) {
          const movable = [...blockers]
            .map((label) => label.replace(/^(linjen|navnet) /, ''))
            .filter(
              (id) =>
                id !== spec.id &&
                (from.get(id) ?? 3) === tier &&
                !mainline.has(id) &&
                priority(id) > priority(spec.id),
            )
            .sort((a, b) => priority(b) - priority(a))
          if (movable.length > 0) return { bump: movable[0], tier, from, places, conflicts }
        }
        conflicts.push({
          name: spec.id,
          blocker: [...blockers].join(' + ') || '(ingen kandidat)',
          tier,
        })
      }
    }
    return { bump: null, tier: 0, from, places, conflicts }
  }

  const bumped = new Map<string, FarTier>()
  let outcome = run(bumped)
  for (let round = 0; outcome.bump !== null && round < 100; round++) {
    bumped.set(outcome.bump, (outcome.tier + 1) as FarTier)
    outcome = run(bumped)
  }
  // En sidevei kan ha blitt flyttet opp av et navn som senere fant plass et annet sted (det
  // var flere i veien). Prøv å sette hver av dem tilbake, den sist flyttede først.
  if (outcome.bump === null) {
    for (const id of [...bumped.keys()].reverse()) {
      const trial = new Map(bumped)
      trial.delete(id)
      const again = run(trial)
      if (again.bump === null && again.conflicts.length <= outcome.conflicts.length) {
        bumped.delete(id)
        outcome = again
      }
    }
  }
  const { from, places, conflicts } = outcome

  // Plassene for fremhevede veier, fra trinn 1, på trinnene der navnet ellers ikke vises.
  // En fremhevet vei tegnes på alle trinn, så alle tegnede linjer regnes med. Navnene som
  // vises på trinnet, står fast. De fremhevede plasseres etter tur og holdes fri av
  // hverandre, så de kan vises samtidig i alle kombinasjoner. Først med plass til
  // ukeflagget etter navnet, så med flagget på en egen linje under navnet. Et navn uten
  // flagg ville blitt lest som den valgte uken med «til og med», så det er siste utvei.
  const lit = new Map<string, (FarNamePlace | null)[]>(
    specs.map((s) => [s.id, [null, null, null, null]]),
  )
  for (const tier of FAR_TIERS) {
    if (tier === 0) continue
    // Veiene plasseres etter tur. Får en vei ikke plass, prøves en ny runde der den går
    // først, så to veier som vil ha samme hjørne, begge får et navn.
    let order = specs.filter((spec) => spec.kind !== 'landmark' && !places.get(spec.id)?.[tier])
    for (let round = 0; round < 8; round++) {
      const checks: Check[] = NAME_TIER_CHECKS[tier].map((k) => ({
        k,
        margin: FAR_TYPE.margin / k,
        grid: obstaclesAt(tier, k, () => true),
      }))
      for (const spec of specs) {
        const place = places.get(spec.id)?.[tier]
        if (place) occupy(spec.id, place, checks)
      }
      const got = new Map<string, FarNamePlace>()
      // Flagget etter navnet, på egen linje under, kort etter navnet («· 13»), og helt til
      // slutt under navnet uten at plassen er kontrollert med det. Den siste finnes bare så
      // ingen vei mister navnet. Et navn uten flagg ville blitt lest som den valgte uken, så
      // FarNameText viser flagget uansett. Testene tillater den bare på trinn 1, for én vei.
      for (const form of ['after', 'below', 'short', 'none'] as const) {
        for (const spec of order) {
          if (got.has(spec.id)) continue
          const rank = rankOf.get(spec.id) ?? null
          for (const candidate of [...spec.candidates(tier), ...(spec.more?.() ?? [])]) {
            const place = {
              ...layoutCandidate(spec, tier, candidate, rank, form === 'none' ? 'below' : form),
              flagRoom: form !== 'none',
            }
            if (hitsOf(place, checks, '', true, candidate.overMembrane !== true).length > 0)
              continue
            got.set(spec.id, place)
            occupy(spec.id, place, checks)
            break
          }
        }
      }
      const missing = order.filter((spec) => !got.has(spec.id))
      if (missing.length === 0 || round === 7) {
        for (const [id, place] of got) lit.get(id)![tier] = place
        break
      }
      order = [...missing, ...order.filter((spec) => got.has(spec.id))]
    }
  }

  const nameOf = (spec: NameSpec): FarName => ({
    id: spec.id,
    kind: spec.kind,
    text: spec.text,
    sub: spec.sub,
    from: from.get(spec.id) ?? spec.wanted,
    wanted: spec.wanted,
    places: places.get(spec.id) ?? [null, null, null, null],
    lit: lit.get(spec.id) ?? [null, null, null, null],
  })
  for (const { route, spec } of routeSpecs) {
    route.name = nameOf(spec)
    // En sidevei tegnes først fra trinnet der navnet vises. Hovedlinjen alltid.
    route.from = route.mainline ? 0 : route.name.from
  }
  for (const route of routes) {
    if (!route.name && !route.mainline) route.from = 3
  }
  const landmarks = landmarkSpecs.map(({ lm, spec }) => ({ ...lm, name: nameOf(spec) }))

  const result: FarLayout = {
    routes,
    links,
    landmarks,
    mainline: [],
    blood: world?.blood ? [world.blood.band[0], world.blood.band[1]] : null,
    fit: rectBox(world?.fit),
    fitNarrow: rectBox(world?.fitNarrow ?? world?.fit),
    conflicts,
    problems,
  }
  result.mainline = mainlineChain(map, result)
  return result
}

/* ---------- antydningene ---------- */

function hintOf(
  graph: Graph,
  map: MapLayout,
  pathwayId: string,
  zone: NonNullable<ReturnType<typeof mainZone>>,
  problems: string[],
): FarHint | null {
  const rect: Box = { x: zone.rect[0], y: zone.rect[1], w: zone.rect[2], h: zone.rect[3] }
  const centre = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
  const distance = (p: Point) => {
    const q = nearestOnRect(p, rect)
    return Math.hypot(q.x - p.x, q.y - p.y)
  }
  let from: string | null = zone.hint?.from ?? null
  if (from === null) {
    // En stubb fra en tegnet vei hit: stasjonen den går fra, den nærmeste om det er flere.
    const ports = map.ports.filter((port) => port.toPathway === pathwayId)
    const best = ports.sort(
      (a, b) => distance({ x: a.x1, y: a.y1 }) - distance({ x: b.x1, y: b.y1 }),
    )[0]
    if (best) from = best.from
  }
  if (from === null) {
    // Et hovedstoff veien deler med en tegnet stasjon: den nærmeste.
    const pathway = graph.pathways.get(pathwayId)
    const mains = new Set<string>()
    for (const step of pathway?.steps ?? []) {
      const reaction = graph.reactions.get(step.reaction)
      for (const p of reaction?.participants ?? []) {
        if (graph.metabolites.get(p.m)?.kind === 'main') mains.add(p.m)
      }
    }
    const near = [...map.nodes.values()]
      .filter((node) => mains.has(node.metabolite))
      .sort((a, b) => distance(a) - distance(b))[0]
    if (near) from = near.key
  }
  const node = from ? map.nodes.get(from) : undefined
  if (!from || !node) {
    problems.push(`antydningen for «${pathwayId}» har ingen stasjon å gå fra`)
    return null
  }
  const start = { x: node.x, y: node.y }
  const via = (zone.hint?.via ?? []).map(([x, y]) => ({ x, y }))
  const last = via[via.length - 1] ?? start
  const pathway = graph.pathways.get(pathwayId)
  const shape =
    zone.hint?.shape ??
    (pathway?.topology === 'cycle' ? 'ring' : pathway?.topology === 'spiral' ? 'spiral' : 'line')
  let end: Point
  let circle: FarHint['circle'] = null
  let tail = ''
  if (shape === 'line') {
    end = nearestOnRect(last, rect)
  } else {
    const r = 0.28 * Math.min(rect.w, rect.h)
    const a = Math.atan2(last.y - centre.y, last.x - centre.x)
    end = { x: centre.x + r * Math.cos(a), y: centre.y + r * Math.sin(a) }
    circle = { x: centre.x, y: centre.y, r }
    tail =
      shape === 'ring' ? circlePath(centre.x, centre.y, r, a) : spiralPath(centre.x, centre.y, r, a)
  }
  const points = [start, ...via, end]
  const d =
    `M ${r1(start.x)} ${r1(start.y)}` +
    points
      .slice(1)
      .map((p) => ` L ${r1(p.x)} ${r1(p.y)}`)
      .join('') +
    (tail ? ` ${tail}` : '')
  return { from, start, shape, d, end: { x: r1(end.x), y: r1(end.y) }, circle }
}

/* ---------- kandidatene for veinavnene ---------- */

const SIDES_VERTICAL: Side[] = ['E', 'W', 'N', 'S']
const SIDES_HORIZONTAL: Side[] = ['N', 'S', 'E', 'W']
const SIDES_DIAGONAL: Side[] = ['SE', 'NE', 'SW', 'NW']

/** Avstanden mellom punktene langs en linje der en fremhevet vei kan få navnet (verden). */
const MORE_STEP = 100

function routeNameSpec(
  graph: Graph,
  map: MapLayout,
  route: FarRoute,
  name: RouteName | undefined,
  hintName:
    | {
        at?: readonly [number, number]
        anchor?: TextAnchor
        offset?: readonly [number, number]
        lines?: readonly string[]
        text?: string
        overMembrane?: boolean
      }
    | undefined,
): NameSpec | null {
  const pathway = graph.pathways.get(route.pathway)
  if (!pathway) return null
  const planned = route.status === 'planned'
  const kind: FarNameKind = planned
    ? 'planned'
    : route.rank === 1
      ? 'rank1'
      : route.rank === 2
        ? 'rank2'
        : 'rank3'
  const text = (planned ? hintName?.text : name?.text) ?? name?.text ?? pathway.name.nb
  const sub =
    kind === 'rank1' ? (pathway.tagline ?? (mainEquation(graph, pathway.id) || null)) : null
  const defaultTier: FarTier = kind === 'rank1' ? 0 : kind === 'rank2' ? 1 : 2
  const wanted = (name?.from ?? defaultTier) as FarTier
  const hub = (p: Point) =>
    [...map.nodes.values()].some((n) => n.hub && Math.hypot(n.x - p.x, n.y - p.y) < 1) ? 6 : 0

  // Håndsatte plasseringer går foran de utledede.
  const manual: Candidate[] = []
  const explicit = planned ? hintName : name
  if (explicit?.at) {
    manual.push({
      manual: true,
      at: { x: explicit.at[0], y: explicit.at[1] },
      anchor: explicit.anchor ?? 'start',
      offset: explicit.offset ?? [0, 0],
      lines: explicit.lines ?? name?.lines,
      ring: name?.fit === 'ring',
      overMembrane: explicit.overMembrane,
    })
  }

  const derived: Candidate[] = []
  const layout = graph.layout.pathways.get(route.pathway)
  if (!planned && layout?.template.kind === 'cycle') {
    const r = layout.template.radius
    const [cx, cy] = layout.origin
    derived.push({ at: { x: cx, y: cy }, side: 'C', lines: name?.lines, ring: true })
    derived.push({ at: { x: cx, y: cy + r }, side: 'S' })
    derived.push({ at: { x: cx, y: cy - r }, side: 'N' })
    derived.push({ at: { x: cx + r, y: cy }, side: 'E' })
    derived.push({ at: { x: cx - r, y: cy }, side: 'W' })
  } else if (!planned) {
    const parts = subpaths(route.d)
    // Hodet av veien først, så midten og enden, så punkter imellom.
    const points: { x: number; y: number; angle: number }[] = []
    if (parts.length > 0) {
      const all = sample(route.d, 20)
      const head = pathAnchor(parts[0], 0)
      const lastPart = parts[parts.length - 1]
      points.push(head)
      for (const f of [0.5, 1, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875]) {
        points.push(
          f === 1
            ? pathAnchor(lastPart, pathLength(lastPart))
            : all[Math.floor((all.length - 1) * f)],
        )
      }
    }
    for (const p of points) {
      const vertical = Math.abs(Math.sin((p.angle * Math.PI) / 180)) > 0.7
      for (const side of vertical ? SIDES_VERTICAL : SIDES_HORIZONTAL) {
        derived.push({ at: { x: p.x, y: p.y }, side, clear: hub(p) })
      }
    }
    for (const p of points) {
      for (const side of SIDES_DIAGONAL)
        derived.push({ at: { x: p.x, y: p.y }, side, clear: hub(p) })
    }
  } else if (route.hint) {
    const hint = route.hint
    if (hint.circle) {
      const { x, y, r } = hint.circle
      const towards = Math.atan2(hint.start.y - y, hint.start.x - x)
      const facing: Side =
        Math.abs(Math.cos(towards)) > 0.7
          ? Math.cos(towards) < 0
            ? 'W'
            : 'E'
          : Math.sin(towards) < 0
            ? 'N'
            : 'S'
      const around: { side: Side; at: Point }[] = [
        { side: 'W', at: { x: x - r, y } },
        { side: 'E', at: { x: x + r, y } },
        { side: 'N', at: { x, y: y - r } },
        { side: 'S', at: { x, y: y + r } },
      ]
      around.sort((a, b) => (a.side === facing ? -1 : b.side === facing ? 1 : 0))
      for (const c of around) derived.push(c)
      for (const side of SIDES_DIAGONAL) {
        const a = { SE: 45, NE: -45, SW: 135, NW: -135 }[side as 'SE'] * (Math.PI / 180)
        derived.push({ at: { x: x + r * Math.cos(a), y: y + r * Math.sin(a) }, side })
      }
    } else {
      const prev = sample(hint.d, 20)
      const before = prev[prev.length - 2] ?? hint.start
      const dx = hint.end.x - before.x
      const dy = hint.end.y - before.y
      const out: Side = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'E' : 'W') : dy >= 0 ? 'S' : 'N'
      const rest = (['E', 'W', 'N', 'S'] as Side[]).filter((s) => s !== out)
      for (const side of [out, ...rest]) derived.push({ at: hint.end, side })
      for (const side of SIDES_DIAGONAL) derived.push({ at: hint.end, side })
      for (const f of [0.5, 0.75, 0.25]) {
        const p = prev[Math.floor((prev.length - 1) * f)]
        if (p)
          for (const side of [...SIDES_VERTICAL, ...SIDES_DIAGONAL])
            derived.push({ at: { x: p.x, y: p.y }, side })
      }
    }
  }

  // Plasseringene for de små trinnene: den med lavest `until` først, så den mest
  // spesifikke prøves først.
  const alts = (name?.alt === undefined ? [] : Array.isArray(name.alt) ? name.alt : [name.alt])
    .map((alt, i) => ({ alt, i }))
    .sort((a, b) => a.alt.until - b.alt.until || a.i - b.i)
    .map(({ alt }) => alt)
  // Punktene langs linjen (eller antydningen) for plassene til en fremhevet vei.
  const more = (): Candidate[] => {
    const d = planned ? (route.hint?.d ?? '') : route.d
    if (d === '') return []
    const out: Candidate[] = []
    for (const clear of [0, 12]) {
      for (const p of sample(d, MORE_STEP)) {
        for (const side of [...SIDES_HORIZONTAL, ...SIDES_DIAGONAL]) {
          out.push({ at: { x: p.x, y: p.y }, side, clear: clear + hub(p) })
        }
      }
    }
    return out
  }
  return {
    id: route.pathway,
    kind,
    text,
    sub,
    glyph: hasFamilyGlyph(kind, route.mainline),
    flaggable: true,
    wanted,
    more,
    candidates: (tier) => {
      const own = alts
        .filter((alt) => tier >= (alt.from ?? 0) && tier <= alt.until)
        .map((alt): Candidate => ({
          manual: true,
          at: { x: alt.at[0], y: alt.at[1] },
          anchor: alt.anchor,
          offset: alt.offset,
          lines: alt.lines,
          ring: alt.compact === true || (name?.fit === 'ring' && alt.lines !== undefined),
          noSub: alt.sub === false,
          overMembrane: alt.overMembrane,
        }))
      return [...own, ...manual, ...derived]
    },
  }
}

/* ---------- hovedlinjen ---------- */

/**
 * Hovedlinjen i rekkefølge fra stasjonen med `role: start` til den med `role: goal`:
 * veiene med `mainline` og etappene mellom dem. To ledd henger sammen når de har en stasjon
 * felles (en vei har stasjonene til sine egne trinn, en etappe sine to ender). Tom liste når
 * linjen ikke henger sammen.
 */
export function mainlineChain(
  map: MapLayout,
  far: Pick<FarLayout, 'routes' | 'links' | 'landmarks'>,
): string[] {
  const start = far.landmarks.find((l) => l.role === 'start')?.key
  const goal = far.landmarks.find((l) => l.role === 'goal')?.key
  if (!start || !goal) return []
  const units: { id: string; stations: Set<string> }[] = []
  for (const route of far.routes) {
    if (!route.mainline || route.status !== 'drawn') continue
    const stations = new Set<string>()
    for (const edge of map.edges) {
      if (!route.members.includes(edge.pathway)) continue
      // Bare stasjonene selv: en stiplet kopi (kompleks II fra suksinat) er ingen forbindelse.
      for (const key of edge.nodes) stations.add(key)
    }
    units.push({ id: route.pathway, stations })
  }
  for (const link of far.links) units.push({ id: link.id, stations: new Set([link.from, link.to]) })
  // Bredde først fra startstasjonen, gjennom ledd som deler en stasjon.
  const previous = new Map<number, number | null>()
  const queue: number[] = []
  units.forEach((unit, i) => {
    if (unit.stations.has(start)) {
      previous.set(i, null)
      queue.push(i)
    }
  })
  while (queue.length > 0) {
    const i = queue.shift()!
    if (units[i].stations.has(goal)) {
      const chain: string[] = []
      for (let at: number | null = i; at !== null; at = previous.get(at) ?? null)
        chain.unshift(units[at].id)
      return chain
    }
    units.forEach((unit, j) => {
      if (previous.has(j)) return
      if ([...unit.stations].some((key) => units[i].stations.has(key))) {
        previous.set(j, i)
        queue.push(j)
      }
    })
  }
  return []
}
