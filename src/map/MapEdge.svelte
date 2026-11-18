<!--
  Én reaksjon på kartet: sporet mellom stasjonene, pilspisser, trinnummer, «×n»-merke,
  kofaktorbue og enzymnavn med reguleringsmerker.

  Klikk fanges av MapCanvas, som leser data-kind/data-id (og data-reveal for en blank
  etikett). Derfor har denne komponenten ingen egne hendelser.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { GLYPH } from '../derive/layout'
  import { app } from '../store/app.svelte'
  import { EFFECT_LABELS, UI } from './nb'
  import type { ChipView, EdgeView } from './view'

  interface Props {
    view: EdgeView
    selected: boolean
    enzymeSelected: boolean
    /** Enzymnavnet er skjult («Skjul navn») og ikke avslørt. */
    nameHidden: boolean
  }

  let { view, selected, enzymeSelected, nameHidden }: Props = $props()

  const edge = $derived(view.edge)
  const glyph = (x: number, y: number, rotate = 0) =>
    `translate(${x}px, ${y}px) rotate(${rotate}deg) scale(var(--ls))`

  // Pilspiss som peker mot en stasjon i origo, med spissen like utenfor stasjonen.
  const head = (radius: number, big: boolean) => {
    const tip = -(radius + 2.5)
    const length = big ? 13 : 10
    const half = big ? 6.6 : 4.9
    return `M ${tip} 0 L ${tip - length} ${-half} L ${tip - length} ${half} Z`
  }

  const tangent = $derived({
    x: Math.cos((edge.mid.angle * Math.PI) / 180),
    y: Math.sin((edge.mid.angle * Math.PI) / 180),
  })

  // Kofaktorbuen: hel bue, eller bare den halvdelen som har tekst.
  const arcPath = $derived.by(() => {
    const arc = view.arc
    if (!arc) return null
    const { start, touch, end, control } = arc
    const c1 = { x: (start.x + control.x) / 2, y: (start.y + control.y) / 2 }
    const c2 = { x: (control.x + end.x) / 2, y: (control.y + end.y) / 2 }
    const hasIn = view.inText.length > 0
    const hasOut = view.outText.length > 0
    const d =
      hasIn && hasOut
        ? `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`
        : hasOut
          ? `M ${touch.x} ${touch.y} Q ${c2.x} ${c2.y} ${end.x} ${end.y}`
          : `M ${start.x} ${start.y} Q ${c1.x} ${c1.y} ${touch.x} ${touch.y}`
    // Pilspissen står der buen ender, i buens retning.
    const tip = hasOut ? end : touch
    const from = hasOut ? c2 : c1
    const angle = (Math.atan2(tip.y - from.y, tip.x - from.x) * 180) / Math.PI
    return { d, tip, angle }
  })

  // Mens navn er skjult, ville reaksjonsnavnet i etiketten røpe dem.
  const badgeLabel = $derived(
    app.hidden.enzymes || app.hidden.metabolites ? view.stepLabel : view.ariaLabel,
  )

  /** Et reguleringsmerke for et stoff som også er en stasjon, skjules sammen med stasjonsnavnet. */
  const chipHidden = (chip: ChipView) => chip.station && app.isHidden('metabolites', chip.by)

  const hiddenX = $derived.by(() => {
    const block = view.block
    if (!block) return 0
    if (block.anchor === 'start') return block.x
    if (block.anchor === 'end') return block.x + block.w - GLYPH.hiddenWidth
    return block.x + (block.w - GLYPH.hiddenWidth) / 2
  })
</script>

<g
  class="mk-edge"
  class:mk-irreversible={view.irreversible}
  class:mk-double={view.multiple}
  class:mk-selected={selected || enzymeSelected}
  data-kind="reaction"
  data-id={view.reaction.id}
