// Tekstene til øvingen i kartet: oppgavelinjen, Øv-panelet i skinnen og merkene i
// statuslinjen (SPEC.md §2.0, §2.3, §3.1). Ingen fagstoff: navn, kilder og spørsmål kommer
// fra innholdet og settes inn av grensesnittet.
import type { Name } from '../model/schema'
import { formatPercent, formatPoints } from './scoring'
import type { Round, StepNo } from './stair'

/** «fosfofruktokinase-1 (PFK-1)»: norsk navn, og forkortelsen når den er en annen. */
export function displayName(name: Name): string {
  const abbr = name.abbr?.trim()
  if (!abbr || abbr.localeCompare(name.nb, 'nb', { sensitivity: 'base' }) === 0) return name.nb
  return `${name.nb} (${abbr})`
}

/** «31 %» med hardt mellomrom, så tallet og tegnet ikke brytes fra hverandre. */
export function percentText(value: number): string {
  return formatPercent(value).replace(' ', ' ')
}

export const ROUND_NAMES: Record<Round, string> = {
  A: 'Finn',
  B: 'Navngi langs veien',
  C: 'Navngi blandet',
}

/** Rundene i trinn 3 «Forstå» (SPEC 2.4). */
export const STEP3_ROUND_NAMES: Record<Round, string> = {
  A: 'Med ringer',
  B: 'Uten ringer',
  C: 'Kort',
}

/** Rundenavnene i et trinn med runder (trinn 2 og 3). */
export function roundNamesOf(step: StepNo): Record<Round, string> {
  return step === 3 ? STEP3_ROUND_NAMES : ROUND_NAMES
}

/** Eksamensnivåene (src/quiz/depth.ts). */
export const DEPTH_UI = {
  heading: 'Til eksamen',
  levels: {
    know: 'Kunne utenat',
    recognise: 'Kjenne igjen',
    orient: 'Trenger du ikke pugge',
  },
  /** Under trinnet i detaljpanelet. */
  step: {
    know: 'Til eksamen: kunne utenat',
    recognise: 'Til eksamen: kjenne igjen',
    orient: 'Til eksamen: bare til orientering, øves ikke',
  },
  note: 'Nivåene er et anslag etter eksamenssettene og læringsutbyttene.',
} as const

