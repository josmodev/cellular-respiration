<!--
  Panelet «Øv» i skinnen (SPEC.md §3.1): trappen for temaet i fokus, «du er her», «Fortsett»
  og start av trinn 1, 2 og 3 (trinn 2 og 3 med rundevalg) i kartet. Temaet i fokus er veien
  som er valgt på kartet, ellers temaet du sist øvde på (MapView avgjør, «Bytt tema» endrer
  det).

  Alle fire trinn øves i kartet (MAP_STEPS): trinn 1–3 i oppgavelinjen, trinn 4 i høyre panel.
  Øverst står dagens repetisjon (SPEC 3.1): antallet, anslått tid, hva som venter, og «Start».

  Props
    stairs    trappen i pensum hittil (stair.ts)
    progress  fremdriften slik den er lagret (quizProgress.saved: dagsforsøkene)
    areaId    temaet i fokus, eller null når ingen tema finnes i pensum hittil
    due       antall oppgaver i dagens repetisjon
    minutes   anslått tid for dem (minutter)
    waiting   forfalte oppgaver som ikke får plass i dag
    spent     anslåtte minutter brukt på dagens repetisjon i dag (rammen gjelder per dag)
    onreview  «Start»: dagens repetisjon i kartet (eller en runde til når rammen er brukt)
    onhubs    «På tvers»: knutepunktene i hele cellen (SPEC 2.8), når det finnes noen
    paused    en økt står på pause
    onpick    «Bytt tema»
    onstart   start et trinn i kartet (tema, trinn, runde: trinn 2 og 3, ellers null)
    onresume  «Fortsett øvingen»
    trip      en reise går: panelet sier at den settes på pause når en økt starter
