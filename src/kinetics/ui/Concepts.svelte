<!--
  Begreper: korte definisjonskort for selvtest. Kortet viser bare begrepet. Si
  definisjonen selv, og klikk for å se definisjon, stikkord og kilde.

  Innholdet kommer fra content/concepts/. Hvilke kort som er åpne, huskes ikke: selvtesten
  starter på nytt hver gang.
-->
<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity'
  import type { Source } from '../../model/schema'
  import { CONCEPT_GROUPS, type Concept, type ConceptGroup } from '../schema'
  import { capitalize } from '../format'
  import SourceLine from './SourceLine.svelte'

  interface Props {
    concepts: readonly Concept[]
    sources: ReadonlyMap<string, Source>
  }

  let { concepts, sources }: Props = $props()

  const GROUP_LABELS: Record<ConceptGroup, string> = {
    enzymes: 'Enzymer',
    kinetics: 'Kinetikk',
    inhibition: 'Hemming',
    regulation: 'Regulering og allosteri',
    thermodynamics: 'Termodynamikk',
  }

  const groups = $derived(
    CONCEPT_GROUPS.map((group) => ({
      group,
      items: concepts.filter((concept) => concept.group === group),
    })).filter((entry) => entry.items.length > 0),
  )

  const open = new SvelteSet<string>()

  function toggle(id: string): void {
    if (open.has(id)) open.delete(id)
    else open.add(id)
  }

  function showAll(): void {
    for (const concept of concepts) open.add(concept.id)
  }

  /**
   * Det som står med store bokstaver på kortet. Har begrepet et symbol (Km, Vmax, ΔG), er
   * det symbolet man leter etter, og navnet står i parentes.
   */
  function mainTerm(concept: Concept): string {
    return concept.term.abbr ?? capitalize(concept.term.nb)
  }

  function extras(concept: Concept): string {
    const { nb, en, abbr } = concept.term
    const parts: string[] = abbr ? [nb] : []
    if (en.localeCompare(nb, 'nb', { sensitivity: 'base' }) !== 0) parts.push(en)
    return parts.join(', ')
  }

  /** To faste kolonner: et kort som åpnes, flytter bare kortene under seg i samme kolonne. */
  function split<T>(items: readonly T[]): [T[], T[]] {
    const half = Math.ceil(items.length / 2)
    return [items.slice(0, half), items.slice(half)]
  }
</script>

<section class="concepts" aria-label="Begreper">
  <header class="intro">
    <p>
      Forklar begrepet for deg selv før du åpner kortet. Stikkordene er det et kort eksamenssvar bør
      inneholde.
    </p>
    <div class="tools">
      <span class="count">{open.size} av {concepts.length} åpnet</span>
      <button type="button" onclick={showAll} disabled={open.size === concepts.length}>
        Vis alle
      </button>
      <button type="button" onclick={() => open.clear()} disabled={open.size === 0}>
        Skjul alle
      </button>
    </div>
  </header>

  {#each groups as { group, items } (group)}
    <section class="group" aria-label={GROUP_LABELS[group]}>
      <h2>{GROUP_LABELS[group]}</h2>
      <div class="cards">
        {#each split(items) as column, c (c)}
          <div class="column">
            {#each column as concept (concept.id)}
              {@const isOpen = open.has(concept.id)}
              <article class="card" class:open={isOpen}>
                <button
                  type="button"
                  class="face"
                  aria-expanded={isOpen}
                  aria-controls="body-{concept.id}"
                  onclick={() => toggle(concept.id)}
                >
                  <span class="term">
                    <span class="term-main">{mainTerm(concept)}</span>
                    {#if extras(concept)}
                      <span class="term-extra">({extras(concept)})</span>
                    {/if}
                  </span>
                  <span class="reveal">{isOpen ? 'Skjul' : 'Vis'}</span>
                </button>
                {#if isOpen}
                  <div class="body" id="body-{concept.id}">
                    <p class="definition">{concept.definition}</p>
                    <h3>Stikkord</h3>
                    <ul>
                      {#each concept.keywords as keyword, i (i)}
                        <li>{keyword}</li>
                      {/each}
                    </ul>
                    {#if concept.lectureNote}
                      <p class="note"><strong>Merk:</strong> {concept.lectureNote}</p>
                    {/if}
                    <SourceLine
                      {sources}
                      refs={concept.review.sources}
                      status={concept.review.status}
                      note={concept.review.note}
                    />
                  </div>
                {/if}
              </article>
            {/each}
          </div>
        {/each}
      </div>
    </section>
  {/each}
</section>

<style>
  .concepts {
    display: grid;
    gap: 1.25rem;
  }

  .intro {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1.5rem;
  }

  .intro p {
    max-width: 38rem;
    margin: 0;
    color: var(--text-muted);
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .count {
    font-size: 0.85rem;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .tools button {
    padding: 0.35rem 0.75rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-weight: 600;
    cursor: pointer;
  }

  .tools button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .group {
    display: grid;
    gap: 0.6rem;
  }

  h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  .cards {
    display: grid;
    gap: 0.6rem;
    align-items: start;
  }

  @media (min-width: 52rem) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .column {
    display: grid;
    gap: 0.6rem;
    min-width: 0;
  }

  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .card.open {
    border-color: var(--accent);
  }

  .face {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    width: 100%;
    padding: 0.7rem 0.85rem;
    background: none;
    border: 0;
    border-radius: var(--radius);
    text-align: left;
    cursor: pointer;
  }

  .face:hover {
    background: var(--surface-2);
  }

  .term {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.4rem;
    min-width: 0;
  }

  .term-main {
    font-weight: 700;
    font-size: 1.02rem;
  }

  .term-extra {
    color: var(--text-muted);
  }

  .reveal {
    flex-shrink: 0;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--accent);
  }

  .body {
    display: grid;
    gap: 0.5rem;
    padding: 0 0.85rem 0.85rem;
  }

  .definition {
    margin: 0;
  }

  h3 {
    margin: 0.2rem 0 0;
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--text-muted);
  }

  ul {
    display: grid;
    gap: 0.2rem;
    margin: 0;
    padding-left: 1.15rem;
  }

  .note {
    margin: 0;
    padding: 0.45rem 0.6rem;
    background: var(--draft-bg);
    color: var(--draft-text);
    border: 1px dashed var(--draft-border);
    border-radius: var(--radius);
    font-size: 0.88rem;
  }
</style>
