<!--
  En vei som ikke er tegnet ennå, i nivået «celle»: en prikket strek fra knutepunktet den
  går fra, og en ring eller spiral for en syklus (src/derive/far.ts, FarHint). Aldri en
  boks. Prikkene står i familiens farge blandet inn i det dempede blekket. Fremhevet av
  ukevalget eller et tema får streken båndet under seg, som en tegnet vei. Bryteren
  «Planlagte veier» i panelet «Lag» skjuler den (far.css).

  Streken vises fra trinnet der navnet vises (mk-show-t0 …), og på alle trinn når veien er
  fremhevet. Et klikk velger veien (data-kind/data-id, fanges av MapCanvas).
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { FAR_TIERS, type FarRoute } from '../derive/far'
  import { type FarState, tierClasses } from './farView'

  interface Props {
    route: FarRoute
    state: FarState
    selected?: boolean
    /** Veinavnet er skjult: et klikk på streken avslører navnet først. */
    blank?: boolean
  }

  let { route, state, selected = false, blank = false }: Props = $props()

  const shown = $derived(
    tierClasses(
      FAR_TIERS.filter((tier) => tier >= route.from),
      'mk-show-t',
    ),
  )
</script>

{#if route.hint}
  <g
    class="mk-hint mk-rank-{route.rank} {shown}"
    class:mk-week-on={state.week}
    class:mk-forced={state.forced}
    class:mk-far-dim={state.dimmed}
    class:mk-selected={selected}
    style:--fam="var(--fam-{route.family})"
    data-kind="pathway"
    data-id={route.pathway}
    data-pathway={route.pathway}
    data-far-route=""
    data-reveal={blank ? route.pathway : undefined}
    data-reveal-group={blank ? 'routes' : undefined}
    aria-hidden="true"
  >
    {#if state.week}
      <path class="mk-route-band" d={route.hint.d} />
    {/if}
    <path class="mk-hint-line" d={route.hint.d} />
    <path class="mk-route-hit" d={route.hint.d} />
  </g>
{/if}
