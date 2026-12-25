// Appens felles tilstand (Svelte 5 runes). Importer `app` og les feltene direkte i
// komponenter og $derived/$effect. Endre tilstanden gjennom metodene, ikke ved å
// skrive til feltene.
//
// Ingenting her kjenner innholdet: valgt innføring er bare { kind, id }, og visningene
// slår den opp i grafen selv.
import { SvelteSet } from 'svelte/reactivity'
import type { FocusFilter } from '../derive/focus'
import type { MaskGroup, ResolvedMask } from '../quiz/mask'
import type { WeekFilter } from '../derive/moduleWeeks'
import {
  familyQueryFor,
  hasTissueQuery,
  parseTissueQuery,
  tissueQueryFor,
  type TissueChoice,
  type FamilyChoice,
  formatRoute,
  focusQueryFor,
  hasFamilyQuery,
  hasFocusQuery,
  hasJourneyQuery,
  hasWeekQuery,
  type JourneyQuery,
  journeyQueryFor,
  parseJourneyQuery,
  parseFamilyQuery,
  parseFocusQuery,
  parseHash,
  parseWeekQuery,
  type Route,
  quizRedirect,
  sameJourneyQuery,
  sameRoute,
  usesFamilyQuery,
  usesFocusQuery,
  usesJourneyQuery,
  usesWeekQuery,
  withWeekQuery,
} from './route'

export type SelectableKind =
  'metabolite' | 'enzyme' | 'reaction' | 'pathway' | 'compartment' | 'histology'

export interface EntityRef {
  kind: SelectableKind
  id: string
}

/**
 * Det som kan skjules for selvtest. `enzymes` og `metabolites` er navn og gjelder både
 * på kartet og i banearket. `cofactors` og `regulation` er kolonner i banearket.
 * `structures` er strukturformlene på kartets innerste zoomnivå og i detaljpanelet.
 * `routes` er veinavnene på kartet (nøkkelen er vei-id-en).
 */
export const HIDE_GROUPS = [
  'enzymes',
  'metabolites',
  'cofactors',
  'regulation',
  'structures',
  'routes',
] as const
export type HideGroup = (typeof HIDE_GROUPS)[number]

/**
 * Gruppene kartet spør «Skjul navn» om når ingen maske står. `cofactors` og `regulation` er
 * også valg i «Skjul navn», men der er de kolonner i banearket (SheetView leser
 * `app.hidden` selv). På kartet er de maskegrupper nøklet på reaksjons-id, og uten maske
 * skjuler de ingenting: kolonnevalget i banearket skal ikke ta reguleringstegn og
 * kofaktorbuer bort fra kartet.
 */
const MAP_HIDE_GROUPS = ['enzymes', 'metabolites', 'structures', 'routes'] as const

function isMapHideGroup(group: MaskGroup): group is (typeof MAP_HIDE_GROUPS)[number] {
  return (MAP_HIDE_GROUPS as readonly string[]).includes(group)
}

/**
 * Et klikk på kartet mens en øktmaske står (src/quiz/mask.ts) og ikke avslører selv: det
 * som ble klikket, for øvingen å lese. `seq` øker for hvert klikk.
 */
export interface MaskClick {
  /** Gruppen til en blank etikett, eller null for noe som ikke er blankt. */
  group: MaskGroup | null
  /** Hva som ble klikket (data-kind), når det kan velges. */
  kind: SelectableKind | null
  id: string
  /** Pilen klikket hørte til (et enzymnavn står ved én pil), når det var en. */
  reaction?: string
  seq: number
}

/** Navnegruppene «Skjul navn» på kartet kan skjule. */
export type NameGroup = Extract<HideGroup, 'enzymes' | 'metabolites'>

/**
 * Ønske om at kartet skal fly til en innføring. `seq` øker for hvert ønske, slik at
 * en $effect i kartet også fyrer når samme innføring bes om to ganger.
 */
