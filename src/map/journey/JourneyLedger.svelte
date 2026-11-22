<!--
  Regnskapet i reiseloggen (INTEGRATION.md 7.2): fire celler som alltid synes (ATP inkl.
  GTP, NADH, FADH₂ og QH₂, CO₂), med småskrift for delingen og endringen i dette steget,
  så «Dette steget» med regnestykket («+1 NADH × 2 = +2»), «Verdt N ATP», og regnestykket
  så langt bak en knapp. Ved ATP-syntasen flytter tallene seg: bærerne gjøres om til ATP.

  Alle tall kommer fra src/derive/journey.ts. Ingenting regnes ut her.

  Mens «Spør meg først» venter på svaret (journey.asking), står regnskapet som før trinnet,
  uten endring og uten «Dette steget». Navnene ved trinnene (H⁺ per bærer, regnestykket)
  holdes tilbake med «Skjul navn» som på reaksjonskortet (guard.ts).

  Props
    graph    innholdet
    compact  bare cellene, uten småskrift (bunnarket slått sammen på telefon)
    part     `all` (standard), `cells` (overskriften og cellene) eller `notes` (resten:
             «Dette steget», «Verdt», regnestykket). På telefon står cellene fast under
             kortet og resten i kortets rullefelt, så kortet ikke presses sammen.
