<!--
  Veiene i et vev, i panelet for vevet: hvor aktive de er (nivåene i forelesningens vevstabell),
  de som ikke går der, og knappen som fremhever dem på kartet. Tallene kommer fra
  content/tissue-activity/.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import { TISSUE_CHOICES } from '../../store/route'
  import { type ActivityRow, loadActivity, rowsOf } from '../../tissue/activity'
  import { HISTOLOGY_UI, UI } from '../nb'
  import { pathwayFamily } from './info'

  interface Props {
    graph: Graph
    tissue: string
  }

  let { graph, tissue }: Props = $props()

  const rows = $derived(rowsOf(loadActivity().activity, tissue))
  const choice = $derived(TISSUE_CHOICES.find((candidate) => candidate === tissue) ?? null)
  const uid = $props.id()
</script>

{#snippet list(items: ActivityRow[], levels: boolean)}
  <ul class="ip-rows">
    {#each items as row (row.id)}
      {@const family = pathwayFamily(graph, row.pathways[0])}
      <li>
        <span class="ip-dot" style:--ip-dot={family ? `var(--fam-${family})` : undefined}></span>
        <button
          type="button"
          class="ip-row-1"
          onclick={() => app.flyTo({ kind: 'pathway', id: row.pathways[0] })}
        >
          {app.isHidden('routes', row.pathways[0]) ? UI.hiddenStep : row.name}
        </button>
        <span class="level">{levels ? row.levels[tissue] : ''}</span>
      </li>
    {/each}
  </ul>
{/snippet}

{#if choice}
  <button
    type="button"
    class="ip-button"
    aria-pressed={app.tissue === choice}
    onclick={() => app.setTissue(app.tissue === choice ? null : choice)}
  >
    {app.tissue === choice ? HISTOLOGY_UI.hideTissue : HISTOLOGY_UI.showTissue}
  </button>
{/if}
<section class="ip-block" aria-labelledby="{uid}-on">
  <h3 class="ip-label" id="{uid}-on">{HISTOLOGY_UI.tissueOn}</h3>
  {@render list(rows.on, true)}
</section>
{#if rows.off.length > 0}
  <section class="ip-block" aria-labelledby="{uid}-off">
    <h3 class="ip-label" id="{uid}-off">{HISTOLOGY_UI.tissueOff}</h3>
    {@render list(rows.off, false)}
  </section>
{/if}
<p class="ip-muted">{HISTOLOGY_UI.tissueNote}</p>

<style>
  .level {
    color: var(--c-text-2);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }
</style>
