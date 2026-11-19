<!--
  Oversikten i «Øv»: dagens mål og rekke, «Hvor står jeg?» med svakeste område først,
  milepæler, og innstillinger med sikkerhetskopi.

  Alt regnes ut av studentens egne resultater (src/quiz/mastery.ts og progress.ts).
  Ingenting her er pynt: ingen lyder, ingen animasjoner, og alt kan slås av og nullstilles.
-->
<script lang="ts">
  import { activePathways, type Graph } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import { formatRoute, type QuizTab } from '../../store/route'
  import { areasUpTo, type Catalog, inScope, pathwaysOfArea } from '../catalog'
  import { mapQuiz } from '../mapQuiz.svelte'
  import { mapRound } from '../mapquiz'
  import {
    LEVEL_LABELS,
    type Mastery,
    masteryExplanation,
    masteryOf,
    milestonesOf,
    type Part,
    PART_LABELS,
    weakestPart,
  } from '../mastery'
  import {
    DAILY_GOAL_CHOICES,
    dayKey,
    NEW_PER_DAY_CHOICES,
    PROGRESS_STORAGE_KEY,
    streakOf,
  } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import { formatPercent } from '../scoring'
  import { planSession } from '../scheduler'

  interface Props {
    graph: Graph
    catalog: Catalog
  }

  let { graph, catalog }: Props = $props()

  const PART_TABS: Record<Part, QuizTab> = {
    explain: 'forklar',
    regulation: 'regulering',
    hubs: 'knutepunkter',
    cards: 'kort',
  }

  const progress = $derived(quizProgress.current)
  const settings = $derived(progress.settings)
  const results = $derived(progress.results)
  const now = new Date()

  /* ---------- i dag ---------- */

  const streak = $derived(streakOf(progress, now))
  const goalFraction = $derived(streak.goal > 0 ? Math.min(1, streak.today / streak.goal) : 0)

  const session = $derived(
    planSession(
      catalog.cards.filter((card) => inScope(settings, card.week, [card.area.id])),
      progress.cards,
      now,
      settings.newPerDay,
      progress.days[dayKey(now)]?.newCards ?? 0,
    ),
  )

  const STREAK_RULE =
    'Rekken teller dager på rad der dagsmålet er nådd. Én dag uten nådd mål bryter den ikke, så lenge målet ble nådd dagen før. To slike dager på rad bryter den. Den tilgitte dagen telles ikke med.'

  /* ---------- hvor står jeg ---------- */

  interface Row {
    id: string
    name: string
    week: number
    mastery: Mastery
    pathways: { id: string; name: string; mastery: Mastery }[]
  }

  const rows = $derived.by((): Row[] => {
    const list = areasUpTo(catalog.index, settings.uptoWeek).map((area, order) => {
      const own = catalog.items.filter(
        (item) =>
          item.areaIds.includes(area.id) &&
          (settings.uptoWeek === null || item.week <= settings.uptoWeek),
      )
      return {
        order,
        row: {
          id: area.id,
          name: area.name.nb,
          week: area.moduleWeek,
          mastery: masteryOf(own, results),
          pathways: pathwaysOfArea(graph, area).map((pathway) => ({
            id: pathway.id,
            name: pathway.name.nb,
            mastery: masteryOf(
              own.filter((item) => item.pathwayIds.includes(pathway.id)),
              results,
            ),
          })),
        },
      }
    })
    // Svakest først. Like svake står i den rekkefølgen stoffet foreleses.
    return list
      .sort((a, b) => a.row.mastery.value - b.row.mastery.value || a.order - b.order)
      .map(({ row }) => row)
  })

  const weekRows = $derived(
    catalog.weeks
      .filter((week) => settings.uptoWeek === null || week <= settings.uptoWeek)
      .map((week) => ({
        week,
        mastery: masteryOf(
          catalog.items.filter((item) => item.week === week),
          results,
        ),
      })),
  )

  function practise(row: Row): void {
    quizProgress.setSettings({ area: row.id })
    const part = weakestPart(row.mastery) ?? 'explain'
    window.location.hash = formatRoute({ view: 'quiz', tab: PART_TABS[part] })
  }

  /* ---------- milepæler ---------- */

  const milestones = $derived(
    milestonesOf(
      catalog.items,
      catalog.index.areas.map((area) => ({ id: area.id, name: area.name.nb })),
      results,
    ),
  )
  const reachedCount = $derived(milestones.filter((milestone) => milestone.reached).length)

  function formatDay(day: string): string {
    const [year, month, date] = day.split('-')
    return `${Number(date)}.${Number(month)}.${year}`
  }

  /* ---------- kartquiz ---------- */

  const mapPrompts = $derived(
    catalog.mapPrompts.filter(
      (prompt) =>
        prompt.week === undefined || settings.uptoWeek === null || prompt.week <= settings.uptoWeek,
    ),
  )
  const hasMap = $derived(activePathways(graph).length > 0 && mapPrompts.length > 0)

  function startMapQuiz(mode: 'find' | 'name'): void {
    const round = mapRound(
      mapPrompts.filter((prompt) => prompt.mode === mode),
      Date.now(),
    )
    mapQuiz.start(mode, round.slice(0, 15))
    app.select(null)
    app.showMap()
  }

  /* ---------- innstillinger og sikkerhetskopi ---------- */

  let message = $state<string | null>(null)
  let confirmReset = $state(false)
  let fileInput = $state<HTMLInputElement>()

  function setGoal(event: Event): void {
    quizProgress.setSettings({
      dailyGoal: Number((event.currentTarget as HTMLSelectElement).value),
    })
  }

  function setNewPerDay(event: Event): void {
    quizProgress.setSettings({
      newPerDay: Number((event.currentTarget as HTMLSelectElement).value),
    })
  }

  function exportFile(): void {
    const text = quizProgress.exportText()
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `metabolismekart-ov-${dayKey(new Date())}.json`
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    message = 'Fremdriften er lagret som en fil. Ta vare på den som sikkerhetskopi.'
  }

  async function importFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      message = quizProgress.importText(await file.text()).message
    } catch {
      message = 'Filen kunne ikke leses.'
    }
  }

  function reset(): void {
    quizProgress.reset()
    confirmReset = false
    message = 'All fremdrift i Øv er slettet.'
  }

  const tried = $derived(Object.keys(results).length)
