// Fra struktur til tegneprimitiver: streker, kiler, tekst og omriss. Ren kode uten DOM,
// slik at den kan testes i Vitest og brukes både av <svg>- og <g>-varianten.
//
// Alt regnes ut i bindingslengder og ganges til slutt med `scale`. Tekst plasseres tegn
// for tegn med faste breddemål (omtrent Helvetica/Arial), så resultatet ikke avhenger av
// hvilken skrift nettleseren faktisk har: hver bit er midtstilt på sin egen x.
//
// Bindinger klippes mot etikettene til atomene i hver ende, slik at det ikke trengs
// noen bakgrunnsfarge bak bokstavene. Tegningen kan derfor ligge på hvilken som helst
// flate i kartet.
import {
  implicitHydrogens,
  indexStructure,
  ringAtoms,
  smallestRingThrough,
  type StructureIndex,
} from './chem'
import type { Abbreviation, Atom, Bond, Element, Group, Structure } from './schema'

export interface StructureRenderOptions {
  /** Enheter (piksler i en uskalert SVG) per bindingslengde. Standard 1. */
  scale?: number
  /** Vis karbonnumrene. */
  showNumbers?: boolean
  /**
   * Hvilke numre som vises med `showNumbers`:
   *   own     molekylets egen nummerering (`label`). Standard.
   *   origin  nummeret karbonet har i heksosen (`origin`), for å følge karbonene gjennom
   *           aldolase-trinnet. Står i parentes der det er et annet tall enn molekylets
   *           eget, f.eks. «(4)» på C1 i glyseraldehyd-3-fosfat. Karboner uten kjent
   *           opphav (alt etter glyseraldehyd-3-fosfat) får ikke noe nummer.
   */
  numbering?: 'own' | 'origin'
  /** Tegn fosfatgrupper forkortet i stedet for med alle atomer. */
  compactPhosphate?: boolean
  /** Forkortet fosfat som tekst («OPO₃²⁻») eller som O–Ⓟ. Standard `text`. */
  phosphateStyle?: 'text' | 'symbol'
  /**
   * Skriv karboksylatgrupper som «COO⁻» i stedet for med begge oksygenene, slik figurene i
   * forelesningen gjør. Gruppene finnes automatisk (C med ett =O og ett O⁻).
   */
  compactCarboxylate?: boolean
  /**
   * Forkortingsnivå for store molekyler (`abbreviations` i strukturfilen):
   *   0  hele molekylet, atom for atom. Standard.
   *   1  de største delene som ikke deltar i reaksjonen er slått sammen til bokser
   *   2  bare den delen som reagerer er tegnet; resten er én boks («CoA», «ADP-ribose»)
   * Molekyler uten forkortelser tegnes likt på alle nivåer.
   */
  abbreviation?: AbbreviationLevel
  /** Atomer og bindinger med en av disse taggene utheves. */
  highlightTags?: readonly string[]
  /** Luft rundt tegningen, i bindingslengder. Standard 0,2. */
  padding?: number
}

export type AbbreviationLevel = 0 | 1 | 2

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface LinePrimitive {
  x1: number
  y1: number
  x2: number
  y2: number
  /** Strektykkelse. */
  width: number
  highlight: boolean
}

export interface PolygonPrimitive {
  /** Ferdig `points`-attributt. */
  points: string
  highlight: boolean
}

export type TextKind =
  | 'element'
  | 'hydrogen'
  | 'subscript'
  | 'charge'
  | 'number'
  | 'symbol'
  /** Teksten i boksen til en forkortet del («adenosin»). Hele teksten er én bit. */
  | 'group'

export interface TextPrimitive {
  /** Midt på teksten (bruk text-anchor: middle). */
  x: number
  /** Grunnlinjen. */
  y: number
  text: string
  /** Skriftstørrelse. */
  size: number
  kind: TextKind
  /** Grunnstoffet biten fargelegges som (atomet den hører til), eller `null` for karbonnumre. */
  element: Element | null
  highlight: boolean
  /** Atomet teksten hører til (atom-id i strukturen). */
  atom: string
  /** Plassen teksten opptar. */
  box: Box
  /**
   * Bare for `kind: 'group'`: bredden teksten skal fylle (SVG `textLength`), slik at den
   * passer i boksen uansett hvilken skrift nettleseren har.
   */
  length?: number
}

/** Boksen rundt en forkortet del av molekylet. Teksten ligger i `texts` (kind `group`). */
export interface GroupBoxPrimitive {
  x: number
  y: number
  width: number
  height: number
  /** Hjørneradius. */
  radius: number
  /** Strektykkelse på omrisset. */
  strokeWidth: number
  highlight: boolean
  /** Forkortelsens id i strukturfilen. */
  id: string
  label: string
  /** Atomet utenfor boksen som boksen henger på. */
  attach: string
}

export interface CirclePrimitive {
  cx: number
  cy: number
  r: number
  /** Strektykkelse på omrisset. */
  width: number
  highlight: boolean
}

export interface HaloPrimitive {
  x1: number
  y1: number
  x2: number
  y2: number
  /** Tegnes som strek med runde ender; x1 = x2 og y1 = y2 gir en rund flekk. */
  width: number
}

export interface StructureGeometry {
  /** Omsluttende boks med luft, i samme enheter som primitivene. */
  box: Box
  /** Bakgrunn bak det som er uthevet. Tegnes først, med felles gjennomsiktighet. */
  halos: HaloPrimitive[]
  lines: LinePrimitive[]
  polygons: PolygonPrimitive[]
  circles: CirclePrimitive[]
  texts: TextPrimitive[]
  /** Boksene til forkortede deler (tom liste når ingenting er forkortet). */
  boxes: GroupBoxPrimitive[]
}

/* ---------- mål, i bindingslengder ---------- */

