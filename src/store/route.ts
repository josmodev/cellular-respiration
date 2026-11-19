// Hash-ruting. Rene funksjoner uten nettleseravhengighet, så de kan enhetstestes.
//
//   #/kart            kartet
//   #/r/<reaksjon>    kartet, med reaksjonen valgt og i fokus (delbar lenke)
//   #/ark             banearket for første aktive vei
//   #/ark/<vei>       banearket for én vei
//   #/kinetikk        kinetikkøvelsen (fanen «Øvelser»)
//   #/kinetikk/<fane> kinetikkøvelsen på fanen ovelser, lekeplass eller begreper
//   #/ov              «Øv»: oversikten «Hvor står jeg?»
//   #/ov/<fane>       «Øv» på fanen forklar, regulering, knutepunkter eller kort
//
// Alt annet (også tom hash) gir kartet. En eventuell «?...»-del ignoreres foreløpig.
//
// Står det noe etter #/r/ eller #/ark/ som ikke kan være en id, beholdes teksten i
// `invalid`, slik at appen kan si fra i stedet for å vise kartet uten forklaring.

/** Fanene i kinetikkvisningen, slik de står i adressen. */
export const KINETICS_TABS = ['ovelser', 'lekeplass', 'begreper'] as const
export type KineticsTab = (typeof KINETICS_TABS)[number]

/** Fanene i «Øv», slik de står i adressen. */
export const QUIZ_TABS = ['oversikt', 'forklar', 'regulering', 'knutepunkter', 'kort'] as const
export type QuizTab = (typeof QUIZ_TABS)[number]

export type Route =
  | { view: 'map'; reaction: string | null; invalid?: string }
  | { view: 'sheet'; pathway: string | null; invalid?: string }
  | { view: 'kinetics'; tab: KineticsTab; invalid?: string }
  | { view: 'quiz'; tab: QuizTab; invalid?: string }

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
  const [first, second] = path.split('/').filter((s) => s.length > 0)
  if (first === 'kinetikk') {
    const wanted = second ? decode(second) : null
    const tab = KINETICS_TABS.find((candidate) => candidate === wanted)
    const kinetics: Route = { view: 'kinetics', tab: tab ?? 'ovelser' }
    if (wanted !== null && !tab) kinetics.invalid = wanted
    return kinetics
  }
  if (first === 'ov') {
    const wanted = second ? decode(second) : null
    const tab = QUIZ_TABS.find((candidate) => candidate === wanted)
    const quiz: Route = { view: 'quiz', tab: tab ?? 'oversikt' }
    if (wanted !== null && !tab) quiz.invalid = wanted
    return quiz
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
  if (route.view === 'kinetics') {
    return route.tab === 'ovelser' ? '#/kinetikk' : `#/kinetikk/${route.tab}`
  }
  if (route.view === 'quiz') return route.tab === 'oversikt' ? '#/ov' : `#/ov/${route.tab}`
  if (route.view === 'sheet') return route.pathway ? `#/ark/${route.pathway}` : '#/ark'
  return route.reaction ? `#/r/${route.reaction}` : '#/kart'
}

export function sameRoute(a: Route, b: Route): boolean {
  return formatRoute(a) === formatRoute(b)
}
