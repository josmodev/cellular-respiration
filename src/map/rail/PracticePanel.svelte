<!--
  Panelet «Øv» i skinnen (SPEC.md §3.1): trappen for temaet i fokus, «du er her», «Fortsett»
  og start av trinn 2 med rundevalg. Temaet i fokus er veien som er valgt på kartet, ellers
  temaet du sist øvde på (MapView avgjør, «Bytt tema» endrer det).

  Bare trinn 2 øves i kartet ennå. Trinn 1, 3 og 4 vises i trappen med tilstanden sin, og
  lenker til Øv-siden, der de fortsatt øves. Panelet lover ikke noe som ikke finnes: dagens
  repetisjon står bare som et antall forfalte oppgaver.

  Props
    stairs    trappen i pensum hittil (stair.ts)
    progress  fremdriften slik den er lagret (quizProgress.saved: dagsforsøkene)
    areaId    temaet i fokus, eller null når ingen tema finnes i pensum hittil
    due       antall oppgaver som har forfalt
    paused    en økt står på pause
    onpick    «Bytt tema»
    onstart   start en runde i trinn 2 (tema, runde)
    onresume  «Fortsett øvingen»
-->
<script lang="ts">
  import { offeredRound, stairOfArea } from '../../quiz/practiceStart'
  import { PRACTICE_UI, percentText, ROUND_NAMES } from '../../quiz/practiceText'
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
  import { formatRoute, type QuizTab } from '../../store/route'

  interface Props {
    stairs: Stairs
    progress: Progress
    areaId: string | null
    due: number
    paused: boolean
    onpick: (areaId: string) => void
    onstart: (areaId: string, round: Round) => void
    onresume: () => void
  }

  let { stairs, progress, areaId, due, paused, onpick, onstart, onresume }: Props = $props()

  /** Trinnene som ikke er i kartet ennå, og fanen på Øv-siden der de øves nå. */
  const ELSEWHERE: Partial<Record<StepNo, QuizTab>> = { 1: 'kort', 3: 'regulering', 4: 'forklar' }

  const open = $derived(stairs.areas.filter((stair) => stair.open))
  const stair = $derived(areaId ? stairOfArea(stairs, areaId) : undefined)
  const statuses = $derived(
    stair ? stairStatus(stair, stairProgressOf(progress, stair.area.id), new Date()) : [],
  )
  const here = $derived(continueStep(statuses))
  const round = $derived(stair ? offeredRound(progress, stair.area.id) : 'A')
  const reached = $derived(
    stair && Object.hasOwn(progress.stairs, stair.area.id)
      ? progress.stairs[stair.area.id].round?.['2']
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
    if (status.state === 'none' && !(status.step === 2 && reached)) {
      return PRACTICE_UI.stepState.none
    }
    if (status.step === 1) return `${percentText(status.value)} · ${PRACTICE_UI.selfRated}`
    if (status.step === 2) {
      return `${percentText(status.value)} · ${PRACTICE_UI.roundReached(round)}`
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

  function hrefFor(step: StepNo): string {
    const tab = ELSEWHERE[step]
    return tab ? formatRoute({ view: 'quiz', tab }) : '#/ov'
  }

  function pickTheme(event: Event): void {
    onpick((event.currentTarget as HTMLSelectElement).value)
  }
</script>

{#if paused}
  <div class="paused">
    <p class="rl-p rl-small">{PRACTICE_UI.pausedNote}</p>
    <button type="button" class="rl-btn primary" onclick={onresume}>{PRACTICE_UI.resume}</button>
  </div>
{/if}

<div class="today">
  <p class="rl-p">
    <strong>{PRACTICE_UI.todayLabel}</strong>
    {PRACTICE_UI.todayDue(due)}
  </p>
  <p class="rl-p rl-muted rl-small">{PRACTICE_UI.todayNote}</p>
</div>

{#if !stair}
  <p class="rl-p rl-muted">{PRACTICE_UI.noThemes}</p>
{:else}
  <div class="area-head">
    <h3>{stair.area.name.nb}</h3>
    <span class="rl-muted rl-small">{PRACTICE_UI.themeWeek(stair.area.moduleWeek)}</span>
  </div>
  <ol class="stair" aria-label={PRACTICE_UI.stairLabel(stair.area.name.nb)}>
    {#each statuses as status (status.step)}
      {@const cur = status.step === here}
      {@const inMap = status.step === 2 && status.state !== 'na'}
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
            {/if}
          </span>
          <span class="v">{rightText(status)}</span>
        {/snippet}
        {#if inMap}
          <button
            type="button"
            class="step"
            aria-label="{label}. Start runde {round}."
            onclick={() => stair && onstart(stair.area.id, round)}
          >
            {@render row()}
          </button>
        {:else if status.state === 'na'}
          <div class="step static">{@render row()}</div>
        {:else}
          <a
            class="step"
            href={hrefFor(status.step)}
            title={PRACTICE_UI.notInMapTitle}
            aria-label={label}
          >
            {@render row()}
          </a>
        {/if}
        {#if cur}<p class="link2">{PRACTICE_UI.stepLinks[status.step]}</p>{/if}
        {#if status.step === 2 && status.state !== 'na'}
          <div class="rounds" role="group" aria-label={PRACTICE_UI.roundsHeading}>
            {#each STEP_ROUNDS[2] as letter (letter)}
              <button
                type="button"
                class:on={letter === round}
                aria-current={letter === round ? 'step' : undefined}
                onclick={() => stair && onstart(stair.area.id, letter)}
              >
                {letter}
                {ROUND_NAMES[letter]}{letter === 'C' ? ` ${PRACTICE_UI.roundCounts}` : ''}
              </button>
            {/each}
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  <p class="rl-p rl-muted rl-small round-help">{PRACTICE_UI.roundHelp}</p>

  {#if here === 2}
    <button
      type="button"
      class="rl-btn primary wide"
      onclick={() => stair && onstart(stair.area.id, round)}
    >
      {PRACTICE_UI.continueStep(2, STEP_NAMES[2])}
    </button>
  {:else if here !== null}
    <a class="rl-btn primary wide" href={hrefFor(here)} title={PRACTICE_UI.notInMapTitle}>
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
  .paused {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 8px;
    padding: 6px 8px;
    border: 1px solid var(--paper-edge);
    border-radius: 8px;
  }

  .paused .rl-p {
    margin: 0;
  }

  .today {
    padding-bottom: 6px;
    border-bottom: 1px solid var(--paper-rule);
  }

  .area-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin: 10px 0 4px;
  }

  .area-head h3 {
    margin: 0;
    color: var(--ink);
    font: 600 15px/1.25 var(--font-atlas);
  }

  .stair {
    display: grid;
    gap: 2px;
    margin: 0 0 6px;
    padding: 0;
    list-style: none;
  }

  .step {
    display: grid;
    grid-template-columns: 26px minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    width: 100%;
    min-height: 40px;
    padding: 4px 6px;
    border: 1px solid transparent;
    border-radius: 9px;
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
    border-color: var(--paper-edge);
    background: var(--paper-solid);
  }

  .cur > .step {
    border-color: var(--ink);
  }

  .t {
    font-size: 13px;
    font-weight: 600;
  }

  .t small {
    display: block;
    color: var(--text-muted);
    font-size: 11px;
    font-weight: 500;
  }

  .here {
    margin-left: 6px;
    padding: 0 6px;
    border-radius: 8px;
    background: var(--ink);
    color: var(--paper-solid);
    font-size: 10.5px;
    font-weight: 650;
    white-space: nowrap;
  }

  .v {
    color: var(--text-muted);
    font-size: 11.5px;
    text-align: right;
  }

  .link2 {
    margin: 2px 6px 4px 40px;
    color: var(--text-muted);
    font-size: 12px;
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

  .ring text {
    fill: var(--ink);
    font: 700 10px var(--font-ui);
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
    gap: 4px;
    margin: 2px 0 6px 40px;
  }

  .rounds button {
    padding: 0 7px;
    border: 1px solid var(--paper-rule);
    border-radius: 10px;
    background: transparent;
    color: var(--text-muted);
    font-size: 11.5px;
    line-height: 20px;
    white-space: nowrap;
    cursor: pointer;
  }

  .rounds button:hover {
    border-color: var(--ink-soft);
    color: var(--ink);
  }

  .rounds button.on {
    border-color: var(--ink);
    color: var(--ink);
    font-weight: 650;
  }

  .wide {
    justify-content: center;
    width: 100%;
    margin: 4px 0 10px;
    text-align: center;
  }

  .switch {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 8px 0;
    padding-top: 8px;
    border-top: 1px solid var(--paper-rule);
    font-size: 12.5px;
    font-weight: 600;
  }

  .switch select {
    flex: 1;
    min-width: 0;
    padding: 3px 6px;
    border: 1px solid var(--paper-edge);
    border-radius: 7px;
    background: var(--paper-solid);
    color: var(--text);
    font-size: 12.5px;
  }

  /* Telefon: fire rader med berøringsmål på minst 44 px. Dagens tall og forklaringen av
     rundene står på Øv-siden (lenken nederst), så arket holder seg under 45 % av høyden. */
  @media (max-width: 720px) {
    .today,
    .round-help {
      display: none;
    }

    .step {
      min-height: 44px;
    }

    .rounds button {
      min-height: 44px;
      line-height: 30px;
    }

    .switch select {
      min-height: 44px;
    }
  }
</style>
