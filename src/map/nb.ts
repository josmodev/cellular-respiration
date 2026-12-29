// Tekstene kartet og detaljpanelet selv skriver: knapper, overskrifter og norske navn
// på skjemaets faste verdier (enum). Alt biokjemisk innhold kommer fra content/.
import type {
  Cofactor,
  Compartment,
  Enzyme,
  Metabolite,
  Pathway,
  ReactionFlag,
  Regulation,
} from '../model/schema'

const numberFormat = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 3 })

/** 2,5 (desimalkomma). */
export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** +2, −1, +0,5 (ekte minustegn). */
export function formatSigned(value: number): string {
  return `${value < 0 ? '−' : '+'}${formatNumber(Math.abs(value))}`
}

/** Halve som brøk: ½, 1½. Ellers som tall med desimalkomma. */
export function formatFraction(value: number): string {
  const whole = Math.trunc(value)
  if (Math.abs(value - whole - 0.5) < 1e-9 && value > 0) return `${whole === 0 ? '' : whole}½`
  return formatNumber(value)
}

/** Støkiometrisk koeffisient foran et navn: utelates når den er 1, halve som brøk («½ O₂»). */
export function formatCoefficient(value: number): string {
  return value === 1 ? '' : `${formatFraction(value)} `
}

/**
 * Hva slags trinn en reaksjon er, for merket øverst i kortet. En transportør og et enzym
 * som drives av en gradient (ATP-syntasen) får ikke merket «irreversibel»: pilen i figuren
 * sier noe om retningen der, ikke om kjemien.
 */
export type ReactionKind = 'process' | 'transport' | 'driven' | 'reversible' | 'irreversible'

export function reactionKind(reaction: {
  flags: readonly ReactionFlag[]
  drivenBy: readonly unknown[]
  reversible: boolean
}): ReactionKind {
  if (reaction.flags.includes('process')) return 'process'
  if (reaction.flags.includes('transport')) return 'transport'
  if (reaction.drivenBy.length > 0) return 'driven'
  return reaction.reversible ? 'reversible' : 'irreversible'
}

export const FLAG_LABELS: Record<ReactionFlag, string> = {
  'rate-limiting': 'hastighetsbegrensende (rate-limiting)',
  committed: 'forpliktende trinn (committed step)',
  'substrate-level-phosphorylation': 'substratnivåfosforylering',
  'oxidative-decarboxylation': 'oksidativ dekarboksylering',
  transport: 'transport',
  'proton-pumping': 'protonpumping',
  uncoupling: 'frikopling',
  anaplerotic: 'anaplerotisk',
  process: 'prosess',
}

export const EFFECT_LABELS: Record<Regulation['effect'], string> = {
  activates: 'aktiverer',
  inhibits: 'hemmer',
}

export const MECHANISM_LABELS: Record<Regulation['mechanism'], string> = {
  allosteric: 'allosterisk',
  covalent: 'kovalent modifisering',
  induction: 'induksjon (mer enzym lages)',
  repression: 'represjon (mindre enzym lages)',
  'product-inhibition': 'produkthemming',
  'substrate-availability': 'substrattilgang',
  sequestration: 'sekvestrering (enzymet holdes unna)',
  'respiratory-control': 'respirasjonskontroll',
  indirect: 'indirekte (via en annen regulator)',
  drug: 'legemiddel',
}

export const COFACTOR_ROLE_LABELS: Record<Cofactor['role'], string> = {
  coenzyme: 'koenzym',
  'prosthetic-group': 'prostetisk gruppe',
  cosubstrate: 'kosubstrat',
  'metal-ion': 'metallion',
}

export const METABOLITE_KIND_LABELS: Record<Metabolite['kind'], string> = {
  main: 'hovedstoff',
  currency: 'kofaktor',
  ion: 'ion',
  'electron-carrier': 'elektronbærer',
  'regulator-only': 'regulator',
  signal: 'signalstoff',
}

export const ENZYME_KIND_LABELS: Record<Enzyme['kind'], string> = {
  enzyme: 'enzym',
  'multienzyme-complex': 'multienzymkompleks',
  'respiratory-complex': 'respirasjonskompleks',
  transporter: 'transportør',
  'uncoupling-protein': 'frikoplingsprotein',
  'protein-complex': 'proteinkompleks',
  ribonucleoprotein: 'RNA–protein-kompleks',
}

