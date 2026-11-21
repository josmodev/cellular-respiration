// Trinn 4 «Eksamen» i høyre panel (SPEC.md §2.5, §2.6, §2.7, §5.2–5.3) som ren logikk. Ingen
// nettleser, ingen lagring og ingen fagstoff: spørsmålene, stikkordene og koblingene kommer
// fra content/questions og generatorene (katalogen). Grensesnittet er
// src/quiz/ui/ExamPanel.svelte.
//
//   - Økten er inntil EXAM_SESSION_QUESTIONS spørsmål: forfalte først, så nye, så de svakeste,
//     gjengangerne først innen hver gruppe (trinnets rekkefølge).
//   - Et spørsmål stilles tidligst EXAM_REPEAT_DELAY_DAYS dager etter at stikkordene sist ble
//     vist (et forsøk, forhåndstesten eller det løste eksempelet).
//   - Første gang i trinnet vises ett spørsmål løst (stikkordene ett om gangen). Det vurderes
//     ikke, og stilles tidligst tre dager senere.
//   - Forhåndstesten («Prøv et eksamensspørsmål først», SPEC 2.1) er én gjenganger med lukket
//     bok: ingen poeng og ingen forfallsdato, bare `shown`.
//   - Koblingen nedover (SPEC 2.7): et tellende stikkord satt til «ikke» henter frem høyst
//     MAX_PULLED oppgaver lavere i trappen, og bare dem du har møtt før.
//
// Fritekstsvaret lagres aldri her (SPEC 8.2).
import { allNames } from '../model/names'
import type { Catalog } from './catalog'
import type { RegulationItem } from './regulation'
import { type KeywordMark, markedQuestionScore } from './scoring'
import type { Question, QuestionType } from './schema'
import { orderForSession } from './session'
import {
  type AreaStair,
  daysBetween,
  EXAM_REPEAT_DELAY_DAYS,
  EXAM_SESSION_QUESTIONS,
  type Round,
  type StairProgress,
  type StairResult,
  type StairStep,
  type StairTask,
} from './stair'
import { dayKey } from './days'
import { mentionsAny } from './text'

/** Høyst så mange oppgaver hentes frem per feil spørsmål (SPEC 2.7). */
export const MAX_PULLED_PER_QUESTION = 2

/** Resultatnøkkelen til et spørsmål. */
export function questionKeyOf(id: string): string {
  return `q:${id}`
}

/** Spørsmålet bak en nøkkel (`q:<id>`), eller undefined. */
export function questionOf(
  catalog: Pick<Catalog, 'questions'>,
  key: string | null | undefined,
): Question | undefined {
  if (!key?.startsWith('q:')) return undefined
  const id = key.slice(2)
  return catalog.questions.find((question) => question.id === id)
}

/* ---------- når et spørsmål kan stilles igjen ---------- */

/**
 * Siste dag stikkordene til spørsmålet ble vist: siste forsøk (`history`), eller `shown`
 * (forhåndstest, løst eksempel), det som er senest. Undefined når de aldri er vist.
 */
export function lastShownDay(result: StairResult | undefined): string | undefined {
  if (!result) return undefined
  const days = result.history.map((attempt) => attempt.d)
  if (result.shown !== undefined) days.push(result.shown)
  return days.sort().at(-1)
}

/**
 * Sant når spørsmålet ikke skal stilles i dag: stikkordene ble vist for færre enn
 * EXAM_REPEAT_DELAY_DAYS dager siden (SPEC 5.3: «Eksamensspørsmål gjentas aldri samme dag»).
 */
export function examResting(result: StairResult | undefined, now: Date): boolean {
  const last = lastShownDay(result)
  return last !== undefined && daysBetween(last, dayKey(now)) < EXAM_REPEAT_DELAY_DAYS
}

/** Dagen spørsmålet tidligst kan stilles igjen (ÅÅÅÅ-MM-DD), eller undefined. */
export function examAvailableFrom(result: StairResult | undefined): string | undefined {
  const last = lastShownDay(result)
  if (last === undefined) return undefined
  const [year, month, date] = last.split('-').map(Number)
  return dayKey(new Date(year, month - 1, date + EXAM_REPEAT_DELAY_DAYS, 12))
}

/* ---------- økten ---------- */

/**
 * Spørsmålene i en økt i trinn 4 (SPEC 2.0, 2.5): forfalte først, så nye, så de svakeste, i
 * trinnets rekkefølge (gjengangerne først), inntil EXAM_SESSION_QUESTIONS. Spørsmål som hviler
 * (stikkordene er vist for under tre dager siden), og `exclude` (det løste eksempelet), er ikke
 * med.
 */
