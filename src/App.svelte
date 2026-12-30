<script lang="ts">
  import { untrack } from 'svelte'
  import { hasContent, reviewCounts, sheetPathways } from './model/graph'
  import { loadGraph } from './model/load'
  import { errorsOf, formatProblem } from './model/problem'
  // Øvingen går på kartet (SPEC §2.0): «Kart» står som valgt mens den går, og et bytte av
  // visning setter den på pause.
  import { practice } from './quiz/practice.svelte'
  import { app } from './store/app.svelte'
  import { formatRoute, TISSUE_PRACTICE } from './store/route'
  import { loadExam } from './exam/load'
  import { EXAM_PAGE } from './exam/text'
  import { loadTissues } from './tissue/load'
  import LightView from './views/LightView.svelte'
  import KineticsView from './views/KineticsView.svelte'
  import MapView from './views/MapView.svelte'
  import ExamView from './views/ExamView.svelte'
  import QuizView from './views/QuizView.svelte'
  import { OV_PAGE } from './quiz/practiceText'
  import TissueView from './views/TissueView.svelte'
  import SheetView from './views/SheetView.svelte'
  import ThemeSwitch from './views/ThemeSwitch.svelte'

  // Innholdet er statisk: det leses og valideres én gang når appen starter.
  const { graph, problems } = loadGraph()
  const counts = reviewCounts(graph)
  const errorCount = errorsOf(problems).length
  // Aktive veier står først, så veier som er skrevet men ikke tegnet på kartet (drafted).
  const firstPathway = sheetPathways(graph)[0]?.id ?? null

  /** Sant når veien finnes og har innhold (status active eller drafted), altså et baneark. */
  function hasSheet(id: string | null): id is string {
    const pathway = id ? graph.pathways.get(id) : undefined
    return !!pathway && hasContent(pathway)
  }

  // Banearket viser veien i URL-en hvis den finnes og har innhold, ellers første vei.
  const sheetPathwayId = $derived.by(() => {
    if (app.route.view !== 'sheet') return null
    const wanted = app.route.pathway
    if (hasSheet(wanted)) return wanted
    return firstPathway
  })

  // Lenken til kartet beholder en valgt reaksjon, så den ikke mistes når man bytter visning.
  // Under en økt (også på pause) og mens en øktmaske står, peker den til #/kart: reaksjons-
  // id-en er ofte det engelske enzymnavnet og ville røpe svaret (SPEC §2.0).
  const mapHref = $derived(
    formatRoute({
      view: 'map',
      reaction:
        app.selected?.kind === 'reaction' && practice.session === null && app.mask === null
          ? app.selected.id
          : null,
    }),
  )

  // Lenken til banearket går til veien som ble vist sist.
  const sheetHref = $derived(
    formatRoute({
      view: 'sheet',
      pathway: hasSheet(app.sheetPathway) ? app.sheetPathway : null,
    }),
  )

  // En økt i kartet settes på pause når man forlater kartet (Baneark, Kinetikk, Øv): masken
  // følger kartet, og merket «Fortsett øvingen →» står når man kommer tilbake.
  let lastView = untrack(() => app.route.view)
  $effect(() => {
    const view = app.route.view
    untrack(() => {
      if (lastView === 'map' && view !== 'map' && practice.active) practice.pause()
      lastView = view
    })
  })

  /** «Oppslag» samler banearket, kinetikken og vevet, med egne faner under topplinjen. */
  const lookup = $derived(['sheet', 'kinetics', 'tissue'].includes(app.route.view))

  /** «Fremgang» er valgt både på oversikten og i eksamensøvingen under den. */
  const ovActive = $derived(app.route.view === 'quiz' || app.route.view === 'exam')

  // Lenker som ikke fører noe sted, skal si fra i stedet for å vise noe annet uten forklaring.
  const notice = $derived.by(() => {
    const route = app.route
    if (route.view === 'map') {
      const id = route.invalid ?? route.reaction
      return id && !graph.reactions.has(id) ? `Fant ingen reaksjon med id «${id}».` : null
    }
    if (route.view === 'light') {
      const id = route.invalid ?? route.place
      const known = loadExam().content.places?.places.some((place) => place.id === `place-${id}`)
      return id === null || known ? null : `Fant ikke stedet «${id}» i Lyset. Viser hele cellen.`
    }
    if (route.view === 'kinetics') {
      return route.invalid ? `Fant ingen fane «${route.invalid}» i Kinetikk. Viser øvelsene.` : null
    }
    if (route.view === 'tissue') {
      const id = route.invalid ?? route.page
      if (id === null || id === TISSUE_PRACTICE) return null
      const found = loadTissues().tissues.some((t) => t.entries.some((entry) => entry.id === id))
      return found ? null : `Fant ingen side «${id}» i Vev. Viser oversikten.`
    }
    if (route.view === 'exam') {
      const id = route.invalid ?? route.only
      const { groups, topics } = loadExam().content.profile
      if (id === null || topics.has(id) || groups.some((group) => group.id === id)) return null
      return EXAM_PAGE.unknown(id)
    }
    if (route.view === 'quiz') {
      if (route.moved && route.moved !== 'oversikt') return OV_PAGE.moved(route.moved)
      return route.invalid ? `Fant ingen side «${route.invalid}» i Øv. Viser oversikten.` : null
    }
    const id = route.invalid ?? route.pathway
    if (!id) return null
    const pathway = graph.pathways.get(id)
    if (pathway && hasContent(pathway)) return null
    const shown = sheetPathwayId ? graph.pathways.get(sheetPathwayId)?.name.nb : undefined
    const instead = shown ? ` Viser ${shown} i stedet.` : ''
    return pathway
      ? `Veien «${pathway.name.nb}» er planlagt, men ikke bygget ennå.${instead}`
      : `Fant ingen vei med id «${id}».${instead}`
  })
