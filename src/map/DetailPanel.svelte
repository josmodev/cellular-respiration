<!--
  Detaljpanelet: viser det som er valgt i `app.selected`. Sidepanel på bred skjerm og
  bunnark på smal skjerm (plasseringen styres av MapView). Innholdet tegnes av én
  komponent per type innføring, og alt de viser er slått opp i grafen.

  Selvtest: har det valgte navn som er skjult («Skjul navn»), viser panelet bare hvor
  på kartet man er og en knapp som avslører navnene. Ellers ville panelet røpet svaret.
  For en metabolitt med strukturformel vises tegningen også da, uten navn og merknad.

  Øverst står fokus (FocusRow): veiene det valgte står i, med én knapp per vei. Raden står
  også når navn er skjult, siden den bare viser navnene på veier.

  To moduser: detaljene for det som er valgt, og reiseloggen («Følg et molekyl»,
  src/map/journey). Mens en reise pågår (`journeyMode`), står reiseloggen her. Velges noe
  på kartet utenfor ruten, vises detaljene i stedet, med «← Tilbake til reisen» øverst.
-->
<script lang="ts">
  import type { FocusScope } from '../derive/focus'
  import { enzymeReactionIndex, type Graph, reactionsOfEnzyme } from '../model/graph'
  import { fullName } from '../model/names'
  import { app } from '../store/app.svelte'
  import { getStructure } from '../structure'
  import { ENZYME_KIND_LABELS, METABOLITE_KIND_LABELS, UI } from './nb'
  import './panel.css'
  import CompartmentDetail from './panel/CompartmentDetail.svelte'
  import FocusRow from './panel/FocusRow.svelte'
  import MetaboliteDetail from './panel/MetaboliteDetail.svelte'
  import PathwayDetail from './panel/PathwayDetail.svelte'
  import ReactionDetail from './panel/ReactionDetail.svelte'
  import ReviewFooter from './panel/ReviewFooter.svelte'
  import {
    type HiddenName,
    hiddenInReaction,
    metaboliteHidden,
    stepEyebrow,
  } from './panel/selftest'
  import StructureFigure from './panel/StructureFigure.svelte'
  import JourneyLog, { type JourneyPractice } from './journey/JourneyLog.svelte'
  import { JOURNEY_UI } from './journey/text'

  interface Props {
    graph: Graph
    /** Veiene i fokus nå, eller null. */
    focus?: FocusScope | null
    /** Veiene fokus kan slås på for fra det som er valgt (focusChoices). */
    focusChoices?: readonly string[]
    /** En reise pågår: reiseloggen står her når ingenting annet er valgt. */
    journeyMode?: boolean
    /** Smal skjerm (reiseloggen er et bunnark). */
    narrow?: boolean
    /** Linjen til øvingen når en etappe i reisen er ferdig (JourneyLog), eller null. */
    journeyPractice?: JourneyPractice | null
  }

  let {
    graph,
    focus = null,
    focusChoices = [],
    journeyMode = false,
    narrow = false,
    journeyPractice = null,
  }: Props = $props()

  const selected = $derived(app.selected)

  // Et enzym vises som trinnet det katalyserer. Katalyserer det flere, kan man bytte.
  let reactionIndex = $state<number | null>(null)
  const enzymeReactions = $derived(
    selected?.kind === 'enzyme' ? reactionsOfEnzyme(graph, selected.id) : [],
  )

  /**
   * Reaksjonen et enzym åpner på: trinnet det ble valgt på (det står i adressefeltet),
   * ellers det første som er tegnet på kartet. Leses rett ut, slik at første tegning av
   * panelet er riktig. `reactionIndex` settes bare når man bytter selv.
   */
  const firstReaction = $derived(
    enzymeReactionIndex(
      graph,
      enzymeReactions,
      app.route.view === 'map' ? app.route.reaction : null,
    ),
  )
  const shownIndex = $derived(
    Math.min(reactionIndex ?? firstReaction, Math.max(enzymeReactions.length - 1, 0)),
  )

  // Nytt valg: reaksjonen enzymet ble valgt på, og panelet rullet til toppen.
  let scrollEl = $state<HTMLDivElement>()
  $effect(() => {
    void selected?.kind
    void selected?.id
    reactionIndex = null
    if (scrollEl) scrollEl.scrollTop = 0
  })

  /** Det panelet ville røpet: navnene som er skjult i det valgte, og hvor det står. */
  const guard = $derived.by(() => {
    if (!selected) return null
    if (selected.kind === 'metabolite') {
      const metabolite = graph.metabolites.get(selected.id)
      if (!metabolite || !metaboliteHidden(graph, selected.id)) return null
      const hidden: HiddenName[] = [{ group: 'metabolites', id: selected.id }]
      return { over: METABOLITE_KIND_LABELS[metabolite.kind], text: UI.guardMetabolite, hidden }
    }
    if (selected.kind === 'pathway') {
      // «Skjul navn» → Veinavn: et klikk på linjen eller etappen velger veien uten å avsløre
      // navnet, så panelet holder det tilbake.
      if (!app.isHidden('routes', selected.id)) return null
      const hidden: HiddenName[] = [{ group: 'routes', id: selected.id }]
      return { over: '', text: UI.guardRoute, hidden }
    }
    if (selected.kind !== 'reaction' && selected.kind !== 'enzyme') return null
    const reaction = graph.reactions.get(selected.id)
    const reactions = selected.kind === 'reaction' ? (reaction ? [reaction] : []) : enzymeReactions
    const hidden = reactions
      .flatMap(hiddenInReaction)
      .filter(
        (name, index, all) =>
          all.findIndex((other) => other.group === name.group && other.id === name.id) === index,
      )
    if (hidden.length === 0 || reactions.length === 0) return null
    const shown = selected.kind === 'enzyme' ? reactions[shownIndex] : reactions[0]
    return { over: stepEyebrow(graph, shown ?? reactions[0]), text: UI.guardStep, hidden }
  })

  /** «enzymet og 2 metabolitter» */
  const guardCount = $derived.by(() => {
    if (!guard) return ''
    const metabolites = guard.hidden.filter((name) => name.group === 'metabolites').length
    const parts: string[] = []
    if (guard.hidden.some((name) => name.group === 'enzymes')) parts.push(UI.guardHiddenEnzyme)
    if (metabolites === 1) parts.push(`1 ${UI.guardHiddenMetabolite}`)
    else if (metabolites > 1) parts.push(`${metabolites} ${UI.guardHiddenMetabolites}`)
    return parts.join(' og ')
  })

  /** Tegningen av en metabolitt med skjult navn: «hvilket molekyl er dette?» */
  const guardStructure = $derived(
    guard && selected?.kind === 'metabolite' ? getStructure(selected.id) : undefined,
  )

  function revealGuard(): void {
    for (const name of guard?.hidden ?? []) app.reveal(name.group, name.id)
  }
