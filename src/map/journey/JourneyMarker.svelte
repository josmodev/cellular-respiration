<!--
  Markøren i reisen (INTEGRATION.md §7.5): en mørk nål med gul ring ved stasjonen, på
  motsatt side av stasjonens navn. Den viser karbontallet til det som følges («6 C»), eller
  trinnets token (e⁻, H⁺, ATP), og ×2 når to like molekyler går videre. Hva den viser, og
  hvor den står, regnes ut i src/derive/journeyMap.ts. Mens kameraet flyr, går den langs
  trinnets egen bane (MapCanvas flytter punktet).

  Størrelsen er skjermpiksler: --jk settes på laget i MapCanvas. Pulsen stopper med
  prefers-reduced-motion. Markøren tar ikke imot klikk.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import type { MarkerFace } from '../../derive/journeyMap'
  import type { Point } from '../../derive/layout'
  import { JOURNEY_MAP_UI } from './text'

  interface Props {
    at: Point
    /** Retningen fra stasjonen til nålen (enhetsvektor). */
    side: Point
    face: MarkerFace
  }

  let { at, side, face }: Props = $props()

  /** Avstanden fra stasjonen til midten av nålen (piksler). */
  const REACH = 27
  const wide = $derived(face.text.length > 3)
  const r = $derived(wide ? 16 : 13)
  const pin = $derived({ x: side.x * REACH, y: side.y * REACH })
</script>

<g
  class="mk-marker"
  class:mk-marker-wide={wide}
  style:transform="translate({at.x.toFixed(1)}px, {at.y.toFixed(1)}px) scale(var(--jk))"
  aria-hidden="true"
>
  <circle class="mk-marker-pulse" r="9" />
  <line class="mk-marker-stem" x1="0" y1="0" x2={pin.x * 0.55} y2={pin.y * 0.55} />
  <g transform="translate({pin.x} {pin.y})">
    <circle class="mk-marker-pin" {r} />
    <text class="mk-marker-text" y="0.5" text-anchor="middle" dominant-baseline="central">
      {face.text}
    </text>
    {#if face.count !== null}
      <g class="mk-marker-times" transform="translate({r - 1} {-r + 1})">
        <circle r="8.5" />
        <text y="0.5" text-anchor="middle" dominant-baseline="central">
          {JOURNEY_MAP_UI.times(face.count)}
        </text>
      </g>
    {/if}
  </g>
</g>
