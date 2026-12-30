<!--
  Trinn 2 «Gjenkall på kartet» i oppgavelinjen (SPEC.md §2.3):

    A  Finn               navnet står i linjen, og du klikker på riktig blanke etikett
    B  Navngi langs veien  kartet markerer ett mål, og du skriver navnet. Riktige blir stående.
    C  Navngi blandet      som B, men navnet skjules igjen etter hvert svar. Bare C teller.

  Logikken ligger i src/quiz/session.ts (økten) og src/quiz/nameCheck.ts (rettingen). Her er
  bare koblingen til kartet (app) og til lagringen (quizProgress):

    - masken settes av MapView ut fra økten. Når masken byttes, fylles det som står, inn igjen.
    - runde A leser klikket på kartet (app.maskClick)
    - etter retting fylles navnet inn (app.reveal), og kartet flyr så målet ligger i det
      frie området over linjen (app.flyTo, med linjens høyde som `inset`)
    - bare runde C lagres som resultat (`map:name:…`) og får forfall. A og B øker bare
      dagstelleren (quizProgress.practice).
    - søskenregelen (SPEC 5.2): et riktig enzymnavn regner det forfalte navnekortet om samme
      enzym som repetert, i temaøkten som i dagens repetisjon (creditNameSiblings)

  Props
    graph        innholdet
    stairs       trappen i pensum hittil (stair.ts)
    stepNumbers  reaksjons-id → trinnummeret kartet viser (til «Det er trinn 7, …»)
    stationOf    stasjonen i temaet for et stoff (kartet flyr dit, ikke til en annen kopi)
    bottom       avstanden fra linjen til kartets underkant
    inset        (bindes) hvor mye av kartets nedre kant linjen dekker
    onstart      start en runde (tema, runde): MapView gjør resten (reisen på pause osv.)
    onstepone    «Anbefalt neste: … trinn 1»: start trinn 1 i temaet
    onstep       «Trinn 3 →» i oppsummeringen (bare når trinn 2 nettopp passerte 60 %)
    onclose      lukk uten å avslutte («Fortsett øvingen →»)
    onend        avslutt økten
