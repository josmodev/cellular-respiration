// Regnskapet for «Følg et molekyl»: rene funksjoner uten nettleser.
//
//   routeOf   reisen som en flat liste trinn for et sett valg
//   run       går gjennom trinnene og fører regnskapet
//   runChecks regner kontrollene i reisefilen på nytt (2, 10, 30, 32, 2 for glukose)
//
// Ingen tall skrives inn her, og ingen metabolitt-id er kjent for koden. Alt kommer fra
// reaksjonenes deltakere, reisefilen (hvilke stoffer som telles i hvilken rad) og
// forelesningens omregningstall i content/facts.yaml.
//
// To ting holdes rede på mens trinnene kjøres:
//
//   - mengder per stoff og kompartment («nadh@cytosol», «nadh@matrix», «fadh2@imm»),
//     startet med molekylet reisen følger.
//   - bassenget: hovedstoffene i omløp, summert over kompartmentene.
//
// Et reaksjonstrinn går `bassenget[hovedsubstratet] / koeffisienten` ganger. Det er derfor
// det blir to av alt fra trinn 6 i glykolysen: aldolase etterlater 1 DHAP og 1 G3P,
// triosefosfatisomerase gjør DHAP til G3P, og GAPDH finner da 2 G3P i bassenget.
//
// Et `pathway`-trinn (skyttelen) kjører hele veien én gang per bærer i `per`. Kjedetrinn
// (`account: false`) fører ingenting. `settle` gjør bærerne om til ATP med
// omregningstallene.
//
// Hvor hver bærer kom fra («2 NADH fra glykolysen»), følges også: det en etappe med
// `source` danner, får den kilden. En skyttel uten egen kilde gir det den danner samme
// kilde som bærerne den tok imot.
import type { Graph } from '../model/graph'
import {
  choicesOf,
  factNumber,
  type Journey,
  type JourneyStage,
  type JourneyStep,
  type LedgerRow,
  type PathwayStep,
  stepId,
} from '../model/journey'
import type { Direction, Reaction } from '../model/schema'

/** Valgene studenten har gjort: { valg-id: alternativ-id }. */
export type Choices = Readonly<Record<string, string>>

const EPSILON = 1e-9

function round(value: number): number {
  const rounded = Math.round(value * 1e9) / 1e9
  return Math.abs(rounded) < EPSILON ? 0 : rounded
}

/* ---------- ruten ---------- */

/** Et trinn i en utvidet vei (skyttelen trinn for trinn). */
export interface SubStep {
  parent: PathwayStep
  pathway: string
  reaction: string
  dir: Direction
  /** Ganger trinnet går i veien (`times` i veien), per bærer. */
  times: number
  /** Første trinn i veien: her telles bærerne. */
  first: boolean
}

export interface RouteEntry {
  /** Trinnets id. Et trinn i en utvidet vei: «<veitrinnets id>/<reaksjons-id>». */
  id: string
  stage: JourneyStage
  /** Trinnet i reisefilen, eller null for et trinn i en utvidet vei. */
  step: JourneyStep | null
  sub: SubStep | null
  /** Sant når trinnet avhenger av et valg som ikke er gjort ennå (vises stiplet). */
  provisional: boolean
}

/** Valget som gjelder: det studenten har gjort, ellers `preset`, ellers det første. */
export function chosenOption(journey: Journey, choices: Choices, choiceId: string): string | null {
  const choice = choicesOf(journey).find((candidate) => candidate.id === choiceId)
  if (!choice) return null
  const made = choices[choiceId]
  if (made !== undefined && choice.options.some((option) => option.id === made)) return made
  return choice.preset ?? choice.options[0].id
}

/** Veien et `pathway`-trinn kjører med valgene som gjelder. */
export function pathwayOf(journey: Journey, choices: Choices, step: PathwayStep): string | null {
  const optionId = chosenOption(journey, choices, step.from)
  const choice = choicesOf(journey).find((candidate) => candidate.id === step.from)
  return choice?.options.find((option) => option.id === optionId)?.pathway ?? null
}

function made(journey: Journey, choices: Choices, choiceId: string): boolean {
  const value = choices[choiceId]
  return value !== undefined && chosenOption(journey, choices, choiceId) === value
}