export interface FocusRequest {
  ref: EntityRef
  seq: number
  /** Stasjonen (nodenøkkel) når et stoff står flere steder: øvingen ber om den i temaet. */
  node?: string
}

const HIDE_STORAGE_KEY = 'metabolismekart:skjult'
const LAYERS_STORAGE_KEY = 'metabolismekart:lag'

/**
 * Lagene som kan slås av i panelet «Lag». `planned` er antydningene for veier som ikke er
 * tegnet, `cellnames` navnene på organellene og rommene i celletegningen.
 */
export const MAP_LAYERS = ['planned', 'cellnames'] as const
export type MapLayer = (typeof MAP_LAYERS)[number]

/** Lagene som var slått av sist. Alt står på når ingenting er lagret. */
function readLayersOff(): MapLayer[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(LAYERS_STORAGE_KEY) ?? '[]')
    if (Array.isArray(stored)) return MAP_LAYERS.filter((layer) => stored.includes(layer))
  } catch {
    // Lagring er slått av eller innholdet er ugyldig. Da står alle lagene på.
  }
  return []
}

function noneHidden(): Record<HideGroup, boolean> {
  return {
    enzymes: false,
    metabolites: false,
    cofactors: false,
    regulation: false,
    structures: false,
    routes: false,
  }
}

/** Hva som var skjult sist, slik at selvtesten overlever at siden lastes på nytt. */
function readHidden(): Record<HideGroup, boolean> {
  const hidden = noneHidden()
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(HIDE_STORAGE_KEY) ?? '[]')
    if (Array.isArray(stored)) {
      for (const group of HIDE_GROUPS) hidden[group] = stored.includes(group)
    }
  } catch {
    // Lagring er slått av eller innholdet er ugyldig. Da starter alt synlig.
  }
  return hidden
}

class AppStore {
  /** Gjeldende visning, speilet fra URL-hashen. */
  route = $state<Route>({ view: 'map', reaction: null })

  /** Det som er valgt (detaljpanelet viser dette), eller null. */
  selected = $state<EntityRef | null>(null)

  /** Hva som er skjult for selvtest. Felles for kartet og banearket. */
  hidden = $state<Record<HideGroup, boolean>>(noneHidden())

  /** Det som er avslørt mens noe er skjult, som «gruppe:nøkkel». Les med isHidden(). */
  #revealed = new SvelteSet<string>()

  /** Siste ønske om å fly til noe på kartet. Settes av dyplenker og av flyTo(). */
  focusRequest = $state<FocusRequest | null>(null)

  /** Veien banearket sist viste, slik at lenken «Baneark» går tilbake dit. */
  sheetPathway = $state<string | null>(null)

  /**
   * Ukevalget («Moduluke» på kartet og i banearket), speilet i adressen som
   * ?moduluke=13&modus=tom. Null = alle uker. Endres med setWeek().
   */
  week = $state<WeekFilter | null>(null)

  /**
   * Fokus på én vei (eller området den står i) på kartet, speilet i adressen som
   * ?fokus=oxphos&utvid=omrade. Null = ingen fokus. Endres med setFocus(). Om veien finnes
   * og er tegnet, avgjør kartet (src/derive/focus.ts): en ukjent vei gir ingen fokus.
   */
  focus = $state<FocusFilter | null>(null)

  /**
   * Teller som øker når adressen bytter fokus i en åpen fane (lenke, Tilbake, adressefeltet).
   * Kartet tilpasses da veiene i fokus, som når siden lastes med fokus i adressen. Et klikk
   * på et veinavn flyr selv og øker den ikke.
   */
  focusFromAddress = $state(0)

  /**
   * Familien som er fremhevet («Fremhev tema» i panelet «Lag»), speilet i adressen som
   * ?tema=lipid. Null = ingen. Endres med setFamily().
   */
  family = $state<FamilyChoice | null>(null)
  /**
   * Vevet som er fremhevet («Fremhev vev» i panelet «Lag»), i adressen som ?vev=erythrocyte.
   * Null = ingen. Endres med setTissue(). Temaet og vevet utelukker hverandre.
   */
  tissue = $state<TissueChoice | null>(null)

