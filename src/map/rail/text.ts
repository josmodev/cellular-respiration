// Tekstene til skinnen, panelene og statuslinjen over kartet (src/map/rail). Ingen
// fagstoff: navnene på veier, moduluker og stoffer kommer fra innholdet.

/** Verktøyene i skinnen. Hvert av dem åpner sitt panel. */
export const RAIL_TOOLS = ['follow', 'week', 'hide', 'layers', 'legend'] as const
export type RailTool = (typeof RAIL_TOOLS)[number]

export const RAIL_UI = {
  rail: 'Kartverktøy',
  tools: {
    follow: { label: 'Følg', title: 'Følg et molekyl gjennom kartet (F). Kommer snart.' },
    week: { label: 'Moduluke', title: 'Marker veiene fra en moduluke (M)' },
    hide: { label: 'Skjul navn', title: 'Skjul navn og test deg selv' },
    layers: { label: 'Lag', title: 'Velg hva kartet viser (L)' },
    legend: { label: 'Tegn', title: 'Tegnforklaring' },
  } satisfies Record<RailTool, { label: string; title: string }>,
  headings: {
    follow: 'Følg et molekyl',
    week: 'Moduluke',
    hide: 'Skjul navn',
    layers: 'Lag',
    legend: 'Tegnforklaring',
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
  /** Antallet som er skjult, på merket ved «Skjul navn». */
  hiddenBadge: (count: number) => `${count} skjult`,
  weekBadge: (week: number) => `moduluke ${week} er valgt`,

  /* ----- Følg ----- */
  followIntro:
    'Gå trinn for trinn gjennom kartet. Kameraet følger molekylet, og regnskapet for ATP, NADH, FADH₂ og CO₂ føres underveis.',
  followStart: 'Start',
  followSoon: 'kommer snart',
  followSoonText:
    'Reisen er under arbeid: regnskapet regnes allerede ut fra trinnene, men visningen på kartet er ikke bygget ennå.',

  /* ----- Moduluke ----- */
  weekList: 'Moduluker',
  weekCount: (count: number) => (count === 1 ? '1 vei' : `${count} veier`),
  modeGroup: 'Hva som markeres',
  clearWeek: 'Fjern',
  clearWeekTitle: 'Fjern markeringen: alle moduluker',
  showWeekArea: 'Vis ukens veier',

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
  structuresHeading: 'Strukturformler',
  toStructures: 'Zoom inn til strukturformlene her',
  fromStructures: 'Zoom ut fra strukturformlene',
  structuresText:
    'Strukturformlene står ved stasjonene på innerste nivå. Knappen zoomer dit, med det som er valgt i midten.',
  noStructures: 'Ingen stoffer har strukturformel ennå.',
  layersLater: 'Fremheving av tema og valg av hva som tegnes kommer når kartet tegnes om.',
  theme: 'Fargetema',

  /* ----- statuslinjen ----- */
  status: 'Status for kartet',
  lodLabel: 'Zoomnivå',
  lod: { far: 'celle', mid: 'vei', near: 'reaksjon', atom: 'atom' },
  chips: 'Det som er slått på',
  remove: (label: string) => `Fjern: ${label}`,
  namesHidden: (groups: string, shown = 0) =>
    `Navn skjult: ${groups}${shown > 0 ? ` (${shown} vist)` : ''}`,
  structuresHidden: (shown = 0) => `Strukturformler skjult${shown > 0 ? ` (${shown} vist)` : ''}`,
  /** Tittelen på «Skjul navn» i skinnen mens kartquizen går. */
  hideInQuiz: 'Navnene styres av quizen mens den går',
  /** Gruppene i «Navn skjult: …», med liten forbokstav. */
  groupWords: { metabolites: 'stoffer', enzymes: 'enzymer', routes: 'veinavn' },
} as const
