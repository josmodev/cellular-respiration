// Kartmaskene under en øvingsøkt (SPEC.md §2.0, etappe Ø2). Ren tilstand og ren logikk,
// uten nettleser og uten innhold: hva som er regulert, irreversibelt eller heter hva, får
// logikken fra en indeks (src/quiz/maskIndex.ts bygger den fra innholdet).
//
// En maske sier per VEI hvilke grupper som er skjult. Den har i tillegg tillegg og unntak
// per enkeltmål, med nøkler på formen `gruppe:id` («enzymes:<enzym-id>»). Kartet spør
// bare `app.isHidden(gruppe, id)`, og appen spør masken (src/store/app.svelte.ts).
//
// Masken er økt-tilstand: den lagres ikke, og endrer ikke «Skjul navn»-valget.
import type { Round, StepNo } from './stair'

/**
 * Det som kan skjules på kartet under en økt. De fire første er de samme som «Skjul navn»
 * (og bruker samme nøkler: metabolitt-, enzym- og vei-id). Resten er nøklet på reaksjons-id:
 *
 *   regulation     reguleringstegnene og regulatornavnene ved enzymet (og kaskadene inn)
 *   cofactors      kofaktorbuen, vedhengene på den og pilene tvers gjennom et membranprotein
 *   rate-limiting  merket for hastighetsbegrensende trinn (romben tegnes som en ring)
 *   irreversible   fargen og formen for irreversible trinn: tegnes som et reversibelt trinn
 *   step-numbers   trinnumrene, også i skjermleseretiketten («Trinn 3»)
 *   neutral        alt over, og i tillegg «×n» og dobbeltsporet: veien er én nøytral strek
 *
 * `neutral` kan også nøkles på vei-id (stubbene og ledestrekene til en vei).
 */
export const MASK_GROUPS = [
  'metabolites',
  'enzymes',
  'routes',
  'structures',
  'regulation',
  'cofactors',
  'rate-limiting',
  'irreversible',
  'step-numbers',
  'neutral',
] as const
export type MaskGroup = (typeof MASK_GROUPS)[number]

/** Gruppene som er navn: det som nevner et skjult navn, skjules også (hovedregelen). */
export const NAME_GROUPS = ['metabolites', 'enzymes', 'routes'] as const
export type NameGroup = (typeof NAME_GROUPS)[number]

/** Gruppene `neutral` tar med seg. */
export const NEUTRAL_GROUPS: readonly MaskGroup[] = MASK_GROUPS.filter((g) => g !== 'neutral')

/** Gruppene som er nøklet på reaksjons-id. */
export const REACTION_GROUPS: readonly MaskGroup[] = [
  'regulation',
  'cofactors',
  'rate-limiting',
  'irreversible',
  'step-numbers',
  'neutral',
]

/** Ett mål: «enzymes:<enzym-id>». */
export type MaskKey = `${MaskGroup}:${string}`

export function maskKey(group: MaskGroup, id: string): MaskKey {
  return `${group}:${id}`
}

export function isMaskGroup(value: string): value is MaskGroup {
  return (MASK_GROUPS as readonly string[]).includes(value)
}

/** «gruppe:id» → { group, id }, eller null for en ugyldig nøkkel. */
export function parseMaskKey(key: string): { group: MaskGroup; id: string } | null {
  const at = key.indexOf(':')
  if (at <= 0 || at === key.length - 1) return null
  const group = key.slice(0, at)
  return isMaskGroup(group) ? { group, id: key.slice(at + 1) } : null
}

/** Oppskriftene for trinnene i tabellen i SPEC §2.0. */
export const MASK_RECIPES = [
  'stage-1',
  'stage-2a',
  'stage-2b',
  'stage-2c',
  'stage-3',
  'stage-4',
  'exam-set',
  'hubs',
] as const
export type MaskRecipe = (typeof MASK_RECIPES)[number]