export const COMPARTMENT_KIND_LABELS: Record<Compartment['kind'], string> = {
  space: 'rom',
  membrane: 'membran',
}

export const PATHWAY_STATUS_LABELS: Record<Pathway['status'], string> = {
  active: 'bygget',
  drafted: 'skrevet, ikke tegnet på kartet ennå',
  planned: 'planlagt',
}

/**
 * Norske navn på vev. Vev er foreløpig frie id-er i innholdet (ingen egen type), så
 * navnene står her. Et ukjent vev vises med id-en sin.
 */
const TISSUE_LABELS: Record<string, string> = {
  liver: 'lever',
  'skeletal-muscle': 'skjelettmuskel',
  heart: 'hjerte',
  brain: 'hjerne',
  erythrocyte: 'erytrocytt',
  adipose: 'fettvev',
  'beta-cell': 'β-celle',
  kidney: 'nyre',
  'small-intestine': 'tynntarm',
}

export function tissueLabel(id: string): string {
  return TISSUE_LABELS[id] ?? id
}

export const UI = {
  map: 'Kart',
  /** Signalkaskaden ved glykogenenzymene (src/map/MapCascade.svelte). */
  cascade: 'Signalkaskade',
  emptyMap: 'Det er ikke lagt inn noen layout ennå, så kartet er tomt.',
  zoomIn: 'Zoom inn',
  zoomInTitle: 'Zoom inn (+). Helt inne vises strukturformlene.',
  zoomOut: 'Zoom ut',
  fit: 'Tilpass',
  fitTitle: 'Tilpass veiene til vinduet (0)',
  world: 'Hele cellen',
  enzymes: 'Enzymer',
  metabolites: 'Metabolitter',
  hideAgain: 'Skjul alle igjen',
  hiddenHint: 'Klikk på en blank etikett for å se navnet.',
  enzymesNeedZoom: 'Zoom inn for å se enzymene.',
  namesNeedZoom: 'Zoom inn for å se navnene.',
  hideSharedTitle: 'Gjelder også i banearket, og huskes til neste gang.',
  hideMetabolitesTitle:
    'Gjelder også i banearket, og huskes til neste gang. Kofaktorene ved buene står alltid, og enzymnavn kan røpe stoffet (suksinatdehydrogenase). Skjul enzymene også for å teste deg selv helt.',
  hiddenName: 'Skjult navn. Klikk for å vise.',
  hideRoutesTitle:
    'Navnene på veiene blir streker på kartet. Klikk på en strek for å se navnet. Huskes til neste gang.',
  hiddenRoute: 'Vei med skjult navn. Klikk for å vise navnet.',
  guardTitle: 'Skjult for selvtest',
  guardStep: 'Dette trinnet har navn som er skjult. Gjett først, og se så om du hadde rett.',
  guardRoute: 'Navnet på denne veien er skjult. Gjett først, og se så om du hadde rett.',
  guardMetabolite:
    'Navnet på denne metabolitten er skjult. Gjett først, og se så om du hadde rett.',
  guardReveal: 'Vis navnene',
  guardRevealOne: 'Vis navnet',
  guardHidden: 'Skjult her',
  guardHiddenEnzyme: 'enzymet',
  guardHiddenMetabolite: 'metabolitt',
  guardHiddenMetabolites: 'metabolitter',
  hiddenStep: 'skjult navn',
  /** Skjermleseretiketten for et trinn når øktmasken skjuler trinnumrene. */
  maskedStep: 'Trinn',
  hiddenSummary: 'Teksten nevner navn som er skjult for selvtest.',
  showAnyway: 'Vis teksten likevel',
  legend: 'Tegnforklaring',
  close: 'Lukk',
  core: 'Kjernen',
  regulation: 'Regulering',
  draft: 'utkast',
  notFromLecture: 'Ikke fra forelesning',
  /** Kort merke for det samme, der flere fakta står i en liste. */
  addition: 'tillegg',
  checked: 'sjekket',
  draftHint: 'Utkast: ikke kontrollert mot kilde ennå.',
  checkedHint: 'Kontrollert mot kilde',
  sources: 'Kilder',
  note: 'Merknad',
  mustKnow: 'Må kunne',
  mnemonic: 'Huskeregel',
  explanation: 'Forklaring',
  equation: 'Reaksjonen',
  /** Det som driver en reaksjon uten å stå i ligningen (drivenBy i innholdet). */
  drivenBy: 'Drives av',
  drivenByFlow: (from: string, to: string) => `som strømmer fra ${from} til ${to}.`,
  drivenByNoCount: 'Kilden oppgir ikke hvor mange.',
  cofactors: 'Kofaktorer',
  subunits: 'Delenzymer og koenzymer',
  vitamin: 'vitamin',
  sharedWith: 'finnes også i',
  ledger: 'Regnskap for trinnet',
  ledgerHint: 'Regnet ut fra støkiometrien.',
  perPass: 'Per molekyl gjennom trinnet',
  reversible: 'reversibel',
  irreversible: 'irreversibel',
  /** Merket for et prosesstrinn (flagget process): ingen balansert ligning. */
  processTag: 'prosess, uten balansert ligning',
  /** Merket for en transportør (flagget transport). */
  transportTag: 'transport over membranen',
  /** Merket for et enzym som drives av en gradient: «drives av H⁺-gradienten». */
  drivenTag: (name: string) => `drives av ${name}-gradienten`,
  regulators: 'Regulatorer',
  isozymes: 'Isoenzymer',
  noRegulation: 'Ingen regulering er lagt inn for dette trinnet.',
  regulates: 'Regulerer',
  regulatesNothing: 'Stoffet er ikke lagt inn som regulator av noe trinn.',
  producedBy: 'Dannes av',
  consumedBy: 'Brukes av',
  junctions: 'Forgreninger',
  cannotCross: 'Kan ikke krysse',
  aliases: 'Også kalt',
  hub: 'knutepunkt',
  catalyses: 'Katalyserer',
  showOnMap: 'Vis på kartet',
  openSheet: 'Åpne banearket',
  net: 'Netto',
  netHint: 'Regnet ut fra støkiometrien i trinnene.',
  steps: 'Trinn',
  summary: 'Sammendrag',
  planned: 'Veien er planlagt, men ikke bygget ennå. Området på kartet er holdt av.',
  drafted:
    'Innholdet er skrevet, men veien er ikke tegnet på kartet ennå. Trinnene står i banearket.',
  connectsAt: 'Kobles til kartet ved',
  noSummary: 'Ingen tekst er lagt inn ennå.',
  layoutMode: 'Layoutmodus',
  layoutHint: 'Dra stasjonene. Posisjoner festes til rutenettet.',
  copyYaml: 'Kopier layout-YAML',
  copied: 'Kopiert',
  copyFailed: 'Kunne ikke kopiere. Marker teksten under og kopier selv.',
  resetLayout: 'Nullstill',
  unknown: 'Fant ikke innføringen i innholdet.',
  appliesTo: 'Gjelder',
  separates: 'Skiller',
  pathwaysHere: 'Veier her',
  transportHere: 'Transport til og fra',
  reactionsInMembrane: 'Trinn i membranen',
  noCofactors: 'Ingen kofaktorer brukes eller dannes.',
  cofactorUsedOnly: 'brukes',
  showDetails: 'Vis detaljer',
  theReaction: 'Reaksjonen',
  theEnzyme: 'Enzymet',
  step: 'trinn',
  stepTitle: 'Trinn',
  carbons: 'karbon',
  pathway: 'Vei',
  details: 'Detaljer',
  hiddenMetabolite: 'Metabolitt med skjult navn. Klikk for å vise.',
  structures: 'Strukturer',
  hideStructuresTitle:
    'Skjul strukturformlene, og tegn molekylet selv før du ser etter. Huskes til neste gang.',
  hiddenStructure: 'Skjult strukturformel. Klikk for å vise.',
  hiddenStructureHint: 'Klikk på en blank rute for å se strukturformelen.',
  structuresNeedZoom: 'Zoom helt inn for å se strukturformlene.',
  structuresButton: 'Strukturformler',
  structuresButtonTitle: 'Zoom helt inn for strukturformler',
  structuresButtonBack: 'Zoom ut igjen fra strukturformlene',
  structureUndrawn: 'Strukturformelen for det som er valgt, er ikke tegnet ennå.',
  structuresNoneHere:
    'Ingen av stoffene i dette utsnittet har strukturformel ennå. Flytt kartet til en vei som har det.',
  structuresOneEnd:
    'Trinnet er lengre enn vinduet, så bare den ene strukturformelen er i sikte. Detaljpanelet viser substrat og produkt side om side.',
  structureMissing: 'ikke tegnet ennå',
  structureUnchanged:
    'Stoffet er det samme før og etter: trinnet flytter det, men endrer det ikke.',
  structure: 'Strukturformel',
  structureOf: 'Strukturformel for',
  structureAnonymous: 'Strukturformel. Navnet er skjult.',
  carbonNumbers: 'Vis karbonnumre',
  structureGuard: 'Strukturformelen er skjult. Tegn molekylet selv, og se så om du hadde rett.',
  showStructure: 'Vis strukturformelen',
  structureChange: 'Utheving i strukturformlene',
  /** Skjermlesertekst foran navnet på et sidestoff ved en kofaktorbue. */
  cofactorUsed: 'Brukes',
  cofactorMade: 'Dannes',
  /** Detaljpanelet for en metabolitt som har en annen form (NAD⁺ og NADH). */
  pair: 'De to formene',
  pairHint: 'Det som skiller de to formene, er uthevet.',
  pairOpen: 'Åpne',
  /** Bryter i panelet for et trinn: tegn store molekyler helt ut i stedet for forkortet. */
  wholeMolecules: 'Tegn hele molekylene',
  abbreviatedHint: 'Store molekyler er forkortet til den delen som reagerer.',
  /** Koenzymene til et enzym eller delenzym, i detaljpanelet. */
  coenzymeWhole: 'Hele molekylet',
} as const

