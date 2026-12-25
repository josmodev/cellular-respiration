<!--
  Forenklede tegninger til «I mikroskopet», i gråtoner som et elektronmikroskopbilde. De er tegnet
  for kartet og ikke etter et bestemt bilde. Tallene følger rekkefølgen i `lookFor` i
  content/histology.yaml (tests/histology.test.ts sjekker at antallet stemmer). Navnene står bare
  i listen under figuren, så tegningen kan brukes til selvtest.
-->
<script lang="ts" module>
  import type { HistologyFigureName } from '../../model/schema'

  type Mark = readonly [x: number, y: number]

  /** Der tallene står, per figur. */
  export const HISTOLOGY_MARKS: Readonly<Record<HistologyFigureName, readonly Mark[]>> = {
    nucleus: [
      [66, 48],
      [270, 72],
      [182, 118],
      [96, 152],
      [128, 82],
    ],
    mitochondrion: [
      [44, 52],
      [272, 122],
      [130, 86],
      [214, 132],
    ],
    glycogen: [
      [96, 98],
      [232, 62],
      [262, 172],
    ],
    'rough-er': [
      [34, 66],
      [286, 44],
      [160, 112],
    ],
    golgi: [
      [112, 66],
      [252, 92],
      [262, 168],
    ],
    lysosome: [
      [82, 82],
      [232, 158],
      [172, 104],
      [292, 60],
    ],
  }
</script>

<script lang="ts">
  interface Props {
    figure: HistologyFigureName
    label: string
  }

  let { figure, label }: Props = $props()

  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  /** Fast, jevnt spredt sky av punkter (gyllen vinkel), så tegningen er lik hver gang. */
  const cloud = (cx: number, cy: number, n: number, step: number) =>
    range(n).map((i) => {
      const angle = i * 2.39996
      const r = step * Math.sqrt(i)
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
    })
  const grains = [
    ...cloud(74, 72, 26, 5),
    ...cloud(128, 134, 34, 5),
    ...cloud(58, 166, 18, 5),
    ...cloud(182, 190, 16, 5),
  ]
  const cisternae = [36, 76, 116, 156, 196]
  const wave = (y: number, x: number) => y + 7 * Math.sin(x / 34)
  const line = (y: number) =>
    range(29)
      .map((i) => `${i === 0 ? 'M' : 'L'}${20 + i * 10} ${wave(y, 20 + i * 10).toFixed(1)}`)
      .join('')
</script>

