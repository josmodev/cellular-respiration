<!--
  Knutepunktene, «På tvers» (SPEC.md §2.8), i oppgavelinjen i helcellevisningen. Stoffet er
  valgt på kartet, og navnene på veiene inn og ut er blanke (masken `hubs`, satt av MapView).
  Du tenker, trykker «Vis fasit» og krysser av veiene du kom på. Veien lyser opp på kartet
  når du peker på linjen eller den har fokus. Resultatet lagres som `hub:<stoff>` og får
  forfallsdato (src/quiz/progress.ts), så knutepunktet kommer i dagens repetisjon.

  Fasiten lages av trinnene i veiene og forgreningene på stoffet (src/quiz/hubs.ts). Koden
  kjenner ingen biokjemi.

  Tastatur: Enter viser fasiten og lagrer, 1–9 krysser av linje n, A alle, N ingen, Esc lukker.

  Props
    stairs    trappen i pensum hittil (knutepunktene står i `across`)
    bottom    avstanden fra linjen til kartets underkant
    inset     (bindes) hvor mye av kartets nedre kant linjen dekker
    onagain   «Flere knutepunkter»
    onfit     kartet viser hele cellen (helcellevisningen)
    onclose   lukk uten å avslutte («Fortsett øvingen →»)
    onescape  Esc
    onend     avslutt økten
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { fullName } from '../../model/names'
  import { app } from '../../store/app.svelte'
  import { loadCatalog } from '../catalog'
  import {
    type HubDirection,
    hubEntriesUpTo,
    type HubEntry,
    hubEnzymesText,
    hubOthersText,
    hubPathwaysText,
    scoredHubEntries,
  } from '../hubs'
  import { practice } from '../practice.svelte'
  import { PRACTICE_UI } from '../practiceText'
  import { quizProgress } from '../progress.svelte'
  import { explainScore } from '../scoring'
  import {
    advance,
    chunkFinished,
    currentItem,
    position,
    rateQuestion,
    revealKeywords,
    reviewPosition,
    type Session,
    skipQuestion,
  } from '../session'
  import type { Stairs } from '../stair'
  import TaskBar from './TaskBar.svelte'

  interface Props {
    stairs: Stairs
    bottom?: number
    inset?: number
    onagain: () => void
    /** Kartet viser hele cellen (ved hvert nytt knutepunkt). */
    onfit?: () => void
    onclose: () => void
    onescape?: () => void
    onend: () => void
  }

  let {
    stairs,
    bottom = 0,
    inset = $bindable(0),
    onagain,
    onfit,
    onclose,
    onescape,
    onend,
  }: Props = $props()

  const catalog = loadCatalog()
  const hubsByKey = new Map(catalog.hubs.map((hub) => [hub.key, hub]))

  let bar = $state<TaskBar>()
  let nextButton = $state<HTMLButtonElement>()

  const session = $derived(practice.session as Session)
  const item = $derived(currentItem(session))
  const hub = $derived(item ? hubsByKey.get(item.key) : undefined)
  const finished = $derived(chunkFinished(session))
  const revealed = $derived(session.phase.kind === 'keys')
  const entries = $derived(hub ? hubEntriesUpTo(hub, stairs.uptoWeek) : [])
  /** Linjene som teller, i den rekkefølgen de står. Talltastene følger denne. */
  const scored = $derived(scoredHubEntries(entries))
  const extras = $derived(entries.filter((entry) => !entry.counts))
  const ticked = new SvelteSet<string>()
  const score = $derived(explainScore(ticked.size, scored.length, 1))

  const GROUPS: { direction: HubDirection; title: (name: string) => string }[] = [
    { direction: 'in', title: PRACTICE_UI.hubIn },
    { direction: 'out', title: PRACTICE_UI.hubOut },
    { direction: 'branch', title: () => PRACTICE_UI.hubBranch },
  ]
  const groups = $derived(
    GROUPS.map((group) => ({
      ...group,
      entries: scored.filter((entry) => entry.direction === group.direction),
    })).filter((group) => group.entries.length > 0),
  )

  const positionText = $derived.by(() => {
    const at = reviewPosition(session) ?? position(session)
    return at ? `${at.at} av ${at.of}` : null
  })

  // Ny oppgave: avkrysningen nullstilles, stoffet velges på kartet, og overskriften tar fokus.
  $effect(() => {
    const key = hub?.key
    untrack(() => {
      ticked.clear()
      if (hub) app.select({ kind: 'metabolite', id: hub.metabolite.id })
      void tick().then(() => {
        bar?.focusHeading()
        if (hub) onfit?.()
      })
    })
    void key
  })

  /** Veien lyser opp på kartet (valgt) mens linjen pekes på eller har fokus. */
  function point(entry: HubEntry): void {
    const pathway = entry.pathways[0]
    if (pathway) app.select({ kind: 'pathway', id: pathway.id })
  }

  function unpoint(): void {
    if (hub) app.select({ kind: 'metabolite', id: hub.metabolite.id })
  }

  function reveal(): void {
    if (!hub || revealed) return
    practice.update(revealKeywords(session, {}))
  }

  function toggle(key: string): void {
    if (ticked.has(key)) ticked.delete(key)
    else ticked.add(key)
  }

  function save(): void {
    if (!hub || !item || !revealed) return
    const now = new Date()
    quizProgress.answer({ [hub.key]: score.fraction }, now)
    practice.update(advance(rateQuestion(session, score.fraction)))
  }

  function skip(): void {
    if (revealed) return
    practice.update(skipQuestion(session))
  }

  function headline(entry: HubEntry): string {
    if (entry.direction === 'branch') return entry.pathways[0]?.name.nb ?? ''
    const others = hubOthersText(entry)
    return entry.direction === 'in' ? `fra ${others}` : `til ${others}`
  }

  function onkey(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) return false
    const target = event.target as HTMLElement | null
    if (target?.closest('input[type="text"], textarea')) return false
    if (event.key === 'Enter') {
      if (target?.closest('button, a, label')) return false
      if (finished) return false
      if (revealed) save()
      else reveal()
      return true
    }
    if (!revealed) return false
    const digit = Number(event.key)
    if (Number.isInteger(digit) && digit >= 1 && digit <= Math.min(9, scored.length)) {
      toggle(scored[digit - 1].key)
      return true
    }
    if (event.key === 'a' || event.key === 'A') {
      for (const entry of scored) ticked.add(entry.key)
      return true
    }
    if (event.key === 'n' || event.key === 'N') {
      ticked.clear()
      return true
    }
    return false
  }

  const done = $derived(Object.keys(session.first).length)
  const allRight = $derived(Object.values(session.first).filter(Boolean).length)