</script>

{#if journeyMode && !selected}
  <JourneyLog {graph} {narrow} practice={journeyPractice} />
{:else if selected}
  <aside class="dp-panel" aria-label={UI.details}>
    <button type="button" class="dp-close" onclick={() => app.select(null)} aria-label={UI.close}>
      ×
    </button>
    <div class="dp-scroll" bind:this={scrollEl}>
      {#if journeyMode}
        <p class="dp-back">
          <button type="button" class="dp-back-button" onclick={() => app.select(null)}>
            ← {JOURNEY_UI.back}
          </button>
        </p>
      {/if}
      {#key `${selected.kind}:${selected.id}`}
        <FocusRow {graph} kind={selected.kind} choices={focusChoices} {focus} />
        {#if guard}
          <header class="dp-head">
            {#if guard.over}<p class="dp-over">{guard.over}</p>{/if}
            <h2>{UI.guardTitle}</h2>
          </header>
          <div class="dp-body">
            <p class="dp-lead">{guard.text}</p>
            {#if selected.kind === 'reaction' || selected.kind === 'enzyme'}
              <p class="dp-muted">{UI.guardHidden}: {guardCount}.</p>
            {/if}
            <p>
              <button type="button" class="dp-button" onclick={revealGuard}>
                {guard.hidden.length === 1 ? UI.guardRevealOne : UI.guardReveal}
              </button>
            </p>
            {#if guardStructure}
              <div class="dp-guard-structure">
                <StructureFigure structure={guardStructure} name="" anonymous />
              </div>
            {/if}
          </div>
        {:else if selected.kind === 'reaction' && graph.reactions.get(selected.id)}
          {@const reaction = graph.reactions.get(selected.id)}
          {#if reaction}<ReactionDetail {graph} {reaction} />{/if}
        {:else if selected.kind === 'enzyme' && graph.enzymes.get(selected.id)}
          {@const enzyme = graph.enzymes.get(selected.id)}
          {#if enzymeReactions.length > 1}
            <p class="dp-switch">
              {UI.catalyses}:
              {#each enzymeReactions as reaction, i (reaction.id)}
                <button
                  type="button"
                  class="dp-link"
                  aria-pressed={i === shownIndex}
                  onclick={() => (reactionIndex = i)}
                >
                  {reaction.name.nb}
                </button>
              {/each}
            </p>
          {/if}
          {#if enzymeReactions.length > 0}
            {#key shownIndex}
              <ReactionDetail {graph} reaction={enzymeReactions[shownIndex]} />
            {/key}
          {:else if enzyme}
            <header class="dp-head">
              <p class="dp-over">{ENZYME_KIND_LABELS[enzyme.kind]}</p>
              <h2>{fullName(enzyme.name)}</h2>
            </header>
            <div class="dp-body">
              {#if enzyme.note}<p class="dp-lead">{enzyme.note}</p>{/if}
              <ReviewFooter {graph} items={[{ review: enzyme.review }]} />
            </div>
          {/if}
        {:else if selected.kind === 'metabolite' && graph.metabolites.get(selected.id)}
          {@const metabolite = graph.metabolites.get(selected.id)}
          {#if metabolite}<MetaboliteDetail {graph} {metabolite} />{/if}
        {:else if selected.kind === 'pathway' && graph.pathways.get(selected.id)}
          {@const pathway = graph.pathways.get(selected.id)}
          {#if pathway}<PathwayDetail {graph} {pathway} />{/if}
        {:else if selected.kind === 'compartment' && graph.compartments.get(selected.id)}
          {@const compartment = graph.compartments.get(selected.id)}
          {#if compartment}<CompartmentDetail {graph} {compartment} />{/if}
        {:else}
          <div class="dp-body">
            <p class="dp-muted">{UI.unknown}</p>
          </div>
        {/if}
      {/key}
    </div>
  </aside>
{/if}

<style>
  .dp-back {
    margin: 0;
    padding: 0.7rem 3rem 0 1.1rem;
  }

  .dp-back-button {
    padding: 0.3rem 0.75rem;
    border: 1px solid var(--trail-ink);
    border-radius: 999px;
    background: color-mix(in oklab, var(--trail) 22%, var(--surface));
    color: var(--text);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  .dp-guard-structure {
    margin-top: 1.4rem;
  }

  .dp-switch {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 0.8rem;
    margin: 0;
    padding: 0.8rem 3rem 0 1.1rem;
    font-size: 0.86rem;
    color: var(--text-muted);
  }

  .dp-switch button[aria-pressed='true'] {
    color: var(--text);
    font-weight: 600;
    text-decoration-color: var(--accent);
  }
</style>