export interface SessionMask {
  recipe: MaskRecipe
  /** Temaets veier, de det øves på (`pathwayIds`). Resten av cellen dempes. */
  theme: readonly string[]
  /** Gruppene som er skjult i hver av temaets veier. */
  pathways: Readonly<Record<string, readonly MaskGroup[]>>
  /** Gruppene som er skjult i alle andre veier (de dempede naboveiene). */
  others: readonly MaskGroup[]
  /** Tillegg: enkeltmål som er skjult i tillegg. */
  hide: readonly MaskKey[]
  /** Unntak: enkeltmål som er avdekket. Går foran alt annet. */
  show: readonly MaskKey[]
  /** Blanke etiketter har samme lengde innen hver type, så lengden ikke røper navnet. */
  fixedBlanks: boolean
  /** Resten av cellen dempes (til 30 %), og ukemarkeringen demper ikke temaet. */
  dimOthers: boolean
  /** Et klikk på en blank etikett avslører navnet (som «Skjul navn»). Av: klikket meldes. */
  clickReveals: boolean
}

/**
 * Det logikken trenger å vite om innholdet: hvilke veier et mål hører til, og hvilke navn
 * hver innføring har. Bygges av src/quiz/maskIndex.ts.
 */
export interface MaskIndex {
  /** Veiene målet hører til (for en vei: veien selv). Tom når det ikke hører til noen vei. */
  homes(group: MaskGroup, id: string): readonly string[]
  /** Alle innføringene i en navnegruppe, med navnene deres (norsk, engelsk, forkortelse, synonymer). */
  names(group: NameGroup): ReadonlyMap<string, readonly string[]>
  /** Reaksjonene som er trinn i veien. */
  reactionsOf(pathway: string): readonly string[]
  /** Regulatorene (metabolitt-id) i reguleringen av en reaksjon. */
  regulators(reaction: string): readonly string[]
  /** Veiene der stoffet står i et trinn i noen rolle (hovedstoff eller kofaktor). */
  touches(metabolite: string): readonly string[]
  /** Finnes id-en i gruppen? (For å fange skrivefeil i nøkler: `enzymes:hexokinase`.) */
  has(group: MaskGroup, id: string): boolean
}

/* ---------- oppskriftene ---------- */

/** Skjult i temaets veier i trinn 1–3, alltid (første rad i tabellen). */
export const STAGE_BASE: readonly MaskGroup[] = ['regulation', 'rate-limiting', 'irreversible']
/**
 * Skjult i de dempede naboveiene i alle trinn: enzymnavnene (tabellen i SPEC §2.0), og i
 * tillegg reguleringen, hastighetsmerket og irreversibel-fargen. De tre siste står ikke i
 * tabellen, men hovedregelen krever dem: det motsatte trinnet i en nabovei (FBPase-1 ved
 * PFK-1, samme regulator med motsatt virkning, rombe og irreversibel-farge) røper svaret i
 * temaet.
 */
export const NEIGHBOUR_GROUPS: readonly MaskGroup[] = [
  'enzymes',
  'regulation',
  'rate-limiting',
  'irreversible',
]

/** Navnene «alle navn» betyr i trinn 2 runde B og C: stoffer, enzymer og strukturformlene. */
export const ALL_NAMES: readonly MaskGroup[] = ['metabolites', 'structures', 'enzymes']

function build(
  recipe: MaskRecipe,
  theme: readonly string[],
  groups: readonly MaskGroup[],
  others: readonly MaskGroup[],
  hide: readonly MaskKey[] = [],
): SessionMask {
  const unique = [...new Set(theme)]
  return {
    recipe,
    theme: unique,
    pathways: Object.fromEntries(unique.map((id) => [id, [...new Set(groups)]])),
    others: [...new Set(others)],
    hide: [...new Set(hide)],
    show: [],
    fixedBlanks: true,
    dimOthers: true,
    clickReveals: false,
  }
}

/**
 * Trinn 1, «Kjenn igjen»: regulering, hastighetsmerke og irreversibel-farge er skjult, og
 * navnet kortet spør om (`asked`, f.eks. enzymnavnet på pilen eller stoffnavnene i
 * reaksjonen) står blankt.
 */
