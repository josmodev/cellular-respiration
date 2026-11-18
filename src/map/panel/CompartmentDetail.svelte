<!--
  Detaljer for ett kompartment: navn, type, hvilke veier som går der, og trinnene som
  frakter noe til eller fra det (reaksjoner som står i kompartmentet uten at veien gjør
  det, eller som har en deltaker plassert der med `at`).
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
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
  // Trinn som krysser inn i eller ut av kompartmentet, eller som sitter i det (en membran).
  const crossings = $derived(
    [...graph.reactions.values()].filter(
      (r) =>
        r.participants.some((p) => p.at === compartment.id) ||
        (compartment.kind === 'membrane' && r.compartment === compartment.id),
    ),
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