-->
<script lang="ts">
  import {
    cashTermText,
    formatAmount,
    formatSigned,
    mathSoFar,
    mergeCash,
    type PostTerm,
    postTermText,
    protonTerms,
    rowSettled,
    rowSplit,
    shortName,
    type SplitPart,
    worthNote,
    perNameOf,
  } from '../../derive/journey'
  import type { Graph } from '../../model/graph'
  import { choicesOf } from '../../model/journey'
  import { journey } from '../../store/journey.svelte'
  import { guardedEnzymeName } from './guard'
  import JourneyRates from './JourneyRates.svelte'
  import { JOURNEY_UI } from './text'

  interface Props {
    graph: Graph
    compact?: boolean
    part?: 'all' | 'cells' | 'notes'
  }

  let { graph, compact = false, part = 'all' }: Props = $props()

  const def = $derived(journey.def)
  /** Mens spørsmålet venter, vises regnskapet fra trinnet før. */
  const holding = $derived(journey.asking)
  const index = $derived(journey.shownIndex)
  const result = $derived(journey.result)
  const step = $derived(journey.shownRun)
  const entry = $derived(journey.entry)
  const per = $derived(def ? perNameOf(graph, def) : '')
  const summary = $derived(!!entry?.step && 'kind' in entry.step && entry.step.kind === 'summary')

  function compartmentName(id: string | null): string {
    if (!id) return ''
    const compartment = graph.compartments.get(id)
    return compartment?.short ?? compartment?.name.nb ?? id
  }

  function splitText(part: SplitPart): string {
    const n = formatAmount(part.amount)
    if (part.settled) return `${n} ${JOURNEY_UI.settledPart}`
    // Et stoff som trekkes fra raden: bare navnet i parentes («−1 (AMP)»), så cellen er kort.
    if (part.metabolite && part.as) return `${n} (${shortName(graph, part.metabolite)})`
    if (part.metabolite) return `${n} ${shortName(graph, part.metabolite)}`
    return `${n} ${cellCompartment(part.compartment)}`
  }

  /**
   * Kompartmentet i den smale cellen: kortformen, ellers forkortelsen («IMM»), så cellen ikke
   * brytes midt i «indre mitokondriemembran». Hele navnet står i `title`.
   */
  function cellCompartment(id: string | null): string {
    const compartment = id ? graph.compartments.get(id) : undefined
    return compartment?.short ?? compartment?.name.abbr ?? compartmentName(id)
  }

  /**
   * Delene etter hverandre. Med « + » følger skilletegnet fortegnet: en negativ del etter den
   * første skrives « − 1 (AMP)», ikke « + −1 (AMP)». Den delen holdes samlet på én linje
   * (`keep`): cellen er smal og brytes ellers mellom minustegnet og tallet.
   */
  function joinSplit(split: SplitPart[], sep: string): { text: string; keep: boolean }[] {
    const segments = split.map((part, i) => {
      if (i === 0) return { text: splitText(part), keep: false }
      if (sep === ' + ' && part.amount < 0 && !part.settled) {
        return { text: `− ${splitText({ ...part, amount: -part.amount })}`, keep: true }
      }
      return { text: `${sep}${splitText(part)}`, keep: false }
    })
    // Mellomrommet før en samlet del står sist i delen før, der linjen kan brytes.
    return segments.map((segment, i) =>
      segments[i + 1]?.keep ? { ...segment, text: `${segment.text} ` } : segment,
    )
  }

  const cells = $derived.by(() => {
    if (!def || !step) return []
    return def.ledger.map((row) => {
      const split = rowSplit(def, result, step, row.key)
      const value = step.totals[row.key] ?? 0
      const segments =
        split.length > 0
          ? joinSplit(split, split[0].metabolite || split[0].settled ? ' + ' : ' · ')
          : []
      const small =
        segments.length > 0
          ? segments.map((segment) => segment.text).join('')
          : value === 0 && rowSettled(def, result, index, row.key)
            ? JOURNEY_UI.settledAll
            : ''
      // Hele kompartmentnavnet når cellen bruker forkortelsen («IMM»).
      const full = split.some(
        (part) =>
          !part.metabolite &&
          !part.settled &&
          cellCompartment(part.compartment) !== compartmentName(part.compartment),
      )
        ? split
            .map((part) =>
              part.metabolite || part.settled ? '' : compartmentName(part.compartment),
            )
            .filter((name) => name !== '')
            .join(', ')
        : undefined
      return {
        key: row.key,
        head: row.head ?? row.label,
        value,
        delta: holding ? 0 : (step.delta[row.key] ?? 0),
        small,
        // Bare når en del skal holdes samlet: ellers er cellen én tekst, som før.
        segments: segments.some((segment) => segment.keep) ? segments : null,
        full,
      }
    })
  })

  /** Leddene i dette steget. I en hel vei sier kompartmentet hvor bæreren er. */
  const isPathwayStep = $derived(
    !!entry?.sub || (!!entry?.step && 'kind' in entry.step && entry.step.kind === 'pathway'),
  )

  function termText(term: PostTerm): string {
    const where = isPathwayStep ? ` i ${compartmentName(term.compartment)}` : ''
    return postTermText(graph, term, where)
  }

  const cash = $derived(step ? mergeCash(step.cash) : [])
  const atpName = $derived(def ? shortName(graph, def.ledger[0].from[0]) : '')

  /** Kjedetrinn: H⁺ per bærer, lest fra reaksjonene i veien trinnet tegnes i. */
  const protons = $derived.by(() => {
    if (!def?.pumped || !entry?.step || !('reaction' in entry.step)) return null
    const reactionStep = entry.step
    if (reactionStep.account || !reactionStep.per || !reactionStep.carrier) return null
    const pathwayId = reactionStep.pathway ?? entry.stage.pathway
    if (!pathwayId) return null
    const terms = protonTerms(graph, pathwayId, def.pumped)
    if (terms.length === 0) return null
    const name = shortName(graph, def.pumped.metabolite)
    return {
      carrier: reactionStep.carrier,
      terms: terms.map((term) => ({
        count: term.count,
        who: guardedEnzymeName(graph, term.reaction),
      })),
      sum: terms.reduce((sum, term) => sum + term.count, 0),
      pumped: JOURNEY_UI.pumpedTo(name, compartmentName(def.pumped.to)),
    }
  })

  const worth = $derived(def && step ? worthNote(graph, def, journey.choices, step) : null)
  /**
   * Midt i skyttelen vist steg for steg: elektronparene som er underveis («2 NADH i cytosol
   * er underveis …»), så «Verdt» kan forstås ut fra det som vises.
   */
  const underwayText = $derived.by(() => {
    const away = step?.underway
    if (!away || away.count <= 0) return ''
    const [metabolite, compartment] = away.carrier.split('@')
    return JOURNEY_UI.underway(
      formatAmount(away.count),
      shortName(graph, metabolite),
      compartment ? compartmentName(compartment) : '',
      graph.pathways.get(away.pathway)?.name.nb ?? away.pathway,
    )
  })

  /** «NADH i cytosol regnet med glyserol-3-fosfat-skyttelen til du velger». */
  const provisionalText = $derived.by(() => {
    if (!def || !worth?.provisional) return ''
    const choice = choicesOf(def).find((c) => c.id === worth.provisional?.choice)
    const option = choice?.options.find((o) => o.id === worth.provisional?.option)
    const pathwayStep = def.stages
      .flatMap((stage) => stage.steps)
      .find((s) => 'kind' in s && s.kind === 'pathway' && s.from === worth.provisional?.choice)
    if (!option || !pathwayStep || !('per' in pathwayStep) || typeof pathwayStep.per !== 'string')
      return ''
    const [metabolite, compartment] = pathwayStep.per.split('@')
    const carrier = `${shortName(graph, metabolite)}${compartment ? ` i ${compartmentName(compartment)}` : ''}`
    return JOURNEY_UI.worthProvisional(carrier, option.label.toLowerCase())
  })

  const math = $derived(def ? mathSoFar(def, result, index) : { stages: [], cash: [] })
  const mathCash = $derived(mergeCash(math.cash))
  const checks = $derived(journey.checksAt(index))

  const enzymeShort = (reactionId: string) => guardedEnzymeName(graph, reactionId)

  const reactionStep = $derived(
    !!entry && (!!entry.sub || (!!entry.step && 'reaction' in entry.step)),
  )
  const accounted = $derived(
    !!entry && (!!entry.sub || (!!entry.step && 'reaction' in entry.step && entry.step.account)),
  )
