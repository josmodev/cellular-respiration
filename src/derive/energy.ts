// Nettoregnskap regnet ut fra støkiometrien: deltakere × antall ganger × retning.
// Ingen tall skrives inn for hånd, og ingen metabolitt-id er kjent for denne koden.
import type { Graph } from '../model/graph'
import type { Direction, Metabolite, Reaction, Step } from '../model/schema'

/** Metabolitt-id → netto antall. Positivt = dannet, negativt = brukt. Nuller er fjernet. */
export type Ledger = Record<string, number>

const EPSILON = 1e-9

function tidy(raw: Map<string, number>): Ledger {
  const out: Ledger = {}
  for (const [id, value] of raw) {
    // Runder bort flyttallsstøy (0.5 × 2 − 1) og dropper stoffer som går i null.
    const rounded = Math.round(value * 1e9) / 1e9
    if (Math.abs(rounded) > EPSILON) out[id] = rounded
  }
  return out
}

/** Regnskapet for én reaksjon kjørt `times` ganger i retningen `dir`. */
export function reactionLedger(reaction: Reaction, dir: Direction = 'forward', times = 1): Ledger {
  // Et prosesstrinn har ingen balansert ligning, og teller ikke.
  if (reaction.flags.includes('process')) return {}
  const sign = dir === 'forward' ? 1 : -1
  const sum = new Map<string, number>()
  for (const p of reaction.participants) {
    const delta = (p.side === 'out' ? p.n : -p.n) * sign * times
    sum.set(p.m, (sum.get(p.m) ?? 0) + delta)
  }
  return tidy(sum)
}

export function addLedgers(...ledgers: readonly Ledger[]): Ledger {
  const sum = new Map<string, number>()
  for (const ledger of ledgers) {
    for (const [id, value] of Object.entries(ledger)) sum.set(id, (sum.get(id) ?? 0) + value)
  }
  return tidy(sum)
}

export function scaleLedger(ledger: Ledger, factor: number): Ledger {
  return tidy(new Map(Object.entries(ledger).map(([id, value]) => [id, value * factor])))
}

/**
 * Summen over en liste trinn. Trinn som peker på en ukjent reaksjon bidrar ikke
 * (valideringen melder dem som egen feil).
 */
export function stepsLedger(graph: Graph, steps: readonly Step[]): Ledger {
  const parts: Ledger[] = []
  for (const step of steps) {
    const reaction = graph.reactions.get(step.reaction)
    if (reaction) parts.push(reactionLedger(reaction, step.dir, step.times))
  }
  return addLedgers(...parts)
}

/** Nettoregnskapet for en hel vei. Tomt for ukjente og planlagte veier. */
export function pathwayLedger(graph: Graph, pathwayId: string): Ledger {
  const pathway = graph.pathways.get(pathwayId)
  return pathway ? stepsLedger(graph, pathway.steps) : {}
}

export interface CompartmentAmount {
  /** Metabolitt-id. */
  id: string
  /** Kompartment-id: deltakerens `at`, ellers reaksjonens `compartment`. */
  compartment: string
  /** Positivt = dannet eller kommet inn der, negativt = brukt eller gått ut derfra. */
  amount: number
}

/**
 * Regnskapet for en vei delt på kompartment. Det vanlige regnskapet (`pathwayLedger`)
 * summerer per metabolitt og ser derfor ikke transport: pyruvat som flyttes fra cytosol
 * til matriks går i null, og det samme gjør protonene en pumpe flytter. Her holdes
 * kompartmentene fra hverandre.
 *
 * Returnerer bare metabolittene som netto forsvinner i ett kompartment og dukker opp i et
 * annet, altså det som er flyttet over en membran. Et stoff som bare brukes (eller bare
 * dannes) i flere kompartmenter, er ikke flyttet og er ikke med: glukoneogenesen bruker
 * ATP både i matriks og i cytosol uten at ATP krysser membranen. Beløpene er netto i
 * hvert kompartment, ikke bare det som er fraktet: i oksidativ dekarboksylering kommer
 * det 2 H⁺ til i matriks, 1 med pyruvat gjennom bæreren og 1 fra «NADH + H⁺». I
 * elektrontransportkjeden forsvinner det på samme måte flere H⁺ fra matriks enn det
 * dukker opp i intermembranrommet. Rekkefølgen er den
 * stoffene først dukker opp i trinnene, med forbruk før tilvekst for hvert stoff.
 */
export function pathwayCrossings(graph: Graph, pathwayId: string): CompartmentAmount[] {
  const pathway = graph.pathways.get(pathwayId)
  if (!pathway) return []
  // metabolitt-id → kompartment-id → beløp (Map beholder rekkefølgen stoffene dukker opp i)
  const sums = new Map<string, Map<string, number>>()
  for (const step of pathway.steps) {
    const reaction = graph.reactions.get(step.reaction)
    if (!reaction || reaction.flags.includes('process')) continue
    const sign = step.dir === 'forward' ? 1 : -1
    for (const p of reaction.participants) {
      const compartment = p.at ?? reaction.compartment
      const delta = (p.side === 'out' ? p.n : -p.n) * sign * step.times
      let perCompartment = sums.get(p.m)
      if (!perCompartment) sums.set(p.m, (perCompartment = new Map()))
      perCompartment.set(compartment, (perCompartment.get(compartment) ?? 0) + delta)
    }
  }
  const out: CompartmentAmount[] = []
  for (const [id, perCompartment] of sums) {
    const left = Object.entries(tidy(perCompartment))
    if (!left.some(([, n]) => n < 0) || !left.some(([, n]) => n > 0)) continue
    left.sort((a, b) => a[1] - b[1])
    for (const [compartment, amount] of left) out.push({ id, compartment, amount })
  }
  return out
}

/** Løpende sum etter hvert trinn: element i er regnskapet etter trinn 0..i. */
export function runningLedger(graph: Graph, steps: readonly Step[]): Ledger[] {
  const out: Ledger[] = []
  let total: Ledger = {}
  for (const step of steps) {
    total = addLedgers(total, stepsLedger(graph, [step]))
    out.push(total)
  }
  return out
}

export interface LedgerEntry {
  id: string
  amount: number
  /** undefined hvis id-en ikke finnes blant metabolittene. */
  metabolite: Metabolite | undefined
}

/**
 * Regnskapet som liste for visning: forbruk først, deretter dannet,
 * og innenfor hver gruppe hovedstoffer før kofaktorer.
 */
export function ledgerEntries(graph: Graph, ledger: Ledger): LedgerEntry[] {
  const rank = (e: LedgerEntry) => (e.metabolite?.kind === 'main' ? 0 : 1)
  return Object.entries(ledger)
    .map(([id, amount]) => ({ id, amount, metabolite: graph.metabolites.get(id) }))
    .sort(
      (a, b) =>
        Math.sign(a.amount) - Math.sign(b.amount) ||
        rank(a) - rank(b) ||
        Math.abs(b.amount) - Math.abs(a.amount) ||
        a.id.localeCompare(b.id),
    )
}

export interface NetDifference {
  id: string
  declared: number
  computed: number
}

/**
 * Sammenligner et håndskrevet regnskap (`pathway.net`) med det utregnede.
 * Bare stoffene som står i `declared` sammenlignes; et stoff som mangler i det
 * utregnede regnes som 0.
 */
export function compareNet(declared: Ledger, computed: Ledger): NetDifference[] {
  const out: NetDifference[] = []
  for (const [id, value] of Object.entries(declared)) {
    const actual = computed[id] ?? 0
    if (Math.abs(actual - value) > EPSILON) out.push({ id, declared: value, computed: actual })
  }
  return out
}