const FONT = 0.54
/** Høyden på store bokstaver som andel av skriftstørrelsen. */
const CAP = 0.716
const SCRIPT = 0.68
const NUMBER_FONT = 0.33
const STROKE = 0.065
const DOUBLE_GAP = 0.16
const BOLD = 0.17
const WEDGE = 0.2
const LABEL_PAD = 0.055
const CELL_GAP = 0.015
const SYMBOL_RADIUS = 0.36
const HALO = 0.62
/** Omrisset bak en uthevet enkeltbinding. */
const BOND_HALO = HALO * 0.6
/** Så mye bredere enn streken er omrisset bak en uthevet bred binding (fet, kile, dobbel). */
const BOND_HALO_MARGIN = 0.45
/** Flekken bak et uthevet hjørne uten bokstav. Litt større enn omrisset bak bindingene. */
const VERTEX_HALO = HALO * 1.2
/** Karbonnummer i en loddrett kjede: avstand fra kjedens akse, fra C-en, og senkning når det står til venstre. */
const CHAIN_NUMBER_INSET = 0.14
const CHAIN_NUMBER_GAP = 0.08
const CHAIN_NUMBER_DROP = 0.09

/** Bredde som andel av skriftstørrelsen. */
const GLYPH_WIDTH: Record<Element, number> = {
  C: 0.722,
  H: 0.722,
  O: 0.778,
  P: 0.667,
  N: 0.722,
  S: 0.667,
  R: 0.722,
}
const DIGIT_WIDTH = 0.556
const SIGN_WIDTH = 0.584
const PAREN_WIDTH = 0.333
const MINUS = '−'
/** Avstand mellom streken i ringen og den indre streken i en dobbeltbinding i en ring. */
const RING_DOUBLE_GAP = 0.17
/** Så mye kortere er den indre streken i hver ende, som andel av bindingen. */
const RING_DOUBLE_INSET = 0.16
/** Boksen til en forkortet del: skrift, luft rundt teksten og avstand fra atomet den henger på. */
const GROUP_FONT = 0.5
const GROUP_PAD_X = 0.22
const GROUP_PAD_Y = 0.2
const GROUP_REACH = 0.7
const GROUP_RADIUS = 0.16

interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Én tekstbit før skalering: `cx`, `cy` er midten av det synlige tegnet. */
interface Cell {
  text: string
  kind: TextKind
  element: Element | null
  size: number
  width: number
  /** Loddrett forskyvning fra linjens midte (senket og hevet skrift). */
  dy: number
  /** Atomet biten uthever seg sammen med. */
  owner: string
  cx: number
  cy: number
}

type Part = Omit<Cell, 'cx' | 'cy'>

const elementPart = (el: Element, owner: string, kind: TextKind = 'element'): Part => ({
  text: el,
  kind,
  element: el,
  size: FONT,
  width: GLYPH_WIDTH[el] * FONT,
  dy: 0,
  owner,
})

/** H som står i etiketten til et annet atom («OH», «CH₂») og får det atomets farge. */
const hydrogenPart = (of: Element, owner: string): Part => ({
  ...elementPart('H', owner, 'hydrogen'),
  element: of,
})

const subscriptPart = (count: number, element: Element, owner: string): Part => {
  const text = String(count)
  return {
    text,
    kind: 'subscript',
    element,
    size: FONT * SCRIPT,
    width: DIGIT_WIDTH * text.length * FONT * SCRIPT,
    dy: 0.18,
    owner,
  }
}

function chargeText(charge: number): string {
  const sign = charge < 0 ? MINUS : '+'
  return Math.abs(charge) === 1 ? sign : `${Math.abs(charge)}${sign}`
}

const chargePart = (charge: number, element: Element, owner: string): Part => {
  const text = chargeText(charge)
  return {
    text,
    kind: 'charge',
    element,
    size: FONT * SCRIPT,
    width: (DIGIT_WIDTH * (text.length - 1) + SIGN_WIDTH) * FONT * SCRIPT,
    dy: -0.2,
    owner,
  }
}

/** Legger bitene etter hverandre slik at biten `anchor` er midtstilt på (x, y). */
function layoutParts(parts: Part[], anchor: number, x: number, y: number): Cell[] {
  const cells: Cell[] = []
  let right = x + parts[anchor].width / 2
  for (let i = anchor; i < parts.length; i++) {
    if (i > anchor) right += CELL_GAP + parts[i].width
    cells.push({ ...parts[i], cx: right - parts[i].width / 2, cy: y + parts[i].dy })
  }
  let left = x - parts[anchor].width / 2
  for (let i = anchor - 1; i >= 0; i--) {
    left -= CELL_GAP + parts[i].width
    cells.unshift({ ...parts[i], cx: left + parts[i].width / 2, cy: y + parts[i].dy })
  }
  return cells
}

const cellHeight = (cell: Pick<Cell, 'size'>) => CAP * cell.size

function cellRect(cell: Cell, pad = LABEL_PAD): Rect {
  const h = cellHeight(cell)
  return {
    x0: cell.cx - cell.width / 2 - pad,
    x1: cell.cx + cell.width / 2 + pad,
    y0: cell.cy - h / 2 - pad,
    y1: cell.cy + h / 2 + pad,
  }
}

/**
 * Delen av linjen a→b som ligger inne i rektangelet, som [t0, t1] med t fra 0 til 1.
 * `null` hvis linjen ikke treffer.
 */
function segmentInRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rect: Rect,
): [number, number] | null {
  let t0 = 0
  let t1 = 1
  const dx = bx - ax
  const dy = by - ay
  const edges: [number, number][] = [
    [-dx, ax - rect.x0],
    [dx, rect.x1 - ax],
    [-dy, ay - rect.y0],
    [dy, rect.y1 - ay],
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null
      continue
    }
    const t = q / p
    if (p < 0) {
      if (t > t1) return null
      t0 = Math.max(t0, t)
    } else {
      if (t < t0) return null
      t1 = Math.min(t1, t)
    }
  }
  return [t0, t1]
}

interface Point {
  x: number
  y: number
}

/** Klipper linjen a→b mot etikettene i hver ende. `null` hvis ingenting blir igjen. */
function clipSegment(a: Point, b: Point, rectsA: Rect[], rectsB: Rect[]): [Point, Point] | null {
  let start = 0
  let end = 1
  for (const rect of rectsA) {
    const hit = segmentInRect(a.x, a.y, b.x, b.y, rect)
    if (hit) start = Math.max(start, hit[1])
  }
  for (const rect of rectsB) {
    const hit = segmentInRect(a.x, a.y, b.x, b.y, rect)
    if (hit) end = Math.min(end, hit[0])
  }
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if ((end - start) * length < 0.08) return null
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  return [at(start), at(end)]
}

const hasTag = (tags: readonly string[], wanted: ReadonlySet<string>) =>
  tags.some((tag) => wanted.has(tag))

