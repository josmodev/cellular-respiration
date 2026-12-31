// Trinn 3 «Forstå» på kartet (SPEC.md §2.4), som ren logikk. Ingen nettleser og ingen
// lagring: grensesnittet (src/quiz/ui/RegTask.svelte og CardTask.svelte) spør her.
//
//   Runde A  «Hva skjer når …» med nummererte ringer ved enzymene. Du velger tegn per ring.
//            Teller ikke.
//   Runde B  samme betingelse uten ringer. Du klikker enzymene som påvirkes og setter tegn.
//            Teller (`regitem:…`).
//   Runde C  kortene om regulering og egenskaper (`card:regulators:…` osv.). Teller.
//
// Oppgavene og fasiten kommer uendret fra regulation.ts (innføringene i content/reactions og
// `conditions`/`contested` i areas.yaml). Koden kjenner ingen biokjemi: «mengden enzym øker»
// velges av feltet `mechanism`, «tillegg» av `contested`, og hva kartet skjuler og avslører
// for et kort, av korttypen.
import { MECHANISM_LABELS, tissueLabel } from '../map/nb'
import { type Graph, pathwaySteps } from '../model/graph'
import type { Name, Regulation } from '../model/schema'
import type { EntityRef } from '../store/app.svelte'
import type { Card, CardKind } from './cards'
import type { AreaIndex } from './areas'
import type { Catalog } from './catalog'
import type { Question } from './schema'
import { maskKey, type MaskKey } from './mask'
import { examQuestionFor, regulationReservations, sourceOf } from './practiceContext'
import { displayName, PRACTICE_UI } from './practiceText'
import {
  conditionText,
  type Expected,
  type RegulationItem,
  type RegulationRow,
  regulationItemUpTo,
  scoreRow,
} from './regulation'
import { capitalize, joinList } from './text'

/** Tegnet studenten setter: + aktiveres, ⊣ hemmes, – påvirkes ikke. */
export type Sign = Expected

/** Høyst så mange oppgaver en feil i trinn 3 henter frem (SPEC 2.7). */
export const MAX_PULLED = 2

/** Kortene i trinn 3 runde C (SPEC 1.1). */
export const STEP3_CARD_KINDS: readonly CardKind[] = [
  'regulators',
  'rate-limiting',
  'irreversible',
  'phosphorylation',
  'cofactors',
  'vitamin',
]

/** Oppgaven slik den stilles i pensum hittil, eller null når den ikke finnes (lenger). */
export function regItemOf(
  catalog: Pick<Catalog, 'regulation'>,
  key: string,
  uptoWeek: number | null,
): RegulationItem | null {
  const item = catalog.regulation.find((candidate) => candidate.id === key)
  return item ? regulationItemUpTo(item, uptoWeek) : null
}

/** Radene med fasit (aktiveres eller hemmes). Distraktorene (`none`) er ikke med. */
export function targetRows(item: Pick<RegulationItem, 'rows'>): RegulationRow[] {
  return item.rows.filter((row) => row.expected !== 'none')
}

/**
 * Betingelsen som overskrift: ordlyden fra områdefilen (`conditions`), «Høyt forhold
 * ATP/ADP», «Høy konsentrasjon av sitrat», eller «Signal: glukagon» for et signal uten egen
 * ordlyd.
 */
export function conditionHeadline(
  item: Pick<RegulationItem, 'regulator' | 'condition' | 'pair' | 'text'>,
): string {
  if (item.condition === 'signal' && !item.text) {
    return PRACTICE_UI.signalCondition(item.regulator.name.nb)
  }
  return capitalize(conditionText(item))
}

/**
 * Spørsmålet som gir linjen «Brukes i et eksamensspørsmål» for oppgaven (SPEC 2.0): det
 * beste blant spørsmålene som lenker til en av radenes trinn (gjengangere først, så flest
 * vekttall). Emnet vises aldri.
 */
