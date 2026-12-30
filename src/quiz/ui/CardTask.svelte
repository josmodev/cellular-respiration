<!--
  Trinn 1 «Kjenn igjen» i oppgavelinjen (SPEC.md §2.2), og «Første gang i temaet» (§2.1).

    kortet   forsiden står i linjen, og kartet markerer stedet (pilen, enzymet eller veien).
             Det kortet spør om, er blankt på kartet (masken settes av MapView ut fra kortet,
             se src/quiz/cardTask.ts). Du tenker svaret og trykker «Vis svar» (Enter):
             svaret fylles inn på kartet, og baksiden (med isoenzymer og `cardNotes`) står i
             linjen. Du vurderer deg selv: Husket ikke · Usikker · Husket (tastene 1–3).
             Kompartmentkort: kartet zoomer ut og viser kompartmentet etter svaret.
             Kort uten noe på kartet: «ikke tegnet på kartet», og kartet viser temaets veier.
    første   tre valg på én linje: «Se veien først» (reisen på riktig etappe, ellers turen
    gang    langs veien med `core.oneLiner` per trinn), «Prøv et eksamensspørsmål først»
             (forhåndstesten i høyre panel, bare når temaet har en gjenganger) og «Start
             trinn 1».

  Lagring og forfall som på dagens kortside (samme nøkler `card:…`, FSRS). Trinnet er
  egenvurdert, og det står i linjen.

  Trinn 3 runde C (SPEC §2.4) bruker samme linje for kortene om regulering og egenskaper:
  kartet markerer veien, enzymet eller trinnet, og «Vis svar» avslører merkene, fargen,
  reguleringen eller kofaktorbuen (src/quiz/regTask.ts, step3CardView). Rundevalget for
  trinn 3 står i linjen (`onround`).

  Props
    graph        innholdet
    stairs       trappen i pensum hittil (stair.ts)
    drawn        er trinnet eller veien tegnet på kartet?
    journey      reiseetappen som er «Se veien først» for temaet, eller null
    journeyName  navnet på reisen (til teksten på knappen)
    stops        turen langs veien uten reise: hovedveiens tegnede trinn i veiens rekkefølge
    walkPathway  veien turen går langs (temaets første tegnede vei), eller null
    stepNumbers  reaksjons-id → trinnummeret kartet viser
    bottom       avstanden fra linjen til kartets underkant
    inset        (bindes) hvor mye av kartets nedre kant linjen dekker
    onstart      start et trinn (tema, trinn): «Trinn 2 →» i oppsummeringen
    onround      trinn 3: start en runde (tema, runde)
    onjourney    «Se veien først» med reise: MapView åpner reisen (økten settes på pause)
    pretest      «Prøv et eksamensspørsmål først» tilbys (temaet har en gjenganger)
    onpretest    start forhåndstesten (tema): høyre panel
    onfit        vis temaet (kort uten mål på kartet, valget første gang)
    onzoomout    kompartmentkort etter svar: kartet zoomer ut
    onfitpathway trinn 3: vis hele veien kortet markerer (merkene, fargen)
    onclose      lukk uten å avslutte («Fortsett øvingen →»)
    onescape     Esc i linjen (lukker «Les mer» først)
    onend        avslutt økten
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import type { Graph } from '../../model/graph'
  import { app, type EntityRef } from '../../store/app.svelte'
  import { cardBack, CARD_KIND_LABELS } from '../cards'
  import {
    backLines,
    cardReservationNote,
    cardReservations,
    cardSource,
    cardView,
    examReactionOf,
    revealTargets,
    walkStopOf,
  } from '../cardTask'
  import { step3CardView } from '../regTask'
  import { loadCatalog } from '../catalog'
  import { practice } from '../practice.svelte'
  import { examQuestionFor } from '../practiceContext'
  import { newRoomToday, stairOfArea, unseenCards } from '../practiceStart'
  import { PRACTICE_UI, STEP3_ROUND_NAMES } from '../practiceText'
  import { stairProgressOf } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import { createFsrsScheduler } from '../scheduler'
  import {
    beginWalk,
    CARD_GRADES,
    type CardGrade,
    chunkFinished,
    currentItem,
    position,
    rateCard,
    roundTally,
    type Session,
    showAnswer,
    skipIntro,
    walkTo,
  } from '../session'
  import {
    READY_THRESHOLD,
    type Round,
    stairStatus,
    STEP_NAMES,
    STEP_ROUNDS,
    type Stairs,
    type StepNo,
  } from '../stair'
  import { capitalize } from '../text'
  import TaskBar from './TaskBar.svelte'

  interface Props {
    graph: Graph
    stairs: Stairs
    drawn: (ref: EntityRef) => boolean
    journey?: { journey: string; step: string } | null
    journeyName?: string
    stops?: readonly string[]
    walkPathway?: string | null
    stepNumbers: ReadonlyMap<string, number>
    bottom?: number
    inset?: number
    onstart: (areaId: string, step: StepNo) => void
    onround?: (areaId: string, round: Round) => void
    onmore: (extraNew: number) => void
    onjourney?: () => void
    pretest?: boolean
    onpretest?: (areaId: string) => void
    onfit?: () => void
    onzoomout?: () => void
    /** Trinn 3: vis hele veien kortet markerer, i den frie flaten. */
    onfitpathway?: (pathway: string) => void
    onclose: () => void
    onescape?: () => void
    onend: () => void
  }

  let {
    graph,
    stairs,
    drawn,
    journey = null,
    journeyName = '',
    stops = [],
    walkPathway = null,
    stepNumbers,
    bottom = 0,
    inset = $bindable(0),
    onstart,
    onround,
    onmore,
    onjourney,
    pretest = false,
    onpretest,
    onfit,
    onzoomout,
    onfitpathway,
    onclose,
    onescape,
    onend,
  }: Props = $props()

  const catalog = loadCatalog()
  const cardsById = new Map(catalog.cards.map((card) => [card.id, card]))
  const scheduler = createFsrsScheduler()
  /** Så mange nye kort «Ta N nye kort til» legger til (som på dagens kortside). */
  const EXTRA_NEW = 10

  let bar = $state<TaskBar>()

  const session = $derived(practice.session as Session)
  /** Trinn 1, eller trinn 3 runde C (kortene om regulering og egenskaper). */
  const step = $derived<1 | 3>(session.step === 3 ? 3 : 1)
  const stair = $derived(stairOfArea(stairs, session.areaId))
  const areaName = $derived(stair?.area.name.nb ?? '')
  const intro = $derived(session.intro)
  const item = $derived(intro ? null : currentItem(session))
  const card = $derived(item ? cardsById.get(item.key) : undefined)
  const view = $derived.by(() => {
    if (!card) return null
    if (step === 3) return step3CardView(graph, card, drawn)
    const shown = cardView(graph, card, drawn)
    return { ...shown, reveal: shown.asked }
  })
  const phase = $derived(session.phase)
  const finished = $derived(!intro && chunkFinished(session))
  const uptoWeek = $derived(quizProgress.settings.uptoWeek)

  const progress = $derived(quizProgress.saved)
  const statuses = $derived(
    stair ? stairStatus(stair, stairProgressOf(progress, stair.area.id), new Date()) : [],
  )
  const passedSteps = $derived(
    statuses.filter((status) => status.state === 'passed').map((status) => status.step),
  )
  const status1 = $derived(statuses[step - 1])

  const where = $derived(
    intro?.kind === 'walk'
      ? PRACTICE_UI.walkWhere(areaName)
      : session.review
        ? PRACTICE_UI.reviewWhere(PRACTICE_UI.where(areaName, step, STEP_NAMES[step], null))
        : PRACTICE_UI.where(areaName, step, STEP_NAMES[step], step === 3 ? 'C' : null),
  )
  /** Hodet på telefon: bare trinnet (og runden), så kortet får plassen. */
  const whereShort = $derived(
    intro?.kind === 'walk'
      ? undefined
      : session.review
        ? PRACTICE_UI.reviewWhere(PRACTICE_UI.whereShort(step, null))
        : PRACTICE_UI.whereShort(step, step === 3 ? 'C' : null),
  )
  const positionText = $derived.by(() => {
    if (intro?.kind === 'walk') return PRACTICE_UI.walkPosition(intro.at + 1, intro.stops.length)
    if (intro || finished) return null
    const place = position(session)
    return place ? PRACTICE_UI.position(place.at, place.of) : PRACTICE_UI.repeatPosition
  })

  /* ---------- kartet ---------- */

  function fill(): void {
    if (!view) return
    for (const target of revealTargets(view.reveal)) app.reveal(target.group, target.id)
  }

  /**
   * Det «Vis svar» fylte inn, skjules igjen før neste kort. Ellers står svaret avslørt når
   * neste kort spør om det samme (samme maske: kortet kommer igjen, eller to kort spør om
   * samme enzym), og i trinn 3 ville merkene røpe et senere kort.
   */
  function unfill(): void {
    if (!view) return
    for (const target of revealTargets(view.reveal)) app.conceal(target.group, target.id)
  }

  /**
   * Kartet viser det kortet markerer. En vei i trinn 3 (merkene og fargen for hele veien)
   * vises hel i den frie flaten (`onfitpathway`), ikke bare der den begynner.
   */
  function goToMark(mark: EntityRef): void {
    if (mark.kind === 'pathway' && step === 3 && onfitpathway) {
      onfitpathway(mark.id)
      app.select(mark)
    } else app.flyTo(mark)
  }

  function showMark(): void {
    if (view?.mark) goToMark(view.mark)
    else {
      app.select(null)
      void tick().then(() => onfit?.())
    }
  }

  // Masken kom eller ble byttet (fortsatt etter pause): svaret som vises, fylles inn igjen.
  $effect(() => {
    void app.mask
    untrack(() => {
      if (session.phase.kind === 'shown') fill()
    })
  })

  // Ny oppgave (eller nytt trinn på turen): overskriften tar fokus, og kartet markerer stedet.
  const itemKey = $derived(
    intro?.kind === 'walk'
      ? `walk:${intro.at}:${practice.active}`
      : intro
        ? `intro:${practice.active}`
        : `${session.seed}:${session.at}:${item?.key ?? ''}:${item?.repeat ?? false}:${practice.active}`,
  )
  $effect(() => {
    void itemKey
    untrack(() => {
      app.setMaskPanel(false)
      if (intro?.kind === 'walk') {
        const stop = intro.stops[intro.at]
        if (stop) app.flyTo({ kind: 'reaction', id: stop })
      } else if (intro || finished) {
        app.select(null)
        void tick().then(() => onfit?.())
      } else if (session.phase.kind === 'ask') {
        showMark()
      }
      void tick().then(() => bar?.focusHeading())
    })
  })

  /* ---------- svar ---------- */

  function reveal(): void {
    if (!item || session.phase.kind !== 'ask') return
    practice.update(showAnswer(session))
    fill()
    if (view && 'zoomOut' in view && view.zoomOut && view.mark) onzoomout?.()
    else if (view?.mark) goToMark(view.mark)
    // Overskriften tar fokus (ikke en av knappene: Enter skal ikke vurdere ved et uhell).
    void tick().then(() => bar?.focusHeading())
  }

  function rate(grade: CardGrade): void {
    if (!item || session.phase.kind !== 'shown') return
    const now = new Date()
    quizProgress.card(item.key, (previous) => scheduler.grade(previous, grade, now), grade, now)
    unfill()
    const moved = rateCard(session, grade)
    practice.update(moved)
    if (chunkFinished(moved)) roundDone(now)
  }

  /** Runden er ferdig: trinnet er bestått når kravene holder (SPEC 2.6). */
  function roundDone(now: Date): void {
    if (!stair) return
    const own = stairProgressOf(quizProgress.saved, stair.area.id)
    const after = stairStatus(stair, own, now)[step - 1]
    // Dagens repetisjon repeterer; den flytter ikke trappen (`stairs[tema].round`).
    if (step === 3 && !session.review) quizProgress.reachRound(stair.area.id, 3, 'C')
    if (after?.passesNow) quizProgress.passStep(stair.area.id, step, now)
  }

  function readMore(): void {
    if (!view?.mark) return
    app.flyTo(view.mark)
    app.setMaskPanel(true)
  }

  /* ---------- første gang ---------- */

  function seeFirst(): void {
    if (!stair) return
    quizProgress.markDay(stair.area.id, 'seen')
    if (journey) {
      onjourney?.()
      return
    }
    practice.update(beginWalk(session, stops))
  }

  function startStepOne(): void {
    practice.update(skipIntro(session))
  }

  function walk(delta: number): void {
    if (intro?.kind !== 'walk') return
    const next = intro.at + delta
    if (next >= intro.stops.length) startStepOne()
    else practice.update(walkTo(session, next))
  }

  /* ---------- tastene ---------- */

  /** Enter og mellomrom viser svaret, 1–3 vurderer, piltastene går langs veien på turen. */
  function key(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) return false
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable]')) return false
    const onControl = target?.closest('button, a, [role="button"], summary') != null
    if (intro?.kind === 'walk') {
      if (event.key === 'ArrowRight' || (event.key === 'Enter' && !onControl)) walk(1)
      else if (event.key === 'ArrowLeft') walk(-1)
      else return false
      return true
    }
    if (intro || !item) return false
    if (session.phase.kind === 'ask' && (event.key === 'Enter' || event.key === ' ')) {
      if (onControl) return false
      reveal()
      return true
    }
    if (session.phase.kind === 'shown' && /^[1-3]$/.test(event.key)) {
      rate(CARD_GRADES[Number(event.key) - 1])
      return true
    }
    return false
  }

  // Tastene virker også når fokus står på kartet (ikke i et panel eller skjema).
  function onwindowkey(event: KeyboardEvent): void {
    if (event.defaultPrevented || !practice.active) return
    const target = event.target as HTMLElement | null
    if (target?.closest('.flyout-slot, .dp-panel, .tb')) return
    if (key(event)) event.preventDefault()
  }

  /* ---------- tekstene ---------- */

  const back = $derived(card ? backLines(graph, card, cardBack(card, uptoWeek)) : [])
  const reservations = $derived(card ? cardReservations(graph, card) : [])
  /** Hele notatet bak «Les mer» når et forbehold kanskje gjelder kortet (cardTask.ts). */
  const reservationNote = $derived(card ? cardReservationNote(graph, card) : null)
  const source = $derived(card ? cardSource(graph, card) : null)
  const exam = $derived.by(() => {
    const reaction = card ? examReactionOf(card) : undefined
    return reaction ? examQuestionFor(catalog, reaction, uptoWeek) : null
  })
  const walkStop = $derived(intro?.kind === 'walk' ? (intro.stops[intro.at] ?? null) : null)
  /** Trinnet på turen, i veiens retning (src/quiz/cardTask.ts, walkStopOf). */
  const walkView = $derived(
    walkStop && walkPathway ? walkStopOf(graph, walkPathway, walkStop) : null,
  )
  const walkPathName = $derived(
    walkPathway ? capitalize(graph.pathways.get(walkPathway)?.name.nb ?? '') : '',
  )
  /** Trinnummeret kartet viser ved pilen, når det er et annet enn veiens eget. */
  const walkMapNumber = $derived(walkStop ? stepNumbers.get(walkStop) : undefined)
  const canSee = $derived(journey !== null || stops.length > 0)

  /* ---------- oppsummeringen ---------- */

  const tally = $derived(roundTally(session))
  const unseen = $derived(stair ? unseenCards(stair, progress, step) : 0)
  const room = $derived(newRoomToday(progress, new Date()))
  const crossed = $derived(
    session.valueBefore < READY_THRESHOLD && (status1?.value ?? 0) >= READY_THRESHOLD,
  )
