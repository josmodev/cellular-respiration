<!--
  Én metabolitt på kartet: stasjonsmerket og navnet ved siden av. Et knutepunkt (hub)
  tegnes større, med kjerne. Når navnet er skjult, står det en blank etikett i stedet,
  og hele stasjonen bærer data-reveal: første klikk avslører navnet, neste velger den.
  Klikk fanges av MapCanvas via data-kind/data-id og data-reveal.

  På innerste zoomnivå står navnet over strukturformelen i stedet (MapStructure.svelte).
  Da skjules etiketten her av map.css, for stasjoner som har en strukturformel.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { GLYPH } from '../derive/layout'
  import { UI } from './nb'
  import type { StationView } from './view'

  interface Props {
    view: StationView
    selected: boolean
    nameHidden: boolean
    /** Utenfor ukevalget («Moduluke»): tones ned, men kan fortsatt velges. */
    dimmed?: boolean
  }

  let { view, selected, nameHidden, dimmed = false }: Props = $props()

  const node = $derived(view.node)
  const place = $derived(view.placement)
  // Der forkortelsen står ved stasjonen, er også den blanke etiketten kort.
  const hiddenWidth = $derived(node.short ? GLYPH.hiddenShortWidth : GLYPH.hiddenWidth)
  const hiddenX = $derived(
    place.anchor === 'start'
      ? place.dx
      : place.anchor === 'end'
        ? place.dx - hiddenWidth
        : place.dx - hiddenWidth / 2,
  )
</script>

<g
  class="mk-station lod-mid"
  class:mk-hub={node.hub}
  class:mk-ghost={view.ghost}
  class:mk-has-structure={view.structure !== null}
  class:mk-selected={selected}
  class:mk-week-dim={dimmed}
  style:transform="translate({node.x}px, {node.y}px) scale(var(--ls))"
  data-kind="metabolite"
  data-id={view.metabolite.id}
  data-node={view.ghost ? undefined : node.key}
  data-reveal={nameHidden ? view.metabolite.id : undefined}
  data-reveal-group="metabolites"
  role="button"
  tabindex="0"
  aria-label={nameHidden ? UI.hiddenMetabolite : view.name}
  aria-pressed={selected}
>
  <circle class="mk-station-halo" r={view.radius + 7} />
  <circle class="mk-station-hit" r="17" />
  <circle class="mk-station-dot" r={view.radius} />
  {#if node.hub}
    <circle class="mk-station-core" r={view.radius - 5} />
  {/if}
  <g class="mk-station-label">
    {#if nameHidden}
      <rect
        class="mk-hidden-pill"
        x={hiddenX}
        y={place.dy - GLYPH.hiddenHeight / 2}
        width={hiddenWidth}
        height={GLYPH.hiddenHeight}
        rx={GLYPH.hiddenHeight / 2}
      />
    {:else}
      <text
        class="mk-station-name"
        x={place.dx}
        y={place.dy}
        text-anchor={place.anchor}
        dominant-baseline="central"
      >
        {view.name}{#if view.abbr}<tspan class="mk-abbr lod-near" dx="6">{view.abbr}</tspan>{/if}
      </text>
    {/if}
  </g>
</g>