/**
 * Bredden av en fri tekst (navnet i en forkortelsesboks) som andel av skriftstørrelsen.
 * Grovt overslag etter Helvetica; teksten strekkes til nøyaktig denne bredden når den tegnes.
 */
function textWidth(text: string): number {
  let width = 0
  for (const char of text) {
    if (/[A-ZÆØÅ]/.test(char)) width += 0.69
    else if (/[fijlrt]/.test(char)) width += 0.31
    else if (/[mw]/.test(char)) width += 0.8
    else if (/[a-zæøå]/.test(char)) width += 0.55
    else if (/[0-9]/.test(char)) width += DIGIT_WIDTH
    else if (char === ' ') width += 0.28
    else if (char === '′' || char === "'") width += 0.22
    else if (/[₀-₉⁰¹²³⁴-⁹⁺⁻]/.test(char)) width += 0.38
    else if (char === 'Ⓟ') width += 0.95
    else if (char === '–' || char === '-') width += 0.45
    else if (char === '(' || char === ')') width += PAREN_WIDTH
    else width += 0.5
  }
  return width
}

/**
 * Karboksylatgruppene: C med nøyaktig tre naboer, der to er O som bare er bundet til dette
 * karbonet, ett med dobbeltbinding og ett med ladning −1.
 */
function carboxylates(structure: Structure, index: StructureIndex) {
  const found: { carbon: Atom; double: Atom; charged: Atom; rest: Atom }[] = []
  for (const carbon of structure.atoms) {
    if (carbon.el !== 'C') continue
    const around = index.neighbours.get(carbon.id) ?? []
    if (around.length !== 3) continue
    const terminalOxygens = around.filter(
      (n) => n.atom.el === 'O' && (index.neighbours.get(n.atom.id) ?? []).length === 1,
    )
    const double = terminalOxygens.find((n) => n.bond.order === 2 && n.atom.charge === 0)
    const charged = terminalOxygens.find((n) => n.bond.order === 1 && n.atom.charge === -1)
    const rest = around.find((n) => n !== double && n !== charged)
    if (double && charged && rest && terminalOxygens.length === 2) {
      found.push({ carbon, double: double.atom, charged: charged.atom, rest: rest.atom })
    }
  }
  return found
}

/** Hvilken side H-ene (og ladningen) skrives på når det ikke er oppgitt. */
function freeSide(atom: Atom, index: StructureIndex): 'left' | 'right' {
  const around = index.neighbours.get(atom.id) ?? []
  const sideways = (sign: number) =>
    around.some((n) => {
      const dx = n.atom.x - atom.x
      const dy = n.atom.y - atom.y
      return Math.sign(dx) === sign && Math.abs(dx) > Math.abs(dy) * 0.6
    })
  return sideways(1) && !sideways(-1) ? 'left' : 'right'
}

interface Drawing {
  /** Etiketten til hvert synlige atom med bokstav. Atomer uten innslag er hjørner. */
  labels: Map<string, Cell[]>
  /** Atomer som ikke tegnes (inne i en forkortet fosfatgruppe eller en forkortet del). */
  hidden: Set<string>
  /** P-atomer som tegnes som Ⓟ. */
  symbols: Set<string>
  /** Forkortede deler som tegnes som boks, med bindingen de henger i. */
  collapsed: { abbreviation: Abbreviation; attach: Atom; root: Atom; bond: Bond }[]
}

/** Forkortelsene som er slått sammen på dette nivået, ytterste først fjernet for indre. */
function collapsedParts(
  structure: Structure,
  index: StructureIndex,
  level: AbbreviationLevel,
): { hidden: Set<string>; collapsed: Drawing['collapsed'] } {
  const hidden = new Set<string>()
  const active = structure.abbreviations.filter((abbreviation) => abbreviation.level <= level)
  for (const abbreviation of active) for (const id of abbreviation.atoms) hidden.add(id)
  const collapsed: Drawing['collapsed'] = []
  for (const abbreviation of active) {
    const inside = new Set(abbreviation.atoms)
    const bond = structure.bonds.find((b) => inside.has(b.a) !== inside.has(b.b))
    if (!bond) continue
    const [rootId, attachId] = inside.has(bond.a) ? [bond.a, bond.b] : [bond.b, bond.a]
    // Ligger delen inni en større forkortet del, er det den ytterste som tegnes.
    if (hidden.has(attachId)) continue
    collapsed.push({
      abbreviation,
      attach: index.atoms.get(attachId)!,
      root: index.atoms.get(rootId)!,
      bond,
    })
  }
  return { hidden, collapsed }
}

function buildLabels(
  structure: Structure,
  index: StructureIndex,
  options: StructureRenderOptions,
): Drawing {
  const labels = new Map<string, Cell[]>()
  const { hidden, collapsed } = collapsedParts(structure, index, options.abbreviation ?? 0)
  const symbols = new Set<string>()
  const compact = options.compactPhosphate === true
  const asSymbol = compact && options.phosphateStyle === 'symbol'

  if (compact) {
    for (const group of structure.groups) {
      if (hidden.has(group.anchor)) continue
      const [p, ...outer] = group.atoms
      for (const id of outer) hidden.add(id)
      if (asSymbol) symbols.add(p)
      else hidden.add(p)
    }
  }

  const carboxylate = new Map<string, ReturnType<typeof carboxylates>[number]>()
  if (options.compactCarboxylate) {
    for (const group of carboxylates(structure, index)) {
      if (hidden.has(group.carbon.id)) continue
      carboxylate.set(group.carbon.id, group)
      hidden.add(group.double.id)
      hidden.add(group.charged.id)
    }
  }

  for (const atom of structure.atoms) {
    if (hidden.has(atom.id)) continue

    if (symbols.has(atom.id)) {
      const part = elementPart('P', atom.id, 'symbol')
      labels.set(atom.id, layoutParts([{ ...part, size: FONT * 0.92 }], 0, atom.x, atom.y))
      continue
    }

    const group = compact && !asSymbol ? index.anchorOf.get(atom.id) : undefined
    if (group) {
      labels.set(atom.id, compactPhosphateLabel(atom, group, index))
      continue
    }

    const acid = carboxylate.get(atom.id)
    if (acid) {
      labels.set(atom.id, compactCarboxylateLabel(acid))
      continue
    }

    if (atom.el === 'C' && !atom.show) continue

    const hydrogens = Math.max(implicitHydrogens(index, atom.id), 0)
    const side = atom.hSide ?? freeSide(atom, index)
    const main = elementPart(atom.el, atom.id)
    const h: Part[] = hydrogens > 0 ? [hydrogenPart(atom.el, atom.id)] : []
    if (hydrogens > 1) h.push(subscriptPart(hydrogens, atom.el, atom.id))
    const charge: Part[] = atom.charge !== 0 ? [chargePart(atom.charge, atom.el, atom.id)] : []

    if ((side === 'up' || side === 'down') && hydrogens > 0) {
      // H over eller under bokstaven, slik N–H tegnes øverst eller nederst i en ring.
      const rise = (CAP * FONT + 0.1) * (side === 'up' ? -1 : 1)
      labels.set(atom.id, [
        ...layoutParts([main, ...charge], 0, atom.x, atom.y),
        ...layoutParts(h, 0, atom.x, atom.y + rise),
      ])
    } else if (side === 'right' || side === 'up' || side === 'down') {
      labels.set(atom.id, layoutParts([main, ...h, ...charge], 0, atom.x, atom.y))
    } else if (hydrogens > 0) {
      // «⁺H₃N–»: ladningen ytterst, så den ikke blir stående oppå bindingen.
      labels.set(
        atom.id,
        layoutParts([...charge, ...h, main], charge.length + h.length, atom.x, atom.y),
      )
    } else {
      labels.set(atom.id, layoutParts([...charge, main], charge.length, atom.x, atom.y))
    }
  }
  return { labels, hidden, symbols, collapsed }
}

