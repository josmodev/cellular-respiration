<!--
  Delenzymene i et multienzymkompleks (PDH-komplekset: E1, E2 og E3), hvert med
  koenzymene sine, rollen (prostetisk gruppe eller kosubstrat), vitaminet koenzymet
  lages fra og strukturformelen (CofactorStructures). Alt kommer fra enzymets `subunits`
  i innholdet.

  Props
    graph    grafen (navnene på enzymene som deler et delenzym)
    enzyme   komplekset
    figures  tegn strukturformlene (av mens seksjonen er lukket: teksten står likevel i siden)
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { fullName } from '../../model/names'
  import type { Enzyme } from '../../model/schema'
  import { COFACTOR_ROLE_LABELS, UI } from '../nb'
  import CofactorStructures from './CofactorStructures.svelte'

  interface Props {
    graph: Graph
    enzyme: Enzyme
    figures?: boolean
  }

  let { graph, enzyme, figures = true }: Props = $props()

  /** Navnene på de andre enzymene som har samme delenzym. Ukjente id-er vises som de står. */
  function sharedNames(ids: readonly string[]): string {
    return ids.map((id) => graph.enzymes.get(id)?.name.nb ?? id).join(', ')
  }
</script>

<ul class="dp-items">
  {#each enzyme.subunits as subunit (subunit.id)}
    <li>
      <p class="dp-item-head dp-subunit-head">
        {#if subunit.name.abbr}<span class="dp-subunit-abbr">{subunit.name.abbr}</span>{/if}
        <span class="dp-subunit-name">
          {subunit.name.nb}
          {#if subunit.name.en !== subunit.name.nb}
            <span class="dp-muted">({subunit.name.en})</span>
          {/if}
        </span>
      </p>
      {#if subunit.note}<p>{subunit.note}</p>{/if}
      {#if subunit.cofactors.length > 0}
        <ul class="dp-subunit-cofactors">
          {#each subunit.cofactors as cofactor, i (i)}
            <li>
              <span class="dp-subunit-cofactor">
                <strong>{fullName(cofactor.name)}</strong>
                <span class="dp-tag">{COFACTOR_ROLE_LABELS[cofactor.role]}</span>
                {#if cofactor.vitamin}
                  <span class="dp-tag dp-tag-vitamin">{UI.vitamin} {cofactor.vitamin}</span>
                {/if}
              </span>
              {#if cofactor.note}<span class="dp-small dp-muted">{cofactor.note}</span>{/if}
              {#if figures}<CofactorStructures {graph} {cofactor} />{/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if subunit.sharedWith.length > 0}
        <p class="dp-muted dp-small">
          {subunit.name.abbr ?? subunit.name.nb}
          {UI.sharedWith}: {sharedNames(subunit.sharedWith)}
        </p>
      {/if}
    </li>
  {/each}
</ul>

<style>
  /* Forkortelsen og navnet på samme linje. Et langt navn brytes inne i sin egen kolonne. */
  .dp-subunit-head {
    flex-wrap: nowrap;
  }

  .dp-subunit-name {
    min-width: 0;
  }

  .dp-subunit-abbr {
    flex: none;
    padding: 0.02em 0.5em;
    border: 1.5px solid var(--enzyme);
    border-radius: var(--radius-full);
    color: var(--enzyme);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
  }

  .dp-subunit-cofactors {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
    padding: var(--space-2) 0 0;
    border-top: 1px solid var(--border);
    list-style: none;
  }

  .dp-subunit-cofactors li {
    display: grid;
    gap: var(--space-0-5);
    margin: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .dp-subunit-cofactor {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-1-5);
  }

  .dp-tag-vitamin {
    border-color: var(--cofactor);
    background: transparent;
  }
</style>
