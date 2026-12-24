<!--
  Informasjonspanelet (design/SPEC.md 3): viser det som er valgt i `app.selected`.
  Sidepanel på bred skjerm og bunnark på smal skjerm (plasseringen og høyden styres av
  MapView; klassen `ip-sheet` gir arkets drakt). Innholdet tegnes av én komponent per type
  innføring, med det felles hodet (PanelHeader), fanene og de sammenleggbare seksjonene.
  Alt de viser er slått opp i grafen.

  Én rullebeholder (`ip-scroll`) har hodet, fanene og innholdet: hodet ruller bort, fanene
  står fast, og en kompakt linje legges over.

  Selvtest: har det valgte navn som er skjult («Skjul navn» eller en øktmaske), viser
  panelet bare hvor på kartet man er og en knapp som avslører navnene. Ellers ville panelet
  røpet svaret. For en metabolitt med strukturformel vises tegningen også da, uten navn og
  merknad.

  «Fokuser» står i hodet: veiene det valgte står i (focusChoices), som før stod i en egen rad.

  To moduser: detaljene for det som er valgt, og reiseloggen («Følg et molekyl»,
  src/map/journey). Mens en reise pågår (`journeyMode`), står reiseloggen her. Velges noe
  på kartet utenfor ruten, vises detaljene i stedet, med «← Tilbake til reisen» øverst.
