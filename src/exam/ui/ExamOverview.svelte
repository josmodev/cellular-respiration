<!--
  Eksamensøvingen på Øv-siden: den blandede økten, delene med vekt per sett, og gjengangerne.
-->
<script lang="ts">
  import { quizProgress } from '../../quiz/progress.svelte'
  import { formatProblem } from '../../model/problem'
  import { loadExam } from '../load'
  import { REPEATED_FROM } from '../profile'
  import { examKey, lastOf, SESSION_SIZE, tasksIn } from '../session'
  import { EXAM_PAGE } from '../text'

  const { content, problems } = loadExam()
  const { profile, tasks } = content
  const heaviest = Math.max(...profile.groups.map((group) => group.perPaper))

  const uptoWeek = $derived(quizProgress.settings.uptoWeek)
  const results = $derived(quizProgress.saved.results)
  const groups = $derived(
    profile.groups.map((group) => {
      const own = tasksIn(tasks, profile, { only: group.id, uptoWeek })
      const tried = own.filter((task) => lastOf(results, examKey(task))).length
      return { ...group, count: own.length, tried }
    }),
  )
  const available = $derived(tasksIn(tasks, profile, { only: null, uptoWeek }))
  const withTask = $derived(new Set(available.flatMap((task) => task.topics)))
  const repeated = [...profile.topics.values()]
    .filter((stat) => stat.repeated)
    .sort((a, b) => b.papers - a.papers || b.points - a.points)
</script>

<section aria-labelledby="ov-exam">
  <h2 id="ov-exam">{EXAM_PAGE.title}</h2>
  <p class="muted">{EXAM_PAGE.lead(profile.questions, profile.papers)}</p>

  {#if problems.length > 0}
    <details>
      <summary>{EXAM_PAGE.problems(problems.length)}</summary>
      <ul>
        {#each problems as problem, i (i)}<li>{formatProblem(problem)}</li>{/each}
      </ul>
    </details>
  {/if}

  {#if available.length > 0}
    <a class="start" href="#/ov/eksamen">
      {EXAM_PAGE.start(Math.min(SESSION_SIZE, available.length))}
    </a>
  {:else}
    <p>{EXAM_PAGE.none}</p>
  {/if}

  <h3>{EXAM_PAGE.groupsHeading}</h3>
  <ul class="groups">
    {#each groups as group (group.id)}
      <li>
        {#if group.count > 0}
          <a href="#/ov/eksamen/{group.id}">{group.name}</a>
        {:else}
          <span>{group.name}</span>
        {/if}
        <span class="bar" aria-hidden="true">
          <span style:width="{(group.perPaper / heaviest) * 100}%"></span>
        </span>
        <small>
          {EXAM_PAGE.perPaper(group.perPaper)} ·
          {group.count > 0 ? EXAM_PAGE.tried(group.tried, group.count) : EXAM_PAGE.notYet}
        </small>
        {#if EXAM_PAGE.more[group.id]}
          <a class="more" href={EXAM_PAGE.more[group.id].href}>{EXAM_PAGE.more[group.id].text}</a>
        {/if}
      </li>
    {/each}
  </ul>

  <details>
    <summary>{EXAM_PAGE.repeatedHeading(repeated.length)}</summary>
    <p class="muted">{EXAM_PAGE.repeatedNote(REPEATED_FROM)} {EXAM_PAGE.estimate}</p>
    <ul class="topics">
      {#each repeated as stat (stat.topic.id)}
        <li>
          {#if withTask.has(stat.topic.id)}
            <a href="#/ov/eksamen/{stat.topic.id}">{stat.topic.name}</a>
          {:else}
            <span>{stat.topic.name}</span>
          {/if}
          <small>{EXAM_PAGE.papers(stat.papers, profile.papers)}</small>
        </li>
      {/each}
    </ul>
  </details>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  h2,
  h3,
  p,
  ul {
    margin: 0;
  }

  h2 {
    font-family: var(--font-atlas, serif);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-weight: var(--weight-semibold);
  }

  h3 {
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-weight: var(--weight-semibold);
  }

  .muted,
  small {
    color: var(--text-muted);
  }

  small {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .start {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding: 0 var(--space-6);
    background: var(--c-action);
    border-radius: var(--radius-md);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
    text-decoration: none;
  }

  ul.groups,
  ul.topics {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    gap: var(--space-3) var(--space-6);
    padding: 0;
    list-style: none;
  }

  .groups li {
    display: grid;
    align-content: start;
    gap: var(--space-1);
  }

  .groups a,
  .topics a {
    display: inline-flex;
    align-items: center;
    min-height: 2rem;
  }

  .groups a {
    font-weight: var(--weight-semibold);
  }

  .groups a.more {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-regular);
  }

  .bar {
    display: block;
    height: 6px;
    background: var(--surface-2);
    border-radius: var(--radius-full);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--c-action);
  }

  summary {
    min-height: 2rem;
    cursor: pointer;
  }

  .topics {
    margin-top: var(--space-2);
  }

  .topics li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
</style>
