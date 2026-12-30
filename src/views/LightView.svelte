<!--
  «Lyset»: startsiden, og stedet all øving er samlet. Cellen er mørk, og hvert sted er et emne til
  eksamen. Stedene lyser etter hvor godt oppgavene der sitter (src/light/light.ts). Appen sier hva
  som er neste sted, og en runde på stedet er enten «Reisen» gjennom veien eller en blanding av
  trinn, alarmer og eksamensoppgaver (src/light/round.ts).
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte'
  import { computeLayout } from '../derive/layout'
  import type { Graph } from '../model/graph'
  import { loadExam } from '../exam/load'
  import { createRng, randomSeed, type Rng } from '../kinetics/rng'
  import { loadCatalog } from '../quiz/catalog'
  import { quizProgress } from '../quiz/progress.svelte'
  import { buildStairs } from '../quiz/stair'
  import { formatRoute, withFocusQuery } from '../store/route'
  import {
    buildLightPlaces,
    daysLeft,
    lightOf,
    litPoints,
    type PlaceLight,
    planPlaces,
  } from '../light/light'
  import { planRound, type Round } from '../light/round'
  import { drawnReactions, edgeIndex, frameOf, type Scene } from '../light/scene'
  import { dayText, LIGHT_UI } from '../light/text'
  import LightStage from '../light/ui/LightStage.svelte'
  import RoundPanel from '../light/ui/RoundPanel.svelte'
  import TripPanel from '../light/ui/TripPanel.svelte'

  interface Props {
    graph: Graph
    /** Stedet i adressen (#/lyset/<sted>), uten «place-». */
    place: string | null
  }

  let { graph, place: wanted }: Props = $props()

  // Innholdet er statisk, som i App.svelte.
  // svelte-ignore state_referenced_locally
  const map = computeLayout(graph)
  const edges = edgeIndex(map)
  const catalog = loadCatalog()
  const exam = loadExam().content
  // svelte-ignore state_referenced_locally
  const models = buildLightPlaces(graph, catalog, buildStairs(graph, catalog, null), exam)

  let now = $state(new Date())
  const live = $derived(
    models.map((model) => lightOf(model, exam, quizProgress.saved.results, now)),
  )
  /** Lyset slik det var før runden, til man er tilbake i cellen og ser det tennes. */
  let held = $state.raw<PlaceLight[] | null>(null)
  const places = $derived(held ?? live)
  const plan = $derived(planPlaces(live))
  const next = $derived(plan[0] ?? null)
  /** Planen i dag: det som er øvd, og så det som bør øves, tre steder i alt. */
  const today = $derived(
    [
      ...live.filter((place) => place.practised),
      ...plan.filter((place) => !place.practised).slice(0, 3),
    ].slice(0, Math.max(3, live.filter((place) => place.practised).length)),
  )
  const total = $derived(litPoints(places))
  const left = $derived(daysLeft(exam, now))
  const calendar = exam.places

  const selected = $derived(live.find((place) => place.place.id === `place-${wanted}`) ?? null)
  let week = $state<number | 'exam' | null>(null)
  let playing = $state.raw<{ place: PlaceLight; round: Round; rng: Rng } | null>(null)
  let result = $state<{ id: string; before: number } | null>(null)
  let scene = $state.raw<Scene | null>(null)
  let panel = $state<{ pin: (reaction: string) => void }>()
  let card = $state<HTMLElement>()
  let wide = $state(true)
  let height = $state(800)

  const finished = $derived(
    result ? (live.find((place) => place.place.id === result?.id) ?? null) : null,
  )
  const gained = $derived(
    finished && result ? finished.points * (finished.light - result.before) : 0,
  )

  /* ---------- kalenderen ---------- */

  interface Tab {
    week: number | 'exam'
    label: string
    names: string
    open: boolean
  }
  const tabs = $derived.by((): Tab[] => {
    const weeks = [...new Set(models.map((model) => model.place.week))].sort((a, b) => a - b)
    const out = weeks.map((number): Tab => {
      const from = calendar?.weeks.find((entry) => entry.week === number)?.from
      const here = live.filter((place) => place.place.week === number)
      const open = here.every((place) => place.opensOn === null)
      return {
        week: number,
        label: from && !open ? dayText(from) : LIGHT_UI.week(number),
        names: LIGHT_UI.and(here.map((place) => place.place.name)),
        open,
      }
    })
    if (calendar) {
      out.push({
        week: 'exam',
        label: dayText(calendar.exam.date),
        names: LIGHT_UI.examDay,
        open: false,
      })
    }
    return out
  })
  const weekPlaces = $derived(
    typeof week === 'number' ? live.filter((place) => place.place.week === week) : [],
  )

  /* ---------- kameraet ---------- */

  const CELL = { x: -4050, y: 0, w: 11500, h: 6650 }
  const WORLD = { x: -8000, y: -2300, w: 20200, h: 12000 }
  const placeFrame = (place: PlaceLight) => {
    const box = frameOf(edges, drawnReactions(graph, edges, place.place.routes))
    const [x, y] = place.place.at
    return box && box.w < 7000
      ? { x: box.x - 500, y: box.y - 350, w: box.w + 1000, h: box.h + 700 }
      : { x: x - 2200, y: y - 1500, w: 4400, h: 3000 }
  }
  const frame = $derived.by(() => {
    if (selected && !result) return placeFrame(selected)
    if (typeof week === 'number' && weekPlaces.length > 0) {
      const outside = weekPlaces.some(({ place }) => {
        const [x, y] = place.at
        return x < CELL.x || x > CELL.x + CELL.w || y < CELL.y || y > CELL.y + CELL.h
      })
      return outside ? WORLD : CELL
    }
    return week === 'exam' ? WORLD : CELL
  })
  /** Plassen kortet og tidslinjen tar. Kameraet legger utsnittet i resten. */
  const inset = $derived(
    playing
      ? wide
        ? { left: 490, right: 24, top: 40, bottom: 30 }
        : { left: 10, right: 10, top: 20, bottom: Math.round(height * 0.56) }
      : wide
        ? { left: 450, right: 24, top: 16, bottom: 84 }
        : { left: 8, right: 8, top: 70, bottom: Math.round(height * 0.5) },
  )

  /* ---------- rundene ---------- */

  async function play(place: PlaceLight, trip = false): Promise<void> {
    const rng = createRng(randomSeed())
    // «Reis gjennom veien»: som første gang, med blanke porter.
    const from = trip ? { ...place, values: new Map() } : place
    const round = planRound(graph, from, catalog.depth, rng)
    if (!round) return
    held = live
    result = null
    week = null
    playing = { place, round, rng }
    await tick()
    card?.scrollTo(0, 0)
  }

  async function finish(): Promise<void> {
    const done = playing
    if (!done) return
    result = { id: done.place.place.id, before: done.place.light }
    leave()
    // Kameraet rekker å se hele cellen før lyset tennes.
    setTimeout(() => (held = null), 900)
    await tick()
    card?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }

  function leave(): void {
    playing = null
    scene = null
    now = new Date()
  }

  function stop(): void {
    leave()
    held = null
  }

  function open(id: string | null): void {
    result = null
    week = null
    held = null
    location.hash = formatRoute({ view: 'light', place: id?.replace(/^place-/, '') ?? null })
  }

  // Et nytt sted i adressen (også med tilbakeknappen) avslutter runden og resultatet av den.
  $effect(() => {
    void wanted
    untrack(() => {
      result = null
      if (wanted !== null) week = null
      if (playing && `place-${wanted}` !== playing.place.place.id) stop()
    })
  })

  onMount(() => {
    const query = window.matchMedia('(min-width: 56rem)')
    const measure = () => {
      wide = query.matches
      height = window.innerHeight
    }
    const wake = () => {
      if (document.visibilityState === 'visible' && !playing) now = new Date()
    }
    measure()
    window.addEventListener('resize', measure)
    // Noen nettlesere oppdaterer spørringen først etter resize-hendelsen.
    query.addEventListener('change', measure)
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.removeEventListener('resize', measure)
      query.removeEventListener('change', measure)
      document.removeEventListener('visibilitychange', wake)
    }
  })

  const topicNames = (ids: readonly string[]) =>
    ids.map((id) => exam.profile.topics.get(id)?.topic.name ?? id)
  const goText = (place: PlaceLight) =>
    place.light > 0 ? LIGHT_UI.strengthen(place.place.light) : LIGHT_UI.light(place.place.light)
