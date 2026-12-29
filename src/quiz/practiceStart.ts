// Å starte en runde i trappen: oppgavene velges og ordnes (session.ts), og trinnverdien før
// runden huskes til oppsummeringen. Ren logikk, så den kan testes uten nettleser.
import { type Graph, pathwaySteps } from '../model/graph'
import { routeOf } from '../derive/journey'
import type { Journey } from '../model/journey'
import type { Catalog } from './catalog'
import type { Progress } from './progress'
import { dayKey, stairProgressOf } from './progress'
import { examExampleKey, planExamRound, pretestKey } from './examTask'
import { regItemOf, restingRegulatorCards, step3CardRank, targetRows } from './regTask'
import { isDue } from './scheduler'
import type { SetRun } from './setRun'
import { minutesPerPoint } from './sets'
import {
  type Intro,
  orderForSession,
  planCards,
  planRegRound,
  planRound,
  type Session,
  startSession,
} from './session'
import {
  type AreaStair,
  nextRound,
  type Round,
  stepStatus,
  type StairProgress,
  type Stairs,
  type StepNo,
  isNeverAsked,
} from './stair'
import { type ReviewOptions, type ReviewPlan, type ReviewState, stepOfKind } from './todayReview'

/** Trinnene som kan øves i kartet nå (Ø6: alle fire; trinn 4 i høyre panel). */
export const MAP_STEPS: readonly StepNo[] = [1, 2, 3, 4]

export function stairOfArea(stairs: Stairs, areaId: string): AreaStair | undefined {
  return stairs.areas.find((stair) => stair.area.id === areaId)
}

/** Runden som tilbys i trinn 2 for temaet (høyeste nådd, ellers A). */
export function offeredRound(progress: Progress, areaId: string, step: 2 | 3 = 2): Round {
  const stored = Object.hasOwn(progress.stairs, areaId) ? progress.stairs[areaId] : undefined
  return nextRound(step, stored?.round?.[step]) ?? 'A'
}

/** Trinnverdien nå (0–1) for et trinn i et tema. */
export function stepValue(stair: AreaStair, step: StepNo, progress: Progress, now: Date): number {
  const own = stairProgressOf(progress, stair.area.id)
  return stepStatus(stair.steps[step - 1], own, now, own.passed?.[step]).value
}

/**
 * En ny runde i trinn 2 for temaet, eller null når temaet ikke finnes i pensum hittil, eller
 * runden ikke har noen oppgaver.
 */
export function buildRound(
  stairs: Stairs,
  progress: Progress,
  areaId: string,
  round: Round,
  now: Date,
  seed: number,
): Session | null {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return null
  const step = stair.steps[1]
  const chunks = planRound(step, round, stairProgressOf(progress, areaId), now, seed)
  return startSession({
    areaId,
    step: 2,
    round,
    chunks,
    valueBefore: stepValue(stair, 2, progress, now),
    seed,
  })
}

/* ---------- trinn 1 ---------- */

/** Plass til nye kort i dag: `newPerDay` minus nye kort som alt er tatt i dag (som dagens kortside). */
export function newRoomToday(progress: Progress, now: Date): number {
  const taken = progress.days[dayKey(now)]?.newCards ?? 0
  return Math.max(0, progress.settings.newPerDay - taken)
}

/**
 * Første gang i temaet (SPEC 2.1): ingen oppgave i trappen er besvart eller planlagt, og
 * verken «Se veien først» eller forhåndstesten er gjort.
 */
export function isFirstVisit(stair: AreaStair, progress: Progress): boolean {
  const stored = Object.hasOwn(progress.stairs, stair.area.id)
    ? progress.stairs[stair.area.id]
    : undefined
  if (stored?.seen !== undefined || stored?.pretest !== undefined) return false
  return stair.steps.every((step) =>
    step.tasks.every(
      (task) =>
        !Object.hasOwn(progress.cards, task.key) &&
        (progress.results[task.key]?.history.length ?? 0) === 0,
    ),
  )
}

/**
 * En økt i trinn 1 for temaet, eller null når temaet ikke finnes i pensum hittil eller ikke
 * har noen navnekort. Har ingenting forfalt og dagens nye kort er tatt, er økten tom, og
 * oppsummeringen tilbyr flere nye (`extraNew`: så mange nye, utenom dagsgrensen).
 */
