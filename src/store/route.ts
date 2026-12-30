// Hash-ruting. Rene funksjoner uten nettleseravhengighet, så de kan enhetstestes.
//
//   #/lyset           «Lyset»: startsiden, der all øving er samlet (også tom hash)
//   #/lyset/<sted>    ett sted i «Lyset» (id i content/exam/places.yaml, uten «place-»)
//   #/kart            kartet
//   #/r/<reaksjon>    kartet, med reaksjonen valgt og i fokus (delbar lenke)
//   #/ark             banearket for første aktive vei
//   #/ark/<vei>       banearket for én vei
//   #/kinetikk        kinetikkøvelsen (fanen «Øvelser»)
//   #/kinetikk/<fane> kinetikkøvelsen på fanen ovelser, lekeplass eller begreper
//   #/vev             «Vev»: oversikten over epiteltypene
//   #/vev/ov          øvingen på «Vev»
//   #/ov/eksamen     eksamensøvingen, blandet (src/views/ExamView.svelte)
//   #/ov/eksamen/<id> bare én gruppe eller ett tema (content/exam/topics.yaml)
//   #/vev/<type>      én epiteltype (id i content/tissue/)
//   #/ov              «Øv»: oversikten (SPEC.md §4). Siden har ingen faner og ingen oppgaver.
//   #/ov/<fane>       de gamle fanene (forklar, regulering, knutepunkter, kort, oversikt)
//                     videresendes til #/ov (SPEC §3.5). Oppgavene løses nå i kartet.
//
// Tom hash gir «Lyset», og alt annet gir kartet. Kartet har i tillegg fokus (?fokus=…), et
// fremhevet tema (?tema=…) og reisen «Følg et molekyl» (?reise=…), se nederst.
//
// Etter ruten kan ukevalget stå, som gjelder kartet og banearket:
//
//   ?moduluke=13            bare moduluke 13
//   ?moduluke=13&modus=tom  til og med moduluke 13
//
// Kinetikk og «Øv» skriver ikke valget inn i adressen sin (se usesWeekQuery). Står det
// der likevel, leses det, og gjelder når man går til kartet eller banearket.
//
// Moduluke er ukenummeret i blokken (10–30), aldri kalenderuke. Et tall utenfor det
// området, eller noe som ikke er et tall, gir «alle uker».
//
// Står det noe etter #/r/ eller #/ark/ som ikke kan være en id, beholdes teksten i
// `invalid`, slik at appen kan si fra i stedet for å vise kartet uten forklaring.

import type { FocusFilter } from '../derive/focus'
import type { WeekFilter, WeekMode } from '../derive/moduleWeeks'
import { MODULE_WEEK_MAX, MODULE_WEEK_MIN } from '../model/schema'

/** Fanene i kinetikkvisningen, slik de står i adressen. */
export const KINETICS_TABS = ['ovelser', 'lekeplass', 'begreper'] as const
export type KineticsTab = (typeof KINETICS_TABS)[number]

/**
 * De gamle fanene i «Øv» (før etappe Ø7), slik de sto i adressen. De finnes ikke lenger, men
 * gamle lenker og bokmerker videresendes til #/ov (SPEC §3.5).
 */
export const OLD_QUIZ_TABS = ['oversikt', 'forklar', 'regulering', 'knutepunkter', 'kort'] as const
export type OldQuizTab = (typeof OLD_QUIZ_TABS)[number]

/** Siden med øvingen på «Vev». Alle andre sider er id-er i content/tissue/. */
export const TISSUE_PRACTICE = 'ov'

/** Siden med eksamensøvingen under «Øv». */
export const EXAM_PRACTICE = 'eksamen'