/**
 * Reisen som en flat liste trinn. Etapper med `when` er med når valgene står slik. Et
 * valg som ikke er gjort, regnes med `preset` (eller det første alternativet), og
 * trinnene som avhenger av det, er `provisional`. Et `pathway`-trinn med bryteren sin i
 * `expand` byttes ut med veiens egne trinn.
 */
export function routeOf(
  graph: Graph,
  journey: Journey,
  choices: Choices = {},
  expand: ReadonlySet<string> = new Set(),
): RouteEntry[] {
  const out: RouteEntry[] = []
  for (const stage of journey.stages) {
    const when = Object.entries(stage.when ?? {})
    if (
      when.some(([choiceId, optionId]) => chosenOption(journey, choices, choiceId) !== optionId)
    ) {
      continue
    }
    const stageProvisional = when.some(([choiceId]) => !made(journey, choices, choiceId))
    for (const step of stage.steps) {
      if ('kind' in step && step.kind === 'pathway') {
        const provisional = stageProvisional || !made(journey, choices, step.from)
        const pathwayId = pathwayOf(journey, choices, step)
        const pathway = pathwayId ? graph.pathways.get(pathwayId) : undefined
        if (step.expand && expand.has(step.expand) && pathway) {
          pathway.steps.forEach((inner, index) => {
            out.push({
              id: `${step.id}/${inner.reaction}`,
              stage,
              step: null,
              sub: {
                parent: step,
                pathway: pathway.id,
                reaction: inner.reaction,
                dir: inner.dir,
                times: inner.times,
                first: index === 0,
              },
              provisional,
            })
          })
          continue
        }
        out.push({ id: step.id, stage, step, sub: null, provisional })
        continue
      }
      out.push({ id: stepId(step), stage, step, sub: null, provisional: stageProvisional })
    }
  }
  return out
}

/* ---------- regnskapet ---------- */

/** Et ledd i «Dette steget»: «+1 NADH × 2 = +2». */
export interface PostTerm {
  row: string
  metabolite: string
  compartment: string
  /** Per gang reaksjonen går (fortegn: + dannet, − brukt). */
  perRun: number
  times: number
  amount: number
}

/** En bærer gjort om til ATP: «8 NADH × 2,5 = +20». */
export interface CashTerm {
  /** Stoff og kompartment, f.eks. «nadh@matrix». */
  carrier: string
  metabolite: string
  compartment: string
  /** Hvor bærerne kom fra (etappens `source`). */
  source: string
  count: number
  /** Nøkkelen i reisens `rates`, og tallet den peker på. */
  rateKey: string
  rate: number
  amount: number
}

export interface StepRun {
  entry: RouteEntry
  /** Ganger reaksjonen går. 0 for trinn uten reaksjon. */
  times: number
  /** Kjedetrinn: hvor mange bærere (elektronpar) trinnet går for. Ellers null. */
  pairs: number | null
  /** Endringen i hver regnskapsrad. */
  delta: Record<string, number>
  terms: PostTerm[]
  cash: CashTerm[]
  /** Radene etter trinnet. */
  totals: Record<string, number>
  /** Mengdene etter trinnet, per stoff og kompartment (nuller fjernet). */
  amounts: Record<string, number>
  /** Hovedstoffene i bassenget etter trinnet (nuller fjernet). */
  pool: Record<string, number>
  /** «Verdt N ATP»: ATP så langt pluss de åpne bærerne regnet om. */
  worth: number
}

export interface JourneyRun {
  steps: StepRun[]
  /** Radene til slutt. */
  totals: Record<string, number>
  /** Trinn som skulle gått, men ikke fant noe hovedsubstrat i bassenget. */
  stalled: string[]
}

/** Omregningstallene fra content/facts.yaml: nøkkel i `rates` → tall. */
export function ratesOf(graph: Graph, journey: Journey): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [key, factId] of Object.entries(journey.rates)) {
    const value = factNumber(graph.facts.get(factId)?.value)
    if (value !== null) out[key] = value
  }
  return out
}

function keyOf(metabolite: string, compartment: string): string {
  return `${metabolite}@${compartment}`
}

function splitKey(key: string): [string, string | null] {
  const at = key.indexOf('@')
  return at < 0 ? [key, null] : [key.slice(0, at), key.slice(at + 1)]
}

/** Sant når nøkkelen «nadh@matrix» passer mønsteret «nadh@matrix» eller «nadh». */
function matches(key: string, pattern: string): boolean {
  const [m, c] = splitKey(pattern)
  const [km, kc] = splitKey(key)
  return km === m && (c === null || kc === c)
}