export function examQuestionForItem(
  catalog: Pick<Catalog, 'questions'>,
  item: Pick<RegulationItem, 'rows'>,
  uptoWeek: number | null,
): Pick<Question, 'askedRepeatedly' | 'points'> | null {
  let best: Pick<Question, 'askedRepeatedly' | 'points'> | null = null
  for (const row of targetRows(item)) {
    const found = examQuestionFor(catalog, row.reaction.id, uptoWeek)
    if (!found) continue
    if (
      !best ||
      Number(found.askedRepeatedly) - Number(best.askedRepeatedly) > 0 ||
      (found.askedRepeatedly === best.askedRepeatedly && found.points > best.points)
    ) {
      best = found
    }
  }
  return best
}

/* ---------- ringene i runde A ---------- */

export interface Ring {
  row: RegulationRow
  /** Nummeret i ringen, 1, 2, … i radenes rekkefølge. Null når enzymet ikke er tegnet. */
  number: number | null
}

/**
 * Ringene i runde A (SPEC 2.4): radene i oppgavens rekkefølge, nummerert der trinnet er
 * tegnet på kartet (`drawn`). Er et enzym tegnet to steder, brukes første plassering (kartet
 * har én kant per trinn). Rader uten ring står i linjen med «ikke tegnet på kartet».
 */
export function ringsOf(
  item: Pick<RegulationItem, 'rows'>,
  drawn: (reaction: string) => boolean,
): Ring[] {
  let next = 1
  return item.rows.map((row) => {
    if (!drawn(row.reaction.id)) return { row, number: null }
    const number = next
    next += 1
    return { row, number }
  })
}

/* ---------- retting ---------- */

export interface RowResult {
  row: RegulationRow
  /** Det studenten valgte. Null i runde B: enzymet er ikke klikket. */
  given: Sign | null
  /** Riktig (1) eller feil (0). Der kildene er uenige, er også «påvirkes ikke»/«ikke klikket» riktig. */
  ok: boolean
  /** Godtatt fordi raden står i `contested`, selv om svaret ikke er det innholdet sier. */
  accepted: boolean
}

/**
 * Det innholdet sier om regulatoren på et trinn utenfor oppgaven: trinnet hører til et annet
 * område (oppgavene lages per område), men har en innføring for regulatoren der.
 */
export interface Elsewhere {
  /** Fasiten der, eller null når innføringene er uenige. */
  expected: Sign | null
  /** Navnet på området trinnet hører til, eller null. */
  area: string | null
}

export interface Extra {
  reaction: string
  given: Sign
  /** Innholdet har en innføring for regulatoren på trinnet, i et annet område. */
  elsewhere?: Elsewhere
}

export interface Checked {
  rows: RowResult[]
  /** Klikket i runde B, men uten fasit i oppgaven: teller verken for eller mot. */
  extras: Extra[]
  /** Andelen riktige rader (0–1): dette lagres for `regitem` i runde B. */
  score: number
}

/**
 * Runde A: hver rad har fått et tegn (`answers`: reaksjons-id → tegn). Alle radene teller,
 * også distraktorene. Samme fasit som dagens «Hva skjer når» (`scoreRow`).
 */
export function checkRoundA(
  item: Pick<RegulationItem, 'rows'>,
  answers: Readonly<Record<string, Sign>>,
): Checked {
  const rows = item.rows.map((row): RowResult => {
    const given = answers[row.reaction.id] ?? null
    const ok = scoreRow(row, given ?? undefined) === 1
    return { row, given, ok, accepted: ok && given !== row.expected }
  })
  return { rows, extras: [], score: share(rows) }
}

/**
 * Runde B: studenten har klikket enzymer og satt tegn (`clicks`: reaksjons-id → tegn).
 * Radene med fasit rettes: riktig tegn ✓, ikke funnet ✗, feil tegn ✗. Der kildene er uenige
 * (`contested`), godtas også «ikke klikket». Et klikk uten fasit i oppgaven (også en
 * distraktor) teller verken for eller mot: siden påstår aldri «påvirkes ikke» i runde B.
 */