/**
 * Tekstene informasjonspanelet selv skriver (design/SPEC.md 3): faner, hodet, knapper for å
 * åpne det som ikke vises først, og etikettene på seksjonene. Alt faglig kommer fra content/.
 */
/** «I mikroskopet» (panel/HistologyDetail.svelte og HistologyLinks.svelte). */
export const HISTOLOGY_UI = {
  heading: 'I mikroskopet',
  theEntry: 'Innføringen',
  specimen: 'Lettest å se i',
  lookFor: 'Se etter',
  hideNames: 'Skjul navnene',
  showNames: 'Vis navnene',
  hidden: 'skjult',
  question: 'Tenk først',
  showAnswer: 'Vis svaret',
  onMap: 'På kartet',
  tissueOn: 'Går her',
  tissueOff: 'Går ikke her',
  showTissue: 'Fremhev veiene på kartet',
  hideTissue: 'Slå av fremhevingen',
  tissueNote:
    'Plusstegnene er nivåene i forelesningens vevstabell. Veier som ikke står her, er ikke oppgitt i forelesningene.',
  drawing: (name: string) => `Forenklet tegning: ${name}`,
  photo: (name: string, n: number) => `Mikroskopbilde ${n}: ${name}`,
  noPhoto: 'Eget bilde: legg filen i SkoleForelesninger/Histologi/ med navnet',
  atlas: 'Åpne Cavum microscopicum (krever UiO-innlogging)',
} as const

