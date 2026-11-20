<!--
  Én tegnet vei i nivået «celle» (src/derive/far.ts): én linje med lys kant mot
  bakgrunnen, og et bredt bånd under når veien er fremhevet av ukevalget eller et tema
  (båndet får da temaets farge, far.css). Hovedlinjen er
  tykkest, en sidevei tynnest. Et returløp (glukoneogenesen) er stiplet med et hode i enden,
  og en stille linje (skytlene, kjeden) er tynn og grå.

  Strekbreddene er faste skjermpiksler (vector-effect: non-scaling-stroke i far.css), så
  ingenting trenger å regnes om mens man zoomer. Trinnene linjen vises på, står som klasser
  (mk-show-t0 …): en sidevei tegnes først fra trinnet der navnet vises, men en fremhevet vei
  (mk-forced) tegnes på alle trinn.

  Et klikk på linjen gjør det samme som et klikk på navnet (data-kind/data-id, fanges av
  MapCanvas). Linjen tar ikke tastaturfokus: navnet er knappen (RouteName).
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { FAR_TIERS, type FarRoute } from '../derive/far'
  import { type FarState, routeEnd, tierClasses } from './farView'

  interface Props {
    route: FarRoute
    state: FarState
    selected?: boolean
    /** Veinavnet er skjult: et klikk på linjen avslører navnet først, som et klikk på streken. */
    blank?: boolean
  }

  let { route, state, selected = false, blank = false }: Props = $props()

  const end = $derived(route.style === 'return' ? routeEnd(route.d) : null)
  const shown = $derived(
    tierClasses(
      FAR_TIERS.filter((tier) => tier >= route.from),
      'mk-show-t',
    ),
  )
</script>

<g
  class="mk-route mk-style-{route.style} mk-rank-{route.rank} {shown}"
  class:mk-main={route.mainline}
  class:mk-week-on={state.week}
  class:mk-forced={state.forced}
  class:mk-far-dim={state.dimmed}
  class:mk-selected={selected}
  data-kind="pathway"
  data-id={route.pathway}
  data-pathway={route.pathway}
  data-far-route=""
  data-drawn=""
  data-reveal={blank ? route.pathway : undefined}
  data-reveal-group={blank ? 'routes' : undefined}
  aria-hidden="true"
>
  {#if state.week}
    <path class="mk-route-band" d={route.d} />
  {/if}
  {#if route.style !== 'return'}
    <path class="mk-route-casing" d={route.d} />
  {/if}
  <path class="mk-route-line" d={route.d} />
  {#if end}
    <g
      class="mk-route-head"
      style:transform="translate({end.x}px, {end.y}px) rotate({end.angle}deg) scale(var(--nk))"
    >
      <path d="M -7 -4.6 L 0 0 L -7 4.6" />
    </g>
  {/if}
  <path class="mk-route-hit" d={route.d} />
</g>
