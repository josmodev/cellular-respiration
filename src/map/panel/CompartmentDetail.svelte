<!--
  Detaljer for ett kompartment: navn, type, hvilke veier som går der, og trinnene som
  frakter noe til eller fra det (for en membran: trinnene som sitter i den). Se
  compartmentSteps i src/model/graph.ts.
-->
<script lang="ts">
  import { compartmentSteps, type Graph } from '../../model/graph'
  import { fullName } from '../../model/names'
  import type { Compartment } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { COMPARTMENT_KIND_LABELS, PATHWAY_STATUS_LABELS, UI } from '../nb'
  import ReviewFooter from './ReviewFooter.svelte'
  import { hiddenInReaction, neutralStepName } from './selftest'

  interface Props {
    graph: Graph
    compartment: Compartment
  }

  let { graph, compartment }: Props = $props()

  const pathways = $derived(
    [...graph.pathways.values()].filter((p) => p.compartments.includes(compartment.id)),
  )
  // Trinn som frakter noe inn i eller ut av rommet, eller som sitter i membranen.
  const crossings = $derived(compartmentSteps(graph, compartment))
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
  {#if crossings.length > 0}
    <h3>{compartment.kind === 'membrane' ? UI.reactionsInMembrane : UI.transportHere}</h3>
    <ul class="dp-steps">
      {#each crossings as reaction (reaction.id)}
        <li>
          <button
            type="button"
            class="dp-link"
            onclick={() => app.flyTo({ kind: 'reaction', id: reaction.id })}
          >
            {hiddenInReaction(reaction).length > 0
              ? neutralStepName(graph, reaction)
              : reaction.name.nb}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <ReviewFooter {graph} items={[{ review: compartment.review }]} />
</div>