export const PANEL_UI = {
  overview: 'Oversikt',
  regulation: 'Regulering',
  sources: 'Kilder',
  tabs: (name: string) => `Om ${name}`,
  close: 'Lukk',
  /**
   * «Fokuser» i hodet: spøkelsesknapp med tekst på skrivebord, ikon på berøring. Er fokus
   * allerede på, står det «I fokus» med hake, så knappen ikke leses som «slå på».
   */
  focus: 'Fokuser',
  focused: 'I fokus',
  focusMenu: 'Fokuser på en vei',
  focusMenuOn: 'I fokus. Endre eller slå av fokus',
  statusDraft: 'Utkast',
  statusChecked: 'Kontrollert',
  statusPartial: 'Delvis kontrollert',
  statusDraftTitle: 'Ikke kontrollert mot kilden ennå. Se kildene.',
  statusCheckedTitle: 'Kontrollert mot kilden. Se kildene.',
  statusPartialTitle: 'Noe er kontrollert mot kilden, noe er utkast. Se kildene.',
  moreTags: (count: number) => `Vis ${count} ${count === 1 ? 'merke' : 'merker'} til`,
  moreOver: (count: number) => `Vis ${count} ${count === 1 ? 'vei' : 'veier'} til`,
  fewerTags: 'Vis færre merker',
  fewerOver: 'Vis færre veier',
  readMore: 'Les mer',
  readLess: 'Vis mindre',
  more: 'mer',
  less: 'mindre',
  showAll: (count: number) => `Vis alle (${count})`,
  showFewer: 'Vis færre',
  showCalc: 'Vis regnestykket',
  hideCalc: 'Skjul regnestykket',
  calcMore: (count: number) => `${count} til i regnestykket`,
  used: 'brukes',
  made: 'dannes',
  deltaG: 'ΔG°′',
  kjPerMol: 'kJ/mol',
  activators: 'Aktiverer',
  inhibitors: 'Hemmer',
  /** Når navn i en oppsummering er skjult for selvtest: antallet i stedet for navnene. */
  namesHidden: (count: number) => `${count} (${count === 1 ? 'navnet' : 'navnene'} er skjult)`,
  indirect: 'indirekte',
  openRegulation: 'Åpne reguleringen',
  howItWorks: 'Slik virker det',
  addition: 'tillegg',
  draft: 'utkast',
  checked: 'kontrollert',
  aboutEnzyme: 'Om enzymet',
  netIn: 'inn',
  netOut: 'ut',
  perOne: (name: string) => `Per ${name}.`,
  theMetabolite: 'Stoffet',
  thePathway: 'Veien',
  theCompartment: 'Kompartmentet',
  loadsWhenOpened: 'Lastes når du åpner',
  textHidden: 'Teksten nevner navn som er skjult for selvtest.',
  structures: 'Strukturformler',
  structure: 'Strukturformel',
  subunits: 'Delenzymer',
  protein: '3D-struktur',
  sourceCount: (count: number) => `${count} ${count === 1 ? 'kilde' : 'kilder'}`,
  noteCount: (count: number) => `${count} ${count === 1 ? 'merknad' : 'merknader'}`,
  /** Oversikt: forbeholdene fra merknadene («Ikke fra forelesning: …»). */
  additionHeading: 'Forbehold i merknadene',
  additionSee: 'Se merknadene i Kilder',
  weekUnknown: 'moduluke ukjent',
  noSources: 'Ingen kilder er lagt inn ennå.',
  sourceKind: {
    lecture: 'Forelesning',
    textbook: 'Lærebok',
    'course-guide': 'Kurshefte',
    article: 'Artikkel',
    exam: 'Eksamen',
    guideline: 'Retningslinje',
    database: 'Database',
  },
  moduleWeek: (week: number) => `moduluke ${week}`,
  carbons: 'karbon',
  stepsMaking: 'trinn danner',
  stepsUsing: 'trinn bruker',
  stepsCount: (count: number) => `${count} trinn`,
  aliasesShort: 'Også kalt',
  sheetHandle: (now: string) => `Endre høyde på arket (nå: ${now})`,
  sheetSnap: { peek: 'titt', half: 'halv høyde', full: 'full høyde' },
  sheetHandleTitle: 'Dra, eller trykk for å bytte mellom titt, halv og full høyde',
  topology: {
    linear: '',
    cycle: 'Syklus',
    branched: 'Forgrenet',
    spiral: 'Spiral',
  },
} as const