class Books {
  readonly amounts = new Map<string, number>()
  /** Nøkkel → kilde → antall, i den rekkefølgen kildene kom. */
  readonly sources = new Map<string, Map<string, number>>()
  /** Hovedstoffene (rolle `main`) som har vært med. */
  readonly mains = new Set<string>()

  post(key: string, delta: number, source: string | Map<string, number>): void {
    this.amounts.set(key, round((this.amounts.get(key) ?? 0) + delta))
    let bySource = this.sources.get(key)
    if (!bySource) this.sources.set(key, (bySource = new Map()))
    if (delta > 0) {
      if (typeof source === 'string') {
        bySource.set(source, round((bySource.get(source) ?? 0) + delta))
      } else {
        const total = [...source.values()].reduce((a, b) => a + b, 0)
        for (const [name, share] of source) {
          bySource.set(name, round((bySource.get(name) ?? 0) + (delta * share) / total))
        }
      }
      return
    }
    // Forbruk tas fra kildene i den rekkefølgen de kom.
    let left = -delta
    for (const [name, count] of bySource) {
      if (left <= EPSILON) break
      const taken = Math.min(count, left)
      bySource.set(name, round(count - taken))
      left -= taken
    }
    for (const [name, count] of [...bySource]) if (count <= EPSILON) bySource.delete(name)
  }

  /** Summen av nøklene som passer mønsteret («nadh» gir alle kompartmentene). */
  count(pattern: string): number {
    let sum = 0
    for (const [key, value] of this.amounts) if (matches(key, pattern)) sum += value
    return round(sum)
  }

  /** Kildene til nøklene som passer mønsteret, slått sammen. */
  sourcesOf(pattern: string): Map<string, number> {
    const out = new Map<string, number>()
    for (const [key, bySource] of this.sources) {
      if (!matches(key, pattern)) continue
      for (const [name, count] of bySource) out.set(name, (out.get(name) ?? 0) + count)
    }
    return out
  }

  snapshot(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [key, value] of this.amounts) if (Math.abs(value) > EPSILON) out[key] = value
    return out
  }

  pool(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.mains) {
      const value = this.count(id)
      if (Math.abs(value) > EPSILON) out[id] = value
    }
    return out
  }
}

function rowOf(rows: readonly LedgerRow[], metabolite: string): LedgerRow | undefined {
  return rows.find((row) => row.from.includes(metabolite))
}

function totalsOf(books: Books, rows: readonly LedgerRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const row of rows) out[row.key] = round(row.from.reduce((s, m) => s + books.count(m), 0))
  return out
}

/** Hvor mange ganger en reaksjon går: bassenget av hovedsubstratet delt på koeffisienten. */
function timesFromPool(books: Books, reaction: Reaction, dir: Direction): number {
  const inSide = dir === 'forward' ? 'in' : 'out'
  for (const p of reaction.participants) {
    if (p.side !== inSide || p.role !== 'main') continue
    const pool = books.count(p.m)
    if (pool > EPSILON) return round(pool / p.n)
  }
  return 0
}

/**
 * Før en reaksjon `times` ganger. Hovedstoffene går inn i bassenget, alt annet bare i
 * mengdene. `source` er kilden det som dannes, får.
 */
function postReaction(
  books: Books,
  rows: readonly LedgerRow[],
  reaction: Reaction,
  dir: Direction,
  times: number,
  source: string | Map<string, number>,
  terms: PostTerm[],
): void {
  const sign = dir === 'forward' ? 1 : -1
  // Forbruk før tilvekst, så kildene til det som brukes, er tatt før noe nytt kommer til.
  const ordered = [...reaction.participants].sort(
    (a, b) => (a.side === 'in' ? -1 : 1) * sign - (b.side === 'in' ? -1 : 1) * sign,
  )
  for (const p of ordered) {
    const compartment = p.at ?? reaction.compartment
    const perRun = (p.side === 'out' ? p.n : -p.n) * sign
    const amount = round(perRun * times)
    if (p.role === 'main') books.mains.add(p.m)
    books.post(keyOf(p.m, compartment), amount, source)
    const row = rowOf(rows, p.m)
    if (row && amount !== 0) {
      terms.push({ row: row.key, metabolite: p.m, compartment, perRun, times, amount })
    }
  }
}