export function checkRoundB(
  item: Pick<RegulationItem, 'rows'>,
  clicks: Readonly<Record<string, Sign>>,
  elsewhere: (reaction: string) => Elsewhere | null = () => null,
): Checked {
  const targets = targetRows(item)
  const rows = targets.map((row): RowResult => {
    const given = clicks[row.reaction.id] ?? null
    const contested = row.contested !== undefined
    const ok = given === row.expected || (contested && (given === null || given === 'none'))
    return { row, given, ok, accepted: ok && given !== row.expected }
  })
  const known = new Set(targets.map((row) => row.reaction.id))
  const extras = Object.entries(clicks)
    .filter(([reaction]) => !known.has(reaction))
    .map(([reaction, given]): Extra => {
      const found = elsewhere(reaction)
      return found ? { reaction, given, elsewhere: found } : { reaction, given }
    })
  return { rows, extras, score: share(rows) }
}

/**
 * Slår opp regulatoren på et trinn i alle `regulation`-innføringene, ikke bare i oppgavens
 * rader (SPEC 2.4: siden påstår aldri «ingen innføring» når innholdet har en). Null når
 * trinnet ikke har noen innføring for regulatoren.
 */
export function regulationElsewhere(
  graph: Graph,
  index: Pick<AreaIndex, 'ofReaction'>,
  regulatorId: string,
  reactionId: string,
): Elsewhere | null {
  const entries = (graph.reactions.get(reactionId)?.regulation ?? []).filter(
    (entry) => entry.by === regulatorId,
  )
  if (entries.length === 0) return null
  const effects = new Set(entries.map((entry) => entry.effect))
  return {
    expected: effects.size === 1 ? entries[0].effect : null,
    area: index.ofReaction.get(reactionId)?.name.nb ?? null,
  }
}

function share(rows: readonly RowResult[]): number {
  return rows.length === 0 ? 0 : rows.filter((row) => row.ok).length / rows.length
}

/**
 * Det som lagres for runde B (SPEC 5.2): radresultatene (`reg:…`, til svake enzymer på
 * kartet) og oppgaven som helhet (`regitem:…`, andelen riktige rader).
 */
export function scoresOf(
  item: Pick<RegulationItem, 'id'>,
  checked: Checked,
): Record<string, number> {
  const scores: Record<string, number> = {}
  for (const result of checked.rows) scores[result.row.key] = result.ok ? 1 : 0
  scores[item.id] = checked.score
  return scores
}

/* ---------- «Hvorfor?» ---------- */

/**
 * Raden «Hvorfor?» spør om (SPEC 2.4): raden på et trinn merket `rate-limiting` eller
 * `committed`, ellers første rad med fasit. Rader der kildene er uenige (`contested`), tas
 * bare når oppgaven ikke har andre: begrunnelsen skal være forelesningens. Null uten rader
 * med fasit.
 */
export function whyRow(item: Pick<RegulationItem, 'rows'>): RegulationRow | null {
  const targets = targetRows(item)
  const settled = targets.filter((row) => row.contested === undefined)
  const rows = settled.length > 0 ? settled : targets
  const steering = rows.find(
    (row) =>
      row.reaction.flags.includes('rate-limiting') || row.reaction.flags.includes('committed'),
  )
  return steering ?? rows[0] ?? null
}

/* ---------- ordlyden ---------- */

/** Hva virkningen heter i tilbakemeldingen. */
export const EFFECT_WORDS: Record<Sign, string> = {
  activates: 'aktiveres',
  inhibits: 'hemmes',
  none: 'påvirkes ikke',
}

/** Tegnet ved enzymet og i knappene. */
export const SIGN_MARKS: Record<Sign, string> = {
  activates: '+',
  inhibits: '⊣',
  none: '–',
}

/** Tillegget for mekanismene som endrer mengden enzym (SPEC 2.4). Velges av `mechanism`. */
export const AMOUNT_WORDS: Partial<Record<Regulation['mechanism'], string>> = {
  induction: 'mengden enzym øker',
  repression: 'mengden enzym synker',
}

