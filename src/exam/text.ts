// Tekstene i eksamensøvingen (src/views/ExamView.svelte, src/exam/ui/). Ingen biokjemi her: den
// står i content/exam/.
import { formatNumber } from '../kinetics/format'

const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export const EXAM_PAGE = {
  title: 'Eksamensøving',
  unknown: (id: string) => `Fant ikke temaet «${id}» i eksamensøvingen. Viser en blandet økt.`,
  back: '← Fremgang',
  mixed: 'Blandet økt',
  lead: (questions: number, papers: number) =>
    `Laget etter ${questions} spørsmål i ${papers} eksamenssett fra 2022 til 2026. Temaene som går igjen, kommer oftest.`,
  start: (count: number) => `Start blandet økt (${s(count, 'oppgave', 'oppgaver')})`,
  groupsHeading: 'Øv på én del',
  perPaper: (points: number) =>
    `ca. ${formatNumber(points, points < 10 ? 1 : 2)} vekttall per sett`,
  tried: (done: number, all: number) => `prøvd ${done} av ${all}`,
  notYet: 'ikke i pensum hittil',
  repeatedHeading: (count: number) => `Gjengangere (${count})`,
  repeatedNote: (from: number) => `Temaer som har vært med i minst ${from} sett.`,
  papers: (count: number, all: number) => `${count} av ${all} sett`,
  /** Øvingen som finnes andre steder, per gruppe i content/exam/topics.yaml. */
  more: {
    metabolism: { href: '#/kart?ov=sett:metabolism', text: 'Metabolismedelen på kartet' },
    enzymes: { href: '#/kinetikk', text: 'Kinetikkøvelsen' },
    histology: { href: '#/vev/ov', text: 'Øv på epitelene' },
  } as Readonly<Record<string, { href: string; text: string }>>,
  problems: (count: number) => `${count} feil i innholdet til eksamensøvingen`,
  estimate: 'Hvilket tema et spørsmål hører til, er et anslag. Settene oppgir det ikke selv.',
  none: 'Det er ingen oppgaver her i pensum hittil. Endre «Pensum hittil» nederst under Fremgang for å ta dem med.',
} as const

export const EXAM_TASK = {
  progress: (at: number, of: number) => `Oppgave ${at} av ${of}`,
  week: (week: number) => `Moduluke ${week}`,
  asked: (topic: string, count: number, all: number) => `${topic}: i ${count} av ${all} sett`,
  drawing: 'Tegningen oppgaven gjelder',
  submit: 'Svar',
  next: 'Neste oppgave',
  finish: 'Se resultatet',
  right: 'Riktig.',
  partly: (percent: number) => `${percent} % riktig.`,
  wrong: 'Ikke riktig.',
  answerIs: (text: string) => `Svaret er ${text}.`,
  true: 'Riktig',
  false: 'Galt',
  number: (n: number) => `Nummer ${n}`,
  choose: 'velg …',
  up: (text: string) => `Flytt opp: ${text}`,
  down: (text: string) => `Flytt ned: ${text}`,
  correctOrder: 'Riktig rekkefølge:',
  yourAnswer: 'Svaret ditt',
  openHint: 'Skriv svaret, eller tenk det gjennom. Svaret lagres ikke.',
  showKeywords: 'Vis stikkordene',
  tick: 'Kryss av det svaret ditt hadde med:',
  rate: 'Ferdig',
  inUnit: (unit: string) => `Svar i ${unit}`,
  peptide: 'Aminosyrene, med én eller tre bokstaver',
  unreadable: 'Svaret kan ikke leses. Skriv for eksempel 2,5.',
  unreadablePeptide: 'Svaret kan ikke leses. Skriv for eksempel MAK eller Met-Ala-Lys.',
  wrongUnit: (unit: string) => `Svaret skal stå i ${unit}. Regn om og prøv igjen.`,
  solution: 'Slik regner du:',
} as const

export const EXAM_DONE = {
  result: (percent: number) => `Økten er ferdig: ${percent} % riktig`,
  repeat: 'Dette bør du se på igjen:',
  allRight: 'Alt satt. Oppgavene hviler noen dager før de kommer igjen.',
  again: 'Ny økt',
} as const
