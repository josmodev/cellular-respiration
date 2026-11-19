<!--
  Panelet «Lag» i skinnen. Foreløpig bare strukturformlene: knappen som zoomer inn til dem
  (og ut igjen). Fremheving av tema og valg av hva som tegnes, kommer når kartet tegnes om
  (INTEGRATION.md, etappe 2 og 3). På smal skjerm står fargetemaet også her.

  Props
    hasStructures   minst én stasjon har en strukturformel
    atAtom          kartet står på innerste nivå, der strukturformlene er
    narrow          smal skjerm: vis fargetemaet
    onstructures    knappen til strukturformlene
-->
<script lang="ts">
  import { theme } from '../../store/theme.svelte'
  import { THEME_CHOICES, THEME_LABELS } from '../../store/theme'
  import { RAIL_UI } from './text'

  interface Props {
    hasStructures: boolean
    atAtom: boolean
    narrow: boolean
    onstructures: () => void
  }

  let { hasStructures, atAtom, narrow, onstructures }: Props = $props()
</script>

<h3 class="rl-h first">{RAIL_UI.structuresHeading}</h3>
{#if hasStructures}
  <p class="rl-p">
    <button type="button" class="rl-btn" aria-pressed={atAtom} onclick={onstructures}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M 8 1.6 L 13.6 4.8 V 11.2 L 8 14.4 L 2.4 11.2 V 4.8 Z" />
      </svg>
      {atAtom ? RAIL_UI.fromStructures : RAIL_UI.toStructures}
    </button>
  </p>
  <p class="rl-p rl-muted rl-small">{RAIL_UI.structuresText}</p>
{:else}
  <p class="rl-p rl-muted">{RAIL_UI.noStructures}</p>
{/if}

{#if narrow}
  <h3 class="rl-h">{RAIL_UI.theme}</h3>
  <div class="rl-seg" role="group" aria-label={RAIL_UI.theme}>
    {#each THEME_CHOICES as choice (choice)}
      <button
        type="button"
        aria-pressed={theme.choice === choice}
        onclick={() => theme.set(choice)}
      >
        {THEME_LABELS[choice]}
      </button>
    {/each}
  </div>
{/if}

<p class="rl-p rl-muted rl-small later">{RAIL_UI.layersLater}</p>

<style>
  .first {
    margin-top: 4px;
  }

  .rl-btn svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }

  .rl-btn[aria-pressed='true'] {
    border-color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--ink);
  }

  .later {
    margin: 14px 0 0;
    padding-top: 8px;
    border-top: 1px solid var(--paper-rule);
  }
</style>
