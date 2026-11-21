<!--
  Panelet «Følg» i skinnen: reisene («Følg et molekyl», content/journeys). Hver reise kan
  startes fra begynnelsen, eller fortsettes fra trinnet den sist ble forlatt på (huskes i
  nettleseren). Under står reisene som er planlagt, stiplet og uten løfter om innhold.

  Props
    journeys   reisene som er lagt inn: tittel og undertittel
    onstart    en reise startes (MapView lukker panelet)
-->
<script lang="ts">
  import { journey } from '../../store/journey.svelte'
  import { RAIL_UI } from './text'

  interface Props {
    journeys: readonly { id: string; title: string; subtitle?: string }[]
    onstart?: () => void
  }

  let { journeys, onstart }: Props = $props()

  function start(id: string, resume: boolean): void {
    if (resume) journey.resume(id)
    else journey.start(id)
    onstart?.()
  }
</script>

<p class="rl-p rl-muted intro">{RAIL_UI.followIntro}</p>
<ul class="journeys">
  {#each journeys as item (item.id)}
    {@const at = journey.savedStepNumber(item.id)}
    {@const running = journey.id === item.id}
    <li class:running>
      <span class="title">{item.title}</span>
      {#if item.subtitle}<span class="sub">{item.subtitle}</span>{/if}
      <span class="actions">
        <button
          type="button"
          class="rl-btn"
          class:primary={!at || at <= 1}
          onclick={() => start(item.id, false)}
        >
          {running ? RAIL_UI.followRestart : RAIL_UI.followStart}
        </button>
        {#if at && at > 1}
          <button type="button" class="rl-btn primary" onclick={() => start(item.id, true)}>
            {RAIL_UI.followResume(at)}
          </button>
        {/if}
      </span>
    </li>
  {/each}
  {#each RAIL_UI.followPlanned as planned (planned)}
    <li class="planned">
      <span class="title">{planned}</span>
      <span class="sub">{RAIL_UI.followPlannedNote}</span>
    </li>
  {/each}
</ul>
<p class="rl-p rl-muted rl-small">{RAIL_UI.followKeys}</p>

<style>
  .journeys {
    display: grid;
    gap: 8px;
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    gap: 1px;
    padding: 9px 11px;
    border: 1px solid var(--paper-rule);
    border-radius: 10px;
  }

  li.running {
    border-color: var(--trail-ink);
  }

  li.planned {
    border-style: dashed;
    color: var(--text-muted);
  }

  .title {
    font: 600 15px/1.2 var(--font-atlas);
    color: var(--ink);
  }

  .planned .title {
    color: var(--text-muted);
  }

  .sub {
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .planned .sub {
    font-style: italic;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 7px;
  }

  /*
   * Lav skjerm (320 × 568): panelet er bare et par hundre piksler høyt. Innledningen faller
   * bort og knappene står til høyre for tittelen, så alle reisene vises uten å rulle.
   */
  @media (max-width: 720px) and (max-height: 620px) {
    .intro {
      display: none;
    }

    li:not(.planned) {
      grid-template-columns: 1fr auto;
      column-gap: 8px;
      align-items: center;
    }

    li:not(.planned) .title,
    li:not(.planned) .sub {
      grid-column: 1;
    }

    .actions {
      grid-column: 2;
      grid-row: 1 / span 2;
      flex-direction: column;
      align-items: stretch;
      gap: 4px;
      margin-top: 0;
    }
  }
</style>