/**
 * «COO⁻» mot høyre, eller «⁻OOC» når resten av molekylet ligger til høyre for gruppen.
 * Karbonet står på atomets plass, så bindingen inn til gruppen treffer C-en.
 */
function compactCarboxylateLabel(group: ReturnType<typeof carboxylates>[number]): Cell[] {
  const { carbon, double, charged, rest } = group
  const c = elementPart('C', carbon.id)
  const first = elementPart('O', double.id)
  const second = elementPart('O', charged.id)
  const charge = chargePart(-1, 'O', charged.id)
  if (rest.x - carbon.x > 0.25) {
    return layoutParts([charge, second, first, c], 3, carbon.x, carbon.y)
  }
  return layoutParts([c, first, second, charge], 0, carbon.x, carbon.y)
}

/** «OPO₃²⁻» mot høyre eller «²⁻O₃PO» mot venstre, med ester-oksygenet på atomets plass. */
function compactPhosphateLabel(anchor: Atom, group: Group, index: StructureIndex): Cell[] {
  const [pId, ...outer] = group.atoms
  const p = index.atoms.get(pId)!
  const total = group.atoms.reduce((sum, id) => sum + (index.atoms.get(id)?.charge ?? 0), 0)
  const first = elementPart('O', anchor.id)
  const rest: Part[] = [elementPart('P', pId), elementPart('O', pId)]
  if (outer.length > 1) rest.push(subscriptPart(outer.length, 'O', pId))
  const charge: Part[] = total !== 0 ? [chargePart(total, 'O', pId)] : []

  // Står fosfatgruppen rett over eller under ankeret (3′-fosfatet i CoA), velges den siden
  // der det ikke står et annet atom i veien for teksten.
  const blocked = (sign: number) =>
    [...index.atoms.values()].some(
      (other) =>
        other.id !== anchor.id &&
        !group.atoms.includes(other.id) &&
        Math.abs(other.y - anchor.y) < 0.45 &&
        (other.x - anchor.x) * sign > 0.3 &&
        (other.x - anchor.x) * sign < 2.4,
    )
  const upright = Math.abs(p.x - anchor.x) <= 0.25
  if (p.x - anchor.x < -0.25 || (upright && blocked(1) && !blocked(-1))) {
    // Speilvendt: ladningen først, ester-O sist.
    const [phosphorus, oxygen, ...count] = rest
    const parts = [...charge, oxygen, ...count, phosphorus, first]
    return layoutParts(parts, parts.length - 1, anchor.x, anchor.y)
  }
  return layoutParts([first, ...rest, ...charge], 0, anchor.x, anchor.y)
}

/** Bredden av et karbonnummer som andel av skriftstørrelsen: «4» eller «(4)». */
const numberWidth = (text: string) =>
  [...text].reduce(
    (sum, char) => sum + (char === '(' || char === ')' ? PAREN_WIDTH : DIGIT_WIDTH),
    0,
  )

interface DrawnLine {
  a: Point
  b: Point
  /** Halv strektykkelse. */
  reach: number
}

/**
 * Plass til karbonnummeret.
 *
 * I en loddrett kjede (Fischer) har nummeret fast plass, slik lærebøkene setter det: som
 * en liten hevet indeks oppe til venstre for C-en, mellom bindingen mot venstre og
 * bindingen oppover. Der en binding går skrått opp mot venstre (C=O i en karboksylgruppe)
 * står det rett til venstre for C-en i stedet. Numrene havner da aldri i mellomrommet under
 * karbonet, der de kan leses som om de hørte til raden under.
 *
 * Ellers (ringer og når den faste plassen er opptatt) velges den av åtte retninger rundt
 * atomet som ligger lengst (i vinkel) fra bindingene, og som verken dekker en etikett eller
 * krysser en strek.
 */
