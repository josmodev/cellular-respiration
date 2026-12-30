// Tekstene i «Lyset» (src/views/LightView.svelte, src/light/ui/). Ingen biokjemi her: den står i
// content/exam/.
import { formatNumber } from '../kinetics/format'
import type { Change } from './schema'

const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const points = (value: number) => formatNumber(value, value < 10 ? 2 : 3)

const MONTHS = [
  'jan.',
  'feb.',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'aug.',
  'sep.',
  'okt.',
  'nov.',
  'des.',
]

/** «2027-02-08» → «8. feb.» */
export function dayText(day: string): string {
  const [, month, date] = day.split('-').map(Number)
  return `${date}. ${MONTHS[month - 1]}`
}

export const LIGHT_UI = {
  title: 'Lyset',
  cell: 'Cellen med stedene du kan øve på',
  days: (n: number) => (n === 0 ? 'Eksamen er i dag' : `${s(n, 'dag', 'dager')} til eksamen`),
  /** Med én desimal til det er ti poeng, så hver runde synes. */
  score: (value: number) =>
    formatNumber(value < 9.95 ? Math.round(value * 10) / 10 : Math.round(value), 3),
  scoreOf: (all: number) => `av ${Math.round(all)} eksamenspoeng lyser`,

  asleep: 'Cellen sover. Vekk den.',
  next: (name: string) => `Neste lys: ${name}`,
  asleepBody:
    'Hvert sted er et emne til eksamen. Svarer du riktig, tennes det. Svarer du riktig igjen en annen dag, blir lyset fast.',
  body: 'Det du kan, lyser. Det du er i ferd med å glemme, blir svakere.',
  allDone: 'Alt er øvd for i dag',
  allDoneBody: 'Lyset blir fast når du svarer riktig igjen en annen dag. Kom tilbake i morgen.',
  light: (name: string) => `Tenn ${name}`,
  again: (name: string) => `Øv mer på ${name}`,
  strengthen: (name: string) => `Styrk ${name}`,
  start: 'Start',
  plan: 'Planen i dag',
  planDone: 'øvd i dag',

  worth: (value: number) => `Omtrent ${points(value)} av 100 poeng på eksamen.`,
  worthNone: 'Har ikke vært med i settene fra 2022 til 2026.',
  percent: (light: number) => `${Math.round(light * 100)} % lyser.`,
  fading: 'Noe her er i ferd med å bli glemt.',
  restToday: 'Alt her er øvd i dag.',
  opens: (day: string) => `Forelesningene begynner ${dayText(day)}`,
  early: 'Øv likevel',
  noTasks: 'Oppgavene kommer når forelesningen er lagt inn.',
  uncovered: (names: readonly string[]) =>
    `Mangler oppgaver om ${new Intl.ListFormat('nb').format(names)}.`,
  back: 'Hele cellen',
  tripAgain: 'Reis gjennom veien',
  onMap: 'Se veien på kartet',
  kinetics: 'Regn med Kinetikk',
  tissue: 'Se vevsbildene',
  exam: 'Bare eksamensoppgaver',
  place: (name: string, light: number, locked: string | null) =>
    locked
      ? `${name}, åpner ${dayText(locked)}`
      : `${name}, ${Math.round(light * 100)} prosent lyser`,

  timeline: 'Modulukene fram mot eksamen',
  week: (n: number) => `Uke ${n}`,
  weekOf: (n: number) => `Moduluke ${n}`,
  examDay: 'Eksamen',
  examTitle: (day: string) => `Eksamen ${dayText(day)}`,
  examBody: (hours: number) => `Skriftlig, ${hours} timer. Da skal hele cellen lyse.`,

  stop: 'Avslutt',
  progress: (at: number, of: number) => `Oppgave ${at} av ${of}`,
  onceMore: 'En gang til',
  onward: 'Videre',
  finish: 'Se cellen',
  right: 'Riktig.',
  wrong: 'Ikke den.',
  wrongIs: (name: string) => `Det er ${name}.`,
  whichEnzyme: (from: string, to: string) => `Hvilket enzym gjør ${from} om til ${to}?`,
  where: (enzyme: string) => `Hvor virker ${enzyme}?`,
  pickOnMap: 'Trykk på riktig merke i cellen.',
  pin: (letter: string, from: string, to: string) => `Merke ${letter}: ${from} til ${to}`,
  and: (names: readonly string[]) => new Intl.ListFormat('nb').format(names),

  predict: 'Velg først. Så ser du hva som skjer.',
  run: 'Kjør cellen',
  chooseAll: 'Velg for alle radene først.',
  scored: (right: number, all: number) => `${right} av ${all} riktig.`,
  signal: 'Hva skjer med enzymene?',
  sameWord: 'Uendret',

  doneTitle: (name: string, light: number) =>
    light > 0.999 ? `${name} lyser` : `${name}: ${Math.round(light * 100)} % lyser`,
  doneGain: (value: number) =>
    value < 0.05
      ? 'Lyset er litt sterkere.'
      : `Runden ga ${formatNumber(Math.round(value * 10) / 10)} eksamenspoeng mer lys.`,
  doneNoGain: 'Lyset er like sterkt som før. Det du bommet på, kommer igjen.',
  doneHold: 'Lyset blir fast når du svarer riktig igjen en annen dag.',

  tripTitle: 'Reisen',
  tripIntro: (from: string) => `Du er ${from}.`,
  tripBody: 'Hvert enzym er en port som åpner når du vet hva det heter. Regnskapet følger med deg.',
  tripGo: 'Reis',
  tripGate: (at: number, of: number) => `Port ${at} av ${of}`,
  tripFree: (enzyme: string) => `Gjennom ${enzyme}`,
  tripPath: (name: string) => `Inn i ${name}`,
  tripEnd: 'Du er framme',
  tripNet: 'Regnskapet for reisen:',
  tripNothing: 'Reisen brukte og laget ingen energibærere.',
  twice: 'Fra nå skjer alt to ganger.',
} as const

export const CHANGE_WORDS: Record<Change, string> = {
  up: 'Øker',
  down: 'Synker',
  same: LIGHT_UI.sameWord,
}

export const CHANGE_SIGNS: Record<Change, string> = { up: '↑', down: '↓', same: '=' }
