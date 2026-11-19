<!--
  Panelet «Følg» i skinnen. Reisene («Følg et molekyl») ligger i content/journeys, og
  regnskapet regnes ut i src/derive/journey.ts, men visningen på kartet er ikke bygget
  ennå (INTEGRATION.md, etappe 5). Til da lister panelet reisene og sier at de kommer.

  Props
    journeys   reisene som er lagt inn: tittel og undertittel
-->
<script lang="ts">
  import { RAIL_UI } from './text'

  interface Props {
    journeys: readonly { id: string; title: string; subtitle?: string }[]
  }

  let { journeys }: Props = $props()
</script>

<p class="rl-p rl-muted">{RAIL_UI.followIntro}</p>
<ul class="journeys">
  {#each journeys as journey (journey.id)}
    <li>
      <span class="title">{journey.title}</span>
      {#if journey.subtitle}<span class="sub">{journey.subtitle}</span>{/if}
      <span class="actions">
        <button type="button" class="rl-btn primary" disabled>{RAIL_UI.followStart}</button>
        <span class="soon">{RAIL_UI.followSoon}</span>
      </span>
    </li>
  {/each}
</ul>
<p class="rl-p rl-muted rl-small">{RAIL_UI.followSoonText}</p>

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

  .title {
    font: 600 15px/1.2 var(--font-atlas);
    color: var(--ink);
  }

  .sub {
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 7px;
  }

  .soon {
    font-size: 11.5px;
    font-style: italic;
    color: var(--text-muted);
  }
</style>
