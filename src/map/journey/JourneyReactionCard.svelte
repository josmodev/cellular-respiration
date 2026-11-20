<!--
  Kortet for et reaksjonstrinn i reisen (INTEGRATION.md 7.4), i denne rekkefølgen:
  hvor i veien (trinn n av m), enzymet med ×2, reaksjonens navn, merkene (pil og ord,
  hastighetsbegrensende, de andre flaggene), setningen fra innholdet, reisens egen setning
  (aside, merket som reisens tekst), ligningen, strukturformlene før og etter, «Må kunne»
  (tre, resten bak en knapp), reguleringen, og status, kilder og merknader som i
  detaljpanelet (ReviewFooter).

  Alt om reaksjonen kommer fra innholdet. Ganger og «× 2» kommer fra regnskapet.

  Props
    graph      innholdet
    reaction   reaksjonen
    pathway    veien trinnet tegnes i (kickeren)
    numbered   hele veien står i reisen, så kickeren kan si «trinn n av m»
    times      ganger trinnet går per startmolekyl (1 = ingen ×)
    per        navnet på startmolekylet («glukose»)
    carrier    for kjedetrinn: bæreren trinnet fortelles for («NADH»), ellers null
    know       hvilke «må kunne»-punkter som står først
    aside      reisens egen setning, eller null
    lecture    om reisens tekst er fra forelesning (false gir «Ikke fra forelesning»)
    doubled    når bassenget nettopp ble til flere like molekyler
    headingId  id til overskriften (fokus flyttes dit ved nytt steg)
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { fullName } from '../../model/names'
  import type { Reaction, Regulation } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { FLAG_LABELS, formatNumber, UI } from '../nb'
  import ReactionEquation from '../panel/ReactionEquation.svelte'
  import ReactionKindTag from '../panel/ReactionKindTag.svelte'
  import ReactionStructures from '../panel/ReactionStructures.svelte'
  import RegulationItem from '../panel/RegulationItem.svelte'
  import ReviewFooter from '../panel/ReviewFooter.svelte'
  import { hiddenInReaction, metaboliteHidden } from '../panel/selftest'
  import JourneyTextTag from './JourneyTextTag.svelte'
  import { JOURNEY_UI } from './text'

  interface Props {
    graph: Graph
    reaction: Reaction
    pathway: string | null
    numbered?: boolean
    times: number
    per: string
    carrier?: string | null
    know?: readonly number[]
    aside?: string | null
    lecture?: boolean
    doubled?: { metabolite: string; count: number } | null
    headingId: string
  }

  let {
    graph,
    reaction,
    pathway,
    numbered = true,
    times,
    per,
    carrier = null,
    know,
    aside = null,
    lecture,
    doubled = null,
    headingId,
  }: Props = $props()

  const enzyme = $derived(reaction.enzyme ? (graph.enzymes.get(reaction.enzyme) ?? null) : null)

  const kicker = $derived.by(() => {
    const route = pathway ? graph.pathways.get(pathway) : undefined
    if (!route) return null
    const at = route.steps.findIndex((step) => step.reaction === reaction.id)
    return at < 0 || !numbered
      ? route.name.nb
      : JOURNEY_UI.stepOf(route.name.nb, at + 1, route.steps.length)
  })

  const sides = $derived({
    mainIn: reaction.participants.filter((p) => p.side === 'in' && p.role === 'main'),
    mainOut: reaction.participants.filter((p) => p.side === 'out' && p.role === 'main'),
  })

  // Transport står i merket for hva slags trinn det er. Hastighetsbegrensende har eget merke.
  const flags = $derived(
    reaction.flags.filter((flag) => flag !== 'rate-limiting' && flag !== 'transport'),
  )

  const mustKnow = $derived.by(() => {
    const all = reaction.core.mustKnow
    const lead = (know ?? [0, 1, 2]).filter((i) => all[i] !== undefined)
    return {
      lead: lead.map((i) => all[i]),
      rest: all.filter((_, i) => !lead.includes(i)),
    }
  })

  function isozymeName(regulation: Regulation): string | null {
    if (!regulation.isozyme) return null
    const isozyme = enzyme?.isozymes.find((i) => i.id === regulation.isozyme)
    return isozyme ? isozyme.name.nb : regulation.isozyme
  }

  function regulatorName(regulation: Regulation): string {
    const metabolite = graph.metabolites.get(regulation.by)
    return metabolite ? fullName(metabolite.name) : regulation.by
  }

  /** Det norske navnet stort, og det engelske og forkortelsen i parentes, svakere. */
  const title = $derived.by(() => {
    const name = enzyme ? enzyme.name : reaction.name
    const full = fullName(name)
    const extra = full.startsWith(`${name.nb} (`) ? full.slice(name.nb.length + 2, -1) : ''
    return { name: name.nb, extra }
  })

  /** Navnene i trinnet som er skjult («Skjul navn»), som i detaljpanelet. */
  const guard = $derived(hiddenInReaction(reaction))
  const guardKicker = $derived(pathway && app.isHidden('routes', pathway) ? '' : (kicker ?? ''))
  const guardCount = $derived.by(() => {
    const metabolites = guard.filter((name) => name.group === 'metabolites').length
    const parts: string[] = []
    if (guard.some((name) => name.group === 'enzymes')) parts.push(UI.guardHiddenEnzyme)
    if (metabolites === 1) parts.push(`1 ${UI.guardHiddenMetabolite}`)
    else if (metabolites > 1) parts.push(`${metabolites} ${UI.guardHiddenMetabolites}`)
    return parts.join(' og ')
  })

  function revealGuard(): void {
    for (const name of guard) app.reveal(name.group, name.id)
  }

  const doubledName = $derived(
    doubled ? (graph.metabolites.get(doubled.metabolite)?.name.nb ?? doubled.metabolite) : '',
  )