-->
<script lang="ts">
  import { loadGraph } from '../../model/load'
  import { loadCatalog } from '../../quiz/catalog'
  import { DEPTH_LEVELS, depthSummary } from '../../quiz/depth'
  import { MAP_STEPS, offeredRound, offeredStep3Round, stairOfArea } from '../../quiz/practiceStart'
  import { DEPTH_UI, PRACTICE_UI, percentText, roundNamesOf } from '../../quiz/practiceText'
  import { type Progress, stairProgressOf } from '../../quiz/progress'
  import {
    continueStep,
    type Round,
    stairStatus,
    type Stairs,
    STEP_NAMES,
    STEP_ROUNDS,
    type StepNo,
    type StepStatus,
  } from '../../quiz/stair'

  interface Props {
    stairs: Stairs
    progress: Progress
    areaId: string | null
    due: number
    minutes?: number
    waiting?: number
    spent?: number
    onreview?: () => void
    onhubs?: () => void
    paused: boolean
    onpick: (areaId: string) => void
    onstart: (areaId: string, step: StepNo, round: Round | null) => void
    onresume: () => void
    trip?: boolean
  }

  let {
    stairs,
    progress,
    areaId,
    due,
    minutes = 0,
    waiting = 0,
    spent = 0,
    onreview,
    onhubs,
    paused,
    onpick,
    onstart,
    onresume,
    trip = false,
  }: Props = $props()

  /**
   * Kan trinnet startes i kartet? Trinn 1 og 3 når temaet har oppgaver i trinnet (også med
   * strek: «for få oppgaver» tar bare bort kravet om bestått, SPEC 6.3, og et tema som ikke
   * er tegnet, har trinn 1 og 3 uten kartmål). Trinn 2 når det ikke har strek. Trinn 4 når
   * temaet har spørsmål (i høyre panel, uten kartmål).
   */
  function inMapOf(status: StepStatus): boolean {
    if (!MAP_STEPS.includes(status.step) || !stair) return false
    if (status.step !== 2) return stair.steps[status.step - 1].tasks.length > 0
    return status.state !== 'na'
  }

  /** Runden som tilbys i et trinn med runder, ellers null. */
  function roundOf(step: StepNo): Round | null {
    return step === 2 ? round : step === 3 ? round3 : null
  }

  function start(step: StepNo): void {
    if (!stair) return
    onstart(stair.area.id, step, roundOf(step))
  }

  const open = $derived(stairs.areas.filter((stair) => stair.open))
  const stair = $derived(areaId ? stairOfArea(stairs, areaId) : undefined)
  const depth = $derived(
    areaId ? depthSummary(loadGraph().graph, loadCatalog().depth, areaId) : null,
  )
  const statuses = $derived(
    stair ? stairStatus(stair, stairProgressOf(progress, stair.area.id), new Date()) : [],
  )
  const here = $derived(continueStep(statuses))
  const round = $derived(stair ? offeredRound(progress, stair.area.id) : 'A')
  const round3 = $derived<Round>(stair ? offeredStep3Round(stair, progress, new Date()) : 'A')
  const reached = $derived(
    stair && Object.hasOwn(progress.stairs, stair.area.id)
      ? progress.stairs[stair.area.id].round?.['2']
      : undefined,
  )
  const reached3 = $derived(
    stair && Object.hasOwn(progress.stairs, stair.area.id)
      ? progress.stairs[stair.area.id].round?.['3']
      : undefined,
  )
  const weeks = $derived(
    [...new Set(open.map((entry) => entry.area.moduleWeek))].sort((a, b) => a - b),
  )

  function rightText(status: StepStatus): string {
    if (status.state === 'na') {
      return status.unavailable === 'not-drawn' ? PRACTICE_UI.notDrawn : PRACTICE_UI.tooFew
    }
    if (status.step === 4) {
      const total = stair?.steps[3].keyQuestions.length ?? 0
      const keys = PRACTICE_UI.keyQuestions(total - status.missingKeyQuestions.length, total)
      return status.state === 'none' ? keys : `${percentText(status.value)} · ${keys}`
    }
    if (status.step === 1) {
      return status.state === 'none' ? PRACTICE_UI.stepState.none : percentText(status.value)
    }
    if (
      status.state === 'none' &&
      !(status.step === 2 && reached) &&
      !(status.step === 3 && reached3)
    ) {
      return PRACTICE_UI.stepState.none
    }
    if (status.step === 2 || status.step === 3) {
      const offered = status.step === 2 ? round : round3
      return `${percentText(status.value)} · ${PRACTICE_UI.roundReached(offered)}`
    }
    return percentText(status.value)
  }

  /** Ringen: tall i tom ring, ring som fylles, fylt med ✓, ✓ med klokke, strek. */
  function arc(status: StepStatus): number {
    if (status.state === 'ready') return 1
    return Math.max(0, Math.min(1, status.value))
  }
  const R = 10
  const C = 2 * Math.PI * R

  /** Alle trinn øves i kartet. Står et trinn likevel utenfor, går lenken til oversikten. */
  const OVERVIEW_HREF = '#/ov'

  function pickTheme(event: Event): void {
    onpick((event.currentTarget as HTMLSelectElement).value)
  }
</script>

<p class="rl-p"><a class="to-light" href="#/lyset">{PRACTICE_UI.toLight}</a></p>