export const PRACTICE_UI = {
  /* ----- oppgavelinjen ----- */
  bar: 'Oppgavelinjen',
  /** «Glykolysen · 2 Gjenkall på kartet · runde C». */
  where: (area: string, step: StepNo, stepName: string, round: Round | null) =>
    `${area} · ${step} ${stepName}${round ? ` · runde ${round}` : ''}`,
  /** Hodet på telefon (SPEC §7): «Trinn 3 · A», så oppgaven får plassen. */
  whereShort: (step: StepNo, round: Round | null) => `Trinn ${step}${round ? ` · ${round}` : ''}`,
  position: (at: number, of: number) => `${at} av ${of}`,
  repeatPosition: 'kommer igjen',
  close: 'Lukk økten',
  closeTitle: 'Lukk økten (Esc). Den står igjen som «Fortsett øvingen» i statuslinjen.',
  rounds: 'Runder',
  roundButton: (round: Round) => `${round} ${ROUND_NAMES[round]}`,
  roundCounts: '(teller)',

  /* runde A */
  findPrompt: (name: string) => `Finn ${name} på kartet.`,
  findHint: {
    enzymes:
      'Enzymnavnene du øver på, er blanke. Zoom inn til strekene ved pilene vises, og klikk på riktig.',
    metabolites: 'Stoffnavnene du øver på, er blanke. Klikk på riktig strek.',
  },
  findMissed: '✗ Ikke der. Ett forsøk til.',

  /* runde B og C */
  namePrompt: {
    enzymes: 'Hva heter enzymet ved den markerte pilen?',
    metabolites: 'Hva heter stoffet ved det markerte punktet?',
  },
  /** Enzymtypen i innholdet er transportør eller et annet protein enn et enzym. */
  namePromptTransporter: 'Hva heter transportøren ved den markerte pilen?',
  namePromptProtein: 'Hva heter proteinet ved den markerte pilen?',
  nameField: 'Navnet',
  namePlaceholder: 'skriv navnet',
  submit: 'Svar',
  dontKnow: 'Vet ikke',
  showTarget: 'Vis målet',
  showTargetTitle: 'Fly til det markerte målet på kartet',
  /** «Det er trinn 7, fosfoglyseratkinase.» */
  confusionStep: (step: number, name: string) => `Det er trinn ${step}, ${name}.`,
  confusionName: (name: string) => `Det er ${name}.`,
  wrongFirst: '✗ Ikke riktig.',
  /** Bare runde C teller: der sier hintet at riktig med hint teller som feil. */
  hint: (letter: string, counting = true) =>
    counting
      ? `Hint: første bokstav er «${letter}». Teller som feil, men prøv.`
      : `Hint: første bokstav er «${letter}».`,
  /** Runde A: klikket bommet, men traff ikke noe som kan være svaret. */
  findNoTarget: 'Klikk på en blank etikett i temaet.',

  /* tilbakemeldingen */
  correct: '✓ Riktig:',
  correctFind: '✓ Riktig:',
  isozyme: '✓ Riktig isoenzym. Enzymet heter',
  hinted: '✗ Riktig med hint, teller som feil:',
  /** Runde B (teller ikke): riktig etter hintet. */
  hintedFree: '✓ Riktig med hint:',
  /** Runde A (teller ikke, ingen hint): traff på andre klikk. */
  hintedFind: '✓ Riktig på andre forsøk:',
  near: '✗ Nesten, teller som feil. Riktig skrivemåte:',
  nearFree: '✗ Nesten. Riktig skrivemåte:',
  wrong: '✗ Svaret er',
  wrongFind: '✗ Ikke der. Riktig etikett er markert:',
  dontKnowShown: '✗ Svaret er',
  youWrote: (text: string) => `Du skrev «${text}».`,
  writeFull: 'Skriv hele navnet én gang for at det skal telle som sikkert.',
  examLine: (repeated: boolean, points: number) =>
    `Brukes i et eksamensspørsmål (${repeated ? 'gjenganger, ' : ''}${formatPoints(points)} vekttall).`,
  readMore: 'Les mer',
  readMoreTitle: 'Åpne detaljpanelet for målet',
  pulled: 'Lagt til i dagens repetisjon: navnekortet for dette trinnet (trinn 1).',
  recommended: 'Anbefalt neste: navnekortet for dette trinnet i trinn 1.',
  recommendedLink: 'Trinn 1 →',
  next: 'Neste',
  footCounts: 'Teller',
  footCountsHard: 'Riktig, men bare forkortelse · usikker',
  footWrong: 'Feil · kommer igjen sist i økten',
  footNotCounting: (round: Round) => `Runde ${round} teller ikke`,
  noSource: 'Ingen kilde ført ennå.',

  /* oppsummeringen */
  summaryCounting: (correct: number, total: number, step: StepNo, before: number, after: number) =>
    `${correct} av ${total} riktige på første forsøk. Trinn ${step}: ${percentText(before)} → ${percentText(after)}.`,
  summaryMissing: 'De kommer igjen i morgen. Trinnet er bestått når du klarer dem da.',
  summaryPassed: (step: StepNo) => `Trinn ${step} er bestått.`,
  summaryFullNames: (count: number, names: readonly string[] = []) =>
    (count === 1
      ? 'Ett kjerneenzym mangler fortsatt hele navnet. Skriv det helt ut én gang'
      : `${count} kjerneenzymer mangler fortsatt hele navnet. Skriv dem helt ut én gang`) +
    (names.length > 0 ? `: ${names.join(', ')}.` : '.'),
  summaryChunk: (chunk: number, chunks: number, correct: number, total: number) =>
    `Bolk ${chunk} av ${chunks}: ${correct} av ${total} riktige på første forsøk.`,
  summaryRound: (round: Round, correct: number, total: number) =>
    `Runde ${round} ferdig: ${correct} av ${total}. Runde C er den som teller.`,
  nextChunk: 'Neste bolk',
  nextChunkNames: {
    enzymes: 'Neste bolk: enzymer',
    metabolites: 'Neste bolk: stoffer',
  },
  toRound: (round: Round) => `Runde ${round} →`,
  again: 'En runde til',
  done: 'Ferdig',
  empty: 'Det er ingenting å spørre om i denne runden i pensum hittil.',

  /* ----- trinn 1 «Kjenn igjen» (SPEC 2.2) ----- */
  selfRated: 'egenvurdert',
  selfRatedTitle:
    'Trinn 1 er egenvurdert: du sier selv om du husket. Den automatiske kontrollen av de samme navnene kommer i trinn 2.',
  showAnswer: 'Vis svar',
  thinkFirst: 'Tenk svaret først.',
  notOnMap: 'ikke tegnet på kartet',
  notOnMapLine: 'Ikke tegnet på kartet: svar uten kartet. Kartet viser temaets veier.',
  themeNotDrawn: 'Ikke tegnet på kartet: svar uten kartet. Temaet er ikke tegnet ennå.',
  markedOnMap: {
    'enzyme-of': 'Pilen er markert på kartet.',
    'reaction-of': 'Enzymet er markert på kartet.',
    'compartment-enzyme': 'Enzymet er markert. Svar før kartet zoomer ut.',
    'compartment-pathway': 'Veien er markert. Svar før kartet zoomer ut.',
    regulators: 'Enzymet er markert. Reguleringen ved det er skjult til du viser svaret.',
    'rate-limiting': 'Veien er markert. Merkene for trinnene er skjult til du viser svaret.',
    irreversible: 'Veien er markert. Fargen for trinnene er skjult til du viser svaret.',
    phosphorylation: 'Veien er markert.',
    cofactors: 'Trinnet er markert. Kofaktorbuen er skjult til du viser svaret.',
    vitamin: 'Trinnet er markert. Kofaktorbuen er skjult til du viser svaret.',
  } as Record<string, string>,
  grades: 'Hvor godt husket du det?',
  gradeLabels: { again: 'Husket ikke', hard: 'Usikker', good: 'Husket' },
  gradeTitles: {
    again: 'Husket ikke (1). Kortet kommer igjen sist i økten.',
    hard: 'Usikker (2): husket med strev.',
    good: 'Husket (3).',
  },
  cardSummary: (good: number, total: number, before: number, after: number, step: StepNo = 1) =>
    `${good} av ${total} husket. Trinn ${step}: ${percentText(before)} → ${percentText(after)}.`,
  cardSummaryMissing:
    'Kortene kommer igjen når de forfaller. Trinnet er bestått når kjernekortene sitter, også dagen etter.',
  cardSummaryMissing3:
    'Kortene kommer igjen når de forfaller. Trinnet er bestått når oppgavene sitter, også dagen etter.',
  nothingDue: 'Ingen kort i trinn 1 har forfalt.',
  nothingDue3: 'Ingen kort i trinn 3 har forfalt.',
  newWaiting: (count: number) =>
    count === 1 ? 'Ett nytt kort venter.' : `${count} nye kort venter.`,
  newLimitReached: (perDay: number) =>
    `Dagens grense på ${perDay} nye kort, for alle temaene til sammen, er nådd. Du kan ta flere selv.`,
  allSeen: 'Alle kortene i trinnet er sett. De kommer tilbake når de forfaller.',
  moreNew: (count: number) => `Ta ${count} nye kort til`,
  toStep: (step: StepNo) => `Trinn ${step} →`,

  /* ----- trinn 3 «Forstå» (SPEC 2.4) ----- */
  /** Betingelsen for et signal uten egen ordlyd i områdefilen: «Signal: glukagon». */
  signalCondition: (name: string) => `Signal: ${name}`,
  promptA: (condition: string) => `${condition}. Hva skjer med enzymene?`,
  promptB: (condition: string) =>
    `${condition}. Klikk på enzymene i temaet som påvirkes, og sett tegn.`,
  ringHint: 'Ringene på kartet viser enzymene oppgaven gjelder. Velg for hvert.',
  clickHint: 'Klikk på en pil eller et enzymnavn i temaet. Kartet viser ingen ringer.',
  noRings: 'Ingen av enzymene er tegnet på kartet ennå, så radene står uten ring. Velg for hvert.',
  themeNotOnMap: 'Temaet er ikke tegnet på kartet ennå. Velg enzymene som påvirkes, i listen.',
  signLabels: { activates: 'aktiveres', inhibits: 'hemmes', none: 'påvirkes ikke' },
  signTitles: {
    activates: '+ aktiveres',
    inhibits: '⊣ hemmes',
    none: '– påvirkes ikke',
  },
  rowNotDrawn: 'ikke tegnet på kartet',
  rowOf: (at: number, of: number) => `Rad ${at} av ${of}`,
  prevRow: 'Forrige rad',
  nextRow: 'Neste rad',
  chooseAll: 'Velg for alle radene først.',
  picked: 'Du har valgt',
  nonePicked: 'Ingen enzymer valgt ennå.',
  remove: 'Ta bort',
  removeTitle: (name: string) => `Ta bort ${name}`,
  listShow: 'Velg fra liste',
  listHide: 'Skjul listen',
  listLabel: 'Enzymene i temaet',
  clickMiss: 'Klikk på et enzym: en pil eller et enzymnavn.',
  outsideTheme: 'Det enzymet er ikke i temaet.',
  needSign: 'Sett + eller ⊣ på alle du har valgt.',
  check: 'Svar',
  givenSign: (word: string) => `du valgte «${word}»`,
  notFound: 'ikke funnet',
  acceptedContested: 'Godtatt: kildene er uenige.',
  acceptedNotLectured: 'Godtatt: fasiten står ikke i forelesningen.',
  contestedLead: 'Kildene er uenige.',
  /** Hvilken regulator et notat fra `contested` gjelder (reguleringskortene i runde C). */
  contestedAbout: (regulators: readonly string[]) => `Om ${regulators.join(', ')}:`,
  reservationMore: 'Les mer: hele notatet om trinnet',
  reservationTitle:
    'Innholdet sier selv at dette ikke er fra forelesningen (notatet på trinnet). Det kan gjelde mekanismen eller vevet i fasiten.',
  /** Merket på kartet etter retting når raden er feil (skjermleseren). */
  pinWrong: (expected: string, given: string | null) =>
    given
      ? `riktig er «${expected}», du valgte «${given}»`
      : `riktig er «${expected}», ikke funnet`,
  /** Et klikk i runde B på et trinn som hører til et annet område, der innholdet har en innføring. */
  extraElsewhere: (area: string | null, effect: string | null) =>
    `Ikke en del av denne oppgaven${area ? `: innholdet fører trinnet under «${area}»` : ''}${
      effect ? `, der det ${effect}` : ''
    }. Teller verken for eller mot.`,
  confirmEmpty: 'Du har ikke valgt noen enzymer. Trykk Svar igjen for å rette likevel.',
  noSourceNone: 'Innholdet fører ingen regulering her, så det er ingen kilde å vise.',
  addition: 'tillegg',
  additionTitle:
    'Står i content/questions/areas.yaml som omstridt: kildene er uenige, eller forelesningen sier det ikke.',
  extraRow: 'Ingen innføring for denne i innholdet. Teller verken for eller mot.',
  explain: 'Forklaring',
  explainNarrow: 'Hvorfor?',
  noNote: 'Innholdet har ingen forklaring ført for denne raden.',
  noRegulation: (condition: string) =>
    `Innholdet har ingen regulering av dette enzymet med ${condition}.`,
  whyPrompt: (regulator: string, enzyme: string) =>
    `Hvorfor virker ${regulator} slik på ${enzyme}?`,
  whyThink: 'Tenk, så trykk Vis.',
  whyShow: 'Vis',
  whyGradesLabel: 'Hadde du begrunnelsen?',
  whyGrades: { missed: 'Hadde den ikke', partly: 'Delvis', had: 'Hadde den' },
  whyGradeTitles: {
    missed: 'Hadde den ikke (1).',
    partly: 'Delvis (2).',
    had: 'Hadde den (3).',
  },
  whyNeeded: 'Svaret er lagret. Tenk gjennom begrunnelsen.',
  /** Runde A teller ikke: ingenting lagres. */
  whyNeededFree: 'Tenk gjennom begrunnelsen.',
  whySkip: 'Hopp over',
  whySkipTitle: 'Gå videre uten å vurdere begrunnelsen. Svaret står lagret uten den.',
  whySkipped: 'Hoppet over: teller som uten begrunnelsen.',
  /** Runde A teller ikke: ingenting står lagret, og ingenting teller. */
  whySkippedFree: 'Hoppet over.',
  whySkipTitleFree:
    'Gå videre uten å vurdere begrunnelsen. Runde A teller ikke, så ingenting lagres.',
  /** Runde B: de rettede radene får ikke alle plass i bildet. */
  offscreen: 'Ikke alle radene får plass i bildet. Dra i kartet eller zoom ut for å se resten.',
  whyRated: (grade: string) => `Din vurdering: ${grade}.`,
  footRegCounts: 'Teller · alt riktig med begrunnelse',
  footRegHard: 'Teller · alt riktig, men begrunnelsen manglet · usikker',
  footRegWrong: 'Feil · kommer igjen sist i økten',
  pulledReg: (names: string) => `Lagt til i dagens repetisjon: reguleringen av ${names}.`,
  recommendedReg: (names: string) => `Anbefalt neste: reguleringskortet for ${names} i runde C.`,
  exampleWhere: 'løst eksempel',
  exampleLead: 'Løst eksempel: slik ser et svar ut. Det vurderes ikke.',
  exampleWhyLead: 'Etter retting spør linjen alltid «Hvorfor?» om én rad, for eksempel:',
  exampleWhyAnswer:
    'Svaret er forklaringen under raden over. Du tenker først, trykker Vis og sier selv om du hadde den.',
  exampleStart: (round: Round) => `Start runde ${round} →`,
  exampleEmpty: 'Det var den eneste oppgaven i runden. Den stilles neste gang.',
  summaryRoundA: (correct: number, total: number) =>
    `Runde A ferdig: ${correct} av ${total} helt riktige. Runde B og C er de som teller.`,
  summaryMissing3:
    'Oppgavene kommer igjen når de forfaller. Trinnet er bestått når du klarer dem en annen dag.',
  toStep4: 'Trinn 4 →',
  toStep4Title: 'Trinn 4 er ikke flyttet inn i kartet ennå. Lenken går til Fremgang.',

  /* ----- første gang i et tema (SPEC 2.1) ----- */
  introLead: (area: string) => `Første gang i ${area}:`,
  introSeeFirst: 'Se veien først',
  introPretest: 'Prøv et eksamensspørsmål først',
  introPretestTitle:
    'Ett eksamensspørsmål fra temaet, med lukket bok. Ingen poeng og ingen forfallsdato. Det kommer tidligst i trinn 4 tre dager senere.',
  introSeeJourneyTitle: (journey: string) =>
    `Åpner reisen «${journey}» der veien begynner. Det vurderes ikke.`,
  introSeeWalkTitle:
    'Kartet går langs veien trinn for trinn med alle navn synlige. Det vurderes ikke.',
  introStart: 'Start trinn 1',
  introNote: 'Første gang er det lurt å se veien før du øver på den.',
  walkWhere: (area: string) => `${area} · Se veien først`,
  /** Veiens steg, ikke trappens trinn: «steg 3 av 14». */
  walkPosition: (at: number, of: number) => `steg ${at} av ${of}`,
  walkNote: 'Bare å se på. Det vurderes ikke.',
  walkNoLine: 'Ingen kort oppsummering er ført for dette trinnet ennå.',
  walkNoLineReverse:
    'Trinnet går baklengs her. Innholdet har ingen kort oppsummering for denne retningen ennå.',
  /** Trinnummeret på pilen er et annet når veien låner trinnet fra en annen vei. */
  walkMapNumber: (number: number) => `Pilen har nummer ${number} på kartet.`,
  walkPrev: 'Forrige',
  walkNext: 'Neste',

  /* ----- Øv-panelet i skinnen ----- */
  toLight: 'Planen din ligger i Lyset',
  todayLabel: 'I dag:',
  todayDue: (count: number) =>
    count === 0
      ? 'Ingen oppgaver har forfalt.'
      : count === 1
        ? '1 oppgave har forfalt.'
        : `${count} oppgaver har forfalt.`,
  todayNote: 'Bare oppgaver du har møtt før, i småblokker per tema.',
  /** «14 oppgaver · ca. 15 min» (SPEC 3.1). */
  todaySummary: (count: number, minutes: number) =>
    `${count === 1 ? '1 oppgave' : `${count} oppgaver`} · ca. ${minutes} min`,
  todayWaiting: (count: number) => `${count} venter til senere`,
  todayStart: 'Start',
  todayStartTitle: 'Start dagens repetisjon i kartet',
  /** Rammen for i dag er brukt opp (SPEC 5.3: rammen gjelder per dag). */
  todayFrameUsed: (waiting: number) =>
    waiting === 1
      ? 'dagens ramme er brukt. 1 oppgave venter til i morgen.'
      : `dagens ramme er brukt. ${waiting} oppgaver venter til i morgen.`,
  /** «Gjort i dag: ca. 14 min» (anslått, `days[dag].min`). */
  todaySpent: (minutes: number) => `Gjort i dag: ca. ${minutes} min.`,
  todayExtra: 'Ta en runde til',
  todayExtraTitle: 'En ekstra runde med dagens tidsramme. Det som venter, tas da i dag.',
  acrossLabel: 'På tvers:',
  acrossHubs: 'knutepunktene, i hele cellen',
  acrossStart: 'Start',
  themeWeek: (week: number) => `moduluke ${week}`,
  stairLabel: (area: string) => `Trappen for ${area}`,
  here: 'du er her',
  stepState: {
    none: 'ikke begynt',
    ongoing: 'i gang',
    ready: 'klar for neste',
    passed: 'bestått',
    rep: 'trenger repetisjon',
    na: 'strek',
  },
  notDrawn: 'ikke tegnet ennå',
  tooFew: 'for få oppgaver',
  roundReached: (round: Round) => `runde ${round}`,
  keyQuestions: (proven: number, total: number) => `${proven} av ${total} nøkkelspørsmål`,
  stepStartPanel: 'Start i høyre panel →',
  notInMap: 'Øves foreløpig under Fremgang',
  notInMapTitle: 'Dette trinnet er ikke flyttet inn i kartet ennå. Lenken går til Fremgang.',
  /** SPEC 2.7: linjen som peker oppover i trappen, under trinnet du er på. */
  stepLinks: {
    1: 'Navnene trenger du for å fylle inn kartet i trinn 2.',
    2: 'Kan du navnene, kan du svare på hva som styrer dem i trinn 3.',
    3: 'Regulering med begrunnelse er det eksamen gir flest vekttall for.',
    4: 'Slik spør eksamen.',
  } satisfies Record<StepNo, string>,
  continueStep: (step: StepNo, name: string) => `Fortsett trinn ${step}: ${name}`,
  /** Hovedknappen før noe er gjort i trinnet. */
  startStep: (step: StepNo, name: string) => `Start trinn ${step}: ${name}`,
  continueElsewhere: (step: StepNo, name: string) =>
    `Fortsett trinn ${step}: ${name} under Fremgang →`,
  allPassed: 'Alle trinnene i temaet er bestått.',
  startRound: 'Start runde',
  roundsHeading: 'Trinn 2: velg runde',
  roundsHeading3: 'Trinn 3: velg runde',
  roundHelp:
    'Rundene tilbys i rekkefølge, men du kan hoppe til neste selv. Bare runde C teller og kommer igjen senere.',
  roundHelp3: 'I trinn 3 teller runde B og C. Runde A har ringer ved enzymene og er bare øving.',
  switchTheme: 'Bytt tema',
  overview: 'Oversikt og innstillinger →',
  noThemes: 'Ingen temaer i pensum hittil.',
  pausedNote: 'En økt står på pause.',
  resume: 'Fortsett øvingen',

  /* ----- statuslinjen ----- */
  chip: (area: string, step: StepNo) => `Øv: ${area} · trinn ${step}`,
  chipTitle: 'Avslutt økten. Kartet og «Skjul navn» blir som før.',
  chipEnd: (area: string, step: StepNo) => `Avslutt økten: ${area} · trinn ${step}`,
  chipEndPrefix: 'Avslutt økten:',
  hubChip: 'Øv: knutepunkter',
  resumeChip: 'Fortsett øvingen →',
  resumeChipTitle: 'Fortsett økten der du gikk ut',
  pausedMaskChip: 'Avslutt økten',
  pausedMaskChipTitle: 'Avslutt økten og vis navnene på kartet igjen',
  draftChip: 'utkast',
  draftChipTitle: 'Alt innhold er utkast til du har kontrollert det mot kilden.',

  /* ----- adressene ----- */
  notBuilt: {
    set: 'Fant ikke eksamenssettet i adressen. Fremgang viser settene.',
    step: 'Det trinnet er ikke flyttet inn i kartet ennå. Øv-panelet viser trappen.',
    badStep: 'Trinnet i adressen finnes ikke (trinn 1–4). Øv-panelet viser trappen.',
    area: 'Fant ikke temaet i adressen. Øv-panelet viser temaene.',
    /** Trinn 2 i et tema uten tegnet vei (SPEC 4.2: strek, «ikke tegnet ennå»). */
    notDrawn:
      'Temaet er ikke tegnet på kartet ennå, så trinn 2 kan ikke øves. Trinn 1 og 3 kan øves uten kartmål.',
  },
  /** Beskjeden når en adresse ber om noe som ikke har noe å gjøre nå. */
  todayEmpty: 'Ingenting har forfalt i dag. Nye oppgaver tas i temaene (Øv-panelet).',
  hubsEmpty: 'Ingen knutepunkter i pensum hittil.',
  /** Etter omlasting med en økt på pause (SPEC: økten lagres ikke). */
  /**
   * Reisen kan ikke startes under et eksamenssett eller dagens repetisjon (SPEC 3.3): den
   * viser navnene, og oppgavene som venter, kan ikke flyttes bakerst.
   */
  /** Øv-panelet mens en reise går (reisen og økten går aldri samtidig, SPEC 2.0). */
  tripPausesOnStart:
    'Reisen settes på pause når du starter. Du fortsetter den med «Fortsett reisen»; under dagens repetisjon og eksamenssett venter den til økten er ferdig.',
  journeyLocked: {
    set: 'Reisen venter til eksamenssettet er levert. Den ville vist navnene settet spør om.',
    review:
      'Reisen venter til dagens repetisjon er ferdig eller avsluttet. Den ville vist navnene oppgavene spør om.',
  },
  lostAfterReload: 'Økten ble avsluttet da siden ble lastet på nytt. Det du svarte på, er lagret.',
  /** Som over, når en reise er husket: den står under «Følg» (kontrollen av Ø10). */
  lostAfterReloadJourney: (step: number) =>
    `Økten ble avsluttet da siden ble lastet på nytt. Det du svarte på, er lagret. Reisen står under «Følg»: «Fortsett fra steg ${step}».`,

  /* ----- dagens repetisjon (SPEC 5.3) ----- */
  reviewWhere: (area: string) => `I dag · ${area}`,
  reviewWhereShort: 'I dag',
  reviewChip: 'Øv: dagens repetisjon',
  acrossName: 'Knutepunkter',
  reviewDone: (count: number) =>
    count === 1
      ? 'Dagens repetisjon er ferdig: 1 oppgave.'
      : `Dagens repetisjon er ferdig: ${count} oppgaver.`,
  reviewDoneCorrect: (correct: number, total: number) =>
    `${correct} av ${total} riktige på første forsøk. Det du bommet på, kommer igjen snart.`,
  reviewWaiting: (count: number) =>
    count === 1
      ? 'Dagens ramme er brukt. 1 oppgave venter til i morgen.'
      : `Dagens ramme er brukt. ${count} oppgaver venter til i morgen.`,
  /** Noe får fortsatt plass i dagens ramme (bommede oppgaver kommer igjen samme dag). */
  reviewLeft: (count: number) =>
    count === 1
      ? '1 oppgave til får plass i dagens ramme.'
      : `${count} oppgaver til får plass i dagens ramme.`,
  reviewContinue: 'Ta dem nå',
  reviewMore: 'Ta en runde til nå',
  reviewBack: (area: string) => `Tilbake til eksamensspørsmålene i ${area} →`,
  reviewDoneButton: 'Ferdig',
  /** Koblingen nedover fra trinn 4 (SPEC 2.7). */
  downwardNow: 'Ta dem nå',
  downwardNowTitle:
    'Start dagens repetisjon med det som ble hentet frem. Etterpå kan du gå tilbake til eksamensspørsmålene.',

  /* ----- knutepunktene (SPEC 2.8) ----- */
  hubBar: 'Knutepunkter',
  hubWhere: 'På tvers · Knutepunkter',
  hubAsk: (name: string) =>
    `Hvilke veier fører inn til ${name}, og hvilke går ut? Tenk gjennom dem, så trykk «Vis fasit».`,
  hubMapNote: 'Kartet viser hele cellen. Navnene på veiene er blanke til fasiten.',
  hubReveal: 'Vis fasit',
  hubSkip: 'Hopp over',
  hubIn: (name: string) => `Inn til ${name}`,
  hubOut: (name: string) => `Ut fra ${name}`,
  hubBranch: 'Forgreninger til andre veier',
  hubTick: 'Kryss av veiene du kom på. Pek eller trykk på en linje for å se veien på kartet.',
  hubScore: (ticked: number, total: number) => `${ticked} av ${total} husket`,
  hubSave: 'Lagre og neste',
  hubExtras: 'Videre til veier som ikke er lagt inn ennå (til orientering, teller ikke)',
  hubKeys: (count: number) =>
    `Taster: ${count > 1 ? `1–${Math.min(9, count)}` : '1'} krysser av · A alle · N ingen · Enter lagrer`,
  hubDone: (count: number) =>
    count === 0
      ? 'Ingen knutepunkter å ta nå.'
      : `${count === 1 ? '1 knutepunkt' : `${count} knutepunkter`} gjennomgått. De kommer igjen med økende mellomrom.`,
  hubAgain: 'Flere knutepunkter',
  /** «3 av 5 med alle veiene» (andel 1 på første forsøk). */
  hubDoneAll: (all: number, total: number) => `${all} av ${total} med alle veiene.`,
} as const

