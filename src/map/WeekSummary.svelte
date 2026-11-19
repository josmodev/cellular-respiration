<!--
  Oppsummeringen under «Moduluke» på kartet: hva den valgte moduluken inneholder, med det
  som er tegnet skilt fra det som ikke er tegnet ennå, og en knapp som tilpasser kartet
  til det som er markert. Har uken lite eller ingenting på kartet, står det her.

  Props
    summary: WeekSummary    regnet ut i src/map/week.ts
    compact: boolean        liten kartflate: veiene står som antall til man ber om navnene
    narrow: boolean         smal skjerm: også temaet og notatet står bak «vis veiene» eller
                            «vis mer», så oppsummeringen ikke tar en tredel av skjermen
    onfit: () => void       «vis området»

  Et navn i listen velger veien (detaljpanelet åpnes). Et trinn flyr kartet dit.
-->
<script lang="ts">
  import { weeksOf } from '../derive/moduleWeeks'
  import { weeksLabel, type WeekSummary, type WeekSummaryPathway } from './week'
  import { app } from '../store/app.svelte'
  import { UI, WEEK_UI } from './nb'

  interface Props {
    summary: WeekSummary
    compact?: boolean
    narrow?: boolean
    onfit: () => void
  }

  let { summary, compact = false, narrow = false, onfit }: Props = $props()

  // Vanlig mellomrom som verdi: malen ville ellers fjernet det mellom to tagger.
  const SPACE = ' '

  /** Så mange veier uten område på kartet vises før resten slås sammen til «og N til». */
  const SHORT = 4

  // Navnene står fremme for én uke på bred skjerm. På smal skjerm, og for «til og med»
  // (som fort blir alle veiene), står antallet til man ber om navnene.
  let names = $state<boolean | null>(null)
  const showNames = $derived(names ?? (!compact && summary.filter.mode === 'only'))
  // Hele listen over veier som ikke er tegnet, også dem som bare står i banearket.
  let all = $state(false)

  const filter = $derived(summary.filter)
  const title = $derived(
    filter.mode === 'only' ? WEEK_UI.week(filter.week) : WEEK_UI.upTo(filter.week),
  )
  /** «Intermediær metabolisme II», eller «Membraner og membranfysiologi (støtteuke)». */
  const theme = $derived.by(() => {
    const entry = summary.entry
    if (!entry) return ''
    return entry.role === 'support' ? `${entry.title} (${WEEK_UI.supportWeek})` : entry.title
  })
  const empty = $derived(
    summary.drawn.length === 0 &&
      summary.undrawn.length === 0 &&
      summary.steps.length === 0 &&
      summary.compartments.length === 0,
  )
  /** Sant når uken har veier å liste opp. Ellers er det ingen navn å slå av og på. */
  const hasPathways = $derived(summary.drawn.length + summary.undrawn.length > 0)
  const undrawnShown = $derived.by(() => {
    if (all) return summary.undrawn
    const onMap = summary.undrawn.filter((hit) => hit.onMap)
    return onMap.length > 0 ? onMap : summary.undrawn.slice(0, SHORT)
  })
  const undrawnRest = $derived(summary.undrawn.length - undrawnShown.length)

  /**
   * «(moduluke 11 og 13)» bak en vei som bare er «også» med: hoveduken ligger utenfor
   * valget. Alle ukene står der, som på merket i kartet, så man ser hvorfor veien er med.
   */
  function home(hit: WeekSummaryPathway): string | null {
    return hit.secondary && hit.weeks.primary !== null ? weeksLabel(weeksOf(hit.weeks)) : null
  }

  /** Smal skjerm: temaet og notatet vises først når man ber om det. */
  const detailsShown = $derived(!narrow || showNames)
  const hasDetails = $derived(theme !== '' || !!summary.entry?.note)
  /** Sant når ingenting i valget er tegnet: da viser «vis området» områdene i cellen. */
  const zonesOnly = $derived(summary.drawn.length === 0 && summary.steps.length === 0)
</script>