</script>

<div class="app" class:night={app.route.view === 'light'}>
  <header class="topbar">
    <a class="brand" href="#/lyset">Metabolismekart</a>

    <nav aria-label="Visning">
      <a href="#/lyset" aria-current={app.route.view === 'light' ? 'page' : undefined}>Lyset</a>
      <a href={mapHref} aria-current={app.route.view === 'map' ? 'page' : undefined}>Kart</a>
      <a href={sheetHref} aria-current={lookup ? 'page' : undefined}>Oppslag</a>
      <a href="#/ov" aria-current={ovActive ? 'page' : undefined}>Fremgang</a>
    </nav>

    <p
      class="review"
      title="Kontrollstatus for innholdet. Utkast er ikke kontrollert mot kilde ennå."
    >
      <span class="badge badge-draft">Utkast {counts.draft}</span>
      <span class="badge badge-checked">Sjekket {counts.checked}</span>
    </p>

    <ThemeSwitch />
  </header>

  {#if lookup}
    <nav class="lookup" aria-label="Oppslag">
      <a href={sheetHref} aria-current={app.route.view === 'sheet' ? 'page' : undefined}>Baneark</a>
      <a href="#/kinetikk" aria-current={app.route.view === 'kinetics' ? 'page' : undefined}>
        Kinetikk
      </a>
      <a href="#/vev" aria-current={app.route.view === 'tissue' ? 'page' : undefined}>Vev</a>
    </nav>
  {/if}

  {#if problems.length > 0}
    <details class="problems">
      <summary>
        {#if errorCount > 0}
          {errorCount} feil i innholdet
          {#if problems.length > errorCount}
            og {problems.length - errorCount} advarsler
          {/if}
        {:else}
          {problems.length} advarsler i innholdet
        {/if}
      </summary>
      <ul>
        {#each problems as p, i (i)}
          <li>{formatProblem(p)}</li>
        {/each}
      </ul>
    </details>
  {/if}

  {#if notice}
    <p class="notice" role="status">{notice}</p>
  {/if}

  <main class="view">
    {#if app.route.view === 'light'}
      <LightView {graph} place={app.route.place} />
    {:else if app.route.view === 'sheet'}
      <SheetView {graph} pathwayId={sheetPathwayId} />
    {:else if app.route.view === 'kinetics'}
      <KineticsView {graph} tab={app.route.tab} />
    {:else if app.route.view === 'tissue'}
      <TissueView {graph} page={app.route.page} />
    {:else if app.route.view === 'exam'}
      <ExamView {graph} only={app.route.only} />
    {:else if app.route.view === 'quiz'}
      <QuizView {graph} />
    {:else}
      <MapView {graph} />
    {/if}
  </main>
</div>

<style>
  .app {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto auto minmax(0, 1fr);
    height: 100%;
    /* Sikkerhetsnett: ingenting skal kunne gjøre siden bredere enn vinduet. */
    overflow-x: hidden;
  }

  /* «Lyset» er alltid mørkt, med topplinjen. */
  .night {
    color-scheme: dark;
    color: var(--text);
  }

  .topbar {
    grid-row: 1;
    display: flex;
    align-items: center;
    gap: 1.25rem;
    min-height: var(--topbar-height);
    padding: 0 var(--space-4);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }

  /* Navnet på appen i tittelskriften, som titlene i panelene. */
  .brand {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    font-weight: var(--weight-semibold);
    color: var(--text);
    text-decoration: none;
    white-space: nowrap;
  }

  nav {
    display: flex;
    flex-shrink: 0;
    gap: var(--space-1);
  }

  nav a {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-md);
    color: var(--text-muted);
    text-decoration: none;
    font-weight: var(--weight-regular);
  }

  .lookup {
    grid-row: 2;
    padding: var(--space-1) var(--space-3);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }

  nav a:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  nav a[aria-current='page'] {
    background: var(--surface-2);
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  /*
   * Kontrollstatusen viker før noe annet i topplinjen. Et merke som ikke får plass, brytes
   * ned på en linje som ikke vises, slik at temavelgeren aldri skyves ut av vinduet.
   */
  .review {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-4) var(--space-1-5);
    min-width: 0;
    max-height: 1.5rem;
    margin: 0 0 0 auto;
    overflow: hidden;
  }

  /* Temavelgeren står tett inntil kontrollstatusen, ytterst til høyre. */
  .review + :global(*) {
    margin-left: -0.5rem;
  }

  /* Smalt vindu: navnet på siden viker for visningsvelgeren, kontrollstatusen og temavelgeren. */
  @media (max-width: 40rem) {
    .brand {
      display: none;
    }
  }

  /* Telefon: tettere, og temavelgeren blir én knapp (se ThemeSwitch.svelte). */
  @media (max-width: 30rem) {
    .review + :global(*) {
      margin-left: 0;
    }

    .topbar {
      gap: var(--space-2);
      padding: 0 var(--space-2);
    }

    nav a {
      padding: var(--space-1) var(--space-2);
    }
  }

  /*
   * Telefon: med fem visninger er det ikke plass til kontrollstatusen, og et
   * halvt merke er verre enn ingen. Hver visning viser sin egen status i hodet. Elementet
   * beholdes (uten høyde), så det fortsatt skyver temavelgeren ut til høyre.
   */
  @media (max-width: 30rem) {
    .review {
      max-height: 0;
    }
  }

  .problems {
    grid-row: 3;
    max-height: 40vh;
    overflow: auto;
    padding: var(--space-1-5) var(--space-4);
    background: var(--problem-bg);
    color: var(--problem-text);
    border-bottom: 1px solid var(--problem-border);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .problems summary {
    cursor: pointer;
    font-weight: var(--weight-semibold);
  }

  .problems ul {
    margin: var(--space-1-5) 0 var(--space-1);
    padding-left: 1.2rem;
    font-family: var(--font-code);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .notice {
    grid-row: 4;
    margin: 0;
    padding: var(--space-1-5) var(--space-4);
    background: var(--surface-2);
    border-bottom: 1px solid var(--border);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .view {
    grid-row: 5;
    position: relative;
    min-height: 0;
    overflow: auto;
  }
</style>
