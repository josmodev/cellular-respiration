<!--
  Et eksamenssett i høyre panel (SPEC.md §4.3, §2.5): samme plass og samme form som trinn 4
  (ExamPanel), men fasiten kommer til slutt. Logikken er src/quiz/setRun.ts; settet står i
  økten (`practice.session.set`), og utkastet skrives til sessionStorage ved hver endring.

    svar         alle spørsmålene med lukket bok, i den rekkefølgen du vil (nummerlinjen).
                 Emnet og temaet vises ikke: de ville røpet svaret. Kartet er nøytral strek
                 uten navn (masken exam-set over alle temaene i pensum hittil, MapView).
    gjennomgang  for hvert spørsmål: svaret ditt låst, så sensorstikkordene med tre stillinger
                 (skrev det · delvis · ikke). «Ferdig vurdert» lagrer spørsmålet som et vanlig
                 forsøk i temaet sitt (hvile i tre dager som i trinn 4), og neste står. Bare
                 vurderte spørsmål og det første som ikke er vurdert, kan åpnes, og et spørsmål
                 lagres som vist i det stikkordene står (SPEC 2.5, 5.3). Kartet viser navnene i
                 temaet til spørsmålet som står.
    ferdig       resultatet («11,5 av 15 vekttall, 21.11.») lagres per sett (de seks siste), og
                 utkastet slettes. Listen «Dette bør du se på» kommer fra stikkordene som
                 manglet. Ingenting legges i køen (SPEC 2.7).

  × spør om settet skal legges bort eller forkastes (SPEC 4.3). Esc legger det bort uten å
  spørre: svarene står i utkastet, og «Fortsett øvingen →» står i statuslinjen.

  Tastatur: Ctrl+Enter går til neste spørsmål (svar) eller vurderer (gjennomgang), 1–9 skifter
  stilling på stikkord n, A setter alle til «skrev det», N alle til «ikke», Esc legger bort.

  Props
    graph      innholdet
    stairs     trappen i pensum hittil
    narrow     telefon: arket kan senkes
    lowered    (bindes) arket er senket til håndtakslinjen
    quit       (bindes) spørsmålet «legg bort eller forkast» står
    onstart    start et trinn (fra «Dette bør du se på»)
    onclose    legg bort (pause)
    ondiscard  forkast settet (økten avsluttes uten resultat)
    onend      settet er ferdig: avslutt økten
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte'
  import SourceLine from '../../kinetics/ui/SourceLine.svelte'
  import type { Graph } from '../../model/graph'
  import { app, type EntityRef } from '../../store/app.svelte'
  import { loadCatalog } from '../catalog'
  import {
    downwardStart,
    keywordGroups,
    keywordRefs,
    lookedFor,
    QUESTION_TYPE_LABELS,
    questionOf,
  } from '../examTask'
  import { practice } from '../practice.svelte'
  import { stairOfArea } from '../practiceStart'
  import { clockText, EXAM_UI, perPointText, SET_UI, shortDay } from '../practiceText'
  import { stairProgressOf } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import { conditionText } from '../regulation'
  import { formatPoints, KEYWORD_MARKS, type KeywordMark, markedQuestionScore } from '../scoring'
  import type { Session } from '../session'
  import {
    answered,
    blankAnswer,
    canReview,
    clearDraft,
    currentKey,
    elapsedMs,
    goTo,
    readDraft,
    isRated,
    markAll,
    markKeyword,
    marksFor,
    minutesUsed,
    rateCurrent,
    resumeTimer,
    revealedInReview,
    runScore,
    type SetRun,
    setPaper,
    setSuggestions,
    stopTimer,
    submit,
    toggleTimer,
    unanswered,
    writeAnswer,
    writeDraft,
  } from '../setRun'
  import { findSet, minutesPerPoint } from '../sets'
  import { isNeverAsked, type Round, type Stairs, type StepNo, stairStatus } from '../stair'
  import { digitOf, hasModifier, isActivatable, isTyping } from './keys'

  interface Props {
    graph: Graph
    stairs: Stairs
    narrow?: boolean
    allDraft?: boolean
    lowered?: boolean
    quit?: boolean
    onstart: (areaId: string, step: StepNo, round?: Round | null) => void
    onclose: () => void
    ondiscard: () => void
    onend: () => void
  }

  let {
    graph,
    stairs,
    narrow = false,
    allDraft = false,
    lowered = $bindable(false),
    quit = $bindable(false),
    onstart,
    onclose,
    ondiscard,
    onend,
  }: Props = $props()

  const catalog = loadCatalog()
  const perPoint = minutesPerPoint(catalog.sets)

  let heading = $state<HTMLElement>()
  let scroller = $state<HTMLElement>()
  let keyBox = $state<HTMLElement>()

  const session = $derived(practice.session as Session)
  const run = $derived(session.set as SetRun)
  const rule = $derived(findSet(catalog.sets, run.setId))
  const setName = $derived(rule?.name ?? run.setId)
  const key = $derived(currentKey(run))
  const question = $derived(questionOf(catalog, key))
  const of = $derived(run.keys.length)
  const phase = $derived(run.phase)
  const reviewing = $derived(phase === 'review')
  const rated = $derived(key !== null && isRated(run, key))
  const marks = $derived(key && reviewing ? marksFor(run, catalog, key) : {})
  const groups = $derived(question ? keywordGroups(question) : { counting: [], bonus: [] })
  const score = $derived(question && reviewing ? markedQuestionScore(question, marks) : null)
  const areaOf = (taskKey: string): string => stairs.tasks.get(taskKey)?.areaId ?? ''
  const areaName = (areaId: string): string => stairOfArea(stairs, areaId)?.area.name.nb ?? ''
  const totalPoints = $derived(
    run.keys.reduce((sum, k) => sum + (questionOf(catalog, k)?.points ?? 0), 0),
  )

  /** Lagre settet i økten og i utkastet (sessionStorage). */
  function commit(next: SetRun): void {
    if (practice.session === null) return
    practice.update({ ...practice.session, set: next })
    writeDraft(next)
  }

  /* ---------- svaret som står (skrives til utkastet ved hver endring) ---------- */

  let text = $state('')
  let textFor: string | null = null
  /** Teksten i feltet lagt inn i settet (brukes før alt som bytter spørsmål eller fase). */
  function withText(base: SetRun): SetRun {
    return textFor && base.phase === 'answer' ? writeAnswer(base, textFor, text) : base
  }
  $effect(() => {
    const now = key
    const at = phase
    untrack(() => {
      text = now ? (run.answers[now] ?? '') : ''
      textFor = at === 'answer' ? now : null
      confirmZero = false
      confirmBlank = false
      confirmSubmit = false
      void tick().then(() => {
        heading?.focus({ preventScroll: true })
        scroller?.scrollTo({ top: 0 })
      })
    })
  })
  function onInput(): void {
    // Rett i utkastet: en omlasting midt i skrivingen skal ikke koste teksten (SPEC 4.3).
    writeDraft(withText(run))
  }
  function flush(): void {
    const next = withText(run)
    if (next !== run) commit(next)
  }

  /* ---------- tidtakeren ---------- */

  let nowMs = $state(Date.now())
  /**
   * Settet er forkastet eller ferdig: utkastet skal ikke skrives igjen når panelet fjernes.
   * Vanlig variabel, ikke tilstand: den leses i nedrivingen.
   */
  let ended = false

  onMount(() => {
    // Utkastet er det siste som er skrevet (hver endring og hvert tastetrykk går dit). Ble
    // panelet fjernet midt i skrivingen (pause), har økten i minnet ikke den siste teksten.
    const saved = readDraft()
    const same =
      saved !== null &&
      saved.setId === run.setId &&
      saved.day === run.day &&
      saved.keys.join() === run.keys.join()
    const start = same ? saved : run
    commit(start.timer.on ? resumeTimer(start, Date.now()) : start)
    const timer = setInterval(() => (nowMs = Date.now()), 1000)
    // Siden lastes på nytt eller lukkes: teksten og den talte tiden står i utkastet.
    const leave = () => {
      if (!ended) writeDraft(stopTimer(withText(untrack(() => run)), Date.now()))
    }
    window.addEventListener('pagehide', leave)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pagehide', leave)
      // Panelet forsvinner (pause, en reise, en annen økt): teksten og tiden skrives til
      // utkastet. Økten røres ikke her: i nedrivingen leser Svelte siste verdi, og en
      // oppdatering ville hentet frem igjen en økt som nettopp er avsluttet eller byttet ut.
      leave()
    }
  })
  function setTimer(on: boolean): void {
    commit(toggleTimer(withText(run), on, Date.now()))
    nowMs = Date.now()
  }
  const used = $derived(elapsedMs(run, nowMs))
  const guide = $derived(perPoint === null ? null : formatPoints(totalPoints * perPoint))
  /** Veiledende tid for ett spørsmål med én desimal, så spørsmålene summerer til settets tid. */
  const questionTime = (points: number): string | null =>
    perPoint === null ? null : formatPoints(points * perPoint)

  /* ---------- svar ---------- */

  function go(at: number): void {
    if (phase === 'answer') commit(goTo(withText(run), at))
    else if (phase === 'review') {
      // Bare vurderte spørsmål og det første som ikke er vurdert (goTo): stikkordene til de
      // andre er ikke vist ennå.
      const next = goTo(run, at)
      if (next === run) return
      unpoint()
      commit(next)
    }
  }

  let confirmSubmit = $state(false)
  function deliver(): void {
    const base = withText(run)
    const open = unanswered(base)
    if (open.length > 0 && !confirmSubmit) {
      commit(base)
      confirmSubmit = true
      return
    }
    confirmSubmit = false
    commit(submit(base, Date.now()))
  }
  const openCount = $derived(unanswered(withTextPreview()).length)
  function withTextPreview(): SetRun {
    return key && phase === 'answer' ? writeAnswer(run, key, text) : run
  }

  /* ---------- gjennomgang ---------- */

  /**
   * Stikkordene til spørsmålet som står, er vist: det lagres som vist med en gang, så det
   * hviler i tre dager selv om settet forkastes, fanen lukkes eller økten byttes ut før det er
   * vurdert (SPEC 2.5, 5.3). Vurderingen lagrer forsøket over det.
   */
  let lastShown: string | null = null
  $effect(() => {
    const shown = revealedInReview(run)
    if (shown === null || shown === lastShown) return
    lastShown = shown
    untrack(() => quizProgress.markShown(shown))
  })

  function point(refs: readonly EntityRef[]): void {
    app.select(refs[0] ?? null)
  }
  function unpoint(): void {
    if (app.selected) app.select(null)
  }

  function mark(index: number, value: KeywordMark): void {
    if (!key || rated) return
    confirmZero = false
    confirmBlank = false
    commit(markKeyword(run, catalog, key, index, value))
  }

  function cycle(index: number): void {
    const now = Object.hasOwn(marks, index) ? marks[index] : 'no'
    mark(index, KEYWORD_MARKS[(KEYWORD_MARKS.indexOf(now) + 1) % KEYWORD_MARKS.length])
  }

  function onMarkKey(event: KeyboardEvent, index: number): void {
    const now = Object.hasOwn(marks, index) ? marks[index] : 'no'
    const at = KEYWORD_MARKS.indexOf(now)
    const last = KEYWORD_MARKS.length - 1
    const next =
      event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? (at + last) % KEYWORD_MARKS.length
        : event.key === 'ArrowRight' || event.key === 'ArrowDown'
          ? (at + 1) % KEYWORD_MARKS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (next === null || rated) return
    event.preventDefault()
    event.stopPropagation()
    mark(index, KEYWORD_MARKS[next])
    const group = (event.currentTarget as HTMLElement).parentElement
    void tick().then(() => group?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus())
  }

  let confirmZero = $state(false)
  /** «Skrev det»/«delvis» på et spørsmål du ikke svarte på: ett trykk til bekrefter. */
  let confirmBlank = $state(false)

  function rate(): void {
    if (!question || !key || !reviewing || rated) return
    const result = markedQuestionScore(question, marks)
    if (result.ticked === 0 && !confirmZero) {
      confirmZero = true
      return
    }
    if (result.ticked > 0 && blankAnswer(run, key) && !confirmBlank) {
      confirmBlank = true
      return
    }
    confirmZero = false
    confirmBlank = false
    const now = new Date()
    // Spørsmålet teller som et vanlig forsøk i temaet sitt (samme vei som trinn 4), og hviler
    // i tre dager. Settet henter ingenting frem lavere i trappen (SPEC 2.7).
    quizProgress.answer({ [key]: result.fraction }, now)
    unpoint()
    const next = rateCurrent(run, catalog)
    if (next.phase === 'done') finish(next, now)
    commit(next)
  }

  /** Alle er vurdert: resultatet lagres, og trinn 4 bestås i temaene der kravene nå holder. */
  function finish(done: SetRun, now: Date): void {
    const total = runScore(done, catalog)
    const minutes = minutesUsed(done)
    quizProgress.recordSet(
      done.setId,
      { points: total.points, max: total.max, ...(minutes !== undefined ? { minutes } : {}) },
      now,
    )
    for (const areaId of new Set(done.keys.map(areaOf))) {
      const stair = stairOfArea(stairs, areaId)
      if (!stair) continue
      const after = stairStatus(stair, stairProgressOf(quizProgress.saved, areaId), now)[3]
      if (after?.passesNow) quizProgress.passStep(areaId, 4, now)
    }
    ended = true
    clearDraft()
  }

  /* ---------- ferdig ---------- */

  const result = $derived(runScore(run, catalog))
  const suggestions = $derived(
    phase === 'done' ? setSuggestions(run, catalog, (k) => stairs.tasks.has(k)) : [],
  )

  function nameOfTask(taskKey: string): string {
    if (taskKey.startsWith('card:regulators:')) {
      const reaction = graph.reactions.get(taskKey.slice('card:regulators:'.length))
      const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      return EXAM_UI.pullCard(enzyme?.name.nb ?? reaction?.name.nb ?? taskKey)
    }
    const regItem = catalog.regulation.find((candidate) => candidate.id === taskKey)
    if (regItem) return EXAM_UI.pullItem(conditionText(regItem), regItem.area.name.nb)
    return taskKey
  }

  /* ---------- lukk ---------- */

  function close(): void {
    if (phase === 'done') {
      onend()
      return
    }
    quit = true
  }

  function later(): void {
    quit = false
    flush()
    unpoint()
    onclose()
  }

  function discard(): void {
    quit = false
    // Stikkordene til spørsmålet som står i gjennomgangen, er sett: det hviler som i trinn 4.
    if (reviewing && key && !rated) quizProgress.markShown(key)
    ended = true
    clearDraft()
    unpoint()
    ondiscard()
  }

  /* ---------- tastene ---------- */

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (quit) {
        quit = false
        return
      }
      later()
      return
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      if (phase === 'answer') {
        if (run.at + 1 < of) go(run.at + 1)
        else deliver()
      } else if (reviewing && !rated) rate()
      return
    }
    if (hasModifier(event) || isTyping(event.target) || !reviewing || rated) return
    const digit = digitOf(event)
    if (digit !== null && digit <= groups.counting.length) {
      event.preventDefault()
      cycle(groups.counting[digit - 1].index)
    } else if ((event.key === 'a' || event.key === 'A') && key) {
      event.preventDefault()
      confirmZero = false
      confirmBlank = false
      commit(
        markAll(
          run,
          catalog,
          key,
          groups.counting.map((e) => e.index),
          'yes',
        ),
      )
    } else if ((event.key === 'n' || event.key === 'N') && key) {
      event.preventDefault()
      confirmZero = false
      confirmBlank = false
      commit(
        markAll(
          run,
          catalog,
          key,
          groups.counting.map((e) => e.index),
          'no',
        ),
      )
    } else if (event.key === 'Enter' && !isActivatable(event.target)) {
      event.preventDefault()
      rate()
    }
  }

  const titleText = $derived(
    phase === 'done'
      ? SET_UI.titleDone
      : reviewing
        ? SET_UI.titleReview(run.at + 1, of)
        : SET_UI.titleAnswer(run.at + 1, of),
  )
