<!--
  Sluttkortet i reisen (INTEGRATION.md 7.2): ATP til slutt som et stort tall, tabellen
  etter kilde med regnestykket, summen med det andre alternativet i et valg som avgjør
  regnskapet (skyttelen) og en knapp for å bytte, alternativenes merknader slik de står i
  reisefilen, kontrollene med ✓, og kilden for omregningstallene (content/facts.yaml).

  Alle tall kommer fra src/derive/journey.ts.

  Props
    graph      innholdet
    title      kortets overskrift (trinnets tittel)
    headingId  id til overskriften
    note       fast linje under tallet (`note` i reisefilen), i stedet for navnet på valget
-->
<script lang="ts">
  import {
    formatAmount,
    optionTotals,
    shortName,
    sourceRows,
    sumText,
    totalLecture,
    perNameOf,
  } from '../../derive/journey'
  import type { Graph } from '../../model/graph'
  import { choicesOf } from '../../model/journey'
  import { journey } from '../../store/journey.svelte'
  import JourneyRates from './JourneyRates.svelte'
  import JourneyTextTag from './JourneyTextTag.svelte'
  import { JOURNEY_UI } from './text'

  interface Props {
    graph: Graph
    title: string
    headingId: string
    note?: string | null
  }

  let { graph, title, headingId, note = null }: Props = $props()

  const def = $derived(journey.def)
  const result = $derived(journey.result)
  const route = $derived(journey.route)
  const atpKey = $derived(def?.ledger[0].key ?? '')
  const total = $derived(result.totals[atpKey] ?? 0)
  const atpName = $derived(def ? shortName(graph, def.ledger[0].from[0]) : '')
  const per = $derived(def ? perNameOf(graph, def) : '')

  /** Valgene som står i ruten, i rekkefølge. */
  const routeChoices = $derived(
    def ? choicesOf(def).filter((choice) => route.some((entry) => entry.id === choice.id)) : [],
  )

  /** Det siste valget i ruten sier hvilket regnskap dette er («glyserol-3-fosfat-skyttelen»). */
  const lastLabel = $derived.by(() => {
    const choice = routeChoices.at(-1)
    if (!choice) return ''
    const option = choice.options.find((o) => o.id === journey.optionOf(choice.id))
    return option ? option.label.charAt(0).toLowerCase() + option.label.slice(1) : ''
  })

  const rows = $derived(def ? sourceRows(def, result, journey.choices) : [])

  function rowLabel(row: (typeof rows)[number]): { label: string; sub: string } {
    if (row.kind === 'direct') {
      const metabolite = graph.metabolites.get(row.metabolite)
      const isAtp = row.metabolite === def?.ledger[0].from[0]
      // Et stoff som telles som ATP (GTP), eller som trekkes fra (AMP): begrunnelsen står i
      // content/facts.yaml, for det som trekkes fra i stoffets egen `basis`.
      const own = def?.ledger[0].minus.find((entry) => entry.metabolite === row.metabolite)
      const basis = own
        ? graph.facts.get(own.basis)
        : def?.ledger[0].basis.map((id) => graph.facts.get(id)).find((fact) => fact && !isAtp)
      // To rader fra samme etappe (ATP og AMP i aktiveringen): stoffet står etter navnet, så
      // radene ikke heter det samme.
      const shared = rows.some(
        (other) =>
          other !== row &&
          other.kind === 'direct' &&
          other.stage?.id === row.stage?.id &&
          other.metabolite !== row.metabolite,
      )
      const name = row.stage?.title ?? row.source
      return {
        label: shared ? `${name} (${shortName(graph, row.metabolite)})` : name,
        sub: isAtp ? '' : (basis?.about ?? (metabolite ? shortName(graph, row.metabolite) : '')),
      }
    }
    const via = row.via ? graph.pathways.get(row.via)?.name.nb : undefined
    return {
      label: `${JOURNEY_UI.cashLabel(
        formatAmount(row.count),
        shortName(graph, row.metabolite),
        row.source,
      )}${via ? `, ${JOURNEY_UI.via(via)}` : ''}`,
      sub: JOURNEY_UI.cashSub,
    }
  }

  function rowMath(row: (typeof rows)[number]): string {
    if (row.kind === 'cash') return `${formatAmount(row.count)} × ${formatAmount(row.rate)}`
    return row.amounts
      .map((amount) => `${amount < 0 ? '−' : '+'}${formatAmount(Math.abs(amount))}`)
      .join(' ')
  }

  /**
   * Valg der alternativene kjører hver sin vei (skyttelen): summen med de andre
   * alternativene, og alternativenes merknader fra reisefilen.
   */
  const alternatives = $derived.by(() => {
    if (!def) return []
    return routeChoices
      .filter((choice) => choice.options.every((option) => option.pathway))
      .map((choice) => {
        const current = journey.optionOf(choice.id)
        const totals = optionTotals(graph, def, journey.choices, choice.id)
        return {
          choice,
          others: choice.options
            .filter((option) => option.id !== current)
            .map((option) => ({
              option,
              total: totals.find((t) => t.option === option.id)?.total ?? 0,
            })),
          hints: choice.options.filter((option) => option.hint),
        }
      })
  })

  const checks = $derived(journey.checksAt(route.length - 1))
