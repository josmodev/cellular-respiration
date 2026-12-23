<!--
  Banearket: én ordnet tabell per vei, laget fra innholdet. Brukes til korrektur,
  pugging og utskrift.

  Props
    graph: Graph               hele det lastede innholdet (src/model/graph.ts). Statisk.
    pathwayId: string | null   veien som skal vises. Alltid en vei med innhold (status
                               active eller drafted) som finnes i grafen, eller null når
                               det ikke finnes noen slik vei.

  En vei med status drafted har innhold, men er ikke tegnet på kartet ennå. Den får et
  eget merke i veivelgeren og i hodet, og trinnene har ingen kartlenke.

  Veivelgeren har samme ukevalg som kartet («Moduluke», WeekControl.svelte): med en
  moduluke valgt står bare veiene fra den i velgeren, og hver vei har et merke med
  moduluken sin. Veien som vises, står alltid i velgeren, også når den er utenfor valget.

  Radene bygges i src/sheet/rows.ts (rene funksjoner, testet i tests/sheet.test.ts).
  Hva som er skjult for selvtest ligger i `app` (app.hidden og app.isRevealed), slik at
  valget følger med mellom kartet og banearket. Enzym- og metabolittnavn deler nøkler
  med kartet: et navn som er avslørt ett sted, er avslørt begge steder.
-->
<script lang="ts">
  import { pathwayInFilter, weekIndex, weeksOf } from '../derive/moduleWeeks'
  import { UI, WEEK_UI } from '../map/nb'
  import { weeksLabel } from '../map/week'
  import { type Graph, sheetPathways } from '../model/graph'
  import {
    COLUMN_LABELS,
    FLAG_LABELS,
    formatCount,
    formatDeltaG,
    formatSigned,
    MECHANISM_LABELS,
  } from '../sheet/labels'
  import {
    type BlankKey,
    blankProgress,
    buildSheet,
    cellKeys,
    groupByPhase,
    HIDEABLE_COLUMNS,
    type HiddenColumns,
    type HideableColumn,
    hiddenKeys,
    isBlank,
    NET_COFACTORS_KEY,
    netTermKey,
    type RegulationItem,
    type Revealed,
    rowHasBlank,
    type SheetRow,
    type Term,
  } from '../sheet/rows'
  import { app, type HideGroup } from '../store/app.svelte'
  import WeekControl from './WeekControl.svelte'

  interface Props {
    graph: Graph
    pathwayId: string | null
  }

  let { graph, pathwayId }: Props = $props()

  // Hardt mellomrom holder plusstegn, tall og navn sammen. Vanlig mellomrom skilles ut
  // som verdi, fordi malen ellers ville fjernet det mellom to tagger.
  const NBSP = '\u00a0'
  const SPACE = ' '

  /** Kolonnene i arket og gruppene de skjules med i `app`. */
  const COLUMN_GROUP: Record<HideableColumn, HideGroup> = {
    equation: 'metabolites',
    enzyme: 'enzymes',
    cofactors: 'cofactors',
    regulation: 'regulation',
  }

  const pathways = $derived(sheetPathways(graph))

  /* ---------- ukevalget ---------- */

  const weeks = $derived(weekIndex(graph))

  /** «moduluke 14 og 15» for en vei, eller tom tekst når ingen kilde sier hvilken uke. */
  function weekLabel(pathwayId: string): string {
    const found = weeks.pathways.get(pathwayId)
    return found ? weeksLabel(weeksOf(found)) : ''
  }

  /**
   * Veiene i velgeren: de som hører til ukevalget, i samme rekkefølge som ellers. Veien
   * som vises, er alltid med, så man ser hvor man er.
   */
  const picker = $derived(
    pathways
      .map((pathway) => ({
        pathway,
        week: weekLabel(pathway.id),
        inFilter: pathwayInFilter(weeks, pathway.id, app.week),
      }))
      .filter((item) => item.inFilter || item.pathway.id === pathwayId),
  )
  /** Sant når ukevalget ikke treffer noen vei med baneark (en støtteuke, eller en uke uten innhold). */
  const filterEmpty = $derived(app.week !== null && !picker.some((item) => item.inFilter))
  /** Innføringen for den valgte uken når valget er «bare denne» (lenken til Kinetikk). */
  const weekEntry = $derived(
    app.week?.mode === 'only' ? (graph.moduleWeeks.get(app.week.week) ?? null) : null,
  )
  const sheet = $derived(pathwayId ? buildSheet(graph, pathwayId) : null)
  const groups = $derived(sheet ? groupByPhase(sheet.rows) : [])
  /** Navnet på veien som vises, slik det står i veivelgeren (uten det engelske i parentes). */
  const shownName = $derived(
    pathways.find((pathway) => pathway.id === sheet?.pathwayId)?.name.nb ?? sheet?.title ?? '',
  )

  const hidden: HiddenColumns = $derived({
    equation: app.hidden.metabolites,
    enzyme: app.hidden.enzymes,
    cofactors: app.hidden.cofactors,
    regulation: app.hidden.regulation,
  })
  const revealed: Revealed = (column, key) => app.isRevealed(COLUMN_GROUP[column], key)

  const anyHidden = $derived(HIDEABLE_COLUMNS.some((c) => hidden[c]))
  const progress = $derived(
    sheet ? blankProgress(sheet.rows, hidden, revealed, sheet.net) : { remaining: 0, total: 0 },
  )

  // Utskrift uten «Må kunnes» og «Kilde». Alltid slik når noe er skjult, ellers ville
  // svarene stått ved siden av de blanke rutene.
  let compactPrint = $state(false)
  const compact = $derived(compactPrint || anyHidden)

  function blank(column: HideableColumn, key: string): boolean {
    return isBlank(hidden, revealed, column, key)
  }

  function cellBlank(row: SheetRow, column: HideableColumn): boolean {
    return cellKeys(row, column).some((key) => blank(column, key))
  }

  function reveal(key: BlankKey): void {
    app.reveal(COLUMN_GROUP[key.column], key.key)
  }

  function revealCell(row: SheetRow, column: HideableColumn): void {
    for (const key of cellKeys(row, column)) reveal({ column, key })
  }

  function revealRow(row: SheetRow): void {
    for (const column of HIDEABLE_COLUMNS) {
      if (hidden[column]) revealCell(row, column)
    }
  }

  function revealAll(): void {
    if (!sheet) return
    for (const key of hiddenKeys(sheet.rows, hidden, sheet.net)) reveal(key)
  }

  function hideAgain(): void {
    for (const column of HIDEABLE_COLUMNS) {
      if (hidden[column]) app.resetRevealed(COLUMN_GROUP[column])
    }
  }

  /** Hovedstoffene i veien: de som skjules med «Substrat og produkt». */
  const mainIds = $derived(
    new Set(sheet ? sheet.rows.flatMap((row) => cellKeys(row, 'equation')) : []),
  )

  const rowKey = (t: Term): BlankKey => ({ column: 'equation', key: t.id })

  // Merket for veier som har innhold, men ikke er tegnet på kartet (status drafted).
  const OFF_MAP_LABEL = 'ikke på kartet ennå'
  const OFF_MAP_HINT = 'Innholdet er skrevet, men veien er ikke tegnet på kartet ennå.'
  const noKey = (): null => null

  /** Navnene på hovedstoffene som står blanke akkurat nå, med små bokstaver. */
  const blankNames = $derived(
    sheet
      ? sheet.rows
          .flatMap((row) => [...row.substrates, ...row.products])
          .filter((t) => blank('equation', t.id))
          .map((t) => t.label.toLowerCase())
      : [],
  )

  /**
   * «per glukose», eller tomt når veien ikke oppgir noe, og mens navnet på stoffet er
   * skjult i «Substrat og produkt» (ellers ville det stått som fasit over tabellen).
   */
  const perText = $derived(
    sheet?.per && !(sheet.perId && mainIds.has(sheet.perId) && blank('equation', sheet.perId))
      ? ` per ${sheet.per}`
      : '',
  )

  /** Fasenavnet, eller «Fase 2» mens navnet ville røpet et stoff som er skjult. */
  function phaseLabel(phase: string, index: number): string {
    const text = phase.toLowerCase()
    return blankNames.some((name) => text.includes(name)) ? `Fase ${index + 1}` : phase
  }
