// Det økten i kartet trenger å vite om innholdet, hentet ut av grafen og katalogen
// (ingen fagstoff i koden): navnene som rettes, kilden og første punkt fra «Kjernen» til
// tilbakemeldingen, linjen om eksamensspørsmål og veiene masken gjelder.
import type { MapLayout } from '../derive/layout'
import type { Graph } from '../model/graph'
import type { Review, SourceRef } from '../model/schema'
import type { EntityRef } from '../store/app.svelte'
import { inPensum } from './areas'
import type { Catalog } from './catalog'
import type { NameTarget } from './nameCheck'
import type { Area, Question } from './schema'
import type { AreaStair, StairTask } from './stair'

/** Målet på kartet for en oppgave i trinn 2: trinnet for et enzym, stasjonen for et stoff. */
export function refOf(task: Pick<StairTask, 'key' | 'targetId' | 'reactionId'>): EntityRef | null {
  if (!task.targetId) return null
  if (task.key.includes(':enzyme:')) {
    return task.reactionId ? { kind: 'reaction', id: task.reactionId } : null
  }
  return { kind: 'metabolite', id: task.targetId }
}

/**
 * Stasjonen for et stoff i temaet: første node med stoffet som en av temaets veier plasserer
 * (veienes rekkefølge), ellers første node med stoffet. Undefined uten stasjon.
 */
export function stationIn(
  map: Pick<MapLayout, 'nodes'>,
  metabolite: string,
  theme: readonly string[],
): string | undefined {
  const nodes = [...map.nodes.values()].filter((node) => node.metabolite === metabolite)
  for (const pathway of theme) {
    const found = nodes.find((node) => node.owner === pathway)
    if (found) return found.key
  }
  return nodes[0]?.key
}

/** Navnegruppen målet står i på kartet (det `app.reveal` fyller inn). */
export function groupOf(task: Pick<StairTask, 'key'>): 'enzymes' | 'metabolites' {
  return task.key.includes(':enzyme:') ? 'enzymes' : 'metabolites'
}

/**
 * Navnene i trinn 2 for et tema: ett mål per oppgave (runde A, B og C), med isoenzymene og
 * trinnummeret på kartet (`stepNumbers`: reaksjons-id → nummeret kartet viser).
 */
export function nameTargets(
  graph: Graph,
  stair: AreaStair,
  stepNumbers: ReadonlyMap<string, number>,
): Map<string, NameTarget> {
  const out = new Map<string, NameTarget>()
  const step = stair.steps[1]
  const tasks = [...(step.rounds.A ?? []), ...(step.rounds.B ?? []), ...(step.rounds.C ?? [])]
  for (const task of tasks) {
    if (out.has(task.key) || !task.targetId) continue
    if (task.key.includes(':enzyme:')) {
      const enzyme = graph.enzymes.get(task.targetId)
      if (!enzyme) continue
      const number = task.reactionId ? stepNumbers.get(task.reactionId) : undefined
      out.set(task.key, {
        key: task.key,
        target: 'enzyme',
        id: enzyme.id,
        name: enzyme.name,
        isozymes: enzyme.isozymes.map((isozyme) => isozyme.name),
        enzymeKind: enzyme.kind,
        ...(number !== undefined ? { step: number } : {}),
      })
    } else {
      const metabolite = graph.metabolites.get(task.targetId)
      if (!metabolite) continue
      out.set(task.key, {
        key: task.key,
        target: 'metabolite',
        id: metabolite.id,
        name: metabolite.name,
        isozymes: [],
      })
    }
  }
  return out
}

/**
 * Alle navnene i innholdet (enzymer og stoffer), til forvekslingen med noe utenfor temaet:
 * «glukose-1-fosfat» når målet er glukose-6-fosfat er et annet stoff, ikke en skrivefeil.
 */
export function allNameTargets(graph: Graph): NameTarget[] {
  const out: NameTarget[] = []
  for (const enzyme of graph.enzymes.values()) {
    out.push({
      key: `name:enzyme:${enzyme.id}`,
      target: 'enzyme',
      id: enzyme.id,
      name: enzyme.name,
      isozymes: enzyme.isozymes.map((isozyme) => isozyme.name),
      enzymeKind: enzyme.kind,
    })
  }
  for (const metabolite of graph.metabolites.values()) {
    out.push({
      key: `name:metabolite:${metabolite.id}`,
      target: 'metabolite',
      id: metabolite.id,
      name: metabolite.name,
      isozymes: [],
    })
  }
  return out
}

/**
 * «Forelesning «Glykolyse», moduluke 13, s. 16–17»: den første kilden med sted (`loc`),
 * ellers den første kilden. For et enzym leses trinnet først, så enzymet. Null uten kilde.
 */
export function sourceLine(
  graph: Graph,
  task: Pick<StairTask, 'key' | 'targetId' | 'reactionId'>,
): string | null {
  const reviews: Review[] = []
  if (task.key.includes(':enzyme:')) {
    const reaction = task.reactionId ? graph.reactions.get(task.reactionId) : undefined
    if (reaction) reviews.push(reaction.review)
    const enzyme = task.targetId ? graph.enzymes.get(task.targetId) : undefined
    if (enzyme) reviews.push(enzyme.review)
  } else {
    const metabolite = task.targetId ? graph.metabolites.get(task.targetId) : undefined
    if (metabolite) reviews.push(metabolite.review)
  }
  return sourceOf(graph, reviews)
}

