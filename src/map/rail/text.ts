// Tekstene til skinnen, panelene og statuslinjen over kartet (src/map/rail). Ingen
// fagstoff: navnene på veier, moduluker og stoffer kommer fra innholdet.
import type { MaskRecipe } from '../../quiz/mask'

/** Verktøyene i skinnen. Hvert av dem åpner sitt panel. */
export const RAIL_TOOLS = [
  'follow',
  'practice',
  'week',
  'focus',
  'hide',
  'layers',
  'legend',
] as const
/**
 * Et verktøy med panel. «Søk» (`search`) står for seg selv: øverst i skinnen på bred skjerm
 * og i panelet «Lag» på smal skjerm (≤ 720 px), der linjen nederst ikke har plass til en
 * knapp til.
 */
export type RailTool = (typeof RAIL_TOOLS)[number] | 'search'

export const RAIL_UI = {
  rail: 'Kartverktøy',
  tools: {
    follow: { label: 'Følg', title: 'Følg et molekyl gjennom kartet (F)' },
    practice: { label: 'Øv', title: 'Øv på et tema i kartet (Ø eller O)' },
    week: { label: 'Moduluke', title: 'Marker veiene fra en moduluke (M)' },
    focus: { label: 'Fokus', title: 'Fokus på én vei: resten av kartet tones ned (V)' },
    hide: { label: 'Skjul navn', title: 'Skjul navn og test deg selv' },
    layers: { label: 'Lag', title: 'Velg hva kartet viser (L)' },
    legend: { label: 'Tegn', title: 'Tegnforklaring' },
    search: {
      label: 'Søk',
      title: 'Søk etter en vei, et enzym, et trinn eller et stoff (S eller /)',
    },
  } satisfies Record<RailTool, { label: string; title: string }>,
  headings: {
    follow: 'Følg et molekyl',
    practice: 'Øv',
    week: 'Moduluke',
    focus: 'Fokus på én vei',
    hide: 'Skjul navn',
    layers: 'Lag',
    legend: 'Tegnforklaring',
    search: 'Søk i kartet',
  } satisfies Record<RailTool, string>,
  zoomIn: 'Zoom inn',
  zoomInTitle: 'Zoom inn (+). Helt inne vises strukturformlene.',
  zoomOut: 'Zoom ut',
  zoomOutTitle: 'Zoom ut (−)',
  fit: 'Tilpass',
  fitTitle: 'Tilpass: det som er markert, ellers veiene som er tegnet (T eller 0)',
  cell: 'Cellen',
  cellTitle: 'Hele cellen (C)',
  close: 'Lukk',
  closeTitle: 'Lukk (Esc)',
  /** Merket ved «Øv»: antall oppgaver som har forfalt. */
  practiceBadge: (count: number) =>
    count === 1 ? '1 oppgave har forfalt' : `${count} oppgaver har forfalt`,
  /** Antallet som er skjult, på merket ved «Skjul navn». */
  hiddenBadge: (count: number) => `${count} skjult`,
  weekBadge: (week: number) => `moduluke ${week} er valgt`,

  /* ----- Følg ----- */
  followIntro:
    'Gå trinn for trinn gjennom kartet. Kameraet følger molekylet. I stoffskiftet føres regnskapet for ATP, NADH, FADH₂ og CO₂ underveis.',
  followStart: 'Start',
  followRestart: 'Start på nytt',
  followResume: (step: number) => `Fortsett fra steg ${step}`,
  /**
   * Reiser som er planlagt, men ikke lagt inn. Bare navnet: ingen løfter om innhold. Tom nå
   * som aminosyrereisen (content/journeys/alanine.yaml) er lagt inn.
   */
  followPlanned: [] as string[],
  followPlannedNote: 'planlagt',
  followKeys:
    'Tastatur: ← og → blar, Home og End går til start og slutt, 1–9 hopper til etappen med det tallet, A og B velger ved et veivalg, og Esc går ut. Reisen huskes, så du kan gå ut og fortsette senere.',
  /** Merket i statuslinjen når en reise er forlatt. */
  followChip: (step: number) => `Fortsett reisen · steg ${step} →`,
  followChipTitle: 'Fortsett reisen der du gikk ut',
  /** Med reisens navn, når det er kjent. Navnet kommer fra reisefilen. */
  followChipTitleFor: (title: string) => `Fortsett reisen «${title}» der du gikk ut`,
  /** × ved merket: fjerner bare merket. */
  followChipDismiss: 'Fjern merket. Reisen huskes under «Følg».',
  /** Merket ved «Følg» i skinnen mens en reise pågår. */
  followActive: 'en reise pågår',

  /* ----- Moduluke ----- */
  weekList: 'Moduluker',
  weekCount: (count: number) => (count === 1 ? '1 vei' : `${count} veier`),
  modeGroup: 'Hva som markeres',
  clearWeek: 'Fjern',
  clearWeekTitle: 'Fjern markeringen: alle moduluker',
  showWeekArea: 'Vis ukens veier',

  /* ----- Fokus ----- */
  focusIntro:
    'Veien du velger, står i full styrke, og resten av kartet tones ned. Merker viser hvor andre veier kommer inn.',
  focusList: 'Veier på kartet',
  focusNone: 'Ingen',
  focusNoneTitle: 'Slå av fokus: hele kartet i full styrke',
  /** Over listen når navnet på veien i fokus er skjult: listen merker ikke valget. */
  focusHiddenPick: 'En vei har fokus, men veinavnene er skjult, så valget er ikke merket her.',
  /** Overskriften over veiene som ikke står i noe område i «Øv». */
  focusOther: 'Andre veier',
  /** Under listen: hva kartet gjør når veien ikke står i bildet (showFocus i MapCanvas). */
  focusCamera:
    'Står veien utenfor bildet, flytter kartet seg dit. På nivåene reaksjon og atom blir det stående på samme nivå.',
  focusKeys:
    'Tastatur: V åpner denne listen, og Esc slår av fokus. Et klikk på et veinavn på kartet slår også på fokus.',
  /** Tittelen på «Fokus» i skinnen mens en økt går. */
  focusInQuiz: 'Fokus er slått av mens du øver',
  /** Tittelen på «Fokus» i skinnen mens en reise pågår. */
  focusInJourney: 'Reisen toner ned kartet selv. Fokus venter til du går ut av reisen.',

  /* ----- Søk ----- */
  searchLabel: 'Søk etter vei, enzym, trinn eller stoff',
  searchPlaceholder: 'Vei, enzym, trinn eller stoff',
  searchResults: 'Treff',
  searchNone: 'Ingen treff på kartet.',
  searchKeys: 'Pil opp og ned velger, Enter flyr dit, og Esc lukker.',
  /** Typen ved hvert treff. */
  searchKinds: {
    pathway: 'vei',
    enzyme: 'enzym',
    reaction: 'trinn',
    metabolite: 'stoff',
    histology: 'mikroskop',
  },
  /** Underteksten til et trinn: veien og trinnummeret. */
  searchStep: (pathway: string, number: number) => `${pathway}, trinn ${number}`,
  /**
   * Underteksten til et stoff uten stasjon: det står som sidebue ved trinnene, og et valg
   * åpner beskrivelsen uten å flytte kartet.
   */
  searchSideArc: (steps: number) =>
    `ingen egen stasjon (sidebue ved ${steps} trinn) · åpner beskrivelsen`,
  /** Statuslinjen under treffene: antallet, og om listen er kuttet. */
  searchCount: (total: number) => `${total} treff`,
  searchMore: (shown: number, total: number) =>
    `Viser ${shown} av ${total}. Skriv mer for å snevre inn.`,
  /** Knappen i «Lag» på smal skjerm, der «Søk» ikke står i linjen nederst. */
  searchOpen: 'Søk i kartet',
  /** Titlene når søket er slått av (selvtesten skal ikke lekke, reisen ikke forstyrres). */
  searchInQuiz: 'Søket er slått av mens du øver: treffene ville vist navnene.',
  searchInMask: 'Søket er slått av mens du øver: treffene ville vist navnene.',
  searchLocked: {
    set: 'Søket venter til eksamenssettet er levert.',
    review: 'Søket venter til dagens repetisjon er ferdig.',
  },
  searchInJourney: 'Søket venter til du går ut av reisen.',
  searchNamesHidden: 'Søket er slått av mens navn er skjult: treffene ville vist dem.',

  /* ----- Skjul navn ----- */
  hideIntro: 'Navnene blir til streker. Klikk på en strek for å se svaret.',
  hideGroups: 'Hva som skjules',
  metabolites: 'Stoffer',
  metabolitesSub: 'navn på metabolittene',
  enzymes: 'Enzymer',
  enzymesSub: 'navn ved trinnene',
  structures: 'Strukturformler',
  structuresSub: 'tegningene på innerste nivå',
  routes: 'Veinavn',
  routesSub: 'navnene på veiene',
  hideAgain: 'Skjul alle igjen',
  revealed: (count: number) => (count === 1 ? '1 navn er vist' : `${count} er vist`),

  /* ----- Lag ----- */
  familyHeading: 'Fremhev tema',
  familyOn: (name: string) => `Fremhev ${`${name}`.toLowerCase()}: resten av kartet tones ned`,
  familyOff: (name: string) => `Slå av temaet ${`${name}`.toLowerCase()}`,
  /** Én setning om at familiene ikke er foreleserens inndeling. */
  familyNote: 'Inndelingen i tema er laget for oversiktens skyld. Den er ikke fra forelesningene.',
  familyWithWeek: 'Med en moduluke valgt fremheves temaets veier fra uken.',
  familyWithFocus:
    'Med fokus på en vei står bare det som er både i fokus og i temaet med full styrke.',
  tissueHeading: 'Fremhev vev',
  tissueOn: (name: string) => `Fremhev veiene som går her: ${`${name}`.toLowerCase()}`,
  tissueOff: (name: string) => `Slå av fremhevingen for ${`${name}`.toLowerCase()}`,
  tissueNote:
    'Kartet tegner en levercelle. For de andre vevene er bare veiene forelesningene nevner, fremhevet. At en vei er tonet ned, betyr ikke at den mangler.',
  tissueChip: (name: string) => `Vev: ${`${name}`.toLowerCase()}`,
  showHeading: 'Vis på kartet',
  planned: 'Planlagte veier',
  plannedSub: 'prikket: ikke tegnet ennå',
  plannedTitle:
    'Vis eller skjul antydningene for veiene som ikke er tegnet ennå (hele cellen). En fremhevet eller valgt vei står likevel.',
  cellNames: 'Navn i cellen',
  cellNamesSub: 'organeller og rom',
  cellNamesTitle: 'Vis eller skjul navnene på organellene og rommene i celletegningen',
  /** Merket ved «Lag» når lag er slått av (bryteren huskes i nettleseren). */
  layersOffBadge: (count: number) =>
    count === 1 ? '1 lag er slått av' : `${count} lag er slått av`,
  structuresHeading: 'Strukturformler',
  toStructures: 'Zoom inn til strukturformlene her',
  fromStructures: 'Zoom ut fra strukturformlene',
  structuresText:
    'Strukturformlene står ved stasjonene på innerste nivå. Knappen zoomer dit, med det som er valgt i midten.',
  noStructures: 'Ingen stoffer har strukturformel ennå.',
  theme: 'Fargetema',
  /** Knappen i «Lag» på telefon, der «Tegn» ikke står i linjen nederst. */
  legendOpen: 'Tegnforklaring',

  /* ----- statuslinjen ----- */
  status: 'Status for kartet',
  lodLabel: 'Zoomnivå',
  lod: { far: 'celle', mid: 'vei', near: 'reaksjon', atom: 'atom' },
  chips: 'Det som er slått på',
  remove: (label: string) => `Fjern: ${label}`,
  namesHidden: (groups: string, shown = 0) =>
    `Navn skjult: ${groups}${shown > 0 ? ` (${shown} vist)` : ''}`,
  /** Merket for et fremhevet tema: «Tema: lipider». */
  familyChip: (name: string) => `Tema: ${`${name}`.toLowerCase()}`,
  structuresHidden: (shown = 0) => `Strukturformler skjult${shown > 0 ? ` (${shown} vist)` : ''}`,
  /** Tittelen på «Skjul navn» i skinnen mens en økt går. */
  hideInQuiz: 'Navnene styres av øvingen mens den går',
  /** Tittelen på «Følg» i skinnen mens en økt går. */
  followInQuiz: 'Reisen venter til øvingen er ferdig',
  /* ----- øktmasken (etappe Ø2) ----- */
  /** Tittelen på «Skjul navn» i skinnen mens en øktmaske står. */
  hideInMask: 'Skjul navn er slått av mens du øver. Øvingen styrer hva som er skjult.',
  /** Tittelen på «Følg» i skinnen mens en øktmaske står. */
  followInMask: 'Reisen venter til øvingen er ferdig',
  /** Tittelen på «Fokus» i skinnen mens en øktmaske står. */
  focusInMask: 'Fokus er slått av mens du øver. Kartet viser temaet du øver på.',
  /** Tittelen på «Moduluke» i skinnen mens en øktmaske står. */
  weekInMask: 'Moduluke er slått av mens du øver. Kartet viser temaet du øver på.',
  /** Merket i statuslinjen: «Maske: trinn 2 runde C». Nevner ikke temaet (veinavnet kan være skjult). */
  maskChip: (label: string) => `Maske: ${label}`,
  maskChipTitle: 'Fjern masken. Kartet og «Skjul navn» blir som før.',
  /** Oppskriftene, slik merket nevner dem (src/quiz/mask.ts). */
  maskRecipes: {
    'stage-1': 'trinn 1',
    'stage-2a': 'trinn 2 runde A',
    'stage-2b': 'trinn 2 runde B',
    'stage-2c': 'trinn 2 runde C',
    'stage-3': 'trinn 3',
    'stage-4': 'trinn 4',
    'exam-set': 'eksamenssett',
    hubs: 'knutepunkter',
  } satisfies Record<MaskRecipe, string>,
  /** Gruppene i «Navn skjult: …», med liten forbokstav. */
  groupWords: { metabolites: 'stoffer', enzymes: 'enzymer', routes: 'veinavn' },
} as const
