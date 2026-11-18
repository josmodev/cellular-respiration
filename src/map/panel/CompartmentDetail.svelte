<!-- Detaljer for ett kompartment: navn, type og hvilke veier som går der. -->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { fullName } from '../../model/names'
  import type { Compartment } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { COMPARTMENT_KIND_LABELS, PATHWAY_STATUS_LABELS, UI } from '../nb'
  import ReviewFooter from './ReviewFooter.svelte'

  interface Props {
    graph: Graph
    compartment: Compartment
  }

  let { graph, compartment }: Props = $props()

  const pathways = $derived(
    [...graph.pathways.values()].filter((p) => p.compartments.includes(compartment.id)),
  )
  const separates = $derived(
    (compartment.separates ?? []).map((id) => graph.compartments.get(id)?.name.nb ?? id),
  )
</script>

<header class="dp-head">
  <p class="dp-over">{COMPARTMENT_KIND_LABELS[compartment.kind]}</p>
  <h2>{fullName(compartment.name)}</h2>
  <ul class="dp-tags">
    <li>
      {#if compartment.review.status === 'checked'}
        <span class="badge badge-checked">{UI.checked}</span>
      {:else}
        <span class="badge badge-draft">{UI.draft}</span>
      {/if}
    </li>
  </ul>
</header>

<div class="dp-body">
  {#if compartment.note}<p class="dp-lead">{compartment.note}</p>{/if}
  {#if separates.length === 2}
    <p>{UI.separates} {separates[0]} og {separates[1]}.</p>
  {/if}
  {#if pathways.length > 0}
    <h3>{UI.pathwaysHere}</h3>
    <ul class="dp-steps">
      {#each pathways as pathway (pathway.id)}
        <li>
          <button
            type="button"
            class="dp-link"
            onclick={() => app.flyTo({ kind: 'pathway', id: pathway.id })}
          >
            {fullName(pathway.name)}
          </button>
          <span class="dp-muted dp-small">{PATHWAY_STATUS_LABELS[pathway.status]}</span>
        </li>
      {/each}
    </ul>
  {/if}
  <ReviewFooter {graph} items={[{ review: compartment.review }]} />
</div>
