<!--
  Trinn 4 «Eksamen» i høyre panel (SPEC.md §2.5), og forhåndstesten «Prøv et eksamensspørsmål
  først» (§2.1). Panelet står på samme plass som detaljpanelet og reisen: høyre plass er én
  (MapView viser bare én av dem). På telefon er det et ark i full høyde som kan senkes til
  en håndtakslinje, så kartet synes (§7).

    lukket bok   oppgaveteksten, merkene og «Sensor ser etter N stikkord». Emnet (`topic`) og
                 stikkordene finnes ikke i siden før «Vis sensorstikkord», fordi emnet ofte er
                 svaret. Kartet viser temaet som én nøytral strek (masken stage-4, MapView).
    stikkord     svaret låses over listen. Emnet vises, stikkordene som teller (med tre
                 stillinger: skrev det · delvis · ikke), «Gir ekstra» og «Sensor krever ikke».
                 Kartet viser navnene igjen. Et stikkord med kobling til kartet markerer noden
                 sin når du peker på det.
    vurdert      «Ferdig vurdert» lagrer andelen (`q:<id>`, FSRS) og gir en tilbakemelding som
                 nevner det som mangler. Et tellende stikkord satt til «ikke» henter frem høyst
                 to oppgaver lavere i trappen (§2.7, src/quiz/examTask.ts).
    eksempel     første gang i trinnet: ett spørsmål med stikkordene ett om gangen. Vurderes
                 ikke, og spørsmålet stilles tidligst tre dager senere.
    forhåndstest ett spørsmål med lukket bok, uten stillinger, poeng eller forfall (`shown` og
                 `stairs[tema].pretest`).

  Fritekstsvaret lagres aldri i fremdriften (§8.2). Det huskes bare i minnet mens økten står
  på pause (practice.keepDraft).

  Tastatur: Ctrl+Enter viser stikkordene, 1–9 skifter stilling på stikkord n, A setter alle til
  «skrev det», N alle til «ikke», Enter går videre etter vurderingen, Esc lukker økten.

  Props
    graph     innholdet
    stairs    trappen i pensum hittil
    narrow    telefon: arket kan senkes
    lowered   (bindes) arket er senket til håndtakslinjen
    onstart   start et trinn (tema, trinn, runde): «En runde til», og trinn 3 for det en mangel
              hentet frem (oppsummeringen)
    onback    forhåndstesten er ferdig: tilbake til valgene første gang i temaet
    onclose   lukk uten å avslutte («Fortsett øvingen →»)
    onend     avslutt økten
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import SourceLine from '../../kinetics/ui/SourceLine.svelte'
  import type { Graph } from '../../model/graph'
  import { app, type EntityRef } from '../../store/app.svelte'
  import { loadCatalog } from '../catalog'
  import {
    clipKeyword,
    downwardFor,
    downwardStart,
    examAvailableFrom,
    examResting,
    initialMarks,
    keywordGroups,
    keywordLinked,
    keywordRefs,
    keywordsMarked,
    lookedFor,
    missedReactions,
    missingKeywords,
    pickDownward,
    QUESTION_TYPE_LABELS,
    questionOf,
  } from '../examTask'
  import { practice } from '../practice.svelte'
  import { stairOfArea } from '../practiceStart'
  import { EXAM_UI, percentText, perPointText, PRACTICE_UI, shortDay } from '../practiceText'
  import { guideMinutes, minutesPerPoint } from '../sets'
  import { stairProgressOf } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import { gradeOf } from '../review'
  import { conditionText } from '../regulation'
  import { formatPoints, KEYWORD_MARKS, type KeywordMark, markedQuestionScore } from '../scoring'
  import {
    advance,
    chunkFinished,
    currentItem,
    examTally,
    exampleNextKeyword,
    noteDownward,
    reviewPosition,
    pickQuestion,
    rateQuestion,
    revealedUnrated,
    revealKeywords,
    type Session,
    setAllMarks,
    setMark,
    skipIntro,
    skipQuestion,
  } from '../session'
  import {
    EXAM_REPEAT_DELAY_DAYS,
    type Round,
    type Stairs,
    type StepNo,
    stairStatus,
    isNeverAsked,
  } from '../stair'
  import { digitOf, hasModifier, isActivatable, isTyping } from './keys'

  interface Props {
    graph: Graph
    stairs: Stairs
    narrow?: boolean
    /** Alt innhold er utkast: merket står i statuslinjen, ikke ved hvert spørsmål (SPEC 2.0). */
    allDraft?: boolean
    lowered?: boolean
    onstart: (areaId: string, step: StepNo, round?: Round | null) => void
    onback: (areaId: string) => void
    /**
     * «Ta dem nå»: dagens repetisjon med det koblingen nedover hentet frem (SPEC 2.7, 5.3).
     * Oppsummeringen av repetisjonen går tilbake til trinn 4 i temaet (`areaId`).
     */
    onreview?: (keys: readonly string[], areaId: string) => void
    onclose: () => void
    onend: () => void
  }

  let {
    graph,
    stairs,
    narrow = false,
    allDraft = false,
    lowered = $bindable(false),
    onstart,
    onback,
    onreview,
    onclose,
    onend,
  }: Props = $props()

  const catalog = loadCatalog()
  /** Minutter per vekttall fra eksamensformatet i innholdet (sets.yaml), eller null. */
  const perPoint = minutesPerPoint(catalog.sets)

  let heading = $state<HTMLElement>()
  let scroller = $state<HTMLElement>()
  let keyBox = $state<HTMLElement>()

  const session = $derived(practice.session as Session)
  const stair = $derived(stairOfArea(stairs, session.areaId))
  const areaName = $derived(stair?.area.name.nb ?? '')
  const intro = $derived(session.intro)
  const pretest = $derived(intro?.kind === 'pretest' ? intro.key : null)
  const example = $derived(intro?.kind === 'example' ? intro.key : null)
  const item = $derived(intro ? null : currentItem(session))
  const key = $derived(pretest ?? example ?? item?.key ?? null)
  const question = $derived(questionOf(catalog, key))
  const phase = $derived(session.phase)
  const revealed = $derived(phase.kind === 'keys' || phase.kind === 'rated')
  const rated = $derived(phase.kind === 'rated')
  const marks = $derived<Readonly<Record<number, KeywordMark>>>(
    phase.kind === 'keys' || phase.kind === 'rated' ? phase.marks : {},
  )
  const finished = $derived(!intro && chunkFinished(session))
  const groups = $derived(question ? keywordGroups(question) : { counting: [], bonus: [] })
  const score = $derived(question && revealed ? markedQuestionScore(question, marks) : null)
  /** Dagens repetisjon: plassen i hele repetisjonen («Oppgave 7 av 14 i dagens repetisjon»). */
  const reviewPlace = $derived(session.review ? reviewPosition(session) : null)
  const of = $derived(reviewPlace?.of ?? session.chunks[session.chunk]?.keys.length ?? 0)
  const at = $derived(reviewPlace?.at ?? Math.min(session.at + 1, of))
  const progress = $derived(quizProgress.saved)
  const own = $derived(stair ? stairProgressOf(progress, stair.area.id) : null)

  /* ---------- svaret (bare i minnet) ---------- */

  /** Oppgaven som står: kladden hører til den (practice.keepDraft). */
  const itemId = $derived(`${session.seed}:4:${pretest ? 'p' : example ? 'x' : session.at}:${key}`)
  let answer = $state('')
  let paper = $state(false)
  let draftFor = ''
  $effect(() => {
    const id = itemId
    untrack(() => {
      if (draftFor) practice.keepDraft(draftFor, answer)
      answer = practice.takeDraft(id)
      paper = false
      draftFor = id
      pulled = []
      recommended = []
      confirmZero = false
      void tick().then(() => {
        heading?.focus({ preventScroll: true })
        scroller?.scrollTo({ top: 0 })
      })
    })
  })
  // Panelet forsvinner (pause, en reise): kladden blir i minnet til økten fortsetter.
  $effect(() => () => {
    if (draftFor)
      practice.keepDraft(
        draftFor,
        untrack(() => answer),
      )
  })

  /* ---------- kartet: stikkord som peker på noder ---------- */

  function point(refs: readonly EntityRef[]): void {
    const first = refs[0]
    app.select(first ?? null)
  }

  function unpoint(): void {
    if (app.selected) app.select(null)
  }

  /* ---------- handlingene ---------- */

  async function reveal(): Promise<void> {
    if (!question || phase.kind !== 'ask') return
    practice.update(revealKeywords(session, initialMarks(question)))
    if (pretest && stair) {
      // Forhåndstesten: bare «vist» (ingen poeng, ingen forfall), og testen er tatt.
      quizProgress.markShown(pretest)
      quizProgress.markDay(stair.area.id, 'pretest')
    }
    await tick()
    // Svaret står låst over listen (SPEC 2.5 punkt 5): panelet blir stående øverst, og fokus
    // går til første stilling uten å rulle.
    keyBox?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({
      preventScroll: true,
    })
  }

  function mark(index: number, value: KeywordMark): void {
    if (rated) return
    confirmZero = false
    practice.update(setMark(session, index, value))
  }

  /**
   * Piltastene i en stillingsgruppe (radiogruppe): venstre/opp og høyre/ned flytter valget og
   * fokuset til forrige eller neste stilling, Home og End til første og siste.
   */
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

  function cycle(index: number): void {
    const now = Object.hasOwn(marks, index) ? marks[index] : 'no'
    const next = KEYWORD_MARKS[(KEYWORD_MARKS.indexOf(now) + 1) % KEYWORD_MARKS.length]
    mark(index, next)
  }

  /** Lagt til i dagens repetisjon, og det som bare anbefales (SPEC 2.7). */
  let pulled = $state<string[]>([])
  /** Nøklene som ble hentet frem ved siste vurdering («Ta dem nå»). */
  let pulledKeys = $state<string[]>([])
  let recommended = $state<string[]>([])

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

  /** «Ferdig vurdert» uten noe på «skrev det» eller «delvis»: et trykk til bekrefter 0. */
  let confirmZero = $state(false)

  function rate(): void {
    if (!question || !item || phase.kind !== 'keys' || !stair) return
    const now = new Date()
    const result = markedQuestionScore(question, marks)
    if (result.ticked === 0 && !confirmZero) {
      confirmZero = true
      return
    }
    confirmZero = false
    quizProgress.answer({ [item.key]: result.fraction }, now)
    // Koblingen nedover: et tellende stikkord på «ikke» henter frem høyst to oppgaver, og bare
    // når stikkordet har en kobling (eller nevner en regulator på spørsmålets ene reaksjon).
    const exists = (taskKey: string) => stairs.tasks.has(taskKey)
    const candidates =
      missedReactions(question, marks).length > 0
        ? downwardFor(question, marks, catalog, exists)
        : []
    const cards = quizProgress.saved.cards
    const picked = pickDownward(candidates, (taskKey) => Object.hasOwn(cards, taskKey))
    const done = picked.pull.length > 0 ? quizProgress.pullForward(picked.pull, now) : []
    const advised = [...picked.pull.filter((k) => !done.includes(k)), ...picked.recommend]
    pulled = done.map(nameOfTask)
    pulledKeys = done
    recommended = advised.map(nameOfTask)
    practice.update(noteDownward(rateQuestion(session, result.fraction), [...done, ...advised]))
    void tick().then(() => {
      nextButton?.focus({ preventScroll: true })
      // Tilbakemeldingen står under listen: den rulles frem (telefon: ellers under kanten).
      feedbackBox?.scrollIntoView({ block: 'nearest' })
    })
  }

  let feedbackBox = $state<HTMLElement>()
  let nextButton = $state<HTMLButtonElement>()

  function next(): void {
    if (phase.kind !== 'rated') return
    unpoint()
    const moved = advance(session)
    practice.update(moved)
    if (chunkFinished(moved)) roundDone()
  }

  function skip(): void {
    unpoint()
    const moved = skipQuestion(session)
    practice.update(moved)
    if (chunkFinished(moved)) roundDone()
  }

  /** Økten er ferdig: trinnet er bestått når kravene holder (SPEC 2.6). */
  function roundDone(): void {
    if (!stair) return
    const now = new Date()
    const after = stairStatus(stair, stairProgressOf(quizProgress.saved, stair.area.id), now)[3]
    if (after?.passesNow) quizProgress.passStep(stair.area.id, 4, now)
  }

  /* løst eksempel */
  const exampleShown = $derived(intro?.kind === 'example' ? (intro.shown ?? 0) : 0)
  const exampleAll = $derived(exampleShown >= groups.counting.length)

  function exampleNext(): void {
    practice.update(exampleNextKeyword(session, groups.counting.length))
  }

  // Løst eksempel: det siste stikkordet som er vist, markeres på kartet når det har kobling.
  $effect(() => {
    const entry = example && exampleShown > 0 ? groups.counting[exampleShown - 1] : undefined
    untrack(() => {
      if (entry) point(keywordRefs(entry.keyword))
    })
  })

  function startAfterExample(): void {
    if (!stair || !example) return
    // Stikkordene er vist: spørsmålet hviler i tre dager, og eksempelet er gjort.
    quizProgress.markShown(example)
    quizProgress.markExample(stair.area.id, 4)
    unpoint()
    practice.update(skipIntro(session))
  }

  /* forhåndstesten */
  function leavePretest(): void {
    if (!stair) return
    // Hoppet over uten å vise stikkordene: testen regnes som tatt (SPEC 5.4: «tatt eller
    // hoppet over»), men spørsmålet er ikke vist og hviler ikke.
    if (phase.kind === 'ask') quizProgress.markDay(stair.area.id, 'pretest')
    unpoint()
    onback(stair.area.id)
  }

  /* listen */
  const listTasks = $derived(stair?.steps[3].tasks ?? [])

  function statusOf(taskKey: string): { text: string; resting: boolean } {
    if (taskKey === key && !finished) return { text: EXAM_UI.listNow, resting: false }
    const result = own?.results[taskKey]
    if (examResting(result, new Date())) {
      const day = examAvailableFrom(result)
      return { text: day ? EXAM_UI.listResting(shortDay(day)) : '', resting: true }
    }
    const last = result?.history.at(-1)
    return {
      text: last ? EXAM_UI.listLast(percentText(last.s)) : EXAM_UI.listNever,
      resting: false,
    }
  }

  function pick(taskKey: string): void {
    unpoint()
    // Stikkordene er vist, men ikke vurdert: spørsmålet lagres som vist og hviler (SPEC 5.3).
    const left = revealedUnrated(session)
    if (left && left !== taskKey) quizProgress.markShown(left)
    practice.update(pickQuestion(session, taskKey))
  }

  /** Neste dag et spørsmål i temaet er klart, når alle hviler. */
  const nextFree = $derived.by(() => {
    const days = listTasks
      .map((task) => examAvailableFrom(own?.results[task.key]))
      .filter((day): day is string => day !== undefined)
      .sort()
    return days[0] ? shortDay(days[0]) : null
  })

  /* oppsummeringen */
  const tally = $derived(examTally(session))
  /** Oppgavene økten hentet frem eller anbefalte, og hvor de øves (SPEC 2.7). */
  const downwardKeys = $derived(session.downward ?? [])
  const downwardAt = $derived(downwardStart(downwardKeys, stairs.tasks))
  /** Det som er hentet frem og har forfalt (har tilstand): kan tas i dagens repetisjon nå. */
  const reviewable = $derived(
    downwardKeys.filter((taskKey) => Object.hasOwn(quizProgress.saved.cards, taskKey)),
  )
  const downwardArea = $derived(
    downwardAt ? (stairOfArea(stairs, downwardAt.areaId)?.area.name.nb ?? '') : '',
  )
  const status4 = $derived(stair && own ? stairStatus(stair, own, new Date())[3] : undefined)

  /* tilbakemeldingen */
  const missing = $derived(
    question && rated
      ? missingKeywords(question, marks).map((e) => clipKeyword(e.keyword.text))
      : [],
  )
  const partly = $derived(
    question && rated
      ? keywordsMarked(question, marks, 'partly').map((e) => clipKeyword(e.keyword.text))
      : [],
  )
  const grade = $derived(score ? gradeOf('question', score.fraction) : null)
  const anyLinked = $derived(question ? question.keywords.some(keywordLinked) : false)

  /* ---------- tastene ---------- */

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      unpoint()
      onclose()
      return
    }
    if (phase.kind === 'ask' && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void reveal()
      return
    }
    if (hasModifier(event) || isTyping(event.target)) return
    if (phase.kind === 'keys' && !pretest && !example) {
      const digit = digitOf(event)
      if (digit !== null && digit <= groups.counting.length) {
        event.preventDefault()
        cycle(groups.counting[digit - 1].index)
      } else if (event.key === 'a' || event.key === 'A') {
        event.preventDefault()
        confirmZero = false
        practice.update(
          setAllMarks(
            session,
            groups.counting.map((e) => e.index),
            'yes',
          ),
        )
      } else if (event.key === 'n' || event.key === 'N') {
        event.preventDefault()
        confirmZero = false
        practice.update(
          setAllMarks(
            session,
            groups.counting.map((e) => e.index),
            'no',
          ),
        )
      }
      return
    }
    if (phase.kind === 'rated' && event.key === 'Enter' && !isActivatable(event.target)) {
      event.preventDefault()
      next()
    }
  }

  const titleText = $derived(
    pretest
      ? EXAM_UI.pretestTitle
      : example
        ? EXAM_UI.exampleTitle
        : item && !item.repeat && of > 0
          ? session.review
            ? EXAM_UI.reviewTitle(at, of)
            : EXAM_UI.title(at, of)
          : EXAM_UI.titleChosen,
  )
  const kickerText = $derived(
    pretest
      ? EXAM_UI.pretestKicker
      : session.review
        ? PRACTICE_UI.reviewWhere(EXAM_UI.kicker(areaName, null, null))
        : EXAM_UI.kicker(
            areaName,
            example || finished ? null : at,
            example || finished ? null : of,
          ),
  )
