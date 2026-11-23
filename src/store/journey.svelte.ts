// Reisen «Følg et molekyl» som tilstand (Svelte 5 runes). Selve tilstanden er liten:
// hvilken reise, hvilket trinn og hvilke valg. Den står i adressen (?reise=…&steg=…&valg=…,
// se src/store/route.ts), og leses og skrives gjennom `app.trip`. Ruten, trinnet og
// regnskapet er $derived av den med de rene funksjonene i src/derive/journey.ts.
//
// Forlates reisen (Esc eller ×), forsvinner den fra adressen, men trinnet og valgene
// huskes: i nettleseren under nøkkelen `kart-reise` (så «Fortsett fra steg n» virker også
// neste dag), og i `left` for merket «Fortsett reisen · steg n →» i statuslinjen. Merket
// står ikke når reisen forlates på siste steg (den er fullført), og × ved merket fjerner
// det (`dismiss`). I begge tilfeller huskes trinnet som før, og reisen kan tas opp igjen
// fra «Følg». `left` gjelder bare denne økten: etter en omlasting står ikke merket.
//
// Til kartlagene (spor, markør, etappetall): `entry`, `reaction`, `pathway` og `route` sier
// hvor man er og hvor reisen går. Ingenting her kjenner kartet.
//
// Steg 6 (INTEGRATION.md §7.6, §7.8): bryterne (`expand`, skyttelen steg for steg) står i
// `valg` sammen med valgene, og «Spør meg først» som `spor=1`. Begge huskes også med
// trinnet. Om svaret er vist (`revealed`), om avspillingen går (`playing`) og farten
// (`speed`) gjelder bare denne økten. Avspillingen pauses når studenten selv går til et
// annet trinn, velger eller forlater reisen; tidtakeren står i kartet (MapView), som kaller
// `autoAdvance()`.
//
// Med flere reiser huskes hver reise for seg i tillegg, under `kart-reise:<id>`. Nøkkelen
// `kart-reise` står som før, med den sist brukte reisen (`saved`): det er den merket
// «Fortsett reisen» i statuslinjen gjelder. Ingenting flyttes eller skrives om, så fremdrift
// lagret før det fantes flere reiser, virker som før (den leses fra `kart-reise` når reisens
// egen nøkkel mangler).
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
import {
  asksFirst,
  nextSpeed,
  playDelay,
  type PlaySpeed,
  playStopsAt,
  stepAfterSwitch,
  switchOf,
  switchSet,
  withMember,
} from '../derive/journeyPlay'
import { choicesOf, type Journey, loadJourneys, switchesOf } from '../model/journey'
import { app } from './app.svelte'
import { formatChoiceParam, type JourneyQuery } from './route'

/** Nøkkelen i nettleseren for «Fortsett fra steg n»: den sist brukte reisen. */
export const JOURNEY_STORAGE_KEY = 'kart-reise'

/** Nøkkelen for én reise: `kart-reise:<id>`. Skrives sammen med `kart-reise`. */
export function journeyStorageKey(journeyId: string): string {
  return `${JOURNEY_STORAGE_KEY}:${journeyId}`
}

