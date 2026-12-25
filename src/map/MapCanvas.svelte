<!--
  Selve kartet: én SVG med fast verdenskoordinatsystem og én rotgruppe som d3-zoom
  flytter og skalerer (hjul, dra, klyp på styreflate og berøring).

  Zoomnivået settes som data-lod på <svg>, og map.css viser og skjuler lag ut fra det.
  Tegn og tekst holdes omtrent like store på skjermen med variablene --ls, --nk og --cs.
  Pilene har i tillegg et størrelsestrinn (data-step) med hver sin hode-, strek- og
  merkeskala (--hs, --ws, --bs). Mens man zoomer, endres bare disse variablene: banene og
  pilhodene tegnes ikke på nytt før et trinn skifter. I nivået «celle» regnes alle
  variablene fra zoomen i trinn på 2,5 % (styleK), så de skifter samtidig og sjelden: hver
  endring av en variabel på <svg> beregner stilen for hele treet på nytt.
  På innerste nivå («atom») tegnes strukturformlene ved stasjonene. De står i
  verdensenheter og vokser med kartet, og er bare i DOM-en mens nivået er «atom».

  Valg går gjennom `app` (src/store/app.svelte.ts). Komponenten eksporterer funksjoner
  forelderen kaller: fitContent, fitWorld, fitArea, refit, zoomBy, zoomToStructures, panBy,
  focusOn og keepVisible.

  Alt som tilpasses vinduet (veiene, en vei, et trinn), legges i den frie delen av
  kartflaten: under knapperaden øverst, til høyre for en åpen tegnforklaring, over
  bunnarket og klar av knappene nederst til høyre.

  Navn som er skjult («Skjul navn») bærer data-reveal: første klikk avslører, neste velger.

  Nivået «celle» (src/derive/far.ts, far.css): hver vei er én linje (RouteTrunk), en vei
  som ikke er tegnet ennå en prikket antydning (RouteHint), hovedlinjen har etapper som
  ikke er reaksjoner (RouteLink), knutepunktene er landemerker (MapLandmark), og navnene står
  vannrett i landskapet (RouteName). Ingen bokser. Navnetrinnet står som data-tier, og
  plassene er regnet ut på forhånd for hvert trinn. Pilene, stasjonene og navnene fra nivået
  «vei» er display: none her.

  Ukevisningen (`app.week`, se src/map/week.ts): når en moduluke er valgt, tegnes trinnene
  utenfor uken i pilsystemets nedtonede form, og stasjoner, stubber og veinavn utenfor
  tones ned (mk-week-dim). I nivået «celle» får veiene i uken et bånd under linjen, og
  resten står med 30 % styrke (routeEmphasis). Med «til og med» står uken etter navnet på
  veiene fra tidligere uker. Ingenting skjules, og alt kan fortsatt velges.

  Fokus (`focus`, se src/derive/focus.ts og src/map/focus.ts): alt som ikke hører til veien
  i fokus, tones ned på samme måte. Med både fokus og ukevalg står noe med full styrke bare
  når det er med i begge. Der en pil fra en annen vei møter en stasjon i fokus, står et
  merke («fra β-oksidasjon»). Et klikk på merket flytter fokus dit, og et klikk på et
  veinavn på kartet slår fokus på den veien. I nivået «celle» står veiene i fokus med full
  styrke og resten nedtonet, og et klikk på en vei eller et veinavn flyr dit og slår på
  fokus.
