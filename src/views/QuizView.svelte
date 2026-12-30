<!--
  Siden «Fremgang» (før «Øv», SPEC.md §4): ren oversikt, uten faner og uten oppgaver. Øvingen
  starter i Lyset (#/lyset). «I dag», settene og eksamensøvingen (src/exam/ui/ExamOverview.svelte,
  egen side #/ov/eksamen) ligger lukket under «Andre måter å øve på». Resten skjer i kartet, og
  hver lenke under åpner kartet på riktig sted (src/quiz/practiceLink.ts):

    I dag                    dagens repetisjon (antall, anslått tid, hva som venter), knappen
                             «Start dagens repetisjon» (#/kart?ov=idag), tidsrammen, rekken og
                             anbefalingen «Neste»
    Fremgang per moduluke    én rad per tema med fire ringer (trinn 1–4), antall i dag og
                             «Fortsett trinn N →» (#/kart?ov=<tema>&trinn=N). «På tvers»:
                             knutepunktene i helcellevisningen (#/kart?ov=knutepunkter)
    Eksamenssett             settene fra content/questions/sets.yaml: antall spørsmål,
                             vekttall, veiledende tid og de siste resultatene, med lenke inn i
                             kartet (#/kart?ov=sett:<id>). Et sett som er i gang i fanen
                             (utkastet i sessionStorage), får «Fortsett settet →»
    Nederst                  pensum hittil, tidsramme, nye kort, rekke, eksport, import og
                             nullstilling, og så «Synkronisering» (src/views/SyncPanel.svelte)

  De gamle fanene (#/ov/kort osv.) sendes videre hit (src/store/route.ts, quizRedirect).
  Tallene regnes ut av fremdriften (stair.ts, todayReview.ts, overview.ts), aldri lagret.

  Props
    graph  det lastede innholdet
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import type { Graph } from '../model/graph'
  import { formatProblem } from '../model/problem'
  import { everythingDraft, loadCatalog } from '../quiz/catalog'
  import { loadQuiz } from '../quiz/load'
  import { loadExam } from '../exam/load'
  import ExamOverview from '../exam/ui/ExamOverview.svelte'
  import { examWeightPerArea, overviewWeeks, pointsPerWeek, recommendation } from '../quiz/overview'
  import { formatPracticeLink, PRACTICE_PARAM } from '../quiz/practiceLink'
  import { reviewContext } from '../quiz/practiceStart'
  import {
    MASTERY_UI,
    OV_PAGE,
    perPointText,
    PRACTICE_UI,
    SET_UI,
    setResultText,
    SYNC_UI,
    shortDay,
  } from '../quiz/practiceText'
  import { formatPoints } from '../quiz/scoring'
  import { readDraft } from '../quiz/setRun'
  import { guideMinutes, minutesPerPoint, planSet } from '../quiz/sets'
  import {
    BACKUP_REMINDER_DAYS,
    DAILY_GOAL_CHOICES,
    dayKey,
    NEW_PER_DAY_CHOICES,
    practiceDaysSinceBackup,
    PROGRESS_STORAGE_KEY,
    STREAK_RULES,
    streakOf,
  } from '../quiz/progress'
  import { quizProgress } from '../quiz/progress.svelte'
  import { quizSync } from '../quiz/sync.svelte'
  import { buildStairs, MINUTES_PER_DAY_CHOICES, STEP_NAMES, type StepState } from '../quiz/stair'
  import {
    daysToCatchUp,
    minutesLeftToday,
    minutesOf,
    minutesSpentToday,
    planReview,
  } from '../quiz/todayReview'
  import StepRing from '../quiz/ui/StepRing.svelte'
  import SyncPanel from './SyncPanel.svelte'
  import { mapHrefForPensum, pensumFromMapWeek, sameSelection } from '../quiz/weekLink'
  import { app } from '../store/app.svelte'

  interface Props {
    graph: Graph
  }

  let { graph }: Props = $props()

  const catalog = loadCatalog()
  const { problems } = loadQuiz()
  const allDraft = everythingDraft(
    untrack(() => graph),
    catalog,
  )

  const progress = $derived(quizProgress.saved)
  const settings = $derived(quizProgress.settings)
  const now = new Date()

  const stairs = $derived(buildStairs(graph, catalog, settings.uptoWeek))

  /* ---------- i dag (4.1) ---------- */

  // Rammen gjelder per dag (SPEC 5.3): det som alt er øvd i dag, er trukket fra, så tallene her,
  // i skinnen og i oppsummeringen etter repetisjonen er de samme.
  const plan = $derived(
    planReview(stairs, progress, now, {
      ...reviewContext(graph, catalog, settings.uptoWeek),
      minutes: minutesLeftToday(progress, now),
    }),
  )
  const spent = $derived(minutesOf(minutesSpentToday(progress, now) * 60))
  /** Rammen er brukt, men noe har forfalt: det venter til i morgen, eller en runde til nå. */
  const frameUsed = $derived(plan.entries.length === 0 && plan.waiting > 0)
  /** Tidsrammen som valg, også når den lagrede verdien ikke er et av standardvalgene. */
  const frameChoices = $derived.by((): readonly number[] => {
    const choices: readonly number[] = MINUTES_PER_DAY_CHOICES
    return choices.includes(settings.minutesPerDay)
      ? choices
      : [...choices, settings.minutesPerDay].sort((a, b) => a - b)
  })
  const todayByArea = $derived.by(() => {
    const out: Record<string, number> = {}
    for (const entry of plan.entries) out[entry.areaId] = (out[entry.areaId] ?? 0) + 1
    return out
  })
  const catchUp = $derived(daysToCatchUp(plan, settings.minutesPerDay))
  const streak = $derived(streakOf(quizProgress.current, now))
  const weeks = $derived(overviewWeeks(stairs, progress, now, (areaId) => todayByArea[areaId] ?? 0))
  const examWeights = examWeightPerArea(catalog, loadExam().content.profile)
  const next = $derived(recommendation(weeks, pointsPerWeek(catalog), examWeights))
  const hubsToday = $derived(todayByArea[''] ?? 0)
  const todayHref = `#/kart?${PRACTICE_PARAM}=idag`
  const hubsHref = `#/kart?${PRACTICE_PARAM}=knutepunkter`

  /* ---------- eksamenssett (4.3) ---------- */

  const setRules = catalog.sets?.sets ?? []
  const perPoint = minutesPerPoint(catalog.sets)
  /** Settene slik de ville blitt trukket nå (pensum hittil, uten spørsmål som hviler). */
  const setPlans = $derived(setRules.map((rule) => planSet(rule, stairs, catalog, progress, now)))
  /** Settet som er i gang i denne fanen (utkastet), eller null. */
  const setDraft = readDraft()
  const areaNames = $derived(
    new Map(stairs.areas.map((stair) => [stair.area.id, stair.area.name.nb])),
  )
  const setHref = (id: string) => `#/kart?${PRACTICE_PARAM}=sett:${id}`

  /* ---------- innstillinger og sikkerhetskopi (4.4) ---------- */

  function setPensum(uptoWeek: number | null): void {
    quizProgress.setSettings({ uptoWeek })
  }

  function onPensum(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    setPensum(value === '' ? null : Number(value))
  }

  function setMinutes(minutes: number): void {
    quizProgress.setSettings({ minutesPerDay: minutes })
  }

  function onNumber(field: 'newPerDay' | 'dailyGoal' | 'minutesPerDay') {
    return (event: Event) =>
      quizProgress.setSettings({
        [field]: Number((event.currentTarget as HTMLSelectElement).value),
      })
  }

  // Koblingen til «Moduluke» på kartet (src/quiz/weekLink.ts): pensumvalget her er lagret i
  // fremdriften, ukevalget på kartet står i adressen. De føres over bare når man ber om det.
  const mapWeek = $derived(app.week)
  const mapDiffers = $derived(mapWeek !== null && !sameSelection(mapWeek, settings.uptoWeek))
  const fromMap = $derived.by(() => {
    if (!mapWeek || !mapDiffers) return null
    const week = pensumFromMapWeek(mapWeek, catalog.weeks)
    return week !== null && week !== settings.uptoWeek ? week : null
  })

  let message = $state<string | null>(null)
  let confirmReset = $state(false)
  let fileInput = $state<HTMLInputElement>()

  function exportFile(): void {
    // «Sist eksportert» settes før filen lages, så en importert fil ikke flytter datoen bakover.
    const text = quizProgress.backupText()
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `metabolismekart-ov-${dayKey(new Date())}.json`
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    message = OV_PAGE.exported
  }

  async function importFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const text = await file.text()
      // Kvitteringen før import erstatter fremdriften (SPEC 5.6). Er enheten koblet til en
      // bruker, flettes filen inn i stedet (her og på tjeneren), og kvitteringen sier det.
      const into = quizSync.snapshot.connected ? (quizSync.snapshot.name ?? '') : null
      const preview = quizProgress.previewImport(text, into)
      if (!preview.ok) {
        message = preview.message
        return
      }
      if (!window.confirm(preview.message)) {
        message = OV_PAGE.importCancelled
        return
      }
      message =
        into === null
          ? quizProgress.importText(text).message
          : quizProgress.importMerge(text).message
    } catch {
      message = OV_PAGE.importUnreadable
    }
  }

  function reset(): void {
    confirmReset = false
    message = quizProgress.reset().message
  }

  // «Nullstill» på en koblet enhet: et uttrykkelig valg mellom å koble fra og nullstille bare
  // her, og å slette fremdriften på tjeneren også (docs/synkronisering.md).
  let resetBusy = $state(false)
  let resetBox = $state<HTMLElement>()

  $effect(() => {
    if (confirmReset && quizSync.snapshot.connected) resetBox?.focus()
  })

  async function resetConnected(everywhere: boolean): Promise<void> {
    resetBusy = true
    message = everywhere ? null : SYNC_UI.resetBusy
    try {
      if (everywhere) {
        // Kopi først, som ellers før fremdriften slettes her.
        if (!quizSync.engine.backupBeforeReset()) {
          message = SYNC_UI.resetNotDone(SYNC_UI.resetBackupFailed)
          return
        }
        const outcome = await quizSync.engine.deleteUser()
        if (!outcome.ok) {
          message = SYNC_UI.resetNotDone(outcome.message)
          return
        }
      } else {
        // Full runde først (hent → flett → send); nullstilles bare når den ender synkronisert
        // mot en bruker som finnes. Meldingen derfra er en hel setning. Bekreftelsen må
        // fortsatt gjelde når en annen fane har holdt låsen.
        const outcome = await quizSync.engine.resetLocal(() => confirmReset)
        if (!outcome.ok) {
          message = outcome.message
          confirmReset = false
          return
        }
        const cleared = quizProgress.reset()
        message = cleared.ok ? outcome.message : cleared.message
        confirmReset = false
        return
      }
      const cleared = quizProgress.reset()
      message = cleared.ok ? SYNC_UI.resetEverywhereDone : cleared.message
      confirmReset = false
    } finally {
      resetBusy = false
    }
  }

  const unsavedDays = $derived(practiceDaysSinceBackup(quizProgress.current))
  const remindBackup = $derived(unsavedDays >= BACKUP_REMINDER_DAYS)

  const storageNotice = $derived.by(() => {
    if (quizProgress.blocked === 'backup-failed') {
      return 'Fremdriften i nettleseren kunne ikke kopieres trygt før den ble skrevet over. Den røres ikke, og det du gjør nå, blir ikke lagret. Bruk «Eksporter» nederst for å ta vare på det du gjør.'
    }
    if (quizProgress.blocked === 'migration-failed') {
      return 'Fremdriften i nettleseren er fra en eldre versjon av siden og kunne ikke føres over trygt. Den røres ikke, og det du gjør nå, blir ikke lagret. Bruk «Eksporter» nederst for å ta vare på det du gjør.'
    }
    if (quizProgress.blocked === 'unreadable') {
      return 'Nettleseren lot ikke siden lese fremdriften. Den røres ikke, og det du gjør nå, blir ikke lagret. Last inn siden på nytt.'
    }
    if (quizProgress.readOnly) {
      return 'Fremdriften i nettleseren er lagret av en nyere versjon av siden. Den røres ikke, og det du gjør nå, blir ikke lagret.'
    }
    if (quizProgress.storageFailed) {
      return 'Nettleseren lar ikke siden lagre. Fremdriften gjelder bare til siden lukkes. Bruk «Eksporter» nederst for å ta vare på den.'
    }
    if (quizProgress.status === 'invalid') {
      return 'Den lagrede fremdriften kunne ikke leses, så den starter på nytt. Den gamle teksten er tatt vare på i nettleseren.'
    }
    if (quizProgress.status === 'repaired') {
      return 'Noen lagrede innføringer var ugyldige og er hoppet over. Resten av fremdriften er beholdt.'
    }
    return null
  })

  const LEGEND: StepState[] = ['passed', 'ready', 'ongoing', 'none', 'na', 'rep']
  const LEGEND_VALUE: Record<StepState, number> = {
    passed: 1,
    ready: 1,
    ongoing: 0.35,
    none: 0,
    na: 0,
    rep: 1,
  }
</script>

<div class="ov">
  <header class="head">
    <h1>{OV_PAGE.title}</h1>
    <p class="lead">{OV_PAGE.lead}</p>
    <a class="to-light" href="#/lyset">{OV_PAGE.toLight}</a>
  </header>

  {#if problems.length > 0}
    <details class="problems">
      <summary>{problems.length} feil i innholdet til Øv</summary>
      <ul>
        {#each problems as problem, i (i)}
          <li>{formatProblem(problem)}</li>
        {/each}
      </ul>
    </details>
  {/if}

  {#if storageNotice}
    <p class="notice" role="status">{storageNotice}</p>
  {/if}

  <section aria-labelledby="ov-progress">
    <h2 id="ov-progress">{OV_PAGE.progressHeading}</h2>
    <p class="legend">
      {#each LEGEND as state, i (state)}
        <span>
          <StepRing
            step={((i % 4) + 1) as 1 | 2 | 3 | 4}
            {state}
            value={LEGEND_VALUE[state]}
            size={18}
          />
          {OV_PAGE.legend[state]}
        </span>
      {/each}
    </p>

    {#each weeks as week (week.week)}
      <div class="week">
        <div class="week-head">
          <h3>{OV_PAGE.week(week.week)}</h3>
          <span>
            {week.open > 0 ? OV_PAGE.weekSummary(week.atStep3, week.open) : OV_PAGE.weekOutside}
          </span>
        </div>
        <ul>
          {#each week.rows as row (row.areaId)}
            <li class="row" class:grey={!row.open}>
              <span class="name">
                {row.name}
                {#if !row.open}
                  <small>{OV_PAGE.rowOutside}</small>
                {:else}
                  <small>{OV_PAGE.rowExam(examWeights.get(row.areaId) ?? 0)}</small>
                  {#if row.notDrawn}<small>{OV_PAGE.rowNotDrawn}</small>{/if}
                {/if}
              </span>
              <span
                class="rings"
                role={row.open ? 'img' : undefined}
                aria-label={!row.open
                  ? undefined
                  : OV_PAGE.ringsLabel(
                      row.statuses
                        .map(
                          (status) =>
                            `${status.step} ${STEP_NAMES[status.step]} ${PRACTICE_UI.stepState[status.state]}`,
                        )
                        .join(', '),
                    )}
              >
                {#if row.open}
                  {#each row.statuses as status (status.step)}
                    <StepRing step={status.step} state={status.state} value={status.value} />
                  {/each}
                {/if}
              </span>
              <span class="due">
                {#if row.today > 0}<strong>{row.today}</strong>
                  {OV_PAGE.rowTodayWord}{:else}{OV_PAGE.rowNone}{/if}
              </span>
              <span class="go">
                {#if row.open && row.next !== null}
                  <a href={formatPracticeLink(row.areaId, row.next)}>
                    {OV_PAGE.rowGo(row.started, row.next)}
                  </a>
                {:else if row.open}
                  <span class="muted small">{OV_PAGE.rowDone}</span>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      </div>
    {/each}

    {#if stairs.across.length > 0}
      <div class="week">
        <div class="week-head">
          <h3>{OV_PAGE.acrossHeading}</h3>
          <span>{OV_PAGE.acrossNote}</span>
        </div>
        <ul>
          <li class="row">
            <span class="name">
              {OV_PAGE.hubs(stairs.across.length)}
              <small>{OV_PAGE.hubsNote}</small>
            </span>
            <span class="rings"></span>
            <span class="due">
              {#if hubsToday > 0}<strong>{hubsToday}</strong>
                {OV_PAGE.rowTodayWord}{:else}{OV_PAGE.rowNone}{/if}
            </span>
            <span class="go"><a href={hubsHref}>{OV_PAGE.hubsGo}</a></span>
          </li>
        </ul>
      </div>
    {/if}
  </section>

  <!-- Planen ligger i Lyset. Det som ellers finnes av øving, er samlet her, lukket. -->
  <details class="more">
    <summary>{OV_PAGE.more}</summary>
    <ExamOverview />

    <section class="today" aria-labelledby="ov-today">
      <h2 id="ov-today" class="sr">{OV_PAGE.todayHeading}</h2>
      <div class="today-main">
        <p class="count">
          {#if plan.entries.length > 0}
            <strong>{OV_PAGE.todayCount(plan.entries.length)}</strong>
            <span>· {OV_PAGE.todayMinutes(minutesOf(plan.seconds))}</span>
            <span>· {OV_PAGE.todayWaiting(plan.waiting)}</span>
          {:else if frameUsed}
            <strong>{OV_PAGE.todayFrameUsed}</strong>
            <span>· {OV_PAGE.todayWaitingTomorrow(plan.waiting)}</span>
          {:else}
            <strong>{OV_PAGE.todayNone}</strong>
            <span>· {OV_PAGE.todayWaiting(plan.waiting)}</span>
          {/if}
        </p>
        {#if spent > 0}
          <p class="small">{OV_PAGE.todaySpent(spent, settings.minutesPerDay)}</p>
        {/if}
        <p class="muted small">{OV_PAGE.todayNote}</p>
      </div>
      {#if plan.entries.length > 0}
        <a class="btn primary big" href={todayHref}>{OV_PAGE.todayStart}</a>
      {:else if frameUsed}
        <a class="btn big" href={todayHref}>{OV_PAGE.todayExtra}</a>
      {/if}
      {#if catchUp > 1}
        <p class="catch">{OV_PAGE.catchUp(plan.waiting, settings.minutesPerDay, catchUp)}</p>
      {/if}
      <div class="frame">
        <span>
          {OV_PAGE.frame}:
          <span class="seg" role="group" aria-label={OV_PAGE.frameLabel}>
            {#each MINUTES_PER_DAY_CHOICES as minutes (minutes)}
              <button
                type="button"
                aria-pressed={settings.minutesPerDay === minutes}
                onclick={() => setMinutes(minutes)}
              >
                {minutes}
              </button>
            {/each}
          </span>
          {OV_PAGE.frameUnit}
        </span>
        {#if streak.goal > 0 && streak.days > 0}
          <span>{OV_PAGE.streak(streak.days)}</span>
        {/if}
      </div>
      <p class="next">
        {#if next}
          {OV_PAGE.next}
          <a href={formatPracticeLink(next.areaId, next.step)}>
            {OV_PAGE.nextLink(next.name, next.step)}
          </a>
          <span class="muted small">{OV_PAGE.nextWhy}</span>
        {:else}
          {OV_PAGE.allPassed}
        {/if}
      </p>
      {#if remindBackup}
        <p class="backup small" role="status">
          {OV_PAGE.backup(unsavedDays)}
          <button type="button" class="link" onclick={exportFile}>{OV_PAGE.backupNow}</button>
        </p>
      {/if}
    </section>

    <section aria-labelledby="ov-sets">
      <h2 id="ov-sets">{OV_PAGE.setsHeading}</h2>
      {#if setPlans.length === 0}
        <p class="muted">{OV_PAGE.setsNote}</p>
      {:else}
        <p class="muted small">
          {SET_UI.pageNote}
          {perPoint !== null ? SET_UI.perPoint(perPointText(perPoint)) : SET_UI.noFormat}
        </p>
        <ul class="sets">
          {#each setPlans as plan (plan.rule.id)}
            {@const results = progress.sets[plan.rule.id] ?? []}
            {@const last = results.at(-1)}
            {@const minutes = guideMinutes(plan.points, perPoint)}
            {@const going = setDraft?.setId === plan.rule.id}
            <li class="set">
              <div class="set-main">
                <h3>{plan.rule.name}</h3>
                <!-- Settet trekkes på nytt ved hvert forsøk: tallene gjelder det neste. Hver del
                   står for seg, så linjen ikke brytes midt i en del på smal skjerm. -->
                <p class="small meta">
                  {#if plan.keys.length > 0}
                    <span class="muted">{SET_UI.nextTry}</span>
                    <span>{SET_UI.count(plan.keys.length)}</span>
                    <span>· {SET_UI.points(formatPoints(plan.points))}</span>
                    {#if minutes !== null}<span>· {SET_UI.metaTime(minutes)}</span>{/if}
                    {#if plan.rule.targetPoints !== undefined}
                      <span class="muted">
                        ({SET_UI.target(formatPoints(plan.rule.targetPoints))})
                      </span>
                    {/if}
                  {:else}
                    <span class="muted">
                      {plan.available === 0 ? SET_UI.outside : SET_UI.none}
                    </span>
                  {/if}
                  {#if plan.resting > 0}
                    <span class="muted">· {SET_UI.resting(plan.resting)}</span>
                  {/if}
                </p>
                <p class="small results">
                  {#if last}
                    <span>{SET_UI.last}: <strong>{setResultText(last)}</strong></span>
                    {#if results.length > 1}
                      <span class="muted">
                        {SET_UI.earlier}:
                        {results
                          .slice(0, -1)
                          .reverse()
                          .map((entry) => setResultText(entry))
                          .join(' · ')}
                      </span>
                    {/if}
                  {:else}
                    <span class="muted">{SET_UI.never}</span>
                  {/if}
                </p>
                {#if plan.rule.weights}
                  <p class="muted small">
                    {SET_UI.weighted}
                    {#if plan.unweighted.length > 0}
                      {SET_UI.unweighted(
                        plan.unweighted.map((id) => areaNames.get(id) ?? id).join(', '),
                      )}
                    {/if}
                  </p>
                  <details class="about small">
                    <summary>{SET_UI.about}</summary>
                    <p>{plan.rule.weights.caveat}</p>
                    <p class="muted">{plan.rule.weights.source}</p>
                  </details>
                {/if}
              </div>
              <span class="go">
                {#if going}
                  <a class="btn primary" href={setHref(plan.rule.id)}>{SET_UI.resume}</a>
                {:else if plan.keys.length > 0}
                  <a class="btn" href={setHref(plan.rule.id)}>{SET_UI.start}</a>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </details>

  <section aria-labelledby="ov-settings">
    <h2 id="ov-settings">{OV_PAGE.settingsHeading}</h2>
    <div class="settings">
      <label>
        <span>{OV_PAGE.pensum}</span>
        <select
          value={settings.uptoWeek === null ? '' : String(settings.uptoWeek)}
          onchange={onPensum}
        >
          <option value="">{OV_PAGE.pensumAll}</option>
          {#each catalog.weeks as week (week)}
            <option value={String(week)}>{OV_PAGE.pensumUpTo(week)}</option>
          {/each}
        </select>
      </label>
      <label>
        <span>{OV_PAGE.frameSetting}</span>
        <select value={String(settings.minutesPerDay)} onchange={onNumber('minutesPerDay')}>
          {#each frameChoices as minutes (minutes)}
            <option value={String(minutes)}>{OV_PAGE.frameOption(minutes)}</option>
          {/each}
        </select>
      </label>
      <label>
        <span>{OV_PAGE.newCards}</span>
        <select value={String(settings.newPerDay)} onchange={onNumber('newPerDay')}>
          {#each NEW_PER_DAY_CHOICES as choice (choice)}
            <option value={String(choice)}>
              {choice === 0 ? OV_PAGE.newCardsNone : OV_PAGE.newCardsUpTo(choice)}
            </option>
          {/each}
        </select>
      </label>
      <label>
        <span>{OV_PAGE.streakGoal}</span>
        <select value={String(settings.dailyGoal)} onchange={onNumber('dailyGoal')}>
          {#each DAILY_GOAL_CHOICES as choice (choice)}
            <option value={String(choice)}>
              {choice === 0 ? OV_PAGE.streakGoalOff : OV_PAGE.streakGoalOption(choice)}
            </option>
          {/each}
        </select>
      </label>
      <label class="check" title={MASTERY_UI.toggleTitle}>
        <input
          type="checkbox"
          checked={settings.masteryOnMap}
          onchange={(event) =>
            quizProgress.setSettings({ masteryOnMap: event.currentTarget.checked })}
        />
        <span>{MASTERY_UI.toggle}</span>
      </label>
    </div>
    {#if settings.masteryOnMap}
      <p class="mastery-hint small muted">{MASTERY_UI.toggleHint}</p>
    {/if}
    <!-- Koblingen til ukevalget på kartet står alltid på sin egen linje. -->
    <details class="rules small">
      <summary>{OV_PAGE.streakRules(streak.goal)}</summary>
      <ul>
        {#each STREAK_RULES as rule (rule)}
          <li>{rule}</li>
        {/each}
      </ul>
    </details>
    <p class="week-link small muted">
      {#if settings.uptoWeek !== null}
        <a href={mapHrefForPensum(settings.uptoWeek)}>{OV_PAGE.mapLink}</a>
      {/if}
      {#if mapWeek && mapDiffers}
        <span>{OV_PAGE.mapDiffers(mapWeek.mode, mapWeek.week)}</span>
        {#if fromMap !== null}
          <button type="button" class="btn" onclick={() => setPensum(fromMap)}>
            {OV_PAGE.takeMap(fromMap)}
          </button>
        {/if}
      {/if}
    </p>
    <p class="small muted">
      {#if quizSync.snapshot.connected}
        {SYNC_UI.storageSynced(quizSync.snapshot.name ?? '')}
      {:else}
        {OV_PAGE.storage} <code>{PROGRESS_STORAGE_KEY}</code>{OV_PAGE.storageEnd}
      {/if}
      {settings.lastBackup
        ? OV_PAGE.lastBackup(shortDay(settings.lastBackup))
        : OV_PAGE.neverBackup}
    </p>
    <div class="io">
      <button type="button" class="btn" onclick={exportFile}>{OV_PAGE.exportButton}</button>
      <button type="button" class="btn" onclick={() => fileInput?.click()}>
        {OV_PAGE.importButton}
      </button>
      <input
        bind:this={fileInput}
        class="file"
        type="file"
        accept="application/json,.json"
        aria-label={OV_PAGE.importLabel}
        onchange={importFile}
      />
      {#if confirmReset && quizSync.snapshot.connected}
        <div
          class="reset-box"
          role="group"
          aria-labelledby="reset-heading"
          tabindex="-1"
          bind:this={resetBox}
        >
          <p class="strong" id="reset-heading">
            {SYNC_UI.resetHeading(quizSync.snapshot.name ?? '')}
          </p>
          <div class="reset-choice">
            <button
              type="button"
              class="btn"
              disabled={resetBusy}
              onclick={() => resetConnected(false)}
            >
              {SYNC_UI.resetLocal}
            </button>
            <p class="small muted">{SYNC_UI.resetLocalHelp(quizSync.snapshot.name ?? '')}</p>
          </div>
          <div class="reset-choice">
            <button
              type="button"
              class="btn danger"
              disabled={resetBusy}
              onclick={() => resetConnected(true)}
            >
              {SYNC_UI.resetEverywhere}
            </button>
            <p class="small muted">
              {SYNC_UI.resetEverywhereHelp(quizSync.snapshot.name ?? '')}
            </p>
          </div>
          <div>
            <button
              type="button"
              class="btn quiet"
              disabled={resetBusy}
              onclick={() => (confirmReset = false)}
            >
              {OV_PAGE.resetNo}
            </button>
          </div>
        </div>
      {:else if confirmReset}
        <span class="confirm">
          {OV_PAGE.resetConfirm}
          <button type="button" class="btn danger" onclick={reset}>{OV_PAGE.resetYes}</button>
          <button type="button" class="btn quiet" onclick={() => (confirmReset = false)}>
            {OV_PAGE.resetNo}
          </button>
        </span>
      {:else}
        <button type="button" class="btn quiet" onclick={() => (confirmReset = true)}>
          {OV_PAGE.resetButton}
        </button>
      {/if}
    </div>
    {#if message}
      <p class="message small" role="status">{message}</p>
    {/if}
    <p class="small muted draft">
      <span class="badge badge-draft">Utkast</span>
      {allDraft ? OV_PAGE.draftNote : OV_PAGE.draftNoteSome}
    </p>
  </section>

  <SyncPanel />
</div>

<style>
  .more {
    margin-top: var(--space-8);
    border-top: 1px solid var(--c-rule);
  }

  .more > summary {
    display: flex;
    align-items: center;
    min-height: 56px;
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .more > summary::after {
    content: '+';
    margin-left: auto;
  }

  .more[open] > summary::after {
    content: '−';
  }

  .to-light {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin-top: var(--space-4);
    padding: 0 var(--space-6);
    border-radius: var(--radius-full);
    background: var(--c-action);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
    text-decoration: none;
  }

  .ov {
    display: grid;
    /* minmax(0, …): ingenting i en rad (en lang <select>) kan gjøre siden bredere enn vinduet. */
    grid-template-columns: minmax(0, 1fr);
    gap: 1.75rem;
    max-width: 52rem;
    margin: 0 auto;
    padding: var(--space-6) 1.25rem var(--space-12);
  }

  h1 {
    margin: 0;
    font-weight: var(--weight-semibold);
    font-size: var(--fs-3xl);
    line-height: var(--lh-3xl);
    font-family: var(--font-atlas, serif);
  }

  h2 {
    margin: 0 0 var(--space-2);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-family: var(--font-atlas, serif);
  }

  .lead {
    max-width: 40rem;
    margin: var(--space-1-5) 0 0;
    color: var(--text-muted);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .muted {
    color: var(--text-muted);
  }

  .small {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .problems,
  .notice {
    margin: 0;
    padding: var(--space-1-5) var(--space-3);
    background: var(--problem-bg);
    color: var(--problem-text);
    border-radius: var(--radius-md);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .problems summary {
    cursor: pointer;
    font-weight: var(--weight-semibold);
  }

  /* ---------- i dag ---------- */

  .today {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2) var(--space-6);
    align-items: center;
    padding: var(--space-4) 0 var(--space-6);
    border-top: 1px solid var(--c-rule);
    border-bottom: 1px solid var(--c-rule);
  }

  .today > :not(.today-main, .btn) {
    grid-column: 1 / -1;
  }

  .today p {
    margin: 0;
  }

  .count {
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-family: var(--font-atlas, serif);
    /* Serifen er bredere enn systemfonten: unngå at ett ord blir stående alene. */
    text-wrap: balance;
  }

  /* Serifen finnes bare i vekt 600; strong ville ellers bedt om 900. */
  .count strong {
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
  }

  /* Under 18 px: grensesnittfonten, ikke serifen. */
  .count span {
    color: var(--text-muted);
    font-family: var(--font-ui);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .catch {
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .frame {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5) var(--space-6);
    color: var(--text-muted);
  }

  .seg {
    display: inline-flex;
    margin: 0 var(--space-1);
    vertical-align: middle;
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    overflow: hidden;
  }

  .seg button {
    min-width: 2.6rem;
    min-height: 2rem;
    padding: var(--space-1) var(--space-2);
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    cursor: pointer;
  }

  .seg button[aria-pressed='true'] {
    background: var(--c-action);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
  }

  .next a {
    font-weight: var(--weight-semibold);
  }

  .backup {
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-1-5) var(--space-3);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    background: var(--paper-solid);
    color: var(--ink);
    font: inherit;
    font-weight: var(--weight-semibold);
    text-decoration: none;
    cursor: pointer;
  }

  .btn:hover:not(:disabled) {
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

  .btn.big {
    padding: var(--space-3) 1.3rem;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    border-radius: var(--radius-md);
  }

  .btn.quiet {
    background: transparent;
  }

  .btn.danger {
    border-color: var(--problem-border);
    color: var(--problem-text);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: var(--weight-semibold);
    text-decoration: underline;
    cursor: pointer;
  }

  /* ---------- fremgang ---------- */

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin: 0 0 var(--space-4);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .legend > span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
  }

  .week {
    margin-bottom: 1.25rem;
  }

  .week-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-4);
    padding-bottom: var(--space-1);
    border-bottom: 1px solid var(--c-rule);
  }

  /* Etiketten over en gruppe: små versaler, nedtonet (som i panelet). */
  .week-head h3 {
    margin: 0;
    color: var(--c-text-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
  }

  .week-head span {
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .week ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 5.5rem 11rem;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    min-height: 3.2rem;
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--border);
  }

  .row.grey {
    color: var(--text-muted);
  }

  .row.grey .rings {
    opacity: 0.5;
  }

  .name {
    font-weight: var(--weight-semibold);
  }

  .name small {
    display: block;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-regular);
  }

  .rings {
    display: inline-flex;
    gap: var(--space-2);
  }

  .due {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .due strong {
    color: var(--text);
  }

  .go {
    text-align: right;
  }

  .go a {
    display: inline-flex;
    align-items: center;
    min-height: 2.25rem;
  }

  /* ---------- eksamenssett ---------- */

  .sets {
    display: grid;
    gap: 0;
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .set {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-1) var(--space-4);
    align-items: start;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--border);
  }

  .set-main {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
  }

  .set h3 {
    margin: 0;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .set p {
    margin: 0;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-1);
  }

  .meta > span {
    white-space: nowrap;
  }

  .results {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-0-5) var(--space-2);
  }

  .about summary {
    color: var(--text-muted);
    cursor: pointer;
  }

  .about p {
    margin: var(--space-1) 0 0;
  }

  /* ---------- innstillinger ---------- */

  .settings {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-3) 1.25rem;
  }

  .settings label {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .settings label.check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    align-self: end;
    min-height: 2.25rem;
    color: var(--text);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    cursor: pointer;
  }

  .settings label.check input {
    width: 1.1rem;
    height: 1.1rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .settings select {
    min-width: 0;
    max-width: 100%;
    min-height: 2.25rem;
    padding: var(--space-1) var(--space-8) var(--space-1) var(--space-2);
    background-color: var(--surface);
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
    color: var(--text);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .mastery-hint {
    margin: var(--space-1) 0 0;
  }

  .week-link {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    min-height: 1.9rem;
    margin: var(--space-2) 0;
  }

  .rules {
    margin: var(--space-2) 0 0;
    color: var(--text-muted);
  }

  .rules summary {
    cursor: pointer;
  }

  .rules ul {
    margin: var(--space-1) 0 0;
    padding-left: 1.2rem;
  }

  .io {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-1-5) 0;
  }

  .file {
    display: none;
  }

  .confirm {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
  }

  .reset-box {
    flex-basis: 100%;
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
    padding: var(--space-4);
    border: 1px solid var(--problem-border);
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .reset-box:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .reset-box p {
    margin: 0;
  }

  .reset-box .strong {
    font-weight: var(--weight-semibold);
  }

  .reset-choice {
    display: grid;
    justify-items: start;
    gap: var(--space-1);
  }

  /* Som ellers i designsystemet: en avslått knapp er tydelig avslått. */
  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .message {
    margin: var(--space-1-5) 0;
  }

  .draft .badge {
    margin-right: var(--space-1);
  }

  @media (max-width: 40rem) {
    .ov {
      gap: 1.25rem;
      padding: var(--space-3) var(--space-4) 2.5rem;
    }

    h1 {
      font-size: var(--fs-2xl);
      line-height: var(--lh-2xl);
    }

    .today {
      grid-template-columns: minmax(0, 1fr);
    }

    .today > * {
      grid-column: 1 / -1;
    }

    .btn.big {
      width: 100%;
      min-height: 48px;
    }

    .set {
      grid-template-columns: minmax(0, 1fr);
    }

    /* Ikke temaradens rutenett (`.go { grid-area: go }` under): da fikk kortet tre kolonner. */
    .set .go {
      grid-area: auto;
      text-align: left;
    }

    .go a {
      min-height: 44px;
    }

    .seg button,
    .btn {
      min-height: 44px;
    }

    /* Hver temarad er to linjer: navnet og «Fortsett» øverst, ringene og antallet under. */
    .row {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'name go'
        'rings due';
      gap: var(--space-1-5) var(--space-3);
    }

    .name {
      grid-area: name;
    }

    .rings {
      grid-area: rings;
    }

    .due {
      grid-area: due;
      text-align: right;
    }

    .go {
      grid-area: go;
    }

    .go a {
      min-height: 44px;
    }
  }
</style>
