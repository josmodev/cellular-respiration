<!--
  Knutepunkter: hvilke veier fører inn til et stoff, og hvilke går ut? Fri gjenkalling
  først, så fasit med avkrysning.

  Fasiten lages av trinnene i veiene og forgreningene på metabolitten (src/quiz/hubs.ts).
  Forgreninger til veier som bare er planlagt, vises til orientering og teller ikke.

  Tastatur: Enter viser fasiten (Ctrl+Enter fra svarfeltet), 1–9 krysser av linje nummer n,
  A krysser av alle, N ingen, og Enter lagrer.

  Props
    catalog  alt som kan øves på
    chips    vis «Utkast» på hver oppgave. Av når alt i Øv er utkast: da står det øverst.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { fullName } from '../../model/names'
  import { type Catalog, inScope, isDraftHub, practiceOrder } from '../catalog'
  import {
    type HubDirection,
    hubEntriesUpTo,
    type HubEntry,
    hubEnzymesText,
    type HubItem,
    hubOthersText,
    hubPathwaysText,
    MIN_HUB_ENTRIES,
    scoredHubEntries,
  } from '../hubs'
  import { quizProgress } from '../progress.svelte'
  import { explainScore, formatPercent } from '../scoring'
  import { bringIntoView, digitOf, hasModifier, isActivatable, isTyping, revealBelow } from './keys'
  import { todayLine } from './today'

  interface Props {
    catalog: Catalog
    chips: boolean
  }

  let { catalog, chips }: Props = $props()

  const settings = $derived(quizProgress.settings)
  // Med pensumfilter kan det bli for få innganger og utganger igjen til en oppgave.
  const pool = $derived(
    catalog.hubs.filter((hub) => {
      if (!inScope(settings, hub.week, hub.areaIds)) return false
      const left = hubEntriesUpTo(hub, settings.uptoWeek)
      return left.length >= MIN_HUB_ENTRIES && scoredHubEntries(left).length >= 2
    }),
  )

  let queue = $state<HubItem[]>([])
  let at = $state(0)

  function rebuild(): void {
    queue = practiceOrder(
      pool,
      (hub) => hub.key,
      untrack(() => quizProgress.current.results),
    )
    at = 0
  }

  $effect(() => {
    void pool
    untrack(rebuild)
  })

  const hub = $derived(queue[at])
  const entries = $derived(hub ? hubEntriesUpTo(hub, settings.uptoWeek) : [])
  /** Linjene som teller, i den rekkefølgen de står på siden. Talltastene følger denne. */
  const scored = $derived(scoredHubEntries(entries))
  const extras = $derived(entries.filter((entry) => !entry.counts))

  let answer = $state('')
  let revealed = $state(false)
  const ticked = new SvelteSet<string>()
  let saved = $state<string | null>(null)

  let answerField = $state<HTMLTextAreaElement>()
  let keyBox = $state<HTMLElement>()

  $effect(() => {
    void hub?.key
    untrack(() => {
      answer = ''
      revealed = false
      ticked.clear()
    })
  })

  const GROUPS: { direction: HubDirection; title: (name: string) => string }[] = [
    { direction: 'in', title: (name) => `Inn til ${name}` },
    { direction: 'out', title: (name) => `Ut fra ${name}` },
    { direction: 'branch', title: () => 'Forgreninger til andre veier' },
  ]

  const groups = $derived(
    GROUPS.map((group) => ({
      ...group,
      entries: scored.filter((entry) => entry.direction === group.direction),
    })).filter((group) => group.entries.length > 0),
  )

  const score = $derived(explainScore(ticked.size, scored.length, 1))

  function toggle(key: string): void {
    if (ticked.has(key)) ticked.delete(key)
    else ticked.add(key)
  }

  async function reveal(): Promise<void> {
    if (!hub || revealed) return
    revealed = true
    saved = null
    await tick()
    // Navnet på stoffet blir stående øverst mens man krysser av.
    revealBelow(keyBox?.closest('article'), keyBox)
    keyBox?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus({
      preventScroll: true,
    })
  }

  async function advance(): Promise<void> {
    if (at + 1 < queue.length) at += 1
    else rebuild()
    await tick()
    answerField?.focus({ preventScroll: true })
    bringIntoView(answerField?.closest('article'))
  }

  function save(): void {
    if (!hub || !revealed) return
    quizProgress.answer({ [hub.key]: score.fraction })
    saved = `Lagret: ${score.ticked} av ${score.total} husket (${formatPercent(score.fraction)}). ${todayLine()}`
    void advance()
  }

  function skip(): void {
    saved = null
    void advance()
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || !hub) return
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
    if (digit !== null && digit <= scored.length) {
      event.preventDefault()
      toggle(scored[digit - 1].key)
    } else if (event.key === 'a' || event.key === 'A') {
      event.preventDefault()
      for (const entry of scored) ticked.add(entry.key)
    } else if (event.key === 'n' || event.key === 'N') {
      event.preventDefault()
      ticked.clear()
    }
  }

  function headline(entry: HubEntry): string {
    if (entry.direction === 'branch') return entry.pathways[0]?.name.nb ?? ''
    const others = hubOthersText(entry)
    return entry.direction === 'in' ? `fra ${others}` : `til ${others}`
  }

  /** Plassen linjen har blant dem som teller (1, 2, 3 …), til talltastene. */
  function numberOf(entry: HubEntry): number {
    return scored.indexOf(entry) + 1
  }
