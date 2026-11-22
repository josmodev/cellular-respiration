<!--
  Øvelser: én oppgave om gangen i eksamensformat. Velg type, svar med tall og enhet,
  sjekk, se løsningen i stikkordsform, og hent en ny oppgave med nye tall.

  Oppgavene lages av generatorene i src/kinetics/generate.ts fra malene i
  content/kinetics/exercises.yaml. Denne komponenten har ingen biokjemi: den viser
  oppgaven, retter svarene (src/kinetics/feedback.ts) og teller fremdrift.

  Oppgaven og svarene ligger i src/kinetics/session.svelte.ts, ikke her, så de står urørt
  etter et besøk på en annen fane. Adressen følger oppgaven:
  #/kinetikk?type=gibbs&seed=5 gir alltid samme oppgave, også etter ny innlasting.

  Fremdrift (src/kinetics/progress.ts): en sjekk teller først når alle delene er
  besvart. Oppgaven teller da som ett forsøk, og som riktig på første forsøk hvis alt
  stemte. Blir alt riktig etter retting, teller den som løst etter retting. Å se løsningen
  først gir ingen telling, og hver oppgave (type og frø) telles én gang.

  Tastatur: listen over oppgavetyper er ett tabulatorstopp med piltaster mellom typene.
  Etter «Ny oppgave» og etter bytte av type flyttes fokus til overskriften på oppgaven,
  så neste tabulatortrykk er første svarfelt.
