<!--
  Forhåndsvisning av alle strukturformlene i veiens rekkefølge, i tre størrelser, med
  valg for nummerering, fosfat, utheving og tema. Valgene kan også settes i adressen,
  f.eks. ?numbers=1&numbering=origin&phosphate=compact&theme=dark&highlight=phosphate-6
  ?auto=1 viser hver størrelse med det detaljnivået structureDetail() anbefaler, slik
  kartet bør gjøre.
-->
<script lang="ts">
  import { parse } from 'yaml'
  import metabolitesRaw from '../../content/metabolites.yaml?raw'
  import { structureDetail, structureTags, STRUCTURE_MIN_SIZE } from './geometry'
  import { loadStructures } from './load'
  import Structure from './Structure.svelte'
  import StructureG from './StructureG.svelte'

  type PhosphateMode = 'full' | 'compact' | 'symbol'

  // Navn og rekkefølge hentes fra innholdet, ikke fra koden her.
  const metabolites = parse(metabolitesRaw) as { id: string; name: { nb: string; en: string } }[]
  const { structures, problems } = loadStructures()
  const entries = metabolites
    .filter((metabolite) => structures[metabolite.id])
    .map((metabolite) => ({ ...metabolite, structure: structures[metabolite.id] }))
  const unnamed = Object.keys(structures).filter((id) => !metabolites.some((m) => m.id === id))
  const allTags = [...new Set(Object.values(structures).flatMap(structureTags))].sort()

  const SIZES = [16, 22, 28, 36]
  const params = new URLSearchParams(location.search)
  const phosphateParam = params.get('phosphate')

  let showNumbers = $state(params.get('numbers') === '1')
  let numbering = $state<'own' | 'origin'>(params.get('numbering') === 'origin' ? 'origin' : 'own')
  let auto = $state(params.get('auto') === '1')
  let phosphate = $state<PhosphateMode>(
    phosphateParam === 'compact' || phosphateParam === 'symbol' ? phosphateParam : 'full',
  )
  let colorAtoms = $state(params.get('color') !== '0')
  let highlight = $state(params.get('highlight') ?? '')
  let theme = $state<'light' | 'dark'>(params.get('theme') === 'dark' ? 'dark' : 'light')

  const highlightTags = $derived(highlight ? highlight.split(',') : [])
  const compactPhosphate = $derived(phosphate !== 'full')
  const phosphateStyle = $derived(phosphate === 'symbol' ? 'symbol' : 'text')
</script>