</script>

<svelte:window onkeydown={onwindowkey} />

<TaskBar
  bind:this={bar}
  bind:inset
  label={PRACTICE_UI.bar}
  {where}
  {whereShort}
  position={positionText}
  step={step as StepNo}
  passed={passedSteps}
  {bottom}
  {onclose}
  {onescape}
  onkey={key}
>
  {#if step === 3}
    <div
      class="rounds"
      role="group"
      aria-label={PRACTICE_UI.rounds}
      style:display={session.review ? 'none' : undefined}
    >
      {#each STEP_ROUNDS[3] as letter (letter)}
        <button
          type="button"
          class:on={letter === 'C'}
          aria-current={letter === 'C' ? 'step' : undefined}
          onclick={() => onround?.(session.areaId, letter)}
        >
          {letter}
          {STEP3_ROUND_NAMES[letter]}{letter !== 'A' ? ` ${PRACTICE_UI.roundCounts}` : ''}
        </button>
      {/each}
    </div>
  {/if}
  {#if intro?.kind === 'choose'}
    <div class="choices" role="group" aria-label={PRACTICE_UI.introLead(areaName)}>
      <span class="lead">{PRACTICE_UI.introLead(areaName)}</span>
      {#if canSee}
        <button
          type="button"
          class="btn"
          title={journey
            ? PRACTICE_UI.introSeeJourneyTitle(journeyName)
            : PRACTICE_UI.introSeeWalkTitle}
          onclick={seeFirst}
        >
          {PRACTICE_UI.introSeeFirst}
        </button>
      {/if}
      {#if pretest}
        <button
          type="button"
          class="btn"
          title={PRACTICE_UI.introPretestTitle}
          onclick={() => onpretest?.(session.areaId)}
        >
          {PRACTICE_UI.introPretest}
        </button>
      {/if}
      <button type="button" class="btn primary" onclick={startStepOne}>
        {PRACTICE_UI.introStart}
      </button>
    </div>
    <p class="note">{PRACTICE_UI.introNote}</p>
  {:else if intro?.kind === 'walk'}
    {#if walkView?.phase || walkPathName}
      <p class="phase">
        {walkPathName}{#if walkView?.phase}{` · ${walkView.phase}`}{/if}
      </p>
    {/if}
    <p class="bq">
      {#if walkView}<span class="num">{walkView.number}</span>{/if}
      {walkView?.equation ?? walkStop}{#if walkView?.enzyme}<span class="enz">
          {` · ${walkView.enzyme}`}
        </span>{/if}
    </p>
    <p class="line" class:missing={!walkView?.line}>
      {walkView?.line ??
        (walkView?.reverse ? PRACTICE_UI.walkNoLineReverse : PRACTICE_UI.walkNoLine)}
    </p>
    <p class="note">
      {PRACTICE_UI.walkNote}{#if walkView && walkMapNumber !== undefined && walkMapNumber !== walkView.number}
        {` ${PRACTICE_UI.walkMapNumber(walkMapNumber)}`}{/if}
    </p>
  {:else if finished}
    <div class="sum" role="status">
      {#if tally.total > 0}
        <p class="big">
          {PRACTICE_UI.cardSummary(
            tally.correct,
            tally.total,
            session.valueBefore,
            status1?.value ?? 0,
            step,
          )}
        </p>
        <p>
          {status1?.state === 'passed'
            ? PRACTICE_UI.summaryPassed(step)
            : step === 3
              ? PRACTICE_UI.cardSummaryMissing3
              : PRACTICE_UI.cardSummaryMissing}
        </p>
      {:else}
        <p class="big">{step === 3 ? PRACTICE_UI.nothingDue3 : PRACTICE_UI.nothingDue}</p>
      {/if}
      {#if unseen > 0}
        <p>
          {PRACTICE_UI.newWaiting(unseen)}
          {#if room === 0}{PRACTICE_UI.newLimitReached(quizProgress.settings.newPerDay)}{/if}
        </p>
      {:else if tally.total === 0}
        <p>{PRACTICE_UI.allSeen}</p>
      {/if}
    </div>
  {:else if item && card && view}
    <p class="tag" class:answered={phase.kind === 'shown'} class:onmap={view.onMap}>
      <span class="kind">{CARD_KIND_LABELS[card.kind]}</span>
      <span class="self" title={PRACTICE_UI.selfRatedTitle}>{PRACTICE_UI.selfRated}</span>
      {#if !view.onMap}<span class="off">{PRACTICE_UI.notOnMap}</span>{/if}
    </p>
    <p class="bq" class:answered={phase.kind === 'shown'}>{card.front}</p>
    {#if card.context}<p class="ctx">{card.context}</p>{/if}
    {#if phase.kind === 'ask'}
      <!-- Kompartmentkortene: linjen sier at kartet zoomer ut etter svaret, også på telefon. -->
      <p class="note" class:keep={card.kind.startsWith('compartment')}>
        {view.onMap
          ? (PRACTICE_UI.markedOnMap[card.kind] ?? '')
          : stair?.drawn
            ? PRACTICE_UI.notOnMapLine
            : PRACTICE_UI.themeNotDrawn}
      </p>
    {:else if phase.kind === 'shown'}
      <div class="fb" role="status">
        <ul class="back">
          {#each back as line, i (i)}
            {#if line.contested}
              <li class="contested">
                <span class="chip" title={PRACTICE_UI.additionTitle}>{PRACTICE_UI.addition}</span>
                {#if !line.contested.notLectured}<strong>{PRACTICE_UI.contestedLead}</strong>{/if}
                <span class="about">{PRACTICE_UI.contestedAbout(line.contested.regulators)}</span>
                {line.text}
              </li>
            {:else}
              <li class:first={i === 0}>
                {line.text}
                {#if i === 0 && view.mark}
                  <!-- Telefon: «Les mer» ved svaret, så den ikke havner under knappene. -->
                  <button
                    type="button"
                    class="link narrow-only"
                    title={PRACTICE_UI.readMoreTitle}
                    onclick={readMore}
                  >
                    {PRACTICE_UI.readMore}
                  </button>
                {/if}
              </li>
            {/if}
          {/each}
          {#each reservations as reservation, i (i)}
            <li class="contested">
              <span class="chip" title={PRACTICE_UI.reservationTitle}>{PRACTICE_UI.addition}</span>
              {reservation}
            </li>
          {/each}
          {#if reservationNote}
            <li class="contested">
              <details class="fullnote">
                <summary>{PRACTICE_UI.reservationMore}</summary>
                <span>{reservationNote}</span>
              </details>
            </li>
          {/if}
        </ul>
        {#if exam}<p class="up">{PRACTICE_UI.examLine(exam.askedRepeatedly, exam.points)}</p>{/if}
        <p class="src">
          <span>{source ?? PRACTICE_UI.noSource}</span>
          {#if view.mark}
            <button
              type="button"
              class="link wide-only"
              title={PRACTICE_UI.readMoreTitle}
              onclick={readMore}
            >
              {PRACTICE_UI.readMore}
            </button>
          {/if}
        </p>
      </div>
    {/if}
  {:else}
    <p class="bq">{PRACTICE_UI.empty}</p>
  {/if}

  {#snippet foot()}
    {#if intro?.kind === 'walk'}
      <button type="button" class="btn" disabled={intro.at === 0} onclick={() => walk(-1)}>
        ← {PRACTICE_UI.walkPrev}
      </button>
      <span class="grow"></span>
      <button type="button" class="btn" onclick={startStepOne}>{PRACTICE_UI.introStart}</button>
      {#if intro.at < intro.stops.length - 1}
        <button type="button" class="btn primary" onclick={() => walk(1)}>
          {PRACTICE_UI.walkNext} →
        </button>
      {/if}
    {:else if finished}
      {#if crossed && step === 1}
        <button type="button" class="btn primary" onclick={() => onstart(session.areaId, 2)}>
          {PRACTICE_UI.toStep(2)}
        </button>
      {:else if crossed}
        <button type="button" class="btn primary" onclick={() => onstart(session.areaId, 4)}>
          {PRACTICE_UI.toStep4}
        </button>
      {/if}
      {#if unseen > 0}
        <button
          type="button"
          class="btn"
          class:primary={!crossed}
          onclick={() => onmore(Math.min(EXTRA_NEW, unseen))}
        >
          {PRACTICE_UI.moreNew(Math.min(EXTRA_NEW, unseen))}
        </button>
      {/if}
      <span class="grow"></span>
      <button type="button" class="btn" class:primary={!crossed && unseen === 0} onclick={onend}>
        {PRACTICE_UI.done}
      </button>
    {:else if item && phase.kind === 'ask'}
      <span class="grow foot-note">
        <span class="wide-only">{PRACTICE_UI.thinkFirst}</span>
        <span class="narrow-only" title={PRACTICE_UI.selfRatedTitle}>{PRACTICE_UI.selfRated}</span>
      </span>
      <button type="button" class="btn primary" onclick={reveal}>
        {PRACTICE_UI.showAnswer} <kbd>Enter</kbd>
      </button>
    {:else if item && phase.kind === 'shown'}
      <div class="grades" role="group" aria-label={PRACTICE_UI.grades}>
        {#each CARD_GRADES as grade, i (grade)}
          <button
            type="button"
            class="btn grade {grade}"
            title={PRACTICE_UI.gradeTitles[grade]}
            onclick={() => rate(grade)}
          >
            <kbd>{i + 1}</kbd>
            {PRACTICE_UI.gradeLabels[grade]}
          </button>
        {/each}
      </div>
    {/if}
  {/snippet}
</TaskBar>

<style>
  p {
    margin: 0;
  }

  .rounds {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: var(--space-1-5) 0 0;
  }

  .rounds button {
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

  .rounds button:hover {
    border-color: var(--ink-soft);
  }

  .rounds button.on {
    border-color: var(--ink);
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .lead {
    flex: 1 1 auto;
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-family: var(--font-ui);
  }

  .note {
    margin: var(--space-0-5) 0 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .tag {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-0-5) var(--space-2);
    margin: var(--space-1) 0 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .tag .self,
  .tag .off {
    padding: 0 var(--space-1-5);
    border: 1px solid var(--paper-rule);
    border-radius: var(--radius-md);
    white-space: nowrap;
  }

  .bq {
    margin: var(--space-1) 0 var(--space-1);
    color: var(--ink);
    font-size: var(--fs-base);
    font-weight: var(--weight-semibold);
    line-height: var(--lh-base);
  }

  .bq .num {
    display: inline-block;
    min-width: 18px;
    margin-right: var(--space-1-5);
    padding: 0 var(--space-1);
    border-radius: var(--radius-md);
    background: var(--ink);
    color: var(--paper-solid);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    text-align: center;
  }

  .bq .enz {
    color: var(--text-muted);
    font-weight: var(--weight-regular);
  }

  .line {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .phase {
    margin: var(--space-1) 0 0;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  .back li.contested {
    margin: var(--space-0-5) 0;
    padding: var(--space-0-5) var(--space-1-5);
    border-left: 3px solid var(--notice-border);
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
    background: var(--paper-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    list-style: none;
  }

  .fullnote summary {
    color: var(--accent);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .back .about {
    color: var(--text-muted);
  }

  /* «tillegg»: utenfor forelesningen, fiolett som i panelet (SPEC 1.2). */
  .chip {
    margin-right: var(--space-1);
    padding: 0 var(--space-1-5);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--violet-bg);
    color: var(--violet-fg);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }

  .line.missing {
    color: var(--text-muted);
    font-style: italic;
  }

  .ctx {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .fb {
    margin-top: var(--space-0-5);
    padding-top: var(--space-1-5);
    border-top: 1px solid var(--paper-rule);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .back {
    margin: 0 0 var(--space-1);
    padding-left: var(--space-4);
  }

  .back li.first {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .up,
  .src {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .up::before {
    content: '↑ ';
    color: var(--ink);
    font-weight: var(--weight-bold);
  }

  .src {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-0-5) var(--space-2);
    margin-top: var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .sum {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .sum p {
    margin: 0 0 var(--space-1);
  }

  .sum .big {
    margin: var(--space-1-5) 0 var(--space-1);
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-family: var(--font-ui);
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
    margin: var(--space-1-5) 0 var(--space-0-5);
  }

  .grades {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-1-5);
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

  .btn:hover:not(:disabled) {
    border-color: var(--ink);
  }

  .btn:disabled {
    opacity: 0.45;
    cursor: default;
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

  .grade.again {
    border-bottom: 3px solid var(--inhibitor);
  }

  .grade.hard {
    border-bottom: 3px solid var(--rate-limiting);
  }

  .grade.good {
    border-bottom: 3px solid var(--activator);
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

  .grow {
    flex: 1;
  }

  .foot-note {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .narrow-only {
    display: none;
  }

  /* Telefon: knappene får fingerstørrelse, og vurderingen fyller bredden. Forsiden kortes
     til tre linjer, og etter «Vis svar» viker den, så svaret og knappene synes uten rulling. */
  @media (max-width: 720px) {
    .rounds {
      display: none;
    }

    .btn {
      min-height: 44px;
    }

    .grades {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .grades .btn {
      padding: var(--space-1) var(--space-1);
      white-space: normal;
    }

    .bq {
      display: -webkit-box;
      overflow: hidden;
      font-size: var(--fs-sm);
      line-height: var(--lh-sm);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }

    /* Etter «Vis svar» viker forsiden og merkene for svaret: baksiden skal synes uten
       rulling, og vurderingsknappene står fast i foten. */
    .bq.answered,
    .tag.answered,
    .tag.onmap,
    .tag .kind,
    .tag .self,
    .wide-only {
      display: none;
    }

    .narrow-only {
      display: inline;
    }

    .back .link {
      margin-left: var(--space-1-5);
      font-weight: var(--weight-semibold);
    }

    .note:not(.keep),
    .ctx {
      display: none;
    }

    kbd {
      display: none;
    }
  }

  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
</style>
