<!--
  Panelet «Moduluke» i skinnen: ukene med tema og antall veier, valget mellom «bare
  denne» og «til og med», og oppsummeringen av det som er valgt (det som før sto i et
  banner over kartet).

  Props
    graph   innholdet: ukene, temaene og veiene
    map     layouten, til oppsummeringen (hva som er tegnet)
    onfit   «Vis ukens veier»: tilpass kartet til det som er markert

  Valget ligger i `app.week` og står i adressen (?moduluke=14&modus=tom). Et nytt trykk
  på den valgte uken, eller «Fjern markeringen», går tilbake til alle uker. En tegnet vei
  og et trinn flyr kartet dit. En vei som ikke er tegnet, velges bare (detaljpanelet åpnes).
-->
<script lang="ts">
  import type { MapLayout } from '../../derive/layout'
  import { pathwaysInFilter, type WeekMode, weekIndex, weeksOf } from '../../derive/moduleWeeks'
  import type { Graph } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import { UI, WEEK_UI } from '../nb'
  import { weekSummary, weeksLabel, type WeekSummaryPathway } from '../week'
  import { RAIL_UI } from './text'

  interface Props {
    graph: Graph
    map: MapLayout
    onfit: () => void
  }

  let { graph, map, onfit }: Props = $props()

  /** Så mange veier uten område på kartet vises før resten slås sammen til «og N flere». */
  const SHORT = 4

  const weeks = $derived(
    weekIndex(graph).weeks.map((week) => ({
      week,
      entry: graph.moduleWeeks.get(week),
      count: pathwaysInFilter(graph, { week, mode: 'only' }).length,
    })),
  )
  const active = $derived(app.week)
  const summary = $derived(active ? weekSummary(graph, map, active) : null)

  let all = $state(false)
  const undrawnShown = $derived.by(() => {
    if (!summary) return []
    if (all) return summary.undrawn
    const onMap = summary.undrawn.filter((hit) => hit.onMap)
    return onMap.length > 0 ? onMap : summary.undrawn.slice(0, SHORT)
  })
  const undrawnRest = $derived(summary ? summary.undrawn.length - undrawnShown.length : 0)
  const empty = $derived(
    summary !== null &&
      summary.drawn.length === 0 &&
      summary.undrawn.length === 0 &&
      summary.steps.length === 0 &&
      summary.compartments.length === 0,
  )
  /** Ingenting av valget er tegnet: da viser «Vis ukens veier» områdene i cellen. */
  const zonesOnly = $derived(
    summary !== null && summary.drawn.length === 0 && summary.steps.length === 0,
  )

  function pick(week: number): void {
    app.setWeek(active?.week === week ? null : { week, mode: active?.mode ?? 'only' })
  }

  function setMode(mode: WeekMode): void {
    if (active) app.setWeek({ week: active.week, mode })
  }

  /** «Moduluke 12: Proteiner, enzymer og enzymkinetikk (støtteuke)». */
  function titleOf(week: number): string {
    const entry = graph.moduleWeeks.get(week)
    if (!entry) return WEEK_UI.week(week)
    const support = entry.role === 'support' ? ` (${WEEK_UI.supportWeek})` : ''
    return `${WEEK_UI.week(week)}: ${entry.title}${support}`
  }

  /** «(moduluke 11 og 13)» bak en vei som bare er «også» med i valget. */
  function home(hit: WeekSummaryPathway): string | null {
    return hit.secondary && hit.weeks.primary !== null ? weeksLabel(weeksOf(hit.weeks)) : null
  }
</script>

