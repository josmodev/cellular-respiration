<!--
  Knutepunkter: hvilke veier fører inn til et stoff, og hvilke går ut? Fri gjenkalling
  først, så fasit med avkrysning.

  Fasiten lages av trinnene i veiene og forgreningene på metabolitten (src/quiz/hubs.ts).
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { fullName } from '../../model/names'
  import { type Catalog, inScope, practiceOrder } from '../catalog'
  import {
    type HubDirection,
    hubEntriesUpTo,
    type HubEntry,
    type HubItem,
    MIN_HUB_ENTRIES,
  } from '../hubs'
  import { quizProgress } from '../progress.svelte'
  import { explainScore, formatPercent } from '../scoring'
  import { joinList } from '../text'

  interface Props {
    catalog: Catalog
  }

  let { catalog }: Props = $props()

  const settings = $derived(quizProgress.settings)
  // Med pensumfilter kan det bli for få innganger og utganger igjen til en oppgave.
  const pool = $derived(
    catalog.hubs.filter(
      (hub) =>
        inScope(settings, hub.week, hub.areaIds) &&
        hubEntriesUpTo(hub, settings.uptoWeek).length >= MIN_HUB_ENTRIES,
    ),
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

  let answer = $state('')
  let revealed = $state(false)
  const ticked = new SvelteSet<string>()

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
    { direction: 'branch', title: () => 'Forgreninger til veier som ikke er lagt inn ennå' },
  ]

  const groups = $derived(
    GROUPS.map((group) => ({
      ...group,
      entries: entries.filter((entry) => entry.direction === group.direction),
    })).filter((group) => group.entries.length > 0),
  )

  const score = $derived(explainScore(ticked.size, entries.length, 1))

  function toggle(key: string): void {
    if (ticked.has(key)) ticked.delete(key)
    else ticked.add(key)
  }

  function advance(): void {
    if (at + 1 < queue.length) at += 1
    else rebuild()
  }

  function save(): void {
    if (!hub) return
    quizProgress.answer({ [hub.key]: score.fraction })
    advance()
  }

  function headline(entry: HubEntry): string {
    if (entry.direction === 'branch') return entry.pathways[0]?.name.nb ?? ''
    const others = entry.others.map((other) => other.name.nb).join(' + ')
    return entry.direction === 'in' ? `fra ${others}` : `til ${others}`
  }

  function pathwaysText(entry: HubEntry): string {
    const names = entry.pathways.map((pathway) => pathway.name.nb)
    if (names.length <= 3) return joinList(names)
    return `${names.slice(0, 3).join(', ')} og ${names.length - 3} til`
  }
</script>

<section class="ov-task" aria-label="Knutepunkter">
  <div class="tools ov-muted ov-small">
    <span>Laget av trinnene i veiene og forgreningene som står i innholdet.</span>
    {#if queue.length > 0}<span>Knutepunkt {at + 1} av {queue.length}</span>{/if}
  </div>

  {#if !hub}
    <p class="ov-panel ov-empty">
      Ingen knutepunkter i dette utvalget. Velg et annet område eller en senere moduluke.
    </p>
  {:else}
    <article class="ov-panel card">
      <p class="ov-meta">
        <span>Fra moduluke {hub.week}</span>
        <span class="badge badge-draft" title="Laget av innhold som ikke er kontrollert ennå.">
          Utkast
        </span>
      </p>
      <p class="ov-topic">Knutepunkt</p>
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
        bind:value={answer}
        placeholder="Inn: … Ut: …"
        readonly={revealed}></textarea>

      {#if !revealed}
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" onclick={() => (revealed = true)}>
            Vis fasit
          </button>
          <button type="button" class="ov-btn quiet" onclick={advance}>Hopp over</button>
        </div>
      {:else}
        <div class="key">
          {#each groups as group (group.direction)}
            <h3>{group.title(hub.metabolite.name.nb)}</h3>
            <ul class="ov-checklist">
              {#each group.entries as entry (entry.key)}
                <li>
                  <label class="ov-check">
                    <input
                      type="checkbox"
                      checked={ticked.has(entry.key)}
                      onchange={() => toggle(entry.key)}
                    />
                    <span>
                      <strong>{headline(entry)}</strong>
                      {#if entry.enzyme}
                        <span class="enzyme">med {entry.enzyme.name.nb}</span>
                      {/if}
                      {#if entry.direction === 'branch'}
                        <span class="ov-note">{entry.note}</span>
                      {:else}
                        <span class="ov-note">{pathwaysText(entry)}</span>
                      {/if}
                    </span>
                  </label>
                </li>
              {/each}
            </ul>
          {/each}

          <p class="ov-score" aria-live="polite">
            <strong>{score.ticked} av {score.total}</strong> husket ({formatPercent(
              score.fraction,
            )}).
          </p>
          <div class="ov-actions">
            <button type="button" class="ov-btn primary" onclick={save}>Lagre og neste</button>
            <button type="button" class="ov-btn quiet" onclick={advance}>Neste uten å lagre</button>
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

  .enzyme {
    color: var(--enzyme);
  }
</style>