export function stage1Mask(theme: readonly string[], asked: readonly MaskKey[] = []): SessionMask {
  return build('stage-1', theme, STAGE_BASE, NEIGHBOUR_GROUPS, asked)
}

/**
 * Trinn 2, «Gjenkall på kartet». Runde A: én navnetype (`names`, enzymer eller stoffer).
 * Runde B og C: alle navn. Blanke etiketter har fast lengde.
 */
export function stage2Mask(
  theme: readonly string[],
  round: Round,
  names: 'enzymes' | 'metabolites' = 'enzymes',
): SessionMask {
  const hidden: readonly MaskGroup[] =
    round === 'A'
      ? names === 'metabolites'
        ? ['metabolites', 'structures']
        : ['enzymes']
      : ALL_NAMES
  const recipe: MaskRecipe = round === 'A' ? 'stage-2a' : round === 'B' ? 'stage-2b' : 'stage-2c'
  return build(recipe, theme, [...STAGE_BASE, ...hidden], NEIGHBOUR_GROUPS)
}

/**
 * Trinn 3, «Forstå»: navnene står, regulering, hastighetsmerke og irreversibel-farge er
 * skjult. Runde C kan skjule mer for ett kort (`asked`), f.eks. kofaktorbuen på et kort om
 * kofaktorer: `cofactors:<reaksjon>`.
 */
export function stage3Mask(theme: readonly string[], asked: readonly MaskKey[] = []): SessionMask {
  return build('stage-3', theme, STAGE_BASE, NEIGHBOUR_GROUPS, asked)
}

/**
 * Trinn 4, «Eksamen», før fasit: alt i temaets veier er skjult, og veien tegnes som én
 * nøytral strek. I naboveiene som i de andre trinnene.
 */
export function stage4Mask(theme: readonly string[]): SessionMask {
  return build('stage-4', theme, ['neutral'], NEIGHBOUR_GROUPS)
}

/**
 * Et eksamenssett, før fasit: som trinn 4 for veiene i pensum hittil, og i tillegg er alle
 * andre veier også nøytral strek uten navn (de planlagte og stiplede, stubbene og stoffene
 * der). Settet spør på tvers av temaene, så et navn hvor som helst på kartet kan røpe svaret:
 * kartet viser hvor, ikke hva.
 */
export function examSetMask(pathways: readonly string[]): SessionMask {
  return { ...stage4Mask(pathways), others: [...NEIGHBOUR_GROUPS, 'neutral'], recipe: 'exam-set' }
}

/**
 * Knutepunktene («På tvers», SPEC 2.8): navnene på veiene inn til og ut fra stoffet er
 * blanke, i helcellevisningen. Som i trinnene er reguleringen, merkene og fargen skjult, og
 * naboveiene som ellers.
 */
export function hubMask(theme: readonly string[]): SessionMask {
  return build('hubs', theme, [...STAGE_BASE, 'routes'], NEIGHBOUR_GROUPS)
}

/** Valgene en oppskrift kan ta (de som ikke gjelder oppskriften, ses bort fra). */
export interface RecipeOptions {
  /** Trinn 2 runde A: navnetypen som er skjult. */
  names?: 'enzymes' | 'metabolites'
  /** Trinn 1 og 3: målene kortet spør om. */
  asked?: readonly MaskKey[]
  /**
   * Unntak: mål som står selv om masken ellers ville skjult dem, f.eks. enzymnavnet kortet
   * nevner i spørsmålet, når navnet nevner et stoff som er skjult (hovedregelen).
   */
  shown?: readonly MaskKey[]
}

/** Masken for en oppskrift. Ø3–Ø6 velger bare oppskrift. */
export function maskFor(
  recipe: MaskRecipe,
  theme: readonly string[],
  options: RecipeOptions = {},
): SessionMask {
  const mask = baseMask(recipe, theme, options)
  return options.shown?.length ? withShown(mask, options.shown) : mask
}