{#snippet pathways(list: readonly WeekSummaryPathway[], planned: boolean)}
  <ul class:planned>
    {#each list as hit (hit.pathway.id)}
      <li>
        <button
          type="button"
          class="rl-link"
          class:selected={app.isSelected('pathway', hit.pathway.id)}
          onclick={() =>
            planned
              ? app.select({ kind: 'pathway', id: hit.pathway.id })
              : app.flyTo({ kind: 'pathway', id: hit.pathway.id })}
        >
          {hit.pathway.name.nb}
        </button>
        {#if home(hit)}<span class="rl-muted"> ({home(hit)})</span>{/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div class="weeks" role="group" aria-label={RAIL_UI.weekList}>
  {#each weeks as row (row.week)}
    <button
      type="button"
      class:covered={active?.mode === 'upto' && row.week < active.week}
      class:support={row.entry?.role === 'support'}
      aria-pressed={active?.week === row.week}
      title={titleOf(row.week)}
      onclick={() => pick(row.week)}
    >
      <b>{row.week}</b>
      <span class="theme">{row.entry?.title ?? WEEK_UI.week(row.week)}</span>
      <i>{row.count > 0 ? row.count : ''}</i>
      {#if row.count > 0}<span class="visually-hidden">{RAIL_UI.weekCount(row.count)}</span>{/if}
    </button>
  {/each}
</div>

<div class="modes">
  <div class="rl-seg" role="group" aria-label={RAIL_UI.modeGroup}>
    <button
      type="button"
      aria-pressed={(active?.mode ?? 'only') === 'only'}
      title={WEEK_UI.onlyTitle}
      disabled={!active}
      onclick={() => setMode('only')}
    >
      {WEEK_UI.only}
    </button>
    <button
      type="button"
      aria-pressed={active?.mode === 'upto'}
      title={WEEK_UI.uptoTitle}
      disabled={!active}
      onclick={() => setMode('upto')}
    >
      {WEEK_UI.upto}
    </button>
  </div>
  {#if active}
    <button
      type="button"
      class="rl-btn quiet"
      title={RAIL_UI.clearWeekTitle}
      onclick={() => app.setWeek(null)}
    >
      {RAIL_UI.clearWeek}
    </button>
  {/if}
</div>

{#if summary}
  <div class="summary" role="status">
    <p class="rl-h kicker">
      {summary.filter.mode === 'only'
        ? WEEK_UI.week(summary.filter.week)
        : WEEK_UI.upTo(summary.filter.week)}
    </p>
    {#if summary.entry}
      <p class="rl-p rl-muted">
        {summary.entry.title}{summary.entry.role === 'support' ? ` (${WEEK_UI.supportWeek})` : ''}
      </p>
      {#if summary.entry.note}<p class="rl-p rl-muted rl-small">{summary.entry.note}</p>{/if}
    {/if}

    {#if summary.drawn.length > 0}
      <h3>{WEEK_UI.drawn} ({summary.drawn.length})</h3>
      {@render pathways(summary.drawn, false)}
    {/if}
    {#if summary.undrawn.length > 0}
      <h3>{WEEK_UI.undrawn} ({summary.undrawn.length})</h3>
      {@render pathways(undrawnShown, true)}
      {#if undrawnRest > 0}
        <button
          type="button"
          class="rl-link more"
          aria-expanded="false"
          onclick={() => (all = true)}
        >
          {WEEK_UI.more(undrawnRest)}
        </button>
      {:else if all && summary.undrawn.length > SHORT}
        <button
          type="button"
          class="rl-link more"
          aria-expanded="true"
          onclick={() => (all = false)}
        >
          {WEEK_UI.fewer}
        </button>
      {/if}
    {/if}
    {#if summary.steps.length > 0}
      <h3>{WEEK_UI.stepsOnMap} ({summary.steps.length})</h3>
      <ul>
        {#each summary.steps as step (step.reaction.id)}
          <li>
            <button
              type="button"
              class="rl-link"
              class:selected={app.isSelected('reaction', step.reaction.id)}
              onclick={() => app.flyTo({ kind: 'reaction', id: step.reaction.id })}
            >
              {#if step.enzymeId && app.isHidden('enzymes', step.enzymeId)}
                <em>{UI.hiddenStep}</em>
              {:else}
                {step.name}
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if summary.compartments.length > 0}
      <p class="rl-p marked">
        <b>{WEEK_UI.marked}:</b>
        {summary.compartments.map((c) => c.name.nb).join(', ')}
      </p>
    {/if}
    {#if empty}
      <p class="rl-p rl-muted">
        {summary.filter.mode === 'only' ? WEEK_UI.nothing : WEEK_UI.nothingUpTo}
      </p>
    {/if}
    {#if summary.hasArea || summary.entry?.link === 'kinetics'}
      <p class="actions">
        {#if summary.hasArea}
          <button
            type="button"
            class="rl-btn"
            title={zonesOnly ? WEEK_UI.showAreaCellTitle : WEEK_UI.showAreaTitle}
            onclick={onfit}
          >
            {RAIL_UI.showWeekArea}
          </button>
        {/if}
        {#if summary.entry?.link === 'kinetics'}
          <a class="rl-btn" href="#/kinetikk">{WEEK_UI.openKinetics}</a>
        {/if}
      </p>
    {/if}
  </div>
{/if}

<style>
  .weeks {
    display: grid;
    gap: var(--space-0-5);
    margin-bottom: var(--space-2);
  }

  .weeks button {
    position: relative;
    display: grid;
    grid-template-columns: 26px 1fr auto;
    gap: var(--space-2);
    align-items: baseline;
    padding: var(--space-1) var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }

  @media (hover: hover) {
    .weeks button:hover {
      background: color-mix(in oklab, var(--ink) 7%, transparent);
    }
  }

  .weeks b {
    font-variant-numeric: tabular-nums;
  }

  .theme {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  .weeks i {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-style: normal;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  /* Støtteuker har ingen egne veier: tallet står svakere. */
  .weeks .support b {
    font-weight: var(--weight-regular);
    color: var(--text-muted);
  }

  /* «Til og med»: ukene før den valgte er med. Strek i ukefargen langs venstre kant. */
  .weeks button.covered {
    box-shadow: inset 3px 0 0 var(--week);
    border-radius: var(--radius-sm) var(--radius-md) var(--radius-md) var(--radius-sm);
  }

  .weeks button[aria-pressed='true'] {
    background: var(--week);
    color: var(--week-contrast);
  }

  .weeks button[aria-pressed='true'] .theme,
  .weeks button[aria-pressed='true'] i,
  .weeks button[aria-pressed='true'] b {
    color: var(--week-contrast);
  }

  .modes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
  }

  .modes .rl-seg button:disabled {
    cursor: default;
    opacity: 0.55;
  }

  .summary {
    margin-top: var(--space-3);
    padding-top: var(--space-2);
    border-top: 1px solid var(--paper-rule);
  }

  .kicker {
    margin-top: var(--space-0-5);
    color: var(--week);
  }

  h3 {
    margin: var(--space-3) 0 var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    color: var(--ink);
  }

  ul {
    margin: 0;
    padding-left: var(--space-4);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  ul.planned .rl-link {
    color: var(--text-muted);
    font-style: italic;
  }

  .rl-link.selected {
    color: var(--selection);
    font-weight: var(--weight-semibold);
  }

  .more {
    margin: var(--space-0-5) 0 0 var(--space-4);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  .marked {
    margin-top: var(--space-2);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5);
    margin: var(--space-3) 0 0;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (max-width: 720px), (pointer: coarse) {
    .weeks button {
      min-height: 40px;
      align-items: center;
    }
  }
</style>
