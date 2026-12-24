<!--
  Én epiteltype på «Vev» (#/vev/<id>): tegningen med tall, navnene i samme rekkefølge (som kan
  skjules), hvor typen finnes, et spørsmål og de digitale snittene. Egne bilder vises over
  tegningen når de ligger lokalt (src/map/panel/histologyImages.ts).
-->
<script lang="ts">
  import { imagesOf } from '../../map/panel/histologyImages'
  import type { Source } from '../../model/schema'
  import SourceLine from '../../kinetics/ui/SourceLine.svelte'
  import type { TissueEntry } from '../schema'
  import { SLIDE_LINKS } from '../slides'
  import { TISSUE_UI } from '../text'
  import TissueFigure from './TissueFigure.svelte'

  interface Props {
    entry: TissueEntry
    sources: ReadonlyMap<string, Source>
  }

  let { entry, sources }: Props = $props()

  let namesHidden = $state(false)
  let answered = $state(false)
  const images = $derived(imagesOf(entry.id))
  const links = $derived(SLIDE_LINKS.filter((link) => entry.slides.includes(link.number)))
</script>

<article class="detail">
  <a class="back" href="#/vev">← {TISSUE_UI.back}</a>
  <header>
    <h2>{entry.name.nb}{entry.name.abbr ? ` (${entry.name.abbr})` : ''}</h2>
    <p class="muted" lang="en">{entry.name.en}</p>
  </header>

  <div class="columns">
    <div class="pictures">
      {#each images as src, i (src)}
        <img {src} alt={TISSUE_UI.photo(entry.name.nb, i + 1)} />
      {/each}
      <TissueFigure figure={entry.figure} label={TISSUE_UI.drawing(entry.name.nb)} />
      <section>
        <div class="top">
          <h3>{TISSUE_UI.lookFor}</h3>
          <button
            type="button"
            class="link"
            aria-pressed={namesHidden}
            onclick={() => (namesHidden = !namesHidden)}
          >
            {namesHidden ? TISSUE_UI.showNames : TISSUE_UI.hideNames}
          </button>
        </div>
        <ol>
          {#each entry.lookFor as item, i (i)}
            <li>
              {#if namesHidden}
                <span class="muted">{TISSUE_UI.hidden}</span>
              {:else}
                <strong>{item.name}</strong> {item.text}
              {/if}
            </li>
          {/each}
        </ol>
      </section>
    </div>

    <div class="facts">
      {#if entry.layers && entry.shape}
        <dl>
          <dt>{TISSUE_UI.layers}</dt>
          <dd>{entry.layers}</dd>
          <dt>{TISSUE_UI.shape}</dt>
          <dd>{entry.shape}</dd>
        </dl>
      {/if}
      <section>
        <h3>{TISSUE_UI.fit}</h3>
        <p>{entry.fit}</p>
      </section>
      <section>
        <h3>{TISSUE_UI.found}</h3>
        <ul>
          {#each entry.found as item (item.place)}
            <li>{item.place}{item.note ? ` (${item.note})` : ''}</li>
          {/each}
        </ul>
      </section>
      <section>
        <h3>{TISSUE_UI.question}</h3>
        <p>{entry.question.prompt}</p>
        {#if answered}
          <p class="answer" role="status">{entry.question.answer}</p>
        {:else}
          <button type="button" onclick={() => (answered = true)}>{TISSUE_UI.showAnswer}</button>
        {/if}
      </section>
      {#if entry.slides.length > 0}
        <section>
          <h3>{TISSUE_UI.slides}</h3>
          {#if links.length > 0}
            <ul>
              {#each links as link (link.url)}
                <li>
                  <a href={link.url} target="_blank" rel="noreferrer">
                    Snitt {link.number}: {link.name}
                  </a>
                </li>
              {/each}
            </ul>
          {:else}
            <p>{entry.slides.map(TISSUE_UI.slide).join(', ')}.</p>
            <p class="muted">{TISSUE_UI.slidesLocal}</p>
          {/if}
        </section>
      {/if}
    </div>
  </div>

  <footer>
    <SourceLine
      {sources}
      refs={entry.review.sources}
      status={entry.review.status}
      note={entry.review.note}
    />
  </footer>
</article>

<style>
  .detail {
    display: grid;
    gap: var(--space-4);
  }

  .back {
    justify-self: start;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--space-6);
    align-items: start;
  }

  .pictures,
  .facts {
    display: grid;
    gap: var(--space-4);
  }

  img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-md);
  }

  h2,
  h3,
  p,
  ol,
  ul,
  dl,
  dd {
    margin: 0;
  }

  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-weight: var(--weight-semibold);
  }

  h2::first-letter {
    text-transform: uppercase;
  }

  h3 {
    margin-bottom: var(--space-1);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-weight: var(--weight-semibold);
  }

  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  ol,
  ul {
    display: grid;
    gap: var(--space-1);
    padding-left: var(--space-6);
  }

  ol {
    list-style: decimal;
  }

  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-1) var(--space-4);
  }

  dt,
  .muted {
    color: var(--text-muted);
  }

  .answer {
    margin-top: var(--space-2);
    padding-left: var(--space-3);
    border-left: 3px solid var(--accent);
  }

  section > button {
    margin-top: var(--space-2);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--c-link);
    text-decoration: underline;
    cursor: pointer;
  }

  footer {
    padding-top: var(--space-3);
    border-top: 1px solid var(--border);
  }

  @media (max-width: 48rem) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