/**
 * Tilleggene for raden: «mengden enzym øker» for `induction`, «mengden enzym synker» for
 * `repression` (begge når innføringene har begge). Tom liste ellers.
 */
export function amountNotes(row: Pick<RegulationRow, 'entries'>): string[] {
  const out: string[] = []
  for (const mechanism of ['induction', 'repression'] as const) {
    const word = AMOUNT_WORDS[mechanism]
    if (word && row.entries.some((entry) => entry.mechanism === mechanism)) out.push(word)
  }
  return out
}

/** «hemmes (mengden enzym synker)»: fasiten for raden med tillegget fra mekanismen. */
export function expectedText(row: Pick<RegulationRow, 'expected' | 'entries'>): string {
  const notes = amountNotes(row)
  const word = EFFECT_WORDS[row.expected]
  return notes.length > 0 ? `${word} (${notes.join(', ')})` : word
}

/**
 * Navnet raden gjelder: isoformen når alle innføringene gjelder den (som `label` i
 * regulation.ts), ellers enzymet.
 */
export function rowName(row: Pick<RegulationRow, 'enzyme' | 'entries'>): Name {
  const ids = new Set(row.entries.map((entry) => entry.isozyme))
  const only = ids.size === 1 ? [...ids][0] : undefined
  const isozyme = only ? row.enzyme.isozymes.find((candidate) => candidate.id === only) : undefined
  return isozyme?.name ?? row.enzyme.name
}

/** Vevene raden gjelder i, som tekst («i lever»), eller tom tekst. */
export function tissuesText(row: Pick<RegulationRow, 'tissues'>): string {
  return row.tissues.length > 0 ? `i ${joinList(row.tissues.map(tissueLabel))}` : ''
}

export interface ExplanationLine {
  /** Mekanismen (og vevet), eller tom når notatet selv begynner med mekanismen. */
  head: string
  note: string
  via?: string
}

/** Forklaringen av fasiten for én rad: innføringene i innholdet (mekanisme, notat, kjede). */
export function explanationLines(row: Pick<RegulationRow, 'entries'>): ExplanationLine[] {
  return row.entries.map((entry) => {
    const where =
      entry.tissues && entry.tissues.length > 0
        ? `, ${joinList(entry.tissues.map(tissueLabel))}`
        : ''
    const label = MECHANISM_LABELS[entry.mechanism]
    const repeats = entry.note.toLocaleLowerCase('nb').startsWith(label.toLocaleLowerCase('nb'))
    return {
      head: repeats && !where ? '' : `${capitalize(label)}${where}`,
      note: entry.note,
      ...(entry.via ? { via: entry.via } : {}),
    }
  })
}

/**
 * Kilden til raden: trinnets kilder (den første med sted). Null uten kilde, og for en rad
 * uten innføring (en distraktor): trinnets kilde er ikke en kilde for «påvirkes ikke».
 */
export function rowSource(
  graph: Graph,
  row: Pick<RegulationRow, 'reaction'> & Partial<Pick<RegulationRow, 'entries'>>,
): string | null {
  if (row.entries && row.entries.length === 0) return null
  return sourceOf(graph, [row.reaction.review])
}

/**
 * Det innholdet selv sier ikke er fra forelesningen om trinnet raden gjelder (setningene med
 * «Ikke fra forelesning» i trinnets `review.note`): mekanismen, vevet og liknende står i
 * fasitlinjen, men forbeholdet står bare i notatet. Vises i forklaringen med merket
 * «tillegg». Tom liste for en distraktor.
 */
export function rowReservations(
  row: Pick<RegulationRow, 'reaction' | 'entries'>,
  names: readonly string[] = [],
): string[] {
  if (row.entries.length === 0) return []
  return regulationReservations(row.reaction.review.note, names).lines
}

/**
 * Hele notatet på trinnet raden gjelder, når et forbehold i det kanskje gjelder fasiten uten
 * at det kan avgjøres av teksten (se regulationReservations). Vises bak «Les mer», i stedet
 * for et bruddstykke. Null ellers, og for en distraktor.
 */