-->
<script lang="ts">
  import { tick } from 'svelte'
  import type { Source } from '../../model/schema'
  import { parseHash } from '../../store/route'
  import { answerOf, checkPart, type PartFeedback } from '../feedback'
  import { generateProblem } from '../generate'
  import { exerciseOfType, type KineticsContent } from '../load'
  import { outcomeOf, progressLines, totalProgress } from '../progress'
  import { progress } from '../progress.svelte'
  import { randomSeed } from '../rng'
  import { EXERCISE_TYPES, type ExerciseType } from '../schema'
  import { addressWins, formatPracticeAddress, freshSeed, parsePracticeAddress } from '../session'
  import { session } from '../session.svelte'
  import Plot from './Plot.svelte'
  import SourceLine from './SourceLine.svelte'

  interface Props {
    content: KineticsContent
    sources: ReadonlyMap<string, Source>
  }

  let { content, sources }: Props = $props()

  // Innholdet er statisk, så hvilke typer som finnes, avgjøres én gang.
  const available = EXERCISE_TYPES.filter((candidate) => exerciseOfType(content, candidate))
  const inBrowser = typeof window !== 'undefined'

  function variantOf(candidate: ExerciseType, candidateSeed: number): string {
    const entry = exerciseOfType(content, candidate)
    return entry ? generateProblem(entry, candidateSeed, content.modifiers).variant : ''
  }

  /**
   * Følger adressen når den velger en annen oppgave enn den som står her (delt lenke,
   * Tilbake-knappen, redigert adresse). Ellers beholdes oppgaven og svarene.
   */
  function adoptAddress(): void {
    const address = inBrowser
      ? parsePracticeAddress(window.location.hash, available)
      : { type: null, seed: null }
    const current =
      session.type !== null && available.includes(session.type)
        ? { type: session.type, seed: session.seed }
        : null
    if (!addressWins(address, current)) return
    const next = address.type ?? current?.type ?? available[0]
    if (next) session.start(next, address.seed ?? randomSeed())
  }

  function syncAddress(): void {
    if (!inBrowser || session.type === null) return
    const target = formatPracticeAddress(session.type, session.seed)
    // replaceState gir ingen ny innføring i historikken og ingen hashchange.
    if (window.location.hash !== target) {
      window.history.replaceState(window.history.state, '', target)
    }
  }

  adoptAddress()

  const type = $derived<ExerciseType>(session.type ?? available[0] ?? 'lb-read')
  const seed = $derived(session.seed)
  const exercise = $derived(exerciseOfType(content, type))
  const problem = $derived(exercise ? generateProblem(exercise, seed, content.modifiers) : null)

  // Adressen følger oppgaven.
  $effect(() => {
    void session.type
    void session.seed
    syncAddress()
  })

  $effect(() => {
    const onHashChange = (): void => {
      const route = parseHash(window.location.hash)
      if (route.view !== 'kinetics' || route.tab !== 'ovelser') return
      adoptAddress()
      syncAddress()
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  })

  /** Sist sjekk ble stoppet fordi noe manglet. Da er ingenting rettet eller talt. */
  let incomplete = $state(false)

  const total = $derived(totalProgress(progress.current))
  const outcome = $derived(outcomeOf(progress.current, type, seed))
  // Resultatlinjen vises bare når alle delene har en tilbakemelding som fortsatt gjelder.
  const score = $derived.by(() => {
    if (!problem || incomplete) return null
    if (!problem.parts.every((part) => session.feedback[part.id])) return null
    const right = problem.parts.filter((part) => session.feedback[part.id]?.correct).length
    return { right, of: problem.parts.length }
  })

  let headingEl = $state<HTMLElement>()
  let formEl = $state<HTMLFormElement>()

  /** Flytter fokus til overskriften på den nye oppgaven, uten å åpne tastaturet på telefon. */
  function focusProblem(): void {
    void tick().then(() => headingEl?.focus({ preventScroll: false }))
  }

  function newProblem(): void {
    const previous = problem?.variant ?? null
    const next = freshSeed((candidate) => variantOf(type, candidate), previous, randomSeed)
    incomplete = false
    session.start(type, next)
    focusProblem()
  }

  function chooseType(next: ExerciseType): void {
    if (next === type) return
    incomplete = false
    session.start(next, randomSeed())
    focusProblem()
  }

  function changed(partId: string): void {
    session.clearFeedback(partId)
    incomplete = false
  }

  function check(event?: Event): void {
    event?.preventDefault()
    if (!problem) return
    const missing = problem.parts.filter((part) => (session.answers[part.id] ?? '').trim() === '')
    if (missing.length > 0) {
      // Ingenting rettes før alt er besvart. Ellers ville Enter i første felt bruke opp
      // første forsøk, og delene kunne sjekkes én og én.
      session.feedback = Object.fromEntries(
        missing.map((part) => [part.id, { correct: false, message: 'Mangler svar.' }]),
      )
      incomplete = true
      const first = missing[0].id
      void tick().then(() =>
        formEl?.querySelector<HTMLElement>(`[data-part="${first}"] input`)?.focus(),
      )
      return
    }
    incomplete = false
    const result: Record<string, PartFeedback> = {}
    for (const part of problem.parts) {
      result[part.id] = checkPart(part, session.answers[part.id] ?? '')
    }
    session.feedback = result
    if (!session.solutionShown) {
      progress.check(
        type,
        seed,
        problem.parts.every((part) => result[part.id].correct),
      )
    }
  }

  function showSolution(): void {
    session.solutionShown = true
    progress.reveal(type, seed)
  }

  /* ----- listen over oppgavetyper ----- */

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

  /** Piltaster flytter fokus mellom typene. Enter eller mellomrom velger. */
  function onTypesKey(event: KeyboardEvent): void {
    const buttons = [...(typesEl?.querySelectorAll<HTMLElement>('button') ?? [])]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    let next: number
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (at + 1) % buttons.length
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      next = (at - 1 + buttons.length) % buttons.length
    } else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = buttons.length - 1
    else return
    event.preventDefault()
    buttons[next].focus()
  }

  /* ----- visning ----- */

  // Hjelpeteksten under feltene passer til det oppgaven spør om.
  const hint = $derived.by(() => {
    if (!problem) return null
    const quantities = problem.parts.filter((part) => part.kind === 'quantity')
    if (quantities.length === 0) return null
    const withUnit = quantities.find(
      (part) => part.expected.unit !== '' && !part.expected.unitOptional,
    )
    if (!withUnit) {
      return 'Skriv andelen som et tall mellom 0 og 1, eller i prosent: «0,25» eller «25 %». Komma eller punktum som desimaltegn.'
    }
    return /J|cal/.test(withUnit.expected.unit)
      ? 'Skriv tall og enhet, for eksempel «−12,5 kJ/mol». Komma eller punktum som desimaltegn.'
      : 'Skriv tall og enhet, for eksempel «2,5 mM». Komma eller punktum som desimaltegn. Du kan skrive u for µ og min-1 for min⁻¹.'
  })

  // Mange delspørsmål til én figur: på smal skjerm blir figuren stående øverst, i lav
  // utgave, mens man svarer. Må stemme med medieregelen for .work.long i stilen under.
  const long = $derived(problem !== null && problem.plot !== null && problem.parts.length >= 4)
  let narrow = $state(false)

  $effect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 59.99rem) and (min-height: 40rem)')
    const update = (): void => {
      narrow = query.matches
    }
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  })
</script>

