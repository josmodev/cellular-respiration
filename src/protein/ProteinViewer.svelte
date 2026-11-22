<!--
  3D-struktur av ett protein (enzym, enzymkompleks eller hormon).

  Viser først bare et kort: navn, oppføring, metode, oppløsning, organisme og hva man bør
  se etter. Ingenting hentes fra nettet før brukeren trykker «Vis 3D-struktur». Da lastes
  visningsprogrammet (Mol*, i en egen fil) og koordinatene fra RCSB eller AlphaFold DB.

  All biokjemi kommer fra innføringen (proteins/*.yaml). Fargene følger appens tema.
-->
<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte'
  import { fullName } from '../model/names'
  import { theme } from '../store/theme.svelte'
  import { cameraKeyAction } from './camera'
  import { fetchModel } from './fetch'
  import {
    availableSources,
    chainsLabel,
    classifyLoadError,
    type Coloring,
    COLORING_LABELS,
    formatCount,
    formatDecimal,
    hexColor,
    isAbort,
    LIGAND_ROLE_LABELS,
    LOAD_ERROR_TEXT,
    type LoadErrorKind,
    modelFacts,
    type ModelSource,
    parseCssColor,
    type Representation,
    REPRESENTATION_LABELS,
    SOURCE_CREDITS,
    sourceLink,
    uniprotEntryUrl,
    viewerSlots,
  } from './helpers'
  import type { ProteinEntry } from './schema'
  import type { ProteinViewerHandle, ViewerColors, ViewerModelInfo } from './viewer'

  interface Props {
    entry: ProteinEntry
    /** Høyden på 3D-flaten i piksler. */
    height?: number
    /** Overskriftsnivået for proteinnavnet, så kortet passer inn der det står. */
    heading?: 'h2' | 'h3' | 'h4'
  }

  let { entry, height = 360, heading = 'h4' }: Props = $props()

  type Phase = 'idle' | 'loading' | 'ready' | 'error'

  const REPRESENTATIONS: readonly Representation[] = ['cartoon', 'surface']
  const COLORINGS: readonly Coloring[] = ['chain', 'secondary-structure']

  let phase = $state<Phase>('idle')
  let chosenSource = $state<ModelSource | null>(null)
  let representation = $state<Representation>('cartoon')
  let coloring = $state<Coloring>('chain')
  let ligandsVisible = $state(true)
  let errorKind = $state<LoadErrorKind | null>(null)
  let info = $state<ViewerModelInfo | null>(null)
  let meanPlddt = $state<number | undefined>(undefined)
  let hoverLabel = $state<string | null>(null)
  /** `ligand:GLC` eller `highlight:active-site`: det som er zoomet inn på nå. */
  let focused = $state<string | null>(null)
  let drawing = $state(false)
  let maximized = $state(false)
  let nativeFullscreen = $state(false)

  let root = $state<HTMLElement>()
  let frame = $state<HTMLDivElement>()
  let host = $state<HTMLDivElement>()

  // Visningen og hentingen er ikke reaktive: de styres av funksjonene under.
  let viewer: ProteinViewerHandle | null = null
  let abort: AbortController | null = null
  let slot: symbol | null = null
  /** Teller opp hver gang visningen åpnes eller lukkes, så gamle svar kan forkastes. */
  let run = 0

  const sources = $derived(availableSources(entry))
  const source = $derived<ModelSource>(
    chosenSource && sources.includes(chosenSource) ? chosenSource : (sources[0] ?? 'pdb'),
  )
  const facts = $derived(modelFacts(entry, source))
  const link = $derived(sourceLink(entry, source))
  const credit = $derived(SOURCE_CREDITS[source])
  const title = $derived(fullName(entry.name))
  // Ligander og uthevinger viser til PDB-oppføringen. En AlphaFold-modell har ingen.
  const ligands = $derived(source === 'pdb' ? entry.ligands : [])
  const highlights = $derived(source === 'pdb' ? entry.highlights : [])
  const isFullscreen = $derived(maximized || nativeFullscreen)
  const stageLabel = $derived(
    `3D-struktur av ${entry.name.nb}. Piltastene dreier, pluss og minus zoomer, 0 nullstiller.`,
  )

  // Brukes bare hvis fargene ikke lar seg lese fra stilarket (lyse verdier fra app.css).
  const FALLBACK_COLORS: ViewerColors = {
    background: 0xf6f5f1,
    highlight: 0xf2a900,
    helix: 0x5b4a9e,
    sheet: 0x24594a,
    coil: 0x9aa1a9,
  }

  /** Leser fargene fra temaet via skjulte prøveelementer, der tokenene er regnet ut til rgb. */
  function readColors(): ViewerColors {
    const out = { ...FALLBACK_COLORS }
    if (!root) return out
    for (const key of Object.keys(out) as (keyof ViewerColors)[]) {
      const probe = root.querySelector<HTMLElement>(`[data-probe="${key}"]`)
      const parsed = probe ? parseCssColor(getComputedStyle(probe).color) : null
      if (parsed !== null) out[key] = parsed
    }
    return out
  }

  let legend = $state<ViewerColors>(FALLBACK_COLORS)

  function teardown(): void {
    abort?.abort()
    abort = null
    viewer?.dispose()
    viewer = null
    if (slot) {
      viewerSlots.release(slot)
      slot = null
    }
    if (typeof document !== 'undefined' && frame && document.fullscreenElement === frame) {
      void document.exitFullscreen().catch(() => {})
    }
    maximized = false
  }

  /** Tilbake til kortet uten 3D. Frigjør WebGL-konteksten. */
  function close(): void {
    run += 1
    teardown()
    phase = 'idle'
    info = null
    errorKind = null
    hoverLabel = null
    focused = null
    drawing = false
  }

  async function open(): Promise<void> {
    teardown()
    const generation = (run += 1)
    const wanted = source
    phase = 'loading'
    errorKind = null
    info = null
    hoverLabel = null
    focused = null
    meanPlddt = undefined
    // Er to andre visninger åpne, lukkes den eldste.
    slot = viewerSlots.claim(close)
    abort = new AbortController()

    try {
      await tick()
      const [module, model] = await Promise.all([
        import('./viewer'),
        fetchModel(entry, wanted, {
          fetch: (input, init) => window.fetch(input, init),
          online: navigator.onLine,
          signal: abort.signal,
        }),
      ])
      if (generation !== run || !host) return

      const colors = readColors()
      legend = colors
      const created = await module.createViewer(host, colors)
      if (generation !== run) {
        created.dispose()
        return
      }
      viewer = created
      created.onHover((label) => {
        hoverLabel = label
      })

      const loaded = await created.load({
        data: model.data,
        label: model.label,
        assembly: wanted === 'pdb' ? entry.pdb?.assembly : undefined,
        ligands: wanted === 'pdb' ? entry.ligands.map((ligand) => ligand.comp) : [],
        highlights: wanted === 'pdb' ? entry.highlights : [],
        representation,
        coloring,
        ligandsVisible,
      })
      if (generation !== run) return
      info = loaded
      meanPlddt = model.alphafold?.meanPlddt
      phase = 'ready'
    } catch (error) {
      if (generation !== run || isAbort(error)) return
      teardown()
      errorKind = classifyLoadError(error, navigator.onLine)
      phase = 'error'
    }
  }

  async function redraw(change: (v: ProteinViewerHandle) => Promise<void>): Promise<void> {
    if (!viewer || phase !== 'ready') return
    const generation = run
    drawing = true
    try {
      await change(viewer)
    } finally {
      if (generation === run) drawing = false
    }
  }

  function setRepresentation(next: Representation): void {
    if (representation === next) return
    representation = next
    // Et nærbilde inne i en overflate viser bare et grått snitt gjennom den. Overflaten er
    // til for helheten, så visningen zoomer ut igjen.
    const leaveCloseUp = next === 'surface' && focused !== null
    if (leaveCloseUp) focused = null
    void redraw(async (v) => {
      await v.setRepresentation(next)
      if (leaveCloseUp) await v.resetView()
    })
  }

  /** Nærbilder tegnes alltid som bånd: en ligand eller aminosyre synes ikke inne i en overflate. */
  async function cartoonForCloseUp(v: ProteinViewerHandle): Promise<void> {
    if (representation !== 'surface') return
    representation = 'cartoon'
    await v.setRepresentation('cartoon')
  }

  function setColoring(next: Coloring): void {
    if (coloring === next) return
    coloring = next
    void redraw((v) => v.setColoring(next))
  }

  function toggleLigands(): void {
    ligandsVisible = !ligandsVisible
    const visible = ligandsVisible
    void redraw((v) => v.setLigandsVisible(visible))
  }

  function setSource(next: ModelSource): void {
    if (source === next) return
    chosenSource = next
    if (phase !== 'idle') void open()
  }

  function focusLigand(comp: string): void {
    void redraw(async (v) => {
      await cartoonForCloseUp(v)
      if (await v.focusLigand(comp)) focused = `ligand:${comp}`
    })
  }

  function focusHighlight(id: string): void {
    void redraw(async (v) => {
      await cartoonForCloseUp(v)
      if (await v.focusHighlight(id)) focused = `highlight:${id}`
    })
  }

  function resetView(): void {
    focused = null
    void redraw((v) => v.resetView())
  }

  function onKeydown(event: KeyboardEvent): void {
    if (phase !== 'ready' || event.altKey || event.ctrlKey || event.metaKey) return
    const action = cameraKeyAction(event.key)
    if (!action) return
    event.preventDefault()
    viewer?.moveCamera(action)
    if (action.kind === 'reset') focused = null
  }

  /**
   * Escape lukker reservefullskjermen (den som fyller vinduet), uansett hvilken knapp i
   * visningen som har fokus. Tastetrykket stoppes her, så det ikke også lukker detaljpanelet.
   */
  function onFrameKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !maximized) return
    event.preventDefault()
    event.stopPropagation()
    maximized = false
  }

  async function toggleFullscreen(): Promise<void> {
    if (!frame) return
    if (document.fullscreenElement === frame) {
      await document.exitFullscreen().catch(() => {})
      return
    }
    if (maximized) {
      maximized = false
      return
    }
    // iPhone kan ikke vise et vilkårlig element i fullskjerm. Da fyller visningen vinduet.
    if (typeof frame.requestFullscreen === 'function') {
      try {
        await frame.requestFullscreen()
        return
      } catch {
        // Nettleseren sa nei. Fyll vinduet i stedet.
      }
    }
    maximized = true
  }

  function onFullscreenChange(): void {
    nativeFullscreen = document.fullscreenElement === frame
  }

  // Nytt protein i samme kort: lukk visningen, så feil struktur aldri blir stående.
  $effect(() => {
    void entry.id
    return () => untrack(close)
  })

  // Temaet byttet: flytt fargene over i 3D-visningen når stilarket har fått virke.
  $effect(() => {
    void theme.resolved
    if (phase !== 'ready') return
    const id = requestAnimationFrame(() => {
      const colors = readColors()
      legend = colors
      void viewer?.setColors(colors)
    })
    return () => cancelAnimationFrame(id)
  })

  // 3D-flaten skal følge størrelsen på elementet, også i fullskjerm.
  $effect(() => {
    if (!host || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => viewer?.resize())
    observer.observe(host)
    return () => observer.disconnect()
  })

  onDestroy(() => {
    run += 1
    teardown()
  })
