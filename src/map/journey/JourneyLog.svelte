<!--
  Reiseloggen: høyre panel mens en reise pågår (DetailPanel i modusen «reise»). Øverst
  reisens navn, tidslinjen og hvor man er, i midten kortet for steget, under det regnskapet,
  og nederst Forrige og Neste.

  Kortet er bygget av innholdet: et reaksjonstrinn viser reaksjonen (JourneyReactionCard),
  de andre trinnene sin egen tekst fra reisefilen, merket som reisens tekst.

  Ved nytt steg tar kortets overskrift fokus (tabindex="-1"), så en skjermleser leser
  steget. Tastaturet (← → Home End, 1–9, A/B, Esc) styres fra kartet (MapView).

  På smal skjerm er loggen et bunnark med tre høyder (journey.sheet): vanlig, helt opp og
  «titt», der bare tittelen, tidslinjen, regnskapscellene og Forrige/Neste står.

  Props
    graph    innholdet
    narrow   smal skjerm: bunnark med høydeknapp og fokusfelle
-->
<script lang="ts">
  import { tick } from 'svelte'
  import {
    carrierValues,
    doublingAt,
    formatAmount,
    optionTotals,
    ratesOf,
    shortName,
    totalLecture,
    wholePathwayInRoute,
  } from '../../derive/journey'
  import type { Graph } from '../../model/graph'
  import { journey } from '../../store/journey.svelte'
  import { formatChoices } from '../../store/route'
  import ReviewFooter from '../panel/ReviewFooter.svelte'
  import JourneyLedger from './JourneyLedger.svelte'
  import JourneyReactionCard from './JourneyReactionCard.svelte'
  import JourneySummary from './JourneySummary.svelte'
  import JourneyTextTag from './JourneyTextTag.svelte'
  import JourneyTimeline from './JourneyTimeline.svelte'
  import './journey.css'
  import { JOURNEY_UI } from './text'

  interface Props {
    graph: Graph
    narrow?: boolean
  }

  let { graph, narrow = false }: Props = $props()

  const HEADING_ID = 'mk-journey-step'

  const def = $derived(journey.def)
  const entry = $derived(journey.entry)
  const step = $derived(entry?.step ?? null)
  const index = $derived(journey.index)
  const total = $derived(journey.route.length)
  const stepRun = $derived(journey.stepRun)
  const peek = $derived(narrow && journey.sheet === 'peek')
  const per = $derived(
    def ? (graph.metabolites.get(def.start.metabolite)?.name.nb ?? def.start.metabolite) : '',
  )

  const segment = $derived(
    journey.segments.find((s) => index >= s.start && index < s.start + s.count) ?? null,
  )
  const segmentSymbol = $derived(
    segment?.kind === 'choice'
      ? JOURNEY_UI.choiceSymbol
      : segment?.kind === 'summary'
        ? JOURNEY_UI.summarySymbol
        : String(segment?.number ?? ''),
  )

  /** Reaksjonen kortet viser, når steget er et reaksjonstrinn. */
  const reaction = $derived.by(() => {
    const id = journey.reaction
    return id ? (graph.reactions.get(id) ?? null) : null
  })

  const choice = $derived(step && 'kind' in step && step.kind === 'choice' ? step : null)
  const summaryStep = $derived(!!step && 'kind' in step && step.kind === 'summary')
  const choiceTotals = $derived.by(() => {
    if (!def || !choice) return []
    // Sluttsummen per alternativ, bare for valg der alternativene kjører hver sin vei.
    if (!choice.options.every((option) => option.pathway)) return []
    return optionTotals(graph, def, journey.choices, choice.id)
  })

  /** Et veitrinn (skyttelen): veien med valgene som gjelder, og hva en bærer blir verdt. */
  const pathwayStep = $derived.by(() => {
    if (!def || !step || !('kind' in step) || step.kind !== 'pathway') return null
    const id = journey.pathway
    const pathway = id ? graph.pathways.get(id) : undefined
    if (!pathway) return null
    const value = carrierValues(graph, def, journey.choices, ratesOf(graph, def)).find(
      (rule) => rule.pattern === step.per,
    )?.value
    const [metabolite, compartment] = step.per.split('@')
    return {
      pathway,
      steps: pathway.steps.map((s) => {
        const r = graph.reactions.get(s.reaction)
        const enzyme = r?.enzyme ? graph.enzymes.get(r.enzyme) : undefined
        return { id: s.reaction, name: enzyme?.name.nb ?? r?.name.nb ?? s.reaction }
      }),
      worth:
        value === undefined
          ? null
          : JOURNEY_UI.carrierWorth(
              shortName(graph, metabolite),
              graph.compartments.get(compartment)?.name.nb ?? compartment,
              formatAmount(value),
            ),
    }
  })

  const kicker = $derived.by(() => {
    if (!step || !('kind' in step)) return ''
    return JOURNEY_UI.kinds[step.kind]
  })

  /* ---------- fokus og rulling ved nytt steg ---------- */

  let scrollEl = $state<HTMLDivElement>()
  let rootEl = $state<HTMLElement>()
  let lastStep: string | null = null
  $effect(() => {
    // Også et nytt valg på samme trinn («Bytt skyttel» i sluttkortet) gir et nytt kort: da
    // er knappen man trykket på, borte, og fokus skal ikke falle til body.
    const id = `${journey.stepId}|${formatChoices(journey.choices)}`
    if (id === lastStep) return
    lastStep = id
    void tick().then(() => {
      if (scrollEl) scrollEl.scrollTop = 0
      const heading = document.getElementById(HEADING_ID)
      // Ikke ta fokus fra et felt man skriver i, eller fra glidebryteren man drar i.
      const active = document.activeElement
      if (active instanceof HTMLInputElement && active.type === 'range') return
      heading?.focus({ preventScroll: true })
    })
  })

  /** Fokusfelle i bunnarket på smal skjerm: Tab går rundt inne i arket. */
  function onkeydown(event: KeyboardEvent): void {
    if (!narrow || event.key !== 'Tab' || !rootEl) return
    const focusable = [
      ...rootEl.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not([tabindex="-1"]), input, summary, [href], [tabindex="0"]',
      ),
    ].filter((el) => el.offsetParent !== null)
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const inside = rootEl.contains(document.activeElement)
    if (event.shiftKey && (document.activeElement === first || !inside)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
      event.preventDefault()
      first.focus()
    }
  }

  $effect(() => {
    const el = rootEl
    if (!el) return
    el.addEventListener('keydown', onkeydown)
    return () => el.removeEventListener('keydown', onkeydown)
  })

  function cycleSheet(): void {
    journey.sheet =
      journey.sheet === 'normal' ? 'full' : journey.sheet === 'full' ? 'peek' : 'normal'
  }

  const lecture = $derived(step && 'lecture' in step ? step.lecture : undefined)