/**
 * Tekstene i ukevisningen («Moduluke» på kartet, i banearket og i detaljpanelet).
 * Moduluke er ukenummeret i blokken. Ordet «uke» står aldri alene her, og ingenting
 * regnes om til kalenderuker.
 */
export const WEEK_UI = {
  label: 'Moduluke',
  all: 'Alle',
  allTitle: 'Alle moduluker: ingenting er tonet ned',
  week: (week: number) => `Moduluke ${week}`,
  upTo: (week: number) => `Til og med moduluke ${week}`,
  modeGroup: 'Hva som markeres',
  only: 'bare denne',
  onlyTitle: 'Marker bare det som hører til denne moduluken',
  upto: 'til og med',
  uptoTitle: 'Marker alt til og med denne moduluken',
  supportWeek: 'støtteuke',
  drawn: 'Tegnet',
  undrawn: 'Ikke tegnet ennå',
  marked: 'Markert',
  stepsOnMap: 'Trinn på kartet',
  more: (count: number) => `og ${count} flere`,
  fewer: 'vis færre',
  nothing: 'Ingenting fra denne moduluken er lagt inn på kartet ennå.',
  nothingUpTo: 'Ingenting til og med denne moduluken er lagt inn på kartet ennå.',
  showAreaTitle: 'Tilpass kartet til det som er markert',
  /** Når ingenting i uken er tegnet: da er det områdene i cellen som vises. */
  showAreaCellTitle: 'Vis cellen med områdene som er markert',
  openKinetics: 'Åpne Kinetikk',
  also: (weeks: string) => `også ${weeks}`,
  /** Et trinn en støtteuke markerer, som merke i detaljpanelet: «markert i moduluke 12». */
  markedIn: (weeks: string) => `markert i ${weeks}`,
  /** Detaljpanelet. */
  heading: 'Moduluke',
  source: 'Kilde',
  sourcesPlural: 'Kilder',
  basisSteps: 'Regnet ut fra kildene til trinnene i veien.',
  basisEnzyme: 'Regnet ut fra kildene til enzymet.',
  basisOverride: 'Satt for hånd på veien (moduleWeeks).',
  basisInherited: 'Trinnet følger veien det står i.',
  cited: (weeks: string) =>
    `Kildene viser også til forelesninger fra ${weeks}. Det er kryssreferanser, og markeres ikke på kartet.`,
  support: (weeks: string) =>
    `Markeres også for ${weeks} (støtteuke), uten at trinnet er forelest der.`,
  unknown: 'Ingen av kildene sier hvilken moduluke dette hører til.',
  mark: (week: number) => `Marker moduluke ${week} på kartet`,
  unmark: 'Fjern markeringen',
  /** Banearket. */
  filterEmpty: 'Ingen baneark for dette valget.',
  /** «Viser glykolysen (moduluke 13) likevel.» */
  showingAnyway: (name: string, weeks: string) =>
    weeks ? `Viser ${name} (${weeks}) likevel.` : `Viser ${name} likevel.`,
  outsideFilter: 'utenfor valget',
} as const

