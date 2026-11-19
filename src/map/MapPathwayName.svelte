<!--
  Navnet på en bygget vei på selve kartet (src/map/pathwayNames.ts). I nivået «vei» står
  navnet der, så man ser hvilken vei et trinnummer hører til. En syklus har i tillegg en
  liten rundpil som viser hvilken vei den går. Rundpilen blir stående på nivåene lenger
  inne, mens teksten viker for enzymnavnene.

  Et klikk velger veien og slår fokus på den (fanges av MapCanvas via data-kind/data-id).
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { FOCUS_UI } from './nb'
  import './pathwayName.css'
  import { PATHWAY_NAME, type PathwayNameView, spinCentreY, spinPaths } from './pathwayNames'

  interface Props {
    name: PathwayNameView
    selected: boolean
    /** Fargen på rommet navnet står i (bak teksten). */
    halo: string
    /** Utenfor ukevalget («Moduluke»): tones ned, men kan fortsatt velges. */
    dimmed?: boolean
    /** Veien er i fokus: navnet får en strek under. */
    focused?: boolean
  }

  let { name, selected, halo, dimmed = false, focused = false }: Props = $props()

  const spin = $derived(name.spin ? spinPaths(name.spin.clockwise) : null)
</script>

<g
  class="mk-pathway-name"
  class:mk-selected={selected}
  class:mk-week-dim={dimmed}
  class:mk-focused={focused}
  style:--mk-halo={halo}
  style:transform="translate({name.x}px, {name.y}px) scale(var(--ls))"
  data-kind="pathway"
  data-id={name.pathway}
  role="button"
  tabindex="0"
  aria-label={FOCUS_UI.nameLabel(name.text)}
  aria-current={focused ? 'true' : undefined}
>
  {#if spin}
    <g class="mk-pathway-spin" transform="translate(0 {spinCentreY()})" aria-hidden="true">
      <path class="mk-pathway-spin-arc" d={spin.arc} />
      <path class="mk-pathway-spin-head" d={spin.head} />
    </g>
  {/if}
  <text
    class="mk-pathway-name-text"
    font-size={PATHWAY_NAME.font}
    text-anchor="middle"
    dominant-baseline="central"
  >
    {name.text}
  </text>
</g>
