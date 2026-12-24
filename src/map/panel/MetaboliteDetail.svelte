<!--
  Informasjonspanelet for én metabolitt (design/SPEC.md 3.4): hva stoffet er, hvilke trinn
  som danner og bruker det, hvor det grener av til andre veier, og hvilke trinn det
  regulerer. Alt slås opp i grafen.

  Oversikt: ingress (merknaden), fliser (karbon, trinn som danner, trinn som bruker),
  «Regulerer» i kort form, «Dannes av» og «Brukes av» (fire rader, så «Vis alle (N)») og
  seksjonene Forgreninger · Kan ikke krysse · 3D-struktur. Strukturformelen står i en seksjon
  rett etter ingressen, før listene (design/SPEC.md 7.4).
-->
<script lang="ts">
  import type { FocusScope } from '../../derive/focus'
  import { consumersOf, type Graph, producersOf, regulatedBy } from '../../model/graph'
  import { fullName, nameTerm, shortName } from '../../model/names'
  import type { Metabolite, Reaction, Review } from '../../model/schema'
  import { app, type SelectableKind } from '../../store/app.svelte'
  import { getStructure, pairOf } from '../../structure'
  import Icon from '../../ui/Icon.svelte'
  import type { IconName } from '../../ui/icons'
  import { METABOLITE_KIND_LABELS, PANEL_UI, PATHWAY_STATUS_LABELS, UI } from '../nb'
  import Disclosure from './Disclosure.svelte'
  import HeldText from './HeldText.svelte'
  import AdditionNote from './AdditionNote.svelte'
  import {
    additionParts,
    commonFamily,
    hasAddition,
    panelStatus,
    reactionFamily,
    sectionFlags,
  } from './info'
  import KeyTiles from './KeyTiles.svelte'
  import HistologyLinks from './HistologyLinks.svelte'
  import MoreText from './MoreText.svelte'
  import PairFigure from './PairFigure.svelte'
  import PanelHeader from './PanelHeader.svelte'
  import PanelTabs from './PanelTabs.svelte'
  import ProteinSection from './ProteinSection.svelte'
  import RegRow from './RegRow.svelte'
  import RegSummary from './RegSummary.svelte'
  import { hiddenInReaction, neutralStepName } from './selftest'
  import SourcesPane from './SourcesPane.svelte'
  import StructureFigure from './StructureFigure.svelte'

  interface Props {
    graph: Graph
    metabolite: Metabolite
    focus?: { kind: SelectableKind; choices: readonly string[]; focus: FocusScope | null }
  }

  let { graph, metabolite, focus }: Props = $props()

  const producers = $derived(producersOf(graph, metabolite.id))
  const consumers = $derived(consumersOf(graph, metabolite.id))
  const targets = $derived(regulatedBy(graph, metabolite.id))
  const structure = $derived(getStructure(metabolite.id))
  // Den andre formen av et par (NAD⁺ og NADH, ATP og ADP): tegnes ved siden av, med
  // forskjellen uthevet.
  const partner = $derived(structure ? pairOf(structure) : undefined)

  // Oversikten er tom for stoffer som bare er regulatorer. Da åpnes panelet på «Regulering».
  const hasCore = $derived(
    !!structure ||
      !!metabolite.note ||
      metabolite.carbons !== undefined ||
      producers.length > 0 ||
      consumers.length > 0 ||
      metabolite.junctions.length > 0 ||
      metabolite.cannotCross.length > 0,
  )
  const hasRegulation = $derived(targets.length > 0)

  type TabId = 'overview' | 'regulation' | 'sources'
  let chosen = $state<TabId | null>(null)
  const tab = $derived<TabId>(chosen ?? (!hasCore && hasRegulation ? 'regulation' : 'overview'))
  let tabsEl = $state<PanelTabs<TabId>>()

  /** Under selvtest: trinnet røper et navn som er skjult (enzymet eller et hovedstoff). */
  function stepHidden(reaction: Reaction): boolean {
    return hiddenInReaction(reaction).length > 0
  }

  /** Enzymnavnet er skjult (eller, for et trinn uten enzym, reaksjonsnavnet ville røpet noe). */
  function nameHidden(reaction: Reaction): boolean {
    return reaction.enzyme ? app.isHidden('enzymes', reaction.enzyme) : stepHidden(reaction)
  }

  function stepName(reaction: Reaction): string {
    if (nameHidden(reaction)) return neutralStepName(graph, reaction)
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    return enzyme ? shortName(enzyme.name) : reaction.name.nb
  }

  function isozymeName(reaction: Reaction, isozymeId: string | undefined): string | null {
    if (!isozymeId) return null
    const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
    return enzyme?.isozymes.find((i) => i.id === isozymeId)?.name.nb ?? isozymeId
  }

  const KIND_ICON: Record<Metabolite['kind'], IconName> = {
    main: 'hexagon',
    currency: 'zap',
    ion: 'zap',
    'electron-carrier': 'zap',
    'regulator-only': 'sliders-horizontal',
    signal: 'network',
  }

  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
  const pairChecked = $derived(
    !!structure &&
      !!partner &&
      structure.review.status === 'checked' &&
      partner.review.status === 'checked',
  )

  const units = $derived([
    { key: 'metabolite', label: PANEL_UI.theMetabolite, review: metabolite.review },
    // Tegningen har sin egen kontroll (uten kildeliste): status og merknad står her.
    ...(structure
      ? [
          {
            key: 'structure',
            label: UI.structure,
            review: {
              status: structure.review.status,
              sources: [],
              ...(structure.review.note ? { note: structure.review.note } : {}),
            } satisfies Review,
          },
        ]
      : []),
  ])
  const status = $derived(panelStatus([metabolite.review]))
  const structureFlags = $derived(
    structure ? sectionFlags(structure.review.status, status) : { draft: false, checked: false },
  )
  /** Forbeholdene i merknadene (Kilder), vist i Oversikt med merket «tillegg». */
  const additions = $derived(additionParts(units.map((u) => u.review.note)))

  const tabs = $derived([
    ...(hasCore ? [{ id: 'overview' as const, label: PANEL_UI.overview }] : []),
    ...(hasRegulation
      ? [{ id: 'regulation' as const, label: PANEL_UI.regulation, count: targets.length }]
      : []),
    {
      id: 'sources' as const,
      label: PANEL_UI.sources,
      count: units.reduce((n, u) => n + u.review.sources.length, 0),
    },
  ])

  const LIST_SHOWN = 4
  let allProducers = $state(false)
  let allConsumers = $state(false)

  function open(id: TabId): void {
    chosen = id
    tabsEl?.choose(id)
  }

  const junctionSummary = $derived(
    metabolite.junctions
      .map((j) => graph.pathways.get(j.pathway)?.name.nb ?? j.pathway)
      .filter((name, i, all) => all.indexOf(name) === i)
      .join(' · '),
  )
  const cannotCrossText = $derived(
    metabolite.cannotCross.map((id) => graph.compartments.get(id)?.name.nb ?? id).join(', '),
  )
  const uid = $props.id()