>
  <path class="mk-edge-halo lod-mid" d={edge.d} />
  <!-- Et trinn med to hovedsubstrater (eller -produkter) er valgt i hele sin lengde. -->
  {#each edge.branches as branch (branch.node)}
    <path class="mk-edge-halo lod-mid" d={branch.d} />
  {/each}
  <path class="mk-edge-line" d={edge.d} />
  {#each edge.branches as branch (branch.node)}
    <path class="mk-edge-line" d={branch.d} />
  {/each}
  {#if view.multiple}
    <path class="mk-edge-gap lod-mid" d={edge.d} />
    {#each edge.branches as branch (branch.node)}
      <path class="mk-edge-gap lod-mid" d={branch.d} />
    {/each}
  {/if}
  <path class="mk-edge-hit" d={edge.d} />
  {#each edge.branches as branch (branch.node)}
    <path class="mk-edge-hit" d={branch.d} />
  {/each}

  <!-- pilspisser: én vei for irreversible trinn, begge veier for reversible -->
  <g class="lod-mid">
    <path
      class="mk-arrow"
      style:transform={glyph(edge.end.x, edge.end.y, edge.end.angle)}
      d={head(view.toRadius, view.irreversible)}
    />
    {#if !view.irreversible}
      <path
        class="mk-arrow"
        style:transform={glyph(edge.start.x, edge.start.y, edge.start.angle + 180)}
        d={head(view.fromRadius, false)}
      />
    {/if}
    {#each edge.branches as branch, i (branch.node)}
      {#if branch.role === 'product'}
        <path
          class="mk-arrow"
          style:transform={glyph(branch.at.x, branch.at.y, branch.at.angle)}
          d={head(view.branchRadius[i], view.irreversible)}
        />
      {:else if !view.irreversible}
        <path
          class="mk-arrow"
          style:transform={glyph(branch.at.x, branch.at.y, branch.at.angle + 180)}
          d={head(view.branchRadius[i], false)}
        />
      {/if}
    {/each}
  </g>

  <!-- «×n»: her begynner trinnene som går flere ganger -->
  {#if edge.showTimes}
    <g class="mk-times lod-near" style:transform={glyph(edge.mid.x, edge.mid.y)} aria-hidden="true">
      <rect x={-tangent.x * 30 - 12} y={-tangent.y * 30 - 8} width="24" height="16" rx="5" />
      <text
        x={-tangent.x * 30}
        y={-tangent.y * 30}
        text-anchor="middle"
        dominant-baseline="central"
      >
        ×{edge.times}
      </text>
    </g>
  {/if}

  <!-- kofaktorbue -->
  {#if view.arc && arcPath}
    <g class="mk-cofactor lod-near" style:transform={glyph(edge.mid.x, edge.mid.y)}>
      <path d={arcPath.d} />
      <path
        class="mk-cofactor-head"
        transform="translate({arcPath.tip.x} {arcPath.tip.y}) rotate({arcPath.angle})"
        d="M 2.5 0 L -4.5 -3.4 L -4.5 3.4 Z"
      />
      {#if view.inText}
        <text
          x={view.arc.inLabel.dx}
          y={view.arc.inLabel.dy}
          text-anchor={view.arc.inLabel.anchor}
          dominant-baseline="central"
        >
          {view.inText}
        </text>
      {/if}
      {#if view.outText}
        <text
          x={view.arc.outLabel.dx}
          y={view.arc.outLabel.dy}
          text-anchor={view.arc.outLabel.anchor}
          dominant-baseline="central"
        >
          {view.outText}
        </text>
      {/if}
    </g>
  {/if}

  <!-- trinnummer: sirkel, eller rombe for det hastighetsbegrensende trinnet -->
  <g
    class="mk-badge lod-mid"
    class:mk-rate-limiting={view.rateLimiting}
    style:transform={glyph(edge.mid.x, edge.mid.y)}
    role="button"
    tabindex="0"
    aria-label={badgeLabel}
    aria-pressed={selected}
  >
    {#if view.rateLimiting}
      <path d="M 0 -14.5 L 14.5 0 L 0 14.5 L -14.5 0 Z" />
    {:else}
      <circle r={GLYPH.badgeRadius} />
    {/if}
    <text text-anchor="middle" dominant-baseline="central">{edge.number}</text>
  </g>

  <!-- enzymnavn og reguleringsmerker -->
  {#if view.enzyme && view.block}
    <g class="lod-near" style:transform={glyph(edge.mid.x, edge.mid.y)}>
      {#if nameHidden}
        <rect
          class="mk-hidden-pill"
          data-reveal={view.enzyme.id}
          data-reveal-group="enzymes"
          role="button"
          tabindex="0"
          aria-label={UI.hiddenName}
          x={hiddenX}
          y={view.block.lineY[0] - 1.5}
          width={GLYPH.hiddenWidth}
          height={GLYPH.hiddenHeight}
          rx={GLYPH.hiddenHeight / 2}
        />
      {:else}
        <g
          class="mk-enzyme"
          class:mk-selected={enzymeSelected}
          data-kind="enzyme"
          data-id={view.enzyme.id}
          role="button"
          tabindex="0"
          aria-label={view.enzyme.name.nb}
          aria-pressed={enzymeSelected}
        >
          <!-- Treffflate bak teksten, så man ikke må treffe selve bokstavene. -->
          <rect
            class="mk-enzyme-hit"
            x={view.block.x}
            y={view.block.lineY[0]}
            width={view.block.w}
            height={GLYPH.enzymeLine + (view.lines.length - 1) * GLYPH.enzymeSubLine}
          />
          {#each view.lines as line, i (i)}
            <text
              class={i === 0 ? 'mk-enzyme-name' : 'mk-enzyme-sub'}
              x={view.block.textX}
              y={view.block.lineY[i] + (i === 0 ? GLYPH.enzymeLine : GLYPH.enzymeSubLine) / 2}
              text-anchor={view.block.anchor}
              dominant-baseline="central"
            >
              {line}
            </text>
          {/each}
        </g>
      {/if}
      {#each view.chips as chip, i (i)}
        {@const masked = chipHidden(chip)}
        <g
          class="mk-chip mk-{chip.effect}"
          class:mk-indirect={chip.indirect}
          class:mk-chip-hidden={masked}
          transform="translate({chip.x} {chip.y})"
          data-kind="metabolite"
          data-id={chip.by}
          data-reveal={masked ? chip.by : undefined}
          data-reveal-group="metabolites"
          role="button"
          tabindex="0"
          aria-label="{EFFECT_LABELS[chip.effect]}: {masked ? UI.hiddenName : chip.full}"
        >
          <rect width={chip.w} height={GLYPH.chipHeight} rx={GLYPH.chipHeight / 2} />
          {#if chip.effect === 'activates'}
            <path class="mk-chip-glyph" d="M 6.5 8.5 H 14.5 M 10.5 4.5 V 12.5" />
          {:else}
            <path class="mk-chip-glyph" d="M 6 8.5 H 14 M 14 4.2 V 12.8" />
          {/if}
          <text x="19" y={GLYPH.chipHeight / 2} dominant-baseline="central">
            {masked ? '?' : chip.label}
          </text>
        </g>
      {/each}
    </g>
  {/if}
</g>
