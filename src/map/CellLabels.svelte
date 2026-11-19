<!--
  Navnene i celletegningen: organeller, deler av organeller og forklaringene ved
  lipidlaget. De er pynt på linje med tegningen (kan ikke velges) og står i
  kompartmentnavnenes farge, slik at veienes navn alltid er den sterkeste teksten.

  Navn på proteiner (GLUT, porin, kompleks I–IV, ATP-syntase, V-ATPase) er merket
  `hide: enzymes`. De tas helt bort mens enzymnavnene er skjult («Skjul navn»), ellers
  ville tegningen røpet svarene. De kan ikke avsløres ett og ett: de er pynt, ikke stoff.
-->
<script lang="ts">
  import type { PlacedCellLabel } from '../cell/build'

  interface Props {
    labels: readonly PlacedCellLabel[]
    /** Enzymnavnene er skjult («Skjul navn»): da vises heller ikke proteinnavnene i tegningen. */
    enzymesHidden?: boolean
    /**
     * Fokus på en vei er slått på: navnene i tegningen hører ikke til noen vei, og tones
     * ned som alt annet utenfor fokus.
     */
    dimmed?: boolean
  }

  let { labels, enzymesHidden = false, dimmed = false }: Props = $props()

  const shown = $derived(
    enzymesHidden ? labels.filter((label) => label.hide !== 'enzymes') : labels,
  )

  const LOD_CLASS = { far: '', mid: 'lod-mid', near: 'lod-near', atom: 'lod-atom' } as const
</script>

<g class="mk-cell-labels" class:mk-week-dim={dimmed} aria-hidden="true">
  {#each shown as label, i (i)}
    {@const lod = LOD_CLASS[label.lod]}
    {#if label.leader}
      <line
        class="mk-cell-leader {lod}"
        x1={label.leader.x1}
        y1={label.leader.y1}
        x2={label.leader.x2.toFixed(1)}
        y2={label.leader.y2.toFixed(1)}
      />
      <g
        class={lod}
        style:transform="translate({label.leader.x2.toFixed(1)}px, {label.leader.y2.toFixed(1)}px)
        scale(var(--cs))"
      >
        <circle class="mk-cell-leader-dot" r="2" />
      </g>
    {/if}
    <g
      class="mk-cell-label mk-cell-label-{label.kind} {lod}"
      class:mk-minor={label.minor}
      class:mk-on-dark={label.onDark}
      style:--mk-halo={label.halo ? `var(--compartment-${label.halo})` : null}
      style:transform="translate({label.x.toFixed(1)}px, {label.y.toFixed(1)}px) rotate({label.rotate}deg)
      scale(var(--cs))"
    >
      <text x={label.dx} y={label.dy} text-anchor={label.anchor}>{label.text}</text>
    </g>
  {/each}
</g>
