<!--
  Vev: hvordan vevene ser ut i mikroskopet, og hvorfor. Foreløpig epitel (modulukene 15 og 16).

    #/vev        oversikten: det felles, typene og delene som kort
    #/vev/<id>   én type (TissueDetail)
    #/vev/ov     øvingen (TissuePractice)

  Innholdet kommer fra content/tissue/ og leses i src/tissue/load.ts.
-->
<script lang="ts">
  import SourceLine from '../kinetics/ui/SourceLine.svelte'
  import { loadMicrographs, photosOf, photosShown, photoUrl } from '../micrograph/load'
  import { missingPhotos } from '../micrograph/missing.svelte'
  import { MICROGRAPH_UI } from '../micrograph/text'
  import type { DrawingName } from '../micrograph/schema'
  import type { Graph } from '../model/graph'
  import { formatProblem } from '../model/problem'
  import { TISSUE_PRACTICE } from '../store/route'
  import { loadTissues } from '../tissue/load'
  import { TISSUE_UI } from '../tissue/text'
  import TissueDetail from '../tissue/ui/TissueDetail.svelte'
  import TissueFigure from '../tissue/ui/TissueFigure.svelte'
  import TissuePractice from '../tissue/ui/TissuePractice.svelte'

  interface Props {
    graph: Graph
    page: string | null
  }

  let { graph, page }: Props = $props()

  const { tissues, problems: tissueProblems } = loadTissues()
  const problems = [...tissueProblems, ...loadMicrographs().problems]
  const entries = tissues.flatMap((tissue) => tissue.entries)
  const entry = $derived(entries.find((candidate) => candidate.id === page))
  /** Bildet på kortet: det første som finnes, eller ingen i den publiserte versjonen. */
  const cover = (figure: DrawingName) =>
    photosShown() ? photosOf(figure).find((photo) => !missingPhotos.has(photo.id)) : undefined
  const practising = $derived(page === TISSUE_PRACTICE)
</script>

<div class="tissue">
  <header class="head">
    <div class="title">
      <h1>{TISSUE_UI.heading}</h1>
    </div>
    <nav class="tabs" aria-label="Deler av Vev">
      <a href="#/vev" aria-current={practising ? undefined : 'page'}>{TISSUE_UI.overview}</a>
      <a href="#/vev/{TISSUE_PRACTICE}" aria-current={practising ? 'page' : undefined}>
        {TISSUE_UI.practice}
      </a>
    </nav>
  </header>

  {#if problems.length > 0}
    <details>
      <summary>{TISSUE_UI.problems(problems.length)}</summary>
      <ul>
        {#each problems as problem, i (i)}<li>{formatProblem(problem)}</li>{/each}
      </ul>
    </details>
  {/if}

  {#if !photosShown()}<p class="muted">{MICROGRAPH_UI.localOnly}</p>{/if}

  {#if practising}
    <TissuePractice {entries} />
  {:else if entry}
    {#key entry.id}<TissueDetail {entry} sources={graph.sources} />{/key}
  {:else}
    {#each tissues as tissue (tissue.id)}
      <section class="intro">
        <h2>{tissue.name.nb}</h2>
        <p>{tissue.lead}</p>
        <h3>{TISSUE_UI.traits}</h3>
        <ul>
          {#each tissue.traits as trait (trait)}<li>{trait}</li>{/each}
        </ul>
      </section>
      {#each [{ group: 'type', title: TISSUE_UI.types }, { group: 'part', title: TISSUE_UI.parts }] as part (part.group)}
        <section>
          <h3>{part.title}</h3>
          <ul class="cards">
            {#each tissue.entries.filter((e) => e.group === part.group) as item (item.id)}
              {@const photo = cover(item.figure)}
              <li>
                <a class="card" href="#/vev/{item.id}">
                  <span class="pictures">
                    <TissueFigure
                      figure={item.figure}
                      label={TISSUE_UI.drawing(item.name.nb)}
                      marks={false}
                    />
                    {#if photo}
                      <img
                        src={photoUrl(photo.id)}
                        alt={MICROGRAPH_UI.photo(photo.title)}
                        loading="lazy"
                        onerror={() => missingPhotos.add(photo.id)}
                      />
                    {/if}
                  </span>
                  <strong>{item.name.nb}</strong>
                  <span class="muted">{item.found.map((f) => f.place).join(', ')}</span>
                </a>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
      <SourceLine sources={graph.sources} refs={tissue.review.sources} note={tissue.review.note} />
    {/each}
  {/if}
</div>

<style>
  .tissue {
    display: grid;
    gap: var(--space-6);
    max-width: 78rem;
    margin: 0 auto;
    padding: var(--space-4) var(--space-4) var(--space-12);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-2) var(--space-6);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border);
  }

  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  h1,
  h2,
  h3,
  p,
  ul {
    margin: 0;
  }

  h1 {
    font-family: var(--font-display);
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-tight);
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
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-weight: var(--weight-semibold);
  }

  .intro {
    display: grid;
    gap: var(--space-2);
    max-width: 46rem;
  }

  .intro ul {
    padding-left: var(--space-6);
  }

  .tabs {
    display: flex;
    gap: var(--space-1);
  }

  .tabs a {
    display: inline-flex;
    align-items: center;
    padding: var(--space-1-5) var(--space-3);
    border-radius: var(--radius-md);
    color: var(--text-muted);
    text-decoration: none;
    font-weight: var(--weight-semibold);
  }

  .tabs a:hover,
  .tabs a[aria-current='page'] {
    background: var(--surface-2);
    color: var(--text);
  }

  .tabs a[aria-current='page'] {
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
    gap: var(--space-4);
    margin-top: var(--space-2);
    padding: 0;
    list-style: none;
  }

  .cards li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    color: var(--text);
    text-decoration: none;
  }

  .pictures {
    display: flex;
    gap: var(--space-2);
  }

  .pictures > :global(*) {
    flex: 1 1 0;
    align-self: flex-start;
    min-width: 0;
  }

  .pictures img {
    width: 100%;
    aspect-ratio: 320 / 220;
    border-radius: var(--radius-md);
    object-fit: cover;
  }

  .card:hover {
    border-color: var(--accent);
  }

  .card strong {
    margin-top: var(--space-2);
  }

  .card strong::first-letter,
  .card .muted::first-letter {
    text-transform: uppercase;
  }

  .muted {
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .tabs a {
      min-height: 44px;
    }
  }
</style>
