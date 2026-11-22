<!--
  Velger for fargetema i topplinjen: lyst, mørkt eller som systemet. På brede skjermer er
  det tre valg side om side (radiogruppe, piltaster bytter). På telefon er det én knapp
  som blar gjennom de samme valgene, så topplinjen ikke blir for bred.
-->
<script lang="ts">
  import { theme } from '../store/theme.svelte'
  import { nextChoice, THEME_CHOICES, THEME_LABELS, type ThemeChoice } from '../store/theme'

  const next = $derived(nextChoice(theme.choice))
  const cycleLabel = $derived(
    `Fargetema: ${THEME_LABELS[theme.choice]}. Bytt til ${THEME_LABELS[next]}.`,
  )
</script>

{#snippet icon(choice: ThemeChoice)}
  <svg
    viewBox="0 0 16 16"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {#if choice === 'light'}
      <circle cx="8" cy="8" r="2.75" />
      <path
        d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.06 1.06M11.54 11.54l1.06 1.06M3.4 12.6l1.06-1.06M11.54 4.46l1.06-1.06"
      />
    {:else if choice === 'dark'}
      <path d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1z" />
    {:else}
      <rect x="1.75" y="2.5" width="12.5" height="8.5" rx="1.25" />
      <path d="M5.5 13.75h5M8 11v2.75" />
    {/if}
  </svg>
{/snippet}

<div class="segmented" role="radiogroup" aria-label="Fargetema">
  {#each THEME_CHOICES as choice (choice)}
    <label title={THEME_LABELS[choice]}>
      <input
        type="radio"
        name="fargetema"
        value={choice}
        checked={theme.choice === choice}
        onchange={() => theme.set(choice)}
      />
      <span class="segment">
        {@render icon(choice)}
        <span class="visually-hidden">{THEME_LABELS[choice]}</span>
      </span>
    </label>
  {/each}
</div>

<button
  type="button"
  class="cycle"
  aria-label={cycleLabel}
  title={cycleLabel}
  onclick={() => theme.set(next)}
>
  {@render icon(theme.choice)}
</button>

<style>
  .segmented {
    display: flex;
    flex-shrink: 0;
    padding: var(--space-0-5);
    gap: var(--space-0-5);
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  label {
    display: flex;
    cursor: pointer;
  }

  /* Radioknappen er usynlig, men tar fortsatt fokus og piltaster. */
  input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }

  .segment {
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.5rem;
    border-radius: var(--radius-sm);
    color: var(--text-muted);
  }

  label:hover .segment {
    color: var(--text);
  }

  input:checked + .segment {
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 0 0 1px var(--c-rule);
  }

  input:focus-visible + .segment {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .cycle {
    display: none;
    flex-shrink: 0;
    place-items: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
    background: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    color: var(--text-muted);
    cursor: pointer;
  }

  .cycle:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Samme grense som topplinjen bruker for telefon. */
  @media (max-width: 30rem) {
    .segmented {
      display: none;
    }

    .cycle {
      display: grid;
    }
  }
</style>