export function rowReservationNote(
  row: Pick<RegulationRow, 'reaction' | 'entries'>,
  names: readonly string[] = [],
): string | null {
  if (row.entries.length === 0) return null
  const note = row.reaction.review.note
  return note && regulationReservations(note, names).unclear ? note : null
}

/** Sant når notatet på raden sier at fasiten ikke står i forelesningen (ikke uenighet). */
export function notLectured(row: Pick<RegulationRow, 'contested'>): boolean {
  return row.contested?.startsWith('Ikke fra forelesning') ?? false
}

/* ---------- koblingen nedover (SPEC 2.7) ---------- */

/**
 * Reguleringskortene en feil i runde B henter frem: `card:regulators:<reaksjon>` for radene
 * som ble feil (ikke de godtatte), bare de som finnes (`exists`), høyst MAX_PULLED.
 */
export function pullKeysForRows(
  checked: Pick<Checked, 'rows'>,
  exists: (key: string) => boolean,
): string[] {
  const out: string[] = []
  for (const result of checked.rows) {
    if (result.ok) continue
    const key = `card:regulators:${result.row.reaction.id}`
    if (!out.includes(key) && exists(key)) out.push(key)
    if (out.length >= MAX_PULLED) break
  }
  return out
}

/* ---------- runde B: enzymene i temaet ---------- */

export interface EnzymeChoice {
  reaction: string
  enzyme: string
  /** Navnet i listen: enzymet, med trinnet når enzymet har flere trinn i temaet. */
  label: string
  sublabel?: string
}

/**
 * Enzymene i temaets veier, langs veiene (SPEC 2.4: listen på telefon i runde B). Ett valg
 * per trinn med enzym. Har et enzym flere trinn i temaet (PFK-2/FBPase-2), står trinnet under.
 */
export function enzymeChoices(graph: Graph, pathways: readonly string[]): EnzymeChoice[] {
  const steps: { reaction: string; enzyme: string; name: string; step: string }[] = []
  for (const pathway of pathways) {
    for (const step of pathwaySteps(graph, pathway)) {
      if (!step.enzyme || steps.some((entry) => entry.reaction === step.reaction.id)) continue
      steps.push({
        reaction: step.reaction.id,
        enzyme: step.enzyme.id,
        name: displayName(step.enzyme.name),
        step: step.reaction.name.nb,
      })
    }
  }
  return steps.map((entry) => {
    const shared = steps.filter((other) => other.enzyme === entry.enzyme).length > 1
    return {
      reaction: entry.reaction,
      enzyme: entry.enzyme,
      label: entry.name,
      ...(shared ? { sublabel: entry.step } : {}),
    }
  })
}

/** Er trinnet et trinn i en av temaets veier? */
export function inTheme(graph: Graph, pathways: readonly string[], reaction: string): boolean {
  return pathways.some((id) => graph.pathways.get(id)?.steps.some((s) => s.reaction === reaction))
}

/**
 * Trinnet et klikk på kartet gjelder (app.maskClick): en pil (reaksjon), eller et
 * enzymnavn ved pilen (`reaction` er da pilen navnet står ved). Et enzymnavn uten pil gir
 * enzymets første trinn i temaet. Null for et stoff, eller noe uten enzym.
 */
export function clickedReaction(
  graph: Graph,
  pathways: readonly string[],
  click: { kind: string | null; id: string; reaction?: string | undefined },
): string | null {
  if (click.kind === 'reaction') return graph.reactions.get(click.id)?.enzyme ? click.id : null
  if (click.kind !== 'enzyme') return null
  if (click.reaction && graph.reactions.get(click.reaction)?.enzyme === click.id) {
    return click.reaction
  }
  for (const pathway of pathways) {
    for (const step of pathwaySteps(graph, pathway)) {
      if (step.enzyme?.id === click.id) return step.reaction.id
    }
  }
  return null
}