export type Route =
  | { view: 'light'; place: string | null; invalid?: string }
  | { view: 'map'; reaction: string | null; invalid?: string }
  | { view: 'sheet'; pathway: string | null; invalid?: string }
  | { view: 'kinetics'; tab: KineticsTab; invalid?: string }
  | { view: 'tissue'; page: string | null; invalid?: string }
  | { view: 'exam'; only: string | null; invalid?: string }
  | { view: 'quiz'; moved?: OldQuizTab; invalid?: string }

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0]
  const [first, second, third] = path.split('/').filter((s) => s.length > 0)
  if (first === undefined || first === 'lyset') {
    const wanted = second ? decode(second) : null
    if (wanted !== null && !ID.test(wanted)) return { view: 'light', place: null, invalid: wanted }
    return { view: 'light', place: wanted }
  }
  if (first === 'kinetikk') {
    const wanted = second ? decode(second) : null
    const tab = KINETICS_TABS.find((candidate) => candidate === wanted)
    const kinetics: Route = { view: 'kinetics', tab: tab ?? 'ovelser' }
    if (wanted !== null && !tab) kinetics.invalid = wanted
    return kinetics
  }
  if (first === 'ov') {
    const wanted = second ? decode(second) : null
    if (wanted === EXAM_PRACTICE) {
      const only = third ? decode(third) : null
      if (only !== null && !ID.test(only)) return { view: 'exam', only: null, invalid: only }
      return { view: 'exam', only }
    }
    const old = OLD_QUIZ_TABS.find((candidate) => candidate === wanted)
    const quiz: Route = { view: 'quiz' }
    if (old) quiz.moved = old
    else if (wanted !== null) quiz.invalid = wanted
    return quiz
  }
  if (first === 'vev') {
    const wanted = second ? decode(second) : null
    if (wanted !== null && !ID.test(wanted)) return { view: 'tissue', page: null, invalid: wanted }
    return { view: 'tissue', page: wanted }
  }
  if (first !== 'ark' && first !== 'r') return { view: 'map', reaction: null }
  const decoded = second ? decode(second) : null
  const id = decoded !== null && ID.test(decoded) ? decoded : null
  const route: Route =
    first === 'ark' ? { view: 'sheet', pathway: id } : { view: 'map', reaction: id }
  if (decoded !== null && id === null) route.invalid = decoded
  return route
}

export function formatRoute(route: Route): string {
  if (route.view === 'light') return route.place ? `#/lyset/${route.place}` : '#/lyset'
  if (route.view === 'kinetics') {
    return route.tab === 'ovelser' ? '#/kinetikk' : `#/kinetikk/${route.tab}`
  }
  if (route.view === 'tissue') return route.page ? `#/vev/${route.page}` : '#/vev'
  if (route.view === 'exam') {
    return route.only ? `#/ov/${EXAM_PRACTICE}/${route.only}` : `#/ov/${EXAM_PRACTICE}`
  }
  if (route.view === 'quiz') return '#/ov'
  if (route.view === 'sheet') return route.pathway ? `#/ark/${route.pathway}` : '#/ark'
  return route.reaction ? `#/r/${route.reaction}` : '#/kart'
}

export function sameRoute(a: Route, b: Route): boolean {
  return formatRoute(a) === formatRoute(b)
}

/* ---------- ukevalget ---------- */

/**
 * Sant når ukevalget hører hjemme i adressen til ruten: kartet og banearket. Kinetikk
 * har egne parametre, og «Øv» har sitt eget pensumvalg, lagret sammen med fremdriften
 * (src/quiz/weekLink.ts). Uten denne regelen ville adressen i «Øv» vist et ukevalg
 * oppgavene der ikke følger.
 */
export function usesWeekQuery(route: Route): boolean {
  return route.view === 'map' || route.view === 'sheet'
}

const WEEK_PARAM = 'moduluke'
const MODE_PARAM = 'modus'

/** Modusen slik den står i adressen: «bare» (standard, skrives ikke ut) og «tom» (til og med). */
const MODE_WORDS: Record<WeekMode, string> = { only: 'bare', upto: 'tom' }

