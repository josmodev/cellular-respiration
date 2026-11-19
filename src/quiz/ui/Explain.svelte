<!--
  Forklar kort: ett spørsmål i eksamensform om gangen. Studenten skriver (eller tenker
  gjennom) et kort svar, ser stikkordlisten og krysser av hva svaret dekket. Poengene er
  andelen avkrysset ganget med vekttallet.

  Spørsmålene kommer fra content/questions/. Ingenting biokjemisk står her.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import SourceLine from '../../kinetics/ui/SourceLine.svelte'
  import { type Graph, hasContent, reactionOnMap } from '../../model/graph'
  import { formatRoute } from '../../store/route'
  import { type Catalog, filterQuestions, practiceOrder, questionKey } from '../catalog'
  import { lastScore } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import type { Question, QuestionType } from '../schema'
  import { explainScore, formatPercent, formatPoints } from '../scoring'

  interface Props {
    graph: Graph
    catalog: Catalog
  }

  let { graph, catalog }: Props = $props()

  const TYPE_LABELS: Record<QuestionType, string> = {
    explain: 'Forklar kort',
    list: 'Angi',
    compare: 'Sammenlign',
    predict: 'Forutsi og begrunn',
    hub: 'Knutepunkt',
  }

  const settings = $derived(quizProgress.settings)
  const pool = $derived(filterQuestions(catalog.questions, settings))

  // Rekkefølgen legges når utvalget endres, ikke etter hvert svar. Ellers ville listen
  // stokket seg om mens man står i den.
  let queue = $state<Question[]>([])
  let at = $state(0)
  let rounds = $state(0)

  function rebuild(): void {
    queue = practiceOrder(
      pool,
      questionKey,
      untrack(() => quizProgress.current.results),
      (question) => question.askedRepeatedly,
    )
    at = 0
  }

  $effect(() => {
    void pool
    untrack(rebuild)
  })

  const question = $derived(queue[at])

  let answer = $state('')
  let revealed = $state(false)
  const ticked = new SvelteSet<number>()

  function clear(): void {
    answer = ''
    revealed = false
    ticked.clear()
  }

  $effect(() => {
    void question?.id
    untrack(clear)
  })

  const score = $derived(
    question ? explainScore(ticked.size, question.keywords.length, question.points) : null,
  )

  function toggle(index: number): void {
    if (ticked.has(index)) ticked.delete(index)
    else ticked.add(index)
  }

  function advance(): void {
    if (at + 1 < queue.length) {
      at += 1
    } else {
      rounds += 1
      rebuild()
    }
  }

  function save(): void {
    if (!question || !score) return
    quizProgress.answer({ [questionKey(question)]: score.fraction })
    advance()
  }

  function pick(id: string): void {
    const index = queue.findIndex((candidate) => candidate.id === id)
    if (index >= 0) at = index
  }

  function setRepeated(event: Event): void {
    quizProgress.setSettings({ repeatedOnly: (event.currentTarget as HTMLInputElement).checked })
  }

  const mapLinks = $derived(
    (question?.links.reactions ?? []).flatMap((id) => {
      const reaction = graph.reactions.get(id)
      if (!reaction || !reactionOnMap(graph, id)) return []
      const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      return [
        {
          href: formatRoute({ view: 'map', reaction: id }),
          label: enzyme?.name.nb ?? reaction.name.nb,
        },
      ]
    }),
  )

  const sheetLinks = $derived(
    (question?.links.pathways ?? []).flatMap((id) => {
      const pathway = graph.pathways.get(id)
      return pathway && hasContent(pathway)
        ? [{ href: formatRoute({ view: 'sheet', pathway: id }), label: pathway.name.nb }]
        : []
    }),
  )

  function statusOf(candidate: Question): string {
    const last = lastScore(quizProgress.current, questionKey(candidate))
    return last === undefined ? 'ikke prøvd' : `sist ${formatPercent(last)}`
  }
</script>