<svg class="figure" viewBox="0 0 320 220" role="img" aria-label={label}>
  <rect class="cytosol" width="320" height="220" />
  {#if figure === 'nucleus'}
    <ellipse class="pale" cx="162" cy="112" rx="124" ry="88" />
    <!-- Kondensert kromatin langs hylsteret og i klumper. -->
    <ellipse class="dark-ring" cx="162" cy="112" rx="112" ry="76" />
    {#each [[96, 134, 17, 11], [228, 142, 20, 12], [142, 166, 18, 9], [214, 66, 15, 9]] as [x, y, rx, ry], i (i)}
      <ellipse class="dark" cx={x} cy={y} {rx} {ry} />
    {/each}
    <ellipse class="darkest" cx="182" cy="112" rx="27" ry="21" />
    <!-- Hylsteret: to membraner, brutt der porene står. -->
    <ellipse class="membrane pores" cx="162" cy="112" rx="124" ry="88" pathLength="120" />
    <ellipse class="membrane pores" cx="162" cy="112" rx="117" ry="81" pathLength="120" />
  {:else if figure === 'mitochondrion'}
    <rect class="grey" x="30" y="40" width="260" height="140" rx="70" />
    <rect class="membrane" x="30" y="40" width="260" height="140" rx="70" />
    <path
      class="membrane pale"
      d="M100 50 H112 V118 Q117 126 122 118 V50 H160 V128 Q165 136 170 128 V50 H208 V108 Q213 116 218 108 V50 H222
         A60 60 0 0 1 222 170 H196 V146 Q191 138 186 146 V170 H148 V152 Q143 144 138 152 V170 H100
         A60 60 0 0 1 100 50 Z"
    />
  {:else if figure === 'glycogen'}
    {#each grains as grain, i (i)}
      <circle class="darkest" cx={grain.x} cy={grain.y} r="2.3" />
    {/each}
    <ellipse class="membrane grey" cx="232" cy="62" rx="56" ry="32" />
    <ellipse class="membrane pale" cx="232" cy="62" rx="50" ry="26" />
    {#each [204, 254] as x (x)}
      <path class="membrane" d="M{x} 40 V70 M{x + 6} 39 V70" />
    {/each}
    <circle class="membrane dark" cx="262" cy="172" r="20" />
    <circle class="membrane dark" cx="218" cy="148" r="15" />
  {:else if figure === 'rough-er'}
    {#each cisternae as y (y)}
      <path class="lumen" d={line(y)} />
      <path class="membrane" d={line(y - 7)} />
      <path class="membrane" d={line(y + 7)} />
      {#each range(28) as i (i)}
        <circle class="darkest" cx={24 + i * 10} cy={wave(y, 24 + i * 10) - 11} r="2.4" />
        <circle class="darkest" cx={24 + i * 10} cy={wave(y, 24 + i * 10) + 11} r="2.4" />
      {/each}
    {/each}
  {:else if figure === 'golgi'}
    {#each range(5) as i (i)}
      <path
        class="cisterna-edge"
        d="M{58 + i * 6} {62 + i * 17} Q142 {112 + i * 17} {216 - i * 6} {62 + i * 17}"
      />
      <path
        class="cisterna"
        d="M{58 + i * 6} {62 + i * 17} Q142 {112 + i * 17} {216 - i * 6} {62 + i * 17}"
      />
    {/each}
    {#each [[234, 78], [240, 108], [42, 88], [48, 118], [222, 136], [64, 146]] as [x, y], i (i)}
      <circle class="membrane pale" cx={x} cy={y} r="8" />
    {/each}
    {#each [[262, 168], [228, 188], [290, 138], [184, 194], [294, 190]] as [x, y], i (i)}
      <circle class="membrane darkest" cx={x} cy={y} r="13" />
    {/each}
  {:else if figure === 'lysosome'}
    <rect class="pale" width="320" height="220" />
    <path
      class="membrane cytosol"
      d="M40 60 Q52 26 88 30 Q104 12 122 28 Q150 20 176 26 Q196 8 208 28 Q240 26 256 44 Q290 40 280 66
         Q300 92 284 118 Q304 146 276 158 Q268 192 234 188 Q214 208 194 192 Q160 200 130 194 Q108 210 96 190
         Q54 192 50 158 Q22 146 38 118 Q18 88 40 60 Z"
    />
    <!-- Nyreformet kjerne. -->
    <path
      class="membrane grey"
      d="M126 96 Q132 58 174 60 Q218 64 214 104 Q210 128 190 122 Q172 112 154 124 Q128 130 126 96 Z"
    />
    {#each [[82, 82, 12], [70, 118, 10], [96, 146, 13], [240, 88, 12], [250, 122, 9], [150, 158, 11], [104, 56, 8], [186, 168, 9]] as [x, y, r], i (i)}
      <circle class="membrane darkest" cx={x} cy={y} {r} />
    {/each}
    {#each [[232, 158, 19], [124, 176, 11], [66, 150, 9]] as [x, y, r], i (i)}
      <circle class="membrane pale" cx={x} cy={y} {r} />
    {/each}
  {/if}

  {#each HISTOLOGY_MARKS[figure] as [x, y], i (i)}
    <circle class="mark" cx={x} cy={y} r="10" />
    <text class="number" {x} y={y + 4}>{i + 1}</text>
  {/each}
</svg>

<style>
  .figure {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-md);
    /* Gråtonene i et elektronmikroskopbilde: mørkt er tett, uansett lyst eller mørkt tema. */
    --em-pale: var(--neutral-100);
    --em-cytosol: var(--neutral-200);
    --em-grey: var(--neutral-300);
    --em-dark: var(--neutral-500);
    --em-darkest: var(--neutral-800);
  }

  .cytosol {
    fill: var(--em-cytosol);
  }

  .pale {
    fill: var(--em-pale);
  }

  .grey {
    fill: var(--em-grey);
  }

  .dark {
    fill: var(--em-dark);
  }

  .darkest {
    fill: var(--em-darkest);
  }

  .dark-ring {
    fill: none;
    stroke: var(--em-dark);
    stroke-width: 10;
    stroke-dasharray: 46 14 30 18 62 12;
  }

  .membrane {
    stroke: var(--em-darkest);
    stroke-width: 2;
  }

  .membrane:not(.pale, .grey, .dark, .darkest, .cytosol) {
    fill: none;
  }

  .pores {
    stroke-dasharray: 8 2;
  }

  .lumen {
    fill: none;
    stroke: var(--em-pale);
    stroke-width: 14;
  }

  .cisterna-edge,
  .cisterna {
    fill: none;
    stroke-linecap: round;
  }

  .cisterna-edge {
    stroke: var(--em-darkest);
    stroke-width: 12;
  }

  .cisterna {
    stroke: var(--em-pale);
    stroke-width: 8;
  }

  .mark {
    fill: var(--c-action);
    stroke: var(--em-pale);
    stroke-width: 1.5;
  }

  .number {
    fill: var(--c-action-text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    text-anchor: middle;
  }
</style>