function baseMask(
  recipe: MaskRecipe,
  theme: readonly string[],
  options: RecipeOptions,
): SessionMask {
  switch (recipe) {
    case 'stage-1':
      return stage1Mask(theme, options.asked)
    case 'stage-2a':
      return stage2Mask(theme, 'A', options.names)
    case 'stage-2b':
      return stage2Mask(theme, 'B')
    case 'stage-2c':
      return stage2Mask(theme, 'C')
    case 'stage-3':
      return stage3Mask(theme, options.asked)
    case 'stage-4':
      return stage4Mask(theme)
    case 'exam-set':
      return examSetMask(theme)
    case 'hubs':
      return hubMask(theme)
  }
}

/** Oppskriften for et trinn og en runde (trinn 1 og 4 har ingen runder). */
export function recipeOf(step: StepNo, round: Round | null = null): MaskRecipe {
  if (step === 1) return 'stage-1'
  if (step === 3) return 'stage-3'
  if (step === 4) return 'stage-4'
  return round === 'A' ? 'stage-2a' : round === 'B' ? 'stage-2b' : 'stage-2c'
}

/* ---------- unntak og tillegg ---------- */

/** Avdekk enkeltmål (unntak): «enzymnavnet på denne reaksjonen er avdekket». */
export function withShown(mask: SessionMask, keys: readonly MaskKey[]): SessionMask {
  return { ...mask, show: [...new Set([...mask.show, ...keys])] }
}

/** Skjul enkeltmål i tillegg: «bare dette stoffnavnet er skjult». */
export function withHidden(mask: SessionMask, keys: readonly MaskKey[]): SessionMask {
  const show = mask.show.filter((key) => !keys.includes(key))
  return { ...mask, hide: [...new Set([...mask.hide, ...keys])], show }
}

/** Fjern unntakene, så alt masken skjuler, er skjult igjen. */
export function withoutShown(mask: SessionMask): SessionMask {
  return { ...mask, show: [] }
}

/* ---------- logikken ---------- */

/** Gruppene som gjelder for et mål som hører til `homes`: temaets veier går foran. */
export function groupsFor(mask: SessionMask, homes: readonly string[]): Set<MaskGroup> {
  const inTheme = homes.filter((id) => mask.pathways[id] !== undefined)
  const groups = new Set<MaskGroup>(
    inTheme.length > 0 ? inTheme.flatMap((id) => mask.pathways[id]) : mask.others,
  )
  if (groups.has('neutral')) for (const group of NEUTRAL_GROUPS) groups.add(group)
  return groups
}

/**
 * Skjuler masken målet etter veiene alene (uten unntak, tillegg og hovedregelen)?
 * Et mål som hører til en av temaets veier, følger temaet, også når det står i en nabovei.
 */
export function hiddenByPathways(
  mask: SessionMask,
  index: MaskIndex,
  group: MaskGroup,
  id: string,
): boolean {
  return groupsFor(mask, index.homes(group, id)).has(group)
}

/** Navnet slik det sammenlignes: små bokstaver, uten mykt bindestrek og ekstra mellomrom. */
export function normalizeName(text: string): string {
  return text.toLowerCase().replace(/­/g, '').replace(/\s+/g, ' ').trim()
}

/** Navn kortere enn dette sammenlignes som hele ord (forkortelser), lengre også inne i ord. */
const WORD_ONLY_BELOW = 5

const LETTER = /[\p{L}\p{N}]/u

/** Sant når `text` nevner `name`: som del av et ord når navnet er langt, ellers som helt ord. */
export function mentions(text: string, name: string): boolean {
  const hay = normalizeName(text)
  const needle = normalizeName(name)
  if (needle.length < 2) return false
  let at = hay.indexOf(needle)
  while (at >= 0) {
    if (needle.length >= WORD_ONLY_BELOW) return true
    const before = at > 0 ? hay[at - 1] : ''
    const after = hay[at + needle.length] ?? ''
    if (!LETTER.test(before) && !LETTER.test(after)) return true
    at = hay.indexOf(needle, at + 1)
  }
  return false
}

