<!--
  «Må kunne» (`core.mustKnow`) på fanen Oversikt (design/SPEC.md 3.3): den eneste fargede
  blokken. De tre første punktene vises i sin helhet, resten ligger bak «Vis alle (N)».
  Punktene kuttes aldri (7.2): lengden er innhold, og innholdet eies av studenten.
-->
<script lang="ts">
  import Icon from '../../ui/Icon.svelte'
  import { PANEL_UI, UI } from '../nb'

  interface Props {
    points: readonly string[]
  }

  let { points }: Props = $props()

  /** Antall punkter som vises før «Vis alle» (design/SPEC.md, åpent valg 4). */
  const SHOWN = 3
  const uid = $props.id()
  let all = $state(false)
</script>

{#if points.length > 0}
  <section class="ip-must" aria-labelledby="{uid}-label">
    <h3 class="ip-label" id="{uid}-label"><Icon name="list-checks" />{UI.mustKnow}</h3>
    <ul id="{uid}-list">
      {#each points as point, i (i)}
        <li hidden={!all && i >= SHOWN}>
          <Icon name="check" /><span>{point}</span>
        </li>
      {/each}
    </ul>
    {#if points.length > SHOWN}
      <button
        type="button"
        class="ip-showall"
        aria-expanded={all}
        aria-controls="{uid}-list"
        onclick={() => (all = !all)}
      >
        {all ? PANEL_UI.showFewer : PANEL_UI.showAll(points.length)}<Icon name="chevron-down" />
      </button>
    {/if}
  </section>
{/if}
