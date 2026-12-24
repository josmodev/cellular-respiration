<!--
  Informasjonspanelet for ett kompartment (design/SPEC.md 3.6): navn, type, merknaden, hvilke
  veier som går der, og trinnene som frakter noe til eller fra det (for en membran: trinnene
  som sitter i den). Se compartmentSteps i src/model/graph.ts. Uten faner: merknaden står
  åpent under ingressen, og kildene står i en seksjon nederst.
-->
<script lang="ts">
  import { compartmentSteps, type Graph } from '../../model/graph'
  import { fullName, nameTerm } from '../../model/names'
  import type { Compartment } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { COMPARTMENT_KIND_LABELS, PANEL_UI, PATHWAY_STATUS_LABELS, UI } from '../nb'
  import Disclosure from './Disclosure.svelte'
  import HistologyLinks from './HistologyLinks.svelte'
  import { panelStatus, pathwayFamily, reactionFamily } from './info'
  import MoreText from './MoreText.svelte'
  import OpenNote from './OpenNote.svelte'
  import PanelHeader from './PanelHeader.svelte'
  import { hiddenInReaction, neutralStepName } from './selftest'
  import SourcesPane from './SourcesPane.svelte'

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
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
  const units = $derived([
    { key: 'compartment', label: PANEL_UI.theCompartment, review: compartment.review },
  ])
  const uid = $props.id()
</script>

<PanelHeader
  icon={compartment.kind === 'membrane' ? 'membrane' : 'box'}
  over={[cap(COMPARTMENT_KIND_LABELS[compartment.kind])]}
  title={compartment.name.nb}
  term={nameTerm(compartment.name)}
  status={panelStatus([compartment.review])}
/>

<div class="ip-body ip-stack">
  {#if compartment.note}<MoreText text={compartment.note} class="ip-lead" />{/if}
  {#if separates.length === 2}
    <p class="ip-text">{UI.separates} {separates[0]} og {separates[1]}.</p>
  {/if}
  {#if compartment.review.note}<OpenNote note={compartment.review.note} />{/if}
  <HistologyLinks {graph} group="compartments" id={compartment.id} />
  {#if pathways.length > 0}
    <section class="ip-block" aria-labelledby="{uid}-pathways">
      <h3 class="ip-label" id="{uid}-pathways">
        {UI.pathwaysHere} <span class="ip-label-n">({pathways.length})</span>
      </h3>
      <ul class="ip-rows">
        {#each pathways as pathway (pathway.id)}
          {@const family = pathwayFamily(graph, pathway.id)}
          <li>
            <span class="ip-dot" style:--ip-dot={family ? `var(--fam-${family})` : undefined}
            ></span>
            <button
              type="button"
              class="ip-row-1"
              onclick={() => app.flyTo({ kind: 'pathway', id: pathway.id })}
            >
              {app.isHidden('routes', pathway.id) ? UI.hiddenStep : fullName(pathway.name)}
            </button>
            <span class="ip-row-end">{PATHWAY_STATUS_LABELS[pathway.status]}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  {#if crossings.length > 0}
    <section class="ip-block" aria-labelledby="{uid}-steps">
      <h3 class="ip-label" id="{uid}-steps">
        {compartment.kind === 'membrane' ? UI.reactionsInMembrane : UI.transportHere}
        <span class="ip-label-n">({crossings.length})</span>
      </h3>
      <ul class="ip-rows">
        {#each crossings as reaction (reaction.id)}
          {@const family = reactionFamily(graph, reaction)}
          <li>
            <span class="ip-dot" style:--ip-dot={family ? `var(--fam-${family})` : undefined}
            ></span>
            <button
              type="button"
              class="ip-row-1"
              onclick={() => app.flyTo({ kind: 'reaction', id: reaction.id })}
            >
              {hiddenInReaction(reaction).length > 0
                ? neutralStepName(graph, reaction)
                : reaction.name.nb}
            </button>
            <span></span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
  <div class="ip-secs">
    <Disclosure
      type="sources"
      icon="book-open"
      title={PANEL_UI.sources}
      summary={PANEL_UI.sourceCount(compartment.review.sources.length)}
    >
      <SourcesPane {graph} {units} flat notes={false} />
    </Disclosure>
  </div>
</div>