/** Masken slik kartet spør den: ferdig regnet ut for innholdet. */
export interface ResolvedMask {
  mask: SessionMask
  /** Skal målet stå blankt (eller tegnes nøytralt)? Uten det som er avslørt i økten. */
  hides(group: MaskGroup, id: string): boolean
  /** Skjult av veiene, tilleggene eller som regulatornavn, ikke bare fordi navnet nevner et svar. */
  direct(group: MaskGroup, id: string): boolean
  /**
   * Svarene navnet nevner, når målet er skjult bare av hovedregelen (ellers tom). Når alle
   * er avslørt i økten (app.reveal), står navnet igjen.
   */
  sources(group: MaskGroup, id: string): readonly MaskKey[]
  /** Kan noe i gruppen være skjult? (For skjermleseretiketter som ellers ville nevnt navn.) */
  any(group: MaskGroup): boolean
  /**
   * Nevner teksten et skjult svar? (Stubbene, ledestrekene, merkene ved fokus.) `open` sier
   * hvilke svar som er avslørt i økten: de teller ikke.
   */
  mentionsHidden(text: string, open?: (key: MaskKey) => boolean): boolean
  /** Navnene på svarene som er skjult (til tester og feilsøking). Uten regulatornavnene. */
  hiddenNames: readonly string[]
  /** Regulatorene (metabolitt-id) som står blanke fordi reguleringen i temaet er skjult. */
  regulators: readonly string[]
  /** Nøkler i tilleggene og unntakene med en id som ikke finnes i gruppen (skrivefeil). */
  unknownKeys: readonly MaskKey[]
}

/** Et svar hovedregelen leter etter: nøkkelen og navnene, normalisert. */
interface Answer {
  key: MaskKey
  names: readonly string[]
  /** Regulatornavn blanker bare veinavn og tekst, ikke andre stoff- og enzymnavn (se under). */
  routesOnly: boolean
}

/**
 * Regn ut masken for innholdet. I tillegg til veiene, unntakene og tilleggene gjelder
 * hovedregelen: et navn (stoff, enzym, vei) som nevner et skjult navn, skjules også
 * (et stoffnavn som inneholder et skjult stoffnavn, et enzymnavn som nevner substratet).
 * Unntak går foran hovedregelen.
 *
 * Regulatornavn: der reguleringen av et trinn i temaet er skjult, er navnene på
 * regulatorene det også (tabellen i §2.0, «tegn og regulatornavn»), med mindre stoffet står
 * i et av temaets trinn (ATP ved heksokinase). Veinavn og tekster som nevner dem, skjules
 * («regulering av fruktose-2,6-bisfosfat»). Andre stoff- og enzymnavn som nevner dem, står:
 * ellers ville «sitrat» blanke isositrat i sitronsyresyklusen.
 */