<section class="ov-task" aria-label="Forklar kort">
  <div class="tools">
    <label class="repeated">
      <input type="checkbox" checked={settings.repeatedOnly} onchange={setRepeated} />
      Bare spørsmål som er stilt flere ganger på eksamen
    </label>
    <span class="ov-muted ov-small">
      {#if queue.length > 0}Spørsmål {at + 1} av {queue.length}{/if}
      {#if rounds > 0}
        · runde {rounds + 1}{/if}
    </span>
  </div>

  {#if !question}
    <p class="ov-panel ov-empty">
      Ingen spørsmål i dette utvalget. Velg et annet område eller en senere moduluke over.
    </p>
  {:else}
    <article class="ov-panel card">
      <p class="ov-meta">
        <span class="ov-chip">{formatPoints(question.points)} vekttall</span>
        <span>Moduluke {question.moduleWeek}</span>
        <span class="sep" aria-hidden="true">·</span>
        <span>{TYPE_LABELS[question.type]}</span>
        {#if question.askedRepeatedly}
          <span
            class="ov-chip repeated-chip"
            title="Stilt flere ganger på eksamen (omskrevet her)."
          >
            Stilt flere ganger
          </span>
        {/if}
      </p>
      <p class="ov-topic">{question.topic}</p>
      <p class="ov-prompt">{question.prompt}</p>

      <label class="answer-label" for="ov-answer">
        Svaret ditt <span class="ov-muted">(valgfritt, du kan også bare tenke det gjennom)</span>
      </label>
      <textarea
        id="ov-answer"
        class="ov-answer"
        bind:value={answer}
        placeholder="Skriv i stikkord, som på eksamen."
        readonly={revealed}></textarea>

      {#if !revealed}
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" onclick={() => (revealed = true)}>
            Vis stikkordene
          </button>
          <button type="button" class="ov-btn quiet" onclick={advance}>Hopp over</button>
        </div>
      {:else}
        <div class="key">
          <h3>Stikkord <span class="ov-muted">(kryss av dem svaret ditt dekket)</span></h3>
          <ul class="ov-checklist">
            {#each question.keywords as keyword, index (index)}
              <li>
                <label class="ov-check">
                  <input
                    type="checkbox"
                    checked={ticked.has(index)}
                    onchange={() => toggle(index)}
                  />
                  <span>
                    {keyword.text}
                    {#if !keyword.lecture}
                      <span class="badge badge-addition">Ikke fra forelesning</span>
                    {/if}
                    {#if keyword.note}
                      <span class="ov-note">{keyword.note}</span>
                    {/if}
                  </span>
                </label>
              </li>
            {/each}
          </ul>

          {#if question.notExpected.length > 0}
            <p class="ov-not-expected">
              <strong>Forventes ikke:</strong>
              {question.notExpected.join('. ')}.
            </p>
          {/if}

          {#if score}
            <p class="ov-score" aria-live="polite">
              <strong>{score.ticked} av {score.total}</strong> stikkord gir
              <strong>{formatPoints(score.points)} av {formatPoints(score.maxPoints)}</strong>
              vekttall.
              <span class="ov-muted ov-small">
                Andelen avkrysset ganget med vekttallet, rundet til nærmeste halve.
              </span>
            </p>
          {/if}

          <div class="ov-actions">
            <button type="button" class="ov-btn primary" onclick={save}>Lagre og neste</button>
            <button type="button" class="ov-btn quiet" onclick={advance}>Neste uten å lagre</button>
          </div>

          <SourceLine
            sources={graph.sources}
            refs={question.review.sources}
            status={question.review.status}
            note={question.review.note}
          />

          {#if mapLinks.length > 0 || sheetLinks.length > 0}
            <p class="links ov-small">
              {#if mapLinks.length > 0}
                <span class="ov-muted">Vis på kartet:</span>
                {#each mapLinks as link (link.href)}
                  <a href={link.href}>{link.label}</a>
                {/each}
              {/if}
              {#if sheetLinks.length > 0}
                <span class="ov-muted">Baneark:</span>
                {#each sheetLinks as link (link.href)}
                  <a href={link.href}>{link.label}</a>
                {/each}
              {/if}
            </p>
          {/if}
        </div>
      {/if}
    </article>

    <details class="all">
      <summary>Alle spørsmål i utvalget ({queue.length})</summary>
      <ul>
        {#each queue as candidate (candidate.id)}
          <li>
            <button
              type="button"
              class="pick"
              aria-current={candidate.id === question.id ? 'true' : undefined}
              onclick={() => pick(candidate.id)}
            >
              <span class="pick-topic">{candidate.topic}</span>
              <span class="ov-muted">
                {formatPoints(candidate.points)} vt · moduluke {candidate.moduleWeek} · {statusOf(
                  candidate,
                )}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</section>

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 1rem;
  }

  .repeated {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.92rem;
    cursor: pointer;
  }

  .repeated input {
    width: 1.05rem;
    height: 1.05rem;
    accent-color: var(--accent);
  }

  .card {
    display: grid;
    gap: 0.75rem;
  }

  .repeated-chip {
    background: var(--draft-bg);
    border-color: var(--draft-border);
    color: var(--draft-text);
  }

  .answer-label {
    margin-top: 0.25rem;
    font-size: 0.9rem;
    font-weight: 600;
  }

  .answer-label span {
    font-weight: 400;
  }

  .key {
    display: grid;
    gap: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
  }

  h3 {
    margin: 0;
    font-size: 0.95rem;
  }

  h3 span {
    font-weight: 400;
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    margin: 0;
  }

  .all {
    font-size: 0.92rem;
  }

  .all summary {
    cursor: pointer;
    color: var(--text-muted);
  }

  .all ul {
    display: grid;
    gap: 0.15rem;
    margin: 0.5rem 0 0;
    padding: 0;
    list-style: none;
  }

  .pick {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.1rem 1rem;
    width: 100%;
    padding: 0.4rem 0.6rem;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius);
    text-align: left;
    cursor: pointer;
  }

  .pick:hover {
    background: var(--surface-2);
  }

  .pick[aria-current='true'] {
    background: var(--surface);
    border-color: var(--border);
  }

  .pick-topic {
    font-weight: 600;
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .pick {
      min-height: 44px;
    }
  }
</style>
