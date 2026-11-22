<!--
  Panelet «Skjul navn» i skinnen: tre brytere for selvtest. Navnene på kartet blir til
  streker, og et klikk på en strek viser navnet. Gruppene er appens egne (`app.hidden`),
  og gjelder også i banearket og detaljpanelet. Valget huskes til neste gang.

  Props
    hint   hva studenten må gjøre for å se det som er skjult på gjeldende zoomnivå
-->
<script lang="ts">
  import { app } from '../../store/app.svelte'
  import { UI } from '../nb'
  import RailSwitch from './RailSwitch.svelte'
  import { RAIL_UI } from './text'

  interface Props {
    hint: string
  }

  let { hint }: Props = $props()

  const anyHidden = $derived(
    app.hidden.enzymes || app.hidden.metabolites || app.hidden.routes || app.hidden.structures,
  )

  function hideAgain(): void {
    app.resetRevealed('enzymes')
    app.resetRevealed('metabolites')
    app.resetRevealed('routes')
    app.resetRevealed('structures')
  }
</script>

<p class="rl-p rl-muted">{RAIL_UI.hideIntro}</p>
<div class="toggles" role="group" aria-label={RAIL_UI.hideGroups}>
  <RailSwitch
    on={app.hidden.metabolites}
    label={RAIL_UI.metabolites}
    sub={RAIL_UI.metabolitesSub}
    title={UI.hideMetabolitesTitle}
    onchange={(on) => app.setHidden('metabolites', on)}
  />
  <RailSwitch
    on={app.hidden.enzymes}
    label={RAIL_UI.enzymes}
    sub={RAIL_UI.enzymesSub}
    title={UI.hideSharedTitle}
    onchange={(on) => app.setHidden('enzymes', on)}
  />
  <RailSwitch
    on={app.hidden.routes}
    label={RAIL_UI.routes}
    sub={RAIL_UI.routesSub}
    title={UI.hideRoutesTitle}
    onchange={(on) => app.setHidden('routes', on)}
  />
  <RailSwitch
    on={app.hidden.structures}
    label={RAIL_UI.structures}
    sub={RAIL_UI.structuresSub}
    title={UI.hideStructuresTitle}
    onchange={(on) => app.setHidden('structures', on)}
  />
</div>
{#if anyHidden}
  <p class="rl-p hint" role="status">{hint}</p>
  <p class="again">
    <button type="button" class="rl-btn" disabled={app.revealedCount === 0} onclick={hideAgain}>
      {RAIL_UI.hideAgain}
    </button>
    {#if app.revealedCount > 0}
      <span class="rl-muted rl-small">{RAIL_UI.revealed(app.revealedCount)}</span>
    {/if}
  </p>
{/if}

<style>
  .toggles {
    display: grid;
    gap: var(--space-0-5);
    margin: 0 -8px;
  }

  .hint {
    margin-top: var(--space-3);
    padding: var(--space-1-5) var(--space-2);
    border-radius: var(--radius-md);
    background: var(--paper-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .again {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
  }
</style>