function placeNumber(
  atom: Atom,
  text: string,
  labelled: boolean,
  bondAngles: number[],
  outward: Point | null,
  obstacles: Rect[],
  segments: { a: Point; b: Point; reach: number }[],
  chain: DrawnLine[] | null,
): Cell {
  const size = NUMBER_FONT
  const width = numberWidth(text) * size
  const cell = (cx: number, cy: number): Cell => ({
    text,
    kind: 'number',
    element: null,
    size,
    width,
    dy: 0,
    owner: atom.id,
    cx,
    cy,
  })
  if (atom.labelOffset) return cell(atom.x + atom.labelOffset[0], atom.y + atom.labelOffset[1])

  if (chain) {
    const halfWidth = width / 2
    const halfHeight = (CAP * size) / 2
    const glyphHalfWidth = labelled ? (GLYPH_WIDTH.C * FONT) / 2 : 0
    const glyphHalfHeight = labelled ? (CAP * FONT) / 2 : 0
    const slots: [number, number][] = [
      [-(CHAIN_NUMBER_INSET + halfWidth), -(glyphHalfHeight + CHAIN_NUMBER_GAP + halfHeight)],
      [-(glyphHalfWidth + CHAIN_NUMBER_GAP + halfWidth), CHAIN_NUMBER_DROP],
    ]
    for (const [dx, dy] of slots) {
      const candidate = cell(atom.x + dx, atom.y + dy)
      const rect = cellRect(candidate, 0.03)
      const covered = obstacles.some(
        (other) =>
          rect.x0 < other.x1 && rect.x1 > other.x0 && rect.y0 < other.y1 && rect.y1 > other.y0,
      )
      const crossed = chain.some((line) =>
        segmentInRect(line.a.x, line.a.y, line.b.x, line.b.y, {
          x0: rect.x0 - line.reach,
          x1: rect.x1 + line.reach,
          y0: rect.y0 - line.reach,
          y1: rect.y1 + line.reach,
        }),
      )
      if (!covered && !crossed) return candidate
    }
  }

  const [diagonalX, diagonalY, sideways, upDown] = labelled
    ? [0.4, 0.4, 0.52, 0.48]
    : [0.25, 0.25, 0.34, 0.34]
  // Rekkefølgen avgjør ved likt resultat.
  const candidates: [number, number][] = [
    [-diagonalX, diagonalY],
    [diagonalX, diagonalY],
    [-diagonalX, -diagonalY],
    [diagonalX, -diagonalY],
    [-sideways, 0],
    [sideways, 0],
    [0, upDown],
    [0, -upDown],
  ]
  let best = cell(atom.x + candidates[0][0], atom.y + candidates[0][1])
  let bestScore = Infinity
  candidates.forEach(([dx, dy], i) => {
    const candidate = cell(atom.x + dx, atom.y + dy)
    const rect = cellRect(candidate, 0.04)
    const angle = Math.atan2(dy, dx)
    const clearance = bondAngles.reduce((least, other) => {
      const diff = Math.abs(angle - other) % (2 * Math.PI)
      return Math.min(least, diff > Math.PI ? 2 * Math.PI - diff : diff)
    }, Math.PI)
    let score = i * 0.01 - clearance
    // Ringatomer: helst på utsiden av ringen.
    if (outward) score -= (0.5 * (dx * outward.x + dy * outward.y)) / Math.hypot(dx, dy)
    for (const other of obstacles) {
      if (rect.x0 < other.x1 && rect.x1 > other.x0 && rect.y0 < other.y1 && rect.y1 > other.y0) {
        score += 1000
      }
    }
    for (const segment of segments) {
      const grown = {
        x0: rect.x0 - segment.reach,
        x1: rect.x1 + segment.reach,
        y0: rect.y0 - segment.reach,
        y1: rect.y1 + segment.reach,
      }
      if (segmentInRect(segment.a.x, segment.a.y, segment.b.x, segment.b.y, grown)) score += 1000
    }
    if (score < bestScore) {
      bestScore = score
      best = candidate
    }
  })
  return best
}

/** Teksten i karbonnummeret, eller `null` når atomet ikke skal ha noe nummer. */
function numberText(atom: Atom, numbering: 'own' | 'origin'): string | null {
  if (numbering === 'own') return atom.label ?? null
  if (!atom.origin) return null
  return atom.origin === atom.label ? atom.origin : `(${atom.origin})`
}

/** Bredden bindingen selv tegnes med, på det bredeste. */
function bondDrawnWidth(bond: Bond): number {
  if (bond.perspective) return BOLD
  if (bond.stereo === 'wedge' || bond.stereo === 'hash') return WEDGE
  if (bond.order === 2) return DOUBLE_GAP + STROKE
  return STROKE
}

/** Bredden på omrisset bak en uthevet binding: alltid godt synlig på begge sider av streken. */
function bondHaloWidth(bond: Bond): number {
  const drawn = bondDrawnWidth(bond)
  return drawn <= STROKE ? BOND_HALO : Math.max(BOND_HALO, drawn + BOND_HALO_MARGIN)
}

const round = (value: number) => Math.round(value * 1000) / 1000