</script>

{#if guard.length > 0}
  <!--
    «Skjul navn» (selvtesten): som i detaljpanelet holdes trinnet tilbake når enzymet eller
    et stoff i det er skjult. Kortet ville ellers røpe det kartet skjuler.
  -->
  <header class="jr-head">
    {#if guardKicker || carrier}
      <p class="jr-kicker">
        {guardKicker}
        {#if carrier}<span class="jr-per">{JOURNEY_UI.forCarrier(carrier)}</span>{/if}
      </p>
    {/if}
    <h2 id={headingId} tabindex="-1">
      {UI.guardTitle}
      {#if times > 1}
        <span class="jr-times" title={JOURNEY_UI.timesTitle(formatNumber(times), per)}>
          {JOURNEY_UI.times(formatNumber(times))}
        </span>
      {/if}
    </h2>
  </header>
  <div class="jr-body">
    <p class="dp-lead">{UI.guardStep}</p>
    <p class="dp-muted">{UI.guardHidden}: {guardCount}.</p>
    <p>
      <button type="button" class="dp-button" onclick={revealGuard}>
        {guard.length === 1 ? UI.guardRevealOne : UI.guardReveal}
      </button>
    </p>
  </div>
{:else}
  <header class="jr-head">
    {#if kicker || carrier}
      <p class="jr-kicker">
        {kicker ?? ''}
        {#if carrier}<span class="jr-per">{JOURNEY_UI.forCarrier(carrier)}</span>{/if}
      </p>
    {/if}
    <h2 id={headingId} tabindex="-1">
      {title.name}
      {#if title.extra}<span class="jr-abbr">({title.extra})</span>{/if}
      {#if times > 1}
        <span class="jr-times" title={JOURNEY_UI.timesTitle(formatNumber(times), per)}>
          {JOURNEY_UI.times(formatNumber(times))}
        </span>
      {/if}
    </h2>
    {#if enzyme}<p class="jr-name">{reaction.name.nb}</p>{/if}
    <ul class="dp-tags">
      <ReactionKindTag {graph} {reaction} />
      {#if reaction.flags.includes('rate-limiting')}
        <li class="dp-tag dp-tag-rate">
          <svg width="11" height="11" viewBox="-7 -7 14 14" aria-hidden="true">
            <path d="M 0 -6.5 L 6.5 0 L 0 6.5 L -6.5 0 Z" fill="currentColor" />
          </svg>
          {FLAG_LABELS['rate-limiting']}
        </li>
      {/if}
      {#each flags as flag (flag)}
        <li class="dp-tag">{FLAG_LABELS[flag]}</li>
      {/each}
    </ul>
  </header>

  <div class="jr-body">
    <p class="dp-lead">{reaction.core.oneLiner}</p>
    {#if aside}
      <p class="jr-aside">{aside} <JourneyTextTag {lecture} /></p>
    {/if}
    {#if doubled}
      <p class="jr-doubled">
        <span class="jr-times">{JOURNEY_UI.times(formatNumber(doubled.count))}</span>
        {JOURNEY_UI.doubled(formatNumber(doubled.count), doubledName, per)}
      </p>
    {/if}

    <ReactionEquation {graph} {reaction} />

    <ReactionStructures {graph} {reaction} mainIn={sides.mainIn} mainOut={sides.mainOut} />

    {#if mustKnow.lead.length > 0}
      <h3>{JOURNEY_UI.mustKnow}</h3>
      <ul>
        {#each mustKnow.lead as point, i (i)}
          <li>{point}</li>
        {/each}
      </ul>
      {#if mustKnow.rest.length > 0}
        <details class="jr-more">
          <summary>{JOURNEY_UI.more(mustKnow.rest.length)}</summary>
          <ul>
            {#each mustKnow.rest as point, i (i)}
              <li>{point}</li>
            {/each}
          </ul>
        </details>
      {/if}
    {/if}

    {#if reaction.regulation.length > 0}
      <h3>{JOURNEY_UI.regulation}</h3>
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
    {/if}

    <!--
    Status, kilder og merknader som i detaljpanelet: merknaden sier hva som ikke står i
    forelesningen («Ikke fra forelesning: …»), for reaksjonen, enzymet og strukturendringen.
  -->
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
{/if}
