<!-- Svaralternativene i en runde. Det første svaret teller; deretter vises fasiten. -->
<script lang="ts">
  interface Props {
    options: readonly { text: string; correct: boolean }[]
    onanswer: (correct: boolean) => void
  }

  let { options: given, onanswer }: Props = $props()

  // svelte-ignore state_referenced_locally
  const options = [...given]
  let chosen = $state<number | null>(null)

  function choose(i: number): void {
    if (chosen !== null) return
    chosen = i
    onanswer(options[i].correct)
  }
</script>

<div class="choices">
  {#each options as option, i (i)}
    <button
      class:right={chosen !== null && option.correct}
      class:wrong={chosen === i && !option.correct}
      aria-disabled={chosen !== null}
      onclick={() => choose(i)}
    >
      {option.text}
    </button>
  {/each}
</div>

<style>
  .choices {
    display: grid;
    gap: var(--space-2);
  }

  button {
    min-height: 48px;
    padding: var(--space-2) var(--space-4);
    border: 2px solid var(--light-off);
    border-radius: var(--radius-lg);
    background: none;
    color: var(--light-ink);
    font-family: inherit;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    text-align: left;
    cursor: pointer;
  }

  button:hover:not([aria-disabled='true']) {
    border-color: var(--light-on);
  }

  button[aria-disabled='true'] {
    cursor: default;
  }

  .right {
    border-color: var(--light-right);
    background: var(--light-right);
    color: var(--light-on-text);
    font-weight: var(--weight-semibold);
  }

  .wrong {
    border-color: var(--light-wrong);
    color: var(--light-wrong);
  }
</style>