export function planExamRound(
  step: StairStep,
  progress: StairProgress,
  now: Date,
  seed: number,
  exclude: string | null = null,
): string[] {
  const tasks = step.tasks.filter(
    (task) => task.key !== exclude && !examResting(progress.results[task.key], now),
  )
  return orderForSession(tasks, progress, now, seed, false)
    .slice(0, EXAM_SESSION_QUESTIONS)
    .map((task) => task.key)
}

/** Spørsmål i trinnet som hviler nå (stikkordene vist for under tre dager siden). */
export function restingQuestions(step: StairStep, progress: StairProgress, now: Date): string[] {
  return step.tasks
    .filter((task) => examResting(progress.results[task.key], now))
    .map((task) => task.key)
}

/** Sant når stikkordet har egne koblinger til kartet (`keywords[].links`, SPEC 6.1). */
export function keywordLinked(keyword: Question['keywords'][number]): boolean {
  const links = 'links' in keyword ? keyword.links : undefined
  return (
    links !== undefined &&
    links.reactions.length + links.metabolites.length + links.enzymes.length > 0
  )
}

/**
 * Det løste eksempelet første gang i trinnet (SPEC 2.5): spørsmålet med lavest vekttall som
 * ikke er nøkkelspørsmål og som har stikkordkoblinger. Har ingen spørsmål koblinger ennå
 * (innholdet har dem ikke), spørsmålet med lavest vekttall som ikke er nøkkelspørsmål.
 * Spørsmål som hviler, tas ikke. Likt sorteres i trinnets rekkefølge. Null når alle spørsmålene
 * er nøkkelspørsmål eller hviler.
 */
export function examExampleKey(
  catalog: Pick<Catalog, 'questions'>,
  step: StairStep,
  progress: StairProgress,
  now: Date,
): string | null {
  const candidates = step.tasks
    .filter(
      (task) =>
        !step.keyQuestions.includes(task.key) && !examResting(progress.results[task.key], now),
    )
    .flatMap((task, order) => {
      const question = questionOf(catalog, task.key)
      return question ? [{ key: task.key, question, order }] : []
    })
  const linked = candidates.filter(({ question }) => question.keywords.some(keywordLinked))
  const pool = linked.length > 0 ? linked : candidates
  const best = [...pool].sort((a, b) => a.question.points - b.question.points || a.order - b.order)
  return best[0]?.key ?? null
}

/**
 * Spørsmålet i forhåndstesten (SPEC 2.1): temaets første gjenganger i pensum hittil som ikke
 * er prøvd eller vist. Null når temaet ikke har noen gjenganger (da vises ikke valget).
 */
export function pretestKey(
  catalog: Pick<Catalog, 'questions'>,
  stair: AreaStair,
  progress: StairProgress,
): string | null {
  const repeated = stair.steps[3].tasks.filter(
    (task) => questionOf(catalog, task.key)?.askedRepeatedly === true,
  )
  if (repeated.length === 0) return null
  const fresh = repeated.find((task) => lastShownDay(progress.results[task.key]) === undefined)
  return (fresh ?? repeated[0]).key
}

/* ---------- stikkordene ---------- */

export interface KeywordEntry {
  keyword: Question['keywords'][number]
  /** Plassen i spørsmålet (nøkkelen i stillingene). */
  index: number
}

/** Stikkordene som teller (i rekkefølge), og tilleggene («Gir ekstra», `bonus`). */
export function keywordGroups(question: Pick<Question, 'keywords'>): {
  counting: KeywordEntry[]
  bonus: KeywordEntry[]
} {
  const counting: KeywordEntry[] = []
  const bonus: KeywordEntry[] = []
  question.keywords.forEach((keyword, index) => {
    ;(keyword.bonus ? bonus : counting).push({ keyword, index })
  })
  return { counting, bonus }
}

/** «Sensor ser etter N stikkord»: `need`, ellers antall tellende stikkord. */
export function lookedFor(question: Pick<Question, 'keywords' | 'need'>): number {
  const counting = question.keywords.filter((keyword) => !keyword.bonus).length
  return question.need === undefined ? counting : Math.min(counting, question.need)
}

/** Stillingene før vurderingen: alle tellende stikkord står på «ikke» (som eksamen). */
export function initialMarks(question: Pick<Question, 'keywords'>): Record<number, KeywordMark> {
  const out: Record<number, KeywordMark> = {}
  keywordGroups(question).counting.forEach(({ index }) => (out[index] = 'no'))
  return out
}

/** De tellende stikkordene i en stilling, i rekkefølge. */
export function keywordsMarked(
  question: Pick<Question, 'keywords'>,
  marks: Readonly<Record<number, KeywordMark>>,
  mark: KeywordMark,
): KeywordEntry[] {
  return keywordGroups(question).counting.filter(
    ({ index }) => (Object.hasOwn(marks, index) ? marks[index] : 'no') === mark,
  )
}