<section class="practice" aria-label="Øvelser">
  <!-- Fokus ligger på knappene (ett tabulatorstopp, piltaster mellom dem), ikke på raden. -->
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div
    class="types"
    role="toolbar"
    aria-label="Oppgavetype"
    bind:this={typesEl}
    onkeydown={onTypesKey}
  >
    {#each available as candidate (candidate)}
      {@const entry = exerciseOfType(content, candidate)}
      {#if entry}
        <button
          type="button"
          class="type"
          data-type={candidate}
          aria-pressed={candidate === type}
          tabindex={candidate === type ? 0 : -1}
          onclick={() => chooseType(candidate)}
        >
          <span class="type-title">{entry.title}</span>
          {#each progressLines(progress.current.counts[candidate]) as line (line)}
            <span class="type-progress">{line}</span>
          {/each}
        </button>
      {/if}
    {/each}
  </div>

  {#if !problem || !exercise}
    <p class="muted">Det er ikke lagt inn noen oppgaver ennå.</p>
  {:else}
    {#key `${type}:${seed}`}
      <article class="card">
        <header class="card-head">
          <h2 tabindex="-1" bind:this={headingEl}>{problem.title}</h2>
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

        <div
          class="work"
          class:has-figure={problem.plot !== null || problem.table !== null}
          class:long
        >
          {#if problem.plot}
            <div class="figure">
              <Plot
                spec={problem.plot}
                showGuides={session.solutionShown}
                compact={long && narrow}
              />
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

          <form class="answers" onsubmit={check} novalidate bind:this={formEl}>
            {#each problem.parts as part (part.id)}
              {@const result = session.feedback[part.id]}
              <div
                class="part"
                data-part={part.id}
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
                    placeholder={part.expected.unit && !part.expected.unitOptional
                      ? 'tall og enhet'
                      : 'tall'}
                    aria-describedby={result ? `feedback-${part.id}` : undefined}
                    bind:value={session.answers[part.id]}
                    oninput={() => changed(part.id)}
                  />
                {:else}
                  <fieldset aria-describedby={result ? `feedback-${part.id}` : undefined}>
                    <legend>{part.label}</legend>
                    <div class="options">
                      {#each part.options as option (option.id)}
                        <label class="option">
                          <input
                            type="radio"
                            name="answer-{part.id}"
                            value={option.id}
                            bind:group={session.answers[part.id]}
                            onchange={() => changed(part.id)}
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
                {#if session.solutionShown}
                  <p class="key"><strong>Fasit:</strong> {answerOf(part)}</p>
                {/if}
              </div>
            {/each}

            {#if hint}
              <p class="hint">{hint}</p>
            {/if}

            <div class="actions">
              <button type="submit" class="primary">Sjekk svar</button>
              <button type="button" onclick={showSolution} disabled={session.solutionShown}>
                Vis løsning
              </button>
              <button type="button" onclick={newProblem}>Ny oppgave</button>
            </div>

            <p class="result" role="status">
              {#if incomplete}
                Svar på alle delene før du sjekker. Er du usikker, skriv ditt beste anslag.
              {:else if score}
                {#if score.right === score.of}
                  <span class="badge badge-checked">✓ Alt riktig</span>
                  {#if outcome === 'first'}
                    på første forsøk.
                  {:else if outcome === 'later'}
                    etter retting.
                  {/if}
                {:else}
                  {score.right} av {score.of} riktige. Rett opp og sjekk igjen, eller se løsningen.
                {/if}
              {/if}
            </p>
          </form>
        </div>

        {#if session.solutionShown}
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
              note={problem.note ?? undefined}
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
          Til sammen {total.correct} av {total.attempts} oppgaver riktige på første forsøk{#if total.solved > 0},
            og {total.solved} løst etter retting{/if}. En sjekk teller først når alle delene er
          besvart.
          <button type="button" class="link" onclick={() => progress.reset()}>
            Nullstill fremdrift
          </button>
        {:else}
          Fremdriften lagres i nettleseren. En oppgave teller første gang alle delene er besvart og
          sjekket.
        {/if}
      </p>
    </footer>
  {/if}
</section>

<style>
  .practice {
    display: grid;
    gap: var(--space-4);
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
    gap: var(--space-1-5);
  }

  .type {
    display: grid;
    gap: var(--space-0-5);
    padding: var(--space-1-5) var(--space-3);
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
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
    font-weight: var(--weight-semibold);
  }

  @media (max-width: 63.99rem) {
    .type-title {
      white-space: nowrap;
    }
  }

  .type-progress {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
    white-space: nowrap;
  }

  /* Listen er ett tabulatorstopp. Fokusrammen skal ikke klippes av naboknappen. */
  .type:focus-visible {
    position: relative;
    z-index: 1;
  }

  /* ---------- oppgavekortet ---------- */

  .card {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4) var(--space-4) var(--space-4);
    background: var(--c-surface);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-1);
  }

  .card-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-3);
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-weight: var(--weight-semibold);
  }

  /* Overskriften får fokus etter «Ny oppgave». Rammen vises bare ved bruk av tastatur. */
  h2:focus:not(:focus-visible) {
    outline: none;
  }

  .week {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    color: var(--text-muted);
    white-space: nowrap;
  }

  .summary {
    flex-basis: 100%;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    color: var(--text-muted);
  }

  .prompt {
    max-width: 46rem;
    margin: 0;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .reactions {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: var(--space-2) var(--space-3);
    list-style: none;
    background: var(--surface-2);
    border-radius: var(--radius-md);
    font-variant-numeric: tabular-nums;
  }

  .reactions li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-6);
  }

  .reactions .equation {
    min-width: min(100%, 19rem);
    font-weight: var(--weight-semibold);
  }

  .work {
    display: grid;
    gap: var(--space-4);
    align-items: start;
    /* Grafen måler bredden sin selv. Uten dette kunne den presse kortet bredere enn skjermen. */
    min-width: 0;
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

  /*
   * Smal skjerm og mange delspørsmål: figuren blir stående øverst mens man svarer. Et
   * element i et rutenett kan ikke stå fast utenfor sin egen rute, så her legges innholdet
   * under hverandre uten rutenett. Bare når skjermen er høy nok til at feltene får plass
   * under figuren. Samme medieregel som `narrow` i skriptet.
   */
  @media (max-width: 59.99rem) and (min-height: 40rem) {
    .work.long {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .work.long .figure {
      position: sticky;
      top: 0;
      z-index: 1;
      padding: var(--space-1-5) 0;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
  }

  /* ---------- tabell ---------- */

  .data {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  .data caption {
    padding-bottom: var(--space-1-5);
    text-align: left;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    color: var(--text-muted);
  }

  .data th,
  .data td {
    padding: var(--space-1) var(--space-4);
    border: 0;
    border-bottom: 1px solid var(--c-rule);
    text-align: right;
  }

  .data thead th {
    color: var(--c-text-2);
    font-weight: var(--weight-semibold);
  }

  .data tbody th {
    text-align: left;
    font-weight: var(--weight-semibold);
  }

  /* ---------- svar ---------- */

  .answers {
    display: grid;
    gap: var(--space-3);
    min-width: 0;
  }

  .part {
    display: grid;
    gap: var(--space-1);
    padding-left: var(--space-2);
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
    font-weight: var(--weight-semibold);
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    margin-bottom: var(--space-1);
  }

  .part input[type='text'] {
    width: 100%;
    max-width: 16rem;
    padding: var(--space-1-5) var(--space-2);
    background: var(--bg);
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
    /* 16 px hindrer at telefonen zoomer inn når feltet får fokus. */
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5);
  }

  .part .option {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    padding: var(--space-1) var(--space-2);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    font-weight: var(--weight-regular);
    cursor: pointer;
  }

  .option:has(input:checked) {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .feedback {
    display: flex;
    gap: var(--space-1-5);
    margin: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .right .feedback {
    color: var(--checked-text);
  }

  .wrong .feedback {
    color: var(--problem-text);
  }

  .mark {
    font-weight: var(--weight-semibold);
  }

  .key {
    margin: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .hint {
    margin: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    color: var(--text-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions button {
    padding: var(--space-2) var(--space-4);
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  /* Fingervennlige mål på berøringsskjerm og smal skjerm. */
  @media (max-width: 40rem), (pointer: coarse) {
    .actions button {
      min-height: 44px;
    }

    .part .option {
      min-height: 44px;
    }

    .part input[type='text'] {
      min-height: 44px;
    }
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
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  /* ---------- løsning ---------- */

  .solution {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    background: var(--surface-2);
    border-radius: var(--radius-md);
  }

  h3 {
    margin: 0;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .solution ul {
    display: grid;
    gap: var(--space-1-5);
    max-width: 52rem;
    margin: 0;
    padding-left: 1.2rem;
  }

  .convention {
    max-width: 52rem;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    background: var(--draft-bg);
    color: var(--draft-text);
    border: 1px dashed var(--draft-border);
    border-radius: var(--radius-md);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  /* ---------- bunn ---------- */

  .foot {
    display: grid;
    gap: var(--space-1);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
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
      padding: 0 var(--space-3) var(--space-1);
      overflow-x: auto;
      scrollbar-width: thin;
    }

    .type {
      flex-shrink: 0;
    }

    .card {
      padding: var(--space-3) var(--space-3) var(--space-4);
    }

    .data th,
    .data td {
      padding: var(--space-1) var(--space-2);
    }
  }
</style>
