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
-->
<script lang="ts">
  import type { Graph } from '../model/graph'
  import { formatProblem } from '../model/problem'
  import { loadCatalog } from '../quiz/catalog'
  import { loadQuiz } from '../quiz/load'
  import { quizProgress } from '../quiz/progress.svelte'
  import Cards from '../quiz/ui/Cards.svelte'
  import Explain from '../quiz/ui/Explain.svelte'
  import Hubs from '../quiz/ui/Hubs.svelte'
  import Overview from '../quiz/ui/Overview.svelte'
  import '../quiz/ui/quiz.css'
  import Regulation from '../quiz/ui/Regulation.svelte'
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

  const settings = $derived(quizProgress.settings)

  function setWeek(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    const uptoWeek = value === '' ? null : Number(value)
    // Et valgt område som faller utenfor pensum, ville gitt et tomt utvalg uten forklaring.
    const area = catalog.index.areas.find((candidate) => candidate.id === settings.area)
    const keep = !area || uptoWeek === null || area.moduleWeek <= uptoWeek
    quizProgress.setSettings(keep ? { uptoWeek } : { uptoWeek, area: null })
  }

  function setArea(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    quizProgress.setSettings({ area: value === '' ? null : value })
  }

  // Et område som faller utenfor pensumfilteret, kan ikke velges.
  const areaChoices = $derived(
    catalog.index.areas.filter(
      (area) => settings.uptoWeek === null || area.moduleWeek <= settings.uptoWeek,
    ),
  )
  const areaValue = $derived(
    areaChoices.some((area) => area.id === settings.area) ? (settings.area ?? '') : '',
  )

  const storageNotice = $derived.by(() => {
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

<div class="quiz">
  <header class="head">
    <div class="title">
      <h1>Øv</h1>
      <p>
        Eksamenstrening: forklar kort, forutsi regulering og repeter.
        <span
          class="status"
          title="Kontrollstatus for spørsmålene i Øv. Utkast er ikke kontrollert mot kilde ennå."
        >
          <span class="badge badge-draft">Utkast {draftCount}</span>
          <span class="badge badge-checked">Sjekket {checkedCount}</span>
        </span>
      </p>
    </div>
    <nav class="tabs" aria-label="Deler av Øv">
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

  <div class="filters" role="group" aria-label="Utvalg">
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
      Spørsmål og stikkordlister er skrevet av en AI-assistent og er ikke kontrollert mot kilde ennå.
    </p>
  </div>

  {#if tab === 'forklar'}
    <Explain {graph} {catalog} />
  {:else if tab === 'regulering'}
    <Regulation {catalog} />
  {:else if tab === 'knutepunkter'}
    <Hubs {catalog} />
  {:else if tab === 'kort'}
    <Cards {graph} {catalog} />
  {:else}
    <Overview {graph} {catalog} />
  {/if}
</div>

<style>
  .quiz {
    display: grid;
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
    padding-bottom: 0.6rem;
    border-bottom: 1px solid var(--border);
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
    gap: 0.3rem;
    margin-left: 0.35rem;
    vertical-align: middle;
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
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

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  .filters label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.9rem;
    color: var(--text-muted);
  }

  .filters select {
    max-width: 100%;
    padding: 0.3rem 0.5rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text);
  }

  .draft-note {
    flex: 1 1 18rem;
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

    .filters select {
      min-height: 44px;
    }
  }

  @media (max-width: 40rem) {
    .quiz {
      padding: 0.75rem 0.75rem 2.5rem;
    }

    h1 {
      font-size: 1.25rem;
    }

    .tabs a {
      padding: 0.4rem 0.6rem;
    }

    .filters label {
      flex: 1 1 100%;
    }

    .filters select {
      flex: 1;
      min-width: 0;
    }
  }
</style>
