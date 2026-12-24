<!--
  Forenklede tegninger til «Vev», i fargene fra hematoksylin og eosin: kjernene er fiolette og
  cytoplasma rosa. De er tegnet for siden og ikke etter et bestemt bilde. Tallene følger
  rekkefølgen i `lookFor` i content/tissue/ (tests/tissue.test.ts sjekker antallet). Navnene står
  aldri i tegningen, så den kan brukes i øvingen (`marks={false}`).
-->
<script lang="ts" module>
  import type { TissueFigureName } from '../schema'

  type Mark = readonly [x: number, y: number]

  /** Der tallene står, per figur. */
  export const TISSUE_MARKS: Readonly<Record<TissueFigureName, readonly Mark[]>> = {
    'simple-squamous': [
      [100, 78],
      [154, 98],
      [260, 142],
    ],
    'stratified-squamous': [
      [30, 38],
      [30, 82],
      [30, 144],
      [292, 184],
    ],
    'stratified-squamous-keratinized': [
      [30, 34],
      [30, 98],
      [30, 146],
      [160, 176],
    ],
    'simple-cuboidal': [
      [98, 194],
      [98, 110],
      [238, 180],
    ],
    'stratified-cuboidal': [
      [160, 58],
      [160, 22],
      [160, 110],
    ],
    'simple-columnar': [
      [74, 36],
      [172, 36],
      [28, 136],
      [292, 184],
    ],
    pseudostratified: [
      [66, 20],
      [202, 24],
      [22, 128],
      [292, 188],
    ],
    transitional: [
      [84, 26],
      [84, 182],
      [240, 84],
    ],
    'apical-surface': [
      [58, 34],
      [160, 24],
      [262, 34],
    ],
    'cell-junctions': [
      [196, 56],
      [196, 86],
      [206, 118],
      [190, 150],
      [90, 200],
    ],
  }
</script>

<script lang="ts">
  interface Props {
    figure: TissueFigureName
    label: string
    /** Vis tallene som viser til «Se etter». */
    marks?: boolean
  }

  let { figure, label, marks = true }: Props = $props()

  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  interface Row {
    /** Øverste og nederste kant. */
    top: number
    bottom: number
    /** Bredden på cellene, og hvor langt raden er skjøvet mot venstre. */
    width: number
    shift: number
    /** Halvaksene til kjernen, eller null for celler uten kjerne. */
    nucleus: readonly [rx: number, ry: number] | null
  }

  /** Flerlaget plateepitel, ovenfra og ned: flate celler øverst, høye og smale nederst. */
  const LOWER: readonly Row[] = [
    { top: 84, bottom: 102, width: 42, shift: 14, nucleus: [8, 4] },
    { top: 102, bottom: 123, width: 32, shift: 22, nucleus: [7, 6] },
    { top: 123, bottom: 146, width: 28, shift: 8, nucleus: [7, 7] },
    { top: 146, bottom: 172, width: 20, shift: 0, nucleus: [6.5, 8] },
  ]
  const MOIST: readonly Row[] = [
    { top: 28, bottom: 38, width: 72, shift: 30, nucleus: [10, 2] },
    { top: 38, bottom: 50, width: 64, shift: 8, nucleus: [10, 2.4] },
    { top: 50, bottom: 66, width: 56, shift: 36, nucleus: [9, 3] },
    { top: 66, bottom: 84, width: 48, shift: 4, nucleus: [8, 3.6] },
    ...LOWER,
  ]
  const HORNY: readonly Row[] = [
    { top: 60, bottom: 71, width: 60, shift: 36, nucleus: [9, 2.4] },
    { top: 71, bottom: 84, width: 52, shift: 4, nucleus: [8, 3.2] },
    ...LOWER,
  ]
  const cellsIn = (row: Row, from = 0, to = 320) => {
    const out: { x: number; w: number }[] = []
    for (let x = from - row.shift; x < to; x += row.width) {
      const left = Math.max(x, from)
      const right = Math.min(x + row.width, to)
      if (right > left) out.push({ x: left, w: right - left })
    }
    return out
  }

  /** Et tverrsnitt av et rør: strekene mellom cellene, og kjernene i en ring. */
  const spokes = (cx: number, cy: number, inner: number, outer: number, n: number, turn = 0) =>
    range(n).map((i) => {
      const a = ((i + turn) / n) * 2 * Math.PI
      const [c, s] = [Math.cos(a), Math.sin(a)]
      return { x1: cx + inner * c, y1: cy + inner * s, x2: cx + outer * c, y2: cy + outer * s }
    })
  const ring = (cx: number, cy: number, r: number, n: number, turn = 0.5) =>
    range(n).map((i) => {
      const a = ((i + turn) / n) * 2 * Math.PI
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
    })

  /** Pseudolagdelt: kjernene står i ulik høyde. */
  const NUCLEI_Y = [128, 104, 140, 92, 120, 136, 98, 126, 108, 138, 96, 130]