/** Kildelinjen for innføringene, i rekkefølge (se sourceLine). Null uten kilde. */
export function sourceOf(graph: Graph, reviews: readonly Review[]): string | null {
  const refs = reviews.flatMap((review) => review.sources)
  const ref: SourceRef | undefined = refs.find((candidate) => candidate.loc) ?? refs[0]
  if (!ref) return null
  const source = graph.sources.get(ref.source)
  const title = (source?.short ?? source?.citation ?? ref.source).trim().replace(/[.\s]+$/, '')
  return ref.loc ? `${title}, ${ref.loc.replace(/[.\s]+$/, '')}` : title
}

/** Første punkt i «Kjernen» for trinnet et enzym står på (SPEC 2.3), eller null. */
export function mustKnowLine(
  graph: Graph,
  task: Pick<StairTask, 'key' | 'reactionId'>,
): string | null {
  if (!task.key.includes(':enzyme:') || !task.reactionId) return null
  return graph.reactions.get(task.reactionId)?.core.mustKnow[0] ?? null
}

/**
 * Spørsmålet som gir linjen «Brukes i et eksamensspørsmål (gjenganger, 4 vekttall).» når
 * trinnet står i `links.reactions` (SPEC 2.0). Gjengangere først, så flest vekttall.
 * Emnet vises aldri, fordi det kan røpe svaret.
 */
export function examQuestionFor(
  catalog: Pick<Catalog, 'questions'>,
  reactionId: string | undefined,
  uptoWeek: number | null,
): Pick<Question, 'askedRepeatedly' | 'points'> | null {
  if (!reactionId) return null
  const linked = catalog.questions.filter(
    (question) =>
      question.links.reactions.includes(reactionId) && inPensum(question.moduleWeek, uptoWeek),
  )
  const best = linked.sort(
    (a, b) => Number(b.askedRepeatedly) - Number(a.askedRepeatedly) || b.points - a.points,
  )[0]
  return best ? { askedRepeatedly: best.askedRepeatedly, points: best.points } : null
}

/** Temaets veier i pensum hittil som finnes i grafen: veiene masken gjelder. */
export function themePathways(
  graph: Graph,
  catalog: Pick<Catalog, 'index'>,
  area: Area,
  uptoWeek: number | null,
): string[] {
  return area.pathways.filter(
    (id) =>
      graph.pathways.has(id) &&
      inPensum(catalog.index.weekOfPathway.get(id) ?? area.moduleWeek, uptoWeek),
  )
}

/** Navnekortet trinn 2 henter frem ved feil navn (SPEC 2.7): `card:enzyme-of:<reaksjon>`. */
export function pullKeysFor(task: Pick<StairTask, 'key' | 'reactionId'>): string[] {
  return task.key.includes(':enzyme:') && task.reactionId
    ? [`card:enzyme-of:${task.reactionId}`]
    : []
}

/**
 * Setningene i et notat fra innholdet som sier at noe ikke er fra forelesningen («Ikke fra
 * forelesning: at hormonstyringen er satt til lever, …»). Teksten er innholdets egen og
 * vises med merket «tillegg» ved fasiten den kan gjelde (CLAUDE.md: «Merk det som tillegg»).
 * En setning slutter ved punktum (eller ? !) fulgt av stor bokstav eller slutten av notatet,
 * så «s. 17» ikke kutter den.
 *
 * Bare hele setninger: uttrykket må stå først i en setning (først i notatet, eller etter
 * punktum, ? eller !). Et sitat av uttrykket inne i en annen setning («… og merket viser
 * «Ikke fra forelesning».») er ikke et forbehold, og blir ikke et bruddstykke.
 */
export function notLecturedParts(note: string | undefined): string[] {
  if (!note) return []
  const text = note.replace(/\s+/g, ' ').trim()
  return [
    ...text.matchAll(
      /(?<=^|[.!?]\s)Ikke fra forelesning\b(?!»)(?:.*?[.!?](?=\s+[\p{Lu}«(]|\s*$)|.*$)/gsu,
    ),
  ].map((match) => match[0])
}

/**
 * Ordene som viser at et forbehold handler om reguleringen (regulering, hormonstyring,
 * mekanisme, hemming, aktivering, induksjon …). Ordstammer i grensesnittet, ikke fagstoff:
 * de avgjør bare hvor et forbehold fra innholdet vises.
 */
const ABOUT_REGULATION =
  /regul|hormon|mekanism|allosteri|hemm|aktiver|induksjon|represjon|fosforyler|signal/iu

/**
 * Forbeholdene i et trinns notat som gjelder reguleringen (rader i «Hva skjer når» og
 * reguleringskortene): setningene med «Ikke fra forelesning» som handler om reguleringen
 * eller nevner en av regulatorene (`names`). Ordstammene er en grov gjetning på ordlyden, så
 * et forbehold som ikke treffer dem, faller ikke stille bort: da er `unclear` sant, og hele
 * notatet vises bak «Les mer» i stedet for et bruddstykke (det kan gjelde fasiten).
 */
export function regulationReservations(
  note: string | undefined,
  names: readonly string[] = [],
): { lines: string[]; unclear: boolean } {
  const lines: string[] = []
  let unclear = false
  for (const part of notLecturedParts(note)) {
    const named = names.some((name) => name.length >= 2 && mentionsName(part, name))
    if (ABOUT_REGULATION.test(part) || named) lines.push(part)
    else unclear = true
  }
  return { lines, unclear }
}

/** Sant når teksten nevner navnet som eget ord (store og små bokstaver likt). */
function mentionsName(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text)
}
