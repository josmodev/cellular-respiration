// Eksamenssettene (content/questions/sets.yaml, SPEC 4.3, 6.2) som ren logikk. Tallene står i
// innholdet; her regnes bare det som utledes av dem. Mangler et tall, faller koden tilbake:
// ingen tid per vekttall, og jevn trekking i stedet for vekting.
//
// Et sett er en regel, ikke en liste. Spørsmålene trekkes fra trinn 4 i hvert tema i pensum
// hittil (trappen, stair.ts), så pensumvalget gjelder settene som alt annet:
//
//   repeated     alle gjengangere (`askedRepeatedly`), uten mål for vekttall
//   module-week  spørsmålene for uken: gjengangere først, så `exam-paraphrased`, så resten,
//                opp til målet
//   pensum       på tvers av temaene, vektet etter `weights` (jevnt uten vekter), opp til målet
//
// Innen hver gruppe kommer det du har øvd minst nylig, først, så et nytt sett ikke stiller de
// samme spørsmålene som forrige. Spørsmål som hviler (stikkordene vist for under tre dager
// siden, SPEC 5.3), er ikke med. Målet fylles med spørsmål som får plass: summen går aldri
// over målet, men kan bli litt under når ingen spørsmål passer i hullet.
import type { Catalog } from './catalog'
import { examResting, lastShownDay, questionKeyOf } from './examTask'
import type { Progress } from './progress'
import type { ExamSetRule, ExamSets, Question } from './schema'
import { isNeverAsked, type Stairs } from './stair'

/** Minutter per vekttall på eksamen, eller null når formatet ikke står i innholdet. */
export function minutesPerPoint(sets: Pick<ExamSets, 'examFormat'> | null): number | null {
  const format = sets?.examFormat
  return format ? format.minutes / format.totalPoints : null
}

/** Veiledende tid i hele minutter for så mange vekttall, eller null uten eksamensformat. */
export function guideMinutes(points: number, perPoint: number | null): number | null {
  return perPoint === null ? null : Math.round(points * perPoint)
}

/** Settet med id-en, eller undefined. */
export function findSet(sets: Pick<ExamSets, 'sets'> | null, id: string): ExamSetRule | undefined {
  return sets?.sets.find((rule) => rule.id === id)
}

/**
 * Andelen hvert tema skal ha når settet trekker vektet: område-id → andel (summen er 1).
 * Null når settet ikke har vekter, og da trekker det jevnt. Et tema som ikke står i listen,
 * har ingen vekt fra kilden og er ikke med i oppslaget.
 */
export function setWeights(rule: Pick<ExamSetRule, 'weights'>): ReadonlyMap<string, number> | null {
  const areas = rule.weights?.areas ?? []
  const total = areas.reduce((sum, weight) => sum + weight.points, 0)
  if (total <= 0) return null
  return new Map(areas.map((weight) => [weight.area, weight.points / total]))
}

/* ---------- trekningen ---------- */

/** Et spørsmål som kan komme i et sett. */
export interface SetCandidate {
  key: string
  question: Question
  areaId: string
  /** Plassen i trinn 4 i temaet (gjengangerne først), og temaets plass i trappen. */
  order: number
}

/**
 * Spørsmålene i trinn 4 i alle temaene i pensum hittil, i trappens rekkefølge (temaene etter
 * hverandre, gjengangerne først i hvert).
 */
export function setCandidates(
  stairs: Pick<Stairs, 'areas'>,
  catalog: Pick<Catalog, 'questions'>,
): SetCandidate[] {
  const byId = new Map(catalog.questions.map((question) => [question.id, question]))
  const out: SetCandidate[] = []
  for (const stair of stairs.areas) {
    for (const task of stair.steps[3].tasks) {
      const question = task.key.startsWith('q:') ? byId.get(task.key.slice(2)) : undefined
      if (question) out.push({ key: task.key, question, areaId: stair.area.id, order: out.length })
    }
  }
  return out
}

/** Spørsmålene filteret slipper gjennom (før hvile og mål). */
export function filterCandidates(
  rule: Pick<ExamSetRule, 'filter'>,
  candidates: readonly SetCandidate[],
): SetCandidate[] {
  const filter = rule.filter
  if (filter.kind === 'repeated') return candidates.filter((c) => c.question.askedRepeatedly)
  if (filter.kind === 'module-week') {
    return candidates.filter((c) => c.question.moduleWeek === filter.week)
  }
  return [...candidates]
}

/** Gjengangere (0), så `exam-paraphrased` (1), så resten (2), og til slutt det som aldri er spurt om. */
function priorityOf(question: Question): number {
  if (question.askedRepeatedly) return 0
  if (isNeverAsked(question)) return 3
  return question.origin === 'exam-paraphrased' ? 1 : 2
}

/**
 * Rekkefølgen trekningen går i: gruppen (se priorityOf), så det som er øvd minst nylig
 * (aldri øvd først), så trappens rekkefølge.
 */
export function rankCandidates(
  candidates: readonly SetCandidate[],
  progress: Pick<Progress, 'results'>,
): SetCandidate[] {
  const lastOf = (key: string) => lastShownDay(progress.results[key]) ?? ''
  return [...candidates].sort(
    (a, b) =>
      priorityOf(a.question) - priorityOf(b.question) ||
      lastOf(a.key).localeCompare(lastOf(b.key)) ||
      a.order - b.order,
  )
}