-->
<script lang="ts">
  import { interpolateZoom } from 'd3-interpolate'
  import { select } from 'd3-selection'
  import { type D3ZoomEvent, zoom, zoomIdentity } from 'd3-zoom'
  import { onMount, tick } from 'svelte'
  import { fade } from 'svelte/transition'
  import { cellArtFor, membraneLabelPlace } from '../cell/build'
  import { type ArrowStep, BADGE, PORT_CHEVRON, STEP_SCALE } from '../derive/arrows'
  import {
    type Box,
    GLYPH,
    isStraight,
    type MapLayout,
    pathWalker,
    type Point,
    portLabelBox,
    stationBox,
    stationLabelBox,
    unionBox,
  } from '../derive/layout'
  import {
    focusablePathways,
    focusMarks,
    focusMeetings,
    type FocusScope,
    focusTags,
    pickedFocus,
  } from '../derive/focus'
  import { type FarLayout, farLayout, type FarRoute, hasFamilyGlyph } from '../derive/far'
  import {
    type JourneyAction,
    journeyActionOf,
    markerSide,
    type StartFlag as StartFlagView,
    type TripScene,
  } from '../derive/journeyMap'
  import { supportReactions, weekIndex } from '../derive/moduleWeeks'
  import { enzymeReactionIndex, type Graph } from '../model/graph'
  import type { MaskGroup } from '../quiz/mask'
  import { app, type EntityRef, type HideGroup, type SelectableKind } from '../store/app.svelte'
  import {
    compartmentScale,
    initialArrowStep,
    initialLod,
    initialStructureLod,
    LABEL_MIN_K,
    labelScale,
    landedLevel,
    lipidsShown,
    LOD_LIMITS,
    type Lod,
    MAX_ZOOM,
    membraneCore,
    membraneWidth,
    MID_LABEL_SCALE,
    MIN_ZOOM,
    nameTier,
    nextArrowStep,
    nextLod,
    nextStructureLod,
    PHONE_MIN_K,
    STRUCTURES_MIN_K,
    TINY_K,
  } from './lod'
  import CellLabels from './CellLabels.svelte'
  import CellScenery from './CellScenery.svelte'
  import { warmLipids } from './LipidLayer.svelte'
  import { complexBox, SHOW_SUBUNITS_EVENT } from './complex'
  import { blockToFit, boxGap, type FitPathway, fitUnits, type FitUnit } from './fit'
  import { buildCascadeViews, cascadeShown } from './cascade'
  import MapCascade from './MapCascade.svelte'
  import MapComplex from './MapComplex.svelte'
  import MapEdge from './MapEdge.svelte'
  import MapPathwayName from './MapPathwayName.svelte'
  import MapStation from './MapStation.svelte'
  import MapStructure from './MapStructure.svelte'
  import './far.css'
  import {
    combineMarks,
    emphasisMiss,
    familyEmphasis,
    choiceMiss,
    familyMarks,
    pathwayEmphasis,
    pathwayMarks,
    pathwayFamilies,
  } from './family'
  import { loadActivity, tissuePathways } from '../tissue/activity'
  import {
    farLinkState,
    farNameScale,
    farPlaces,
    farState,
    haloAt,
    linkReveal,
    PLAIN_STATE,
  } from './farView'
  import MapLandmark from './MapLandmark.svelte'
  import { FIXED_BLANK, fixedPillX, maskEdgeStates } from './mask'
  import JourneyFlags from './journey/JourneyFlags.svelte'
  import './journey/journeyMap.css'
  import JourneyMarker from './journey/JourneyMarker.svelte'
  import JourneyStageMarks from './journey/JourneyStageMarks.svelte'
  import JourneyTrail from './journey/JourneyTrail.svelte'
  import StartFlag from './journey/StartFlag.svelte'
  import { FAR_UI, FOCUS_UI, PATHWAY_STATUS_LABELS, blankAria, UI } from './nb'
  import RouteHint from './RouteHint.svelte'
  import RouteLink from './RouteLink.svelte'
  import RouteName from './RouteName.svelte'
  import RouteTrunk from './RouteTrunk.svelte'
  import { buildPathwayNames, pathwayNameBox } from './pathwayNames'
  import {
    combinedEdgeStates,
    FOCUS_TAG,
    focusTagText,
    type FocusObstacles,
    type FocusTagInput,
    focusExtent,
    linkInFocus,
    ownedInFocus,
    pathwayInFocus,
    focusCamera,
    placeFocusTags,
    stationOutOfFocus,
  } from './focus'
  import {
    buildCompartmentViews,
    buildEdgeViews,
    buildLeadViews,
    buildLinkViews,
    buildPortViews,
    buildStationViews,
    drawingBox,
    edgeLabelBoxes,
    edgeLabelsBox,
    edgeTouches,
    type EdgeView,
    badgeStyleOf,
    proteinBoxes,
    emphasisNodes,
    selectionDrawings,
    spaceColour,
    type StationView,
    structureEmphasis,
    targetOf,
  } from './view'
  import {
    pathwayEdgeStates,
    routeEmphasis,
    type WeekArea,
    weekEdgeStates,
    weekMarks,
  } from './week'
  import type { MapPin } from './pins'
  import { type MapMastery, routeMasteries } from '../quiz/mapMastery'
  import { MASTERY_UI } from '../quiz/practiceText'

  interface Props {
    graph: Graph
    map: MapLayout
    /** Layoutmodus: stasjonene kan dras. */
    layoutMode?: boolean
    /** Piksler nederst i kartflaten som er dekket av detaljpanelet (bunnark på smal skjerm). */
    insetBottom?: number
    /** Piksler til venstre som er dekket av den åpne tegnforklaringen. */
    insetLeft?: number
    /**
     * Knappene som ligger over kartet nederst til høyre, som rektangler i vinduets piksler
     * (måles når det trengs). Tegningene til det som er valgt, legges ikke under dem når
     * det er plass ved siden av.
     */
    obstacles?: () => DOMRect[]
    /**
     * Underkanten av knapperaden øverst (med oppsummeringen for ukevalget), i piksler fra
     * toppen av kartflaten. Måles når det trengs, som `obstacles`. Innhold som tilpasses
     * vinduet, legges under den.
     */
    toolbarBottom?: () => number
    /** Kalles mens en stasjon dras i layoutmodus, med posisjonen festet til rutenettet. */
    onmove?: (key: string, x: number, y: number) => void
    /** Gjeldende zoomnivå, til forelderen (bind:lod). */
    lod?: Lod
    /**
     * Veiene i fokus (src/derive/focus.ts), eller null. Forelderen gir null mens kartquizen
     * går, så fokus ikke kan røpe svar.
     */
    focus?: FocusScope | null
    /** Usant mens kartquizen går: da slår et klikk på et veinavn ikke på fokus. */
    focusEnabled?: boolean
    /**
     * Reisen som pågår («Følg et molekyl», src/derive/journeyMap.ts), eller null. Mens den
     * pågår, overstyrer den visningen: alt utenfor ruten tones ned (som fokus), og
     * moduluken, temaet og fokus står urørt i adressen og gjelder igjen når reisen forlates.
     */
    trip?: TripScene | null
    /** Startflaggene («Følg glukosen»). Tom når de ikke skal vises (reise, kartquiz). */
    startFlags?: readonly StartFlagView[]
    /** Et klikk på et startflagg, et etappetall eller et skilt ved et veivalg. */
    onjourney?: (action: JourneyAction) => void
    /**
     * Et klikk på en reaksjon eller et enzym på kartet. Svarer forelderen sant, er klikket
     * tatt (et trinn på ruten i reisen), og ingenting velges.
     */
    onpick?: (ref: EntityRef) => boolean
    /** Sant når markøren i reisen står utenfor den frie delen av flaten (bind:markerAway). */
    markerAway?: boolean
    /** Studenten drar, zoomer eller klikker i kartet selv (avspillingen i reisen pauses). */
    onusermove?: () => void
    /**
     * Øvingens merker ved enzymene (trinn 3: ringene og tegnene, src/map/pins.ts). Tegnes ved
     * trinnummeret, på motsatt side av enzymnavnet. Et klikk meldes som et klikk på pilen.
     */
    pins?: readonly MapPin[]
    /**
     * Øving (trinn 1, kompartmentkort): navnene på kompartmentene og organellene er svaret og
     * står blanke til «Vis svar». Klikkflatene står.
     */
    hideRegionNames?: boolean
    /**
     * «Farg veiene etter mestring» (SPEC.md §5.7): klassen per tema og de svake trinnene,
     * eller null når fargen er av. Av er kartet nøyaktig som før.
     */
    mastery?: MapMastery | null
  }

  let {
    graph,
    map,
    layoutMode = false,
    insetBottom = 0,
    insetLeft = 0,
    obstacles,
    toolbarBottom,
    onmove,
    lod = $bindable('mid'),
    focus = null,
    focusEnabled = true,
    trip = null,
    startFlags = [],
    onjourney,
    onpick,
    markerAway = $bindable(false),
    onusermove,
    pins = [],
    hideRegionNames = false,
    mastery = null,
  }: Props = $props()

  let svgEl: SVGSVGElement
  let transform = $state({ x: 0, y: 0, k: 0.3 })
  let grabbing = $state(false)
  // Størrelsestrinnet pilene tegnes i. Skifter bare når zoomen krysser en grense.
  let step = $state<ArrowStep>('mid')
  // Detaljene i strukturformlene. To enkle verdier, slik at tegningene bare regnes ut
  // på nytt når en av dem faktisk skifter, ikke for hvert bilde mens man zoomer.
  let compactPhosphate = $state(false)
  let showNumbers = $state(false)
  // Sant mens strukturformlene tones ut. Så lenge holdes navnene ved stasjonene skjult,
  // ellers ville de stå oppå tegningene som er på vei bort.
  let structuresLeaving = $state(false)

  const compartments = $derived(buildCompartmentViews(graph, map))

  /* ---------- celletegningen ---------- */

  // Tegningen regnes ut én gang per lastet innhold og huskes (cellArtFor): den avhenger
  // bare av layoutfilene, ikke av stasjoner som dras i layoutmodus. Lar den seg ikke bygge,
  // er den null. Da tegnes rektanglene under, og feilen står i listen over problemer.
  const cellLayout = $derived(map.cell)
  const cellArt = $derived(cellLayout ? (cellArtFor(graph)?.art ?? null) : null)

  /** Kartflatens størrelse i piksler (til synsfeltet lipidlaget tegnes for). */
  let surface = $state({ w: 0, h: 0 })

  // Lipidene tegnes på innerste nivå når utsnittet er lite nok (se lipidsShown i lod.ts).
  // Forrige svar huskes utenfor, så grensen har litt slakk og laget ikke blinker.
  let lipidsWere = false
  const lipids = $derived.by(() => {
    lipidsWere = cellArt !== null && lipidsShown(lipidsWere, lod, transform.k, surface.w, surface.h)
    return lipidsWere
  })

  /** Synsfeltet i verdensenheter mens lipidlaget vises, ellers null. */
  const lipidView = $derived.by((): [number, number, number, number] | null => {
    if (!lipids) return null
    const { x, y, k } = transform
    return [-x / k, -y / k, (surface.w - x) / k, (surface.h - y) / k]
  })

  /** Der navnet på hver membran i celletegningen står: langs membranen, på riktig side. */
  const membranePlaces = $derived.by(() => {
    const places: Record<string, NonNullable<ReturnType<typeof membraneLabelPlace>>> = {}
    if (!cellArt || !cellLayout) return places
    for (const c of compartments) {
      const group = cellLayout.compartments[c.id]
      if (!group || !c.labelSide) continue
      const place = membraneLabelPlace(cellArt, group, c.labelAt, c.labelSide)
      if (place) places[c.id] = place
    }
    return places
  })
  const ports = $derived(buildPortViews(graph, map))
  /** Delte trinn mellom en veis egne kopier av stasjonene (se PlacedLink). */
  const links = $derived(buildLinkViews(graph, map))
  /** Ledestreker til stasjonen der et produkt av en vei går videre (se PlacedLead). */
  const leads = $derived(buildLeadViews(graph, map))

  /* ---------- ukevisningen ---------- */

  /** Veiene som går i vevet som er fremhevet («Fremhev vev»), eller null. */
  const tissueRoutes = $derived(tissuePathways(graph, loadActivity().activity, app.tissue))

  /**
   * Hva ukevalget og temaet («Fremhev tema» i panelet «Lag») fremhever, sammen: det som er
   * fremhevet av begge (src/map/family.ts). Null uten noen av dem: da er ingenting tonet ned.
   */
  const marks = $derived(
    // Under en øktmaske demper ikke ukevalget og temaet: resten av cellen er dempet av
    // masken (som fokus), og temaet det øves på, skal stå med full styrke.
    trip || app.mask
      ? null
      : combineMarks(
          map,
          weekMarks(graph, map, app.week),
          app.family
            ? familyMarks(graph, map, app.family)
            : tissueRoutes && pathwayMarks(graph, map, tissueRoutes),
        ),
  )
  /** Membrangruppene i celletegningen som ukevalget markerer (plasmamembranen i moduluke 11). */
  const markedMembranes = $derived(
    marks && cellLayout
      ? [...marks.compartments].flatMap((id) => {
          const group = cellLayout.compartments[id]
          return group ? [group] : []
        })
      : [],
  )
  /**
   * Sant når stasjonen skal tones ned: et ukevalg er aktivt, og ingen fremhevet pil går
   * hit. Stasjonene det valgte trinnet går mellom, tones aldri ned: det man har valgt,
   * skal kunne leses, også når det ligger utenfor uken.
   */
  function stationDimmed(view: StationView): boolean {
    // Stasjonene det valgte trinnet går mellom, står alltid med full styrke.
    if (!view.ghost && litNodes.has(view.node.key)) return false
    if (stationOutOfFocus(inFocus, view)) return true
    if (!marks) return false
    // En stiplet kopi følger veien som eier den, eller stoffet den er en kopi av.
    if (view.ghost) {
      return !marks.metabolites.has(view.metabolite.id) && !marks.pathways.has(view.node.owner)
    }
    return !marks.nodes.has(view.node.key)
  }

  /* ---------- fokus ---------- */

  /**
   * Det som er i fokus (src/derive/focus.ts), eller null uten fokus. Mens en reise pågår, er
   * det ruten: den tones ned på samme måte, og fokus gjelder igjen når reisen forlates.
   */
  const inFocus = $derived(
    trip ? trip.marks : focus ? focusMarks(graph, map, focus.pathways) : null,
  )
  /** Veiene fokus kan slås på for (et klikk på veinavnet). */
  const focusable = $derived(focusablePathways(graph, map))
  /** Sant når en vei (pilene, navnet, linjen i nivået «celle») tones ned av fokus. */
  const outOfFocus = (pathway: string) => !pathwayInFocus(inFocus, map, pathway)
  /** Flaten stasjonene i fokus dekker: navnene i celletegningen her tones ikke ned. */
  const focusArea = $derived(focusExtent(map, inFocus))

  /** Den valgte veien når den er tegnet på kartet, ellers null. */
  const selectedPathway = $derived(
    app.selected?.kind === 'pathway' && graph.pathways.get(app.selected.id)?.status === 'active'
      ? app.selected.id
      : null,
  )
  // Mens en tegnet vei er valgt (og fokus er av), tegnes trinnene dens i veiens retning og
  // resten nedtonet. Ellers tegnes trinn utenfor fokus og ukevalget i pilsystemets
  // nedtonede form (combinedEdgeStates). Med fokus på er det fokus som bestemmer, også
  // når en annen vei er valgt.
  const edgeStates = $derived.by(() => {
    if (!inFocus) {
      const chosen = pathwayEdgeStates(graph, map, selectedPathway)
      if (chosen.size > 0) return chosen
    }
    return inFocus ? combinedEdgeStates(map, inFocus, marks) : weekEdgeStates(map, marks)
  })
  /** Med en øktmaske: det masken skjuler ved pilene (irreversibel-farge, romben, dobbeltspor). */
  const maskedEdgeStates = $derived(
    app.mask
      ? maskEdgeStates(
          map.edges.map((edge) => edge.reaction),
          edgeStates,
          (group, id) => app.isHidden(group, id),
        )
      : edgeStates,
  )
  const edges = $derived(buildEdgeViews(graph, map, maskedEdgeStates))
  /** Signalkaskadene (src/map/cascade.ts). Tones ned når alle trinnene de ender i, er det. */
  const cascades = $derived(buildCascadeViews(graph, map))
  // Kaskaden vises fra litt inne i nivået «reaksjon» (se cascadeShown). Forrige svar huskes
  // utenfor, så grensen har slakk og kaskaden ikke blinker.
  let cascadeWas = false
  const cascadeOn = $derived.by(() => {
    cascadeWas = lod !== 'far' && lod !== 'mid' && cascadeShown(cascadeWas, transform.k)
    return cascadeWas
  })
  const cascadeDimmed = (steps: readonly string[]) =>
    steps.every((id) => edgeStates.get(id)?.dimmed ?? false)

  /**
   * Trinnene en støtteuke markerer («bare denne»), som punkter i nivået «celle». Der er
   * pilene for små til at ett fremhevet trinn synes, og uten punktet ville uken sett tom ut.
   */
  const weekPins = $derived.by(() => {
    const filter = app.week
    if (!filter || filter.mode !== 'only' || trip || app.mask) return []
    const marked = new Set(supportReactions(graph, filter.week))
    return edges.filter((view) => marked.has(view.reaction.id))
  })
  const stations = $derived(buildStationViews(graph, map))
  const pathwayNames = $derived(buildPathwayNames(graph))

  /* ---------- nivået «celle» ---------- */

  /**
   * Linjene, antydningene, etappene, landemerkene og navnene (src/derive/far.ts). I
   * layoutmodus lager hver flytting et nytt kart. Utenfor nivået «celle» brukes da forrige
   * resultat, så plasseringen ikke regnes ut på nytt for hver musebevegelse.
   */
  let farKept: FarLayout | null = null
  const far = $derived.by(() => {
    if (layoutMode && lod !== 'far' && farKept) return farKept
    farKept = farLayout(graph, map)
    return farKept
  })
  /** Smal skjerm: hele verden ville gitt navn under minste skala (se worldBox). */
  const narrowSurface = $derived(
    far.fit !== null && surface.w > 0 && (surface.w - 20) / far.fit.w < PHONE_MIN_K,
  )
  /** Navnetrinnet (data-tier). Skifter bare når zoomen krysser en grense. */
  const tier = $derived(nameTier(transform.k))
  /** Skalaen navnene i nivået «celle» tegnes i (--nk), i trinn på 2,5 %. */
  const nameScale = $derived(farNameScale(transform.k))
  /** Plasseringene til hvert navn, slått sammen per trinn, med fargen bak teksten. */
  const farViews = $derived.by(() => {
    const halo = (x: number, y: number) => haloAt(graph, map, far.blood, x, y)
    return {
      routes: new Map(
        far.routes.map((route) => [route.pathway, route.name ? farPlaces(route.name, halo) : []]),
      ),
      landmarks: new Map(far.landmarks.map((lm) => [lm.key, farPlaces(lm.name, halo)])),
    }
  })
  /**
   * Fremhevingen av hver vei under ukevalget og temaet (routeEmphasis, familyEmphasis), eller
   * null uten noen av dem.
   */
  const weekOnly = $derived(
    app.week && !trip && !app.mask ? routeEmphasis(weekIndex(graph), app.week) : null,
  )
  const weekEmphasis = $derived(
    tissueRoutes && !trip && !app.mask
      ? pathwayEmphasis(graph, (id) => tissueRoutes.has(id), weekOnly)
      : familyEmphasis(graph, trip || app.mask ? null : app.family, weekOnly),
  )
  const routeFamilies = $derived(pathwayFamilies(graph))
  /** Hvordan hver vei står: fremhevet, nedtonet, tvunget frem (farState). */
  const farStates = $derived(
    new Map(
      far.routes.map((route) => [
        route.pathway,
        farState(route.members, weekEmphasis, inFocus, map),
      ]),
    ),
  )
  const linkStates = $derived(
    new Map(
      far.links.map((link) => [
        link.id,
        farLinkState(link, far.routes, weekEmphasis, inFocus, map),
      ]),
    ),
  )
  /**
   * Et landemerke tones ned når et ukevalg eller fokus er på og ingenting fremhevet går til
   * det: et trinn i uken og i fokus (begge når begge er på), eller en etappe som ikke er
   * nedtonet.
   */
  function landmarkDimmed(key: string): boolean {
    if (!marks && !inFocus) return false
    if ((!marks || marks.nodes.has(key)) && (!inFocus || inFocus.nodes.has(key))) return false
    const viaLink = far.links.some((link) => {
      if (link.from !== key && link.to !== key) return false
      const state = linkStates.get(link.id)
      return state !== undefined && !state.dimmed
    })
    return !viaLink
  }
  /**
   * Mestringsklassen og merket per vei (routeMasteries), eller null når fargen er av. Regnes
   * når fremdriften endres, ikke mens man zoomer.
   */
  const routeMastery = $derived(
    mastery
      ? routeMasteries(
          far.routes.map((route) => ({
            pathway: route.pathway,
            members: route.members,
            named: route.name !== null,
          })),
          mastery.areas,
          mastery.masteries,
        )
      : null,
  )
  /** Navnet som står på et veinavn, til skjermlesere. */
  function routeLabel(route: FarRoute): string {
    const label = plainRouteLabel(route)
    const badge = routeMastery?.get(route.pathway)?.badge
    return badge && !app.isHidden('routes', route.pathway)
      ? MASTERY_UI.withNote(label, MASTERY_UI.badgeLabel(badge))
      : label
  }
  function plainRouteLabel(route: FarRoute): string {
    const pathway = route.pathway
    if (app.isHidden('routes', pathway)) return blankAria(UI.hiddenRoute, app.clickReveals)
    const entry = graph.pathways.get(pathway)
    const name = entry?.name.nb ?? pathway
    // Uken står i etiketten, ikke bare som bånd og styrke: flagget (en tidligere uke med
    // «til og med»), ellers den valgte uken når veien er fremhevet.
    const state = farStates.get(pathway)
    const week = state?.flagWeek ?? (state?.week && app.week ? app.week.week : null)
    // Det veien faktisk faller utenfor: temaet, ukevalget eller begge (samme regel som båndet).
    const miss =
      trip || app.mask
        ? null
        : tissueRoutes
          ? choiceMiss((id) => tissueRoutes.has(id), route.members, weekOnly)
          : emphasisMiss(routeFamilies, route.members, app.family, weekOnly)
    const outside = miss
      ? FAR_UI.outsideOf(miss.week, miss.family, tissueRoutes ? 'vevet' : undefined)
      : null
    // Temaet står i etiketten der familietegnet står ved navnet (tegnet er aria-hidden), og
    // for en vei som er fremhevet av temaet.
    const info = graph.layout.world?.families?.[route.family]
    const family =
      info &&
      ((route.name !== null && hasFamilyGlyph(route.name.kind, route.mainline)) ||
        (app.family === route.family && state?.week))
        ? info.name
        : null
    if (route.status !== 'drawn') {
      const status = entry ? PATHWAY_STATUS_LABELS[entry.status] : ''
      return FAR_UI.plannedLabel(name, status, week, outside, family)
    }
    return FAR_UI.routeLabel(name, week, outside, family)
  }
  /** Kompartmentnavn som viker på de små trinnene (nameFrom i layout/world.yaml). */
  const nameFromOf = $derived(new Map(map.compartments.map((c) => [c.id, c.shape.nameFrom])))

  const selectedEnzymeReactions = $derived(
    app.selected?.kind === 'enzyme'
      ? new Set(edges.filter((e) => e.enzyme?.id === app.selected?.id).map((e) => e.reaction.id))
      : null,
  )

  /** Det den valgte reaksjonen (eller enzymets reaksjoner) uthever i strukturformlene. */
  const emphasis = $derived(
    app.selected?.kind === 'reaction'
      ? structureEmphasis(graph, [app.selected.id])
      : selectedEnzymeReactions
        ? structureEmphasis(graph, selectedEnzymeReactions)
        : null,
  )
  /** Stasjonene uthevingen gjelder: de det valgte trinnet går mellom (se emphasisNodes). */
  const litNodes = $derived(
    app.selected?.kind === 'reaction'
      ? emphasisNodes(edges, [app.selected.id])
      : emphasisNodes(edges, selectedEnzymeReactions ?? []),
  )
  const NO_TAGS: readonly string[] = []

  /* ---------- zoom og panorering ---------- */

  const behavior = zoom<SVGSVGElement, unknown>()
    .scaleExtent([MIN_ZOOM, MAX_ZOOM])
    .filter((event: Event) => {
      const e = event as MouseEvent
      // Samme regel som d3 bruker selv, pluss: i layoutmodus drar man stasjoner, ikke kartet.
      if (e.ctrlKey && e.type !== 'wheel') return false
      if (e.button) return false
      if (layoutMode && e.type !== 'wheel' && (e.target as Element).closest?.('.mk-station')) {
        return false
      }
      return true
    })
    .on('start', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      if (event.sourceEvent?.type === 'mousedown') grabbing = true
      if (event.sourceEvent) {
        cancelAnimation()
        onusermove?.()
      }
    })
    .on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      const t = event.transform
      transform = { x: t.x, y: t.y, k: t.k }
      lod = nextLod(lod, t.k)
      step = nextArrowStep(step, lod, t.k)
      const detail = nextStructureLod({ compactPhosphate, showNumbers }, t.k)
      compactPhosphate = detail.compactPhosphate
      showNumbers = detail.showNumbers
    })
    .on('end', () => {
      grabbing = false
    })

  interface View {
    x: number
    y: number
    k: number
  }

  /**
   * Den synlige delen av kartflaten, i piksler: `h` er høyden over bunnarket, og `left`
   * er der den frie flaten starter når tegnforklaringen står åpen. Med `legend: false`
   * regnes hele bredden (brukes på vei til strukturformlene, der tegnforklaringen slås
   * sammen).
   */
  function viewport(legend = true): { w: number; h: number; left: number } {
    const rect = svgEl.getBoundingClientRect()
    // Tegnforklaringen får aldri ta mer enn at det er igjen en brukbar flate.
    const left = legend && rect.width - insetLeft >= 320 ? insetLeft : 0
    return { w: rect.width, h: Math.max(rect.height - insetBottom, 120), left }
  }

  function apply(view: View): void {
    behavior.transform(select(svgEl), zoomIdentity.translate(view.x, view.y).scale(view.k))
  }

  let frame = 0
  /**
   * Dit en animasjon er på vei: verdenspunktet som skal stå midt i flaten, og skalaen.
   * `h` er satt når målet er festet til toppen av flaten og ikke skal følge bunnarket.
   */
  let goal: { cx: number; cy: number; k: number; h: number | null } | null = null

  function cancelAnimation(): void {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    goal = null
    flying = false
  }

  function reducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  /**
   * Gå til en ny visning. Animeres ved å flytte midtpunktet og skalere jevnt (i log-skala).
   * Flaten måles på nytt for hvert bilde, slik at animasjonen ender riktig også når
   * bunnarket åpner seg underveis. Med `followPanel: false` står målet fast i forhold til
   * toppen av flaten (brukes når starten av en vei skal stå øverst).
   */
  function goTo(
    target: View,
    animate: boolean,
    followPanel = true,
    settle: 'inside' | 'outside' | null = null,
  ): void {
    cancelAnimation()
    // I overgangen mellom to nivåer beholder kartet nivået det kom fra. Med `settle` lander
    // det i stedet i det innerste av de to (`inside`: veiene er tilpasset vinduet og skal
    // stå med stasjoner og navn) eller det ytterste (`outside`: hele cellen med veiene som linjer).
    // Piltrinnet settes sammen med nivået, ellers kunne kartet stå på nivået «vei» med
    // pilene i størrelsen for «reaksjon» til neste gang man rører det.
    const land = () => {
      if (!settle) return
      const landed = landedLevel(settle, step, transform.k)
      lod = landed.lod
      step = landed.step
    }
    if (!animate || reducedMotion()) {
      apply(target)
      land()
      return
    }
    const { w, h } = viewport()
    const from = { ...transform }
    const centre = (v: View) => ({ x: (w / 2 - v.x) / v.k, y: (h / 2 - v.y) / v.k })
    const c0 = centre(from)
    const c1 = centre(target)
    goal = { cx: c1.x, cy: c1.y, k: target.k, h: followPanel ? null : h }
    const duration = 520
    const started = performance.now()
    const advance = (now: number) => {
      const t = Math.min((now - started) / duration, 1)
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      const k = Math.exp(Math.log(from.k) + (Math.log(target.k) - Math.log(from.k)) * e)
      const cx = c0.x + (c1.x - c0.x) * e
      const cy = c0.y + (c1.y - c0.y) * e
      const area = viewport()
      apply({ x: area.w / 2 - cx * k, y: (followPanel ? area.h : h) / 2 - cy * k, k })
      if (t < 1) {
        frame = requestAnimationFrame(advance)
      } else {
        frame = 0
        goal = null
        land()
      }
    }
    frame = requestAnimationFrame(advance)
  }

  /** Visningen nå (når en eventuell animasjon er ferdig), til å gå tilbake til (restoreView). */
  export function viewNow(): View | null {
    return svgEl ? settledView() : null
  }

  /** Tilbake til en visning fra viewNow (øvingen er avsluttet: kartet står som før). */
  export function restoreView(view: View): void {
    if (svgEl) goTo(view, true)
  }

  /** Visningen kartet står i når en eventuell animasjon er ferdig. */
  function settledView(): View {
    if (!goal) return { ...transform }
    const { w, h } = viewport()
    return { x: w / 2 - goal.cx * goal.k, y: (goal.h ?? h) / 2 - goal.cy * goal.k, k: goal.k }
  }

  function clampK(k: number): number {
    return Math.min(Math.max(k, MIN_ZOOM), MAX_ZOOM)
  }

  function viewCentredOn(x: number, y: number, k: number, legend = true): View {
    const { w, h, left } = viewport(legend)
    return { x: left + (w - left) / 2 - x * k, y: h / 2 - y * k, k }
  }

  /**
   * Verdenspunktet midt i den frie delen av kartflaten, der kartet står når en eventuell
   * animasjon er ferdig. En metabolitt med flere stasjoner (pyruvat i cytosol og i
   * matriks) vises på den som ligger nærmest dette punktet.
   */
  function centre(): { x: number; y: number } {
    const { w, h, left } = viewport()
    const view = settledView()
    return { x: (left + (w - left) / 2 - view.x) / view.k, y: (h / 2 - view.y) / view.k }
  }

  /** Minste høyde knapperaden øverst dekker. Innhold som tilpasses vinduet, starter under den. */
  const TOOLBAR_MIN = 60

  /**
   * Høyden knapperaden øverst dekker akkurat nå. Med et ukevalg står oppsummeringen under
   * knappene, og raden er høyere. Uten måling (eller før forelderen er montert): TOOLBAR_MIN.
   */
  function toolbar(): number {
    return Math.max(TOOLBAR_MIN, Math.ceil((toolbarBottom?.() ?? 0) + 8))
  }
  /** Høyden en kort beskjed under knapperaden dekker (MapView), og vinduet den vises i. */
  const NOTICE = 40
  const NOTICE_MIN_WIDTH = 721

  /**
   * Skalaen starten av en bygget vei vises i når hele veien ikke får plass i vinduet:
   * trygt inne i nivået «vei».
   */
  const PATHWAY_MIN_K = LOD_LIMITS.farMid[1] + 0.035

  /** Et rektangel i kartflatens piksler. */
  interface Px {
    x1: number
    y1: number
    x2: number
    y2: number
  }

  /** Knappene nederst til høyre, i kartflatens piksler og med litt luft rundt. */
  function controlAreas(air = 8): Px[] {
    const rects = obstacles?.() ?? []
    if (rects.length === 0) return []
    const origin = svgEl.getBoundingClientRect()
    return rects.map((rect) => ({
      x1: rect.left - origin.left - air,
      y1: rect.top - origin.top - air,
      x2: rect.right - origin.left + air,
      y2: rect.bottom - origin.top + air,
    }))
  }

  function onScreen(box: Box, view: View): Px {
    return {
      x1: box.x * view.k + view.x,
      y1: box.y * view.k + view.y,
      x2: (box.x + box.w) * view.k + view.x,
      y2: (box.y + box.h) * view.k + view.y,
    }
  }

  function pxOverlap(a: Px, b: Px): boolean {
    return a.x2 > b.x1 && a.x1 < b.x2 && a.y2 > b.y1 && a.y1 < b.y2
  }

  /** Så mye `parts` stikker inn under knappene i en visning: [vannrett, loddrett] i piksler. */
  function coveredBy(view: View, parts: readonly Box[], areas: readonly Px[]): [number, number] {
    let dx = 0
    let dy = 0
    for (const part of parts) {
      const shown = onScreen(part, view)
      for (const area of areas) {
        if (!pxOverlap(shown, area)) continue
        dx = Math.max(dx, shown.x2 - area.x1)
        dy = Math.max(dy, shown.y2 - area.y1)
      }
    }
    return [dx, dy]
  }

  /**
   * Visningen der `box` fyller den frie delen av kartflaten, med skala høyst `maxK`.
   * Med `parts` (boksene til det som faktisk er tegnet inni) holdes også knappene nederst
   * til høyre fri: ville noe havnet under dem, holdes en stripe av langs høyre kant eller
   * langs bunnen, den av dem som gir størst kart.
   */
  function viewFitting(
    box: Box,
    maxK: number,
    wanted = 40,
    besideLegend = true,
    parts?: readonly Box[],
  ): View {
    const { w, h, left: legend } = viewport()
    const left = besideLegend ? legend : 0
    // På smal skjerm trengs hver piksel: da får innholdet gå nesten helt ut til kanten.
    const pad = w < 520 ? Math.min(wanted, 10) : wanted
    const padTop = Math.max(pad + 28, toolbar())
    const fit = (right: number, bottom: number): View => {
      const k = clampK(
        Math.min(
          (w - left - right - 2 * pad) / Math.max(box.w, 1),
          (h - bottom - pad - padTop) / Math.max(box.h, 1),
          maxK,
        ),
      )
      return {
        x: left + (w - left - right) / 2 - (box.x + box.w / 2) * k,
        y: padTop + (h - bottom - pad - padTop) / 2 - (box.y + box.h / 2) * k,
        k,
      }
    }
    const plain = fit(0, 0)
    if (!parts) return plain
    const areas = controlAreas()
    const [dx, dy] = coveredBy(plain, parts, areas)
    if (dx === 0 && dy === 0) return plain
    // Stripen økes til ingenting ligger under knappene lenger. Hver runde flytter innholdet
    // minst halvparten av det som mangler, så noen få runder er nok.
    const reserve = (side: 0 | 1): View | null => {
      const limit = (side === 0 ? w - left : h - padTop) * 0.6
      let inset = 0
      for (let round = 0; round < 12; round++) {
        const view = side === 0 ? fit(inset, 0) : fit(0, inset)
        const over = coveredBy(view, parts, areas)[side]
        if (over === 0) return view
        inset += over + 1
        if (inset > limit) return null
      }
      return null
    }
    const options = [reserve(0), reserve(1)].filter((view): view is View => view !== null)
    if (options.length === 0) return plain
    return options.reduce((best, view) => (view.k > best.k + 1e-9 ? view : best))
  }

  /**
   * Stasjonene med navn og stubbene med tekst, slik de står i nivået «vei». `only`
   * snevrer inn til noen av stasjonene (én vei). `box` er boksen som tilpasses vinduet:
   * stubber som går rett opp eller ned fra linjen er med, så teksten deres ikke havner
   * utenfor vinduet, mens stubber som stikker ut til siden, ikke får gjøre boksen
   * bredere. `parts` er alt sammen, også sidestubbene, til sjekken mot knappene.
   */
  function drawnBoxes(
    only?: ReadonlySet<string>,
    steps?: ReadonlySet<string>,
  ): { box: Box; parts: Box[] } | null {
    const parts: Box[] = []
    for (const s of stations) {
      if (only && (s.ghost || !only.has(s.node.key))) continue
      parts.push(stationBox(s.node, MID_LABEL_SCALE))
      parts.push(stationLabelBox(s.node, s.name, MID_LABEL_SCALE))
    }
    // Sporene selv, der de går utenom stasjonene: en sløyfe med knekkpunkter, eller et
    // enzym i en membran med pilene gjennom det. `steps` snevrer inn til trinnene i én vei.
    for (const edge of map.edges) {
      if (only && !steps?.has(edge.reaction)) continue
      // Det samme gjelder et trinn mellom to stiplede kopier (omgåelsene i glukoneogenesen):
      // kopiene er ikke stasjoner, så sporet må selv være med.
      if (
        edge.protein ||
        edge.branches.length > 0 ||
        edge.ghostEnds.length > 0 ||
        !isStraight(edge.d)
      ) {
        parts.push(edge.extent)
      }
    }
    const core = unionBox(parts)
    if (!core) return null
    const inside: Box[] = [core]
    for (const p of ports) {
      if (only && !only.has(p.port.from)) continue
      const label = portLabelBox(p.port, MID_LABEL_SCALE)
      const end = { x: p.port.x2, y: p.port.y2, w: 0, h: 0 }
      const both = unionBox([label, end])
      if (!both) continue
      parts.push(both)
      if (!only && both.x >= core.x && both.x + both.w <= core.x + core.w) inside.push(both)
    }
    return { box: unionBox(inside) ?? core, parts }
  }

  /** Boksen «Hele cellen» tilpasses: med blodbåndet over cellen når det finnes. */
  function worldBox(): Box {
    return (
      (narrowSurface ? far.fitNarrow : far.fit) ?? {
        x: map.origin[0],
        y: map.origin[1],
        w: map.size[0],
        h: map.size[1],
      }
    )
  }

  /**
   * Minste skala alle veiene vises samlet i. Ligger i overgangen mellom nivåene «celle»
   * og «vei», der kartet beholder nivået det kom fra. Etter en tilpasning regnes nivået
   * som om man kom innenfra (se goTo), så veiene står med stasjoner og navn.
   */
  const CONTENT_MIN_K = LOD_LIMITS.farMid[0] + 0.005

  /**
   * Så mye mindre enn CONTENT_MIN_K skalaen for en vei i fokus kan være, og veien likevel vises
   * samlet (midt i bildet på CONTENT_MIN_K) i stedet for bare starten av den.
   */
  const FOCUS_NEARLY = 0.9

  /** Den byggede veien som ligger nærmest et punkt, eller den første når punktet mangler. */
  function pathwayNear(point: { x: number; y: number } | null): string | null {
    interface Candidate {
      id: string
      distance: number
      steps: number
    }
    const { k } = settledView()
    const candidates: Candidate[] = []
    for (const id of new Set(map.edges.map((edge) => edge.pathway))) {
      const box = pathwayBox({ kind: 'pathway', id })
      if (!box) continue
      if (!point) return id
      const dx = Math.max(box.x - point.x, 0, point.x - (box.x + box.w))
      const dy = Math.max(box.y - point.y, 0, point.y - (box.y + box.h))
      // Avstanden på skjermen, i grove trinn: veier som ligger omtrent like nær, regnes
      // som like nær, og da velges den med flest trinn.
      const distance = Math.round((Math.hypot(dx, dy) * k) / 60)
      candidates.push({ id, distance, steps: graph.pathways.get(id)?.steps.length ?? 0 })
    }
    candidates.sort((a, b) => a.distance - b.distance || b.steps - a.steps)
    return candidates[0]?.id ?? null
  }

  /** Veien «Tilpass» viser når alle veiene ikke får plass samtidig. */
  function pathwayToFit(initial: boolean): string | null {
    const selected = app.selected
    if (selected?.kind === 'pathway' && pathwayBox(selected)) return selected.id
    const edge = selected ? edgeViewOf(selected)?.edge : undefined
    if (edge) return edge.pathway
    return pathwayNear(initial ? null : centre())
  }

  /** Veien et delområde eller en variant hører til (`within` og `partOf` i layout/world.yaml). */
  function zoneParent(id: string): string | undefined {
    for (const zone of map.zones) {
      if (zone.pathway !== id) continue
      const parent = zone.within ?? zone.partOf
      if (parent && parent !== id) return parent
    }
    return undefined
  }

  /**
   * Enheten «Tilpass» går ut fra når ukens veier ikke får plass samlet: den som er valgt,
   * ellers den som ligger nærmest midten av vinduet (den minste når flere ligger like nær:
   * skyttelen ligger inne i boksen til glukoneogenesen). Når kartet åpnes (`initial`), er
   * det ukens første.
   */
  function weekAnchor(units: readonly FitUnit[], initial: boolean): FitUnit | undefined {
    const selected = app.selected
    const chosen =
      selected?.kind === 'pathway'
        ? selected.id
        : selected
          ? edgeViewOf(selected)?.edge.pathway
          : undefined
    const own = chosen ? units.find((unit) => unit.pathways.includes(chosen)) : undefined
    if (own || initial) return own ?? units[0]
    const point = centre()
    const { k } = settledView()
    const here = { x: point.x, y: point.y, w: 0, h: 0 }
    // Avstanden på skjermen, i grove trinn (som i pathwayNear).
    const distance = (unit: FitUnit) => Math.round((boxGap(here, unit.box) * k) / 60)
    return [...units].sort(
      (a, b) => distance(a) - distance(b) || a.box.w * a.box.h - b.box.w * b.box.h,
    )[0]
  }

  /** Sant når boksen (verden) står helt innenfor den frie delen av flaten i visningen. */
  function inSafeArea(view: View, box: Box): boolean {
    const s = safeArea()
    const px = onScreen(box, view)
    return px.x1 >= s.l && px.y1 >= s.t && px.x2 <= s.r && px.y2 <= s.b
  }

  /**
   * Tilpass det ukevalget har tegnet, til vinduet. Får alt plass samlet, vises alt. Ellers
   * vises den største sammenhengende blokken av ukens veier som får plass (blockAround i
   * src/map/fit.ts): i moduluke 14 på en liten skjerm er det elektrontransportkjeden med
   * skytlene, og ikke glykolysen, som ikke hører til uken. Får ingen blokk plass, vises
   * starten av veien man står ved, som når man velger veien. Returnerer false når uken ikke
   * har tegnet noe. `extra` er flater som helst skal med når alt får plass samlet (merkene
   * «fra …» rundt veien i fokus), men som slippes når de alene gjør at det ikke får plass.
   */
  function fitWeekContent(
    pathways: ReadonlySet<string>,
    animate: boolean,
    initial: boolean,
    extra: readonly Box[] = [],
    borrowed = false,
  ): boolean {
    // Bare veier som er tegnet selv. En vei som ikke er tegnet, deler gjerne trinn med en
    // som er det, og ville ellers dratt den med seg. Med `borrowed` (veiene i fokus) tas
    // også en vei uten egne streker med: shunten og ureasyntesen fra glutamat er tegnet
    // bare med trinn fra andre veier, og rammen regnes da fra stasjonene til trinnene dens
    // (pathwayBoxes).
    const drawnHere = new Set(map.edges.map((edge) => edge.pathway))
    const found: FitPathway[] = []
    for (const id of pathways) {
      if (!borrowed && !drawnHere.has(id)) continue
      const boxes = pathwayBoxes({ kind: 'pathway', id })
      if (boxes) found.push({ id, ...boxes })
    }
    const viewOf = (block: readonly { box: Box; parts: readonly Box[] }[]): View | null => {
      const box = unionBox(block.map((unit) => unit.box))
      if (!box) return null
      return viewFitting(
        box,
        1.1,
        40,
        true,
        block.flatMap((unit) => unit.parts),
      )
    }
    const fits = (block: readonly FitUnit[]) => (viewOf(block)?.k ?? 0) >= CONTENT_MIN_K
    const whole = viewOf(found)
    if (!whole) return false
    const extras = extra.map((box) => ({ box, parts: [box] }))
    const withExtra = extras.length > 0 ? viewOf([...found, ...extras]) : null
    if (withExtra && withExtra.k >= CONTENT_MIN_K) {
      goTo(withExtra, animate, true, 'inside')
      return true
    }
    if (whole.k >= CONTENT_MIN_K) {
      goTo(whole, animate, true, 'inside')
      return true
    }
    // Fokus: ingen trinn i fokus havner utenfor bildet. Får ikke stasjonene i fokus plass på
    // den minste skalaen der stasjonene vises (aminosyremetabolismen på en telefon, fra
    // alanin i cytosol til glutamat i matriks), zoomes kartet heller lenger ut, så alle
    // trinnene står i bildet.
    const stations = borrowed && focusArea ? viewFitting(focusArea, 1.1, 40, true) : null
    if (stations && focusArea && stations.k < CONTENT_MIN_K) {
      const all = viewOf([...found, { box: focusArea, parts: [focusArea] }, ...extras]) ?? whole
      goTo(all, animate, true, 'inside')
      return true
    }
    // Veien i fokus er bare litt for bred (ureasyklusen med navnene på en telefon): midten av
    // den på den minste skalaen der stasjonene vises, så hele sløyfen står i bildet og bare
    // kanten av navnene ytterst kan havne utenfor. Ellers ville kartet vist starten av veien.
    if (borrowed && found.length === 1 && whole.k >= CONTENT_MIN_K * FOCUS_NEARLY) {
      const box = found[0].box
      const centred = viewCentredOn(box.x + box.w / 2, box.y + box.h / 2, CONTENT_MIN_K, true)
      if (!focusArea || inSafeArea(centred, focusArea)) {
        goTo(centred, animate, true, 'inside')
        return true
      }
    }
    // Ellers alle stasjonene i fokus, så nært som mulig, i stedet for bare starten av veien.
    if (stations) {
      goTo(stations, animate, true, 'inside')
      return true
    }
    const units = fitUnits(found, zoneParent)
    const anchor = weekAnchor(units, initial)
    if (!anchor) return false
    const block = blockToFit(units, anchor.id, fits)
    const view = block ? viewOf(block) : null
    if (view) {
      goTo(view, animate, true, 'inside')
      return true
    }
    const id = anchor.pathways.includes(anchor.id) ? anchor.id : anchor.pathways[0]
    return focusOn({ kind: 'pathway', id }, animate)
  }

  /**
   * Tilpass veiene som er tegnet til vinduet. Får de ikke plass samlet uten å havne i
   * nivået «celle» (liten skjerm, veier i flere kompartmenter), vises én vei i stedet:
   * den som er valgt, ellers den som ligger nærmest midten av vinduet. Når kartet åpnes
   * (`initial`), er det den første veien. Slik viser knappen alltid lesbare veier, og
   * aldri det samme som «Hele cellen».
   */
  export function fitContent(animate = true, initial = false): void {
    // Med fokus på: veiene i fokus, på samme måte som ukens veier.
    // Merkene «fra …» skal ikke havne under skinnen, panelet eller linjen nederst.
    const tags = placedFocusTags.map((placed) => placed.box)
    if (inFocus && fitWeekContent(inFocus.pathways, animate, initial, tags, true)) {
      remember(() => fitContent(true, initial))
      return
    }
    // Med en moduluke valgt: veiene i ukevalget som er tegnet, når de får plass samlet.
    // Ellers ville knappen vist alle veiene, også de nedtonede, eller bare den første.
    if (marks && fitWeekContent(marks.pathways, animate, initial)) {
      remember(() => fitContent(true, initial))
      return
    }
    const drawn = drawnBoxes()
    if (drawn) {
      const fitted = viewFitting(drawn.box, 1.2, 40, true, drawn.parts)
      if (fitted.k >= CONTENT_MIN_K) {
        goTo(fitted, animate, true, 'inside')
        remember(() => fitContent(true, initial))
        return
      }
      const pathway = pathwayToFit(initial)
      if (pathway && focusOn({ kind: 'pathway', id: pathway }, animate)) {
        remember(() => fitContent(true, initial))
        return
      }
    }
    fitWorld(animate)
  }

  /**
   * Øving: temaets veier i den frie flaten, på et nivå der de blanke etikettene for
   * navnetypen vises (`names`): stoffnavnene fra nivået «vei», enzymnavnene først på nivået
   * «reaksjon» (trinn 2 runde A). Får ikke hele temaet plass der, står øverste del av første
   * vei i bildet; studenten panorerer selv (det ville røpe
   * svaret å fly til målet). Uten `names`: hele temaet, på nivået «vei» eller nærmere. Sant
   * når det fantes noe å vise.
   */
  export function fitTheme(
    pathways: readonly string[],
    names: 'enzymes' | 'metabolites' | null = null,
  ): boolean {
    const found = pathways.flatMap((id) => pathwayBoxes({ kind: 'pathway', id }) ?? [])
    const box = unionBox(found.map((entry) => entry.box))
    if (!box) return false
    const minK = names === 'enzymes' ? LOD_LIMITS.midNear[1] * 1.08 : LOD_LIMITS.farMid[1] * 1.15
    const s = safeArea()
    const sw = Math.max(80, s.r - s.l)
    const sh = Math.max(80, s.b - s.t)
    const fit = Math.min(sw / Math.max(box.w, 1), sh / Math.max(box.h, 1))
    if (fit >= minK || names === null) {
      flyToBox(box, Math.max(1.1, minK), minK)
      return true
    }
    // For stort: øverste del av første vei, så mye som flaten rommer på nivået.
    const part = found[0].box
    const h = Math.min(part.h, sh / minK)
    const w = Math.min(part.w, sw / minK)
    flyToBox({ x: part.x + (part.w - w) / 2, y: part.y, w, h }, minK, minK)
    return true
  }

  /**
   * Øving (trinn 3): trinnene `reactions` i den frie flaten, på et nivå der stasjonene og
   * merkene ved enzymene vises, og nærmere når det er plass. `'all'` når alle står i bildet,
   * `'some'` når de ikke får plass på det nivået (kartet står da midt mellom dem, og resten
   * ligger utenfor bildet), `false` når ingen av dem er tegnet.
   */
  export function fitReactions(reactions: readonly string[]): 'all' | 'some' | false {
    const parts = reactions.flatMap((id) => {
      const view = edges.find((edge) => edge.reaction.id === id)
      return view ? stepBoxes(view, MID_LABEL_SCALE).ends : []
    })
    const box = unionBox(parts)
    if (!box) return false
    const pad = 60
    const minK = LOD_LIMITS.farMid[1] * 1.15
    const padded = { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad }
    const s = safeArea()
    const sw = Math.max(80, s.r - s.l)
    const sh = Math.max(80, s.b - s.t)
    const fits = Math.min(sw / Math.max(box.w, 1), sh / Math.max(box.h, 1)) >= minK
    flyToBox(padded, 1.1, minK)
    return fits ? 'all' : 'some'
  }

  /**
   * Fokus er nettopp slått på fra knappen «Fokus» i skinnen (focusCamera): står det meste
   * av veien i den frie delen av kartflaten, blir kartet stående. Ellers flyttes det til
   * veien. På nivåene «reaksjon» og «atom» beholdes skalaen, så man blir på nivået man
   * står på. Lenger ute tilpasses kartet til veien (som «Tilpass»).
   */
  export function showFocus(): void {
    if (!svgEl || !inFocus) return
    const s = safeArea()
    const rect = { x0: s.l, y0: s.t, x1: s.r, y1: s.b }
    const view = settledView()
    const keepScale = lod === 'near' || lod === 'atom'
    const plan = focusCamera(map, inFocus, view, rect, keepScale)
    if (plan.move === 'fit') fitContent(true)
    else if (plan.move === 'pan') {
      // goTo regner midten av hele flaten; den frie flaten kan ligge skjevt (panel, linje).
      const { w, h } = viewport()
      const dx = (s.l + s.r) / 2 - w / 2
      const dy = (s.t + s.b) / 2 - h / 2
      goTo({ x: w / 2 + dx - plan.x * view.k, y: h / 2 + dy - plan.y * view.k, k: view.k }, true)
    }
  }

  /**
   * Den siste tilpasningen til vinduet (Tilpass, Hele cellen, «vis området»): visningen
   * den endte i, og hvordan den gjøres om igjen. Se refit.
   */
  let lastFit: { view: View; redo: () => void } | null = null

  function remember(redo: () => void): void {
    lastFit = { view: settledView(), redo }
  }

  /**
   * Gjør den siste tilpasningen om igjen fordi knapperaden øverst har fått en annen høyde
   * (oppsummeringen for ukevalget kom, gikk eller brakk linjen). Uten dette ville
   * oppsummeringen lagt seg over de øverste områdene i cellen når en moduluke velges.
   * Bare når kartet fortsatt står der tilpasningen la det: har man flyttet eller zoomet
   * selv, røres det ikke.
   */
  export function refit(): void {
    if (!lastFit || !svgEl) return
    const now = settledView()
    const { view, redo } = lastFit
    const untouched =
      Math.abs(now.x - view.x) < 1 &&
      Math.abs(now.y - view.y) < 1 &&
      Math.abs(now.k - view.k) < 1e-3
    if (untouched) redo()
  }

  /**
   * Vis hele cellen. Står tegnforklaringen åpen, legges cellen ved siden av den, så den
   * ikke dekker cellekjernen og veiene til venstre. Bare når det ville gjort cellen
   * merkbart mindre (smalt vindu), får kartet gå under tegnforklaringen i stedet.
   */
  /** Så nær toppen (piksler) boksen «hele cellen» kan løftes, se fitWorld. */
  const LIFT_TOP = 4

  export function fitWorld(animate = true): void {
    // Hele cellen står klar av statuslinjen nederst og knappene (controlAreas), som i
    // prototypen, så sant navnetrinnet ikke blir mindre av det: ved 1280 × 720 ville cellen
    // ellers falt under k = 0,1, og sideveiene mistet navnene.
    const box = worldBox()
    const clear = (besideLegend: boolean): View => {
      const plain = viewFitting(box, 1.2, 12, besideLegend)
      const free = viewFitting(box, 1.2, 12, besideLegend, [box])
      return nameTier(free.k) === nameTier(plain.k) ? free : lifted(plain)
    }
    /**
     * Uten å bli mindre: cellen løftes så langt luften over den tillater, så statuslinjen
     * ikke dekker den nedre kanten (1280 × 720). Toppen av blodbåndet kan da gå under
     * kanten øverst, som i prototypen.
     */
    const lifted = (view: View): View => {
      const screen = onScreen(box, view)
      let over = 0
      for (const a of controlAreas()) {
        // Bare det som ligger over den nedre delen av cellen (statuslinjen nederst).
        const low = a.y1 > (screen.y1 + screen.y2) / 2
        if (low && a.x1 < screen.x2 && a.x2 > screen.x1 && a.y1 < screen.y2) {
          over = Math.max(over, screen.y2 - a.y1)
        }
      }
      const room = Math.max(screen.y1 - LIFT_TOP, 0)
      return over === 0 ? view : { ...view, y: view.y - Math.min(over, room) }
    }
    const under = clear(false)
    const beside = clear(true)
    goTo(beside.k >= under.k * 0.85 ? beside : under, animate, true, 'outside')
    remember(() => fitWorld())
  }

  /** Største skala i nivået «celle», der veiene står som linjer og navn. */
  const FAR_MAX_K = LOD_LIMITS.farMid[1] - 0.005

  /**
   * Tilpass kartet til det et ukevalg markerer («vis området» i ukevisningen, se weekArea).
   *
   * Er noe av det tegnet (en bygget vei, eller et trinn), vises det som er tegnet, i
   * nivået «vei» med stasjoner og navn, så sant det får plass der. Ellers vises alt
   * sammen i nivået «celle», der veiene står som linjer og navn: det gjelder
   * uker der ingenting er tegnet ennå, og uker der det tegnede er spredt over hele cellen.
   * En vei som ikke er tegnet (`zones`), regnes bare med området sitt, også når noen av
   * trinnene dens er tegnet som del av en annen vei.
   * Returnerer false når ingenting av utvalget har en plass på kartet.
   */
  export function fitArea(area: WeekArea, animate = true): boolean {
    const drawn: Box[] = []
    const parts: Box[] = []
    const reserved: Box[] = []
    const zoneOf = (id: string) => map.zones.find((candidate) => candidate.pathway === id)
    for (const id of area.drawn) {
      const boxes = pathwayBoxes({ kind: 'pathway', id })
      if (boxes) {
        drawn.push(boxes.box)
        parts.push(...boxes.parts)
        continue
      }
      const zone = zoneOf(id)
      if (zone) reserved.push(zone.box)
    }
    for (const id of area.zones) {
      const zone = zoneOf(id)
      if (zone) reserved.push(zone.box)
    }
    for (const id of area.reactions) {
      const view = edges.find((edge) => edge.reaction.id === id)
      if (!view) continue
      const ends = stepBoxes(view, MID_LABEL_SCALE).ends
      drawn.push(...ends)
      parts.push(...ends)
    }
    const all = unionBox([...drawn, ...reserved])
    if (!all) return false
    const lines = unionBox(drawn)
    const fitted = lines ? viewFitting(lines, 1.1, 40, true, parts) : null
    if (fitted && fitted.k >= CONTENT_MIN_K) {
      goTo(fitted, animate, true, 'inside')
    } else {
      // Områdene til veiene som ikke er tegnet, holdes også klar av knappene nederst til høyre.
      const cell = viewFitting(all, FAR_MAX_K, 48, true, [...drawn, ...reserved])
      goTo(cell, animate, true, 'outside')
    }
    remember(() => fitArea(area))
    return true
  }

  /**
   * Vis en boks i verdenskoordinater (`frame` i en reise: [[x1, y1], [x2, y2]]) i den frie
   * delen av kartflaten, med skala høyst `maxK`.
   */
  export function fitFrame(
    frame: readonly [readonly [number, number], readonly [number, number]],
    maxK = 0.6,
    animate = true,
  ): void {
    const [[x1, y1], [x2, y2]] = frame
    const box: Box = {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.abs(x2 - x1),
      h: Math.abs(y2 - y1),
    }
    goTo(viewFitting(box, maxK, 24, true), animate, true, null)
  }

  /* ---------- reisen: kameraet og markøren (INTEGRATION.md §7.7) ---------- */

  /** Varigheten på en flytur i reisen (ms): kort hopp tar minst, lange hopp høyst. */
  const FLIGHT_MIN = 700
  const FLIGHT_MAX = 1900

  /** Sant mens kameraet flyr i reisen (da står ikke «Tilbake til molekylet»). */
  let flying = $state(false)

  /**
   * Den frie delen av kartflaten (piksler): under knapperaden øverst, til høyre for skinnen
   * og et åpent panel, over bunnarket og statuslinjen nederst.
   */
  function safeArea(): { l: number; t: number; r: number; b: number } {
    const { w, left } = viewport()
    // Høyden over bunnarket uten nedre grense: med arket helt oppe på telefon er det bare
    // en stripe igjen, og da skal steget stå i stripen, ikke under arket.
    const h = svgEl.getBoundingClientRect().height - insetBottom
    const small = w < 520
    const side = small ? 6 : 12
    let t = toolbar()
    let b = h - (small ? 10 : 44)
    if (b - t < 100) {
      t = Math.min(t, 8)
      b = Math.max(h - 8, t + 40)
    }
    return { l: left + side, t, r: w - side, b }
  }

  /**
   * Fly til en boks i verdenskoordinater, midt i den frie delen av flaten, med skala mellom
   * `minK` og `maxK`. Flyturen følger d3.interpolateZoom (van Wijk og Nuij): et langt hopp
   * trekker seg ut først, så man ser hvor det går. Uten animasjon (`instant`, eller
   * prefers-reduced-motion) hopper kartet dit. Gir varigheten tilbake (ms), 0 for et hopp.
   */
  export function flyToBox(box: Box, maxK: number, minK = MIN_ZOOM, instant = false): number {
    if (!svgEl) return 0
    const s = safeArea()
    const sw = Math.max(80, s.r - s.l)
    const sh = Math.max(80, s.b - s.t)
    const fit = Math.min(sw / Math.max(box.w, 1), sh / Math.max(box.h, 1))
    const k = clampK(Math.min(maxK, Math.max(minK, fit)))
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    const scx = (s.l + s.r) / 2
    const scy = (s.t + s.b) / 2
    const target: View = { x: scx - cx * k, y: scy - cy * k, k }
    cancelAnimation()
    if (instant || reducedMotion()) {
      apply(target)
      return 0
    }
    const from = { ...transform }
    const curve = interpolateZoom(
      [(scx - from.x) / from.k, (scy - from.y) / from.k, sw / from.k],
      [cx, cy, sw / k],
    )
    const duration = Math.min(FLIGHT_MAX, Math.max(FLIGHT_MIN, curve.duration * 0.9))
    const { w, h } = viewport()
    goal = { cx: (w / 2 - target.x) / k, cy: (h / 2 - target.y) / k, k, h: null }
    flying = true
    const started = performance.now()
    const advance = (now: number) => {
      const t = Math.min((now - started) / duration, 1)
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      const [ux, uy, width] = curve(e)
      const kk = sw / width
      apply({ x: scx - ux * kk, y: scy - uy * kk, k: kk })
      if (t < 1) {
        frame = requestAnimationFrame(advance)
      } else {
        frame = 0
        goal = null
        flying = false
      }
    }
    frame = requestAnimationFrame(advance)
    return duration
  }

  /** Der markøren står mens den går langs et trinn, eller null når den står ved stasjonen. */
  let markerAnim = $state.raw<Point | null>(null)
  let markerFrame = 0

  function stopMarker(): void {
    if (markerFrame) cancelAnimationFrame(markerFrame)
    markerFrame = 0
    markerAnim = null
  }

  /**
   * La markøren gå langs banen `d` (trinnets egen kant) på `duration` ms, mens kameraet
   * flyr. Punktene regnes fra layouten (pathWalker), ikke fra DOM-en. Uten bane, uten tid
   * eller med prefers-reduced-motion settes den rett ved stasjonen.
   */
  export function moveMarker(d: string, duration: number): void {
    stopMarker()
    if (d === '' || duration <= 0 || reducedMotion()) return
    const walker = pathWalker(d)
    if (walker.length <= 0) return
    const started = performance.now()
    const step = (now: number) => {
      const t = Math.min((now - started) / duration, 1)
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      const p = walker.at(walker.length * e)
      markerAnim = { x: p.x, y: p.y }
      if (t < 1) markerFrame = requestAnimationFrame(step)
      else {
        markerFrame = 0
        markerAnim = null
      }
    }
    const start = walker.at(0)
    markerAnim = { x: start.x, y: start.y }
    markerFrame = requestAnimationFrame(step)
  }

  /**
   * Stedet markøren står for trinnet man er på (eller ved substratet, trinnet før, mens «Spør
   * meg først» venter), eller null uten reise.
   */
  const tripPlace = $derived(
    trip ? (trip.markerAt ?? trip.paths[trip.markerIndex]?.to ?? null) : null,
  )
  const markerPoint = $derived(tripPlace ? (markerAnim ?? tripPlace) : null)

  // «Tilbake til molekylet»: markøren står utenfor den frie delen av flaten (man har
  // panorert eller zoomet bort), og kameraet er ikke på vei dit. Regnes fra målt flate og
  // transformen, uten å lese DOM-en for hvert bilde.
  $effect(() => {
    const p = tripPlace
    if (!p || flying || surface.w === 0) {
      markerAway = false
      return
    }
    const { x, y, k } = transform
    const left = surface.w - insetLeft >= 320 ? insetLeft : 0
    const sx = p.x * k + x
    const sy = p.y * k + y
    const bottom = Math.max(surface.h - insetBottom, 120)
    markerAway = sx < left - 10 || sx > surface.w + 10 || sy < -10 || sy > bottom + 10
  })

  /**
   * Kartflaten ble bredere eller smalere (panelet til reisen ble lukket): flytt kartet så det
   * som sto midt i den frie delen, står der fortsatt. Brukes når reisen forlates.
   */
  export function keepCentre(): void {
    if (!svgEl || surface.w === 0) return
    const rect = svgEl.getBoundingClientRect()
    const dx = (rect.width - surface.w) / 2
    if (Math.abs(dx) < 1) return
    goTo({ x: transform.x + dx, y: transform.y, k: transform.k }, true)
  }

  /** Navnet på nivået, til forelderen (Tilpass under reisen bruker det). */
  export function level(): Lod {
    return lod
  }

  export function zoomBy(factor: number): void {
    const { w, h } = viewport()
    const from = settledView()
    const k = clampK(from.k * factor)
    const cx = (w / 2 - from.x) / from.k
    const cy = (h / 2 - from.y) / from.k
    goTo({ x: w / 2 - cx * k, y: h / 2 - cy * k, k }, true)
  }

  /** Zoom til skala k, mot midten av vinduet. */
  export function zoomTo(k: number): void {
    zoomBy(k / settledView().k)
  }

  /**
   * Stasjonen med strukturformel som står nærmest midten av vinduet akkurat nå, så sant
   * den står i vinduet. Null når ingen tegnet stasjon er i sikte.
   */
  function nearestDrawing(): EntityRef | null {
    const { w, h, left } = viewport()
    const from = settledView()
    const cx = (left + (w - left) / 2 - from.x) / from.k
    const cy = (h / 2 - from.y) / from.k
    let best: { id: string; distance: number } | null = null
    for (const s of stations) {
      if (!s.structure) continue
      const sx = s.node.x * from.k + from.x
      const sy = s.node.y * from.k + from.y
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue
      const distance = Math.hypot(s.node.x - cx, s.node.y - cy)
      if (!best || distance < best.distance) best = { id: s.metabolite.id, distance }
    }
    return best ? { kind: 'metabolite', id: best.id } : null
  }

  /**
   * Zoom helt inn, til strukturformlene. Er en reaksjon eller metabolitt valgt, havner
   * den i vinduet sammen med tegningene sine. Ellers zoomes det til stasjonen nærmest
   * midten av vinduet, slik at man alltid lander på en tegning.
   *
   * Tegnforklaringen slås sammen på innerste nivå (MapView), så her regnes hele bredden.
   *
   * Finnes det ingen tegning å lande på, står kartet stille, og svaret sier hvorfor:
   * `undrawn` når det som er valgt ikke har noen strukturformel ennå, `none-here` når
   * ingen stasjon i vinduet har det. Slik ender man aldri i et tomt utsnitt.
   *
   * `one-end` betyr at kartet zoomet inn, men at trinnet er lengre enn vinduet: bare
   * tegningen i den ene enden er i sikte (PDH-trinnet i et vanlig vindu, og de fleste
   * trinn på en smal skjerm). Forelderen sier da fra om at panelet viser begge.
   */
  export function zoomToStructures(): 'ok' | 'one-end' | 'undrawn' | 'none-here' {
    const selected = app.selected
    const chosen = selected ? placeOf(selected) : null
    const own = selected !== null && chosen !== null && !chosen.area
    if (own && drawingsOf(selected).length === 0) {
      return 'undrawn'
    }
    const ref = own ? selected : nearestDrawing()
    const target = ref ? placeOf(ref) : null
    if (!ref || !target || target.area) return 'none-here'
    const { w, h } = viewport(false)
    /**
     * Største skala på innerste nivå der tegningene (alle, eller bare `only`) får plass
     * med navn, eller null når de ikke får det. Med `labels` skal også trinnets egne
     * tekster (trinnummer, enzymnavn, kofaktorer) få plass. Navnene tar mer plass i verden
     * jo lenger ut man er, så skalaen finnes i noen runder.
     */
    const fitScale = (
      only: readonly string[] | undefined,
      labels: boolean,
      top = toolbar(),
    ): number | null => {
      let k = MAX_ZOOM
      for (let round = 0; round < 4; round++) {
        const all = drawingsBox(ref, k, true, only, labels)
        if (!all) return null
        const fit = Math.min((w - 28) / all.w, (h - top - 14) / all.h)
        if (fit >= k) break
        if (fit < STRUCTURES_MIN_K) return null
        k = fit * 0.995
      }
      return k
    }
    // Får ikke alle tegningene til trinnet plass helt inne (spaltingen har tre), zoomes det
    // så langt at de får det. Går ikke det heller, vises substratet og produktet på
    // hovedlinjen. Er trinnet lengre enn vinduet (transporten over membranene, eller en
    // smal skjerm), vises tegningen i den enden som ligger nærmest trinnummeret, helst
    // sammen med trinnummeret og enzymnavnet, i stedet for at noe kuttes midt i.
    const edge = edgeViewOf(ref)?.edge
    const ends = edge ? endsByBadge(edge) : []
    const options: { only: readonly string[] | undefined; labels: boolean }[] = edge
      ? [
          { only: undefined, labels: true },
          { only: [edge.from, edge.to], labels: false },
          { only: [ends[0]], labels: true },
          { only: [ends[0]], labels: false },
          { only: [ends[1]], labels: false },
        ]
      : [{ only: undefined, labels: true }]
    for (const { only, labels } of options) {
      // Vises bare den ene enden, kommer det en beskjed om det under knapperaden (ikke
      // på smal skjerm). Tegningen legges da under beskjeden, ikke bak den.
      const oneEnd = only?.length === 1
      const top = oneEnd && w >= NOTICE_MIN_WIDTH ? toolbar() + NOTICE : toolbar()
      const k = fitScale(only, labels, top)
      if (k === null) continue
      const view = showDrawings(
        viewCentredOn(target.x, target.y, k, false),
        ref,
        only,
        false,
        labels,
      )
      const box = drawingsBox(ref, k, true, only, labels)
      const hidden = box ? top - (box.y * k + view.y) : 0
      goTo(hidden > 0 ? { ...view, y: view.y + hidden } : view, true)
      return oneEnd ? 'one-end' : 'ok'
    }
    const view = viewCentredOn(target.x, target.y, STRUCTURES_MIN_K, false)
    goTo(showDrawings(view, ref, undefined, false), true)
    return edge ? 'one-end' : 'ok'
  }

  /**
   * Endene av et trinn (nodenøklene til substrat og produkt på hovedlinjen), den som
   * ligger nærmest trinnummeret først. Står trinnummeret midt på, kommer substratet først.
   */
  function endsByBadge(edge: EdgeView['edge']): [string, string] {
    const distance = (key: string) => {
      const node = map.nodes.get(key)
      return node ? Math.hypot(node.x - edge.mid.x, node.y - edge.mid.y) : Infinity
    }
    return distance(edge.to) < distance(edge.from) - 1 ? [edge.to, edge.from] : [edge.from, edge.to]
  }

  export function panBy(dx: number, dy: number): void {
    cancelAnimation()
    behavior.translateBy(select(svgEl), dx / transform.k, dy / transform.k)
  }

  /**
   * Stasjonene i en bygget vei med navnene slik de står i nivået «vei»: boksen rundt dem,
   * og delene (med stubbene fra veien) til sjekken mot knappene.
   */
  function pathwayBoxes(ref: EntityRef): { box: Box; parts: Box[] } | null {
    if (ref.kind !== 'pathway') return null
    const steps = new Set(graph.pathways.get(ref.id)?.steps.map((s) => s.reaction) ?? [])
    const keys = new Set(map.edges.filter((e) => steps.has(e.reaction)).flatMap((e) => e.nodes))
    return keys.size > 0 ? drawnBoxes(keys, steps) : null
  }

  function pathwayBox(ref: EntityRef): Box | null {
    return pathwayBoxes(ref)?.box ?? null
  }

  /** Kanten en reaksjon eller et enzym er tegnet som. */
  function edgeViewOf(ref: EntityRef): EdgeView | undefined {
    if (ref.kind === 'reaction') {
      // Et vedheng til en kofaktorbue (pyrofosfatase) vises med trinnet det henger på.
      return edges.find(
        (e) => e.reaction.id === ref.id || e.pendants.some((p) => p.reaction.id === ref.id),
      )
    }
    if (ref.kind === 'enzyme') {
      // Et enzym med flere tegnede reaksjoner (suksinatdehydrogenase på ringen og som
      // kompleks II): trinnet det ble valgt på, ellers det panelet åpner på.
      const own = edges.filter((e) => e.enzyme?.id === ref.id)
      const reactions = own.map((e) => e.reaction)
      const step = app.route.view === 'map' ? app.route.reaction : null
      return own[enzymeReactionIndex(graph, reactions, step)]
    }
    return undefined
  }

  /**
   * Boksene til strukturformlene som hører til en innføring, slik de står ved skala k:
   * for en reaksjon tegningene av substrat og produkt, for en metabolitt dens egen
   * tegning, hver med stasjonen og navnet over. Tom når skala k ikke er på innerste nivå,
   * og når ingenting der har en tegning. `only` snevrer inn til noen nodenøkler.
   */
  function drawingBoxes(ref: EntityRef, k: number, names = true, only?: readonly string[]): Box[] {
    if (nextLod(lod, k) !== 'atom') return []
    const scale = labelScale(k)
    return drawingsOf(ref)
      .filter((s) => !only || only.includes(s.node.key))
      .map((s) => drawingBox(s, scale, names))
  }

  /**
   * Boksen rundt alle tegningene til en innføring ved skala k, med trinnets egne tekster
   * (trinnummer, enzymnavn og kofaktorer) når `labels` er sann. Uten annen beskjed er de
   * med når hele trinnet er med. Null når det ikke er noen tegninger å vise (se
   * drawingBoxes).
   */
  function drawingsBox(
    ref: EntityRef,
    k: number,
    names = true,
    only?: readonly string[],
    labels = only === undefined,
  ): Box | null {
    const boxes = drawingBoxes(ref, k, names, only)
    if (boxes.length === 0) return null
    const edgeView = labels ? edgeViewOf(ref) : undefined
    const texts = edgeView ? edgeLabelsBox(edgeView, labelScale(k)) : null
    if (texts) boxes.push(texts)
    return unionBox(boxes)
  }

  /**
   * Flytt visningen så tegningene til en innføring synes: helst med navnene, ellers uten,
   * og ikke under knappene nederst til høyre.
   */
  function showDrawings(
    view: View,
    ref: EntityRef,
    only?: readonly string[],
    legend = true,
    labels = only === undefined,
  ): View {
    const shown = nudgeIntoView(
      nudgeIntoView(view, drawingsBox(ref, view.k, false, only, labels), legend),
      drawingsBox(ref, view.k, true, only, labels),
      legend,
    )
    return clearControls(shown, ref, only, legend)
  }

  const GUTTER = 14

  /**
   * Flytt en visning akkurat nok til at boksen ligger i den frie delen av kartflaten.
   * Hver retning for seg: får boksen ikke plass i bredden eller høyden, står visningen
   * som den var i den retningen.
   */
  function nudgeIntoView(view: View, box: Box | null, legend = true): View {
    if (!box) return view
    const { w, h, left } = viewport(legend)
    const x1 = box.x * view.k + view.x
    const x2 = (box.x + box.w) * view.k + view.x
    const y1 = box.y * view.k + view.y
    const y2 = (box.y + box.h) * view.k + view.y
    let { x, y } = view
    if (x2 - x1 <= w - left - 2 * GUTTER) {
      if (x1 < left + GUTTER) x += left + GUTTER - x1
      else if (x2 > w - GUTTER) x += w - GUTTER - x2
    }
    if (y2 - y1 <= h - toolbar() - GUTTER) {
      if (y1 < toolbar()) y += toolbar() - y1
      else if (y2 > h - GUTTER) y += h - GUTTER - y2
    }
    return { x, y, k: view.k }
  }

  /**
   * Knappene nederst til høyre ligger over kartet. Havner en av tegningene til det som er
   * valgt under en av dem, flyttes visningen til siden eller opp, den veien som er kortest,
   * så lenge alle tegningene da fortsatt er innenfor kanten. Ellers står visningen som den var.
   */
  function clearControls(
    view: View,
    ref: EntityRef,
    only: readonly string[] | undefined,
    legend: boolean,
  ): View {
    const rects = obstacles?.() ?? []
    if (rects.length === 0) return view
    const boxes = drawingBoxes(ref, view.k, true, only)
    const all = unionBox(boxes)
    if (!all) return view
    const origin = svgEl.getBoundingClientRect()
    const air = 8
    let dx = 0
    let dy = 0
    for (const box of boxes) {
      const x1 = box.x * view.k + view.x
      const x2 = (box.x + box.w) * view.k + view.x
      const y1 = box.y * view.k + view.y
      const y2 = (box.y + box.h) * view.k + view.y
      for (const rect of rects) {
        const left = rect.left - origin.left - air
        const top = rect.top - origin.top - air
        const right = rect.right - origin.left + air
        const bottom = rect.bottom - origin.top + air
        if (x2 > left && x1 < right && y2 > top && y1 < bottom) {
          dx = Math.max(dx, x2 - left)
          dy = Math.max(dy, y2 - top)
        }
      }
    }
    if (dx === 0 && dy === 0) return view
    const roomLeft = all.x * view.k + view.x - dx >= viewport(legend).left + GUTTER
    const roomUp = all.y * view.k + view.y - dy >= toolbar()
    if (roomLeft && (!roomUp || dx <= dy)) return { ...view, x: view.x - dx }
    if (roomUp) return { ...view, y: view.y - dy }
    return view
  }

  /** Minste skala et trinn eller en stasjon vises i på nivået «reaksjon»: trygt inne i nivået. */
  const STEP_MIN_K = LOD_LIMITS.midNear[1] + 0.02

  /** Stasjonen med navn (og forkortelse, som står der på nivået «reaksjon») ved etikettskala `scale`. */
  function namedStationBoxes(station: StationView, scale: number): Box[] {
    const text = station.abbr ? `${station.name}  ${station.abbr}` : station.name
    return [stationBox(station.node, scale), stationLabelBox(station.node, text, scale)]
  }

  /**
   * Det som hører til et trinn, som bokser ved etikettskala `scale`: `core` er trinnummer,
   * enzymnavn, reguleringsmerker, kofaktorer og tegnet for et kompleks. `near` er stasjonen
   * nærmest trinnummeret, og `ends` alle stasjonene trinnet går mellom.
   */
  function stepBoxes(view: EdgeView, scale: number): { core: Box[]; near: Box[]; ends: Box[] } {
    const core: Box[] = []
    const labels = edgeLabelsBox(view, scale)
    if (labels) core.push(labels)
    if (view.complex) core.push(complexBox(view.edge, view.complex, scale))
    const ends = stations.filter((s) => edgeTouches(view.edge, s))
    const distance = (s: StationView) =>
      Math.hypot(s.node.x - view.edge.mid.x, s.node.y - view.edge.mid.y)
    const nearest = ends.reduce<StationView | null>(
      (best, s) => (!best || distance(s) < distance(best) ? s : best),
      null,
    )
    return {
      core,
      near: nearest ? namedStationBoxes(nearest, scale) : [],
      ends: ends.flatMap((s) => namedStationBoxes(s, scale)),
    }
  }

  /**
   * Visningen der boksene fra `boxesAt` får plass i den frie delen av kartflaten, med
   * skala mellom `minK` og `maxK`, eller null når de ikke får det. Boksene avhenger av
   * etikettskalaen (navn tar mer plass i verden jo lenger ut man er), så skalaen finnes i
   * noen runder.
   */
  function viewShowing(
    boxesAt: (scale: number) => Box[],
    minK: number,
    maxK: number,
    pad = 28,
  ): View | null {
    let k = maxK
    for (let round = 0; round < 5; round++) {
      const parts = boxesAt(labelScale(k))
      const all = unionBox(parts)
      if (!all) return null
      const view = viewFitting(all, k, pad, true, parts)
      if (view.k >= k - 1e-6) return view
      if (view.k < minK) return null
      k = view.k * 0.99
    }
    return null
  }

  /**
   * Visningen et trinn eller en stasjon flys til, med skala høyst `maxK`:
   *
   *   1. hele trinnet på nivået «reaksjon»: stasjonene i begge ender, trinnummer, enzymnavn,
   *      kofaktorer og tegnet for et kompleks
   *   2. er trinnet for langt til det: det som står ved trinnummeret, helst sammen med
   *      nærmeste stasjon
   *   3. er vinduet for smalt også til det: stasjonene i begge ender på nivået «vei»
   *
   * Null når ingenting av dette får plass. Da sentreres det på trinnummeret som før.
   */
  function stepView(ref: EntityRef, maxK: number): View | null {
    const edgeView = edgeViewOf(ref)
    if (!edgeView) {
      const station = stationOf(ref)
      return station
        ? viewShowing((scale) => namedStationBoxes(station, scale), STEP_MIN_K, maxK, 64)
        : null
    }
    const at = (scale: number) => stepBoxes(edgeView, scale)
    return (
      viewShowing((s) => [...at(s).core, ...at(s).ends], STEP_MIN_K, maxK) ??
      viewShowing((s) => [...at(s).core, ...at(s).near], STEP_MIN_K, maxK) ??
      viewShowing((s) => at(s).core, STEP_MIN_K, maxK) ??
      viewShowing((s) => at(s).ends, PATHWAY_MIN_K, STEP_MIN_K)
    )
  }

  /** Stasjonen en valgt metabolitt vises på: den nærmeste når metabolitten har flere. */
  function stationOf(ref: EntityRef): StationView | undefined {
    if (ref.kind !== 'metabolite') return undefined
    const target = placeOf(ref)
    return target
      ? stations.find((s) => !s.ghost && s.node.x === target.x && s.node.y === target.y)
      : undefined
  }

  /** Stasjonen en bygget vei starter i: substratet i første trinn. */
  function firstStation(pathwayId: string): { x: number; y: number } | undefined {
    const firstStep = graph.pathways.get(pathwayId)?.steps[0]?.reaction
    const edge = map.edges.find((e) => e.reaction === firstStep)
    // Punktet sporet starter i: stasjonen, eller veiens egen kopi av den.
    return edge ? { x: edge.start.x, y: edge.start.y } : undefined
  }

  /** Dit kartet flyr for å vise en innføring, og hvordan (se goTo). */
  interface Flight {
    view: View
    followPanel: boolean
    settle: 'inside' | null
  }

  /** Visningen en innføring flys til, eller null når den ikke er tegnet på kartet. */
  function flightTo(ref: EntityRef): Flight | null {
    const target = placeOf(ref)
    if (!target) return null
    if (target.area) {
      const drawn = pathwayBoxes(ref)
      const fitted = viewFitting(drawn?.box ?? target.box, 1.1, 40, true, drawn?.parts)
      // Navnene har full størrelse ned til LABEL_MIN_K. Så langt ut får en hel vei vises.
      if (drawn && fitted.k < LABEL_MIN_K) {
        // Hele veien får ikke plass uten å havne i nivået «celle» (smal skjerm med
        // bunnark). Da vises starten av veien i nivået «vei» i stedet: en høy vei fra
        // toppen, og en bred vei fra stasjonen den starter i.
        const { w, h, left } = viewport()
        const k = PATHWAY_MIN_K
        const centreX = drawn.box.x + drawn.box.w / 2
        // Høy er veien når den fyller det meste av høyden. Da trengs plassen under den til
        // knappene nederst, og veien står fast mot toppen.
        const tall = drawn.box.h * k > (h - toolbar()) * 0.6
        // Bred er veien først når selve linjen er bredere enn vinduet, ikke bare navnene.
        const wide = target.box.w * k > w - left - 24
        const first = wide ? firstStation(ref.id) : undefined
        const edge = Math.min(72, (w - left) / 4)
        const view = {
          x: first
            ? (first.x <= centreX ? left + edge : w - edge) - first.x * k
            : left + (w - left) / 2 - centreX * k,
          y: tall
            ? toolbar() + 12 - drawn.box.y * k
            : toolbar() + (h - toolbar()) / 2 - (drawn.box.y + drawn.box.h / 2) * k,
          k,
        }
        // En høy vei står fast mot toppen. En lav vei følger med når bunnarket åpner seg.
        return { view, followPanel: !tall, settle: null }
      }
      return { view: fitted, followPanel: true, settle: drawn ? 'inside' : null }
    }
    // En reaksjon eller stasjon vises på nivået «reaksjon». Er man allerede der, eller
    // lenger inne ved strukturformlene, beholdes zoomen så sant trinnet får plass.
    const from = settledView().k
    const k = from >= 0.85 && from <= MAX_ZOOM ? from : 1
    // Ved strukturformlene skal også tegningene av substrat og produkt være i vinduet.
    const view = drawingsBox(ref, k)
      ? showDrawings(viewCentredOn(target.x, target.y, k), ref)
      : (stepView(ref, k) ?? viewCentredOn(target.x, target.y, k))
    return { view, followPanel: true, settle: null }
  }

  /** Fly til en innføring. Returnerer false når den ikke er tegnet på kartet. */
  export function focusOn(ref: EntityRef, animate = true): boolean {
    const flight = flightTo(ref)
    if (!flight) return false
    goTo(flight.view, animate, flight.followPanel, flight.settle)
    return true
  }

  /**
   * Det som sist ble valgt ved å klikke på selve kartet. Da vet man hvor det er, og
   * kartet flyttes bare akkurat nok (keepVisible). Alt annet som velges (lenker i
   * detaljpanelet, tastaturet) kan ligge hvor som helst, og da flys det dit ved behov.
   */
  let pickedOnMap = $state.raw<(EntityRef & { node?: string }) | null>(null)

  // Når panelet lukkes, er ingenting lenger valgt på kartet. Ellers ville en lenke til
  // samme stoff senere blitt behandlet som om man nettopp hadde klikket på stasjonen.
  $effect(() => {
    if (!app.selected) pickedOnMap = null
  })

  /**
   * Nodenøkkelen til stasjonen man klikket på, så lenge den fortsatt er det som er valgt.
   * En metabolitt med flere stasjoner (pyruvat i cytosol og i matriks) vises da på den,
   * og ikke på den som tilfeldigvis ligger nærmest midten av vinduet.
   */
  function pickedNodeOf(ref: EntityRef): string | undefined {
    return pickedOnMap?.kind === ref.kind && pickedOnMap.id === ref.id
      ? pickedOnMap.node
      : undefined
  }

  /** Nodenøkkelen til den valgte stasjonen når den er klikket på kartet, ellers null. */
  const pickedNode = $derived(app.selected ? (pickedNodeOf(app.selected) ?? null) : null)

  /** Stedet på kartet for en innføring (targetOf), med stasjonen man klikket på foretrukket. */
  function placeOf(ref: EntityRef) {
    return targetOf(graph, map, ref, centre(), pickedNodeOf(ref))
  }

  /** Stasjonene med strukturformel som hører til en innføring (selectionDrawings). */
  function drawingsOf(ref: EntityRef) {
    return selectionDrawings(stations, edgeViewOf(ref), ref, centre(), pickedNodeOf(ref))
  }

  /**
   * Sørg for at det som er valgt, synes. Er det valgt et annet sted enn på kartet (en
   * lenke i detaljpanelet), flys det dit som for en dyplenke: trinnet legges i den frie
   * delen av kartflaten, på nivået «reaksjon». Er det valgt ved å klikke på kartet,
   * flyttes kartet bare akkurat nok til at det ikke ligger under panelet, utenfor kanten
   * eller under knappene. Er kartet på vei et sted (fly til en reaksjon), regnes det fra
   * der det lander, slik at flyturen ikke avbrytes av at panelet åpner seg.
   */
  export function keepVisible(ref: EntityRef): void {
    const target = placeOf(ref)
    if (!target || target.area) return
    const { w, h, left } = viewport()
    const settled = settledView()
    const picked = pickedOnMap?.kind === ref.kind && pickedOnMap.id === ref.id
    if (!picked) {
      pickedOnMap = null
      const flight = flightTo(ref)
      if (!flight) return
      const { view } = flight
      const same =
        Math.abs(view.x - settled.x) < 1 &&
        Math.abs(view.y - settled.y) < 1 &&
        Math.abs(view.k - settled.k) < 1e-3
      if (!same) goTo(view, true, flight.followPanel, flight.settle)
      return
    }
    // Ved strukturformlene: en valgt reaksjon skal vise tegningene av både substrat og
    // produkt, så sant de får plass i vinduet samtidig.
    const view = showDrawings(settled, ref)
    const sx = target.x * view.k + view.x
    const sy = target.y * view.k + view.y
    // Med tegninger er det de som bestemmer plasseringen. Da holder det at selve punktet
    // er så vidt innenfor, ellers ville margen skjøvet en bred tegning ut av vinduet igjen.
    const drawn = view.k === settled.k && drawingsBox(ref, settled.k) !== null
    // I nivået «celle» står navnet til et landemerke ved siden av prikken og er opptil
    // 150 piksler langt («ATP til cellens arbeid»): margen må romme navnet, ikke bare prikken.
    const margin = Math.min(drawn ? 20 : lod === 'far' ? 170 : 64, (w - left) / 4, h / 4)
    const top = Math.min(margin + 28, h / 2)
    let dx = sx < left + margin ? left + margin - sx : sx > w - margin ? w - margin - sx : 0
    let dy = sy < top ? top - sy : sy > h - margin ? h - margin - sy : 0
    // Det valgte punktet skal heller ikke ligge under knappene nederst til høyre: da
    // flyttes kartet til siden eller opp, den veien som er kortest.
    if (!drawn) {
      const dot = { x1: sx + dx - 16, y1: sy + dy - 16, x2: sx + dx + 16, y2: sy + dy + 16 }
      let aside = 0
      let up = 0
      for (const area of controlAreas()) {
        if (!pxOverlap(dot, area)) continue
        aside = Math.max(aside, dot.x2 - area.x1)
        up = Math.max(up, dot.y2 - area.y1)
      }
      if (aside > 0 && aside <= up) dx -= aside
      else if (up > 0) dy -= up
    }
    if (dx !== 0 || dy !== 0 || view.x !== settled.x || view.y !== settled.y) {
      goTo({ x: view.x + dx, y: view.y + dy, k: view.k }, true)
    }
  }

  let lastFocusSeq = 0

  onMount(() => {
    const selection = select(svgEl)
    selection.call(behavior)
    const measure = () => {
      const rect = svgEl.getBoundingClientRect()
      surface = { w: rect.width, h: rect.height }
    }
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(svgEl)
    const [w, h] = map.size
    const [x0, y0] = map.origin
    behavior.translateExtent([
      [x0 - w * 0.25, y0 - h * 0.25],
      [x0 + w * 1.25, y0 + h * 1.25],
    ])

    // Kartet starter på det som er valgt: en dyplenke (#/r/<id>), eller det som sto
    // valgt da man gikk til banearket. Uten valg vises veiene som er tegnet.
    lastFocusSeq = app.focusRequest?.seq ?? 0
    const initial = app.selected
    const place = () => {
      if (!initial || !focusOn(initial, false)) fitContent(false, true)
      lod = initialLod(transform.k)
      step = initialArrowStep(lod, transform.k)
      ;({ compactPhosphate, showNumbers } = initialStructureLod(transform.k))
    }
    place()
    // Knappene over kartet (obstacles) er først på plass når forelderen er ferdig montert.
    // Da plasseres kartet på nytt, så sant man ikke har rukket å flytte det selv.
    const placed = { ...transform }
    void tick().then(() => {
      const untouched =
        transform.x === placed.x && transform.y === placed.y && transform.k === placed.k
      if (untouched && !goal) place()
    })

    // Lipidene regnes ut i en ledig stund, ikke i bildet der man zoomer helt inn.
    const art = cellArt
    const spec = cellLayout?.membrane
    const warm = () => {
      if (art && spec) warmLipids(art.membranes, spec)
    }
    // Avbestillingen pakkes inn i en funksjon: kalt som idle.cancel(...) ville nettleserens
    // egen funksjon fått feil `this` og kastet («Illegal invocation»), og resten av
    // oppryddingen under ville ikke blitt kjørt.
    const idle =
      typeof requestIdleCallback === 'function'
        ? {
            id: requestIdleCallback(warm, { timeout: 4000 }),
            cancel: (id: number) => cancelIdleCallback(id),
          }
        : { id: window.setTimeout(warm, 1500), cancel: (id: number) => window.clearTimeout(id) }

    return () => {
      idle.cancel(idle.id)
      resized.disconnect()
      cancelAnimation()
      stopMarker()
      selection.on('.zoom', null)
    }
  })

  // Adressen byttet fokus i en åpen fane: kartet tilpasses veiene i fokus, som ved
  // innlasting. Kartet regner ut fokus på nytt først, derfor tick().
  let lastFocusFromAddress = app.focusFromAddress
  $effect(() => {
    const seq = app.focusFromAddress
    if (seq === lastFocusFromAddress || !svgEl) return
    lastFocusFromAddress = seq
    void tick().then(() => fitContent(true))
  })

  // Senere ønsker om å fly til noe (lenker, «Vis på kartet», Tilbake-knappen).
  $effect(() => {
    const request = app.focusRequest
    if (!request || request.seq === lastFocusSeq || !svgEl) return
    lastFocusSeq = request.seq
    // En bestemt stasjon (øvingen): den regnes som valgt der, som etter et klikk på den.
    if (request.node) pickedOnMap = { ...request.ref, node: request.node }
    focusOn(request.ref, true)
  })

  /* ---------- klikk og tastatur ---------- */

  const KINDS: readonly SelectableKind[] = [
    'metabolite',
    'enzyme',
    'reaction',
    'pathway',
    'compartment',
    'histology',
  ]

  /**
   * Sant hvis hendelsen traff noe som kan velges eller avsløres, og det ble gjort.
   * Noe med skjult navn avsløres først (data-reveal). Neste klikk velger det.
   */
  function activate(target: EventTarget | null, keyboard = false): boolean {
    if (!(target instanceof Element)) return false
    // Reisen: startflagget, et etappetall eller et skilt ved et veivalg.
    const journeyEl = target.closest('[data-journey]')
    if (journeyEl) {
      const action = journeyActionOf(journeyEl.getAttribute('data-journey'))
      if (action) onjourney?.(action)
      return true
    }
    // Under en øktmaske som ikke avslører selv: klikket meldes til øvingen (app.maskClick),
    // og ingenting avsløres, velges eller endrer fokus. Detaljpanelet ville røpe svaret.
    if (app.mask && !app.mask.mask.clickReveals) {
      const blankEl = target.closest('[data-reveal]')
      const picked = target.closest('[data-kind]')
      const pickedKind = picked?.getAttribute('data-kind') as SelectableKind | null | undefined
      // Et navn i celletegningen er aldri et svar på en oppgave.
      if (pickedKind === 'histology') return true
      const named = blankEl?.getAttribute('data-reveal-group')
      const id = blankEl?.getAttribute('data-reveal') ?? picked?.getAttribute('data-id')
      if (!id) return target.closest('[data-focus-to]') !== null
      const reaction = target.closest('.mk-edge')?.getAttribute('data-id')
      app.noteMaskClick({
        group: blankEl ? ((named as MaskGroup | null) ?? 'metabolites') : null,
        kind: pickedKind && KINDS.includes(pickedKind) ? pickedKind : null,
        id,
        ...(reaction ? { reaction } : {}),
      })
      return true
    }
    const hidden = target.closest('[data-reveal]')
    const revealId = hidden?.getAttribute('data-reveal')
    if (hidden && revealId) {
      const named = hidden.getAttribute('data-reveal-group')
      const group: HideGroup =
        named === 'enzymes' || named === 'structures' || named === 'routes' ? named : 'metabolites'
      app.reveal(group, revealId)
      // En etappe av hovedlinjen avslører også navnet på veien den står i (RouteLink).
      for (const also of hidden.getAttribute('data-reveal-also')?.split(' ') ?? []) {
        if (also !== '' && also !== revealId) app.reveal(group, also)
      }
      // Den blanke enzymetiketten byttes ut med navnet. Fokus følger med dit, ellers
      // måtte en tastaturbruker begynne fra toppen etter hver avsløring.
      const edge = hidden.closest('.mk-edge')
      if (keyboard && group === 'enzymes' && edge) {
        void tick().then(() => edge.querySelector<SVGElement>('.mk-enzyme')?.focus())
      }
      // Den blanke ruten for en strukturformel forsvinner når den avsløres. Fokus går da
      // til stasjonen tegningen hører til, som bærer navnet og kan velges.
      // En metabolitt kan ha flere stasjoner (pyruvat), så stasjonen finnes på nodenøkkelen.
      if (keyboard && group === 'structures') {
        const node = hidden.closest('.mk-structure')?.getAttribute('data-node')
        const station = node
          ? `.mk-station[data-node="${CSS.escape(node)}"]`
          : `.mk-station.mk-has-structure[data-id="${CSS.escape(revealId)}"]`
        void tick().then(() => svgEl.querySelector<SVGElement>(station)?.focus())
      }
      return true
    }
    // Et merke der en annen vei møter veien i fokus: fokus flyttes til den veien.
    const tag = target.closest('[data-focus-to]')
    const next = tag?.getAttribute('data-focus-to')
    // Under en øktmaske er fokus temaet det øves på: merket flytter det ikke.
    if (tag && app.mask) return true
    if (tag && next) {
      app.setFocus({ pathway: next, area: false })
      // Kartet følger med til veien som nå er i fokus. Med tastaturet går fokus til merket
      // i statuslinjen, siden merket man trykket på, forsvinner.
      void tick().then(() => {
        fitContent(true)
        if (keyboard) document.querySelector<HTMLElement>('[data-chip="focus"]')?.focus()
      })
      return true
    }
    const el = target.closest('[data-kind]')
    const kind = el?.getAttribute('data-kind') as SelectableKind | null | undefined
    const id = el?.getAttribute('data-id')
    if (!el || !kind || !id || !KINDS.includes(kind)) return false
    // Under en reise går et klikk på et trinn på ruten dit i reisen, uten å velge noe.
    if ((kind === 'reaction' || kind === 'enzyme') && onpick?.({ kind, id })) return true
    // Et reguleringsmerke eller et sidestoff ved en kofaktorbue peker på et stoff som
    // står et annet sted på kartet (eller ikke på kartet i det hele tatt). Det regnes
    // derfor ikke som valgt på kartet: kartet flyr til stasjonen når stoffet har en.
    const pointer = el.classList.contains('mk-chip') || el.classList.contains('mk-cofactor-name')
    // Stasjonen (eller strukturformelen) man klikket på, bærer nodenøkkelen sin.
    const node = el.getAttribute('data-node') ?? undefined
    pickedOnMap = pointer ? null : node ? { kind, id, node } : { kind, id }
    // Navnet sto synlig på merket, så panelet skal ikke holde det tilbake som skjult
    // («Skjul navn» gjelder stasjonene; et merke for en skjult stasjon er blankt og
    // avsløres over, med data-reveal).
    if (pointer && kind === 'metabolite') app.reveal('metabolites', id)
    // Et klikk på tegnet for et kompleks (E1, E2, E3) viser delenzymene i panelet.
    if (el.classList.contains('mk-complex')) {
      void tick().then(() => window.dispatchEvent(new CustomEvent(SHOW_SUBUNITS_EVENT)))
    }
    // En tegnet vei i nivået «celle» (linjen eller navnet) tar deg inn i veien, som
    // veikortet gjorde før. En vei som ikke er tegnet, velges bare.
    const farRoute = kind === 'pathway' && el.hasAttribute('data-far-route')
    const drawnRoute = farRoute && el.hasAttribute('data-drawn')
    // Et klikk på navnet til en tegnet vei, på kartet eller i nivået «celle», slår fokus på
    // veien, i tillegg til å velge den. Er fokus utvidet til et område veien står i,
    // forblir det utvidet.
    if (
      kind === 'pathway' &&
      focusEnabled &&
      (el.classList.contains('mk-pathway-name') || drawnRoute) &&
      focusable.has(id)
    ) {
      app.setFocus(pickedFocus(focus, id))
    }
    if (drawnRoute || el.classList.contains('mk-week-pin')) {
      // Punktet for et trinn ukevalget markerer i nivået «celle» tar deg også inn.
      app.flyTo({ kind, id })
    } else if (kind === 'enzyme') {
      // Enzymet velges gjennom trinnet det står på, så lenken i adressefeltet kan deles.
      app.select({ kind, id }, el.closest('.mk-edge')?.getAttribute('data-id') ?? null)
    } else {
      app.select({ kind, id })
    }
    return true
  }

  let suppressClick = false

  function onclick(event: MouseEvent): void {
    if (suppressClick) {
      suppressClick = false
      return
    }
    if (!activate(event.target)) app.select(null)
    // Et museklikk skal ikke etterlate en fokusramme som dukker opp ved neste tastetrykk.
    const focused = document.activeElement
    if (event.detail > 0 && focused instanceof SVGElement && svgEl.contains(focused)) {
      focused.blur()
    }
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (activate(event.target, true)) event.preventDefault()
  }

  /* ---------- layoutmodus: dra stasjoner ---------- */

  let dragging: { key: string; pointer: number } | null = null

  function toWorld(event: PointerEvent): { x: number; y: number } {
    const rect = svgEl.getBoundingClientRect()
    return {
      x: (event.clientX - rect.left - transform.x) / transform.k,
      y: (event.clientY - rect.top - transform.y) / transform.k,
    }
  }

  function onpointerdown(event: PointerEvent): void {
    if (!layoutMode || event.button !== 0) return
    const key = (event.target as Element).closest('.mk-station')?.getAttribute('data-node')
    if (!key) return
    dragging = { key, pointer: event.pointerId }
    svgEl.setPointerCapture(event.pointerId)
  }

  function onpointermove(event: PointerEvent): void {
    if (!dragging || event.pointerId !== dragging.pointer) return
    const p = toWorld(event)
    const snap = (v: number) => Math.round(v / map.grid) * map.grid
    onmove?.(dragging.key, snap(p.x), snap(p.y))
    suppressClick = true
  }

  function onpointerup(event: PointerEvent): void {
    if (!dragging || event.pointerId !== dragging.pointer) return
    svgEl.releasePointerCapture(event.pointerId)
    dragging = null
    // Klikket som følger et drag skal ikke velge stasjonen. Uten drag kommer det ikke noe å undertrykke.
    setTimeout(() => (suppressClick = false), 0)
  }

  const fillOf = (id: string) => `var(--compartment-${id}, var(--compartment-cytosol))`

  /** Avstanden fra pilspissen på en stubb til første prikk (etikettenheter). */
  const PORT_DOT_LEAD = 14.2

  const scales = $derived(STEP_SCALE[step])
  const labelNow = $derived(labelScale(transform.k))

  /**
   * Så langt fra trinnummeret merkene ved enzymet står (etikettenheter), på kofaktorsiden og
   * utenfor kofaktorbuen.
   */
  const PIN_OFFSET = 58
  const placedPins = $derived.by(() => {
    if (pins.length === 0) return []
    return pins.flatMap((pin) => {
      const view = edges.find((edge) => edge.reaction.id === pin.reaction)
      if (!view) return []
      const { mid, normal } = view.edge
      return [
        {
          pin,
          x: mid.x - normal.x * PIN_OFFSET * labelNow,
          y: mid.y - normal.y * PIN_OFFSET * labelNow,
          // Tegnet står på motsatt side av ledestreken når streken går mot høyre.
          left: normal.x > 0.3,
          // Ledestreken til trinnummeret, i merkets egne enheter (fra ringen til nummeret).
          lead: {
            x1: normal.x * 12,
            y1: normal.y * 12,
            x2: normal.x * (PIN_OFFSET - GLYPH.badgeRadius - 2),
            y2: normal.y * (PIN_OFFSET - GLYPH.badgeRadius - 2),
          },
        },
      ]
    })
  })
  /**
   * Zoomen variablene på <svg> regnes fra: i nivået «celle» i trinn på 2,5 % (samme trinn
   * som --nk), ellers den nøyaktige. En endret variabel på <svg> koster en ny stilberegning
   * for hele treet, så i nivået «celle» skal de bare endres når trinnet skifter. Det samme
   * gjelder mens kameraet flyr i en reise (flyToBox): da endres zoomen i hvert bilde i over
   * ett sekund, og trinnene på 2,5 % synes ikke mens kartet er i bevegelse.
   */
  const styleK = $derived(lod === 'far' || flying ? 1 / nameScale : transform.k)

  /* ---------- merkene der andre veier møter veien i fokus ---------- */

  /** Merkene som skal plasseres, med teksten og stasjonen de står ved. */
  const focusTagInputs = $derived.by((): FocusTagInput[] => {
    // Under en reise er «fokus» ruten selv: da står ingen merker for veiene som møter den.
    if (!inFocus || trip) return []
    return focusTags(map, focusMeetings(graph, map, inFocus)).flatMap((tag) => {
      const known = graph.pathways.get(tag.pathway)?.name.nb
      if (!known) return []
      // Under en øktmaske som tegner veien som nøytral strek (trinn 4), står ingen merker:
      // «fra glykogenolysen» ved en stasjon røper hvilken stasjon det er.
      if (app.mask && focusTagMasked(tag)) return []
      // Med veinavnene skjult står «fra skjult vei», som i merket i statuslinjen.
      const name = app.isHidden('routes', tag.pathway) ? FOCUS_UI.hiddenName : known
      const station = stations.find((s) => !s.ghost && s.node.key === tag.node)
      return [
        {
          tag,
          text: focusTagText(tag.dir, name),
          radius: station?.radius ?? GLYPH.stationRadius,
        },
      ]
    })
  })

  /**
   * Etikettskalaen merkene er plassert for, i trinn på 5 %. Merkene plasseres bare på nytt
   * når skalaen krysser et trinn, ikke for hvert bilde mens man zoomer.
   */
  const FOCUS_SCALE_STEP = 0.05
  const focusScaleStep = $derived(Math.round(Math.log(labelNow) / FOCUS_SCALE_STEP))

  /**
   * Det merkene går utenom ved etikettskala `scale` (FocusObstacles): stasjonene, navn,
   * trinnummer og (lenger inne enn nivået «vei») enzymnavn og kofaktorbuer, stubbene med
   * tekst, veinavnene og på innerste nivå strukturformlene. Navn og trinnummer som er tonet
   * ned, kan dekkes når det ikke er plass ellers. Bare det som står nær en stasjon med
   * merke, er med.
   */
  /** Avstanden mellom punktene langs et spor når det gjøres om til bokser (etikettenheter). */
  const TRACK_STEP = 8
  /** Halv bredde på et spor og på et pilhode, og lengden på hodet (etikettenheter). */
  const TRACK_HALF = { line: 3, head: 7, headLength: 18 }

  /**
   * Små bokser langs sporene til et trinn (hovedspor og grener), litt bredere ved endene der
   * pilhodene står. Brukes så merkene ved stasjonene i fokus går klar av dem.
   */
  function trackBoxes(view: EdgeView, scale: number): Box[] {
    const out: Box[] = []
    const step = TRACK_STEP * scale
    for (const shaft of view.shafts) {
      const walk = pathWalker(shaft.d)
      const ends = TRACK_HALF.headLength * scale
      for (let at = 0; at <= walk.length; at += step) {
        const p = walk.at(at)
        const atEnd = at < ends || walk.length - at < ends
        const r = (atEnd ? TRACK_HALF.head : TRACK_HALF.line) * scale
        out.push({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r })
      }
    }
    return out
  }

  function focusObstacles(scale: number, inputs: readonly FocusTagInput[]): FocusObstacles {
    const reach = 360 * scale
    const near = (x: number, y: number) =>
      inputs.some((input) => Math.abs(input.tag.x - x) < reach && Math.abs(input.tag.y - y) < reach)
    const hard: Box[] = []
    const soft: Box[] = []
    for (const s of stations) {
      if (!near(s.node.x, s.node.y)) continue
      // Navnene dekkes heller ikke når stasjonen er tonet ned: et merke over «isositrat» eller
      // «suksinyl-CoA» leses som at navnet mangler.
      const [ring, label] = namedStationBoxes(s, scale)
      hard.push(ring, label)
      if (lod === 'atom' && s.structure) hard.push(s.structure.placement.box)
    }
    for (const view of edges) {
      if (!near(view.edge.mid.x, view.edge.mid.y)) continue
      // I nivået «vei» står bare trinnummeret og tegnet i membranen. Enzymnavnet og buen
      // kommer lenger inne.
      const r = (view.rateLimiting ? GLYPH.rateRadius : GLYPH.badgeRadius) * scale
      const badge = { x: view.edge.mid.x - r, y: view.edge.mid.y - r, w: 2 * r, h: 2 * r }
      const boxes =
        lod === 'mid'
          ? [badge, ...(view.protein ? proteinBoxes(view.protein, scale, false) : [])]
          : edgeLabelBoxes(view, scale)
      // Trinnumrene dekkes heller ikke når trinnet er tonet ned.
      hard.push(...boxes)
      // Sporene og pilhodene: et merke skal ikke ligge over et spor eller et hode i fokus
      // (merket ved α-ketoglutarat la seg over hodet til glutamatdehydrogenase). Spor som er
      // tonet ned, kan dekkes, men det koster.
      ;(view.dimmed ? soft : hard).push(...trackBoxes(view, scale))
    }
    for (const p of ports) {
      if (!near(p.port.x2, p.port.y2)) continue
      // Heller ikke rammene til stubbene som er tonet ned («til hemsyntese» ved siden av
      // merket ved NH₄⁺).
      hard.push(portLabelBox(p.port, scale))
      // Og selve streken (prikket), som et spor.
      const walk = pathWalker(`M ${p.port.x1} ${p.port.y1} L ${p.port.x2} ${p.port.y2}`)
      const r = TRACK_HALF.line * scale
      for (let at = 0; at <= walk.length; at += TRACK_STEP * scale) {
        const q = walk.at(at)
        hard.push({ x: q.x - r, y: q.y - r, w: 2 * r, h: 2 * r })
      }
    }
    for (const name of pathwayNames) {
      if (near(name.x, name.y)) hard.push(pathwayNameBox(name, scale, lod === 'mid'))
    }
    // Plasmamembranen, som et spor: et merke ved en stasjon i cellen står ikke over
    // cellekanten (merket ved fosfatidat i glyserofosfolipidene stakk ut av cellen på
    // telefonen).
    if (cellArt) {
      const r = Math.max(TRACK_HALF.line * scale, cellArt.thickness / 2)
      for (const [x, y] of cellArt.cellPlain) {
        if (near(x, y)) hard.push({ x: x - r, y: y - r, w: 2 * r, h: 2 * r })
      }
    }
    return { hard, soft }
  }

  /**
   * Merkene slik de står nå. Ingen i nivået «celle», der de ikke kan leses, og ingen i
   * layoutmodus.
   */
  /* ---------- reisen på kartet ---------- */

  /** Verdensenheter per skjermpiksel for reisens lag (--jk), i samme trinn som stilen ellers. */
  const journeyScale = $derived(1 / styleK)
  /** Kanten for trinnet man står på, når det er en tegnet reaksjon. */
  const tripEdge = $derived(
    trip?.reaction ? edges.find((view) => view.reaction.id === trip?.reaction) : undefined,
  )
  /** Kanten for trinnet markøren står ved (trinnet før mens spørsmålet venter). */
  const markerEdge = $derived.by(() => {
    const reaction = trip ? trip.paths[trip.markerIndex]?.reaction : null
    return reaction ? edges.find((view) => view.reaction.id === reaction) : undefined
  })
  /** Retningen markøren står fra stasjonen: bort fra navnet, kanten og enzymnavnet. */
  const markerDirection = $derived.by(() => {
    if (!trip || !tripPlace) return null
    // Venter markøren ved starten av trinnet (waitingPlace), kom den ikke langs noen kant.
    const path = trip.markerAt ? undefined : trip.paths[trip.markerIndex]
    const name =
      !trip.markerAt && markerEdge?.enzyme && markerEdge.block ? markerEdge.blockAt : undefined
    return markerSide(tripPlace.label, path?.from, tripPlace, name)
  })
  /* ---------- øktmasken (src/quiz/mask.ts) ---------- */

  /**
   * Merkene der andre veier møter temaet, står ikke når masken tegner en av temaets veier som
   * nøytral strek (trinn 4 og eksamenssett), heller ikke ved en stasjon en nabovei eier.
   */
  function focusTagMasked(tag: { node: string }): boolean {
    const owner = stations.find((s) => s.node.key === tag.node)?.node.owner
    if (owner !== undefined && app.isHidden('neutral', owner)) return true
    return app.mask?.mask.theme.some((id) => app.isHidden('neutral', id)) ?? false
  }

  /**
   * En stubb står blank under masken når teksten nevner et skjult navn («fra fruktose»), eller
   * veien den står i, tegnes som nøytral strek. Veinavnet den fører til, sjekkes for seg.
   */
  function portMasked(p: (typeof ports)[number]): boolean {
    return app.isHidden('neutral', p.port.owner) || app.mentionsHidden(p.port.label)
  }

  /**
   * Skjermleseretiketten til et delt trinn under masken, eller null uten maske. Den nevner
   * ikke reaksjonen når den nevner et skjult navn, og ikke trinnummeret når det er skjult.
   */
  function maskLinkLabel(link: (typeof links)[number]): string | null {
    if (!app.mask) return null
    if (app.isHidden('step-numbers', link.reaction)) return UI.maskedStep
    if (app.mentionsHidden(link.plainLabel)) return link.stepLabel
    return app.mentionsHidden(link.label) ? link.plainLabel : link.label
  }

  /** «Spør meg først» venter: kanten og stasjonene der navnene står blanke. */
  const maskedReaction = $derived(trip?.mask?.reaction ?? null)
  const maskedNodes = $derived(new Set(trip?.mask?.nodes ?? []))
  const maskedGhosts = $derived(new Set(trip?.mask?.ghosts ?? []))
  const maskedPathways = $derived(new Set(trip?.mask?.pathways ?? []))
  /** Navnet ved trinnet man står på i nivået «celle», der pilene ikke er tegnet. */
  const tripName = $derived.by(() => {
    const view = tripEdge
    if (!view || !view.enzyme) return null
    const hidden = app.isHidden('enzymes', view.enzyme.id) || maskedReaction === view.reaction.id
    const text = view.enzyme.name.abbr ?? view.lines[0] ?? view.enzyme.name.nb
    const { mid, normal } = view.edge
    return { x: mid.x, y: mid.y, normal, text, hidden }
  })

  const placedFocusTags = $derived.by(() => {
    if (focusTagInputs.length === 0 || lod === 'far' || layoutMode) return []
    const scale = Math.exp(focusScaleStep * FOCUS_SCALE_STEP)
    return placeFocusTags(focusTagInputs, focusObstacles(scale, focusTagInputs), scale)
  })
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<svg
  bind:this={svgEl}
  class="mk-svg"
  class:mk-grabbing={grabbing}
  class:mk-layout-mode={layoutMode}
  class:mk-structures-leaving={structuresLeaving}
  class:mk-tiny={transform.k < TINY_K}
  class:mk-lipids-on={lipidView !== null}
  class:mk-focus-on={inFocus !== null && !trip}
  class:mk-trip={trip !== null}
  class:mk-mask-on={app.mask !== null}
  class:mk-mastery-on={mastery !== null}
  data-lod={lod}
  data-step={step}
  data-tier={tier}
  data-emph={trip || app.mask
    ? undefined
    : app.family || tissueRoutes
      ? 'family'
      : app.week
        ? 'week'
        : undefined}
  class:mk-no-planned={!app.layerOn('planned')}
  class:mk-no-cellnames={!app.layerOn('cellnames')}
  width="100%"
  height="100%"
  role="group"
  aria-label={UI.map}
  style:--ls={lod === 'far' ? labelScale(styleK) : labelNow}
  style:--hs={scales.hs}
  style:--ws={scales.ws}
  style:--bs={scales.bs}
  style:--nk={nameScale}
  style:--band={trip || app.mask
    ? null
    : app.family
      ? `var(--fam-${app.family})`
      : tissueRoutes
        ? 'var(--c-action)'
        : null}
  style:--cs={compartmentScale(styleK)}
  style:--mw="{membraneWidth(styleK, cellLayout?.membrane).toFixed(2)}px"
  style:--mc="{membraneCore(styleK, cellLayout?.membrane).toFixed(2)}px"
  style:--mt={cellLayout ? `${cellLayout.membrane.thickness}px` : null}
  style:--lh={cellLayout ? `${2 * cellLayout.membrane.head}px` : null}
  style:--rr={cellLayout?.ribosomes ? `${2 * cellLayout.ribosomes.r}px` : null}
  {onclick}
  {onkeydown}
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
>
  <g transform="translate({transform.x} {transform.y}) scale({transform.k})">
    <!--
      Bakgrunnen. Med layout/cell.yaml tegnes cellen og organellene (CellScenery). Uten
      den: rom fylles og membraner tegnes som bånd langs kanten av rektanglene.
    -->
    {#if cellArt && cellLayout}
      <CellScenery
        art={cellArt}
        spec={cellLayout.membrane}
        size={map.size}
        origin={map.origin}
        view={lipidView}
        marked={markedMembranes}
        vessel={graph.layout.world?.blood?.vessel ?? null}
      />
    {:else}
      <g class="mk-compartments">
        {#each compartments as c (c.id)}
          {#if c.membrane}
            {#if c.rect}
              {#each ['mk-membrane-outer', 'mk-membrane-inner'] as cls (cls)}
                <rect
                  class={cls}
                  x={c.rect[0]}
                  y={c.rect[1]}
                  width={c.rect[2]}
                  height={c.rect[3]}
                  rx={c.radius}
                />
              {/each}
            {:else if c.path}
              <path class="mk-membrane-outer" d={c.path} />
              <path class="mk-membrane-inner" d={c.path} />
            {/if}
          {:else if c.rect}
            <rect
              class="mk-space"
              x={c.rect[0]}
              y={c.rect[1]}
              width={c.rect[2]}
              height={c.rect[3]}
              rx={c.radius}
              style:fill={fillOf(c.id)}
            />
          {:else if c.path}
            <path class="mk-space" d={c.path} style:fill={fillOf(c.id)} />
          {/if}
        {/each}
      </g>
    {/if}

    <!-- kompartmentnavn -->
    <g>
      {#each compartments as c (c.id)}
        {@const along = membranePlaces[c.id]}
        <g
          class="mk-compartment-label mk-from-{nameFromOf.get(c.id) ?? 0}"
          class:mk-membrane-label={c.membrane}
          class:mk-along={along !== undefined}
          class:mk-week-lit={marks?.compartments.has(c.id) ?? false}
          class:lod-mid={c.membrane}
          style:--mk-halo={along && c.labelRoom ? `var(--compartment-${c.labelRoom})` : null}
          style:transform={along
            ? `translate(${along.x.toFixed(1)}px, ${along.y.toFixed(1)}px) rotate(${along.rotate.toFixed(1)}deg) scale(var(--cs))`
            : `translate(${c.labelAt[0]}px, ${c.labelAt[1]}px) scale(var(--cs))`}
          data-kind="compartment"
          data-id={c.id}
          role="button"
          tabindex="0"
          aria-label={hideRegionNames
            ? c.membrane
              ? 'Membran'
              : 'Kompartment'
            : `${c.membrane ? 'Membran' : 'Kompartment'}: ${c.name}`}
          aria-pressed={app.isSelected('compartment', c.id)}
        >
          {#if hideRegionNames}
            <!-- Øving: navnet er svaret på kortet, og står blankt til «Vis svar». -->
          {:else if along}
            <!-- Navnet følger membranen og står like utenfor eller innenfor den. -->
            <text text-anchor="middle" y={along.baseline}>{c.name}</text>
          {:else}
            <text text-anchor={c.membrane ? 'middle' : 'start'} dominant-baseline="central">
              {c.name}
            </text>
          {/if}
        </g>
      {/each}
    </g>

    <!-- navnet på blodbåndet (layout/world.yaml): som et kompartmentnavn, kan ikke velges -->
    {#if graph.layout.world?.blood?.name && graph.layout.world.blood.labelAt && !hideRegionNames}
      {@const blood = graph.layout.world.blood}
      <g
        class="mk-blood-label"
        style:transform="translate({blood.labelAt?.[0]}px, {blood.labelAt?.[1]}px) scale(var(--cs))"
        aria-hidden="true"
      >
        <text dominant-baseline="central">{blood.name}</text>
      </g>
    {/if}

    <!-- navn på organeller og deler av dem: pynt, kan ikke velges -->
    {#if cellArt && !hideRegionNames}
      <CellLabels labels={cellArt.labels} enzymesHidden={app.blanking('enzymes')} lit={focusArea} />
    {/if}

    <!-- Reisen: sporet under linjene (tilbakelagt, gjeldende steg, resten, veivalgene). -->
    {#if trip}
      <g style:--jk={journeyScale}>
        <JourneyTrail trail={trip.trail} signs={trip.signs} />
      </g>
    {/if}

    <!--
      Nivået «celle»: veiene som linjer og antydninger, etappene av hovedlinjen som ikke er
      reaksjoner, membranproteinene som blokker i membranen, landemerkene og navnene. Hele
      laget er borte fra nivået «vei».
    -->
    <g class="mk-far lod-far">
      {#each far.routes as route (route.pathway)}
        {#if route.status === 'planned'}
          <RouteHint
            {route}
            state={farStates.get(route.pathway) ?? PLAIN_STATE}
            selected={app.isSelected('pathway', route.pathway)}
            blank={app.isHidden('routes', route.pathway)}
          />
        {/if}
      {/each}
      {#each far.routes as route (route.pathway)}
        {#if route.status === 'drawn' && route.d !== ''}
          <RouteTrunk
            {route}
            state={farStates.get(route.pathway) ?? PLAIN_STATE}
            selected={app.isSelected('pathway', route.pathway)}
            blank={app.isHidden('routes', route.pathway)}
            mastery={routeMastery ? (routeMastery.get(route.pathway)?.cls ?? null) : undefined}
            masteryDone={routeMastery?.get(route.pathway)?.done ?? false}
          />
        {/if}
      {/each}
      {#each far.links as link (link.id)}
        <!--
          Et klikk velger veien etappen hører til (link.route). Er navnet på den eller på
          eieren skjult, avslører første klikk begge (linkReveal), så neste klikk velger veien
          uten at panelet holder navnet tilbake: to klikk for hver etappe.
        -->
        <RouteLink
          {link}
          state={linkStates.get(link.id) ?? PLAIN_STATE}
          label={FAR_UI.linkLabel(link.text)}
          blank={linkReveal(link, far.routes, (id) => app.isHidden('routes', id))}
        />
      {/each}
      <!-- Membranproteinene (kompleks I–IV, ATP-syntase, bærerne) har verdensstørrelse. -->
      <g class="mk-far-protein" aria-hidden="true">
        {#each edges as view (view.reaction.id)}
          {#if view.protein}
            {@const placed = view.protein.placed}
            <g class="mk-mprotein" class:mk-far-dim={view.dimmed}>
              <g transform={placed.transform}>
                {#each view.protein.shapes as shape, i (i)}
                  <path class:mk-arm={shape.cls === 'arm'} d={shape.d} />
                {/each}
              </g>
            </g>
          {/if}
        {/each}
      </g>
      {#each far.landmarks as landmark (landmark.key)}
        {@const blank = app.isHidden('metabolites', landmark.metabolite)}
        <MapLandmark
          {landmark}
          places={farViews.landmarks.get(landmark.key) ?? []}
          label={blank
            ? blankAria(UI.hiddenMetabolite, app.clickReveals)
            : FAR_UI.landmarkLabel(landmark.name.text)}
          node={map.nodes.has(landmark.key) ? landmark.key : undefined}
          selected={app.isSelected('metabolite', landmark.metabolite)}
          dimmed={landmarkDimmed(landmark.key)}
          {blank}
        />
      {/each}
      {#each far.routes as route (route.pathway)}
        {#if route.name}
          <RouteName
            {route}
            places={farViews.routes.get(route.pathway) ?? []}
            state={farStates.get(route.pathway) ?? PLAIN_STATE}
            label={routeLabel(route)}
            selected={app.isSelected('pathway', route.pathway)}
            focused={inFocus !== null && route.members.some((id) => inFocus?.pathways.has(id))}
            blank={app.isHidden('routes', route.pathway)}
            noSub={app.blanking('metabolites')}
            family={graph.layout.world?.families?.[route.family] ?? null}
            badge={routeMastery?.get(route.pathway)?.badge ?? null}
          />
        {/if}
      {/each}
    </g>

    <!--
      Stubber til andre veier: prikker og en åpen pilspiss, aldri fylt. Spissen peker i
      stubbens retning. Fører stubben inn til stasjonen, står spissen ved stasjonen.
    -->
    <g class="lod-mid">
      {#each ports as p, i (i)}
        {@const inward = p.port.dir === 'in'}
        <!-- Stubbens tekst nevner veien den fører til: skjult med «Skjul navn» → Veinavn. -->
        {@const blank =
          app.isHidden('routes', p.port.toPathway) || (app.mask !== null && portMasked(p))}
        <!-- Med fast lengde (øktmasken) har ruten samme bredde for alle stubber. -->
        {@const pill =
          blank && app.fixedBlanks
            ? { x: fixedPillX(p.pill, FIXED_BLANK.port), w: FIXED_BLANK.port }
            : { x: p.pill.x, w: p.pill.w }}
        <g
          class="mk-port"
          class:mk-blank={blank}
          class:mk-selected={app.isSelected('pathway', p.port.toPathway)}
          class:mk-week-dim={(marks !== null && !marks.pathways.has(p.port.toPathway)) ||
            !ownedInFocus(inFocus, map, p.port.owner, p.port.from)}
          style:--mk-halo={p.halo}
          data-kind="pathway"
          data-id={p.port.toPathway}
          data-reveal={blank ? p.port.toPathway : undefined}
          data-reveal-group={blank ? 'routes' : undefined}
          role="button"
          tabindex="0"
          aria-label={blank
            ? blankAria(UI.hiddenRoute, app.clickReveals)
            : `${p.port.label}: ${p.pathway?.name.nb ?? p.port.toPathway}`}
        >
          <!--
            Prikkene telles fra pilspissen (--skip etikettenheter fra starten av streken),
            så de står i takt med den i alle zoomnivåer.
          -->
          <line
            class="mk-port-dots"
            x1={inward ? p.port.x1 : p.port.x2}
            y1={inward ? p.port.y1 : p.port.y2}
            x2={inward ? p.port.x2 : p.port.x1}
            y2={inward ? p.port.y2 : p.port.y1}
            style:--skip={PORT_DOT_LEAD + (inward ? p.radius + GLYPH.portHeadGap : 0)}
          />
          <line class="mk-port-hit" x1={p.port.x1} y1={p.port.y1} x2={p.port.x2} y2={p.port.y2} />
          <g
            style:transform={inward
              ? `translate(${p.port.x1}px, ${p.port.y1}px) rotate(${p.angle + 180}deg) scale(var(--ls)) translate(${-(p.radius + GLYPH.portHeadGap)}px, 0)`
              : `translate(${p.port.x2}px, ${p.port.y2}px) rotate(${p.angle}deg) scale(var(--ls))`}
          >
            <!-- Rydder plass bak spissen, så prikkene stopper et stykke før den. -->
            <path class="mk-port-clear" d="M -10 0 H 1" />
            <path class="mk-port-chevron" d={PORT_CHEVRON} />
          </g>
          <g style:transform="translate({p.port.x2}px, {p.port.y2}px) scale(var(--ls))">
            <rect
              class="mk-port-pill"
              x={pill.x}
              y={p.pill.y}
              width={pill.w}
              height={GLYPH.portPillHeight}
              rx={GLYPH.portPillHeight / 2}
            />
            {#if blank}
              <!-- Skjult: en strek midt i ruten, i tekstens bredde. -->
              <line
                class="mk-port-blank"
                x1={pill.x + GLYPH.portPillPad}
                y1={p.placement.dy}
                x2={pill.x + pill.w - GLYPH.portPillPad}
                y2={p.placement.dy}
              />
            {:else}
              <text
                x={p.pill.x + p.pill.w / 2}
                y={p.placement.dy + 0.5}
                text-anchor="middle"
                dominant-baseline="central"
              >
                {p.port.label}
              </text>
            {/if}
          </g>
        </g>
      {/each}
    </g>

    <!--
      Trinn veien deler med en annen vei, mellom veiens egne stiplede kopier av stasjonene:
      prikker og en åpen pilspiss, som stubbene. Selve trinnet er tegnet i den andre veien
      (malat → oksaloacetat i malat-aspartat-skyttelen er trinn 8 i sitronsyresyklusen).
    -->
    <g class="lod-mid">
      {#each links as link (`${link.owner} ${link.reaction}`)}
        <g
          class="mk-link"
          class:mk-selected={app.isSelected('reaction', link.reaction)}
          class:mk-week-dim={(marks !== null && !marks.pathways.has(link.owner)) ||
            !linkInFocus(inFocus, map, link)}
          style:--mk-halo={spaceColour(graph, map, link.x2, link.y2)}
          data-kind="reaction"
          data-id={link.reaction}
          role="button"
          tabindex="0"
          aria-label={maskLinkLabel(link) ??
            (maskedReaction === link.reaction || app.hidden.enzymes || app.hidden.metabolites
              ? link.stepLabel
              : app.hidden.routes
                ? link.plainLabel
                : link.label)}
        >
          <line
            class="mk-port-dots"
            x1={link.x2}
            y1={link.y2}
            x2={link.x1}
            y2={link.y1}
            style:--skip={PORT_DOT_LEAD + GLYPH.hubRadius + GLYPH.portHeadGap}
          />
          <line class="mk-port-hit" x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} />
          <g
            style:transform="translate({link.x2}px, {link.y2}px) rotate({link.angle}deg)
            scale(var(--ls)) translate({-(GLYPH.hubRadius + GLYPH.portHeadGap)}px, 0)"
          >
            <path class="mk-port-clear" d="M -10 0 H 1" />
            <path class="mk-port-chevron" d={PORT_CHEVRON} />
          </g>
          <!-- Trinnummeret i veien som har kopiene, midt på streken. Ikke i nøytral strek. -->
          {#if !(app.isHidden('neutral', link.reaction) || app.isHidden('neutral', link.owner))}
            <g
              class="mk-link-badge"
              style:transform="translate({link.mid.x}px, {link.mid.y}px) scale(calc(var(--ls) *
              var(--bs)))"
            >
              <circle r={BADGE.radius} />
              <text y="0.5" text-anchor="middle" dominant-baseline="central">
                {app.isHidden('step-numbers', link.reaction) ? '' : link.number}
              </text>
            </g>
          {/if}
        </g>
      {/each}
    </g>

    <!--
      Ledestreker: prikker fra et sted i en vei til stasjonen der produktet går videre
      (QH₂ fra glyserol-3-fosfat-skyttelen til koenzym Q, NADH fra malat-aspartat-skyttelen
      til NADH ved kompleks I). Ikke et trinn, og kan ikke velges.
    -->
    <g class="lod-mid" aria-hidden="true">
      {#each leads as view, i (i)}
        {@const lead = view.lead}
        <g
          class="mk-lead"
          class:mk-week-dim={(marks !== null && !marks.pathways.has(lead.owner)) ||
            !ownedInFocus(inFocus, map, lead.owner, lead.to)}
          style:--mk-halo={spaceColour(
            graph,
            map,
            lead.labelAt?.x ?? lead.end.x,
            lead.labelAt?.y ?? lead.end.y,
          )}
        >
          <path
            class="mk-port-dots"
            d={lead.d}
            style:--skip={PORT_DOT_LEAD + GLYPH.stationRadius + GLYPH.portHeadGap}
          />
          <g
            style:transform="translate({lead.end.x}px, {lead.end.y}px) rotate({lead.end.angle}deg)
            scale(var(--ls)) translate({-(GLYPH.stationRadius + GLYPH.portHeadGap)}px, 0)"
          >
            <path class="mk-port-chevron" d={PORT_CHEVRON} />
          </g>
          {#if view.text && lead.labelAt}
            <text
              class="mk-lead-label lod-near"
              style:transform="translate({lead.labelAt.x}px, {lead.labelAt.y}px) scale(var(--ls))"
              y="-9"
              text-anchor="middle"
              dominant-baseline="central"
            >
              {(view.station && app.isHidden('metabolites', lead.metabolite)) ||
              (app.mask !== null &&
                (app.mentionsHidden(view.text) || app.isHidden('neutral', lead.owner)))
                ? '?'
                : view.text}
            </text>
          {/if}
        </g>
      {/each}
    </g>

    <!-- veinavn i nivået «vei», og rundpilen i en syklus -->
    <g class="lod-mid">
      {#each pathwayNames as name (name.pathway)}
        <MapPathwayName
          {name}
          selected={app.isSelected('pathway', name.pathway)}
          dimmed={(marks !== null && !marks.pathways.has(name.pathway)) || outOfFocus(name.pathway)}
          focused={inFocus !== null && inFocus.pathways.has(name.pathway)}
          halo={spaceColour(graph, map, name.x, name.y)}
          blank={app.isHidden('routes', name.pathway)}
          held={maskedPathways.has(name.pathway)}
          focusable={focusEnabled}
        />
      {/each}
    </g>

    <!-- reaksjoner: fra nivået «vei». I nivået «celle» er veiene linjer (RouteTrunk). -->
    <g class="lod-mid">
      {#each edges as view (view.reaction.id)}
        {@const selected = app.isSelected('reaction', view.reaction.id)}
        {@const enzymeSelected = selectedEnzymeReactions?.has(view.reaction.id) ?? false}
        {@const picked = selected || enzymeSelected}
        <MapEdge
          {view}
          {selected}
          {enzymeSelected}
          nameHidden={view.enzyme ? app.isHidden('enzymes', view.enzyme.id) : false}
          {step}
          beadScale={picked ? labelNow : 0}
          now={trip !== null && trip.reaction === view.reaction.id}
          hideTimes={trip?.timesHidden.has(view.reaction.id) ?? false}
          blank={maskedReaction === view.reaction.id}
          weak={mastery?.weak.has(view.reaction.id) ?? false}
        />
      {/each}
    </g>

    <!--
      Mestringsfargen fra nivået «vei» og innover (SPEC.md §5.7): ingen omfarging, bare en åpen
      ring rundt trinnummeret der oppgavene om trinnet er svake. Eget lag, uten treff.
    -->
    {#if mastery && mastery.weak.size > 0}
      <g class="lod-mid mk-weak-layer" aria-hidden="true">
        {#each edges as view (view.reaction.id)}
          {#if view.showBadge && mastery.weak.has(view.reaction.id)}
            <g
              class="mk-weak-at"
              class:mk-irreversible={view.irreversible}
              class:mk-double={view.multiple}
            >
              <g
                class="mk-badge mk-weak"
                class:mk-badge-aside={view.badgeAside}
                class:mk-badge-centre={view.centreBadge}
                style={badgeStyleOf(view, step)}
              >
                <circle
                  class="mk-weak-ring"
                  r={view.rateLimiting ? BADGE.rateRing + 4 : BADGE.radius + 4.5}
                />
              </g>
            </g>
          {/if}
        {/each}
      </g>
    {/if}

    <!-- signalkaskader: leddene og pilene inn til enzymene, fra nivået «reaksjon» -->
    {#if cascadeOn}
      <g transition:fade={{ duration: reducedMotion() ? 0 : 180 }}>
        {#each cascades as view (view.owner)}
          <!-- Kaskaden inn til et enzym er regulering: borte når masken skjuler den. -->
          {#if !view.steps.some((id) => app.isHidden('regulation', id))}
            <MapCascade {view} dimmed={cascadeDimmed(view.steps)} />
          {/if}
        {/each}
      </g>
    {/if}

    <!-- trinn en støtteuke markerer, som punkter i nivået «celle» -->
    <g class="lod-far">
      {#each weekPins as view (view.reaction.id)}
        <g
          class="mk-week-pin"
          style:transform="translate({view.edge.mid.x}px, {view.edge.mid.y}px) scale(var(--nk))"
          data-kind="reaction"
          data-id={view.reaction.id}
          role="button"
          tabindex="0"
          aria-label={app.blanking('enzymes') || app.blanking('metabolites')
            ? view.stepLabel
            : view.ariaLabel}
        >
          <circle class="mk-week-pin-halo" r="10" />
          <circle class="mk-week-pin-dot" r="5" />
        </g>
      {/each}
    </g>

    <!-- multienzymkomplekser: delenzymene tegnet på sporet -->
    <g class="lod-mid">
      {#each edges as view (view.reaction.id)}
        {#if view.complex && view.enzyme}
          <MapComplex
            {view}
            glyph={view.complex}
            selected={app.isSelected('reaction', view.reaction.id) ||
              (selectedEnzymeReactions?.has(view.reaction.id) ?? false)}
            nameHidden={app.isHidden('enzymes', view.enzyme.id) ||
              maskedReaction === view.reaction.id}
            cofactorsHidden={app.isHidden('cofactors', view.reaction.id)}
          />
        {/if}
      {/each}
    </g>

    <!-- stasjoner: fra nivået «vei». I nivået «celle» står bare landemerkene. -->
    <g class="lod-mid">
      {#each stations as view (view.key)}
        <!-- Klikket man på én av flere stasjoner for samme stoff, er bare den markert. -->
        <MapStation
          {view}
          selected={app.isSelected('metabolite', view.metabolite.id) &&
            (pickedNode === null || view.ghost || pickedNode === view.node.key)}
          nameHidden={app.isHidden('metabolites', view.metabolite.id)}
          blank={maskedNodes.has(view.node.key) || (view.ghost && maskedGhosts.has(view.key))}
          dimmed={stationDimmed(view)}
        />
      {/each}
    </g>

    <!-- strukturformler: bare på innerste nivå, og de tones inn og ut -->
    {#if lod === 'atom'}
      <g
        class="mk-structures"
        transition:fade={{ duration: reducedMotion() ? 0 : 240 }}
        onintrostart={() => (structuresLeaving = false)}
        onoutrostart={() => (structuresLeaving = true)}
        onoutroend={() => (structuresLeaving = false)}
      >
        {#each stations as view (view.key)}
          {#if view.structure}
            <!-- Heksosens numre er poenget med trinnet som viser dem, så de står alltid. -->
            <!-- Uthevingen gjelder bare stasjonene det valgte trinnet går mellom. -->
            {@const lit = emphasis !== null && litNodes.has(view.ghost ? view.key : view.node.key)}
            {@const originNumbered = lit && emphasis.originNumbering.has(view.metabolite.id)}
            <MapStructure
              {view}
              structure={view.structure}
              selected={app.isSelected('metabolite', view.metabolite.id) &&
                (pickedNode === null || (!view.ghost && pickedNode === view.node.key))}
              nameHidden={app.isHidden('metabolites', view.metabolite.id)}
              structureHidden={app.isHidden('structures', view.metabolite.id)}
              dimmed={stationDimmed(view)}
              {compactPhosphate}
              showNumbers={showNumbers || originNumbered}
              numbering={originNumbered ? 'origin' : 'own'}
              highlightTags={lit ? (emphasis.tags.get(view.metabolite.id) ?? NO_TAGS) : NO_TAGS}
              blank={maskedNodes.has(view.node.key) || (view.ghost && maskedGhosts.has(view.key))}
            />
          {/if}
        {/each}
      </g>
    {/if}

    <!--
      Merkene der en pil fra en annen vei møter en stasjon i fokus («fra β-oksidasjon»).
      Et klikk flytter fokus til den veien. Bare utenfor nivået «celle».
    -->
    {#if placedFocusTags.length > 0}
      <g class="mk-focus-tags">
        {#each placedFocusTags as placed (placed.tag.key)}
          {@const name = app.isHidden('routes', placed.tag.pathway)
            ? FOCUS_UI.hiddenName
            : (graph.pathways.get(placed.tag.pathway)?.name.nb ?? placed.tag.pathway)}
          <g
            class="mk-focus-tag"
            style:--mk-halo={spaceColour(graph, map, placed.x, placed.y)}
            style:transform="translate({placed.x}px, {placed.y}px) scale(var(--ls))"
            data-focus-to={placed.tag.pathway}
            role="button"
            tabindex="0"
            aria-label={app.mask ? placed.text : `${placed.text}. ${FOCUS_UI.tagTitle(name)}`}
          >
            <!-- Under en øktmaske flytter merket ikke fokus: tittelen lover det ikke heller. -->
            {#if !app.mask}<title>{FOCUS_UI.tagTitle(name)}</title>{/if}
            {#if placed.lead}
              <!-- Streken er i verdensenheter, regnet tilbake fra merkets egen skala. -->
              <line
                class="mk-focus-tag-lead"
                x1={(placed.lead.x - placed.x) / labelNow}
                y1={(placed.lead.y - placed.y) / labelNow}
                x2="0"
                y2="0"
              />
            {/if}
            <rect
              class="mk-focus-tag-hit"
              x={-placed.w / 2 - 6}
              y={-FOCUS_TAG.height / 2 - 8}
              width={placed.w + 12}
              height={FOCUS_TAG.height + 16}
            />
            <rect
              class="mk-focus-tag-pill"
              x={-placed.w / 2}
              y={-FOCUS_TAG.height / 2}
              width={placed.w}
              height={FOCUS_TAG.height}
              rx={FOCUS_TAG.height / 2}
            />
            <text y="0.5" text-anchor="middle" dominant-baseline="central">{placed.text}</text>
          </g>
        {/each}
      </g>
    {/if}

    <!--
      Øvingens merker ved enzymene (trinn 3): nummererte ringer og tegnet som er valgt. Et
      klikk meldes som et klikk på pilen (data-kind="reaction").
    -->
    {#if placedPins.length > 0}
      <g class="mk-pins">
        {#each placedPins as placed (placed.pin.reaction)}
          <g
            class="mk-pin mk-pin-{placed.pin.tone}"
            style:transform="translate({placed.x}px, {placed.y}px) scale(var(--ls))"
            data-kind="reaction"
            data-id={placed.pin.reaction}
            role="button"
            tabindex="0"
            aria-label={placed.pin.label}
          >
            <line
              class="mk-pin-lead"
              x1={placed.lead.x1}
              y1={placed.lead.y1}
              x2={placed.lead.x2}
              y2={placed.lead.y2}
            />
            {#if placed.pin.number}
              <circle class="mk-pin-ring" r="11" />
              <text class="mk-pin-number" text-anchor="middle" dominant-baseline="central">
                {placed.pin.number}
              </text>
            {/if}
            {#if placed.pin.sign || placed.pin.verdict}
              {@const width = Math.max(
                22,
                10 + 9 * [...(placed.pin.sign + placed.pin.verdict)].length,
              )}
              {@const x = !placed.pin.number ? -width / 2 : placed.left ? -14 - width : 14}
              <rect class="mk-pin-tag" {x} y="-10" {width} height="20" rx="10" />
              <text
                class="mk-pin-sign"
                x={x + width / 2}
                text-anchor="middle"
                dominant-baseline="central"
              >
                {placed.pin.sign}{placed.pin.verdict}
              </text>
            {/if}
          </g>
        {/each}
      </g>
    {/if}

    <!--
      Reisen over kartet: etappetallene, skiltene ved et veivalg, navnet på trinnet i nivået
      «celle» og markøren. Startflagget står når ingen reise pågår.
    -->
    {#if trip || startFlags.length > 0}
      <g class="mk-journey" style:--jk={journeyScale}>
        {#if trip}
          <JourneyStageMarks marks={trip.stages} />
          <JourneyFlags signs={trip.signs} />
          {#if tripName}
            {@const right = tripName.normal.x >= 0}
            <g
              class="mk-trip-name lod-far"
              style:transform="translate({tripName.x}px, {tripName.y}px) scale(var(--jk))"
              aria-hidden="true"
            >
              {#if tripName.hidden}
                <line
                  class="mk-trip-name-blank"
                  x1={right ? 12 : -52}
                  y1="0"
                  x2={right ? 52 : -12}
                  y2="0"
                />
              {:else}
                <text
                  x={right ? 12 : -12}
                  text-anchor={right ? 'start' : 'end'}
                  dominant-baseline="central"
                >
                  {tripName.text}
                </text>
              {/if}
            </g>
          {/if}
          {#if markerPoint && tripPlace && markerDirection}
            <JourneyMarker at={markerPoint} side={markerDirection} face={trip.marker} />
          {/if}
        {:else}
          <StartFlag flags={startFlags} narrow={narrowSurface} />
        {/if}
      </g>
    {/if}
  </g>
</svg>
