<!--
  Reiseloggen: høyre panel mens en reise pågår (DetailPanel i modusen «reise»). Øverst
  reisens navn, tidslinjen og hvor man er, i midten kortet for steget, under det regnskapet,
  og nederst Forrige og Neste.

  Kortet er bygget av innholdet: et reaksjonstrinn viser reaksjonen (JourneyReactionCard),
  de andre trinnene sin egen tekst fra reisefilen, merket som reisens tekst.

  Ved nytt steg tar kortets overskrift fokus (tabindex="-1"), så en skjermleser leser
  steget. Tastaturet (← → Home End, 1–9, A/B, mellomrom, Enter, Esc) styres fra kartet
  (MapView).

  Nederst: Forrige, spill/pause og farten, bryteren «Spør meg først» og Neste. Med «Spør meg
  først» på viser et reaksjonstrinn spørsmålene (JourneyQuestion) til svaret vises. En vei
  som ett steg (skyttelen) kan vises steg for steg, og tilbake.

  På smal skjerm er loggen et bunnark med tre høyder (journey.sheet): vanlig, helt opp og
  «titt», der bare tittelen, tidslinjen, regnskapscellene og Forrige/Neste står.

  Koblingen til øvingen (SPEC 3.3, src/quiz/journeyLink.ts): etter «Vis svaret» står to små,
  valgfrie knapper, «Kunne det» og «Kunne det ikke». Svaret lagres under reisens egen nøkkel
  (`journey:<reise>:<steg>`), uten repetisjon og uten å telle i trappen, og tidslinjen viser
  stegene du har svart på. Når en etappe er ferdig, står én linje inn til øvingen i temaet
  («Øv glykolysen: trinn 1 →»), som MapView starter. Knappene og linjen står fast over
  Forrige/Neste, også i bunnarket, så de synes uten å rulle. På telefon skjuler arket skinnen
  med «Øv», så knappen «Øv» står midt i etappen i arkets topp.

  Props
    graph     innholdet
    narrow    smal skjerm: bunnark med høydeknapp og fokusfelle
    practice  linjen til øvingen når en etappe er ferdig, eller null
-->
<script lang="ts" module>
  /** Linjen til øvingen: temaets navn i setningen, trinnet og handlingen. */
  export interface JourneyPractice {
    name: string
    step: number
    /** Etappen er ferdig (linjen står fast over knappene), ellers midt i etappen (telefon). */
    end: boolean
    onstart: () => void
  }
