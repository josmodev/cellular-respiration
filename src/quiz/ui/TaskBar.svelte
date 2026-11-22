<!--
  Oppgavelinjen (SPEC.md §2.0): en smal linje nederst i kartet, rett over statuslinjen, der
  oppgavene i trinn 1–3 står. Den er den gamle kartquizruten flyttet og gjort generell: den
  vet ingenting om trinnet. Innholdet kommer fra den som bruker den (RecallTask for trinn 2).

    hode   trappen i miniatyr, hvor du er («Glykolysen · 2 Gjenkall på kartet · runde C»),
           plassen («7 av 12») og × (lukker økten med «Fortsett»-merke)
    kropp  oppgaven, eller tilbakemeldingen. Ruller når den blir for høy.
    fot    «Neste» og de andre knappene. Festet nederst, så den alltid er synlig.

  Høyden er høyst 40 % av kartet (30 % på telefon). Linjen melder høyden sin (`inset`), så
  kartet holder målet i det frie området over den. Er skjermtastaturet oppe (telefon), løftes
  linjen over det, og `inset` tar med tastaturet (`visualViewport`, SPEC §7).

  Props
    label     navnet på regionen (skjermleser)
    where     hvor du er, som tekst
    whereShort  hvor du er på telefon («Trinn 3 · A»), så oppgaven får plassen. Uten den: `where`
    position  «7 av 12», «kommer igjen» eller null
    step      trinnet (miniatyrtrappen), eller null utenfor trappen
    passed    trinnene som er bestått (miniatyrtrappen)
    inset     (bindes) hvor mye av kartets nedre kant linjen dekker, i piksler
    onclose   ×, og Esc
    onkey     andre taster (skriving mens overskriften har fokus går til skrivefeltet)
    children  kroppen
    foot      foten
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import Icon from '../../ui/Icon.svelte'
  import { PRACTICE_UI } from '../practiceText'
  import { STEP_NAMES, STEPS, type StepNo } from '../stair'

  interface Props {
    label: string
    where: string
    whereShort?: string
    position: string | null
    /** Trinnet, eller null utenfor trappen (knutepunktene, oppsummeringen av dagens repetisjon). */
    step: StepNo | null
    passed?: readonly StepNo[]
    inset?: number
    /** Avstanden fra linjens underkant til kartets underkant (statuslinjen under den). */
    bottom?: number
    onclose: () => void
    /** Esc. Uten den gjør Esc det samme som ×. */
    onescape?: () => void
    /** Andre taster i linjen (Esc lukker). Sant når tasten ble brukt. */
    onkey?: (event: KeyboardEvent) => boolean
    children: Snippet
    foot?: Snippet
  }

  let {
    label,
    where,
    whereShort,
    position,
    step,
    passed = [],
    inset = $bindable(0),
    bottom = 0,
    onclose,
    onescape,
    onkey,
    children,
    foot,
  }: Props = $props()

  let height = $state(0)
  let heading = $state<HTMLElement>()
  /** Hvor mye av vinduets nedre kant skjermtastaturet dekker (0 uten tastatur). */
  let keyboard = $state(0)
  /** Avstanden til kartets underkant: over statuslinjen, og over tastaturet når det er oppe. */
  const lift = $derived(keyboard > 0 ? Math.max(bottom, keyboard + 8) : bottom)

  $effect(() => {
    inset = height > 0 ? height + lift : 0
  })

  onMount(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const measure = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop
      // Under 80 px er det adresselinjen som glir, ikke et tastatur.
      keyboard = covered > 80 ? Math.round(covered) : 0
    }
    measure()
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
    return () => {
      viewport.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
    }
  })

  /** Overskriften tar fokus ved hver ny oppgave (SPEC 2.0). */
  export function focusHeading(): void {
    heading?.focus({ preventScroll: true })
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault()
      event.stopPropagation()
      if (onescape) onescape()
      else onclose()
      return
    }
    if (onkey?.(event)) event.preventDefault()
  }
