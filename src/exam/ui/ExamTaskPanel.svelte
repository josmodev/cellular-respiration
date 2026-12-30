<!--
  Én oppgave i eksamensøvingen: velg, riktig/galt, sett navn på tegningen, koble, rekkefølge,
  kort svar med stikkord, og regning. Lages på nytt for hver oppgave ({#key} i ExamView).

  Props
    task      oppgaven
    seed      frøet til stokkingen og tallene
    code      den genetiske koden (sekvensoppgavene)
    onanswer  kalles én gang, med andelen riktig (0–1)
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { createRng } from '../../kinetics/rng'
  import Micrographs from '../../micrograph/ui/Micrographs.svelte'
  import { answerText, checkAnswer, makeProblem } from '../generate'
  import type { ExamTask, GeneticCode } from '../schema'
  import { labelChoices, orderScore, pickOptions, scramble, share } from '../session'
  import { EXAM_TASK } from '../text'
  import TaskFigure from './TaskFigure.svelte'

  interface Props {
    task: ExamTask
    seed: number
    code: GeneticCode
    onanswer: (score: number) => void
  }

  let { task: given, seed, code, onanswer }: Props = $props()

  const task = untrack(() => given)
  const rng = createRng(untrack(() => seed))
  const problem =
    task.type === 'calculate'
      ? makeProblem(
          task,
          untrack(() => seed),
          untrack(() => code),
        )
      : null

  const options =
    task.type === 'choice'
      ? pickOptions(task.options, rng)
      : problem?.answer.kind === 'option'
        ? problem.answer.options.map((text) => ({
            text,
            correct: problem.answer.kind === 'option' && text === problem.answer.correct,
            why: undefined,
          }))
        : []
  /** Radene i «sett navn på» og «koble», og det som kan velges i hver. */
  const rows =
    task.type === 'label'
      ? task.labels.map((label) => ({ left: null, right: label.name, why: label.why }))
      : task.type === 'match'
        ? scramble(task.pairs, rng).map((pair) => ({ ...pair, why: undefined }))
        : []
  const choices =
    task.type === 'label'
      ? labelChoices(task)
      : task.type === 'match'
        ? [...new Set(task.pairs.map((pair) => pair.right))].sort((a, b) =>
            a.localeCompare(b, 'nb'),
          )
        : []

  let score = $state<number | null>(null)
  let chosen = $state<string | null>(null)
  let verdicts = $state<(boolean | null)[]>(
    task.type === 'statements' ? task.statements.map(() => null) : [],
  )
  let picked = $state<string[]>(rows.map(() => ''))
  let order = $state<string[]>(task.type === 'order' ? scramble(task.items, rng) : [])
  let text = $state('')
  let problemText = $state<string | null>(null)
  let revealed = $state(false)
  let ticked = $state<boolean[]>(task.type === 'open' ? task.keywords.map(() => false) : [])
  let feedback = $state<HTMLElement>()

  const done = $derived(score !== null)
  const ready = $derived(
    task.type === 'statements'
      ? verdicts.every((value) => value !== null)
      : rows.length > 0
        ? picked.every((value) => value !== '')
        : true,
  )

  function finish(value: number): void {
    if (score !== null) return
    score = value
    onanswer(value)
  }

  function choose(option: { text: string; correct: boolean }): void {
    if (done) return
    chosen = option.text
    finish(option.correct ? 1 : 0)
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault()
    if (done || !ready) return
    if (task.type === 'statements') {
      finish(
        share(
          verdicts,
          task.statements.map((statement) => statement.true),
        ),
      )
    } else if (rows.length > 0) {
      finish(
        share(
          picked,
          rows.map((row) => row.right),
        ),
      )
    } else if (task.type === 'order') finish(orderScore(order, task.items))
    else if (task.type === 'open') finish(ticked.filter(Boolean).length / ticked.length)
    else if (problem) {
      const verdict = checkAnswer(text, problem.answer)
      if (verdict === 'unreadable') {
        problemText =
          problem.answer.kind === 'peptide' ? EXAM_TASK.unreadablePeptide : EXAM_TASK.unreadable
      } else if (verdict === 'unit' && problem.answer.kind === 'number') {
        problemText = EXAM_TASK.wrongUnit(problem.answer.unit)
      } else {
        problemText = null
        finish(verdict === 'right' ? 1 : 0)
      }
    }
  }

  function move(at: number, by: -1 | 1): void {
    const next = [...order]
    ;[next[at], next[at + by]] = [next[at + by], next[at]]
    order = next
  }

  // Knappene slås av når man har svart, så fokus flyttes til svaret.
  $effect(() => {
    if (done) feedback?.focus()
  })
</script>

<form onsubmit={submit}>
  {#if task.figure}
    <div class="figure">
      <Micrographs figure={task.figure} revealed={done} {seed}>
        <TaskFigure figure={task.figure} label={EXAM_TASK.drawing} marks={task.type === 'label'} />
      </Micrographs>
    </div>
  {/if}
  <h2>{problem?.prompt ?? task.prompt}</h2>
  {#if problem?.sequence}<p class="sequence">{problem.sequence}</p>{/if}

  {#if options.length > 0}
    <div class="options">
      {#each options as option (option.text)}
        <button
          type="button"
          class:right={done && option.correct}
          class:wrong={done && chosen === option.text && !option.correct}
          disabled={done}
          onclick={() => choose(option)}
        >
          {option.text}
        </button>
      {/each}
    </div>
  {:else if task.type === 'statements'}
    <ul class="rows">
      {#each task.statements as statement, i (statement.text)}
        <li
          class:ok={done && verdicts[i] === statement.true}
          class:bad={done && verdicts[i] !== statement.true}
        >
          <span id="statement-{i}">{statement.text}</span>
          <span class="pair" role="group" aria-labelledby="statement-{i}">
            {#each [true, false] as value (value)}
              <button
                type="button"
                aria-pressed={verdicts[i] === value}
                disabled={done}
                onclick={() => (verdicts[i] = value)}
              >
                {value ? EXAM_TASK.true : EXAM_TASK.false}
              </button>
            {/each}
          </span>
          {#if done}
            <p>
              <strong>{statement.true ? EXAM_TASK.true : EXAM_TASK.false}.</strong>
              {statement.why}
            </p>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if rows.length > 0}
    <ul class="rows">
      {#each rows as row, i (i)}
        <li class:ok={done && picked[i] === row.right} class:bad={done && picked[i] !== row.right}>
          <label>
            {#if row.left === null}
              <span class="n" aria-hidden="true">{i + 1}</span>
              <span class="sr">{EXAM_TASK.number(i + 1)}</span>
            {:else}
              <span>{row.left}</span>
            {/if}
            <select bind:value={picked[i]} disabled={done}>
              <option value="">{EXAM_TASK.choose}</option>
              {#each choices as choice (choice)}<option value={choice}>{choice}</option>{/each}
            </select>
          </label>
          {#if done && (row.why || picked[i] !== row.right)}
            <p><strong>{row.right}.</strong> {row.why ?? ''}</p>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if task.type === 'order'}
    <ol class="rows order">
      {#each order as item, i (item)}
        <li class:ok={done && item === task.items[i]} class:bad={done && item !== task.items[i]}>
          <span>{item}</span>
          <span class="pair">
            <button
              type="button"
              aria-label={EXAM_TASK.up(item)}
              disabled={done || i === 0}
              onclick={() => move(i, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={EXAM_TASK.down(item)}
              disabled={done || i === order.length - 1}
              onclick={() => move(i, 1)}
            >
              ↓
            </button>
          </span>
        </li>
      {/each}
    </ol>
  {:else if task.type === 'open'}
    <label class="field">
      <span>{EXAM_TASK.yourAnswer}</span>
      <textarea rows="5" bind:value={text} disabled={done}></textarea>
      <small>{EXAM_TASK.openHint}</small>
    </label>
    {#if revealed}
      <fieldset disabled={done}>
        <legend>{EXAM_TASK.tick}</legend>
        {#each task.keywords as keyword, i (keyword)}
          <label class="tick"><input type="checkbox" bind:checked={ticked[i]} />{keyword}</label>
        {/each}
      </fieldset>
    {/if}
  {:else if problem}
    <label class="field">
      <span>
        {problem.answer.kind === 'number'
          ? EXAM_TASK.inUnit(problem.answer.unit)
          : EXAM_TASK.peptide}
      </span>
      <input
        type="text"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        bind:value={text}
        disabled={done}
        aria-describedby="exam-problem"
      />
    </label>
    <p id="exam-problem" class="problem" role="status">{problemText ?? ''}</p>
  {/if}

  {#if !done}
    {#if task.type === 'open' && !revealed}
      <button type="button" class="main" onclick={() => (revealed = true)}>
        {EXAM_TASK.showKeywords}
      </button>
    {:else if options.length === 0}
      <button type="submit" class="main" disabled={!ready}>
        {task.type === 'open' ? EXAM_TASK.rate : EXAM_TASK.submit}
      </button>
    {/if}
  {:else}
    <div class="feedback" tabindex="-1" role="status" bind:this={feedback}>
      <p>
        <strong>
          {score === 1
            ? EXAM_TASK.right
            : score === 0
              ? EXAM_TASK.wrong
              : EXAM_TASK.partly(Math.round((score ?? 0) * 100))}
        </strong>
        {#if score !== 1}
          {#if problem}
            {EXAM_TASK.answerIs(answerText(problem.answer))}
          {:else}
            {options.find((option) => option.text === chosen)?.why ?? ''}
          {/if}
        {/if}
      </p>
      {#if task.type === 'order' && score !== 1}
        <p>{EXAM_TASK.correctOrder}</p>
        <ol>
          {#each task.items as item (item)}<li>{item}</li>{/each}
        </ol>
      {/if}
      {#if problem}
        <p>{EXAM_TASK.solution}</p>
        <ol>
          {#each problem.solution as line (line)}<li>{line}</li>{/each}
        </ol>
      {/if}
      {#if task.explain}<p>{task.explain}</p>{/if}
    </div>
  {/if}
</form>

<style>
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  h2,
  p,
  ul,
  ol {
    margin: 0;
  }

  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-weight: var(--weight-semibold);
  }

  .figure {
    max-width: 52rem;
  }

  .sequence {
    padding: var(--space-3);
    background: var(--surface-2);
    border-radius: var(--radius-md);
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }

  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
    gap: var(--space-2);
  }

  button {
    min-height: 44px;
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
  }

  .options button {
    padding: var(--space-2) var(--space-4);
    background: var(--c-surface-raised);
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

  .rows {
    display: grid;
    gap: var(--space-2);
    padding: 0;
    list-style: none;
  }

  .rows > li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  .rows > li.ok {
    border-color: var(--green-line);
    background: var(--green-bg);
    color: var(--green-fg);
  }

  .rows > li.bad {
    border-color: var(--red-line);
    background: var(--red-bg);
    color: var(--red-fg);
  }

  .rows li > label,
  .rows li > p {
    grid-column: 1 / -1;
  }

  .rows label {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    align-items: center;
    gap: var(--space-3);
  }

  .rows label:has(.n) {
    grid-template-columns: auto minmax(0, 1fr);
  }

  select,
  input[type='text'],
  textarea {
    width: 100%;
    min-height: 44px;
    padding: var(--space-2) var(--space-3);
    background-color: var(--surface);
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
    color: var(--text);
    font: inherit;
  }

  input[type='text'] {
    max-width: 24rem;
  }

  .n {
    display: grid;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: var(--radius-full);
    background: var(--c-action);
    color: var(--c-action-text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .pair {
    display: flex;
    gap: var(--space-1);
  }

  .pair button {
    min-width: 44px;
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
  }

  .pair button[aria-pressed='true'] {
    background: var(--c-action);
    border-color: var(--c-action);
    color: var(--c-action-text);
  }

  .field {
    display: grid;
    gap: var(--space-1);
  }

  .field span {
    font-weight: var(--weight-semibold);
  }

  small {
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  fieldset {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  legend {
    padding: 0 var(--space-1);
    font-weight: var(--weight-semibold);
  }

  .tick {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-2);
    min-height: 2.25rem;
    cursor: pointer;
  }

  .problem:empty {
    display: none;
  }

  .problem {
    color: var(--red-fg);
  }

  .main,
  .main:hover:not(:disabled) {
    padding: 0 var(--space-6);
    border: 0;
    border-radius: var(--radius-md);
    justify-self: start;
    background: var(--c-action);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
  }

  .main:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .feedback {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    background: var(--surface-2);
    border-radius: var(--radius-md);
  }

  .feedback:focus {
    outline: none;
  }

  @media (max-width: 40rem) {
    .rows label:not(:has(.n)) {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-1);
    }

    .rows > li:has(.pair) {
      grid-template-columns: minmax(0, 1fr);
    }

    .order > li:has(.pair) {
      grid-template-columns: minmax(0, 1fr) auto;
    }
  }
</style>