<main data-theme={theme}>
  <header>
    <h1>Strukturformler</h1>
    <p>
      Forhåndsvisning av tegningene i <code>structures/</code>. Alt er utkast til det er
      kontrollert. Fosfatgrupper er tegnet som dianion og karboksylsyrer som anion (pH ≈ 7).
    </p>
    <form>
      <label><input type="checkbox" bind:checked={showNumbers} /> Karbonnumre</label>
      <label>
        Nummerering
        <select bind:value={numbering}>
          <option value="own">molekylets egen</option>
          <option value="origin">opphav i heksosen</option>
        </select>
      </label>
      <label>
        <input type="checkbox" bind:checked={auto} /> Detaljer etter størrelse
      </label>
      <label><input type="checkbox" bind:checked={colorAtoms} /> Farger på O og P</label>
      <label>
        Fosfat
        <select bind:value={phosphate}>
          <option value="full">alle atomer</option>
          <option value="compact">forkortet (OPO₃²⁻)</option>
          <option value="symbol">forkortet (Ⓟ)</option>
        </select>
      </label>
      <label>
        Uthev
        <select bind:value={highlight}>
          <option value="">ingenting</option>
          {#each allTags as tag (tag)}
            <option value={tag}>{tag}</option>
          {/each}
        </select>
      </label>
      <label>
        Tema
        <select bind:value={theme}>
          <option value="light">lyst</option>
          <option value="dark">mørkt</option>
        </select>
      </label>
    </form>
  </header>

  {#if problems.length > 0 || unnamed.length > 0}
    <ul class="problems">
      {#each problems as problem, i (i)}
        <li><code>{problem.file}</code>: {problem.message}</li>
      {/each}
      {#each unnamed as id (id)}
        <li><code>{id}.yaml</code>: finnes ikke i content/metabolites.yaml</li>
      {/each}
    </ul>
  {/if}

  {#each entries as entry, i (entry.id)}
    <section data-id={entry.id}>
      <h2>
        <span class="step">{i + 1}</span>
        {entry.name.nb} <span class="en">({entry.name.en})</span>
        {#if entry.structure.review.status === 'draft'}<span class="draft">utkast</span>{/if}
      </h2>
      <p class="drawn-as">{entry.structure.drawnAs}</p>
      <div class="sizes">
        {#each SIZES as size (size)}
          {@const detail = structureDetail(size)}
          <figure>
            {#if auto && !detail.draw}
              <p class="too-small">tegnes ikke under {STRUCTURE_MIN_SIZE} px</p>
            {:else}
              <Structure
                structure={entry.structure}
                {size}
                showNumbers={showNumbers && (!auto || detail.showNumbers)}
                {numbering}
                compactPhosphate={compactPhosphate || (auto && detail.compactPhosphate)}
                {phosphateStyle}
                {highlightTags}
                {colorAtoms}
                title="Strukturformel for {entry.name.nb}"
              />
            {/if}
            <figcaption>{size} px per binding</figcaption>
          </figure>
        {/each}
      </div>
      {#if entry.structure.note}
        <p class="note">{entry.structure.note}</p>
      {/if}
    </section>
  {/each}

  <section data-id="embedded">
    <h2>Inne i en annen SVG</h2>
    <p class="drawn-as">
      Samme tegning som &lt;g&gt; (StructureG), midtstilt på et punkt i en ytre SVG slik kartet vil
      bruke den.
    </p>
    <svg class="embedded" viewBox="0 0 900 220" role="img" aria-label="Eksempel på innbygging">
      {#each entries.slice(0, 3) as entry, i (entry.id)}
        <circle class="station" cx={150 + i * 300} cy={110} r="4" />
        <StructureG
          structure={entry.structure}
          x={150 + i * 300}
          y={110}
          size={22}
          {showNumbers}
          {numbering}
          {compactPhosphate}
          {phosphateStyle}
          {highlightTags}
          {colorAtoms}
        />
      {/each}
    </svg>
  </section>
</main>

<style>
  :global(body) {
    margin: 0;
  }

  main {
    --page-bg: #f6f5f1;
    --card-bg: #ffffff;
    --page-text: #1f2328;
    --page-muted: #5a616a;
    --page-border: #d8d4cb;
    --structure-o: #c92a2a;
    --structure-p: #b85c00;
    --structure-n: #2b59c3;
    --structure-highlight: #f2a900;

    min-height: 100vh;
    padding: 24px 32px 48px;
    background: var(--page-bg);
    color: var(--page-text);
    font-family:
      system-ui,
      -apple-system,
      'Segoe UI',
      sans-serif;
    box-sizing: border-box;
  }

  main[data-theme='dark'] {
    --page-bg: #16181c;
    --card-bg: #1f2227;
    --page-text: #e6e8eb;
    --page-muted: #9aa3ad;
    --page-border: #353a42;
    --structure-o: #ff8787;
    --structure-p: #ffa94d;
    --structure-n: #74a7ff;
    --structure-highlight: #ffd43b;
  }

  h1 {
    margin: 0 0 4px;
    font-size: 22px;
  }

  header p {
    margin: 0 0 12px;
    max-width: 70ch;
    color: var(--page-muted);
    font-size: 14px;
  }

  form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 20px;
    align-items: center;
    margin-bottom: 20px;
    font-size: 14px;
  }

  select {
    font: inherit;
  }

  section {
    margin-bottom: 16px;
    padding: 14px 18px 16px;
    border: 1px solid var(--page-border);
    border-radius: 8px;
    background: var(--card-bg);
  }

  h2 {
    display: flex;
    gap: 8px;
    align-items: baseline;
    margin: 0;
    font-size: 16px;
  }

  .step {
    color: var(--page-muted);
    font-variant-numeric: tabular-nums;
  }

  .en {
    color: var(--page-muted);
    font-weight: 400;
  }

  .draft {
    padding: 1px 6px;
    border: 1px dashed var(--page-border);
    border-radius: 4px;
    color: var(--page-muted);
    font-size: 11px;
    font-weight: 400;
  }

  .drawn-as {
    margin: 2px 0 10px;
    color: var(--page-muted);
    font-size: 13px;
  }

  .sizes {
    display: flex;
    flex-wrap: wrap;
    gap: 16px 40px;
    align-items: flex-end;
  }

  figure {
    margin: 0;
  }

  .too-small {
    margin: 0;
    color: var(--page-muted);
    font-size: 11px;
    font-style: italic;
  }

  .note {
    max-width: 78ch;
    margin: 12px 0 0;
    padding-left: 10px;
    border-left: 3px solid var(--page-border);
    color: var(--page-muted);
    font-size: 13px;
    line-height: 1.45;
  }

  figcaption {
    margin-top: 6px;
    color: var(--page-muted);
    font-size: 11px;
  }

  .embedded {
    display: block;
    width: 100%;
    max-width: 900px;
    border: 1px dashed var(--page-border);
  }

  .station {
    fill: var(--page-border);
  }

  .problems {
    padding: 10px 14px 10px 30px;
    border: 1px solid #c0392b;
    border-radius: 8px;
    font-size: 13px;
  }
</style>
