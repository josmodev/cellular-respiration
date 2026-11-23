<!--
  Informasjonspanelet for én vei (design/SPEC.md 3.5). En bygget vei viser sammendraget,
  nettolikningen (regnet ut fra trinnene), nøkkeltall og trinnlisten, med reguleringen og
  kildene i egne faner. En planlagt vei viser sammendraget (om det finnes), hvor den kobles
  til kartet, merknaden og moduluken åpent, og kildene i en seksjon nederst. En vei som er skrevet, men ikke tegnet ennå (status drafted), vises som
  en bygget vei, med et notat om at trinnene foreløpig bare står i banearket.
-->
<script lang="ts">
  import type { FocusScope } from '../../derive/focus'
  import { type LedgerEntry, ledgerEntries, pathwayLedger } from '../../derive/energy'
  import { weekIndex } from '../../derive/moduleWeeks'
  import { type Graph, pathwaySteps } from '../../model/graph'
  import { fullName, nameTerm, shortName } from '../../model/names'
  import type { Pathway } from '../../model/schema'
  import { app, type SelectableKind } from '../../store/app.svelte'
  import { getStructure, pairOf } from '../../structure'
  import Icon from '../../ui/Icon.svelte'
  import {
    formatCoefficient,
    formatNumber,
    formatSigned,
    PANEL_UI,
    PATHWAY_STATUS_LABELS,
    UI,
  } from '../nb'
  import Disclosure from './Disclosure.svelte'
  import HeldText from './HeldText.svelte'
  import { additionParts, panelStatus, pathwayFamily } from './info'
  import KeyTiles, { type Tile } from './KeyTiles.svelte'
  import MoreText from './MoreText.svelte'
  import OpenNote from './OpenNote.svelte'
  import WeekInfo from './WeekInfo.svelte'
  import AdditionNote from './AdditionNote.svelte'
  import PanelHeader, { type HeaderTag } from './PanelHeader.svelte'
  import PanelTabs from './PanelTabs.svelte'
  import { hiddenInReaction, metaboliteHidden, selftestActive } from './selftest'
  import SourcesPane from './SourcesPane.svelte'

  interface Props {
    graph: Graph
    pathway: Pathway
    focus?: { kind: SelectableKind; choices: readonly string[]; focus: FocusScope | null }
  }

  let { graph, pathway, focus }: Props = $props()

  type TabId = 'overview' | 'regulation' | 'sources'
  let tab = $state<TabId>('overview')
  let tabsEl = $state<PanelTabs<TabId>>()

  const planned = $derived(pathway.status === 'planned')
  /** Modulukene veien hører til (src/derive/moduleWeeks.ts). */
  const weeks = $derived(weekIndex(graph).pathways.get(pathway.id))
  const steps = $derived(pathwaySteps(graph, pathway.id))
  const net = $derived(ledgerEntries(graph, pathwayLedger(graph, pathway.id)))
  const isMain = (e: LedgerEntry) => e.metabolite?.kind === 'main'
  const used = $derived(net.filter((e) => e.amount < 0))
  const made = $derived(net.filter((e) => e.amount > 0))
  /** «per glukose»: utelatt når stoffet er skjult for selvtest (det ville røpet svaret). */
  const per = $derived(
    pathway.per && !metaboliteHidden(graph, pathway.per)
      ? graph.metabolites.get(pathway.per)?.name.nb
      : undefined,
  )

  /** Metabolittene som har en forgrening til denne veien, med teksten som står der. */
  const connections = $derived(
    [...graph.metabolites.values()].flatMap((m) =>
      m.junctions
        .filter((j) => j.pathway === pathway.id)
        .map((j) => ({ metabolite: m, note: j.note })),
    ),
  )

  const phases = $derived.by(() => {
    const groups: { phase: string | undefined; steps: typeof steps }[] = []
    for (const step of steps) {
      const last = groups[groups.length - 1]
      if (last && last.phase === step.step.phase) last.steps.push(step)
      else groups.push({ phase: step.step.phase, steps: [step] })
    }
    return groups
  })

  /** Fortegnet farges bare for bærere som finnes i to former (`pair` i strukturfilene). */
  function carrier(id: string): boolean {
    const structure = getStructure(id)
    return structure !== undefined && pairOf(structure) !== undefined
  }

  /** Fliser for det veien gir av bærere (ATP, NADH …); resten står i regnestykket. */
  const TILE_LIMIT = 3
  const gains = $derived(made.filter((e) => !isMain(e) && carrier(e.id)))
  const tiles = $derived(
    gains.slice(0, TILE_LIMIT).map((entry): Tile => ({
      key: entry.id,
      value: formatSigned(entry.amount),
      // Samme regel som nettolikningen (entryName): et skjult stoff står som «?».
      unit: metaboliteHidden(graph, entry.id)
        ? '?'
        : entry.metabolite
          ? shortName(entry.metabolite.name)
          : entry.id,
      label: per ? `per ${per}` : PANEL_UI.made,
      tone: 'gain',
    })),
  )

  const tags = $derived.by((): HeaderTag[] => {
    const topology = pathway.topology ? PANEL_UI.topology[pathway.topology] : ''
    return topology ? [{ key: 'topology', text: topology, tone: 'neutral', micro: 'spiral' }] : []
  })
  const units = $derived([{ key: 'pathway', label: PANEL_UI.thePathway, review: pathway.review }])
  const status = $derived(panelStatus([pathway.review]))
  /** Forbeholdene i merknaden (Kilder), vist i Oversikt med merket «tillegg». */
  const additions = $derived(additionParts([pathway.review.note]))
  const place = $derived(
    pathway.compartments.map((id) => graph.compartments.get(id)?.name.nb ?? id).join(' · ') ||
      undefined,
  )
  const aliases = $derived(
    pathway.name.aliases.length > 0
      ? `${UI.aliases} ${pathway.name.aliases.join(', ')}`
      : undefined,
  )
  /**
   * Aliasene nevner ofte enzymet eller stoffet veien er oppkalt etter («PDH-komplekset»).
   * Under selvtest står de derfor ikke i hodet, men bak «Vis teksten likevel» i Oversikt.
   */
  const aliasesHeld = $derived(aliases !== undefined && selftestActive())
  const sub = $derived(aliasesHeld ? undefined : aliases)

  const tabs = $derived([
    { id: 'overview' as const, label: PANEL_UI.overview },
    ...(pathway.regulationSummary
      ? [{ id: 'regulation' as const, label: PANEL_UI.regulation }]
      : []),
    { id: 'sources' as const, label: PANEL_UI.sources, count: pathway.review.sources.length },
  ])

  function open(id: TabId): void {
    tabsEl?.choose(id)
  }

  function stepHidden(step: (typeof steps)[number]): boolean {
    return step.enzyme
      ? app.isHidden('enzymes', step.enzyme.id)
      : hiddenInReaction(step.reaction).length > 0
  }
