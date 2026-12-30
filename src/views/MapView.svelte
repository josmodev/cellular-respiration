<!--
  Kartvisningen: kartet (MapCanvas), kontrollene over det og detaljpanelet.

  Props
    graph: Graph   hele det lastede innholdet og layouten (src/model/graph.ts). Statisk.

  Kontrollene (src/map/rail, INTEGRATION.md del 6):
    - skinnen (MapRail) langs venstre kant: Søk, Følg, Øv, Moduluke, Fokus, Skjul navn, Lag og
      Tegn, så zoom, «Tilpass» og «Cellen». På smal skjerm (≤ 720 px) en linje nederst. På
      smal skjerm står «Søk» i panelet «Lag», på telefon også «Tegn».
    - ett panel om gangen (RailFlyout) ved siden av skinnen, eller som et ark over linjen
      nederst på smal skjerm. Esc lukker panelet, så detaljpanelet.
    - statuslinjen (StatusLine) nederst i midten: zoomnivået og det som er slått på
      (moduluke, fokus, skjulte navn), som merker som fjernes med ett klikk.

  Fokus (src/derive/focus.ts): slås på fra «Fokus» i skinnen (V), som lister veiene på
  kartet, med et klikk på et veinavn på kartet, med knappene øverst i detaljpanelet, eller
  fra et merke «fra …» på kartet. Under en reise er «Fokus» slått av: reisen toner ned
  kartet selv. Merket «Fokus: …» i
  statuslinjen slår det av (Esc gjør det samme når ingenting annet er åpent), og har en
  knapp som utvider fokus til hele området veien står i (områdene i «Øv»). Mens en økt
  går, er fokus slått av, så det ikke røper svar.

  Felles tilstand leses fra `app` (src/store/app.svelte.ts): valgt innføring, ønske om å
  fly til noe, «Skjul navn» (enzymer, metabolitter og strukturformler), ukevalget og temaet
  («Fremhev tema» i panelet «Lag», merket «Tema: lipider» i statuslinjen).

  «Følg et molekyl» (src/store/journey.svelte.ts): startes fra «Følg» i skinnen. Mens reisen
  pågår, er høyre panel reiseloggen (DetailPanel i modusen «reise»), kartet flyr til hvert
  steg, og tastene ← → Home End 1–9 A B styrer reisen. Esc lukker først en detalj som er
  åpnet fra kartet, så forlates reisen. Er reisen forlatt midtveis, står «Fortsett reisen ·
  steg n →» i statuslinjen, med en egen × ved siden av som fjerner merket (reisen huskes
  under «Følg»). Forlates reisen på siste steg, står ikke merket (journey.leave).

  Øving (src/quiz/practice.svelte.ts, SPEC.md §2–3): «Øv» i skinnen (Ø eller O) viser
  trappen for temaet i fokus og starter trinn 1, 2 og 3. Mens økten går, står oppgavelinjen
  (CardTask for trinn 1 og trinn 3 runde C, RecallTask for trinn 2, RegTask for trinn 3
  runde A og B, med ringer og tegn ved enzymene på kartet) nederst i kartet, masken
  skjuler det oppgaven spør om, og statuslinjen har merket «Øv: … ×». Lukkes økten uten å
  avsluttes (Esc), står «Fortsett øvingen →». Reisen og økten går aldri samtidig: den ene
  settes på pause når den andre starter. Første gang i et tema kan «Se veien først» åpne
  reisen på riktig etappe (økten venter på pause). Adressen #/kart?ov=<tema>&trinn=1
  starter en økt (src/quiz/practiceLink.ts).

  Søk (src/derive/search.ts, SearchPanel): S eller / åpner panelet med feltet i fokus. Et
  treff lukker panelet og går gjennom app.flyTo, som en dyplenke. Søket er slått av under en
  økt, en maske, et eksamenssett eller dagens repetisjon, en reise og når navn er skjult
  (searchBlocked), så det ikke røper svar.

  Layoutmodus: `npm run dev` og åpne /?layout=1. Da kan stasjonene dras, og en knapp
  kopierer layout-YAML-en. Finnes bare i utviklingsbygget.