</script>

{#if def && entry}
  <section
    class="jg"
    class:peek
    class:sheet-normal={narrow && journey.sheet === 'normal'}
    aria-label={JOURNEY_UI.panel}
    bind:this={rootEl}
  >
    <header class="jg-head">
      <div class="jg-title">
        <p class="jr-kicker">{JOURNEY_UI.kicker}</p>
        <p class="jg-name">
          {def.title}
          {#if def.subtitle}<i>{def.subtitle}</i>{/if}
        </p>
      </div>
      {#if narrow}
        <button
          type="button"
          class="jg-icon jg-size"
          data-size={journey.sheet}
          aria-label={JOURNEY_UI.sheetSize}
          title={JOURNEY_UI.sheetSize}
          onclick={cycleSheet}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d="M5 12l5-5 5 5" />
          </svg>
        </button>
      {/if}
      <button
        type="button"
        class="jg-icon"
        aria-label={JOURNEY_UI.leave}
        title={JOURNEY_UI.leaveTitle}
        onclick={() => journey.leave()}
      >
        ×
      </button>
    </header>

    <div class="jg-line">
      <JourneyTimeline />
      <p class="jg-where">
        <span class="jg-stage">
          {#if segmentSymbol}<b class="jg-sym" class:done={false}>{segmentSymbol}</b>{/if}
          {entry.stage.title}
        </span>
        <span class="jg-count">{JOURNEY_UI.count(index + 1, total)}</span>
      </p>
    </div>

    {#if !peek}
      <div class="jg-body" bind:this={scrollEl}>
        <article class="jg-card" aria-live="off">
          {#if reaction}
            {@const reactionStep = step && 'reaction' in step ? step : null}
            <JourneyReactionCard
              {graph}
              {reaction}
              pathway={journey.pathway}
              numbered={!!def &&
                !!journey.pathway &&
                wholePathwayInRoute(graph, def, journey.choices, journey.route, journey.pathway)}
              times={reactionStep && !reactionStep.account ? 1 : (stepRun?.times ?? 1)}
              {per}
              carrier={reactionStep && !reactionStep.account
                ? (reactionStep.carrier ?? null)
                : null}
              know={reactionStep?.know}
              aside={reactionStep?.aside ?? null}
              {lecture}
              doubled={reactionStep?.account ? doublingAt(journey.result, index) : null}
              headingId={HEADING_ID}
            />
          {:else if step && 'kind' in step && step.kind === 'summary'}
            <JourneySummary {graph} title={step.title} headingId={HEADING_ID} />
          {:else if choice}
            <header class="jr-head">
              <p class="jr-kicker">{kicker}</p>
              <h2 id={HEADING_ID} tabindex="-1">{choice.title}</h2>
            </header>
            <div class="jr-body">
              <!-- På telefon står alternativene først, så de synes uten å rulle i arket. -->
              {#if choice.text && !narrow}
                <p class="dp-lead">{choice.text}</p>
              {/if}
              <div class="jc-opts" role="group" aria-label={JOURNEY_UI.choiceGroup}>
                {#each choice.options as option, i (option.id)}
                  {@const on = journey.optionOf(choice.id) === option.id}
                  {@const made = journey.made(choice.id)}
                  {@const sum = choiceTotals.find((t) => t.option === option.id)}
                  <button
                    type="button"
                    class="jc-opt"
                    class:on
                    aria-pressed={on}
                    onclick={() => journey.choose(choice.id, option.id)}
                  >
                    <span class="jc-key" aria-hidden="true">{'AB'[i] ?? ''}</span>
                    <span class="jc-label">
                      {option.label}
                      {#if on}
                        <span class="jc-state">
                          {made ? JOURNEY_UI.chosen : JOURNEY_UI.preset}
                        </span>
                      {/if}
                    </span>
                    {#if option.sub}<span class="jc-sub">{option.sub}</span>{/if}
                    {#if option.hint}<span class="jc-hint">{option.hint}</span>{/if}
                    {#if sum}
                      <span class="jc-total">
                        {JOURNEY_UI.optionTotal(formatAmount(sum.total), per)}
                        {#if totalLecture(def, journey.choices, choice.id, option.id) === false}
                          <span class="jr-src jr-not-lecture">{JOURNEY_UI.notLectureNumber}</span>
                        {/if}
                      </span>
                    {/if}
                  </button>
                {/each}
              </div>
              {#if choice.text && narrow}
                <p class="dp-lead">{choice.text}</p>
              {/if}
              <p class="jr-help">
                {journey.made(choice.id) ? JOURNEY_UI.choiceMade : JOURNEY_UI.choicePreset}
              </p>
              <p class="jr-help"><JourneyTextTag {lecture} /></p>
            </div>
          {:else if pathwayStep}
            <header class="jr-head">
              <p class="jr-kicker">{kicker}</p>
              <h2 id={HEADING_ID} tabindex="-1">
                {pathwayStep.pathway.name.nb}
                {#if (stepRun?.times ?? 1) > 1}
                  <span class="jr-times">
                    {JOURNEY_UI.times(formatAmount(stepRun?.times ?? 1))}
                  </span>
                {/if}
              </h2>
            </header>
            <div class="jr-body">
              {#if pathwayStep.pathway.summary}
                <p class="dp-lead">{pathwayStep.pathway.summary}</p>
              {/if}
              {#if pathwayStep.worth}<p>{pathwayStep.worth}</p>{/if}
              <h3>{JOURNEY_UI.pathwaySteps}</h3>
              <ol class="jr-steps">
                {#each pathwayStep.steps as s (s.id)}
                  <li>{s.name}</li>
                {/each}
              </ol>
              <ReviewFooter {graph} items={[{ review: pathwayStep.pathway.review }]} />
            </div>
          {:else if step && 'kind' in step && (step.kind === 'place' || step.kind === 'transport')}
            <header class="jr-head">
              <p class="jr-kicker">{kicker}</p>
              <h2 id={HEADING_ID} tabindex="-1">{step.title}</h2>
              {#if step.kind === 'transport' && step.enzyme}
                <p class="jr-name">{step.enzyme}</p>
              {/if}
            </header>
            <div class="jr-body">
              {#if step.text}<p class="dp-lead">{step.text}</p>{/if}
              {#if step.points.length > 0}
                <ul>
                  {#each step.points as point, i (i)}<li>{point}</li>{/each}
                </ul>
              {/if}
              {#if step.kind === 'transport' && step.note}
                <p class="jr-note">{step.note}</p>
              {/if}
              <p class="jr-help"><JourneyTextTag {lecture} /></p>
            </div>
          {:else}
            <header class="jr-head">
              <h2 id={HEADING_ID} tabindex="-1">{entry.stage.title}</h2>
            </header>
          {/if}
        </article>
        {#if narrow}<JourneyLedger {graph} part="notes" />{/if}
      </div>
    {/if}

    <!--
      På telefon er cellene smale ved et veivalg (bare tallene), så alternativene får plass, og
      ved sluttregnskapet står de ikke: kortet sier det samme, større.
    -->
    {#if !(narrow && summaryStep && !peek)}
      <JourneyLedger
        {graph}
        compact={peek || (narrow && !!choice)}
        part={narrow ? 'cells' : 'all'}
      />
    {/if}

    <footer class="jg-nav">
      <button
        type="button"
        class="jr-btn"
        title={JOURNEY_UI.prevTitle}
        disabled={index === 0}
        onclick={() => journey.prev()}
      >
        ← {JOURNEY_UI.prev}
      </button>
      <button
        type="button"
        class="jr-btn primary"
        title={choice && !journey.made(choice.id)
          ? JOURNEY_UI.nextChoiceTitle
          : JOURNEY_UI.nextTitle}
        disabled={index >= total - 1}
        onclick={() => journey.next()}
      >
        {JOURNEY_UI.next} →
      </button>
    </footer>
  </section>
{/if}
