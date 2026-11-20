// Reisen «Følg et molekyl» som tilstand (Svelte 5 runes). Selve tilstanden er liten:
// hvilken reise, hvilket trinn og hvilke valg. Den står i adressen (?reise=…&steg=…&valg=…,
// se src/store/route.ts), og leses og skrives gjennom `app.trip`. Ruten, trinnet og
// regnskapet er $derived av den med de rene funksjonene i src/derive/journey.ts.
//
// Forlates reisen (Esc eller ×), forsvinner den fra adressen, men trinnet og valgene
// huskes: i nettleseren under nøkkelen `kart-reise` (så «Fortsett fra steg n» virker også
// neste dag), og i `left` for merket «Fortsett reisen · steg n →» i statuslinjen.
//
// Til kartlagene (spor, markør, etappetall): `entry`, `reaction`, `pathway` og `route` sier
// hvor man er og hvor reisen går. Ingenting her kjenner kartet.
import { untrack } from 'svelte'
import {
  checksFor,
  chosenOption,
  type CheckResult,
  type Choices,
  type JourneyRun,
  pathwayOfEntry,
  reactionOf,
  type RouteEntry,
  routeOf,
  run,
  runChecks,
  stageSegments,
  type StepRun,
} from '../derive/journey'
import type { Graph } from '../model/graph'
import { choicesOf, type Journey, loadJourneys } from '../model/journey'
import { app } from './app.svelte'
import { formatChoices, type JourneyQuery } from './route'

/** Nøkkelen i nettleseren for «Fortsett fra steg n». */
export const JOURNEY_STORAGE_KEY = 'kart-reise'

/** Det som huskes når reisen forlates. */
export interface SavedJourney {
  id: string
  step: string
  choices: Record<string, string>
}

/** Det lageret trenger av localStorage. */
export interface JourneyStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Bunnarket på smal skjerm: vanlig (52 %), helt opp (88 %) eller bare toppen («titt»). */
export type SheetSize = 'normal' | 'full' | 'peek'

export interface JourneyStoreOptions {
  /** Hvor man er i reisen nå (adressen), eller null. */
  read: () => JourneyQuery | null
  /** Skriv hvor man er (eller null når reisen forlates). */
  write: (position: JourneyQuery | null) => void
  /** Lagringen for «Fortsett fra steg n». Null eller utelatt: ingenting huskes. */
  storage?: JourneyStorage | null
}