-->
<script lang="ts">
  import Icon from '../ui/Icon.svelte'
  import { onMount, tick, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import {
    focusablePathways,
    focusChoices,
    focusFamily,
    focusMenu,
    type FocusScope,
    focusScope,
    pickedFocus,
  } from '../derive/focus'
  import { weekIndex } from '../derive/moduleWeeks'
  import { farLayout } from '../derive/far'
  import { stageSegments } from '../derive/journey'
  import {
    choiceSigns,
    innerOf,
    type JourneyAction,
    markerOf,
    markerToken,
    placeOf,
    recallMask,
    timesHiddenOn,
    routeMarks,
    type StartFlag,
    stageMarks,
    stepCamera,
    stepPaths,
    trailOf,
    type TripScene,
    waitingPlace,
  } from '../derive/journeyMap'
  import { computeLayout } from '../derive/layout'
  import DetailPanel from '../map/DetailPanel.svelte'
  import { layoutYaml } from '../map/layoutMode'
  import Legend from '../map/Legend.svelte'
  import type { Lod } from '../map/lod'
  import '../map/map.css'
  import MapCanvas from '../map/MapCanvas.svelte'
  import { FAR_UI, FOCUS_UI, PANEL_UI, UI, WEEK_UI } from '../map/nb'
  import {
    blockedTools,
    maskBlocked,
    nameGroupsHidden,
    openTool,
    searchBlocked,
  } from '../map/rail/blocked'
  import FocusPanel from '../map/rail/FocusPanel.svelte'
  import FollowPanel from '../map/rail/FollowPanel.svelte'
  import HidePanel from '../map/rail/HidePanel.svelte'
  import LayerPanel from '../map/rail/LayerPanel.svelte'
  import MapRail from '../map/rail/MapRail.svelte'
  import '../map/rail/rail.css'
  import RailFlyout from '../map/rail/RailFlyout.svelte'
  import SearchPanel from '../map/rail/SearchPanel.svelte'
  import { buildSearchIndex, type SearchHit } from '../derive/search'
  import { visibleRects } from '../map/rail/rects'
  import StatusLine from '../map/rail/StatusLine.svelte'
  import { RAIL_UI, type RailTool } from '../map/rail/text'
  import WeekPanel from '../map/rail/WeekPanel.svelte'
  import { buildLegendFacts } from '../map/view'
  import { JOURNEY_MAP_UI } from '../map/journey/text'
  import { choiceMiss, emphasisMiss, pathwayFamilies } from '../map/family'
  import { loadActivity, tissuePathways } from '../tissue/activity'
  import { routeEmphasis, weekArea, weekSummary } from '../map/week'
  import { type Graph, reactionsOfEnzyme } from '../model/graph'
  import type { EntityRef } from '../store/app.svelte'
  import { loadJourneys } from '../model/journey'
  // ØVING-KROK 1 av 3 (src/quiz): oppgavelinjen, panelet i skinnen og tilstanden til økten.
  import { practice, settleOnPageHide } from '../quiz/practice.svelte'
  import CardTask from '../quiz/ui/CardTask.svelte'
  import ExamPanel from '../quiz/ui/ExamPanel.svelte'
  import SetPanel from '../quiz/ui/SetPanel.svelte'
  import { currentKey as setCurrentKey, readDraft, startRun, writeDraft } from '../quiz/setRun'
  import { findSet, planSet } from '../quiz/sets'
  import RecallTask from '../quiz/ui/RecallTask.svelte'
  import RegTask from '../quiz/ui/RegTask.svelte'
  import HubTask from '../quiz/ui/HubTask.svelte'
  import ReviewDone from '../quiz/ui/ReviewDone.svelte'
  import {
    minutesLeftToday,
    minutesOf,
    minutesSpentToday,
    nextBlockIndex,
    planReview,
    siblingResting,
    taskSeconds,
  } from '../quiz/todayReview'
  import type { MapPin } from '../map/pins'
  import { step3CardView } from '../quiz/regTask'
  import PracticePanel from '../map/rail/PracticePanel.svelte'
  import {
    draftChip,
    journeyChip,
    masteryChip,
    pausedMaskChip,
    practiceChip,
    type StatusChip,
  } from '../map/rail/chips'
  import { everythingDraft, loadCatalog } from '../quiz/catalog'
  import { loadQuiz } from '../quiz/load'
  import { cardView } from '../quiz/cardTask'
  import { type MaskKey, maskFor, recipeOf, withHidden, withShown } from '../quiz/mask'
  import { recipeMask, resolveFor } from '../quiz/maskIndex'
  import { parseMaskLink, withoutMaskLink } from '../quiz/maskLink'
  import { stationIn, themePathways } from '../quiz/practiceContext'
  import { hasPracticeParams, parsePracticeLink, withoutPracticeLink } from '../quiz/practiceLink'
  import {
    buildCardRound,
    buildHubRound,
    buildReview,
    buildReviewBlock,
    buildExamRound,
    buildSetSession,
    reviewContext,
    buildPretest,
    buildRound,
    buildStep3Round,
    isFirstVisit,
    journeyStageFor,
    MAP_STEPS,
    offeredRound,
    offeredStep3Round,
    pretestOffered,
    stairOfArea,
    walkPathwayOf,
    walkStops,
  } from '../quiz/practiceStart'
  import { PRACTICE_UI, SET_UI } from '../quiz/practiceText'
  import { inSentence, journeyLock, stageAreaAt } from '../quiz/journeyLink'
  import { quizProgress } from '../quiz/progress.svelte'
  import { mapMastery } from '../quiz/mapMastery'
  import {
    chunkFinished,
    currentItem,
    exampleSeen,
    hasNextChunk,
    postpone,
    revealedUnrated,
    type Session,
    skipIntro,
  } from '../quiz/session'
  import { stairProgressOf } from '../quiz/progress'
  import {
    buildStairs,
    continueStep,
    type Round,
    shownNames,
    stairStatus,
    type StepNo,
  } from '../quiz/stair'
  import { app } from '../store/app.svelte'
  import { journey } from '../store/journey.svelte'
  import { getStructure } from '../structure'

  interface Props {
    graph: Graph
  }

  let { graph }: Props = $props()

  /** Smal skjerm: skinnen blir en linje nederst, panelene og detaljpanelet blir ark. */
  const NARROW = '(max-width: 720px)'

  const layoutMode =
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('layout') === '1'

  // Flyttede stasjoner i layoutmodus: nodenøkkel → verdensposisjon.
  let moved = $state<Record<string, [number, number]>>({})
  let lastMoved = $state<string | null>(null)
  let copyState = $state<'idle' | 'copied' | 'failed'>('idle')

  const map = $derived(computeLayout(graph, moved))
  /** Fagstoffet tegnforklaringen viser i delen om cellen. Kommer fra content/facts.yaml. */
  const cellFacts = $derived(buildLegendFacts(graph, graph.layout.cell))
  const empty = $derived(map.nodes.size === 0)
  // Knappen til strukturformlene vises bare når minst én stasjon har en tegning.
  const hasStructures = $derived(
    [...map.nodes.values()].some((node) => getStructure(node.metabolite) !== undefined),
  )
  const yamlText = $derived(layoutMode ? layoutYaml(graph, moved) : '')
  /** Reisene («Følg et molekyl») som er lagt inn. Panelet «Følg» lister dem. */
  const journeys = $derived(loadJourneys(graph).journeys)
  // Reisen får innholdet før første tegning, så en adresse med ?reise= åpner loggen med en gang.
  journey.attach(untrack(() => graph))

  const inBrowser = typeof window !== 'undefined'

  let canvas = $state<MapCanvas>()
  let lod = $state<Lod>('mid')
  // Settes før kartet tegnes første gang, slik at det tilpasses riktig flate med en gang.
  let narrow = $state(inBrowser && window.matchMedia(NARROW).matches)
  /**
   * Høyden på bunnarket når det står i ro (design/SPEC.md 3.7). Mates bare ved hvile, ikke
   * mens arket dras, så kartet ikke tilpasses for hver piksel (`measuredHeight` er målt).
   */
  let panelHeight = $state(0)
  let measuredHeight = $state(0)

  onMount(() => {
    const query = window.matchMedia(NARROW)
    const onChange = () => (narrow = query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  })

  /* ---------- skinnen og panelet ---------- */

  let rail = $state<MapRail>()
  let flyout = $state<RailFlyout>()
  let searchPanel = $state<SearchPanel>()
  /** Verktøyet som har panelet sitt åpent, eller null. */
  let tool = $state<RailTool | null>(null)
  let railWidth = $state(0)
  let railHeight = $state(0)
  let flyoutWidth = $state(0)
  let flyoutHeight = $state(0)
  let stageEl = $state<HTMLDivElement>()
  let stageWidth = $state(0)
  let statusEl = $state<HTMLDivElement>()
  let loneEl = $state<HTMLButtonElement | null>()

  /** Åpne panelet til et verktøy, eller lukk det når det allerede står åpent. */
  async function toggleTool(next: RailTool): Promise<void> {
    if (tool === next) {
      tool = null
      return
    }
    tool = next
    await tick()
    // Søket: feltet får fokus med en gang, så man kan skrive.
    if (next === 'search') searchPanel?.focusInput()
    else flyout?.focusHeading()
  }

  /** Lukk panelet og sett fokus tilbake på verktøyet det hørte til. */
  function closeTool(): void {
    const was = tool
    tool = null
    if (was) void tick().then(() => rail?.focusTool(was))
  }

  /* ---------- øvingen og detaljpanelet ---------- */

  // ØVING-KROK 2 av 3: under en økt holdes detaljpanelet lukket (det ville vist svaret), til
  // øvingen slipper det til etter svar («Les mer», app.maskPanel). Mens en reise pågår,
  // står reiseloggen i panelet (DetailPanel i modusen «reise»).
  /**
   * Trinn 4 står i høyre panel (SPEC 2.0: høyre plass er én). Mens det står, vises verken
   * detaljpanelet eller reiseloggen der.
   */
  const examShown = $derived(practice.active && practice.session?.step === 4 && !reviewIsFinished())
  /** Telefon: trinn 4-arket er senket til håndtakslinjen, så kartet synes. */
  let examLowered = $state(false)
  /** Telefon, trinn 4 med arket senket: merkene i statuslinjen står rett over arket (SPEC 7). */
  const statusAboveSheet = $derived(narrow && examShown && examLowered)
  // Arket senkes eller heves (telefon): temaet flyttes inn i den frie flaten over det. Arkets
  // nye høyde er målt først etter tegningen (ResizeObserver), så tilpasningen venter til
  // `insetBottom` har endret seg (effekten under), med en reserve om høyden står stille.
  let lastLowered = false
  let examFitPending = false
  let examFitTimer: ReturnType<typeof setTimeout> | undefined
  function fitExamNow(): void {
    examFitPending = false
    clearTimeout(examFitTimer)
    void tick().then(() => fitMaskTheme())
  }
  $effect(() => {
    const lowered = examLowered
    untrack(() => {
      if (lowered === lastLowered) return
      lastLowered = lowered
      if (!examShown || !narrow) return
      examFitPending = true
      clearTimeout(examFitTimer)
      examFitTimer = setTimeout(() => {
        if (examFitPending) fitExamNow()
      }, 400)
    })
  })
  const panelOpen = $derived(
    examShown ||
      ((app.selected !== null || journey.active) && (app.mask === null || app.maskPanel)),
  )
  /** Reiseloggen står i panelet (ikke en detalj som er åpnet fra kartet). */
  const journeyLog = $derived(journey.active && app.selected === null && !practice.active)
  /** Hvor mye av kartets nedre kant oppgavelinjen dekker (0 uten økt). */
  let taskInset = $state(0)
  /** Smal skjerm med detaljarket åpent: bare en stripe av kartet synes. */
  const cramped = $derived(narrow && panelOpen)
  /**
   * Linjen nederst på smal skjerm viker for detaljarket, som står nederst. Knappen til
   * strukturformlene blir stående over detaljarket. Oppgavelinjen står over skinnelinjen.
   */
  const barShown = $derived(!narrow || !panelOpen)

  // På smal skjerm er det plass til ett ark om gangen. Velges noe på kartet (eller i
  // panelet), lukkes panelet, så detaljarket synes.
  $effect(() => {
    if (narrow && panelOpen) untrack(() => (tool = null))
  })

  // En kort beskjed over kartet, for eksempel når det ikke finnes noen strukturformel å
  // zoome til. Forsvinner av seg selv. Står over `$effect.pre` under (reisen er stengt), som
  // kjører allerede når kartet åpnes og skriver hit (kontrollen av Ø10).
  let notice = $state<string | null>(null)
  let noticeTimer: ReturnType<typeof setTimeout> | undefined

  function showNotice(text: string): void {
    notice = text
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => (notice = null), 6000)
  }

  /**
   * Reisen er stengt: et eksamenssett før fasit eller dagens repetisjon står (også på pause)
   * og ikke er ferdig.
   * Reisen ville vist navnene oppgavene spør om (src/quiz/journeyLink.ts).
   */
  // `reviewFinished` står lenger ned; en avledning leses først når noe trenger den.
  const journeyLocked = $derived.by(() => journeyLock(practice.session, reviewFinished))

  /** Verktøyene i skinnen som er slått av nå (en økt, en reise, en maske), med grunnen. */
  const blocked = $derived.by(() => {
    const out = maskBlocked(
      blockedTools({ quiz: practice.active, journey: journey.active }),
      app.mask !== null,
    )
    const locked = journeyLocked
      ? { ...out, follow: PRACTICE_UI.journeyLocked[journeyLocked] }
      : out
    const search = searchBlocked({
      quiz: practice.active,
      mask: app.mask !== null,
      locked: journeyLocked,
      journey: journey.active,
      names: namesHidden,
    })
    return search ? { ...locked, search } : locked
  })

  /** Søkeindeksen: det som er tegnet på kartet (src/derive/search.ts). */
  const searchIndex = $derived(buildSearchIndex(graph, map))

  /**
   * Et treff i «Søk»: panelet lukkes, og kartet flyr dit og velger det (som en dyplenke).
   * Fokus går til overskriften i informasjonspanelet (tabindex="-1" i PanelHeader), så
   * tastaturet og skjermleseren står der det nye er, ikke på BODY.
   */
  function pickSearch(hit: SearchHit): void {
    const { kind, id, node } = hit.entry
    tool = null
    app.flyTo({ kind, id }, node)
    focusPanelTitle()
  }

  let panelEl = $state<HTMLDivElement>()

  /**
   * Fokus til overskriften i informasjonspanelet når det er tegnet. Står det ikke etter noen
   * rammer (ingenting å vise), går fokus tilbake til «Søk», som når panelet lukkes med Esc.
   */
  function focusPanelTitle(): void {
    let tries = 0
    const attempt = () => {
      const title = panelEl?.querySelector<HTMLElement>('.ip-title')
      if (title) title.focus({ preventScroll: true })
      else if (++tries < 10) requestAnimationFrame(attempt)
      else rail?.focusTool('search')
    }
    void tick().then(attempt)
  }
  // Slås et verktøy av mens panelet står åpent (quizen starter, eller en reise starter eller
  // står i adressen mens «Fokus» er åpent), lukkes panelet, så det ikke virker i mellomtiden.
  $effect(() => {
    const off = blocked
    untrack(() => {
      tool = openTool(tool, off)
    })
  })

  /**
   * Høyden på bunnarket i «titt» (piksler): håndtaket, overlinjen, tittelen og merkeraden
   * (design/SPEC.md 3.7, målt i nettleseren ved 390 og 320 px).
   */
  const PEEK_HEIGHT = 128
  /**
   * Bunnarket på smal skjerm har tre høyder: titt, halv (56 %) og full (til topplinjen).
   * Det åpner i halv høyde. Går man til strukturformlene med arket åpent, settes det i titt,
   * så tegningene på kartet får plass over det. Håndtaket øverst bytter høyde (trykk eller
   * dra), et trykk på tittelen i titt åpner arket igjen, og et nytt valg åpner det alltid
   * i halv høyde.
   */
  type SheetSnap = 'peek' | 'half' | 'full'
  let sheetSnap = $state<SheetSnap>('half')
  $effect(() => {
    void app.selected?.kind
    void app.selected?.id
    sheetSnap = 'half'
  })
  const peeking = $derived(narrow && panelOpen && sheetSnap === 'peek' && !journeyLog)
  /** Detaljarket (ikke reiseloggen eller øvingen) på smal skjerm: det har håndtaket. */
  const detailSheet = $derived(narrow && panelOpen && !examShown && !journeyLog)

  /** Arket dras: høyden i piksler mens fingeren er nede, ellers null. */
  let dragHeight = $state<number | null>(null)
  let drag: { y: number; height: number; moved: boolean; stage: number } | null = null
  $effect(() => {
    const height = measuredHeight
    if (dragHeight === null) untrack(() => (panelHeight = height))
  })

  function snapHeights(stage: number): Record<SheetSnap, number> {
    return { peek: PEEK_HEIGHT, half: stage * 0.56, full: stage - SHEET_TOP }
  }

  /** Avstanden fra toppen av kartflaten til arket i full høyde. */
  const SHEET_TOP = 8

  const SHEET_ORDER: SheetSnap[] = ['peek', 'half', 'full']

  /** Et trykk på håndtaket: neste høyde, og fra full høyde rundt til titt. */
  function cycleSheet(): void {
    sheetSnap = SHEET_ORDER[(SHEET_ORDER.indexOf(sheetSnap) + 1) % SHEET_ORDER.length]
  }

  /** Piltastene: ett hakk opp eller ned, og stopp i full høyde og i titt. */
  function stepSheet(direction: 1 | -1): void {
    const next = SHEET_ORDER.indexOf(sheetSnap) + direction
    sheetSnap = SHEET_ORDER[Math.min(SHEET_ORDER.length - 1, Math.max(0, next))]
  }

  function onHandleDown(event: PointerEvent): void {
    const panel = (event.currentTarget as HTMLElement).closest<HTMLElement>('.panel')
    if (!panel || !stageEl) return
    drag = {
      y: event.clientY,
      height: panel.getBoundingClientRect().height,
      moved: false,
      stage: stageEl.getBoundingClientRect().height,
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function onHandleMove(event: PointerEvent): void {
    if (!drag) return
    const dy = event.clientY - drag.y
    if (!drag.moved && Math.abs(dy) < 6) return
    drag.moved = true
    const heights = snapHeights(drag.stage)
    dragHeight = Math.min(heights.full, Math.max(PEEK_HEIGHT, drag.height - dy))
  }

  function onHandleUp(): void {
    if (!drag) return
    const { moved, stage } = drag
    drag = null
    if (!moved) {
      // Et trykk: neste høyde (titt → halv → full → titt).
      cycleSheet()
      return
    }
    const heights = snapHeights(stage)
    const now = dragHeight ?? heights.half
    const nearest = (Object.keys(heights) as SheetSnap[]).reduce((best, snap) =>
      Math.abs(heights[snap] - now) < Math.abs(heights[best] - now) ? snap : best,
    )
    sheetSnap = nearest
    dragHeight = null
  }

  function onHandleKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowUp') stepSheet(1)
    else if (event.key === 'ArrowDown') stepSheet(-1)
    else return
    event.preventDefault()
  }

  /* ---------- den frie delen av kartflaten ---------- */

  const GAP = 12
  /** Luft mellom linjen nederst og kanten, og mellom linjen og et ark over den. */
  const BAR_GAP = 8

  /** Kanten skinnen og et åpent panel dekker til venstre (bred skjerm). */
  const insetLeft = $derived(
    narrow ? 0 : GAP + (railWidth || 62) + GAP + (tool ? (flyoutWidth || 304) + GAP : 0),
  )
  /**
   * Statuslinjen trenger litt bredde. Er vinduet smalt og både detaljpanelet og et panel i
   * skinnen åpne, blir det for lite plass mellom dem: da står den ikke, og merket i skinnen
   * (for eksempel ukenummeret) viser fortsatt at noe er valgt.
   */
  const STATUS_MIN = 200
  const statusSqueezed = $derived(
    !narrow && stageWidth > 0 && stageWidth - insetLeft - GAP < STATUS_MIN,
  )
  /** Det linjen nederst og et åpent ark over den dekker (smal skjerm). */
  const barInset = $derived(
    narrow && barShown
      ? BAR_GAP + (railHeight || 58) + (tool ? BAR_GAP + flyoutHeight : 0) + BAR_GAP
      : 0,
  )
  // På smal skjerm ligger detaljarket over nedre del av kartet. Oppgavelinjen dekker kanten
  // nederst mens en økt går (over statuslinjen, eller over skinnelinjen på smal skjerm).
  const insetBottom = $derived(
    narrow && panelOpen ? (peeking ? PEEK_HEIGHT : panelHeight) : Math.max(taskInset, barInset),
  )
  let examInset = 0
  $effect(() => {
    const inset = insetBottom
    untrack(() => {
      if (examFitPending && Math.abs(inset - examInset) >= 1) fitExamNow()
      examInset = inset
    })
  })

  /** Underkanten av det som står øverst på kartet: merkene i statuslinjen på smal skjerm. */
  function toolbarBottom(): number {
    if (!narrow || !stageEl || !statusEl) return 0
    // Under en økt står merkene over oppgavelinjen nederst (SPEC 7), ikke øverst: da er det
    // ingenting å holde kartet unna øverst (ellers ville «hele cellen» blitt skjøvet ned bak
    // linjen, kompartmentkortene i trinn 1).
    if (taskShown && taskInset > 0) return 0
    // Trinn 4 på telefon med arket senket: merkene står rett over arket (se above-sheet).
    if (statusAboveSheet) return 0
    const rect = statusEl.getBoundingClientRect()
    if (rect.height === 0) return 0
    return rect.bottom - stageEl.getBoundingClientRect().top
  }

  /** Det som står over kartet nederst: statuslinjen, og knappen over detaljarket. */
  function controlRects(): DOMRect[] {
    return visibleRects([statusEl, loneEl])
  }

  // Arket over linjen nederst kom, gikk eller endret høyde: står kartet tilpasset vinduet
  // (Tilpass, Cellen, «Vis ukens veier»), tilpasses det på nytt til flaten over arket. Har
  // man flyttet kartet selv, røres det ikke (se refit i MapCanvas). Detaljarket står
  // utenfor: da er det valgte allerede holdt synlig (keepVisible).
  let lastInset: { inset: number; top: boolean } | null = null
  $effect(() => {
    const inset = barInset
    const top = narrow && chips.length > 0
    untrack(() => {
      if (lastInset !== null && (Math.abs(inset - lastInset.inset) >= 1 || top !== lastInset.top)) {
        void tick().then(() => canvas?.refit())
      }
      lastInset = { inset, top }
    })
  })

  // Når noe velges, eller bunnarket endrer høyde, flyttes kartet akkurat nok til at det
  // valgte ikke havner under panelet. Unntak: et kompartmentkort i trinn 1 har zoomet ut
  // etter svaret (oppgavelinjen blir høyere av baksiden, og kartet skal ikke fly tilbake), og
  // knutepunktene, som står i helcellevisningen.
  $effect(() => {
    const ref = app.selected
    void insetBottom
    if (!ref) return
    untrack(() => {
      if (zoomedOutFor !== null && zoomedOutFor === practiceItemId()) return
      // Knutepunktene står i helcellevisningen: det valgte stoffet og veiene lyser opp der.
      if (practice.active && practice.session?.across) return
      void tick().then(() => canvas?.keepVisible(ref))
    })
  })

  /** Trinn 1, kompartmentkortet som står, har zoomet ut (se over). */
  let zoomedOutFor: string | null = null
  function practiceItemId(): string | null {
    const session = practice.session
    return session ? `${session.seed}:${session.at}` : null
  }
  /**
   * Kompartmentkort etter «Vis svar»: hele cellen i det frie området over oppgavelinjen. Linjen
   * blir høyere av baksiden først etter svaret, så utzoomingen venter til den nye høyden er
   * målt (telefon: ellers havner cellen bak linjen), og gjøres om når linjen endrer høyde
   * mens kortet står (se effekten under).
   */
  function zoomOutForAnswer(): void {
    zoomedOutFor = practiceItemId()
    void tick().then(() =>
      requestAnimationFrame(() => {
        if (zoomedOutFor === practiceItemId()) canvas?.fitWorld()
      }),
    )
  }
  let zoomedInset = 0
  $effect(() => {
    const inset = insetBottom
    untrack(() => {
      const current = zoomedOutFor !== null && zoomedOutFor === practiceItemId()
      if (current && Math.abs(inset - zoomedInset) >= 1) {
        void tick().then(() => canvas?.fitWorld())
      }
      zoomedInset = inset
    })
  })

  /* ---------- moduluken ---------- */

  /** Hva den valgte moduluken inneholder, eller null når alle uker vises. */
  const weekInfo = $derived(app.week ? weekSummary(graph, map, app.week) : null)

  /** «Vis ukens veier»: tilpass kartet til det ukevalget markerer. */
  async function fitWeek(): Promise<void> {
    if (!weekInfo) return
    // På smal skjerm dekker arket kartet: det lukkes først, så kartet får hele flaten.
    if (narrow) tool = null
    await tick()
    if (!canvas?.fitArea(weekArea(weekInfo))) canvas?.fitWorld()
  }

  /* ---------- fokus ---------- */

  /**
   * Områdene i «Øv» (content/questions/areas.yaml): fokus kan utvides til området veien
   * står i. Lastes først når fokus slås på.
   */
  const areas = $derived(app.focus ? loadQuiz().content.areas : [])
  /**
   * Veiene i fokus, eller null. Mens en økt går, er fokus av: nedtoningen og merkene
   * ville vist hvor svaret står.
   */
  const focus = $derived(practice.active ? null : focusScope(graph, map, app.focus, areas))
  /** Veiene man kan slå fokus på fra det som er valgt (raden øverst i detaljpanelet). */
  const choices = $derived(app.selected ? focusChoices(graph, map, app.selected) : [])

  // En adresse med en vei som ikke finnes eller ikke er tegnet, gir ingen fokus. Da fjernes
  // den fra adressen også, så den ikke står der uten å gjøre noe.
  $effect(() => {
    if (app.focus && !practice.active && !focus) untrack(() => app.setFocus(null))
  })

  /** Navnet merket i statuslinjen og knappene viser for en vei. */
  const pathwayName = (id: string) => graph.pathways.get(id)?.name.nb ?? id

  /**
   * Veiene i panelet «Fokus», gruppert etter områdene i «Øv» (focusMenu). Regnes ut bare
   * mens panelet står åpent.
   */
  const focusGroups = $derived(
    tool === 'focus' ? focusMenu(graph, map, loadQuiz().content.areas) : [],
  )

  /**
   * En vei er valgt i panelet «Fokus» (eller «Ingen»). Kartet flyttes bare når det meste av
   * veien ikke står i bildet (showFocus). På smal skjerm dekker panelet kartet, så det
   * lukkes, også etter «Ingen».
   */
  async function pickFocus(pathway: string | null): Promise<void> {
    // Under en økt og en reise er fokus slått av, og panelet lukket (se `blocked`).
    if (blocked.focus) return
    if (narrow) closeTool()
    if (pathway === null) {
      app.setFocus(null)
      return
    }
    app.setFocus(pickedFocus(focus, pathway))
    await tick()
    await tick()
    canvas?.showFocus()
  }

  /* ---------- øktmasken (src/quiz/mask.ts) ---------- */

  /**
   * MIDLERTIDIG KONTROLLINNGANG (etappe Ø2, src/quiz/maskLink.ts): `#/kart?maske=trinn2c&
   * maskeveier=glycolysis` setter en maske uten verktøyet «Øv». Ø3 setter masken selv med
   * app.setMask(recipeMask(…)). Et område fra «Øv» (area-glycolysis) gir veiene sine.
   */
  function maskFromAddress(): void {
    const link = parseMaskLink(window.location.hash)
    if (!link) {
      if (maskFromLink) app.setMask(null)
      maskFromLink = false
      return
    }
    const areaList = loadQuiz().content.areas
    const pathways = [
      ...new Set(
        link.pathways.flatMap((id) => areaList.find((area) => area.id === id)?.pathways ?? [id]),
      ),
    ].filter((id) => graph.pathways.has(id))
    if (pathways.length === 0) return
    // Adressen ber om en maske: en økt som går, settes på pause (de deler kartet).
    practice.pause()
    let mask = maskFor(link.recipe, pathways, link.options)
    if (link.options.asked?.length) mask = withHidden(mask, link.options.asked)
    if (link.show.length > 0) mask = withShown(mask, link.show)
    app.setMask(resolveFor(graph, mask))
    maskFromLink = true
  }
  /** Masken står fordi adressen ba om det (og fjernes når adressen ikke gjør det lenger). */
  let maskFromLink = $state(false)
  if (inBrowser) untrack(maskFromAddress)
  onMount(() => {
    window.addEventListener('hashchange', maskFromAddress)
    return () => {
      window.removeEventListener('hashchange', maskFromAddress)
      // Kartet lukkes: en maske fra adressen hører til kartet.
      if (maskFromLink) app.setMask(null)
    }
  })

  /** Fjern masken (merket i statuslinjen): adressen mister maskeparametrene. */
  function clearMask(): void {
    app.setMask(null)
    maskFromLink = false
    const hash = withoutMaskLink(window.location.hash)
    if (hash === window.location.hash) return
    try {
      window.history.replaceState(window.history.state, '', hash)
    } catch {
      // Historikken kan ikke skrives (innebygd visning). Masken er likevel borte.
    }
  }

  /**
   * Temaets veier som fokus (de som er tegnet): resten av cellen dempes med samme mekanisme
   * som fokus. Null uten maske, eller når masken ikke demper resten.
   */
  const maskFocus = $derived.by((): FocusScope | null => {
    const mask = app.mask?.mask
    if (!mask || !mask.dimOthers) return null
    const focusable = focusablePathways(graph, map)
    const drawn = mask.theme.filter((id) => focusable.has(id))
    if (drawn.length === 0) return null
    return {
      filter: { pathway: drawn[0], area: false },
      anchor: drawn[0],
      pathways: new Set(drawn),
      area: null,
      wide: false,
    }
  })

  // Masken kom eller ble byttet: reisen settes på pause (øving og reise deler kartet), og
  // kartet flyr til temaets veier.
  let lastMaskTheme = ''
  $effect(() => {
    const theme = app.mask?.mask.theme.join(',') ?? ''
    untrack(() => {
      if (app.mask && journey.active) journey.leave()
      if (theme !== '' && theme !== lastMaskTheme) void tick().then(() => fitMaskTheme())
      lastMaskTheme = theme
    })
  })

  /* ---------- øvingen (src/quiz/practice.svelte.ts) ---------- */

  const catalog = loadCatalog()
  /** Trappen i pensum hittil. Regnes ut på nytt når pensumvalget endres. */
  const stairs = $derived(buildStairs(graph, catalog, quizProgress.settings.uptoWeek))
  /**
   * «Farg veiene etter mestring» (SPEC 5.7) virker nå: bryteren er på, og ingen øktmaske står
   * på kartet. Under en økt (også på pause, der masken står) og under kontrollinngangen til
   * maskene er fargen av: den ville vist hvor langt du er kommet i temaet du øver på, og
   * de svake ringene ville pekt ut trinnene du er usikker på.
   */
  const masteryOn = $derived(quizProgress.settings.masteryOnMap && app.mask === null)
  /** Klassen per tema og de svake trinnene, regnet når fremdriften endres. */
  const masteryView = $derived(
    masteryOn ? mapMastery(stairs, quizProgress.saved, new Date()) : null,
  )
  function setMasteryOnMap(on: boolean): void {
    quizProgress.setSettings({ masteryOnMap: on })
  }
  /** Trinnummeret kartet viser per reaksjon (til «Det er trinn 7, …»). */
  const stepNumbers = $derived(new Map(map.edges.map((edge) => [edge.reaction, edge.number])))
  /** Det dagens repetisjon trenger å vite om innholdet (src/quiz/practiceStart.ts). */
  const reviewOptions = $derived(reviewContext(graph, catalog, stairs.uptoWeek))
  /**
   * Dagens repetisjon nå: køen, tidsanslaget og det som venter (SPEC 3.1, 5.3). Rammen gjelder
   * per dag: det som alt er øvd i dag, er trukket fra, så merket tømmes når rammen er brukt.
   */
  const reviewPlan = $derived(
    planReview(stairs, quizProgress.saved, new Date(), {
      ...reviewOptions,
      minutes: minutesLeftToday(quizProgress.saved, new Date()),
    }),
  )
  /** Anslåtte minutter brukt på dagens repetisjon i dag. */
  const reviewSpent = $derived(minutesSpentToday(quizProgress.saved, new Date()))
  /** Oppgaver i dagens repetisjon (merket ved «Øv»). */
  const dueCount = $derived(reviewPlan.entries.length)
  /** «Bytt tema» i panelet. Null: temaet følger det som er valgt på kartet. */
  let pickedArea = $state<string | null>(null)
  /**
   * Temaet i fokus i panelet (SPEC 3.1): «Bytt tema», ellers veien som er valgt på kartet,
   * ellers økten eller temaet du sist øvde på, ellers det første temaet i pensum hittil.
   */
  const practiceArea = $derived.by((): string | null => {
    const open = stairs.areas.filter((stair) => stair.open)
    const known = (id: string | null | undefined) =>
      id && open.some((stair) => stair.area.id === id) ? id : null
    const selectedPathway = app.selected?.kind === 'pathway' ? app.selected.id : null
    const ofSelected = selectedPathway ? catalog.index.ofPathway.get(selectedPathway)?.id : null
    return (
      known(pickedArea) ??
      known(ofSelected) ??
      known(practice.session?.areaId) ??
      known(practice.lastArea) ??
      open.find((stair) => stair.steps[1].unavailable === null)?.area.id ??
      open[0]?.area.id ??
      null
    )
  })

  /** Er trinnet eller veien tegnet på kartet? (Trinn 1: kort uten mål på kartet.) */
  const drawnPathways = $derived(focusablePathways(graph, map))
  function drawnRef(ref: EntityRef): boolean {
    if (ref.kind === 'reaction') return stepNumbers.has(ref.id)
    if (ref.kind === 'pathway') return drawnPathways.has(ref.id)
    return false
  }

  /**
   * Start en runde i et trinn i kartet (trinn 1, 2 og 3). Trinn 2 og 3 uten runde: runden som
   * tilbys. Trinn 1 første gang i temaet: valget «Se veien først» / «Start trinn 1»
   * (SPEC 2.1). `extraNew`: trinn 1 og trinn 3 runde C, så mange nye kort utenom
   * dagsgrensen. Reisen settes på
   * pause, panelet lukkes, og en maske fra adressen (kontrollinngangen) fjernes. Sant når
   * runden startet.
   */
  function startPractice(
    areaId: string,
    step: StepNo,
    round: Round | null = null,
    extraNew?: number,
    options: { choose?: boolean; pretest?: boolean } = {},
  ): boolean {
    const now = new Date()
    const stair = stairOfArea(stairs, areaId)
    // Trinn 2 i et tema uten tegnet vei er strek (SPEC 4.2). Navn fra andre veier skal ikke
    // blandes inn uten forklaring, så adressen gir beskjed i stedet for en økt.
    if (step === 2 && stair?.steps[1].unavailable === 'not-drawn') {
      showNotice(PRACTICE_UI.notBuilt.notDrawn)
      return false
    }
    // Første gang i temaet: valget «Se veien først» / «Prøv et eksamensspørsmål først» /
    // «Start trinn 1» (SPEC 2.1). `choose`: tilbake til valget etter forhåndstesten.
    const first =
      step === 1 && extraNew === undefined && stair !== undefined
        ? options.choose === true ||
          (isFirstVisit(stair, quizProgress.saved) &&
            (seeFirstOf(areaId) !== null ||
              pretestOffered(stairs, catalog, quizProgress.saved, areaId)))
        : false
    const session = options.pretest
      ? buildPretest(stairs, catalog, quizProgress.saved, areaId, now, Date.now())
      : step === 4
        ? buildExamRound(stairs, catalog, quizProgress.saved, areaId, now, Date.now())
        : step === 1
          ? buildCardRound(stairs, quizProgress.saved, areaId, now, Date.now(), {
              ...(extraNew !== undefined ? { extraNew } : {}),
              intro: first ? { kind: 'choose' } : null,
            })
          : step === 2
            ? buildRound(
                stairs,
                quizProgress.saved,
                areaId,
                round ?? offeredRound(quizProgress.saved, areaId),
                now,
                Date.now(),
              )
            : step === 3 && stair
              ? buildStep3Round(
                  stairs,
                  catalog,
                  quizProgress.saved,
                  areaId,
                  round ?? offeredStep3Round(stair, quizProgress.saved, now),
                  now,
                  Date.now(),
                  extraNew !== undefined ? { extraNew } : {},
                )
              : null
    if (!session) {
      showNotice(PRACTICE_UI.empty)
      return false
    }
    if (maskFromLink) clearMask()
    if (journey.active) journey.leave()
    // Utsnittet før økten huskes, så kartet står som før når den avsluttes. En ny runde i en
    // økt som går (eller står på pause), beholder det første.
    if (!practice.session) viewBeforePractice = canvas?.viewNow() ?? null
    app.select(null)
    tool = null
    introJourney = false
    examLowered = false
    settleExam()
    practice.start(session)
    return true
  }

  /** Gjør klart kartet for en ny økt (som startPractice), og start den. */
  function beginSession(session: Session): void {
    if (maskFromLink) clearMask()
    if (journey.active) journey.leave()
    if (!practice.session) viewBeforePractice = canvas?.viewNow() ?? null
    app.select(null)
    tool = null
    introJourney = false
    examLowered = false
    settleExam()
    practice.start(session)
  }

  /**
   * Dagens repetisjon (SPEC 5.3): første blokk i køen. `only`: bare disse nøklene (koblingen
   * nedover fra trinn 4), og oppsummeringen tilbyr veien tilbake til `returnTo`. Sant når den
   * startet.
   */
  function startReview(only?: readonly string[], returnTo?: string): boolean {
    const now = new Date()
    // Det som er igjen av dagens ramme. Er den brukt, ber «Start» uttrykkelig om en runde til
    // med en hel ramme (SPEC 5.3: ellers venter resten til i morgen).
    const left = minutesLeftToday(quizProgress.saved, now)
    const plan = planReview(stairs, quizProgress.saved, now, {
      ...reviewOptions,
      minutes: left > 0 ? left : quizProgress.settings.minutesPerDay,
      ...(only ? { only: new Set(only), minutes: Number.MAX_SAFE_INTEGER / 60 } : {}),
    })
    countedReview = new SvelteSet()
    const session = buildReview(stairs, quizProgress.saved, plan, now, Date.now(), returnTo)
    if (!session) {
      showNotice(PRACTICE_UI.todayEmpty)
      return false
    }
    beginSession(session)
    return true
  }

  /**
   * Dagens repetisjon fører tiden (SPEC 5.4, `days[dag].min`): hver oppgave som besvares første
   * gang, legger sitt tidsanslag til dagen, så rammen gjelder per dag og ikke per start.
   * Søskenregelen (5.2) gir navnekortet karakter der navnet lagres (RecallTask), i alle økter.
   */
  let countedReview = new SvelteSet<string>()
  $effect(() => {
    const session = practice.session
    const review = session?.review
    if (!session || !review) return
    const answered = Object.keys(session.first)
    untrack(() => {
      const kind = review.blocks[review.at]?.kind
      if (!kind) return
      const now = new Date()
      let seconds = 0
      for (const key of answered) {
        if (countedReview.has(key)) continue
        countedReview.add(key)
        seconds += taskSeconds(kind, key, reviewOptions)
      }
      if (seconds > 0) quizProgress.addMinutes(seconds / 60, now)
    })
  })

  /** Knutepunktene, «På tvers» (SPEC 2.8), i helcellevisningen. */
  function startHubs(): boolean {
    const session = buildHubRound(stairs, quizProgress.saved, new Date(), Date.now())
    if (!session) {
      showNotice(PRACTICE_UI.hubsEmpty)
      return false
    }
    beginSession(session)
    return true
  }

  /**
   * Dagens repetisjon går videre av seg selv: når en blokk er ferdig, starter neste blokk som
   * fortsatt har noe å gjøre (søskenregelen kan ha tømt en). Er det ingen, står oppsummeringen
   * (ReviewDone).
   */
  $effect(() => {
    const session = practice.session
    if (!session?.review || !chunkFinished(session) || hasNextChunk(session)) return
    untrack(() => {
      const review = session.review
      if (!review) return
      const now = new Date()
      const keep = (key: string) =>
        !siblingResting(key, stairs, quizProgress.saved, now, reviewOptions) &&
        stairs.tasks.has(key)
      const next = nextBlockIndex(review, keep)
      if (!next) return
      const firsts = Object.values(session.first)
      const carried = {
        ...review,
        answered: (review.answered ?? 0) + firsts.length,
        correct: (review.correct ?? 0) + firsts.filter(Boolean).length,
      }
      const block = buildReviewBlock(
        stairs,
        quizProgress.saved,
        carried,
        next.at,
        next.keys,
        now,
        Date.now(),
      )
      if (!block) return
      settleExam()
      app.select(null)
      practice.update(block)
    })
  })

  /** Dagens repetisjon er ferdig: oppsummeringen står i oppgavelinjen. */
  const reviewFinished = $derived(reviewIsFinished())
  function reviewIsFinished(): boolean {
    const session = practice.session
    if (!session?.review || !chunkFinished(session) || hasNextChunk(session)) return false
    const now = new Date()
    const keep = (key: string) =>
      !siblingResting(key, stairs, quizProgress.saved, now, reviewOptions) && stairs.tasks.has(key)
    return nextBlockIndex(session.review, keep) === null
  }
  const reviewTally = $derived.by(() => {
    const session = practice.session
    const review = session?.review
    if (!session || !review) return { answered: 0, correct: 0 }
    const firsts = Object.values(session.first)
    return {
      answered: (review.answered ?? 0) + firsts.length,
      correct: (review.correct ?? 0) + firsts.filter(Boolean).length,
    }
  })
  const reviewBackTo = $derived.by(() => {
    const id = practice.session?.review?.returnTo
    return id ? (stairOfArea(stairs, id)?.area.name.nb ?? null) : null
  })

  /** Kartutsnittet da økten startet (SPEC 2.0: «Kartet og «Skjul navn» blir som før»). */
  let viewBeforePractice: { x: number; y: number; k: number } | null = null

  /* ---------- første gang i et tema: se veien først (SPEC 2.1) ---------- */

  /**
   * «Se veien først» for temaet: reiseetappen som dekker en av temaets veier, ellers turen
   * langs temaets tegnede trinn. Null når ingen av delene finnes.
   */
  function seeFirstOf(areaId: string): {
    journey: { journey: string; step: string } | null
    stops: string[]
    pathway: string | null
  } | null {
    const stair = stairOfArea(stairs, areaId)
    if (!stair) return null
    const pathways = themePathways(graph, catalog, stair.area, quizProgress.settings.uptoWeek)
    const stage = journeyStageFor(graph, journeys, pathways)
    const drawnStep = (id: string) => stepNumbers.has(id)
    const stops = walkStops(graph, pathways, drawnStep)
    const pathway = walkPathwayOf(graph, pathways, drawnStep)
    return stage || stops.length > 0 ? { journey: stage, stops, pathway } : null
  }
  const seeFirst = $derived(practice.session?.intro ? seeFirstOf(practice.session.areaId) : null)
  /**
   * «Se veien først» åpnet reisen. Oppgaven som står, er ikke vist ennå, så den flyttes
   * ikke bakerst når økten fortsetter (se noteExposed).
   */
  let introJourney = false

  function openIntroJourney(): void {
    const session = practice.session
    const stage = seeFirst?.journey
    if (!session || !stage) return
    introJourney = true
    practice.update(skipIntro(session))
    journey.start(stage.journey)
    journey.goTo(stage.step)
    tool = null
  }

  /**
   * Trinn 4: forlates et spørsmål med stikkordene vist, men uten vurdering (økten avsluttes
   * eller byttes ut, siden lukkes), eller det løste eksempelet etter minst ett stikkord,
   * lagres spørsmålet som vist, så det hviler i tre dager (SPEC 2.5, 5.3). Fritekst lagres
   * ikke.
   */
  function settleExam(): void {
    const session = practice.session
    const left = revealedUnrated(session)
    if (left) quizProgress.markShown(left)
    const seen = exampleSeen(session)
    if (seen && session) {
      quizProgress.markShown(seen)
      quizProgress.markExample(session.areaId, 4)
    }
  }

  /**
   * × på merket «Øv: …» i statuslinjen: avslutt økten. Et eksamenssett som ikke er vurdert
   * ferdig, avsluttes ikke uten å spørre (SPEC 4.3): settet hentes frem, og panelet spør om
   * det skal legges bort eller forkastes.
   */
  function endFromChip(): void {
    const set = practice.session?.set
    if (set && set.phase !== 'done') {
      if (practice.paused) resumePractice()
      setQuit = true
      return
    }
    endPractice()
  }

  /** Spørsmålet «legg bort eller forkast» i settpanelet (SetPanel). */
  let setQuit = $state(false)

  function endPractice(): void {
    settleExam()
    practice.end()
    app.select(null)
    const view = viewBeforePractice
    viewBeforePractice = null
    if (view) void tick().then(() => canvas?.restoreView(view))
  }

  /** Lukk økten uten å avslutte (Esc, ×): «Fortsett øvingen →» står igjen. */
  function pausePractice(): void {
    practice.pause()
    app.select(null)
  }

  /** Esc under en økt: «Les mer» lukkes først, så lukkes økten (med «Fortsett»). */
  function escapePractice(): void {
    if (app.maskPanel && app.selected) app.setMaskPanel(false)
    else pausePractice()
  }

  /**
   * «Fortsett øvingen →». En maske fra adressen (kontrollinngangen) fjernes, som når en runde
   * starter. Viste kartet navnene mens oppgaven sto (practice.exposed), flyttes den bakerst.
   */
  function resumePractice(): void {
    if (maskFromLink) clearMask()
    if (journey.active) journey.leave()
    tool = null
    if (practice.exposed && practice.session) practice.update(postpone(practice.session))
    practice.exposed = false
    introJourney = false
    practice.resume()
  }

  /** Temaets veier i pensum hittil for økten (også på pause), eller ingen. */
  const practiceTheme = $derived.by((): string[] => {
    const session = practice.session
    // Knutepunktene: veiene inn og ut for knutepunktet som står.
    if (session?.across) {
      const key = currentItem(session)?.key
      return key ? [...(stairs.tasks.get(key)?.pathwayIds ?? [])] : []
    }
    // Eksamenssettet: mens du svarer, alle temaene i pensum hittil, ikke bare dem settet spør
    // om. Spørsmålene går på tvers av veiene (knutepunktene), og navn i en nabovei ville røpt
    // svaret. Kartet viser hvor, ikke hva. I gjennomgangen temaet til spørsmålet som står, så
    // kartet flyr dit, og etter siste vurdering temaene i settet.
    if (session?.set) {
      const run = session.set
      const now = setCurrentKey(run)
      const areaIds =
        run.phase === 'answer'
          ? stairs.areas.filter((stair) => stair.open).map((stair) => stair.area.id)
          : (run.phase === 'review' && now ? [now] : run.keys).map(
              (key) => stairs.tasks.get(key)?.areaId ?? '',
            )
      const out: string[] = []
      for (const areaId of new Set(areaIds)) {
        const stair = stairOfArea(stairs, areaId)
        if (!stair) continue
        for (const id of themePathways(graph, catalog, stair.area, quizProgress.settings.uptoWeek))
          if (!out.includes(id)) out.push(id)
      }
      return out
    }
    const stair = session ? stairOfArea(stairs, session.areaId) : undefined
    return stair ? themePathways(graph, catalog, stair.area, quizProgress.settings.uptoWeek) : []
  })

  /**
   * Viser kartet navnene nå, mens en oppgave i økten venter på svar? Da flyttes den bakerst
   * når økten fortsetter (en reise, en annen visning eller en maske fra adressen tok kartet).
   */
  function noteExposed(): void {
    const session = practice.session
    if (introJourney || !session || session.intro !== null) return
    if (session.phase.kind !== 'feedback' && !chunkFinished(session)) {
      practice.exposed = true
    }
  }

  // Masken for økten: oppskriften for runden (runde A: navnetypen i bolken) over temaets
  // veier i pensum hittil. Byttes bare når den endres, så det som er fylt inn, står. Masken
  // står også mens økten er på pause (Esc, ×-lukk): ellers ville kartet vise svaret på
  // oppgaven som venter. Den tas bort når økten avsluttes, når en reise starter, og når
  // adressen setter en egen maske.
  let practiceMaskKey = ''
  /** Trinn 1: kortet som står (hva kartet markerer og skjuler), eller null. */
  const cardsById = new Map(catalog.cards.map((card) => [card.id, card]))
  const practiceCard = $derived.by(
    (): {
      asked: readonly MaskKey[]
      shown: readonly MaskKey[]
      hideRegions?: boolean
    } | null => {
      const session = practice.session
      if (!session || session.intro !== null || session.across) return null
      const cardStep = session.step === 1 || (session.step === 3 && session.round === 'C')
      if (!cardStep) return null
      const item = currentItem(session)
      const card = item ? cardsById.get(item.key) : undefined
      if (!card) return null
      // Trinn 3 runde C: kofaktorbuen er skjult på kort om kofaktorer (src/quiz/regTask.ts).
      if (session.step === 3)
        return { asked: step3CardView(graph, card, drawnRef).asked, shown: [] }
      return cardView(graph, card, drawnRef)
    },
  )
  /**
   * Trinn 1, kompartmentkort: kompartmentnavnene er svaret og står blanke til «Vis svar»
   * (også mens økten står på pause med oppgaven ubesvart).
   */
  const regionsHidden = $derived(
    (practiceCard?.hideRegions ?? false) &&
      practice.session?.phase.kind === 'ask' &&
      !journey.active &&
      !maskFromLink,
  )
  /** Trinn 3 runde A og B: merkene ved enzymene (RegTask setter dem). */
  let regPins = $state<MapPin[]>([])
  const regTaskShown = $derived(practice.session?.step === 3 && practice.session.round !== 'C')
  $effect(() => {
    const session = practice.session && !journey.active && !maskFromLink ? practice.session : null
    const theme = session ? practiceTheme : []
    const names = session ? (session.chunks[session.chunk]?.names ?? 'enzymes') : 'enzymes'
    // Trinn 4 (og forhåndstesten): lukket bok til stikkordene er vist (stage-4: veien som én
    // nøytral strek). Etter «Vis sensorstikkord» står navnene igjen (SPEC 2.5 punkt 5), men
    // reguleringen, merkene og fargen er fortsatt skjult (som i trinn 3), så de ikke røper
    // neste spørsmål. Det løste eksempelet viser stikkordene, så navnene står.
    // Eksamenssettet: lukket bok til gjennomgangen (SPEC 4.3), så navnene som i trinn 4.
    const examOpen =
      session?.step === 4 &&
      (session.set
        ? session.set.phase !== 'answer'
        : session.phase.kind === 'keys' ||
          session.phase.kind === 'rated' ||
          session.intro?.kind === 'example')
    const hubOpen = session?.across === true && session.phase.kind !== 'ask'
    const own = session && !session.across ? session : null
    const stepRecipe = own ? (examOpen ? 'stage-3' : recipeOf(own.step, own.round)) : null
    // Knutepunktene: navnene på veiene inn og ut er blanke (SPEC 2.8).
    // Eksamenssettet før fasit: masken for settet (som trinn 4 over alle temaene i pensum
    // hittil, og ingen navn i resten av cellen heller).
    const recipe = session?.across ? 'hubs' : session?.set && !examOpen ? 'exam-set' : stepRecipe
    // Trinn 1: navnet kortet spør om, er blankt til «Vis svar» (src/quiz/cardTask.ts).
    const card = session ? practiceCard : null
    const asked = card?.asked ?? []
    // Knutepunktene: etter «Vis fasit» står navnene på veiene (SPEC 2.8).
    // Trinn 2: navnene som ikke skal pugges, står på kartet som holdepunkter.
    const recallStair = own?.step === 2 && own.round ? stairOfArea(stairs, own.areaId) : undefined
    const shown: readonly MaskKey[] = hubOpen
      ? theme.map((id) => `routes:${id}` as MaskKey)
      : recallStair && own?.round
        ? shownNames(graph, recallStair, own.round)
        : (card?.shown ?? [])
    const key =
      recipe && theme.length > 0
        ? `${recipe}|${names}|${theme.join(',')}|${asked.join(',')}|${shown.join(',')}`
        : ''
    untrack(() => {
      if (key === practiceMaskKey) return
      const had = practiceMaskKey !== ''
      practiceMaskKey = key
      if (recipe && key) {
        app.setMask(recipeMask(graph, recipe, theme, { names, asked, shown }))
        return
      }
      if (had && practice.session) noteExposed()
      if (had && !maskFromLink) app.setMask(null)
    })
  })

  // Under et eksamenssett eller dagens repetisjon (også på pause) forlates en reise som
  // starter (en adresse med ?reise=), før noe annet på kartet ser den: den ville vist navnene
  // oppgavene spør om. `$effect.pre` kjører før effektene under, så masken står, kartet flyr
  // ikke, og oppgaven regnes ikke som vist.
  $effect.pre(() => {
    if (!journey.active) return
    untrack(() => {
      if (!journeyLocked) return
      journey.leave()
      showNotice(PRACTICE_UI.journeyLocked[journeyLocked])
    })
  })

  // Reisen og økten går aldri samtidig (SPEC 2.0). Starter en reise (panelet «Følg», en
  // adresse med ?reise=, merket «Fortsett reisen»), settes økten på pause.
  // Det som var valgt for oppgaven (for eksempel reaksjonen den spør om), hører til økten: det
  // tas bort, så reisen ikke hopper dit (pickOnRoute) i stedet for til trinnet i adressen
  // (kontrollen av Ø10: `?reise=glucose&steg=pfk1` midt i en oppgave åpnet på heksokinase).
  $effect(() => {
    if (!journey.active) return
    untrack(() => {
      if (practice.active) practice.pause()
      else return
      app.select(null)
    })
  })

  /**
   * × ved merket «Fortsett reisen»: bare merket forsvinner, reisen huskes. Fokus går til
   * «Følg», der reisen kan tas opp igjen, så det ikke faller til BODY med merket.
   */
  function dismissJourneyChip(): void {
    journey.dismiss()
    void tick().then(() => rail?.focusTool('follow'))
  }

  /** Merket «Fortsett reisen»: en økt som går, settes på pause først. */
  function resumeJourney(): void {
    if (practice.active) pausePractice()
    journey.resume()
  }

  /**
   * Når en etappe i reisen er ferdig (SPEC 3.3): temaet etappen hører til, og trinnet øvingen
   * fortsetter på (samme kilde som «Fortsett» i skinnen). Null mens spørsmålet venter, for
   * temaer utenfor pensum hittil, og når alle trinnene er bestått. På telefon også midt i
   * etappen (`end` usann): arket skjuler skinnen med «Øv» (kontrollen av Ø10).
   */
  const journeyPractice = $derived.by(
    (): { areaId: string; name: string; step: StepNo; end: boolean } | null => {
      if (!journey.active || journey.asking) return null
      const at = stageAreaAt(
        journey.route,
        journey.index,
        (id) => catalog.index.ofPathway.get(id)?.id ?? null,
      )
      if (!at || (!at.end && !narrow)) return null
      const areaId = at.area
      const stair = stairOfArea(stairs, areaId)
      if (!stair?.open) return null
      const statuses = stairStatus(stair, stairProgressOf(quizProgress.saved, areaId), new Date())
      const step = continueStep(statuses)
      if (step === null || !MAP_STEPS.includes(step)) return null
      return { areaId, name: inSentence(stair.area.name.nb), step, end: at.end }
    },
  )

  /**
   * «Øv glykolysen: trinn 1 →» i reisen: reisen settes på pause (merket «Fortsett reisen»),
   * og økten starter. Når etappen er sett til ende, regnes «Se veien først» som gjort første
   * gang i temaet (midt i etappen ikke).
   */
  function practiceFromJourney(): void {
    const target = journeyPractice
    if (!target) return
    const stair = stairOfArea(stairs, target.areaId)
    if (target.end && stair && isFirstVisit(stair, quizProgress.saved)) {
      quizProgress.markDay(target.areaId, 'seen')
    }
    pickedArea = target.areaId
    startPractice(target.areaId, target.step)
  }

  /* ---------- eksamenssettene (SPEC 4.3, src/quiz/setRun.ts) ---------- */

  /**
   * Et eksamenssett fra adressen (`ov=sett:<id>`). Står et sett alt i gang (i økten eller i
   * utkastet i fanen), fortsetter det: samme sett går videre der du var, et annet sett hentes
   * frem med beskjed om å levere eller forkaste det først. Ellers trekkes settet nå (planSet)
   * og legges i utkastet før det starter.
   */
  function startSet(setId: string): void {
    const rule = findSet(catalog.sets, setId)
    // Et sett som er ferdig vurdert, er ikke «i gang»: økten avsluttes, og et nytt trekkes.
    if (practice.session?.set?.phase === 'done') endPractice()
    const running = practice.session?.set ?? readDraft()
    if (running) {
      if (running.setId !== setId) {
        const name = findSet(catalog.sets, running.setId)?.name ?? running.setId
        showNotice(SET_UI.other(name))
      }
      resumeSet(running)
      return
    }
    if (!rule) {
      showNotice(PRACTICE_UI.notBuilt.set)
      return
    }
    const now = new Date()
    const plan = planSet(rule, stairs, catalog, quizProgress.saved, now)
    if (plan.keys.length === 0) {
      showNotice(SET_UI.empty(plan.resting))
      return
    }
    const run = startRun(rule.id, plan.keys, now)
    writeDraft(run)
    const session = buildSetSession(run, Date.now())
    if (!session) return
    beginSession(session)
    setQuit = false
  }

  /** Fortsett et sett: økten i minnet når den finnes, ellers fra utkastet. */
  function resumeSet(run: NonNullable<ReturnType<typeof readDraft>>): void {
    setQuit = false
    if (practice.session?.set === run) {
      if (practice.paused) resumePractice()
      return
    }
    const session = buildSetSession(run, Date.now())
    if (session) beginSession(session)
  }

  /**
   * Adressen #/kart?ov=<tema>&trinn=2 (src/quiz/practiceLink.ts): starter en økt, eller sier
   * hva som ikke finnes ennå og åpner panelet. Parametrene tas ut av adressen igjen.
   */
  function practiceFromAddress(): void {
    if (!hasPracticeParams(window.location.hash)) return
    const link = parsePracticeLink(window.location.hash)
    const hash = withoutPracticeLink(window.location.hash)
    try {
      window.history.replaceState(window.history.state, '', hash)
    } catch {
      // Historikken kan ikke skrives (innebygd visning). Økten starter likevel.
    }
    if (!link) {
      showNotice(PRACTICE_UI.notBuilt.area)
      void openPracticeTool()
      return
    }
    if (link.kind === 'today') {
      if (!startReview()) void openPracticeTool()
      return
    }
    if (link.kind === 'hubs') {
      if (!startHubs()) void openPracticeTool()
      return
    }
    if (link.kind === 'set') {
      startSet(link.setId)
      return
    }
    const stair = stairOfArea(stairs, link.areaId)
    if (!stair) {
      showNotice(PRACTICE_UI.notBuilt.area)
      void openPracticeTool()
      return
    }
    pickedArea = link.areaId
    // Uten trinn: «Fortsett» (SPEC 2.6), som i panelet.
    const step =
      link.step ??
      continueStep(
        stairStatus(stair, stairProgressOf(quizProgress.saved, stair.area.id), new Date()),
      ) ??
      2
    if (link.stepInvalid || !MAP_STEPS.includes(step)) {
      showNotice(link.stepInvalid ? PRACTICE_UI.notBuilt.badStep : PRACTICE_UI.notBuilt.step)
      void openPracticeTool()
      return
    }
    if (!startPractice(link.areaId, step)) {
      pickedArea = link.areaId
      void openPracticeTool()
    }
  }

  async function openPracticeTool(): Promise<void> {
    if (tool === 'practice') return
    await toggleTool('practice')
  }

  onMount(() => {
    // Første lesing venter til kartet er tegnet (masken og flyturen trenger det).
    void tick().then(() => {
      // Et eksamenssett i utkastet (sessionStorage) overlever omlastingen (SPEC 4.3): det hentes
      // frem igjen, med mindre adressen ber om noe annet.
      const lost = practice.takeLostOnReload()
      const draft = practice.session ? null : readDraft()
      if (draft && !hasPracticeParams(window.location.hash)) {
        resumeSet(draft)
        showNotice(SET_UI.restored)
      } else if (lost && !practice.session && !draft) {
        // En økt som sto (eller gikk), ble borte ved omlastingen: si fra i stedet for stille.
        // Var en reise på pause, står den husket under «Følg» (kontrollen av Ø10).
        const tripAt =
          !journey.active && journey.saved ? journey.savedStepNumber(journey.saved.id) : null
        showNotice(
          tripAt !== null
            ? PRACTICE_UI.lostAfterReloadJourney(tripAt)
            : PRACTICE_UI.lostAfterReload,
        )
      }
      practiceFromAddress()
    })
    window.addEventListener('hashchange', practiceFromAddress)
    // Siden lukkes eller lastes på nytt: økten forsvinner (den lagres ikke), men et spørsmål med
    // stikkordene vist skal fortsatt hvile.
    settleOnPageHide(settleExam)
    return () => {
      window.removeEventListener('hashchange', practiceFromAddress)
      // Kartet lukkes (en annen visning): økten settes på pause, og masken tas bort.
      practice.pause()
      if (app.mask && !maskFromLink) noteExposed()
      if (!maskFromLink) app.setMask(null)
    }
  })

  /** Hvor oppgavelinjen står over kartets underkant: over statuslinjen, eller skinnelinjen. */
  let statusHeight = $state(0)
  const taskBottom = $derived(
    narrow ? (barShown ? BAR_GAP + (railHeight || 58) + 4 : 0) : 10 + (statusHeight || 26) + 8,
  )
  /** Oppgavelinjen står: en økt går, og (smal skjerm) ingen ark ligger over den. */
  const taskShown = $derived(
    practice.active &&
      (practice.session?.step !== 4 || reviewFinished) &&
      !(narrow && (tool !== null || panelOpen)),
  )
  $effect(() => {
    if (!taskShown) taskInset = 0
  })

  /**
   * Kartet flyr til temaet når masken kommer. Under en økt i runde B og C flyr kartet til
   * målet selv (RecallTask), og i runde A til temaet på et nivå der etikettene vises.
   */
  function fitMaskTheme(names: 'enzymes' | 'metabolites' | null = null): void {
    const session = practice.active ? practice.session : null
    if (!session) {
      canvas?.fitContent()
      return
    }
    // Knutepunktene: hele cellen (helcellevisningen, SPEC 2.8).
    if (session.across) {
      canvas?.fitWorld()
      return
    }
    if (session.step === 2 && session.round !== 'A') return
    // Trinn 3 runde A og B: oppgavelinjen viser ringene eller temaet selv (RegTask).
    if (session.step === 3 && session.round !== 'C') return
    // Runde A: på et nivå der de blanke etikettene for navnetypen i bolken vises.
    const kind =
      names ?? (session.step === 2 ? (session.chunks[session.chunk]?.names ?? 'enzymes') : null)
    const theme = app.mask?.mask.theme ?? []
    if (!canvas?.fitTheme(theme, kind)) canvas?.fitContent()
  }

  /**
   * Temaets veier i den frie flaten (trinn 3 runde B: kartet skal ikke peke ut svaret). I
   * runde B på et nivå der enzymnavnene står (SPEC 2.4: «Navnene står»), så du kan klikke
   * på et navn uten å prøve navnene fra trinn 2. Får ikke temaet plass der, står øverste del
   * av første vei, og du panorerer selv.
   */
  function fitPracticeTheme(): void {
    // Økten først: i dagens repetisjon kan masken ennå stå for blokken før (et annet tema).
    const theme =
      practice.session && practiceTheme.length > 0
        ? practiceTheme
        : (app.mask?.mask.theme ?? practiceTheme)
    const session = practice.session
    const names = session?.step === 3 && session.round === 'B' ? 'enzymes' : null
    if (!canvas?.fitTheme(theme, names)) canvas?.fitContent()
  }

  /* ---------- skjul navn ---------- */

  const namesHidden = $derived(nameGroupsHidden(app.hidden))
  // Det som er skjult, må være tegnet på gjeldende nivå for at man skal kunne klikke på det.
  // Veinavnene står som streker også når hele cellen vises.
  const hint = $derived.by(() => {
    if (!namesHidden) return lod === 'atom' ? UI.hiddenStructureHint : UI.structuresNeedZoom
    if (lod === 'far' && !app.hidden.routes) return UI.namesNeedZoom
    if (app.hidden.enzymes && !app.hidden.metabolites && lod === 'mid') return UI.enzymesNeedZoom
    return UI.hiddenHint
  })
  /**
   * Fokus sammen med et tema eller en moduluke: full styrke har bare det som er med i begge
   * (src/map/family.ts, src/map/focus.ts). Faller veien i fokus helt utenfor, er hele kartet
   * tonet ned, og statuslinjen sier hvorfor, så fokusmerket ikke står uten å synes.
   */
  const focusMiss = $derived.by(() => {
    if (!focus || (!app.family && !app.week && !app.tissue)) return null
    const week = app.week ? routeEmphasis(weekIndex(graph), app.week) : null
    const routes = tissuePathways(graph, loadActivity().activity, app.tissue)
    if (routes) return choiceMiss((id) => routes.has(id), focusFamily(map, focus.pathways), week)
    return emphasisMiss(pathwayFamilies(graph), focusFamily(map, focus.pathways), app.family, week)
  })
  /**
   * Den stille teksten i statuslinjen: bare når det skjulte ikke er tegnet på nivået. Under
   * en reise står det at moduluke, tema og fokus venter til reisen forlates (de står fortsatt
   * som merker, men kartet viser ruten).
   */
  const statusHint = $derived(
    app.mask
      ? null
      : journey.active && (app.week || app.family || app.tissue || app.focus)
        ? JOURNEY_MAP_UI.othersWait
        : focusMiss
          ? FOCUS_UI.outside(
              FAR_UI.outsideOf(focusMiss.week, focusMiss.family, app.tissue ? 'vevet' : undefined),
            )
          : (namesHidden && (hint === UI.namesNeedZoom || hint === UI.enzymesNeedZoom)) ||
              (!namesHidden && app.hidden.structures && hint === UI.structuresNeedZoom)
            ? hint
            : null,
  )

  /* ---------- statuslinjen og merkene i skinnen ---------- */

  const chips = $derived.by((): StatusChip[] => {
    const out: StatusChip[] = []
    // Øktmasken: merket nevner bare oppskriften, ikke temaet (veinavnet kan være skjult).
    // Mens den står, er fokus og «Skjul navn» satt til side, og merkene deres står ikke.
    const mask = app.mask?.mask
    // Økten: «Øv: Glykolysen · trinn 2 ×», eller «Fortsett øvingen →» når den er lukket.
    const session = practice.session
    const setName = session?.set
      ? (findSet(catalog.sets, session.set.setId)?.name ?? session.set.setId)
      : undefined
    const sessionArea = session?.across
      ? PRACTICE_UI.acrossName
      : setName
        ? setName
        : session
          ? stairOfArea(stairs, session.areaId)?.area.name.nb
          : undefined
    const ownLabel = session?.review
      ? PRACTICE_UI.reviewChip
      : session?.across
        ? PRACTICE_UI.hubChip
        : setName
          ? SET_UI.chip(setName)
          : undefined
    const practiced = practiceChip({
      session:
        session && sessionArea
          ? { area: sessionArea, step: session.step, ...(ownLabel ? { label: ownLabel } : {}) }
          : null,
      paused: practice.paused,
      onend: endFromChip,
      onresume: resumePractice,
    })
    if (practiced) out.push(practiced)
    // På pause står masken (kartet ville ellers vise svaret på oppgaven som venter). Merket
    // sier hvorfor navnene er skjult, og × avslutter økten.
    if (practice.paused && practice.session && mask && !maskFromLink) {
      // Et eksamenssett avsluttes ikke uten å spørre (SPEC 4.3).
      if (practice.session.set) out.push(pausedMaskChip(endFromChip))
      else out.push(pausedMaskChip(endPractice))
    }
    // Kontrollinngangen til maskene (maskLink.ts): merket nevner bare oppskriften.
    if (mask && maskFromLink) {
      out.push({
        id: 'mask',
        label: RAIL_UI.maskChip(RAIL_UI.maskRecipes[mask.recipe]),
        tone: 'focus',
        title: RAIL_UI.maskChipTitle,
        onremove: clearMask,
      })
    }
    // En reise som er forlatt midtveis i denne økten: merket tar en tilbake dit (og setter
    // en økt som går, på pause først: de to går aldri samtidig). × ved merket fjerner det
    // (journey.dismiss); reisen huskes under «Følg». Under et eksamenssett og dagens
    // repetisjon står det ikke: reisen er stengt der (journeyLocked), og kommer tilbake når
    // settet er levert eller repetisjonen avsluttet.
    const resumeAt =
      !journey.active && !journeyLocked && journey.left && journey.saved
        ? journey.savedStepNumber(journey.saved.id)
        : null
    if (resumeAt !== null) {
      const title = journey.journeys.find((item) => item.id === journey.saved?.id)?.title
      out.push(journeyChip(resumeAt, resumeJourney, title, dismissJourneyChip))
    }
    // Ett merke «utkast» mens en økt går, så lenge alt innhold er utkast (SPEC 2.0).
    if (practice.active && allDraft) out.push(draftChip())
    if (focus && !mask) {
      // Med veinavnene skjult skal merket ikke røpe navnet på veien i fokus (eller området,
      // som ofte heter det samme).
      const masked = app.isHidden('routes', focus.anchor)
      const anchor = masked ? FOCUS_UI.hiddenName : pathwayName(focus.anchor)
      const area = focus.area
      const areaName = area && !masked ? area.name : FOCUS_UI.hiddenName
      out.push({
        id: 'focus',
        label: focus.wide && area ? FOCUS_UI.chipArea(areaName) : FOCUS_UI.chip(anchor),
        tone: 'focus',
        title: FOCUS_UI.chipTitle,
        onremove: () => app.setFocus(null),
        action: area
          ? focus.wide
            ? {
                label: FOCUS_UI.narrow(anchor),
                title: FOCUS_UI.narrowTitle(anchor),
                onclick: () => app.setFocus({ pathway: focus.anchor, area: false }),
              }
            : {
                label: FOCUS_UI.widen,
                title: FOCUS_UI.widenTitle(areaName, area.pathways.length),
                onclick: () => app.setFocus({ pathway: focus.anchor, area: true }),
              }
          : undefined,
      })
    }
    // Under en øktmaske virker verken ukevalget eller temaet på kartet: merkene ville villedet.
    const week = mask ? null : app.week
    if (week) {
      out.push({
        id: 'week',
        label: week.mode === 'only' ? WEEK_UI.week(week.week) : WEEK_UI.upTo(week.week),
        tone: 'week',
        onremove: () => app.setWeek(null),
      })
    }
    const family = app.family && !mask ? graph.layout.world?.families?.[app.family] : undefined
    if (family) {
      out.push({
        id: 'family',
        label: RAIL_UI.familyChip(family.name),
        onremove: () => app.setFamily(null),
      })
    }
    const tissue = mask
      ? undefined
      : loadActivity().activity.tissues.find((candidate) => candidate.id === app.tissue)
    if (tissue) {
      out.push({
        id: 'tissue',
        label: RAIL_UI.tissueChip(tissue.name),
        onremove: () => app.setTissue(null),
      })
    }
    // «Mestring ×» (SPEC 5.7): × slår fargen av. Under en øktmaske er fargen av, og merket står
    // ikke (det ville sagt at kartet viser noe det ikke viser).
    if (masteryOn) out.push(masteryChip(() => setMasteryOnMap(false)))
    // Under en økt er det masken som skjuler navnene. Merket ville latt studenten vise dem.
    const groups = (['metabolites', 'enzymes', 'routes'] as const).filter(
      (group) => app.hidden[group],
    )
    if (groups.length > 0 && !practice.active && !mask) {
      out.push({
        id: 'names',
        label: RAIL_UI.namesHidden(
          groups.map((group) => RAIL_UI.groupWords[group]).join(', '),
          app.revealedIn(groups),
        ),
        title: hint,
        onremove: () => {
          for (const group of groups) app.setHidden(group, false)
        },
      })
    }
    if (app.hidden.structures && !mask) {
      out.push({
        id: 'structures',
        label: RAIL_UI.structuresHidden(app.revealedIn(['structures'])),
        onremove: () => app.setHidden('structures', false),
      })
    }
    return out
  })

  /** Alt innhold er utkast (merket «utkast» under en økt). Regnes ut én gang. */
  const allDraft = everythingDraft(
    untrack(() => graph),
    catalog,
  )

  const badges = $derived.by(() => {
    const out: Partial<Record<RailTool, { text: string; label: string; tone?: 'week' | 'ink' }>> =
      {}
    // Antall oppgaver som har forfalt (tomt når det er 0).
    if (dueCount > 0) {
      out.practice = { text: String(dueCount), label: RAIL_UI.practiceBadge(dueCount), tone: 'ink' }
    }
    if (app.week && !app.mask)
      out.week = { text: String(app.week.week), label: RAIL_UI.weekBadge(app.week.week) }
    const hidden = (['metabolites', 'enzymes', 'routes', 'structures'] as const).filter(
      (g) => app.hidden[g],
    )
    // Et lag som er slått av, huskes til neste økt. Merket viser at kartet ikke viser alt.
    if (app.layersOff.length > 0) {
      out.layers = {
        text: String(app.layersOff.length),
        label: RAIL_UI.layersOffBadge(app.layersOff.length),
        tone: 'ink',
      }
    }
    // Under en økt er knappen slått av (masken skjuler navnene selv), og merket ville villedet.
    if (hidden.length > 0 && !practice.active && !app.mask) {
      out.hide = {
        text: String(hidden.length),
        label: RAIL_UI.hiddenBadge(hidden.length),
        tone: 'ink',
      }
    }
    return out
  })

  /* ---------- strukturformlene ---------- */

  // På innerste nivå står strukturformlene tett, og en åpen tegnforklaring ville dekket
  // noen av dem. Den lukkes derfor når man kommer dit. Åpner man den selv der inne, blir
  // den stående.
  let wasAtom = false
  $effect(() => {
    const atom = lod === 'atom'
    if (atom === wasAtom) return
    wasAtom = atom
    if (atom) untrack(() => tool === 'legend' && (tool = null))
  })

  /** Til strukturformlene, eller ut igjen til nivået «reaksjon» når man allerede er der. */
  async function toggleStructures(): Promise<void> {
    if (lod === 'atom') {
      if (sheetSnap === 'peek') sheetSnap = 'half'
      canvas?.zoomTo(1)
      return
    }
    // På smal skjerm dekker arket kartet: det lukkes før det zoomes.
    if (narrow && tool) {
      tool = null
      await tick()
      await tick()
    }
    if (narrow && panelOpen && sheetSnap !== 'peek') {
      sheetSnap = 'peek'
      // Kartet får vite om den nye høyden, og flytter seg etter den (keepVisible), før
      // det zoomes til tegningene. Ellers ville de to flyturene gått i beina på hverandre.
      await tick()
      await tick()
    }
    const result = canvas?.zoomToStructures()
    if (result === 'undrawn') showNotice(UI.structureUndrawn)
    else if (result === 'none-here') showNotice(UI.structuresNoneHere)
    // På smal skjerm er nesten alle trinn lengre enn vinduet, og beskjeden ville dekket
    // tegningen. Der sier knappen «Vis detaljer» på det sammenslåtte arket det samme.
    else if (result === 'one-end' && !narrow) showNotice(UI.structuresOneEnd)
    else notice = null
  }

  /* ---------- reisen ---------- */

  // Adressen kan ha et ukjent trinn eller valg reisen ikke har: da rettes den (første trinn).
  $effect(() => {
    void app.trip
    void journey.def
    untrack(() => journey.normalize())
  })

  /* ---------- reisen på kartet (src/derive/journeyMap.ts, INTEGRATION.md §7.5–7.7) ---------- */

  /** Nivået «celle» (etappene og landemerkene reisen går langs og starter ved). */
  const far = $derived(farLayout(graph, map))

  /** Banen og stedet for hvert trinn i ruten. Regnes ut når ruten endres, ikke per steg. */
  const tripPaths = $derived(
    journey.active && journey.def
      ? stepPaths(graph, map, far, journey.def, journey.choices, journey.route)
      : [],
  )
  const tripMarks = $derived(routeMarks(map, tripPaths))

  /** Veienes «×n» som ikke stemmer med reisen (timesHiddenOn). Regnes ut når regnskapet endres. */
  const tripTimesHidden = $derived(
    tripPaths.length > 0 ? timesHiddenOn(map, journey.result) : new Set<string>(),
  )

  /** Alt kartet tegner for reisen, eller null. Mens en økt går, står ingenting. */
  const tripScene = $derived.by((): TripScene | null => {
    const def = journey.def
    if (!def || tripPaths.length === 0 || practice.active) return null
    const index = Math.min(journey.index, tripPaths.length - 1)
    const entry = journey.route[index]
    // «Spør meg først» venter: markøren står ved substratet (der forrige trinn endte) og viser
    // det den viste der, og navnene ved trinnet står blanke til svaret er vist.
    const asking = journey.asking && index > 0
    const markerIndex = asking ? index - 1 : index
    // Ligger enden av trinnet før utenfor bildet kameraet rammer inn (ATP-syntasen etter
    // kompleks IV eller II), venter markøren ved starten av trinnet. Viser trinnet et tegn
    // (H⁺, e⁻), viser markøren det. Ellers beholder den det den viste ved trinnet før.
    const camera =
      asking && entry ? stepCamera(tripPaths[index], entry.step ?? innerOf(entry), narrow) : null
    const markerAt = camera
      ? waitingPlace(map, tripPaths[index - 1], tripPaths[index], camera.box)
      : null
    const ahead = markerAt !== null && markerToken(journey.result, index) !== undefined
    const facePath = ahead ? { ...tripPaths[index], to: markerAt } : tripPaths[markerIndex]
    return {
      paths: tripPaths,
      index,
      marks: tripMarks,
      trail: trailOf(tripPaths, index),
      signs: choiceSigns(map, def, journey.choices, entry?.step ?? null),
      stages: stageMarks(stageSegments(journey.route), index),
      marker: markerOf(
        graph,
        journey.result,
        ahead ? index : markerIndex,
        facePath,
        JOURNEY_MAP_UI.carbons,
      ),
      markerIndex,
      markerAt,
      reaction: tripPaths[index]?.reaction ?? null,
      mask: asking ? recallMask(tripPaths, index, markerAt) : null,
      timesHidden: tripTimesHidden,
    }
  })

  /** «Følg glukosen» ved landemerket reisen starter fra. Ikke under en reise eller i quizen. */
  const startFlags = $derived.by((): StartFlag[] => {
    // Under en øktmaske heller ikke: «Følg glukosen» nevner stoffet.
    if (journey.active || practice.active || app.mask) return []
    return journeys.flatMap((def) => {
      const at = def.flag ? placeOf(graph, map, far, def.flag.at) : null
      if (!def.flag || !at) return []
      const flag: StartFlag = { journey: def.id, text: def.flag.text, x: at.x, y: at.y }
      if (def.flag.align) flag.align = def.flag.align
      return [flag]
    })
  })

  /** Sant når markøren står utenfor den frie delen av kartet (MapCanvas). */
  let markerAway = $state(false)

  /**
   * Fly til steget man står på: endene av trinnets bane (eller boksen i reisefilen) i den
   * frie delen av kartet. Med `walk` går markøren langs trinnets bane mens kameraet flyr.
   * `instant` hopper (første steg ved innlasting).
   */
  function flyToStep(walk: boolean, instant = false): void {
    const index = journey.index
    const path = tripPaths[index]
    const entry = journey.route[index]
    if (!path || !entry || !canvas) return
    const camera = stepCamera(path, entry.step ?? innerOf(entry), narrow)
    const duration = canvas.flyToBox(camera.box, camera.maxK, camera.minK, instant)
    // Mens spørsmålet venter, står markøren ved substratet. Den går når svaret vises.
    canvas.moveMarker(walk && !journey.asking ? path.d : '', Math.max(duration, 800))
  }

  // «Vis svaret»: markøren går langs trinnets bane fra substratet til produktet.
  let wasAsking = false
  let askedStep: string | null = null
  $effect(() => {
    const asking = journey.asking
    const id = journey.stepId
    untrack(() => {
      if (wasAsking && !asking && id === askedStep && canvas) {
        const path = tripPaths[journey.index]
        if (path) canvas.moveMarker(path.d, 900)
      }
      wasAsking = asking
      askedStep = id
    })
  })

  /* ---------- avspilling (INTEGRATION.md §7.6) ---------- */

  // Ett steg om gangen: venter 2,4 s + 0,17 s per ord i kortets setning, delt på farten.
  // Mens «Spør meg først» venter på svaret, står tidtakeren stille.
  $effect(() => {
    if (!journey.active || !journey.playing || journey.asking) return
    void journey.stepId
    const delay = journey.playDelay
    const timer = setTimeout(() => journey.autoAdvance(), delay)
    return () => clearTimeout(timer)
  })

  // Kartet lukkes (en annen visning): avspillingen stopper og går ikke videre av seg selv
  // når studenten kommer tilbake.
  onMount(() => () => journey.release())

  // Et nytt trinn som ikke kom fra avspillingen (adressen, tilbake-knappen): pause.
  $effect(() => {
    void journey.stepId
    untrack(() => journey.observe())
  })

  // Studenten åpner en detalj, starter en økt eller drar i kartet: avspillingen pauses.
  $effect(() => {
    if ((app.selected !== null || practice.active) && untrack(() => journey.playing)) {
      journey.pause()
    }
  })

  function onUserMove(): void {
    if (journey.playing) journey.pause()
  }

  let flownStep: string | null = null
  let flownIndex = -1
  /** Reisen sto i adressen da kartet ble åpnet: første steg vises uten flytur. */
  let openedOnTrip = journey.active
  $effect(() => {
    const id = journey.active ? journey.stepId : null
    const index = journey.index
    if (id === flownStep) return
    const first = flownStep === null
    // Et hopp over flere steg (tidslinjen, etappetallene, Home/End): markøren settes rett ved
    // stasjonen, mens kameraet flyr.
    const jump = first || Math.abs(index - flownIndex) > 1
    const instant = first && openedOnTrip
    flownStep = id
    flownIndex = index
    if (id === null) return
    openedOnTrip = false
    // Panelet kan nettopp ha åpnet seg og gjort kartflaten smalere: vent til den er målt.
    void tick().then(() => tick().then(() => flyToStep(!jump, instant)))
  })

  // Bunnarket på telefon fikk en annen størrelse (vanlig, helt opp, titt): når den nye
  // høyden er målt, flyttes steget inn i den frie flaten over arket.
  let lastSheet = journey.sheet
  let sheetMoved = false
  let lastInsetBottom = 0
  $effect(() => {
    const sheet = journey.sheet
    const inset = insetBottom
    untrack(() => {
      if (sheet !== lastSheet) {
        lastSheet = sheet
        sheetMoved = journey.active && narrow
      }
      if (sheetMoved && Math.abs(inset - lastInsetBottom) >= 1) {
        sheetMoved = false
        void tick().then(() => flyToStep(false))
      }
      lastInsetBottom = inset
    })
  })

  // Reisen ble forlatt: kartet får hele flaten igjen. I nivået «celle» vises hele cellen,
  // ellers står det man så på, midt i den nye flaten.
  let wasActive = journey.active
  $effect(() => {
    const active = journey.active
    if (active === wasActive) return
    wasActive = active
    if (active) return
    void tick().then(() => {
      // Panelet fokus sto i, er borte: fokus går til «Følg» i skinnen, ikke til body.
      const lost = !document.activeElement || document.activeElement === document.body
      if (lost && !practice.active) rail?.focusTool('follow')
      if (!canvas) return
      if (canvas.level() === 'far') canvas.fitWorld()
      else canvas.keepCentre()
    })
  })

  /** «Tilpass» under en reise finner molekylet. */
  function fitOrFind(): void {
    if (journey.active) flyToStep(false)
    else canvas?.fitContent()
  }

  /** Trinnet på ruten en reaksjon eller et enzym står for, eller -1. */
  function routeIndexOf(ref: EntityRef): number {
    if (ref.kind !== 'reaction' && ref.kind !== 'enzyme') return -1
    const ids =
      ref.kind === 'reaction' ? [ref.id] : reactionsOfEnzyme(graph, ref.id).map((r) => r.id)
    return journey.route.findIndex((entry) => {
      const step = entry.step
      const reaction = entry.sub?.reaction ?? (step && 'reaction' in step ? step.reaction : null)
      return reaction !== null && ids.includes(reaction)
    })
  }

  /** Et klikk på kartet under reisen: et trinn på ruten går dit, uten å velge noe. */
  function pickOnRoute(ref: EntityRef): boolean {
    if (!journey.active || practice.active) return false
    const at = routeIndexOf(ref)
    if (at < 0) return false
    app.select(null)
    journey.go(at)
    return true
  }

  /** Startflagget, et etappetall eller et skilt ved et veivalg på kartet. */
  function onJourneyAction(action: JourneyAction): void {
    if (action.kind === 'start') {
      if (journeyLocked) {
        showNotice(PRACTICE_UI.journeyLocked[journeyLocked])
        return
      }
      onJourneyStart()
      journey.start(action.journey)
    } else if (action.kind === 'go') {
      journey.go(action.index)
    } else {
      journey.choose(action.choice, action.option)
    }
  }

  // Noe på ruten ble valgt et annet sted enn på kartet (en lenke i panelet): reisen går dit,
  // og alt annet vises som en detalj i panelet med «← Tilbake til reisen».
  $effect(() => {
    const ref = app.selected
    if (!ref || !journey.active) return
    untrack(() => pickOnRoute(ref))
  })

  /** Start eller fortsett en reise fra panelet «Følg»: panelet lukkes, loggen åpnes. */
  function onJourneyStart(): void {
    tool = null
    app.select(null)
  }

  /** Tastene til reisen. Sant når tasten ble brukt. */
  function journeyKey(event: KeyboardEvent): boolean {
    if (!journey.active || app.selected || practice.active) return false
    const step = journey.entry?.step
    const choice = step && 'kind' in step && step.kind === 'choice' ? step : null
    const key = event.key
    // Mellomrom og Enter på en knapp (også kartets role="button") er knappens egne.
    const target = event.target as HTMLElement | null
    const onControl =
      target?.closest?.('button, [role="button"], [role="switch"], a, summary') != null
    if (key === ' ' || key === 'Spacebar') {
      if (onControl) return false
      journey.togglePlay()
    } else if (key === 'Enter') {
      if (onControl || !journey.asking) return false
      journey.reveal()
    } else if (key === 'ArrowRight') journey.next()
    else if (key === 'ArrowLeft') journey.prev()
    else if (key === 'Home') journey.go(0)
    else if (key === 'End') journey.go(journey.route.length - 1)
    else if (/^[1-9]$/.test(key)) journey.goToSegment(Number(key))
    else if (choice && (key === 'a' || key === 'A' || key === 'b' || key === 'B')) {
      const option = choice.options[key.toLowerCase() === 'a' ? 0 : 1]
      if (!option) return false
      journey.choose(choice.id, option.id)
    } else return false
    return true
  }

  /* ---------- tastatur ---------- */

  /**
   * Etter at panelet er lukket med tastaturet: fokus til elementet på kartet (stasjonen,
   * enzymet, veinavnet), eller til selve kartet, så det ikke faller til toppen av siden.
   */
  function returnFocusToMap(ref: EntityRef): void {
    void tick().then(() => {
      if (!stageEl) return
      // Elementet selv, eller det fokuserbare inne i det (enzymnavnet på en reaksjonspil).
      const at = `[data-kind="${ref.kind}"][data-id="${CSS.escape(ref.id)}"]`
      const candidates = [
        `${at}[tabindex="0"]`,
        `${at} [data-kind="enzyme"][tabindex="0"]`,
        `${at} [tabindex="0"]`,
      ].flatMap((q) => [...stageEl!.querySelectorAll<HTMLElement | SVGElement>(q)])
      for (const el of candidates) {
        el.focus({ preventScroll: true })
        if (document.activeElement === el) return
      }
      // Ikke tegnet (eller utenfor utsnittet): kartflaten selv, utenfor tabulatorrekkefølgen.
      stageEl.tabIndex = -1
      stageEl.focus({ preventScroll: true })
    })
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    // Glidebryteren i reisens tidslinje blar selv med piltastene, men Esc, A/B, tallene,
    // Home og End skal virke derfra som ellers i reisen.
    const scrub =
      target instanceof HTMLInputElement && target.type === 'range' && !!target.closest('.jg')
    const ownKey = /^Arrow/.test(event.key) || event.key === 'PageUp' || event.key === 'PageDown'
    if (scrub ? ownKey : target?.closest('input, textarea, select, [contenteditable]')) return
    const inPanel =
      target !== null && target.closest('.dp-panel, .ex-panel, .flyout-slot, .jg') !== null
    if (event.key !== 'Escape' && journeyKey(event)) {
      event.preventDefault()
      return
    }
    const step = 90
    switch (event.key) {
      case '+':
      case '=':
        canvas?.zoomBy(1.4)
        break
      case '-':
      case '_':
        canvas?.zoomBy(1 / 1.4)
        break
      case '0':
      case 't':
      case 'T':
        fitOrFind()
        break
      case 'c':
      case 'C':
        canvas?.fitWorld()
        break
      case 'm':
      case 'M':
        if (blocked.week) return
        void toggleTool('week')
        break
      case 'l':
      case 'L':
        void toggleTool('layers')
        break
      case 's':
      case 'S':
      case '/':
        // Slått av under en økt, en reise og når navn er skjult (searchBlocked).
        if (blocked.search) return
        void toggleTool('search')
        break
      case 'f':
      case 'F':
        if (blocked.follow) return
        void toggleTool('follow')
        break
      case 'v':
      case 'V':
        // Under en økt og en reise er fokus slått av (knappen i skinnen likeså).
        if (blocked.focus) return
        void toggleTool('focus')
        break
      case 'ø':
      case 'Ø':
      case 'o':
      case 'O':
        if (blocked.practice) return
        void toggleTool('practice')
        break
      case 'Escape':
        if (tool) {
          closeTool()
          break
        }
        // Først lukkes detaljpanelet (under en reise: tilbake til reisen), så lukkes en økt
        // (med «Fortsett øvingen»), så forlates reisen, så slås fokus av. Under en økt er det
        // markerte målet ikke et åpent panel: det står til «Les mer» er åpnet.
        if (practice.active) {
          escapePractice()
          break
        }
        if (app.selected) {
          const closed = app.selected
          app.select(null)
          // Fokus stod i panelet, som nå forsvinner: det går tilbake til det valgte på kartet.
          if (inPanel) returnFocusToMap(closed)
          break
        }
        if (journey.active) {
          journey.leave()
          break
        }
        // Under en øktmaske er fokus satt til side: Esc slår det ikke av i det skjulte.
        if (!focus || app.mask) return
        app.setFocus(null)
        break
      case 'ArrowLeft':
        if (inPanel) return
        canvas?.panBy(step, 0)
        break
      case 'ArrowRight':
        if (inPanel) return
        canvas?.panBy(-step, 0)
        break
      case 'ArrowUp':
        if (inPanel) return
        canvas?.panBy(0, step)
        break
      case 'ArrowDown':
        if (inPanel) return
        canvas?.panBy(0, -step)
        break
      default:
        return
    }
    event.preventDefault()
  }

  /* ---------- layoutmodus ---------- */

  function onmove(key: string, x: number, y: number): void {
    moved[key] = [x, y]
    lastMoved = key
    copyState = 'idle'
  }

  async function copyYaml(): Promise<void> {
    try {
      await navigator.clipboard.writeText(yamlText)
      copyState = 'copied'
    } catch {
      copyState = 'failed'
    }
  }

  function resetLayout(): void {
    moved = {}
    lastMoved = null
    copyState = 'idle'
  }
</script>

<svelte:window {onkeydown} />

<section class="root" class:has-panel={panelOpen} aria-label={UI.map}>
  <div
    class="stage"
    bind:this={stageEl}
    bind:clientWidth={stageWidth}
    style:--rail-right="{GAP + (railWidth || 62) + GAP}px"
    style:--free-left="{insetLeft}px"
    style:--bar-height="{railHeight || 58}px"
    style:--task="{taskShown ? taskInset : 0}px"
  >
    {#if empty}
      <p class="empty">{UI.emptyMap}</p>
    {:else}
      <!--
        Kontrollene står før kartet, så Tab kommer til skinnen og panelet før stasjonene.
        De ligger over kartet med z-index, så rekkefølgen her endrer ikke tegningen.
      -->
      {#if barShown}
        <div class="rail-slot" bind:offsetWidth={railWidth} bind:offsetHeight={railHeight}>
          <MapRail
            bind:this={rail}
            open={tool}
            {badges}
            live={journey.active
              ? ['follow']
              : practice.active
                ? ['practice']
                : focus
                  ? ['focus']
                  : []}
            disabled={blocked}
            ontool={(next) => void toggleTool(next)}
            onzoom={(factor) => canvas?.zoomBy(factor)}
            onfit={fitOrFind}
            oncell={() => canvas?.fitWorld()}
            onblocked={(_, reason) => showNotice(reason)}
          />
        </div>
      {/if}

      {#if tool && barShown}
        <div
          class="flyout-slot"
          class:top={tool === 'search'}
          bind:offsetWidth={flyoutWidth}
          bind:offsetHeight={flyoutHeight}
        >
          <RailFlyout
            bind:this={flyout}
            {tool}
            title={RAIL_UI.headings[tool]}
            key={tool === 'legend'}
            onclose={closeTool}
          >
            {#if tool === 'follow'}
              <FollowPanel {journeys} onstart={onJourneyStart} />
            {:else if tool === 'practice'}
              <PracticePanel
                {stairs}
                progress={quizProgress.saved}
                areaId={practiceArea}
                due={dueCount}
                minutes={minutesOf(reviewPlan.seconds)}
                waiting={reviewPlan.waiting}
                spent={minutesOf(reviewSpent * 60)}
                onreview={() => void startReview()}
                onhubs={stairs.across.length > 0 ? () => void startHubs() : undefined}
                paused={practice.paused && practice.session !== null}
                onpick={(id) => (pickedArea = id)}
                onstart={(id, step, round) => void startPractice(id, step, round)}
                onresume={resumePractice}
                trip={journey.active}
              />
            {:else if tool === 'focus'}
              <FocusPanel
                groups={focusGroups}
                nameOf={pathwayName}
                current={focus?.anchor ?? null}
                wide={focus?.wide ?? false}
                masked={focus ? app.isHidden('routes', focus.anchor) : false}
                onpick={(pathway) => void pickFocus(pathway)}
              />
            {:else if tool === 'week'}
              <WeekPanel {graph} {map} onfit={() => void fitWeek()} />
            {:else if tool === 'search'}
              <SearchPanel
                bind:this={searchPanel}
                index={searchIndex}
                onpick={pickSearch}
                onclose={closeTool}
              />
            {:else if tool === 'hide'}
              <HidePanel {hint} />
            {:else if tool === 'layers'}
              <LayerPanel
                families={graph.layout.world?.families}
                {hasStructures}
                atAtom={lod === 'atom'}
                {narrow}
                onstructures={() => void toggleStructures()}
                onlegend={() => void toggleTool('legend')}
                onsearch={() => void toggleTool('search')}
                searchOff={blocked.search ?? null}
                mastery={quizProgress.settings.masteryOnMap}
                masteryBlocked={app.mask !== null}
                onmastery={setMasteryOnMap}
              />
            {:else}
              <Legend
                open
                embedded
                {lod}
                cell={map.cell !== null}
                facts={cellFacts}
                families={graph.layout.world?.families}
                mastery={masteryOn}
              />
            {/if}
          </RailFlyout>
        </div>
      {/if}

      <!--
        En kort beskjed (strukturformlene) står øverst i midten, der kartet holder av plass
        til den når det zoomer til strukturformlene. På smal skjerm står den under merkene.
      -->
      {#if notice && !narrow}
        <div class="notice-slot">
          <p class="notice" role="status">{notice}</p>
        </div>
      {/if}

      <div
        class="status-slot"
        class:above-task={narrow && taskShown && taskInset > 0}
        class:above-sheet={statusAboveSheet}
        style:--sheet="{statusAboveSheet ? insetBottom : 0}px"
        class:squeezed={statusSqueezed}
      >
        <div class="status-stack">
          <div class="status-box" bind:this={statusEl} bind:offsetHeight={statusHeight}>
            <StatusLine {lod} {chips} hint={statusHint} />
          </div>
          {#if notice && narrow}
            <p class="notice" role="status">{notice}</p>
          {/if}
        </div>
      </div>

      <MapCanvas
        bind:this={canvas}
        bind:lod
        {graph}
        {map}
        {layoutMode}
        {insetBottom}
        {insetLeft}
        focus={app.mask ? maskFocus : focus}
        pins={taskShown && regTaskShown ? regPins : []}
        hideRegionNames={regionsHidden}
        focusEnabled={!practice.active && !journey.active && !app.mask}
        mastery={masteryView}
        trip={tripScene}
        {startFlags}
        onjourney={onJourneyAction}
        onusermove={onUserMove}
        onpick={pickOnRoute}
        bind:markerAway
        obstacles={controlRects}
        {toolbarBottom}
        {onmove}
      />

      <!-- Reisen: man har panorert bort fra molekylet. Knappen flyr tilbake dit. -->
      {#if tripScene && markerAway}
        <button
          type="button"
          class="trip-back"
          style:--sheet="{narrow ? insetBottom : 0}px"
          title={JOURNEY_MAP_UI.backTitle}
          onclick={() => flyToStep(false)}
        >
          {JOURNEY_MAP_UI.back}
        </button>
      {/if}

      <!-- ØVING-KROK 3 av 3: oppgavelinjen, bare mens en økt går. -->
      {#if taskShown && reviewFinished}
        <ReviewDone
          answered={reviewTally.answered}
          correct={reviewTally.correct}
          left={reviewPlan.entries.length}
          more={reviewPlan.due}
          backTo={reviewBackTo}
          bottom={taskBottom}
          bind:inset={taskInset}
          onmore={() => void startReview()}
          onback={() => {
            const id = practice.session?.review?.returnTo
            if (id) void startPractice(id, 4)
          }}
          onclose={endPractice}
        />
      {:else if taskShown && practice.session?.across}
        <HubTask
          {stairs}
          bottom={taskBottom}
          bind:inset={taskInset}
          onagain={() => void startHubs()}
          onfit={zoomOutForAnswer}
          onclose={pausePractice}
          onescape={escapePractice}
          onend={endPractice}
        />
      {:else if taskShown && regTaskShown}
        <RegTask
          {graph}
          {stairs}
          theme={practiceTheme}
          drawn={(id) => stepNumbers.has(id)}
          bottom={taskBottom}
          bind:inset={taskInset}
          bind:pins={regPins}
          onround={(id, round) => void startPractice(id, 3, round)}
          onfit={() => fitPracticeTheme()}
          onstart={(id, step) => void startPractice(id, step)}
          onfitreactions={(ids) => {
            const fit = canvas?.fitReactions(ids) ?? false
            if (!fit) fitPracticeTheme()
            return fit !== 'some'
          }}
          onclose={pausePractice}
          onescape={escapePractice}
          onend={endPractice}
        />
      {:else if taskShown && (practice.session?.step === 1 || practice.session?.step === 3)}
        <CardTask
          {graph}
          {stairs}
          drawn={drawnRef}
          journey={seeFirst?.journey ?? null}
          journeyName={journeys.find((def) => def.id === seeFirst?.journey?.journey)?.title ?? ''}
          stops={seeFirst?.stops ?? []}
          walkPathway={seeFirst?.pathway ?? null}
          {stepNumbers}
          bottom={taskBottom}
          bind:inset={taskInset}
          onstart={(id, step) => void startPractice(id, step)}
          onround={(id, round) => void startPractice(id, 3, round)}
          onmore={(count) => {
            const session = practice.session
            if (!session) return
            if (session.step === 3) void startPractice(session.areaId, 3, 'C', count)
            else void startPractice(session.areaId, 1, null, count)
          }}
          onjourney={openIntroJourney}
          pretest={practice.session?.intro?.kind === 'choose' &&
            pretestOffered(stairs, catalog, quizProgress.saved, practice.session.areaId)}
          onpretest={(id) => void startPractice(id, 4, null, undefined, { pretest: true })}
          onfit={() => fitMaskTheme()}
          onzoomout={zoomOutForAnswer}
          onfitpathway={(id) => {
            zoomedOutFor = practiceItemId()
            if (!canvas?.fitTheme([id], null)) canvas?.fitContent()
          }}
          onclose={pausePractice}
          onescape={escapePractice}
          onend={endPractice}
        />
      {:else if taskShown}
        <RecallTask
          {graph}
          {stairs}
          {stepNumbers}
          stationOf={(id) => stationIn(map, id, practiceTheme)}
          bottom={taskBottom}
          bind:inset={taskInset}
          onstart={(id, round) => void startPractice(id, 2, round)}
          onstepone={(id) => void startPractice(id, 1)}
          onstep={(id, step) => void startPractice(id, step)}
          onfit={(names) => fitMaskTheme(names)}
          onclose={pausePractice}
          onescape={escapePractice}
          onend={endPractice}
        />
      {/if}

      <!--
        Smal skjerm med detaljarket åpent: linjen nederst er borte. Knappen til
        strukturformlene blir stående rett over arket, slik at man kommer til tegningene på
        kartet uten å lukke arket og miste det som er valgt.
      -->
      {#if cramped && hasStructures && !examShown}
        <button
          type="button"
          class="lone"
          bind:this={loneEl}
          style:--sheet="{insetBottom}px"
          aria-pressed={lod === 'atom'}
          title={lod === 'atom' ? UI.structuresButtonBack : UI.structuresButtonTitle}
          onclick={() => void toggleStructures()}
        >
          <Icon name="hexagon" />
          <span class="lone-text">{UI.structuresButton}</span>
        </button>
      {/if}

      {#if layoutMode}
        <div class="layout-bar">
          <strong>{UI.layoutMode}</strong>
          <span>{UI.layoutHint}</span>
          {#if lastMoved && moved[lastMoved]}
            <code>{lastMoved}: [{moved[lastMoved][0]}, {moved[lastMoved][1]}]</code>
          {/if}
          <span class="layout-actions">
            <button type="button" disabled={yamlText.length === 0} onclick={() => void copyYaml()}>
              {copyState === 'copied' ? UI.copied : UI.copyYaml}
            </button>
            <button type="button" disabled={yamlText.length === 0} onclick={resetLayout}>
              {UI.resetLayout}
            </button>
          </span>
          {#if copyState === 'failed'}
            <span>{UI.copyFailed}</span>
            <textarea readonly rows="8">{yamlText}</textarea>
          {/if}
        </div>
      {/if}
    {/if}
  </div>

  {#if panelOpen}
    <div
      bind:this={panelEl}
      class="panel"
      class:exam={examShown}
      class:exam-low={examShown && narrow && examLowered}
      class:peek={peeking}
      class:sheet={detailSheet}
      class:sheet-full={detailSheet && sheetSnap === 'full'}
      class:dragging={dragHeight !== null}
      style:height={detailSheet && dragHeight !== null ? `${dragHeight}px` : undefined}
      class:trip={journey.active}
      class:trip-full={journeyLog && journey.sheet === 'full'}
      class:trip-peek={journeyLog && journey.sheet === 'peek'}
      style:--peek="{PEEK_HEIGHT}px"
      bind:clientHeight={measuredHeight}
    >
      {#if detailSheet}
        <button
          type="button"
          class="sheet-handle"
          aria-label={PANEL_UI.sheetHandle(PANEL_UI.sheetSnap[sheetSnap])}
          title={PANEL_UI.sheetHandleTitle}
          onpointerdown={onHandleDown}
          onpointermove={onHandleMove}
          onpointerup={onHandleUp}
          onpointercancel={onHandleUp}
          onkeydown={onHandleKey}
          onclick={(event) => {
            // Pekeren er håndtert i onHandleUp; tastaturet (Enter, mellomrom) kommer hit.
            if (event.detail === 0) cycleSheet()
          }}
        ></button>
      {/if}
      {#if examShown}
        {#if practice.session?.set}
          <!-- Eksamenssettet (src/quiz/ui/SetPanel.svelte): samme plass som trinn 4. -->
          <SetPanel
            {graph}
            {stairs}
            {narrow}
            {allDraft}
            bind:lowered={examLowered}
            bind:quit={setQuit}
            onstart={(id, step, round) => void startPractice(id, step, round ?? null)}
            onclose={pausePractice}
            ondiscard={endPractice}
            onend={endPractice}
          />
        {:else}
          <!-- Trinn 4 og forhåndstesten (src/quiz/ui/ExamPanel.svelte): høyre plass er én. -->
          <ExamPanel
            {graph}
            {stairs}
            {narrow}
            {allDraft}
            bind:lowered={examLowered}
            onstart={(id, step, round) => void startPractice(id, step, round ?? null)}
            onback={(id) => void startPractice(id, 1, null, undefined, { choose: true })}
            onreview={(keys, id) => void startReview(keys, id)}
            onclose={pausePractice}
            onend={endPractice}
          />
        {/if}
      {:else}
        <DetailPanel
          {graph}
          {focus}
          focusChoices={choices}
          journeyMode={journey.active}
          {narrow}
          sheet={detailSheet ? sheetSnap : null}
          journeyPractice={journeyPractice
            ? {
                name: journeyPractice.name,
                step: journeyPractice.step,
                end: journeyPractice.end,
                onstart: practiceFromJourney,
              }
            : null}
        />
      {/if}
      {#if peeking}
        <!-- Bare over tittelområdet: knappene i hodet (Fokuser, Lukk) er fortsatt frie. -->
        <button type="button" class="peek-open" onclick={() => (sheetSnap = 'half')}>
          <span>{UI.showDetails}</span>
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .root {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    /* Aldri bredere enn vinduet, selv om noe annet på siden skulle være det. */
    max-width: 100vw;
    height: 100%;
    overflow: hidden;
    background: var(--map-bg);
  }

  .root.has-panel {
    /* Informasjonspanelet: 400 px ved 1440, 330 ved 1100, 320 ved 721 (design/SPEC.md 3.1). */
    grid-template-columns: minmax(0, 1fr) clamp(20rem, 30vw, 25rem);
  }

  .stage {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .panel {
    /* Arkets tre høyder (design/SPEC.md 3.7), felles for detaljarket og reiseloggen. */
    --sheet-peek: var(--peek);
    --sheet-half: 56%;
    --sheet-full: calc(100% - 8px);
    position: relative;
    z-index: 1;
    display: flex;
    min-height: 0;
    background: var(--c-surface);
    box-shadow: var(--shadow-3);
  }

  .panel > :global(.dp-panel),
  .panel > :global(.ex-panel) {
    flex: 1;
    min-width: 0;
  }

  .empty {
    display: grid;
    place-content: center;
    height: 100%;
    margin: 0;
    padding: var(--space-8);
    color: var(--text-muted);
    text-align: center;
  }

  /* ---------- skinnen, panelet og statuslinjen ---------- */

  .rail-slot {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 4;
    display: flex;
    max-height: calc(100% - 24px);
  }

  .flyout-slot {
    position: absolute;
    top: 12px;
    left: var(--rail-right);
    z-index: 4;
    display: flex;
    flex-direction: column;
    /* Statuslinjen nederst skal ikke havne under panelet. */
    max-height: calc(100% - 12px - 56px);
  }

  /* Statuslinjen står midt i den frie delen av flaten, til høyre for skinnen og panelet. */
  .status-slot {
    position: absolute;
    right: 12px;
    bottom: 10px;
    left: var(--free-left);
    z-index: 3;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }

  /* For lite plass mellom skinnens panel og detaljpanelet (se statusSqueezed). */
  .status-slot.squeezed {
    display: none;
  }

  .status-stack {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1-5);
    min-width: 0;
    max-width: 100%;
  }

  .notice-slot {
    position: absolute;
    top: 14px;
    right: 12px;
    left: var(--free-left);
    z-index: 3;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }

  .status-box,
  .notice {
    pointer-events: auto;
  }

  .status-box {
    max-width: 100%;
  }

  .notice {
    margin: 0;
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--draft-border);
    border-radius: var(--radius-lg);
    background: var(--draft-bg);
    color: var(--draft-text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    text-align: center;
  }

  .lone {
    position: absolute;
    right: 12px;
    bottom: calc(var(--sheet, 0px) + 8px);
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    /* Bare på smal skjerm: fingerflaten er minst 44 px høy (INTEGRATION.md §7.9). */
    min-height: 44px;
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    background: var(--paper);
    color: var(--ink);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  /* «Tilbake til molekylet»: øverst i midten av den frie flaten, over bunnarket på telefon. */
  .trip-back {
    position: absolute;
    top: 14px;
    left: calc(var(--free-left) + (100% - var(--free-left)) / 2);
    z-index: 3;
    transform: translateX(-50%);
    padding: var(--space-1-5) var(--space-3);
    border: 1px solid var(--trail-ink);
    border-radius: var(--radius-full);
    background: var(--trail);
    color: var(--trail-on);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
    cursor: pointer;
  }

  .trip-back:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  /*
   * Lav skjerm (320 × 568): kartet over arket er bare en stripe, og knappen med tekst dekket
   * en god del av den. Da står bare symbolet, med teksten som navn for skjermleser.
   */
  @media (max-width: 720px) and (max-height: 620px) {
    .lone {
      justify-content: center;
      min-width: 44px;
      padding: var(--space-1);
    }

    .lone-text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  .lone[aria-pressed='true'] {
    border-color: var(--c-action);
    background: var(--c-action);
    color: var(--c-action-text);
  }

  /* ---------- layoutmodus ---------- */

  .layout-bar {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: var(--space-1-5);
    width: min(20rem, calc(100% - 1.5rem));
    padding: var(--space-2) var(--space-3);
    border: 1px dashed var(--draft-border);
    border-radius: var(--radius-md);
    background: var(--draft-bg);
    color: var(--draft-text);
    box-shadow: var(--shadow-2);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .layout-bar code {
    font-family: var(--font-code);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    overflow-wrap: anywhere;
  }

  .layout-actions {
    display: flex;
    gap: var(--space-1);
  }

  .layout-bar button {
    padding: var(--space-1-5) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .layout-bar button:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .layout-bar textarea {
    width: 100%;
    font-family: var(--font-code);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  /* ---------- smal skjerm: linje nederst, ark over den, merkene øverst ---------- */

  @media (max-width: 720px) {
    .root,
    .root.has-panel {
      position: relative;
      grid-template-columns: minmax(0, 1fr);
    }

    .rail-slot {
      top: auto;
      right: 8px;
      bottom: calc(8px + env(safe-area-inset-bottom, 0px));
      left: 8px;
      display: block;
      max-height: none;
    }

    .flyout-slot {
      top: auto;
      right: 8px;
      bottom: calc(var(--bar-height) + 16px + env(safe-area-inset-bottom, 0px));
      left: 8px;
      max-height: 45%;
    }

    /* Søket står øverst, så tastaturet på telefonen (nederst) ikke dekker treffene. */
    .flyout-slot.top {
      top: 8px;
      bottom: auto;
      max-height: 50%;
    }

    .status-slot {
      top: 8px;
      right: 8px;
      bottom: auto;
      left: 8px;
      justify-content: flex-start;
    }

    /* Trinn 4 med arket senket: merkene står rett over arket, ikke oppe i kartet (SPEC 7). */
    .status-slot.above-sheet {
      top: auto;
      bottom: calc(var(--sheet) + 6px);
    }

    /* Under en økt står merkene over oppgavelinjen, ikke oppe i kartet (SPEC 7). */
    .status-slot.above-task {
      top: auto;
      bottom: calc(var(--task) + 6px);
    }

    .status-stack {
      align-items: flex-start;
    }

    .trip-back {
      top: auto;
      bottom: calc(var(--sheet) + 10px);
      left: 50%;
      min-height: 44px;
    }

    .panel {
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 5;
      max-height: var(--sheet-half);
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      box-shadow: var(--shadow-4);
      overflow: hidden;
    }

    /*
     * Detaljarket: halv høyde, full høyde eller titt, med håndtaket øverst. Mens det dras,
     * settes høyden direkte (style), uten overgang.
     */
    .panel.sheet {
      flex-direction: column;
      height: var(--sheet-half);
      max-height: var(--sheet-full);
      transition: height 0.25s ease;
    }

    .panel.sheet.sheet-full {
      height: var(--sheet-full);
    }

    .panel.sheet.dragging {
      transition: none;
    }

    .panel.sheet > :global(.dp-panel) {
      flex: 1;
      min-height: 0;
    }

    .sheet-handle {
      position: relative;
      z-index: 6;
      display: grid;
      flex: none;
      place-items: center;
      width: 100%;
      height: 20px;
      padding: 0;
      border: 0;
      background: var(--c-surface);
      cursor: grab;
      touch-action: none;
    }

    /* Treffeltet er 160 × 44 px, større enn streken. */
    .sheet-handle::after {
      content: '';
      position: absolute;
      top: 0;
      left: 50%;
      width: 160px;
      height: 44px;
      transform: translateX(-50%);
    }

    .sheet-handle::before {
      content: '';
      width: 36px;
      height: 4px;
      border-radius: var(--radius-sm);
      background: var(--c-handle);
    }

    .sheet-handle:focus-visible {
      outline: 2px solid var(--c-focus);
      outline-offset: -2px;
    }

    @media (prefers-reduced-motion: reduce) {
      .panel.sheet {
        transition: none;
      }
    }

    /*
     * Reisen bruker de samme høydene: vanlig (halv), helt opp (full) eller bare toppen
     * («titt», der loggen selv bestemmer høyden).
     */
    .panel.trip {
      height: var(--sheet-half);
      max-height: var(--sheet-half);
    }

    .panel.trip.trip-full {
      height: var(--sheet-full);
      max-height: var(--sheet-full);
    }

    .panel.trip.trip-peek {
      height: auto;
      max-height: 60%;
    }

    /*
     * Lav telefon (320×568): i 52 % fikk kortet bare noen få piksler under tidslinjen,
     * regnskapet og knappene (kontrollen av Ø10). Arket står høyere der.
     */
    @media (max-height: 700px) {
      .panel.trip {
        height: 72%;
        max-height: 72%;
      }
    }

    /* Trinn 4: et ark i full høyde, eller senket til håndtakslinjen (SPEC 7). */
    .panel.exam {
      top: 52px;
      height: auto;
      max-height: none;
    }

    .panel.exam.exam-low {
      top: auto;
      height: auto;
      max-height: 40%;
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    }

    /* Titt: håndtaket, overlinjen, tittelen og merkeraden. Resten er skjult. */
    .panel.peek {
      height: var(--sheet-peek);
      max-height: var(--sheet-peek);
    }

    .panel.peek :global(.ip-scroll) {
      overflow: hidden;
    }

    /*
     * Tittelområdet er knappen som åpner arket. Den begynner under overlinjen, så Fokuser og
     * Lukk i hodet kan trykkes, og slutter over merkeraden.
     */
    .peek-open {
      position: absolute;
      inset: 48px 0 40px 0;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding: 0 var(--space-4);
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--c-link);
      cursor: pointer;
    }

    .peek-open span {
      padding: var(--space-0-5) var(--space-2);
      border-radius: var(--radius-full);
      background: var(--c-surface-raised);
      box-shadow: var(--shadow-1);
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
      font-weight: var(--weight-semibold);
    }
  }
</style>