</script>

<svelte:document onfullscreenchange={onFullscreenChange} />

<article
  class="pv"
  bind:this={root}
  data-protein={entry.id}
  data-phase={phase}
  data-source={source}
  data-atoms={info?.atoms}
  data-chains={info?.polymerChains}
>
  <span class="pv-probes" aria-hidden="true">
    <span data-probe="background"></span>
    <span data-probe="highlight"></span>
    <span data-probe="helix"></span>
    <span data-probe="sheet"></span>
    <span data-probe="coil"></span>
  </span>

  <header class="pv-head">
    <svelte:element this={heading} class="pv-name">{title}</svelte:element>
    {#if entry.review.status === 'checked'}
      <span class="badge badge-checked">sjekket</span>
    {:else}
      <span class="badge badge-draft">utkast</span>
    {/if}
  </header>

  <p class="pv-facts">
    {#if link}
      <span class="pv-id">{source === 'pdb' ? 'PDB' : 'AlphaFold'} {link.id}</span>
    {/if}
    {#each facts as fact, i (i)}
      <span>{fact}</span>
    {/each}
  </p>

  <p class="pv-caption">{entry.caption}</p>

  {#if sources.length > 1}
    <div class="pv-row" role="group" aria-label="Kilde">
      <span class="pv-row-label">Kilde</span>
      <button
        type="button"
        class="pv-chip"
        aria-pressed={source === 'pdb'}
        onclick={() => setSource('pdb')}
      >
        Målt (PDB)
      </button>
      <button
        type="button"
        class="pv-chip"
        aria-pressed={source === 'alphafold'}
        onclick={() => setSource('alphafold')}
      >
        Forutsagt (AlphaFold)
      </button>
    </div>
  {/if}

  {#if phase === 'idle'}
    <div class="pv-stage pv-placeholder" style:height="{Math.min(height, 200)}px">
      <button type="button" class="pv-start" onclick={open}>Vis 3D-struktur</button>
      <p class="pv-privacy">
        Koordinatene hentes fra {credit.database} når du trykker. Første gang lastes også selve 3D-visningen
        ned (ca. 1 MB).
      </p>
    </div>
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="pv-frame" class:pv-max={maximized} bind:this={frame} onkeydown={onFrameKeydown}>
      <div class="pv-toolbar">
        <div class="pv-group" role="group" aria-label="Visning">
          {#each REPRESENTATIONS as option (option)}
            <button
              type="button"
              class="pv-chip"
              aria-pressed={representation === option}
              disabled={phase !== 'ready'}
              onclick={() => setRepresentation(option)}
            >
              {REPRESENTATION_LABELS[option]}
            </button>
          {/each}
        </div>
        <div class="pv-group" role="group" aria-label="Farge etter">
          <span class="pv-row-label">Farge</span>
          {#each COLORINGS as option (option)}
            <button
              type="button"
              class="pv-chip"
              aria-pressed={coloring === option}
              disabled={phase !== 'ready'}
              onclick={() => setColoring(option)}
            >
              {COLORING_LABELS[option]}
            </button>
          {/each}
        </div>
        {#if info?.hasLigands}
          <button
            type="button"
            class="pv-chip"
            aria-pressed={ligandsVisible}
            disabled={phase !== 'ready'}
            onclick={toggleLigands}
          >
            Ligander
          </button>
        {/if}
        <span class="pv-spacer"></span>
        <button type="button" class="pv-chip" disabled={phase !== 'ready'} onclick={resetView}>
          Nullstill
        </button>
        <button
          type="button"
          class="pv-chip"
          aria-pressed={isFullscreen}
          disabled={phase !== 'ready'}
          onclick={toggleFullscreen}
        >
          {isFullscreen ? 'Lukk fullskjerm' : 'Fullskjerm'}
        </button>
        <button type="button" class="pv-chip" onclick={close}>Lukk 3D</button>
      </div>

      <!--
        Flaten kan styres med tastatur. role="application" sier til skjermlesere at
        piltastene går til visningen, og aria-label forklarer tastene.
      -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div
        class="pv-stage"
        style:height="{height}px"
        role="application"
        tabindex="0"
        aria-label={stageLabel}
        aria-busy={phase === 'loading' || drawing}
        onkeydown={onKeydown}
      >
        <div class="pv-canvas" bind:this={host}></div>

        {#if phase === 'loading'}
          <p class="pv-overlay" role="status">Henter og tegner strukturen …</p>
        {:else if phase === 'error' && errorKind}
          <div class="pv-overlay pv-error" role="alert">
            <p>{LOAD_ERROR_TEXT[errorKind]}</p>
            <p class="pv-error-actions">
              <button type="button" class="pv-start" onclick={open}>Prøv igjen</button>
              {#if link}
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  Åpne {link.id} hos {credit.database}
                </a>
              {/if}
            </p>
          </div>
        {:else if drawing}
          <p class="pv-overlay pv-overlay-corner" role="status">Tegner …</p>
        {/if}
      </div>

      <p class="pv-status" aria-live="polite">
        {#if hoverLabel}
          <span class="pv-hover">{hoverLabel}</span>
        {:else if info}
          <span>
            {formatCount(info.atoms)} atomer · {formatCount(info.polymerChains)}
            {info.polymerChains === 1 ? 'kjede' : 'kjeder'} · {formatCount(info.polymerResidues)} aminosyrer
          </span>
          <span class="pv-hint">Dra for å dreie, rull eller knip for å zoome.</span>
        {:else}
          <span>&nbsp;</span>
        {/if}
      </p>

      {#if phase === 'ready' && coloring === 'secondary-structure'}
        <ul class="pv-legend" aria-label="Fargeforklaring">
          <li><span class="pv-swatch" style:background={hexColor(legend.helix)}></span>α-heliks</li>
          <li><span class="pv-swatch" style:background={hexColor(legend.sheet)}></span>β-flak</li>
          <li><span class="pv-swatch" style:background={hexColor(legend.coil)}></span>annet</li>
        </ul>
      {/if}

      {#if phase === 'ready' && source === 'alphafold'}
        <p class="pv-note">
          Dette er en forutsagt modell av én kjede, uten ligander og uten eventuelle andre kjeder.
          Den er ikke målt.
          {#if meanPlddt !== undefined}
            Gjennomsnittlig pLDDT (modellens egen sikkerhet, 0–100) er
            {formatDecimal(meanPlddt)} ifølge AlphaFold DB.
          {/if}
        </p>
      {/if}

      {#if phase === 'ready' && (ligands.length > 0 || highlights.length > 0)}
        <div class="pv-finder">
          <p class="pv-row-label">Finn i strukturen</p>
          <ul>
            {#each highlights as highlight (highlight.id)}
              {@const found = (info?.highlightResidues[highlight.id] ?? 0) > 0}
              <li>
                <button
                  type="button"
                  class="pv-chip"
                  aria-pressed={focused === `highlight:${highlight.id}`}
                  disabled={!found}
                  onclick={() => focusHighlight(highlight.id)}
                >
                  {highlight.label}
                </button>
                {#if !found}<span class="pv-missing">finnes ikke i modellen</span>{/if}
                {#if highlight.note && focused === `highlight:${highlight.id}`}
                  <span class="pv-finder-note">{highlight.note}</span>
                {/if}
              </li>
            {/each}
            {#each ligands as ligand (ligand.comp)}
              {@const found = (info?.ligandAtoms[ligand.comp] ?? 0) > 0}
              <li>
                <button
                  type="button"
                  class="pv-chip"
                  aria-pressed={focused === `ligand:${ligand.comp}`}
                  disabled={!found || !ligandsVisible}
                  onclick={() => focusLigand(ligand.comp)}
                >
                  {fullName(ligand.name)}
                </button>
                <span class="pv-role">{LIGAND_ROLE_LABELS[ligand.role]}</span>
                {#if !found}<span class="pv-missing">finnes ikke i modellen</span>{/if}
                {#if ligand.note && focused === `ligand:${ligand.comp}`}
                  <span class="pv-finder-note">{ligand.note}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  {/if}

  <details class="pv-details">
    <summary>Om strukturen</summary>
    <dl>
      {#each entry.components as component, i (i)}
        <dt>{component.label}</dt>
        <dd>
          {#if component.gene}gen {component.gene}{/if}
          {#if component.uniprot}
            · UniProt
            <a href={uniprotEntryUrl(component.uniprot)} target="_blank" rel="noopener noreferrer">
              {component.uniprot}
            </a>
          {/if}
          {#if source === 'pdb'}
            · {component.chains.length === 1 ? 'kjede' : 'kjeder'}
            {chainsLabel(component.chains)}
          {/if}
        </dd>
      {/each}
    </dl>
    {#if source === 'pdb' && entry.pdb?.note}<p>{entry.pdb.note}</p>{/if}
    {#if entry.review.note}<p class="pv-review">
        <strong>Merknad:</strong>
        {entry.review.note}
      </p>{/if}
  </details>

  <p class="pv-credit">
    Kilde:
    {#if link}
      <a href={link.url} target="_blank" rel="noopener noreferrer">{credit.database}, {link.id}</a>
    {:else}
      {credit.database}
    {/if}
    · lisens
    <a href={credit.licenceUrl} target="_blank" rel="noopener noreferrer">{credit.licence}</a>
    · tegnet med Mol*
  </p>
</article>

<style>
  .pv {
    /*
     * Fargene 3D-visningen bruker. Leses av komponenten og sendes til Mol*. De er lånt
     * fra tokenene i app.css, så de følger temaet uten egne lyse og mørke verdier her.
     */
    --pv-stage: var(--bg);
    --pv-helix: var(--cofactor-redox);
    --pv-sheet: var(--enzyme);
    --pv-coil: var(--port);

    display: grid;
    gap: var(--space-2);
    min-width: 0;
    color: var(--text);
  }

  .pv-probes {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
    visibility: hidden;
  }

  [data-probe='background'] {
    color: var(--pv-stage);
  }

  [data-probe='highlight'] {
    color: var(--structure-highlight);
  }

  [data-probe='helix'] {
    color: var(--pv-helix);
  }

  [data-probe='sheet'] {
    color: var(--pv-sheet);
  }

  [data-probe='coil'] {
    color: var(--pv-coil);
  }

  .pv-head {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5) var(--space-2);
    align-items: baseline;
  }

  .pv-name {
    margin: 0;
    font-size: var(--fs-base);
    font-weight: var(--weight-semibold);
    line-height: var(--lh-base);
    letter-spacing: 0;
    text-transform: none;
    color: var(--text);
    overflow-wrap: anywhere;
  }

  .pv-facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-0-5) var(--space-2);
    margin: 0;
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .pv-facts span + span::before {
    content: '·';
    margin-right: var(--space-2);
  }

  .pv-id {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }

  .pv-caption {
    margin: 0;
    max-width: 70ch;
  }

  .pv-row,
  .pv-group {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    align-items: center;
  }

  .pv-row-label {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .pv-chip {
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-full);
    background: var(--surface);
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    cursor: pointer;
  }

  .pv-chip:hover:not(:disabled):not([aria-pressed='true']) {
    background: var(--surface-2);
  }

  .pv-chip[aria-pressed='true']:hover:not(:disabled) {
    filter: brightness(1.1);
  }

  /* Valgt knapp har både fylt bakgrunn og hake, så valget ikke bare vises med farge. */
  .pv-chip[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-contrast);
  }

  .pv-chip[aria-pressed='true']::before {
    content: '✓ ';
  }

  .pv-chip:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .pv-frame {
    display: grid;
    gap: var(--space-1-5);
    min-width: 0;
  }

  .pv-frame:fullscreen,
  .pv-max {
    grid-template-rows: auto 1fr auto;
    align-content: stretch;
    padding: var(--space-3);
    background: var(--surface);
    overflow: auto;
  }

  .pv-max {
    position: fixed;
    inset: 0;
    z-index: 1000;
  }

  .pv-frame:fullscreen .pv-stage,
  .pv-max .pv-stage {
    height: auto !important;
    min-height: 40vh;
  }

  .pv-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    align-items: center;
  }

  .pv-spacer {
    flex: 1;
  }

  .pv-stage {
    position: relative;
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--pv-stage);
    overflow: hidden;
  }

  .pv-canvas {
    position: absolute;
    inset: 0;
  }

  .pv-placeholder {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-3);
    border-style: dashed;
    text-align: center;
  }

  .pv-start {
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--accent);
    border-radius: var(--radius-md);
    background: var(--accent);
    color: var(--accent-contrast);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .pv-start:hover {
    filter: brightness(1.1);
  }

  .pv-privacy {
    margin: 0;
    max-width: 44ch;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .pv-overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    margin: 0;
    padding: var(--space-4);
    background: color-mix(in srgb, var(--pv-stage) 85%, transparent);
    color: var(--text);
    text-align: center;
  }

  .pv-overlay-corner {
    inset: auto 0.5rem 0.5rem auto;
    padding: var(--space-0-5) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-full);
    background: var(--surface);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .pv-error {
    gap: var(--space-2);
    background: var(--problem-bg);
    color: var(--problem-text);
  }

  .pv-error p {
    margin: 0;
    max-width: 52ch;
  }

  .pv-error-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    justify-content: center;
  }

  .pv-error a {
    color: inherit;
  }

  .pv-status {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-0-5) var(--space-3);
    justify-content: space-between;
    min-height: 1.3em;
    margin: 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .pv-hover {
    color: var(--text);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .pv-legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .pv-legend li {
    display: inline-flex;
    gap: var(--space-1-5);
    align-items: center;
    margin: 0;
  }

  .pv-swatch {
    width: 0.9rem;
    height: 0.9rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }

  .pv-note {
    margin: 0;
    padding: var(--space-1-5) var(--space-2);
    border: 1px dashed var(--draft-border);
    border-radius: var(--radius-md);
    background: var(--draft-bg);
    color: var(--draft-text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .pv-finder ul {
    display: grid;
    gap: var(--space-1);
    margin: var(--space-1) 0 0;
    padding: 0;
    list-style: none;
  }

  .pv-finder li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    align-items: baseline;
    margin: 0;
  }

  .pv-role,
  .pv-missing {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .pv-finder-note {
    flex-basis: 100%;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .pv-details {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .pv-details summary {
    color: var(--text-muted);
    cursor: pointer;
  }

  .pv-details dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-0-5) var(--space-3);
    margin: var(--space-1-5) 0;
  }

  .pv-details dt {
    font-weight: var(--weight-semibold);
  }

  .pv-details dd {
    margin: 0;
    color: var(--text-muted);
  }

  .pv-details p {
    margin: var(--space-1-5) 0 0;
    max-width: 75ch;
  }

  .pv-credit {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }
</style>