/** Tekstene i trinn 4 «Eksamen» i høyre panel (SPEC.md §2.5, §2.1, §2.7). */
export const EXAM_UI = {
  panel: 'Eksamen',
  /** Hodet: «Glykolysen · 4 Eksamen · 1 av 3». */
  kicker: (area: string, at: number | null, of: number | null) =>
    `${area} · 4 Eksamen${at !== null && of !== null ? ` · ${at} av ${of}` : ''}`,
  title: (at: number, of: number) => `Spørsmål ${at} av ${of}`,
  /** I dagens repetisjon teller økten alle oppgavene, ikke bare spørsmålene. */
  reviewTitle: (at: number, of: number) => `Oppgave ${at} av ${of} i dagens repetisjon`,
  titleChosen: 'Spørsmål',
  exampleTitle: 'Løst eksempel',
  pretestKicker: 'Dette spør eksamen om',
  pretestTitle: 'Spørsmål',
  points: (points: string) => `${points} vekttall`,
  repeated: 'gjenganger',
  neverAsked: 'ikke spurt om 2022–2026',
  neverAskedTitle: 'Temaet er ikke med i noen av de offisielle settene. Kan tas til slutt.',
  repeatedTitle: 'Stilt flere ganger på eksamen (omskrevet her).',
  fromExam: 'bygger på eksamen',
  fromExamTitle: 'Bygger på en tidligere eksamensoppgave, omskrevet med egne ord.',
  lookedFor: (count: number) =>
    count === 1 ? 'Sensor ser etter 1 stikkord.' : `Sensor ser etter ${count} stikkord.`,
  noTime: 'Veiledende tid vises når eksamensformatet er ført i innholdet.',
  noTimeTag: 'tid ikke oppgitt',
  /** Veiledende tid: vekttall × minutter per vekttall fra eksamensformatet (SPEC 2.5). */
  timeTag: (minutes: number) => `ca. ${minutes} min`,
  timeTitle: (perPoint: string) =>
    `Veiledende tid: vekttallene × ${perPoint} min per vekttall, regnet av eksamensformatet i innholdet.`,
  answerLabel: 'Svaret ditt',
  answerPlaceholder: 'Skriv svaret med egne ord, som på eksamen.',
  pretestPlaceholder: 'Skriv gjerne et svar, eller bare les spørsmålet.',
  paper: 'Jeg skriver på papir',
  paperNote: 'Du skrev på papir. Legg det ved siden av listen.',
  closedBook: 'Kartet viser veien uten navn: lukket bok. Teksten lagres ikke i fremdriften.',
  noText: 'Du skrev ikke noe her.',
  skip: 'Hopp over',
  skipTitle: 'Gå videre uten vurdering. Spørsmålet teller ikke.',
  reveal: 'Vis sensorstikkord',
  revealKeys: 'Ctrl+Enter',
  honest: 'Kryss bare av det du faktisk skrev, ikke det du mente.',
  counting: 'Sensorstikkord · teller',
  bonus: 'Gir ekstra',
  bonusNote: '(gir ikke trekk om det mangler)',
  notExpected: 'Sensor krever ikke',
  notExpectedNone: 'Ingenting er oppført for dette spørsmålet.',
  need: (need: number, valid: number) =>
    `Oppgaven ber om ${need}. Listen har ${valid} gyldige svar.`,
  addition: 'tillegg',
  additionTitle: 'Står ikke i forelesningene (`lecture: false` i innholdet).',
  showOnMap: 'vis på kartet',
  marks: { yes: 'skrev det', partly: 'delvis', no: 'ikke' },
  markGroup: (n: number) => `Stikkord ${n}`,
  /** Linjen over stikkordene: hva stillingene teller (SPEC 2.5 punkt 6). */
  markLegend:
    '«Skrev det» teller 1, «delvis» ½ og «ikke» 0. Alle står på «ikke» til du endrer dem.',
  zeroConfirm:
    'Alle stikkordene står på «ikke», og det gir 0 vekttall. Trykk «Ferdig vurdert» igjen for å lagre det.',
  seeMap: 'Se navnene på kartet',
  seeMapTitle: 'Senk arket, så kartet med navnene synes',
  markKeys: (count: number) =>
    `${count > 1 ? `1–${Math.min(9, count)}` : '1'} skifter · A alle · N ingen`,
  score: (points: string, max: string) => `${points} av ${max}`,
  scoreDetail: (hits: string, needed: number, over: boolean) =>
    over
      ? `vekttall · oppgaven ber om ${needed}: ${hits} skrevet, ${needed} teller`
      : `vekttall · ${hits} av ${needed} stikkord`,
  rate: 'Ferdig vurdert',
  /** Tilbakemeldingen: poengene, det som mangler, uten ros (SPEC 2.5 punkt 7). */
  feedbackPoints: (points: string, max: string) => `${points} av ${max} vekttall.`,
  feedbackMissing: (items: readonly string[]) =>
    `Mangler: ${items.map((t) => `«${t}»`).join(', ')}.`,
  feedbackPartly: (items: readonly string[]) => `Delvis: ${items.map((t) => `«${t}»`).join(', ')}.`,
  feedbackBack: (days: number) => `Kommer tilbake om tidligst ${days} dager.`,
  feedbackGrade: (percent: string, grade: string) => `${percent} av det oppgaven krever · ${grade}`,
  grades: {
    good: 'alt med',
    hard: 'usikker (80–99 %)',
    again: 'under 80 %',
    easy: 'alt med',
  },
  pulled: (names: string) => `Lagt til i dagens repetisjon: ${names}.`,
  recommended: (names: string) => `Anbefalt neste: ${names}.`,
  noLinks:
    'Ingenting lavere i trappen hentes frem: stikkordene er ikke koblet til kartet i innholdet ennå.',
  pullCard: (enzyme: string) => `reguleringskortet for ${enzyme} (trinn 3)`,
  pullItem: (condition: string, area: string) => `«Hva skjer når»: ${condition} (${area}, trinn 3)`,
  next: 'Neste spørsmål →',
  done: 'Ferdig',
  /* løst eksempel */
  exampleLead:
    'Slik ser sensors stikkord ut. Det vurderes ikke, og spørsmålet kommer tidligst om tre dager.',
  exampleLinked: 'Hvert stikkord vises på kartet.',
  exampleUnlinked: 'Stikkordene er ikke koblet til kartet i innholdet ennå.',
  exampleKeys: 'Sensorstikkord',
  exampleNext: 'Neste stikkord',
  exampleCount: (at: number, of: number) => `Stikkord ${at} av ${of}.`,
  exampleSkip: 'Hopp til spørsmål 1',
  exampleStart: 'Start spørsmål 1 →',
  exampleNone: 'Ingen spørsmål er klare i dag. Se listen under.',
  notRated: 'Vurderes ikke.',
  /* forhåndstest */
  pretestNote: (days: number) => `Vurderes ikke. Kommer i trinn 4 om tidligst ${days} dager.`,
  pretestBack: 'Tilbake til valgene',
  /* oppsummeringen */
  summary: (rated: number, mean: string, before: string, after: string) =>
    `${rated === 1 ? '1 spørsmål vurdert' : `${rated} spørsmål vurdert`}, i snitt ${mean} av det oppgavene krever. Trinn 4: ${before} → ${after}.`,
  summaryNone: 'Ingen spørsmål ble vurdert i denne økten.',
  /** Trinnverdien forklart (SPEC 2.6): snittet over alle spørsmålene, usette teller 0. */
  summaryValue: (total: number) =>
    `Trinnverdien er snittet over alle ${total} spørsmål i temaet. Spørsmål du ikke har prøvd, teller 0.`,
  summaryRest: (asked: number, total: number) =>
    `Økten hadde ${asked} av temaets ${total} spørsmål. «En runde til» tar de neste som er klare.`,
  downward: (names: string) => `Hentet frem eller anbefalt i økten: ${names}.`,
  downwardGo: (area: string, round: string) => `Øv dem nå: ${area}, trinn 3 runde ${round} →`,
  summaryMissing:
    'Spørsmålene kommer tidligst tilbake om tre dager. Trinnet er bestått når nøkkelspørsmålene sitter på et senere forsøk.',
  summaryPassed: 'Trinn 4 er bestått.',
  emptyAll: (count: number, day: string | null) =>
    `Alle ${count} spørsmål i temaet hviler: stikkordene er vist for under tre dager siden.${day ? ` Neste er klart ${day}.` : ''}`,
  again: 'En runde til',
  /* listen */
  list: (count: number) => `Alle spørsmål i temaet (${count})`,
  listNote: 'Emnene står ikke her: de ville røpet svaret.',
  listNumber: (n: number) => `Spørsmål ${n}`,
  listNow: 'nå',
  listNever: 'ikke prøvd',
  listLast: (percent: string) => `sist ${percent}`,
  listResting: (day: string) => `hviler til ${day}`,
  /* telefon */
  handleLower: 'Senk arket, så kartet synes',
  handleRaise: 'Hev arket',
  close: 'Lukk økten',
  closeTitle: 'Lukk økten (Esc). Den står igjen som «Fortsett øvingen» i statuslinjen.',
} as const

