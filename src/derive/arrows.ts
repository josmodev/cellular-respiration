// Pilsystemet: mål og former for reaksjonspilene på kartet. Rene funksjoner uten
// nettleser eller Svelte, slik at geometrien kan enhetstestes.
//
// Tre slags mål brukes (se også src/derive/layout.ts):
//   verdensenheter   baner og posisjoner
//   etikettenheter   strekbredder, merker og avstanden fra stasjonen. Skaleres med --ls.
//   hodeenheter      pilhodene. Ett hode tegnes med spissen i origo og peker mot +x, og
//                    skaleres med --ls × --hs (hodeskalaen på gjeldende trinn).
//
// Ingenting her kjenner en bestemt reaksjon: kartet velger form ut fra om trinnet er
// reversibelt, om det går flere ganger, og hvilken vei veien går.

/* ---------- trinn ---------- */

/**
 * Størrelsestrinnene pilene tegnes i. «compact» og «mid» ligger begge i zoomnivået «vei»,
 * «near» er nivået «reaksjon» og «atom» er nivået med strukturformler. Hvilket trinn som
 * gjelder ved en gitt zoom, avgjøres i src/map/lod.ts.
 */
export type ArrowStep = 'compact' | 'mid' | 'near' | 'atom'

export const ARROW_STEPS: readonly ArrowStep[] = ['compact', 'mid', 'near', 'atom']

export interface StepScale {
  /** Hodeskala: pilhodene tegnes i etikettenheter × hs. */
  hs: number
  /** Strekskala: alle strekbredder ganges med ws. */
  ws: number
  /** Merkeskala: trinnummeret tegnes i etikettenheter × bs. */
  bs: number
}

export const STEP_SCALE: Record<ArrowStep, StepScale> = {
  compact: { hs: 0.66, ws: 0.86, bs: 0.8 },
  mid: { hs: 0.78, ws: 0.9, bs: 0.84 },
  near: { hs: 1, ws: 1, bs: 1 },
  atom: { hs: 1.12, ws: 1.15, bs: 1 },
}

/* ---------- skaft ---------- */

/** Strekbredder i etikettenheter (før strekskalaen). */
export const SHAFT = {
  reversible: 4,
  irreversible: 5.2,
  /** Dobbeltspor: hele bredden, med kanalen i midten. */
  doubleReversible: 9.4,
  doubleIrreversible: 10.6,
  /** Kanalen mellom de to sporene i et dobbeltspor. */
  channel: 2.4,
  /** Så mye bredere enn skaftet er den mørke konturen under (halvparten på hver side). */
  casing: 2.2,
  /** Glorien bak et valgt trinn, og treffflaten for klikk. */
  halo: 24,
} as const

export function shaftWidth(irreversible: boolean, multiple: boolean): number {
  if (multiple) return irreversible ? SHAFT.doubleIrreversible : SHAFT.doubleReversible
  return irreversible ? SHAFT.irreversible : SHAFT.reversible
}

/** Avstanden fra midtlinjen til midten av hvert spor i et dobbeltspor (etikettenheter). */
export function laneOffset(irreversible: boolean): number {
  return (shaftWidth(irreversible, true) + SHAFT.channel) / 4
}

/* ---------- pilhoder ---------- */

/**
 * irreversible  én vei: ett stort hode, og skaftet sveller inn i det
 * forward       reversibelt trinn, hodet i veiens retning
 * return        reversibelt trinn, det mindre hodet tilbake
 * double…       det samme for dobbeltspor (ett felles hode for begge sporene)
 */
export type HeadKind =
  'irreversible' | 'forward' | 'return' | 'doubleIrreversible' | 'doubleForward' | 'doubleReturn'

export const HEAD_KINDS: readonly HeadKind[] = [
  'irreversible',
  'forward',
  'return',
  'doubleIrreversible',
  'doubleForward',
  'doubleReturn',
]

export interface HeadSize {
  /** Lengden fra spissen til mothakene. */
  L: number
  /** Halve bredden over mothakene. */
  H: number
  /** Hvor langt bakkanten er feid inn: halsen ligger d foran mothakene. */
  d: number
  /** Lengden på overgangen der skaftet sveller inn i halsen. */
  fl: number
  /** Hvor mye bredere enn skaftet halsen er, på hver side. */
  nx: number
}