/** Regner ut alt som skal tegnes for én struktur. */
export function layoutStructure(
  structure: Structure,
  options: StructureRenderOptions = {},
): StructureGeometry {
  const scale = options.scale ?? 1
  const padding = options.padding ?? 0.2
  const wanted = new Set(options.highlightTags ?? [])
  const index = indexStructure(structure)
  const { labels, hidden, symbols, collapsed } = buildLabels(structure, index, options)

  const atomLit = new Map(structure.atoms.map((atom) => [atom.id, hasTag(atom.tags, wanted)]))
  const bondLit = (bond: Bond) =>
    hasTag(bond.tags, wanted) || (atomLit.get(bond.a) === true && atomLit.get(bond.b) === true)

  const clipRects = new Map<string, Rect[]>()
  for (const [id, cells] of labels) {
    if (symbols.has(id)) {
      const atom = index.atoms.get(id)!
      const r = SYMBOL_RADIUS
      clipRects.set(id, [{ x0: atom.x - r, x1: atom.x + r, y0: atom.y - r, y1: atom.y + r }])
    } else {
      clipRects.set(
        id,
        cells.map((cell) => cellRect(cell)),
      )
    }
  }

  const lines: LinePrimitive[] = []
  const polygons: PolygonPrimitive[] = []
  const circles: CirclePrimitive[] = []
  const halos: HaloPrimitive[] = []
  const groupBoxes: (Rect & {
    highlight: boolean
    id: string
    label: string
    attach: string
    root: string
  })[] = []
  const cells: (Cell & { highlight: boolean })[] = []
  const extent: Rect = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  const grow = (x: number, y: number, reach = 0) => {
    extent.x0 = Math.min(extent.x0, x - reach)
    extent.x1 = Math.max(extent.x1, x + reach)
    extent.y0 = Math.min(extent.y0, y - reach)
    extent.y1 = Math.max(extent.y1, y + reach)
  }
  const line = (a: Point, b: Point, width: number, highlight: boolean) => {
    lines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width, highlight })
    grow(a.x, a.y, width / 2)
    grow(b.x, b.y, width / 2)
  }
  const polygon = (points: Point[], highlight: boolean) => {
    polygons.push({
      points: points.map((p) => `${round(p.x * scale)},${round(p.y * scale)}`).join(' '),
      highlight,
    })
    for (const p of points) grow(p.x, p.y, STROKE / 2)
  }
  const halo = (a: Point, b: Point, width: number) => {
    halos.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width })
    grow(a.x, a.y, width / 2)
    grow(b.x, b.y, width / 2)
  }

  /* ---------- bindinger ---------- */

  const visibleBonds = structure.bonds.filter((bond) => !hidden.has(bond.a) && !hidden.has(bond.b))
  for (const bond of visibleBonds) {
    const a = index.atoms.get(bond.a)!
    const b = index.atoms.get(bond.b)!
    const rectsA = clipRects.get(a.id) ?? []
    const rectsB = clipRects.get(b.id) ?? []
    const highlight = bondLit(bond)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    const shifted = (p: Point, by: number): Point => ({ x: p.x + nx * by, y: p.y + ny * by })

    // Omrisset følger strekens egen bredde. Ellers ville det forsvinne bak en fet binding
    // foran i en ring, og bak de to strekene i en dobbeltbinding.
    if (highlight) halo(a, b, bondHaloWidth(bond))

    const ring = bond.order === 2 ? smallestRingThrough(index, bond.a, bond.b) : null
    if (ring) {
      // Dobbeltbinding i en ring: én strek i ringen og én kortere strek på innsiden.
      const centre = {
        x: ring.reduce((sum, id) => sum + index.atoms.get(id)!.x, 0) / ring.length,
        y: ring.reduce((sum, id) => sum + index.atoms.get(id)!.y, 0) / ring.length,
      }
      const inward = Math.sign((centre.x - a.x) * nx + (centre.y - a.y) * ny) || 1
      const outer = clipSegment(a, b, rectsA, rectsB)
      if (outer) line(outer[0], outer[1], STROKE, highlight)
      const along = (t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      const inner = clipSegment(
        shifted(along(RING_DOUBLE_INSET), inward * RING_DOUBLE_GAP),
        shifted(along(1 - RING_DOUBLE_INSET), inward * RING_DOUBLE_GAP),
        rectsA,
        rectsB,
      )
      if (inner) line(inner[0], inner[1], STROKE, highlight)
      continue
    }

    if (bond.order === 2) {
      for (const side of [-1, 1]) {
        const offset = (side * DOUBLE_GAP) / 2
        const clipped = clipSegment(shifted(a, offset), shifted(b, offset), rectsA, rectsB)
        if (clipped) line(clipped[0], clipped[1], STROKE, highlight)
      }
      continue
    }

    const clipped = clipSegment(a, b, rectsA, rectsB)
    if (!clipped) continue
    const [start, end] = clipped

    if (bond.perspective === 'bold') {
      line(start, end, BOLD, highlight)
    } else if (bond.perspective === 'wedge' || bond.stereo === 'wedge') {
      const wide = bond.perspective ? BOLD / 2 : WEDGE / 2
      const narrow = STROKE / 2
      polygon(
        [shifted(start, narrow), shifted(end, wide), shifted(end, -wide), shifted(start, -narrow)],
        highlight,
      )
    } else if (bond.stereo === 'hash') {
      const steps = 6
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps
        const at = { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
        const half = STROKE / 2 + (WEDGE / 2) * t
        line(shifted(at, half), shifted(at, -half), STROKE * 0.8, highlight)
      }
    } else {
      line(start, end, STROKE, highlight)
    }
  }

  /* ---------- forkortede deler ---------- */

  for (const { abbreviation, attach, root, bond } of collapsed) {
    const width = textWidth(abbreviation.label) * GROUP_FONT + 2 * GROUP_PAD_X
    const height = CAP * GROUP_FONT + 2 * GROUP_PAD_Y
    const length = Math.hypot(root.x - attach.x, root.y - attach.y) || 1
    const dx = (root.x - attach.x) / length
    const dy = (root.y - attach.y) / length
    // Boksen er bred og lav. Peker bindingen noenlunde sidelengs, henger boksen i midten av
    // en kortside; peker den opp eller ned, i midten av en langside. Da kommer aldri et
    // hjørne av boksen nær atomet den henger på.
    const sideways = Math.abs(dx) > 0.35
    const centre = abbreviation.at
      ? { x: abbreviation.at[0], y: abbreviation.at[1] }
      : {
          x: attach.x + dx * GROUP_REACH + (sideways ? (Math.sign(dx) * width) / 2 : 0),
          y: attach.y + dy * GROUP_REACH + (sideways ? 0 : (Math.sign(dy) * height) / 2),
        }
    const rect: Rect = {
      x0: centre.x - width / 2,
      x1: centre.x + width / 2,
      y0: centre.y - height / 2,
      y1: centre.y + height / 2,
    }
    const highlight = hasTag(abbreviation.tags, wanted)
    groupBoxes.push({
      ...rect,
      highlight,
      id: abbreviation.id,
      label: abbreviation.label,
      attach: attach.id,
      root: root.id,
    })
    grow(rect.x0, rect.y0, STROKE / 2)
    grow(rect.x1, rect.y1, STROKE / 2)
    const clipped = clipSegment(attach, centre, clipRects.get(attach.id) ?? [], [rect])
    if (clipped) line(clipped[0], clipped[1], STROKE, hasTag(bond.tags, wanted))
    if (highlight) {
      const mid = (rect.y0 + rect.y1) / 2
      halo({ x: rect.x0 + height / 2, y: mid }, { x: rect.x1 - height / 2, y: mid }, height + 0.3)
    }
  }

  /* ---------- etiketter ---------- */

  for (const [id, atomCells] of labels) {
    const atom = index.atoms.get(id)!
    if (symbols.has(id)) {
      const lit = atomLit.get(id) === true
      circles.push({
        cx: atom.x,
        cy: atom.y,
        r: SYMBOL_RADIUS - 0.04,
        width: STROKE,
        highlight: lit,
      })
      grow(atom.x, atom.y, SYMBOL_RADIUS)
    }
    for (const cell of atomCells) {
      const highlight = atomLit.get(cell.owner) === true
      cells.push({ ...cell, highlight })
      if (highlight) halo({ x: cell.cx, y: cell.cy }, { x: cell.cx, y: cell.cy }, HALO)
    }
  }
  // Uthevede hjørner uten bokstav får også en flekk.
  for (const atom of structure.atoms) {
    if (atomLit.get(atom.id) && !labels.has(atom.id) && !hidden.has(atom.id)) {
      halo(atom, atom, VERTEX_HALO)
    }
  }

  /* ---------- karbonnumre ---------- */

  if (options.showNumbers) {
    const obstacles = [...cells.map((cell) => cellRect(cell, 0.04)), ...groupBoxes]
    const segments = visibleBonds.map((bond) => ({
      a: index.atoms.get(bond.a)!,
      b: index.atoms.get(bond.b)!,
      reach: bond.perspective ? BOLD / 2 + 0.03 : bond.order === 2 ? DOUBLE_GAP / 2 + 0.06 : 0.05,
    }))
    const ring = ringAtoms(structure).map((id) => index.atoms.get(id)!)
    const inRing = new Set(ring.map((atom) => atom.id))
    const centre = {
      x: ring.reduce((sum, atom) => sum + atom.x, 0) / (ring.length || 1),
      y: ring.reduce((sum, atom) => sum + atom.y, 0) / (ring.length || 1),
    }
    const ringCentre =
      ring.length > 0
        ? (atom: Atom): Point => {
            const length = Math.hypot(atom.x - centre.x, atom.y - centre.y) || 1
            return { x: (atom.x - centre.x) / length, y: (atom.y - centre.y) / length }
          }
        : null
    // Loddrett kjede: nummeret har fast plass og prøves mot strekene slik de faktisk er tegnet.
    const chain =
      structure.projection === 'fischer'
        ? lines.map((l) => ({
            a: { x: l.x1, y: l.y1 },
            b: { x: l.x2, y: l.y2 },
            reach: l.width / 2,
          }))
        : null
    for (const atom of structure.atoms) {
      const text = numberText(atom, options.numbering ?? 'own')
      if (!text || hidden.has(atom.id)) continue
      const bondAngles = (index.neighbours.get(atom.id) ?? [])
        .filter((n) => !hidden.has(n.atom.id))
        .map((n) => Math.atan2(n.atom.y - atom.y, n.atom.x - atom.x))
      const fromCentre = ringCentre && inRing.has(atom.id) ? ringCentre(atom) : null
      const cell = placeNumber(
        atom,
        text,
        labels.has(atom.id),
        bondAngles,
        fromCentre,
        obstacles,
        segments,
        atom.el === 'C' ? chain : null,
      )
      cells.push({ ...cell, highlight: false })
      obstacles.push(cellRect(cell, 0.04))
    }
  }

  for (const cell of cells) {
    const rect = cellRect(cell, 0)
    grow(rect.x0, rect.y0)
    grow(rect.x1, rect.y1)
  }
  if (!Number.isFinite(extent.x0)) {
    for (const atom of structure.atoms) grow(atom.x, atom.y)
  }

  /* ---------- skalering ---------- */

  const s = (value: number) => round(value * scale)
  const box = (rect: Rect): Box => ({
    x: s(rect.x0),
    y: s(rect.y0),
    width: s(rect.x1 - rect.x0),
    height: s(rect.y1 - rect.y0),
  })
  return {
    box: box({
      x0: extent.x0 - padding,
      y0: extent.y0 - padding,
      x1: extent.x1 + padding,
      y1: extent.y1 + padding,
    }),
    halos: halos.map((h) => ({
      x1: s(h.x1),
      y1: s(h.y1),
      x2: s(h.x2),
      y2: s(h.y2),
      width: s(h.width),
    })),
    lines: lines.map((l) => ({
      x1: s(l.x1),
      y1: s(l.y1),
      x2: s(l.x2),
      y2: s(l.y2),
      width: s(l.width),
      highlight: l.highlight,
    })),
    polygons,
    circles: circles.map((c) => ({
      cx: s(c.cx),
      cy: s(c.cy),
      r: s(c.r),
      width: s(c.width),
      highlight: c.highlight,
    })),
    texts: [
      ...cells.map((cell) => ({
        x: s(cell.cx),
        y: s(cell.cy + cellHeight(cell) / 2),
        text: cell.text,
        size: s(cell.size),
        kind: cell.kind,
        element: cell.element,
        highlight: cell.highlight,
        atom: cell.owner,
        box: box(cellRect(cell, 0)),
      })),
      ...groupBoxes.map((group): TextPrimitive => {
        const cy = (group.y0 + group.y1) / 2
        const inner: Rect = {
          x0: group.x0 + GROUP_PAD_X,
          x1: group.x1 - GROUP_PAD_X,
          y0: cy - (CAP * GROUP_FONT) / 2,
          y1: cy + (CAP * GROUP_FONT) / 2,
        }
        return {
          x: s((group.x0 + group.x1) / 2),
          y: s(inner.y1),
          text: group.label,
          size: s(GROUP_FONT),
          kind: 'group',
          element: null,
          highlight: group.highlight,
          atom: group.root,
          box: box(inner),
          length: s(inner.x1 - inner.x0),
        }
      }),
    ],
    boxes: groupBoxes.map((group) => ({
      ...box(group),
      radius: s(GROUP_RADIUS),
      strokeWidth: s(STROKE * 0.8),
      highlight: group.highlight,
      id: group.id,
      label: group.label,
      attach: group.attach,
    })),
  }
}

