<!--
  Oppsummeringen etter dagens repetisjon (SPEC.md §5.3), i oppgavelinjen. Sier hvor mange
  oppgaver som ble tatt og hvor mange som var riktige på første forsøk, hva som venter, og
  tilbyr veien tilbake til eksamensspørsmålene når repetisjonen ble startet derfra (koblingen
  nedover, SPEC 2.7).

  Props
    answered  oppgaver besvart på første forsøk i hele repetisjonen
    correct   av dem riktige
    left      oppgaver som fortsatt får plass i dagens ramme (bommede kommer igjen samme dag)
    more      alle forfalte oppgaver som er igjen nå; når rammen er brukt, venter de til i morgen
    backTo    navnet på temaet å gå tilbake til (trinn 4), eller null
    bottom, inset  som TaskBar
    onmore    «Ta dem nå» (det som får plass), ellers «Ta en runde til nå» (en ekstra ramme)
    onback    «Tilbake til eksamensspørsmålene»
    onclose   lukk (Esc, ×): avslutter, det er ingenting igjen å fortsette
-->
<script lang="ts">
  import { tick } from 'svelte'
  import { PRACTICE_UI } from '../practiceText'
  import TaskBar from './TaskBar.svelte'

  interface Props {
    answered: number
    correct: number
    left?: number
    more: number
    backTo: string | null
    bottom?: number
    inset?: number
    onmore: () => void
    onback: () => void
    onclose: () => void
  }

  let {
    answered,
    correct,
    left = 0,
    more,
    backTo,
    bottom = 0,
    inset = $bindable(0),
    onmore,
    onback,
    onclose,
  }: Props = $props()

  let bar = $state<TaskBar>()
  let first = $state<HTMLButtonElement>()

  $effect(() => {
    void tick().then(() => {
      bar?.focusHeading()
    })
  })

  function onkey(event: KeyboardEvent): boolean {
    if (event.key !== 'Enter' || (event.target as HTMLElement | null)?.closest('button')) {
      return false
    }
    first?.click()
    return true
  }
</script>

<TaskBar
  bind:this={bar}
  bind:inset
  label={PRACTICE_UI.reviewChip}
  where={PRACTICE_UI.reviewWhereShort}
  position={null}
  step={null}
  {bottom}
  {onclose}
  {onkey}
>
  <p class="big" role="status">{PRACTICE_UI.reviewDone(answered)}</p>
  {#if answered > 0}<p>{PRACTICE_UI.reviewDoneCorrect(correct, answered)}</p>{/if}
  {#if left > 0}
    <p class="muted">{PRACTICE_UI.reviewLeft(left)}</p>
  {:else if more > 0}
    <p class="muted">{PRACTICE_UI.reviewWaiting(more)}</p>
  {/if}

  {#snippet foot()}
    {#if left > 0}
      <button type="button" class="btn" onclick={onmore}>{PRACTICE_UI.reviewContinue}</button>
    {:else if more > 0}
      <button type="button" class="btn" onclick={onmore}>{PRACTICE_UI.reviewMore}</button>
    {/if}
    <span class="grow"></span>
    {#if backTo}
      <button type="button" class="btn primary" bind:this={first} onclick={onback}>
        {PRACTICE_UI.reviewBack(backTo)}
      </button>
      <button type="button" class="btn" onclick={onclose}>{PRACTICE_UI.reviewDoneButton}</button>
    {:else}
      <button type="button" class="btn primary" bind:this={first} onclick={onclose}>
        {PRACTICE_UI.reviewDoneButton}
      </button>
    {/if}
  {/snippet}
</TaskBar>

<style>
  p {
    margin: 0 0 var(--space-1);
  }

  /* Hvor mange som er gjort: nøkkeltallet i tittelskriften (SPEC 2.3). */
  .big {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    font-weight: var(--weight-semibold);
  }

  .muted {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .grow {
    flex: 1;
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

  @media (max-width: 720px) {
    .btn {
      min-height: 44px;
      white-space: normal;
    }
  }
</style>