{#if trip}
  <!-- Reisen og økten går aldri samtidig (SPEC 2.0, kontrollen av Ø10). -->
  <p class="rl-p rl-muted rl-small trip-note">{PRACTICE_UI.tripPausesOnStart}</p>
{/if}

{#if paused}
  <div class="paused">
    <p class="rl-p rl-small">{PRACTICE_UI.pausedNote}</p>
    <button type="button" class="rl-btn primary" onclick={onresume}>{PRACTICE_UI.resume}</button>
  </div>
{/if}

<div class="today">
  <div class="today-text">
    <p class="rl-p">
      <strong>{PRACTICE_UI.todayLabel}</strong>
      {due > 0
        ? PRACTICE_UI.todaySummary(due, minutes)
        : waiting > 0
          ? PRACTICE_UI.todayFrameUsed(waiting)
          : PRACTICE_UI.todayDue(0)}
    </p>
    <p class="rl-p rl-muted rl-small">
      {#if spent > 0}{PRACTICE_UI.todaySpent(spent)}{/if}
      {due > 0 && waiting > 0
        ? `${PRACTICE_UI.todayWaiting(waiting)} · ${PRACTICE_UI.todayNote}`
        : PRACTICE_UI.todayNote}
    </p>
  </div>
  {#if due > 0 && onreview}
    <button
      type="button"
      class="rl-btn primary"
      title={PRACTICE_UI.todayStartTitle}
      onclick={onreview}
    >
      {PRACTICE_UI.todayStart}
    </button>
  {:else if waiting > 0 && onreview}
    <button type="button" class="rl-btn" title={PRACTICE_UI.todayExtraTitle} onclick={onreview}>
      {PRACTICE_UI.todayExtra}
    </button>
  {/if}
</div>
{#if onhubs}
  <div class="today across">
    <p class="rl-p">
      <strong>{PRACTICE_UI.acrossLabel}</strong>
      {PRACTICE_UI.acrossHubs}
    </p>
    <button type="button" class="rl-btn" onclick={onhubs}>{PRACTICE_UI.acrossStart}</button>
  </div>
{/if}

{#if !stair}
  <p class="rl-p rl-muted">{PRACTICE_UI.noThemes}</p>
{:else}
  <div class="area-head">
    <h3>{stair.area.name.nb}</h3>
    <span class="rl-muted rl-small">{PRACTICE_UI.themeWeek(stair.area.moduleWeek)}</span>
  </div>
  {#if depth}
    <div class="depth">
      <p class="rl-p rl-small"><strong>{DEPTH_UI.heading}:</strong> {depth.demand}</p>
      {#each DEPTH_LEVELS as level (level)}
        {#if depth.names[level].length > 0}
          <details>
            <summary>{DEPTH_UI.levels[level]} ({depth.names[level].length})</summary>
            <ul>
              {#each depth.names[level] as name (name)}<li>{name}</li>{/each}
            </ul>
          </details>
        {/if}
      {/each}
      <p class="rl-p rl-muted rl-small">{DEPTH_UI.note}</p>
    </div>
  {/if}
  <ol class="stair" aria-label={PRACTICE_UI.stairLabel(stair.area.name.nb)}>
    {#each statuses as status (status.step)}
      {@const cur = status.step === here}
      {@const inMap = inMapOf(status)}
      {@const label = `Trinn ${status.step} ${STEP_NAMES[status.step]}, ${PRACTICE_UI.stepState[status.state]}${cur ? `, ${PRACTICE_UI.here}` : ''}`}
      <li class:cur>
        {#snippet row()}
          <svg class="ring {status.state}" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="bg" cx="12" cy="12" r={R} />
            {#if status.state === 'passed' || status.state === 'rep'}
              <path class="chk" d="M7.5 12.3l3 3 6-6.3" />
              {#if status.state === 'rep'}<circle class="clk" cx="20" cy="4" r="4" />{/if}
            {:else if status.state === 'na'}
              <path class="dash" d="M8 12H16" />
            {:else}
              {#if arc(status) > 0}
                <circle
                  class="arc"
                  cx="12"
                  cy="12"
                  r={R}
                  stroke-dasharray="{(C * arc(status)).toFixed(1)} {C.toFixed(1)}"
                  transform="rotate(-90 12 12)"
                />
              {:else if status.state === 'ongoing'}
                <!-- I gang, men ennå 0 %: et merke øverst (som StepRing). -->
                <circle class="started" cx="12" cy="2" r="2" />
              {/if}
              <text x="12" y="15.8">{status.step}</text>
            {/if}
          </svg>
          <span class="t">
            {status.step}
            {STEP_NAMES[status.step]}
            {#if cur}<span class="here">{PRACTICE_UI.here}</span>{/if}
            {#if !inMap && status.state !== 'na'}
              <small>{PRACTICE_UI.notInMap}</small>
            {:else if status.step === 1}
              <small title={PRACTICE_UI.selfRatedTitle}>{PRACTICE_UI.selfRated}</small>
            {:else if status.step === 4 && inMap}
              <!-- Trinn 4 har ingen runder: raden er startknappen, og det skal synes. -->
              <small class="go" aria-hidden="true">{PRACTICE_UI.stepStartPanel}</small>
            {/if}
          </span>
          <span class="v">{rightText(status)}</span>
        {/snippet}
        {#if inMap}
          <button
            type="button"
            class="step"
            aria-label={roundOf(status.step)
              ? `${label}. Start runde ${roundOf(status.step)}.`
              : `${label}. Start.`}
            onclick={() => start(status.step)}
          >
            {@render row()}
          </button>
        {:else if status.state === 'na'}
          <div class="step static">{@render row()}</div>
        {:else}
          <a class="step" href={OVERVIEW_HREF} title={PRACTICE_UI.notInMapTitle} aria-label={label}>
            {@render row()}
          </a>
        {/if}
        {#if cur}<p class="link2">{PRACTICE_UI.stepLinks[status.step]}</p>{/if}
        {#if (status.step === 2 && status.state !== 'na') || (status.step === 3 && inMap)}
          {@const names = roundNamesOf(status.step)}
          {@const offered = roundOf(status.step)}
          <div
            class="rounds"
            role="group"
            aria-label={status.step === 2 ? PRACTICE_UI.roundsHeading : PRACTICE_UI.roundsHeading3}
          >
            {#each STEP_ROUNDS[status.step] as letter (letter)}
              {@const counts = status.step === 2 ? letter === 'C' : letter !== 'A'}
              <button
                type="button"
                class:on={letter === offered}
                aria-current={letter === offered ? 'step' : undefined}
                onclick={() => stair && onstart(stair.area.id, status.step, letter)}
              >
                {letter}
                {names[letter]}{counts ? ` ${PRACTICE_UI.roundCounts}` : ''}
              </button>
            {/each}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  <p class="rl-p rl-muted rl-small round-help">{PRACTICE_UI.roundHelp}</p>
  <p class="rl-p rl-muted rl-small round-help">{PRACTICE_UI.roundHelp3}</p>

  {#if here !== null && inMapOf(statuses[here - 1])}
    <button type="button" class="rl-btn primary wide" onclick={() => start(here)}>
      {statuses[here - 1]?.state === 'none'
        ? PRACTICE_UI.startStep(here, STEP_NAMES[here])
        : PRACTICE_UI.continueStep(here, STEP_NAMES[here])}
    </button>
  {:else if here !== null}
    <a class="rl-btn primary wide" href={OVERVIEW_HREF} title={PRACTICE_UI.notInMapTitle}>
      {PRACTICE_UI.continueElsewhere(here, STEP_NAMES[here])}
    </a>
  {:else}
    <p class="rl-p">{PRACTICE_UI.allPassed}</p>
  {/if}
{/if}

{#if open.length > 0}
  <label class="switch">
    <span>{PRACTICE_UI.switchTheme}</span>
    <select value={stair?.area.id ?? ''} onchange={pickTheme}>
      {#each weeks as week (week)}
        <optgroup label="Moduluke {week}">
          {#each open.filter((entry) => entry.area.moduleWeek === week) as entry (entry.area.id)}
            <option value={entry.area.id}>{entry.area.name.nb}</option>
          {/each}
        </optgroup>
      {/each}
    </select>
  </label>
{/if}
<p class="rl-p rl-small"><a href="#/ov">{PRACTICE_UI.overview}</a></p>

<style>
  .to-light {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-weight: var(--weight-semibold);
  }

  .paused {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin: 0 0 var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .paused .rl-p {
    margin: 0;
  }

  .today {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding-bottom: var(--space-1-5);
    border-bottom: 1px solid var(--paper-rule);
  }

  .today-text {
    min-width: 0;
  }

  .today.across {
    padding-top: var(--space-1-5);
  }

  .today .rl-btn {
    flex: none;
    white-space: nowrap;
  }

  .today .rl-p {
    margin: 0 0 var(--space-0-5);
  }

  .area-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    margin: var(--space-3) 0 var(--space-1);
  }

  .area-head h3 {
    margin: 0;
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-family: var(--font-ui);
  }

  .depth {
    margin: 0 0 var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .depth .rl-p {
    margin: 0 0 var(--space-1);
  }

  .depth summary {
    padding: var(--space-1) 0;
    color: var(--ink);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    cursor: pointer;
  }

  .depth ul {
    margin: 0 0 var(--space-1);
    padding-left: var(--space-4);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .stair {
    display: grid;
    gap: var(--space-0-5);
    margin: 0 0 var(--space-1-5);
    padding: 0;
    list-style: none;
  }

  .step {
    display: grid;
    grid-template-columns: 26px max-content minmax(0, 1fr);
    gap: var(--space-2);
    align-items: center;
    width: 100%;
    min-height: 40px;
    padding: var(--space-1) var(--space-1-5);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }

  .step.static {
    cursor: default;
    color: var(--text-muted);
  }

  .step:not(.static):hover {
    border-color: var(--c-rule);
  }

  /* Trinnet du står på: flate i stedet for ramme, og merket «du er her». */
  .cur > .step {
    background: var(--c-surface-sunken);
  }

  .t {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    /* Trinnets nummer og navn står på én linje; tallene til høyre brytes heller. */
    white-space: nowrap;
  }

  .t small.go {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .t small {
    display: block;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-regular);
  }

  /* «du er her» står under trinnets navn, så prosent og runde får plassen til høyre. */
  .here {
    display: table;
    margin-top: var(--space-0-5);
    padding: 0 var(--space-1-5);
    border-radius: var(--radius-full);
    background: var(--primary-bg);
    color: var(--primary-fg);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }

  .v {
    min-width: 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    text-align: right;
  }

  .link2 {
    margin: var(--space-0-5) var(--space-1-5) var(--space-1) 40px;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .ring {
    width: 24px;
    height: 24px;
  }

  .ring .bg {
    fill: var(--paper-solid);
    stroke: var(--paper-edge);
    stroke-width: 1.6;
  }

  .ring .arc {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
  }

  .ring .started {
    fill: var(--ink);
  }

  .ring text {
    fill: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
    text-anchor: middle;
  }

  .ring.passed .bg,
  .ring.rep .bg {
    fill: var(--ink);
    stroke: var(--ink);
  }

  .ring .chk {
    fill: none;
    stroke: var(--paper-solid);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ring .clk {
    fill: var(--paper-solid);
    stroke: var(--ink);
    stroke-width: 1.2;
  }

  .ring .dash {
    stroke: var(--text-muted);
    stroke-width: 1.6;
  }

  .rounds {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: var(--space-0-5) 0 var(--space-1-5) 40px;
  }

  /* Fast høyde (ikke avrundet fra linjehøyden): 24 px, og 44 px trykkflate ved berøring. */
  .rounds button {
    position: relative;
    min-height: 24px;
    padding: 0 var(--space-2);
    border: 1px solid var(--paper-rule);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    white-space: nowrap;
    cursor: pointer;
  }

  @media (pointer: coarse) {
    .rounds button::after {
      content: '';
      position: absolute;
      inset: 50% auto auto 50%;
      width: max(100%, 44px);
      height: 44px;
      transform: translate(-50%, -50%);
    }
  }

  .rounds button:hover {
    border-color: var(--ink-soft);
    color: var(--ink);
  }

  .rounds button.on {
    border-color: var(--c-action);
    color: var(--c-link);
    font-weight: var(--weight-semibold);
  }

  .wide {
    justify-content: center;
    width: 100%;
    margin: var(--space-1) 0 var(--space-3);
    text-align: center;
  }

  .switch {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) 0;
    padding-top: var(--space-2);
    border-top: 1px solid var(--paper-rule);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  .switch select {
    flex: 1;
    min-width: 0;
    padding: var(--space-1) var(--space-8) var(--space-1) var(--space-1-5);
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
    background-color: var(--paper-solid);
    color: var(--text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  /* Telefon: fire rader med berøringsmål på minst 44 px. Dagens tall og forklaringen av
     rundene står på Øv-siden (lenken nederst), så arket holder seg under 45 % av høyden. */
  @media (max-width: 720px) {
    .round-help,
    .today .rl-muted {
      display: none;
    }

    .today .rl-btn {
      min-height: 44px;
    }

    .step {
      min-height: 44px;
    }

    .rounds button {
      min-height: 44px;
    }

    .switch select {
      min-height: 44px;
    }
  }
</style>