</script>

<!--
  Ett ledd i en ligning. Plusstegn, koeffisient og navn holdes sammen med harde
  mellomrom, slik at en linje aldri slutter med «+» eller starter med et løst tall.
-->
{#snippet term(t: Term, short: boolean, key: BlankKey | null, first: boolean)}
  {@const isHidden = key !== null && blank(key.column, key.key)}
  {#if !first}<span class="sr-only"> pluss </span>{/if}<span
    class="term"
    class:nowrap={isHidden || short}
  >
    {#if !first}<span class="op" aria-hidden="true">+{NBSP}</span>{/if}{#if t.n !== 1}<span
        class="coef"
      >
        {formatCount(t.n)}{NBSP}
      </span>{/if}{#if isHidden && key}<button
        type="button"
        class="blank"
        onclick={() => reveal(key)}
        aria-label="Skjult navn. Trykk for å vise."
      >
        <span aria-hidden="true">?</span>
      </button>{:else if short}<span title={t.full}>{t.short}</span>{:else}<span title={t.full}>
        {t.label}{#if t.abbr}{SPACE}<span class="abbr">({t.abbr})</span>{/if}
      </span>{/if}{#if t.at}<span class="at" title="Kompartment">
        {SPACE}i{NBSP}{t.at.label}
      </span>{/if}
  </span>{SPACE}
{/snippet}

{#snippet termList(list: Term[], short: boolean, keyOf: (t: Term) => BlankKey | null)}
  <!-- Samme stoff kan stå to ganger på én side (H⁺ i to kompartmenter), så plassen er nøkkel. -->
  {#each list as t, i (i)}
    {@render term(t, short, keyOf(t), i === 0)}
  {:else}
    <span class="none">–</span>
  {/each}
{/snippet}

{#snippet arrow(reversible: boolean, process: boolean)}
  <span class="arrow" class:irreversible={!reversible && !process}>
    <span aria-hidden="true">{reversible ? '⇌' : '→'}</span><span class="sr-only">
      {process ? ' til ' : reversible ? ' reversibelt til ' : ' irreversibelt til '}
    </span>
  </span>{NBSP}
{/snippet}

{#snippet cellBlankButton(row: SheetRow, column: HideableColumn)}
  <button
    type="button"
    class="blank blank-cell"
    onclick={() => revealCell(row, column)}
    aria-label="{COLUMN_LABELS[column]} for trinn {row.number} er skjult. Trykk for å vise."
  >
    <span aria-hidden="true">?</span>
  </button>
{/snippet}

<!--
  Regulatorene i ett trinn. En regulator som også er hovedstoff i veien (og dermed skjult
  i «Substrat og produkt»), står blank her også. Isoenzymnavnet røper enzymet og holdes
  tilbake mens enzymet er skjult.
-->
{#snippet regulators(
  row: SheetRow,
  items: RegulationItem[],
  heading: string,
  sign: string,
  cls: string,
)}
  {#if items.length > 0}
    <div class="reg {cls}">
      <span class="reg-heading">
        <span class="reg-sign" aria-hidden="true">{sign}</span>{heading}
      </span>
      <ul>
        {#each items as r, i (i)}
          {@const masked = mainIds.has(r.by) && blank('equation', r.by)}
          <li title={masked ? undefined : r.via ? `${r.note} Via: ${r.via}` : r.note}>
            {#if masked}
              <button
                type="button"
                class="blank blank-small"
                onclick={() => reveal({ column: 'equation', key: r.by })}
                aria-label="Skjult navn. Trykk for å vise."
              >
                <span aria-hidden="true">?</span>
              </button>
            {:else}
              <span class="reg-name">{r.label}</span>
            {/if}
            <span class="reg-how">
              {MECHANISM_LABELS[r.mechanism]}{#if r.isozyme && !cellBlank(row, 'enzyme')},
                <span class="nowrap">{r.isozyme}</span>{/if}
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
{/snippet}

<section class="baneark" aria-label="Baneark">
  {#if !sheet}
    <h1>Baneark</h1>
    <p class="muted">Det er ikke lagt inn noen veier ennå.</p>
  {:else}
    {#if pathways.length > 1}
      <div class="week-filter no-print">
        <WeekControl {graph} />
        {#if filterEmpty}
          <!-- Arket under er fortsatt det man sist så på: si det, så det ikke ser ut som et treff. -->
          <p class="muted" role="status">
            {WEEK_UI.filterEmpty}
            {WEEK_UI.showingAnyway(shownName, weekLabel(sheet.pathwayId))}
            {#if weekEntry?.link === 'kinetics'}
              <a href="#/kinetikk">{WEEK_UI.openKinetics}</a>
            {/if}
          </p>
        {/if}
      </div>
      <nav class="picker no-print" aria-label="Velg vei">
        {#each picker as { pathway: p, week, inFilter } (p.id)}
          <a
            href="#/ark/{p.id}"
            class:off-map={p.status === 'drafted'}
            class:outside={!inFilter}
            aria-current={p.id === sheet.pathwayId ? 'page' : undefined}
            title={p.status === 'drafted' ? OFF_MAP_HINT : undefined}
          >
            {p.name.nb}{#if p.status === 'drafted'}<span class="off-map-mark">
                <span aria-hidden="true">◌</span><span class="sr-only">
                  ({OFF_MAP_LABEL})
                </span>
              </span>{/if}{#if week}<span class="week-tag">{week}</span>{/if}{#if !inFilter}<span
                class="sr-only"
              >
                ({WEEK_UI.outsideFilter})
              </span>{/if}
          </a>
        {/each}
      </nav>
      {#if picker.some((item) => item.pathway.status === 'drafted')}
        <p class="picker-legend muted no-print">
          <span aria-hidden="true">◌</span> = {OFF_MAP_LABEL}
        </p>
      {/if}
    {/if}

    <header class="head">
      <div class="title-row">
        <h1>{sheet.title}</h1>
        {#if sheet.status === 'checked'}
          <span class="badge badge-checked">✓ sjekket</span>
        {:else}
          <span class="badge badge-draft">utkast</span>
        {/if}
        {#if sheet.pathwayStatus === 'drafted'}
          <span class="badge badge-off-map" title={OFF_MAP_HINT}>
            <span aria-hidden="true">◌</span>
            {OFF_MAP_LABEL}
          </span>
        {/if}
        {#if weekLabel(sheet.pathwayId)}
          <span class="badge badge-week">{weekLabel(sheet.pathwayId)}</span>
        {/if}
      </div>

      <p class="print-only muted">
        Metabolismekart, baneark. Innhold merket «utkast» er ikke kontrollert mot kilde.
      </p>

      <dl class="facts">
        <div>
          <dt>Kompartment</dt>
          <dd>{sheet.compartments.join(', ') || '–'}</dd>
        </div>
        <div>
          <dt>Trinn</dt>
          <dd>{sheet.rows.length}</dd>
        </div>
        <div>
          <dt>Kontrollstatus</dt>
          <dd>
            <span class="badge badge-draft">utkast {sheet.review.draft}</span>
            <span class="badge badge-checked">✓ sjekket {sheet.review.checked}</span>
            <span class="muted">av {sheet.review.total} innføringer</span>
          </dd>
        </div>
      </dl>

      <div class="net">
        <h2>
          Nettoligning
          {#if perText}<span class="muted">&nbsp;{perText.trim()}</span>{/if}
        </h2>
        <p class="equation net-equation">
          {@render termList(sheet.net.left, false, netTermKey)}
          <span class="arrow">
            <span aria-hidden="true">→</span><span class="sr-only"> gir </span>
          </span>{NBSP}{@render termList(sheet.net.right, false, netTermKey)}
        </p>
        {#if sheet.ledger.length > 0 && !blank('cofactors', NET_COFACTORS_KEY)}
          <ul class="ledger" aria-label="Regnskap for kofaktorer">
            {#each sheet.ledger as e (e.id)}
              <li class:plus={e.amount > 0} class:minus={e.amount < 0} title={e.full}>
                <span class="amount">{formatSigned(e.amount)}</span>
                {e.label}
              </li>
            {/each}
          </ul>
        {/if}
        <!-- Navnene her ville røpet det som er skjult, så listen viker under selvtest. -->
        {#if sheet.crossings.length > 0 && !hidden.equation && !hidden.cofactors}
          <!--
            Netto i hvert rom, ikke bare det som er fraktet: H⁺ som dannes eller brukes i
            en reaksjon i rommet, er med i tallet (se pathwayCrossings).
          -->
          <p
            class="crossings-label muted"
            title="Netto i hvert kompartment for stoffer som krysser en membran. H⁺ som dannes eller brukes i en reaksjon der, er med i tallet."
          >
            Netto i hvert kompartment, for det som krysser en membran:
          </p>
          <ul class="ledger" aria-label="Netto i hvert kompartment">
            {#each sheet.crossings as c (`${c.id}@${c.at.id}`)}
              <li class:plus={c.amount > 0} class:minus={c.amount < 0} title={c.full}>
                <span class="amount">{formatSigned(c.amount)}</span>
                {c.label}
                <span class="at">i{NBSP}{c.at.label}</span>
              </li>
            {/each}
          </ul>
        {/if}
        <p class="derived muted">Regnet ut fra trinnene i tabellen, ikke skrevet inn for hånd.</p>
      </div>

      {#if sheet.summary || sheet.regulationSummary}
        <details class="summary">
          <summary>Sammendrag</summary>
          {#if sheet.summary}<p>{sheet.summary}</p>{/if}
          {#if sheet.regulationSummary}
            <p><strong>Regulering:</strong> {sheet.regulationSummary}</p>
          {/if}
        </details>
      {/if}
    </header>

    <div class="controls no-print" role="group" aria-label="Skjul kolonner for selvtest">
      <span class="controls-label">Skjul for selvtest:</span>
      {#each HIDEABLE_COLUMNS as column (column)}
        <label class="toggle">
          <input
            type="checkbox"
            checked={hidden[column]}
            onchange={(e) => app.setHidden(COLUMN_GROUP[column], e.currentTarget.checked)}
          />
          {COLUMN_LABELS[column]}
        </label>
      {/each}
      {#if anyHidden}
        <span class="controls-actions">
          <button type="button" onclick={revealAll} disabled={progress.remaining === 0}>
            Vis alle
          </button>
          <button
            type="button"
            onclick={hideAgain}
            disabled={progress.remaining === progress.total}
          >
            Skjul igjen
          </button>
          <span class="muted" role="status">
            {progress.total - progress.remaining} av {progress.total} vist
          </span>
        </span>
      {/if}
      <span class="print-controls">
        <label
          class="toggle"
          title="Skriver ut uten kolonnene «Må kunnes» og «Kilde». Alltid slik når noe er skjult."
        >
          <input
            type="checkbox"
            checked={compact}
            disabled={anyHidden}
            onchange={(e) => (compactPrint = e.currentTarget.checked)}
          />
          Kompakt utskrift
        </label>
        <button type="button" onclick={() => window.print()}>Skriv ut</button>
      </span>
      {#if anyHidden}
        <p class="controls-note muted">
          Reaksjonsnavn og «Må kunnes» vises når resten av raden er avslørt.
          {#if hidden.enzyme || hidden.equation}
            Skjulte enzym- og metabolittnavn er også skjult på kartet.
          {/if}
        </p>
      {/if}
    </div>

    <table class:compact>
      <thead>
        <tr>
          <th scope="col" class="col-step">Trinn</th>
          <th scope="col" class="c-eq">Substrat → produkt</th>
          <th scope="col" class="c-cof">Kofaktorer</th>
          <th scope="col" class="c-enz">Enzym</th>
          <th scope="col" class="c-type">Type</th>
          <th scope="col" class="c-reg">Regulering</th>
          <th scope="col" class="col-must">Må kunnes</th>
          <th scope="col" class="col-source">Kilde</th>
        </tr>
      </thead>
      {#each groups as group, gi (gi)}
        <tbody>
          {#if group.phase}
            <tr class="phase">
              <th colspan="8" scope="colgroup">{phaseLabel(group.phase, gi)}</th>
            </tr>
          {/if}
          {#each group.rows as row (row.number)}
            {@const waiting = rowHasBlank(row, hidden, revealed)}
            <tr class="step" class:rate-limiting={row.rateLimiting} id="trinn-{row.number}">
              <th scope="row" class="col-step" data-label="Trinn">
                <span class="step-number">{row.number}</span>
                {#if row.times !== 1}
                  <span class="times" title="Trinnet går {formatCount(row.times)} ganger{perText}">
                    ×{formatCount(row.times)}
                  </span>
                {/if}
              </th>

              <td data-label="Substrat → produkt">
                <span class="equation">
                  {@render termList(row.substrates, false, rowKey)}
                  {@render arrow(row.reversible, row.flags.includes('process'))}{@render termList(
                    row.products,
                    false,
                    rowKey,
                  )}
                </span>
                <!-- Reaksjonsnavnet nevner både stoffene og antyder enzymet. -->
                {#if !cellBlank(row, 'equation') && !cellBlank(row, 'enzyme')}
                  <span class="reaction-name">{row.reactionName}</span>
                {/if}
              </td>

              <td data-label="Kofaktorer">
                {#if cellBlank(row, 'cofactors')}
                  {@render cellBlankButton(row, 'cofactors')}
                {:else if row.cofactorsIn.length + row.cofactorsOut.length === 0}
                  <span class="none">ingen</span>
                {:else}
                  <span class="equation cofactors">
                    {@render termList(row.cofactorsIn, true, noKey)}
                    <span class="arrow">
                      <span aria-hidden="true">→</span><span class="sr-only"> til </span>
                    </span>{NBSP}{@render termList(row.cofactorsOut, true, noKey)}
                  </span>
                {/if}
              </td>

              <td data-label="Enzym" class="col-enzyme">
                {#if cellBlank(row, 'enzyme')}
                  {@render cellBlankButton(row, 'enzyme')}
                {:else if row.enzyme}
                  {row.enzyme.label}
                {:else}
                  <span class="none">uten enzym</span>
                {/if}
              </td>

              <td data-label="Type">
                <ul class="marks">
                  {#if !row.flags.includes('process')}
                    <li class="mark" class:mark-irreversible={!row.reversible}>
                      <span aria-hidden="true">{row.reversible ? '⇌' : '→'}</span>
                      {row.reversible ? 'reversibel' : 'irreversibel'}
                      {#if !row.reversibleInLecture}
                        <span class="badge badge-addition">{UI.notFromLecture}</span>
                      {/if}
                    </li>
                  {/if}
                  {#each row.flags as flag (flag)}
                    <li class="mark" class:mark-rate={flag === 'rate-limiting'}>
                      <span aria-hidden="true">{flag === 'rate-limiting' ? '★' : '•'}</span>
                      {FLAG_LABELS[flag]}
                    </li>
                  {/each}
                  {#if row.deltaG0 !== undefined}
                    <li class="mark dg">ΔG°′ {formatDeltaG(row.deltaG0)}</li>
                  {/if}
                  {#if row.reversed}
                    <li
                      class="mark mark-reversed"
                      title="Reaksjonen er skrevet i motsatt retning i innholdet. Ligningen her er snudd, men «Må kunnes» beskriver retningen den er skrevet i."
                    >
                      <span aria-hidden="true">↺</span>
                      går baklengs her
                    </li>
                  {/if}
                </ul>
              </td>

              <td data-label="Regulering">
                {#if cellBlank(row, 'regulation')}
                  {@render cellBlankButton(row, 'regulation')}
                {:else if row.activators.length + row.inhibitors.length === 0}
                  <span class="none">ingen oppført</span>
                {:else}
                  {@render regulators(row, row.activators, 'Aktiveres av', '+', 'reg-activates')}
                  {@render regulators(row, row.inhibitors, 'Hemmes av', '−', 'reg-inhibits')}
                {/if}
              </td>

              <td data-label="Må kunnes" class="col-must">
                {#if waiting}
                  <!-- Punktene nevner enzym, kofaktorer og regulatorer, så de holdes tilbake. -->
                  <button
                    type="button"
                    class="blank blank-cell blank-row"
                    onclick={() => revealRow(row)}
                    aria-label="«Må kunnes» for trinn {row.number} vises når raden er avslørt. Trykk for å vise hele raden."
                  >
                    <span aria-hidden="true">Vis hele raden</span>
                  </button>
                {:else}
                  {#if row.note}<p class="step-note">{row.note}</p>{/if}
                  {#if row.mustKnow.length > 0}
                    <ul class="must">
                      {#each row.mustKnow as item, i (i)}
                        <li>{item}</li>
                      {/each}
                    </ul>
                  {:else}
                    {row.oneLiner}
                  {/if}
                {/if}
              </td>

              <td data-label="Kilde" class="col-source">
                {#if row.status === 'checked'}
                  <span class="badge badge-checked">✓ sjekket</span>
                {:else}
                  <span class="badge badge-draft">utkast</span>
                {/if}
                {#if row.sources.length > 0}
                  <ul class="sources">
                    {#each row.sources as s, i (i)}
                      <li title={s.citation}>
                        {s.label}{#if s.loc}, {s.loc}{/if}
                      </li>
                    {/each}
                  </ul>
                {:else}
                  <span class="none">ingen kilde</span>
                {/if}
                {#if row.onMap}
                  <a class="map-link no-print" href={row.mapHref}>
                    Vis på kart<span class="sr-only">: trinn {row.number}</span>
                  </a>
                {:else}
                  <span class="map-link muted no-print">ikke på kartet ennå</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      {/each}
    </table>

    <p class="legend muted">
      <span><span aria-hidden="true">→</span> irreversibel</span>
      <span><span aria-hidden="true">⇌</span> reversibel</span>
      <span><span aria-hidden="true">★</span> hastighetsbegrensende</span>
      <span>×2 = trinnet går to ganger{perText}</span>
      {#if sheet.rows.some((row) => row.reversed)}
        <span><span aria-hidden="true">↺</span> reaksjonen går baklengs i denne veien</span>
      {/if}
      {#if sheet.pathwayStatus === 'drafted'}
        <span><span aria-hidden="true">◌</span> {OFF_MAP_HINT}</span>
      {/if}
      <span>Hold pekeren over en regulator eller en kilde for mer.</span>
    </p>
  {/if}
</section>

<style>
  .baneark {
    max-width: 112rem;
    margin: 0 auto;
    padding: var(--space-4) var(--space-4) var(--space-12);
  }

  /* Arkets tittel i tittelskriften (også på papir, der den er 14 pt). */
  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-tight);
  }

  h2 {
    margin: 0 0 var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
    color: var(--text-muted);
  }

  h2 .muted {
    text-transform: none;
    letter-spacing: 0;
    font-weight: var(--weight-regular);
  }

  .muted {
    color: var(--text-muted);
  }

  .none {
    color: var(--text-muted);
    font-style: italic;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .print-only {
    display: none;
  }

  /* ---------- veivelger ---------- */

  .picker {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
  }

  .picker a {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-full);
    background: var(--surface);
    color: var(--text-muted);
    text-decoration: none;
    font-weight: var(--weight-regular);
  }

  .picker a:hover {
    color: var(--text);
  }

  .picker a[aria-current='page'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-contrast);
  }

  /* Ukevalget står over veivelgeren, med samme knapper som over kartet. */
  .week-filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5) var(--space-4);
    margin-bottom: var(--space-2);
  }

  .week-filter p {
    margin: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .week-filter :global(.week-control) {
    box-shadow: none;
  }

  /* Forklaringen på ◌ i veivelgeren, rett under den. */
  .picker-legend {
    margin: -0.35rem 0 var(--space-3);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  /* Moduluken veien hører til: et lite merke etter navnet. */
  .week-tag {
    margin-left: 0.55em;
    color: var(--week);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }

  .picker a[aria-current='page'] .week-tag {
    color: var(--accent-contrast);
    opacity: 0.85;
  }

  /* Veien som vises, men som ligger utenfor ukevalget: svakere, så den ikke ser ut som et treff. */
  .picker a.outside:not([aria-current='page']) {
    opacity: 0.6;
  }

  .badge-week {
    border-color: var(--week);
    background: transparent;
    color: var(--week);
  }

  /* Veier som ikke er tegnet på kartet ennå: stiplet kant, som de reserverte områdene der. */
  .picker a.off-map {
    border-style: dashed;
  }

  .off-map-mark {
    margin-left: 0.35em;
  }

  .badge-off-map {
    border-color: var(--border);
    border-style: dashed;
    background: var(--surface);
    color: var(--text-muted);
  }

  /* ---------- hode ---------- */

  .head {
    display: grid;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }

  .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5) var(--space-8);
    margin: 0;
  }

  .facts div {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1-5);
  }

  .facts dt {
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .facts dd {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1-5);
    margin: 0;
  }

  .net {
    padding: var(--space-3) var(--space-4);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .net-equation {
    margin: 0;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .ledger {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .ledger li {
    padding: var(--space-0-5) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    white-space: nowrap;
  }

  .ledger .amount {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
  }

  .ledger .plus .amount {
    color: var(--activator);
  }

  .ledger .minus .amount {
    color: var(--inhibitor);
  }

  .crossings-label {
    margin: var(--space-2) 0 0;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .crossings-label + .ledger {
    margin-top: var(--space-1);
  }

  .derived {
    margin: var(--space-2) 0 0;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .summary {
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .summary summary {
    cursor: pointer;
    color: var(--text-muted);
    font-weight: var(--weight-semibold);
  }

  .summary p {
    max-width: 75ch;
    margin: var(--space-1-5) 0 0;
  }

  /* ---------- ligninger ---------- */

  /* Vanlig tekstflyt: linjene brytes mellom leddene, aldri mellom «+», tall og navn. */
  .equation {
    line-height: 1.5;
  }

  .term.nowrap {
    white-space: nowrap;
  }

  .coef {
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }

  .abbr {
    color: var(--text-muted);
    font-size: 0.9em;
  }

  .op {
    color: var(--text-muted);
  }

  /*
   * Kompartmentet et stoff står i, ved transport over en membran. Linjen kan brytes foran
   * «i matriks», også i et ledd som ellers holdes sammen (kofaktorkolonnen er smal).
   * Et langt navn («mitokondriematriks») deles med bindestrek ved en stavelse, ikke midt i.
   */
  .at {
    color: var(--text-muted);
    font-size: 0.85em;
    font-style: italic;
    white-space: normal;
    hyphens: auto;
  }

  .arrow {
    color: var(--line);
    font-size: 1.15em;
    font-weight: var(--weight-semibold);
    line-height: 1;
  }

  .arrow.irreversible {
    color: var(--irreversible);
  }

  .cofactors {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .reaction-name {
    display: block;
    margin-top: var(--space-1);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  /* ---------- blanke ruter ---------- */

  .blank {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 6.5em;
    min-height: 1.5em;
    padding: 0 0.5em;
    border: 1px dashed var(--station-stroke);
    border-radius: var(--radius-sm);
    background: var(--station-hidden-fill);
    color: var(--text-muted);
    font-weight: var(--weight-semibold);
    line-height: 1.3;
    cursor: pointer;
  }

  .blank:hover {
    border-style: solid;
    color: var(--text);
  }

  .blank-cell {
    width: 100%;
    min-height: 2.2em;
  }

  .blank-row {
    font-size: 0.85em;
    font-weight: var(--weight-semibold);
  }

  .blank-small {
    min-width: 3.5em;
    min-height: 1.3em;
    font-size: 0.9em;
  }

  /* ---------- kontroller ---------- */

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5) var(--space-4);
    margin-bottom: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .controls-label {
    font-weight: var(--weight-semibold);
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    cursor: pointer;
  }

  .controls-actions {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5);
  }

  .controls button {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    cursor: pointer;
  }

  .controls button:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .controls button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .print-controls {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1-5) var(--space-3);
    margin-left: auto;
  }

  .toggle:has(input:disabled) {
    color: var(--text-muted);
    cursor: default;
  }

  .controls-note {
    flex-basis: 100%;
    margin: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  /* ---------- tabell ---------- */

  /* Faste kolonnebredder, så tabellen aldri blir bredere enn vinduet. */
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    background: var(--surface);
    border: 1px solid var(--border);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  thead .col-step {
    width: 5%;
  }

  .c-eq {
    width: 17.5%;
  }

  .c-cof {
    width: 10.5%;
  }

  .c-enz {
    width: 12.5%;
  }

  .c-type {
    width: 10.5%;
  }

  .c-reg {
    width: 14.5%;
  }

  thead .col-must {
    width: 19%;
  }

  thead .col-source {
    width: 10.5%;
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: var(--space-2) var(--space-2);
    background: var(--surface-2);
    border-bottom: 1px solid var(--border);
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-align: left;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .phase th {
    padding: var(--space-1-5) var(--space-2);
    background: var(--surface-2);
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    text-align: left;
  }

  .step > th,
  .step > td {
    padding: var(--space-2) var(--space-2);
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
    overflow-wrap: break-word;
  }

  /*
   * Lange ord i løpende tekst deles med bindestrek heller enn å sprenge kolonnen.
   * Stoff- og enzymnavn deles ikke automatisk: der er bindestreken en del av navnet.
   */
  .marks,
  .must,
  .sources {
    hyphens: auto;
  }

  .step.rate-limiting > .col-step {
    box-shadow: inset 4px 0 0 var(--rate-limiting);
  }

  .col-step {
    white-space: nowrap;
  }

  .step-number {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.7em;
    height: 1.7em;
    border: 1.5px solid var(--station-stroke);
    border-radius: var(--radius-full);
    background: var(--station-fill);
    color: var(--station-text);
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
  }

  .times {
    margin-left: var(--space-1);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
  }

  .col-enzyme {
    color: var(--enzyme);
    font-weight: var(--weight-semibold);
  }

  td.col-source {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .marks,
  .must,
  .sources,
  .reg ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .mark-irreversible {
    color: var(--irreversible);
    font-weight: var(--weight-semibold);
  }

  .mark-rate {
    color: var(--rate-limiting);
    font-weight: var(--weight-semibold);
  }

  .dg {
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .must {
    padding-left: 1.1em;
    list-style: disc;
  }

  .must li + li {
    margin-top: var(--space-1);
  }

  /* Merknad som gjelder trinnet i akkurat denne veien, f.eks. at det går baklengs. */
  .step-note {
    margin: 0 0 var(--space-1-5);
    font-style: italic;
  }

  .reg + .reg {
    margin-top: var(--space-1-5);
  }

  .reg-heading {
    display: block;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  .reg-sign {
    display: inline-block;
    width: 1.1em;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .reg-activates .reg-heading {
    color: var(--activator);
  }

  .reg-inhibits .reg-heading {
    color: var(--inhibitor);
  }

  .reg li {
    padding-left: 1.1em;
  }

  .reg-name {
    font-weight: var(--weight-semibold);
  }

  .nowrap {
    white-space: nowrap;
  }

  .reg-how {
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .sources {
    margin-top: var(--space-1);
  }

  .map-link {
    display: inline-block;
    margin-top: var(--space-1-5);
    white-space: nowrap;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) 1.25rem;
    margin: var(--space-3) 0 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  /* ---------- smale skjermer: hver rad blir et kort ---------- */

  @media screen and (max-width: 64rem) {
    /* Holder arket innenfor vinduet også når topplinjen er bredere enn skjermen. */
    .baneark {
      max-width: 100vw;
      margin: 0;
    }

    table,
    tbody,
    .step,
    .step > th,
    .step > td,
    .phase,
    .phase th {
      display: block;
    }

    table {
      background: none;
      border: none;
    }

    thead {
      display: none;
    }

    .phase th {
      margin: var(--space-4) 0 var(--space-2);
      border: none;
      border-radius: var(--radius-md);
    }

    .step {
      margin-bottom: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--surface);
      overflow: hidden;
    }

    .step > th,
    .step > td {
      display: grid;
      grid-template-columns: 7.5rem minmax(0, 1fr);
      gap: var(--space-2);
      width: auto;
      min-width: 0;
      padding: var(--space-1-5) var(--space-3);
      border-bottom: 1px solid var(--border);
    }

    .step > :last-child {
      border-bottom: none;
    }

    .step > th::before,
    .step > td::before {
      content: attr(data-label);
      color: var(--text-muted);
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
      font-weight: var(--weight-semibold);
      letter-spacing: var(--tracking-caps);
      text-transform: uppercase;
    }

    /* Alt innholdet i en celle samles i høyre spalte. */
    .step > th > :global(*),
    .step > td > :global(*) {
      grid-column: 2;
    }

    .step > .col-step {
      display: flex;
      align-items: center;
      background: var(--surface-2);
      font-weight: var(--weight-regular);
      white-space: normal;
    }

    .step > .col-step::before {
      content: 'Trinn';
    }

    .print-controls {
      margin-left: 0;
    }
  }

  @media screen and (max-width: 30rem) {
    .baneark {
      padding: var(--space-3) var(--space-2) var(--space-8);
    }

    .step > td {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-0-5);
    }

    .step > td > :global(*) {
      grid-column: 1;
    }
  }

  /* ---------- utskrift (A4 liggende) ---------- */

  @page {
    size: A4 landscape;
    margin: 10mm;
  }

  @media print {
    /* Appen er et rammeverk med fast høyde og rulling. På papir skal arket flyte fritt. */
    :global(html:has(.baneark)),
    :global(body:has(.baneark)),
    :global(body:has(.baneark) #app),
    :global(body:has(.baneark) .app) {
      display: block;
      height: auto;
      background: var(--print-paper);
    }

    :global(body:has(.baneark) .view) {
      overflow: visible;
    }

    :global(body:has(.baneark) .topbar),
    :global(body:has(.baneark) .problems),
    :global(body:has(.baneark) .notice) {
      display: none;
    }

    .baneark {
      /* Alltid lyst på papir, også når skjermen står i mørkt tema. */
      --bg: #fff;
      --surface: #fff;
      --surface-2: #f0f0f0;
      --text: #111;
      --text-muted: #444;
      --border: #999;
      /* De nye navnene (app.css) overstyres likt, så det som bruker dem også blir svart på hvitt. */
      --c-surface-page: #fff;
      --c-surface: #fff;
      --c-surface-raised: #fff;
      --c-surface-overlay: #fff;
      --c-surface-sunken: #f0f0f0;
      --c-text: #111;
      --c-text-2: #444;
      --c-text-3: #444;
      --c-rule: #999;
      --line: #111;
      --irreversible: #8a1f10;
      --rate-limiting: #6b4200;
      --enzyme: #111;
      --activator: #14572b;
      --inhibitor: #8a1f10;
      --station-fill: #fff;
      --station-stroke: #111;
      --station-text: #111;
      --station-hidden-fill: #fff;
      --draft-bg: #fff;
      --draft-text: #111;
      --draft-border: #111;
      --checked-bg: #fff;
      --checked-text: #111;
      --checked-border: #111;

      max-width: none;
      padding: 0;
      color: var(--text);
      font-size: 8.5pt;
      line-height: 1.3;
    }

    .no-print {
      display: none !important;
    }

    .print-only {
      display: block;
      margin: 0;
      font-size: 7.5pt;
    }

    h1 {
      font-size: 14pt;
    }

    .head {
      gap: var(--space-1-5);
      margin-bottom: var(--space-2);
    }

    .net {
      padding: var(--space-1) var(--space-2);
    }

    .net-equation {
      font-size: 10pt;
    }

    /* Sammendraget skrives ikke ut med mindre det er åpnet. */
    .summary:not([open]) {
      display: none;
    }

    table {
      font-size: 8pt;
    }

    /* Størrelsene ellers er satt i rem og følger ikke papirets grunnstørrelse. */
    thead th,
    .phase th,
    .facts dt,
    .ledger li,
    .cofactors,
    td.col-source,
    .reg-heading,
    .times {
      font-size: 1em;
    }

    .reaction-name,
    .reg-how,
    .dg,
    .derived,
    .legend {
      font-size: 0.9em;
    }

    thead {
      display: table-header-group;
    }

    thead th {
      position: static;
    }

    .step {
      break-inside: avoid;
    }

    .phase {
      break-after: avoid;
    }

    .step > th,
    .step > td {
      padding: var(--space-1) var(--space-1-5);
    }

    /* Kompakt utskrift: uten «Må kunnes» og «Kilde», med plassen fordelt på resten. */
    .compact .col-must,
    .compact .col-source {
      display: none;
    }

    .compact thead .col-step {
      width: 6%;
    }

    .compact .c-eq {
      width: 26%;
    }

    .compact .c-cof {
      width: 14%;
    }

    .compact .c-enz {
      width: 19%;
    }

    .compact .c-type {
      width: 16%;
    }

    .compact .c-reg {
      width: 19%;
    }

    /* En blank rute blir en tom boks å skrive svaret i. */
    .blank {
      min-width: 8em;
      min-height: 1.6em;
      border: 1px solid var(--c-text);
    }

    .blank span {
      visibility: hidden;
    }

    .legend > span:last-child {
      display: none;
    }
  }
</style>
