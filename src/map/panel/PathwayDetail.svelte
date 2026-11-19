<!--
  Detaljer for én vei. En bygget vei viser sammendrag, nettoregnskap (regnet ut fra
  trinnene) og trinnlisten. En planlagt vei viser hvor den kobles til kartet. En vei som
  er skrevet men ikke tegnet ennå (status drafted), vises som en bygget vei, med et notat
  om at trinnene foreløpig bare står i banearket.
-->
<script lang="ts">
  import { ledgerEntries, pathwayLedger } from '../../derive/energy'
  import { weekIndex } from '../../derive/moduleWeeks'
  import { type Graph, pathwaySteps } from '../../model/graph'
  import { fullName, shortName } from '../../model/names'
  import type { Pathway } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { formatCoefficient, formatNumber, PATHWAY_STATUS_LABELS, UI } from '../nb'
  import ReviewFooter from './ReviewFooter.svelte'
  import { hiddenInReaction, metaboliteHidden } from './selftest'
  import Tabs from './Tabs.svelte'
  import WeekInfo from './WeekInfo.svelte'
  import WeekTags from './WeekTags.svelte'

  interface Props {
    graph: Graph
    pathway: Pathway
  }

  let { graph, pathway }: Props = $props()

  let tab = $state<'core' | 'regulation'>('core')

  // Sammendragene er fritekst og nevner både enzymer og metabolitter. Under selvtest
  // holdes de tilbake til man ber om dem.
  let showText = $state(false)
  const textHidden = $derived((app.hidden.enzymes || app.hidden.metabolites) && !showText)

  const planned = $derived(pathway.status === 'planned')
  /** Modulukene veien hører til (src/derive/moduleWeeks.ts). */
  const weeks = $derived(weekIndex(graph).pathways.get(pathway.id))
  const steps = $derived(pathwaySteps(graph, pathway.id))
  const net = $derived(ledgerEntries(graph, pathwayLedger(graph, pathway.id)))
  const used = $derived(net.filter((e) => e.amount < 0))
  const made = $derived(net.filter((e) => e.amount > 0))

  /** Metabolittene som har en forgrening til denne veien, med teksten som står der. */
  const connections = $derived(
    [...graph.metabolites.values()].flatMap((m) =>
      m.junctions
        .filter((j) => j.pathway === pathway.id)
        .map((j) => ({ metabolite: m, note: j.note })),
    ),
  )

  const phases = $derived.by(() => {
    const groups: { phase: string | undefined; steps: typeof steps }[] = []
    for (const step of steps) {
      const last = groups[groups.length - 1]
      if (last && last.phase === step.step.phase) last.steps.push(step)
      else groups.push({ phase: step.step.phase, steps: [step] })
    }
    return groups
  })
</script>

