<!--
  «I mikroskopet»: hvordan noe på kartet ser ut i mikroskopet. Tegningen har tall, og listen
  under har navnene i samme rekkefølge. Navnene kan skjules for selvtest. Ved siden av
  tegningen vises bilder av ekte snitt når de ligger lokalt (src/micrograph/). All tekst om faget kommer fra
  content/histology.yaml.
-->
<script lang="ts">
  import { photosShown } from '../../micrograph/load'
  import { MICROGRAPH_UI } from '../../micrograph/text'
  import Micrographs from '../../micrograph/ui/Micrographs.svelte'
  import type { Graph } from '../../model/graph'
  import { fullName, nameTerm } from '../../model/names'
  import type { Histology } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { HISTOLOGY_UI, PANEL_UI, UI } from '../nb'
  import Disclosure from './Disclosure.svelte'
  import HistologyFigure from './HistologyFigure.svelte'
  import { pathwayFamily } from './info'
  import OpenNote from './OpenNote.svelte'
  import PanelHeader from './PanelHeader.svelte'
  import SectionFigure, { isSection } from './SectionFigure.svelte'
  import SourcesPane from './SourcesPane.svelte'
  import TissueActivityList from './TissueActivityList.svelte'

  interface Props {
    graph: Graph
    entry: Histology
  }

  let { graph, entry }: Props = $props()

  /** Forsiden til UiOs digitale snitt. Den krever innlogging, som skjer hos UiO. */
  const ATLAS =
    'https://www-int.med.uio.no/imb/om/organisasjon/avdelinger/molekylermedisin/anatomi/cavum-microscopicum/histologi/index.html'

  let namesHidden = $state(false)
  let answered = $state(false)
  const pathways = $derived(
    entry.pathways.flatMap((id) => {
      const pathway = graph.pathways.get(id)
      return pathway ? [pathway] : []
    }),
  )
  const uid = $props.id()
</script>

<PanelHeader
  icon="eye"
  over={[HISTOLOGY_UI.heading]}
  title={entry.name.nb}
  term={nameTerm(entry.name)}
/>

<div class="ip-body ip-stack">
  <p class="ip-lead">{entry.role}</p>
  <p class="ip-text">{HISTOLOGY_UI.specimen}: {entry.specimen}.</p>

  {#key entry.id}
    <Micrographs figure={entry.figure} revealed={!namesHidden}>
      {#if isSection(entry.figure)}
        <SectionFigure figure={entry.figure} label={HISTOLOGY_UI.drawing(entry.name.nb)} />
      {:else}
        <HistologyFigure figure={entry.figure} label={HISTOLOGY_UI.drawing(entry.name.nb)} />
      {/if}
    </Micrographs>
  {/key}

  <section class="ip-block" aria-labelledby="{uid}-look">
    <div class="top">
      <h3 class="ip-label" id="{uid}-look">{HISTOLOGY_UI.lookFor}</h3>
      <button
        type="button"
        class="ip-textlink"
        aria-pressed={namesHidden}
        onclick={() => (namesHidden = !namesHidden)}
      >
        {namesHidden ? HISTOLOGY_UI.showNames : HISTOLOGY_UI.hideNames}
      </button>
    </div>
    <ol class="look">
      {#each entry.lookFor as item, i (i)}
        <li>
          {#if namesHidden}
            <span class="ip-muted">{HISTOLOGY_UI.hidden}</span>
          {:else}
            <strong>{item.name}</strong>
            <span class="ip-text">{item.text}</span>
          {/if}
        </li>
      {/each}
    </ol>
  </section>

  {#if entry.question}
    <section class="ip-block" aria-labelledby="{uid}-question">
      <h3 class="ip-label" id="{uid}-question">{HISTOLOGY_UI.question}</h3>
      <p class="ip-text">{entry.question.prompt}</p>
      {#if answered}
        <p class="ip-text answer" role="status">{entry.question.answer}</p>
      {:else}
        <p class="answer">
          <button type="button" class="ip-button" onclick={() => (answered = true)}>
            {HISTOLOGY_UI.showAnswer}
          </button>
        </p>
      {/if}
    </section>
  {/if}

  {#if entry.tissue}<TissueActivityList {graph} tissue={entry.tissue} />{/if}

  {#if pathways.length > 0}
    <section class="ip-block" aria-labelledby="{uid}-map">
      <h3 class="ip-label" id="{uid}-map">{HISTOLOGY_UI.onMap}</h3>
      <ul class="ip-rows">
        {#each pathways as pathway (pathway.id)}
          {@const family = pathwayFamily(graph, pathway.id)}
          <li>
            <span class="ip-dot" style:--ip-dot={family ? `var(--fam-${family})` : undefined}
            ></span>
            <button
              type="button"
              class="ip-row-1"
              onclick={() => app.flyTo({ kind: 'pathway', id: pathway.id })}
            >
              {app.isHidden('routes', pathway.id) ? UI.hiddenStep : fullName(pathway.name)}
            </button>
            <span></span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if entry.review.note}<OpenNote note={entry.review.note} />{/if}

  <p class="ip-text">
    <a href={ATLAS} target="_blank" rel="noreferrer">{HISTOLOGY_UI.atlas}</a>
  </p>
  {#if !photosShown()}<p class="ip-muted">{MICROGRAPH_UI.localOnly}</p>{/if}

  <div class="ip-secs">
    <Disclosure
      type="sources"
      icon="book-open"
      title={PANEL_UI.sources}
      summary={PANEL_UI.sourceCount(entry.review.sources.length)}
    >
      <SourcesPane
        {graph}
        units={[{ key: 'histology', label: HISTOLOGY_UI.theEntry, review: entry.review }]}
        flat
        notes={false}
      />
    </Disclosure>
  </div>
</div>

<style>
  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .look {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding-left: var(--space-6);
    list-style: decimal;
  }

  .look li::marker {
    color: var(--c-text-2);
    font-weight: var(--weight-semibold);
  }

  .answer {
    margin-top: var(--space-3);
  }

  .look strong {
    display: block;
  }
</style>