-->
<script lang="ts">
  import type { FocusScope } from '../derive/focus'
  import { enzymeReactionIndex, type Graph, reactionsOfEnzyme } from '../model/graph'
  import { nameTerm } from '../model/names'
  import { app } from '../store/app.svelte'
  import { getStructure } from '../structure'
  import Icon from '../ui/Icon.svelte'
  import type { IconName } from '../ui/icons'
  import { ENZYME_KIND_LABELS, METABOLITE_KIND_LABELS, PANEL_UI, UI } from './nb'
  import './panel.css'
  import './panel/ip.css'
  import CompartmentDetail from './panel/CompartmentDetail.svelte'
  import Disclosure from './panel/Disclosure.svelte'
  import HistologyDetail from './panel/HistologyDetail.svelte'
  import { panelStatus } from './panel/info'
  import MetaboliteDetail from './panel/MetaboliteDetail.svelte'
  import MoreText from './panel/MoreText.svelte'
  import PanelHeader from './panel/PanelHeader.svelte'
  import PathwayDetail from './panel/PathwayDetail.svelte'
  import ReactionDetail from './panel/ReactionDetail.svelte'
  import {
    type HiddenName,
    hiddenInReaction,
    metaboliteHidden,
    stepEyebrowParts,
  } from './panel/selftest'
  import SourcesPane from './panel/SourcesPane.svelte'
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
    /** Høyden på bunnarket (smal skjerm): undertittelen står bare i full høyde. */
    sheet?: 'peek' | 'half' | 'full' | null
  }

  let {
    graph,
    focus = null,
    focusChoices = [],
    journeyMode = false,
    narrow = false,
    journeyPractice = null,
    sheet = null,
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
      return {
        over: [METABOLITE_KIND_LABELS[metabolite.kind]],
        text: UI.guardMetabolite,
        hidden,
      }
    }
    if (selected.kind === 'pathway') {
      // «Skjul navn» → Veinavn: et klikk på linjen eller etappen velger veien uten å avsløre
      // navnet, så panelet holder det tilbake.
      if (!app.isHidden('routes', selected.id)) return null
      const hidden: HiddenName[] = [{ group: 'routes', id: selected.id }]
      return { over: [] as string[], text: UI.guardRoute, hidden }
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
    return {
      over: stepEyebrowParts(graph, shown ?? reactions[0]),
      text: UI.guardStep,
      hidden,
    }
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

  /** «Fokuser» i hodet: veiene det valgte står i (tom liste = ingen knapp). */
  const focusProps = $derived(
    selected ? { kind: selected.kind, choices: focusChoices, focus } : undefined,
  )

  const KIND_ICON: Record<string, IconName> = {
    reaction: 'reaction',
    enzyme: 'reaction',
    metabolite: 'hexagon',
    pathway: 'route',
    compartment: 'box',
    histology: 'eye',
  }
</script>

{#if journeyMode && !selected}
  <JourneyLog {graph} {narrow} practice={journeyPractice} />
{:else if selected}
  <aside
    class="ip-panel dp-panel"
    class:ip-sheet={narrow}
    data-snap={narrow ? (sheet ?? 'half') : undefined}
    aria-label={UI.details}
  >
    <div class="ip-scroll" bind:this={scrollEl}>
      {#if journeyMode}
        <p class="ip-back">
          <button type="button" class="ip-back-button" onclick={() => app.select(null)}>
            ← {JOURNEY_UI.back}
          </button>
        </p>
      {/if}
      {#key `${selected.kind}:${selected.id}`}
        {#if guard}
          <PanelHeader
            icon={KIND_ICON[selected.kind] ?? 'info'}
            over={guard.over}
            title={UI.guardTitle}
            focus={focusProps ? { graph, ...focusProps } : undefined}
          />
          <div class="ip-body ip-stack ip-guard">
            <p class="ip-lead">{guard.text}</p>
            {#if selected.kind === 'reaction' || selected.kind === 'enzyme'}
              <p class="ip-muted">{UI.guardHidden}: {guardCount}.</p>
            {/if}
            <p>
              <button type="button" class="ip-button" onclick={revealGuard}>
                <Icon name="eye" />
                {guard.hidden.length === 1 ? UI.guardRevealOne : UI.guardReveal}
              </button>
            </p>
            {#if guardStructure}
              <StructureFigure structure={guardStructure} name="" anonymous />
            {/if}
          </div>
        {:else if selected.kind === 'reaction' && graph.reactions.get(selected.id)}
          {@const reaction = graph.reactions.get(selected.id)}
          {#if reaction}<ReactionDetail {graph} {reaction} focus={focusProps} />{/if}
        {:else if selected.kind === 'enzyme' && graph.enzymes.get(selected.id)}
          {@const enzyme = graph.enzymes.get(selected.id)}
          {#if enzymeReactions.length > 0}
            {#key shownIndex}
              <ReactionDetail
                {graph}
                reaction={enzymeReactions[shownIndex]}
                focus={focusProps}
                switcher={enzymeReactions.length > 1 ? switcher : undefined}
              />
            {/key}
          {:else if enzyme}
            <PanelHeader
              icon="reaction"
              over={[ENZYME_KIND_LABELS[enzyme.kind]]}
              title={enzyme.name.nb}
              term={nameTerm(enzyme.name)}
              status={panelStatus([enzyme.review])}
              focus={focusProps ? { graph, ...focusProps } : undefined}
            />
            <div class="ip-body ip-stack">
              {#if enzyme.note}<MoreText text={enzyme.note} class="ip-lead" />{/if}
              <div class="ip-secs">
                <Disclosure
                  type="sources"
                  icon="book-open"
                  title={PANEL_UI.sources}
                  summary={PANEL_UI.sourceCount(enzyme.review.sources.length)}
                >
                  <SourcesPane
                    {graph}
                    units={[{ key: 'enzyme', label: UI.theEnzyme, review: enzyme.review }]}
                    flat
                  />
                </Disclosure>
              </div>
            </div>
          {/if}
        {:else if selected.kind === 'metabolite' && graph.metabolites.get(selected.id)}
          {@const metabolite = graph.metabolites.get(selected.id)}
          {#if metabolite}<MetaboliteDetail {graph} {metabolite} focus={focusProps} />{/if}
        {:else if selected.kind === 'pathway' && graph.pathways.get(selected.id)}
          {@const pathway = graph.pathways.get(selected.id)}
          {#if pathway}<PathwayDetail {graph} {pathway} focus={focusProps} />{/if}
        {:else if selected.kind === 'compartment' && graph.compartments.get(selected.id)}
          {@const compartment = graph.compartments.get(selected.id)}
          {#if compartment}<CompartmentDetail {graph} {compartment} />{/if}
        {:else if selected.kind === 'histology' && graph.histology.get(selected.id)}
          {@const entry = graph.histology.get(selected.id)}
          {#if entry}<HistologyDetail {graph} {entry} />{/if}
        {:else}
          <PanelHeader icon="info" title={UI.details} />
          <div class="ip-body">
            <p class="ip-muted">{UI.unknown}</p>
          </div>
        {/if}
      {/key}
    </div>
  </aside>
{/if}

{#snippet switcher()}
  <p class="ip-switch">
    {UI.catalyses}:
    {#each enzymeReactions as reaction, i (reaction.id)}
      <button type="button" aria-pressed={i === shownIndex} onclick={() => (reactionIndex = i)}>
        {reaction.name.nb}
      </button>
    {/each}
  </p>
{/snippet}
