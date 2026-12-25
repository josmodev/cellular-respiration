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
  hasLedger,
  type Journey,
  type JourneyInnerStep,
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
  /** Det reisefilen sier om trinnet (`inner` på veitrinnet), eller null. */
  inner: JourneyInnerStep | null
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

/** Veien et `pathway`-trinn kjører: den faste veien, ellers den valgene gir. */
export function pathwayOf(journey: Journey, choices: Choices, step: PathwayStep): string | null {
  if (step.pathway !== undefined) return step.pathway
  if (step.from === undefined) return null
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
        // Bare et veitrinn som avhenger av et valg (`from`), kan vente på valget. En fast vei
        // (`unfold`) står alltid steg for steg.
        const provisional =
          stageProvisional || (step.from !== undefined && !made(journey, choices, step.from))
        const pathwayId = pathwayOf(journey, choices, step)
        const pathway = pathwayId ? graph.pathways.get(pathwayId) : undefined
        const unfolded = step.unfold || (!!step.expand && expand.has(step.expand))
        if (unfolded && pathway) {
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
                inner: step.inner?.[inner.reaction] ?? null,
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
  /** Reaksjonen som førte leddet. */
  reaction: string
  metabolite: string
  compartment: string
  /** Per gang reaksjonen går, med radens fortegn (+ dannet, − brukt; omvendt for `minus`). */
  perRun: number
  times: number
  amount: number
  /**
   * Bare for et stoff som trekkes fra raden (`minus`, AMP i ATP-raden): radens første stoff,
   * som leddet skrives i («−1 ATP (AMP)»).
   */
  as?: string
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
  /**
   * Midt i en vei vist steg for steg (skyttelen): bærerne veien går for, som er underveis
   * og regnet med i `worth` med veiens verdi, men ikke står i cellene. Bare så lenge de
   * faktisk mangler i cellene: fra trinnet som tar dem (NADH i cytosol oksideres) til
   * trinnet som leverer nye (NADH i matriks, QH₂). `pathway` er veien de går gjennom.
   * Ellers null.
   */
  underway: { count: number; carrier: string; pathway: string } | null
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

/**
 * Kompartmentet ATP fra `settle` føres i («atp@settle»), så det kan skilles fra ATP dannet
 * i trinnene. Og kompartmentet startmolekylet står i før første trinn.
 */
export const SETTLED = 'settle'
const START = 'start'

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

/** Hva en enhet av stoffet teller i raden: +1 (`from`), −1 (`minus`) eller 0. */
export function weightIn(row: LedgerRow, metabolite: string): number {
  if (row.from.includes(metabolite)) return 1
  if (row.minus.some((entry) => entry.metabolite === metabolite)) return -1
  return 0
}

function rowOf(rows: readonly LedgerRow[], metabolite: string): LedgerRow | undefined {
  return rows.find((row) => weightIn(row, metabolite) !== 0)
}

function totalsOf(books: Books, rows: readonly LedgerRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const row of rows) {
    const ids = [...row.from, ...row.minus.map((entry) => entry.metabolite)]
    out[row.key] = round(ids.reduce((s, m) => s + weightIn(row, m) * books.count(m), 0))
  }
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
      const weight = weightIn(row, p.m)
      const term: PostTerm = {
        row: row.key,
        reaction: reaction.id,
        metabolite: p.m,
        compartment,
        perRun: perRun * weight,
        times,
        amount: round(amount * weight),
      }
      if (weight < 0) term.as = row.from[0]
      terms.push(term)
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
      // Bare en vei bærerne går gjennom før de gjøres om (skyttelen, `from`). Stoffet en fast
      // vei går for (acyl-CoA i β-oksidasjonen), er ingen bærer, og ville ellers fått en verdi.
      if (step.from === undefined) continue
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

/**
 * ATP-raden: raden som telles i `checks` uten `row`, og som `settle` fører til. Den første.
 * Finnes bare når reisen har et regnskap (hasLedger).
 */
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
  books.post(keyOf(journey.start.metabolite, START), journey.start.count, START)
  const steps: StepRun[] = []
  const stalled: string[] = []
  // Uten regnskap (fra gen til protein) går hvert trinn én gang, og ingenting føres.
  if (!hasLedger(journey)) {
    for (const entry of route) {
      steps.push({
        entry,
        times: reactionOf(entry) ? 1 : 0,
        pairs: null,
        delta: {},
        terms: [],
        cash: [],
        totals: {},
        amounts: {},
        pool: {},
        worth: 0,
        underway: null,
      })
    }
    return { steps, totals: {}, stalled }
  }
  // Et utvidet veitrinn: bærerne telles ved første trinn og gjelder for resten.
  // `start` er radene før veien begynte: det som mangler i bærerradene siden da, er underveis.
  const expanded = new Map<
    string,
    { n: number; from: Map<string, number>; start: Record<string, number> }
  >()
  // Radene som gjøres om til ATP (bærerne): de med et omregningstall.
  const carrierRows = rows.filter((row) => row.key in journey.rates)
  // «Verdt N ATP» før en utvidet vei begynte. Inne i veien er bærerne midt i skyttelen (G3P,
  // malat) ikke bærere ennå, så verdien står stille til veien er gått, som den gjør når veien
  // er ett trinn.
  const heldWorth = new Map<string, number>()

  route.forEach((entry, position) => {
    const before = totalsOf(books, rows)
    const terms: PostTerm[] = []
    const cash: CashTerm[] = []
    let times = 0
    let pairs: number | null = null
    const ownSource = entry.stage.source

    if (entry.sub) {
      const sub = entry.sub
      if (sub.parent.from !== undefined && (sub.first || !heldWorth.has(sub.parent.id))) {
        heldWorth.set(
          sub.parent.id,
          steps.at(-1)?.worth ?? worthOf(books, rows, atpRow.key, values),
        )
      }
      let state = expanded.get(sub.parent.id)
      if (!state || sub.first) {
        state = {
          n: books.count(sub.parent.per),
          from: books.sourcesOf(sub.parent.per),
          start: before,
        }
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
            books.post(keyOf(atpRow.from[0], SETTLED), amount, source)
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
    // Bare en vei med bærere (skyttelen, `from`) holder verdien til veien er gått. I en fast
    // vei (β-oksidasjonen) er det bærerne trinnene danner, og verdien regnes etter hvert trinn.
    const carrierWay = entry.sub !== null && entry.sub.parent.from !== undefined
    const inside =
      carrierWay &&
      entry.sub !== null &&
      route[position + 1]?.sub?.parent.id === entry.sub.parent.id
    // Bærerne som er tatt og ikke levert igjen: summen av bærerradene har gått ned siden veien
    // begynte (malat-aspartat trinn 1–2, glyserol-3-fosfat trinn 1).
    const state = entry.sub && carrierWay ? expanded.get(entry.sub.parent.id) : undefined
    const missing = state
      ? round(carrierRows.reduce((sum, row) => sum + state.start[row.key] - totals[row.key], 0))
      : 0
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
      worth:
        inside && entry.sub
          ? (heldWorth.get(entry.sub.parent.id) ?? 0)
          : worthOf(books, rows, atpRow.key, values),
      underway:
        entry.sub && missing > EPSILON
          ? { count: missing, carrier: entry.sub.parent.per, pathway: entry.sub.pathway }
          : null,
    })
  })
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
  /**
   * Enheten tallet står i: navnet på raden (`label`) når kontrollen gjelder en annen rad enn
   * ATP-raden («NADH i alt: 31 NADH»), ellers ATP-radens navn.
   */
  unit: string
  /** Fra kontrollen i reisefilen: false når tallet ikke står i forelesningene. */
  lecture?: boolean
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

/** Sant når kontrollen gjelder en annen rad enn ATP-raden (og ikke er regnet om til ATP). */
function otherRow(journey: Journey, check: Journey['checks'][number]): LedgerRow | null {
  if (check.worth || check.row === undefined || check.row === atpRowOf(journey).key) return null
  return journey.ledger.find((row) => row.key === check.row) ?? null
}

export function runChecks(graph: Graph, journey: Journey): CheckResult[] {
  if (!hasLedger(journey)) return []
  const atpLabel = atpRowOf(journey).label
  return journey.checks.map((check) => {
    const value = evaluateCheck(graph, journey, check)
    return {
      id: check.id,
      label: check.label,
      expect: check.expect,
      value,
      ok: Math.abs(value - check.expect) < 1e-6,
      unit: otherRow(journey, check)?.label ?? atpLabel,
      lecture: check.lecture,
    }
  })
}

/**
 * Om summen for hele reisen med disse valgene står i forelesningene: `lecture` på
 * kontrollen med samme valg (`total`), eller undefined når ingen kontroll sier noe. Med
 * `choiceId` og `optionId` gjelder det summen om det alternativet ble valgt. Valg som ikke
 * er gjort, regnes med det forhåndsvalgte.
 */
export function totalLecture(
  journey: Journey,
  choices: Choices,
  choiceId?: string,
  optionId?: string,
): boolean | undefined {
  const next: Choices = choiceId && optionId ? { ...choices, [choiceId]: optionId } : choices
  // Bare kontroller av ATP til slutt: «CO₂ per palmitat» sier ingenting om summen.
  const check = journey.checks.find(
    (candidate) =>
      candidate.total &&
      !otherRow(journey, candidate) &&
      Object.entries(candidate.total).every(
        ([key, value]) => chosenOption(journey, next, key) === value,
      ),
  )
  return check?.lecture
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

/**
 * Navnet regnskapet er «per»: stoffet i `start.as` («palmitat»), ellers startmolekylet
 * («glukose»).
 */
export function perNameOf(graph: Graph, journey: Journey): string {
  const id = journey.start.as ?? journey.start.metabolite
  return graph.metabolites.get(id)?.name.nb ?? id
}

/** Kortnavnet på et stoff: forkortelsen (QH₂, CO₂) eller navnet (NADH, ATP). */
export function shortName(graph: Graph, metabolite: string): string {
  const name = graph.metabolites.get(metabolite)?.name
  return name?.abbr ?? name?.nb ?? metabolite
}

/**
 * «+1 NADH × 2 = +2», eller «−1 ATP» når trinnet går én gang. Et stoff som trekkes fra
 * raden, skrives i radens stoff med sitt eget navn i parentes: «−1 ATP (AMP)». `where` står
 * etter navnet («i matriks»).
 */
export function postTermText(graph: Graph, term: PostTerm, where = ''): string {
  const name = term.as
    ? `${shortName(graph, term.as)} (${shortName(graph, term.metabolite)})`
    : shortName(graph, term.metabolite)
  const head = `${formatSigned(term.perRun)} ${name}${where}`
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

/* ---------- det reiseloggen viser ---------- */

/** Bærerne gjort om i ett trinn, slått sammen per stoff og kompartment: «8 NADH × 2,5 = +20». */
export function mergeCash(cash: readonly CashTerm[]): CashTerm[] {
  const out: CashTerm[] = []
  for (const term of cash) {
    const same = out.find((other) => other.carrier === term.carrier && other.rate === term.rate)
    if (same) {
      same.count = round(same.count + term.count)
      same.amount = round(same.amount + term.amount)
    } else {
      out.push({ ...term })
    }
  }
  return out
}

/** En del av tallet i en regnskapsrad: «2 GTP», «8 matriks», eller det ATP-syntasen ga. */
export interface SplitPart {
  /** Stoffet, når raden deles etter stoff (ATP og GTP, FADH₂ og QH₂). */
  metabolite: string | null
  /** Radens første stoff, når `metabolite` trekkes fra raden (`minus`): «−1 ATP (AMP)». */
  as?: string
  /** Kompartmentet, når raden deles etter kompartment (NADH i cytosol og i matriks). */
  compartment: string | null
  /** Sant for ATP fra bærerne som er gjort om (`settle`). */
  settled: boolean
  amount: number
}

/**
 * Småskriften under tallet i en regnskapsrad. En rad med flere stoffer deles etter stoff
 * (2 ATP + 2 GTP), og ATP fra `settle` står for seg. En rad med ett stoff deles etter
 * kompartment, men bare når stoffet er i mer enn ett kompartment et sted i reisen (NADH:
 * 2 cytosol · 8 matriks). Deler som er null, står ikke. Ellers er listen tom.
 */
export function rowSplit(
  journey: Journey,
  result: JourneyRun,
  step: StepRun,
  rowKey: string,
): SplitPart[] {
  const row = journey.ledger.find((candidate) => candidate.key === rowKey)
  if (!row) return []
  const entries = Object.entries(step.amounts)
    .map(([key, amount]) => ({ key, parts: splitKey(key), amount }))
    .filter(({ parts }) => weightIn(row, parts[0]) !== 0)
    .map((entry) => ({ ...entry, amount: entry.amount * weightIn(row, entry.parts[0]) }))
  const minus = (metabolite: string | null) =>
    metabolite !== null && row.minus.some((entry) => entry.metabolite === metabolite)
  const out: SplitPart[] = []
  const add = (part: Omit<SplitPart, 'amount'>, amount: number) => {
    const same = out.find(
      (other) =>
        other.metabolite === part.metabolite &&
        other.compartment === part.compartment &&
        other.settled === part.settled,
    )
    if (same) same.amount = round(same.amount + amount)
    else out.push({ ...part, amount: round(amount) })
  }
  if (row.from.length + row.minus.length > 1) {
    for (const { amount, parts } of entries) {
      const settled = parts[1] === SETTLED
      const part: Omit<SplitPart, 'amount'> = {
        metabolite: settled ? null : parts[0],
        compartment: null,
        settled,
      }
      if (minus(part.metabolite)) part.as = row.from[0]
      add(part, amount)
    }
    // Rekkefølgen i raden (ATP før GTP, så det som trekkes fra), og det som er gjort om sist.
    const order = [...row.from, ...row.minus.map((entry) => entry.metabolite)]
    out.sort(
      (a, b) =>
        Number(a.settled) - Number(b.settled) ||
        order.indexOf(a.metabolite ?? '') - order.indexOf(b.metabolite ?? ''),
    )
    const shown = out.filter((part) => part.amount !== 0)
    return shown.length > 1 ? shown : []
  }
  const places = new Set<string>()
  for (const later of result.steps) {
    for (const key of Object.keys(later.amounts)) {
      const [metabolite, compartment] = splitKey(key)
      if (metabolite === row.from[0] && compartment && compartment !== SETTLED) {
        places.add(compartment)
      }
    }
  }
  if (places.size < 2) return []
  for (const { amount, parts } of entries) {
    add({ metabolite: null, compartment: parts[1], settled: false }, amount)
  }
  // I rekkefølgen kompartmentene først dukker opp i reisen (cytosol før matriks).
  const order = [...places]
  return out
    .filter((part) => part.amount !== 0)
    .sort((a, b) => order.indexOf(a.compartment ?? '') - order.indexOf(b.compartment ?? ''))
}

/** Sant når raden har hatt bærere som er gjort om til ATP til og med dette trinnet. */
export function rowSettled(
  journey: Journey,
  result: JourneyRun,
  index: number,
  rowKey: string,
): boolean {
  const row = journey.ledger.find((candidate) => candidate.key === rowKey)
  if (!row) return false
  return result.steps
    .slice(0, index + 1)
    .some((step) => step.cash.some((cash) => row.from.includes(cash.metabolite)))
}

/**
 * Når et reaksjonstrinn gjør bassenget om fra ett til flere like molekyler: «× 2: to G3P i
 * omløp». Bare trinn som føres i regnskapet, så en hel vei (skyttelen) ikke regnes med. Et
 * trinn i en fast vei (β-oksidasjonen, `unfold`) regnes med: 8 acetyl-CoA etter siste tiolyse.
 */
export function doublingAt(
  result: JourneyRun,
  index: number,
): { metabolite: string; count: number } | null {
  const step = result.steps[index]
  const own = step?.entry.step
  const fixed = step?.entry.sub?.parent.unfold === true
  if (!step || (!fixed && (!own || !('reaction' in own) || !own.account))) return null
  const now = Object.entries(step.pool)
  if (now.length !== 1 || now[0][1] <= 1) return null
  const before = index > 0 ? Object.entries(result.steps[index - 1].pool) : []
  if (before.length === 1 && before[0][1] > 1) return null
  return { metabolite: now[0][0], count: now[0][1] }
}

/** «Verdt N ATP», og om noen åpne bærere er regnet med et valg som ikke er gjort ennå. */
export interface WorthNote {
  worth: number
  /** Sant når det finnes bærere som ennå ikke er gjort om. */
  open: boolean
  /** Valget og alternativet de er regnet med, når valget ikke er gjort. */
  provisional: { choice: string; option: string } | null
}

export function worthNote(
  graph: Graph,
  journey: Journey,
  choices: Choices,
  step: StepRun,
): WorthNote {
  const rates = ratesOf(graph, journey)
  const values = carrierValues(graph, journey, choices, rates)
  const open = Object.entries(step.amounts).filter(
    ([key, amount]) => amount > 0 && values.some((rule) => matches(key, rule.pattern)),
  )
  let provisional: WorthNote['provisional'] = null
  for (const stage of journey.stages) {
    for (const candidate of stage.steps) {
      if (!('kind' in candidate) || candidate.kind !== 'pathway') continue
      if (candidate.from === undefined) continue
      if (!open.some(([key]) => matches(key, candidate.per))) continue
      if (made(journey, choices, candidate.from)) continue
      const option = chosenOption(journey, choices, candidate.from)
      if (option) provisional = { choice: candidate.from, option }
    }
  }
  return { worth: step.worth, open: open.length > 0, provisional }
}

/** Ett ledd i «Vis regnestykket så langt»: «+1 × 2 GAPDH». */
export interface MathTerm {
  reaction: string
  metabolite: string
  perRun: number
  times: number
  amount: number
  /** Som i PostTerm: radens stoff, når stoffet trekkes fra raden. */
  as?: string
}

export interface MathStage {
  stage: JourneyStage
  rows: { row: LedgerRow; terms: MathTerm[]; sum: number }[]
}

/**
 * Regnestykket til og med trinnet `upto`: ett ledd per reaksjon og stoff med gangetallet,
 * gruppert etter etappe og rad, og bærerne som er gjort om.
 */
export function mathSoFar(
  journey: Journey,
  result: JourneyRun,
  upto: number,
): { stages: MathStage[]; cash: CashTerm[] } {
  const steps = result.steps.slice(0, Math.max(0, upto + 1))
  const stages: MathStage[] = []
  for (const stage of journey.stages) {
    const mine = steps.filter((step) => step.entry.stage.id === stage.id)
    const rows: MathStage['rows'] = []
    for (const row of journey.ledger) {
      const terms: MathTerm[] = []
      for (const step of mine) {
        for (const term of step.terms) {
          if (term.row !== row.key) continue
          const same = terms.find(
            (other) =>
              other.reaction === term.reaction &&
              other.metabolite === term.metabolite &&
              other.perRun === term.perRun &&
              other.times === term.times,
          )
          if (same) same.amount = round(same.amount + term.amount)
          else {
            const copy: MathTerm = {
              reaction: term.reaction,
              metabolite: term.metabolite,
              perRun: term.perRun,
              times: term.times,
              amount: term.amount,
            }
            if (term.as) copy.as = term.as
            terms.push(copy)
          }
        }
      }
      if (terms.length === 0) continue
      rows.push({ row, terms, sum: round(terms.reduce((sum, term) => sum + term.amount, 0)) })
    }
    if (rows.length > 0) stages.push({ stage, rows })
  }
  return { stages, cash: steps.flatMap((step) => step.cash) }
}

/** En rad i tabellen til slutt: hvor ATP kom fra. */
export interface SourceRow {
  kind: 'direct' | 'cash'
  /** Etappen (direkte) eller kilden bærerne kom fra («PDH», «sitronsyresyklusen»). */
  stage: JourneyStage | null
  source: string
  /** Stoffet som ga ATP (atp, gtp), eller bæreren som ble gjort om. */
  metabolite: string
  /** Direkte: leddene etappen førte (−1, −1). Bærere: antall og omregningstallet. */
  amounts: number[]
  count: number
  rate: number
  /** Veien bærerne gikk gjennom før de ble gjort om (skyttelen), eller null. */
  via: string | null
  amount: number
}

/**
 * Tabellen etter kilde: først det etappene ga direkte (én rad per etappe og stoff), så
 * bærerne som er gjort om, slått sammen per kilde og bærer. Summen av `amount` er ATP til
 * slutt.
 */
export function sourceRows(
  journey: Journey,
  result: JourneyRun,
  choices: Choices = {},
): SourceRow[] {
  const atpRow = atpRowOf(journey)
  const out: SourceRow[] = []
  for (const stage of journey.stages) {
    const byMetabolite = new Map<string, number[]>()
    for (const step of result.steps) {
      if (step.entry.stage.id !== stage.id) continue
      for (const term of step.terms) {
        if (term.row !== atpRow.key) continue
        const list = byMetabolite.get(term.metabolite) ?? []
        list.push(term.amount)
        byMetabolite.set(term.metabolite, list)
      }
    }
    for (const [metabolite, amounts] of byMetabolite) {
      const amount = round(amounts.reduce((a, b) => a + b, 0))
      if (amount === 0) continue
      out.push({
        kind: 'direct',
        stage,
        source: stage.source ?? stage.title,
        metabolite,
        amounts,
        count: 0,
        rate: 0,
        via: null,
        amount,
      })
    }
  }
  // Veien en bærer gikk gjennom før den ble gjort om: et veitrinn (skyttelen) som dannet
  // den av bærere fra en kilde («2 QH₂ fra glykolysen, via glyserol-3-fosfat-skyttelen»).
  const vias: { pathway: string; made: Set<string>; sources: Set<string> }[] = []
  for (const step of result.steps) {
    const owner = step.entry.step ?? step.entry.sub?.parent ?? null
    if (!owner || !('kind' in owner) || owner.kind !== 'pathway') continue
    const pathway = pathwayOfEntry(journey, choices, step.entry)
    if (!pathway) continue
    let via = vias.find((candidate) => candidate.pathway === pathway)
    if (!via) {
      const sources = new Set<string>()
      for (const earlier of result.steps) {
        if (earlier.entry.step === owner || earlier.entry.sub?.parent === owner) continue
        for (const term of earlier.terms) {
          if (term.amount > 0 && matches(keyOf(term.metabolite, term.compartment), owner.per)) {
            sources.add(earlier.entry.stage.source ?? earlier.entry.stage.title)
          }
        }
      }
      via = { pathway, made: new Set(), sources }
      vias.push(via)
    }
    for (const term of step.terms) {
      if (term.amount > 0) via.made.add(keyOf(term.metabolite, term.compartment))
    }
  }
  const viaOf = (cash: CashTerm): string | null =>
    vias.find((via) => via.made.has(cash.carrier) && via.sources.has(cash.source))?.pathway ?? null
  for (const step of result.steps) {
    for (const cash of step.cash) {
      const same = out.find(
        (row) =>
          row.kind === 'cash' &&
          row.source === cash.source &&
          row.metabolite === cash.metabolite &&
          row.rate === cash.rate &&
          row.via === viaOf(cash),
      )
      if (same) {
        same.count = round(same.count + cash.count)
        same.amount = round(same.amount + cash.amount)
        continue
      }
      out.push({
        kind: 'cash',
        stage: null,
        source: cash.source,
        metabolite: cash.metabolite,
        amounts: [],
        count: cash.count,
        rate: cash.rate,
        via: viaOf(cash),
        amount: cash.amount,
      })
    }
  }
  return out
}

/** ATP til slutt for hvert alternativ i et valg, med de andre valgene som de står. */
export function optionTotals(
  graph: Graph,
  journey: Journey,
  choices: Choices,
  choiceId: string,
): { option: string; total: number }[] {
  const choice = choicesOf(journey).find((candidate) => candidate.id === choiceId)
  if (!choice || !hasLedger(journey)) return []
  const atpRow = atpRowOf(journey)
  return choice.options.map((option) => {
    const next = { ...choices, [choiceId]: option.id }
    const result = run(graph, journey, routeOf(graph, journey, next), next)
    return { option: option.id, total: result.totals[atpRow.key] }
  })
}

/**
 * Kontrollene som hører til der reisen er: de med `stages` når alle etappene er gått (til
 * og med `upto`), og de med `total` når den ruten ender i samme sluttregnskap som denne.
 */
export function checksFor(
  graph: Graph,
  journey: Journey,
  route: readonly RouteEntry[],
  upto: number,
  checks: readonly CheckResult[] = runChecks(graph, journey),
): CheckResult[] {
  const end = route.at(-1)?.id
  return checks.filter((result) => {
    const check = journey.checks.find((candidate) => candidate.id === result.id)
    if (!check) return false
    if (check.total) {
      if (upto < route.length - 1) return false
      return routeOf(graph, journey, check.total).at(-1)?.id === end
    }
    const stages = check.stages ?? []
    if (stages.length === 0) return false
    return stages.every((stage) => {
      let last = -1
      route.forEach((entry, i) => {
        if (entry.stage.id === stage) last = i
      })
      return last >= 0 && last <= upto
    })
  })
}

/** En etappe i oppsummeringen av en reise uten regnskap: hvor den går, og hva den ender med. */
export interface RecapRow {
  stage: JourneyStage
  /** Kompartmentene trinnene skjer i, i rekkefølge. */
  compartments: string[]
  /** Hovedproduktet i siste reaksjonstrinn. */
  product: string
}

/** Etappene i ruten med reaksjonstrinn, lest fra deltakerne. */
export function recapOf(graph: Graph, route: readonly RouteEntry[]): RecapRow[] {
  const out: RecapRow[] = []
  for (const entry of route) {
    const reaction = graph.reactions.get(reactionOf(entry) ?? '')
    const product = reaction?.participants.find((p) => p.side === 'out' && p.role === 'main')
    if (!reaction || !product) continue
    let row = out.at(-1)
    if (row?.stage.id !== entry.stage.id) {
      row = { stage: entry.stage, compartments: [], product: product.m }
      out.push(row)
    }
    row.product = product.m
    for (const id of [reaction.compartment, product.at ?? reaction.compartment]) {
      if (!row.compartments.includes(id)) row.compartments.push(id)
    }
  }
  return out
}

/** Et felt i tidslinjen: en etappe med ett merke per trinn. */
export interface StageSegment {
  stage: JourneyStage
  /** Indeksen til etappens første trinn i ruten. */
  start: number
  count: number
  /** `choice`: etappen er bare et valg. `summary`: bare regnskapet. Ellers en vanlig etappe. */
  kind: 'stage' | 'choice' | 'summary'
  /** Etappenummeret for vanlige etapper (1, 2, 3 …), ellers null. */
  number: number | null
  /** Avhenger av et valg som ikke er gjort ennå (vises stiplet). */
  provisional: boolean
}

export function stageSegments(route: readonly RouteEntry[]): StageSegment[] {
  const out: StageSegment[] = []
  let number = 0
  route.forEach((entry, index) => {
    const last = out.at(-1)
    if (last && last.stage.id === entry.stage.id) {
      last.count += 1
      last.provisional ||= entry.provisional
      return
    }
    out.push({
      stage: entry.stage,
      start: index,
      count: 1,
      kind: 'stage',
      number: null,
      provisional: entry.provisional,
    })
  })
  for (const segment of out) {
    const kinds = route
      .slice(segment.start, segment.start + segment.count)
      .map((entry) => (entry.step && 'kind' in entry.step ? entry.step.kind : 'reaction'))
    if (kinds.every((kind) => kind === 'choice')) segment.kind = 'choice'
    else if (kinds.every((kind) => kind === 'summary')) segment.kind = 'summary'
    else segment.number = ++number
  }
  return out
}

/**
 * Sant når hvert trinn i veien står i ruten, tegnet i den veien. Da kan kortet si «trinn n
 * av m». Viser reisen bare noen av trinnene (fosfattranslokasen i ATP-syntesen er ikke
 * med, kompleks II står alene i veien fra suksinat), ville tellingen hoppe over trinn.
 */
export function wholePathwayInRoute(
  graph: Graph,
  journey: Journey,
  choices: Choices,
  route: readonly RouteEntry[],
  pathwayId: string,
): boolean {
  const pathway = graph.pathways.get(pathwayId)
  if (!pathway || pathway.steps.length === 0) return false
  const shown = new Set(
    route
      .filter((entry) => pathwayOfEntry(journey, choices, entry) === pathwayId)
      .map(reactionOf)
      .filter((id): id is string => id !== null),
  )
  return pathway.steps.every((step) => shown.has(step.reaction))
}

/** Reaksjonen et trinn i ruten står for, eller null (sted, valg, hel vei, regnskapet). */
export function reactionOf(entry: RouteEntry): string | null {
  if (entry.sub) return entry.sub.reaction
  return entry.step && 'reaction' in entry.step ? entry.step.reaction : null
}

/** Veien trinnet tegnes i: trinnets egen, ellers etappens (eller veien i et utvidet trinn). */
export function pathwayOfEntry(
  journey: Journey,
  choices: Choices,
  entry: RouteEntry,
): string | null {
  if (entry.sub) return entry.sub.pathway
  const step = entry.step
  if (step && 'reaction' in step && step.pathway) return step.pathway
  if (step && 'kind' in step && step.kind === 'pathway') return pathwayOf(journey, choices, step)
  return entry.stage.pathway ?? null
}
