<!--
  Detaljer for én metabolitt: hvilke trinn som danner og bruker den, hvor den grener
  av til andre veier, og hvilke enzymer den regulerer. Alt slås opp i grafen.
-->
<script lang="ts">
  import { consumersOf, type Graph, producersOf, regulatedBy } from '../../model/graph'
  import { fullName, shortName } from '../../model/names'
  import type { Metabolite, Reaction } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { getStructure, pairOf } from '../../structure'
  import { METABOLITE_KIND_LABELS, PATHWAY_STATUS_LABELS, UI } from '../nb'
  import PairFigure from './PairFigure.svelte'
  import ProteinSection from './ProteinSection.svelte'
  import RegulationItem from './RegulationItem.svelte'
  import ReviewFooter from './ReviewFooter.svelte'
  import { hiddenInReaction, neutralStepName } from './selftest'
  import StructureFigure from './StructureFigure.svelte'
  import Tabs from './Tabs.svelte'

  interface Props {
    graph: Graph
    metabolite: Metabolite
  }

  let { graph, metabolite }: Props = $props()

  const producers = $derived(producersOf(graph, metabolite.id))
  const consumers = $derived(consumersOf(graph, metabolite.id))
  const targets = $derived(regulatedBy(graph, metabolite.id))
  const structure = $derived(getStructure(metabolite.id))
  // Den andre formen av et par (NAD⁺ og NADH, ATP og ADP): tegnes ved siden av, med
  // forskjellen uthevet.
  const partner = $derived(structure ? pairOf(structure) : undefined)

  // «Kjernen» er tom for stoffer som bare er regulatorer. Da åpnes panelet på «Regulering»,
  // og fanelinjen vises bare når begge fanene har noe å vise.
  const hasCore = $derived(
    !!structure ||
      !!metabolite.note ||
      metabolite.name.aliases.length > 0 ||
      producers.length > 0 ||
      consumers.length > 0 ||
      metabolite.junctions.length > 0 ||
      metabolite.cannotCross.length > 0,
  )
  const hasRegulation = $derived(targets.length > 0)

  let chosen = $state<'core' | 'regulation' | null>(null)
  const tab = $derived(chosen ?? (!hasCore && hasRegulation ? 'regulation' : 'core'))

  /** Under selvtest: trinnet røper et navn som er skjult (enzymet eller et hovedstoff). */
  function stepHidden(reaction: Reaction): boolean {
    return hiddenInReaction(reaction).length > 0
  }

  /** Enzymnavnet er skjult (eller, for et trinn uten enzym, reaksjonsnavnet ville røpet noe). */
  function nameHidden(reaction: Reaction): boolean {
    return reaction.enzyme ? app.isHidden('enzymes', reaction.enzyme) : stepHidden(reaction)
  }

  function stepName(reaction: Reaction): string {
    if (nameHidden(reaction)) return neutralStepName(graph, reaction)
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    return enzyme ? shortName(enzyme.name) : reaction.name.nb
  }

  function isozymeName(reaction: Reaction, isozymeId: string | undefined): string | null {
    if (!isozymeId) return null
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    return enzyme?.isozymes.find((i) => i.id === isozymeId)?.name.nb ?? isozymeId
  }
</script>