/** «3,6» for minutter per vekttall. */
export function perPointText(perPoint: number): string {
  return formatPoints(perPoint)
}

/** «11,5 av 15 vekttall, 19.11.» (SPEC 4.3). */
export function setResultText(result: { d: string; points: number; max: number }): string {
  return `${formatPoints(result.points)} av ${formatPoints(result.max)} vekttall, ${shortDay(result.d)}`
}

/** «12:05» for en tid i millisekunder (tidtakeren). */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
}

/** Tekstene til eksamenssettene (SPEC.md §4.3): panelet i kartet og delen på Øv-siden. */
export const SET_UI = {
  panel: 'Eksamenssett',
  kicker: (name: string) => `Eksamenssett · ${name}`,
  chip: (name: string) => `Øv: eksamenssett ${name}`,
  titleAnswer: (at: number, of: number) => `Spørsmål ${at} av ${of}`,
  titleReview: (at: number, of: number) => `Gjennomgang · spørsmål ${at} av ${of}`,
  titleDone: 'Resultat',
  nav: 'Spørsmålene i settet',
  navItem: (n: number, state: string) => `Spørsmål ${n}${state ? `, ${state}` : ''}`,
  navAnswered: 'besvart',
  navRated: 'vurdert',
  answerNote:
    'Svar på alle spørsmålene først. Fasiten kommer når du leverer. Svarene ligger bare i denne fanen til settet er vurdert, og tåler at siden lastes på nytt.',
  /** Linjen ved tidtakeren på alle spørsmålene mens du svarer: prikken og at fasiten er utsatt. */
  answerLegend: '• = besvart · fasit etter levering',
  /** Kortere enn «← Forrige» på smal skjerm; navnet står i aria-label. */
  prevLabel: 'Forrige spørsmål',
  prevWord: 'Forrige',
  prev: '← Forrige',
  next: 'Neste →',
  submit: 'Lever og gå gjennom',
  submitConfirm: (count: number) =>
    `${count === 1 ? '1 spørsmål er' : `${count} spørsmål er`} ubesvart. Trykk «Lever og gå gjennom» igjen for å levere likevel.`,
  /** Gjennomgangen: et spørsmål du ikke har vurdert ennå, er ikke åpnet (stikkordene er skjult). */
  navLocked: 'vurder de foran først',
  /** «Skrev det» eller «delvis» på et spørsmål uten svar (ingen tekst, ikke papir). */
  blankConfirm:
    'Du leverte ikke noe svar på dette spørsmålet. Trykk «Ferdig vurdert» igjen bare hvis du skrev det et annet sted.',
  reviewNote:
    'Gå gjennom stikkordene for hvert spørsmål. «Ferdig vurdert» lagrer spørsmålet som et forsøk i temaet sitt.',
  area: (area: string) => `Tema: ${area}`,
  yourAnswer: 'Svaret ditt',
  rated: (points: string, max: string) => `Vurdert: ${points} av ${max} vekttall.`,
  ratedNote: 'Stillingene står fast når spørsmålet er vurdert.',
  toNext: 'Til neste som ikke er vurdert →',
  /* tidtakeren */
  timer: 'Tidtaker',
  timerTitle: 'Valgfri. Teller bare mens du svarer, og står mens settet er lukket.',
  timerUsed: (clock: string) => `${clock} brukt`,
  guide: (minutes: string, perPoint: string) =>
    `veiledende ${minutes} min (${perPoint} min per vekttall)`,
  /** Veiledende tid per spørsmål med én desimal, så tallene summerer til settets tid. */
  timeTag: (minutes: string) => `ca. ${minutes} min`,
  /* lukk */
  close: 'Lukk settet',
  closeTitle: 'Lukk settet (Esc legger det bort uten å spørre)',
  quitAsk: 'Settet er ikke vurdert ferdig. Hva vil du gjøre?',
  quitLater: 'Legg bort, fortsett senere',
  quitDiscard: 'Forkast settet',
  quitCancel: 'Avbryt',
  quitDiscardNote:
    'Forkast sletter svarene. Spørsmål du alt har vurdert, er lagret som forsøk; resultatet for settet lagres ikke.',
  /* ferdig */
  result: (points: string, max: string, day: string) => `${points} av ${max} vekttall, ${day}`,
  resultSaved:
    'Resultatet er lagret. Hvert spørsmål er også lagret som et forsøk i temaet sitt, og kommer tidligst tilbake om tre dager.',
  resultMinutes: (clock: string) => `Tid brukt på svarene: ${clock}.`,
  perQuestion: 'Per spørsmål',
  questionLine: (n: number, topic: string, area: string) => `${n}. ${topic} (${area})`,
  questionPoints: (points: string, max: string) => `${points} av ${max}`,
  lookAt: 'Dette bør du se på',
  lookAtNote: 'Fra stikkordene du manglet. Ingenting er lagt i køen: velg selv hva du tar.',
  lookAtNone: 'Ingen tellende stikkord manglet.',
  missing: (items: readonly string[]) => `Mangler: ${items.map((t) => `«${t}»`).join(', ')}.`,
  practise: (names: string) => `Kan øves: ${names}.`,
  practiseGo: (area: string, round: string) => `Øv videre i ${area} (trinn 3, runde ${round}) →`,
  toOverview: 'Til Fremgang',
  done: 'Ferdig',
  /* adressen */
  started: 'Eksamenssettet er i gang: svar på alle spørsmålene, så kommer fasiten.',
  restored: 'Eksamenssettet ble hentet frem igjen etter omlastingen. Svarene dine er med.',
  other: (name: string) =>
    `Du har et annet eksamenssett i gang (${name}). Det er hentet frem: lever eller forkast det før du starter et nytt.`,
  empty: (resting: number) =>
    resting > 0
      ? `Ingen spørsmål i settet er klare nå: ${resting} hviler fordi stikkordene ble vist for under tre dager siden.`
      : 'Settet har ingen spørsmål i pensum hittil.',
  /* Øv-siden */
  pageNote:
    'Blandede eksamensspørsmål, løst i kartet med lukket bok. Du svarer på alle først, og går gjennom stikkordene til slutt. Spørsmål som hviler (stikkordene vist for under tre dager siden), er ikke med.',
  /** Settet trekkes på nytt ved hvert forsøk: tallene gjelder det neste. */
  nextTry: 'Neste forsøk:',
  count: (count: number) => (count === 1 ? '1 spørsmål' : `${count} spørsmål`),
  points: (points: string) => `${points} vekttall`,
  /** Hardt mellomrom, så «ca.» og tallet ikke brytes fra hverandre. */
  metaTime: (minutes: number) => `ca.\u00a0${minutes}\u00a0min`,
  target: (points: string) => `mål ${points}`,
  resting: (count: number) => `${count} hviler nå`,
  none: 'ingen spørsmål klare',
  outside: 'ikke i pensum hittil',
  last: 'Siste',
  earlier: 'Før',
  never: 'ikke tatt ennå',
  start: 'Start i kartet →',
  resume: 'Fortsett settet →',
  weighted: 'Vektet etter vekttall per tema (utkast, kilden står under «Om tallene»).',
  unweighted: (names: string) =>
    `Uten vekt, trekkes bare når de andre ikke fyller målet: ${names}.`,
  about: 'Om tallene',
  perPoint: (perPoint: string) => `Veiledende tid: ${perPoint} min per vekttall.`,
  noFormat: 'Veiledende tid vises når eksamensformatet er ført i innholdet.',
} as const

