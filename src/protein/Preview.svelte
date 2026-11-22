<!--
  Forhåndsvisning av alle 3D-strukturene i proteins/, gruppert etter fil. Viser også
  hva hver struktur er koblet til i innholdet, og det valideringen har å utsette.

  ?only=hexokinase-1,insulin viser bare de innføringene.
-->
<script lang="ts">
  import { fullName } from '../model/names'
  import { loadGraph } from '../model/load'
  import ThemeSwitch from '../views/ThemeSwitch.svelte'
  import { viewerSlots } from './helpers'
  import { formatProteinProblem, loadProteins, resolveEnzymeId, validateProteins } from './load'
  import ProteinViewer from './ProteinViewer.svelte'
  import type { ProteinEntry } from './schema'

  const { graph } = loadGraph()
  const { entries, files, problems: loadProblems } = loadProteins()
  const problems = [...loadProblems, ...validateProteins(entries, graph)]
  const errors = problems.filter((problem) => problem.severity === 'error')
  const warnings = problems.filter((problem) => problem.severity === 'warning')

  const only = new URLSearchParams(location.search).get('only')?.split(',').filter(Boolean)
  const shown = only ? entries.filter((entry) => only.includes(entry.id)) : entries

  /** Filnavnet uten sti og endelse: `proteins/tca-cycle.yaml` → `tca-cycle`. */
  const stem = (file: string) => file.replace(/^.*\//, '').replace(/\.ya?ml$/, '')

  // Overskriften hentes fra veien med samme id når den finnes i innholdet.
  const FALLBACK_TITLES: Record<string, string> = { hormones: 'Hormoner' }
  function groupTitle(key: string): string {
    const pathway = graph.pathways.get(key)
    if (pathway) return pathway.name.nb.charAt(0).toUpperCase() + pathway.name.nb.slice(1)
    return FALLBACK_TITLES[key] ?? key
  }

  // Gruppene i den rekkefølgen filene og innføringene står.
  const groups: { key: string; title: string; entries: ProteinEntry[] }[] = []
  for (const entry of shown) {
    const key = stem(files[entry.id] ?? '')
    const group = groups.find((candidate) => candidate.key === key)
    if (group) group.entries.push(entry)
    else groups.push({ key, title: groupTitle(key), entries: [entry] })
  }

  /** Hva strukturen er koblet til i innholdet, eller hvorfor den ikke er koblet. */
  function targetText(entry: ProteinEntry): string {
    const { target } = entry
    if (target.metabolite !== undefined) {
      const metabolite = graph.metabolites.get(target.metabolite)
      return metabolite
        ? `Hører til ${fullName(metabolite.name)}.`
        : `Metabolitten «${target.metabolite}» finnes ikke.`
    }
    const enzymeId = resolveEnzymeId(graph, target)
    const enzyme = enzymeId ? graph.enzymes.get(enzymeId) : undefined
    if (!enzyme) {
      return `Enzymet «${target.enzyme}» er ikke lagt inn ennå, så strukturen vises bare her.`
    }
    const isozymes = target.isozymes
      .map((id) => enzyme.isozymes.find((isozyme) => isozyme.id === id)?.name.nb ?? id)
      .join(', ')
    return isozymes
      ? `Hører til ${fullName(enzyme.name)}, isoform: ${isozymes}.`
      : `Hører til ${fullName(enzyme.name)}.`
  }
</script>

<main>
  <header>
    <div class="top">
      <h1>3D-strukturer</h1>
      <ThemeSwitch />
    </div>
    <p>
      Forhåndsvisning av oppslagene i <code>proteins/</code>: {entries.length} strukturer. Alt er utkast
      til det er kontrollert. Ingenting hentes fra nettet før du trykker «Vis 3D-struktur», og høyst {viewerSlots.limit}
      visninger er åpne samtidig (den eldste lukkes).
    </p>
    <nav aria-label="Grupper">
      {#each groups as group (group.key)}
        <a href="#{group.key}">{group.title} ({group.entries.length})</a>
      {/each}
    </nav>
  </header>

  {#if errors.length > 0}
    <section class="problems" aria-label="Feil">
      <h2>Feil i innholdet</h2>
      <ul>
        {#each errors as problem, i (i)}
          <li>{formatProteinProblem(problem)}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if warnings.length > 0}
    <details class="warnings">
      <summary>{warnings.length} advarsler (enzymer som ikke er lagt inn ennå)</summary>
      <ul>
        {#each warnings as problem, i (i)}
          <li>{formatProteinProblem(problem)}</li>
        {/each}
      </ul>
    </details>
  {/if}

  {#each groups as group (group.key)}
    <section class="group" id={group.key}>
      <h2>{group.title}</h2>
      <div class="cards">
        {#each group.entries as entry (entry.id)}
          <div class="card" id={entry.id}>
            <ProteinViewer {entry} heading="h3" height={380} />
            <p class="target">{targetText(entry)} <code>{entry.id}</code></p>
          </div>
        {/each}
      </div>
    </section>
  {/each}
</main>

<style>
  :global(#protein-preview) {
    height: auto;
  }

  main {
    max-width: 1500px;
    margin: 0 auto;
    padding: 20px var(--space-6) 60px;
  }

  .top {
    display: flex;
    gap: var(--space-4);
    align-items: center;
    justify-content: space-between;
  }

  h1 {
    margin: 0;
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
  }

  header p {
    max-width: 80ch;
    margin: var(--space-1-5) 0 var(--space-3);
    color: var(--text-muted);
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin-bottom: var(--space-4);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  h2 {
    margin: 28px 0 var(--space-3);
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 460px), 1fr));
    gap: var(--space-4);
    align-items: start;
  }

  .card {
    min-width: 0;
    padding: var(--space-4) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    scroll-margin-top: 12px;
  }

  .target {
    margin: var(--space-3) 0 0;
    padding-top: var(--space-2);
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .problems {
    margin-bottom: var(--space-4);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--problem-border);
    border-radius: var(--radius-md);
    background: var(--problem-bg);
    color: var(--problem-text);
  }

  .problems h2 {
    margin: 0 0 var(--space-1-5);
  }

  .warnings {
    margin-bottom: var(--space-2);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  ul {
    margin: var(--space-1-5) 0 0;
    padding-left: 1.2rem;
  }
</style>