function readSaved(storage: JourneyStorage | null): SavedJourney | null {
  if (!storage) return null
  try {
    const raw: unknown = JSON.parse(storage.getItem(JOURNEY_STORAGE_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return null
    const { id, step, choices } = raw as Record<string, unknown>
    if (typeof id !== 'string' || typeof step !== 'string') return null
    const clean: Record<string, string> = {}
    if (choices && typeof choices === 'object') {
      for (const [key, value] of Object.entries(choices)) {
        if (typeof value === 'string') clean[key] = value
      }
    }
    return { id, step, choices: clean }
  } catch {
    // Lagring er slått av eller innholdet er ugyldig. Da er det ingenting å fortsette fra.
    return null
  }
}

function browserStorage(): JourneyStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** Bare valg reisen har, med alternativer den har. */
function validChoices(journey: Journey, choices: Readonly<Record<string, string>>): Choices {
  const out: Record<string, string> = {}
  for (const choice of choicesOf(journey)) {
    const value = choices[choice.id]
    if (value !== undefined && choice.options.some((option) => option.id === value)) {
      out[choice.id] = value
    }
  }
  return out
}

export class JourneyStore {
  readonly #read: () => JourneyQuery | null
  readonly #write: (position: JourneyQuery | null) => void
  readonly #storage: JourneyStorage | null

  #graph = $state.raw<Graph | null>(null)
  #journeys = $state.raw<readonly Journey[]>([])

  /** Det som sist ble husket: reisen, trinnet og valgene («Fortsett fra steg n»). */
  saved = $state<SavedJourney | null>(null)

  /** Sant når reisen er forlatt i denne økten (merket «Fortsett reisen» i statuslinjen). */
  left = $state(false)

  /** Bunnarket på smal skjerm. */
  sheet = $state<SheetSize>('normal')

  constructor(options: JourneyStoreOptions) {
    this.#read = options.read
    this.#write = options.write
    this.#storage = options.storage ?? null
    this.saved = readSaved(this.#storage)
  }

  /** Gi lageret innholdet. Kartet gjør det når det monteres. */
  attach(graph: Graph, journeys: readonly Journey[] = loadJourneys(graph).journeys): void {
    if (this.#graph === graph && this.#journeys === journeys) return
    this.#graph = graph
    this.#journeys = journeys
  }

  /** Reisene som er lagt inn. */
  get journeys(): readonly Journey[] {
    return this.#journeys
  }

  /** Posisjonen slik den står i adressen. */
  get position(): JourneyQuery | null {
    return this.#read()
  }

  /** Reisen som pågår, eller null. */
  readonly def = $derived.by((): Journey | null => {
    const position = this.#read()
    if (!position || !this.#graph) return null
    return this.#journeys.find((journey) => journey.id === position.id) ?? null
  })

  /** Sant mens en reise pågår (og står i adressen). */
  get active(): boolean {
    return this.def !== null
  }

  get id(): string | null {
    return this.def?.id ?? null
  }

  /**
   * Valgene som tekst («reise|oxygen:aerobic,…»). Adressen endres ved hvert steg, men denne
   * teksten bare når valgene gjør det, så ruten, regnskapet og kartbanene (som avledes av
   * `choices`) regnes ikke om per steg.
   */
  readonly #choicesKey = $derived.by((): string => {
    const def = this.def
    const position = this.#read()
    return def && position ? `${def.id}|${formatChoices(validChoices(def, position.choices))}` : ''
  })

  /** Valgene som er gjort (bare de reisen har). Samme objekt til valgene endres. */
  readonly choices = $derived.by((): Choices => {
    if (!this.#choicesKey) return {}
    return untrack(() => {
      const def = this.def
      const position = this.#read()
      return def && position ? validChoices(def, position.choices) : {}
    })
  })

  /** Reisen som en flat liste trinn med valgene som gjelder. */
  readonly route = $derived.by((): RouteEntry[] => {
    const def = this.def
    return def && this.#graph ? routeOf(this.#graph, def, this.choices) : []
  })

  /** Regnskapet langs ruten. */
  readonly result = $derived.by((): JourneyRun => {
    const def = this.def
    if (!def || !this.#graph) return { steps: [], totals: {}, stalled: [] }
    return run(this.#graph, def, this.route, this.choices)
  })

  /** Kontrollene i reisefilen, regnet ut på nytt. */
  readonly checks = $derived.by((): CheckResult[] => {
    const def = this.def
    return def && this.#graph ? runChecks(this.#graph, def) : []
  })

  /** Trinnet man står på. Et ukjent trinn (eller intet) gir det første. */
  readonly index = $derived.by((): number => {
    const step = this.#read()?.step
    const at = step ? this.route.findIndex((entry) => entry.id === step) : -1
    return Math.max(0, at)
  })

  /** Id-en til trinnet man står på. */
  get stepId(): string | null {
    return this.route[this.index]?.id ?? null
  }

  get entry(): RouteEntry | null {
    return this.route[this.index] ?? null
  }

  get stepRun(): StepRun | null {
    return this.result.steps[this.index] ?? null
  }

  /** Reaksjonen trinnet står for (5b: stasjonen og kanten på kartet), eller null. */
  get reaction(): string | null {
    const entry = this.entry
    return entry ? reactionOf(entry) : null
  }

  /** Veien trinnet tegnes i (kanten er `vei/reaksjon` når samme reaksjon står i flere). */
  get pathway(): string | null {
    const entry = this.entry
    const def = this.def
    return entry && def ? pathwayOfEntry(def, this.choices, entry) : null
  }

  /** Etappene i tidslinjen. */
  readonly segments = $derived(stageSegments(this.route))

  /** Kontrollene som hører til der man er (i regnestykket og i sluttregnskapet). */
  checksAt(upto: number): CheckResult[] {
    const def = this.def
    if (!def || !this.#graph) return []
    return checksFor(this.#graph, def, this.route, upto, this.checks)
  }

  /** Alternativet som gjelder for et valg: det som er gjort, ellers det forhåndsvalgte. */
  optionOf(choiceId: string): string | null {
    const def = this.def
    return def ? chosenOption(def, this.choices, choiceId) : null
  }

  /** Sant når valget er gjort av studenten (eller bekreftet med «Neste»). */
  made(choiceId: string): boolean {
    return this.choices[choiceId] !== undefined
  }

  /**
   * Posisjonen slik den skal stå i adressen: et ukjent trinn byttes med det første, og valg
   * reisen ikke har, fjernes. Null når det ikke er noen reise, eller reisen er ukjent.
   */
  get normalized(): JourneyQuery | null {
    const def = this.def
    if (!def) return null
    return { id: def.id, step: this.stepId, choices: { ...this.choices } }
  }

  /** «Fortsett fra steg n»: trinnet det huskede står på, regnet med de huskede valgene. */
  savedStepNumber(journeyId: string): number | null {
    const saved = this.saved
    const def = this.#journeys.find((journey) => journey.id === journeyId)
    if (!saved || saved.id !== journeyId || !def || !this.#graph) return null
    const route = routeOf(this.#graph, def, validChoices(def, saved.choices))
    const at = route.findIndex((entry) => entry.id === saved.step)
    return at < 0 ? null : at + 1
  }

  /* ----- å gå ----- */

  /** Start en reise fra første trinn, uten valg. */
  start(journeyId: string): void {
    const def = this.#journeys.find((journey) => journey.id === journeyId)
    if (!def || !this.#graph) return
    const first = routeOf(this.#graph, def, {})[0]
    this.left = false
    this.#go({ id: def.id, step: first?.id ?? null, choices: {} })
  }

  /** Fortsett der reisen sist ble forlatt. */
  resume(journeyId: string | null = this.saved?.id ?? null): void {
    const saved = this.saved
    if (!saved || saved.id !== journeyId) {
      if (journeyId) this.start(journeyId)
      return
    }
    this.left = false
    this.#go({ id: saved.id, step: saved.step, choices: { ...saved.choices } })
  }

  /** Gå til trinn nummer `index` i ruten (begrenset til ruten). */
  go(index: number): void {
    const def = this.def
    if (!def || this.route.length === 0) return
    const at = Math.min(Math.max(0, Math.round(index)), this.route.length - 1)
    this.#go({ id: def.id, step: this.route[at].id, choices: { ...this.choices } })
  }

  /** Gå til trinnet med denne id-en, om det står i ruten. Returnerer false ellers. */
  goTo(stepId: string): boolean {
    const at = this.route.findIndex((entry) => entry.id === stepId)
    if (at < 0) return false
    this.go(at)
    return true
  }

  /**
   * Neste trinn. Står man ved et valg som ikke er gjort, gjelder det forhåndsvalgte, og
   * «Neste» bekrefter det. Neste er aldri sperret.
   */
  next(): void {
    const def = this.def
    const entry = this.entry
    if (!def || !entry) return
    const step = entry.step
    if (step && 'kind' in step && step.kind === 'choice' && !this.made(step.id)) {
      const option = this.optionOf(step.id)
      if (option) {
        this.choose(step.id, option, true)
        return
      }
    }
    this.go(this.index + 1)
  }

  prev(): void {
    this.go(this.index - 1)
  }

  /**
   * Første trinn i etappen med tallet `n` i tidslinjen og på kartet. Veivalget (Y) og
   * regnskapet (Σ) har ikke tall og nås ikke med tallene.
   */
  goToSegment(n: number): void {
    const segment = this.segments.find((s) => s.number === n)
    if (segment) this.go(segment.start)
  }

  /**
   * Velg et alternativ. Ruten og regnskapet regnes om. Med `advance` går reisen videre til
   * trinnet etter valget, ellers blir den stående.
   */
  choose(choiceId: string, optionId: string, advance = true): void {
    const def = this.def
    const graph = this.#graph
    if (!def || !graph) return
    const choice = choicesOf(def).find((candidate) => candidate.id === choiceId)
    if (!choice?.options.some((option) => option.id === optionId)) return
    const choices = { ...this.choices, [choiceId]: optionId }
    const route = routeOf(graph, def, choices)
    const here = this.stepId
    const at = route.findIndex((entry) => entry.id === here)
    const target = advance && at >= 0 ? Math.min(at + 1, route.length - 1) : Math.max(at, 0)
    this.#go({ id: def.id, step: route[target]?.id ?? null, choices })
  }

  /** Bytt alternativ og bli stående på slutten av den nye ruten («Bytt skyttel»). */
  switchTo(choiceId: string, optionId: string): void {
    const def = this.def
    const graph = this.#graph
    if (!def || !graph) return
    const choices = { ...this.choices, [choiceId]: optionId }
    const route = routeOf(graph, def, choices)
    this.#go({ id: def.id, step: route.at(-1)?.id ?? null, choices })
  }

  /** Forlat reisen. Trinnet og valgene huskes. */
  leave(): void {
    if (!this.def) return
    // Også en reise som ble åpnet fra en lenke, huskes der den ble forlatt.
    this.#remember(this.normalized)
    this.left = true
    this.sheet = 'normal'
    this.#write(null)
  }

  /** Glem at reisen ble forlatt (merket i statuslinjen forsvinner). */
  dismiss(): void {
    this.left = false
  }

  /** Skriv den rettede posisjonen (ukjent trinn eller valg) tilbake, om den er endret. */
  normalize(): void {
    const position = this.#read()
    if (!position || !this.#graph) return
    if (!this.def) {
      this.#write(null)
      return
    }
    const fixed = this.normalized
    if (
      fixed &&
      (fixed.step !== position.step ||
        formatChoices(fixed.choices) !== formatChoices(position.choices))
    ) {
      this.#write(fixed)
    }
  }

  #go(position: JourneyQuery): void {
    this.#write(position)
    this.#remember(position)
  }

  #remember(position: JourneyQuery | null): void {
    if (!position?.step) return
    const saved: SavedJourney = { id: position.id, step: position.step, choices: position.choices }
    this.saved = saved
    try {
      this.#storage?.setItem(JOURNEY_STORAGE_KEY, JSON.stringify(saved))
    } catch {
      // Lagring er slått av eller full. Da huskes reisen bare til siden lukkes.
    }
  }
}

/** Reisen i appen: posisjonen står i adressen gjennom `app.trip`. */
export const journey = new JourneyStore({
  read: () => app.trip,
  write: (position) => app.setTrip(position),
  storage: browserStorage(),
})