/** «20.11.» for en dag (ÅÅÅÅ-MM-DD). */
export function shortDay(day: string): string {
  const [, month, date] = day.split('-').map(Number)
  return `${date}.${month}.`
}

/** Tekstene på Øv-siden (SPEC.md §4): ren oversikt, ingen oppgaver. */
export const OV_PAGE = {
  title: 'Fremgang',
  lead: 'Her ser du hvor du står i hvert tema, og her ligger innstillingene og sikkerhetskopien. Selve øvingen starter i Lyset.',
  toLight: 'Øv i Lyset',
  more: 'Andre måter å øve på',
  /** Videresendingen fra de gamle fanene (SPEC 3.5). */
  moved: (tab: string) =>
    `Fanen «${OLD_TAB_NAMES[tab] ?? tab}» finnes ikke lenger. Alle oppgaver løses nå i kartet: velg et tema under, eller start dagens repetisjon.`,

  /* ----- i dag (4.1) ----- */
  todayHeading: 'I dag',
  todayCount: (count: number) => (count === 1 ? '1 oppgave i dag' : `${count} oppgaver i dag`),
  todayMinutes: (minutes: number) => `ca. ${minutes} min`,
  todayWaiting: (count: number) => `${count} venter til senere`,
  todayNone: 'Ingenting har forfalt i dag',
  todayNote:
    'Bare oppgaver du har møtt før, i småblokker på 3–5 per tema. Nye oppgaver tas i temaene under.',
  todayStart: 'Start dagens repetisjon',
  /** Rammen gjelder per dag (SPEC 5.3): det som er gjort i dag, er trukket fra. */
  todaySpent: (spent: number, frame: number) => `Gjort i dag: ca. ${spent} av ${frame} min.`,
  todayFrameUsed: 'Dagens ramme er brukt',
  todayWaitingTomorrow: (count: number) => `${count} venter til i morgen`,
  todayExtra: 'Ta en runde til',
  catchUp: (waiting: number, minutes: number, days: number) =>
    `${waiting === 1 ? '1 oppgave venter' : `${waiting} oppgaver venter`}. Med ${minutes} min om dagen er du à jour om ca. ${days} dager.`,
  frame: 'Tidsramme',
  frameUnit: 'min per dag',
  frameLabel: 'Minutter per dag',
  streak: (days: number) => (days === 1 ? '1 dag på rad' : `${days} dager på rad`),
  streakRules: (goal: number) =>
    goal > 0
      ? `Slik fungerer rekken (minst ${goal} oppgaver per dag)`
      : 'Slik fungerer rekken (slått av)',
  next: 'Neste:',
  nextLink: (area: string, step: number) => `${area}, trinn ${step} →`,
  nextWhy: 'temaet der du har mest å hente: vekttallene på eksamen ganget med det du har igjen',
  allPassed: 'Alle trinn i pensum hittil er bestått.',
  backup: (days: number) =>
    `Du har øvd ${days} dager uten sikkerhetskopi. Fremdriften ligger bare i denne nettleseren.`,
  backupNow: 'Eksporter nå',

  /* ----- fremgang per moduluke (4.2) ----- */
  progressHeading: 'Fremgang per moduluke',
  week: (week: number) => `Moduluke ${week}`,
  weekSummary: (n: number, of: number) => `${n} av ${of} temaer på trinn 3 eller høyere`,
  weekOutside: 'ikke i pensum hittil',
  rowTodayWord: 'i dag',
  rowNone: '–',
  rowGo: (started: boolean, step: number) => `${started ? 'Fortsett' : 'Start'} trinn ${step} →`,
  rowDone: 'Alle trinn bestått',
  rowExam: (points: number) =>
    points === 0
      ? 'ikke spurt om 2022–2026'
      : `eksamen: ca. ${formatPoints(Math.max(0.5, Math.round(points * 2) / 2))} vekttall per sett`,
  rowNotDrawn: 'trinn 2: ikke tegnet ennå · trinn 1 og 3 uten kartmål',
  rowOutside: 'ikke i pensum hittil',
  ringsLabel: (states: string) => `Trinn 1 til 4: ${states}`,
  legend: {
    passed: 'bestått',
    ready: 'klar for neste',
    ongoing: 'i gang',
    none: 'ikke begynt',
    na: 'ikke tegnet / for få oppgaver',
    rep: 'trenger repetisjon',
  },
  acrossHeading: 'På tvers',
  acrossNote: 'sammenhengen mellom veiene, i helcellevisningen',
  hubs: (count: number) => `Knutepunkter (${count})`,
  hubsNote: 'stoffer der flere veier møtes',
  hubsGo: 'Start →',

  /* ----- eksamenssett (4.3) ----- */
  setsHeading: 'Eksamenssett',
  setsNote: 'Settene står ikke i innholdet (content/questions/sets.yaml mangler eller er ugyldig).',

  /* ----- nederst (4.4) ----- */
  settingsHeading: 'Innstillinger og sikkerhetskopi',
  pensum: 'Pensum hittil',
  pensumAll: 'Alt som er lagt inn',
  pensumUpTo: (week: number) => `Til og med moduluke ${week}`,
  frameSetting: 'Tidsramme per dag',
  frameOption: (minutes: number) => `${minutes} min`,
  newCards: 'Nye kort per dag',
  newCardsNone: 'Ingen nye',
  newCardsUpTo: (n: number) => `Høyst ${n}`,
  streakGoal: 'Rekke',
  streakGoalOff: 'Av',
  streakGoalOption: (n: number) => `${n} oppgaver per dag`,
  mapLink: 'Vis på kartet',
  mapDiffers: (mode: 'upto' | 'only', week: number) =>
    `Kartet viser ${mode === 'upto' ? 'til og med' : 'bare'} moduluke ${week}.`,
  takeMap: (week: number) => `Øv til og med moduluke ${week}`,
  storage: 'Fremdriften lagres bare i denne nettleseren (nøkkelen',
  storageEnd: '). Eksporter den for å ta sikkerhetskopi eller flytte den til en annen maskin.',
  /** Datoen slutter alt på punktum («22.11.»), så setningen får ikke ett til. */
  lastBackup: (day: string) => `Sist eksportert ${day}${day.endsWith('.') ? '' : '.'}`,
  neverBackup: 'Aldri eksportert.',
  exportButton: 'Eksporter',
  importButton: 'Importer',
  importLabel: 'Importer fremdrift fra fil',
  resetButton: 'Nullstill',
  resetConfirm: 'Slette all fremdrift?',
  resetYes: 'Ja, slett',
  resetNo: 'Avbryt',
  exported: 'Fremdriften er lagret som en fil. Ta vare på den som sikkerhetskopi.',
  importCancelled: 'Importen er avbrutt. Ingenting er endret.',
  importUnreadable: 'Filen kunne ikke leses.',
  draftNote:
    'Alt i Øv er utkast: spørsmål og stikkordlister er skrevet av en AI-assistent, og oppgavene og kortene lages av innhold som ikke er kontrollert mot kilde ennå.',
  draftNoteSome:
    'Spørsmål og stikkordlister er skrevet av en AI-assistent. Det som ikke er kontrollert mot kilde ennå, er merket «Utkast».',
} as const