const HEADS: Record<HeadKind, HeadSize> = {
  irreversible: { L: 29, H: 14, d: 6.5, fl: 26, nx: 2.2 },
  forward: { L: 24, H: 11.5, d: 5, fl: 10, nx: 1.5 },
  return: { L: 16, H: 8, d: 3.4, fl: 7, nx: 1.5 },
  doubleIrreversible: { L: 32, H: 18.5, d: 7.5, fl: 28, nx: 2.4 },
  doubleForward: { L: 27, H: 15.5, d: 6, fl: 12, nx: 1.5 },
  doubleReturn: { L: 18.5, H: 12, d: 4, fl: 8, nx: 1.5 },
}

const IRREVERSIBLE_KINDS: readonly HeadKind[] = ['irreversible', 'doubleIrreversible']
const DOUBLE_KINDS: readonly HeadKind[] = ['doubleIrreversible', 'doubleForward', 'doubleReturn']

/**
 * På det mest utzoomede trinnet står stasjonene tettest. Hodene på et dobbeltspor er da
 * like lange som på et enkelt spor (bare bredere), så det blir skaft igjen mellom dem og
 * de to hodene ikke smelter sammen til en sløyfe.
 */
const COMPACT_HEADS: Partial<Record<HeadKind, Partial<HeadSize>>> = {
  doubleIrreversible: { L: 29, H: 17, d: 6.5 },
  doubleForward: { L: 24, H: 14.5, d: 5.2 },
  doubleReturn: { L: 16, H: 11, d: 3.5 },
}

/**
 * Målene på et hode på et gitt trinn. I nivået «vei» står stasjonene tett: den lange
 * svellingen på irreversible hoder kortes ned der, og på det mest utzoomede trinnet
 * kortes overgangen på alle hoder, så det blir et stykke rent skaft igjen mellom dem.
 */
export function headSize(kind: HeadKind, step: ArrowStep): HeadSize {
  const size = HEADS[kind]
  if (step !== 'compact' && step !== 'mid') return size
  const irreversible = IRREVERSIBLE_KINDS.includes(kind)
  const fl = step === 'compact' ? (irreversible ? 9 : 4) : irreversible ? 12 : size.fl
  const compact = step === 'compact' ? COMPACT_HEADS[kind] : undefined
  return { ...size, ...compact, fl, nx: irreversible ? 1.5 : size.nx }
}

/** Hodet i en ende av et trinn: `forward` er enden veien går mot. */
export function headKind(
  irreversible: boolean,
  multiple: boolean,
  role: 'forward' | 'return',
): HeadKind {
  if (irreversible) return multiple ? 'doubleIrreversible' : 'irreversible'
  if (role === 'forward') return multiple ? 'doubleForward' : 'forward'
  return multiple ? 'doubleReturn' : 'return'
}

/** Bredden på skaftet et hode sitter på (etikettenheter, før strekskalaen). */
export function headShaftWidth(kind: HeadKind): number {
  return shaftWidth(IRREVERSIBLE_KINDS.includes(kind), DOUBLE_KINDS.includes(kind))
}

/**
 * Hvor langt hodet dekker skaftet, målt fra spissen til halsen (hodeenheter × factor).
 * Skaftet kuttes her, slik at det aldri stikker ut gjennom hodet. Rekkevidden følger
 * målene på trinnet: noen hoder er kortere på det mest utzoomede (se headSize).
 */
export function headReach(kind: HeadKind, factor = 1, step: ArrowStep = 'near'): number {
  const { L, d } = headSize(kind, step)
  return f((L - d) * factor)
}

/** Hele lengden og bredden på et hode på skjermen, i piksler ved etikettskala 1. */
export function headPixels(
  kind: HeadKind,
  step: ArrowStep,
  factor = 1,
): { length: number; width: number } {
  const { L, H } = headSize(kind, step)
  const scale = STEP_SCALE[step].hs * factor
  return { length: L * scale, width: 2 * H * scale }
}

/** Så langt oppstrøms for svellingen starter hodet, så hode og skaft overlapper uten sprekk. */
const OVERLAP = 2

