<!--
  Naboene til cellen: nervecellen, muskelen, benvevet, fosteret, epitelet og cellen som deler seg.
  De står på plassene til stedene de hører til (content/exam/places.yaml), og våkner når
  forelesningen er åpen. Pynt: stedene selv er knappene.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  let { awake }: { awake: ReadonlySet<string> } = $props()

  const turn = (cx: number, cy: number, r: number, a: number) =>
    [cx + r * Math.cos(a), cy + r * Math.sin(a)].map(Math.round) as [number, number]
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  const dendrites = range(9).map((i) => {
    const a = i * 0.7 + 0.3
    const [x, y] = turn(9500, 2900, 1500 + (i % 3) * 260, a)
    const [p, q] = turn(9500, 2900, 820, a + 0.25)
    return { d: `M9500 2900Q${p} ${q} ${x} ${y}`, w: 120 - (i % 3) * 24 }
  })
  const myelin = [
    [9690, 4420, -28],
    [10180, 5250, -30],
    [10400, 6250, 2],
    [10190, 7250, 12],
    [10080, 8250, -2],
  ]
  const fibres = range(3).map((k) => {
    const y = 7150 + k * 560
    return {
      d: `M-3600 ${y}Q-400 ${y - 160} 3100 ${y}V${y + 470}Q-400 ${y + 310} -3600 ${y + 470}Z`,
      bands: range(44).map((i) => {
        const x = -3450 + i * 150
        const lift = -80 * (1 - ((x + 250) / 3350) ** 2)
        return { d: `M${x} ${Math.round(y + 40 + lift)}v390`, w: i % 2 ? 46 : 18 }
      }),
    }
  })
  const osteons = [
    [5300, 8000, 1],
    [7100, 8700, 0.8],
    [6900, 7250, 0.55],
  ].map(([x, y, scale]) => ({
    rings: [5, 4, 3, 2, 1].map((i) => ({ x, y, r: i * 190 * scale, deep: i % 2 === 0 })),
    cells: range(22).map((i) => ({
      at: turn(x, y, (i % 2 ? 475 : 760) * scale, i * 0.571),
      r: 34 * scale,
      deep: i % 2 === 1,
    })),
  }))
  const embryo = range(22).map((i) => turn(-6300, 1700, 1210, i * 0.2856))
  const inner = [
    [-6800, 1050],
    [-6500, 900],
    [-6180, 960],
    [-6650, 1290],
    [-6330, 1230],
    [-6040, 1240],
  ]
</script>

<g class="near" aria-hidden="true">
  <g class:awake={awake.has('place-nerve')}>
    {#each dendrites as arm (arm.d)}<path class="line" stroke-width={arm.w} d={arm.d} />{/each}
    <path
      class="body"
      d="M8800 2500Q9300 2050 9950 2300T10250 3300Q9900 3800 9250 3650T8800 2500Z"
    />
    <circle class="deep" cx="9520" cy="2900" r="300" />
    <path
      class="line"
      stroke-width="70"
      d="M9500 3600C9500 4800 10400 5200 10400 6400S9900 8600 10300 9900"
    />
    {#each myelin as [x, y, r] (y)}
      <rect
        class="deep"
        x={x - 150}
        y={y - 400}
        width="300"
        height="800"
        rx="150"
        transform="rotate({r} {x} {y})"
      />
    {/each}
  </g>
  <g class:awake={awake.has('place-muscle')}>
    {#each fibres as fibre (fibre.d)}
      <path class="body" d={fibre.d} />
      {#each fibre.bands as band (band.d)}
        <path class="line" stroke-width={band.w} d={band.d} />
      {/each}
    {/each}
  </g>
  <g class:awake={awake.has('place-bone')}>
    {#each osteons as osteon, i (i)}
      {#each osteon.rings as ring (ring.r)}
        <circle class={ring.deep ? 'deep' : 'body'} cx={ring.x} cy={ring.y} r={ring.r} />
      {/each}
      {#each osteon.cells as cell, j (j)}
        <circle class={cell.deep ? 'deep' : 'body'} cx={cell.at[0]} cy={cell.at[1]} r={cell.r} />
      {/each}
    {/each}
  </g>
  <g class:awake={awake.has('place-embryo')}>
    <circle class="body" cx="-6300" cy="1700" r="1350" />
    {#each embryo as [x, y] (x + y)}<circle class="deep" cx={x} cy={y} r="165" />{/each}
    {#each inner as [x, y] (x)}
      <circle class="deep" cx={x} cy={y} r="215" /><circle class="body" cx={x} cy={y} r="80" />
    {/each}
  </g>
  <g class:awake={awake.has('place-epithelium')}>
    {#each range(9) as i (i)}
      <g transform="rotate({i * 40} -6000 5700)">
        <path
          class={i % 2 ? 'body' : 'deep'}
          d="M-6060 5380L-6420 4350Q-6000 4150 -5580 4350L-5940 5380Z"
        />
        <circle class={i % 2 ? 'deep' : 'body'} cx="-6000" cy="4600" r="135" />
      </g>
    {/each}
  </g>
  <g class:awake={awake.has('place-cell-division')}>
    <path
      class="body"
      d="M8300 -1900C9300 -2300 9900 -1700 10200 -1500S11500 -2000 12000 -1300 11600 100 10700 -100 9900 -600 9500 -300 8000 300 7700 -500 7700 -1650 8300 -1900Z"
    />
    {#each range(5) as i (i)}
      <path
        class="line"
        stroke-width="90"
        d="M{8500 + i * 40} {-1400 + i * 190}l170 60M{11300 - i * 40} {-1300 + i * 170}l-170 60"
      />
      <path class="line" stroke-width="10" d="M8640 {-1340 + i * 190}L11160 {-1240 + i * 170}" />
    {/each}
  </g>
</g>

<style>
  .near > g {
    opacity: 0.55;
    transition: opacity 0.8s;
  }

  .near > .awake {
    opacity: 1;
  }

  .body {
    fill: var(--light-near);
  }

  .deep {
    fill: var(--light-near-deep);
  }

  .line {
    fill: none;
    stroke: var(--light-near-deep);
    stroke-linecap: round;
  }
</style>