/**
 * Fokus på én vei (src/derive/focus.ts): merket i statuslinjen, merkene på kartet der
 * andre veier møter veien i fokus, og knappene i detaljpanelet. Navnene på veiene og
 * områdene kommer fra innholdet.
 */
export const FOCUS_UI = {
  /** Merket i statuslinjen: «Fokus: glykolysen». */
  chip: (name: string) => `Fokus: ${name}`,
  /** Merket når fokus er utvidet til området: «Fokus: Oksidativ fosforylering (område)». */
  chipArea: (name: string) => `Fokus: ${name} (område)`,
  /** Området i detaljpanelet: «Oksidativ fosforylering (område)». */
  areaName: (name: string) => `${name} (område)`,
  /** Veinavnet på kartet, til skjermlesere. */
  nameLabel: (name: string) => `Vei: ${name}. Klikk for fokus på veien.`,
  /** Veinavnet når fokus er slått av (under en økt eller en reise). */
  namePlain: (name: string) => `Vei: ${name}.`,
  chipTitle: 'Slå av fokus (Esc)',
  /** Navnet på veien i fokus når veinavnene er skjult («Skjul navn» → Veinavn). */
  hiddenName: 'skjult vei',
  /** Knappen ved merket som utvider fokus til hele området veien står i. */
  widen: 'hele området',
  widenTitle: (area: string, count: number) =>
    `Utvid fokus til området «${area}» (${count} veier som står sammen i «Øv»)`,
  /** Knappen ved merket som snevrer fokus inn igjen til veien man startet med. */
  narrow: (name: string) => `bare ${name}`,
  narrowTitle: (name: string) => `Snevre fokus inn til ${name}`,
  /** Merkene på kartet, der en vei utenfor fokus møter en stasjon i fokus. */
  tagFrom: (name: string) => `fra ${name}`,
  tagTo: (name: string) => `til ${name}`,
  tagBoth: (name: string) => `til og fra ${name}`,
  tagTitle: (name: string) => `Flytt fokus til ${name}`,
  /** Et veinavn i et merke, når navnet selv har «fra» eller «til» i seg. */
  quoted: (name: string) => `«${name}»`,
  /** Detaljpanelet. */
  focusOn: 'Fokuser på veien',
  focusOnTitle: 'Ton ned alt som ikke hører til veien, og merk hvor andre veier kommer inn',
  focusOnNamed: (name: string) => `Fokuser på ${name}`,
  focused: 'Fokus er på',
  focusOff: 'Slå av fokus',
  /** Raden over detaljene for et trinn eller stoff: veiene det står i. */
  focusRow: 'Fokus',
  /**
   * I statuslinjen når veien i fokus er tonet ned av temaet eller moduluken: med begge på
   * står bare det som er med i begge med full styrke. `outside` er FAR_UI.outsideOf.
   */
  outside: (outside: string) =>
    `Veien i fokus er utenfor ${outside} og er derfor tonet ned. Fjern ett av merkene.`,
} as const

