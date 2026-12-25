// Tekstene reiseloggen («Følg et molekyl») selv skriver: knapper, overskrifter og
// setninger rundt tallene. Ingen fagstoff og ingen tall: navn, ligninger og tekster kommer
// fra innholdet (content/reactions, content/journeys), og tallene fra src/derive/journey.ts.

export const JOURNEY_UI = {
  panel: 'Reiselogg',
  kicker: 'Følg et molekyl',
  leave: 'Forlat reisen',
  leaveTitle: 'Forlat reisen (Esc). Trinnet og valgene huskes, så du kan fortsette senere.',
  sheetSize: 'Større eller mindre ark',
  timeline: 'Etapper og steg',
  stageButton: (title: string) => `Etappe: ${title}`,
  tick: (n: number, title: string) => `Steg ${n}: ${title}`,
  scrub: 'Steg i reisen',
  scrubText: (n: number, total: number, title: string) => `Steg ${n} av ${total}: ${title}`,
  count: (n: number, total: number) => `steg ${n} av ${total}`,
  provisional: 'avhenger av et valg som ikke er tatt',
  /** Tegnet for en etappe som bare er et veivalg, og for regnskapet til slutt. */
  choiceSymbol: 'Y',
  summarySymbol: 'Σ',
  prev: 'Forrige',
  prevTitle: 'Forrige steg (←)',
  next: 'Neste',
  nextTitle: 'Neste steg (→)',
  nextChoiceTitle: 'Neste: går videre med det forhåndsvalgte (→)',
  back: 'Tilbake til reisen',

  /* ----- avspilling ----- */
  play: 'Spill av',
  pause: 'Pause',
  playTitle: 'Spill av: går videre av seg selv og stopper ved veivalg og til slutt (mellomrom)',
  pauseTitle: 'Pause avspillingen (mellomrom)',
  playBlocked: 'Avspillingen stopper her: velg først, eller gå videre med Neste',
  /** Farten med desimalkomma: «0,75×». */
  speed: (n: number) => `${String(n).replace('.', ',')}×`,
  speedTitle: 'Farten på avspillingen. Trykk for å bytte (0,75×, 1×, 1,5×, 2×).',
  speedLabel: (n: number) => `Fart ${String(n).replace('.', ',')} ganger`,
  playWaits: 'Avspillingen venter til du har sett svaret.',
  playing: 'Avspillingen går',
  paused: 'Avspillingen er stoppet',

  /* ----- spør meg først ----- */
  recall: 'Spør meg først',
  recallTitle:
    'Spør meg først: kortet stiller spørsmålene før svaret vises. Svar i hodet, og trykk «Vis svaret» (Enter).',
  recallKicker: 'Spør meg først',
  /**
   * Spørsmålene for et reaksjonstrinn (INTEGRATION.md §7.6). Hvilke som stilles, avgjøres
   * av feltene i reaksjonen (questions.ts). Trinnets egen `ask` kommer i tillegg.
   */
  recallQuestions: {
    what: 'Hva skjer nå?',
    enzyme: 'Hvilket enzym?',
    transporter: 'Hvilken transportør?',
    change: 'Hva forbrukes og dannes?',
    moved: 'Hva fraktes, og hvilken vei?',
    reversible: 'Reversibelt eller irreversibelt?',
  },
  /** Kickeren på spørsmålskortet: bare plassen i veien, uten veiens navn. */
  recallStep: (n: number, m: number) => `Trinn\u00a0${n}\u00a0av\u00a0${m}`,
  recallOwn: 'Fra reisen:',
  recallFrom: (name: string) => `Fra ${name}`,
  reveal: 'Vis svaret',
  revealTitle: 'Vis svaret for steget (Enter)',
  ledgerHolds: 'Regnskapet venter til du har sett svaret.',
  /** «Kunne det / Kunne det ikke» etter «Vis svaret» (SPEC 3.3): valgfritt, uten repetisjon. */
  knewAsk: 'Kunne du det?',
  knew: 'Kunne det',
  knewNot: 'Kunne det ikke',
  knewTitle:
    'Valgfritt. Lagres bare for å vise hvilke steg du har vært gjennom. Teller ikke i øvingen og gir ingen repetisjon.',
  knewGroup: 'Kunne du svaret på steget?',
  /** Etter svar på et steg: hva som ble lagret sist. */
  knewLast: (ok: boolean) => (ok ? 'Lagret: kunne det' : 'Lagret: kunne det ikke'),
  /** I den valgte knappen. */
  knewSaved: 'lagret',
  /** Stegene du har svart på i «Spør meg først», av spørsmålsstegene i ruten. */
  knewCount: (n: number, m: number) => `Vært gjennom ${n} av ${m} spørsmålssteg`,
  tickKnew: (ok: boolean) => (ok ? ' (kunne det)' : ' (kunne det ikke)'),

  /* ----- koblingen til øvingen (SPEC 3.3) ----- */
  /** Når en etappe er ferdig: «Øv glykolysen: trinn 1 →». Navnet kommer fra innholdet. */
  practiceLine: (name: string, step: number) => `Øv ${name}: trinn\u00a0${step} →`,
  /** Knappen i arkets topp på telefon midt i en etappe (skinnen med «Øv» er skjult). */
  practiceShort: 'Øv',
  practiceLineTitle: 'Start øvingen i temaet på trinnet du er kommet til. Reisen settes på pause.',

  /* ----- skyttelen steg for steg ----- */
  expandOn: 'Vis steg for steg',
  expandOnTitle:
    'Vis veiens egne trinn som egne steg i reisen. Regnskapet til slutt blir det samme.',
  expandOff: 'Vis som ett steg',
  expandOffTitle: 'Vis veien som ett steg igjen. Regnskapet til slutt blir det samme.',
  /** Ved et trinn i en vei vist steg for steg. */
  expandedFrom: (pathway: string) => `Trinn i ${pathway}, vist steg for steg`,

  /* ----- kortet ----- */
  kinds: {
    choice: 'Veivalg',
    summary: 'Sluttregnskap',
    place: 'Underveis',
    transport: 'Underveis',
    pathway: 'Hele veien som ett steg',
  },
  /** Med hardt mellomrom, så «trinn 1 av 2» ikke brytes. */
  stepOf: (pathway: string, n: number, m: number) =>
    `${pathway} · trinn\u00a0${n}\u00a0av\u00a0${m}`,
  /** Markeringen av tekst som står i reisefilen og ikke i reaksjonene. */
  journeyText: 'reisens tekst · utkast',
  notLecture: 'Ikke fra forelesning',
  /** Ved et tall reisefilen sier ikke står i forelesningene (`lecture: false`). */
  notLectureNumber: 'appens utregning, ikke fra forelesning',
  notLectureSum: 'summen står ikke i forelesningen',
  times: (n: string) => `× ${n}`,
  timesTitle: (n: string, per: string) => `Går ${n} ganger per ${per}`,
  doubled: (n: string, name: string, per: string) =>
    `Nå er det ${n} like molekyler ${name} i omløp. Alt som skjer videre, skjer ${n} ganger per ${per}.`,
  forCarrier: (carrier: string) => `fortalt for ett ${carrier}`,
  mustKnow: 'Må kunne',
  more: (n: number) => (n === 1 ? '1 til' : `${n} til`),
  regulation: 'Regulering',
  pathwaySteps: 'Trinnene i veien',
  carrierWorth: (carrier: string, place: string, value: string) =>
    `Hvert ${carrier} i ${place} er verdt ${value} ATP med denne veien.`,

  /* ----- veivalg ----- */
  choiceGroup: 'Velg vei',
  preset: 'forhåndsvalgt',
  chosen: 'valgt',
  choicePreset:
    'Neste går videre med det forhåndsvalgte. Velger du selv (knappene, A eller B), går reisen videre langs den veien. Du kan gå tilbake hit og velge på nytt.',
  choiceMade: 'Valgt. Du kan gå tilbake hit og velge på nytt.',
  optionTotal: (n: string, per: string) => `gir ${n} ATP per ${per}`,
  /** På telefon, i det kompakte valgkortet. */
  optionTotalShort: (n: string) => `gir ${n} ATP`,

  /* ----- regnskapet ----- */
  ledger: (per: string) => `Regnskap per ${per}`,
  ledgerSub: 'regnet ut fra trinnene',
  thisStep: 'Dette steget:',
  noChange: 'Dette steget endrer ikke regnskapet.',
  settledPart: 'fra bærerne',
  settledAll: 'gjort om til ATP',
  worth: 'Verdt',
  worthTail: 'når bærerne er gjort om til ATP.',
  /**
   * Midt i skyttelen vist steg for steg, mens bærerne mangler i cellene: verdien følger
   * ikke av cellene alene. «De 2 NADH fra cytosol er underveis i malat-aspartat-skyttelen.»
   */
  underway: (n: string, carrier: string, place: string, pathway: string) => {
    const what = `${carrier}${place ? ` fra ${place}` : ''}`
    return n === '1'
      ? `Det ene ${what} er underveis i ${pathway}. Det er regnet med i verdien, men står ikke i cellene ennå.`
      : `De ${n} ${what} er underveis i ${pathway}. De er regnet med i verdien, men står ikke i cellene ennå.`
  },
  worthProvisional: (carrier: string, option: string) =>
    `(${carrier} regnet med ${option} til du velger)`,
  invested: 'Investert så langt:',
  pairs: (n: string, per: string) =>
    `Trinnet går for ${n} elektronpar per ${per}. Regnskapet føres når bærerne gjøres om til ATP.`,
  perCarrier: (carrier: string) => `Per ${carrier}:`,
  pumpedTo: (name: string, place: string) => `${name} til ${place}`,
  showMath: 'Vis regnestykket så langt',
  mathCash: 'Bærere gjort om til ATP',
  checks: 'Kontroller',
  checkExpected: (n: string) => `(forventet ${n})`,
  rates: 'Omregningstallene',

  /* ----- sluttregnskapet ----- */
  heroUnit: (per: string) => `ATP per ${per}`,
  table: 'Hvor ATP kommer fra',
  tableSource: 'Kilde',
  tableMath: 'Regnestykke',
  tableSum: 'Sum',
  cashLabel: (count: string, carrier: string, source: string) =>
    `${count} ${carrier} fra ${source}`,
  via: (pathway: string) => `via ${pathway.charAt(0).toLowerCase()}${pathway.slice(1)}`,
  cashSub: 'gjort om til ATP',
  /* ----- oppsummeringen i en reise uten regnskap ----- */
  recap: 'Oppsummering',
  recapStages: 'Etappene du har gått',
  recapPoints: 'Husk',
  recapPlace: 'Hvor',
  recapStage: 'Etappe',
  recapProduct: 'Ender med',
  recapHidden: 'skjult navn',

  otherTotal: (label: string, n: string) => `Med ${label} blir summen ${n} ATP.`,
  switchShuttle: 'Bytt skyttel',
  restart: 'Start på nytt',
  toChoice: (title: string) => `Til veivalget: ${title}`,
} as const

/** Tekstene reisen setter på selve kartet (src/map/journey: markør, etapper, skilt, flagg). */
export const JOURNEY_MAP_UI = {
  /** Karbontallet på markøren. Tallet kommer fra `carbons` i innholdet. */
  carbons: (n: number) => `${n} C`,
  /** ×2 på markøren. Tallet kommer fra regnskapet (src/derive/journey.ts). */
  times: (n: number) => `×${String(n).replace('.', ',')}`,
  stageMark: (n: number, title: string) => `Etappe ${n}: ${title}. Gå dit i reisen.`,
  sign: (key: string, label: string, chosen: boolean) =>
    `${key}: ${label}${chosen ? ' (valgt)' : ''}. Velg denne veien.`,
  startFlag: (text: string) => `${text}: start reisen`,
  back: 'Tilbake til molekylet',
  /** I statuslinjen når moduluke, tema eller fokus er på mens reisen viser ruten. */
  othersWait: 'Kartet viser reisen. Merkene gjelder igjen når du forlater den.',
  backTitle: 'Fly tilbake dit reisen står (T)',
} as const