</script>

{#snippet rows(list: Reaction[], all: boolean, id: string)}
  <ul class="ip-rows" {id}>
    {#each list as reaction, i (reaction.id)}
      {@const family = reactionFamily(graph, reaction)}
      <li hidden={!all && i >= LIST_SHOWN}>
        <span class="ip-dot" style:--ip-dot={family ? `var(--fam-${family})` : undefined}></span>
        <div>
          <button
            type="button"
            class="ip-row-1"
            onclick={() => app.select({ kind: 'reaction', id: reaction.id })}
          >
            {stepName(reaction)}
          </button>
          <!-- Reaksjonsnavnet nevner stoffene og antyder enzymet. -->
          {#if !stepHidden(reaction)}
            <p class="ip-row-2">{reaction.name.nb}</p>
          {/if}
        </div>
        <span class="ip-row-end">
          {graph.compartments.get(reaction.compartment)?.name.nb ?? ''}
        </span>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet stepList(label: string, list: Reaction[], which: 'producers' | 'consumers')}
  {@const all = which === 'producers' ? allProducers : allConsumers}
  <section class="ip-block" aria-labelledby="{uid}-{which}">
    <h3 class="ip-label" id="{uid}-{which}">
      {label} <span class="ip-label-n">({list.length})</span>
    </h3>
    {@render rows(list, all, `${uid}-${which}-list`)}
    {#if list.length > LIST_SHOWN}
      <button
        type="button"
        class="ip-showall"
        aria-expanded={all}
        aria-controls="{uid}-{which}-list"
        onclick={() =>
          which === 'producers' ? (allProducers = !allProducers) : (allConsumers = !allConsumers)}
      >
        {all ? PANEL_UI.showFewer : PANEL_UI.showAll(list.length)}<Icon name="chevron-down" />
      </button>
    {/if}
  </section>
{/snippet}

<PanelHeader
  icon={KIND_ICON[metabolite.kind]}
  over={[cap(METABOLITE_KIND_LABELS[metabolite.kind])]}
  title={metabolite.name.nb}
  sub={metabolite.name.aliases.length > 0
    ? `${UI.aliases} ${metabolite.name.aliases.join(', ')}`
    : undefined}
  term={nameTerm(metabolite.name)}
  {status}
  onstatus={() => open('sources')}
  tags={metabolite.hub ? [{ key: 'hub', text: cap(UI.hub), tone: 'neutral', micro: 'hub' }] : []}
  family={commonFamily(graph, [...producers, ...consumers])}
  focus={focus ? { graph, ...focus } : undefined}
/>

<PanelTabs
  bind:this={tabsEl}
  bind:active={() => tab, (id) => (chosen = id)}
  label={PANEL_UI.tabs(metabolite.name.nb)}
  {tabs}
>
  {#snippet panel(id)}
    {#if id === 'overview'}
      {#if metabolite.note}<MoreText text={metabolite.note} class="ip-lead" />{/if}

      <!-- Strukturformelen rett etter ingressen (design/SPEC.md 7.4), før listene. -->
      {#if structure}
        <div class="ip-secs">
          <Disclosure
            type="structure"
            icon="hexagon"
            title={UI.structure}
            summary={structure.drawnAs}
            draft={structureFlags.draft}
            checked={structureFlags.checked}
            addition={hasAddition([structure.review.note])}
            lazy
          >
            <StructureFigure {structure} name={metabolite.name.nb} bare />
            {#if partner && !app.isHidden('structures', structure.id)}
              <section class="md-pair" aria-label={UI.pair}>
                <h4 class="ip-label">
                  {UI.pair}
                  {#if pairChecked}
                    <span class="ip-flag tone-green">
                      <Icon micro="checked" />{PANEL_UI.checked}
                    </span>
                  {:else}
                    <span class="ip-flag tone-amber" title={UI.draftHint}>
                      <Icon micro="draft" />{PANEL_UI.draft}
                    </span>
                  {/if}
                </h4>
                <PairFigure {graph} first={structure} second={partner} current={metabolite.id} />
                <p class="ip-muted">{UI.pairHint}</p>
              </section>
            {/if}
          </Disclosure>
        </div>
      {/if}

      {#if metabolite.carbons !== undefined || producers.length + consumers.length > 0}
        <KeyTiles
          tiles={[
            ...(metabolite.carbons !== undefined
              ? [{ key: 'carbons', value: String(metabolite.carbons), label: PANEL_UI.carbons }]
              : []),
            { key: 'producers', value: String(producers.length), label: PANEL_UI.stepsMaking },
            { key: 'consumers', value: String(consumers.length), label: PANEL_UI.stepsUsing },
          ]}
        />
      {/if}

      {#if hasRegulation}
        <RegSummary
          label={UI.regulates}
          items={targets.map((hit) => ({
            effect: hit.regulation.effect,
            name: stepName(hit.reaction),
            indirect: hit.regulation.mechanism === 'indirect',
            hidden: false,
          }))}
          onopen={() => open('regulation')}
        />
      {/if}

      {#if producers.length > 0}{@render stepList(UI.producedBy, producers, 'producers')}{/if}
      {#if consumers.length > 0}{@render stepList(UI.consumedBy, consumers, 'consumers')}{/if}

      <HistologyLinks {graph} group="metabolites" id={metabolite.id} />

      <AdditionNote parts={additions} onsources={() => open('sources')} />

      <div class="ip-secs">
        {#if metabolite.junctions.length > 0}
          <Disclosure
            type="junctions"
            icon="git-fork"
            title={UI.junctions}
            summary={junctionSummary}
            addition={hasAddition(metabolite.junctions.map((j) => j.note))}
          >
            <ul class="ip-rows ip-rows-two">
              {#each metabolite.junctions as junction, i (i)}
                {@const pathway = graph.pathways.get(junction.pathway)}
                <li>
                  <div>
                    <button
                      type="button"
                      class="ip-row-1"
                      onclick={() => app.select({ kind: 'pathway', id: junction.pathway })}
                    >
                      {pathway ? fullName(pathway.name) : junction.pathway}
                    </button>
                    <HeldText text={junction.note}>
                      <p class="ip-row-3">{junction.note}</p>
                    </HeldText>
                  </div>
                  {#if pathway}
                    <span class="ip-row-end">{PATHWAY_STATUS_LABELS[pathway.status]}</span>
                  {/if}
                </li>
              {/each}
            </ul>
          </Disclosure>
        {/if}

        {#if metabolite.cannotCross.length > 0}
          <Disclosure
            type="cannot-cross"
            icon="membrane"
            title={UI.cannotCross}
            summary={cannotCrossText}
          >
            <p>{cannotCrossText}</p>
          </Disclosure>
        {/if}

        <ProteinSection {graph} metaboliteId={metabolite.id} />
      </div>
    {:else if id === 'regulation'}
      <section class="ip-reg-group">
        <h3 class="ip-label">
          {UI.regulates} <span class="ip-label-n">({targets.length})</span>
        </h3>
        <ul>
          {#each targets as hit, i (i)}
            <RegRow
              regulation={hit.regulation}
              title={stepName(hit.reaction)}
              isozyme={isozymeName(hit.reaction, hit.regulation.isozyme)}
              onopen={() => app.select({ kind: 'reaction', id: hit.reaction.id })}
              masked={nameHidden(hit.reaction)}
            />
          {/each}
        </ul>
      </section>
      <!-- Uten Oversikt (bare regulator) står 3D-strukturen og forbeholdene her. -->
      {#if !hasCore}
        <AdditionNote parts={additions} onsources={() => open('sources')} />
        <div class="ip-secs"><ProteinSection {graph} metaboliteId={metabolite.id} /></div>
      {/if}
    {:else}
      <SourcesPane {graph} {units} />
    {/if}
  {/snippet}
</PanelTabs>
