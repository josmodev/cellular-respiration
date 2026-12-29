<!--
  Tegningene til eksamensøvingen: vevene og elektronmikroskopbildene det spørres mest om. De er
  forenklede, tegnet for appen og ikke etter et bestemt bilde. Tallene følger rekkefølgen i
  `labels` i content/exam/tasks/histology.yaml. Navnene står aldri i tegningen.
-->
<script lang="ts" module>
  import type { ExamFigureName } from '../schema'

  /** Hvor tallet står, og eventuelt punktet det peker på. */
  type Mark = readonly [x: number, y: number, toX?: number, toY?: number]

  export const EXAM_MARKS: Readonly<Record<ExamFigureName, readonly Mark[]>> = {
    osteon: [
      [112, 110],
      [240, 82, 180, 92],
      [240, 140, 193, 118],
      [240, 200, 170, 168],
    ],
    'bone-remodelling': [
      [24, 62, 56, 88],
      [214, 66, 214, 92],
      [122, 178, 146, 158],
      [250, 22, 270, 32],
    ],
    cartilage: [
      [24, 20],
      [120, 88, 122, 72],
      [142, 150, 106, 134],
      [286, 172],
    ],
    'nerve-em': [
      [92, 104],
      [40, 30, 52, 58],
      [190, 204, 160, 184],
      [306, 24, 260, 50],
    ],
    'gland-acini': [
      [140, 34, 80, 42],
      [160, 78, 198, 60],
      [106, 196, 150, 188],
    ],
    'cardiac-muscle': [
      [112, 66],
      [58, 36],
      [196, 110],
    ],
    'smooth-muscle': [[160, 110]],
    sarcomere: [
      [70, 18],
      [160, 128],
      [18, 14, 32, 108],
      [300, 206, 276, 205],
    ],
    'secretory-cell': [
      [156, 168],
      [20, 60, 60, 124],
      [106, 88, 134, 94],
      [292, 30, 210, 36],
      [300, 128, 246, 108],
    ],
    'airway-wall': [
      [30, 44],
      [30, 96],
      [186, 134, 214, 122],
      [30, 180],
    ],
    'oesophagus-wall': [
      [28, 30],
      [28, 100],
      [28, 134],
      [196, 202, 222, 188],
    ],
    'absorptive-cell': [
      [160, 26],
      [74, 62, 104, 60],
      [74, 112, 99, 98],
      [216, 118, 190, 98],
      [160, 206],
    ],
  }
</script>

<script lang="ts">
  interface Props {
    figure: ExamFigureName
    label: string
    /** Vis tallene. Slås av når tallene ikke hører til oppgaven. */
    marks?: boolean
  }

  let { figure, label, marks = true }: Props = $props()

  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  const ring = (cx: number, cy: number, r: number, n: number, turn = 0) =>
    range(n).map((i) => {
      const a = ((i + turn) / n) * 2 * Math.PI
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), a: (a * 180) / Math.PI }
    })
  const EM: readonly ExamFigureName[] = [
    'nerve-em',
    'sarcomere',
    'secretory-cell',
    'absorptive-cell',
  ]

  const LAMELLAE = [30, 44, 58, 72, 86, 100]
  /** Muskelfibrene i hjertet: overkanten av hver, med de tykke strekene der cellene møtes. */
  const FIBRES = [
    { y: 14, discs: [112, 262] },
    { y: 66, discs: [40, 196] },
    { y: 118, discs: [120, 270] },
    { y: 170, discs: [60, 214] },
  ]
  /** De glatte muskelcellene: midten. Radene er forskjøvet, så spissene ligger mellom hverandre. */
  const SPINDLES = range(8).flatMap((row) =>
    range(4).map((i) => ({ x: i * 128 + (row % 2) * 64 - 32, y: row * 29 + 9 })),
  )
  /** Et punkt på kanten av flat sekk nummer `i`, fra bunnen (t = 0) til toppen (t = 1). */
  const onSheet = (i: number, t: number) => {
    const u = 1 - t
    const at = (a: number, b: number, c: number, d: number) =>
      u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
    return {
      x: at(48 + i * 7, 40 + i * 7, 48 + i * 7, 64 + i * 5) - 1,
      y: at(198 - i * 4, 160, 120, 96),
    }
  }
  const GRANULES = [
    [92, 30],
    [118, 22],
    [150, 26],
    [180, 22],
    [206, 34],
    [104, 48],
    [156, 48],
    [186, 46],
    [216, 56],
  ] as const