/** Synkroniseringen på Øv-siden (src/views/SyncPanel.svelte, docs/synkronisering.md). */
export const SYNC_UI = {
  heading: 'Synkronisering',
  checking: 'Ser etter synkronisering …',
  intro:
    'Hold fremdriften lik på flere enheter: lag en bruker her, og koble de andre enhetene til med koden.',
  createHeading: 'Lag bruker',
  nameLabel: 'Navn',
  namePlaceholder: 'f.eks. Kari',
  createButton: 'Lag bruker',
  connectHeading: 'Koble til en bruker',
  codeLabel: 'Kode',
  codePlaceholder: 'ord-ord-ord-ord-12',
  connectButton: 'Koble til',
  trust: 'Alle som har koden, kan se og endre fremdriften. Ingen passord, ingen e-post.',
  codeHeading: (name: string) => `Koden til «${name}»`,
  codeHelp:
    'Skriv koden inn på en annen enhet under «Koble til en bruker», eller åpne lenken der. Koden står også under «Vis koden» senere.',
  copyCode: 'Kopier kode',
  copyLink: 'Kopier lenke',
  copied: 'Kopiert.',
  copyFailed: 'Fikk ikke kopiert. Merk teksten og kopier den selv.',
  done: 'Ferdig',
  confirmHeading: (name: string) => `Koble denne enheten til «${name}»?`,
  confirmMerge:
    'Fremdriften som alt ligger på enheten, flettes inn i brukerens fremdrift. Ingen øving går tapt, og en kopi tas vare på i nettleseren først.',
  confirmEmpty: 'Brukerens fremdrift hentes til denne enheten.',
  confirmLink: 'Lenken du åpnet, kobler denne enheten til en bruker.',
  confirmYes: 'Koble til',
  cancel: 'Avbryt',
  choiceConnect: (name: string) =>
    `Enheten har fremdrift fra en annen bruker den var koblet til før. Skal den flettes inn i «${name}», eller legges til side?`,
  choiceCreate:
    'Enheten har fremdrift fra en annen bruker den var koblet til før. Skal den tas med inn i den nye brukeren, eller legges til side?',
  choiceMerge: (name: string) => `Flett inn i «${name}»`,
  choiceTake: 'Ta den med',
  choiceAside: 'Legg den til side',
  choiceAsideHelp:
    'Legges den til side, tas en kopi vare på i nettleseren, og enheten starter med brukerens fremdrift.',
  connectedAs: 'Koblet til',
  status: {
    checking: 'Ser etter tjeneren …',
    queued: 'Venter på en annen fane …',
    syncing: 'Synkroniserer …',
    synced: 'Synkronisert',
    offline: 'Venter på nett',
    waiting: 'Venter på tjeneren',
    error: 'Feil',
    paused: 'Står stille',
    unavailable: 'Ikke tilgjengelig',
    disconnected: 'Ikke koblet',
  },
  lastSynced: (when: string) => `Sist synkronisert ${when}.`,
  neverSynced: 'Ikke synkronisert ennå.',
  /** Merket når alt annet er i orden, men endringer her ikke er sendt ennå. */
  statusPending: 'Endringer venter på sending',
  pending: 'Endringer sendes etter noen minutter uten ny øving, og når fanen skjules.',
  syncNow: 'Synkroniser nå',
  showCode: 'Vis koden',
  hideCode: 'Skjul koden',
  disconnect: 'Koble fra denne enheten',
  deleteUser: 'Slett brukeren på tjeneren',
  deleteConfirm: (name: string) =>
    `Slette «${name}» på tjeneren? Fremdriften på enhetene står, men ingen av dem kan synkronisere med denne koden lenger. Det kan ikke angres.`,
  deleteYes: 'Ja, slett',
  nameMissing: 'Skriv inn et navn.',
  codeMissing: 'Skriv inn koden.',
  /** Linjen om lagringen på Øv-siden når enheten er koblet (i stedet for OV_PAGE.storage). */
  storageSynced: (name: string) =>
    `Fremdriften lagres i denne nettleseren og synkroniseres med brukeren «${name}» (se «Synkronisering» under). Eksporter den for å ta en egen sikkerhetskopi.`,
  settingsNote: 'Innstillingene (pensum, tidsramme, dagsmål) følger enheten og synkroniseres ikke.',
  /** «Nullstill» når enheten er koblet: et uttrykkelig valg (QuizView.svelte). */
  resetHeading: (name: string) => `Nullstille fremdriften? Enheten er koblet til «${name}».`,
  resetLocal: 'Koble fra og nullstill denne enheten',
  resetLocalHelp: (name: string) =>
    `Først synkroniseres enheten, så alt som er øvd her, ligger hos «${name}» på tjeneren. Så kobles den fra, og fremdriften her slettes (en kopi står igjen i nettleseren). De andre enhetene står urørt; koble til igjen med koden for å hente fremdriften tilbake.`,
  resetEverywhere: 'Slett fremdriften også på tjeneren',
  resetEverywhereHelp: (name: string) =>
    `Brukeren «${name}» slettes på tjeneren, og fremdriften her slettes. Andre enheter beholder sin egen kopi, men får beskjed om at brukeren er borte og kobles fra. Det kan ikke angres.`,
  resetEverywhereDone:
    'Brukeren er slettet på tjeneren, enheten er koblet fra, og fremdriften her er slettet.',
  resetNotDone: (reason: string) => `Ingenting er nullstilt. ${reason}`,
  resetBusy: 'Synkroniserer først, så nullstilles enheten …',
  resetBackupFailed:
    'Fremdriften kunne ikke kopieres i nettleseren først. Eksporter den, og prøv igjen.',
} as const