/** Bare den omsluttende boksen, f.eks. for å sette av plass i kartet. */
export function structureBox(structure: Structure, options: StructureRenderOptions = {}): Box {
  return layoutStructure(structure, options).box
}

/**
 * Hvor et atom ligger i tegningen: samme koordinater som layoutStructure() gir med samme
 * `scale`. Stedet avhenger ikke av de andre valgene, og gjelder også når atomet er skjult i
 * en forkortelsesboks. `null` hvis strukturen ikke har atomet.
 */
export function structureAtomPoint(
  structure: Structure,
  atomId: string,
  scale = 1,
): { x: number; y: number } | null {
  const atom = structure.atoms.find((candidate) => candidate.id === atomId)
  return atom ? { x: round(atom.x * scale), y: round(atom.y * scale) } : null
}

export interface StructurePlacement {
  /** Punktet i den ytre SVG-en tegningen plasseres etter. Standard (0, 0). */
  x?: number
  y?: number
  /** `center`: midten av tegningens boks i (x, y). `origin`: strukturens eget origo. Standard `center`. */
  anchor?: 'center' | 'origin'
  /**
   * Atom-id som skal ligge nøyaktig i (x, y); går foran `anchor`. Brukes når to tegninger
   * av et par (ATP/ADP, NAD⁺/NADH, malat/oksaloacetat) skal ligge slik at de felles
   * atomene dekker hverandre og bare det som endres flytter seg: gi begge samme (x, y) og
   * hvert sitt atom som svarer til hverandre. Finnes ikke atomet, brukes `anchor`.
   */
  alignAtom?: string
  /** Piksler per bindingslengde, som i tegningen. Standard 1. */
  scale?: number
}