</script>

<!-- Esc og tastene i panelet; knappene og skrivefeltet er de interaktive delene. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
  class="ex-panel"
  class:lowered={narrow && lowered}
  class:all-draft={allDraft}
  aria-label={EXAM_UI.panel}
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
      <span aria-hidden="true"></span>
    </button>
  {/if}
  <header class="ph">
    <div class="ph-text">
      <p class="kicker">{kickerText}</p>
      <h2 tabindex="-1" bind:this={heading}>
        {titleText}{#if question && revealed && !finished}<span class="topic">
            {` · ${question.topic}`}
          </span>{/if}
      </h2>
      {#if question && !finished}
        <p class="tags">
          <span class="tag type">{QUESTION_TYPE_LABELS[question.type]}</span>
          <span class="tag"><b>{formatPoints(question.points)}</b> vekttall</span>
          {#if question.askedRepeatedly}
            <span class="tag repeated" title={EXAM_UI.repeatedTitle}>{EXAM_UI.repeated}</span>
          {:else if isNeverAsked(question)}
            <span class="tag none" title={EXAM_UI.neverAskedTitle}>{EXAM_UI.neverAsked}</span>
          {/if}
          {#if question.origin === 'exam-paraphrased'}
            <span class="tag" title={EXAM_UI.fromExamTitle}>{EXAM_UI.fromExam}</span>
          {/if}
          <!-- Veiledende tid regnes ut av eksamensformatet i innholdet (SPEC 2.5, 6.1). -->
          {#if perPoint !== null}
            <span class="tag" title={EXAM_UI.timeTitle(perPointText(perPoint))}>
              {EXAM_UI.timeTag(guideMinutes(question.points, perPoint) ?? 0)}
            </span>
          {:else}
            <span class="tag none" title={EXAM_UI.noTime}>{EXAM_UI.noTimeTag}</span>
          {/if}
        </p>
      {/if}
    </div>
    <button
      type="button"
      class="x"
      aria-label={EXAM_UI.close}
      title={EXAM_UI.closeTitle}
      onclick={() => {
        unpoint()
        onclose()
      }}
    >
      ×
    </button>
  </header>

  <div class="pb" bind:this={scroller}>
    {#if finished}
      <div class="sum" role="status">
        {#if tally}
          <p class="big">
            {EXAM_UI.summary(
              tally.rated,
              percentText(tally.mean),
              percentText(session.valueBefore),
              percentText(status4?.value ?? 0),
            )}
          </p>
          <p>{status4?.state === 'passed' ? EXAM_UI.summaryPassed : EXAM_UI.summaryMissing}</p>
          <p class="tiny muted">{EXAM_UI.summaryValue(listTasks.length)}</p>
          {#if of < listTasks.length}
            <p class="tiny muted">{EXAM_UI.summaryRest(of, listTasks.length)}</p>
          {/if}
        {:else if of === 0}
          <p class="big">{EXAM_UI.emptyAll(listTasks.length, nextFree)}</p>
        {:else}
          <p class="big">{EXAM_UI.summaryNone}</p>
        {/if}
        {#if reviewable.length > 0 && onreview}
          <button
            type="button"
            class="btn primary"
            title={PRACTICE_UI.downwardNowTitle}
            onclick={() => onreview?.(reviewable, session.areaId)}
          >
            {PRACTICE_UI.downwardNow} →
          </button>
        {/if}
        {#if downwardAt}
          <p class="rep">{EXAM_UI.downward(downwardKeys.map(nameOfTask).join(', '))}</p>
          <button
            type="button"
            class="btn"
            onclick={() => onstart(downwardAt.areaId, 3, downwardAt.round)}
          >
            {EXAM_UI.downwardGo(downwardArea, downwardAt.round)}
          </button>
        {/if}
      </div>
    {:else if question}
      {#if example}<p class="lead">{EXAM_UI.exampleLead}</p>{/if}
      <p class="prompt">{question.prompt}</p>
      {#if example}
        <p class="need">{anyLinked ? EXAM_UI.exampleLinked : EXAM_UI.exampleUnlinked}</p>
      {:else}
        <p class="need">{EXAM_UI.lookedFor(lookedFor(question))}</p>
      {/if}

      {#if example}
        {#if exampleShown > 0}
          <p class="kwh">{EXAM_UI.exampleKeys}</p>
          <ol class="exkw">
            {#each groups.counting.slice(0, exampleShown) as entry, i (entry.index)}
              <li class:last={i === exampleShown - 1}>
                {entry.keyword.text}
                {#if !entry.keyword.lecture}
                  <span class="chip" title={EXAM_UI.additionTitle}>{EXAM_UI.addition}</span>
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
        {#if exampleAll}
          <p class="kwh">{EXAM_UI.notExpected}</p>
          {#if question.notExpected.length > 0}
            <ul class="kws ne">
              {#each question.notExpected as text (text)}<li>{text}</li>{/each}
            </ul>
          {:else}
            <p class="muted">{EXAM_UI.notExpectedNone}</p>
          {/if}
        {/if}
      {:else if !revealed}
        <label class="answer-label" for="ex-answer">{EXAM_UI.answerLabel}</label>
        <textarea
          id="ex-answer"
          class="answer"
          bind:value={answer}
          disabled={paper}
          autocapitalize="sentences"
          spellcheck="false"
          placeholder={pretest ? EXAM_UI.pretestPlaceholder : EXAM_UI.answerPlaceholder}></textarea>
        {#if !pretest}
          <label class="chk"><input type="checkbox" bind:checked={paper} /> {EXAM_UI.paper}</label>
        {/if}
        <p class="tiny muted">{EXAM_UI.closedBook}</p>
      {:else}
        {#if paper}
          <p class="muted">{EXAM_UI.paperNote}</p>
        {:else if answer.trim() !== ''}
          <textarea
            class="answer locked"
            readonly
            aria-label={EXAM_UI.answerLabel}
            rows={Math.min(6, Math.max(2, Math.ceil(answer.length / 46)))}>{answer}</textarea
          >
        {:else}
          <p class="muted">{EXAM_UI.noText}</p>
        {/if}

        <div class="keys" bind:this={keyBox}>
          {#if !pretest}
            <p class="honest">{EXAM_UI.honest}</p>
            {#if !rated}<p class="tiny muted">{EXAM_UI.markLegend}</p>{/if}
          {/if}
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
          <ul class="kws" class:plain={pretest !== null}>
            {#each groups.counting as entry, order (entry.index)}
              {@const refs = keywordRefs(entry.keyword)}
              <li
                class="kwrow"
                onmouseenter={() => refs.length > 0 && point(refs)}
                onmouseleave={() => refs.length > 0 && unpoint()}
                onfocusin={() => refs.length > 0 && point(refs)}
                onfocusout={() => refs.length > 0 && unpoint()}
              >
                {#if !pretest}<span class="kn" aria-hidden="true">{order + 1}</span>{/if}
                <span class="kt">
                  {entry.keyword.text}
                  {#if !entry.keyword.lecture}
                    <span class="chip" title={EXAM_UI.additionTitle}>{EXAM_UI.addition}</span>
                  {/if}
                  {#if refs.length > 0}<span class="map">· {EXAM_UI.showOnMap}</span>{/if}
                  {#if entry.keyword.note}<span class="note">{entry.keyword.note}</span>{/if}
                </span>
                {#if !pretest}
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
                {/if}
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
              {#each question.notExpected as text (text)}<li>{text}</li>{/each}
            </ul>
          {:else}
            <p class="muted">{EXAM_UI.notExpectedNone}</p>
          {/if}

          {#if score && !pretest}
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
            <div class="fb" role="status" bind:this={feedbackBox}>
              <p>
                <b>
                  {EXAM_UI.feedbackPoints(
                    formatPoints(score.points),
                    formatPoints(score.maxPoints),
                  )}
                </b>
                {#if missing.length > 0}{EXAM_UI.feedbackMissing(missing)}{/if}
                {#if partly.length > 0}{EXAM_UI.feedbackPartly(partly)}{/if}
                {EXAM_UI.feedbackBack(EXAM_REPEAT_DELAY_DAYS)}
              </p>
              {#if grade}
                <p class="tiny muted">
                  {EXAM_UI.feedbackGrade(percentText(score.fraction), EXAM_UI.grades[grade])}
                </p>
              {/if}
              {#if pulled.length > 0}
                <p class="rep">
                  {EXAM_UI.pulled(pulled.join(', '))}
                  {#if onreview}
                    <button
                      type="button"
                      class="linkbtn"
                      title={PRACTICE_UI.downwardNowTitle}
                      onclick={() => onreview?.(pulledKeys, session.areaId)}
                    >
                      {PRACTICE_UI.downwardNow} →
                    </button>
                  {/if}
                </p>
              {/if}
              {#if recommended.length > 0}
                <p class="rep">{EXAM_UI.recommended(recommended.join(', '))}</p>
              {/if}
              {#if missing.length > 0 && pulled.length === 0 && recommended.length === 0 && !anyLinked}
                <p class="tiny muted">{EXAM_UI.noLinks}</p>
              {/if}
            </div>
          {/if}

          <SourceLine
            sources={graph.sources}
            refs={question.review.sources}
            status={question.review.status}
          />
        </div>
      {/if}
    {:else}
      <p class="muted">{EXAM_UI.exampleNone}</p>
    {/if}

    <!-- Ikke under det løste eksempelet: det forlates bare med knappene i foten, som lagrer
         at stikkordene er vist (ellers ville spørsmålet ikke hvile, SPEC 5.3). -->
    {#if !pretest && !example && listTasks.length > 0}
      <details class="qlist">
        <summary>{EXAM_UI.list(listTasks.length)}</summary>
        <p class="tiny muted">{EXAM_UI.listNote}</p>
        <ol>
          {#each listTasks as task, i (task.key)}
            {@const listed = questionOf(catalog, task.key)}
            {@const state = statusOf(task.key)}
            <li class:now={task.key === key && !finished}>
              <button
                type="button"
                disabled={state.resting || (task.key === key && !finished)}
                onclick={() => pick(task.key)}
              >
                <span class="n">{EXAM_UI.listNumber(i + 1)}</span>
                <span>{listed ? QUESTION_TYPE_LABELS[listed.type] : ''}</span>
                <span>{listed ? EXAM_UI.points(formatPoints(listed.points)) : ''}</span>
                <span class="muted">{state.text}</span>
              </button>
            </li>
          {/each}
        </ol>
      </details>
    {/if}
  </div>

  <footer class="pf">
    {#if finished}
      <button type="button" class="btn" onclick={() => onstart(session.areaId, 4)}>
        {EXAM_UI.again}
      </button>
      <span class="grow"></span>
      <button type="button" class="btn primary" onclick={onend}>{EXAM_UI.done}</button>
    {:else if pretest}
      <span class="grow tiny muted">{EXAM_UI.pretestNote(EXAM_REPEAT_DELAY_DAYS)}</span>
      {#if !revealed}
        <button type="button" class="btn quiet" onclick={leavePretest}>{EXAM_UI.skip}</button>
        <button type="button" class="btn primary" onclick={() => void reveal()}>
          {EXAM_UI.reveal}
        </button>
      {:else}
        <button type="button" class="btn primary" onclick={leavePretest}>
          {EXAM_UI.pretestBack}
        </button>
      {/if}
    {:else if example}
      <span class="grow tiny muted">
        {EXAM_UI.notRated}{#if !exampleAll}
          {` ${EXAM_UI.exampleCount(exampleShown, groups.counting.length)}`}{/if}
      </span>
      {#if exampleAll}
        <button type="button" class="btn primary" onclick={startAfterExample}>
          {EXAM_UI.exampleStart}
        </button>
      {:else}
        <button type="button" class="btn quiet" onclick={startAfterExample}>
          {EXAM_UI.exampleSkip}
        </button>
        <button type="button" class="btn primary" onclick={exampleNext}>
          {EXAM_UI.exampleNext}
        </button>
      {/if}
    {:else if question && phase.kind === 'ask'}
      <button type="button" class="btn quiet" title={EXAM_UI.skipTitle} onclick={skip}>
        {EXAM_UI.skip}
      </button>
      <span class="grow"></span>
      <button type="button" class="btn primary" onclick={() => void reveal()}>
        {EXAM_UI.reveal} <kbd>{EXAM_UI.revealKeys}</kbd>
      </button>
    {:else if question && phase.kind === 'keys'}
      {#if confirmZero}
        <span class="grow tiny zero" role="status">{EXAM_UI.zeroConfirm}</span>
      {:else}
        <span class="grow tiny muted keys-hint">{EXAM_UI.markKeys(groups.counting.length)}</span>
      {/if}
      <button type="button" class="btn primary" onclick={rate}>{EXAM_UI.rate}</button>
    {:else if question && phase.kind === 'rated'}
      <span class="grow"></span>
      <button type="button" class="btn primary" bind:this={nextButton} onclick={next}>
        {session.at + 1 < session.items.length ||
        (session.review && session.review.at + 1 < session.review.blocks.length)
          ? EXAM_UI.next
          : EXAM_UI.done}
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
    min-height: 130px;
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

  .kws.plain .kwrow {
    grid-template-columns: minmax(0, 1fr);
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
     står, og den valgte er halvfet. */
  .tri button.partly[aria-checked='true'] {
    background: var(--amber-ink);
  }

  .tri button.no[aria-checked='true'] {
    background: var(--c-text-2);
  }

  .tag.none {
    border-style: dashed;
  }

  .zero {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .see-map {
    justify-self: start;
  }

  .sum {
    display: grid;
    gap: var(--space-1-5);
    justify-items: start;
  }

  .tri button:disabled {
    cursor: default;
  }

  .tri button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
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
    gap: var(--space-1);
    padding: var(--space-2) var(--space-3);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .rep {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .rep::before {
    content: '↓ ';
    font-weight: var(--weight-bold);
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

  .exkw {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding-left: 20px;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .exkw li.last {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  /* Resultatet i tittelskriften, som i eksamenssettet (SetPanel). */
  .sum .big {
    margin: var(--space-1-5) 0 var(--space-1);
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    font-family: var(--font-display);
  }

  .qlist {
    margin-top: var(--space-3);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .qlist summary {
    color: var(--text-muted);
    cursor: pointer;
  }

  .qlist ol {
    display: grid;
    gap: var(--space-0-5);
    margin: var(--space-1-5) 0 0;
    padding: 0;
    list-style: none;
  }

  .qlist button {
    display: grid;
    grid-template-columns: 6.5em 1fr auto;
    gap: var(--space-0-5) var(--space-2);
    width: 100%;
    padding: var(--space-1) var(--space-1-5);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    text-align: left;
    cursor: pointer;
  }

  .qlist button > :last-child {
    grid-column: 2 / -1;
  }

  .qlist button:hover:not(:disabled) {
    background: var(--paper-2, var(--surface-2));
  }

  .qlist button:disabled {
    cursor: default;
  }

  .qlist li.now button {
    border-color: var(--paper-edge, var(--border));
    font-weight: var(--weight-semibold);
  }

  .qlist .n {
    font-weight: var(--weight-semibold);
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

  .btn {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--paper-edge, var(--border));
    border-radius: var(--radius-md);
    background: var(--paper-solid, var(--surface));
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
    border-color: transparent;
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

  .handle {
    position: relative;
    display: flex;
    justify-content: center;
    width: 100%;
    padding: var(--space-2) 0 var(--space-0-5);
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  /* Treffeltet er 160 × 36 px midt på, større enn den synlige streken (som i kartets ark). */
  .handle::after {
    content: '';
    position: absolute;
    top: 0;
    left: 50%;
    width: 160px;
    height: 36px;
    transform: translateX(-50%);
  }

  .handle span {
    width: 40px;
    height: 4px;
    border-radius: var(--radius-sm);
    background: var(--paper-edge, var(--border));
  }

  /* Telefon: arket i full høyde, eller senket til håndtakslinjen med tittelen (SPEC 7). */
  @media (max-width: 720px) {
    /* Under 18 px: grensesnittfonten, ikke serifen. */
    h2 {
      font-family: var(--font-ui);
      font-size: var(--fs-lg);
      line-height: var(--lh-lg);
    }

    .btn {
      min-height: 44px;
    }

    .tri button {
      min-height: 36px;
      padding: var(--space-0-5) var(--space-3);
    }

    .qlist button {
      min-height: 44px;
    }

    .keys-hint,
    kbd {
      display: none;
    }

    .lowered .pb,
    .lowered .pf,
    .lowered .tags,
    .lowered .kicker {
      display: none;
    }

    .lowered .ph {
      padding-top: var(--space-0-5);
      border-bottom: 0;
    }
  }

  @media (pointer: coarse) {
    kbd,
    .keys-hint {
      display: none;
    }
  }
</style>