/* ---------- runde C: kortene på kartet ---------- */

export interface Step3CardView {
  card: Card
  /** Det kartet markerer (og flyr til): trinnet eller veien. Null når kortet ikke har noe. */
  mark: EntityRef | null
  onMap: boolean
  /** Skjult i tillegg til trinnets maske til «Vis svar» (kofaktorbuen). */
  asked: MaskKey[]
  /** Avsløres ved «Vis svar»: merkene, fargen, reguleringen eller kofaktorbuen. */
  reveal: MaskKey[]
}

/**
 * Hva kartet gjør med et kort i runde C (tabellen i SPEC 2.4):
 *
 *   rate-limiting, irreversible   veien markert          merkene og fargen for trinnene
 *   regulators                    enzymet markert        reguleringen ved enzymet
 *   phosphorylation               veien markert          ingenting (kartet har ikke noe merke for det;
 *                                                        avvik fra tabellen i SPEC 2.4, se docs/prosjekt.md)
 *   cofactors, vitamin            trinnet markert,       kofaktorbuen
 *                                 kofaktorbuen skjult
 *
 * Kortene om veier har ingen reaksjon; da markeres veien. `drawn` sier om et trinn eller en
 * vei er tegnet på kartet.
 */
export function step3CardView(
  graph: Graph,
  card: Card,
  drawn: (ref: EntityRef) => boolean,
): Step3CardView {
  const reaction = card.reactionId ? graph.reactions.get(card.reactionId) : undefined
  const asked: MaskKey[] = []
  const reveal: MaskKey[] = []
  let mark: EntityRef | null = null
  const stepsOf = (pathway: string | undefined) =>
    pathway ? pathwaySteps(graph, pathway).map((step) => step.reaction.id) : []
  switch (card.kind) {
    case 'rate-limiting':
    case 'irreversible': {
      if (card.pathwayId) mark = { kind: 'pathway', id: card.pathwayId }
      const group = card.kind === 'rate-limiting' ? 'rate-limiting' : 'irreversible'
      for (const id of new Set(stepsOf(card.pathwayId))) reveal.push(maskKey(group, id))
      break
    }
    case 'phosphorylation':
      if (card.pathwayId) mark = { kind: 'pathway', id: card.pathwayId }
      break
    case 'regulators':
      if (reaction) {
        mark = { kind: 'reaction', id: reaction.id }
        reveal.push(maskKey('regulation', reaction.id))
        for (const by of new Set(reaction.regulation.map((entry) => entry.by))) {
          reveal.push(maskKey('metabolites', by), maskKey('structures', by))
        }
      }
      break
    case 'cofactors':
    case 'vitamin':
      if (reaction) {
        mark = { kind: 'reaction', id: reaction.id }
        asked.push(maskKey('cofactors', reaction.id))
        reveal.push(maskKey('cofactors', reaction.id))
      }
      break
    default:
      break
  }
  const onMap = mark !== null && drawn(mark)
  return { card, mark: onMap ? mark : null, onMap, asked, reveal }
}

/** Rekkefølgen på korttypene i runde C: reguleringen først, så merkene, så kofaktorene. */
export function step3CardRank(key: string): number {
  const kind = key.split(':')[1] ?? ''
  const at = (STEP3_CARD_KINDS as readonly string[]).indexOf(kind)
  return at < 0 ? STEP3_CARD_KINDS.length : at
}

/**
 * Søskenregelen (SPEC 5.2): har en reaksjon vært med i en `regitem`-oppgave i dag, vises
 * ikke `card:regulators:<reaksjon>` samme dag. Gir kortnøklene som hviler i dag.
 */
export function restingRegulatorCards(
  items: readonly Pick<RegulationItem, 'id' | 'rows'>[],
  answeredToday: (key: string) => boolean,
): Set<string> {
  const out = new Set<string>()
  for (const item of items) {
    if (!answeredToday(item.id)) continue
    for (const row of targetRows(item)) out.add(`card:regulators:${row.reaction.id}`)
  }
  return out
}
