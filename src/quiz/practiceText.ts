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

export const PRACTICE_UI = {
  /* ----- oppgavelinjen ----- */
  bar: 'Oppgavelinjen',
  /** «Glykolysen · 2 Gjenkall på kartet · runde C». */
  where: (area: string, step: StepNo, stepName: string, round: Round | null) =>
    `${area} · ${step} ${stepName}${round ? ` · runde ${round}` : ''}`,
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
      'Enzymnavnene i temaet er blanke. Zoom inn til strekene ved pilene vises, og klikk på riktig.',
    metabolites: 'Stoffnavnene i temaet er blanke. Klikk på riktig strek.',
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
  recommended: 'Anbefalt neste: navnekortet for dette trinnet i trinn 1',
  recommendedLink: 'på Øv-siden →',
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

  /* ----- Øv-panelet i skinnen ----- */
  todayLabel: 'I dag',
  todayDue: (count: number) =>
    count === 0
      ? 'Ingen oppgaver har forfalt.'
      : count === 1
        ? '1 oppgave har forfalt.'
        : `${count} oppgaver har forfalt.`,
  todayNote:
    'Dagens repetisjon på tvers av temaene er ikke bygget ennå. I en temaøkt kommer det som har forfalt, først.',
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
  selfRated: 'egenvurdert',
  roundReached: (round: Round) => `runde ${round}`,
  keyQuestions: (proven: number, total: number) => `${proven} av ${total} nøkkelspørsmål`,
  notInMap: 'Øves foreløpig på Øv-siden',
  notInMapTitle: 'Dette trinnet er ikke flyttet inn i kartet ennå. Lenken går til Øv-siden.',
  /** SPEC 2.7: linjen som peker oppover i trappen, under trinnet du er på. */
  stepLinks: {
    1: 'Navnene trenger du for å fylle inn kartet i trinn 2.',
    2: 'Kan du navnene, kan du svare på hva som styrer dem i trinn 3.',
    3: 'Regulering med begrunnelse er det eksamen gir flest vekttall for.',
    4: 'Slik spør eksamen.',
  } satisfies Record<StepNo, string>,
  continueStep: (step: StepNo, name: string) => `Fortsett trinn ${step}: ${name}`,
  continueElsewhere: (step: StepNo, name: string) =>
    `Fortsett trinn ${step}: ${name} på Øv-siden →`,
  allPassed: 'Alle trinnene i temaet er bestått.',
  startRound: 'Start runde',
  roundsHeading: 'Trinn 2: velg runde',
  roundHelp:
    'Rundene tilbys i rekkefølge, men du kan hoppe til neste selv. Bare runde C teller og kommer igjen senere.',
  switchTheme: 'Bytt tema',
  overview: 'Oversikt og innstillinger →',
  noThemes: 'Ingen temaer i pensum hittil.',
  pausedNote: 'En økt står på pause.',
  resume: 'Fortsett øvingen',

  /* ----- statuslinjen ----- */
  chip: (area: string, step: StepNo) => `Øv: ${area} · trinn ${step}`,
  chipTitle: 'Avslutt økten. Kartet og «Skjul navn» blir som før.',
  chipEnd: (area: string, step: StepNo) => `Avslutt økten: ${area} · trinn ${step}`,
  resumeChip: 'Fortsett øvingen →',
  resumeChipTitle: 'Fortsett økten der du gikk ut',
  pausedMaskChip: 'Navn skjult for øvingen',
  pausedMaskChipTitle: 'Avslutt økten og vis navnene på kartet igjen',
  draftChip: 'utkast',
  draftChipTitle: 'Alt innhold er utkast til du har kontrollert det mot kilden.',

  /* ----- adressene ----- */
  notBuilt: {
    today: 'Dagens repetisjon er ikke bygget ennå. Øv-panelet viser temaene.',
    hubs: 'Knutepunktene i kartet er ikke bygget ennå. Øv-panelet viser temaene.',
    set: 'Eksamenssettene er ikke bygget ennå. Øv-panelet viser temaene.',
    step: 'Det trinnet er ikke flyttet inn i kartet ennå. Øv-panelet viser trappen.',
    badStep: 'Trinnet i adressen finnes ikke (trinn 1–4). Øv-panelet viser trappen.',
    area: 'Fant ikke temaet i adressen. Øv-panelet viser temaene.',
  },
} as const
