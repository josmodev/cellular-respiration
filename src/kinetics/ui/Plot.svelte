<!--
  Tegner en graf fra en PlotSpec (src/kinetics/plot.ts) som SVG.

  Grafen tegnes i virkelige piksler etter bredden den får, ikke skalert med viewBox. Da
  holder tall og tekst samme størrelse på telefon som på stor skjerm, og linjene blir
  skarpe. Rutenettet er tydelig nok til at verdier kan leses av som på et eksamensark.

  Props
    spec        hva som skal tegnes
    showGuides  vis hjelpelinjene som hører til løsningen
    readout     vis en avlesningslinje med verdiene for hver serie der man peker eller
                trykker (brukes på lekeplassen, aldri i en oppgave). Med tastatur flyttes
                avlesningen med piltastene når grafen har fokus.
    compact     lavere graf, for smal skjerm der grafen står fast over svarfeltene

  Farge er aldri eneste kjennetegn: seriene har ulik markørform eller strektype, og
  tegnforklaringen står over grafen når det er mer enn én serie.
-->
<script lang="ts">
  import { formatNumber } from '../format'
  import { axisTicks, axisTitle, type Marker, type PlotSpec, type Point, scale } from '../plot'

  interface Props {
    spec: PlotSpec
    showGuides?: boolean
    readout?: boolean
    compact?: boolean
  }

  let { spec, showGuides = false, readout = false, compact = false }: Props = $props()

  let width = $state(0)
  // Før bredden er målt (og i tester uten layout) brukes en vanlig bredde.
  const w = $derived(width > 0 ? width : 560)
  const h = $derived(
    compact
      ? Math.round(Math.min(300, Math.max(215, w * 0.6)))
      : Math.round(Math.min(440, Math.max(260, w * 0.68))),
  )

  const margin = { top: 30, right: 16, bottom: 48, left: 50 }
  const sx = $derived(scale(spec.x, margin.left, w - margin.right))
  const sy = $derived(scale(spec.y, h - margin.bottom, margin.top))

  const xTicks = $derived(axisTicks(spec.x))
  const yTicks = $derived(axisTicks(spec.y))

  // Tallene på x-aksen tynnes ut når de ellers ville stått oppå hverandre.
  const xLabelEvery = $derived.by(() => {
    const majors = xTicks.filter((tick) => tick.major)
    if (majors.length < 2) return 1
    const spacing = Math.abs(sx(majors[1].value) - sx(majors[0].value))
    const widest = Math.max(...majors.map((tick) => tick.label.length)) * 7.5 + 10
    return Math.max(1, Math.ceil(widest / spacing))
  })

  function showXLabel(value: number): boolean {
    const index = Math.round(value / spec.x.major)
    return index % xLabelEvery === 0
  }

  // y-aksen står ved x = 0. I et Lineweaver–Burk-plott er det midt i grafen.
  const yAxisX = $derived(sx(Math.min(Math.max(0, spec.x.min), spec.x.max)))
  const xAxisY = $derived(sy(Math.min(Math.max(0, spec.y.min), spec.y.max)))
  const yAxisInside = $derived(spec.x.min < 0)

  function pathOf(points: readonly Point[]): string {
    return points
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'}${sx(point.x).toFixed(1)} ${sy(point.y).toFixed(1)}`,
      )
      .join(' ')
  }

  interface GuideMark {
    kind: 'horizontal' | 'vertical' | 'point'
    label: string
    /** Punktet som merkes (bare for 'point'). */
    px: number
    py: number
    /** Hjelpelinjen, eller streken fra punktet opp til teksten. */
    line: { x1: number; x2: number; y1: number; y2: number } | null
    /** Hvor teksten står. */
    x: number
    y: number
    anchor: 'start' | 'middle' | 'end'
  }

  /** Omtrentlig bredde på en tekst i hjelpelinjene (12 px, halvfet). */
  function textWidth(text: string): number {
    return text.length * 6.9
  }

  /**
   * Hjelpelinjer og merkede punkter med plassering av tekstene.
   *
   * I et Lineweaver–Burk-plott ligger linjene under skjæringen med y-aksen på hele den
   * negative siden. Skjæringene med x-aksen merkes derfor i det tomme feltet oppe til
   * venstre, med en tynn strek ned til punktet, og i ulik høyde så tekstene ikke havner
   * oppå hverandre. Skjæringen med y-aksen merkes til høyre, under linjen.
   */
  const guideMarks = $derived.by((): GuideMark[] => {
    const left = margin.left
    const right = w - margin.right
    const top = margin.top
    const bottom = h - margin.bottom
    const points = spec.guides.filter((guide) => guide.kind === 'point')
    const onXAxis = (guide: (typeof spec.guides)[number]): boolean =>
      yAxisInside && Math.abs(guide.y ?? 0) < 1e-9 && (guide.x ?? 0) < 0
    const highest = Math.max(0, ...points.map((guide) => guide.y ?? 0))
    // Punktet nærmest y-aksen får den nederste teksten.
    const xAxisPoints = points.filter(onXAxis).sort((a, b) => (b.x ?? 0) - (a.x ?? 0))

    return spec.guides.map((guide): GuideMark => {
      const px = sx(guide.x ?? 0)
      const py = sy(guide.y ?? 0)
      const base = { kind: guide.kind, label: guide.label, px, py }
      if (guide.kind === 'horizontal') {
        return {
          ...base,
          line: { x1: left, x2: right, y1: py, y2: py },
          x: right - 6,
          y: py - 6,
          anchor: 'end',
        }
      }
      if (guide.kind === 'vertical') {
        // Teksten står øverst: ved x = Km er kurven aldri høyere enn halve Vmax, så der
        // er det alltid ledig. Nede ved aksen ville den ligget oppå en lav kurve.
        const fitsRight = px + 6 + textWidth(guide.label) <= right
        return {
          ...base,
          line: { x1: px, x2: px, y1: top, y2: bottom },
          x: fitsRight ? px + 6 : px - 6,
          y: top + 14,
          anchor: fitsRight ? 'start' : 'end',
        }
      }
      const width = textWidth(guide.label)
      if (onXAxis(guide)) {
        const row = xAxisPoints.indexOf(guide)
        const y = Math.max(top + 14, sy(highest) - 16 - row * 18)
        // Midtstilt over punktet, men alltid til venstre for y-aksen og innenfor grafen.
        const end = Math.max(left + width, Math.min(px + width / 2, yAxisX - 8))
        return {
          ...base,
          line: { x1: px, x2: px, y1: py - 9, y2: y + 5 },
          x: end,
          y,
          anchor: 'end',
        }
      }
      if (yAxisInside && Math.abs(guide.x ?? 0) < 1e-9) {
        return {
          ...base,
          line: null,
          x: Math.min(px + 13, right - width),
          y: py + 18,
          anchor: 'start',
        }
      }
      const fitsRight = px + 12 + width <= right
      return {
        ...base,
        line: null,
        x: fitsRight ? px + 12 : px - 12,
        y: py - 11,
        anchor: fitsRight ? 'start' : 'end',
      }
    })
  })

  function trianglePath(cx: number, cy: number, size: number): string {
    const height = size * 0.9
    return `M${cx} ${cy - height} L${cx + size} ${cy + height * 0.75} L${cx - size} ${cy + height * 0.75} Z`
  }

  /* ----- avlesning der man peker, trykker eller flytter med piltastene ----- */

  let hoverX = $state<number | null>(null)
  const readFrom = $derived(Math.max(0, spec.x.min))
  /** Hvor langt en piltast flytter avlesningen: en tidel av en fin rute. */
  const readStep = $derived(spec.x.major / spec.x.subdivisions / 10)

  function readAt(event: PointerEvent): void {
    if (!readout) return
    const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect()
    const px = event.clientX - box.left
    const value =
      spec.x.min +
      ((px - margin.left) / (w - margin.right - margin.left)) * (spec.x.max - spec.x.min)
    // Et trykk litt utenfor aksene leses av ved nærmeste kant.
    const slack = (spec.x.max - spec.x.min) * 0.04
    if (value < readFrom - slack || value > spec.x.max + slack) {
      if (event.pointerType === 'mouse') hoverX = null
      return
    }
    hoverX = Math.min(spec.x.max, Math.max(readFrom, value))
  }

  /** Musepekeren tar avlesningen med seg ut. Etter et trykk med fingeren blir den stående. */
  function onpointerleave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') hoverX = null
  }

  function valueAt(points: readonly Point[], x: number): number | null {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      if (x >= a.x && x <= b.x) {
        if (b.x === a.x) return a.y
        return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y)
      }
    }
    return null
  }

  const hoverValues = $derived.by(() => {
    if (hoverX === null) return []
    const x = hoverX
    return spec.series.flatMap((series) => {
      const y = valueAt(series.path, x)
      return y === null ? [] : [{ id: series.id, label: series.label, color: series.color, y }]
    })
  })

  /** Avlesningen som én tekst, til skjermlesere. */
  const readoutText = $derived.by(() => {
    if (hoverX === null) return ''
    return [
      `${spec.x.label} = ${formatNumber(hoverX, 3)} ${spec.x.unit}`,
      ...hoverValues.map((value) => `${value.label}: ${formatNumber(value.y, 3)} ${spec.y.unit}`),
    ].join(', ')
  })