function queryOf(hash: string): URLSearchParams {
  const at = hash.indexOf('?')
  return new URLSearchParams(at < 0 ? '' : hash.slice(at + 1))
}

/**
 * Parametrene som tekst. Kolon, komma og skråstrek står som de er
 * («valg=oxygen:aerobic,shuttle:g3p», «steg=shuttle-run/malate-dehydrogenase»): verdiene er
 * id-er, så de trenger ingen koding, og adressen blir lesbar.
 */
function queryText(params: URLSearchParams): string {
  return params.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',').replace(/%2F/gi, '/')
}

/** Sant når adressen sier noe om ukevalget, også når det som står der er ugyldig. */
export function hasWeekQuery(hash: string): boolean {
  return queryOf(hash).has(WEEK_PARAM)
}

/** Ukevalget i adressen, eller null (alle uker) når det mangler eller er ugyldig. */
export function parseWeekQuery(hash: string): WeekFilter | null {
  const query = queryOf(hash)
  const raw = query.get(WEEK_PARAM)
  if (raw === null || !/^\d{1,2}$/.test(raw)) return null
  const week = Number(raw)
  if (week < MODULE_WEEK_MIN || week > MODULE_WEEK_MAX) return null
  return { week, mode: query.get(MODE_PARAM) === MODE_WORDS.upto ? 'upto' : 'only' }
}

/** «?moduluke=13&modus=tom», eller tom tekst for alle uker. */
export function formatWeekQuery(filter: WeekFilter | null): string {
  if (!filter) return ''
  const mode = filter.mode === 'upto' ? `&${MODE_PARAM}=${MODE_WORDS.upto}` : ''
  return `?${WEEK_PARAM}=${filter.week}${mode}`
}

/**
 * Adressen med ukevalget byttet ut. Ruten foran «?» står urørt, også når den er ugyldig,
 * og andre parametre beholdes.
 */
export function withWeekQuery(hash: string, filter: WeekFilter | null): string {
  const at = hash.indexOf('?')
  const path = (at < 0 ? hash : hash.slice(0, at)) || '#/kart'
  const rest = queryOf(hash)
  rest.delete(WEEK_PARAM)
  rest.delete(MODE_PARAM)
  const other = queryText(rest)
  const week = formatWeekQuery(filter)
  if (!week) return other ? `${path}?${other}` : path
  return other ? `${path}${week}&${other}` : `${path}${week}`
}

/* ---------- fokus ---------- */

// Fokus på én vei står i adressen til kartet, i samme stil som ukevalget:
//
//   ?fokus=oxphos               fokus på én vei (vei-id)
//   ?fokus=oxphos&utvid=omrade  fokus utvidet til hele området veien står i
//
// Bare kartet har fokus (usesFocusQuery). Om veien finnes og er tegnet, avgjør kartet:
// her sjekkes bare at det kan være en id.

const FOCUS_PARAM = 'fokus'
const WIDEN_PARAM = 'utvid'
const WIDEN_AREA = 'omrade'

/** Sant når fokus hører hjemme i adressen til ruten: bare kartet. */
export function usesFocusQuery(route: Route): boolean {
  return route.view === 'map'
}

/**
 * Adressen slik den skal stå for en rute med et fokusvalg: med fokus på kartet, og uten
 * `fokus` og `utvid` ellers (banearket, «Øv»), der fokus ikke gjelder. Et ugyldig
 * `utvid` skrives bort.
 */
export function focusQueryFor(hash: string, route: Route, filter: FocusFilter | null): string {
  if (usesFocusQuery(route)) return withFocusQuery(hash, filter)
  const query = queryOf(hash)
  return query.has(FOCUS_PARAM) || query.has(WIDEN_PARAM) ? withFocusQuery(hash, null) : hash
}

/** Sant når adressen sier noe om fokus, også når det som står der er ugyldig. */
export function hasFocusQuery(hash: string): boolean {
  return queryOf(hash).has(FOCUS_PARAM)
}

