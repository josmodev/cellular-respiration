<!--
  Forutsi først, se etterpå: radene i en alarm eller i «Hva skjer når», med ett valg per rad.
  Når alle er valgt og cellen kjøres, vises fasiten med begrunnelse.
-->
<script lang="ts">
  import { LIGHT_UI } from '../text'

  interface Row {
    id: string
    name: string
    note?: string
    /** Svarene som godtas. Det første er fasiten. */
    right: readonly string[]
    why: readonly string[]
  }

  interface Props {
    rows: readonly Row[]
    words: readonly { id: string; text: string }[]
    onanswer: (results: { id: string; right: boolean }[]) => void
  }

  let { rows, words, onanswer }: Props = $props()

  let given = $state<Record<string, string>>({})
  let done = $state(false)
  let missing = $state(false)

  const isRight = (row: Row) => row.right.includes(given[row.id])
  const right = $derived(rows.filter(isRight).length)
  const wordOf = (id: string) => words.find((word) => word.id === id)?.text ?? id

  function run(): void {
    if (rows.some((row) => !given[row.id])) {
      missing = true
      return
    }
    done = true
    onanswer(rows.map((row) => ({ id: row.id, right: isRight(row) })))
  }
</script>

{#each rows as row (row.id)}
  <div class="row" role="group" aria-label={row.name}>
    <span class="name">
      {row.name}{#if row.note}<span class="light-small"> {row.note}</span>{/if}
    </span>
    {#if done}
      <span class="answer" class:right={isRight(row)} class:wrong={!isRight(row)}>
        {wordOf(row.right[0])}
      </span>
      {#each row.why as why (why)}<p>{why}</p>{/each}
    {:else}
      <span class="words">
        {#each words as word (word.id)}
          <button
            aria-pressed={given[row.id] === word.id}
            onclick={() => {
              given[row.id] = word.id
              missing = false
            }}
          >
            {word.text}
          </button>
        {/each}
      </span>
    {/if}
  </div>
{/each}
<p class="light-verdict" role="status">
  {#if done}{LIGHT_UI.scored(right, rows.length)}{:else if missing}{LIGHT_UI.chooseAll}{/if}
</p>
{#if !done}<button class="light-go" onclick={run}>{LIGHT_UI.run}</button>{/if}

<style>
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--light-near-deep);
  }

  .name {
    font-weight: var(--weight-semibold);
  }

  .row p {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--light-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .words {
    display: flex;
    gap: var(--space-1);
  }

  .words button {
    min-height: 44px;
    padding: 0 var(--space-3);
    border: 2px solid var(--light-off);
    border-radius: var(--radius-md);
    background: none;
    color: var(--light-ink);
    font-family: inherit;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .words button:hover {
    border-color: var(--light-on);
  }

  .words [aria-pressed='true'] {
    border-color: var(--light-on);
    background: var(--light-on);
    color: var(--light-on-text);
  }

  .answer {
    font-weight: var(--weight-bold);
  }

  .right {
    color: var(--light-right);
  }

  .wrong {
    color: var(--light-wrong);
  }

  @container (max-width: 26rem) {
    .row {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
