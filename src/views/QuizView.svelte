<!--
  Øv: eksamenstrening utenfor kartet. Fem faner:

    Oversikt       «Hvor står jeg?», dagsmål, milepæler, sikkerhetskopi
    Forklar kort   håndskrevne spørsmål i eksamensform, selvrettet mot stikkordliste
    Hva skjer når  regulering: gitt et hormon eller et konsentrasjonsforhold
    Knutepunkter   veier inn til og ut fra et stoff
    Kort           repetisjonskort med spredt repetisjon («Dagens økt»)

  Kartquizen er en modus på kartet og startes fra oversikten.

  Props
    graph  det lastede innholdet
    tab    fanen som vises, fra adressen (#/ov/<fane>)

  Spørsmålene kommer fra content/questions/ (src/quiz/load.ts). Alt annet lages av
  innholdet til kartet (src/quiz/catalog.ts). Alt er utkast til det er kontrollert.

  Telefon: hodet er én linje, fanene ruller sidelengs, og utvalget (pensum og område)
  ligger bak knappen «Utvalg», slik at oppgaven begynner høyt på skjermen.

  Pensumvalget («Til og med moduluke N») er lagret sammen med fremdriften. Ukene og hva
  som hører til dem, er de samme som i «Moduluke» på kartet og i banearket, og ved valget
  står en lenke som viser det på kartet, og en knapp som tar over kartets valg når det er
  et annet (src/quiz/weekLink.ts).
-->
<script lang="ts">
  import type { Graph } from '../model/graph'
  import { formatProblem } from '../model/problem'
  import { areasUpTo, everythingDraft, loadCatalog } from '../quiz/catalog'
  import { loadQuiz } from '../quiz/load'
  import { quizProgress } from '../quiz/progress.svelte'
  import Cards from '../quiz/ui/Cards.svelte'
  import Explain from '../quiz/ui/Explain.svelte'
  import Hubs from '../quiz/ui/Hubs.svelte'
  import Overview from '../quiz/ui/Overview.svelte'
  import '../quiz/ui/quiz.css'
  import Regulation from '../quiz/ui/Regulation.svelte'
  import { mapHrefForPensum, pensumFromMapWeek, sameSelection } from '../quiz/weekLink'
  import { app } from '../store/app.svelte'
  import { formatRoute, QUIZ_TABS, type QuizTab } from '../store/route'

  interface Props {
    graph: Graph
    tab: QuizTab
  }

  let { graph, tab }: Props = $props()

  const catalog = loadCatalog()
  const { problems } = loadQuiz()

  const TAB_LABELS: Record<QuizTab, string> = {
    oversikt: 'Oversikt',
    forklar: 'Forklar kort',
    regulering: 'Hva skjer når',
    knutepunkter: 'Knutepunkter',
    kort: 'Kort',
  }

  const draftCount = catalog.questions.filter(
    (question) => question.review.status === 'draft',
  ).length
  const checkedCount = catalog.questions.length - draftCount
  // Er alt utkast, står det én gang øverst, og hver oppgave trenger ikke sitt eget merke.
  const chips = $derived(!everythingDraft(graph, catalog))

  /** Telefon: utvalget er skjult bak en knapp til det åpnes. */
  let filtersOpen = $state(false)

  // Telefon: fanene ruller sidelengs. Den valgte fanen skal alltid være synlig, og høyre
  // kant tones ut så lenge det står flere faner utenfor.
  let tabsBox = $state<HTMLElement>()
  let moreTabs = $state(false)

  function measureTabs(): void {
    const box = tabsBox
    moreTabs = !!box && box.scrollLeft + box.clientWidth < box.scrollWidth - 4
  }

  $effect(() => {
    void tab
    tabsBox
      ?.querySelector('a[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    measureTabs()
  })

  const settings = $derived(quizProgress.settings)

  function setWeek(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    const uptoWeek = value === '' ? null : Number(value)
    setPensum(uptoWeek)
  }

  function setPensum(uptoWeek: number | null): void {
    // Et valgt område som faller utenfor pensum, ville gitt et tomt utvalg uten forklaring.
    const keep =
      settings.area === null ||
      areasUpTo(catalog, uptoWeek).some((area) => area.id === settings.area)
    quizProgress.setSettings(keep ? { uptoWeek } : { uptoWeek, area: null })
  }

  // Koblingen til «Moduluke» på kartet og i banearket (src/quiz/weekLink.ts). Pensumvalget
  // her er lagret sammen med fremdriften, og ukevalget der står i adressen. De føres over
  // i hverandre bare når man ber om det.
  const mapWeek = $derived(app.week)
  const mapDiffers = $derived(mapWeek !== null && !sameSelection(mapWeek, settings.uptoWeek))
  /** Pensumvalget som svarer til det kartet viser, når det er et annet enn det som gjelder her. */
  const fromMap = $derived.by(() => {
    if (!mapWeek || !mapDiffers) return null
    const week = pensumFromMapWeek(mapWeek, catalog.weeks)
    return week !== null && week !== settings.uptoWeek ? week : null
  })

  function setArea(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    quizProgress.setSettings({ area: value === '' ? null : value })
  }

  // Et område uten oppgaver innenfor pensumfilteret kan ikke velges.
  const areaChoices = $derived(areasUpTo(catalog, settings.uptoWeek))
  const areaValue = $derived(
    areaChoices.some((area) => area.id === settings.area) ? (settings.area ?? '') : '',
  )

  /** Utvalget i én linje, til knappen på telefon: «til og med moduluke 14 · Glykolysen». */
  const selectionText = $derived.by(() => {
    const week = settings.uptoWeek === null ? 'alt pensum' : `til moduluke ${settings.uptoWeek}`
    const area = areaChoices.find((candidate) => candidate.id === areaValue)
    return `${week} · ${area ? area.name.nb : 'alle områder'}`
  })

  const storageNotice = $derived.by(() => {
    if (quizProgress.blocked === 'backup-failed') {
      return 'Fremdriften i nettleseren kunne ikke kopieres trygt før den ble skrevet over. Den røres ikke, og det du gjør nå, blir ikke lagret. Bruk «Eksporter» i oversikten for å ta vare på det du gjør.'
    }
    if (quizProgress.blocked === 'migration-failed') {
      return 'Fremdriften i nettleseren er fra en eldre versjon av siden og kunne ikke føres over trygt. Den røres ikke, og det du gjør nå, blir ikke lagret. Bruk «Eksporter» i oversikten for å ta vare på det du gjør.'
    }
    if (quizProgress.blocked === 'unreadable') {
      return 'Nettleseren lot ikke siden lese fremdriften. Den røres ikke, og det du gjør nå, blir ikke lagret. Last inn siden på nytt.'
    }
    if (quizProgress.readOnly) {
      return 'Fremdriften i nettleseren er lagret av en nyere versjon av siden. Den røres ikke, og det du gjør nå, blir ikke lagret.'
    }
    if (quizProgress.storageFailed) {
      return 'Nettleseren lar ikke siden lagre. Fremdriften gjelder bare til siden lukkes. Bruk «Eksporter» i oversikten for å ta vare på den.'
    }
    if (quizProgress.status === 'invalid') {
      return 'Den lagrede fremdriften kunne ikke leses, så den starter på nytt. Den gamle teksten er tatt vare på i nettleseren.'
    }
    if (quizProgress.status === 'repaired') {
      return 'Noen lagrede innføringer var ugyldige og er hoppet over. Resten av fremdriften er beholdt.'
    }
    return null
  })
</script>

<svelte:window onresize={measureTabs} />

<div class="quiz">
  <header class="head">
    <div class="title">
      <h1>Øv</h1>
      <p>
        <span class="lead">Eksamenstrening: forklar kort, forutsi regulering og repeter.</span>
        <span
          class="status"
          title="Kontrollstatus for spørsmålene i Øv. Utkast er ikke kontrollert mot kilde ennå. Tallene i topplinjen gjelder alt innholdet på siden."
        >
          <span class="status-label">Spørsmål:</span>
          <span class="badge badge-draft">Utkast {draftCount}</span>
          <span class="badge badge-checked">Sjekket {checkedCount}</span>
        </span>
      </p>
    </div>
    <nav
      class="tabs"
      class:more={moreTabs}
      aria-label="Deler av Øv"
      bind:this={tabsBox}
      onscroll={measureTabs}
    >
      {#each QUIZ_TABS as candidate (candidate)}
        <a
          href={formatRoute({ view: 'quiz', tab: candidate })}
          aria-current={candidate === tab ? 'page' : undefined}
        >
          {TAB_LABELS[candidate]}
        </a>
      {/each}
    </nav>
  </header>

  {#if problems.length > 0}
    <details class="problems">
      <summary>{problems.length} feil i innholdet til Øv</summary>
      <ul>
        {#each problems as problem, i (i)}
          <li>{formatProblem(problem)}</li>
        {/each}
      </ul>
    </details>
  {/if}

  {#if storageNotice}
    <p class="notice" role="status">{storageNotice}</p>
  {/if}

  <button
    type="button"
    class="filters-toggle"
    aria-expanded={filtersOpen}
    aria-controls="ov-filters"
    onclick={() => (filtersOpen = !filtersOpen)}
  >
    <span>Utvalg: <strong>{selectionText}</strong></span>
    <span aria-hidden="true">{filtersOpen ? '▴' : '▾'}</span>
  </button>

  <div
    id="ov-filters"
    class="filters"
    class:open={filtersOpen}
    class:on-overview={tab === 'oversikt'}
    role="group"
    aria-label="Utvalg"
  >
    <label>
      <span>Pensum</span>
      <select
        value={settings.uptoWeek === null ? '' : String(settings.uptoWeek)}
        onchange={setWeek}
      >
        <option value="">Alt som er lagt inn</option>
        {#each catalog.weeks as week (week)}
          <option value={String(week)}>Til og med moduluke {week}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>Område</span>
      <select value={areaValue} onchange={setArea}>
        <option value="">Alle områder</option>
        {#each areaChoices as area (area.id)}
          <option value={area.id}>{area.name.nb}</option>
        {/each}
      </select>
    </label>
    <p class="draft-note">
      <span class="badge badge-draft">Utkast</span>
      {#if chips}
        Spørsmål og stikkordlister er skrevet av en AI-assistent. Det som ikke er kontrollert mot
        kilde ennå, er merket «Utkast».
      {:else}
        Alt i Øv er utkast: spørsmål og stikkordlister er skrevet av en AI-assistent, og oppgavene
        og kortene lages av innhold som ikke er kontrollert mot kilde ennå.
      {/if}
    </p>
    <!--
      Koblingen til ukevalget på kartet står alltid på sin egen linje, også når den ikke har
      noe å tilby. Ellers ville resten av siden flyttet seg hver gang kartets valg endres.
    -->
    <p class="week-link">
      {#if settings.uptoWeek !== null}
        <a
          href={mapHrefForPensum(settings.uptoWeek)}
          title="Åpne kartet med alt til og med moduluke {settings.uptoWeek} markert"
        >
          Vis på kartet
        </a>
      {/if}
      {#if mapWeek && mapDiffers}
        <span>
          Kartet viser {mapWeek.mode === 'upto' ? 'til og med' : 'bare'} moduluke {mapWeek.week}.
        </span>
        {#if fromMap !== null}
          <button type="button" onclick={() => setPensum(fromMap)}>
            Øv til og med moduluke {fromMap}
          </button>
        {/if}
      {:else if settings.uptoWeek === null}
        <span>Kartet og banearket har sitt eget ukevalg («Moduluke»).</span>
      {/if}
    </p>
  </div>

  {#if tab === 'forklar'}
    <Explain {graph} {catalog} {chips} />
  {:else if tab === 'regulering'}
    <Regulation {catalog} {chips} />
  {:else if tab === 'knutepunkter'}
    <Hubs {catalog} {chips} />
  {:else if tab === 'kort'}
    <Cards {graph} {catalog} {chips} />
  {:else}
    <Overview {graph} {catalog} />
  {/if}
</div>

<style>
  .quiz {
    display: grid;
    /* minmax(0, …): ingenting i en rad (en lang <select>) kan gjøre siden bredere enn vinduet. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    max-width: 78rem;
    margin: 0 auto;
    padding: 1rem 1.25rem 3rem;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.6rem 1.5rem;
    min-width: 0;
    padding-bottom: 0.6rem;
    border-bottom: 1px solid var(--border);
  }

  .title {
    min-width: 0;
    max-width: 100%;
  }

  h1 {
    margin: 0;
    font-size: 1.45rem;
    line-height: 1.2;
  }

  .title p {
    margin: 0.15rem 0 0;
    color: var(--text-muted);
  }

  .status {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    margin-left: 0.35rem;
    vertical-align: middle;
  }

  .status-label {
    font-size: 0.85rem;
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    min-width: 0;
    max-width: 100%;
  }

  .tabs a {
    padding: 0.4rem 0.85rem;
    border-radius: var(--radius);
    color: var(--text-muted);
    text-decoration: none;
    font-weight: 600;
    white-space: nowrap;
  }

  .tabs a:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .tabs a[aria-current='page'] {
    background: var(--surface-2);
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .problems,
  .notice {
    margin: 0;
    padding: 0.4rem 0.8rem;
    background: var(--problem-bg);
    color: var(--problem-text);
    border: 1px solid var(--problem-border);
    border-radius: var(--radius);
    font-size: 0.9rem;
  }

  .problems summary {
    cursor: pointer;
    font-weight: 600;
  }

  .problems ul {
    margin: 0.4rem 0 0.2rem;
    padding-left: 1.2rem;
    font-family: var(--font-mono);
    font-size: 0.8rem;
  }

  /* Bare på telefon. På bredere skjermer står utvalget alltid fremme. */
  .filters-toggle {
    display: none;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
    min-width: 0;
  }

  .filters label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    max-width: 100%;
    font-size: 0.9rem;
    color: var(--text-muted);
  }

  .filters select {
    min-width: 0;
    max-width: 100%;
    padding: 0.3rem 0.5rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text);
  }

  /* Koblingen til ukevalget på kartet: en lenke dit, og en knapp som tar valget derfra. */
  .week-link {
    display: flex;
    flex: 1 1 100%;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem 0.7rem;
    min-width: 0;
    /* Høyden til knappen, så linjen er like høy med og uten den. */
    min-height: 1.9rem;
    margin: 0;
    font-size: 0.85rem;
    color: var(--text-muted);
  }

  .week-link button {
    padding: 0.25rem 0.6rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text);
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
  }

  .week-link button:hover {
    background: var(--surface-2);
  }

  .draft-note {
    flex: 1 1 18rem;
    min-width: 0;
    margin: 0;
    font-size: 0.85rem;
    color: var(--text-muted);
  }

  .draft-note .badge {
    margin-right: 0.25rem;
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .tabs a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }

    .filters select,
    .week-link a,
    .week-link button {
      min-height: 44px;
    }

    .week-link a {
      display: inline-flex;
      align-items: center;
    }
  }

  @media (max-width: 40rem) {
    .quiz {
      gap: 0.6rem;
      padding: 0.5rem 0.75rem 2.5rem;
    }

    /* Én linje: «Øv» og kontrollstatusen. Undertittelen viker. */
    .head {
      gap: 0.25rem 1rem;
      padding-bottom: 0.25rem;
    }

    .title {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.1rem 0.6rem;
    }

    .title p {
      margin: 0;
    }

    .lead {
      display: none;
    }

    .status {
      margin-left: 0;
    }

    h1 {
      font-size: 1.2rem;
    }

    /* Fanene på én linje som ruller sidelengs, i stedet for å brytes over to eller tre. */
    .tabs {
      flex-wrap: nowrap;
      width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }

    /* Flere faner til høyre: kanten tones ut, så man ser at raden fortsetter. */
    .tabs.more {
      mask-image: linear-gradient(to right, #000 calc(100% - 2.75rem), transparent);
    }

    .tabs a {
      flex: 0 0 auto;
      padding: 0.4rem 0.6rem;
    }

    .filters-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      min-height: 44px;
      min-width: 0;
      padding: 0.3rem 0.7rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      color: var(--text-muted);
      font-size: 0.9rem;
      text-align: left;
      cursor: pointer;
    }

    .filters-toggle strong {
      color: var(--text);
      font-weight: 600;
    }

    /* Lukket: bare merknaden om utkast, og den bare i oversikten. Hodet har alltid merket. */
    .filters:not(.open) label,
    .filters:not(.open) .week-link {
      display: none;
    }

    .filters:not(.open):not(.on-overview) {
      display: none;
    }

    .filters label {
      flex: 1 1 100%;
    }

    .filters select {
      flex: 1;
    }
  }
</style>