/** Fokusvalget i adressen, eller null når det mangler eller ikke kan være en vei-id. */
export function parseFocusQuery(hash: string): FocusFilter | null {
  const query = queryOf(hash)
  const raw = query.get(FOCUS_PARAM)
  if (raw === null || !ID.test(raw)) return null
  return { pathway: raw, area: query.get(WIDEN_PARAM) === WIDEN_AREA }
}

/**
 * Adressen med fokusvalget byttet ut. Ruten foran «?» og de andre parametrene (ukevalget)
 * står urørt. Fokus står etter dem.
 */
export function withFocusQuery(hash: string, filter: FocusFilter | null): string {
  const at = hash.indexOf('?')
  const path = (at < 0 ? hash : hash.slice(0, at)) || '#/kart'
  const rest = queryOf(hash)
  rest.delete(FOCUS_PARAM)
  rest.delete(WIDEN_PARAM)
  if (filter) {
    rest.set(FOCUS_PARAM, filter.pathway)
    if (filter.area) rest.set(WIDEN_PARAM, WIDEN_AREA)
  }
  const query = queryText(rest)
  return query ? `${path}?${query}` : path
}

/* ---------- fremhevet tema ---------- */

// «Fremhev tema» i panelet «Lag» står i adressen til kartet, i samme stil som fokus:
//
//   ?tema=lipid       veiene i familien «lipid» er fremhevet (familie-id fra layout/world.yaml)
//
// Bare kartet har tema (usesFamilyQuery). Familiene er de fire som kan velges; «other» og
// alt annet gir ingen fremheving.

const FAMILY_PARAM = 'tema'

/** Familiene som kan fremheves. */
export const FAMILY_CHOICES = ['carb', 'energy', 'lipid', 'nitrogen', 'gene'] as const
export type FamilyChoice = (typeof FAMILY_CHOICES)[number]

/** Sant når temaet hører hjemme i adressen til ruten: bare kartet. */
export function usesFamilyQuery(route: Route): boolean {
  return route.view === 'map'
}

/** Sant når adressen sier noe om temaet, også når det som står der er ugyldig. */
export function hasFamilyQuery(hash: string): boolean {
  return queryOf(hash).has(FAMILY_PARAM)
}

/** Temaet i adressen, eller null når det mangler eller ikke er en familie som kan velges. */
export function parseFamilyQuery(hash: string): FamilyChoice | null {
  const raw = queryOf(hash).get(FAMILY_PARAM)
  return FAMILY_CHOICES.find((family) => family === raw) ?? null
}

/**
 * Adressen med temaet byttet ut. Ruten foran «?» og de andre parametrene står urørt. Temaet
 * står sist.
 */
export function withFamilyQuery(hash: string, family: FamilyChoice | null): string {
  const at = hash.indexOf('?')
  const path = (at < 0 ? hash : hash.slice(0, at)) || '#/kart'
  const rest = queryOf(hash)
  rest.delete(FAMILY_PARAM)
  if (family) rest.set(FAMILY_PARAM, family)
  const query = queryText(rest)
  return query ? `${path}?${query}` : path
}

/**
 * Adressen slik den skal stå for en rute med et tema: med temaet på kartet, og uten ellers
 * (banearket), der temaet ikke gjelder. Et ugyldig tema skrives bort.
 */
export function familyQueryFor(hash: string, route: Route, family: FamilyChoice | null): string {
  if (usesFamilyQuery(route)) return withFamilyQuery(hash, family)
  return hasFamilyQuery(hash) ? withFamilyQuery(hash, null) : hash
}

/* ---------- fremhevet vev ---------- */

// «Fremhev vev» i panelet «Lag» står i adressen til kartet, som temaet:
//
//   ?vev=erythrocyte  veiene som går i erytrocytten, er fremhevet
//
// Temaet og vevet utelukker hverandre. Står begge i adressen, gjelder temaet.

