<!--
  Detaljer for ett trinn: reaksjonen og enzymet som katalyserer den. Vises både når
  reaksjonen og når enzymet er valgt. All tekst kommer fra innholdet (content/).
-->
<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { ledgerEntries, reactionLedger } from '../../derive/energy'
  import { weekIndex } from '../../derive/moduleWeeks'
  import { type Graph, pathwaysOfReaction, productsOf, substratesOf } from '../../model/graph'
  import { fullName, shortName } from '../../model/names'
  import type { Participant, Reaction, Regulation } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { SHOW_SUBUNITS_EVENT } from '../complex'
  import {
    COFACTOR_ROLE_LABELS,
    FLAG_LABELS,
    formatCoefficient,
    formatNumber,
    formatSigned,
    tissueLabel,
    UI,
  } from '../nb'
  import CofactorStructures from './CofactorStructures.svelte'
  import ProteinSection from './ProteinSection.svelte'
  import ReactionStructures from './ReactionStructures.svelte'
  import RegulationItem from './RegulationItem.svelte'
  import ReviewFooter from './ReviewFooter.svelte'
  import { metaboliteHidden, stepEyebrow } from './selftest'
  import SubunitList from './SubunitList.svelte'
  import Tabs from './Tabs.svelte'
  import WeekInfo from './WeekInfo.svelte'
  import WeekTags from './WeekTags.svelte'

  interface Props {
    graph: Graph
    reaction: Reaction
  }

  let { graph, reaction }: Props = $props()

  let tab = $state<'core' | 'regulation'>('core')

  // Et klikk på tegnet for komplekset på kartet (E1, E2, E3) ruller hit: delenzymene
  // står langt nede i panelet, og blinker kort så man ser hvor man havnet.
  let subunitsEl = $state<HTMLElement>()
  let subunitsFlash = $state(false)
  onMount(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const show = () => {
      tab = 'core'
      void tick().then(() => {
        if (!subunitsEl) return
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        subunitsEl.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
        subunitsFlash = true
        clearTimeout(timer)
        timer = setTimeout(() => (subunitsFlash = false), 1800)
      })
    }
    window.addEventListener(SHOW_SUBUNITS_EVENT, show)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(SHOW_SUBUNITS_EVENT, show)
    }
  })

  const enzyme = $derived(reaction.enzyme ? (graph.enzymes.get(reaction.enzyme) ?? null) : null)
  /** Modulukene trinnet hører til, og støtteukene som markerer det (src/derive/moduleWeeks.ts). */
  const weeks = $derived(weekIndex(graph).reactions.get(reaction.id))
  const supportWeeks = $derived(weekIndex(graph).support.get(reaction.id) ?? [])
  const hits = $derived(
    pathwaysOfReaction(graph, reaction.id).filter((h) => h.pathway.status === 'active'),
  )

  const sides = $derived({
    mainIn: substratesOf(reaction, 'forward', 'main'),
    mainOut: productsOf(reaction, 'forward', 'main'),
    coIn: substratesOf(reaction, 'forward', 'co'),
    coOut: productsOf(reaction, 'forward', 'co'),
  })

  function nameOf(p: Participant): string {
    const metabolite = graph.metabolites.get(p.m)
    if (!metabolite) return p.m
    return p.role === 'main' ? metabolite.name.nb : shortName(metabolite.name)
  }

  function roomName(id: string): string {
    return graph.compartments.get(id)?.name.nb ?? id
  }

  /** Regnskapet uten hovedstoffene: det trinnet koster og gir i kofaktorer. */
  function coLedger(times: number, dir: 'forward' | 'reverse' = 'forward') {
    return ledgerEntries(graph, reactionLedger(reaction, dir, times)).filter(
      (e) => e.metabolite?.kind !== 'main',
    )
  }

  const perPass = $derived(coLedger(1))
  const perPathway = $derived(
    hits
      .filter((h) => h.step.times !== 1)
      .map((h) => {
        const per = h.pathway.per ? graph.metabolites.get(h.pathway.per)?.name.nb : undefined
        return {
          id: `${h.pathway.id}:${h.index}`,
          label: `${h.pathway.name.nb}: ×${formatNumber(h.step.times)}${per ? ` per ${per}` : ''}`,
          entries: coLedger(h.step.times, h.step.dir),
        }
      }),
  )

  function isozymeName(regulation: Regulation): string | null {
    if (!regulation.isozyme) return null
    const isozyme = enzyme?.isozymes.find((i) => i.id === regulation.isozyme)
    return isozyme ? isozyme.name.nb : regulation.isozyme
  }

  function regulatorName(regulation: Regulation): string {
    const metabolite = graph.metabolites.get(regulation.by)
    return metabolite ? fullName(metabolite.name) : regulation.by
  }

  const extraFlags = $derived(reaction.flags.filter((f) => f !== 'rate-limiting'))
  const eyebrow = $derived(stepEyebrow(graph, reaction))
  // Fanen «Regulering» har innhold når trinnet har regulatorer eller enzymet har isoenzymer.
  const hasRegulation = $derived(
    reaction.regulation.length > 0 || (enzyme?.isozymes.length ?? 0) > 0,
  )
