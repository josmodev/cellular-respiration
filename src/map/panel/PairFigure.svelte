<!--
  To former av samme molekyl ved siden av hverandre, med det som skiller dem uthevet:
  NAD⁺ og NADH (C4 i nikotinamidringen), FAD og FADH₂ (N1 og N5), ATP og ADP
  (γ-fosfatet), lipoamid og dihydrolipoamid. Hvilke to som hører sammen, hvilket atom som
  står i samme punkt og hva som utheves, står i `pair` i strukturfilene.

  Begge tegnes forkortet til den delen som er forskjellig, i samme målestokk. Får de ikke
  plass ved siden av hverandre, krympes de litt, og hjelper ikke det, står de under
  hverandre. Navnet under en tegning er en
  lenke når formen har sin egen innføring blant metabolittene.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { shortName } from '../../model/names'
  import { app } from '../../store/app.svelte'
  import { Structure, STRUCTURE_MIN_SIZE, type StructureData } from '../../structure'
  import { UI } from '../nb'
  import { metaboliteOfStructure, pairLayout } from './pair'

  interface Props {
    graph: Graph
    /** Formen som står først (den panelet handler om). */
    first: StructureData
    second: StructureData
    /** Piksler per bindingslengde når det er plass. */
    size?: number
    /** Så lite kan tegningene krympes for å få plass side om side (se pairLayout). */
    minSize?: number
    /** Metabolitten panelet allerede viser: navnet dens er da ikke en lenke. */
    current?: string | undefined
  }

  let { graph, first, second, size = 24, minSize = STRUCTURE_MIN_SIZE, current }: Props = $props()

  // Bredden som er til rådighet, målt på boksen. Før den er målt regnes det med et smalt panel.
  let width = $state(0)
  const layout = $derived(
    pairLayout(first, second, size, width > 0 ? width - 20 : 320, Math.min(size, minSize)),
  )

  const sides = $derived(
    layout.sides.map((side) => {
      const metabolite = metaboliteOfStructure(graph, side.structure)
      return {
        ...side,
        metabolite,
        name: metabolite ? shortName(metabolite.name) : side.structure.drawnAs,
      }
    }),
  )
</script>

<div
  class="pf"
  class:pf-column={layout.direction === 'column'}
  bind:clientWidth={width}
  style:--pf-extent="{layout.extent}px"
>
  {#each sides as side, i (side.structure.id)}
    {#if i > 0}<span class="pf-sign" aria-hidden="true">⇌</span>{/if}
    <figure>
      <Structure
        structure={side.structure}
        size={layout.size}
        abbreviation={side.options.abbreviation}
        compactCarboxylate={side.options.compactCarboxylate}
        highlightTags={side.options.highlightTags}
        frame={side.frame}
        title="{UI.structureOf} {side.name}"
      />
      <figcaption>
        {#if side.metabolite && side.metabolite.id !== current}
          {@const id = side.metabolite.id}
          <button
            type="button"
            class="dp-link"
            title="{UI.pairOpen} {side.name}"
            onclick={() => app.select({ kind: 'metabolite', id })}
          >
            {side.name}
          </button>
        {:else}
          <span>{side.name}</span>
        {/if}
      </figcaption>
    </figure>
  {/each}
</div>

<style>
  .pf {
    display: flex;
    flex-wrap: nowrap;
    /* Utsnittene er like høye og står på linje i toppen: da ligger atomene på linje. */
    align-items: flex-start;
    justify-content: center;
    gap: var(--space-2);
    /* --pf-top: mer luft øverst når noe står i hjørnet av boksen (CofactorStructures). */
    padding: var(--pf-top, 0.8rem) 0.6rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  /* Under hverandre: utsnittene er like brede, så atomene står i samme kolonne. */
  .pf-column {
    flex-direction: column;
    align-items: center;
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

  .pf-sign {
    display: grid;
    place-items: center;
    height: var(--pf-extent);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    color: var(--text-muted);
  }

  .pf-column .pf-sign {
    height: auto;
    transform: rotate(90deg);
  }
</style>