</script>

<!-- Esc og skriving fanges i linjen; knappene og skrivefeltet er de interaktive delene. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
  class="tb"
  aria-label={label}
  bind:offsetHeight={height}
  style:--tb-bottom="{lift}px"
  {onkeydown}
>
  <header class="tb-head">
    {#if step !== null}
      <span class="mini" role="img" aria-label="Trinn {step} av 4">
        {#each STEPS as n (n)}
          <i
            class:cur={n === step}
            class:ok={n !== step && passed.includes(n)}
            title="{n} {STEP_NAMES[n]}"
          >
            {n !== step && passed.includes(n) ? '✓' : n}
          </i>
        {/each}
      </span>
    {/if}
    <h2 class="where" tabindex="-1" bind:this={heading}>
      {#if whereShort}<span class="long">{where}</span><span class="short">
          {whereShort}
        </span>{:else}{where}{/if}{#if position}<span class="pos">{` · ${position}`}</span>{/if}
    </h2>
    <button
      type="button"
      class="x"
      aria-label={PRACTICE_UI.close}
      title={PRACTICE_UI.closeTitle}
      onclick={onclose}
    >
      <Icon name="x" />
    </button>
  </header>
  <div class="tb-body">
    {@render children()}
  </div>
  {#if foot}
    <div class="tb-foot">
      {@render foot()}
    </div>
  {/if}
</section>

<style>
  /*
   * Nederst i den frie delen av kartflaten, rett over statuslinjen. Papirfarge, tynn kant,
   * radius 13 px, høyst 560 px bred og høyst 40 % av kartet.
   */
  .tb {
    position: absolute;
    bottom: var(--tb-bottom);
    left: calc(var(--free-left, 0px) + (100% - var(--free-left, 0px)) / 2);
    z-index: 4;
    display: flex;
    flex-direction: column;
    width: min(560px, calc(100% - var(--free-left, 0px) - 24px));
    max-height: 40%;
    padding: var(--space-2) var(--space-3) var(--space-3);
    transform: translateX(-50%);
    background: var(--paper-solid);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-3);
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .tb-head {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }

  .mini {
    display: inline-flex;
    flex: none;
    gap: var(--space-1);
  }

  .mini i {
    width: 16px;
    height: 16px;
    border: 1.4px solid var(--paper-edge);
    border-radius: var(--radius-full);
    background: var(--paper-solid);
    color: var(--text-muted);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
    font-style: normal;
    text-align: center;
  }

  .mini i.cur {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--paper-solid);
  }

  .mini i.ok {
    border-color: var(--ink-soft);
    color: var(--ink);
  }

  .where {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
  }

  .where:focus {
    outline: none;
  }

  .where:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
    border-radius: var(--radius-sm);
  }

  .pos {
    color: var(--text-muted);
    font-weight: var(--weight-regular);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .short {
    display: none;
  }

  .x {
    display: grid;
    flex: none;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .x:hover {
    background: color-mix(in oklab, var(--ink) 9%, transparent);
    color: var(--ink);
  }

  .tb-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }

  .tb-foot {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-1-5);
    margin-top: var(--space-1-5);
  }

  /*
   * Telefon: rett over skinnelinjen i full bredde, i hel papirfarge, høyst 30 % av høyden.
   * Hodet brytes heller enn å kuttes, så runden og «7 av 12» alltid synes.
   */
  @media (max-width: 720px) {
    .tb {
      right: 0;
      left: 0;
      width: auto;
      max-height: 30%;
      padding: var(--space-2) var(--space-3) var(--space-2);
      transform: none;
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      border-bottom: 0;
    }

    .x {
      width: 44px;
      height: 44px;
    }

    .long {
      display: none;
    }

    .short {
      display: inline;
    }
  }

  @media print {
    .tb {
      display: none;
    }
  }
</style>
