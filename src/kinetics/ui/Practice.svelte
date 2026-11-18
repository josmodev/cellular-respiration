<!--
  Øvelser: én oppgave om gangen i eksamensformat. Velg type, svar med tall og enhet,
  sjekk, se løsningen i stikkordsform, og hent en ny oppgave med nye tall.

  Oppgavene lages av generatorene i src/kinetics/generate.ts fra malene i
  content/kinetics/exercises.yaml. Denne komponenten har ingen biokjemi: den viser
  oppgaven, retter svarene (src/kinetics/feedback.ts) og teller fremdrift.

  Fremdrift: en oppgave teller som ett forsøk første gang den sjekkes, og som riktig bare
  hvis alt var riktig da. Å se løsningen først gir ingen telling.

  Adressen kan velge oppgave: #/kinetikk?type=gibbs&seed=5 gir alltid samme oppgave.
-->
<script lang="ts">
  import type { Source } from '../../model/schema'
  import { answerOf, checkPart, type PartFeedback } from '../feedback'
  import { generateProblem } from '../generate'
  import { exerciseOfType, type KineticsContent } from '../load'
  import { totalProgress } from '../progress'
  import { progress } from '../progress.svelte'
  import { randomSeed } from '../rng'
  import { EXERCISE_TYPES, type ExerciseType } from '../schema'
  import Plot from './Plot.svelte'
  import SourceLine from './SourceLine.svelte'

  interface Props {
    content: KineticsContent
    sources: ReadonlyMap<string, Source>
  }

  let { content, sources }: Props = $props()

  // Innholdet er statisk, så hvilke typer som finnes, avgjøres én gang.
  const available = EXERCISE_TYPES.filter((candidate) => exerciseOfType(content, candidate))

  /** Type og frø fra adressen, f.eks. #/kinetikk?type=gibbs&seed=5. */
  function fromAddress(): { type: ExerciseType | null; seed: number | null } {
    if (typeof window === 'undefined') return { type: null, seed: null }
    const query = window.location.hash.split('?')[1] ?? ''
    const params = new URLSearchParams(query)
    const wanted = params.get('type')
    const type = available.find((candidate) => candidate === wanted) ?? null
    const seedText = params.get('seed')
    const seed = seedText !== null && /^\d{1,10}$/.test(seedText) ? Number(seedText) : null
    return { type, seed }
  }

  const initial = fromAddress()

  let type = $state<ExerciseType>(initial.type ?? available[0] ?? 'lb-read')
  let seed = $state(initial.seed ?? randomSeed())

  const exercise = $derived(exerciseOfType(content, type))
  const problem = $derived(exercise ? generateProblem(exercise, seed, content.modifiers) : null)

  let answers = $state<Record<string, string>>({})
  let feedback = $state<Record<string, PartFeedback> | null>(null)
  let recorded = $state(false)
  let solutionShown = $state(false)

  const total = $derived(totalProgress(progress.current))
  const score = $derived.by(() => {
    if (!feedback || !problem) return null
    const right = problem.parts.filter((part) => feedback?.[part.id]?.correct).length
    return { right, of: problem.parts.length }
  })

  function reset(): void {
    answers = {}
    feedback = null
    recorded = false
    solutionShown = false
  }

  function newProblem(): void {
    seed = randomSeed()
    reset()
  }

  function chooseType(next: ExerciseType): void {
    if (next === type) return
    type = next
    newProblem()
  }

  function check(event?: Event): void {
    event?.preventDefault()
    if (!problem) return
    const result: Record<string, PartFeedback> = {}
    for (const part of problem.parts) result[part.id] = checkPart(part, answers[part.id] ?? '')
    feedback = result
    const answered = problem.parts.some((part) => (answers[part.id] ?? '').trim() !== '')
    if (answered && !recorded && !solutionShown) {
      progress.record(
        type,
        problem.parts.every((part) => result[part.id].correct),
      )
      recorded = true
    }
  }

  function showSolution(): void {
    solutionShown = true
  }

  // På telefon står typene i én rad som kan sveipes. Den valgte typen rulles inn i raden,
  // uten å flytte siden.
  let typesEl = $state<HTMLElement>()

  $effect(() => {
    const row = typesEl
    const pressed = row?.querySelector<HTMLElement>(`[data-type="${type}"]`)
    if (!row || !pressed || row.scrollWidth <= row.clientWidth) return
    row.scrollLeft =
      pressed.offsetLeft - row.offsetLeft - (row.clientWidth - pressed.offsetWidth) / 2
  })

  function progressLabel(candidate: ExerciseType): string {
    const { attempts, correct } = progress.current[candidate]
    return attempts === 0 ? 'ikke prøvd' : `${correct} av ${attempts} riktige`
  }
