<!--
  Navnet på en vei i nivået «celle» (src/derive/far.ts): vannrett i landskapet, i den
  typografien rangen gir (hovedvei i sperrede store bokstaver med undertittel, vei, sidevei,
  planlagt vei i kursiv). Plassen er regnet ut på forhånd for hvert navnetrinn. Det lille
  kursive navnet i nivået «vei» står i MapPathwayName.

  Klassene mk-show-t0 … er trinnene navnet vises på. En fremhevet vei (mk-forced) får i
  tillegg navnet sitt på trinnene i mk-lit-t1 …, der far.ts har funnet en ledig plass.

  Navnet er en knapp (role="button", Enter og mellomrom fanges av MapCanvas): en tegnet vei
  flys til og får fokus, som veikortet gjorde før. En vei som ikke er tegnet, velges.
  Skjult («Skjul navn» → Veinavn) er navnet en strek. Et klikk avslører det.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { FAR_TIERS, type FarRoute } from '../derive/far'
  import type { FamilyInfo } from '../model/schema'
  import type { MasteryBadge } from '../quiz/mapMastery'
  import FarNameText from './FarNameText.svelte'
  import { type FarPlaceView, type FarState, tierClasses } from './farView'

  interface Props {
    route: FarRoute
    places: readonly FarPlaceView[]
    state: FarState
    label: string
    selected?: boolean
    /** Navnet er skjult for selvtest. */
    blank?: boolean
    /** Veien er i fokus: navnet får en strek under. */
    focused?: boolean
    /** Stoffnavnene er skjult: undertittelen, som nevner stoffene, utelates. */
    noSub?: boolean
    /** Familien veien hører til (layout/world.yaml, families): tegnet ved navnet. */
    family?: FamilyInfo | null
    /** Mestringsmerket ved navnet (SPEC.md §5.7), eller null. */
    badge?: MasteryBadge | null
  }

  let {
    route,
    places,
    state,
    label,
    selected = false,
    blank = false,
    focused = false,
    noSub = false,
    family = null,
    badge = null,
  }: Props = $props()

  const name = $derived(route.name)
  const shown = $derived(
    name
      ? tierClasses(
          FAR_TIERS.filter((tier) => name.places[tier]),
          'mk-show-t',
        )
      : '',
  )
  const lit = $derived(
    name
      ? tierClasses(
          FAR_TIERS.filter((tier) => name.lit[tier]),
          'mk-lit-t',
        )
      : '',
  )
</script>

{#if name}
  <g
    class="mk-far-name mk-far-{name.kind} {shown} {lit}"
    class:mk-week-on={state.week}
    class:mk-forced={state.forced}
    class:mk-far-dim={state.dimmed}
    class:mk-selected={selected}
    class:mk-focused={focused}
    class:mk-blank={blank}
    style:--fam="var(--fam-{route.family})"
    data-kind="pathway"
    data-id={route.pathway}
    data-pathway={route.pathway}
    data-far-route=""
    data-drawn={route.status === 'drawn' ? '' : undefined}
    data-reveal={blank ? route.pathway : undefined}
    data-reveal-group={blank ? 'routes' : undefined}
    role="button"
    tabindex="0"
    aria-label={label}
    aria-current={focused ? 'true' : undefined}
  >
    {#each places as view, i (i)}
      <FarNameText
        {view}
        flag={state.flagWeek}
        {blank}
        {noSub}
        family={family ? { id: route.family, info: family } : null}
        {badge}
      />
    {/each}
  </g>
{/if}