const TISSUE_PARAM = 'vev'

/** Vevene som kan fremheves (id-ene i content/tissue-activity/). */
export const TISSUE_CHOICES = [
  'liver',
  'skeletal-muscle',
  'adipose',
  'erythrocyte',
  'kidney',
  'small-intestine',
] as const
export type TissueChoice = (typeof TISSUE_CHOICES)[number]

/** Sant når adressen sier noe om vevet, også når det som står der er ugyldig. */
export function hasTissueQuery(hash: string): boolean {
  return queryOf(hash).has(TISSUE_PARAM)
}

/** Vevet i adressen, eller null når det mangler, er ukjent eller et tema gjelder i stedet. */
export function parseTissueQuery(hash: string): TissueChoice | null {
  if (parseFamilyQuery(hash) !== null) return null
  const raw = queryOf(hash).get(TISSUE_PARAM)
  return TISSUE_CHOICES.find((tissue) => tissue === raw) ?? null
}

/**
 * Adressen slik den skal stå for en rute med et vev: med vevet på kartet, og uten ellers. Et
 * ugyldig vev skrives bort. Ruten og de andre parametrene står urørt.
 */
export function tissueQueryFor(hash: string, route: Route, tissue: TissueChoice | null): string {
  const wanted = route.view === 'map' ? tissue : null
  if (wanted === null && !hasTissueQuery(hash)) return hash
  const at = hash.indexOf('?')
  const path = (at < 0 ? hash : hash.slice(0, at)) || '#/kart'
  const rest = queryOf(hash)
  rest.delete(TISSUE_PARAM)
  if (wanted) rest.set(TISSUE_PARAM, wanted)
  const query = queryText(rest)
  return query ? `${path}?${query}` : path
}

/* ---------- reisen ---------- */

// «Følg et molekyl» står i adressen til kartet, i samme stil som fokus og tema:
//
//   ?reise=glucose&steg=pfk1&valg=oxygen:aerobic,shuttle:g3p,shuttle-steps&spor=1
//
// `steg` er trinnets id (reaksjons-id-en eller trinnets egen id), ikke et nummer, så en lenke
// overlever at reisen endres. Et trinn i en vei som vises steg for steg, har id-en
// «<veitrinnet>/<reaksjonen>» (shuttle-run/malate-dehydrogenase). `valg` er valgene som er
// gjort, som «valg:alternativ», og brytere som er slått på (`expand` i reisefilen), som bare
// id-en. `spor=1` er «Spør meg først». Om reisen, trinnet, valgene og bryterne finnes,
// avgjør reisen selv (src/store/journey.svelte.ts): her sjekkes bare at det kan være id-er.
// Bare kartet har reisen (usesJourneyQuery).

const JOURNEY_PARAM = 'reise'
const STEP_PARAM = 'steg'
const CHOICES_PARAM = 'valg'
const RECALL_PARAM = 'spor'

/** Et trinn: en id, eller «veitrinn/reaksjon» for et trinn i en vei vist steg for steg. */
const STEP_ID = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/

/**
 * Hvor man er i en reise: reisen, trinnet (null = første) og valgene som er gjort. `expand`
 * er bryterne som er slått på, `recall` «Spør meg først». Begge utelates når de er av.
 */
export interface JourneyQuery {
  id: string
  step: string | null
  choices: Record<string, string>
  expand?: readonly string[]
  recall?: boolean
}

/** Sant når reisen hører hjemme i adressen til ruten: bare kartet. */
export function usesJourneyQuery(route: Route): boolean {
  return route.view === 'map'
}

/** Sant når adressen sier noe om reisen, også når det som står der er ugyldig. */
export function hasJourneyQuery(hash: string): boolean {
  return queryOf(hash).has(JOURNEY_PARAM)
}

/**
 * Reisen i adressen, eller null når den mangler eller ikke kan være en id. Et trinn som
 * ikke kan være en id, gir første trinn. Valg og brytere som ikke kan være id-er, hoppes over.
 */