/** Mønsteret og tallet hver bærer gjøres om med: fra `settle`-trinnene i reisen. */
function settleRules(journey: Journey): { carrier: string; rate: string }[] {
  return journey.stages.flatMap((stage) =>
    stage.steps.flatMap((step) => ('settle' in step && step.settle ? step.settle : [])),
  )
}

/**
 * ATP per enhet av hver bærer reisen kan gjøre om: direkte fra `settle`, og for en
 * bærer en skyttel tar imot («nadh@cytosol»), verdien av det skyttelen gjør den om til.
 */
export function carrierValues(
  graph: Graph,
  journey: Journey,
  choices: Choices,
  rates: Record<string, number>,
): { pattern: string; value: number }[] {
  const direct = settleRules(journey)
    .filter((rule) => rates[rule.rate] !== undefined)
    .map((rule) => ({ pattern: rule.carrier, value: rates[rule.rate] }))
  const valueOf = (key: string) => direct.find((rule) => matches(key, rule.pattern))?.value ?? 0
  const out = [...direct]
  for (const stage of journey.stages) {
    for (const step of stage.steps) {
      if (!('kind' in step) || step.kind !== 'pathway') continue
      const pathway = graph.pathways.get(pathwayOf(journey, choices, step) ?? '')
      if (!pathway) continue
      // Veien kjørt for én bærer: det den danner, verdsatt med omregningstallene.
      const books = new Books()
      for (const inner of pathway.steps) {
        const reaction = graph.reactions.get(inner.reaction)
        if (reaction) postReaction(books, [], reaction, inner.dir, inner.times, 'x', [])
      }
      let value = 0
      for (const [key, amount] of Object.entries(books.snapshot())) {
        if (!matches(key, step.per)) value += amount * valueOf(key)
      }
      out.push({ pattern: step.per, value: round(value) })
    }
  }
  return out
}

function worthOf(
  books: Books,
  rows: readonly LedgerRow[],
  atpRow: string,
  values: readonly { pattern: string; value: number }[],
): number {
  let worth = totalsOf(books, rows)[atpRow] ?? 0
  for (const [key, amount] of Object.entries(books.snapshot())) {
    const rule = values.find((candidate) => matches(key, candidate.pattern))
    if (rule && amount > 0) worth += amount * rule.value
  }
  return round(worth)
}

/** ATP-raden: raden som telles i `checks` uten `row`, og som `settle` fører til. Den første. */
export function atpRowOf(journey: Journey): LedgerRow {
  return journey.ledger[0]
}

/**
 * Gå gjennom trinnene og før regnskapet. `choices` brukes til å verdsette åpne bærere
 * («Verdt N ATP»), med samme valg som `routeOf` fikk.
 */
