<!--
  Oversikten i «Øv»: dagens mål og rekke, innstillinger med sikkerhetskopi, «Hvor står
  jeg?» med svakeste påbegynte område først, kartquiz og milepæler.

  Alt regnes ut av studentens egne resultater (src/quiz/mastery.ts og progress.ts).
  Ingenting her er pynt: ingen lyder, ingen animasjoner, og alt kan slås av og nullstilles.

  Reglene (rekken, mestringen) står som synlig tekst bak «Slik …», aldri bare som
  svevetekst: den når verken berøringsskjerm eller tastatur.
-->
<script lang="ts">
  import { activePathways, type Graph } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import { formatRoute, type QuizTab } from '../../store/route'
  import { inPensum } from '../areas'
  import { areasUpTo, type Catalog, inScope, pathwaysOfArea } from '../catalog'
  import { mapQuiz } from '../mapQuiz.svelte'
  import { mapRound } from '../mapquiz'
  import {
    LEVEL_LABELS,
    type Mastery,
    MASTERY_RULES,
    masteryOf,
    milestonesOf,
    type Part,
    partLabel,
    weakestPart,
  } from '../mastery'
  import {
    BACKUP_REMINDER_DAYS,
    DAILY_GOAL_CHOICES,
    dayKey,
    NEW_PER_DAY_CHOICES,
    practiceDaysSinceBackup,
    PROGRESS_STORAGE_KEY,
    STREAK_RULES,
    streakOf,
  } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import { formatPercent } from '../scoring'
  import { formatInterval, planSession, upcoming } from '../scheduler'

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

  /** Kortene i utvalget som forfaller senere: økten kan være tom uten at man er ferdig. */
  const waiting = $derived(
    upcoming(
      catalog.cards
        .filter((card) => inScope(settings, card.week, [card.area.id]))
        .map((card) => card.id),
      progress.cards,
      now,
    ),
  )

  /** Tilstandene til kortene og tidspunktet: mestringen regner et kort som lært eller forfalt. */
  const cardContext = $derived({ states: progress.cards, now })

  /* ---------- hvor står jeg ---------- */

  interface Row {
    id: string
    name: string
    week: number
    /**
     * Området foreleses etter pensumvalget, men noen trinn i det er forelest før (de
     * viser til en tidligere forelesning). Bare de oppgavene er med.
     */
    early: boolean
    mastery: Mastery
    pathways: { id: string; name: string; mastery: Mastery }[]
  }

  const rows = $derived.by((): Row[] => {
    const list = areasUpTo(catalog, settings.uptoWeek).map((area, order) => {
      const own = catalog.items.filter(
        (item) => item.areaIds.includes(area.id) && inPensum(item.week, settings.uptoWeek),
      )
      return {
        order,
        row: {
          id: area.id,
          name: area.name.nb,
          week: area.moduleWeek,
          early: !inPensum(area.moduleWeek, settings.uptoWeek),
          mastery: masteryOf(own, results, cardContext),
          pathways: pathwaysOfArea(graph, area).map((pathway) => ({
            id: pathway.id,
            name: pathway.name.nb,
            mastery: masteryOf(
              own.filter((item) => item.pathwayIds.includes(pathway.id)),
              results,
              cardContext,
            ),
          })),
        },
      }
    })
    // Påbegynte områder først, svakest øverst: det er der det lønner seg å øve. Områder
    // som ikke er begynt, står sist, i den rekkefølgen stoffet foreleses.
    const begun = (entry: (typeof list)[number]): number => (entry.row.mastery.tried > 0 ? 0 : 1)
    return list
      .sort(
        (a, b) =>
          begun(a) - begun(b) || a.row.mastery.value - b.row.mastery.value || a.order - b.order,
      )
      .map(({ row }) => row)
  })

  /** «moduluke 15», med et tillegg når bare det som er forelest tidligere, er med. */
  function weekText(row: Row): string {
    const own = `moduluke ${row.week}`
    return row.early && settings.uptoWeek !== null
      ? `${own} · her bare det som er forelest til og med moduluke ${settings.uptoWeek}`
      : own
  }

  const weekRows = $derived(
    catalog.weeks
      .filter((week) => inPensum(week, settings.uptoWeek))
      .map((week) => ({
        week,
        mastery: masteryOf(
          catalog.items.filter((item) => item.week === week),
          results,
          cardContext,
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
  /** Så mange åpne milepæler vises uten å folde ut listen. */
  const NEXT_MILESTONES = 3
  // De åpne milepælene som er nærmest, først. Like nære står i listens rekkefølge.
  const nextMilestones = $derived(
    milestones
      .map((milestone, order) => ({ milestone, order }))
      .filter(({ milestone }) => !milestone.reached)
      .sort(
        (a, b) =>
          b.milestone.done / b.milestone.total - a.milestone.done / a.milestone.total ||
          a.order - b.order,
      )
      .slice(0, NEXT_MILESTONES)
      .map(({ milestone }) => milestone),
  )

  function formatDay(day: string): string {
    const [year, month, date] = day.split('-')
    return `${Number(date)}.${Number(month)}.${year}`
  }

  /* ---------- kartquiz ---------- */

  const mapPrompts = $derived(
    catalog.mapPrompts.filter(
      (prompt) => prompt.week === undefined || inPensum(prompt.week, settings.uptoWeek),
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
    message = 'Fremdriften er lagret som en fil. Ta vare på den som sikkerhetskopi.'
  }

  async function importFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const text = await file.text()
      // Kvitteringen før import erstatter fremdriften (SPEC 5.6).
      const preview = quizProgress.previewImport(text)
      if (!preview.ok) {
        message = preview.message
        return
      }
      if (!window.confirm(preview.message)) {
        message = 'Importen er avbrutt. Ingenting er endret.'
        return
      }
      message = quizProgress.importText(text).message
    } catch {
      message = 'Filen kunne ikke leses.'
    }
  }

  function reset(): void {
    confirmReset = false
    message = quizProgress.reset().message
  }

  const tried = $derived(Object.keys(results).length)

  // Fremdriften ligger bare i denne nettleseren. Etter en uke med øving minner siden om det.
  const unsavedDays = $derived(practiceDaysSinceBackup(progress))
  const remindBackup = $derived(unsavedDays >= BACKUP_REMINDER_DAYS)
  let settingsBox = $state<HTMLDetailsElement>()

  function openSettings(): void {
    if (!settingsBox) return
    settingsBox.open = true
    settingsBox.scrollIntoView({ block: 'nearest' })
  }
</script>

<div class="overview">
  <section class="ov-panel today" aria-label="I dag">
    <div class="goal">
      <h2 class="ov-h2">I dag</h2>
      {#if streak.goal > 0}
        <p class="big">
          <strong>{streak.today}</strong> av {streak.goal} oppgaver og kort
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
        <p class="ov-small ov-muted streak">
          Rekke: <strong>{streak.days}</strong>
          {streak.days === 1 ? 'dag' : 'dager'} med nådd dagsmål.
          {#if streak.onGrace}
            Målet ble ikke nådd i går. Rekken står hvis du når det i dag.
          {/if}
        </p>
        <details class="ov-more">
          <summary>Slik fungerer dagsmålet og rekken</summary>
          <ul>
            <li>
              Dagsmålet teller alt du svarer på: spørsmål, reguleringsoppgaver, knutepunkter, kort
              og kartquiz. Samme oppgave eller kort teller én gang per dag.
            </li>
            {#each STREAK_RULES as rule (rule)}
              <li>{rule}</li>
            {/each}
          </ul>
        </details>
      {:else}
        <p class="big"><strong>{streak.today}</strong> oppgaver og kort</p>
        <p class="ov-small ov-muted">
          Dagsmål og rekke er slått av. De kan slås på under «Innstillinger og sikkerhetskopi».
        </p>
      {/if}
    </div>
    <div class="session">
      <h2 class="ov-h2">Dagens økt med kort</h2>
      <p>
        <strong>{session.due.length}</strong> til repetisjon og
        <strong>{session.fresh.length}</strong> nye.
        {#if waiting.today > 0 && waiting.first}
          <span class="ov-muted">
            {waiting.today} forfaller senere i dag, det første om {formatInterval(
              now,
              waiting.first,
            )}.
          </span>
        {/if}
      </p>
      <div class="ov-actions">
        <a class="ov-btn primary" href={formatRoute({ view: 'quiz', tab: 'kort' })}>
          {session.due.length + session.fresh.length > 0 ? 'Start dagens økt' : 'Åpne kortene'}
        </a>
        <a class="ov-btn" href={formatRoute({ view: 'quiz', tab: 'forklar' })}>Forklar kort</a>
      </div>
      <p class="ov-small ov-muted how">
        Slik bruker du Øv: ta dagens økt med kort, og deretter minst ett spørsmål i «Forklar kort».
        Eksamen er fritekst, så det er spørsmålene som likner mest.
      </p>
    </div>
    {#if remindBackup}
      <p class="backup ov-small" role="status">
        Du har øvd {unsavedDays} dager uten sikkerhetskopi. Fremdriften ligger bare i denne nettleseren.
        <button type="button" class="ov-link" onclick={exportFile}>Eksporter nå</button>
        <span class="ov-muted">eller</span>
        <button type="button" class="ov-link" onclick={openSettings}>se innstillingene</button>.
      </p>
    {/if}
  </section>

  <details
    class="ov-panel settings"
    aria-label="Innstillinger og sikkerhetskopi"
    bind:this={settingsBox}
  >
    <summary>
      <span class="ov-h2">Innstillinger og sikkerhetskopi</span>
      <span class="ov-muted ov-small">
        {settings.dailyGoal === 0 ? 'ingen dagsmål' : `dagsmål ${settings.dailyGoal}`} ·
        {settings.newPerDay === 0 ? 'ingen nye kort' : `${settings.newPerDay} nye kort per dag`} ·
        {settings.lastBackup
          ? `sist eksportert ${formatDay(settings.lastBackup)}`
          : 'aldri eksportert'}
      </span>
    </summary>
    <div class="fields">
      <label>
        <span>Dagsmål</span>
        <select value={String(settings.dailyGoal)} onchange={setGoal}>
          {#each DAILY_GOAL_CHOICES as choice (choice)}
            <option value={String(choice)}>
              {choice === 0 ? 'Av (ingen rekke)' : `${choice} oppgaver og kort per dag`}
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
  </details>
  {#if message}
    <p class="message ov-small" role="status">{message}</p>
  {/if}

  <section class="where" aria-label="Hvor står jeg?">
    <header class="section-head">
      <h2 class="ov-h2">Hvor står jeg?</h2>
      <p class="ov-small ov-muted">
        Svakeste påbegynte område står først. Åpne et område for å se hvordan tallet er regnet ut.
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
              <span class="ov-muted ov-small">{weekText(row)}</span>
            </div>
            <div class="level">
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
              {row.mastery.tried} av {row.mastery.items} oppgaver og kort prøvd · slik er tallet regnet
              ut
            </summary>
            <dl class="parts">
              {#each row.mastery.parts as part (part.part)}
                <div>
                  <dt>{partLabel(part)}</dt>
                  <dd>
                    {formatPercent(part.value)}
                    <span class="ov-muted">
                      ({part.tried} av {part.items} prøvd) · vekt {formatPercent(part.weight)}
                    </span>
                  </dd>
                </div>
              {/each}
            </dl>
            <p class="ov-small ov-muted sum">
              Mestringen er delene veid sammen. «God» krever minst 50 % i hver del, «sikker» minst
              70 %. Alle reglene står under listen.
            </p>
            <table class="pathways">
              <caption>Per vei</caption>
              <tbody>
                {#each row.pathways as pathway (pathway.id)}
                  <tr>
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
        <p class="ov-panel week">
          <span class="ov-muted ov-small">Moduluke {entry.week}</span>
          <strong>{formatPercent(entry.mastery.value)}</strong>
          <span class="ov-small">{LEVEL_LABELS[entry.mastery.level]}</span>
        </p>
      {/each}
    </div>

    <details class="ov-more formula">
      <summary>Slik regnes mestringen ut</summary>
      <ul>
        {#each MASTERY_RULES as rule (rule)}
          <li>{rule}</li>
        {/each}
      </ul>
    </details>
  </section>

  {#if hasMap}
    <section class="ov-panel" aria-label="Kartquiz">
      <h2 class="ov-h2">Kartquiz</h2>
      <p class="ov-small">
        Øv på hvor ting ligger. Quizen går på selve kartet, med navnene skjult. En runde er 15
        oppgaver. Den teller mot dagsmålet, men ikke i «Hvor står jeg?».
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
    {#if nextMilestones.length > 0}
      <ul class="next">
        {#each nextMilestones as milestone (milestone.id)}
          <li class="ov-panel">
            <span class="ms-text">{milestone.text}</span>
            <span class="ms-count">{milestone.done} av {milestone.total}</span>
            <div
              class="ov-bar thin"
              role="progressbar"
              aria-label={milestone.text}
              aria-valuemin="0"
              aria-valuemax={milestone.total}
              aria-valuenow={milestone.done}
            >
              <span style:width="{(milestone.done / milestone.total) * 100}%"></span>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="ov-panel ov-small">Alle milepælene er nådd.</p>
    {/if}
    <details class="ov-more all-milestones">
      <summary>Vis alle {milestones.length} milepælene</summary>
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
    </details>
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
  }

  .how {
    margin: 0.6rem 0 0 !important;
  }

  .backup {
    grid-column: 1 / -1;
    margin: 0 !important;
    padding: 0.5rem 0.7rem;
    background: var(--draft-bg);
    border: 1px solid var(--draft-border);
    border-radius: var(--radius);
    color: var(--draft-text);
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
    min-width: 0;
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

  .sum {
    margin: 0 0 0.4rem;
  }

  .pathways {
    width: 100%;
    border-collapse: collapse;
    overflow-wrap: anywhere;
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
  }

  .formula {
    margin-top: 0.5rem;
  }

  .next {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .next li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 0.4rem 0.75rem;
    padding: 0.6rem 0.8rem;
    font-size: 0.9rem;
  }

  .next .ov-bar {
    grid-column: 1 / -1;
  }

  :global(.ov-bar.thin) {
    height: 0.3rem;
  }

  .all-milestones {
    margin-top: 0.5rem;
  }

  .all-milestones .milestones {
    margin-top: 0.4rem;
    padding: 0;
    color: var(--text);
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

  .settings summary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.8rem;
    cursor: pointer;
  }

  .settings summary .ov-h2 {
    margin: 0;
    font-weight: 700;
  }

  /* display: flex fjerner nettleserens trekant, så sammendraget får sin egen. */
  .settings summary::before {
    content: '▸';
    color: var(--text-muted);
  }

  .settings[open] summary::before {
    content: '▾';
  }

  .settings[open] summary {
    margin-bottom: 0.75rem;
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
    min-width: 0;
    max-width: 100%;
  }

  .fields select {
    min-width: 0;
    max-width: 100%;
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
    margin: -0.75rem 0 0;
    padding: 0 0.2rem;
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