  /**
   * Hvor man er i reisen «Følg et molekyl» (reise, trinn og valg), speilet i adressen som
   * ?reise=glucose&steg=pfk1&valg=oxygen:aerobic. Null = ingen reise på kartet. Endres med
   * setTrip(). Tilstanden og regnskapet ligger i src/store/journey.svelte.ts, som leser dette.
   */
  trip = $state<JourneyQuery | null>(null)

  /** Lagene som er slått av i panelet «Lag». Huskes i nettleseren, ikke i adressen. */
  layersOff = $state<MapLayer[]>([])

  /**
   * Masken for øvingsøkten som går (src/quiz/mask.ts), ferdig regnet ut for innholdet, eller
   * null. Mens den står, avgjør den alene hva kartet skjuler: «Skjul navn» (`hidden`) står
   * urørt og gjelder igjen når masken fjernes. Lagres ikke. Endres med setMask().
   */
  mask = $state.raw<ResolvedMask | null>(null)

  /** Siste klikk på kartet under en maske som ikke avslører selv (se MaskClick). */
  maskClick = $state<MaskClick | null>(null)

  /**
   * Detaljpanelet kan åpnes under masken («Les mer» etter svar, SPEC §2.0). Øvingen slår det
   * på etter svar og av ved neste oppgave. Av hver gang masken byttes.
   */
  maskPanel = $state(false)

  /** Det som er avslørt under masken, som «gruppe:nøkkel». Tømmes når masken byttes. */
  #maskRevealed = new SvelteSet<string>()
  #clickSeq = 0

  #seq = 0
  /** Sant etter første lesing av adressen (da tilpasser kartet seg når det monteres). */
  #ready = false