</script>

{#snippet entryName(entry: LedgerEntry)}
  {#if metaboliteHidden(graph, entry.id)}<button
      type="button"
      class="dp-blank"
      onclick={() => app.reveal('metabolites', entry.id)}
      aria-label={UI.hiddenName}
    >
      ?
    </button>{:else}{entry.metabolite
      ? isMain(entry)
        ? entry.metabolite.name.nb
        : shortName(entry.metabolite.name)
      : entry.id}{/if}
{/snippet}

{#snippet side(entries: LedgerEntry[])}
  <!-- «+ 6 PPᵢ» holdes samlet, så et pluss aldri blir stående alene på slutten av en linje. -->
  {#each entries as entry, i (entry.id)}
    <span class="ip-eq-unit">
      {#if i > 0}<span aria-hidden="true">+</span>{/if}
      <span>{formatCoefficient(Math.abs(entry.amount))}{@render entryName(entry)}</span>
    </span>
  {/each}
{/snippet}

<PanelHeader
  icon="route"
  over={[`${UI.pathway} · ${PATHWAY_STATUS_LABELS[pathway.status]}`]}
  title={pathway.name.nb}
  {sub}
  term={nameTerm(pathway.name)}
  {status}
  onstatus={planned ? undefined : () => open('sources')}
  {tags}
  {weeks}
  {place}
  family={pathwayFamily(graph, pathway.id)}
  focus={focus ? { graph, ...focus } : undefined}
/>

{#if planned}
  <div class="ip-body ip-stack">
    <!-- Har veien et sammendrag, er det ingressen, og «planlagt» står dempet over. -->
    <p class={pathway.summary ? 'ip-muted' : 'ip-lead'}>{UI.planned}</p>
    {#if (aliasesHeld && aliases) || pathway.summary}
      <HeldText text={pathway.summary ?? ''} force={aliasesHeld}>
        {#if aliasesHeld && aliases}<p class="ip-muted">{aliases}</p>{/if}
        {#if pathway.summary}
          <MoreText text={pathway.summary} max={260} class="ip-lead" />
        {/if}
      </HeldText>
    {/if}
    {#if pathway.review.note}<OpenNote note={pathway.review.note} />{/if}
    {#if connections.length > 0}
      <section class="ip-block">
        <h3 class="ip-label">
          {UI.connectsAt} <span class="ip-label-n">({connections.length})</span>
        </h3>
        <ul class="ip-rows ip-rows-two">
          {#each connections as connection, i (i)}
            {@const hidden = metaboliteHidden(graph, connection.metabolite.id)}
            <li>
              <div>
                {#if hidden}
                  <button
                    type="button"
                    class="dp-blank"
                    onclick={() => app.reveal('metabolites', connection.metabolite.id)}
                    aria-label={UI.hiddenName}
                  >
                    ?
                  </button>
                {:else}
                  <button
                    type="button"
                    class="ip-row-1"
                    onclick={() => app.select({ kind: 'metabolite', id: connection.metabolite.id })}
                  >
                    {fullName(connection.metabolite.name)}
                  </button>
                  <HeldText text={connection.note}>
                    <p class="ip-row-3">{connection.note}</p>
                  </HeldText>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if weeks}<WeekInfo {graph} {weeks} />{/if}
    <div class="ip-secs">
      <Disclosure
        type="sources"
        icon="book-open"
        title={PANEL_UI.sources}
        summary={PANEL_UI.sourceCount(pathway.review.sources.length)}
      >
        <SourcesPane {graph} {units} flat notes={false} />
      </Disclosure>
    </div>
  </div>
{:else}
  <PanelTabs bind:this={tabsEl} bind:active={tab} label={PANEL_UI.tabs(pathway.name.nb)} {tabs}>
    {#snippet panel(id)}
      {#if id === 'overview'}
        {#if pathway.status === 'drafted'}
          <p class="ip-muted">{UI.drafted}</p>
        {/if}
        <!-- Aliasene (under selvtest) og sammendraget bak én «Vis teksten likevel». -->
        {#if (aliasesHeld && aliases) || pathway.summary}
          <HeldText text={pathway.summary ?? ''} force={aliasesHeld}>
            {#if aliasesHeld && aliases}<p class="ip-muted">{aliases}</p>{/if}
            {#if pathway.summary}
              <MoreText text={pathway.summary} max={260} class="ip-lead" />
            {/if}
          </HeldText>
        {/if}

        {#if net.length > 0}
          <div class="ip-block">
            <p class="ip-label">{UI.net}</p>
            <div class="ip-eq" role="group" aria-label={UI.net}>
              <p class="ip-eq-main">
                {@render side(used.filter(isMain))}
                <span class="ip-eq-keep">
                  <span class="ip-arrow">
                    <Icon name="arrow-right" size={20} /><span class="ip-sr">→</span>
                  </span>
                  {#if made.filter(isMain)[0]}
                    <span>
                      {formatCoefficient(
                        Math.abs(made.filter(isMain)[0].amount),
                      )}{@render entryName(made.filter(isMain)[0])}
                    </span>
                  {/if}
                </span>
                {#each made.filter(isMain).slice(1) as entry (entry.id)}
                  <span aria-hidden="true">+</span>
                  <span>{formatCoefficient(Math.abs(entry.amount))}{@render entryName(entry)}</span>
                {/each}
              </p>
              {#if used.some((e) => !isMain(e))}
                <p class="ip-eq-co">
                  <span class="ip-eq-key">{PANEL_UI.netIn}</span>
                  <span class="ip-eq-terms">{@render side(used.filter((e) => !isMain(e)))}</span>
                </p>
              {/if}
              {#if made.some((e) => !isMain(e))}
                <p class="ip-eq-co">
                  <span class="ip-eq-key">{PANEL_UI.netOut}</span>
                  <span class="ip-eq-terms">{@render side(made.filter((e) => !isMain(e)))}</span>
                </p>
              {/if}
              <p class="ip-eq-caption">
                <Icon name="info" />{per ? `${UI.netHint} ${PANEL_UI.perOne(per)}` : UI.netHint}
              </p>
            </div>
          </div>
        {/if}

        {#if tiles.length > 0}
          <KeyTiles {tiles} more={Math.max(0, gains.length - TILE_LIMIT)}>
            {#snippet calc()}
              <table class="ip-calc-table">
                <tbody>
                  {#each net as entry (entry.id)}
                    <tr>
                      <td>{@render entryName(entry)}</td>
                      <td>{formatSigned(entry.amount)}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
              <p class="ip-calc-note"><Icon name="calculator" />{UI.netHint}</p>
            {/snippet}
          </KeyTiles>
        {/if}

        {#if steps.length > 0}
          <section class="ip-block">
            <h3 class="ip-label">
              {UI.steps} <span class="ip-label-n">({steps.length})</span>
              <a class="ip-textlink ip-label-right" href="#/ark/{pathway.id}">
                <Icon name="scroll-text" />{UI.openSheet}
              </a>
            </h3>
            <ol class="ip-steps">
              {#each phases as group, g (g)}
                {#if group.phase}<li class="ip-phase">{group.phase}</li>{/if}
                {#each group.steps as step (step.index)}
                  <li>
                    <span class="ip-step-no">{step.number}</span>
                    <button
                      type="button"
                      class="ip-step-name"
                      class:ip-step-hidden={stepHidden(step)}
                      onclick={() => app.flyTo({ kind: 'reaction', id: step.reaction.id })}
                    >
                      {#if stepHidden(step)}
                        {UI.hiddenStep}
                      {:else}
                        {step.enzyme ? step.enzyme.name.nb : step.reaction.name.nb}
                      {/if}
                    </button>
                    {#if step.step.times !== 1}
                      <span class="ip-step-end">×{formatNumber(step.step.times)}</span>
                    {:else}
                      <span></span>
                    {/if}
                  </li>
                {/each}
              {/each}
            </ol>
          </section>
        {/if}

        <AdditionNote parts={additions} onsources={() => open('sources')} />
      {:else if id === 'regulation'}
        {#if pathway.regulationSummary}
          <HeldText text={pathway.regulationSummary}>
            <p class="ip-lead">{pathway.regulationSummary}</p>
          </HeldText>
        {/if}
      {:else}
        <SourcesPane {graph} {units} {weeks} />
      {/if}
    {/snippet}
  </PanelTabs>
{/if}
