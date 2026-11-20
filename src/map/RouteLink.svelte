<!--
  En etappe av hovedlinjen som ikke er en reaksjon (layout/world.yaml, `links`): glukose fra
  blodet inn i cellen, elektronene fra ringen til kjeden, ATP ut av mitokondriet. Prikket, i
  hovedlinjens tykkelse, bare i nivået «celle»: lenger inne står stubbene og trinnene selv.
  Fremhevet av ukevalget får den båndet under seg, som veien den hører til.

  Hva hver etappe er, står i layout/world.yaml (links) og teksten i innholdet (`inflow`).
  Teksten står i aria-label og i title. Et klikk velger veien etappen hører til (`route`).
  Er navnet på den eller på veien den står i skjult, avslører første klikk begge.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import type { FarLink } from '../derive/far'
  import type { FarState } from './farView'

  interface Props {
    link: FarLink
    state: FarState
    label: string
    /**
     * Veiene et klikk avslører når et navn er skjult: veien etappen hører til, og veien den
     * står i (eieren). Null når ingen av navnene er skjult.
     */
    blank?: readonly string[] | null
  }

  let { link, state, label, blank = null }: Props = $props()
</script>

<g
  class="mk-far-link"
  class:mk-week-on={state.week}
  class:mk-far-dim={state.dimmed}
  data-kind="pathway"
  data-id={link.route}
  data-reveal={blank ? blank[0] : undefined}
  data-reveal-also={blank && blank.length > 1 ? blank.slice(1).join(' ') : undefined}
  data-reveal-group={blank ? 'routes' : undefined}
  role="img"
  aria-label={label}
>
  <title>{label}</title>
  {#if state.week}
    <path class="mk-route-band" d={link.d} />
  {/if}
  <path class="mk-far-link-casing" d={link.d} />
  <path class="mk-far-link-line" d={link.d} />
  <path class="mk-route-hit" d={link.d} />
</g>