/**
 * Et stikkord kortet til den første delen, så tilbakemeldingen holder seg kort: teksten før
 * første «, så» / «, slik» / « (» med «…» etter, ellers hele teksten. Ingen ord kuttes. Står
 * det en setnings- eller leddgrense («. », «: », «; ») før kuttet, vises hele stikkordet: da
 * ville kuttet havnet midt i en annen del og gjort påminnelsen misvisende.
 */
export function clipKeyword(text: string): string {
  const cut = text.search(/,\s+(så|slik)\s|\s\(/)
  if (cut <= 12) return text
  const head = text.slice(0, cut)
  if (/[.:;]\s/u.test(head)) return text
  return `${head.trimEnd()} …`
}

/**
 * De tellende stikkordene som «mangler» i tilbakemeldingen: dem som står på «ikke». Har
 * svaret full uttelling (oppgaven ber om færre enn listen har, `need`), mangler ingenting.
 */
export function missingKeywords(
  question: Pick<Question, 'keywords' | 'need' | 'points'>,
  marks: Readonly<Record<number, KeywordMark>>,
): KeywordEntry[] {
  if (markedQuestionScore(question, marks).fraction >= 1) return []
  return keywordsMarked(question, marks, 'no')
}

/** Kartnodene et stikkord peker på (bare `keywords[].links`, SPEC 6.2). */
export function keywordRefs(
  keyword: Question['keywords'][number],
): { kind: 'reaction' | 'metabolite' | 'enzyme'; id: string }[] {
  const links = 'links' in keyword ? keyword.links : undefined
  if (!links) return []
  return [
    ...links.reactions.map((id) => ({ kind: 'reaction' as const, id })),
    ...links.enzymes.map((id) => ({ kind: 'enzyme' as const, id })),
    ...links.metabolites.map((id) => ({ kind: 'metabolite' as const, id })),
  ]
}

/* ---------- koblingen nedover (SPEC 2.7) ---------- */

/**
 * Reaksjonene en mangel i svaret peker på: de tellende stikkordene som står på «ikke» (ikke
 * «delvis»), med sine egne koblinger (`keywords[].links.reactions`). Har et slikt stikkord
 * ingen egne koblinger, brukes spørsmålets `links.reactions` bare når spørsmålet har nøyaktig
 * én reaksjon. Ellers ingenting. Har svaret full uttelling (`need`), mangler ingenting.
 */
export function missedReactions(
  question: Pick<Question, 'keywords' | 'links' | 'need' | 'points'>,
  marks: Readonly<Record<number, KeywordMark>>,
): string[] {
  const out: string[] = []
  for (const { keyword } of missingKeywords(question, marks)) {
    const own = ownReactions(keyword)
    const reactions =
      own.length > 0 ? own : question.links.reactions.length === 1 ? question.links.reactions : []
    for (const id of reactions) if (!out.includes(id)) out.push(id)
  }
  return out
}

function ownReactions(keyword: Question['keywords'][number]): readonly string[] {
  return ('links' in keyword ? keyword.links?.reactions : undefined) ?? []
}

/** «Hva skjer når»-oppgavene som har reaksjonen som rad med fasit, i katalogens rekkefølge. */
function regItemsOn(catalog: Pick<Catalog, 'regulation'>, reaction: string): RegulationItem[] {
  return catalog.regulation.filter((item) =>
    item.rows.some((row) => row.reaction.id === reaction && row.expected !== 'none'),
  )
}

/**
 * Ord som viser at et stikkord handler om styringen av et trinn (hemmes, aktiveres, styrer,
 * allosterisk, hormon …). Ordstammer i koden, ikke fagstoff: de avgjør bare om reserveregelen
 * i koblingen nedover gjelder. «Fosforylerer» er ikke med: det sier like gjerne hva enzymet
 * gjør med substratet.
 */
const ABOUT_CONTROL = /regul|hormon|allosteri|hemm|aktiver|styr|induksjon|represjon|signal/iu

/** Sant når teksten nevner regulatoren i oppgaven (eller motparten i et forhold). */
function namesRegulator(text: string, item: RegulationItem): boolean {
  const names = [...allNames(item.regulator.name), ...(item.pair ? allNames(item.pair.name) : [])]
  return mentionsAny(text, names)
}

/**
 * Oppgavene lavere i trappen for reaksjonene (SPEC 2.7): `card:regulators:<reaksjon>`, så
 * «Hva skjer når»-oppgavene (`regitem:`) som har reaksjonen som rad med fasit. Bare de som
 * finnes i trappen (`exists`: i pensum hittil), i trappens rekkefølge.
 */
export function downwardCandidates(
  reactions: readonly string[],
  catalog: Pick<Catalog, 'regulation'>,
  exists: (key: string) => boolean,
): string[] {
  const out: string[] = []
  const add = (key: string) => {
    if (!out.includes(key) && exists(key)) out.push(key)
  }
  for (const reaction of reactions) {
    add(`card:regulators:${reaction}`)
    for (const item of regItemsOn(catalog, reaction)) add(item.id)
  }
  return out
}

/**
 * Det en vurdering henter frem lavere i trappen (SPEC 2.7), per stikkord på «ikke», i
 * stikkordenes rekkefølge:
 *   - stikkordet har egne koblinger: reguleringskortet og «Hva skjer når» for de reaksjonene.
 *   - ellers spørsmålets ene reaksjon (reserveregelen), men bare når stikkordet handler om
 *     styring og selv nevner en regulator på den reaksjonen (navnene kommer fra innholdet):
 *     da reguleringskortet og de
 *     «Hva skjer når»-oppgavene som gjelder de nevnte regulatorene. Et stikkord om noe annet
 *     (koenzymer, Km, hva syklusen er) henter ingenting frem: reguleringsoppgaver ville ikke
 *     øvd det som manglet.
 * Ingenting når svaret har full uttelling. Bare oppgaver som finnes i trappen (`exists`).
 */
export function downwardFor(
  question: Pick<Question, 'keywords' | 'links' | 'need' | 'points'>,
  marks: Readonly<Record<number, KeywordMark>>,
  catalog: Pick<Catalog, 'regulation'>,
  exists: (key: string) => boolean,
): string[] {
  const out: string[] = []
  const add = (key: string) => {
    if (!out.includes(key) && exists(key)) out.push(key)
  }
  const single = question.links.reactions.length === 1 ? question.links.reactions[0] : null
  for (const { keyword } of missingKeywords(question, marks)) {
    const own = ownReactions(keyword)
    if (own.length > 0) {
      for (const key of downwardCandidates(own, catalog, exists)) add(key)
      continue
    }
    if (single === null || !ABOUT_CONTROL.test(keyword.text)) continue
    // Oppgaver om en regulator stikkordet nevner selv, før dem der bare motparten i et forhold
    // er nevnt («ATP» → «Hva skjer når: ATP» før «høyt forhold ADP/ATP»).
    const items = regItemsOn(catalog, single)
    const named = [
      ...items.filter((item) => mentionsAny(keyword.text, allNames(item.regulator.name))),
      ...items.filter(
        (item) =>
          !mentionsAny(keyword.text, allNames(item.regulator.name)) &&
          namesRegulator(keyword.text, item),
      ),
    ]
    if (named.length === 0) continue
    add(`card:regulators:${single}`)
    for (const item of named) add(item.id)
  }
  return out
}

/**
 * Hva en mangel henter frem (SPEC 2.7): høyst MAX_PULLED_PER_QUESTION oppgaver i alt. Oppgaver
 * du har møtt før (`met`: har repetisjonstilstand), hentes frem først. Er det plass igjen,
 * nevnes oppgaver du ikke har møtt, som «Anbefalt neste», uten å legges i køen.
 */
export function pickDownward(
  candidates: readonly string[],
  met: (key: string) => boolean,
): { pull: string[]; recommend: string[] } {
  const pull = candidates.filter(met).slice(0, MAX_PULLED_PER_QUESTION)
  const recommend = candidates
    .filter((key) => !met(key))
    .slice(0, MAX_PULLED_PER_QUESTION - pull.length)
  return { pull, recommend }
}

/* ---------- merkene ---------- */

/** Spørsmålstypen som merke (SPEC 2.5). */
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  explain: 'Forklar kort',
  list: 'Angi',
  compare: 'Sammenlign',
  predict: 'Forutsi og begrunn',
  hub: 'Knutepunkt',
}

/**
 * Hvor oppgavene som ble hentet frem eller anbefalt, øves (SPEC 2.7): temaet og runden i
 * trinn 3 til den første av dem som finnes i trappen. Reguleringskortene står i runde C,
 * «Hva skjer når» i runde B (den som teller). Null når ingen finnes.
 */
export function downwardStart(
  keys: readonly string[],
  tasks: ReadonlyMap<string, Pick<StairTask, 'areaId' | 'rounds' | 'step'>>,
): { areaId: string; round: Round } | null {
  for (const key of keys) {
    const task = tasks.get(key)
    if (!task || task.step !== 3 || task.areaId === '') continue
    const round = task.rounds.includes('B') ? 'B' : task.rounds.includes('C') ? 'C' : task.rounds[0]
    if (round) return { areaId: task.areaId, round }
  }
  return null
}