export function buildCardRound(
  stairs: Stairs,
  progress: Progress,
  areaId: string,
  now: Date,
  seed: number,
  options: { extraNew?: number; intro?: Intro | null } = {},
): Session | null {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return null
  const step = stair.steps[0]
  if (step.tasks.length === 0) return null
  const room = options.extraNew ?? newRoomToday(progress, now)
  const { keys } = planCards(step, stairProgressOf(progress, areaId), now, room)
  return startSession({
    areaId,
    step: 1,
    round: null,
    chunks: [{ keys, names: 'enzymes' }],
    valueBefore: stepValue(stair, 1, progress, now),
    seed,
    intro: options.intro ?? null,
    allowEmpty: true,
  })
}

/**
 * Nye kort i trinn 1 (eller trinn 3 runde C) som ikke er tatt ennå (oppsummeringen: «Ta N
 * nye til»).
 */
export function unseenCards(stair: AreaStair, progress: Progress, step: 1 | 3 = 1): number {
  const tasks = step === 1 ? stair.steps[0].tasks : (stair.steps[2].rounds.C ?? [])
  return tasks.filter((task) => !Object.hasOwn(progress.cards, task.key)).length
}

/* ---------- trinn 3 ---------- */

/** Første dag det løste eksempelet i et trinn ble vist (`stairs[tema].example`), eller undefined. */
export function exampleShownOn(
  progress: Progress,
  areaId: string,
  step: 3 | 4,
): string | undefined {
  const stored = Object.hasOwn(progress.stairs, areaId) ? progress.stairs[areaId] : undefined
  return stored?.example?.[step]
}

/**
 * Runden som tilbys i trinn 3 for temaet (SPEC 2.4, 2.6). Rundene tilbys i rekkefølge:
 * runde A til den er fullført, så B. Etter B tilbys den tellende runden som har noe å gjøre:
 * B når en «Hva skjer når»-oppgave har forfalt eller ikke er tatt, ellers C (kortene). En
 * runde uten oppgaver hoppes over.
 */
export function offeredStep3Round(stair: AreaStair, progress: Progress, now: Date): Round {
  const stored = Object.hasOwn(progress.stairs, stair.area.id)
    ? progress.stairs[stair.area.id]
    : undefined
  const reached = nextRound(3, stored?.round?.[3]) ?? 'A'
  const rounds = stair.steps[2].rounds
  const has = (round: Round) => (rounds[round]?.length ?? 0) > 0
  const pending = (round: Round) =>
    (rounds[round] ?? []).some((task) => {
      const state = Object.hasOwn(progress.cards, task.key) ? progress.cards[task.key] : undefined
      return !state || isDue(state, now)
    })
  if (reached === 'A' && has('A')) return 'A'
  if (reached !== 'C' && has('B')) return 'B'
  if (has('B') && pending('B')) return 'B'
  if (has('C')) return 'C'
  return has('B') ? 'B' : 'A'
}

/**
 * Oppgaven som vises løst første gang i trinn 3 (SPEC 2.4): den første i trinnets rekkefølge
 * som har en rad der kildene ikke er uenige, så eksempelet viser et vanlig svar med
 * begrunnelse. Har ingen oppgave det, den første.
 */
export function exampleTask(
  catalog: Pick<Catalog, 'regulation'>,
  tasks: readonly { key: string }[],
  uptoWeek: number | null,
): string | null {
  const settled = tasks.find((task) => {
    const item = regItemOf(catalog, task.key, uptoWeek)
    return item !== null && targetRows(item).some((row) => row.contested === undefined)
  })
  return (settled ?? tasks[0])?.key ?? null
}

/**
 * En ny runde i trinn 3 for temaet (SPEC 2.4), eller null når temaet ikke finnes i pensum
 * hittil eller runden ikke har noe å by på.
 *
 *   A og B  «Hva skjer når»: inntil SESSION_TASKS oppgaver, forfalte først. Første gang i
 *           trinnet (ingen `example` lagret) vises den første oppgaven løst før runden, og
 *           den stilles ikke den dagen (heller ikke i runde B etterpå).
 *   C       kortene om regulering og egenskaper, som trinn 1: forfalte først, så nye inntil
 *           dagens grense (`extraNew` utenom grensen). Søskenregelen (SPEC 5.2): et
 *           reguleringskort hviler den dagen trinnet var med i en `regitem`-oppgave.
 *           Har ingenting forfalt, er økten tom, og oppsummeringen tilbyr flere nye.
 */
