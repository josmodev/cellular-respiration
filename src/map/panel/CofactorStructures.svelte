<!--
  Strukturformlene til et koenzym (TPP, liponsyre, CoA, FAD, NAD⁺, biotin), ved siden av
  koenzymet i detaljpanelet. Hvilke tegninger som hører til, står i `structures` på
  koenzymet i innholdet.

  Store molekyler tegnes forkortet til den delen som reagerer. To former som veksler
  (lipoamid og dihydrolipoamid) står ved siden av hverandre med forskjellen uthevet.
  Navnet under er en lenke når molekylet har sin egen innføring blant metabolittene, og
  da står hele molekylet der. Ellers kan hele molekylet brettes ut her.

  Er «Strukturer» skjult for selvtest, holdes tegningene tilbake.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Cofactor } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import {
    getStructure,
    pairOf,
    Structure,
    type StructureData,
    structureDetail,
  } from '../../structure'
  import { UI } from '../nb'
  import { metaboliteOfStructure } from './pair'
  import PairFigure from './PairFigure.svelte'
  import StructureFigure from './StructureFigure.svelte'

  interface Props {
    graph: Graph
    cofactor: Cofactor
  }

  let { graph, cofactor }: Props = $props()

  /** Piksler per bindingslengde: litt mindre enn tegningene til selve trinnet. */
  const SIZE = 20
  /** Høyden én tegning får før den forkortes, og bredden før boksen er målt. */
  const MAX = { width: 250, height: 190 }

  // Bredden som er til rådighet, målt på boksen: i et bredt panel tegnes mer av molekylet.
  // En tegning som er litt for bred, krympes av nettleseren til boksens bredde, og det er
  // bedre enn å forkorte et helt nivå til (CoA ville blitt bare «HS–CoA» på en telefon).
  const SQUEEZE = 1.12
  let width = $state(0)
  const maxWidth = $derived((width > 0 ? width - 22 : MAX.width) * SQUEEZE)

  const drawn = $derived(
    cofactor.structures
      .map((id) => getStructure(id))
      .filter((structure): structure is StructureData => structure !== undefined),
  )
  const hidden = $derived(drawn.some((structure) => app.isHidden('structures', structure.id)))
  // To former som peker på hverandre, tegnes som et par.
  const pair = $derived(drawn.length === 2 && pairOf(drawn[0]) === drawn[1])

  const singles = $derived(
    drawn.map((structure) => {
      const fit = structureDetail(SIZE, { structure, maxWidth, maxHeight: MAX.height })
      const metabolite = metaboliteOfStructure(graph, structure)
      return {
        structure,
        metabolite,
        name: metabolite ? shortName(metabolite.name) : structure.drawnAs,
        abbreviation: fit.abbreviation ?? 0,
        compactCarboxylate: fit.compactCarboxylate ?? false,
      }
    }),
  )
  // Tegningene har sin egen kontrollstatus (structures/<id>.yaml), uavhengig av enzymet.
  const checked = $derived(drawn.every((structure) => structure.review.status === 'checked'))
  /** Molekylene uten egen innføring: hele tegningen kan brettes ut her. */
  const unlisted = $derived(singles.filter((item) => !item.metabolite))
</script>

{#if drawn.length > 0 && !hidden}
  <div class="cs" bind:clientWidth={width}>
    <div class="cs-figure">
      {#if checked}
        <span class="badge badge-checked cs-badge">{UI.checked}</span>
      {:else}
        <span class="badge badge-draft cs-badge" title={UI.draftHint}>{UI.draft}</span>
      {/if}
      {#if pair}
        <PairFigure {graph} first={drawn[0]} second={drawn[1]} size={SIZE} />
      {:else}
        <div class="cs-row">
          {#each singles as item (item.structure.id)}
            <figure>
              <Structure
                structure={item.structure}
                size={SIZE}
                abbreviation={item.abbreviation}
                compactCarboxylate={item.compactCarboxylate}
                title="{UI.structureOf} {item.name}"
              />
              <figcaption>
                {#if item.metabolite}
                  {@const id = item.metabolite.id}
                  <button
                    type="button"
                    class="dp-link"
                    title="{UI.pairOpen} {item.name}"
                    onclick={() => app.select({ kind: 'metabolite', id })}
                  >
                    {item.name}
                  </button>
                {:else}
                  {item.name}
                {/if}
              </figcaption>
            </figure>
          {/each}
        </div>
      {/if}
    </div>
    {#if unlisted.length > 0}
      <details>
        <summary>{UI.coenzymeWhole}</summary>
        {#each unlisted as item (item.structure.id)}
          <StructureFigure structure={item.structure} name={item.structure.drawnAs} />
        {/each}
      </details>
    {/if}
  </div>
{/if}

<style>
  .cs {
    display: grid;
    gap: var(--space-1-5);
    margin-top: var(--space-1);
  }

  /* Kontrollstatusen står øverst i hjørnet av boksen, over tegningen. */
  .cs-figure {
    position: relative;
    --pf-top: 1.7rem;
  }

  .cs-badge {
    position: absolute;
    top: 0.4rem;
    left: 0.5rem;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .cs-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--pf-top) 0.6rem 0.5rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  figure {
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    min-width: 0;
    margin: 0;
  }

  figcaption {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    text-align: center;
  }

  summary {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    color: var(--text-muted);
    cursor: pointer;
  }

  details[open] summary {
    margin-bottom: var(--space-2);
  }
</style>