</script>

<div class="overview">
  <section class="ov-panel today" aria-label="I dag">
    <div class="goal">
      <h2 class="ov-h2">I dag</h2>
      {#if streak.goal > 0}
        <p class="big">
          <strong>{streak.today}</strong> av {streak.goal} besvarelser
          {#if streak.metToday}<span class="ov-chip met">dagsmålet er nådd</span>{/if}
        </p>
        <div
          class="ov-bar"
          class:done={streak.metToday}
          role="progressbar"
          aria-label="Dagsmål"
          aria-valuemin="0"
          aria-valuemax={streak.goal}
          aria-valuenow={Math.min(streak.today, streak.goal)}
        >
          <span style:width="{goalFraction * 100}%"></span>
        </div>
        <p class="ov-small ov-muted streak" title={STREAK_RULE}>
          Rekke: <strong>{streak.days}</strong>
          {streak.days === 1 ? 'dag' : 'dager'} med nådd dagsmål.
          {#if streak.onGrace}
            Målet ble ikke nådd i går. Rekken står hvis du når det i dag.
          {/if}
          <span class="rule">Én glipp tilgis når målet ble nådd dagen før.</span>
        </p>
      {:else}
        <p class="big"><strong>{streak.today}</strong> besvarelser</p>
        <p class="ov-small ov-muted">
          Dagsmål og rekke er slått av. De kan slås på nederst på siden.
        </p>
      {/if}
    </div>
    <div class="session">
      <h2 class="ov-h2">Dagens økt med kort</h2>
      <p>
        <strong>{session.due.length}</strong> til repetisjon og
        <strong>{session.fresh.length}</strong> nye.
      </p>
      <div class="ov-actions">
        <a class="ov-btn primary" href={formatRoute({ view: 'quiz', tab: 'kort' })}>
          {session.due.length + session.fresh.length > 0 ? 'Start dagens økt' : 'Åpne kortene'}
        </a>
        <a class="ov-btn" href={formatRoute({ view: 'quiz', tab: 'forklar' })}>Forklar kort</a>
      </div>
    </div>
  </section>

  <section class="where" aria-label="Hvor står jeg?">
    <header class="section-head">
      <h2 class="ov-h2">Hvor står jeg?</h2>
      <p class="ov-small ov-muted">
        Svakeste område står først. Hold pekeren over et nivå for å se hvordan det er regnet ut.
      </p>
    </header>

    {#if tried === 0}
      <p class="ov-panel ov-small start-hint">
        Ingen resultater ennå. Begynn med et område under, eller med
        <a href={formatRoute({ view: 'quiz', tab: 'forklar' })}>
          spørsmålene som er stilt flere ganger på eksamen
        </a>.
      </p>
    {/if}

    <ul class="areas">
      {#each rows as row (row.id)}
        <li class="ov-panel area">
          <div class="area-main">
            <div class="area-name">
              <strong>{row.name}</strong>
              <span class="ov-muted ov-small">moduluke {row.week}</span>
            </div>
            <div class="level" title={masteryExplanation(row.mastery)}>
              <span class="segments level-{row.mastery.level}" aria-hidden="true">
                {#each [1, 2, 3, 4] as step (step)}
                  <span class:on={row.mastery.level >= step}></span>
                {/each}
              </span>
              <span class="level-text">
                {LEVEL_LABELS[row.mastery.level]}
                <span class="ov-muted">· {formatPercent(row.mastery.value)}</span>
              </span>
            </div>
            <button type="button" class="ov-btn" onclick={() => practise(row)}>Øv på dette</button>
          </div>
          <details>
            <summary>
              {row.mastery.tried} av {row.mastery.items} oppgaver og kort prøvd
            </summary>
            <dl class="parts">
              {#each row.mastery.parts as part (part.part)}
                <div>
                  <dt>{PART_LABELS[part.part]}</dt>
                  <dd>
                    {formatPercent(part.value)}
                    <span class="ov-muted">({part.tried} av {part.items} prøvd)</span>
                  </dd>
                </div>
              {/each}
            </dl>
            <table class="pathways">
              <caption>Per vei</caption>
              <tbody>
                {#each row.pathways as pathway (pathway.id)}
                  <tr title={masteryExplanation(pathway.mastery)}>
                    <th scope="row">
                      <a href={formatRoute({ view: 'sheet', pathway: pathway.id })}>
                        {pathway.name}
                      </a>
                    </th>
                    <td>{LEVEL_LABELS[pathway.mastery.level]}</td>
                    <td class="num">{formatPercent(pathway.mastery.value)}</td>
                    <td class="num ov-muted">{pathway.mastery.tried}/{pathway.mastery.items}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </details>
        </li>
      {/each}
    </ul>

    <div class="weeks">
      {#each weekRows as entry (entry.week)}
        <p class="ov-panel week" title={masteryExplanation(entry.mastery)}>
          <span class="ov-muted ov-small">Moduluke {entry.week}</span>
          <strong>{formatPercent(entry.mastery.value)}</strong>
          <span class="ov-small">{LEVEL_LABELS[entry.mastery.level]}</span>
        </p>
      {/each}
    </div>

    <details class="formula ov-small">
      <summary>Slik regnes mestringen ut</summary>
      <p>
        En oppgave teller snittet av de tre siste forsøkene dine (andel riktig), og 0 når den ikke
        er prøvd. Hver del («Forklar kort», «Hva skjer når», «Knutepunkter» og «Kort») er snittet av
        oppgavene sine, og mestringen er snittet av delene. Delene teller likt, så de mange kortene
        ikke overdøver spørsmålene. Nivåene er: ikke begynt, begynt (prøvd noe), på vei (fra 40 %),
        god (fra 70 %) og sikker (fra 90 %). Kartquizen er ikke med i tallet.
      </p>
    </details>
  </section>

  {#if hasMap}
    <section class="ov-panel" aria-label="Kartquiz">
      <h2 class="ov-h2">Kartquiz</h2>
      <p class="ov-small">
        Øv på hvor ting ligger. Quizen går på selve kartet, med navnene skjult. En runde er 15
        oppgaver.
      </p>
      <div class="ov-actions">
        <button type="button" class="ov-btn" onclick={() => startMapQuiz('find')}>
          Finn på kartet
        </button>
        <button type="button" class="ov-btn" onclick={() => startMapQuiz('name')}>
          Hva heter det markerte?
        </button>
      </div>
    </section>
  {/if}

  <section aria-label="Milepæler">
    <header class="section-head">
      <h2 class="ov-h2">Milepæler</h2>
      <p class="ov-small ov-muted">{reachedCount} av {milestones.length} nådd.</p>
    </header>
    <ul class="milestones">
      {#each milestones as milestone (milestone.id)}
        {@const date = progress.milestones[milestone.id]}
        <li class:reached={milestone.reached}>
          <span class="tick" aria-hidden="true">{milestone.reached ? '✓' : ''}</span>
          <span class="ms-text">
            {milestone.text}
            {#if milestone.reached && date}
              <span class="ov-muted">(nådd {formatDay(date)})</span>
            {/if}
          </span>
          <span class="ms-count">{milestone.done} av {milestone.total}</span>
        </li>
      {/each}
    </ul>
  </section>

  <section class="ov-panel settings" aria-label="Innstillinger og sikkerhetskopi">
    <h2 class="ov-h2">Innstillinger og sikkerhetskopi</h2>
    <div class="fields">
      <label>
        <span>Dagsmål</span>
        <select value={String(settings.dailyGoal)} onchange={setGoal}>
          {#each DAILY_GOAL_CHOICES as choice (choice)}
            <option value={String(choice)}>
              {choice === 0 ? 'Av (ingen rekke)' : `${choice} besvarelser per dag`}
            </option>
          {/each}
        </select>
      </label>
      <label>
        <span>Nye kort</span>
        <select value={String(settings.newPerDay)} onchange={setNewPerDay}>
          {#each NEW_PER_DAY_CHOICES as choice (choice)}
            <option value={String(choice)}>
              {choice === 0 ? 'Ingen nye' : `Høyst ${choice} per dag`}
            </option>
          {/each}
        </select>
      </label>
    </div>
    <p class="ov-small ov-muted">
      En besvarelse er ett spørsmål, én reguleringsoppgave, ett knutepunkt eller ett kort.
      Fremdriften lagres bare i denne nettleseren (nøkkelen
      <code>{PROGRESS_STORAGE_KEY}</code>). Eksporter den for å ta sikkerhetskopi eller flytte den
      til en annen maskin.
    </p>
    <div class="ov-actions">
      <button type="button" class="ov-btn" onclick={exportFile}>Eksporter</button>
      <button type="button" class="ov-btn" onclick={() => fileInput?.click()}>Importer</button>
      <input
        bind:this={fileInput}
        class="file"
        type="file"
        accept="application/json,.json"
        aria-label="Importer fremdrift fra fil"
        onchange={importFile}
      />
      {#if confirmReset}
        <span class="confirm">
          Slette all fremdrift i Øv?
          <button type="button" class="ov-btn danger" onclick={reset}>Ja, slett</button>
          <button type="button" class="ov-btn quiet" onclick={() => (confirmReset = false)}>
            Avbryt
          </button>
        </span>
      {:else}
        <button type="button" class="ov-btn quiet" onclick={() => (confirmReset = true)}>
          Nullstill
        </button>
      {/if}
    </div>
    {#if message}
      <p class="message ov-small" role="status">{message}</p>
    {/if}
  </section>
</div>

<style>
  .overview {
    display: grid;
    gap: 1.25rem;
    max-width: 60rem;
    width: 100%;
    margin: 0 auto;
  }

  .today {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 1rem 2rem;
  }

  .today p {
    margin: 0 0 0.5rem;
  }

  .big {
    font-size: 1.1rem;
  }

  .big strong {
    font-size: 1.5rem;
    font-variant-numeric: tabular-nums;
  }

  .met {
    margin-left: 0.4rem;
    background: var(--checked-bg);
    border-color: var(--checked-border);
    color: var(--checked-text);
  }

  .streak {
    margin-top: 0.5rem !important;
    cursor: help;
  }

  .rule {
    display: block;
  }

  .session {
    padding-left: 2rem;
    border-left: 1px solid var(--border);
  }

  .section-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.2rem 1rem;
    margin-bottom: 0.5rem;
  }

  .section-head h2,
  .section-head p {
    margin: 0;
  }

  .start-hint {
    margin: 0 0 0.5rem;
  }

  .areas {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .area {
    padding: 0.7rem 0.9rem;
  }

  .area-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(11rem, auto) auto;
    align-items: center;
    gap: 0.4rem 1rem;
  }

  .area-name {
    display: grid;
  }

  .level {
    display: grid;
    gap: 0.25rem;
    cursor: help;
  }

  .segments {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 3px;
    width: 9rem;
    max-width: 100%;
  }

  .segments span {
    height: 0.45rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 2px;
  }

  .segments span.on {
    background: var(--accent);
    border-color: var(--accent);
  }

  .segments.level-4 span.on {
    background: var(--checked-text);
    border-color: var(--checked-text);
  }

  .level-text {
    font-size: 0.9rem;
  }

  .area details {
    margin-top: 0.4rem;
    font-size: 0.9rem;
  }

  .area summary {
    cursor: pointer;
    color: var(--text-muted);
  }

  .parts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.3rem 1rem;
    margin: 0.5rem 0;
  }

  .parts div {
    display: grid;
  }

  .parts dt {
    font-weight: 600;
  }

  .parts dd {
    margin: 0;
  }

  .pathways {
    width: 100%;
    border-collapse: collapse;
  }

  .pathways caption {
    padding: 0.3rem 0 0.2rem;
    text-align: left;
    font-weight: 600;
  }

  .pathways th,
  .pathways td {
    padding: 0.2rem 0.5rem 0.2rem 0;
    border-top: 1px solid var(--border);
    text-align: left;
    font-weight: 400;
  }

  .pathways .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .weeks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .week {
    display: inline-flex;
    align-items: baseline;
    gap: 0.5rem;
    margin: 0;
    padding: 0.4rem 0.8rem;
    cursor: help;
  }

  .formula {
    margin-top: 0.5rem;
    color: var(--text-muted);
  }

  .formula summary {
    cursor: pointer;
  }

  .formula p {
    margin: 0.4rem 0 0;
    max-width: 46rem;
  }

  .milestones {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .milestones li {
    display: grid;
    grid-template-columns: 1.2rem minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 0.5rem;
    padding: 0.45rem 0.8rem;
    font-size: 0.92rem;
  }

  .milestones li + li {
    border-top: 1px solid var(--border);
  }

  .tick {
    color: var(--checked-text);
    font-weight: 700;
  }

  .ms-count {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .reached .ms-count {
    color: var(--checked-text);
    font-weight: 600;
  }

  .settings p {
    margin: 0.6rem 0;
    max-width: 46rem;
  }

  .fields {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
  }

  .fields label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .fields select {
    padding: 0.3rem 0.5rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text);
  }

  code {
    font-family: var(--font-mono);
    font-size: 0.85em;
  }

  .file {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .confirm {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  :global(.ov-btn.danger) {
    background: var(--problem-bg);
    border-color: var(--problem-border);
    color: var(--problem-text);
  }

  .message {
    margin: 0.6rem 0 0 !important;
  }

  @media (max-width: 44rem) {
    .today {
      grid-template-columns: minmax(0, 1fr);
    }

    .session {
      padding: 0.9rem 0 0;
      border-left: 0;
      border-top: 1px solid var(--border);
    }

    .area-main {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .area-name {
      grid-column: 1 / -1;
    }
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .fields select {
      min-height: 44px;
    }
  }
</style>