</script>

{#snippet participants(list: Participant[])}
  {#each list as p, i (i)}
    {#if i > 0}<span aria-hidden="true">+</span>{/if}
    {#if p.role === 'main' && metaboliteHidden(graph, p.m)}
      <span>
        {formatCoefficient(p.n)}<button
          type="button"
          class="dp-blank"
          onclick={() => app.reveal('metabolites', p.m)}
          aria-label={UI.hiddenName}
        >
          ?
        </button>
      </span>
    {:else}
      <button
        type="button"
        class="dp-link"
        onclick={() => app.select({ kind: 'metabolite', id: p.m })}
      >
        {formatCoefficient(p.n)}{nameOf(p)}
      </button>
    {/if}
    <!-- Ved transport står samme stoff på begge sider. Da sier kompartmentet hvor det er. -->
    {#if p.at && graph.compartments.get(p.at)}
      <span class="dp-muted dp-small">({graph.compartments.get(p.at)?.name.nb})</span>
    {/if}
  {/each}
{/snippet}

{#snippet arrow()}
  <span
    class="dp-arrow"
    class:dp-arrow-irreversible={!reaction.reversible}
    title={reaction.reversible ? UI.reversible : UI.irreversible}
  >
    {reaction.reversible ? '⇌' : '→'}
  </span>
{/snippet}

<header class="dp-head">
  {#if eyebrow}<p class="dp-over">{eyebrow}</p>{/if}
  <h2>{enzyme ? fullName(enzyme.name) : fullName(reaction.name)}</h2>
  {#if enzyme}<p class="dp-sub">{fullName(reaction.name)}</p>{/if}
  <ul class="dp-tags">
    <li>
      {#if reaction.review.status === 'checked'}
        <span class="badge badge-checked">{UI.checked}</span>
      {:else}
        <span class="badge badge-draft">{UI.draft}</span>
      {/if}
    </li>
    <li class="dp-tag" class:dp-tag-irreversible={!reaction.reversible}>
      <span aria-hidden="true">{reaction.reversible ? '⇌' : '→'}</span>
      {reaction.reversible ? UI.reversible : UI.irreversible}
    </li>
    {#if reaction.flags.includes('rate-limiting')}
      <li class="dp-tag dp-tag-rate">
        <svg width="11" height="11" viewBox="-7 -7 14 14" aria-hidden="true">
          <path d="M 0 -6.5 L 6.5 0 L 0 6.5 L -6.5 0 Z" fill="currentColor" />
        </svg>
        {FLAG_LABELS['rate-limiting']}
      </li>
    {/if}
    {#each extraFlags as flag (flag)}
      <li class="dp-tag">{FLAG_LABELS[flag]}</li>
    {/each}
    {#if weeks}<WeekTags {weeks} support={supportWeeks} />{/if}
  </ul>
</header>

{#if hasRegulation}
  <Tabs
    bind:active={tab}
    label={enzyme?.name.nb ?? reaction.name.nb}
    tabs={[
      { id: 'core', label: UI.core },
      { id: 'regulation', label: UI.regulation, count: reaction.regulation.length },
    ]}
  />
{/if}

<div class="dp-body" role="tabpanel">
  {#if tab === 'core'}
    <p class="dp-lead">{reaction.core.oneLiner}</p>

    <div class="dp-equation" aria-label={UI.equation}>
      <p class="dp-equation-row">
        {@render participants(sides.mainIn)}
        {@render arrow()}
        {@render participants(sides.mainOut)}
      </p>
      {#if sides.coIn.length + sides.coOut.length > 0}
        <!--
          Brukes et sidestoff uten at noe sidestoff dannes (vann i fumarase), står det som
          «+ H₂O». En pil uten noe etter seg ville sett ut som en mangel.
        -->
        <p class="dp-equation-row">
          {#if sides.coOut.length === 0}
            <span aria-hidden="true">+</span>
            {@render participants(sides.coIn)}
            <span class="dp-muted dp-small">({UI.cofactorUsedOnly})</span>
          {:else}
            {@render participants(sides.coIn)}
            {@render arrow()}
            {@render participants(sides.coOut)}
          {/if}
        </p>
      {/if}
      <!--
        Det som driver reaksjonen uten å stå i ligningen: H⁺ som strømmer gjennom
        ATP-syntasen, i et antall kilden ikke oppgir.
      -->
      {#each reaction.drivenBy as flow, i (i)}
        <p class="dp-equation-row">
          <span class="dp-muted dp-small">{UI.drivenBy}</span>
          <button
            type="button"
            class="dp-link"
            onclick={() => app.select({ kind: 'metabolite', id: flow.m })}
          >
            {nameOf({ m: flow.m, side: 'in', role: 'co', n: 1 })}
          </button>
          <span class="dp-muted dp-small">
            {UI.drivenByFlow(roomName(flow.from), roomName(flow.to))}
            {UI.drivenByNoCount}
          </span>
        </p>
      {/each}
    </div>
    <p class="dp-facts">
      {#if reaction.deltaG0 !== undefined}
        <span>ΔG°′ = {formatSigned(reaction.deltaG0)} kJ/mol</span>
      {/if}
      {#if graph.compartments.get(reaction.compartment)}
        <span>{graph.compartments.get(reaction.compartment)?.name.nb}</span>
      {/if}
    </p>

    <ReactionStructures {graph} {reaction} mainIn={sides.mainIn} mainOut={sides.mainOut} />

    {#if reaction.core.mustKnow.length > 0}
      <h3>{UI.mustKnow}</h3>
      <ul>
        {#each reaction.core.mustKnow as point, i (i)}
          <li>{point}</li>
        {/each}
      </ul>
    {/if}

    {#if reaction.core.mnemonic}
      <h3>{UI.mnemonic}</h3>
      <p>{reaction.core.mnemonic}</p>
    {/if}

    <h3>{UI.ledger}</h3>
    <dl class="dp-ledger">
      <div>
        <dt>{UI.perPass}</dt>
        <dd>
          {#each perPass as entry (entry.id)}
            <span
              class="dp-amount"
              class:dp-amount-made={entry.amount > 0}
              class:dp-amount-used={entry.amount < 0}
            >
              {formatSigned(entry.amount)}
              {entry.metabolite ? shortName(entry.metabolite.name) : entry.id}
            </span>
          {:else}
            <span class="dp-muted">{UI.noCofactors}</span>
          {/each}
        </dd>
      </div>
      {#each perPathway as row (row.id)}
        {#if row.entries.length > 0}
          <div>
            <dt>{row.label}</dt>
            <dd>
              {#each row.entries as entry (entry.id)}
                <span
                  class="dp-amount"
                  class:dp-amount-made={entry.amount > 0}
                  class:dp-amount-used={entry.amount < 0}
                >
                  {formatSigned(entry.amount)}
                  {entry.metabolite ? shortName(entry.metabolite.name) : entry.id}
                </span>
              {/each}
            </dd>
          </div>
        {/if}
      {/each}
    </dl>
    <p class="dp-muted dp-small" style:margin-top="0.4rem">{UI.ledgerHint}</p>

    {#if enzyme && enzyme.cofactors.length > 0}
      <h3>{UI.cofactors}</h3>
      <ul>
        {#each enzyme.cofactors as cofactor, i (i)}
          <li>
            <strong>{fullName(cofactor.name)}</strong>
            <span class="dp-muted">
              ({COFACTOR_ROLE_LABELS[cofactor.role]}{cofactor.vitamin
                ? `, vitamin ${cofactor.vitamin}`
                : ''})
            </span>
            {#if cofactor.note}<br /><span class="dp-small">{cofactor.note}</span>{/if}
            <CofactorStructures {graph} {cofactor} />
          </li>
        {/each}
      </ul>
    {/if}

    {#if enzyme && enzyme.subunits.length > 0}
      <div class="subunits" class:flash={subunitsFlash} bind:this={subunitsEl}>
        <h3>{UI.subunits}</h3>
        <SubunitList {graph} {enzyme} />
      </div>
    {/if}

    {#if reaction.explanation}
      <h3>{UI.explanation}</h3>
      <p>{reaction.explanation}</p>
    {/if}

    {#if enzyme?.note}
      <p class="dp-small">{enzyme.note}</p>
    {/if}

    {#if enzyme}<ProteinSection {graph} enzymeId={enzyme.id} />{/if}
  {:else}
    {#if reaction.regulation.length > 0}
      <h3>{UI.regulators}</h3>
      <ul class="dp-items">
        {#each reaction.regulation as regulation, i (i)}
          <RegulationItem
            {regulation}
            title={regulatorName(regulation)}
            isozyme={isozymeName(regulation)}
            onopen={() => app.select({ kind: 'metabolite', id: regulation.by })}
            masked={metaboliteHidden(graph, regulation.by)}
            onreveal={() => app.reveal('metabolites', regulation.by)}
          />
        {/each}
      </ul>
    {:else}
      <p class="dp-muted">{UI.noRegulation}</p>
    {/if}

    {#if enzyme && enzyme.isozymes.length > 0}
      <h3>{UI.isozymes}</h3>
      <ul class="dp-items">
        {#each enzyme.isozymes as isozyme (isozyme.id)}
          <li>
            <p class="dp-item-head">
              {fullName(isozyme.name)}
              {#if isozyme.tissues.length > 0}
                <span class="dp-muted">{isozyme.tissues.map(tissueLabel).join(', ')}</span>
              {/if}
            </p>
            <p>{isozyme.properties}</p>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}

  {#if weeks}<WeekInfo {graph} {weeks} support={supportWeeks} inherited />{/if}

  <ReviewFooter
    {graph}
    items={[
      { label: enzyme ? UI.theReaction : undefined, review: reaction.review },
      ...(enzyme ? [{ label: UI.theEnzyme, review: enzyme.review }] : []),
      ...(reaction.structureChange
        ? [{ label: UI.structureChange, review: reaction.structureChange.review }]
        : []),
    ]}
  />
</div>

<style>
  /* Delenzymene, som et klikk på komplekset på kartet ruller til og lar blinke kort. */
  .subunits {
    /* Fanene øverst i panelet står fast: overskriften skal lande under dem. */
    scroll-margin-top: 3.5rem;
    border-radius: var(--radius);
    outline: 2px solid transparent;
    outline-offset: 6px;
    transition: outline-color 600ms ease-out;
  }

  .subunits.flash {
    outline-color: var(--selection);
    transition: none;
  }
</style>
