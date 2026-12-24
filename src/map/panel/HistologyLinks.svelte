<!-- «I mikroskopet» i panelet for et rom eller et stoff: lenkene til innføringene som hører til. -->
<script lang="ts">
  import { type Graph, histologyOf } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import Icon from '../../ui/Icon.svelte'
  import { HISTOLOGY_UI } from '../nb'

  interface Props {
    graph: Graph
    group: 'compartments' | 'metabolites'
    id: string
  }

  let { graph, group, id }: Props = $props()
  const entries = $derived(histologyOf(graph, group, id))
  const uid = $props.id()
</script>

{#if entries.length > 0}
  <section class="ip-block" aria-labelledby="{uid}-histology">
    <h3 class="ip-label" id="{uid}-histology">{HISTOLOGY_UI.heading}</h3>
    <ul class="ip-rows">
      {#each entries as entry (entry.id)}
        <li>
          <Icon name="eye" />
          <button
            type="button"
            class="ip-row-1"
            onclick={() => app.select({ kind: 'histology', id: entry.id })}
          >
            {entry.name.nb}
          </button>
          <span></span>
        </li>
      {/each}
    </ul>
  </section>
{/if}