/** Parentesen etter et veinavn til skjermlesere: «(tema lipider, moduluke 14)». */
function routeNotes(
  first: string[],
  week: number | null,
  outside: string | null,
  family: string | null,
): string {
  const notes = first.filter((note) => note !== '')
  if (family) notes.push(`tema ${family.toLowerCase()}`)
  if (week !== null) notes.push(`moduluke ${week}`)
  else if (outside) notes.push(`utenfor ${outside}`)
  return notes.length > 0 ? ` (${notes.join(', ')})` : ''
}

/** Nivået «celle»: veinavnene, landemerkene og ukeflagget (src/map/RouteName.svelte m.fl.). */
export const FAR_UI = {
  /** Ukeflagget etter navnet med «til og med»: veien er fra en tidligere moduluke. */
  flag: (week: number) => ` · uke ${week}`,
  /** Det samme på egen linje under navnet. */
  flagLine: (week: number) => `uke ${week}`,
  /** Kort, der det lange ikke får plass etter navnet. */
  flagShort: (week: number) => ` · ${week}`,
  /**
   * Et tegnet veinavn, til skjermlesere. `week` er uken veien er fremhevet for (flagget, eller
   * den valgte uken), `outside` det veien er tonet ned av («ukevalget», «temaet») eller null,
   * `family` navnet på temaet veien hører til (det familietegnet ved navnet viser), eller null.
   */
  routeLabel: (
    name: string,
    week: number | null,
    outside: string | null = null,
    family: string | null = null,
  ) => `${name}${routeNotes([], week, outside, family)}: fly til veien og slå på fokus.`,
  /** Et veinavn for en vei som ikke er tegnet ennå. */
  plannedLabel: (
    name: string,
    status: string,
    week: number | null = null,
    outside: string | null = null,
    family: string | null = null,
  ) => `${name}${routeNotes([status], week, outside, family)}. Vis detaljer.`,
  /** Det en vei kan være tonet ned av, i «utenfor …». */
  outsideOf: (week: boolean, family: boolean, choice = 'temaet') =>
    week && family ? `${choice} og ukevalget` : family ? choice : 'ukevalget',
  /** Et landemerke, til skjermlesere. */
  landmarkLabel: (name: string) => `${name}. Vis detaljer.`,
  /**
   * En etappe av hovedlinjen (layout/world.yaml, links): en prikket strek som ikke er en
   * reaksjon. Teksten ved etappen kommer fra innholdet.
   */
  linkLabel: (text: string | null) =>
    text
      ? `${text} (etappe av hovedlinjen, ikke en reaksjon)`
      : 'Etappe av hovedlinjen, ikke en reaksjon',
}

/**
 * Skjermleserteksten til en blank etikett når et klikk ikke avslører (øktmasken,
 * src/quiz/mask.ts): uten «Klikk for å vise», som ville vært usant. Med `reveals` uendret.
 */
export function blankAria(label: string, reveals: boolean): string {
  if (reveals) return label
  return label.replace(/\s*Klikk for å vise[^.]*\.$/, '')
}
