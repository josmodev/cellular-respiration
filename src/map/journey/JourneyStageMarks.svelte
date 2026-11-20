<!--
  Etappetallene på hovedlinjen mens en reise pågår (`mark` i reisefilen): ferdige etapper
  gule, den man står i mørk, resten lyse. Tallene er de samme som i tidslinjen
  (stageSegments i src/derive/journey.ts). Et klikk (eller Enter) går til etappens første
  trinn: data-journey fanges av MapCanvas. Som i prototypen står de bare i nivået «celle»:
  lenger inne står trinnummeret på hver pil, og et etappetall der ville kollidert med dem.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { journeyActionValue, type StageMark } from '../../derive/journeyMap'
  import { JOURNEY_MAP_UI } from './text'

  interface Props {
    marks: readonly StageMark[]
  }

  let { marks }: Props = $props()
</script>

<g class="mk-stage-marks lod-far">
  {#each marks as mark (mark.stage)}
    <g
      class="mk-stage-mark mk-stage-{mark.state}"
      style:transform="translate({mark.x}px, {mark.y}px) scale(var(--jk))"
      data-journey={journeyActionValue({ kind: 'go', index: mark.start })}
      role="button"
      tabindex="0"
      aria-label={JOURNEY_MAP_UI.stageMark(mark.number, mark.title)}
      aria-current={mark.state === 'current' ? 'step' : undefined}
    >
      <circle class="mk-stage-hit" r="16" />
      <circle class="mk-stage-dot" r="10" />
      <text y="0.5" text-anchor="middle" dominant-baseline="central">{mark.number}</text>
    </g>
  {/each}
</g>