</script>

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
    perNameOf,
  } from '../../derive/journey'
  import type { Graph } from '../../model/graph'
  import { hasLedger } from '../../model/journey'
  import { asksFirst } from '../../derive/journeyPlay'
  import { journeyAnswers, journeyStepKey } from '../../quiz/journeyLink'
  import { quizProgress } from '../../quiz/progress.svelte'
  import { app } from '../../store/app.svelte'
  import { journey } from '../../store/journey.svelte'
  import { formatChoiceParam } from '../../store/route'
  import { FOCUS_UI, UI } from '../nb'
  import ReviewFooter from '../panel/ReviewFooter.svelte'
  import { guardedEnzymeName } from './guard'
  import JourneyLedger from './JourneyLedger.svelte'
  import JourneyQuestion from './JourneyQuestion.svelte'
  import { recallQuestionsFor } from './questions'
  import JourneyRecap from './JourneyRecap.svelte'
  import JourneyReactionCard from './JourneyReactionCard.svelte'
  import JourneySummary from './JourneySummary.svelte'
  import JourneyTextTag from './JourneyTextTag.svelte'
  import JourneyTimeline from './JourneyTimeline.svelte'
  import './journey.css'
  import { JOURNEY_UI } from './text'

  interface Props {
    graph: Graph
    narrow?: boolean
    practice?: JourneyPractice | null
  }

  let { graph, narrow = false, practice = null }: Props = $props()

  const HEADING_ID = 'mk-journey-step'

  const def = $derived(journey.def)
  const entry = $derived(journey.entry)
  const step = $derived(entry?.step ?? null)
  const index = $derived(journey.index)
  const total = $derived(journey.route.length)
  const stepRun = $derived(journey.stepRun)
  const peek = $derived(narrow && journey.sheet === 'peek')
  /** Veivalg på telefon i vanlig høyde: kompakte kort, så begge alternativene synes. */
  const compactChoice = $derived(narrow && journey.sheet !== 'full')
  const per = $derived(def ? perNameOf(graph, def) : '')
  /** Reisen fører regnskap. Fra gen til protein gjør det ikke: da står ingen celler. */
  const accounted = $derived(!!def && hasLedger(def))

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
      name: app.isHidden('routes', pathway.id) ? FOCUS_UI.hiddenName : pathway.name.nb,
      expand: step.expand ?? null,
      // Navnene holdes tilbake med «Skjul navn» som på reaksjonskortet.
      steps: pathway.steps.map((s, i) => ({
        id: s.reaction,
        name: guardedEnzymeName(graph, s.reaction, false, `${UI.stepTitle} ${i + 1}`),
      })),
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

  /**
   * Sammendraget til veien holdes tilbake med «Skjul navn» (veien, enzymene eller stoffene),
   * som i veikortet i detaljpanelet (PathwayDetail). «Vis teksten likevel» gjelder trinnet.
   */
  let showSummary = $state(false)
  $effect(() => {
    void journey.stepId
    showSummary = false
  })
  const summaryHidden = $derived(
    !showSummary &&
      !!pathwayStep &&
      (app.hidden.enzymes ||
        app.hidden.metabolites ||
        app.isHidden('routes', pathwayStep.pathway.id)),
  )

  const kicker = $derived.by(() => {
    if (!step || !('kind' in step)) return ''
    return JOURNEY_UI.kinds[step.kind]
  })

  /** Sant når hele veien trinnet tegnes i, står i ruten («trinn n av m»). */
  const numbered = $derived(
    !!def &&
      !!journey.pathway &&
      wholePathwayInRoute(graph, def, journey.choices, journey.route, journey.pathway),
  )

  /**
   * Kickeren på spørsmålskortet: bare plassen i veien («Trinn 3 av 10»). Veiens navn ville
   * svare på «Hva skjer nå?» (oksidativ dekarboksylering av pyruvat).
   */
  const questionKicker = $derived.by(() => {
    const id = journey.pathway
    const route = id ? graph.pathways.get(id) : undefined
    if (!route || !reaction || !numbered) return ''
    const at = route.steps.findIndex((s) => s.reaction === reaction.id)
    return at < 0 ? '' : JOURNEY_UI.recallStep(at + 1, route.steps.length)
  })

  /** Et trinn i en vei vist steg for steg: veien og bryteren som viser den som ett steg. */
  const expandedFrom = $derived.by(() => {
    const sub = entry?.sub
    if (!sub || !sub.parent.expand) return null
    const pathway = graph.pathways.get(sub.pathway)
    const name = !pathway
      ? sub.pathway
      : app.isHidden('routes', pathway.id)
        ? FOCUS_UI.hiddenName
        : pathway.name.nb
    return { name, expand: sub.parent.expand }
  })

  /* ---------- fokus og rulling ved nytt steg ---------- */

  let scrollEl = $state<HTMLDivElement>()
  let rootEl = $state<HTMLElement>()
  let lastStep: string | null = null
  $effect(() => {
    // Også et nytt valg på samme trinn («Bytt skyttel» i sluttkortet) gir et nytt kort: da
    // er knappen man trykket på, borte, og fokus skal ikke falle til body.
    // «Vis svaret» bytter også kort: fokus går til overskriften i kortet med svaret.
    const place = `${journey.stepId}|${formatChoiceParam(journey.choices, journey.expand)}`
    const id = `${place}|${journey.asking}`
    if (id === lastStep) return
    // Bare spørsmålet byttet, på samme trinn: «Vis svaret», eller bryteren «Spør meg først».
    const askingOnly = lastStep !== null && lastStep.startsWith(`${place}|`)
    lastStep = id
    void tick().then(() => {
      if (scrollEl) scrollEl.scrollTop = 0
      const heading = document.getElementById(HEADING_ID)
      // Ikke ta fokus fra et felt man skriver i, eller fra glidebryteren man drar i.
      const active = document.activeElement
      if (active instanceof HTMLInputElement && active.type === 'range') return
      // Slo studenten bryteren av eller på, blir fokus stående på bryteren i bunnlinjen.
      if (askingOnly && active instanceof HTMLElement && active.closest('[role="switch"]')) return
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

  /** Det reisefilen sier om et trinn i en vei vist steg for steg (`inner`), eller null. */
  const inner = $derived(entry?.sub?.inner ?? null)
  const lecture = $derived(step && 'lecture' in step ? step.lecture : inner?.lecture)

  /* ---------- «Kunne det / Kunne det ikke» (SPEC 3.3) ---------- */

  /** Stegene i ruten som stiller spørsmål i «Spør meg først» (reaksjonstrinnene). */
  const askIds = $derived(journey.route.filter((e) => asksFirst(e)).map((e) => e.id))
  /** Svarene som er lagret for stegene i ruten. */
  const answers = $derived(
    def ? journeyAnswers(quizProgress.current.journey, def.id, askIds) : new Map(),
  )
  /** Svaret er vist på et spørsmålssteg: knappene står. */
  const knewShown = $derived(journey.recall && !!reaction && asksFirst(entry) && !journey.asking)
  const knewNow = $derived(entry ? (answers.get(entry.id) ?? null) : null)

  function knew(ok: boolean): void {
    if (!def || !entry) return
    quizProgress.recordJourney(journeyStepKey(def.id, entry.id), ok)
  }
</script>

<!--
  «Kunne det / Kunne det ikke» og linjen til øvingen når etappen er ferdig. De står fast over
  knappene nederst, også i bunnarket på telefon, så de synes uten å rulle (kontrollen av Ø10).
-->
{#snippet links()}
  {#if knewShown && !peek}
    <div class="jk" role="group" aria-label={JOURNEY_UI.knewGroup} title={JOURNEY_UI.knewTitle}>
      <span class="jk-ask" aria-live="polite">
        {knewNow ? JOURNEY_UI.knewLast(knewNow.ok) : JOURNEY_UI.knewAsk}
      </span>
      <button
        type="button"
        class="jr-btn jk-btn"
        aria-pressed={knewNow?.ok === true}
        onclick={() => knew(true)}
      >
        <span aria-hidden="true">✓</span>
        {JOURNEY_UI.knew}
        {#if knewNow?.ok === true}<span class="jk-saved">· {JOURNEY_UI.knewSaved}</span>{/if}
      </button>
      <button
        type="button"
        class="jr-btn jk-btn"
        aria-pressed={knewNow?.ok === false}
        onclick={() => knew(false)}
      >
        <span aria-hidden="true">✗</span>
        {JOURNEY_UI.knewNot}
        {#if knewNow?.ok === false}<span class="jk-saved">· {JOURNEY_UI.knewSaved}</span>{/if}
      </button>
      <span class="jk-count">{JOURNEY_UI.knewCount(answers.size, askIds.length)}</span>
    </div>
  {/if}

  {#if practice?.end && !peek}
    <p class="jp">
      <button
        type="button"
        class="jr-btn primary jp-btn"
        title={JOURNEY_UI.practiceLineTitle}
        onclick={() => practice?.onstart()}
      >
        {JOURNEY_UI.practiceLine(practice.name, practice.step)}
      </button>
    </p>
  {/if}
{/snippet}

{#if def && entry}
  <section
    class="jg"
    class:peek
    class:sheet-normal={narrow && journey.sheet === 'normal'}
    class:linked={(knewShown || !!practice?.end) && !peek}
    aria-label={JOURNEY_UI.panel}
    bind:this={rootEl}
  >
    <header class="jg-head">
      <div class="jg-title">
        <p class="jr-kicker">{JOURNEY_UI.kicker}</p>
        <p class="jg-name" title={narrow && def.short ? def.title : undefined}>
          {narrow && def.short ? def.short : def.title}
          {#if def.subtitle}<i>{def.subtitle}</i>{/if}
        </p>
      </div>
      {#if narrow && practice && !practice.end}
        <!-- Midt i etappen på telefon: arket skjuler skinnen med «Øv» (kontrollen av Ø10). -->
        <button
          type="button"
          class="jr-btn jg-ov"
          aria-label={JOURNEY_UI.practiceLine(practice.name, practice.step)}
          title={JOURNEY_UI.practiceLineTitle}
          onclick={() => practice?.onstart()}
        >
          {JOURNEY_UI.practiceShort}
        </button>
      {/if}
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
      <JourneyTimeline answers={journey.recall ? answers : null} />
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
          <!--
            Mens «Spør meg først» venter på telefon, står ikke linjen om veien: spørsmålet og
            «Vis svaret» trenger plassen. Den kommer tilbake med svaret.
          -->
          {#if expandedFrom && !(narrow && journey.asking)}
            <p class="jx-bar">
              <span>{JOURNEY_UI.expandedFrom(expandedFrom.name)}</span>
              <button
                type="button"
                class="jr-btn jx-btn"
                title={JOURNEY_UI.expandOffTitle}
                onclick={() => journey.setExpand(expandedFrom.expand, false)}
              >
                {JOURNEY_UI.expandOff}
              </button>
            </p>
          {/if}
          {#if reaction && journey.asking}
            {@const reactionStep = step && 'reaction' in step ? step : null}
            <JourneyQuestion
              kicker={questionKicker}
              questions={recallQuestionsFor(reaction)}
              ask={reactionStep?.ask ?? inner?.ask ?? null}
              {lecture}
              waiting={journey.playing}
              headingId={HEADING_ID}
              onreveal={() => journey.reveal()}
            />
          {:else if reaction}
            {@const reactionStep = step && 'reaction' in step ? step : null}
            <JourneyReactionCard
              {graph}
              {reaction}
              pathway={journey.pathway}
              {numbered}
              times={reactionStep && !reactionStep.account ? 1 : (stepRun?.times ?? 1)}
              {per}
              carrier={reactionStep && !reactionStep.account
                ? (reactionStep.carrier ?? null)
                : null}
              know={reactionStep?.know ?? entry?.sub?.inner?.know}
              aside={reactionStep?.aside ?? inner?.aside ?? null}
              {lecture}
              asideLecture={reactionStep?.asideLecture}
              doubled={reactionStep?.account || entry.sub
                ? doublingAt(journey.result, index)
                : null}
              headingId={HEADING_ID}
            />
          {:else if step && 'kind' in step && step.kind === 'summary' && !accounted}
            <JourneyRecap
              {graph}
              title={step.title}
              points={step.points}
              {lecture}
              headingId={HEADING_ID}
            />
          {:else if step && 'kind' in step && step.kind === 'summary'}
            <JourneySummary {graph} title={step.title} note={step.note} headingId={HEADING_ID} />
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
              <div
                class="jc-opts"
                class:compact={compactChoice}
                role="group"
                aria-label={JOURNEY_UI.choiceGroup}
              >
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
                    {#if option.sub && !compactChoice}<span class="jc-sub">{option.sub}</span>{/if}
                    {#if option.hint && !compactChoice}<span class="jc-hint">
                        {option.hint}
                      </span>{/if}
                    {#if sum}
                      <span class="jc-total">
                        {compactChoice
                          ? JOURNEY_UI.optionTotalShort(formatAmount(sum.total))
                          : JOURNEY_UI.optionTotal(formatAmount(sum.total), per)}
                        {#if totalLecture(def, journey.choices, choice.id, option.id) === false}
                          <span class="jr-src jr-not-lecture">
                            {compactChoice ? JOURNEY_UI.notLecture : JOURNEY_UI.notLectureNumber}
                          </span>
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
                {pathwayStep.name}
                {#if (stepRun?.times ?? 1) > 1}
                  <span class="jr-times">
                    {JOURNEY_UI.times(formatAmount(stepRun?.times ?? 1))}
                  </span>
                {/if}
              </h2>
            </header>
            <div class="jr-body">
              {#if pathwayStep.pathway.summary && summaryHidden}
                <!-- «Skjul navn»: sammendraget nevner veien og stoffene, som i veikortet. -->
                <p class="dp-muted">
                  {UI.hiddenSummary}
                  <button type="button" class="dp-link" onclick={() => (showSummary = true)}>
                    {UI.showAnyway}
                  </button>
                </p>
              {:else if pathwayStep.pathway.summary}
                <p class="dp-lead">{pathwayStep.pathway.summary}</p>
              {/if}
              {#if pathwayStep.worth}<p>{pathwayStep.worth}</p>{/if}
              <h3>{JOURNEY_UI.pathwaySteps}</h3>
              <ol class="jr-steps">
                {#each pathwayStep.steps as s (s.id)}
                  <li>{s.name}</li>
                {/each}
              </ol>
              {#if pathwayStep.expand}
                {@const expand = pathwayStep.expand}
                <p>
                  <button
                    type="button"
                    class="jr-btn jx-btn"
                    title={JOURNEY_UI.expandOnTitle}
                    onclick={() => journey.setExpand(expand, true)}
                  >
                    {JOURNEY_UI.expandOn}
                  </button>
                </p>
              {/if}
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
              <!-- Etter merket for teksten: setningen har sitt eget merke (`asideLecture`). -->
              {#if step.kind === 'place' && step.aside}
                <p class="jr-aside">
                  {step.aside}
                  <JourneyTextTag lecture={step.asideLecture ?? lecture} />
                </p>
              {/if}
            </div>
          {:else}
            <header class="jr-head">
              <h2 id={HEADING_ID} tabindex="-1">{entry.stage.title}</h2>
            </header>
          {/if}
        </article>
        {#if narrow && accounted}<JourneyLedger {graph} part="notes" />{/if}
      </div>
    {/if}

    <!--
      På telefon er cellene smale ved et veivalg (bare tallene), så alternativene får plass, og
      ved sluttregnskapet står de ikke: kortet sier det samme, større.
    -->
    <!-- Mens «Spør meg først» venter på telefon, trenger spørsmålet og «Vis svaret» plassen. -->
    {#if accounted && !(narrow && (summaryStep || journey.asking) && !peek)}
      <JourneyLedger
        {graph}
        compact={peek || (narrow && !!choice)}
        part={narrow ? 'cells' : 'all'}
      />
    {/if}

    {@render links()}

    <footer class="jg-nav">
      <button
        type="button"
        class="jr-btn jg-prev"
        title={JOURNEY_UI.prevTitle}
        aria-label={narrow ? JOURNEY_UI.prev : undefined}
        disabled={index === 0}
        onclick={() => journey.prev()}
      >
        ←{#if !narrow}&nbsp;{JOURNEY_UI.prev}{/if}
      </button>
      <div class="jg-play">
        <button
          type="button"
          class="jr-btn jg-playbtn"
          class:on={journey.playing}
          aria-label={journey.playing ? JOURNEY_UI.pause : JOURNEY_UI.play}
          title={journey.playing
            ? JOURNEY_UI.pauseTitle
            : journey.canPlay
              ? JOURNEY_UI.playTitle
              : JOURNEY_UI.playBlocked}
          disabled={!journey.playing && !journey.canPlay}
          onclick={() => journey.togglePlay()}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            {#if journey.playing}
              <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />
            {:else}
              <path d="M4.5 2.2 13.5 8l-9 5.8z" />
            {/if}
          </svg>
          {#if !narrow}<span>{journey.playing ? JOURNEY_UI.pause : JOURNEY_UI.play}</span>{/if}
        </button>
        <button
          type="button"
          class="jr-btn jg-speed"
          aria-label={JOURNEY_UI.speedLabel(journey.speed)}
          title={JOURNEY_UI.speedTitle}
          onclick={() => journey.cycleSpeed()}
        >
          {JOURNEY_UI.speed(journey.speed)}
        </button>
      </div>
      <button
        type="button"
        class="jg-recall"
        role="switch"
        aria-checked={journey.recall}
        title={JOURNEY_UI.recallTitle}
        onclick={() => journey.setRecall(!journey.recall)}
      >
        <span class="jg-switch" aria-hidden="true"></span>
        {JOURNEY_UI.recall}
      </button>
      <span class="visually-hidden" role="status">
        {journey.playing ? JOURNEY_UI.playing : ''}
      </span>
      <button
        type="button"
        class="jr-btn primary jg-next"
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

<style>
  .jk {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5) var(--space-2);
    padding: var(--space-1-5) var(--space-4);
    border-top: 1px solid var(--paper-edge);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }
  .jk-ask {
    color: var(--ink-soft);
  }
  .jk-btn {
    min-height: 32px;
    padding: var(--space-0-5) var(--space-3);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }
  /* Valget står fylt (ikke bare som kant), med «lagret» i teksten (kontrollen av Ø10). */
  .jk-btn[aria-pressed='true'] {
    font-weight: var(--weight-semibold);
    border-color: var(--c-action);
    background: var(--c-action);
    color: var(--c-action-text);
  }
  /* På bred skjerm sier «Lagret: …» foran knappene det; på telefon står det i knappen. */
  .jk-saved {
    display: none;
    font-weight: var(--weight-regular);
  }
  .jk-count {
    flex-basis: 100%;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--ink-soft);
  }
  .jp {
    margin: 0;
    padding: var(--space-1-5) var(--space-4);
    border-top: 1px solid var(--paper-edge);
  }
  .jp-btn {
    width: 100%;
    min-height: 36px;
    justify-content: center;
  }
  .jg-ov {
    flex: none;
    min-height: 44px;
    margin: -6px var(--space-0-5) -8px 0;
    padding-inline: var(--space-3);
  }
  @media (max-width: 720px) {
    .jk {
      flex-wrap: nowrap;
      padding: var(--space-1-5) var(--space-3);
    }
    .jk-btn,
    .jp-btn {
      min-height: 44px;
    }
    .jk-btn {
      flex: 1 1 0;
      justify-content: center;
      padding-inline: var(--space-1-5);
      white-space: nowrap;
    }
    /* Arket er trangt: valget står i knappen («lagret»), og spørsmålet i gruppens navn. */
    .jk-ask,
    .jk-count {
      display: none;
    }
    .jk-saved {
      display: inline;
    }
    .jp {
      padding: var(--space-1-5) var(--space-3);
    }
  }
</style>