export function run(
  graph: Graph,
  journey: Journey,
  route: readonly RouteEntry[],
  choices: Choices = {},
): JourneyRun {
  const rows = journey.ledger
  const atpRow = atpRowOf(journey)
  const rates = ratesOf(graph, journey)
  const values = carrierValues(graph, journey, choices, rates)
  const books = new Books()
  books.mains.add(journey.start.metabolite)
  books.post(keyOf(journey.start.metabolite, 'start'), journey.start.count, 'start')
  const steps: StepRun[] = []
  const stalled: string[] = []
  // Et utvidet veitrinn: bærerne telles ved første trinn og gjelder for resten.
  const expanded = new Map<string, { n: number; from: Map<string, number> }>()

  for (const entry of route) {
    const before = totalsOf(books, rows)
    const terms: PostTerm[] = []
    const cash: CashTerm[] = []
    let times = 0
    let pairs: number | null = null
    const ownSource = entry.stage.source

    if (entry.sub) {
      const sub = entry.sub
      let state = expanded.get(sub.parent.id)
      if (!state || sub.first) {
        state = { n: books.count(sub.parent.per), from: books.sourcesOf(sub.parent.per) }
        expanded.set(sub.parent.id, state)
      }
      const reaction = graph.reactions.get(sub.reaction)
      times = round(state.n * sub.times)
      if (reaction && times > 0) {
        postReaction(books, rows, reaction, sub.dir, times, ownSource ?? state.from, terms)
      }
    } else if (entry.step && 'reaction' in entry.step) {
      const step = entry.step
      const reaction = graph.reactions.get(step.reaction)
      if (reaction && step.account) {
        times = timesFromPool(books, reaction, 'forward')
        if (times === 0) stalled.push(entry.id)
        else
          postReaction(books, rows, reaction, 'forward', times, ownSource ?? entry.stage.id, terms)
      }
      if (step.per) pairs = round(step.per.reduce((sum, key) => sum + books.count(key), 0))
      for (const rule of step.settle ?? []) {
        const rate = rates[rule.rate]
        if (rate === undefined) continue
        for (const key of Object.keys(books.snapshot())) {
          if (!matches(key, rule.carrier)) continue
          const [metabolite, compartment] = splitKey(key)
          for (const [source, count] of [...(books.sources.get(key) ?? [])]) {
            if (count <= EPSILON) continue
            const amount = round(count * rate)
            books.post(key, -count, source)
            books.post(keyOf(atpRow.from[0], 'settle'), amount, source)
            cash.push({
              carrier: key,
              metabolite,
              compartment: compartment ?? '',
              source,
              count,
              rateKey: rule.rate,
              rate,
              amount,
            })
          }
        }
      }
    } else if (entry.step && entry.step.kind === 'pathway') {
      const step = entry.step
      const pathway = graph.pathways.get(pathwayOf(journey, choices, step) ?? '')
      const n = books.count(step.per)
      const from = books.sourcesOf(step.per)
      times = n
      for (const inner of pathway?.steps ?? []) {
        const reaction = graph.reactions.get(inner.reaction)
        if (reaction && n > 0) {
          postReaction(
            books,
            rows,
            reaction,
            inner.dir,
            round(n * inner.times),
            ownSource ?? from,
            terms,
          )
        }
      }
    }

    const totals = totalsOf(books, rows)
    const delta: Record<string, number> = {}
    for (const row of rows) delta[row.key] = round(totals[row.key] - before[row.key])
    steps.push({
      entry,
      times,
      pairs,
      delta,
      terms,
      cash,
      totals,
      amounts: books.snapshot(),
      pool: books.pool(),
      worth: worthOf(books, rows, atpRow.key, values),
    })
  }
  return { steps, totals: totalsOf(books, rows), stalled }
}

/* ---------- summen til slutt ---------- */

/** Et ledd i summen for ATP: direkte fra en etappe, eller en bærer gjort om. */
export interface AtpTerm {
  /** Ordet i tabellen («glykolysen», «PDH»). */
  source: string
  /** Stoffet som ga leddet (atp, gtp) eller bæreren som ble gjort om (nadh, ubiquinol). */
  metabolite: string
  amount: number
  /** Bare for en bærer gjort om. */
  cash?: CashTerm
}

/**
 * Leddene i ATP-summen i rekkefølge: først det etappene ga direkte (per etappe og stoff),
 * så bærerne som ble gjort om (per bærer og kilde). For glukose med
 * glyserol-3-fosfat-skyttelen: −2, 4, 2, 5, 15, 3, 3.
 */
export function atpTerms(journey: Journey, result: JourneyRun): AtpTerm[] {
  const atpRow = atpRowOf(journey)
  const direct: AtpTerm[] = []
  const byStage = new Map<string, Map<string, number>>()
  for (const step of result.steps) {
    for (const term of step.terms) {
      if (term.row !== atpRow.key) continue
      let perStage = byStage.get(step.entry.stage.id)
      if (!perStage) byStage.set(step.entry.stage.id, (perStage = new Map()))
      perStage.set(term.metabolite, (perStage.get(term.metabolite) ?? 0) + term.amount)
    }
  }
  for (const stage of journey.stages) {
    for (const [metabolite, amount] of byStage.get(stage.id) ?? []) {
      if (round(amount) !== 0) {
        direct.push({ source: stage.source ?? stage.title, metabolite, amount: round(amount) })
      }
    }
  }
  const cashed = result.steps.flatMap((step) =>
    step.cash.map((cash) => ({
      source: cash.source,
      metabolite: cash.metabolite,
      amount: cash.amount,
      cash,
    })),
  )
  return [...direct, ...cashed]
}

/* ---------- H⁺ per bærer ---------- */

/**
 * H⁺ hvert trinn i en vei flytter ut over membranen: deltakerne `metabolite` på
 * produktsiden i kompartmentet `to`. «Per NADH: 4 + 4 + 2 = 10 H⁺» er
 * `protonTerms(graph, 'oxphos', …)`.
 */
