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

  /* ----- regnskapet ----- */
  ledger: (per: string) => `Regnskap per ${per}`,
  ledgerSub: 'regnet ut fra trinnene',
  thisStep: 'Dette steget:',
  noChange: 'Dette steget endrer ikke regnskapet.',
  settledPart: 'fra bærerne',
  settledAll: 'gjort om til ATP',
  worth: 'Verdt',
  worthTail: 'når bærerne er gjort om til ATP',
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
