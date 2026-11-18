<!--
  Selve kartet: én SVG med fast verdenskoordinatsystem og én rotgruppe som d3-zoom
  flytter og skalerer (hjul, dra, klyp på styreflate og berøring).

  Zoomnivået settes som data-lod på <svg>, og map.css viser og skjuler lag ut fra det.
  Tegn og tekst holdes omtrent like store på skjermen med variablene --ls, --fs og --cs.
  Pilene har i tillegg et størrelsestrinn (data-step) med hver sin hode-, strek- og
  merkeskala (--hs, --ws, --bs). Mens man zoomer, endres bare disse variablene: banene og
  pilhodene tegnes ikke på nytt før et trinn skifter.
  På innerste nivå («atom») tegnes strukturformlene ved stasjonene. De står i
  verdensenheter og vokser med kartet, og er bare i DOM-en mens nivået er «atom».

  Valg går gjennom `app` (src/store/app.svelte.ts). Komponenten eksporterer funksjoner
  forelderen kaller: fitContent, fitWorld, zoomBy, zoomToStructures, panBy, focusOn og
  keepVisible.

  Navn som er skjult («Skjul navn») bærer data-reveal: første klikk avslører, neste velger.
-->
<script lang="ts">
  import { select } from 'd3-selection'
  import { type D3ZoomEvent, zoom, zoomIdentity } from 'd3-zoom'
  import { onMount, tick } from 'svelte'
  import { fade } from 'svelte/transition'
  import { cellArtFor, membraneLabelPlace } from '../cell/build'
  import { type ArrowStep, PORT_CHEVRON, STEP_SCALE } from '../derive/arrows'
  import {
    type Box,
    boxesOverlap,
    GLYPH,
    type MapLayout,
    portLabelBox,
    stationBox,
    stationLabelBox,
    unionBox,
  } from '../derive/layout'
  import type { Graph } from '../model/graph'
  import { app, type EntityRef, type HideGroup, type SelectableKind } from '../store/app.svelte'
  import {
    compartmentScale,
    farScale,
    initialArrowStep,
    initialLod,
    initialStructureLod,
    labelScale,
    lipidsShown,
    LOD_LIMITS,
    type Lod,
    MAX_ZOOM,
    membraneCore,
    membraneWidth,
    MID_LABEL_SCALE,
    MIN_ZOOM,
    nextArrowStep,
    nextLod,
    nextStructureLod,
    STRUCTURES_MIN_K,
    TINY_K,
  } from './lod'
  import CellLabels from './CellLabels.svelte'
  import CellScenery from './CellScenery.svelte'
  import { warmLipids } from './LipidLayer.svelte'
  import MapEdge from './MapEdge.svelte'
  import MapStation from './MapStation.svelte'
  import MapStructure from './MapStructure.svelte'
  import { PATHWAY_STATUS_LABELS, UI } from './nb'
  import {
    buildCellZoneViews,
    buildCompartmentViews,
    buildEdgeViews,
    buildPortViews,
    buildStationViews,
    buildZoneViews,
    CELL_ZONE_LINE,
    drawingBox,
    edgeLabelsBox,
    type EdgeView,
    selectionDrawings,
    structureEmphasis,
    targetOf,
  } from './view'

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
    /** Kalles mens en stasjon dras i layoutmodus, med posisjonen festet til rutenettet. */
    onmove?: (key: string, x: number, y: number) => void
    /** Gjeldende zoomnivå, til forelderen (bind:lod). */
    lod?: Lod
  }

  let {
    graph,
    map,
    layoutMode = false,
    insetBottom = 0,
    insetLeft = 0,
    obstacles,
    onmove,
    lod = $bindable('mid'),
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
  const zones = $derived(buildZoneViews(graph, map))
  /** Områder uten egen vei ennå: masterplanens reservasjoner og forslagene på organellene. */
  const cellZones = $derived(cellArt ? buildCellZoneViews(cellLayout) : [])
  const ports = $derived(buildPortViews(graph, map))
  const edges = $derived(buildEdgeViews(graph, map))
  const stations = $derived(buildStationViews(graph, map))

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
      if (event.sourceEvent) cancelAnimation()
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
  function goTo(target: View, animate: boolean, followPanel = true): void {
    cancelAnimation()
    if (!animate || reducedMotion()) {
      apply(target)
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
    const step = (now: number) => {
      const t = Math.min((now - started) / duration, 1)
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      const k = Math.exp(Math.log(from.k) + (Math.log(target.k) - Math.log(from.k)) * e)
      const cx = c0.x + (c1.x - c0.x) * e
      const cy = c0.y + (c1.y - c0.y) * e
      const area = viewport()
      apply({ x: area.w / 2 - cx * k, y: (followPanel ? area.h : h) / 2 - cy * k, k })
      if (t < 1) {
        frame = requestAnimationFrame(step)
      } else {
        frame = 0
        goal = null
      }
    }
    frame = requestAnimationFrame(step)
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

  /** Høyden knapperaden øverst dekker. Innhold som tilpasses vinduet, starter under den. */
  const TOOLBAR = 60

  /** Minste skala en bygget vei vises i når man flyr til den: trygt inne i nivået «vei». */
  const PATHWAY_MIN_K = LOD_LIMITS.farMid[1] + 0.035

  function viewFitting(box: Box, maxK: number, wanted = 40, besideLegend = true): View {
    const { w, h, left: legend } = viewport()
    const left = besideLegend ? legend : 0
    // På smal skjerm trengs hver piksel: da får innholdet gå nesten helt ut til kanten.
    const pad = w < 520 ? Math.min(wanted, 10) : wanted
    const padTop = Math.max(pad + 28, TOOLBAR)
    const k = clampK(
      Math.min(
        (w - left - 2 * pad) / Math.max(box.w, 1),
        (h - pad - padTop) / Math.max(box.h, 1),
        maxK,
      ),
    )
    return {
      x: left + (w - left) / 2 - (box.x + box.w / 2) * k,
      y: padTop + (h - pad - padTop) / 2 - (box.y + box.h / 2) * k,
      k,
    }
  }

  /**
   * Boksen rundt alle stasjonene med navn, slik de står i nivået «vei». Stubber som går
   * rett opp eller ned fra linjen tas med, så teksten deres ikke havner utenfor vinduet.
   * Stubber som stikker ut til siden, får ikke gjøre boksen bredere.
   */
  function contentBox(): Box | null {
    const boxes: Box[] = []
    for (const s of stations) {
      boxes.push(stationBox(s.node, MID_LABEL_SCALE))
      boxes.push(stationLabelBox(s.node, s.name, MID_LABEL_SCALE))
    }
    const core = unionBox(boxes)
    if (!core) return null
    for (const p of ports) {
      const label = portLabelBox(p.port, MID_LABEL_SCALE)
      const end = { x: p.port.x2, y: p.port.y2, w: 0, h: 0 }
      const both = unionBox([label, end])
      if (both && both.x >= core.x && both.x + both.w <= core.x + core.w) boxes.push(both)
    }
    return unionBox(boxes)
  }

  function worldBox(): Box {
    return { x: 0, y: 0, w: map.size[0], h: map.size[1] }
  }

  /** Tilpass veiene som er tegnet til vinduet. */
  export function fitContent(animate = true): void {
    goTo(viewFitting(contentBox() ?? worldBox(), 1.2), animate)
  }

  /**
   * Vis hele cellen. Står tegnforklaringen åpen, legges cellen ved siden av den, så den
   * ikke dekker cellekjernen og veiene til venstre. Bare når det ville gjort cellen
   * merkbart mindre (smalt vindu), får kartet gå under tegnforklaringen i stedet.
   */
  export function fitWorld(animate = true): void {
    const under = viewFitting(worldBox(), 1.2, 12, false)
    const beside = viewFitting(worldBox(), 1.2, 12, true)
    goTo(beside.k >= under.k * 0.85 ? beside : under, animate)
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

  /** Stasjonen med strukturformel som står nærmest midten av vinduet akkurat nå. */
  function nearestDrawing(): EntityRef | null {
    const { w, h, left } = viewport()
    const from = settledView()
    const cx = (left + (w - left) / 2 - from.x) / from.k
    const cy = (h / 2 - from.y) / from.k
    let best: { id: string; distance: number } | null = null
    for (const s of stations) {
      if (!s.structure) continue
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
   */
  export function zoomToStructures(): void {
    const selected = app.selected
    const chosen = selected ? targetOf(graph, map, selected) : null
    const ref = selected && chosen && !chosen.area ? selected : nearestDrawing()
    const target = ref ? targetOf(graph, map, ref) : null
    if (!ref || !target || target.area) {
      zoomTo(MAX_ZOOM)
      return
    }
    const { w, h } = viewport(false)
    /**
     * Største skala på innerste nivå der tegningene (alle, eller bare `only`) får plass
     * med navn, eller null når de ikke får det. Navnene tar mer plass i verden jo lenger
     * ut man er, så skalaen finnes i noen runder.
     */
    const fitScale = (only?: readonly string[]): number | null => {
      let k = MAX_ZOOM
      for (let round = 0; round < 4; round++) {
        const all = drawingsBox(ref, k, true, only)
        if (!all) return null
        const fit = Math.min((w - 28) / all.w, (h - TOOLBAR - 14) / all.h)
        if (fit >= k) break
        if (fit < STRUCTURES_MIN_K) return null
        k = fit * 0.995
      }
      return k
    }
    // Får ikke alle tegningene til trinnet plass helt inne (spaltingen har tre), zoomes det
    // så langt at de får det. Går ikke det heller, vises substratet og produktet på
    // hovedlinjen, og til slutt bare substratet, i stedet for at noe kuttes midt i.
    const edge = edgeViewOf(ref)?.edge
    const subsets: (readonly string[] | undefined)[] = edge
      ? [undefined, [edge.from, edge.to], [edge.from]]
      : [undefined]
    for (const only of subsets) {
      const k = fitScale(only)
      if (k === null) continue
      goTo(showDrawings(viewCentredOn(target.x, target.y, k, false), ref, only, false), true)
      return
    }
    const view = viewCentredOn(target.x, target.y, STRUCTURES_MIN_K, false)
    goTo(showDrawings(view, ref, undefined, false), true)
  }

  export function panBy(dx: number, dy: number): void {
    cancelAnimation()
    behavior.translateBy(select(svgEl), dx / transform.k, dy / transform.k)
  }

  /** Boksen rundt stasjonene i en bygget vei, med navnene slik de står i nivået «vei». */
  function pathwayBox(ref: EntityRef): Box | null {
    if (ref.kind !== 'pathway') return null
    const steps = new Set(graph.pathways.get(ref.id)?.steps.map((s) => s.reaction) ?? [])
    const keys = new Set(map.edges.filter((e) => steps.has(e.reaction)).flatMap((e) => e.nodes))
    const boxes: Box[] = []
    for (const s of stations) {
      if (s.ghost || !keys.has(s.node.key)) continue
      boxes.push(stationBox(s.node, MID_LABEL_SCALE))
      boxes.push(stationLabelBox(s.node, s.name, MID_LABEL_SCALE))
    }
    return unionBox(boxes)
  }

  /** Kanten en reaksjon eller et enzym er tegnet som. */
  function edgeViewOf(ref: EntityRef): EdgeView | undefined {
    if (ref.kind === 'reaction') return edges.find((e) => e.reaction.id === ref.id)
    if (ref.kind === 'enzyme') return edges.find((e) => e.enzyme?.id === ref.id)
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
    return selectionDrawings(stations, edgeViewOf(ref), ref)
      .filter((s) => !only || only.includes(s.node.key))
      .map((s) => drawingBox(s, scale, names))
  }

  /**
   * Boksen rundt alle tegningene til en innføring ved skala k, med trinnets egne tekster
   * (trinnummer, enzymnavn og kofaktorer) når hele trinnet er med. Null når det ikke er
   * noen tegninger å vise (se drawingBoxes).
   */
  function drawingsBox(
    ref: EntityRef,
    k: number,
    names = true,
    only?: readonly string[],
  ): Box | null {
    const boxes = drawingBoxes(ref, k, names, only)
    if (boxes.length === 0) return null
    const edgeView = only ? undefined : edgeViewOf(ref)
    const labels = edgeView ? edgeLabelsBox(edgeView, labelScale(k)) : null
    if (labels) boxes.push(labels)
    return unionBox(boxes)
  }

  /**
   * Flytt visningen så tegningene til en innføring synes: helst med navnene, ellers uten,
   * og ikke under knappene nederst til høyre.
   */
  function showDrawings(view: View, ref: EntityRef, only?: readonly string[], legend = true): View {
    const shown = nudgeIntoView(
      nudgeIntoView(view, drawingsBox(ref, view.k, false, only), legend),
      drawingsBox(ref, view.k, true, only),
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
    if (y2 - y1 <= h - TOOLBAR - GUTTER) {
      if (y1 < TOOLBAR) y += TOOLBAR - y1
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
    const roomUp = all.y * view.k + view.y - dy >= TOOLBAR
    if (roomLeft && (!roomUp || dx <= dy)) return { ...view, x: view.x - dx }
    if (roomUp) return { ...view, y: view.y - dy }
    return view
  }

  /** Fly til en innføring. Returnerer false når den ikke er tegnet på kartet. */
  export function focusOn(ref: EntityRef, animate = true): boolean {
    const target = targetOf(graph, map, ref)
    if (!target) return false
    if (target.area) {
      const stationsBox = pathwayBox(ref)
      const fitted = viewFitting(stationsBox ?? target.box, 1.1)
      if (stationsBox && fitted.k < PATHWAY_MIN_K) {
        // Hele veien får ikke plass uten å havne i nivået «celle» (smal skjerm med
        // bunnark). Da vises starten av veien i nivået «vei» i stedet.
        const { w, left } = viewport()
        const k = PATHWAY_MIN_K
        goTo(
          {
            x: left + (w - left) / 2 - (stationsBox.x + stationsBox.w / 2) * k,
            y: TOOLBAR + 12 - stationsBox.y * k,
            k,
          },
          animate,
          false,
        )
        return true
      }
      goTo(fitted, animate)
      return true
    }
    // En reaksjon eller stasjon vises på nivået «reaksjon». Er man allerede der, eller
    // lenger inne ved strukturformlene, beholdes zoomen.
    const k = transform.k >= 0.85 && transform.k <= MAX_ZOOM ? transform.k : 1
    const view = viewCentredOn(target.x, target.y, k)
    // Ved strukturformlene skal også tegningene av substrat og produkt være i vinduet.
    if (drawingsBox(ref, k)) {
      goTo(showDrawings(view, ref), animate)
      return true
    }
    // Et trinn flyttes sidelengs akkurat nok til at enzymnavn og kofaktorer også synes.
    // Får de ikke plass i bredden, står trinnummeret i midten som før.
    const edgeView = edgeViewOf(ref)
    const labels = edgeView ? edgeLabelsBox(edgeView, labelScale(k)) : null
    if (labels) {
      const { w, left } = viewport()
      const gutter = 12
      const from = labels.x * k + view.x
      const to = (labels.x + labels.w) * k + view.x
      if (to - from <= w - left - 2 * gutter) {
        if (from < left + gutter) view.x += left + gutter - from
        else if (to > w - gutter) view.x += w - gutter - to
      }
    }
    goTo(view, animate)
    return true
  }

  /**
   * Flytt kartet akkurat nok til at innføringen ikke ligger under panelet eller utenfor
   * kanten. Er kartet på vei et sted (fly til en reaksjon), regnes det fra der det lander,
   * slik at flyturen ikke avbrytes av at panelet åpner seg.
   */
  export function keepVisible(ref: EntityRef): void {
    const target = targetOf(graph, map, ref)
    if (!target || target.area) return
    const { w, h, left } = viewport()
    const settled = settledView()
    // Ved strukturformlene: en valgt reaksjon skal vise tegningene av både substrat og
    // produkt, så sant de får plass i vinduet samtidig.
    const view = showDrawings(settled, ref)
    const sx = target.x * view.k + view.x
    const sy = target.y * view.k + view.y
    // Med tegninger er det de som bestemmer plasseringen. Da holder det at selve punktet
    // er så vidt innenfor, ellers ville margen skjøvet en bred tegning ut av vinduet igjen.
    const drawn = view.k === settled.k && drawingsBox(ref, settled.k) !== null
    const margin = Math.min(drawn ? 20 : 64, (w - left) / 4, h / 4)
    const top = Math.min(margin + 28, h / 2)
    const dx = sx < left + margin ? left + margin - sx : sx > w - margin ? w - margin - sx : 0
    const dy = sy < top ? top - sy : sy > h - margin ? h - margin - sy : 0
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
    behavior.translateExtent([
      [-w * 0.25, -h * 0.25],
      [w * 1.25, h * 1.25],
    ])

    // Kartet starter på det som er valgt: en dyplenke (#/r/<id>), eller det som sto
    // valgt da man gikk til banearket. Uten valg vises veiene som er tegnet.
    lastFocusSeq = app.focusRequest?.seq ?? 0
    const initial = app.selected
    if (!initial || !focusOn(initial, false)) fitContent(false)
    lod = initialLod(transform.k)
    step = initialArrowStep(lod, transform.k)
    ;({ compactPhosphate, showNumbers } = initialStructureLod(transform.k))

    // Lipidene regnes ut i en ledig stund, ikke i bildet der man zoomer helt inn.
    const art = cellArt
    const spec = cellLayout?.membrane
    const warm = () => {
      if (art && spec) warmLipids(art.membranes, spec)
    }
    const idle =
      typeof requestIdleCallback === 'function'
        ? { id: requestIdleCallback(warm, { timeout: 4000 }), cancel: cancelIdleCallback }
        : { id: window.setTimeout(warm, 1500), cancel: window.clearTimeout }

    return () => {
      idle.cancel(idle.id)
      resized.disconnect()
      cancelAnimation()
      selection.on('.zoom', null)
    }
  })

  // Senere ønsker om å fly til noe (lenker, «Vis på kartet», Tilbake-knappen).
  $effect(() => {
    const request = app.focusRequest
    if (!request || request.seq === lastFocusSeq || !svgEl) return
    lastFocusSeq = request.seq
    focusOn(request.ref, true)
  })

  /* ---------- navn i de reserverte områdene ---------- */

  /** Minste lesbare skriftstørrelse på skjermen. Mindre navn skjules i stedet for å krympes. */
  const ZONE_MIN_FONT = 6

  /**
   * Bredden på et navn er et romslig anslag (textWidth). Mot veikortene regnes navnet litt
   * smalere, ellers skjules navn som i virkeligheten går klar av kortet.
   */
  function tighter(box: Box): Box {
    return { x: box.x + box.w * 0.05, y: box.y, w: box.w * 0.9, h: box.h }
  }

  /** Veikortene i nivået «celle», som bokser i verdenskoordinater ved gjeldende zoom. */
  const cardBoxes = $derived.by(() => {
    const fs = farScale(transform.k)
    return zones
      .filter((zone) => !zone.planned)
      .map((zone) => {
        const cx = zone.box.x + zone.box.w / 2
        const cy = zone.box.y + zone.box.h / 2
        return {
          x: cx - (zone.cardWidth / 2) * fs,
          y: cy - 23 * fs,
          w: zone.cardWidth * fs,
          h: 46 * fs,
        }
      })
  })

  /** Navnet i et planlagt område vises når det er lesbart og ikke ligger under et veikort. */
  const zoneLabelShown = $derived(
    zones.map(
      (zone) =>
        zone.fontSize * transform.k >= ZONE_MIN_FONT &&
        !cardBoxes.some((card) => boxesOverlap(card, tighter(zone.labelBox))),
    ),
  )

  /**
   * Navnet i et reservert eller foreslått område har fast størrelse på skjermen. Det vises
   * når det ikke er mye bredere enn området, ikke ligger under et veikort, og ikke er et
   * enzymnavn mens de er skjult.
   */
  const cellZoneLabelShown = $derived.by(() => {
    const fs = farScale(transform.k)
    return cellZones.map((zone) => {
      if (zone.hide === 'enzymes' && app.hidden.enzymes) return false
      // hele cellen på en smal skjerm: der er heller ikke navnene på de planlagte veiene med
      if (transform.k < TINY_K) return false
      const w = zone.labelWidth * fs
      const h = zone.labelHeight * fs
      // textWidth er romslig: navnet får stikke litt ut av en smal ramme, som i skissen
      if (w > zone.box.w * 1.5) return false
      const box = { x: zone.labelAt.x - w / 2, y: zone.labelAt.y - h / 2, w, h }
      return !cardBoxes.some((card) => boxesOverlap(card, tighter(box)))
    })
  })

  /* ---------- klikk og tastatur ---------- */

  const KINDS: readonly SelectableKind[] = [
    'metabolite',
    'enzyme',
    'reaction',
    'pathway',
    'compartment',
  ]

  /**
   * Sant hvis hendelsen traff noe som kan velges eller avsløres, og det ble gjort.
   * Noe med skjult navn avsløres først (data-reveal). Neste klikk velger det.
   */
  function activate(target: EventTarget | null, keyboard = false): boolean {
    if (!(target instanceof Element)) return false
    const hidden = target.closest('[data-reveal]')
    const revealId = hidden?.getAttribute('data-reveal')
    if (hidden && revealId) {
      const named = hidden.getAttribute('data-reveal-group')
      const group: HideGroup = named === 'enzymes' || named === 'structures' ? named : 'metabolites'
      app.reveal(group, revealId)
      // Den blanke enzymetiketten byttes ut med navnet. Fokus følger med dit, ellers
      // måtte en tastaturbruker begynne fra toppen etter hver avsløring.
      const edge = hidden.closest('.mk-edge')
      if (keyboard && group === 'enzymes' && edge) {
        void tick().then(() => edge.querySelector<SVGElement>('.mk-enzyme')?.focus())
      }
      // Den blanke ruten for en strukturformel forsvinner når den avsløres. Fokus går da
      // til stasjonen tegningen hører til, som bærer navnet og kan velges.
      if (keyboard && group === 'structures') {
        const station = `.mk-station.mk-has-structure[data-id="${CSS.escape(revealId)}"]`
        void tick().then(() => svgEl.querySelector<SVGElement>(station)?.focus())
      }
      return true
    }
    const el = target.closest('[data-kind]')
    const kind = el?.getAttribute('data-kind') as SelectableKind | null | undefined
    const id = el?.getAttribute('data-id')
    if (!el || !kind || !id || !KINDS.includes(kind)) return false
    if (kind === 'pathway' && el.classList.contains('mk-card')) {
      // Et veikort tar deg inn i veien, ikke bare til panelet.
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
  data-lod={lod}
  data-step={step}
  width="100%"
  height="100%"
  role="group"
  aria-label={UI.map}
  style:--ls={labelNow}
  style:--hs={scales.hs}
  style:--ws={scales.ws}
  style:--bs={scales.bs}
  style:--fs={farScale(transform.k)}
  style:--cs={compartmentScale(transform.k)}
  style:--mw="{membraneWidth(transform.k, cellLayout?.membrane).toFixed(2)}px"
  style:--mc="{membraneCore(transform.k, cellLayout?.membrane).toFixed(2)}px"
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
      <CellScenery art={cellArt} spec={cellLayout.membrane} size={map.size} view={lipidView} />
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

    <!--
      Områder uten egen vei ennå (layout/cell.yaml): holdt av i masterplanen, eller foreslått
      på en organell. Pynt som viser hvor noe skal komme. De kan ikke velges.
    -->
    <g class="lod-far" aria-hidden="true">
      {#each cellZones as zone, zi (zone.key)}
        <g
          class="mk-zone-extra"
          class:mk-zone-proposed={zone.kind === 'proposed'}
          style:--mk-halo={zone.halo}
        >
          <rect x={zone.box.x} y={zone.box.y} width={zone.box.w} height={zone.box.h} rx="36" />
          {#if cellZoneLabelShown[zi]}
            <g style:transform="translate({zone.labelAt.x}px, {zone.labelAt.y}px) scale(var(--fs))">
              {#each zone.lines as line, i (i)}
                <text
                  y={(i - (zone.lines.length - 1) / 2) * CELL_ZONE_LINE}
                  text-anchor="middle"
                  dominant-baseline="central"
                >
                  {line}
                </text>
              {/each}
            </g>
          {/if}
        </g>
      {/each}
    </g>

    <!-- reserverte områder for veier som ikke er bygget -->
    <g class="lod-far">
      {#each zones as zone, zi (zi)}
        {#if zone.planned}
          <g
            class="mk-zone"
            class:mk-selected={app.isSelected('pathway', zone.pathway.id)}
            data-kind="pathway"
            data-id={zone.pathway.id}
            role="button"
            tabindex="0"
            aria-label="{zone.pathway.name.nb} ({PATHWAY_STATUS_LABELS[zone.pathway.status]})"
          >
            <rect x={zone.box.x} y={zone.box.y} width={zone.box.w} height={zone.box.h} rx="36" />
            {#if zoneLabelShown[zi]}
              <g
                transform="translate({zone.labelAt.x} {zone.labelAt.y}) rotate({zone.rotated
                  ? -90
                  : 0})"
              >
                {#each zone.lines as line, i (i)}
                  <text
                    y={(i - (zone.lines.length - 1) / 2) * zone.fontSize * 1.2}
                    font-size={zone.fontSize}
                    text-anchor="middle"
                    dominant-baseline="central"
                  >
                    {line}
                  </text>
                {/each}
              </g>
            {/if}
          </g>
        {/if}
      {/each}
    </g>

    <!-- kompartmentnavn -->
    <g>
      {#each compartments as c (c.id)}
        {@const along = membranePlaces[c.id]}
        <g
          class="mk-compartment-label"
          class:mk-membrane-label={c.membrane}
          class:mk-along={along !== undefined}
          class:lod-mid={c.membrane}
          style:--mk-halo={along && c.labelRoom ? `var(--compartment-${c.labelRoom})` : null}
          style:transform={along
            ? `translate(${along.x.toFixed(1)}px, ${along.y.toFixed(1)}px) rotate(${along.rotate.toFixed(1)}deg) scale(var(--cs))`
            : `translate(${c.labelAt[0]}px, ${c.labelAt[1]}px) scale(var(--cs))`}
          data-kind="compartment"
          data-id={c.id}
          role="button"
          tabindex="0"
          aria-label="{c.membrane ? 'Membran' : 'Kompartment'}: {c.name}"
          aria-pressed={app.isSelected('compartment', c.id)}
        >
          {#if along}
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

    <!-- navn på organeller og deler av dem: pynt, kan ikke velges -->
    {#if cellArt}
      <CellLabels labels={cellArt.labels} enzymesHidden={app.hidden.enzymes} />
    {/if}

    <!--
      Stubber til andre veier: prikker og en åpen pilspiss, aldri fylt. Spissen peker i
      stubbens retning. Fører stubben inn til stasjonen, står spissen ved stasjonen.
    -->
    <g class="lod-mid">
      {#each ports as p, i (i)}
        {@const inward = p.port.dir === 'in'}
        <g
          class="mk-port"
          class:mk-selected={app.isSelected('pathway', p.port.toPathway)}
          style:--mk-halo={p.halo}
          data-kind="pathway"
          data-id={p.port.toPathway}
          role="button"
          tabindex="0"
          aria-label="{p.port.label}: {p.pathway?.name.nb ?? p.port.toPathway}"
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
              x={p.pill.x}
              y={p.pill.y}
              width={p.pill.w}
              height={GLYPH.portPillHeight}
              rx={GLYPH.portPillHeight / 2}
            />
            <text
              x={p.pill.x + p.pill.w / 2}
              y={p.placement.dy + 0.5}
              text-anchor="middle"
              dominant-baseline="central"
            >
              {p.port.label}
            </text>
          </g>
        </g>
      {/each}
    </g>

    <!-- reaksjoner -->
    <g>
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
        />
      {/each}
    </g>

    <!-- stasjoner -->
    <g>
      {#each stations as view (view.key)}
        <MapStation
          {view}
          selected={app.isSelected('metabolite', view.metabolite.id)}
          nameHidden={app.isHidden('metabolites', view.metabolite.id)}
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
            {@const originNumbered = emphasis?.originNumbering.has(view.metabolite.id) ?? false}
            <MapStructure
              {view}
              structure={view.structure}
              selected={app.isSelected('metabolite', view.metabolite.id)}
              nameHidden={app.isHidden('metabolites', view.metabolite.id)}
              structureHidden={app.isHidden('structures', view.metabolite.id)}
              {compactPhosphate}
              showNumbers={showNumbers || originNumbered}
              numbering={originNumbered ? 'origin' : 'own'}
              highlightTags={emphasis?.tags.get(view.metabolite.id) ?? NO_TAGS}
            />
          {/if}
        {/each}
      </g>
    {/if}

    <!-- veinavn i nivået «celle» -->
    <g class="lod-far">
      {#each zones as zone, zi (zi)}
        {#if !zone.planned}
          <!-- Nettoligningen nevner metabolittene, så den skjules sammen med navnene. -->
          {@const sub = app.hidden.metabolites ? '' : zone.sub}
          <g
            class="mk-card"
            class:mk-selected={app.isSelected('pathway', zone.pathway.id)}
            style:transform="translate({zone.box.x + zone.box.w / 2}px, {zone.box.y +
              zone.box.h / 2}px) scale(var(--fs))"
            data-kind="pathway"
            data-id={zone.pathway.id}
            role="button"
            tabindex="0"
            aria-label={zone.title}
          >
            <rect
              x={-zone.cardWidth / 2}
              y={sub ? -23 : -15}
              width={zone.cardWidth}
              height={sub ? 46 : 30}
              rx="9"
            />
            <text
              class="mk-card-title"
              y={sub ? -8 : 0}
              text-anchor="middle"
              dominant-baseline="central"
            >
              {zone.title}
            </text>
            {#if sub}
              <text class="mk-card-sub" y="10" text-anchor="middle" dominant-baseline="central">
                {sub}
              </text>
            {/if}
          </g>
        {/if}
      {/each}
    </g>
  </g>
</svg>