export function buildStep3Round(
  stairs: Stairs,
  catalog: Pick<Catalog, 'regulation'>,
  progress: Progress,
  areaId: string,
  round: Round,
  now: Date,
  seed: number,
  options: { extraNew?: number } = {},
): Session | null {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return null
  const step = stair.steps[2]
  const own = stairProgressOf(progress, areaId)
  const valueBefore = stepValue(stair, 3, progress, now)
  if (round === 'C') {
    const tasks = step.rounds.C ?? []
    if (tasks.length === 0) return null
    const today = dayKey(now)
    const items = (step.rounds.B ?? []).flatMap((task) => {
      const item = catalog.regulation.find((candidate) => candidate.id === task.key)
      return item ? [item] : []
    })
    const skip = restingRegulatorCards(
      items,
      (key) => progress.results[key]?.history.some((attempt) => attempt.d === today) ?? false,
    )
    const room = options.extraNew ?? newRoomToday(progress, now)
    const { keys } = planCards(step, own, now, room, { tasks, rank: step3CardRank, skip })
    return startSession({
      areaId,
      step: 3,
      round: 'C',
      chunks: [{ keys, names: 'enzymes' }],
      valueBefore,
      seed,
      allowEmpty: true,
    })
  }
  const tasks = step.rounds[round] ?? []
  if (tasks.length === 0) return null
  const shownOn = exampleShownOn(progress, areaId, 3)
  const example = shownOn === undefined ? exampleTask(catalog, tasks, stairs.uptoWeek) : null
  // Eksempelet stilles ikke samme dag som fasiten ble vist, heller ikke i neste runde
  // (runde B teller): da ville det tellende forsøket bare vært å huske eksempelet.
  const exclude =
    example ?? (shownOn === dayKey(now) ? exampleTask(catalog, tasks, stairs.uptoWeek) : null)
  const keys = planRegRound(step, round, own, now, seed, exclude)
  return startSession({
    areaId,
    step: 3,
    round,
    chunks: [{ keys, names: 'enzymes' }],
    valueBefore,
    seed,
    intro: example ? { kind: 'example', key: example } : null,
    allowEmpty: example !== null,
  })
}

/** Kort i trinn 1 som har forfalt nå. */
export function dueCards(stair: AreaStair, progress: Progress, now: Date): number {
  const own = stairProgressOf(progress, stair.area.id)
  return planCards(stair.steps[0], own, now, 0).keys.length
}

/* ---------- første gang: se veien først ---------- */

/**
 * Etappen i en reise som dekker temaet (SPEC 2.1, 3.3): første trinn i reisens rute (med
 * valgene reisen har forhåndsvalgt) som står i en etappe for en av temaets veier. Utledes av
 * reisefilen (etappens `pathway`), og skrives ikke for hånd. Null uten en slik etappe.
 */
export function journeyStageFor(
  graph: Graph,
  journeys: readonly Journey[],
  pathways: readonly string[],
): { journey: string; step: string } | null {
  for (const def of journeys) {
    // En etappe med `practice: false` (lipolysen i fettreisen) kobles ikke til øvingen.
    const entry = routeOf(graph, def, {}).find(
      (candidate) =>
        candidate.stage.practice &&
        candidate.stage.pathway !== undefined &&
        pathways.includes(candidate.stage.pathway),
    )
    if (entry) return { journey: def.id, step: entry.id }
  }
  return null
}

/**
 * Veien turen går langs uten reise (SPEC 2.1): temaets hovedvei, den første av temaets veier
 * (i pensum hittil) som har et tegnet trinn. Null uten en slik vei.
 *
 * Bare hovedveien: temaets andre veier kan gå motsatt vei gjennom de samme trinnene, eller
 * være sideveier i et annet vev (Cori-syklusen i glukoneogenesen tar med glykolysens trinn i
 * muskel). Lagt etter hverandre ville de gitt en tur i feil retning med trinn som ikke hører
 * til veien.
 */
export function walkPathwayOf(
  graph: Graph,
  pathways: readonly string[],
  drawn: (reaction: string) => boolean,
): string | null {
  return (
    pathways.find((pathway) =>
      pathwaySteps(graph, pathway).some((step) => drawn(step.reaction.id)),
    ) ?? null
  )
}

/**
 * Turen langs veien uten reise (SPEC 2.1): trinnene i hovedveien (walkPathwayOf) i veiens
 * rekkefølge (`content/pathways`), hvert trinn én gang, bare de som er tegnet (`drawn`).
 * Linjen for hvert trinn er veiens retning (src/quiz/cardTask.ts, walkStopOf).
 */