<!-- En tegnet vei flys til, som trinnene. En vei som ikke er tegnet, velges bare: området
     dens vises med «vis området». -->
{#snippet pathways(list: readonly WeekSummaryPathway[], fly: boolean)}
  {#each list as hit, i (hit.pathway.id)}
    {#if i > 0}<span aria-hidden="true">,{SPACE}</span>{/if}<button
      type="button"
      class="name"
      class:selected={app.isSelected('pathway', hit.pathway.id)}
      onclick={() =>
        fly
          ? app.flyTo({ kind: 'pathway', id: hit.pathway.id })
          : app.select({ kind: 'pathway', id: hit.pathway.id })}
    >
      {hit.pathway.name.nb}
    </button>{#if home(hit)}<span class="muted">{SPACE}({home(hit)})</span>{/if}
  {/each}
{/snippet}

<div class="week-summary" role="status">
  <div class="body">
    <p class="text">
      <strong>{title}</strong>{#if theme && detailsShown}<span class="theme">
          {SPACE}· {theme}
        </span>{/if}
      {#if !showNames && hasPathways}
        <span class="group">
          {WEEK_UI.countDrawn(summary.drawn.length)},
          <span class="undrawn">{WEEK_UI.countUndrawn(summary.undrawn.length)}</span>
        </span>
      {:else}
        {#if summary.drawn.length > 0}
          <span class="group">
            <span class="key">{WEEK_UI.drawn}:</span>
            {@render pathways(summary.drawn, true)}
          </span>
        {/if}
        {#if summary.undrawn.length > 0}
          <span class="group">
            <span class="key undrawn"><span aria-hidden="true">◌</span> {WEEK_UI.undrawn}:</span>
            {@render pathways(undrawnShown, false)}{#if undrawnRest > 0}{SPACE}<button
                type="button"
                class="more"
                aria-expanded="false"
                onclick={() => (all = true)}
              >
                {WEEK_UI.more(undrawnRest)}
              </button>{:else if all && summary.undrawn.length > SHORT}{SPACE}<button
                type="button"
                class="more"
                aria-expanded="true"
                onclick={() => (all = false)}
              >
                {WEEK_UI.fewer}
              </button>{/if}
          </span>
        {/if}
      {/if}
      {#if summary.steps.length > 0}
        <span class="group">
          <span class="key">{WEEK_UI.stepsOnMap}:</span>
          {#each summary.steps as step, i (step.reaction.id)}
            {#if i > 0}<span aria-hidden="true">,{SPACE}</span>{/if}<button
              type="button"
              class="name"
              class:selected={app.isSelected('reaction', step.reaction.id)}
              onclick={() => app.flyTo({ kind: 'reaction', id: step.reaction.id })}
            >
              {#if step.enzymeId && app.isHidden('enzymes', step.enzymeId)}
                <em>{UI.hiddenStep}</em>
              {:else}
                {step.name}
              {/if}
            </button>
          {/each}
        </span>
      {/if}
      {#if summary.compartments.length > 0}
        <span class="group">
          <span class="key">{WEEK_UI.marked}:</span>
          {summary.compartments.map((c) => c.name.nb).join(', ')}
        </span>
      {/if}
      {#if empty}
        <span class="group">
          {filter.mode === 'only' ? WEEK_UI.nothing : WEEK_UI.nothingUpTo}
        </span>
      {/if}
    </p>
    {#if summary.entry?.note && detailsShown && (showNames || !hasPathways)}
      <p class="note">{summary.entry.note}</p>
    {/if}
  </div>
  <p class="actions">
    {#if summary.hasArea}
      <button
        type="button"
        class="act"
        title={zonesOnly ? WEEK_UI.showAreaCellTitle : WEEK_UI.showAreaTitle}
        onclick={onfit}
      >
        {WEEK_UI.showArea}
      </button>
    {/if}
    {#if summary.entry?.link === 'kinetics'}
      <a class="act" href="#/kinetikk">{WEEK_UI.openKinetics}</a>
    {/if}
    {#if hasPathways}
      <button
        type="button"
        class="act plain"
        aria-expanded={showNames}
        onclick={() => (names = !showNames)}
      >
        {showNames ? WEEK_UI.hideNames : WEEK_UI.showNames}
      </button>
    {:else if narrow && hasDetails}
      <button
        type="button"
        class="act plain"
        aria-expanded={showNames}
        onclick={() => (names = !showNames)}
      >
        {showNames ? WEEK_UI.hideDetails : WEEK_UI.showDetails}
      </button>
    {/if}
  </p>
</div>

<style>
  /* Teksten til venstre, knappene til høyre. På smal flate står knappene under teksten. */
  .week-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.25rem 0.75rem;
    max-width: min(100%, 62rem);
    padding: 0.35rem 0.65rem;
    border: 1px solid var(--border);
    border-left: 4px solid var(--week);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    font-size: 0.82rem;
    line-height: 1.45;
  }

  p {
    margin: 0;
  }

  .body {
    flex: 1 1 18rem;
    min-width: 0;
  }

  .theme,
  .muted {
    color: var(--text-muted);
  }

  .group {
    margin-left: 0.5rem;
  }

  .key {
    font-weight: 650;
  }

  /* «Ikke tegnet ennå» har samme tegn som veiene uten kart i banearket (◌). */
  .undrawn {
    color: var(--text-muted);
  }

  .note {
    color: var(--text-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }

  button {
    font: inherit;
    cursor: pointer;
  }

  /* Et navn i listen: ser ut som en lenke, og er en knapp som velger veien. */
  .name,
  .more {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
    text-underline-offset: 2px;
    text-align: left;
  }

  .name:hover,
  .more:hover {
    text-decoration-color: currentColor;
  }

  .name.selected {
    color: var(--selection);
    font-weight: 650;
  }

  .more {
    color: var(--text-muted);
  }

  .act {
    padding: 0.15rem 0.55rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font-size: 0.8rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }

  .act:hover {
    background: var(--surface-2);
  }

  .act.plain {
    border-color: transparent;
    font-weight: 500;
    color: var(--text-muted);
  }

  @media (max-width: 720px) {
    .week-summary {
      padding: 0.3rem 0.5rem;
      font-size: 0.78rem;
    }

    .group {
      margin-left: 0.3rem;
    }
  }
</style>