/** Navnene de gamle fanene hadde, til beskjeden etter videresendingen. */
const OLD_TAB_NAMES: Readonly<Record<string, string>> = {
  forklar: 'Forklar kort',
  regulering: 'Hva skjer når',
  knutepunkter: 'Knutepunkter',
  kort: 'Kort',
  oversikt: 'Oversikt',
}

/** «Farg veiene etter mestring» (SPEC.md §5.7): bryteren, merket i statuslinjen og etikettene. */
export const MASTERY_UI = {
  toggle: 'Farg veiene etter mestring',
  toggleSub:
    'Hele cellen: veiene farges etter høyeste beståtte trinn i temaet. «Tegn» forklarer merkene.',
  toggleTitle:
    'Grå og stiplet: ingen trinn bestått akkurat nå. Lys til mørk blågrønn: trinn 1–4 bestått. Merket ved veinavnet viser trinnene, med klokke når et bestått trinn trenger repetisjon. Nærmere inn får trinn med svake oppgaver en stiplet ring.',
  /** Statuslinjen: × slår fargen av. */
  chip: 'Mestring',
  chipTitle: 'Slå av mestringsfargen på kartet',
  chipAria: 'Slå av: farg veiene etter mestring',
  /** Merket ved veinavnet, til skjermlesere. */
  badgeLabel: (badge: { count: string; check: boolean; clock: boolean }) => {
    const [done, of] = badge.count.split('/')
    return `Mestring: ${done} av ${of} trinn bestått${badge.clock ? ', et trinn trenger repetisjon' : ''}`
  },
  /** Under en øvingsmaske er fargen av (den kunne røpe hvor du står). */
  offInSession: 'Mestringsfargen er av mens en øvingsøkt står på kartet.',
  /** Etiketten til et trinnummer med svake oppgaver (den åpne ringen), til skjermlesere. */
  weakStep: 'Mestring: svake oppgaver om dette trinnet',
  /**
   * En merknad etter en etikett, som egen setning. Etiketten kan alt slutte med punktum
   * («… slå på fokus.»), så det blir aldri to punktum etter hverandre.
   */
  withNote: (label: string, note: string) => `${label.replace(/[.\s]+$/, '')}. ${note}`,
  /** Én linje under bryteren på Øv-siden; resten står i panelet «Tegn» på kartet. */
  toggleHint:
    'Mørkere blågrønn = høyere trinn bestått, grå stiplet = ingen. ◷ = noe bør repeteres. Tegnforklaringen («Tegn» på kartet) forklarer resten.',
} as const