-->
<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte'
  import type { Graph } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import { loadCatalog } from '../catalog'
  import {
    checkName,
    dontKnow,
    gradeClick,
    gradeName,
    hintLetter,
    type NameOutcome,
    type NameTarget,
  } from '../nameCheck'
  import { practice } from '../practice.svelte'
  import {
    allNameTargets,
    examQuestionFor,
    groupOf,
    mustKnowLine,
    nameTargets,
    pullKeysFor,
    refOf,
    sourceLine,
  } from '../practiceContext'
  import { reviewContext, stairOfArea } from '../practiceStart'
  import { displayName, PRACTICE_UI, ROUND_NAMES } from '../practiceText'
  import { stairProgressOf } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import {
    advance,
    answer,
    chunkFinished,
    chunkNames,
    chunkTally,
    countsInRound,
    currentItem,
    hasNextChunk,
    nextChunk,
    position,
    retry,
    roundTally,
    type Session,
  } from '../session'
  import {
    READY_THRESHOLD,
    type Round,
    roundAfter,
    stairStatus,
    STEP_NAMES,
    STEP_ROUNDS,
    type Stairs,
    type StairTask,
    type StepNo,
  } from '../stair'
  import { createFsrsScheduler } from '../scheduler'
  import { creditNameSiblings } from '../todayReview'
  import TaskBar from './TaskBar.svelte'

  interface Props {
    graph: Graph
    stairs: Stairs
    stepNumbers: ReadonlyMap<string, number>
    /** Stasjonen i temaet for et stoff (et stoff kan stå flere steder på kartet). */
    stationOf?: (metabolite: string) => string | undefined
    bottom?: number
    inset?: number
    onstart: (areaId: string, round: Round) => void
    /** «Anbefalt neste»: start trinn 1 i temaet (kartet). */
    onstepone?: (areaId: string) => void
    /** «Trinn 3 →» i oppsummeringen (SPEC 2.0): start trinnet i kartet. */
    onstep?: (areaId: string, step: StepNo) => void
    /** Runde A, ny bolk: kartet viser temaet igjen (det ville røpe svaret å fly til målet). */
    onfit?: (names: 'enzymes' | 'metabolites') => void
    onclose: () => void
    /** Esc i linjen (lukker «Les mer» først). Uten den: som `onclose`. */
    onescape?: () => void
    onend: () => void
  }

  let {
    graph,
    stairs,
    stepNumbers,
    stationOf = () => undefined,
    bottom = 0,
    inset = $bindable(0),
    onstart,
    onstepone,
    onstep,
    onfit,
    onclose,
    onescape,
    onend,
  }: Props = $props()

  const catalog = loadCatalog()
  /** Søskenregelen (SPEC 5.2): enzymet til en reaksjon, til navnekortene om samme enzym. */
  const siblingContext = $derived(reviewContext(graph, catalog, stairs.uptoWeek))
  /** Kortene i søskenregelen får karakter med samme planlegger som kortene selv (CardTask). */
  const cardScheduler = createFsrsScheduler()

  let bar = $state<TaskBar>()
  let input = $state<HTMLInputElement>()
  let nextButton = $state<HTMLButtonElement>()
  /** Feil navn i runde C: navnekortet er hentet frem (eller bare anbefalt). */
  let pullNote = $state<'pulled' | 'recommended' | null>(null)
  /** Runde A: et klikk som ikke traff noe som kan være svaret («Klikk på en blank etikett»). */
  let missNote = $state(false)

  const session = $derived(practice.session as Session)
  /** Runden (trinn 2 har alltid en). */
  const round = $derived<Round>(session.round ?? 'C')
  /**
   * Oppgaven som står: kladden hører til den, ikke til plassen i bolken. En oppgave som
   * flyttes bakerst (session.postpone), tar kladden med seg.
   */
  const itemId = $derived(
    `${session.seed}:${round}:${session.chunk}:${currentItem(session)?.key ?? ''}:${currentItem(session)?.repeat ?? false}`,
  )
  /**
   * Det som er skrevet, men ikke sendt. Linjen fjernes når økten settes på pause (og på
   * telefon når et ark ligger over den), så kladden tas vare på i practice og hentes igjen.
   */
  let typedFor = untrack(() => itemId)
  let typed = $state(untrack(() => practice.takeDraft(itemId)))
  onDestroy(() => practice.keepDraft(typedFor, typed))
  const stair = $derived(stairOfArea(stairs, session.areaId))
  const step2 = $derived(stair?.steps[1])
  const tasks = $derived(
    new Map(
      STEP_ROUNDS[2].flatMap((round) =>
        (step2?.rounds[round] ?? []).map((task): [string, StairTask] => [task.key, task]),
      ),
    ),
  )
  const targets = $derived(
    stair ? nameTargets(graph, stair, stepNumbers) : new Map<string, NameTarget>(),
  )
  /** De andre navnene i temaet, til forvekslingen: stoffene og enzymene langs veien. */
  const others = $derived((step2?.rounds.B ?? []).flatMap((task) => targets.get(task.key) ?? []))
  /** Alle navnene i innholdet: et navn utenfor temaet er en forveksling, aldri «nesten». */
  const known = $derived(allNameTargets(graph))

  const item = $derived(currentItem(session))
  const task = $derived(item ? tasks.get(item.key) : undefined)
  const target = $derived(item ? targets.get(item.key) : undefined)
  const phase = $derived(session.phase)
  const finished = $derived(chunkFinished(session))
  const counting = $derived(countsInRound(2, round))
  const names = $derived(chunkNames(session))

  const progress = $derived(quizProgress.saved)
  const statuses = $derived(
    stair ? stairStatus(stair, stairProgressOf(progress, stair.area.id), new Date()) : [],
  )
  const passedSteps = $derived(
    statuses.filter((status) => status.state === 'passed').map((status) => status.step),
  )
  const status2 = $derived(statuses[1])

  const areaName = $derived(stair?.area.name.nb ?? '')
  const where = $derived(
    session.review
      ? PRACTICE_UI.reviewWhere(PRACTICE_UI.where(areaName, 2, STEP_NAMES[2], null))
      : PRACTICE_UI.where(areaName, 2, STEP_NAMES[2], round),
  )
  const positionText = $derived.by(() => {
    if (finished) return null
    const place = position(session)
    const chunkText =
      session.chunks.length > 1 ? ` · bolk ${session.chunk + 1} av ${session.chunks.length}` : ''
    return (
      (place ? PRACTICE_UI.position(place.at, place.of) : PRACTICE_UI.repeatPosition) + chunkText
    )
  })

  /* ---------- kartet ---------- */

  function show(entry: StairTask): void {
    if (!entry.targetId) return
    const group = groupOf(entry)
    app.reveal(group, entry.targetId)
    if (group === 'metabolites') app.reveal('structures', entry.targetId)
  }

  function hide(entry: StairTask): void {
    if (!entry.targetId) return
    const group = groupOf(entry)
    app.conceal(group, entry.targetId)
    if (group === 'metabolites') app.conceal('structures', entry.targetId)
  }

  function flyToTarget(entry: StairTask | undefined): void {
    const ref = entry ? refOf(entry) : null
    if (ref) app.flyTo(ref, ref.kind === 'metabolite' ? stationOf(ref.id) : undefined)
  }

  // Masken kom eller ble byttet (ny bolk, fortsatt etter pause): det som står fylt inn i
  // runden, og svaret som vises, fylles inn igjen.
  $effect(() => {
    void app.mask
    untrack(() => {
      for (const key of session.filled) {
        const entry = tasks.get(key)
        if (entry) show(entry)
      }
      if (session.phase.kind === 'feedback' && task) show(task)
    })
  })

  // Ny oppgave: overskriften tar fokus, skrivefeltet tømmes, og kartet markerer målet og
  // flyr dit (runde B og C). I runde A er ingenting markert: det er det du skal finne.
  const itemKey = $derived(`${itemId}:${session.at}:${practice.active}`)
  $effect(() => {
    void itemKey
    untrack(() => {
      if (session.phase.kind !== 'ask' || session.phase.tries > 0) return
      if (itemId !== typedFor) {
        // Kladden hører til oppgaven: en oppgave som ble flyttet bakerst, får sin igjen.
        typed = practice.takeDraft(itemId)
        typedFor = itemId
      }
      pullNote = null
      missNote = false
      app.setMaskPanel(false)
      if (finished) {
        app.select(null)
      } else if (round === 'A') {
        app.select(null)
        if (session.at === 0) void tick().then(() => onfit?.(names))
      } else {
        flyToTarget(task)
      }
      void tick().then(() => bar?.focusHeading())
    })
  })

  /* ---------- svar ---------- */

  function finish(outcome: NameOutcome, given: string | null): void {
    if (!item || !task || session.phase.kind !== 'ask') return
    const now = new Date()
    if (counting) {
      quizProgress.answer({ [item.key]: outcome.score }, now, {
        [item.key]: { abbreviated: outcome.abbreviated, fullName: outcome.fullName },
      })
      // Søskenregelen (SPEC 5.2), i alle økter: riktig enzymnavn på første forsøk regner det
      // forfalte navnekortet om samme enzym som repetert i dag, og det vises ikke.
      if (outcome.score >= 1 && !item.repeat) {
        creditNameSiblings(item.key, stairs, quizProgress, now, siblingContext, cardScheduler)
      }
      // SPEC 2.7: feil navn henter frem navnekortet for trinnet, når det er møtt før.
      if (outcome.score === 0 && !item.repeat) {
        const keys = pullKeysFor(task).filter((key) => stairs.tasks.has(key))
        if (keys.length > 0) {
          pullNote = quizProgress.pullForward(keys, now).length > 0 ? 'pulled' : 'recommended'
        }
      }
    } else if (!item.repeat) {
      quizProgress.practice([item.key], now)
    }
    practice.update(answer(session, outcome, given))
    show(task)
    flyToTarget(task)
    void tick().then(() => nextButton?.focus({ preventScroll: true }))
  }

  function confusionText(other: NameTarget | null): string | null {
    if (!other) return null
    return other.target === 'enzyme' && other.step !== undefined
      ? PRACTICE_UI.confusionStep(other.step, displayName(other.name))
      : PRACTICE_UI.confusionName(displayName(other.name))
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault()
    if (!item || !task || !target || session.phase.kind !== 'ask') return
    const verdict = checkName(typed, target, others, known)
    const graded = gradeName(verdict, {
      tries: session.phase.tries,
      coreEnzyme: task.core && target.target === 'enzyme',
      fullBefore: progress.results[item.key]?.full !== undefined,
    })
    if (graded.done) {
      finish(graded.outcome, typed)
      return
    }
    if ('empty' in graded) return
    practice.update(retry(session, confusionText(graded.confusion)))
    typed = ''
    void tick().then(() => input?.focus())
  }

  // Runde A: et klikk på kartet (blank etikett, trinn eller stasjon). Et klikk fra før linjen
  // ble montert (før pausen, eller før et ark på telefon lå over den), er alt rettet.
  let lastClick = untrack(() => app.maskClick?.seq ?? 0)
  $effect(() => {
    const click = app.maskClick
    if (!click || click.seq === lastClick) return
    lastClick = click.seq
    untrack(() => {
      if (round !== 'A' || session.phase.kind !== 'ask' || !task?.targetId) return
      const wanted = groupOf(task)
      let id: string | null = null
      if (wanted === 'enzymes') {
        if (click.group === 'enzymes' || click.kind === 'enzyme') id = click.id
        else if (click.kind === 'reaction') id = graph.reactions.get(click.id)?.enzyme ?? null
      } else if (click.group === 'metabolites' || click.kind === 'metabolite') {
        id = click.id
      }
      missNote = id === null
      if (id === null) return
      const graded = gradeClick(id === task.targetId, session.phase.tries)
      if (graded.done) finish(graded.outcome, null)
      else practice.update(retry(session, null))
    })
  })

  function next(): void {
    if (session.phase.kind !== 'feedback' || !task) return
    const wrong = session.phase.outcome.score === 0
    // Runde C skjuler navnet igjen etter hvert svar. I A og B står bare de riktige.
    if (round === 'C' || wrong) hide(task)
    const moved = advance(session)
    if (chunkFinished(moved) && !hasNextChunk(moved)) roundDone(round)
    practice.update(moved)
  }

  /** Runden er ferdig: høyeste runde nådd, og (runde C) bestått når kravene holder. */
  function roundDone(done: Round): void {
    if (!stair) return
    const reached = roundAfter(2, done)
    // Dagens repetisjon repeterer; den flytter ikke trappen (`stairs[tema].round`).
    if (reached && !session.review) quizProgress.reachRound(stair.area.id, 2, reached)
    if (!counting) return
    const now = new Date()
    const own = stairProgressOf(quizProgress.saved, stair.area.id)
    const after = stairStatus(stair, own, now)[1]
    if (after?.passesNow) quizProgress.passStep(stair.area.id, 2, now)
  }

  function readMore(): void {
    if (!task || !refOf(task)) return
    flyToTarget(task)
    app.setMaskPanel(true)
  }

  /** Skriving mens overskriften (eller noe annet i linjen) har fokus, går til skrivefeltet. */
  function onkey(event: KeyboardEvent): boolean {
    if (!input || event.target === input || event.ctrlKey || event.metaKey || event.altKey) {
      return false
    }
    if (event.key.length !== 1 || event.key === ' ') return false
    const tag = (event.target as HTMLElement | null)?.tagName
    if (tag === 'BUTTON' || tag === 'INPUT') return false
    typed += event.key
    input.focus()
    return true
  }

  /* ---------- tilbakemeldingen ---------- */

  const feedback = $derived(phase.kind === 'feedback' ? phase : null)
  const answerText = $derived(target ? displayName(target.name) : '')
  const lead = $derived.by(() => {
    if (!feedback) return ''
    switch (feedback.outcome.kind) {
      case 'correct':
      case 'abbreviated':
        return round === 'A' ? PRACTICE_UI.correctFind : PRACTICE_UI.correct
      case 'isozyme':
        return PRACTICE_UI.isozyme
      case 'hinted':
        return round === 'A'
          ? PRACTICE_UI.hintedFind
          : counting
            ? PRACTICE_UI.hinted
            : PRACTICE_UI.hintedFree
      case 'near':
        return counting ? PRACTICE_UI.near : PRACTICE_UI.nearFree
      case 'wrong':
        return round === 'A' ? PRACTICE_UI.wrongFind : PRACTICE_UI.wrong
      case 'dontknow':
        return PRACTICE_UI.dontKnowShown
    }
  })
  const ok = $derived(
    feedback?.outcome.score === 1 || (!counting && feedback?.outcome.kind === 'hinted'),
  )
  /** Spørsmålet i runde B og C: en transportør spørres som transportør (enzymtypen). */
  const namePrompt = $derived.by(() => {
    if (!task) return ''
    if (groupOf(task) !== 'enzymes') return PRACTICE_UI.namePrompt.metabolites
    if (target?.enzymeKind === 'transporter') return PRACTICE_UI.namePromptTransporter
    if (target?.enzymeKind === 'uncoupling-protein') return PRACTICE_UI.namePromptProtein
    return PRACTICE_UI.namePrompt.enzymes
  })
  /** Kjerneenzymene som mangler hele navnet (oppsummeringen nevner dem). */
  const missingNames = $derived(
    (status2?.missingFullNames ?? []).flatMap((key) => {
      const name = targets.get(key)?.name
      return name ? [displayName(name)] : []
    }),
  )
  const exam = $derived(
    task ? examQuestionFor(catalog, task.reactionId, quizProgress.settings.uptoWeek) : null,
  )
  const source = $derived(task ? sourceLine(graph, task) : null)
  const mustKnow = $derived(task ? mustKnowLine(graph, task) : null)
  const footText = $derived.by(() => {
    if (!feedback) return ''
    if (!counting) return PRACTICE_UI.footNotCounting(round)
    if (feedback.outcome.score === 0) return PRACTICE_UI.footWrong
    return feedback.outcome.abbreviated ? PRACTICE_UI.footCountsHard : PRACTICE_UI.footCounts
  })

  /* ---------- oppsummeringen ---------- */

  const tally = $derived(roundTally(session))
  const chunkCount = $derived(chunkTally(session))
  const nextRoundLetter = $derived(roundAfter(2, round))
  /** Trinn 2 passerte nettopp 60 % (SPEC 2.0): «Trinn 3 →» står som tredje knapp. */
  const crossed = $derived(
    counting && session.valueBefore < READY_THRESHOLD && (status2?.value ?? 0) >= READY_THRESHOLD,
  )