{#snippet reactions(list: Reaction[])}
  <ul class="dp-steps">
    {#each list as reaction (reaction.id)}
      <li>
        <button
          type="button"
          class="dp-link"
          onclick={() => app.select({ kind: 'reaction', id: reaction.id })}
        >
          <strong>{stepName(reaction)}</strong>
        </button>
        <!-- Reaksjonsnavnet nevner stoffene og antyder enzymet. -->
        {#if !stepHidden(reaction)}
          <span class="dp-muted dp-small">{reaction.name.nb}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<header class="dp-head">
  <p class="dp-over">{METABOLITE_KIND_LABELS[metabolite.kind]}</p>
  <h2>{fullName(metabolite.name)}</h2>
  <ul class="dp-tags">
    <li>
      {#if metabolite.review.status === 'checked'}
        <span class="badge badge-checked">{UI.checked}</span>
      {:else}
        <span class="badge badge-draft">{UI.draft}</span>
      {/if}
    </li>
    {#if metabolite.hub}<li class="dp-tag">{UI.hub}</li>{/if}
    {#if metabolite.carbons !== undefined}<li class="dp-tag">
        {metabolite.carbons}
        {UI.carbons}
      </li>{/if}
  </ul>
</header>

{#if hasCore && hasRegulation}
  <Tabs
    bind:active={() => tab, (id) => (chosen = id)}
    label={metabolite.name.nb}
    tabs={[
      { id: 'core', label: UI.core },
      { id: 'regulation', label: UI.regulation, count: targets.length },
    ]}
  />
{/if}

<div class="dp-body" role="tabpanel">
  {#if tab === 'core'}
    {#if !hasCore}<p class="dp-muted">{UI.noSummary}</p>{/if}
    {#if structure}
      <StructureFigure {structure} name={metabolite.name.nb} />
      {#if partner && !app.isHidden('structures', structure.id)}
        <section class="md-pair" aria-label={UI.pair}>
          <h3>
            {UI.pair}
            {#if structure.review.status === 'checked' && partner.review.status === 'checked'}
              <span class="badge badge-checked">{UI.checked}</span>
            {:else}
              <span class="badge badge-draft" title={UI.draftHint}>{UI.draft}</span>
            {/if}
          </h3>
          <PairFigure {graph} first={structure} second={partner} current={metabolite.id} />
          <p class="dp-muted dp-small md-pair-hint">{UI.pairHint}</p>
        </section>
      {/if}
    {/if}
    {#if metabolite.note}<p class="dp-lead">{metabolite.note}</p>{/if}

    {#if metabolite.name.aliases.length > 0}
      <p class="dp-muted dp-small">{UI.aliases}: {metabolite.name.aliases.join(', ')}</p>
    {/if}

    {#if producers.length > 0}
      <h3>{UI.producedBy}</h3>
      {@render reactions(producers)}
    {/if}

    {#if consumers.length > 0}
      <h3>{UI.consumedBy}</h3>
      {@render reactions(consumers)}
    {/if}

    {#if metabolite.junctions.length > 0}
      <h3>{UI.junctions}</h3>
      <ul class="dp-items">
        {#each metabolite.junctions as junction, i (i)}
          {@const pathway = graph.pathways.get(junction.pathway)}
          <li>
            <p class="dp-item-head">
              <button
                type="button"
                class="dp-link"
                onclick={() => app.select({ kind: 'pathway', id: junction.pathway })}
              >
                {pathway ? fullName(pathway.name) : junction.pathway}
              </button>
              {#if pathway}
                <span class="dp-muted">{PATHWAY_STATUS_LABELS[pathway.status]}</span>
              {/if}
            </p>
            <p>{junction.note}</p>
          </li>
        {/each}
      </ul>
    {/if}

    {#if metabolite.cannotCross.length > 0}
      <h3>{UI.cannotCross}</h3>
      <p>
        {metabolite.cannotCross.map((id) => graph.compartments.get(id)?.name.nb ?? id).join(', ')}
      </p>
    {/if}
  {:else if targets.length > 0}
    <h3>{UI.regulates}</h3>
    <ul class="dp-items">
      {#each targets as hit, i (i)}
        <RegulationItem
          regulation={hit.regulation}
          title={stepName(hit.reaction)}
          isozyme={isozymeName(hit.reaction, hit.regulation.isozyme)}
          onopen={() => app.select({ kind: 'reaction', id: hit.reaction.id })}
          masked={nameHidden(hit.reaction)}
        />
      {/each}
    </ul>
  {:else}
    <p class="dp-muted">{UI.regulatesNothing}</p>
  {/if}

  <ProteinSection {graph} metaboliteId={metabolite.id} />

  <ReviewFooter {graph} items={[{ review: metabolite.review }]} />
</div>

<style>
  .md-pair {
    margin-bottom: 1.1rem;
  }

  .md-pair h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0;
  }

  .md-pair h3 .badge {
    font-size: 0.72rem;
    letter-spacing: 0;
    text-transform: none;
  }

  .md-pair-hint {
    margin: 0.4rem 0 0;
  }
</style>
