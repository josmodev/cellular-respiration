<!--
  Tegnet for et multienzymkompleks på kartet (PDH-komplekset): delenzymene side om side
  som én kapsel på sporet, mellom substratstasjonen og trinnummeret, med koenzymene til
  hvert delenzym ved siden av. Geometrien regnes ut i complex.ts, og alle navn kommer fra
  enzymets `subunits` i innholdet.

  Vises på nivået «reaksjon» og innover. Et klikk velger trinnet (fanges av MapCanvas via
  data-kind/data-id). Trinnummeret og enzymnavnet i MapEdge er det som kan nås med
  tastatur, så tegnet her er ikke et eget tastaturstopp. Er enzymnavnet skjult for
  selvtest, står cellene tomme: delenzymene ville røpet hvilket enzym det er. Er
  kofaktorbuen skjult (en øvingsmaske, `cofactors`), står ikke koenzymene ved delenzymene
  heller: de er svaret på et kort om kofaktorer.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import './complex.css'
  import { COMPLEX, type ComplexGlyph, complexText } from './complex'
  import type { EdgeView } from './view'

  interface Props {
    view: EdgeView
    glyph: ComplexGlyph
    selected: boolean
    /** Enzymnavnet er skjult («Skjul navn») og ikke avslørt. */
    nameHidden: boolean
    /** Kofaktorene er skjult (øvingsmasken, gruppen `cofactors`). */
    cofactorsHidden?: boolean
  }

  let { view, glyph, selected, nameHidden, cofactorsHidden = false }: Props = $props()

  const lead = $derived(view.edge.lead)
  const label = $derived(
    nameHidden || !view.enzyme
      ? view.stepLabel
      : cofactorsHidden
        ? view.enzyme.name.nb
        : `${view.enzyme.name.nb}: ${complexText(glyph)}`,
  )
</script>

<g
  class="mk-complex lod-near"
  class:mk-selected={selected}
  class:mk-week-dim={view.dimmed}
  style:--mk-halo={view.halo}
  style:transform="translate({lead.x}px, {lead.y}px) scale(var(--ls))"
  data-kind="reaction"
  data-id={view.reaction.id}
  role="img"
  aria-label={label}
>
  <rect
    class="mk-complex-body"
    x={glyph.x}
    y={glyph.y}
    width={glyph.w}
    height={glyph.h}
    rx={glyph.h / 2}
  />
  {#each glyph.units as unit, i (unit.id)}
    {#if i > 0}
      <line
        class="mk-complex-divider"
        x1={unit.x}
        y1={glyph.y + 3}
        x2={unit.x}
        y2={glyph.y + glyph.h - 3}
      />
    {/if}
    {#if !nameHidden}
      <text
        class="mk-complex-unit"
        x={unit.x + unit.w / 2}
        y="0"
        font-size={COMPLEX.unitFont}
        text-anchor="middle"
        dominant-baseline="central"
      >
        {unit.label}
      </text>
      {#each cofactorsHidden ? [] : unit.cofactors as cofactor, row (row)}
        <text
          class="mk-complex-cofactor"
          x={unit.x + unit.w / 2}
          y={unit.cofactorY[row]}
          font-size={COMPLEX.cofactorFont}
          text-anchor="middle"
          dominant-baseline="central"
        >
          {cofactor}
        </text>
      {/each}
    {/if}
  {/each}
</g>
