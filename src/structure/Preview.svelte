<!--
  Forhåndsvisning av alle strukturformlene, gruppert (glykolyse, sitronsyresyklus,
  energibærere, redoks-koenzymer, PDH-koenzymer, regulatorer og aminosyrer,
  pentosefosfatveien, aminosyrer og ureasyklus, lipidsyntese, kolesterol), med valg for
  nummerering, fosfat, karboksylat, forkortingsnivå, utheving og tema. Tre visninger:
    størrelser  hvert molekyl i fire størrelser (som kartet zoomer)
    nivåer      hvert molekyl på hvert forkortingsnivå, ved siden av hverandre
    galleri     alle molekylene i gruppen i samme målestokk, for å sammenligne par
  Valgene kan også settes i adressen, f.eks.
  ?view=levels&group=redox&size=24&theme=dark&highlight=hydride
  ?auto=1 viser hver størrelse med det detaljnivået structureDetail() anbefaler, slik
  kartet bør gjøre.
-->
<script lang="ts">
  import { parse } from 'yaml'
  import metabolitesRaw from '../../content/metabolites.yaml?raw'
  import {
    structureDetail,
    structureLevels,
    structureTags,
    STRUCTURE_MIN_SIZE,
    type AbbreviationLevel,
  } from './geometry'
  import { loadStructures } from './load'
  import Structure from './Structure.svelte'
  import StructureG from './StructureG.svelte'

  type PhosphateMode = 'full' | 'compact' | 'symbol'
  type View = 'sizes' | 'levels' | 'gallery'

  // Navn hentes fra innholdet der metabolitten finnes (content/metabolites.yaml og filene i
  // content/metabolites/); ellers brukes filens egen undertittel.
  const moreMetabolitesRaw = import.meta.glob<string>('/content/metabolites/*.{yaml,yml}', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const metabolites = [metabolitesRaw, ...Object.values(moreMetabolitesRaw)].flatMap(
    (raw) => parse(raw) as { id: string; name: { nb: string; en: string } }[],
  )
  const { structures, problems } = loadStructures()

  // Bare rekkefølgen på denne siden. Hva som hører til hvilken vei står i content/.
  const GROUPS: { key: string; title: string; ids: string[] }[] = [
    {
      key: 'glycolysis',
      title: 'Glykolyse',
      ids: [
        'glucose',
        'glucose-6-phosphate',
        'fructose-6-phosphate',
        'fructose-1-6-bisphosphate',
        'dihydroxyacetone-phosphate',
        'glyceraldehyde-3-phosphate',
        '1-3-bisphosphoglycerate',
        '3-phosphoglycerate',
        '2-phosphoglycerate',
        'phosphoenolpyruvate',
        'pyruvate',
        'lactate',
      ],
    },
    {
      key: 'tca',
      title: 'PDH og sitronsyresyklus',
      ids: [
        'pyruvate',
        'acetyl-coa',
        'oxaloacetate',
        'citrate',
        'cis-aconitate',
        'isocitrate',
        'alpha-ketoglutarate',
        'succinyl-coa',
        'succinate',
        'fumarate',
        'malate',
        'carbon-dioxide',
        'water',
      ],
    },
    { key: 'energy', title: 'Energibærere', ids: ['atp', 'adp', 'amp', 'pi', 'ppi', 'gtp', 'gdp'] },
    {
      key: 'redox',
      title: 'Redoks-koenzymer',
      ids: ['nad', 'nadh', 'nadp', 'nadph', 'fad', 'fadh2'],
    },
    {
      key: 'pdh',
      title: 'Koenzymer i PDH-komplekset',
      ids: [
        'thiamine-pyrophosphate',
        'lipoamide',
        'dihydrolipoamide',
        'coenzyme-a',
        'acetyl-coa',
        'succinyl-coa',
        'biotin',
      ],
    },
    {
      key: 'regulators',
      title: 'Regulatorer og aminosyrer',
      ids: ['fructose-2-6-bisphosphate', 'alanine', 'glutamate', 'aspartate'],
    },
    {
      key: 'ppp',
      title: 'Pentosefosfatveien',
      ids: [
        'glucose-6-phosphate',
        '6-phosphogluconolactone',
        '6-phosphogluconate',
        'ribulose-5-phosphate',
        'ribose-5-phosphate',
        'ribose-5-phosphate-furanose',
        'xylulose-5-phosphate',
        'sedoheptulose-7-phosphate',
        'erythrose-4-phosphate',
        'glyceraldehyde-3-phosphate',
        'fructose-6-phosphate',
        'nadp',
        'nadph',
        'glutathione',
        'glutathione-disulfide',
      ],
    },
    {
      // Moduluke 15. Først transamineringsparene (α-ketosyre ved siden av aminosyren), så
      // nitrogenets vei til urea.
      key: 'amino',
      title: 'Aminosyrer og ureasyklus',
      ids: [
        'pyruvate',
        'alanine',
        'oxaloacetate',
        'aspartate',
        'alpha-ketoglutarate-c1-top',
        'glutamate',
        'alpha-ketoglutarate',
        'glutamate-c5-top',
        'glutamine',
        'pyridoxal-phosphate',
        'ammonium',
        'bicarbonate',
        'carbamoyl-phosphate',
        'ornithine',
        'citrulline',
        'argininosuccinate',
        'arginine',
        'urea',
        'n-acetylglutamate',
        // Direkte deaminering: serin → pyruvat og treonin → α-ketobutyrat.
        'serine',
        'threonine',
        'alpha-ketobutyrate',
      ],
    },
    {
      key: 'lipids',
      title: 'Lipidsyntese',
      ids: [
        'acetyl-coa',
        'malonyl-coa',
        'acyl-acp',
        'palmitate',
        'fatty-acid',
        'fatty-acyl-coa',
        'dihydroxyacetone-phosphate',
        'glycerol-3-phosphate',
        'glycerol',
        // Generiske lipider (R₁, R₂, R₃ er plassholdere for fettsyrekjedene): TAG-syntesen og
        // lipolysen.
        'lysophosphatidic-acid',
        'phosphatidic-acid',
        'diacylglycerol',
        'triacylglycerol',
        'monoacylglycerol',
      ],
    },
    {
      key: 'phospholipids',
      title: 'Glyserofosfolipider',
      ids: [
        'phosphatidic-acid',
        'ctp',
        'cdp-diacylglycerol',
        'ppi',
        'serine',
        'phosphatidylserine',
        'cmp',
        'phosphatidylethanolamine',
        'phosphatidylcholine',
      ],
    },
    {
      key: 'cholesterol',
      title: 'Kolesterol',
      ids: [
        'acetyl-coa',
        'acetoacetyl-coa',
        'hmg-coa',
        'mevalonate',
        '5-pyrophosphomevalonate',
        'isopentenyl-pyrophosphate',
        'dimethylallyl-pyrophosphate',
        'geranyl-pyrophosphate',
        'farnesyl-pyrophosphate',
        'squalene',
        'lanosterol',
        'cholesterol',
        // Kolesterolester (R er plassholderen for fettsyrekjeden) og første trinn mot gallesyrene.
        'cholesteryl-ester',
        '7-alpha-hydroxycholesterol',
      ],
    },
  ]
  const grouped = new Set(GROUPS.flatMap((group) => group.ids))
  // Aliaser (samme tegning under en annen id) vises ikke for seg.
  const ungrouped = Object.keys(structures).filter(
    (id) => !grouped.has(id) && structures[id].id === id,
  )
  const groups = [
    ...GROUPS,
    ...(ungrouped.length > 0 ? [{ key: 'other', title: 'Andre', ids: ungrouped }] : []),
  ].map((group) => ({
    ...group,
    entries: group.ids
      .filter((id) => structures[id])
      .map((id) => {
        const metabolite = metabolites.find((m) => m.id === id)
        return {
          id,
          structure: structures[id],
          name: metabolite?.name.nb ?? structures[id].drawnAs,
          en: metabolite?.name.en,
          levels: structureLevels(structures[id]),
        }
      }),
  }))
  const allTags = [...new Set(Object.values(structures).flatMap(structureTags))].sort()

  const SIZES = [16, 22, 28, 36]
  const LEVELS: AbbreviationLevel[] = [0, 1, 2]
  const params = new URLSearchParams(location.search)
  const phosphateParam = params.get('phosphate')
  const viewParam = params.get('view')
  const levelParam = Number(params.get('level') ?? 0)

  let view = $state<View>(viewParam === 'levels' || viewParam === 'gallery' ? viewParam : 'sizes')
  let only = $state(params.get('group') ?? '')
  let size = $state(Number(params.get('size') ?? 24) || 24)
  let level = $state<AbbreviationLevel>(levelParam === 1 || levelParam === 2 ? levelParam : 0)
  let compactCarboxylate = $state(params.get('carboxylate') === 'compact')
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
  const shown = $derived(groups.filter((group) => !only || group.key === only))
  const LEVEL_NAMES = ['hele molekylet', 'nivå 1', 'nivå 2']
</script>

<main data-theme={theme}>
  <header>
    <h1>Strukturformler</h1>
    <p>
      Forhåndsvisning av tegningene i <code>structures/</code>. Alt er utkast til det er
      kontrollert. Fosfatgrupper og karboksylsyrer er tegnet deprotonert og aminogrupper protonert
      (pH ≈ 7).
    </p>
    <form>
      <label>
        Visning
        <select bind:value={view}>
          <option value="sizes">størrelser</option>
          <option value="levels">forkortingsnivåer</option>
          <option value="gallery">galleri (sammenlign)</option>
        </select>
      </label>
      <label>
        Gruppe
        <select bind:value={only}>
          <option value="">alle</option>
          {#each groups as group (group.key)}
            <option value={group.key}>{group.title}</option>
          {/each}
        </select>
      </label>
      {#if view !== 'sizes'}
        <label>
          Størrelse
          <select bind:value={size}>
            {#each [16, 20, 22, 24, 28, 36] as option (option)}
              <option value={option}>{option} px</option>
            {/each}
          </select>
        </label>
      {/if}
      {#if view !== 'levels'}
        <label>
          Forkorting
          <select bind:value={level}>
            {#each LEVELS as option (option)}
              <option value={option}>{LEVEL_NAMES[option]}</option>
            {/each}
          </select>
        </label>
      {/if}
      <label><input type="checkbox" bind:checked={compactCarboxylate} /> COO⁻ forkortet</label>
      <label><input type="checkbox" bind:checked={showNumbers} /> Karbonnumre</label>
      <label>
        Nummerering
        <select bind:value={numbering}>
          <option value="own">molekylets egen</option>
          <option value="origin">opphav i heksosen</option>
        </select>
      </label>
      {#if view === 'sizes'}
        <label>
          <input type="checkbox" bind:checked={auto} /> Detaljer etter størrelse
        </label>
      {/if}
      <label><input type="checkbox" bind:checked={colorAtoms} /> Farger på O, N, P og S</label>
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

  {#if problems.length > 0}
    <ul class="problems">
      {#each problems as problem, i (i)}
        <li><code>{problem.file}</code>: {problem.message}</li>
      {/each}
    </ul>
  {/if}

  {#each shown as group (group.key)}
    <h2 class="group" data-group={group.key}>{group.title}</h2>
    {#if view === 'gallery'}
      <section class="gallery" data-id="gallery-{group.key}">
        {#each group.entries as entry (entry.id)}
          <figure>
            <Structure
              structure={entry.structure}
              {size}
              {showNumbers}
              {numbering}
              {compactPhosphate}
              {phosphateStyle}
              {compactCarboxylate}
              abbreviation={level}
              {highlightTags}
              {colorAtoms}
              title="Strukturformel for {entry.name}"
            />
            <figcaption class="name">{entry.name}</figcaption>
          </figure>
        {/each}
      </section>
    {:else}
      {#each group.entries as entry, i (entry.id)}
        <section data-id={entry.id}>
          <h3>
            <span class="step">{i + 1}</span>
            {entry.name}
            {#if entry.en}<span class="en">({entry.en})</span>{/if}
            {#if entry.structure.review.status === 'draft'}<span class="draft">utkast</span>{/if}
          </h3>
          <p class="drawn-as">{entry.structure.drawnAs}</p>
          <div class="sizes">
            {#if view === 'sizes'}
              {#each SIZES as option (option)}
                {@const detail = structureDetail(option)}
                <figure>
                  {#if auto && !detail.draw}
                    <p class="too-small">tegnes ikke under {STRUCTURE_MIN_SIZE} px</p>
                  {:else}
                    <Structure
                      structure={entry.structure}
                      size={option}
                      showNumbers={showNumbers && (!auto || detail.showNumbers)}
                      {numbering}
                      compactPhosphate={compactPhosphate || (auto && detail.compactPhosphate)}
                      {phosphateStyle}
                      {compactCarboxylate}
                      abbreviation={level}
                      {highlightTags}
                      {colorAtoms}
                      title="Strukturformel for {entry.name}"
                    />
                  {/if}
                  <figcaption>{option} px per binding</figcaption>
                </figure>
              {/each}
            {:else}
              {#each LEVELS.filter((option) => option <= entry.levels) as option (option)}
                <figure>
                  <Structure
                    structure={entry.structure}
                    {size}
                    {showNumbers}
                    {numbering}
                    {compactPhosphate}
                    {phosphateStyle}
                    {compactCarboxylate}
                    abbreviation={option}
                    {highlightTags}
                    {colorAtoms}
                    title="Strukturformel for {entry.name}"
                  />
                  <figcaption>{LEVEL_NAMES[option]}</figcaption>
                </figure>
              {/each}
            {/if}
          </div>
          {#if entry.structure.note}
            <p class="note">{entry.structure.note}</p>
          {/if}
        </section>
      {/each}
    {/if}
  {/each}

  <section data-id="embedded">
    <h3>Inne i en annen SVG</h3>
    <p class="drawn-as">
      Samme tegning som &lt;g&gt; (StructureG), midtstilt på et punkt i en ytre SVG slik kartet vil
      bruke den.
    </p>
    <svg class="embedded" viewBox="0 0 900 220" role="img" aria-label="Eksempel på innbygging">
      {#each (shown[0]?.entries ?? []).slice(0, 3) as entry, i (entry.id)}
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
          compactCarboxylate={true}
          abbreviation={2}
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
    --structure-s: #8a6a00;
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
    --structure-s: #e0b93a;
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

  h2.group {
    margin: 28px 0 10px;
    font-size: 18px;
  }

  h3 {
    display: flex;
    gap: 8px;
    align-items: baseline;
    margin: 0;
    font-size: 16px;
  }

  .gallery {
    display: flex;
    flex-wrap: wrap;
    gap: 28px 44px;
    align-items: flex-start;
  }

  .name {
    max-width: 30ch;
    color: var(--page-text);
    font-size: 13px;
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