</script>

<!-- Esc og tastene i panelet; knappene og skrivefeltet er de interaktive delene. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
  class="ex-panel"
  class:lowered={narrow && lowered}
  class:all-draft={allDraft}
  aria-label={SET_UI.panel}
  {onkeydown}
>
  {#if narrow}
    <button
      type="button"
      class="handle"
      aria-expanded={!lowered}
      aria-label={lowered ? EXAM_UI.handleRaise : EXAM_UI.handleLower}
      title={lowered ? EXAM_UI.handleRaise : EXAM_UI.handleLower}
      onclick={() => (lowered = !lowered)}
    >
      <span class="grip" aria-hidden="true"></span>
      {#if lowered}<span class="raise">{EXAM_UI.handleRaise}</span>{/if}
    </button>
  {/if}
  <header class="ph">
    <div class="ph-text">
      <p class="kicker">{SET_UI.kicker(setName)}</p>
      <h2 tabindex="-1" bind:this={heading}>
        {titleText}{#if question && reviewing}<span class="topic">
            {` · ${question.topic}`}
          </span>{/if}
      </h2>
      {#if question && phase !== 'done'}
        <p class="tags">
          <span class="tag type">{QUESTION_TYPE_LABELS[question.type]}</span>
          <span class="tag"><b>{formatPoints(question.points)}</b> vekttall</span>
          {#if perPoint !== null}
            <span class="tag" title={EXAM_UI.timeTitle(perPointText(perPoint))}>
              {SET_UI.timeTag(questionTime(question.points) ?? '')}
            </span>
          {/if}
          {#if question.askedRepeatedly}
            <span class="tag repeated" title={EXAM_UI.repeatedTitle}>{EXAM_UI.repeated}</span>
          {:else if isNeverAsked(question)}
            <span class="tag none" title={EXAM_UI.neverAskedTitle}>{EXAM_UI.neverAsked}</span>
          {/if}
          {#if question.origin === 'exam-paraphrased'}
            <span class="tag" title={EXAM_UI.fromExamTitle}>{EXAM_UI.fromExam}</span>
          {/if}
        </p>
      {/if}
    </div>
    <button
      type="button"
      class="x"
      aria-label={SET_UI.close}
      title={SET_UI.closeTitle}
      onclick={close}
    >
      ×
    </button>
  </header>

  {#if quit}
    <div class="quit" role="alertdialog" aria-label={SET_UI.quitAsk}>
      <p><b>{SET_UI.quitAsk}</b></p>
      <p class="tiny muted">{SET_UI.quitDiscardNote}</p>
      <div class="row">
        <button type="button" class="btn primary" onclick={later}>{SET_UI.quitLater}</button>
        <button type="button" class="btn" onclick={discard}>{SET_UI.quitDiscard}</button>
        <button type="button" class="btn quiet" onclick={() => (quit = false)}>
          {SET_UI.quitCancel}
        </button>
      </div>
    </div>
  {/if}

  {#if phase !== 'done'}
    <!-- Nummerlinjen og tidtakeren: på telefon på samme rad, så oppgaven og svarfeltet får plass. -->
    <div class="bar">
      <nav class="nums" aria-label={SET_UI.nav}>
        {#each run.keys as k, i (k)}
          {@const done = reviewing ? isRated(run, k) : answered(withTextPreview(), k)}
          {@const locked = reviewing && !canReview(run, i)}
          <button
            type="button"
            class:done
            disabled={locked}
            aria-current={i === run.at ? 'step' : undefined}
            aria-label={SET_UI.navItem(
              i + 1,
              done
                ? reviewing
                  ? SET_UI.navRated
                  : SET_UI.navAnswered
                : locked
                  ? SET_UI.navLocked
                  : '',
            )}
            title={locked ? SET_UI.navLocked : undefined}
            onclick={() => go(i)}
          >
            {i + 1}{#if done}<span aria-hidden="true">{reviewing ? '✓' : '•'}</span>{/if}
          </button>
        {/each}
      </nav>
      <div class="timer">
        {#if phase === 'answer'}
          <label class="chk" title={SET_UI.timerTitle}>
            <input
              type="checkbox"
              checked={run.timer.on}
              onchange={(event) => setTimer(event.currentTarget.checked)}
            />
            {SET_UI.timer}
          </label>
        {/if}
        {#if run.timer.on}
          <span class="clock">{SET_UI.timerUsed(clockText(used))}</span>
          {#if guide !== null && perPoint !== null}
            <span class="muted">· {SET_UI.guide(guide, perPointText(perPoint))}</span>
          {/if}
        {/if}
      </div>
    </div>
    {#if phase === 'answer'}
      <p class="muted legend">{SET_UI.answerLegend}</p>
    {/if}
  {/if}

  <div class="pb" bind:this={scroller}>
    {#if phase === 'done'}
      <div class="sum" role="status">
        <p class="big">
          {SET_UI.result(formatPoints(result.points), formatPoints(result.max), shortDay(run.day))}
        </p>
        <p>{SET_UI.resultSaved}</p>
        {#if minutesUsed(run) !== undefined}
          <p class="tiny muted">{SET_UI.resultMinutes(clockText(run.timer.ms))}</p>
        {/if}
        <p class="kwh">{SET_UI.perQuestion}</p>
        <ol class="perq">
          {#each run.keys as k, i (k)}
            {@const q = questionOf(catalog, k)}
            {#if q}
              {@const s = markedQuestionScore(q, marksFor(run, catalog, k))}
              <li>
                <span>{SET_UI.questionLine(i + 1, q.topic, areaName(areaOf(k)))}</span>
                <b>{SET_UI.questionPoints(formatPoints(s.points), formatPoints(s.maxPoints))}</b>
              </li>
            {/if}
          {/each}
        </ol>
        <p class="kwh">{SET_UI.lookAt}</p>
        <p class="tiny muted">{SET_UI.lookAtNote}</p>
        {#if suggestions.length === 0}
          <p class="muted">{SET_UI.lookAtNone}</p>
        {:else}
          <ul class="look">
            {#each suggestions as entry (entry.key)}
              {@const q = questionOf(catalog, entry.key)}
              {@const at = downwardStart(entry.tasks, stairs.tasks)}
              <li>
                <p>
                  <b>
                    {SET_UI.questionLine(entry.number, q?.topic ?? '', areaName(areaOf(entry.key)))}
                  </b>
                </p>
                <p>{SET_UI.missing(entry.missing)}</p>
                {#if entry.tasks.length > 0}
                  <p class="rep">{SET_UI.practise(entry.tasks.map(nameOfTask).join(', '))}</p>
                {/if}
                {#if at}
                  <button
                    type="button"
                    class="linkbtn"
                    onclick={() => onstart(at.areaId, 3, at.round)}
                  >
                    {SET_UI.practiseGo(areaName(at.areaId), at.round)}
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {:else if question && key}
      {#if run.at === 0 && phase === 'answer'}<p class="lead wide-note">{SET_UI.answerNote}</p>{/if}
      {#if reviewing && run.at === 0 && !rated}<p class="lead">{SET_UI.reviewNote}</p>{/if}
      {#if reviewing}<p class="tiny muted">{SET_UI.area(areaName(areaOf(key)))}</p>{/if}
      <p class="prompt">{question.prompt}</p>
      <p class="need">{EXAM_UI.lookedFor(lookedFor(question))}</p>

      {#if phase === 'answer'}
        <label class="answer-label" for="set-answer">{EXAM_UI.answerLabel}</label>
        <textarea
          id="set-answer"
          class="answer"
          value={text}
          oninput={(event) => {
            text = event.currentTarget.value
            onInput()
          }}
          onblur={flush}
          disabled={run.paper.includes(key)}
          autocapitalize="sentences"
          spellcheck="false"
          placeholder={EXAM_UI.answerPlaceholder}></textarea>
        <label class="chk">
          <input
            type="checkbox"
            checked={run.paper.includes(key)}
            onchange={(event) => commit(setPaper(withText(run), key, event.currentTarget.checked))}
          />
          {EXAM_UI.paper}
        </label>
        <p class="tiny muted">{EXAM_UI.closedBook}</p>
      {:else}
        <p class="kwh">{SET_UI.yourAnswer}</p>
        {#if run.paper.includes(key)}
          <p class="muted">{EXAM_UI.paperNote}</p>
        {:else if (run.answers[key] ?? '').trim() !== ''}
          <textarea
            class="answer locked"
            readonly
            aria-label={EXAM_UI.answerLabel}
            rows={Math.min(8, Math.max(2, Math.ceil((run.answers[key] ?? '').length / 46)))}
            >{run.answers[key]}</textarea
          >
        {:else}
          <p class="muted">{EXAM_UI.noText}</p>
        {/if}

        <div class="keys" bind:this={keyBox}>
          <p class="honest">{EXAM_UI.honest}</p>
          {#if !rated}<p class="tiny muted">{EXAM_UI.markLegend}</p>{/if}
          {#if narrow}
            <button
              type="button"
              class="btn see-map"
              title={EXAM_UI.seeMapTitle}
              onclick={() => (lowered = true)}
            >
              {EXAM_UI.seeMap}
            </button>
          {/if}
          <p class="kwh">{EXAM_UI.counting}</p>
          {#if question.need !== undefined}
            <p class="need">{EXAM_UI.need(question.need, groups.counting.length)}</p>
          {/if}
          <ul class="kws">
            {#each groups.counting as entry, order (entry.index)}
              {@const refs = keywordRefs(entry.keyword)}
              <li
                class="kwrow"
                onmouseenter={() => refs.length > 0 && point(refs)}
                onmouseleave={() => refs.length > 0 && unpoint()}
                onfocusin={() => refs.length > 0 && point(refs)}
                onfocusout={() => refs.length > 0 && unpoint()}
              >
                <span class="kn" aria-hidden="true">{order + 1}</span>
                <span class="kt">
                  {entry.keyword.text}
                  {#if !entry.keyword.lecture}
                    <span class="chip" title={EXAM_UI.additionTitle}>{EXAM_UI.addition}</span>
                  {/if}
                  {#if refs.length > 0}<span class="map">· {EXAM_UI.showOnMap}</span>{/if}
                  {#if entry.keyword.note}<span class="note">{entry.keyword.note}</span>{/if}
                </span>
                <span class="tri" role="radiogroup" aria-label={EXAM_UI.markGroup(order + 1)}>
                  {#each KEYWORD_MARKS as value (value)}
                    {@const on = (marks[entry.index] ?? 'no') === value}
                    <button
                      type="button"
                      role="radio"
                      class={value}
                      aria-checked={on}
                      tabindex={on ? 0 : -1}
                      disabled={rated}
                      onclick={() => mark(entry.index, value)}
                      onkeydown={(event) => onMarkKey(event, entry.index)}
                    >
                      {EXAM_UI.marks[value]}
                    </button>
                  {/each}
                </span>
              </li>
            {/each}
          </ul>
          {#if groups.bonus.length > 0}
            <p class="kwh">{EXAM_UI.bonus} <span class="muted">{EXAM_UI.bonusNote}</span></p>
            <ul class="kws ne">
              {#each groups.bonus as entry (entry.index)}
                <li>
                  {entry.keyword.text}
                  {#if !entry.keyword.lecture}
                    <span class="chip" title={EXAM_UI.additionTitle}>{EXAM_UI.addition}</span>
                  {/if}
                  {#if entry.keyword.note}<span class="note">{entry.keyword.note}</span>{/if}
                </li>
              {/each}
            </ul>
          {/if}
          <p class="kwh">{EXAM_UI.notExpected}</p>
          {#if question.notExpected.length > 0}
            <ul class="kws ne">
              {#each question.notExpected as line (line)}<li>{line}</li>{/each}
            </ul>
          {:else}
            <p class="muted">{EXAM_UI.notExpectedNone}</p>
          {/if}

          {#if score}
            <p class="score" aria-live="polite">
              <b>{EXAM_UI.score(formatPoints(score.points), formatPoints(score.maxPoints))}</b>
              <span class="muted">
                {EXAM_UI.scoreDetail(
                  formatPoints(score.ticked),
                  score.needed,
                  score.ticked > score.needed,
                )}
              </span>
            </p>
          {/if}
          {#if rated && score}
            <p class="fb" role="status">
              {SET_UI.rated(formatPoints(score.points), formatPoints(score.maxPoints))}
              <span class="tiny muted">{SET_UI.ratedNote}</span>
            </p>
          {/if}

          <SourceLine
            sources={graph.sources}
            refs={question.review.sources}
            status={question.review.status}
          />
        </div>
      {/if}
    {/if}
  </div>

  <footer class="pf">
    {#if phase === 'done'}
      <a class="btn" href="#/ov">{SET_UI.toOverview}</a>
      <span class="grow"></span>
      <button type="button" class="btn primary" onclick={onend}>{SET_UI.done}</button>
    {:else if phase === 'answer'}
      {#if confirmSubmit && openCount > 0}
        <!-- Over knappene på en egen linje, så knappene står på én rad også på telefon. -->
        <p class="warn tiny zero" role="status">{SET_UI.submitConfirm(openCount)}</p>
      {/if}
      <button
        type="button"
        class="btn quiet prev"
        disabled={run.at === 0}
        aria-label={SET_UI.prevLabel}
        title={SET_UI.prevLabel}
        onclick={() => go(run.at - 1)}
      >
        <span aria-hidden="true">←</span>
        <span class="wide-only" aria-hidden="true">{SET_UI.prevWord}</span>
      </button>
      <span class="grow"></span>
      {#if run.at + 1 < of && !confirmSubmit}
        <button type="button" class="btn" onclick={deliver}>{SET_UI.submit}</button>
        <button type="button" class="btn primary" onclick={() => go(run.at + 1)}>
          {SET_UI.next}
        </button>
      {:else}
        <button type="button" class="btn primary" onclick={deliver}>{SET_UI.submit}</button>
      {/if}
    {:else if reviewing && !rated}
      {#if confirmZero}
        <span class="grow tiny zero" role="status">{EXAM_UI.zeroConfirm}</span>
      {:else if confirmBlank}
        <span class="grow tiny zero" role="status">{SET_UI.blankConfirm}</span>
      {:else}
        <span class="grow tiny muted keys-hint">{EXAM_UI.markKeys(groups.counting.length)}</span>
      {/if}
      <button type="button" class="btn primary" onclick={rate}>{EXAM_UI.rate}</button>
    {:else if reviewing}
      <span class="grow"></span>
      <button
        type="button"
        class="btn primary"
        onclick={() => go(run.keys.findIndex((k) => !isRated(run, k)))}
      >
        {SET_UI.toNext}
      </button>
    {/if}
  </footer>
</section>

<style>
  .ex-panel {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--paper-solid, var(--surface));
    color: var(--text);
  }

  p {
    margin: 0;
  }

  .ph {
    display: flex;
    align-items: flex-start;
    gap: var(--space-1-5);
    padding: var(--space-3) var(--space-3) var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--paper-rule, var(--border));
  }

  .ph-text {
    flex: 1;
    min-width: 0;
  }

  .kicker {
    margin: 0 0 var(--space-1);
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
  }

  h2 {
    margin: 0;
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-family: var(--font-atlas);
  }

  h2:focus {
    outline: none;
  }

  .topic {
    color: var(--text-muted);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-top: var(--space-1-5);
  }

  .tag {
    padding: 0 var(--space-2);
    border: 1px solid var(--paper-rule, var(--border));
    border-radius: var(--radius-md);
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    white-space: nowrap;
  }

  .tag.type {
    border-color: var(--ink);
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .tag.repeated {
    border-color: var(--draft-border);
    background: var(--draft-bg);
    color: var(--draft-text);
  }

  .x {
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-xl);
    line-height: 1;
    cursor: pointer;
  }

  .x:hover {
    background: var(--paper-2, var(--surface-2));
    color: var(--ink);
  }

  .quit {
    display: grid;
    gap: var(--space-1-5);
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--paper-rule, var(--border));
    background: var(--paper-2, var(--surface-2));
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .quit .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5);
  }

  .nums {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-4) 0;
  }

  .nums button {
    min-width: 30px;
    height: 28px;
    padding: 0 var(--space-1-5);
    border: 1px solid var(--paper-edge, var(--border));
    border-radius: var(--radius-md);
    background: var(--paper-solid, var(--surface));
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .nums button.done {
    background: var(--paper-2, var(--surface-2));
  }

  .nums button span {
    margin-left: var(--space-0-5);
    color: var(--ink);
    font-weight: var(--weight-bold);
  }

  .nums button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .nums button[aria-current='step'] {
    border-color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--ink);
  }

  .timer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
    padding: var(--space-1-5) var(--space-4) 0;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .clock {
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
  }

  .pb {
    display: grid;
    flex: 1;
    align-content: start;
    gap: var(--space-2);
    min-height: 0;
    padding: var(--space-3) var(--space-4);
    overflow: auto;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .lead {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-style: italic;
  }

  .prompt {
    color: var(--ink);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .need {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .answer-label {
    margin-top: var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  .answer {
    width: 100%;
    min-height: 150px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--paper-edge, var(--border));
    border-radius: var(--radius-md);
    background: var(--paper, var(--surface));
    color: var(--text);
    font: inherit;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    resize: vertical;
  }

  .answer.locked {
    min-height: 4.6em;
    field-sizing: content;
    background: var(--paper-2, var(--surface-2));
  }

  .chk {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    cursor: pointer;
  }

  .tiny {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .muted {
    color: var(--text-muted);
  }

  .keys {
    display: grid;
    gap: var(--space-1-5);
  }

  .all-draft :global(.source-line .badge-draft) {
    display: none;
  }

  .honest {
    margin: var(--space-1) 0 var(--space-0-5);
    padding: var(--space-1-5) var(--space-2);
    border-left: 3px solid var(--ink);
    background: var(--paper-2, var(--surface-2));
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-style: italic;
  }

  .kwh {
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
  }

  .kws {
    display: grid;
    gap: var(--space-0-5);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .kwrow {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr);
    gap: var(--space-1) var(--space-1-5);
    padding: var(--space-1) var(--space-1);
    border-radius: var(--radius-md);
  }

  .kwrow:hover,
  .kwrow:focus-within {
    background: var(--paper-2, var(--surface-2));
  }

  .kn {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    font-weight: var(--weight-semibold);
    line-height: var(--lh-xs);
    text-align: right;
  }

  .kt {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .kwrow .tri {
    grid-column: 2;
    justify-self: start;
  }

  .map {
    margin-left: var(--space-1);
    color: var(--accent);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }

  .note {
    display: block;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .kws.ne li {
    padding: var(--space-0-5) var(--space-1-5) var(--space-0-5) var(--space-4);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    text-indent: -10px;
  }

  .kws.ne li::before {
    content: '– ';
  }

  /* «tillegg»: utenfor forelesningen, fiolett som i panelet (SPEC 1.2). */
  .chip {
    margin-left: var(--space-1);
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

  .tri {
    display: inline-flex;
    overflow: hidden;
    border: 1px solid var(--paper-edge, var(--border));
    border-radius: var(--radius-md);
  }

  .tri button {
    padding: var(--space-0-5) var(--space-2);
    border: 0;
    background: var(--paper-solid, var(--surface));
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    cursor: pointer;
  }

  .tri button + button {
    border-left: 1px solid var(--paper-edge, var(--border));
  }

  .tri button[aria-checked='true'] {
    background: var(--c-action);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
  }

  /* Det valgte er alltid fylt, i alle tre stillinger: petrol for «skrev det», rav for
     «delvis» og grått for «ikke» (standardvalget). Farge er aldri eneste signal: teksten
     står, og den valgte er halvfet. Som i ExamPanel. */
  .tri button.partly[aria-checked='true'] {
    background: var(--amber-ink);
  }

  .tri button.no[aria-checked='true'] {
    background: var(--c-text-2);
  }

  .tri button:disabled {
    cursor: default;
  }

  .tri button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  .zero {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .see-map {
    justify-self: start;
  }

  .score {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1-5);
    margin-top: var(--space-1-5);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .score .muted {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .fb {
    display: grid;
    gap: var(--space-0-5);
    padding: var(--space-2) var(--space-3);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .sum {
    display: grid;
    gap: var(--space-1-5);
    justify-items: start;
  }

  .sum .big {
    margin: var(--space-1-5) 0 var(--space-1);
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    font-family: var(--font-atlas);
  }

  .perq {
    display: grid;
    gap: var(--space-0-5);
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .perq li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-1) 0;
    border-bottom: 1px solid var(--paper-rule, var(--border));
  }

  .perq b {
    white-space: nowrap;
  }

  .look {
    display: grid;
    gap: var(--space-3);
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .look li {
    display: grid;
    gap: var(--space-1);
    justify-items: start;
  }

  .rep {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .linkbtn {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: var(--weight-semibold);
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .pf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
    padding: 9px 12px calc(10px + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--paper-rule, var(--border));
  }

  .grow {
    flex: 1;
  }

  .warn {
    flex-basis: 100%;
  }

  .legend {
    padding: var(--space-1) var(--space-4) 0;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .btn {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--paper-edge, var(--border));
    border-radius: var(--radius-md);
    background: var(--paper-solid, var(--surface));
    color: var(--ink);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
  }

  .btn:hover {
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

  .btn.quiet {
    border-color: transparent;
    background: transparent;
  }

  /* Håndtaket er et helt treffområde på minst 44 px; senket står «Hev arket» som tekst. */
  .handle {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    width: 100%;
    min-height: 44px;
    padding: var(--space-1-5) 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .handle .grip {
    width: 40px;
    height: 4px;
    border-radius: var(--radius-sm);
    background: var(--paper-edge, var(--border));
  }

  .handle .raise {
    padding: var(--space-1) var(--space-4);
    border: 1px solid var(--ink);
    border-radius: var(--radius-md);
  }

  @media (max-width: 720px) {
    /* Under 18 px: grensesnittfonten, ikke serifen. */
    h2 {
      font-family: var(--font-ui);
      font-size: var(--fs-lg);
      line-height: var(--lh-lg);
    }

    .btn {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }

    .x,
    .nums button {
      min-width: 44px;
      height: 44px;
    }

    .tri button {
      min-height: 44px;
      padding: var(--space-0-5) var(--space-3);
    }

    .chk {
      min-height: 44px;
    }

    .wide-only {
      display: none;
    }

    /* Linjen ved tidtakeren sier «fasit etter levering» på hvert spørsmål; den lange
       forklaringen tar for mye av høyden på en telefon. */
    .wide-note {
      display: none;
    }

    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
    }

    .bar .timer {
      flex: 1 1 auto;
      padding: var(--space-2) var(--space-4) 0 var(--space-1-5);
    }

    .pf {
      gap: var(--space-1);
      padding-right: var(--space-2);
      padding-left: var(--space-2);
    }

    .answer {
      min-height: 110px;
    }

    .prev {
      min-width: 44px;
      justify-content: center;
    }

    .keys-hint {
      display: none;
    }

    .linkbtn {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }

    .lowered .pb,
    .lowered .pf,
    .lowered .tags,
    .lowered .kicker,
    .lowered .nums,
    .lowered .timer,
    .lowered .quit {
      display: none;
    }

    .lowered .ph {
      padding-top: var(--space-0-5);
      border-bottom: 0;
    }
  }

  @media (pointer: coarse) {
    .keys-hint {
      display: none;
    }
  }

  /* Lav telefon (320×568): bare vekttallet står igjen over oppgaven, så svarfeltet får plass. */
  @media (max-width: 720px) and (max-height: 620px) {
    .kicker,
    .tags .type,
    .tags .repeated {
      display: none;
    }

    .pb {
      padding-top: var(--space-2);
      gap: var(--space-1-5);
    }
  }
</style>