</script>

<header class="jr-head">
  <p class="jr-kicker">{JOURNEY_UI.kinds.summary}</p>
  <h2 id={headingId} tabindex="-1">{title}</h2>
</header>

<div class="jr-body">
  <p class="js-hero">
    <b>{formatAmount(total)}</b>
    <span>
      {JOURNEY_UI.heroUnit(per)}
      {#if note}<i class="js-note">{note}</i>{:else if lastLabel}<i>{lastLabel}</i>{/if}
      {#if def && totalLecture(def, journey.choices) === false}
        <span class="jr-src jr-not-lecture">{JOURNEY_UI.notLectureNumber}</span>
      {/if}
    </span>
  </p>

  {#each alternatives as alternative (alternative.choice.id)}
    {#each alternative.others as other (other.option.id)}
      <p class="js-other">
        {JOURNEY_UI.otherTotal(other.option.label.toLowerCase(), formatAmount(other.total))}
        {#if def && totalLecture(def, journey.choices, alternative.choice.id, other.option.id) === false}
          <span class="jr-src jr-not-lecture">{JOURNEY_UI.notLectureNumber}</span>
        {/if}
        <button
          type="button"
          class="jr-btn"
          onclick={() => journey.switchTo(alternative.choice.id, other.option.id)}
        >
          {JOURNEY_UI.switchShuttle}
        </button>
      </p>
    {/each}
  {/each}

  <h3>{JOURNEY_UI.table}</h3>
  <table class="js-table">
    <thead class="visually-hidden">
      <tr>
        <th scope="col">{JOURNEY_UI.tableSource}</th>
        <th scope="col">{JOURNEY_UI.tableMath}</th>
        <th scope="col">{atpName}</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row, i (i)}
        {@const text = rowLabel(row)}
        <tr>
          <td>
            {text.label}
            {#if text.sub}<small>{text.sub}</small>{/if}
          </td>
          <td class="js-m">{rowMath(row)}</td>
          <td class="js-r">{formatAmount(row.amount)}</td>
        </tr>
      {/each}
    </tbody>
    <tfoot>
      <tr>
        <td>{JOURNEY_UI.tableSum}</td>
        <td class="js-m">
          {sumText(
            total,
            rows.map((row) => row.amount),
          ).replace(/^[^=]*= /, '')}
        </td>
        <td class="js-r">{formatAmount(total)}</td>
      </tr>
    </tfoot>
  </table>

  {#each alternatives as alternative (alternative.choice.id)}
    {#if alternative.hints.length > 0}
      <ul class="js-hints">
        {#each alternative.hints as option (option.id)}
          <li><b>{option.label}:</b> {option.hint}</li>
        {/each}
      </ul>
      <p class="js-tag"><JourneyTextTag lecture={alternative.choice.lecture} /></p>
    {/if}
  {/each}

  {#if checks.length > 0}
    <h3>{JOURNEY_UI.checks}</h3>
    <ul class="jl-checks">
      {#each checks as check (check.id)}
        <li class:bad={!check.ok}>
          <span class="jl-ck" aria-hidden="true">{check.ok ? '✓' : '✗'}</span>
          {check.label}: <b>{formatAmount(check.value)} {check.unit}</b>
          {#if !check.ok}{JOURNEY_UI.checkExpected(formatAmount(check.expect))}{/if}
          {#if check.lecture === false}
            <span class="jr-src jr-not-lecture">{JOURNEY_UI.notLectureNumber}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if def && rows.some((row) => row.kind === 'cash')}
    <h3>{JOURNEY_UI.rates}</h3>
    <JourneyRates {graph} journey={def} />
  {/if}

  <p class="js-end">
    <button type="button" class="jr-btn" onclick={() => journey.go(0)}>
      {JOURNEY_UI.restart}
    </button>
    {#each routeChoices as choice (choice.id)}
      <button type="button" class="jr-btn" onclick={() => journey.goTo(choice.id)}>
        {JOURNEY_UI.toChoice(choice.title)}
      </button>
    {/each}
  </p>
</div>
