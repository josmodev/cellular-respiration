<!--
  Kartvisningen: kartet (MapCanvas), knappene over det og detaljpanelet.

  Props
    graph: Graph   hele det lastede innholdet og layouten (src/model/graph.ts). Statisk.

  Felles tilstand leses fra `app` (src/store/app.svelte.ts): valgt innføring,
  ønske om å fly til noe, «Skjul navn» (enzymer, metabolitter og strukturformler) og
  ukevalget («Moduluke», se WeekControl.svelte og src/map/week.ts).

  Layoutmodus: `npm run dev` og åpne /?layout=1. Da kan stasjonene dras, og en knapp
  kopierer layout-YAML-en. Finnes bare i utviklingsbygget.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte'
  import { computeLayout } from '../derive/layout'
  import DetailPanel from '../map/DetailPanel.svelte'
  import { layoutYaml } from '../map/layoutMode'
  import Legend from '../map/Legend.svelte'
  import type { Lod } from '../map/lod'
  import '../map/map.css'
  import MapCanvas from '../map/MapCanvas.svelte'
  import { UI } from '../map/nb'
  import { buildLegendFacts } from '../map/view'
  import { weekArea, weekSummary } from '../map/week'
  import WeekSummary from '../map/WeekSummary.svelte'
  import type { Graph } from '../model/graph'
  // KARTQUIZ-KROK 1 av 3 (src/quiz): ruten som stiller oppgavene, og tilstanden dens.
  import { mapQuiz } from '../quiz/mapQuiz.svelte'
  import MapQuizBar from '../quiz/ui/MapQuizBar.svelte'
  import { app } from '../store/app.svelte'
  import { getStructure } from '../structure'
  import WeekControl from './WeekControl.svelte'

  interface Props {
    graph: Graph
  }

  let { graph }: Props = $props()

  const NARROW = '(max-width: 720px)'
  const WIDE = '(min-width: 1100px)'
  const LEGEND_KEY = 'metabolismekart:tegnforklaring'

  // Om tegnforklaringen står åpen huskes i nettleseren. Første gang er den åpen på bred
  // skjerm. Etter det står den lukket til man åpner den selv, så den ikke dekker kartet.
  // Kommer man første gang gjennom en lenke til et trinn (#/r/…), er det trinnet man kom
  // for å se: da står den lukket, og «første gang» spares til man åpner kartet uten lenke.
  function readLegendOpen(deepLink: boolean): boolean | null {
    try {
      const stored = window.localStorage.getItem(LEGEND_KEY)
      if (stored === null && !deepLink) window.localStorage.setItem(LEGEND_KEY, '0')
      return stored === null ? null : stored === '1'
    } catch {
      return null
    }
  }

  function setLegendOpen(open: boolean): void {
    legendOpen = open
    try {
      window.localStorage.setItem(LEGEND_KEY, open ? '1' : '0')
    } catch {
      // Lagring er slått av. Valget gjelder da bare til siden lastes på nytt.
    }
  }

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

  const inBrowser = typeof window !== 'undefined'

  let canvas = $state<MapCanvas>()
  let lod = $state<Lod>('mid')
  // Settes før kartet tegnes første gang, slik at det tilpasses riktig flate med en gang.
  let narrow = $state(inBrowser && window.matchMedia(NARROW).matches)
  const deepLinked = app.route.view === 'map' && app.route.reaction !== null
  let legendOpen = $state(
    inBrowser
      ? (readLegendOpen(deepLinked) ?? (!deepLinked && window.matchMedia(WIDE).matches))
      : false,
  )
  let panelHeight = $state(0)
  let legendWidth = $state(0)
  let controlsEl = $state<HTMLDivElement>()

  // Knapperaden øverst, med oppsummeringen for ukevalget under. Kartet måler underkanten
  // når noe skal tilpasses vinduet, så innholdet ikke havner bak den.
  let stageEl = $state<HTMLDivElement>()
  let toolbarEl = $state<HTMLDivElement>()

  function toolbarBottom(): number {
    if (!stageEl || !toolbarEl) return 0
    return toolbarEl.getBoundingClientRect().bottom - stageEl.getBoundingClientRect().top
  }

  // Knapperaden endrer høyde når oppsummeringen for ukevalget kommer, går eller bryter
  // linjen. Står kartet tilpasset vinduet (Tilpass, Hele cellen, «vis området»), tilpasses
  // det på nytt, så oppsummeringen ikke legger seg over de øverste områdene i cellen. Har
  // man flyttet kartet selv, røres det ikke (se refit i MapCanvas). Når det er bunnarket
  // på smal skjerm som åpnes eller lukkes, står kartet også i ro: da er det valgte
  // allerede holdt synlig (keepVisible).
  $effect(() => {
    const el = toolbarEl
    if (!el || typeof ResizeObserver === 'undefined') return
    let last = { bottom: toolbarBottom(), cramped: untrack(() => cramped) }
    const observer = new ResizeObserver(() => {
      const next = { bottom: toolbarBottom(), cramped }
      const changed = Math.abs(next.bottom - last.bottom) >= 1
      const sheet = next.cramped !== last.cramped
      last = next
      if (changed && !sheet) canvas?.refit()
    })
    observer.observe(el)
    return () => observer.disconnect()
  })

  // Tegnforklaringen står nederst til venstre og vokser oppover. Den får aldri bli så høy
  // at den går opp i knapperaden, oppsummeringen og beskjedene under dem.
  let stageHeight = $state(0)
  let stackHeight = $state(0)
  /** Det under knapperaden som ikke er tegnforklaringens: marger, luft og knappen dens. */
  const LEGEND_CHROME = 76
  const legendRoom = $derived(
    stageHeight > 0 ? Math.max(160, stageHeight - stackHeight - LEGEND_CHROME) : null,
  )

  /** Hva den valgte moduluken inneholder, eller null når alle uker vises. */
  const weekInfo = $derived(app.week ? weekSummary(graph, map, app.week) : null)

  /** «vis området»: tilpass kartet til det ukevalget markerer. */
  async function fitWeek(): Promise<void> {
    if (!weekInfo) return
    // Oppsummeringen kan nettopp ha endret høyde. Vent til den er tegnet, så kartet
    // legges under den.
    await tick()
    if (!canvas?.fitArea(weekArea(weekInfo))) canvas?.fitWorld()
  }

  /** Knappene nederst til høyre, slik de står akkurat nå. Skjulte knapper har ingen flate. */
  function controlRects(): DOMRect[] {
    return [...(controlsEl?.children ?? [])]
      .map((child) => child.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
  }

  // På innerste nivå står strukturformlene tett, og en åpen tegnforklaring ville dekket
  // noen av dem. Den slås derfor sammen når man kommer dit, og åpnes igjen når man går ut.
  // Åpner man den selv der inne, blir den stående. Det lagrede valget endres ikke.
  let legendYields = $state(false)
  let wasAtom = false
  $effect(() => {
    const atom = lod === 'atom'
    if (atom === wasAtom) return
    wasAtom = atom
    legendYields = atom
  })
  const legendShown = $derived(legendOpen && !legendYields)

  function toggleLegend(open: boolean): void {
    legendYields = false
    setLegendOpen(open)
  }

  // KARTQUIZ-KROK 2 av 3: detaljpanelet ville vist svaret, så det holdes lukket i quizen.
  const panelOpen = $derived(app.selected !== null && !mapQuiz.active)
  /**
   * Hvor mye av kartets nedre kant quizruten dekker når den står nederst (smalere skjerm).
   * 0 når den står øverst til høyre, eller quizen ikke er i gang.
   */
  let quizInset = $state(0)
  /** Quizruten står øverst til høyre: knapperaden må slutte til venstre for den. */
  const besideQuiz = $derived(mapQuiz.active && quizInset === 0)
  /** Smal skjerm med detaljarket åpent: bare en stripe av kartet synes, og knapperaden må være lav. */
  const cramped = $derived(narrow && panelOpen)

  /** Høyden på bunnarket når det er slått sammen til overskriften (piksler). */
  const PEEK_HEIGHT = 92
  // På smal skjerm dekker bunnarket over halve kartet. Går man til strukturformlene med
  // arket åpent, slås det sammen til overskriften, så tegningene på kartet får plass over
  // det. Et trykk på overskriften åpner arket igjen, og et nytt valg åpner det alltid.
  let sheetPeek = $state(false)
  $effect(() => {
    void app.selected?.kind
    void app.selected?.id
    sheetPeek = false
  })
  const peeking = $derived(narrow && panelOpen && sheetPeek)

  // På smal skjerm ligger panelet over nedre del av kartet. Quizruten gjør det samme når
  // den står nederst (panelet er lukket i quizen, så de to er aldri fremme samtidig).
  const insetBottom = $derived(
    narrow && panelOpen ? (peeking ? PEEK_HEIGHT : panelHeight) : quizInset,
  )
  // Den åpne tegnforklaringen dekker venstre kant. Bredden er et anslag til den er målt.
  const insetLeft = $derived(legendShown && !narrow ? (legendWidth || 250) + 24 : 0)
  const namesHidden = $derived(app.hidden.enzymes || app.hidden.metabolites)
  const anyHidden = $derived(namesHidden || app.hidden.structures)
  // Det som er skjult, må være tegnet på gjeldende nivå for at man skal kunne klikke på det.
  const hint = $derived.by(() => {
    if (!namesHidden) return lod === 'atom' ? UI.hiddenStructureHint : UI.structuresNeedZoom
    if (lod === 'far') return UI.namesNeedZoom
    if (app.hidden.enzymes && !app.hidden.metabolites && lod === 'mid') return UI.enzymesNeedZoom
    return UI.hiddenHint
  })

  onMount(() => {
    const query = window.matchMedia(NARROW)
    const onChange = () => (narrow = query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  })

  // Når noe velges, eller bunnarket endrer høyde, flyttes kartet akkurat nok til at det
  // valgte ikke havner under panelet.
  $effect(() => {
    const ref = app.selected
    void insetBottom
    if (!ref) return
    untrack(() => {
      void tick().then(() => canvas?.keepVisible(ref))
    })
  })

  function hideAgain(): void {
    app.resetRevealed('enzymes')
    app.resetRevealed('metabolites')
    app.resetRevealed('structures')
  }

  // En kort beskjed over kartet, for eksempel når det ikke finnes noen strukturformel å
  // zoome til. Forsvinner av seg selv.
  let notice = $state<string | null>(null)
  let noticeTimer: ReturnType<typeof setTimeout> | undefined

  function showNotice(text: string): void {
    notice = text
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => (notice = null), 6000)
  }

  /** Til strukturformlene, eller ut igjen til nivået «reaksjon» når man allerede er der. */
  async function toggleStructures(): Promise<void> {
    if (lod === 'atom') {
      sheetPeek = false
      canvas?.zoomTo(1)
      return
    }
    if (narrow && panelOpen && !sheetPeek) {
      sheetPeek = true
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
    else if (result === 'one-end') notice = null
    else notice = null
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable]')) return
    const inPanel = target?.closest('.dp-panel') !== null && target !== null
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
        canvas?.fitContent()
        break
      case 'Escape':
        if (!app.selected) return
        app.select(null)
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
  <div class="stage" bind:this={stageEl} bind:clientHeight={stageHeight}>
    {#if empty}
      <p class="empty">{UI.emptyMap}</p>
    {:else}
      <MapCanvas
        bind:this={canvas}
        bind:lod
        {graph}
        {map}
        {layoutMode}
        {insetBottom}
        {insetLeft}
        obstacles={controlRects}
        {toolbarBottom}
        {onmove}
      />

      <div
        class="toolbar"
        class:beside-quiz={besideQuiz}
        class:above-quiz={quizInset > 0}
        bind:clientHeight={stackHeight}
      >
        <div class="top" bind:this={toolbarEl}>
          <div class="bar">
            <div class="group" role="group" aria-label={UI.hideNames}>
              <span class="group-label">{UI.hideNames}</span>
              <button
                type="button"
                aria-pressed={app.hidden.enzymes}
                title={UI.hideSharedTitle}
                onclick={() => app.toggleHidden('enzymes')}
              >
                {UI.enzymes}
              </button>
              <button
                type="button"
                aria-pressed={app.hidden.metabolites}
                title={UI.hideMetabolitesTitle}
                onclick={() => app.toggleHidden('metabolites')}
              >
                {UI.metabolites}
              </button>
              <span class="divider" aria-hidden="true"></span>
              <button
                type="button"
                aria-pressed={app.hidden.structures}
                title={UI.hideStructuresTitle}
                onclick={() => app.toggleHidden('structures')}
              >
                {UI.structures}
              </button>
              {#if anyHidden}
                <button
                  type="button"
                  class="plain"
                  disabled={app.revealedCount === 0}
                  onclick={hideAgain}
                >
                  {UI.hideAgain}
                </button>
              {/if}
            </div>
            <WeekControl {graph} brief={cramped} oneLine />
          </div>
          <!--
            Med detaljpanelet åpent er kartflaten smal: da står veiene som antall. På smal
            skjerm med detaljarket åpent er det ikke plass til oppsummeringen i det hele tatt.
          -->
          {#if weekInfo && !cramped}
            <WeekSummary
              summary={weekInfo}
              compact={narrow || panelOpen}
              {narrow}
              onfit={() => void fitWeek()}
            />
          {/if}
        </div>
        {#if anyHidden}
          <p class="hint" role="status">{hint}</p>
        {/if}
        {#if notice}
          <p class="hint notice" role="status">{notice}</p>
        {/if}
      </div>

      <!-- KARTQUIZ-KROK 3 av 3: tegner ingenting når quizen ikke er i gang. -->
      <MapQuizBar {graph} bind:inset={quizInset} />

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

      <!--
        På smal skjerm dekker bunnarket nedre halvdel: da skjules hjørneknappene. Bare
        knappen til strukturformlene blir stående, rett over arket, slik at man kommer til
        tegningene på kartet uten å lukke arket og miste det som er valgt.
      -->
      <div
        class="corner corner-left"
        class:covered={insetBottom > 0}
        style:--legend-room={legendRoom === null ? null : `${legendRoom}px`}
        bind:clientWidth={legendWidth}
      >
        <Legend
          open={legendShown}
          ontoggle={toggleLegend}
          {lod}
          cell={map.cell !== null}
          facts={cellFacts}
        />
      </div>

      <div
        class="corner corner-right"
        class:covered={insetBottom > 0}
        style:--sheet="{insetBottom}px"
        bind:this={controlsEl}
      >
        <div class="zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            class="square"
            title={UI.zoomInTitle}
            aria-label={UI.zoomIn}
            onclick={() => canvas?.zoomBy(1.4)}
          >
            +
          </button>
          <button
            type="button"
            class="square"
            title={UI.zoomOut}
            aria-label={UI.zoomOut}
            onclick={() => canvas?.zoomBy(1 / 1.4)}
          >
            −
          </button>
        </div>
        <button type="button" title={UI.fitTitle} onclick={() => canvas?.fitContent()}>
          {UI.fit}
        </button>
        <button type="button" title={UI.worldTitle} onclick={() => canvas?.fitWorld()}>
          {UI.world}
        </button>
        <!--
          Den bredeste knappen står nederst, inntil kanten. Strukturformlene står til høyre
          for linjen, og øverst i raden ville den dekket den nederste av dem.
        -->
        {#if hasStructures}
          <button
            type="button"
            class="structures"
            aria-pressed={lod === 'atom'}
            title={lod === 'atom' ? UI.structuresButtonBack : UI.structuresButtonTitle}
            onclick={() => void toggleStructures()}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M 8 1.6 L 13.6 4.8 V 11.2 L 8 14.4 L 2.4 11.2 V 4.8 Z" />
            </svg>
            {UI.structuresButton}
          </button>
        {/if}
      </div>
    {/if}
  </div>

  {#if panelOpen}
    <div
      class="panel"
      class:peek={peeking}
      style:--peek="{PEEK_HEIGHT}px"
      bind:clientHeight={panelHeight}
    >
      <DetailPanel {graph} />
      {#if peeking}
        <button type="button" class="peek-open" onclick={() => (sheetPeek = false)}>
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
    grid-template-columns: minmax(0, 1fr) clamp(20rem, 30vw, 27rem);
  }

  .stage {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .panel {
    position: relative;
    display: flex;
    min-height: 0;
    border-left: 1px solid var(--border);
    background: var(--surface);
  }

  .panel > :global(.dp-panel) {
    flex: 1;
    min-width: 0;
  }

  .empty {
    display: grid;
    place-content: center;
    height: 100%;
    margin: 0;
    padding: 2rem;
    color: var(--text-muted);
    text-align: center;
  }

  /* ---------- knapper over kartet ---------- */

  button {
    padding: 0.35rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--surface-2);
  }

  button:disabled {
    color: var(--text-muted);
    cursor: default;
    opacity: 0.6;
  }

  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-contrast);
  }

  button[aria-pressed='true']:hover {
    background: var(--accent);
    filter: brightness(1.1);
  }

  .toolbar {
    position: absolute;
    top: 0.75rem;
    left: 0.75rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.4rem;
    max-width: calc(100% - 1.5rem);
    /* Bare knappene og tekstene tar imot klikk. Kartet bak de tomme feltene er fritt. */
    pointer-events: none;
  }

  /*
   * Quizruten står øverst til høyre (22rem bred, src/quiz/ui/MapQuizBar.svelte). Raden
   * slutter til venstre for den, så ukevalget og oppsummeringen brytes i stedet for å
   * havne under ruten.
   */
  @media (min-width: 1001px) {
    .toolbar.beside-quiz {
      max-width: calc(100% - 1.5rem - 22rem - 0.75rem);
    }
  }

  .toolbar :global(.group),
  .toolbar :global(.week-control),
  .toolbar :global(.week-summary),
  .toolbar .hint {
    pointer-events: auto;
  }

  /* Knappene og oppsummeringen for ukevalget: det kartet holder seg under (toolbarBottom). */
  .top {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.4rem;
    max-width: 100%;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.4rem;
  }

  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    padding: 0.3rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) + 3px);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  .group-label {
    padding: 0 0.4rem 0 0.45rem;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  .group button {
    padding: 0.25rem 0.6rem;
  }

  .group .plain {
    border-color: transparent;
    font-weight: 500;
  }

  /* Skiller navnene fra strukturformlene, som ikke er et navn. */
  .divider {
    align-self: stretch;
    width: 1px;
    margin: 0.15rem 0.1rem;
    background: var(--border);
  }

  .hint {
    margin: 0;
    padding: 0.25rem 0.6rem;
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    font-size: 0.8rem;
    color: var(--text-muted);
  }

  .notice {
    border: 1px solid var(--draft-border);
    background: var(--draft-bg);
    color: var(--draft-text);
  }

  .corner {
    position: absolute;
    bottom: 0.75rem;
    display: flex;
    gap: 0.4rem;
  }

  .corner.covered {
    display: none;
  }

  /* Over bunnarket står bare knappen til strukturformlene igjen. */
  .corner-right.covered {
    display: flex;
    bottom: calc(var(--sheet, 0px) + 0.5rem);
  }

  .corner-right.covered > :not(.structures) {
    display: none;
  }

  .corner-left {
    left: 0.75rem;
  }

  .corner-right {
    right: 0.75rem;
    flex-direction: column;
    align-items: flex-end;
    /* Bare knappene tar imot klikk. Kartet bak de tomme feltene mellom dem er fritt. */
    pointer-events: none;
  }

  .corner-right > :global(*) {
    pointer-events: auto;
  }

  .corner-right > button,
  .zoom {
    box-shadow: var(--shadow);
  }

  .structures {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .structures svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }

  .zoom {
    display: flex;
    flex-direction: column;
    border-radius: var(--radius);
  }

  .square {
    width: 2.25rem;
    height: 2.25rem;
    padding: 0;
    font-size: 1.2rem;
    line-height: 1;
  }

  .zoom .square:first-child {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  .zoom .square:last-child {
    margin-top: -1px;
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }

  /* ---------- layoutmodus ---------- */

  .layout-bar {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    width: min(20rem, calc(100% - 1.5rem));
    padding: 0.6rem 0.7rem;
    border: 1px dashed var(--draft-border);
    border-radius: var(--radius);
    background: var(--draft-bg);
    color: var(--draft-text);
    box-shadow: var(--shadow);
    font-size: 0.82rem;
  }

  .layout-bar code {
    font-family: var(--font-mono);
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }

  .layout-actions {
    display: flex;
    gap: 0.3rem;
  }

  .layout-bar button {
    color: var(--text);
  }

  .layout-bar textarea {
    width: 100%;
    font-family: var(--font-mono);
    font-size: 0.72rem;
  }

  /* ---------- smal skjerm: panelet blir et bunnark ---------- */

  @media (max-width: 720px) {
    .root,
    .root.has-panel {
      position: relative;
      grid-template-columns: minmax(0, 1fr);
    }

    .panel {
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      max-height: 56%;
      border-top: 1px solid var(--border);
      border-left: 0;
      border-radius: 14px 14px 0 0;
      box-shadow: 0 -6px 24px rgb(0 0 0 / 18%);
      overflow: hidden;
    }

    /* Slått sammen til overskriften: resten av arket er skjult til man åpner det igjen. */
    .panel.peek {
      height: var(--peek);
      max-height: var(--peek);
    }

    .panel.peek :global(.dp-scroll) {
      overflow: hidden;
    }

    /* Hele overskriften er knappen som åpner arket. Krysset til høyre er fortsatt fritt. */
    .peek-open {
      position: absolute;
      inset: 0 3rem 0 0;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 0 0.4rem 0.45rem 0;
      border: 0;
      border-radius: 0;
      background: linear-gradient(transparent 55%, var(--surface) 90%);
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--accent);
    }

    .peek-open:hover:not(:disabled) {
      background: linear-gradient(transparent 55%, var(--surface) 90%);
    }

    .peek-open span {
      padding: 0.1rem 0.5rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
    }

    .group-label {
      display: none;
    }

    /*
     * Quizruten står nederst og styrer selv hvilke navn som er skjult. Knappene for det
     * viker, så det blir kart igjen mellom ukevalget og ruten.
     */
    .toolbar.above-quiz .bar > .group {
      display: none;
    }

    .corner-right > button {
      padding: 0.3rem 0.55rem;
    }
  }
</style>