export function walkStops(
  graph: Graph,
  pathways: readonly string[],
  drawn: (reaction: string) => boolean,
): string[] {
  const pathway = walkPathwayOf(graph, pathways, drawn)
  if (!pathway) return []
  const out: string[] = []
  for (const step of pathwaySteps(graph, pathway)) {
    const id = step.reaction.id
    if (!out.includes(id) && drawn(id)) out.push(id)
  }
  return out
}

/* ---------- trinn 4 ---------- */

/**
 * En økt i trinn 4 for temaet (SPEC 2.5), eller null når temaet ikke finnes i pensum hittil
 * eller ikke har noen spørsmål. Inntil EXAM_SESSION_QUESTIONS spørsmål (examTask.ts,
 * planExamRound). Første gang i trinnet (ingen `example[4]` lagret) vises ett spørsmål løst
 * før økten. Er alle spørsmålene i hvile (stikkordene vist for under tre dager siden), er
 * økten tom, og panelet sier når de kommer igjen.
 */
export function buildExamRound(
  stairs: Stairs,
  catalog: Pick<Catalog, 'questions'>,
  progress: Progress,
  areaId: string,
  now: Date,
  seed: number,
): Session | null {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return null
  const step = stair.steps[3]
  if (step.tasks.length === 0) return null
  const own = stairProgressOf(progress, areaId)
  const example =
    exampleShownOn(progress, areaId, 4) === undefined
      ? examExampleKey(catalog, step, own, now)
      : null
  const keys = planExamRound(step, own, now, seed, example)
  return startSession({
    areaId,
    step: 4,
    round: null,
    chunks: [{ keys, names: 'enzymes' }],
    valueBefore: stepValue(stair, 4, progress, now),
    seed,
    intro: example ? { kind: 'example', key: example, shown: 0 } : null,
    allowEmpty: true,
  })
}

/**
 * Forhåndstesten for temaet (SPEC 2.1, «Prøv et eksamensspørsmål først»): en økt i trinn 4
 * med bare forhåndstesten (ett spørsmål, uten oppgaver etter). Null når temaet ikke har noen
 * gjenganger i pensum hittil.
 */
export function buildPretest(
  stairs: Stairs,
  catalog: Pick<Catalog, 'questions'>,
  progress: Progress,
  areaId: string,
  now: Date,
  seed: number,
): Session | null {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return null
  const key = pretestKey(catalog, stair, stairProgressOf(progress, areaId))
  if (!key) return null
  return startSession({
    areaId,
    step: 4,
    round: null,
    chunks: [{ keys: [], names: 'enzymes' }],
    valueBefore: stepValue(stair, 4, progress, now),
    seed,
    intro: { kind: 'pretest', key },
    allowEmpty: true,
  })
}

/** Sant når «Prøv et eksamensspørsmål først» kan tilbys: temaet har en gjenganger, og testen er ikke tatt. */
export function pretestOffered(
  stairs: Stairs,
  catalog: Pick<Catalog, 'questions'>,
  progress: Progress,
  areaId: string,
): boolean {
  const stair = stairOfArea(stairs, areaId)
  if (!stair) return false
  const stored = Object.hasOwn(progress.stairs, areaId) ? progress.stairs[areaId] : undefined
  return (
    stored?.pretest === undefined &&
    pretestKey(catalog, stair, stairProgressOf(progress, areaId)) !== null
  )
}

/* ---------- dagens repetisjon og knutepunktene (SPEC 2.8, 5.3) ---------- */

/** Høyst så mange knutepunkter i én økt fra «På tvers» (designvalg: de tar ca. 90 s hver). */
export const HUB_SESSION_TASKS = 5

/**
 * Økten for én blokk i dagens repetisjon: én form fra ett tema, med de gitte nøklene. Navn
 * stilles i C-form (SPEC 2.3), «Hva skjer når» i B-form, kortene som i trinn 1 og trinn 3
 * runde C, spørsmålene i høyre panel, knutepunktene i helcellevisningen.
 */