export function resolveMask(mask: SessionMask, index: MaskIndex): ResolvedMask {
  const show = new Set<string>(mask.show)
  const hide = new Set<string>(mask.hide)
  const theme = new Set(Object.keys(mask.pathways))

  const byPathways = (group: MaskGroup, id: string): boolean => {
    const key = maskKey(group, id)
    if (show.has(key)) return false
    if (hide.has(key)) return true
    // Strukturformelen følger stoffnavnet når den ikke er nevnt selv: tegningen røper navnet.
    if (group === 'structures' && hide.has(maskKey('metabolites', id))) return true
    return hiddenByPathways(mask, index, group, id)
  }

  // Regulatorene til trinnene i temaet der reguleringen er skjult.
  const regulators = new Set<string>()
  for (const pathway of theme) {
    for (const reaction of index.reactionsOf(pathway)) {
      if (!byPathways('regulation', reaction)) continue
      for (const by of index.regulators(reaction)) {
        if (index.touches(by).some((home) => theme.has(home))) continue
        regulators.add(by)
      }
    }
  }
  const direct = (group: MaskGroup, id: string): boolean => {
    if (byPathways(group, id)) return true
    if ((group === 'metabolites' || group === 'structures') && regulators.has(id)) {
      return !show.has(maskKey(group, id))
    }
    return false
  }

  // Hovedregelen: navnene som er skjult som svar, og alt som nevner dem. Et svar er et navn
  // som er skjult i temaets veier eller som tillegg. Navn som bare er skjult i de dempede
  // naboveiene, er ikke svar: de skjules selv, men det som nevner dem, står (ellers ville et
  // generisk navn som «…isomerase» i en nabovei blanket enzymnavn i temaet).
  const isAnswer = (group: MaskGroup, id: string) =>
    hide.has(maskKey(group, id)) || index.homes(group, id).some((home) => theme.has(home))
  const answers: Answer[] = []
  const hiddenIds = new Set<string>()
  for (const group of NAME_GROUPS) {
    for (const [id, names] of index.names(group)) {
      if (!direct(group, id)) continue
      const key = maskKey(group, id)
      hiddenIds.add(key)
      const regulator = group === 'metabolites' && regulators.has(id)
      if (!isAnswer(group, id) && !regulator) continue
      // En regulator som ikke er et svar, sammenlignes bare med det norske navnet (det kartet
      // viser): synonymet «sitronsyre» for sitrat ville ellers blanket sitronsyresyklusen.
      const routesOnly = !isAnswer(group, id)
      const usable = (routesOnly ? names.slice(0, 1) : names)
        .map(normalizeName)
        .filter((name) => name.length >= 2)
      if (usable.length > 0) answers.push({ key, names: [...new Set(usable)], routesOnly })
    }
  }
  // `shown`: navnet slik det står på kartet (det norske, først i listen). Regulatornavn
  // sammenlignes bare med det, så et engelsk synonym («citric acid cycle») ikke blanker
  // sitronsyresyklusen fordi sitrat regulerer PFK-1.
  const mentionedIn = (text: string, routes: boolean, shown: boolean): MaskKey[] =>
    answers
      .filter(
        (a) =>
          (a.routesOnly ? routes && shown : true) && a.names.some((name) => mentions(text, name)),
      )
      .map((a) => a.key)
  const mentioned = new Map<string, readonly MaskKey[]>()
  if (answers.length > 0) {
    for (const group of NAME_GROUPS) {
      for (const [id, names] of index.names(group)) {
        const key = maskKey(group, id)
        if (hiddenIds.has(key) || show.has(key)) continue
        const found = [
          ...new Set(names.flatMap((name, i) => mentionedIn(name, group === 'routes', i === 0))),
        ]
        if (found.length > 0) mentioned.set(key, found)
      }
    }
  }

  const anyGroups = new Set<MaskGroup>()
  for (const groups of [...Object.values(mask.pathways), mask.others]) {
    for (const group of groups) {
      anyGroups.add(group)
      if (group === 'neutral') for (const g of NEUTRAL_GROUPS) anyGroups.add(g)
    }
  }
  for (const key of mask.hide) {
    const parsed = parseMaskKey(key)
    if (parsed) anyGroups.add(parsed.group)
  }
  if (regulators.size > 0) anyGroups.add('metabolites').add('structures')
  for (const key of mentioned.keys()) anyGroups.add(parseMaskKey(key)!.group)

  const unknownKeys = [...mask.hide, ...mask.show].filter((key) => {
    const parsed = parseMaskKey(key)
    return !parsed || !index.has(parsed.group, parsed.id)
  })

  return {
    mask,
    hides: (group, id) => direct(group, id) || mentioned.has(maskKey(group, id)),
    direct,
    sources: (group, id) => (direct(group, id) ? [] : (mentioned.get(maskKey(group, id)) ?? [])),
    any: (group) => anyGroups.has(group),
    mentionsHidden: (text, open) =>
      answers.some(
        (a) => !(open?.(a.key) ?? false) && a.names.some((name) => mentions(text, name)),
      ),
    hiddenNames: [...new Set(answers.filter((a) => !a.routesOnly).flatMap((a) => a.names))],
    regulators: [...regulators].sort(),
    unknownKeys: [...new Set(unknownKeys)],
  }
}

/** Alle mål i en navnegruppe masken skjuler (hovedregelen med), sortert. */
export function hiddenIn(resolved: ResolvedMask, index: MaskIndex, group: NameGroup): string[] {
  return [...index.names(group).keys()].filter((id) => resolved.hides(group, id)).sort()
}