/** Fyll opp til målet i rekkefølgen: ta hvert spørsmål som får plass. */
function fillUpTo(ranked: readonly SetCandidate[], target: number, start = 0): SetCandidate[] {
  const out: SetCandidate[] = []
  let total = start
  for (const candidate of ranked) {
    if (total >= target) break
    if (total + candidate.question.points > target) continue
    out.push(candidate)
    total += candidate.question.points
  }
  return out
}

/**
 * Vektet trekning (Metabolismedelen): hvert tema har en kvote (andel × mål). Neste spørsmål tas
 * fra temaet som ligger lengst under kvoten sin og har et spørsmål som får plass (likt: størst
 * vekt, så trappens rekkefølge). Er det plass igjen når temaene med vekt ikke har flere
 * spørsmål som passer, fylles resten jevnt fra temaene uten vekt.
 */
function weightedFill(
  ranked: readonly SetCandidate[],
  weights: ReadonlyMap<string, number>,
  target: number,
): SetCandidate[] {
  const out: SetCandidate[] = []
  let total = 0
  const taken = new Map<string, number>()
  const left = new Map<string, SetCandidate[]>()
  const areaOrder: string[] = []
  for (const candidate of ranked) {
    if (!left.has(candidate.areaId)) {
      left.set(candidate.areaId, [])
      areaOrder.push(candidate.areaId)
    }
    left.get(candidate.areaId)?.push(candidate)
  }
  const pickFrom = (areas: readonly string[], share: (area: string) => number): boolean => {
    let best: { area: string; gap: number; share: number; at: number } | null = null
    areas.forEach((area, at) => {
      const fits = (left.get(area) ?? []).some((c) => total + c.question.points <= target)
      if (!fits) return
      const gap = share(area) * target - (taken.get(area) ?? 0)
      if (
        !best ||
        gap > best.gap + 1e-9 ||
        (Math.abs(gap - best.gap) <= 1e-9 && share(area) > best.share + 1e-9)
      ) {
        best = { area, gap, share: share(area), at }
      }
    })
    if (!best) return false
    const area = (best as { area: string }).area
    const pool = left.get(area) ?? []
    const index = pool.findIndex((c) => total + c.question.points <= target)
    const [candidate] = pool.splice(index, 1)
    out.push(candidate)
    total += candidate.question.points
    taken.set(area, (taken.get(area) ?? 0) + candidate.question.points)
    return true
  }
  const weighted = areaOrder.filter((area) => weights.has(area))
  while (total < target && pickFrom(weighted, (area) => weights.get(area) ?? 0)) {
    // tar ett spørsmål om gangen
  }
  const rest = areaOrder.filter((area) => !weights.has(area))
  while (total < target && pickFrom(rest, () => 1 / Math.max(1, rest.length))) {
    // fyller jevnt fra temaene uten vekt
  }
  return out
}

/** Et sett slik det ville blitt trukket nå. */
export interface SetPlan {
  rule: ExamSetRule
  /** Spørsmålene (`q:<id>`), i rekkefølgen de stilles. */
  keys: string[]
  /** Vekttallene i settet. */
  points: number
  /** Spørsmål filteret gir i pensum hittil (også de som hviler). */
  available: number
  /** Av dem som hviler nå (stikkordene vist for under tre dager siden). */
  resting: number
  /** Temaene i pensum hittil med spørsmål som ikke har vekt (bare vektede sett). */
  unweighted: string[]
}

/**
 * Settet trukket nå (SPEC 4.3): filteret over trinn 4 i pensum hittil, uten spørsmål som hviler,
 * opp til målet (`targetPoints`). Uten mål er alle med. Spørsmålene stilles tema for tema i
 * trappens rekkefølge, så settet går som et eksamenssett: beslektet stoff etter hverandre.
 */
export function planSet(
  rule: ExamSetRule,
  stairs: Pick<Stairs, 'areas'>,
  catalog: Pick<Catalog, 'questions'>,
  progress: Pick<Progress, 'results'>,
  now: Date,
): SetPlan {
  const filtered = filterCandidates(rule, setCandidates(stairs, catalog))
  const ready = filtered.filter((c) => !examResting(progress.results[c.key], now))
  const ranked = rankCandidates(ready, progress)
  const weights = rule.filter.kind === 'pensum' ? setWeights(rule) : null
  const target = rule.targetPoints
  let chosen: SetCandidate[]
  if (target === undefined) chosen = ranked
  else if (rule.filter.kind === 'pensum') {
    const even = new Map(
      [...new Set(ranked.map((c) => c.areaId))].map((area, _, all) => [area, 1 / all.length]),
    )
    chosen = weightedFill(ranked, weights ?? even, target)
  } else chosen = fillUpTo(ranked, target)
  const keys = [...chosen].sort((a, b) => a.order - b.order).map((c) => c.key)
  const areasWithQuestions = [...new Set(filtered.map((c) => c.areaId))]
  return {
    rule,
    keys,
    points: chosen.reduce((sum, c) => sum + c.question.points, 0),
    available: filtered.length,
    resting: filtered.length - ready.length,
    unweighted: weights ? areasWithQuestions.filter((area) => !weights.has(area)) : [],
  }
}

/** Vekttallene for spørsmålene (`q:<id>`) som finnes i katalogen. */
export function pointsOfKeys(catalog: Pick<Catalog, 'questions'>, keys: readonly string[]): number {
  const points = new Map(catalog.questions.map((q) => [questionKeyOf(q.id), q.points]))
  return keys.reduce((sum, key) => sum + (points.get(key) ?? 0), 0)
}