{#snippet side(entries: typeof net)}
  {#each entries as entry, i (entry.id)}
    {#if i > 0}<span aria-hidden="true">+</span>{/if}
    <span>
      {formatCoefficient(Math.abs(entry.amount))}{#if metaboliteHidden(graph, entry.id)}<button
          type="button"
          class="dp-blank"
          onclick={() => app.reveal('metabolites', entry.id)}
          aria-label={UI.hiddenName}
        >
          ?
        </button>{:else}{entry.metabolite
          ? entry.metabolite.kind === 'main'
            ? entry.metabolite.name.nb
            : shortName(entry.metabolite.name)
          : entry.id}{/if}
    </span>
  {/each}
{/snippet}

<header class="dp-head">
  <p class="dp-over">{UI.pathway} · {PATHWAY_STATUS_LABELS[pathway.status]}</p>
  <h2>{fullName(pathway.name)}</h2>
  {#if !planned}
    <ul class="dp-tags">
      <li>
        {#if pathway.review.status === 'checked'}
          <span class="badge badge-checked">{UI.checked}</span>
        {:else}
          <span class="badge badge-draft">{UI.draft}</span>
        {/if}
      </li>
      {#if weeks}<WeekTags {weeks} />{/if}
      {#each pathway.compartments as id (id)}
        <li class="dp-tag">{graph.compartments.get(id)?.name.nb ?? id}</li>
      {/each}
    </ul>
  {:else if weeks && weeks.primary !== null}
    <ul class="dp-tags"><WeekTags {weeks} /></ul>
  {/if}
</header>

{#if planned}
  <div class="dp-body">
    <p class="dp-lead">{UI.planned}</p>
    {#if pathway.name.aliases.length > 0}
      <p class="dp-muted dp-small">{UI.aliases}: {pathway.name.aliases.join(', ')}</p>
    {/if}
    {#if connections.length > 0}
      <h3>{UI.connectsAt}</h3>
      <ul class="dp-items">
        {#each connections as connection, i (i)}
          <li>
            <p class="dp-item-head">
              {#if metaboliteHidden(graph, connection.metabolite.id)}
                <button
                  type="button"
                  class="dp-blank"
                  onclick={() => app.reveal('metabolites', connection.metabolite.id)}
                  aria-label={UI.hiddenName}
                >
                  ?
                </button>
              {:else}
                <button
                  type="button"
                  class="dp-link"
                  onclick={() => app.select({ kind: 'metabolite', id: connection.metabolite.id })}
                >
                  {fullName(connection.metabolite.name)}
                </button>
              {/if}
            </p>
            {#if !metaboliteHidden(graph, connection.metabolite.id)}
              <p>{connection.note}</p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if weeks}<WeekInfo {graph} {weeks} />{/if}
  </div>
{:else}
  <Tabs
    bind:active={tab}
    label={pathway.name.nb}
    tabs={[
      { id: 'core', label: UI.core },
      { id: 'regulation', label: UI.regulation, disabled: !pathway.regulationSummary },
    ]}
  />

  <div class="dp-body" role="tabpanel">
    {#if textHidden && (tab === 'regulation' ? pathway.regulationSummary : pathway.summary)}
      <p class="dp-muted">
        {UI.hiddenSummary}
        <button type="button" class="dp-link" onclick={() => (showText = true)}>
          {UI.showAnyway}
        </button>
      </p>
    {/if}
    {#if tab === 'core'}
      {#if pathway.status === 'drafted'}
        <p class="dp-muted">{UI.drafted}</p>
      {/if}
      {#if pathway.summary && !textHidden}<p class="dp-lead">{pathway.summary}</p>{/if}

      {#if net.length > 0}
        <h3>{UI.net}</h3>
        <div class="dp-equation">
          <p class="dp-equation-row">
            {@render side(used)}
            <span class="dp-arrow">→</span>
            {@render side(made)}
          </p>
        </div>
        <p class="dp-muted dp-small" style:margin-top="0.4rem">{UI.netHint}</p>
      {/if}

      {#if steps.length > 0}
        <h3>{UI.steps}</h3>
        {#each phases as group, g (g)}
          {#if group.phase}<p class="dp-phase">{group.phase}</p>{/if}
          <ol class="dp-steps">
            {#each group.steps as step (step.index)}
              <li>
                <span class="dp-step-number">{step.number}</span>
                <button
                  type="button"
                  class="dp-link"
                  onclick={() => app.flyTo({ kind: 'reaction', id: step.reaction.id })}
                >
                  {#if step.enzyme ? app.isHidden('enzymes', step.enzyme.id) : hiddenInReaction(step.reaction).length > 0}
                    <span class="dp-muted"><em>{UI.hiddenStep}</em></span>
                  {:else}
                    {step.enzyme ? step.enzyme.name.nb : step.reaction.name.nb}
                  {/if}
                </button>
                {#if step.step.times !== 1}
                  <span class="dp-muted dp-small">×{formatNumber(step.step.times)}</span>
                {/if}
              </li>
            {/each}
          </ol>
        {/each}
        <p style:margin-top="0.8rem">
          <a href="#/ark/{pathway.id}">{UI.openSheet}</a>
        </p>
      {/if}
    {:else if pathway.regulationSummary}
      {#if !textHidden}<p class="dp-lead">{pathway.regulationSummary}</p>{/if}
    {:else}
      <p class="dp-muted">{UI.noSummary}</p>
    {/if}

    {#if weeks}<WeekInfo {graph} {weeks} />{/if}

    <ReviewFooter {graph} items={[{ review: pathway.review }]} />
  </div>
{/if}