</script>

{#if part !== 'notes' || (step && !summary) || holding}
  <section
    class="jl"
    class:jl-notes={part === 'notes'}
    aria-label={def ? JOURNEY_UI.ledger(per) : undefined}
  >
    {#if part !== 'notes'}
      <h3 class="jl-head">
        {JOURNEY_UI.ledger(per)} <span>{JOURNEY_UI.ledgerSub}</span>
      </h3>
      <div class="jl-cells">
        {#each cells as cell (cell.key)}
          <div class="jl-cell" class:hit={cell.delta !== 0} class:down={cell.delta < 0}>
            <span class="jl-top">
              <span class="jl-n">{formatAmount(cell.value)}</span>
              {#if cell.delta !== 0}
                <span class="jl-d" class:up={cell.delta > 0}>{formatSigned(cell.delta)}</span>
              {/if}
            </span>
            <span class="jl-l">{cell.head}</span>
            {#if cell.small && !compact}
              <span class="jl-s" title={cell.full}>
                {#if cell.segments}
                  {#each cell.segments as segment, i (i)}
                    {#if segment.keep}
                      <span class="jl-keep">{segment.text}</span>
                    {:else}
                      {segment.text}
                    {/if}
                  {/each}
                {:else}
                  {cell.small}
                {/if}
              </span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}

    {#if part !== 'cells' && !compact && holding}
      <p class="jl-math jl-muted">{JOURNEY_UI.ledgerHolds}</p>
    {:else if part !== 'cells' && !compact && step && !summary}
      {#if step.terms.length > 0 || cash.length > 0}
        <p class="jl-math">
          <b>{JOURNEY_UI.thisStep}</b>
          {#if cash.length > 0}
            {#each cash as term, i (i)}
              {#if i > 0}<br />{/if}
              {cashTermText(graph, term)}
              {atpName}
            {/each}
          {:else}
            {step.terms.map(termText).join(', ')}
          {/if}
        </p>
      {:else if reactionStep && accounted}
        <p class="jl-math jl-muted">{JOURNEY_UI.noChange}</p>
      {/if}

      {#if protons}
        <p class="jl-math">
          <b>{JOURNEY_UI.perCarrier(protons.carrier)}</b>
          {#each protons.terms as term, i (i)}
            {i > 0 ? ' + ' : ''}{term.count} <span class="jl-muted">({term.who})</span>
          {/each}
          = <b>{protons.sum} {protons.pumped}</b>.
          {#if def?.pumped?.lecture === false}
            <span class="jr-src jr-not-lecture">{JOURNEY_UI.notLectureSum}</span>
          {/if}
          {#if step.pairs !== null}
            <span class="jl-muted">{JOURNEY_UI.pairs(formatAmount(step.pairs), per)}</span>
          {/if}
        </p>
      {/if}

      {#if worth?.open}
        <p class="jl-worth">
          {JOURNEY_UI.worth} <b>{formatAmount(worth.worth)} {atpName}</b>
          {JOURNEY_UI.worthTail}
          {#if provisionalText}<span class="jl-muted jl-note">{provisionalText}</span>{/if}
          {#if underwayText}<span class="jl-muted jl-note">{underwayText}</span>{/if}
        </p>
      {:else if (step.totals[def?.ledger[0].key ?? ''] ?? 0) < 0}
        <p class="jl-worth">
          {JOURNEY_UI.invested}
          <b>{formatAmount(-(step.totals[def?.ledger[0].key ?? ''] ?? 0))} {atpName}</b>
        </p>
      {/if}

      <details class="jl-more">
        <summary>{JOURNEY_UI.showMath}</summary>
        <table class="jl-table">
          {#each math.stages as group (group.stage.id)}
            <tbody>
              <tr class="jl-sec"><th colspan="3" scope="colgroup">{group.stage.title}</th></tr>
              {#each group.rows as row (row.row.key)}
                <tr>
                  <th scope="row">{row.row.label}</th>
                  <td>
                    {#each row.terms as term, i (i)}
                      <span class="jl-term">
                        {formatSigned(term.perRun)}{term.times !== 1
                          ? ` × ${formatAmount(term.times)}`
                          : ''}
                        <i>
                          {enzymeShort(term.reaction)}{term.as
                            ? `, ${shortName(graph, term.as)} (${shortName(graph, term.metabolite)})`
                            : row.row.from[0] !== term.metabolite
                              ? `, ${shortName(graph, term.metabolite)}`
                              : ''}
                        </i>
                      </span>
                    {/each}
                  </td>
                  <td class="jl-r">{formatSigned(row.sum)}</td>
                </tr>
              {/each}
            </tbody>
          {/each}
          {#if mathCash.length > 0}
            <tbody>
              <tr class="jl-sec"><th colspan="3" scope="colgroup">{JOURNEY_UI.mathCash}</th></tr>
              {#each mathCash as term, i (i)}
                <tr>
                  <th scope="row">{shortName(graph, term.metabolite)}</th>
                  <td>{cashTermText(graph, term)}</td>
                  <td class="jl-r">{formatSigned(term.amount)}</td>
                </tr>
              {/each}
            </tbody>
          {/if}
        </table>
        {#if checks.length > 0}
          <ul class="jl-checks" aria-label={JOURNEY_UI.checks}>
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
        {#if mathCash.length > 0 && def}
          <div class="jl-math jl-muted">
            {JOURNEY_UI.rates}:
            <JourneyRates {graph} journey={def} />
          </div>
        {/if}
      </details>
    {/if}
  </section>
{/if}