export function parseJourneyQuery(hash: string): JourneyQuery | null {
  const query = queryOf(hash)
  const id = query.get(JOURNEY_PARAM)
  if (id === null || !ID.test(id)) return null
  const step = query.get(STEP_PARAM)
  const choices: Record<string, string> = {}
  const expand: string[] = []
  for (const pair of (query.get(CHOICES_PARAM) ?? '').split(',')) {
    const [key, value, ...rest] = pair.split(':')
    if (rest.length > 0 || !key || !ID.test(key)) continue
    if (value === undefined) {
      if (!expand.includes(key)) expand.push(key)
    } else if (value && ID.test(value)) {
      choices[key] = value
    }
  }
  const out: JourneyQuery = {
    id,
    step: step !== null && STEP_ID.test(step) ? step : null,
    choices,
  }
  if (expand.length > 0) out.expand = expand
  if (query.get(RECALL_PARAM) === '1') out.recall = true
  return out
}

/** «oxygen:aerobic,shuttle:g3p» i den rekkefølgen valgene står. */
export function formatChoices(choices: Readonly<Record<string, string>>): string {
  return Object.entries(choices)
    .map(([key, value]) => `${key}:${value}`)
    .join(',')
}

/** Valgene og bryterne slik de står i `valg`: «oxygen:aerobic,shuttle:g3p,shuttle-steps». */
export function formatChoiceParam(
  choices: Readonly<Record<string, string>>,
  expand: readonly string[] = [],
): string {
  return [formatChoices(choices), ...expand].filter((part) => part !== '').join(',')
}

/**
 * Adressen med reisen byttet ut. Ruten foran «?» og de andre parametrene står urørt.
 * Reisen står sist.
 */
export function withJourneyQuery(hash: string, journey: JourneyQuery | null): string {
  const at = hash.indexOf('?')
  const path = (at < 0 ? hash : hash.slice(0, at)) || '#/kart'
  const rest = queryOf(hash)
  rest.delete(JOURNEY_PARAM)
  rest.delete(STEP_PARAM)
  rest.delete(CHOICES_PARAM)
  rest.delete(RECALL_PARAM)
  if (journey) {
    rest.set(JOURNEY_PARAM, journey.id)
    if (journey.step) rest.set(STEP_PARAM, journey.step)
    const choices = formatChoiceParam(journey.choices, journey.expand)
    if (choices) rest.set(CHOICES_PARAM, choices)
    if (journey.recall) rest.set(RECALL_PARAM, '1')
  }
  const query = queryText(rest)
  return query ? `${path}?${query}` : path
}

/**
 * Adressen slik den skal stå for en rute med en reise: med reisen på kartet, og uten
 * ellers (banearket, «Øv»), der den ikke gjelder.
 */
export function journeyQueryFor(hash: string, route: Route, journey: JourneyQuery | null): string {
  if (usesJourneyQuery(route)) return withJourneyQuery(hash, journey)
  return hasJourneyQuery(hash) ? withJourneyQuery(hash, null) : hash
}

/** Sant når to posisjoner i en reise er like. */
export function sameJourneyQuery(a: JourneyQuery | null, b: JourneyQuery | null): boolean {
  if (a === null || b === null) return a === b
  return (
    a.id === b.id &&
    a.step === b.step &&
    formatChoiceParam(a.choices, a.expand) === formatChoiceParam(b.choices, b.expand) &&
    !!a.recall === !!b.recall
  )
}

/**
 * Adressen en gammel eller ukjent adresse under #/ov skal sendes videre til (#/ov, uten
 * parametre), eller null når adressen allerede er riktig. «#/ov/kort» → «#/ov».
 */
export function quizRedirect(hash: string): string | null {
  const route = parseHash(hash)
  if (route.view !== 'quiz') return null
  return hash.replace(/^#/, '') === '/ov' ? null : '#/ov'
}