function f(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

const pair = (x: number, y: number) => `${f(x)} ${f(y)}`

/**
 * Omrisset av et hode ut fra målene og halve skaftbredden `sh` (hodeenheter). Spissen
 * står i origo og peker mot +x. Stien er åpen i skaftenden: der går konturen rett over i
 * skaftets kontur, og fyllet lukker seg selv.
 */
export function headOutline(size: HeadSize, sh: number): string {
  const { L, H, d, fl, nx } = size
  const n = sh + nx
  const bx = -L + d
  const fx = bx - fl
  // Bakkanten er svakt hul: kontrollpunktet ligger litt foran midten av korden hals–mothake.
  const kx = (bx - L) / 2 + 3.2
  const ky = (n + H) / 2 + 1.28
  return [
    `M ${pair(fx - OVERLAP, -sh)} L ${pair(fx, -sh)}`,
    `Q ${pair(bx - 0.3 * fl, -sh)} ${pair(bx, -n)}`,
    `Q ${pair(kx, -ky)} ${pair(-L, -H)}`,
    `Q ${pair(-0.44 * L, -0.6 * H)} 0 0`,
    `Q ${pair(-0.44 * L, 0.6 * H)} ${pair(-L, H)}`,
    `Q ${pair(kx, ky)} ${pair(bx, n)}`,
    `Q ${pair(bx - 0.3 * fl, sh)} ${pair(fx, sh)}`,
    `L ${pair(fx - OVERLAP, sh)}`,
  ].join(' ')
}

/** Halve skaftbredden i hodeenheter: skaftet skaleres med ws, hodet med hs × factor. */
export function headShaftHalf(kind: HeadKind, step: ArrowStep, factor = 1): number {
  const { hs, ws } = STEP_SCALE[step]
  return (headShaftWidth(kind) * ws) / (2 * hs * factor)
}

const pathCache = new Map<string, string>()

/**
 * `d` for et hode. Avhenger bare av slag, trinn og `factor` (hoder som står trangt,
 * tegnes mindre), så strengene regnes ut én gang og byttes bare når trinnet skifter.
 */
export function headPath(kind: HeadKind, step: ArrowStep, factor = 1): string {
  const key = `${kind}|${step}|${factor}`
  let d = pathCache.get(key)
  if (d === undefined) {
    d = headOutline(headSize(kind, step), headShaftHalf(kind, step, factor))
    pathCache.set(key, d)
  }
  return d
}

/** Strekbredden på hodets kontur i hodeenheter: like bred som skaftets kontur på skjermen. */
export function headStroke(step: ArrowStep, factor = 1): number {
  const { hs, ws } = STEP_SCALE[step]
  return f((SHAFT.casing * ws) / (hs * factor))
}

/* ---------- avstand til stasjonen ---------- */

/** Luft mellom stasjonsringen og pilspissen (etikettenheter). */
export const HEAD_GAP = 3
/** Så mange hoder må møtes i én stasjon før de regnes som trange. */
export const CROWDED_AT = 3
/** Trange hoder står litt lenger ut og tegnes mindre. */
export const CROWDED_GAP = 5
export const CROWDED_FACTOR = 0.85

/** En ende av et skaft: hvor mye som kuttes bort for stasjonen og pilhodet. */
export interface EndTrim {
  /** Stasjonens radius pluss luft (etikettenheter). 0 der det ikke står noe hode. */
  r: number
  /** Hodets rekkevidde (hodeenheter × factor). 0 der det ikke står noe hode. */
  h: number
  /** Det samme på det mest utzoomede trinnet, der noen hoder er kortere. */
  hc: number
  /**
   * Det som i tillegg kuttes i verdensenheter: radien på en stasjon som er tegnet som en
   * figur som vokser med kartet (glykogenkornet). 0 for vanlige stasjoner.
   */
  w: number
}

export const NO_TRIM: EndTrim = { r: 0, h: 0, hc: 0, w: 0 }

/**
 * Kuttet for ett hode som står `r` etikettenheter fra stasjonens midtpunkt, pluss `w`
 * verdensenheter der stasjonen er en figur som vokser med kartet.
 */
export function headTrim(kind: HeadKind, r: number, factor = 1, w = 0): EndTrim {
  return { r, h: headReach(kind, factor), hc: headReach(kind, factor, 'compact'), w }
}

/** Hodets rekkevidde i en ende på et gitt trinn (hodeenheter × factor). */
export function trimHead(trim: EndTrim, step: ArrowStep): number {
  return step === 'compact' ? trim.hc : trim.h
}

/** Hvor mye av skaftet som kuttes i en ende, i etikettenheter. */
export function trimLabel(trim: EndTrim, step: ArrowStep): number {
  return trim.r + trimHead(trim, step) * STEP_SCALE[step].hs
}

/** Det samme i verdensenheter, ved etikettskala `ls` (med det som alltid kuttes i verden). */
export function trimWorld(trim: EndTrim, step: ArrowStep, ls: number): number {
  return trim.w + trimLabel(trim, step) * ls
}

/** Den synlige delen av et skaft: [fra, til] i verdensenheter langs banen. */
export function visibleRange(
  length: number,
  start: EndTrim,
  end: EndTrim,
  step: ArrowStep,
  ls: number,
): [number, number] {
  const from = trimWorld(start, step, ls)
  const to = length - trimWorld(end, step, ls)
  return to > from ? [from, to] : [length / 2, length / 2]
}

/* ---------- trinnummer ---------- */

export const BADGE = {
  radius: 11,
  /** Romben på det hastighetsbegrensende trinnet: halv diagonal, og ringen utenfor. */
  rate: 15.5,
  rateRing: 20,
  /** Plassen kofaktorbuen holder rundt romben. */
  rateClearance: 16,
  /** Romben på det mest utzoomede trinnet, uten ring. */
  rateCompact: 9,
  /** Luft mellom skaftets kontur og et trinnummer som står ved siden av sporet. */
  sideGap: 7,
} as const

/**
 * I nivået «vei» er det ikke plass til både pilhoder og trinnummer mellom to stasjoner:
 * sto nummeret på sporet, ble det klemt mellom hodene og skaftet forsvant. Der står det
 * ved siden av sporet, som de nummererte trinnene i en lærebokfigur, og pilen beholder
 * hodene og et stykke rent skaft. Avstanden fra midtlinjen til midten av merket, i
 * etikettenheter: halve skaftet, merkets radius og luft nok til å gå klar av mothakene.
 * 0 fra nivået «reaksjon», der merket står på sporet og bærer enzymnavn og kofaktorbue.
 */
export function badgeSide(irreversible: boolean, multiple: boolean, step: ArrowStep): number {
  if (step !== 'compact' && step !== 'mid') return 0
  const { ws, bs } = STEP_SCALE[step]
  return f((shaftWidth(irreversible, multiple) * ws) / 2 + BADGE.radius * bs + BADGE.sideGap)
}

/** En rombe med halv diagonal `half`, med midten i origo. */
export function diamondPath(half: number): string {
  const h = f(half)
  return `M 0 ${-h} L ${h} 0 L 0 ${h} L ${-h} 0 Z`
}

/* ---------- faste tegn ---------- */

/** Pilspissen på en kofaktorbue. Spissen i origo, peker mot +x. */
export const COFACTOR_HEAD =
  'M 0 0 Q -6 -2.2 -13.5 -7 Q -10 -2.8 -10.2 0 Q -10 2.8 -13.5 7 Q -6 2.2 0 0 Z'

/** Den åpne vinkelen på en stubb til en vei som ikke er bygget. Spissen i origo, peker mot +x. */
export const PORT_CHEVRON = 'M -11 -7.5 Q -4 -2.5 0 0 Q -4 2.5 -11 7.5'

/** Tegnet i et reguleringsmerke: + aktiverer, ⊣ hemmer. Tegnet i en rute på 19 × 19. */
export const CHIP_GLYPH = {
  activates: 'M 6 9.5 H 13 M 9.5 6 V 13',
  inhibits: 'M 6 9.5 H 12 M 12 6 V 13',
} as const

/** «×n»-merket på et dobbeltspor. */
export const TIMES_PILL = { width: 30, height: 19 } as const

/* ---------- valgt trinn: perlene som vandrer ---------- */

export const BEADS = {
  /** Avstanden mellom perlene (etikettenheter × ws). */
  spacing: 11,
  width: 2.3,
  /** Perlene på hvert av de to sporene i et dobbeltspor. */
  laneWidth: 1.9,
  /** Luft mellom pilhodet og første perle. */
  inset: 3,
} as const