</script>

<section class="practice" aria-label="Øvelser">
  <nav class="types" aria-label="Oppgavetype" bind:this={typesEl}>
    {#each available as candidate (candidate)}
      {@const entry = exerciseOfType(content, candidate)}
      {#if entry}
        <button
          type="button"
          class="type"
          data-type={candidate}
          aria-pressed={candidate === type}
          onclick={() => chooseType(candidate)}
        >
          <span class="type-title">{entry.title}</span>
          <span class="type-progress">{progressLabel(candidate)}</span>
        </button>
      {/if}
    {/each}
  </nav>

  {#if !problem || !exercise}
    <p class="muted">Det er ikke lagt inn noen oppgaver ennå.</p>
  {:else}
    {#key `${type}:${seed}`}
      <article class="card">
        <header class="card-head">
          <h2>{problem.title}</h2>
          <span class="week">Moduluke {problem.week}</span>
          <span class="summary">{exercise.summary}</span>
        </header>

        <p class="prompt">{problem.prompt}</p>
        {#if problem.list.length > 0}
          <ul class="reactions">
            {#each problem.list as line, i (i)}
              <li><span class="equation">{line.text}</span><span>{line.value}</span></li>
            {/each}
          </ul>
        {/if}

        <div class="work" class:has-figure={problem.plot !== null || problem.table !== null}>
          {#if problem.plot}
            <div class="figure">
              <Plot spec={problem.plot} showGuides={solutionShown} />
            </div>
          {:else if problem.table}
            <div class="figure">
              <table class="data">
                <caption>{problem.table.caption}</caption>
                <thead>
                  <tr>
                    {#each problem.table.columns as column, i (i)}
                      <th scope="col">{column}</th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each problem.table.rows as row, r (r)}
                    <tr>
                      {#each row as cell, c (c)}
                        {#if c === 0 && problem.table.columns[0] === ''}
                          <th scope="row">{cell}</th>
                        {:else}
                          <td>{cell}</td>
                        {/if}
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}

          <form class="answers" onsubmit={check} novalidate>
            {#each problem.parts as part (part.id)}
              {@const result = feedback?.[part.id]}
              <div
                class="part"
                class:right={result?.correct}
                class:wrong={result && !result.correct}
              >
                {#if part.kind === 'quantity'}
                  <label for="answer-{part.id}">{part.label}</label>
                  <input
                    id="answer-{part.id}"
                    type="text"
                    inputmode="text"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    placeholder={part.expected.unit ? 'tall og enhet' : 'tall'}
                    aria-describedby={result ? `feedback-${part.id}` : undefined}
                    bind:value={answers[part.id]}
                  />
                {:else}
                  <fieldset>
                    <legend>{part.label}</legend>
                    <div class="options">
                      {#each part.options as option (option.id)}
                        <label class="option">
                          <input
                            type="radio"
                            name="answer-{part.id}"
                            value={option.id}
                            bind:group={answers[part.id]}
                          />
                          <span>{option.label}</span>
                        </label>
                      {/each}
                    </div>
                  </fieldset>
                {/if}
                {#if result}
                  <p class="feedback" id="feedback-{part.id}">
                    <span class="mark" aria-hidden="true">{result.correct ? '✓' : '✗'}</span>
                    <span class="sr-only">{result.correct ? 'Riktig:' : 'Feil:'}</span>
                    {result.message}
                  </p>
                {/if}
                {#if solutionShown}
                  <p class="key"><strong>Fasit:</strong> {answerOf(part)}</p>
                {/if}
              </div>
            {/each}

            <p class="hint">
              Skriv tall og enhet, for eksempel «2,5 mM». Komma eller punktum som desimaltegn. Du
              kan skrive u for µ og min-1 for min⁻¹.
            </p>

            <div class="actions">
              <button type="submit" class="primary">Sjekk svar</button>
              <button type="button" onclick={showSolution} disabled={solutionShown}>
                Vis løsning
              </button>
              <button type="button" onclick={newProblem}>Ny oppgave</button>
            </div>

            <p class="result" role="status">
              {#if score}
                {#if score.right === score.of}
                  <span class="badge badge-checked">✓ Alt riktig</span>
                {:else}
                  {score.right} av {score.of} riktige. Rett opp og sjekk igjen, eller se løsningen.
                {/if}
              {/if}
            </p>
          </form>
        </div>

        {#if solutionShown}
          <section class="solution" aria-label="Løsning">
            <h3>Løsning i stikkord</h3>
            <ul>
              {#each problem.solution as line, i (i)}
                <li>{line}</li>
              {/each}
            </ul>
            {#if problem.convention}
              <p class="convention"><strong>Merk:</strong> {problem.convention}</p>
            {/if}
            <SourceLine
              {sources}
              refs={problem.sources}
              status={exercise.review.status}
              note={exercise.review.note}
            />
          </section>
        {/if}
      </article>
    {/key}

    <footer class="foot">
      <p>
        Tallene er øvingstall, ikke måleverdier for virkelige enzymer, unntatt der løsningen oppgir
        en forelesning som kilde.
      </p>
      <p class="tally">
        {#if total.attempts > 0}
          Til sammen {total.correct} av {total.attempts} oppgaver riktige på første forsøk.
          <button type="button" class="link" onclick={() => progress.reset()}>
            Nullstill fremdrift
          </button>
        {:else}
          Fremdriften lagres i nettleseren.
        {/if}
      </p>
    </footer>
  {/if}
</section>

<style>
  .practice {
    display: grid;
    gap: 1rem;
    align-items: start;
  }

  /* Bred skjerm: typene i en kolonne til venstre, så oppgaven får hele høyden. */
  @media (min-width: 64rem) {
    .practice {
      grid-template-columns: 14.5rem minmax(0, 1fr);
    }

    .types {
      flex-direction: column;
      position: sticky;
      top: 0.75rem;
    }

    .foot {
      grid-column: 2;
    }
  }

  .muted {
    color: var(--text-muted);
  }

  /* ---------- oppgavetyper ---------- */

  .types {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .type {
    display: grid;
    gap: 0.05rem;
    padding: 0.4rem 0.7rem;
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    cursor: pointer;
  }

  .type:hover {
    background: var(--surface-2);
  }

  .type[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 -3px 0 var(--accent);
  }

  .type-title {
    font-weight: 600;
  }

  @media (max-width: 63.99rem) {
    .type-title {
      white-space: nowrap;
    }
  }

  .type-progress {
    font-size: 0.78rem;
    color: var(--text-muted);
    white-space: nowrap;
  }

  /* ---------- oppgavekortet ---------- */

  .card {
    display: grid;
    gap: 0.9rem;
    padding: 1rem 1.1rem 1.1rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
  }

  .card-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.75rem;
  }

  h2 {
    margin: 0;
    font-size: 1.2rem;
  }

  .week {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .summary {
    flex-basis: 100%;
    font-size: 0.9rem;
    color: var(--text-muted);
  }

  .prompt {
    max-width: 46rem;
    margin: 0;
    font-size: 1.02rem;
  }

  .reactions {
    display: grid;
    gap: 0.3rem;
    margin: 0;
    padding: 0.6rem 0.8rem;
    list-style: none;
    background: var(--surface-2);
    border-radius: var(--radius);
    font-variant-numeric: tabular-nums;
  }

  .reactions li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1.5rem;
  }

  .reactions .equation {
    min-width: min(100%, 19rem);
    font-weight: 600;
  }

  .work {
    display: grid;
    gap: 1rem;
    align-items: start;
  }

  .figure {
    min-width: 0;
  }

  @media (min-width: 60rem) {
    .work.has-figure {
      grid-template-columns: minmax(0, 1.5fr) minmax(16rem, 1fr);
      gap: 1.25rem;
    }

    /* Figuren blir stående mens man svarer på en lang rekke delspørsmål. */
    .work.has-figure .figure {
      position: sticky;
      top: 0.75rem;
    }
  }

  /* ---------- tabell ---------- */

  .data {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  .data caption {
    padding-bottom: 0.4rem;
    text-align: left;
    font-size: 0.85rem;
    color: var(--text-muted);
  }

  .data th,
  .data td {
    padding: 0.3rem 1rem;
    border: 1px solid var(--border);
    text-align: right;
  }

  .data thead th {
    background: var(--surface-2);
    font-weight: 600;
  }

  .data tbody th {
    text-align: left;
    font-weight: 600;
  }

  /* ---------- svar ---------- */

  .answers {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
  }

  .part {
    display: grid;
    gap: 0.25rem;
    padding-left: 0.6rem;
    border-left: 3px solid var(--border);
  }

  .part.right {
    border-left-color: var(--checked-border);
  }

  .part.wrong {
    border-left-color: var(--problem-border);
  }

  .part label,
  legend {
    font-weight: 600;
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    margin-bottom: 0.25rem;
  }

  .part input[type='text'] {
    width: 100%;
    max-width: 16rem;
    padding: 0.4rem 0.55rem;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    /* 16 px hindrer at telefonen zoomer inn når feltet får fokus. */
    font-size: 16px;
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .part .option {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.6rem;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-weight: 400;
    cursor: pointer;
  }

  .option:has(input:checked) {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .feedback {
    display: flex;
    gap: 0.4rem;
    margin: 0;
    font-size: 0.9rem;
  }

  .right .feedback {
    color: var(--checked-text);
  }

  .wrong .feedback {
    color: var(--problem-text);
  }

  .mark {
    font-weight: 700;
  }

  .key {
    margin: 0;
    font-size: 0.9rem;
  }

  .hint {
    margin: 0;
    font-size: 0.82rem;
    color: var(--text-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .actions button {
    padding: 0.45rem 0.9rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-weight: 600;
    cursor: pointer;
  }

  .actions button:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .actions button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .actions .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-contrast);
  }

  .result {
    min-height: 1.5rem;
    margin: 0;
    font-size: 0.92rem;
  }

  /* ---------- løsning ---------- */

  .solution {
    display: grid;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    background: var(--surface-2);
    border-radius: var(--radius);
  }

  h3 {
    margin: 0;
    font-size: 1rem;
  }

  .solution ul {
    display: grid;
    gap: 0.35rem;
    max-width: 52rem;
    margin: 0;
    padding-left: 1.2rem;
  }

  .convention {
    max-width: 52rem;
    margin: 0;
    padding: 0.5rem 0.7rem;
    background: var(--draft-bg);
    color: var(--draft-text);
    border: 1px dashed var(--draft-border);
    border-radius: var(--radius);
    font-size: 0.9rem;
  }

  /* ---------- bunn ---------- */

  .foot {
    display: grid;
    gap: 0.2rem;
    font-size: 0.82rem;
    color: var(--text-muted);
  }

  .foot p {
    margin: 0;
  }

  .link {
    padding: 0;
    background: none;
    border: 0;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Telefon: typene i én rad som kan sveipes, så oppgaven kommer høyt på skjermen. */
  @media (max-width: 40rem) {
    .types {
      flex-wrap: nowrap;
      margin: 0 -0.75rem;
      padding: 0 0.75rem 0.3rem;
      overflow-x: auto;
      scrollbar-width: thin;
    }

    .type {
      flex-shrink: 0;
    }

    .card {
      padding: 0.8rem 0.75rem 0.9rem;
    }

    .data th,
    .data td {
      padding: 0.3rem 0.6rem;
    }
  }
</style>
