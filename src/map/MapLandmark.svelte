<!--
  Landemerkevarianten av en stasjon (src/derive/far.ts, FarLandmark): i nivået «celle» står
  bare knutepunktene på hovedlinjen, som en blink med navnet ved siden av. Starten (glukose
  i blodet) og målet (ATP til cellens arbeid) er stasjoner bare dette nivået har. På
  telefonen har de det korte navnet, og de minste landemerkene er en liten prikk uten navn.

  Klassene mk-show-t0 … er trinnene prikken vises på. Navnet har sine egne trinn
  (FarNameText). Et klikk velger stoffet (data-kind/data-id, fanges av MapCanvas). Med
  stoffnavnene skjult («Skjul navn») er navnet en strek som avsløres med et klikk.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { FAR_TIERS, type FarLandmark } from '../derive/far'
  import FarNameText from './FarNameText.svelte'
  import { type FarPlaceView, tierClasses } from './farView'

  interface Props {
    landmark: FarLandmark
    places: readonly FarPlaceView[]
    label: string
    /** Nodenøkkelen, når landemerket er en stasjon på kartet (ikke bare i dette nivået). */
    node?: string
    selected?: boolean
    dimmed?: boolean
    blank?: boolean
  }

  let {
    landmark,
    places,
    label,
    node,
    selected = false,
    dimmed = false,
    blank = false,
  }: Props = $props()

  const shown = $derived(
    tierClasses(
      FAR_TIERS.filter((tier) => tier >= landmark.from),
      'mk-show-t',
    ),
  )
  const named = $derived(
    tierClasses(
      FAR_TIERS.filter((tier) => landmark.name.places[tier]),
      'mk-named-t',
    ),
  )
</script>

<g
  class="mk-landmark {shown} {named}"
  class:mk-landmark-start={landmark.role === 'start'}
  class:mk-landmark-goal={landmark.role === 'goal'}
  class:mk-far-dim={dimmed}
  class:mk-selected={selected}
  class:mk-blank={blank}
  data-kind="metabolite"
  data-id={landmark.metabolite}
  data-node={node}
  data-reveal={blank ? landmark.metabolite : undefined}
  data-reveal-group={blank ? 'metabolites' : undefined}
  role="button"
  tabindex="0"
  aria-label={label}
>
  <g
    class="mk-landmark-dot"
    style:transform="translate({landmark.x}px, {landmark.y}px) scale(var(--nk))"
  >
    <circle class="mk-landmark-hit" r="12" />
    <circle class="mk-landmark-ring" r="6.4" />
    <circle class="mk-landmark-core" r="2.4" />
  </g>
  {#each places as view, i (i)}
    <FarNameText {view} {blank} />
  {/each}
</g>