</script>

<section class="light" class:playing={playing !== null}>
  <LightStage
    {graph}
    {map}
    {places}
    next={result ? null : (next?.place.id ?? null)}
    selected={selected?.place.id ?? null}
    {scene}
    {frame}
    {inset}
    onpick={(id) => open(id)}
    onpin={(reaction) => panel?.pin(reaction)}
  />

  {#if playing}
    <div class="card panel" bind:this={card}>
      <header>
        <p class="light-small">{playing.place.place.name}</p>
        <button class="quiet" onclick={stop}>{LIGHT_UI.stop}</button>
      </header>
      {#if playing.round.kind === 'trip'}
        <TripPanel
          {graph}
          {edges}
          place={playing.place}
          stops={playing.round.stops}
          shown={calendar?.ledger ?? []}
          rng={playing.rng}
          bind:scene
          onscore={(key, score) => quizProgress.answer({ [key]: score })}
          onfinish={() => void finish()}
        />
      {:else}
        <RoundPanel
          bind:this={panel}
          {graph}
          {map}
          {edges}
          place={playing.place}
          items={playing.round.items}
          rng={playing.rng}
          code={exam.code}
          bind:scene
          onscore={(scores) => quizProgress.answer(scores)}
          onfinish={() => void finish()}
        />
      {/if}
    </div>
  {:else}
    <div class="card" bind:this={card} aria-live="polite">
      {#if finished}
        <h1 tabindex="-1">{LIGHT_UI.doneTitle(finished.place.name, finished.light)}</h1>
        <p>
          {gained > 0.005 ? LIGHT_UI.doneGain(gained) : LIGHT_UI.doneNoGain}
          {finished.light < 1 ? LIGHT_UI.doneHold : ''}
        </p>
        <div class="actions">
          {#if next}
            <button class="light-go" onclick={() => open(next.place.id)}>
              {LIGHT_UI.next(next.place.name)}
            </button>
          {/if}
          <button class="quiet" onclick={() => open(null)}>{LIGHT_UI.back}</button>
        </div>
      {:else if selected}
        {@const locked = selected.opensOn}
        <h1 tabindex="-1">{selected.place.name}</h1>
        <p>
          {selected.points > 0 ? LIGHT_UI.worth(selected.points) : LIGHT_UI.worthNone}
          {#if selected.light > 0}{LIGHT_UI.percent(selected.light)}{/if}
          {#if selected.fading}{LIGHT_UI.fading}{/if}
          {#if locked}{LIGHT_UI.opens(locked)}{/if}
          {#if selected.items.length === 0}{LIGHT_UI.noTasks}
          {:else if selected.ready === 0}{LIGHT_UI.restToday}{/if}
        </p>
        {#if !locked && selected.uncovered.length > 0}
          <p class="light-small">{LIGHT_UI.uncovered(topicNames(selected.uncovered))}</p>
        {/if}
        <div class="actions">
          {#if selected.items.length > 0}
            <button
              class="light-go"
              class:soft={locked !== null || selected.ready === 0}
              onclick={() => void play(selected)}
            >
              {locked
                ? LIGHT_UI.early
                : selected.ready === 0
                  ? LIGHT_UI.again(selected.place.light)
                  : goText(selected)}
            </button>
          {/if}
          <button class="quiet" onclick={() => open(null)}>{LIGHT_UI.back}</button>
        </div>
        <ul class="links">
          {#if selected.place.trip.length > 0}
            <li>
              <button class="quiet" onclick={() => void play(selected, true)}>
                {LIGHT_UI.tripAgain}
              </button>
            </li>
          {/if}
          {#if selected.place.routes.length > 0}
            <li>
              <a
                href={withFocusQuery('#/kart', { pathway: selected.place.routes[0], area: false })}
              >
                {LIGHT_UI.onMap}
              </a>
            </li>
          {/if}
          {#if selected.place.opens === 'kinetics'}
            <li><a href="#/kinetikk">{LIGHT_UI.kinetics}</a></li>
          {:else if selected.place.opens === 'tissue'}
            <li><a href="#/vev">{LIGHT_UI.tissue}</a></li>
          {/if}
        </ul>
      {:else if week === 'exam' && calendar}
        <h1 tabindex="-1">{LIGHT_UI.examTitle(calendar.exam.date)}</h1>
        <p>{LIGHT_UI.examBody(calendar.exam.hours)}</p>
        <div class="actions">
          <a class="light-go" href="#/ov/eksamen">{LIGHT_UI.exam}</a>
          <button class="quiet" onclick={() => open(null)}>{LIGHT_UI.back}</button>
        </div>
      {:else if week !== null}
        <h1 tabindex="-1">{LIGHT_UI.weekOf(Number(week))}</h1>
        <ul class="plan">
          {#each weekPlaces as place (place.place.id)}
            <li>
              <button onclick={() => open(place.place.id)}>
                <span>{place.place.name}</span>
                <span class="light-small">
                  {place.opensOn ? LIGHT_UI.opens(place.opensOn) : LIGHT_UI.percent(place.light)}
                </span>
              </button>
            </li>
          {/each}
        </ul>
        <button class="quiet" onclick={() => open(null)}>{LIGHT_UI.back}</button>
      {:else}
        <h1 tabindex="-1">
          {#if total.lit < 0.005}{LIGHT_UI.asleep}
          {:else if next}{LIGHT_UI.next(next.place.name)}
          {:else}{LIGHT_UI.allDone}{/if}
        </h1>
        <p>
          {total.lit < 0.005 ? LIGHT_UI.asleepBody : next ? LIGHT_UI.body : LIGHT_UI.allDoneBody}
        </p>
        {#if next}
          <div class="actions">
            <button class="light-go" onclick={() => open(next.place.id)}>{goText(next)}</button>
          </div>
        {/if}
        {#if today.length > 0}
          <h2 class="light-small">{LIGHT_UI.plan}</h2>
          <ol class="plan">
            {#each today as place (place.place.id)}
              <li class:done={place.practised}>
                <button onclick={() => open(place.place.id)}>
                  <span>{place.place.name}</span>
                  {#if place.practised}<span class="light-small">{LIGHT_UI.planDone}</span>{/if}
                </button>
              </li>
            {/each}
          </ol>
        {/if}
      {/if}
    </div>

    <p class="score">
      <strong>{LIGHT_UI.score(total.lit)}</strong>
      <span>{LIGHT_UI.scoreOf(total.all)}</span>
      {#if left !== null}<span>{LIGHT_UI.days(left)}</span>{/if}
    </p>

    <nav class="timeline" aria-label={LIGHT_UI.timeline}>
      <ol>
        {#each tabs as tab (tab.week)}
          <li>
            <button
              class:open={tab.open}
              aria-pressed={week === tab.week}
              aria-label="{tab.label}: {tab.names}"
              title={tab.names}
              onclick={() => {
                const chosen = week === tab.week ? null : tab.week
                open(null)
                week = chosen
              }}
            >
              {tab.label}
            </button>
          </li>
        {/each}
      </ol>
    </nav>
  {/if}
</section>

<style>
  .light {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--map-bg);
    color: var(--light-ink);
    /* Eksamensoppgavene (ExamTaskPanel) får knappene i samme farge som resten her. */
    --c-action: var(--light-on);
    --c-action-text: var(--light-on-text);
    --c-focus: var(--light-on);
  }

  /* Toningen bak kortet og tidslinjen, så teksten alltid står på rolig bunn. */
  .light:not(.playing)::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(to right, var(--map-bg) 200px, transparent 460px),
      linear-gradient(to top, var(--map-bg) 40px, transparent 130px);
    pointer-events: none;
  }

  .card,
  .score,
  .timeline {
    z-index: 1;
  }

  .card {
    position: absolute;
    left: var(--space-8);
    bottom: 100px;
    width: min(400px, calc(100% - 32px));
    max-height: calc(100% - 130px);
    overflow: auto;
    container-type: inline-size;
  }

  .panel {
    top: var(--space-4);
    bottom: auto;
    width: 440px;
    max-height: calc(100% - 32px);
    padding: var(--space-4) var(--space-6) var(--space-6);
    border-radius: var(--radius-lg);
    background: var(--light-panel);
    box-shadow: var(--shadow-3);
  }

  .panel header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-right: calc(-1 * var(--space-2));
  }

  h1 {
    margin: 0 0 var(--space-3);
    font-family: var(--font-display);
    font-size: var(--fs-5xl);
    line-height: var(--lh-5xl);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-tight);
    text-wrap: balance;
    outline: none;
  }

  .card :global(h2:not(.light-small)) {
    margin: 0 0 var(--space-3);
    font-family: var(--font-display);
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
    text-wrap: balance;
  }

  .card > p,
  .card :global(p) {
    margin: 0 0 var(--space-3);
    max-width: 44ch;
  }

  .card :global(.light-small) {
    margin: 0 0 var(--space-1);
    color: var(--light-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-regular);
  }

  .card :global(.light-verdict) {
    min-height: 1.5em;
    margin: var(--space-3) 0;
    font-weight: var(--weight-semibold);
  }

  .card :global(.light-go) {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding: 0 var(--space-6);
    border: 0;
    border-radius: var(--radius-full);
    background: var(--light-on);
    color: var(--light-on-text);
    font-family: inherit;
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    font-weight: var(--weight-bold);
    text-decoration: none;
    cursor: pointer;
  }

  .card :global(.light-go:hover) {
    background: var(--light-ink);
  }

  .light-go.soft {
    background: var(--light-near-deep);
    color: var(--light-ink);
  }

  .light :global(:focus-visible) {
    outline: 3px solid var(--light-on);
    outline-offset: 2px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-4);
  }

  .quiet,
  .links a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--light-on);
    font-family: inherit;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
    margin: 0 0 0 calc(-1 * var(--space-2));
    padding: 0;
    list-style: none;
  }

  .plan {
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: plan;
  }

  .plan button {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
    width: 100%;
    min-height: 44px;
    padding: var(--space-2) 0;
    border: 0;
    border-top: 1px solid var(--light-near-deep);
    background: none;
    color: var(--light-ink);
    font-family: inherit;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    text-align: left;
    cursor: pointer;
  }

  ol.plan li {
    counter-increment: plan;
  }

  ol.plan button::before {
    content: counter(plan);
    width: 1ch;
    color: var(--light-muted);
    font-variant-numeric: tabular-nums;
  }

  .plan button:hover span:first-child {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .plan .done button {
    color: var(--light-on);
  }

  .score {
    position: absolute;
    right: var(--space-8);
    bottom: 100px;
    display: grid;
    margin: 0;
    text-align: right;
    pointer-events: none;
  }

  .score strong {
    font-family: var(--font-display);
    font-size: var(--fs-6xl);
    line-height: 1;
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-narrower);
    font-variant-numeric: tabular-nums;
  }

  .timeline {
    position: absolute;
    inset: auto 0 0;
    padding: 0 var(--space-8) var(--space-2);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .timeline ol {
    display: flex;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .timeline li {
    flex: 1 0 auto;
  }

  .timeline button {
    width: 100%;
    min-width: 58px;
    min-height: 52px;
    padding: var(--space-2) var(--space-1) 0 0;
    border: 0;
    border-top: 3px dashed var(--light-off);
    background: none;
    color: var(--light-muted);
    font-family: inherit;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }

  .timeline .open {
    border-top: 3px solid var(--light-glow);
    color: var(--light-ink);
  }

  .timeline button:hover {
    color: var(--light-on);
  }

  .timeline [aria-pressed='true'] {
    border-top-width: 7px;
    padding-top: var(--space-1);
    color: var(--light-ink);
    font-weight: var(--weight-bold);
  }

  @media (max-width: 55.99rem) {
    .light:not(.playing)::after {
      background: linear-gradient(to top, var(--map-bg) 46%, transparent 56%);
    }

    .card {
      left: var(--space-4);
      right: var(--space-4);
      bottom: 68px;
      width: auto;
      max-height: calc(50% - 68px);
    }

    .panel {
      top: auto;
      left: var(--space-2);
      right: var(--space-2);
      bottom: var(--space-2);
      max-height: 56%;
      padding: var(--space-2) var(--space-4) var(--space-4);
    }

    h1 {
      font-size: var(--fs-3xl);
      line-height: var(--lh-3xl);
      margin-bottom: var(--space-2);
    }

    .score {
      top: var(--space-2);
      right: var(--space-4);
      bottom: auto;
      grid-template-columns: auto auto;
      column-gap: var(--space-3);
      align-items: center;
      text-align: left;
      font-size: var(--fs-sm);
      line-height: var(--lh-sm);
    }

    .score strong {
      grid-row: span 2;
      font-size: var(--fs-5xl);
      line-height: 1;
    }

    .timeline {
      padding: 0 var(--space-4);
      background: var(--map-bg);
    }
  }
</style>