</script>

{#snippet nucleusEm(cx: number, cy: number, rx: number, ry: number)}
  <ellipse class="em-pale em-line" {cx} {cy} {rx} {ry} />
  <ellipse class="chromatin" {cx} {cy} rx={rx - 4} ry={ry - 4} />
  <circle class="em-dark" cx={cx + rx * 0.3} cy={cy - ry * 0.1} r={Math.min(rx, ry) * 0.24} />
{/snippet}

{#snippet mitochondrion(cx: number, cy: number, turn = 0)}
  <g transform="translate({cx} {cy}) rotate({turn})">
    <ellipse class="em-grey em-line" rx="17" ry="9" />
    {#each [-9, -3, 3, 9] as x (x)}<path class="em-thin" d="M{x} -7 V{x % 2 ? 5 : 3}" />{/each}
  </g>
{/snippet}

{#snippet acinus(cx: number, cy: number, r: number, mucous: boolean)}
  <circle class={mucous ? 'mucus' : 'serous'} {cx} {cy} {r} />
  {#each ring(cx, cy, r, 8) as p, i (i)}<path class="edge" d="M{cx} {cy} L{p.x} {p.y}" />{/each}
  {#if !mucous}
    {#each [...ring(cx, cy, r * 0.32, 14), ...ring(cx, cy, r * 0.42, 18, 0.4)] as p, i (i)}
      <circle class="granule" cx={p.x} cy={p.y} r="1.8" />
    {/each}
  {/if}
  <circle class="lumen" {cx} {cy} r={mucous ? 9 : 4} />
  {#each ring(cx, cy, mucous ? r - 4 : r * 0.7, 8, 0.5) as p, i (i)}
    <ellipse
      class="nucleus"
      cx={p.x}
      cy={p.y}
      rx={mucous ? 2.6 : 5.5}
      ry={mucous ? 8 : 5.5}
      transform="rotate({p.a} {p.x} {p.y})"
    />
  {/each}
{/snippet}

<svg
  class="figure"
  class:em={EM.includes(figure)}
  viewBox="0 0 320 220"
  role="img"
  aria-label={label}
>
  <rect class="ground" width="320" height="220" />

  {#if figure === 'osteon'}
    <rect class="bone" width="320" height="220" />
    {#each [{ x: 330, y: 20 }, { x: 330, y: 214 }] as other, k (k)}
      {#each LAMELLAE as r (r)}
        <circle class="lamella" cx={other.x} cy={other.y} {r} />
      {/each}
      {#each ring(other.x, other.y, 65, 14) as p, i (i)}
        <ellipse
          class="lacuna"
          cx={p.x}
          cy={p.y}
          rx="3"
          ry="7"
          transform="rotate({p.a} {p.x} {p.y})"
        />
      {/each}
    {/each}
    <circle class="bone" cx="112" cy="110" r="107" />
    {#each LAMELLAE as r (r)}<circle class="lamella" cx="112" cy="110" {r} />{/each}
    {#each [{ r: 37, n: 7 }, { r: 65, n: 11 }, { r: 93, n: 15 }] as row, k (row.r)}
      {#each ring(112, 110, row.r, row.n, k * 0.25) as p, i (i)}
        <g transform="translate({p.x} {p.y}) rotate({p.a})">
          {#each [-6, -3, 0, 3, 6] as y (y)}<path
              class="canal"
              d="M-13 {y * 1.3} L0 {y} L13 {y * 1.3}"
            />{/each}
          <ellipse class="lacuna" rx="3.6" ry="8" />
        </g>
      {/each}
    {/each}
    <circle class="ground" cx="112" cy="110" r="22" />
    <circle class="vessel" cx="104" cy="98" r="6" />
    <circle class="vessel" cx="124" cy="120" r="5" />
  {:else if figure === 'bone-remodelling'}
    <rect class="connective" width="320" height="220" />
    {#each range(6) as i (i)}<path
        class="fibre"
        d="M{i * 60 - 20} {18 + (i % 3) * 14} q20 -8 40 0 t40 0"
      />{/each}
    <path class="bone" d="M0 112 H44 C52 140 132 140 142 112 H320 V220 H0 Z" />
    {#each [146, 172, 198] as y (y)}<path class="lamella" d="M0 {y} H320" />{/each}
    {#each [[36, 160], [96, 186], [150, 156], [214, 184], [276, 154]] as [x, y] (x)}
      <ellipse class="ground" cx={x} cy={y} rx="13" ry="7" />
      <ellipse class="nucleus" cx={x} cy={y} rx="7" ry="4" />
    {/each}
    <!-- Én stor celle med mange kjerner, i en fordypning. -->
    <path
      class="cell deep"
      d="M44 110 C36 60 64 46 94 48 C130 48 150 66 142 110 C128 132 58 132 44 110 Z"
    />
    {#each range(9) as i (i)}<path
        class="edge"
        d="M{54 + i * 10} {124 + (i > 1 && i < 7 ? 5 : 0)} v-8"
      />{/each}
    {#each [[62, 78], [70, 98], [84, 60], [92, 92], [110, 62], [116, 96], [126, 78]] as [x, y] (x)}
      <circle class="nucleus" cx={x} cy={y} r="6.5" />
    {/each}
    <!-- Ett lag celler, tett i tett på overflaten. -->
    {#each range(9) as i (i)}
      <rect class="osteoblast" x={150 + i * 19} y="86" width="18" height="26" rx="4" />
      <circle class="nucleus" cx={159 + i * 19} cy="94" r="5" />
    {/each}
    <circle class="ground vessel-wall" cx="286" cy="42" r="20" />
    {#each ring(286, 42, 20, 4, 0.5) as p, i (i)}
      <ellipse
        class="nucleus"
        cx={p.x}
        cy={p.y}
        rx="2.4"
        ry="7"
        transform="rotate({p.a} {p.x} {p.y})"
      />
    {/each}
    <circle class="vessel" cx="283" cy="45" r="6" />
  {:else if figure === 'cartilage'}
    <rect class="matrix" width="320" height="220" />
    <rect class="connective" width="320" height="50" />
    {#each range(5) as j (j)}
      <path class="fibre" d="M0 {8 + j * 10} q40 -5 80 0 t80 0 t80 0 t80 0" />
      {#each range(4) as i (i)}
        <ellipse
          class="nucleus"
          cx={i * 84 + 44 + (j % 2) * 38}
          cy={11 + j * 10}
          rx="10"
          ry="2.2"
        />
      {/each}
    {/each}
    {#each range(9) as i (i)}
      {@const x = i * 37 + 12}
      <ellipse class="cell light" cx={x} cy={62 + (i % 2) * 9} rx="13" ry="6" />
      <ellipse class="nucleus" cx={x} cy={62 + (i % 2) * 9} rx="6" ry="3" />
    {/each}
    {#each [{ x: 92, y: 122, n: 4 }, { x: 206, y: 118, n: 2 }, { x: 162, y: 180, n: 4 }, { x: 272, y: 126, n: 2 }, { x: 36, y: 184, n: 2 }] as group (group.x)}
      <ellipse class="territory" cx={group.x} cy={group.y} rx="34" ry={group.n > 2 ? 30 : 20} />
      {#each range(group.n) as i (i)}
        {@const x = group.x + (i % 2 ? 13 : -13)}
        {@const y = group.y + (group.n > 2 ? (i < 2 ? -12 : 12) : 0)}
        <circle class="ground" cx={x} cy={y} r="11" />
        <circle class="cell" cx={x} cy={y} r="8.5" />
        <circle class="nucleus" cx={x} cy={y} r="4" />
      {/each}
    {/each}
  {:else if figure === 'nerve-em'}
    {#each range(46) as i (i)}
      <circle class="em-dark" cx={(i * 83) % 320} cy={(i * 47) % 220} r="1.8" opacity="0.5" />
    {/each}
    <!-- Én celle rundt ett akson, med mange lag membran. -->
    <path
      class="em-cell em-line"
      d="M92 14 C156 14 180 60 172 110 C190 150 196 200 150 206 C96 212 6 196 8 104 C8 50 40 14 92 14 Z"
    />
    <circle class="em-darkest" cx="92" cy="104" r="68" />
    {#each [62, 58, 54] as r (r)}<circle class="em-lamella" cx="92" cy="104" {r} />{/each}
    <circle class="em-pale" cx="92" cy="104" r="49" />
    {#each range(20) as i (i)}
      <circle class="em-dark" cx={60 + ((i * 37) % 64)} cy={74 + ((i * 23) % 62)} r="1.3" />
    {/each}
    {@render mitochondrion(112, 130, 30)}
    {@render nucleusEm(150, 176, 30, 17)}
    <!-- Én celle rundt flere aksoner, med ett lag membran rundt hvert. -->
    <path
      class="em-cell em-line"
      d="M250 26 C304 26 312 80 306 116 C302 170 268 186 236 170 C196 152 192 80 206 52 C214 36 230 26 250 26 Z"
    />
    {#each [[252, 54, 17], [226, 80, 14], [280, 88, 16], [226, 116, 13], [284, 128, 13]] as [x, y, r] (`${x}${y}`)}
      <circle class="em-ground em-line" cx={x} cy={y} r={r + 3} />
      <circle class="em-pale em-line" cx={x} cy={y} {r} />
      <circle class="em-dark" cx={x + 3} cy={y + 2} r="1.5" />
      <circle class="em-dark" cx={x - 4} cy={y + 5} r="1.5" />
    {/each}
    {@render nucleusEm(254, 150, 21, 13)}
  {:else if figure === 'gland-acini'}
    <rect class="connective" width="320" height="220" />
    {#each range(8) as i (i)}<path
        class="fibre"
        d="M{i * 44 - 10} {(i * 61) % 210} q16 -8 32 0 t32 0"
      />{/each}
    {@render acinus(50, 46, 40, true)}
    {@render acinus(114, 98, 42, true)}
    {@render acinus(42, 132, 40, true)}
    {@render acinus(210, 48, 32, false)}
    {@render acinus(276, 46, 32, false)}
    {@render acinus(240, 110, 33, false)}
    {@render acinus(296, 128, 30, false)}
    {@render acinus(286, 192, 28, false)}
    <circle class="cell light" cx="160" cy="186" r="30" />
    {#each ring(160, 186, 30, 14) as p, i (i)}
      <path class="edge" d="M{160 + (p.x - 160) * 0.56} {186 + (p.y - 186) * 0.56} L{p.x} {p.y}" />
    {/each}
    <circle class="ground edge" cx="160" cy="186" r="17" />
    {#each ring(160, 186, 23.5, 14, 0.5) as p, i (i)}<circle
        class="nucleus"
        cx={p.x}
        cy={p.y}
        r="3.4"
      />{/each}
  {:else if figure === 'cardiac-muscle'}
    <rect class="connective" width="320" height="220" />
    <!-- Forgreninger mellom fibrene. -->
    {#each [[150, 40], [70, 92], [236, 92], [160, 144]] as [x, y] (x)}
      <path
        class="cell deep"
        d="M{x - 26} {y + 6} C{x - 4} {y + 8} {x} {y + 30} {x + 34} {y + 34} L{x + 58} {y +
          34} C{x + 30} {y + 26} {x + 24} {y + 4} {x + 8} {y} Z"
      />
    {/each}
    {#each FIBRES as fibre (fibre.y)}
      <rect class="cell deep" x="-4" y={fibre.y} width="328" height="40" rx="6" />
      {#each range(64) as i (i)}<path class="band" d="M{i * 5} {fibre.y + 2} v36" />{/each}
      {#each fibre.discs as x (x)}
        <path class="disc" d="M{x} {fibre.y} v10 h7 v12 h-7 v9 h5 v9" />
      {/each}
      {#each [(fibre.discs[0] + fibre.discs[1]) / 2, (fibre.discs[0] + fibre.discs[1]) / 2 - 154, (fibre.discs[0] + fibre.discs[1]) / 2 + 154] as x (x)}
        <ellipse class="halo" cx={x} cy={fibre.y + 20} rx="22" ry="8" />
        <ellipse class="nucleus" cx={x} cy={fibre.y + 20} rx="12" ry="6.5" />
      {/each}
    {/each}
  {:else if figure === 'smooth-muscle'}
    <rect class="connective" width="320" height="220" />
    {#each SPINDLES as cell (`${cell.x}-${cell.y}`)}
      <path
        class="cell deep"
        d="M{cell.x - 70} {cell.y} C{cell.x - 30} {cell.y - 17} {cell.x + 30} {cell.y -
          17} {cell.x + 70} {cell.y} C{cell.x + 30} {cell.y + 17} {cell.x - 30} {cell.y +
          17} {cell.x - 70} {cell.y} Z"
      />
      <ellipse class="nucleus" cx={cell.x} cy={cell.y} rx="19" ry="4.6" />
    {/each}
  {:else if figure === 'sarcomere'}
    {#each [34, 134] as top (top)}
      <rect class="em-cell" y={top} width="320" height="58" />
      {#each [-20, 160, 340] as x (x)}
        <rect class="em-grey" x={x - 50} y={top} width="100" height="58" />
        <rect class="em-soft" x={x - 14} y={top} width="28" height="58" />
        <path class="em-m" d="M{x} {top} v58" />
      {/each}
      {#each range(9) as j (j)}<path
          class="em-thin"
          d="M0 {top + 4 + j * 6.2} H320"
          opacity="0.55"
        />{/each}
      {#each [70, 250] as x (x)}<path
          class="em-z"
          d="M{x} {top} l2 7 l-4 7 l4 7 l-4 8 l4 7 l-4 8 l4 7 l-2 7"
        />{/each}
    {/each}
    {@render mitochondrion(34, 113)}
    {@render mitochondrion(204, 113)}
    {@render mitochondrion(284, 113)}
    {#each range(26) as i (i)}
      <circle
        class="em-darkest"
        cx={(i * 59) % 320}
        cy={i % 2 ? 103 + ((i * 7) % 20) : 205 + ((i * 5) % 11)}
        r="1.7"
      />
    {/each}
    <path class="em-bracket" d="M70 118 v10 H250 v-10" />
  {:else if figure === 'secretory-cell'}
    <path
      class="em-cell em-line"
      d="M70 6 H250 C266 60 292 120 284 206 C230 218 90 218 36 206 C28 120 54 60 70 6 Z"
    />
    <!-- Flate sekker med ribosomer. -->
    {#each range(6) as i (i)}
      <path
        class="em-line em-pale"
        d="M{48 + i * 7} {198 - i * 4} C{40 + i * 7} 160 {48 + i * 7} 120 {64 +
          i * 5} 96 l3 1 C{52 + i * 7} 122 {45 + i * 7} 160 {52 + i * 7} {197 - i * 4} Z"
      />
      {#each range(11) as j (j)}
        {@const dot = onSheet(i, (j + 0.5) / 11)}
        <circle class="em-darkest" cx={dot.x} cy={dot.y} r="1.2" />
      {/each}
    {/each}
    {@render nucleusEm(156, 168, 48, 32)}
    <!-- Stabelen av buede sekker nær toppen. -->
    {#each range(5) as i (i)}<path
        class="em-stack"
        d="M{126 + i * 2} {104 - i * 6} q34 {-20 + i * 2} {68 - i * 4} 0"
      />{/each}
    {#each [[120, 76], [134, 68], [190, 70], [202, 82], [206, 98]] as [x, y] (x)}
      <circle class="em-pale em-line" cx={x} cy={y} r="4.5" />
    {/each}
    {#each GRANULES as [x, y] (`${x}-${y}`)}
      <circle class="em-pale em-line" cx={x} cy={y} r="10" />
      <circle class="em-darkest" cx={x} cy={y} r="8" />
    {/each}
    {@render mitochondrion(240, 104, 70)}
    {@render mitochondrion(230, 146, 80)}
    {@render mitochondrion(258, 172, 75)}
  {:else if figure === 'airway-wall'}
    <rect class="connective" y="72" width="320" height="82" />
    {#each range(16) as i (i)}
      {@const x = i * 20}
      {#if i === 5 || i === 11}
        <path class="mucus" d="M{x} 72 V34 q10 -10 20 0 V72 Z" />
        <ellipse class="nucleus" cx={x + 10} cy="64" rx="4" ry="5" />
      {:else}
        <rect class="cell" {x} y="32" width="20" height="40" />
        <ellipse class="nucleus" cx={x + 10} cy={[44, 60, 52, 64, 48][i % 5]} rx="4" ry="7" />
        {#each range(6) as j (j)}<path
            class="cilium"
            d="M{x + 2 + j * 3.2} 32 q2 -7 1 -14"
          />{/each}
      {/if}
    {/each}
    <path class="basal" d="M0 73 H320" />
    {#each range(7) as i (i)}<path
        class="fibre"
        d="M{i * 50 - 10} {86 + (i % 3) * 9} q20 -7 40 0 t40 0"
      />{/each}
    {#each range(6) as i (i)}<ellipse
        class="nucleus"
        cx={i * 30 + 52}
        cy={84 + (i % 2) * 22}
        rx="6"
        ry="2"
      />{/each}
    {@render acinus(228, 118, 26, true)}
    {@render acinus(276, 112, 22, true)}
    <path class="edge duct" d="M256 104 C250 92 252 84 252 74" />
    <rect class="matrix" y="154" width="320" height="66" />
    <rect class="perichondrium" y="150" width="320" height="8" />
    {#each [[64, 184], [130, 200], [186, 180], [250, 200], [296, 180]] as [x, y] (x)}
      {#each [-9, 9] as dx (dx)}
        <circle class="ground" cx={x + dx} cy={y} r="8" />
        <circle class="cell" cx={x + dx} cy={y} r="6" />
        <circle class="nucleus" cx={x + dx} cy={y} r="3" />
      {/each}
    {/each}
  {:else if figure === 'oesophagus-wall'}
    <rect class="connective" y="45" width="320" height="175" />
    <path
      class="cell"
      d="M0 8 H320 V72 C306 72 300 50 290 50 S274 74 250 74 S216 50 206 50 S190 74 166 74 S132 50 122 50 S106 74 82 74 S52 50 42 50 S18 74 0 74 Z"
    />
    {#each [16, 26, 37] as y, j (y)}
      {#each range(9 + j * 3) as i (i)}
        <ellipse
          class="nucleus"
          cx={i * (36 - j * 8) + 10 + j * 6}
          cy={y}
          rx={8 - j * 1.6}
          ry={1.8 + j * 0.8}
        />
      {/each}
      <path class="edge" fill="none" d="M0 {y + 5} H320" opacity="0.6" />
    {/each}
    {#each range(20) as i (i)}
      <ellipse
        class="nucleus"
        cx={i * 16 + 6}
        cy={48 + (i % 5 === 0 ? 14 : i % 5 === 4 ? 12 : i % 5 === 1 ? 10 : 0)}
        rx="3.2"
        ry="4.4"
      />
    {/each}
    {#each range(9) as i (i)}
      <path class="fibre" d="M{i * 40 - 10} {90 + (i % 3) * 8} q16 -6 32 0 t32 0" />
      <path class="fibre" d="M{i * 40 - 10} {156 + (i % 4) * 14} q16 -8 32 0 t32 0" />
    {/each}
    {#each range(3) as j (j)}
      {#each range(6) as i (i)}
        {@const x = i * 64 + (j % 2) * 32 - 10}
        <path class="cell deep" d="M{x - 34} {124 + j * 9} q34 -11 68 0 q-34 11 -68 0 Z" />
        <ellipse class="nucleus" cx={x} cy={124 + j * 9} rx="10" ry="2.4" />
      {/each}
    {/each}
    {@render acinus(232, 180, 25, true)}
    {@render acinus(278, 188, 24, true)}
    <circle class="ground vessel-wall" cx="110" cy="184" r="16" />
    <circle class="vessel" cx="108" cy="185" r="7" />
  {:else if figure === 'absorptive-cell'}
    <rect class="em-soft" y="188" width="320" height="32" />
    {#each [-52, 108, 268] as x (x)}
      <rect class="em-cell em-line" {x} y="44" width="157" height="140" />
      {#each range(17) as i (i)}
        <rect class="em-cell em-line" x={x + 5 + i * 9} y="12" width="5.5" height="33" rx="2.7" />
      {/each}
      <path class="em-web" d="M{x + 4} 50 h149" />
      {@render nucleusEm(x + 78, 150, 40, 24)}
      {@render mitochondrion(x + 34, 84, 80)}
      {@render mitochondrion(x + 78, 92, 85)}
      {@render mitochondrion(x + 122, 82, 95)}
    {/each}
    {#each [106.5, 266.5] as x (x)}
      <rect class="em-darkest" x={x - 4} y="50" width="8" height="20" rx="3" />
      <rect class="em-darkest" x={x - 8} y="90" width="6" height="14" rx="1" />
      <rect class="em-darkest" x={x + 2} y="90" width="6" height="14" rx="1" />
      <path class="em-pale" d="M{x - 1} 88 h2 v18 h-2 Z" />
    {/each}
    <path class="em-basal" d="M0 190 H320" />
  {/if}

  {#if marks}
    {#each EXAM_MARKS[figure] as [x, y, toX, toY], i (i)}
      {#if toX !== undefined && toY !== undefined}
        <path class="pointer" d="M{x} {y} L{toX} {toY}" />
        <circle class="mark" cx={toX} cy={toY} r="3" />
      {/if}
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
    --ground: var(--neutral-0);
    --edge: var(--magenta-400);
  }

  .figure.em {
    --ground: var(--neutral-300);
  }

  .ground,
  .lumen,
  .em-ground {
    fill: var(--ground);
  }

  .connective,
  .cell.light {
    fill: var(--magenta-50);
  }

  .cell {
    fill: var(--magenta-100);
    stroke: var(--edge);
    stroke-width: 1;
  }

  .cell.deep {
    fill: var(--magenta-200);
  }

  .serous {
    fill: var(--violet-200);
    stroke: var(--violet-400);
  }

  .osteoblast {
    fill: var(--violet-200);
    stroke: var(--violet-400);
    stroke-width: 1;
  }

  .granule {
    fill: var(--magenta-500);
  }

  .mucus {
    fill: var(--violet-50);
    stroke: var(--violet-300);
    stroke-width: 1;
  }

  .edge {
    stroke: var(--edge);
    stroke-width: 1;
  }

  .duct {
    fill: none;
    stroke-width: 5;
  }

  .nucleus {
    fill: var(--violet-600);
  }

  .fibre {
    fill: none;
    stroke: var(--magenta-200);
    stroke-width: 2.5;
  }

  .basal {
    stroke: var(--magenta-500);
    stroke-width: 2;
  }

  .cilium {
    fill: none;
    stroke: var(--edge);
    stroke-width: 1.2;
  }

  .bone {
    fill: var(--amber-100);
  }

  .lamella {
    fill: none;
    stroke: var(--amber-400);
    stroke-width: 1.4;
  }

  .canal {
    fill: none;
    stroke: var(--amber-700);
    stroke-width: 0.7;
  }

  .lacuna {
    fill: var(--amber-900);
  }

  .vessel {
    fill: var(--red-300);
  }

  .vessel-wall {
    stroke: var(--violet-400);
    stroke-width: 3;
  }

  .matrix {
    fill: var(--violet-100);
  }

  .territory {
    fill: var(--violet-200);
  }

  .perichondrium {
    fill: var(--magenta-300);
  }

  .band {
    stroke: var(--magenta-400);
    stroke-width: 1.4;
    opacity: 0.45;
  }

  .halo {
    fill: var(--magenta-100);
  }

  .disc {
    fill: none;
    stroke: var(--violet-900);
    stroke-width: 3;
  }

  .em-cell {
    fill: var(--neutral-200);
  }

  .em-soft {
    fill: var(--neutral-300);
  }

  .em-grey {
    fill: var(--neutral-400);
  }

  .em-pale {
    fill: var(--neutral-100);
  }

  .em-dark {
    fill: var(--neutral-600);
  }

  .em-darkest {
    fill: var(--neutral-800);
  }

  .em-line {
    stroke: var(--neutral-700);
    stroke-width: 1.4;
  }

  .em-thin {
    fill: none;
    stroke: var(--neutral-700);
    stroke-width: 1;
  }

  .em-lamella {
    fill: none;
    stroke: var(--neutral-500);
    stroke-width: 1;
  }

  .em-z {
    fill: none;
    stroke: var(--neutral-900);
    stroke-width: 3.5;
  }

  .em-m {
    stroke: var(--neutral-600);
    stroke-width: 2;
  }

  .em-bracket {
    fill: none;
    stroke: var(--c-action);
    stroke-width: 2;
  }

  .em-stack {
    fill: none;
    stroke: var(--neutral-700);
    stroke-width: 3;
  }

  .em-web {
    stroke: var(--neutral-500);
    stroke-width: 4;
  }

  .em-basal {
    stroke: var(--neutral-600);
    stroke-width: 3;
  }

  .chromatin {
    fill: none;
    stroke: var(--neutral-600);
    stroke-width: 5;
    stroke-dasharray: 30 12 18 9;
  }

  .mark {
    fill: var(--c-action);
    stroke: var(--neutral-0);
    stroke-width: 1.5;
  }

  .pointer {
    stroke: var(--c-action);
    stroke-width: 2.5;
  }

  .number {
    fill: var(--c-action-text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    text-anchor: middle;
  }
</style>