</script>

{#snippet connective(y: number)}
  <rect class="connective" x="0" {y} width="320" height={220 - y} />
  {#each range(7) as i (i)}
    <path
      class="fibre"
      d="M{i * 50 - 10} {y + 16 + (i % 3) * 9} q20 -8 40 0 t40 0"
      visibility={y + 34 < 220 ? 'visible' : 'hidden'}
    />
  {/each}
{/snippet}

{#snippet rows(list: readonly Row[], from = 0, to = 320)}
  {#each list as row (row.top)}
    {#each cellsIn(row, from, to) as cell (cell.x)}
      <rect
        class="cell"
        x={cell.x}
        y={row.top}
        width={cell.w}
        height={row.bottom - row.top}
        rx="3"
      />
      {#if row.nucleus && cell.w > row.nucleus[0] * 2 + 2}
        <ellipse
          class="nucleus"
          cx={cell.x + cell.w / 2}
          cy={(row.top + row.bottom) / 2}
          rx={row.nucleus[0]}
          ry={row.nucleus[1]}
        />
      {/if}
    {/each}
  {/each}
{/snippet}

<svg class="figure" viewBox="0 0 320 220" role="img" aria-label={label}>
  <rect class="lumen" width="320" height="220" />

  {#if figure === 'simple-squamous'}
    {@render connective(124)}
    {#each range(4) as i (i)}
      {@const x = i * 107 - 60}
      <path
        class="cell"
        d="M{x} 121 V114 C{x + 26} 114 {x + 32} 98 {x + 53} 98 S{x + 80} 114 {x + 107} 114 V121 Z"
      />
      <ellipse class="nucleus" cx={x + 53} cy="110" rx="17" ry="6" />
    {/each}
    <path class="basal" d="M0 124 H320" />
  {:else if figure === 'stratified-squamous'}
    {@render connective(172)}
    {@render rows(MOIST)}
    <path class="basal" d="M0 173 H320" />
  {:else if figure === 'stratified-squamous-keratinized'}
    {@render connective(172)}
    {@render rows(HORNY)}
    <!-- Hornlaget: flak uten kjerner, det øverste i ferd med å løsne. -->
    {#each range(5) as i (i)}
      <path
        class="keratin"
        d="M-10 {56 - i * 8} q40 {i % 2 ? 5 : -5} 85 0 t85 0 t85 0 t85 {i === 4 ? -8 : 0}"
      />
    {/each}
    <path class="connective" d="M118 173 C128 118 192 118 202 173 Z" />
    <path class="basal" d="M0 173 H118 C128 118 192 118 202 173 H320" />
    <circle class="vessel" cx="160" cy="152" r="7" />
  {:else if figure === 'simple-cuboidal'}
    <rect class="connective" width="320" height="220" />
    <!-- Proksimal tubulus: høye celler med børstesøm. -->
    <circle class="cell deep" cx="98" cy="110" r="74" />
    {#each spokes(98, 110, 34, 74, 11) as s, i (i)}<path
        class="edge"
        d="M{s.x1} {s.y1} L{s.x2} {s.y2}"
      />{/each}
    <circle class="lumen" cx="98" cy="110" r="34" />
    {#each spokes(98, 110, 25, 34, 72) as s, i (i)}<path
        class="hair"
        d="M{s.x1} {s.y1} L{s.x2} {s.y2}"
      />{/each}
    {#each ring(98, 110, 54, 11) as n, i (i)}<circle
        class="nucleus"
        cx={n.x}
        cy={n.y}
        r="9"
      />{/each}
    <circle class="basal" cx="98" cy="110" r="75" />
    <!-- Distal tubulus: lavere og lysere celler, åpent lumen. -->
    <circle class="cell light" cx="238" cy="110" r="60" />
    {#each spokes(238, 110, 37, 60, 14) as s, i (i)}<path
        class="edge"
        d="M{s.x1} {s.y1} L{s.x2} {s.y2}"
      />{/each}
    <circle class="lumen edge" cx="238" cy="110" r="37" />
    {#each ring(238, 110, 48, 14) as n, i (i)}<circle
        class="nucleus"
        cx={n.x}
        cy={n.y}
        r="7"
      />{/each}
    <circle class="basal" cx="238" cy="110" r="61" />
  {:else if figure === 'stratified-cuboidal'}
    <rect class="connective" width="320" height="220" />
    <circle class="cell" cx="160" cy="110" r="100" />
    {#each spokes(160, 110, 70, 100, 24, 0.5) as s, i (i)}<path
        class="edge"
        d="M{s.x1} {s.y1} L{s.x2} {s.y2}"
      />{/each}
    <circle class="cell" cx="160" cy="110" r="70" />
    {#each spokes(160, 110, 38, 70, 17) as s, i (i)}<path
        class="edge"
        d="M{s.x1} {s.y1} L{s.x2} {s.y2}"
      />{/each}
    <circle class="lumen edge" cx="160" cy="110" r="38" />
    {#each ring(160, 110, 85, 24, 0) as n, i (i)}<circle
        class="nucleus"
        cx={n.x}
        cy={n.y}
        r="8"
      />{/each}
    {#each ring(160, 110, 55, 17) as n, i (i)}<circle
        class="nucleus"
        cx={n.x}
        cy={n.y}
        r="7.5"
      />{/each}
    <circle class="basal" cx="160" cy="110" r="101" />
  {:else if figure === 'simple-columnar'}
    {@render connective(172)}
    <!-- Cellene ligger tett: ingen åpne rom rundt de smale begercellene. -->
    <rect class="cell" y="62" width="320" height="110" />
    {#each range(13) as i (i)}
      {@const x = i * 25 - 3}
      {#if i === 6 || i === 10}
        <path
          class="cell"
          d="M{x + 8} 172 V136 C{x} 118 {x - 3} 78 {x + 2} 62 H{x + 23} C{x + 28} 78 {x +
            25} 118 {x + 17} 136 V172 Z"
        />
        <path
          class="mucus"
          d="M{x + 6} 124 C{x} 108 {x - 1} 78 {x + 4} 62 H{x + 21} C{x + 26} 78 {x + 25} 108 {x +
            19} 124 Z"
        />
        <ellipse class="nucleus" cx={x + 12.5} cy="146" rx="4" ry="9" />
      {:else}
        <rect class="cell" {x} y="62" width="25" height="110" rx="2" />
        <ellipse class="nucleus" cx={x + 12.5} cy="136" rx="6.5" ry="14" />
        {#each range(8) as j (j)}<path class="hair" d="M{x + 2 + j * 3} 62 V52" />{/each}
      {/if}
    {/each}
    <path class="basal" d="M0 173 H320" />
  {:else if figure === 'pseudostratified'}
    {@render connective(172)}
    <rect class="cell" y="56" width="320" height="116" />
    {#each range(12) as i (i)}
      {@const x = i * 28 - 8}
      {#if i === 3 || i === 7}
        <path
          class="cell"
          d="M{x + 9} 172 V132 C{x} 112 {x - 2} 72 {x + 3} 56 H{x + 25} C{x + 30} 72 {x +
            28} 112 {x + 19} 132 V172 Z"
        />
        <path
          class="mucus"
          d="M{x + 7} 118 C{x} 100 {x} 72 {x + 5} 56 H{x + 23} C{x + 28} 72 {x + 28} 100 {x +
            21} 118 Z"
        />
        <ellipse class="nucleus" cx={x + 14} cy="142" rx="4.5" ry="9" />
      {:else}
        <path class="cell" d="M{x + 4} 172 L{x} 56 H{x + 28} L{x + 24} 172 Z" />
        <ellipse class="nucleus" cx={x + 14} cy={NUCLEI_Y[i]} rx="6" ry="12" />
        {#each range(5) as j (j)}
          <path class="cilium" d="M{x + 4 + j * 5} 56 q-1 -12 5 -22" />
        {/each}
      {/if}
      <!-- Lav basalcelle mellom to høye: sitter på basalmembranen, men når ikke lumen. -->
      {#if i % 2 === 0}
        <path class="cell" d="M{x + 18} 172 Q{x + 28} 134 {x + 38} 172 Z" />
        <circle class="nucleus" cx={x + 28} cy="163" r="5" />
      {/if}
    {/each}
    <path class="basal" d="M0 173 H320" />
  {:else if figure === 'transitional'}
    {@render connective(172)}
    <!-- Slapt til venstre, strukket til høyre. -->
    {@render rows(
      [
        { top: 78, bottom: 102, width: 27, shift: 12, nucleus: [7, 7] },
        { top: 102, bottom: 125, width: 25, shift: 4, nucleus: [7, 7] },
        { top: 125, bottom: 148, width: 23, shift: 14, nucleus: [6.5, 6.5] },
        { top: 148, bottom: 172, width: 18, shift: 0, nucleus: [5.5, 7] },
      ],
      0,
      152,
    )}
    {#each range(4) as i (i)}
      <path
        class="cell deep"
        d="M{i * 38} 82 V62 Q{i * 38 + 19} 26 {i * 38 + 38} 62 V82 Q{i * 38 + 19} 74 {i * 38} 82 Z"
      />
      <ellipse class="nucleus" cx={i * 38 + 19} cy="62" rx="8" ry="7" />
    {/each}
    {@render rows(
      [
        { top: 140, bottom: 156, width: 38, shift: 10, nucleus: [8, 3.6] },
        { top: 156, bottom: 172, width: 30, shift: 0, nucleus: [7, 4] },
      ],
      168,
      320,
    )}
    {#each range(2) as i (i)}
      <path
        class="cell deep"
        d="M{168 + i * 76} 142 V130 Q{206 + i * 76} 114 {244 + i * 76} 130 V142 Z"
      />
      <ellipse class="nucleus" cx={206 + i * 76} cy="131" rx="13" ry="4" />
    {/each}
    <path class="basal" d="M0 173 H152 M168 173 H320" />
    <rect class="lumen" x="152" width="16" height="220" />
  {:else if figure === 'apical-surface'}
    {#each [18, 120, 222] as x (x)}
      <rect class="cell" {x} y="120" width="80" height="90" rx="4" />
      <ellipse class="nucleus" cx={x + 40} cy="172" rx="14" ry="17" />
    {/each}
    {#each range(11) as i (i)}
      <rect class="cell" x={20 + i * 7} y="96" width="5" height="26" rx="2.5" />
      <path class="actin" d="M{22.5 + i * 7} 99 V130" />
    {/each}
    {#each range(6) as i (i)}
      <path
        class="stereo"
        d="M{128 + i * 13} 120 C{124 + i * 13} 92 {136 + i * 13} 74 {130 + i * 12} 48"
      />
      <path
        class="actin"
        d="M{128 + i * 13} 128 V120 C{124 + i * 13} 92 {136 + i * 13} 74 {130 + i * 12} 50"
      />
    {/each}
    {#each range(6) as i (i)}
      <path
        class="cilium thick"
        d="M{230 + i * 13} 120 C{230 + i * 13} 92 {234 + i * 13} 78 {248 + i * 12} 66"
      />
      <path class="tubule" d="M{230 + i * 13} 130 V120" />
    {/each}
  {:else if figure === 'cell-junctions'}
    {@render connective(188)}
    <path class="cell" d="M28 186 V40 H156 V186 Z" />
    <path class="cell" d="M164 186 V40 H292 V186 Z" />
    {#each [28, 164] as x (x)}
      {#each range(12) as i (i)}<path class="hair" d="M{x + 6 + i * 10.5} 40 V30" />{/each}
    {/each}
    <ellipse class="nucleus" cx="74" cy="112" rx="21" ry="27" />
    <ellipse class="nucleus" cx="252" cy="112" rx="21" ry="27" />
    <!-- Mellom cellene, ovenfra: tight junction, adherensbelte, desmosom og neksus. -->
    {#each [50, 56, 62] as y (y)}<path class="seal" d="M154 {y} H166" />{/each}
    <path class="plate actin-plate" d="M153 78 V94 M167 78 V94" />
    <path class="actin" d="M151 82 H128 M151 90 H128 M169 82 H184 M169 90 H184" />
    <path class="plate" d="M153 108 V128 M167 108 V128" />
    <path
      class="filament"
      d="M151 111 q-14 -8 -30 -4 M151 118 H118 M151 125 q-14 8 -30 4 M169 111 q10 -8 22 -8 M169 118 H192 M169 125 q10 8 22 8"
    />
    {#each [145, 151, 157] as y (y)}<path class="pore" d="M153 {y} H167" />{/each}
    <!-- Mot basallamina: hemidesmosomer. -->
    {#each [60, 120, 200, 256] as x (x)}
      <path class="plate" d="M{x - 9} 185 H{x + 9}" />
      <path
        class="filament"
        d="M{x - 5} 183 q-3 -14 -10 -20 M{x} 183 V160 M{x + 5} 183 q3 -14 10 -20"
      />
    {/each}
    <path class="basal" d="M0 190 H320" />
  {/if}

  {#if marks}
    {#each TISSUE_MARKS[figure] as [x, y], i (i)}
      <circle class="mark" cx={x} cy={y} r="10" />
      <text class="number" {x} y={y + 4}>{i + 1}</text>
    {/each}
  {/if}
</svg>

<style>
  .figure {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-md);
    /* Fargene i et snitt er de samme i lyst og mørkt tema. */
    --he-lumen: var(--neutral-0);
    --he-connective: var(--magenta-50);
    --he-cell: var(--magenta-100);
    --he-deep: var(--magenta-200);
    --he-edge: var(--magenta-400);
    --he-nucleus: var(--violet-600);
  }

  .lumen {
    fill: var(--he-lumen);
  }

  .connective {
    fill: var(--he-connective);
  }

  .fibre {
    fill: none;
    stroke: var(--he-deep);
    stroke-width: 2;
  }

  .cell {
    fill: var(--he-cell);
    stroke: var(--he-edge);
    stroke-width: 1;
  }

  .cell.deep {
    fill: var(--he-deep);
  }

  .cell.light {
    fill: var(--he-connective);
  }

  .edge,
  .hair {
    stroke: var(--he-edge);
    stroke-width: 1;
  }

  .nucleus {
    fill: var(--he-nucleus);
  }

  .mucus {
    fill: var(--violet-50);
    stroke: var(--violet-300);
    stroke-width: 1;
  }

  .basal {
    fill: none;
    stroke: var(--violet-400);
    stroke-width: 3;
  }

  .keratin {
    fill: none;
    stroke: var(--magenta-300);
    stroke-width: 6;
  }

  .vessel {
    fill: var(--red-300);
    stroke: var(--red-600);
    stroke-width: 1.5;
  }

  .cilium,
  .stereo,
  .actin,
  .tubule,
  .filament,
  .seal,
  .plate,
  .pore {
    fill: none;
    stroke-linecap: round;
  }

  .cilium {
    stroke: var(--he-edge);
    stroke-width: 1.3;
  }

  .cilium.thick {
    stroke: var(--green-500);
    stroke-width: 3;
  }

  .stereo {
    stroke: var(--he-deep);
    stroke-width: 6;
  }

  .actin {
    stroke: var(--primary-600);
    stroke-width: 1.4;
  }

  .tubule {
    stroke: var(--green-700);
    stroke-width: 4;
  }

  .filament {
    stroke: var(--amber-600);
    stroke-width: 1.6;
  }

  .seal {
    stroke: var(--red-600);
    stroke-width: 3;
  }

  .plate {
    stroke: var(--amber-700);
    stroke-width: 4;
  }

  .actin-plate {
    stroke: var(--primary-700);
  }

  .pore {
    stroke: var(--green-600);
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
