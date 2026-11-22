<!--
  «Moduluke»: velg én moduluke, og om bare den eller alt til og med den skal markeres.
  Brukes over veivelgeren i banearket (kartet har «Moduluke» i skinnen, WeekPanel.svelte). Valget ligger i `app.week` og står
  i adressen (?moduluke=13&modus=tom), så det følger med mellom visningene og kan deles.

  Moduluke er ukenummeret i blokken (10–30). Kalenderuker vises og regnes aldri.

  Props
    graph: Graph     innholdet. Ukene som kan velges og temaene deres regnes ut fra det.

  Tastatur: hver uke er en knapp (Tab, så Enter eller mellomrom). Et nytt trykk på den
  valgte uken går tilbake til «Alle».
-->
<script lang="ts">
  import { type WeekMode, weekIndex } from '../derive/moduleWeeks'
  import { WEEK_UI } from '../map/nb'
  import type { Graph } from '../model/graph'
  import { app } from '../store/app.svelte'

  interface Props {
    graph: Graph
  }

  let { graph }: Props = $props()

  const weeks = $derived(weekIndex(graph).weeks)
  const active = $derived(app.week)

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
</script>

{#if weeks.length > 0}
  <div class="week-control" role="group" aria-label={WEEK_UI.label}>
    <span class="label" aria-hidden="true">{WEEK_UI.label}</span>
    <button
      type="button"
      class="all"
      aria-pressed={active === null}
      title={WEEK_UI.allTitle}
      onclick={() => app.setWeek(null)}
    >
      {WEEK_UI.all}
    </button>
    <span class="weeks">
      {#each weeks as week (week)}
        <button
          type="button"
          class="week"
          class:support={graph.moduleWeeks.get(week)?.role === 'support'}
          class:covered={active?.mode === 'upto' && week < active.week}
          aria-pressed={active?.week === week}
          aria-label={titleOf(week)}
          title={titleOf(week)}
          onclick={() => pick(week)}
        >
          {week}
        </button>
      {/each}
    </span>
    {#if active}
      <span class="modes" role="group" aria-label={WEEK_UI.modeGroup}>
        <button
          type="button"
          aria-pressed={active.mode === 'only'}
          aria-label={WEEK_UI.only}
          title={WEEK_UI.onlyTitle}
          onclick={() => setMode('only')}
        >
          {WEEK_UI.only}
        </button>
        <button
          type="button"
          aria-pressed={active.mode === 'upto'}
          aria-label={WEEK_UI.upto}
          title={WEEK_UI.uptoTitle}
          onclick={() => setMode('upto')}
        >
          {WEEK_UI.upto}
        </button>
      </span>
    {/if}
  </div>
{/if}

<style>
  .week-control {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--shadow-2);
  }

  .label {
    padding: 0 var(--space-1-5) 0 var(--space-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    color: var(--text-muted);
  }

  button {
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  button:hover {
    background: var(--surface-2);
  }

  /* Berøring: hver knapp får 44 px trykkflate i høyden uten å endre utseendet. Ukene står
     kant i kant, så bredden er allerede hele knappen. */
  @media (pointer: coarse) {
    button {
      position: relative;
    }

    button::after {
      content: '';
      position: absolute;
      inset: 50% auto auto 50%;
      width: max(100%, 44px);
      height: 44px;
      transform: translate(-50%, -50%);
    }

    .week::after {
      width: 100%;
    }
  }

  /* Ukene står tett, som én rekke, så de leses som en skala fra tidlig til sent. */
  .weeks {
    display: inline-flex;
  }

  .week {
    min-width: 2.1rem;
    padding: var(--space-1) var(--space-1-5);
    border-radius: 0;
    font-variant-numeric: tabular-nums;
  }

  .week + .week {
    margin-left: -1px;
  }

  .week:first-child {
    border-radius: var(--radius-md) 0 0 var(--radius-md);
  }

  .week:last-child {
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }

  /* Støtteuker har ingen egne veier: tallet står svakere. */
  .week.support {
    color: var(--text-muted);
    font-weight: var(--weight-regular);
  }

  /* «Til og med»: ukene før den valgte er med, og får en strek i ukefargen under tallet. */
  .week.covered {
    box-shadow: inset 0 -3px 0 var(--week);
    color: var(--text);
  }

  button[aria-pressed='true'],
  .week.support[aria-pressed='true'] {
    position: relative;
    border-color: var(--week);
    background: var(--week);
    color: var(--week-contrast);
    font-weight: var(--weight-semibold);
  }

  button[aria-pressed='true']:hover {
    background: var(--week);
    filter: brightness(1.1);
  }

  /* «Alle» er hviletilstanden: ingenting er markert, så knappen får ikke ukefargen. */
  .all[aria-pressed='true'],
  .all[aria-pressed='true']:hover {
    border-color: var(--border);
    background: var(--surface-2);
    color: var(--text);
    filter: none;
  }

  .modes {
    display: inline-flex;
    margin-left: var(--space-0-5);
  }

  .modes button {
    padding: var(--space-1) var(--space-2);
    font-weight: var(--weight-regular);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .modes button:first-child {
    border-radius: var(--radius-md) 0 0 var(--radius-md);
  }

  .modes button:last-child {
    margin-left: -1px;
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }

  /* Modusen er et valg mellom to, ikke en markering: den får ikke ukefargen. */
  .modes button[aria-pressed='true'] {
    border-color: var(--text-muted);
    background: var(--surface-2);
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--week);
  }

  @media (max-width: 720px) {
    .label {
      padding-left: var(--space-1);
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
    }

    .week {
      min-width: 1.9rem;
    }
  }

  @media print {
    .week-control {
      display: none;
    }
  }
</style>