  constructor() {
    if (typeof window === 'undefined') return
    this.hidden = readHidden()
    this.layersOff = readLayersOff()
    this.#applyHash()
    this.#ready = true
    window.addEventListener('hashchange', () => this.#applyHash())
  }

  /* ----- valg ----- */

  /**
   * Velg en innføring (eller null for å lukke). I kartvisningen følger URL-en med:
   * en valgt reaksjon gir #/r/<id>, alt annet gir #/kart. Et enzym er valgt gjennom
   * trinnet det står på, så `reactionId` oppgis da for at lenken skal kunne deles.
   * Flytter ikke kartet. Bruk flyTo() for det.
   */
  select(ref: EntityRef | null, reactionId: string | null = null): void {
    this.selected = ref
    if (this.route.view !== 'map') return
    this.#go({ view: 'map', reaction: ref?.kind === 'reaction' ? ref.id : reactionId })
  }

  /**
   * Bytt til kartet, velg innføringen og be kartet fly dit. `node` velger stasjonen når et
   * stoff står flere steder (pyruvat i cytosol og i matriks).
   */
  flyTo(ref: EntityRef, node?: string): void {
    this.selected = ref
    this.#requestFocus(ref, node)
    this.#go({ view: 'map', reaction: ref.kind === 'reaction' ? ref.id : null })
  }

  isSelected(kind: SelectableKind, id: string): boolean {
    return this.selected?.kind === kind && this.selected.id === id
  }

  /* ----- navigasjon ----- */

  showMap(): void {
    this.#go({
      view: 'map',
      reaction: this.selected?.kind === 'reaction' ? this.selected.id : null,
    })
  }

  /** Åpne banearket. Uten id vises veien som ble vist sist, ellers første aktive vei. */
  showSheet(pathwayId: string | null = null): void {
    if (pathwayId) this.sheetPathway = pathwayId
    this.#go({ view: 'sheet', pathway: pathwayId ?? this.sheetPathway })
  }

  /* ----- ukevalget ----- */

  /**
   * Velg en moduluke (eller null for alle). Adressen oppdateres uten en ny innføring i
   * historikken, så Tilbake-knappen ikke må gjennom hvert ukevalg.
   */
  setWeek(filter: WeekFilter | null): void {
    this.week = filter
    this.#syncQuery()
  }

  /* ----- fokus ----- */

  /**
   * Slå fokus på en vei på (eller av med null). Som ukevalget oppdateres adressen uten en
   * ny innføring i historikken.
   */
  setFocus(filter: FocusFilter | null): void {
    this.focus = filter
    this.#syncQuery()
  }

  /* ----- tema og lag ----- */

  /**
   * Fremhev veiene i en familie (eller ingen med null). Som ukevalget oppdateres adressen
   * uten en ny innføring i historikken.
   */
  setFamily(family: FamilyChoice | null): void {
    this.family = family
    if (family) this.tissue = null
    this.#syncQuery()
  }

  /** Fremhev veiene som går i et vev (eller ingen med null). Slår av temaet. */
  setTissue(tissue: TissueChoice | null): void {
    this.tissue = tissue
    if (tissue) this.family = null
    this.#syncQuery()
  }

  /** Knappen for et vev: slå det på og åpne innføringen om det, eller slå det av. */
  toggleTissue(tissue: TissueChoice, entry: string): void {
    const turnOn = this.tissue !== tissue
    this.setTissue(turnOn ? tissue : null)
    if (turnOn) this.select({ kind: 'histology', id: entry })
  }

  /**
   * Sett hvor man er i reisen (eller null når den forlates). Som ukevalget oppdateres
   * adressen uten en ny innføring i historikken, så Tilbake-knappen ikke må gjennom hvert
   * trinn.
   */
  setTrip(trip: JourneyQuery | null): void {
    if (sameJourneyQuery(trip, this.trip)) return
    this.trip = trip
    this.#syncQuery()
  }

  /** Sant når laget står på (alle lag står på til de slås av). */
  layerOn(layer: MapLayer): boolean {
    return !this.layersOff.includes(layer)
  }

  setLayer(layer: MapLayer, on: boolean): void {
    this.layersOff = on
      ? this.layersOff.filter((l) => l !== layer)
      : [...new Set([...this.layersOff, layer])]
    try {
      window.localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(this.layersOff))
    } catch {
      // Lagring er slått av. Valget gjelder da bare til siden lastes på nytt.
    }
  }

  /* ----- øktmasken ----- */

  /**
   * Sett masken for en øvingsøkt (eller null for å fjerne den). Det som var avslørt under
   * forrige maske, skjules igjen. «Skjul navn» og det som er avslørt der, røres ikke.
   */
  setMask(mask: ResolvedMask | null): void {
    this.#maskRevealed.clear()
    this.maskClick = null
    this.maskPanel = false
    this.mask = mask
    // En reaksjon i adressen (#/r/<id>) kan røpe et skjult enzymnavn: kartet går til #/kart.
    if (mask && this.route.view === 'map' && this.route.reaction !== null) {
      this.#go({ view: 'map', reaction: null })
    }
  }

  /** Slå detaljpanelet under masken på («Les mer» etter svar) eller av (neste oppgave). */
  setMaskPanel(on: boolean): void {
    this.maskPanel = on
  }

  /** Avslører et klikk på en blank etikett navnet? Ja uten maske («Skjul navn»). */
  get clickReveals(): boolean {
    return this.mask?.mask.clickReveals ?? true
  }

  /** Blanke etiketter har fast lengde (masken ber om det). Uten maske: som før. */
  get fixedBlanks(): boolean {
    return this.mask?.mask.fixedBlanks ?? false
  }

  /**
   * Kan noe i gruppen stå blankt nå? Til etiketter som ellers ville nevnt et navn (et
   * reaksjonsnavn i skjermleseretiketten). Uten maske: «Skjul navn» for gruppen.
   */
  blanking(group: MaskGroup): boolean {
    if (this.mask) return this.mask.any(group)
    return isMapHideGroup(group) && this.hidden[group]
  }

  /** Nevner teksten et navn masken skjuler? Alltid usant uten maske. */
  mentionsHidden(text: string): boolean {
    if (!this.mask) return false
    return this.mask.mentionsHidden(text, (key) => this.#maskRevealed.has(key))
  }

  /**
   * Et klikk på kartet under en maske som ikke avslører selv (`clickReveals` av): klikket
   * meldes i `maskClick`, og ingenting avsløres eller velges.
   */
  noteMaskClick(click: Omit<MaskClick, 'seq'>): void {
    this.#clickSeq += 1
    this.maskClick = { ...click, seq: this.#clickSeq }
  }

  /* ----- skjul for selvtest ----- */

  /**
   * Slå skjuling av eller på for én gruppe. Når den slås på, skjules alt i den gruppen
   * på nytt. Det som er avslørt i de andre gruppene, står urørt.
   */
  setHidden(group: HideGroup, hidden: boolean): void {
    if (hidden && !this.hidden[group]) {
      // Det som er avslørt under «Skjul navn», ikke under en maske som står samtidig.
      for (const entry of [...this.#revealed]) {
        if (entry.startsWith(`${group}:`)) this.#revealed.delete(entry)
      }
    }
    this.hidden[group] = hidden
    this.#storeHidden()
  }

  toggleHidden(group: HideGroup): void {
    this.setHidden(group, !this.hidden[group])
  }

  /**
   * Det som er avslørt nå: under en maske det som er avslørt i økten, ellers det som er
   * avslørt under «Skjul navn». Slik endrer en økt aldri det som var avslørt før den.
   */
  get #shown(): SvelteSet<string> {
    return this.mask ? this.#maskRevealed : this.#revealed
  }

  /**
   * Avslør én ting i en gruppe (for navn: id-en til metabolitten eller enzymet). Under en
   * maske avslører det også det hovedregelen blanket fordi det nevner dette navnet (UDP-glukose
   * når glukose avsløres), så «Vis svar» kan bruke reveal() uten å løse masken på nytt.
   */
  reveal(group: MaskGroup, key: string): void {
    this.#shown.add(`${group}:${key}`)
  }

  /** Skjul én ting som er avslørt, igjen (øvingen: et feil svar i runde B skjules til neste gang). */
  conceal(group: MaskGroup, key: string): void {
    this.#shown.delete(`${group}:${key}`)
  }

  /** Skjul det som er avslørt igjen: i én gruppe, eller i alle. */
  resetRevealed(group?: MaskGroup): void {
    const shown = this.#shown
    if (!group) {
      shown.clear()
      return
    }
    for (const entry of [...shown]) {
      if (entry.startsWith(`${group}:`)) shown.delete(entry)
    }
  }

  /** Antall ting som er avslørt akkurat nå, på tvers av gruppene. */
  get revealedCount(): number {
    return this.#shown.size
  }

  /** Antall ting som er avslørt i de gitte gruppene (merkene i statuslinjen over kartet). */
  revealedIn(groups: readonly MaskGroup[]): number {
    let count = 0
    for (const entry of this.#shown) {
      if (groups.some((group) => entry.startsWith(`${group}:`))) count++
    }
    return count
  }

  isRevealed(group: MaskGroup, key: string): boolean {
    return this.#shown.has(`${group}:${key}`)
  }

  /**
   * Skal dette vises som en blank etikett eller rute (eller tegnes nøytralt) akkurat nå?
   * Det ene stedet tegnekoden spør. Under en øktmaske svarer masken, ellers «Skjul navn».
   */
  isHidden(group: MaskGroup, key: string): boolean {
    if (this.mask) {
      if (this.#maskRevealed.has(`${group}:${key}`)) return false
      if (this.mask.direct(group, key)) return true
      // Skjult bare fordi navnet nevner et svar: står igjen når svarene er avslørt i økten.
      return this.mask.sources(group, key).some((source) => !this.#maskRevealed.has(source))
    }
    return isMapHideGroup(group) && this.hidden[group] && !this.#revealed.has(`${group}:${key}`)
  }

  /* ----- internt ----- */

  #storeHidden(): void {
    try {
      const groups = HIDE_GROUPS.filter((group) => this.hidden[group])
      window.localStorage.setItem(HIDE_STORAGE_KEY, JSON.stringify(groups))
    } catch {
      // Lagring er slått av. Valget gjelder da bare til siden lastes på nytt.
    }
  }

  #requestFocus(ref: EntityRef, node?: string): void {
    this.#seq += 1
    this.focusRequest = node ? { ref, seq: this.#seq, node } : { ref, seq: this.#seq }
  }

  #go(wanted: Route): void {
    // Under en øktmaske står kartet på #/kart: reaksjons-id-en i #/r/<id> er ofte det
    // engelske enzymnavnet, og adressefeltet ville røpe svaret (SPEC §2.0, hovedregelen).
    const route: Route =
      this.mask && wanted.view === 'map' && wanted.reaction !== null
        ? { view: 'map', reaction: null }
        : wanted
    if (sameRoute(route, this.route)) return
    this.route = route
    if (typeof window !== 'undefined') {
      window.location.hash = this.#hashFor(route)
    }
  }

  /**
   * Adressen for en rute, med ukevalget. Kinetikkvisningen har sine egne parametre
   * (oppgavetype og frø) og bruker ikke ukevalget, og «Øv» har sitt eget pensumvalg, som
   * er lagret sammen med fremdriften (src/quiz/weekLink.ts). Der skrives valget derfor
   * ikke inn i adressen. Det huskes likevel, og står i adressen igjen når man går tilbake
   * til kartet eller banearket.
   */
  #hashFor(route: Route): string {
    const hash = formatRoute(route)
    const week = usesWeekQuery(route) ? withWeekQuery(hash, this.week) : hash
    const family = familyQueryFor(focusQueryFor(week, route, this.focus), route, this.family)
    return journeyQueryFor(tissueQueryFor(family, route, this.tissue), route, this.trip)
  }

  /**
   * Skriv ukevalget og fokus inn i adressen der den står nå, uten å lage en ny innføring i
   * historikken.
   */
  #syncQuery(): void {
    if (typeof window === 'undefined') return
    let hash = window.location.hash
    if (usesWeekQuery(this.route)) hash = withWeekQuery(hash, this.week)
    hash = focusQueryFor(hash, this.route, this.focus)
    hash = familyQueryFor(hash, this.route, this.family)
    hash = tissueQueryFor(hash, this.route, this.tissue)
    hash = journeyQueryFor(hash, this.route, this.trip)
    if (hash === window.location.hash) return
    try {
      window.history.replaceState(window.history.state, '', hash)
    } catch {
      // Historikken kan ikke skrives (innebygd visning). Valget gjelder likevel i appen.
    }
  }

  #applyHash(): void {
    const previous = this.route
    const route = parseHash(window.location.hash)
    // En adresse som nevner ukevalget, bestemmer det. En lenke inne i appen uten det
    // (#/ark, #/kinetikk) beholder valget, og adressen får det med igjen.
    const stated = hasWeekQuery(window.location.hash)
    if (stated) this.week = parseWeekQuery(window.location.hash)
    // Fokus på samme måte, men bare på kartet: banearket og de andre visningene har ingen
    // fokus, og en lenke dit fjerner den ikke.
    const focusStated = hasFocusQuery(window.location.hash)
    if (focusStated && usesFocusQuery(route)) {
      const before = this.focus
      this.focus = parseFocusQuery(window.location.hash)
      const after = this.focus
      const changed = before?.pathway !== after?.pathway || before?.area !== after?.area
      if (changed && this.#ready && after) {
        this.focusFromAddress += 1
        // En vei som var valgt, hører til det forrige fokuset: panelet lukkes, som når
        // siden lastes med fokus i adressen.
        if (this.selected?.kind === 'pathway' && this.selected.id !== after.pathway) {
          this.selected = null
        }
      }
    }
    // Temaet som fokus: bare på kartet, og en lenke til banearket fjerner det ikke.
    const familyStated = hasFamilyQuery(window.location.hash)
    if (familyStated && usesFamilyQuery(route)) this.family = parseFamilyQuery(window.location.hash)
    // Vevet på samme måte. Et tema i adressen slår vevet av, og omvendt.
    const tissueStated = hasTissueQuery(window.location.hash)
    if (route.view === 'map') {
      if (tissueStated) {
        this.tissue = parseTissueQuery(window.location.hash)
        if (this.tissue) this.family = null
      } else if (familyStated && this.family) this.tissue = null
    }
    // Reisen som temaet. En adresse uten reisen (en lenke inne i appen) beholder den.
    const tripStated = hasJourneyQuery(window.location.hash)
    if (tripStated && usesJourneyQuery(route)) this.trip = parseJourneyQuery(window.location.hash)
    this.route = route
    // En adresse med fokus som ikke gjelder der (banearket) eller er skrevet annerledes enn
    // appen skriver den (ugyldig `utvid`), rettes.
    const hash = window.location.hash
    const focusStale = focusStated && focusQueryFor(hash, route, this.focus) !== hash
    const familyStale = familyStated && familyQueryFor(hash, route, this.family) !== hash
    const tissueStale = tissueQueryFor(hash, route, this.tissue) !== hash
    const tripStale = tripStated && journeyQueryFor(hash, route, this.trip) !== hash
    if (
      (!stated && this.week) ||
      (!focusStated && this.focus && usesFocusQuery(route)) ||
      (!familyStated && this.family && usesFamilyQuery(route)) ||
      (!tripStated && this.trip && usesJourneyQuery(route)) ||
      focusStale ||
      familyStale ||
      tissueStale ||
      tripStale
    ) {
      this.#syncQuery()
    }
    if (route.view === 'sheet') {
      if (route.pathway) this.sheetPathway = route.pathway
      return
    }
    // De gamle fanene i «Øv» (#/ov/kort osv.) sendes videre til #/ov (SPEC §3.5). Ruten husker
    // hvor man kom fra, så siden kan si at oppgavene er flyttet inn i kartet.
    const redirect = route.view === 'quiz' ? quizRedirect(window.location.hash) : null
    if (redirect) {
      try {
        window.history.replaceState(window.history.state, '', redirect)
      } catch {
        // Historikken kan ikke skrives (innebygd visning). Siden vises likevel.
      }
    }
    // Kinetikk, «Vev» og «Øv» har ingen egen tilstand her: fanen ligger i ruten.
    if (route.view !== 'map') return
    // Vår egen navigasjon (select, flyTo) har allerede satt ruten. Da er valget gjort,
    // og kartet står der det skal.
    if (sameRoute(route, previous)) return
    // Ellers er det en dyplenke, Tilbake-knappen eller en lenke fra banearket. Kartet
    // kan ha vært borte i mellomtiden, så det bes alltid om å fly dit.
    if (route.reaction) {
      const ref: EntityRef = { kind: 'reaction', id: route.reaction }
      this.selected = ref
      this.#requestFocus(ref)
    } else if (previous.view === 'map' && previous.reaction) {
      // Tilbake fra #/r/<id> til #/kart: reaksjonen (eller enzymet på den) lukkes.
      if (this.selected?.kind === 'reaction' || this.selected?.kind === 'enzyme') {
        this.selected = null
      }
    }
  }
}

export const app = new AppStore()