/** Det som huskes når reisen forlates. */
export interface SavedJourney {
  id: string
  step: string
  choices: Record<string, string>
  /** Bryterne som var slått på (skyttelen steg for steg). Utelatt: ingen. */
  expand?: string[]
  /** «Spør meg først» var på. */
  recall?: boolean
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

function readSaved(
  storage: JourneyStorage | null,
  key: string = JOURNEY_STORAGE_KEY,
): SavedJourney | null {
  if (!storage) return null
  try {
    const raw: unknown = JSON.parse(storage.getItem(key) ?? 'null')
    if (!raw || typeof raw !== 'object') return null
    const { id, step, choices, expand, recall } = raw as Record<string, unknown>
    if (typeof id !== 'string' || typeof step !== 'string') return null
    const clean: Record<string, string> = {}
    if (choices && typeof choices === 'object') {
      for (const [key, value] of Object.entries(choices)) {
        if (typeof value === 'string') clean[key] = value
      }
    }
    const saved: SavedJourney = { id, step, choices: clean }
    const switches = Array.isArray(expand)
      ? expand.filter((value): value is string => typeof value === 'string')
      : []
    if (switches.length > 0) saved.expand = switches
    if (recall === true) saved.recall = true
    return saved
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

/** Bare brytere reisen har, i reisens rekkefølge. */
function validExpand(journey: Journey, expand: readonly string[] | undefined): string[] {
  if (!expand || expand.length === 0) return []
  return switchesOf(journey).filter((id) => expand.includes(id))
}

/** Posisjonen med bryterne og «Spør meg først» bare når de er på (adressen er kortere da). */
function positionOf(
  id: string,
  step: string | null,
  choices: Record<string, string>,
  expand: readonly string[],
  recall: boolean,
): JourneyQuery {
  const out: JourneyQuery = { id, step, choices }
  if (expand.length > 0) out.expand = [...expand]
  if (recall) out.recall = true
  return out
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

  /** Det som er husket per reise i denne økten (`kart-reise:<id>`), når det er skrevet her. */
  #savedById = $state.raw<Readonly<Record<string, SavedJourney>>>({})

  /**
   * Sant når reisen er forlatt midtveis i denne økten (merket «Fortsett reisen» i
   * statuslinjen). Usant etter × på merket, og når reisen ble forlatt på siste steg.
   */
  left = $state(false)

  /** Bunnarket på smal skjerm. */
  sheet = $state<SheetSize>('normal')

  /** Avspillingen går (Space eller spill-knappen). */
  playing = $state(false)

  /** Farten avspillingen går med (0,75× 1× 1,5× 2×). */
  speed = $state<PlaySpeed>(1)

  /** Trinnet avspillingen sist gikk til, og trinnet kartet sist meldte (observe). */
  #auto: string | null = null
  #seen: string | null = null

  /** Trinnene der svaret er vist i denne økten («Spør meg først»). */
  #revealed = $state.raw<ReadonlySet<string>>(switchSet())

  constructor(options: JourneyStoreOptions) {
    this.#read = options.read
    this.#write = options.write
    this.#storage = options.storage ?? null
    this.saved = readSaved(this.#storage)
    this.#keepLegacy()
  }

  /**
   * Fremdrift lagret før det fantes flere reiser, står bare i `kart-reise`. Den kopieres til
   * reisens egen nøkkel (når den mangler) før `kart-reise` kan bli skrevet over av en annen
   * reise. Ingenting fjernes.
   */
  #keepLegacy(): void {
    const saved = this.saved
    if (!saved || !this.#storage) return
    try {
      const key = journeyStorageKey(saved.id)
      if (this.#storage.getItem(key) === null) this.#storage.setItem(key, JSON.stringify(saved))
    } catch {
      // Lagring er slått av eller full. Da står fremdriften der den sto.
    }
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
    if (!def || !position) return ''
    const valg = formatChoiceParam(
      validChoices(def, position.choices),
      validExpand(def, position.expand),
    )
    return `${def.id}|${valg}`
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

  /** Bryterne som er slått på (bare de reisen har). Samme liste til de endres. */
  readonly expand = $derived.by((): readonly string[] => {
    if (!this.#choicesKey) return []
    return untrack(() => {
      const def = this.def
      return def ? validExpand(def, this.#read()?.expand) : []
    })
  })

  /** Sant når bryteren er slått på. */
  expanded(switchId: string): boolean {
    return this.expand.includes(switchId)
  }

  /** «Spør meg først» er på. */
  get recall(): boolean {
    return this.def !== null && this.#read()?.recall === true
  }

  /** Reisen som en flat liste trinn med valgene og bryterne som gjelder. */
  readonly route = $derived.by((): RouteEntry[] => {
    const def = this.def
    return def && this.#graph ? routeOf(this.#graph, def, this.choices, switchSet(this.expand)) : []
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
    if (!step) return 0
    let at = this.route.findIndex((entry) => entry.id === step)
    if (at < 0) {
      // En lenke til veien som ett trinn mens den vises steg for steg (eller til et trinn i
      // veien mens den er ett trinn): samme sted i reisen.
      const owner = step.split('/')[0]
      at = this.route.findIndex((entry) => entry.id === owner || entry.sub?.parent.id === owner)
    }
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

  /**
   * «Spør meg først» venter på svaret: trinnet er en reaksjon, og svaret er ikke vist. Da
   * viser kortet spørsmålene, kartet holder navnene tilbake, og regnskapet står som før
   * trinnet.
   */
  get asking(): boolean {
    const id = this.stepId
    return this.recall && id !== null && asksFirst(this.entry) && !this.#revealed.has(id)
  }

  /** Indeksen regnskapet og markøren viser: trinnet før mens spørsmålet venter. */
  get shownIndex(): number {
    return this.asking ? this.index - 1 : this.index
  }

  /** Regnskapet slik det skal vises: før trinnet mens spørsmålet venter. */
  get shownRun(): StepRun | null {
    return this.result.steps[this.shownIndex] ?? null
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
    return positionOf(def.id, this.stepId, { ...this.choices }, this.expand, this.recall)
  }

  /**
   * Det som er husket for én reise: reisens egen nøkkel (`kart-reise:<id>`), ellers
   * `kart-reise` når den gjelder samme reise (lagret før det fantes flere reiser). Null når
   * ingenting er husket for reisen.
   */
  savedFor(journeyId: string): SavedJourney | null {
    if (this.saved?.id === journeyId) return this.saved
    const here = this.#savedById[journeyId]
    if (here) return here
    const own = readSaved(this.#storage, journeyStorageKey(journeyId))
    if (own?.id === journeyId) return own
    const last = readSaved(this.#storage)
    return last?.id === journeyId ? last : null
  }

  /** «Fortsett fra steg n»: trinnet det huskede står på, regnet med de huskede valgene. */
  savedStepNumber(journeyId: string): number | null {
    const saved = this.savedFor(journeyId)
    const def = this.#journeys.find((journey) => journey.id === journeyId)
    if (!saved || saved.id !== journeyId || !def || !this.#graph) return null
    const expand = switchSet(validExpand(def, saved.expand))
    const route = routeOf(this.#graph, def, validChoices(def, saved.choices), expand)
    const at = route.findIndex((entry) => entry.id === saved.step)
    return at < 0 ? null : at + 1
  }

  /* ----- spør meg først ----- */

  /** Slå «Spør meg først» av eller på. Påslått spørres det på nytt fra trinnet man står på. */
  setRecall(on: boolean): void {
    const def = this.def
    if (!def) return
    if (on) this.#revealed = switchSet()
    this.#go(positionOf(def.id, this.stepId, { ...this.choices }, this.expand, on))
  }

  /** Vis svaret på trinnet man står på («Vis svaret» eller Enter). */
  reveal(): void {
    const id = this.stepId
    if (!id || !this.asking) return
    this.#revealed = withMember(this.#revealed, id)
  }

  /* ----- skyttelen steg for steg ----- */

  /** Bryteren for trinnet man står på (veien som ett trinn, eller et trinn i den), eller null. */
  get switchHere(): string | null {
    return switchOf(this.entry)
  }

  /**
   * Slå en bryter av eller på. Står man på veien, går man til dens første trinn (på), eller
   * fra et trinn i veien til veien som ett trinn (av). Regnskapet til slutt er det samme.
   */
  setExpand(switchId: string, on: boolean): void {
    const def = this.def
    const graph = this.#graph
    if (!def || !graph || !switchesOf(def).includes(switchId)) return
    if (this.expanded(switchId) === on) return
    this.playing = false
    const expand = on
      ? switchesOf(def).filter((id) => id === switchId || this.expand.includes(id))
      : this.expand.filter((id) => id !== switchId)
    const route = routeOf(graph, def, this.choices, switchSet(expand))
    const step = stepAfterSwitch(this.entry, route, on)
    this.#go(positionOf(def.id, step, { ...this.choices }, expand, this.recall))
  }

  /* ----- avspilling ----- */

  /** Sant når avspillingen kan starte her: ikke på siste trinn eller ved et valg som venter. */
  get canPlay(): boolean {
    return this.active && !playStopsAt(this.route, this.index, (id) => this.made(id))
  }

  play(): void {
    if (!this.canPlay) return
    this.#seen = this.stepId
    this.#auto = this.stepId
    this.playing = true
  }

  pause(): void {
    this.playing = false
  }

  /**
   * Kartet lukkes (studenten går til en annen visning). Reisen står i adressen og huskes,
   * men avspillingen stopper, så den ikke går videre av seg selv når kartet åpnes igjen.
   */
  release(): void {
    this.pause()
  }

  togglePlay(): void {
    if (this.playing) this.pause()
    else this.play()
  }

  /** Neste fart (0,75× → 1× → 1,5× → 2× → 0,75×). */
  cycleSpeed(): void {
    this.speed = nextSpeed(this.speed)
  }

  /**
   * Hvor lenge avspillingen står på trinnet: 2,4 s pluss 0,17 s per ord i setningen kortet
   * viser (reaksjonens kortsetning, eller trinnets egen tekst), delt på farten.
   */
  get playDelay(): number {
    const entry = this.entry
    const graph = this.#graph
    let text: string | null = null
    const reaction = entry ? reactionOf(entry) : null
    if (reaction && graph) text = graph.reactions.get(reaction)?.core.oneLiner ?? null
    else if (entry?.step && 'text' in entry.step) text = entry.step.text ?? null
    else if (this.pathway && graph) text = graph.pathways.get(this.pathway)?.summary ?? null
    return playDelay(text, this.speed)
  }

  /**
   * Ett steg fra avspillingen. Den stopper ved et veivalg som ikke er tatt og på siste trinn,
   * og venter (uten å stoppe) mens «Spør meg først» venter på svaret.
   */
  autoAdvance(): void {
    if (!this.playing || this.asking) return
    if (playStopsAt(this.route, this.index, (id) => this.made(id))) {
      this.playing = false
      return
    }
    this.#goIndex(this.index + 1)
    this.#auto = this.stepId
    if (playStopsAt(this.route, this.index, (id) => this.made(id))) this.playing = false
  }

  /**
   * Kartet melder trinnet det viser. Kom man dit på annen måte enn med avspillingen (adressen
   * ble endret, nettleserens tilbake-knapp), pauses avspillingen, som når studenten går selv.
   */
  observe(): void {
    const id = this.stepId
    if (id !== this.#seen && this.playing && id !== this.#auto) this.playing = false
    this.#seen = id
  }

  /* ----- å gå ----- */

  /** Start en reise fra første trinn, uten valg. */
  start(journeyId: string): void {
    const def = this.#journeys.find((journey) => journey.id === journeyId)
    if (!def || !this.#graph) return
    const first = routeOf(this.#graph, def, {})[0]
    this.left = false
    this.playing = false
    this.#revealed = switchSet()
    // «Spør meg først» er en vane, ikke en del av ruten: den følger med til en ny reise.
    const recall = this.recall || this.saved?.recall === true
    this.#go(positionOf(def.id, first?.id ?? null, {}, [], recall))
  }

  /** Fortsett der reisen sist ble forlatt (uten id: den sist brukte reisen). */
  resume(journeyId: string | null = this.saved?.id ?? null): void {
    const saved = journeyId ? this.savedFor(journeyId) : null
    if (!saved || saved.id !== journeyId) {
      if (journeyId) this.start(journeyId)
      return
    }
    const def = this.#journeys.find((journey) => journey.id === saved.id)
    this.left = false
    this.playing = false
    this.#go(
      positionOf(
        saved.id,
        saved.step,
        { ...saved.choices },
        def ? validExpand(def, saved.expand) : (saved.expand ?? []),
        saved.recall === true,
      ),
    )
  }

  /** Gå til trinn nummer `index` i ruten (begrenset til ruten). */
  go(index: number): void {
    this.playing = false
    this.#goIndex(index)
  }

  #goIndex(index: number): void {
    const def = this.def
    if (!def || this.route.length === 0) return
    const at = Math.min(Math.max(0, Math.round(index)), this.route.length - 1)
    this.#go(positionOf(def.id, this.route[at].id, { ...this.choices }, this.expand, this.recall))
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
    this.playing = false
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
    this.playing = false
    const choices = { ...this.choices, [choiceId]: optionId }
    const route = routeOf(graph, def, choices, switchSet(this.expand))
    const here = this.stepId
    const at = route.findIndex((entry) => entry.id === here)
    const target = advance && at >= 0 ? Math.min(at + 1, route.length - 1) : Math.max(at, 0)
    this.#go(positionOf(def.id, route[target]?.id ?? null, choices, this.expand, this.recall))
  }

  /** Bytt alternativ og bli stående på slutten av den nye ruten («Bytt skyttel»). */
  switchTo(choiceId: string, optionId: string): void {
    const def = this.def
    const graph = this.#graph
    if (!def || !graph) return
    this.playing = false
    const choices = { ...this.choices, [choiceId]: optionId }
    const route = routeOf(graph, def, choices, switchSet(this.expand))
    this.#go(positionOf(def.id, route.at(-1)?.id ?? null, choices, this.expand, this.recall))
  }

  /**
   * Forlat reisen. Trinnet og valgene huskes. Merket «Fortsett reisen» står bare når reisen
   * forlates før siste steg: en fullført reise har ingenting å fortsette.
   */
  leave(): void {
    if (!this.def) return
    this.playing = false
    // Også en reise som ble åpnet fra en lenke, huskes der den ble forlatt.
    this.#remember(this.normalized)
    this.left = this.index < this.route.length - 1
    this.sheet = 'normal'
    this.#write(null)
  }

  /**
   * × ved merket «Fortsett reisen»: merket forsvinner, men trinnet er fortsatt husket
   * («Fortsett fra steg n» i «Følg»). Det kommer bare tilbake når en reise forlates på nytt.
   */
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
        formatChoiceParam(fixed.choices, fixed.expand) !==
          formatChoiceParam(position.choices, position.expand) ||
        !!fixed.recall !== !!position.recall)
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
    if (position.expand && position.expand.length > 0) saved.expand = [...position.expand]
    if (position.recall) saved.recall = true
    this.saved = saved
    this.#savedById = { ...this.#savedById, [saved.id]: saved }
    const text = JSON.stringify(saved)
    try {
      this.#storage?.setItem(JOURNEY_STORAGE_KEY, text)
      this.#storage?.setItem(journeyStorageKey(saved.id), text)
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
