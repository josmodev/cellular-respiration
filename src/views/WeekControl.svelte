<!--
  «Moduluke»: velg én moduluke, og om bare den eller alt til og med den skal markeres.
  Brukes over kartet og over veivelgeren i banearket. Valget ligger i `app.week` og står
  i adressen (?moduluke=13&modus=tom), så det følger med mellom visningene og kan deles.

  Moduluke er ukenummeret i blokken (10–30). Kalenderuker vises og regnes aldri.

  Props
    graph: Graph     innholdet. Ukene som kan velges og temaene deres regnes ut fra det.
    brief: boolean   bare ukene, uten valget mellom «bare denne» og «til og med». Brukes
                     når kartflaten er liten (smal skjerm med detaljarket åpent). Ukene
                     før den valgte har fortsatt strek under seg når «til og med» gjelder.
    oneLine: boolean smal skjerm: hold kontrollen på én linje (se under). Kartet bruker det.

  Med `oneLine` på smal skjerm: når en uke er valgt, står valget mellom «bare» og «t.o.m.»
  på samme linje som ukene, og ordet «Moduluke» foran ukene viker for det. Brukes over
  kartet, der oppsummeringen rett under begynner med «Moduluke N». Hver knapp har hele
  teksten som tittel og aria-label.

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
    brief?: boolean
    oneLine?: boolean
  }

  let { graph, brief = false, oneLine = false }: Props = $props()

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
  <div
    class="week-control"
    class:one-line={oneLine && active !== null && !brief}
    role="group"
    aria-label={WEEK_UI.label}
  >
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
    {#if active && !brief}
      <span class="modes" role="group" aria-label={WEEK_UI.modeGroup}>
        <button
          type="button"
          aria-pressed={active.mode === 'only'}
          aria-label={WEEK_UI.only}
          title={WEEK_UI.onlyTitle}
          onclick={() => setMode('only')}
        >
          <span class="full">{WEEK_UI.only}</span><span class="short">{WEEK_UI.onlyShort}</span>
        </button>
        <button
          type="button"
          aria-pressed={active.mode === 'upto'}
          aria-label={WEEK_UI.upto}
          title={WEEK_UI.uptoTitle}
          onclick={() => setMode('upto')}
        >
          <span class="full">{WEEK_UI.upto}</span><span class="short">{WEEK_UI.uptoShort}</span>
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
    gap: 0.3rem;
    padding: 0.3rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) + 3px);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  .label {
    padding: 0 0.4rem 0 0.45rem;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--text-muted);
  }

  button {
    padding: 0.25rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: var(--surface-2);
  }

  /* Ukene står tett, som én rekke, så de leses som en skala fra tidlig til sent. */
  .weeks {
    display: inline-flex;
  }

  .week {
    min-width: 2.1rem;
    padding: 0.25rem 0.35rem;
    border-radius: 0;
    font-variant-numeric: tabular-nums;
  }

  .week + .week {
    margin-left: -1px;
  }

  .week:first-child {
    border-radius: var(--radius) 0 0 var(--radius);
  }

  .week:last-child {
    border-radius: 0 var(--radius) var(--radius) 0;
  }

  /* Støtteuker har ingen egne veier: tallet står svakere. */
  .week.support {
    color: var(--text-muted);
    font-weight: 500;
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
    font-weight: 600;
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
    margin-left: 0.15rem;
  }

  .modes button {
    padding: 0.25rem 0.5rem;
    font-weight: 500;
    font-size: 0.8rem;
  }

  .modes button:first-child {
    border-radius: var(--radius) 0 0 var(--radius);
  }

  .modes button:last-child {
    margin-left: -1px;
    border-radius: 0 var(--radius) var(--radius) 0;
  }

  /* Modusen er et valg mellom to, ikke en markering: den får ikke ukefargen. */
  .modes button[aria-pressed='true'] {
    border-color: var(--text-muted);
    background: var(--surface-2);
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--week);
  }

  .short {
    display: none;
  }

  @media (max-width: 720px) {
    .label {
      padding-left: 0.3rem;
      font-size: 0.75rem;
    }

    /* Én linje: ordet foran ukene viker, og valget mellom to står i kort form. */
    .one-line .label,
    .one-line .full {
      display: none;
    }

    .one-line .short {
      display: inline;
    }

    .one-line .modes {
      margin-left: auto;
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