</script>

{#snippet marker(kind: Marker, cx: number, cy: number)}
  {#if kind === 'circle'}
    <circle {cx} {cy} r="4.5" />
  {:else if kind === 'square'}
    <rect x={cx - 4.5} y={cy - 4.5} width="9" height="9" />
  {:else if kind === 'triangle'}
    <path d={trianglePath(cx, cy, 5.5)} />
  {/if}
{/snippet}

<figure class="plot">
  {#if spec.series.length > 1}
    <ul class="legend" aria-label="Tegnforklaring">
      {#each spec.series as series (series.id)}
        <li>
          <svg class="swatch color-{series.color}" width="34" height="14" aria-hidden="true">
            <line
              x1="1"
              y1="7"
              x2="33"
              y2="7"
              class="series-line"
              class:dashed={series.dashed || series.color === 0}
            />
            <g class="series-marker">{@render marker(series.marker, 17, 7)}</g>
          </svg>
          {series.label}
        </li>
      {/each}
    </ul>
  {/if}

  <div class="frame" bind:clientWidth={width}>
    <svg
      width={w}
      height={h}
      role="img"
      aria-label={spec.description}
      class:touchable={readout}
      onpointerdown={readAt}
      onpointermove={readAt}
      {onpointerleave}
    >
      <!-- rutenett -->
      <g class="grid">
        {#each xTicks as tick (tick.value)}
          <line
            class:major={tick.major}
            x1={sx(tick.value)}
            x2={sx(tick.value)}
            y1={margin.top}
            y2={h - margin.bottom}
          />
        {/each}
        {#each yTicks as tick (tick.value)}
          <line
            class:major={tick.major}
            x1={margin.left}
            x2={w - margin.right}
            y1={sy(tick.value)}
            y2={sy(tick.value)}
          />
        {/each}
      </g>

      <!-- referanselinjer som hører til oppgaven -->
      {#each spec.references as reference, index (reference.label)}
        <g class="reference">
          <line x1={sx(reference.x)} x2={sx(reference.x)} y1={margin.top} y2={h - margin.bottom} />
          <text
            x={sx(reference.x) + (index === 0 ? -5 : 5)}
            y={margin.top + 12}
            text-anchor={index === 0 ? 'end' : 'start'}
          >
            {reference.label}
          </text>
        </g>
      {/each}

      <!-- akser -->
      <g class="axes">
        <line x1={margin.left} x2={w - margin.right} y1={xAxisY} y2={xAxisY} />
        <line x1={yAxisX} x2={yAxisX} y1={margin.top} y2={h - margin.bottom} />
        {#each xTicks as tick (tick.value)}
          <line
            x1={sx(tick.value)}
            x2={sx(tick.value)}
            y1={xAxisY}
            y2={xAxisY + (tick.major ? 6 : 3)}
          />
        {/each}
        {#each yTicks as tick (tick.value)}
          <line
            x1={yAxisX - (tick.major ? 6 : 3)}
            x2={yAxisX}
            y1={sy(tick.value)}
            y2={sy(tick.value)}
          />
        {/each}
      </g>

      <g class="tick-labels">
        {#each xTicks as tick (tick.value)}
          {#if tick.major && showXLabel(tick.value)}
            <text x={sx(tick.value)} y={h - margin.bottom + 20} text-anchor="middle">
              {tick.label}
            </text>
          {/if}
        {/each}
        {#each yTicks as tick (tick.value)}
          {#if tick.major}
            <text x={margin.left - 8} y={sy(tick.value) + 4} text-anchor="end">{tick.label}</text>
          {/if}
        {/each}
      </g>

      <g class="axis-titles">
        <text
          x={yAxisInside ? yAxisX : 4}
          y={margin.top - 12}
          text-anchor={yAxisInside ? 'middle' : 'start'}
        >
          {axisTitle(spec.y)}
        </text>
        <text x={w - margin.right} y={h - 8} text-anchor="end">{axisTitle(spec.x)}</text>
      </g>

      <!-- serier -->
      {#each spec.series as series (series.id)}
        <g class="series color-{series.color}">
          <path
            class="series-line"
            class:dashed={series.dashed || series.color === 0}
            d={pathOf(series.path)}
          />
          <g class="series-marker">
            {#each series.points as point, i (i)}
              {@render marker(series.marker, sx(point.x), sy(point.y))}
            {/each}
          </g>
        </g>
      {/each}

      <!-- hjelpelinjer til løsningen: strekene først, så tekstene oppå -->
      {#if showGuides}
        <g class="guides">
          {#each guideMarks as mark, i (i)}
            {#if mark.line}
              <line
                class:leader={mark.kind === 'point'}
                x1={mark.line.x1}
                x2={mark.line.x2}
                y1={mark.line.y1}
                y2={mark.line.y2}
              />
            {/if}
            {#if mark.kind === 'point'}
              <circle cx={mark.px} cy={mark.py} r="8" />
            {/if}
          {/each}
          {#each guideMarks as mark, i (i)}
            <text x={mark.x} y={mark.y} text-anchor={mark.anchor}>{mark.label}</text>
          {/each}
        </g>
      {/if}

      {#if readout && hoverX !== null}
        <g class="hover">
          <line x1={sx(hoverX)} x2={sx(hoverX)} y1={margin.top} y2={h - margin.bottom} />
          {#each hoverValues as value (value.id)}
            <circle class="color-{value.color}" cx={sx(hoverX)} cy={sy(value.y)} r="4" />
          {/each}
        </g>
      {/if}
    </svg>
  </div>

  {#if readout}
    <!--
      Avlesning med tastatur: en glidebryter som ikke synes, men som kan få fokus. Da
      får grafen fokusramme, og piltastene flytter avlesningen langs x-aksen.
    -->
    <input
      class="cursor"
      type="range"
      min={readFrom}
      max={spec.x.max}
      step={readStep}
      value={hoverX ?? readFrom}
      aria-label="Les av grafen: flytt langs x-aksen med piltastene"
      aria-valuetext={readoutText || undefined}
      oninput={(event) => (hoverX = Number(event.currentTarget.value))}
      onfocus={() => (hoverX ??= readFrom)}
    />
    <p class="readout" aria-live="off">
      {#if hoverX !== null}
        <span class="readout-x">{spec.x.label} = {formatNumber(hoverX, 3)} {spec.x.unit}</span>
        {#each hoverValues as value (value.id)}
          <span>{value.label}: {formatNumber(value.y, 3)} {spec.y.unit}</span>
        {/each}
      {:else}
        <span class="readout-hint hint-hover">Pek på grafen for å lese av verdier.</span>
        <span class="readout-hint hint-touch">Trykk på grafen for å lese av verdier.</span>
      {/if}
    </p>
  {/if}
</figure>

<style>
  .plot {
    position: relative;
    margin: 0;
    min-width: 0;
  }

  .frame {
    width: 100%;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    overflow: hidden;
  }

  svg {
    display: block;
    font-variant-numeric: tabular-nums;
  }

  /*
   * Med avlesning: en finger som dras bortover grafen flytter avlesningen, mens en finger
   * som dras opp eller ned ruller siden som vanlig.
   */
  svg.touchable {
    touch-action: pan-y;
  }

  /* Glidebryteren for avlesning med tastatur synes ikke, men grafen viser fokuset. */
  .cursor {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }

  .plot:has(.cursor:focus-visible) .frame {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .grid line {
    stroke: var(--plot-grid-minor);
    stroke-width: 1;
    shape-rendering: crispEdges;
  }

  .grid line.major {
    stroke: var(--plot-grid);
  }

  .axes line {
    stroke: var(--text);
    stroke-width: 1.5;
    shape-rendering: crispEdges;
  }

  .tick-labels text {
    fill: var(--text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .axis-titles text {
    fill: var(--text);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
  }

  .color-0 {
    --series: var(--text-muted);
  }

  .color-1 {
    --series: var(--plot-1);
  }

  .color-2 {
    --series: var(--plot-2);
  }

  .color-3 {
    --series: var(--plot-3);
  }

  .series-line {
    fill: none;
    stroke: var(--series);
    stroke-width: 2.25;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .series-line.dashed {
    stroke-dasharray: 7 5;
  }

  .series-marker {
    fill: var(--series);
    stroke: var(--surface);
    stroke-width: 1.5;
  }

  .reference line {
    stroke: var(--text-muted);
    stroke-width: 1.25;
    stroke-dasharray: 2 4;
  }

  .reference text,
  .guides text {
    fill: var(--text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    paint-order: stroke;
    stroke: var(--surface);
    stroke-width: 4px;
    stroke-linejoin: round;
  }

  .guides line {
    stroke: var(--text);
    stroke-width: 1.25;
    stroke-dasharray: 5 4;
  }

  .guides line.leader {
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }

  .guides circle {
    fill: none;
    stroke: var(--text);
    stroke-width: 1.75;
  }

  .hover line {
    stroke: var(--text-muted);
    stroke-width: 1;
  }

  .hover circle {
    fill: var(--series);
    stroke: var(--surface);
    stroke-width: 2;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin: 0 0 var(--space-1-5);
    padding: 0;
    list-style: none;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .legend li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
  }

  .swatch {
    flex-shrink: 0;
  }

  .readout {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-0-5) var(--space-4);
    /* To linjer, så siden ikke hopper når avlesningen brytes. */
    min-height: 2.6rem;
    margin: var(--space-1-5) 0 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }

  .readout-x {
    font-weight: var(--weight-semibold);
  }

  .readout-hint {
    color: var(--text-muted);
  }

  .hint-touch {
    display: none;
  }

  /* Berøringsskjerm uten musepeker: «trykk», ikke «pek». */
  @media (hover: none) {
    .hint-hover {
      display: none;
    }

    .hint-touch {
      display: inline;
    }
  }
</style>