export function buildReviewBlock(
  stairs: Stairs,
  progress: Progress,
  review: ReviewState,
  at: number,
  keys: readonly string[],
  now: Date,
  seed: number,
): Session | null {
  const block = review.blocks[at]
  if (!block || keys.length === 0) return null
  const { step, round } = stepOfKind(block.kind)
  const stair = block.areaId ? stairOfArea(stairs, block.areaId) : undefined
  const doneBefore = review.blocks.slice(0, at).reduce((sum, entry) => sum + entry.keys.length, 0)
  return startSession({
    areaId: block.areaId,
    step,
    round,
    chunks: [{ keys: [...keys], names: 'enzymes' }],
    valueBefore: stair && block.kind !== 'hub' ? stepValue(stair, step, progress, now) : 0,
    seed,
    review: { ...review, at, doneBefore },
    ...(block.kind === 'hub' ? { across: true as const } : {}),
  })
}

/**
 * Dagens repetisjon fra starten: første blokk i planen, eller null når ingenting er forfalt.
 * `returnTo`: temaet koblingen nedover i trinn 4 kom fra (oppsummeringen går tilbake dit).
 */
export function buildReview(
  stairs: Stairs,
  progress: Progress,
  plan: Pick<ReviewPlan, 'blocks'>,
  now: Date,
  seed: number,
  returnTo?: string,
): Session | null {
  if (plan.blocks.length === 0) return null
  const review: ReviewState = {
    blocks: plan.blocks,
    at: 0,
    total: plan.blocks.reduce((sum, block) => sum + block.keys.length, 0),
    doneBefore: 0,
    ...(returnTo ? { returnTo } : {}),
  }
  return buildReviewBlock(stairs, progress, review, 0, plan.blocks[0].keys, now, seed)
}

/**
 * Knutepunktene («På tvers», SPEC 2.8): forfalte først, så nye, så de svakeste, inntil
 * HUB_SESSION_TASKS. Null når det ikke finnes knutepunkter i pensum hittil.
 */
export function buildHubRound(
  stairs: Stairs,
  progress: Progress,
  now: Date,
  seed: number,
): Session | null {
  if (stairs.across.length === 0) return null
  const own: StairProgress = { results: progress.results, states: progress.cards, passed: {} }
  const keys = orderForSession(stairs.across, own, now, seed)
    .slice(0, HUB_SESSION_TASKS)
    .map((task) => task.key)
  return startSession({
    areaId: '',
    step: 1,
    round: null,
    chunks: [{ keys, names: 'enzymes' }],
    valueBefore: 0,
    seed,
    across: true,
  })
}

/**
 * Det dagens repetisjon trenger å vite om innholdet (src/quiz/todayReview.ts): vekttallet til
 * et spørsmål, minutter per vekttall fra eksamensformatet (content/questions/sets.yaml),
 * reaksjonene en «Hva skjer når»-oppgave gjelder (radene), og enzymet til en reaksjon
 * (søskenregelen). Uten eksamensformat i innholdet får spørsmål QUESTION_SECONDS_FALLBACK.
 */
export function reviewContext(
  graph: Graph,
  catalog: Pick<Catalog, 'questions' | 'regulation'> & Partial<Pick<Catalog, 'sets'>>,
  uptoWeek: number | null,
): Omit<ReviewOptions, 'minutes'> {
  const points = new Map(catalog.questions.map((question) => [`q:${question.id}`, question.points]))
  const never = new Set(catalog.questions.filter(isNeverAsked).map((q) => `q:${q.id}`))
  return {
    neverAsked: (key) => never.has(key),
    minutesPerPoint: minutesPerPoint(catalog.sets ?? null),
    pointsOf: (key) => points.get(key),
    reactionsOf: (task) => {
      if (task.family !== 'regitem') return task.reactionId ? [task.reactionId] : []
      const item = regItemOf(catalog, task.key, uptoWeek)
      return item ? targetRows(item).map((row) => row.reaction.id) : []
    },
    enzymeOfReaction: (reaction) => graph.reactions.get(reaction)?.enzyme ?? undefined,
  }
}

/* ---------- eksamenssettene (SPEC 4.3) ---------- */

/**
 * Økten for et eksamenssett: trinn 4 uten eget tema, med settet (`set`) som tilstand. Panelet
 * (SetPanel) leser bare settet; økten bærer det slik at pause, «Fortsett øvingen →» og masken
 * virker som for de andre øktene.
 */
export function buildSetSession(run: SetRun, seed: number): Session | null {
  const session = startSession({
    areaId: '',
    step: 4,
    round: null,
    chunks: [{ keys: [...run.keys], names: 'enzymes' }],
    valueBefore: 0,
    seed,
  })
  return session ? { ...session, set: run } : null
}
