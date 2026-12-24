<!--
  Øvingen på «Vev» (#/vev/ov): runder på ti oppgaver, laget av innholdet (src/tissue/quiz.ts).
  Resultatet gjelder bare runden og lagres ikke.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { randomSeed } from '../../kinetics/rng'
  import { makeRound } from '../quiz'
  import type { TissueEntry } from '../schema'
  import { TISSUE_UI } from '../text'
  import TissueFigure from './TissueFigure.svelte'

  interface Props {
    entries: readonly TissueEntry[]
    /** Frøet til første runde (testene). */
    seed?: number
  }

  let { entries, seed = randomSeed() }: Props = $props()

  let round = $state.raw(untrack(() => makeRound(entries, seed)))
  let at = $state(0)
  let chosen = $state<string | null>(null)
  let missed = $state.raw<TissueEntry[]>([])
  let right = $state(0)
  let nextButton = $state<HTMLButtonElement>()

  const task = $derived(round[at])

  function answer(id: string) {
    if (chosen !== null) return
    chosen = id
    if (id === task.entry.id) right += 1
    else if (!missed.includes(task.entry)) missed = [...missed, task.entry]
  }

  function restart() {
    round = makeRound(entries, randomSeed())
    at = 0
    right = 0
    missed = []
    chosen = null
  }

  // Svarknappene slås av når man har svart, så fokus flyttes til neste steg.
  $effect(() => {
    if (chosen !== null) nextButton?.focus()
  })
</script>

{#if task}
  <section class="task" aria-labelledby="tissue-task">
    <p class="muted">{TISSUE_UI.progress(at + 1, round.length)}</p>
    <h2 id="tissue-task">
      {task.kind === 'figure' ? TISSUE_UI.whichFigure : TISSUE_UI.whichPlace}
    </h2>
    {#if task.kind === 'figure'}
      <div class="figure">
        <TissueFigure figure={task.entry.figure} label={TISSUE_UI.drawingAsked} marks={false} />
      </div>
    {:else}
      <p class="place">{task.place}</p>
    {/if}
    <div class="options">
      {#each task.options as option (option.id)}
        <button
          type="button"
          class:right={chosen !== null && option.id === task.entry.id}
          class:wrong={chosen === option.id && option.id !== task.entry.id}
          disabled={chosen !== null}
          onclick={() => answer(option.id)}
        >
          {option.name.nb}
        </button>
      {/each}
    </div>
    <div class="feedback" role="status">
      {#if chosen !== null}
        <p>
          <strong>
            {chosen === task.entry.id ? TISSUE_UI.right : TISSUE_UI.wrong(task.entry.name.nb)}
          </strong>
          {task.entry.fit}
        </p>
      {/if}
    </div>
    {#if chosen !== null}
      <button
        type="button"
        class="next"
        bind:this={nextButton}
        onclick={() => {
          at += 1
          chosen = null
        }}
      >
        {at + 1 < round.length ? TISSUE_UI.next : TISSUE_UI.finish}
      </button>
    {/if}
  </section>
{:else}
  <section class="task">
    <h2 role="status">{TISSUE_UI.result(right, round.length)}</h2>
    {#if missed.length > 0}
      <p>{TISSUE_UI.repeat}:</p>
      <ul>
        {#each missed as entry (entry.id)}
          <li><a href="#/vev/{entry.id}">{entry.name.nb}</a></li>
        {/each}
      </ul>
    {/if}
    <button type="button" class="next" onclick={restart}>{TISSUE_UI.again}</button>
  </section>
{/if}

<style>
  .task {
    display: grid;
    gap: var(--space-3);
    width: 100%;
    max-width: 40rem;
    margin: 0 auto;
  }

  h2,
  p,
  ul {
    margin: 0;
  }

  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-weight: var(--weight-semibold);
  }

  .muted {
    color: var(--text-muted);
  }

  .figure {
    max-width: 30rem;
  }

  .place {
    padding: var(--space-4);
    background: var(--surface-2);
    border-radius: var(--radius-md);
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
  }

  .place::first-letter {
    text-transform: uppercase;
  }

  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-2);
  }

  .options button {
    min-height: 44px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    text-align: left;
  }

  .options button.right {
    background: var(--green-bg);
    color: var(--green-fg);
    border-color: var(--green-line);
    opacity: 1;
  }

  .options button.wrong {
    background: var(--red-bg);
    color: var(--red-fg);
    border-color: var(--red-line);
    opacity: 1;
  }

  .next {
    justify-self: start;
    min-height: 44px;
  }
</style>