</script>

<TaskBar
  bind:this={bar}
  bind:inset
  label={PRACTICE_UI.bar}
  {where}
  position={finished ? null : positionText}
  step={2 as StepNo}
  passed={passedSteps}
  {bottom}
  {onclose}
  {onescape}
  {onkey}
>
  <div
    class="rounds"
    role="group"
    aria-label={PRACTICE_UI.rounds}
    style:display={session.review ? 'none' : undefined}
  >
    {#each STEP_ROUNDS[2] as letter (letter)}
      <button
        type="button"
        class:on={letter === round}
        aria-current={letter === round ? 'step' : undefined}
        onclick={() => onstart(session.areaId, letter)}
      >
        {letter}
        {ROUND_NAMES[letter]}{letter === 'C' ? ` ${PRACTICE_UI.roundCounts}` : ''}
      </button>
    {/each}
  </div>

  {#if finished}
    <div class="sum" role="status">
      {#if hasNextChunk(session)}
        <p class="big">
          {PRACTICE_UI.summaryChunk(
            session.chunk + 1,
            session.chunks.length,
            chunkCount.correct,
            chunkCount.total,
          )}
        </p>
      {:else if !counting}
        <p class="big">{PRACTICE_UI.summaryRound(round, tally.correct, tally.total)}</p>
      {:else}
        <p class="big">
          {PRACTICE_UI.summaryCounting(
            tally.correct,
            tally.total,
            2,
            session.valueBefore,
            status2?.value ?? 0,
          )}
        </p>
        {#if status2?.state === 'passed'}
          <p>{PRACTICE_UI.summaryPassed(2)}</p>
        {:else}
          <p>{PRACTICE_UI.summaryMissing}</p>
          {#if (status2?.missingFullNames.length ?? 0) > 0}
            <p>
              {PRACTICE_UI.summaryFullNames(status2?.missingFullNames.length ?? 0, missingNames)}
            </p>
          {/if}
        {/if}
      {/if}
    </div>
  {:else if item && task && target}
    {#if round === 'A'}
      <p class="bq" class:answered={phase.kind === 'feedback'}>
        {PRACTICE_UI.findPrompt(answerText)}
        {#if phase.kind === 'ask'}<small>{PRACTICE_UI.findHint[names]}</small>{/if}
      </p>
      {#if phase.kind === 'ask'}
        <div class="ans">
          <span class="retry-line" role="status">
            {#if phase.tries > 0}<span class="bad">{PRACTICE_UI.findMissed}</span>
            {:else if missNote}<span class="muted">{PRACTICE_UI.findNoTarget}</span>{/if}
          </span>
          <button type="button" class="btn quiet" onclick={() => finish(dontKnow(), null)}>
            {PRACTICE_UI.dontKnow}
          </button>
        </div>
      {/if}
    {:else}
      <p
        class="bq"
        class:again={phase.kind === 'ask' && phase.tries > 0}
        class:answered={phase.kind === 'feedback'}
      >
        {namePrompt}
      </p>
      {#if phase.kind === 'ask'}
        {#if phase.tries > 0}
          <p class="retry" role="status">
            {phase.confusion ?? PRACTICE_UI.wrongFirst}
            {PRACTICE_UI.hint(hintLetter(target.name), counting)}
          </p>
        {/if}
        <form class="ans" onsubmit={submit}>
          <input
            type="text"
            bind:this={input}
            bind:value={typed}
            aria-label={PRACTICE_UI.nameField}
            placeholder={PRACTICE_UI.namePlaceholder}
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
          />
          <button type="submit" class="btn primary">{PRACTICE_UI.submit}</button>
          <button type="button" class="btn quiet" onclick={() => finish(dontKnow(), typed || null)}>
            {PRACTICE_UI.dontKnow}
          </button>
        </form>
        <button
          type="button"
          class="link small show-target"
          title={PRACTICE_UI.showTargetTitle}
          onclick={() => flyToTarget(task)}
        >
          {PRACTICE_UI.showTarget}
        </button>
      {/if}
    {/if}

    {#if feedback}
      <div class="fb" role="status">
        <p class="line">
          <span class:ok class:bad={!ok}>{lead}</span>
          <b>{answerText}</b>.
          {#if feedback.outcome.abbreviated && counting}{PRACTICE_UI.writeFull}{/if}
        </p>
        {#if feedback.given && (feedback.outcome.kind === 'wrong' || feedback.outcome.kind === 'dontknow')}
          <p class="sub">{PRACTICE_UI.youWrote(feedback.given)}</p>
        {/if}
        {#if mustKnow}<p class="must" title={mustKnow}>{mustKnow}</p>{/if}
        {#if exam}<p class="up">{PRACTICE_UI.examLine(exam.askedRepeatedly, exam.points)}</p>{/if}
        {#if pullNote}
          <p class="rep">
            {#if pullNote === 'pulled'}{PRACTICE_UI.pulled}{:else}
              {PRACTICE_UI.recommended}
              {#if onstepone}
                <button type="button" class="link" onclick={() => onstepone?.(session.areaId)}>
                  {PRACTICE_UI.recommendedLink}
                </button>
              {/if}
            {/if}
          </p>
        {/if}
        <p class="src">
          <span>{source ?? PRACTICE_UI.noSource}</span>
          <button type="button" class="link" title={PRACTICE_UI.readMoreTitle} onclick={readMore}>
            {PRACTICE_UI.readMore}
          </button>
        </p>
      </div>
    {/if}
  {:else}
    <p class="bq">{PRACTICE_UI.empty}</p>
  {/if}

  {#snippet foot()}
    {#if finished}
      {#if hasNextChunk(session)}
        <button
          type="button"
          class="btn primary"
          bind:this={nextButton}
          onclick={() => practice.update(nextChunk(session))}
        >
          {round === 'A'
            ? PRACTICE_UI.nextChunkNames[session.chunks[session.chunk + 1].names]
            : PRACTICE_UI.nextChunk} →
        </button>
        <span class="grow"></span>
        <button type="button" class="btn" onclick={onend}>{PRACTICE_UI.done}</button>
      {:else}
        {#if !counting && nextRoundLetter && nextRoundLetter !== round}
          <button
            type="button"
            class="btn primary"
            bind:this={nextButton}
            onclick={() => onstart(session.areaId, nextRoundLetter)}
          >
            {PRACTICE_UI.toRound(nextRoundLetter)}
          </button>
        {/if}
        <button type="button" class="btn" onclick={() => onstart(session.areaId, round)}>
          {PRACTICE_UI.again}
        </button>
        <span class="grow"></span>
        <button type="button" class="btn" class:primary={counting && !crossed} onclick={onend}>
          {PRACTICE_UI.done}
        </button>
        {#if crossed && onstep}
          <button
            type="button"
            class="btn primary"
            bind:this={nextButton}
            onclick={() => onstep?.(session.areaId, 3)}
          >
            {PRACTICE_UI.toStep(3)}
          </button>
        {/if}
      {/if}
    {:else if feedback}
      <span class="grow foot-note">{footText}</span>
      <button type="button" class="btn primary" bind:this={nextButton} onclick={next}>
        {PRACTICE_UI.next} → <kbd>Enter</kbd>
      </button>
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

  .bq {
    margin: var(--space-1-5) 0 var(--space-2);
    color: var(--ink);
    font-size: var(--fs-base);
    font-weight: var(--weight-semibold);
    line-height: var(--lh-base);
  }

  .bq small {
    display: block;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-regular);
  }

  .ans {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
  }

  .ans input {
    flex: 1;
    min-width: 150px;
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
    background: var(--bg);
    color: var(--text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .ans input:focus {
    outline: 2px solid var(--focus-ring);
    outline-offset: 0;
  }

  .retry-line {
    flex: 1;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .muted {
    color: var(--text-muted);
  }

  .retry {
    margin: 0 0 var(--space-1);
    color: var(--inhibitor);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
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

  .link.small {
    margin-top: var(--space-1);
  }

  /* Berøring: 44 px trykkflate rundt lenken uten å endre utseendet (design/SPEC.md 3.8). */
  @media (pointer: coarse) {
    .link {
      position: relative;
    }

    .link::after {
      content: '';
      position: absolute;
      inset: 50% auto auto 50%;
      width: max(100%, 44px);
      height: 44px;
      transform: translate(-50%, -50%);
    }
  }

  .fb {
    margin-top: var(--space-0-5);
    padding-top: var(--space-1-5);
    border-top: 1px solid var(--paper-rule);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .fb .line {
    margin-bottom: var(--space-1);
  }

  .ok {
    color: var(--activator);
    font-weight: var(--weight-semibold);
  }

  .bad {
    color: var(--inhibitor);
    font-weight: var(--weight-semibold);
  }

  .sub,
  .must,
  .up,
  .src {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .must {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .up::before {
    content: '↑ ';
    color: var(--ink);
    font-weight: var(--weight-bold);
  }

  .rep {
    margin: var(--space-1) 0 var(--space-0-5);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-md);
    background: var(--notice-bg);
    color: var(--notice-text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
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

  .grow {
    flex: 1;
  }

  .foot-note {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  /* Telefon: rundevalget står ikke i linjen, så oppgaven og oppsummeringen får plassen (30 %
     av høyden). Knappene ville ellers vært for små til fingre (SPEC §7). Neste runde står i
     foten («Runde C →», «En runde til»), og alle rundene i Øv-panelet. */
  @media (max-width: 720px) {
    .rounds {
      display: none;
    }

    /* Svarlinjen og hintet skal alltid synes uten rulling (linjen er høyst 30 % av høyden):
       spørsmålet kortes til to linjer, og etter første bom og etter svar viker det for
       hintet og tilbakemeldingen. «Vis målet» viker også: kartet har alt flydd til målet. */
    .bq {
      display: -webkit-box;
      margin: var(--space-1) 0 var(--space-1);
      overflow: hidden;
      font-size: var(--fs-sm);
      line-height: var(--lh-sm);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }

    .bq small {
      display: none;
    }

    .bq.again,
    .bq.answered,
    .show-target {
      display: none;
    }

    .retry {
      margin: var(--space-0-5) 0 var(--space-1);
    }

    .btn,
    .ans input {
      min-height: 44px;
    }

    /* Tilbakemeldingen: riktig svar og kilden med «Les mer» først, resten under. */
    .fb {
      display: flex;
      flex-direction: column;
    }

    .fb .line {
      order: -2;
    }

    .fb .src {
      order: -1;
    }

    kbd {
      display: none;
    }
  }
</style>
