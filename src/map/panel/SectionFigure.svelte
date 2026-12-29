<!--
  Forenklede tegninger av vevene i «I mikroskopet», i fargene fra et farget snitt. De er tegnet
  for kartet og ikke etter et bestemt bilde. Tallene følger rekkefølgen i `lookFor` i
  content/histology/tissues.yaml. Navnene står bare i listen under figuren.
-->
<script lang="ts" module>
  import { type Histology, SECTION_FIGURES, type SectionFigureName } from '../../model/schema'

  type Mark = readonly [x: number, y: number]

  export const SECTION_MARKS: Readonly<Record<SectionFigureName, readonly Mark[]>> = {
    liver: [
      [27, 60],
      [40, 118],
      [213, 99],
    ],
    'skeletal-muscle': [
      [40, 38],
      [180, 24],
      [262, 114],
    ],
    adipose: [
      [38, 38],
      [116, 128],
      [128, 34],
    ],
    erythrocyte: [
      [92, 34],
      [160, 108],
      [262, 186],
    ],
    kidney: [
      [82, 82],
      [226, 26],
      [250, 200],
    ],
    'small-intestine': [
      [47, 90],
      [130, 26],
      [208, 82],
      [288, 62],
    ],
  }

  export function isSection(figure: Histology['figure']): figure is SectionFigureName {
    return (SECTION_FIGURES as readonly string[]).includes(figure)
  }
</script>

<script lang="ts">
  interface Props {
    figure: SectionFigureName
    label: string
    /** Vis tallene. Slås av når figuren er en oppgave uten tall. */
    marks?: boolean
  }

  let { figure, label, marks = true }: Props = $props()

  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  const ring = (cx: number, cy: number, r: number, n: number, turn = 0) =>
    range(n).map((i) => {
      const a = ((i + turn) / n) * 2 * Math.PI
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), c: Math.cos(a), s: Math.sin(a) }
    })

  /** Fettcellene: midten og radien. De ligger tett, i forskjøvne rader. */
  const FAT = [
    [38, 38, 36],
    [112, 34, 36],
    [186, 40, 37],
    [262, 36, 37],
    [2, 106, 36],
    [76, 104, 37],
    [150, 108, 36],
    [224, 106, 36],
    [300, 104, 38],
    [38, 174, 36],
    [112, 178, 36],
    [188, 178, 38],
    [264, 176, 36],
  ] as const
  /** Cellene i blodutstryket. */
  const RED = [
    [40, 44],
    [92, 62],
    [150, 36],
    [214, 50],
    [280, 38],
    [30, 108],
    [100, 124],
    [160, 108],
    [226, 118],
    [288, 104],
    [54, 172],
    [120, 186],
    [184, 172],
    [228, 188],
    [298, 176],
  ] as const
</script>

