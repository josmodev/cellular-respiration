<!--
  Forklar kort: ett spørsmål i eksamensform om gangen. Studenten skriver (eller tenker
  gjennom) et kort svar, ser stikkordlisten og krysser av hva svaret dekket. Poengene er
  andelen av det oppgaven krever, ganget med vekttallet (src/quiz/scoring.ts).

  Ingenting som røper svaret, står fremme før stikkordene vises: temaet (`topic`) står
  først over stikkordlisten, og listen over alle spørsmålene viser bare nummer, område og
  vekttall.

  Tastatur: Enter viser stikkordene (Ctrl+Enter fra svarfeltet), 1–9 krysser av stikkord
  nummer n, A krysser av alle, N ingen, og Enter lagrer.

  Props
    graph    det lastede innholdet
    catalog  alt som kan øves på
    chips    vis «Utkast» på hvert spørsmål. Av når alt i Øv er utkast: da står det øverst.

  Spørsmålene kommer fra content/questions/. Ingenting biokjemisk står her.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import SourceLine from '../../kinetics/ui/SourceLine.svelte'
  import { type Graph, hasContent, reactionOnMap } from '../../model/graph'
  import { formatRoute } from '../../store/route'
  import { type Catalog, filterQuestions, practiceOrder, questionKey } from '../catalog'
  import { lastScore } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import type { Question, QuestionType } from '../schema'
  import { formatPercent, formatPoints, questionScore } from '../scoring'
  import { bringIntoView, digitOf, hasModifier, isActivatable, isTyping, revealBelow } from './keys'
  import { todayLine } from './today'

  interface Props {
    graph: Graph
    catalog: Catalog
    chips: boolean
  }

  let { graph, catalog, chips }: Props = $props()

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
    // Tidligste moduluke først blant spørsmål som ellers står likt: det som alt er
    // forelest, kommer før det som foreleses senere.
    const byWeek = [...pool].sort((a, b) => a.moduleWeek - b.moduleWeek)
    queue = practiceOrder(
      byWeek,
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
  /** Kvitteringen for forrige spørsmål. Står til stikkordene til det neste vises. */
  let saved = $state<string | null>(null)

  let answerField = $state<HTMLTextAreaElement>()
  let keyBox = $state<HTMLElement>()

  function clear(): void {
    answer = ''
    revealed = false
    ticked.clear()
  }

  $effect(() => {
    void question?.id
    untrack(clear)
  })

  /** Stikkordene som teller, med plassen sin i spørsmålet, og tilleggene for seg. */
  const counting = $derived(
    (question?.keywords ?? []).flatMap((keyword, index) =>
      keyword.bonus ? [] : [{ keyword, index }],
    ),
  )
  const extras = $derived((question?.keywords ?? []).filter((keyword) => keyword.bonus))
  const areaName = $derived(question ? (catalog.index.byId.get(question.area)?.name.nb ?? '') : '')

  const score = $derived(question ? questionScore(question, ticked) : null)

  function toggle(index: number): void {
    if (ticked.has(index)) ticked.delete(index)
    else ticked.add(index)
  }

  async function reveal(): Promise<void> {
    if (!question || revealed) return
    revealed = true
    saved = null
    await tick()
    // Stikkordene står ofte under kanten av vinduet. Spørsmålet blir stående øverst, så
    // man ser hva det ble spurt om mens man krysser av. Fokus på første avkrysning gjør
    // at mellomrom og Tab virker med én gang.
    revealBelow(keyBox?.closest('article'), keyBox)
    keyBox?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus({
      preventScroll: true,
    })
  }

  async function advance(): Promise<void> {
    if (at + 1 < queue.length) {
      at += 1
    } else {
      rounds += 1
      rebuild()
    }
    await tick()
    answerField?.focus({ preventScroll: true })
    bringIntoView(answerField?.closest('article'))
  }

  function save(): void {
    if (!question || !score || !revealed) return
    quizProgress.answer({ [questionKey(question)]: score.fraction })
    saved = `Lagret: ${score.ticked} av ${score.needed} stikkord, ${formatPoints(score.points)} av ${formatPoints(score.maxPoints)} vekttall. ${todayLine()}`
    void advance()
  }

  function skip(): void {
    saved = null
    void advance()
  }

  async function pick(id: string): Promise<void> {
    const index = queue.findIndex((candidate) => candidate.id === id)
    if (index < 0) return
    at = index
    saved = null
    await tick()
    answerField?.focus({ preventScroll: true })
    bringIntoView(answerField?.closest('article'))
  }

  function setRepeated(event: Event): void {
    quizProgress.setSettings({ repeatedOnly: (event.currentTarget as HTMLInputElement).checked })
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || !question) return
    // Ctrl+Enter (eller ⌘+Enter) fra svarfeltet viser stikkordene.
    if (!revealed && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void reveal()
      return
    }
    if (hasModifier(event) || isTyping(event.target)) return
    if (event.key === 'Enter') {
      if (isActivatable(event.target)) return
      event.preventDefault()
      if (revealed) save()
      else void reveal()
      return
    }
    if (!revealed) return
    const digit = digitOf(event)
    if (digit !== null && digit <= counting.length) {
      event.preventDefault()
      toggle(counting[digit - 1].index)
    } else if (event.key === 'a' || event.key === 'A') {
      event.preventDefault()
      for (const entry of counting) ticked.add(entry.index)
    } else if (event.key === 'n' || event.key === 'N') {
      event.preventDefault()
      ticked.clear()
    }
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

<svelte:window {onkeydown} />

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

  <p class="ov-saved" role="status" aria-live="polite">{saved ?? ''}</p>

  {#if !question}
    <p class="ov-panel ov-empty">
      Ingen spørsmål i dette utvalget. Velg et annet område eller en senere moduluke over.
    </p>
  {:else}
    <article class="ov-panel card">
      <p class="ov-meta">
        <span class="ov-chip">{formatPoints(question.points)} vekttall</span>
        <span>{areaName}</span>
        <span class="sep" aria-hidden="true">·</span>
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
        {#if chips && question.review.status === 'draft'}
          <span class="badge badge-draft" title="Ikke kontrollert mot kilde ennå.">Utkast</span>
        {/if}
      </p>
      <p class="ov-prompt">{question.prompt}</p>

      <label class="answer-label" for="ov-answer">
        Svaret ditt <span class="ov-muted">(valgfritt, du kan også bare tenke det gjennom)</span>
      </label>
      <textarea
        id="ov-answer"
        class="ov-answer"
        bind:this={answerField}
        bind:value={answer}
        placeholder="Skriv i stikkord, som på eksamen."
        readonly={revealed}></textarea>

      {#if !revealed}
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" onclick={reveal}>Vis stikkordene</button>
          <button type="button" class="ov-btn quiet" onclick={skip}>Hopp over</button>
          <span class="ov-keys">Ctrl+Enter viser stikkordene</span>
        </div>
      {:else}
        <div class="key" bind:this={keyBox}>
          <p class="ov-topic">{question.topic}</p>
          <h3>
            Stikkord <span class="ov-muted">(kryss av dem svaret ditt dekket)</span>
          </h3>
          {#if question.need !== undefined}
            <p class="need ov-small">
              Oppgaven ber om {question.need}. Listen har {counting.length} gyldige svar, og
              {question.need} avkryssede gir full uttelling.
            </p>
          {/if}
          <ul class="ov-checklist">
            {#each counting as entry, order (entry.index)}
              <li>
                <label class="ov-check">
                  <input
                    type="checkbox"
                    checked={ticked.has(entry.index)}
                    onchange={() => toggle(entry.index)}
                  />
                  <span>
                    {#if order < 9}<kbd class="ov-num" aria-hidden="true">{order + 1}</kbd>{/if}
                    {entry.keyword.text}
                    {#if !entry.keyword.lecture}
                      <span class="badge badge-addition">Ikke fra forelesning</span>
                    {/if}
                    {#if entry.keyword.note}
                      <span class="ov-note">{entry.keyword.note}</span>
                    {/if}
                  </span>
                </label>
              </li>
            {/each}
          </ul>
          <p class="ov-keys">
            Taster: 1–{Math.min(9, counting.length)} krysser av · A alle · N ingen · Enter lagrer
          </p>

          {#if extras.length > 0}
            <div class="extras">
              <h4>I tillegg <span class="ov-muted">(gir ikke trekk om det mangler)</span></h4>
              <ul>
                {#each extras as keyword (keyword.text)}
                  <li>
                    {keyword.text}
                    {#if !keyword.lecture}
                      <span class="badge badge-addition">Ikke fra forelesning</span>
                    {/if}
                    {#if keyword.note}
                      <span class="ov-note">{keyword.note}</span>
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if question.notExpected.length > 0}
            <p class="ov-not-expected">
              <strong>Forventes ikke:</strong>
              {question.notExpected.join('. ')}.
            </p>
          {/if}

          {#if score}
            <p class="ov-score" aria-live="polite">
              <strong>{score.ticked} av {score.needed}</strong> stikkord gir
              <strong>{formatPoints(score.points)} av {formatPoints(score.maxPoints)}</strong>
              vekttall.
              <span class="ov-muted ov-small">
                Andelen av det oppgaven krever, ganget med vekttallet og rundet til nærmeste halve.
              </span>
            </p>
          {/if}

          <div class="ov-actions">
            <button type="button" class="ov-btn primary" onclick={save}>Lagre og neste</button>
            <button type="button" class="ov-btn quiet" onclick={skip}>Neste uten å lagre</button>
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
      <p class="ov-muted ov-small all-note">
        Temaene står ikke her: de ville røpet svaret. De vises sammen med stikkordene.
      </p>
      <ul>
        {#each queue as candidate, order (candidate.id)}
          <li>
            <button
              type="button"
              class="pick"
              aria-current={candidate.id === question.id ? 'true' : undefined}
              onclick={() => pick(candidate.id)}
            >
              <span class="pick-name">
                Spørsmål {order + 1}
                <span class="ov-muted">
                  · {catalog.index.byId.get(candidate.area)?.name.nb ?? ''}
                  {#if candidate.askedRepeatedly}· stilt flere ganger{/if}
                </span>
              </span>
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

  h3,
  h4 {
    margin: 0;
    font-size: 0.95rem;
  }

  h3 span,
  h4 span {
    font-weight: 400;
  }

  .need {
    margin: 0;
    padding: 0.4rem 0.6rem;
    background: var(--surface-2);
    border-radius: var(--radius);
  }

  .extras {
    display: grid;
    gap: 0.35rem;
  }

  .extras ul {
    display: grid;
    gap: 0.3rem;
    margin: 0;
    padding-left: 1.2rem;
    color: var(--text-muted);
  }

  .extras .ov-note {
    display: block;
    font-size: 0.85rem;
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

  .all-note {
    margin: 0.4rem 0 0;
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

  .pick-name {
    font-weight: 600;
  }

  .pick-name span {
    font-weight: 400;
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .pick {
      min-height: 44px;
    }
  }
</style>
