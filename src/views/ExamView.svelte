<!--
  Eksamensøvingen (#/ov/eksamen og #/ov/eksamen/<gruppe eller tema>): økter på ti oppgaver laget
  etter de offisielle settene. Temaene trekkes etter hvor ofte de er spurt om (src/exam/session.ts).
  Resultatet lagres i fremdriften med nøkkelen «x:<oppgave>».

  Props
    graph  det lastede innholdet (kildene)
    only   gruppen eller temaet, eller null for en blandet økt
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { loadExam } from '../exam/load'
  import type { ExamTask } from '../exam/schema'
  import { drawSession, examKey } from '../exam/session'
  import { EXAM_DONE, EXAM_PAGE, EXAM_TASK } from '../exam/text'
  import ExamTaskPanel from '../exam/ui/ExamTaskPanel.svelte'
  import { randomSeed } from '../kinetics/rng'
  import SourceLine from '../kinetics/ui/SourceLine.svelte'
  import type { Graph } from '../model/graph'
  import { quizProgress } from '../quiz/progress.svelte'

  interface Props {
    graph: Graph
    only: string | null
    /** Frøet til første økt (testene). */
    seed?: number
  }

  let { graph, only, seed: firstSeed = randomSeed() }: Props = $props()

  const { profile, tasks, code } = loadExam().content

  const scopeName = $derived(
    profile.groups.find((group) => group.id === only)?.name ??
      (only === null ? undefined : profile.topics.get(only)?.topic.name),
  )

  function draw(filter: string | null, from: number): ExamTask[] {
    const uptoWeek = quizProgress.settings.uptoWeek
    const scope = { only: filter, uptoWeek }
    return drawSession(tasks, profile, quizProgress.saved.results, scope, new Date(), from)
  }

  let seed = $state(untrack(() => firstSeed))
  let session = $state.raw(untrack(() => draw(scopeName ? only : null, firstSeed)))
  let at = $state(0)
  let answered = $state(false)
  let scores = $state.raw<number[]>([])
  let top = $state<HTMLElement>()

  const task = $derived(session[at])
  const stat = $derived(task && profile.topics.get(task.topics[0]))
  const missed = $derived(session.filter((_, i) => scores[i] !== undefined && scores[i] < 0.7))
  const percent = $derived(
    Math.round((scores.reduce((sum, value) => sum + value, 0) / Math.max(1, scores.length)) * 100),
  )

  function onanswer(score: number): void {
    scores = [...scores, score]
    answered = true
    quizProgress.answer({ [examKey(task)]: score })
  }

  function next(): void {
    at += 1
    answered = false
    top?.focus()
    top?.scrollIntoView({ block: 'start' })
  }

  function restart(): void {
    seed = randomSeed()
    session = draw(scopeName ? only : null, seed)
    at = 0
    scores = []
    answered = false
    top?.focus()
  }
</script>

<div class="exam">
  <header>
    <a href="#/ov">{EXAM_PAGE.back}</a>
    <h1 tabindex="-1" bind:this={top}>{EXAM_PAGE.title}: {scopeName ?? EXAM_PAGE.mixed}</h1>
  </header>

  {#if session.length === 0}
    <p>{EXAM_PAGE.none}</p>
  {:else if task}
    <p class="meta">
      <span>{EXAM_TASK.progress(at + 1, session.length)}</span>
      <span>{EXAM_TASK.week(task.week)}</span>
      {#if stat}<span>{EXAM_TASK.asked(stat.topic.name, stat.papers, profile.papers)}</span>{/if}
    </p>
    {#key task}
      <ExamTaskPanel {task} seed={seed + at} {code} {onanswer} />
    {/key}
    {#if answered}
      <button type="button" class="next" onclick={next}>
        {at + 1 < session.length ? EXAM_TASK.next : EXAM_TASK.finish}
      </button>
      <SourceLine
        sources={graph.sources}
        refs={task.review.sources}
        status={task.review.status}
        note={task.review.note}
      />
    {/if}
  {:else}
    <section role="status">
      <h2>{EXAM_DONE.result(percent)}</h2>
      {#if missed.length > 0}
        <p>{EXAM_DONE.repeat}</p>
        <ul>
          {#each [...new Set(missed.map((entry) => entry.topics[0]))] as id (id)}
            <li><a href="#/ov/eksamen/{id}">{profile.topics.get(id)?.topic.name}</a></li>
          {/each}
        </ul>
      {:else}
        <p>{EXAM_DONE.allRight}</p>
      {/if}
    </section>
    <button type="button" class="next" onclick={restart}>{EXAM_DONE.again}</button>
  {/if}
</div>

<style>
  .exam {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
    max-width: 46rem;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4) var(--space-12);
  }

  h1,
  h2,
  p {
    margin: 0;
  }

  h1 {
    font-family: var(--font-display);
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
  }

  h1:focus {
    outline: none;
  }

  h2 {
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-weight: var(--weight-semibold);
  }

  section {
    display: grid;
    gap: var(--space-3);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .next {
    padding: 0 var(--space-6);
    border: 0;
    border-radius: var(--radius-md);
    justify-self: start;
    min-height: 44px;
    background: var(--c-action);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
  }

  .next:hover {
    background: var(--c-action);
  }
</style>