export function protonTerms(
  graph: Graph,
  pathwayId: string,
  pumped: { metabolite: string; to: string },
): { reaction: string; count: number }[] {
  const pathway = graph.pathways.get(pathwayId)
  if (!pathway) return []
  return pathway.steps.map((step) => {
    const reaction = graph.reactions.get(step.reaction)
    const out = step.dir === 'forward' ? 'out' : 'in'
    const count = (reaction?.participants ?? [])
      .filter((p) => p.m === pumped.metabolite && p.side === out && p.at === pumped.to)
      .reduce((sum, p) => sum + p.n * step.times, 0)
    return { reaction: step.reaction, count }
  })
}

/* ---------- kontrollene ---------- */

export interface CheckResult {
  id: string
  label: string
  expect: number
  value: number
  ok: boolean
}

/** Regn ut én kontroll i reisefilen. */
export function evaluateCheck(
  graph: Graph,
  journey: Journey,
  check: Journey['checks'][number],
): number {
  const atpRow = atpRowOf(journey)
  if (check.total) {
    const route = routeOf(graph, journey, check.total)
    return run(graph, journey, route, check.total).totals[check.row ?? atpRow.key]
  }
  // Over noen etapper: med valgene satt til det som gjør etappene til en del av reisen.
  const choices: Record<string, string> = {}
  for (const stage of journey.stages) {
    if (check.stages?.includes(stage.id)) Object.assign(choices, stage.when ?? {})
  }
  const result = run(graph, journey, routeOf(graph, journey, choices), choices)
  const inside = result.steps.filter((step) => check.stages?.includes(step.entry.stage.id))
  if (inside.length === 0) return Number.NaN
  const first = inside[0]
  const index = result.steps.indexOf(first)
  const before = index > 0 ? result.steps[index - 1] : null
  const last = inside[inside.length - 1]
  const startValue = check.worth
    ? (before?.worth ?? 0)
    : (before?.totals[check.row ?? atpRow.key] ?? 0)
  const endValue = check.worth ? last.worth : last.totals[check.row ?? atpRow.key]
  const rounds = check.perRound ? first.times || 1 : 1
  return round((endValue - startValue) / rounds)
}

export function runChecks(graph: Graph, journey: Journey): CheckResult[] {
  return journey.checks.map((check) => {
    const value = evaluateCheck(graph, journey, check)
    return {
      id: check.id,
      label: check.label,
      expect: check.expect,
      value,
      ok: Math.abs(value - check.expect) < 1e-6,
    }
  })
}

/* ---------- tekstene grensesnittet skriver ---------- */

const numberFormat = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 3 })

/** 2,5 med desimalkomma og ekte minustegn. */
export function formatAmount(value: number): string {
  return `${value < 0 ? '−' : ''}${numberFormat.format(Math.abs(value)).replace(/\s/g, ' ')}`
}

/** +2 eller −2. */
export function formatSigned(value: number): string {
  return `${value < 0 ? '−' : '+'}${numberFormat.format(Math.abs(value))}`
}

/** Kortnavnet på et stoff: forkortelsen (QH₂, CO₂) eller navnet (NADH, ATP). */
export function shortName(graph: Graph, metabolite: string): string {
  const name = graph.metabolites.get(metabolite)?.name
  return name?.abbr ?? name?.nb ?? metabolite
}

/** «+1 NADH × 2 = +2», eller «−1 ATP» når trinnet går én gang. */
export function postTermText(graph: Graph, term: PostTerm): string {
  const head = `${formatSigned(term.perRun)} ${shortName(graph, term.metabolite)}`
  return term.times === 1
    ? head
    : `${head} × ${formatAmount(term.times)} = ${formatSigned(term.amount)}`
}

/** «8 NADH × 2,5 = +20». */
export function cashTermText(graph: Graph, cash: CashTerm): string {
  return `${formatAmount(cash.count)} ${shortName(graph, cash.metabolite)} × ${formatAmount(cash.rate)} = ${formatSigned(cash.amount)}`
}

/** «30 = −2 + 4 + 2 + 5 + 15 + 3 + 3». */
export function sumText(total: number, amounts: readonly number[]): string {
  const parts = amounts.map((amount, i) =>
    i === 0 ? formatAmount(amount) : `${amount < 0 ? '−' : '+'} ${formatAmount(Math.abs(amount))}`,
  )
  return `${formatAmount(total)} = ${parts.join(' ')}`
}