</script>

<svelte:window {onkeydown} />

<section class="ov-task" aria-label="Knutepunkter">
  <div class="tools ov-muted ov-small">
    <span>
      Laget av trinnene i veiene som er lagt inn. Det er få knutepunkter, så dette er en kort
      øvelse.
    </span>
    {#if queue.length > 0}<span>Knutepunkt {at + 1} av {queue.length}</span>{/if}
  </div>

  <p class="ov-saved" role="status" aria-live="polite">{saved ?? ''}</p>

  {#if !hub}
    <p class="ov-panel ov-empty">
      Ingen knutepunkter i dette utvalget. Velg et annet område eller en senere moduluke.
    </p>
  {:else}
    <article class="ov-panel card">
      <p class="ov-meta">
        <span>Knutepunkt</span>
        <span class="sep" aria-hidden="true">·</span>
        <span>Fra moduluke {hub.week}</span>
        {#if chips && isDraftHub(hub)}
          <span class="badge badge-draft" title="Laget av innhold som ikke er kontrollert ennå.">
            Utkast
          </span>
        {/if}
      </p>
      <p class="ov-prompt name">{fullName(hub.metabolite.name)}</p>
      <p class="lead">
        Hvilke veier fører inn til {hub.metabolite.name.nb}, og hvilke går ut? Nevn veien, og gjerne
        enzymet.
      </p>

      <label class="answer-label" for="ov-hub-answer">
        Svaret ditt <span class="ov-muted">(valgfritt)</span>
      </label>
      <textarea
        id="ov-hub-answer"
        class="ov-answer"
        bind:this={answerField}
        bind:value={answer}
        placeholder="Inn: … Ut: …"
        readonly={revealed}></textarea>

      {#if !revealed}
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" onclick={reveal}>Vis fasit</button>
          <button type="button" class="ov-btn quiet" onclick={skip}>Hopp over</button>
          <span class="ov-keys">Ctrl+Enter viser fasiten</span>
        </div>
      {:else}
        <div class="key" bind:this={keyBox}>
          {#each groups as group (group.direction)}
            <h3>{group.title(hub.metabolite.name.nb)}</h3>
            <ul class="ov-checklist">
              {#each group.entries as entry (entry.key)}
                {@const number = numberOf(entry)}
                <li>
                  <label class="ov-check">
                    <input
                      type="checkbox"
                      checked={ticked.has(entry.key)}
                      onchange={() => toggle(entry.key)}
                    />
                    <span>
                      {#if number <= 9}<kbd class="ov-num" aria-hidden="true">{number}</kbd>{/if}
                      <strong>{headline(entry)}</strong>
                      {#if entry.enzymes.length > 0}
                        <span class="enzyme">
                          med {hubEnzymesText(entry, catalog.index, settings.uptoWeek)}
                        </span>
                      {/if}
                      {#if entry.direction === 'branch'}
                        <span class="ov-note">{entry.note}</span>
                      {:else}
                        <span class="ov-note">
                          {hubPathwaysText(entry, catalog.index, settings.uptoWeek)}
                        </span>
                      {/if}
                    </span>
                  </label>
                </li>
              {/each}
            </ul>
          {/each}
          <p class="ov-keys">
            Taster: 1–{Math.min(9, scored.length)} krysser av · A alle · N ingen · Enter lagrer
          </p>

          {#if extras.length > 0}
            <div class="extras">
              <h3>
                Videre til veier som ikke er lagt inn ennå
                <span class="ov-muted">(til orientering, teller ikke)</span>
              </h3>
              <ul>
                {#each extras as entry (entry.key)}
                  <li>
                    <strong>{headline(entry)}</strong>
                    <span class="ov-note">{entry.note}</span>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          <p class="ov-score" aria-live="polite">
            <strong>{score.ticked} av {score.total}</strong> husket ({formatPercent(
              score.fraction,
            )}).
          </p>
          <div class="ov-actions">
            <button type="button" class="ov-btn primary" onclick={save}>Lagre og neste</button>
            <button type="button" class="ov-btn quiet" onclick={skip}>Neste uten å lagre</button>
          </div>
        </div>
      {/if}
    </article>
  {/if}
</section>

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.3rem 1rem;
  }

  .card {
    display: grid;
    gap: 0.6rem;
  }

  .name {
    font-size: 1.35rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .lead {
    margin: 0;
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
    gap: 0.5rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
  }

  h3 {
    margin: 0.25rem 0 0;
    font-size: 0.95rem;
  }

  h3 span {
    font-weight: 400;
  }

  .enzyme {
    color: var(--enzyme);
  }

  .extras {
    display: grid;
    gap: 0.35rem;
  }

  .extras ul {
    display: grid;
    gap: 0.35rem;
    margin: 0;
    padding-left: 1.2rem;
    color: var(--text-muted);
  }

  .extras strong {
    color: var(--text);
    font-weight: 600;
  }

  .extras .ov-note {
    display: block;
    font-size: 0.85rem;
  }
</style>