/**
 * Forskyvningen (translate) som legger en tegning der `placement` sier. `box` er tegningens
 * boks fra layoutStructure() eller structureBox() med samme `scale`. Boksen tegningen
 * opptar i den ytre SVG-en er `box` flyttet med denne forskyvningen.
 */
export function structureOffset(
  structure: Structure,
  box: Box,
  placement: StructurePlacement = {},
): { x: number; y: number } {
  const { x = 0, y = 0, anchor = 'center', alignAtom, scale = 1 } = placement
  const point = alignAtom === undefined ? null : structureAtomPoint(structure, alignAtom, scale)
  if (point) return { x: x - point.x, y: y - point.y }
  if (anchor === 'origin') return { x, y }
  return { x: x - (box.x + box.width / 2), y: y - (box.y + box.height / 2) }
}

/**
 * Alle tagger som finnes i strukturen (på atomer og bindinger), sortert.
 * Nyttig for å tilby utheving uten å kjenne ordforrådet på forhånd.
 */
export function structureTags(structure: Structure): string[] {
  const tags = new Set<string>()
  for (const atom of structure.atoms) for (const tag of atom.tags) tags.add(tag)
  for (const bond of structure.bonds) for (const tag of bond.tags) tags.add(tag)
  return [...tags].sort()
}

/* ---------- detaljnivå ---------- */

/** Under dette (piksler per bindingslengde) blir indekser og ladninger for små til å leses. */
export const STRUCTURE_MIN_SIZE = 20
/** Fra denne størrelsen er det plass og lesbarhet til å tegne fosfatgruppene atom for atom. */
export const STRUCTURE_FULL_PHOSPHATE_SIZE = 22
/** Fra denne størrelsen er karbonnumrene store nok til å leses (ca. 9 px). */
export const STRUCTURE_NUMBERS_SIZE = 28

export interface StructureDetail {
  /** `false`: for lite til å leses. Vis navnet i stedet for tegningen. */
  draw: boolean
  /** Forkort fosfatgruppene til «OPO₃²⁻». */
  compactPhosphate: boolean
  /** Om karbonnumre er lesbare. Kombineres med brukerens eget valg. */
  showNumbers: boolean
  /** Bare når `fit` er oppgitt: forkortingsnivået som får molekylet til å passe. */
  abbreviation?: AbbreviationLevel
  /** Bare når `fit` er oppgitt: skriv karboksylat som «COO⁻» for å spare plass. */
  compactCarboxylate?: boolean
  /** Bare når `fit` er oppgitt: `false` hvis tegningen ikke passer selv på det mest forkortede nivået. */
  fits?: boolean
}

/** Plassen en tegning har til rådighet, i samme enhet som `pixelsPerBond` (piksler). */
export interface StructureFit {
  structure: Structure
  maxWidth?: number
  maxHeight?: number
}

/** Det høyeste forkortingsnivået strukturen har (0 når den ikke har forkortelser). */
export function structureLevels(structure: Structure): AbbreviationLevel {
  return structure.abbreviations.reduce<AbbreviationLevel>(
    (highest, abbreviation) => (abbreviation.level > highest ? abbreviation.level : highest),
    0,
  )
}

/**
 * Anbefalt detaljnivå for en gitt størrelse på skjermen.
 *
 * `pixelsPerBond` er størrelsen slik brukeren ser den: `size` ganget med kartets zoom når
 * tegningen ligger inne i en zoomet SVG. All tekst i tegningen skalerer med størrelsen
 * (bokstaver 0,54, indekser og ladninger 0,37 og karbonnumre 0,33 bindingslengder), så
 * under grensene er de ikke lesbare:
 *
 *   under 20   ikke tegn strukturen
 *   20 til 22  forkortet fosfat, ingen karbonnumre
 *   22 til 28  alle atomer, ingen karbonnumre
 *   fra 28     alle atomer, karbonnumre kan vises
 *
 * Med `fit` (strukturen og plassen den har) velges i tillegg hvor mye av et stort molekyl
 * som skal slås sammen: det minst forkortede nivået som får plass prøves først, i denne
 * rekkefølgen: alt tegnet; karboksylat som «COO⁻»; forkortingsnivå 1; nivå 2. Får ikke
 * det mest forkortede plass heller, er `fits` usann, og kartet bør vise navnet i stedet.
 * Uten `fit` er svaret det samme som før (ingen av de tre siste feltene).
 */
export function structureDetail(pixelsPerBond: number, fit?: StructureFit): StructureDetail {
  const detail: StructureDetail = {
    draw: pixelsPerBond >= STRUCTURE_MIN_SIZE,
    compactPhosphate: pixelsPerBond < STRUCTURE_FULL_PHOSPHATE_SIZE,
    showNumbers: pixelsPerBond >= STRUCTURE_NUMBERS_SIZE,
  }
  if (!fit) return detail

  const highest = structureLevels(fit.structure)
  const attempts: { abbreviation: AbbreviationLevel; compactCarboxylate: boolean }[] = [
    { abbreviation: 0, compactCarboxylate: false },
    { abbreviation: 0, compactCarboxylate: true },
  ]
  for (let level = 1; level <= highest; level++) {
    attempts.push({ abbreviation: level as AbbreviationLevel, compactCarboxylate: true })
  }
  const fitsAt = (attempt: (typeof attempts)[number]) => {
    const box = structureBox(fit.structure, {
      scale: pixelsPerBond,
      compactPhosphate: detail.compactPhosphate,
      ...attempt,
    })
    return (
      box.width <= (fit.maxWidth ?? Infinity) + 1e-6 &&
      box.height <= (fit.maxHeight ?? Infinity) + 1e-6
    )
  }
  const chosen = attempts.find(fitsAt)
  return { ...detail, ...(chosen ?? attempts[attempts.length - 1]), fits: chosen !== undefined }
}