{#snippet tubule(cx: number, cy: number, r: number, lumen: number, n: number, brush: boolean)}
  <circle class={brush ? 'cell deep' : 'cell light'} {cx} {cy} {r} />
  {#each ring(cx, cy, r, n) as p, i (i)}
    <path class="edge" d="M{cx + lumen * p.c} {cy + lumen * p.s} L{p.x} {p.y}" />
  {/each}
  <circle class="lumen edge" {cx} {cy} r={lumen} />
  {#if brush}
    {#each ring(cx, cy, lumen, 40) as p, i (i)}
      <path class="edge" d="M{p.x} {p.y} L{cx + (lumen - 6) * p.c} {cy + (lumen - 6) * p.s}" />
    {/each}
  {/if}
  {#each ring(cx, cy, (r + lumen) / 2, n, 0.5) as p, i (i)}
    <circle class="nucleus" cx={p.x} cy={p.y} r={brush ? 5.5 : 4.5} />
  {/each}
{/snippet}

<svg class="figure" viewBox="0 0 320 220" role="img" aria-label={label}>
  <rect class="lumen" width="320" height="220" />

  {#if figure === 'liver'}
    <!-- Rader av hepatocytter, med sinusoider mellom. -->
    {#each [20, 137] as y (y)}
      {#each range(6) as i (i)}
        <rect class="cell deep" x={i * 54 - 2} {y} width="54" height="66" rx="5" />
        <circle class="nucleus" cx={i * 54 + 25} cy={y + 34} r="11" />
        <circle class="nucleolus" cx={i * 54 + 28} cy={y + 32} r="2.5" />
      {/each}
    {/each}
    {#each [92, 131] as y (y)}
      {#each range(4) as i (i)}
        <path class="endothelium" d="M{i * 84 - 12 + (y - 92) / 2} {y} h66" />
        <ellipse class="nucleus" cx={i * 84 + 20 + (y - 92) / 2} cy={y} rx="11" ry="3.5" />
      {/each}
    {/each}
    {#each [84, 128, 172, 252, 292] as x, i (x)}
      <ellipse class="red" cx={x} cy={i % 2 ? 108 : 115} rx="11" ry="9" />
    {/each}
  {:else if figure === 'skeletal-muscle'}
    <rect class="connective" width="320" height="220" />
    {#each [8, 60, 130, 182] as y (y)}
      <rect class="cell deep" x="-4" {y} width="328" height="44" />
      {#each range(41) as i (i)}<path class="band" d="M{i * 8} {y + 1} v42" />{/each}
    {/each}
    {#each [[70, 11], [180, 11], [292, 49], [120, 63], [250, 63], [40, 101], [150, 101], [84, 133], [210, 133], [296, 171], [30, 171], [160, 185], [270, 185]] as [x, y], i (i)}
      <ellipse class="nucleus" cx={x} cy={y} rx="13" ry="3.5" />
    {/each}
    <!-- Kapillær på langs mellom fibrene. -->
    <rect class="capillary" x="-4" y="108" width="328" height="17" />
    {#each [30, 72, 118, 164, 210, 300] as x (x)}
      <ellipse class="red" cx={x} cy="116.5" rx="10" ry="6" />
    {/each}
    <ellipse class="nucleus" cx="140" cy="108" rx="11" ry="2.8" />
  {:else if figure === 'adipose'}
    <rect class="connective" width="320" height="220" />
    {#each FAT as [x, y, r], i (i)}
      <circle class="rim" cx={x} cy={y} {r} />
      {#if i % 2 === 1}
        <path class="nucleus" d="M{x + r - 3} {y - 11} a{r} {r} 0 0 1 0 22 q-6 -11 0 -22 z" />
      {/if}
    {/each}
  {:else if figure === 'erythrocyte'}
    {#each RED as [x, y], i (i)}
      <circle class="red" cx={x} cy={y} r="24" />
      <circle class="pale" cx={x} cy={y} r="10" />
    {/each}
    {#each [[66, 88], [258, 74], [262, 150], [150, 150]] as [x, y], i (i)}
      <circle class="platelet" cx={x} cy={y} r="5" />
    {/each}
  {:else if figure === 'kidney'}
    <rect class="connective" width="320" height="220" />
    <!-- Glomerulus i Bowmans kapsel. -->
    <circle class="lumen capsule" cx="82" cy="110" r="70" />
    {#each ring(82, 110, 70, 9) as p, i (i)}
      <ellipse
        class="nucleus"
        cx={p.x}
        cy={p.y}
        rx="8"
        ry="2.5"
        transform="rotate({((i * 360) / 9 + 90) % 360} {p.x} {p.y})"
      />
    {/each}
    {#each [...ring(82, 110, 38, 9, 0.3), ...ring(82, 110, 16, 4, 0.5)] as p, i (i)}
      <circle class="tuft" cx={p.x} cy={p.y} r="13" />
      <circle class="red" cx={p.x} cy={p.y} r="6" />
      <circle class="nucleus" cx={p.x + 11 * p.c} cy={p.y + 11 * p.s} r="3.6" />
    {/each}
    {@render tubule(226, 70, 44, 19, 9, true)}
    {@render tubule(250, 164, 36, 22, 11, false)}
    {@render tubule(312, 100, 38, 16, 9, true)}
  {:else if figure === 'small-intestine'}
    {#each range(9) as i (i)}
      {@const x = i * 38 - 10}
      {#if i === 5}
        <path class="cell" d="M{x} 186 V50 H{x + 38} V186 Z" />
        <path
          class="mucus"
          d="M{x + 10} 138 C{x - 4} 116 {x - 1} 70 {x + 6} 50 H{x + 32} C{x + 39} 70 {x +
            42} 116 {x + 28} 138 Z"
        />
        <ellipse class="nucleus" cx={x + 19} cy="158" rx="6" ry="12" />
      {:else}
        <rect class="cell" {x} y="50" width="38" height="136" />
        <ellipse class="nucleus" cx={x + 19} cy="148" rx="10" ry="19" />
        {#each range(12) as j (j)}<path class="villus" d="M{x + 2.5 + j * 3} 50 V37" />{/each}
      {/if}
      <path class="junction" d="M{x} 51 v9" />
    {/each}
    <path class="basal" d="M0 187 H320" />
    <rect class="connective" y="189" width="320" height="31" />
    <rect class="capillary" x="60" y="196" width="150" height="16" rx="8" />
    {#each [82, 112, 142, 186] as x (x)}<ellipse
        class="red"
        cx={x}
        cy="204"
        rx="9"
        ry="5.5"
      />{/each}
  {/if}

  {#each marks ? SECTION_MARKS[figure] : [] as [x, y], i (i)}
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
    /* Fargene i et snitt er de samme i lyst og mørkt tema. */
    --he-lumen: var(--neutral-0);
    --he-edge: var(--magenta-400);
  }

  .lumen {
    fill: var(--he-lumen);
  }

  .connective {
    fill: var(--magenta-50);
  }

  .cell {
    fill: var(--magenta-100);
    stroke: var(--he-edge);
    stroke-width: 1;
  }

  .cell.deep {
    fill: var(--magenta-200);
  }

  .cell.light {
    fill: var(--magenta-50);
  }

  .edge {
    stroke: var(--he-edge);
    stroke-width: 1;
  }

  .nucleus {
    fill: var(--violet-600);
  }

  .nucleolus {
    fill: var(--violet-900);
  }

  .endothelium {
    stroke: var(--violet-400);
    stroke-width: 3;
  }

  .band {
    stroke: var(--magenta-400);
    stroke-width: 3;
    opacity: 0.55;
  }

  .red {
    fill: var(--red-300);
    stroke: var(--red-400);
    stroke-width: 1;
  }

  .pale {
    fill: var(--red-100);
  }

  .platelet {
    fill: var(--violet-300);
    stroke: var(--violet-500);
    stroke-width: 1;
  }

  .capillary,
  .tuft {
    fill: var(--he-lumen);
    stroke: var(--violet-400);
    stroke-width: 2;
  }

  .capsule {
    stroke: var(--he-edge);
    stroke-width: 3;
  }

  .rim {
    fill: var(--he-lumen);
    stroke: var(--magenta-300);
    stroke-width: 3;
  }

  .mucus {
    fill: var(--violet-50);
    stroke: var(--violet-300);
    stroke-width: 1;
  }

  .villus {
    stroke: var(--he-edge);
    stroke-width: 1.6;
  }

  .junction {
    stroke: var(--red-600);
    stroke-width: 4;
  }

  .basal {
    stroke: var(--violet-400);
    stroke-width: 3;
  }

  .mark {
    fill: var(--c-action);
    stroke: var(--he-lumen);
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