</script>

<TaskBar
  bind:this={bar}
  bind:inset
  label={PRACTICE_UI.hubBar}
  where={PRACTICE_UI.hubWhere}
  whereShort={PRACTICE_UI.acrossName}
  position={finished ? null : positionText}
  step={null}
  {bottom}
  {onclose}
  {onescape}
  {onkey}
>
  {#if finished}
    <p class="big" role="status">{PRACTICE_UI.hubDone(done)}</p>
    {#if done > 0}<p>{PRACTICE_UI.hubDoneAll(allRight, done)}</p>{/if}
  {:else if hub}
    <p class="name">{fullName(hub.metabolite.name)}</p>
    {#if !revealed}
      <p>{PRACTICE_UI.hubAsk(hub.metabolite.name.nb)}</p>
      <p class="muted">{PRACTICE_UI.hubMapNote}</p>
    {:else}
      <p class="muted">{PRACTICE_UI.hubTick}</p>
      {#each groups as group (group.direction)}
        <h3>{group.title(hub.metabolite.name.nb)}</h3>
        <ul class="checks">
          {#each group.entries as entry (entry.key)}
            {@const number = scored.indexOf(entry) + 1}
            <li
              onmouseenter={() => point(entry)}
              onmouseleave={unpoint}
              onfocusin={() => point(entry)}
              onfocusout={unpoint}
            >
              <label>
                <input
                  type="checkbox"
                  checked={ticked.has(entry.key)}
                  onchange={() => toggle(entry.key)}
                />
                <span>
                  {#if number <= 9}<kbd aria-hidden="true">{number}</kbd>{/if}
                  <strong>{headline(entry)}</strong>
                  {#if entry.enzymes.length > 0}
                    <span class="enzyme">
                      med {hubEnzymesText(entry, catalog.index, stairs.uptoWeek)}
                    </span>
                  {/if}
                  <span class="note">
                    {entry.direction === 'branch'
                      ? entry.note
                      : hubPathwaysText(entry, catalog.index, stairs.uptoWeek)}
                  </span>
                </span>
              </label>
            </li>
          {/each}
        </ul>
      {/each}
      {#if extras.length > 0}
        <h3 class="muted">{PRACTICE_UI.hubExtras}</h3>
        <ul class="extras">
          {#each extras as entry (entry.key)}
            <li><strong>{headline(entry)}</strong> <span class="note">{entry.note}</span></li>
          {/each}
        </ul>
      {/if}
      <p class="muted keys">{PRACTICE_UI.hubKeys(scored.length)}</p>
    {/if}
  {/if}

  {#snippet foot()}
    {#if finished}
      <button type="button" class="btn" onclick={onagain}>{PRACTICE_UI.hubAgain}</button>
      <span class="grow"></span>
      <button type="button" class="btn primary" bind:this={nextButton} onclick={onend}>
        {PRACTICE_UI.done}
      </button>
    {:else if revealed}
      <span class="grow score" aria-live="polite">
        {PRACTICE_UI.hubScore(score.ticked, score.total)}
      </span>
      <button type="button" class="btn primary" onclick={save}>
        {PRACTICE_UI.hubSave} <kbd>Enter</kbd>
      </button>
    {:else}
      <button type="button" class="btn quiet" onclick={skip}>{PRACTICE_UI.hubSkip}</button>
      <span class="grow"></span>
      <button type="button" class="btn primary" onclick={reveal}>
        {PRACTICE_UI.hubReveal} <kbd>Enter</kbd>
      </button>
    {/if}
  {/snippet}
</TaskBar>

<style>
  p {
    margin: 0 0 var(--space-1);
  }

  .name {
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-weight: var(--weight-semibold);
  }

  .big {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
  }

  .muted {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  h3 {
    margin: var(--space-1-5) 0 var(--space-0-5);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .checks,
  .extras {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .checks li {
    border-radius: var(--radius-md);
  }

  .checks li:hover,
  .checks li:focus-within {
    background: color-mix(in oklab, var(--ink) 7%, transparent);
  }

  .checks label {
    display: flex;
    gap: var(--space-1-5);
    align-items: flex-start;
    min-height: 32px;
    padding: var(--space-1) var(--space-1);
    cursor: pointer;
  }

  .checks input {
    margin-top: var(--space-1);
  }

  .enzyme {
    color: var(--enzyme);
  }

  .note {
    display: block;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .extras li {
    margin: var(--space-0-5) 0;
    color: var(--text-muted);
  }

  .keys {
    margin-top: var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .grow {
    flex: 1;
  }

  .score {
    font-weight: var(--weight-semibold);
  }

  .btn {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    background: var(--paper-solid);
    color: var(--ink);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
    cursor: pointer;
  }

  .btn:hover {
    border-color: var(--ink);
  }

  .btn.primary {
    border-color: var(--c-action);
    background: var(--c-action);
    color: var(--c-action-text);
  }

  .btn.primary:hover:not(:disabled) {
    border-color: var(--c-action-hover);
    background: var(--c-action-hover);
  }

  .btn.quiet {
    background: transparent;
  }

  kbd {
    padding: 0 var(--space-1);
    border: 1px solid currentColor;
    border-radius: var(--radius-sm);
    font-weight: var(--weight-regular);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
    opacity: 0.6;
  }

  @media (max-width: 720px) {
    .btn {
      min-height: 44px;
    }

    .checks label {
      min-height: 44px;
    }
  }
</style>
