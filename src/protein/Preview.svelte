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
    padding: 20px 24px 60px;
  }

  .top {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
  }

  h1 {
    margin: 0;
    font-size: 1.4rem;
  }

  header p {
    max-width: 80ch;
    margin: 6px 0 10px;
    color: var(--text-muted);
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-bottom: 16px;
    font-size: 0.9rem;
  }

  h2 {
    margin: 28px 0 10px;
    font-size: 1.1rem;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 460px), 1fr));
    gap: 16px;
    align-items: start;
  }

  .card {
    min-width: 0;
    padding: 14px 16px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    scroll-margin-top: 12px;
  }

  .target {
    margin: 10px 0 0;
    padding-top: 8px;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 0.8rem;
  }

  .problems {
    margin-bottom: 16px;
    padding: 10px 14px;
    border: 1px solid var(--problem-border);
    border-radius: 8px;
    background: var(--problem-bg);
    color: var(--problem-text);
  }

  .problems h2 {
    margin: 0 0 6px;
  }

  .warnings {
    margin-bottom: 8px;
    color: var(--text-muted);
    font-size: 0.86rem;
  }

  ul {
    margin: 6px 0 0;
    padding-left: 1.2rem;
  }
</style>
