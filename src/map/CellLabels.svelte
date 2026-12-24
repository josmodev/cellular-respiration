<!--
  Navnene i celletegningen: organeller, deler av organeller og forklaringene ved
  lipidlaget. De er pynt på linje med tegningen og står i kompartmentnavnenes farge, slik at
  veienes navn alltid er den sterkeste teksten. Navn med `opens` kan klikkes og åpner «I
  mikroskopet»; med tastatur og skjermleser nås det samme fra søket og panelene.

  Navn på proteiner (GLUT, porin, kompleks I–IV, ATP-syntase, V-ATPase) er merket
  `hide: enzymes`. De tas helt bort mens enzymnavnene er skjult («Skjul navn»), ellers
  ville tegningen røpet svarene. De kan ikke avsløres ett og ett: de er pynt, ikke stoff.
-->
<script lang="ts">
  import type { PlacedCellLabel } from '../cell/build'
  import type { Box } from '../derive/layout'
  import { insideExtent } from './focus'

  interface Props {
    labels: readonly PlacedCellLabel[]
    /** Enzymnavnene er skjult («Skjul navn»): da vises heller ikke proteinnavnene i tegningen. */
    enzymesHidden?: boolean
    /**
     * Med fokus på en vei: flaten stasjonene i fokus dekker (focusExtent i src/map/focus.ts).
     * Navnene i tegningen hører ikke til noen vei. De som står her, hører til det man ser
     * på («MITOKONDRIEMATRIKS» under elektrontransportkjeden); resten tones ned. Null uten
     * fokus.
     */
    lit?: Box | null
  }

  let { labels, enzymesHidden = false, lit = null }: Props = $props()

  const dimmed = (x: number, y: number) => lit !== null && !insideExtent(lit, x, y)

  const shown = $derived(
    enzymesHidden ? labels.filter((label) => label.hide !== 'enzymes') : labels,
  )

  const LOD_CLASS = { far: '', mid: 'lod-mid', near: 'lod-near', atom: 'lod-atom' } as const
</script>

<g class="mk-cell-labels" aria-hidden="true">
  {#each shown as label, i (i)}
    {@const lod = label.farOnly ? 'lod-far' : LOD_CLASS[label.lod]}
    {#if label.leader}
      <line
        class="mk-cell-leader mk-cell-leader-{label.kind} {lod}"
        class:mk-week-dim={dimmed(label.x, label.y)}
        x1={label.leader.x1}
        y1={label.leader.y1}
        x2={label.leader.x2.toFixed(1)}
        y2={label.leader.y2.toFixed(1)}
      />
      <g
        class="mk-cell-leader-{label.kind} {lod}"
        class:mk-week-dim={dimmed(label.x, label.y)}
        style:transform="translate({label.leader.x2.toFixed(1)}px, {label.leader.y2.toFixed(1)}px)
        scale(var(--cs))"
      >
        <circle class="mk-cell-leader-dot" r="2" />
      </g>
    {/if}
    <g
      class="mk-cell-label mk-cell-label-{label.kind} {lod}"
      class:mk-minor={label.minor}
      class:mk-opens={label.opens !== undefined}
      data-kind={label.opens ? 'histology' : undefined}
      data-id={label.opens}
      class:mk-on-dark={label.onDark}
      class:mk-week-dim={dimmed(label.x, label.y)}
      style:--mk-halo={label.halo ? `var(--compartment-${label.halo})` : null}
      style:transform="translate({label.x.toFixed(1)}px, {label.y.toFixed(1)}px) rotate({label.rotate}deg)
      scale(var(--cs))"
    >
      {#if label.text.includes('\n')}
        <!-- Flere linjer: linjeavstanden er i em, så linjene holder sammen på alle nivåer. -->
        <text x={label.dx} y={label.dy} text-anchor={label.anchor}>
          {#each label.text.split('\n') as line, i (i)}
            <tspan x={label.dx} dy={i === 0 ? 0 : '1.25em'}>{line}</tspan>
          {/each}
        </text>
      {:else}
        <text x={label.dx} y={label.dy} text-anchor={label.anchor}>{label.text}</text>
      {/if}
    </g>
  {/each}
</g>
