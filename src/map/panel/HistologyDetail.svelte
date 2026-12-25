<!--
  «I mikroskopet»: hvordan noe på kartet ser ut i mikroskopet. Tegningen har tall, og listen
  under har navnene i samme rekkefølge. Navnene kan skjules for selvtest. Egne bilder vises
  over tegningen når de ligger lokalt (histologyImages.ts). All tekst om faget kommer fra
  content/histology.yaml.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { fullName, nameTerm } from '../../model/names'
  import type { Histology } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { HISTOLOGY_UI, PANEL_UI, UI } from '../nb'
  import Disclosure from './Disclosure.svelte'
  import HistologyFigure from './HistologyFigure.svelte'
  import { imagesOf } from './histologyImages'
  import { panelStatus, pathwayFamily } from './info'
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
  const images = $derived(imagesOf(entry.id))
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
  status={panelStatus([entry.review])}
/>

<div class="ip-body ip-stack">
  <p class="ip-lead">{entry.role}</p>
  <p class="ip-text">{HISTOLOGY_UI.specimen}: {entry.specimen}.</p>

  {#each images as src, i (src)}
    <img class="photo" {src} alt={HISTOLOGY_UI.photo(entry.name.nb, i + 1)} />
  {/each}
  {#if isSection(entry.figure)}
    <SectionFigure figure={entry.figure} label={HISTOLOGY_UI.drawing(entry.name.nb)} />
  {:else}
    <HistologyFigure figure={entry.figure} label={HISTOLOGY_UI.drawing(entry.name.nb)} />
  {/if}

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
  {#if images.length === 0}
    <p class="ip-muted">{HISTOLOGY_UI.noPhoto} <code>{entry.id}.jpg</code>.</p>
  {/if}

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
  .photo {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-md);
  }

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

  code {
    overflow-wrap: anywhere;
  }
</style>
