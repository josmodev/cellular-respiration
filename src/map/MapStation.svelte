<!--
  Én metabolitt på kartet: stasjonsmerket og navnet ved siden av. Et knutepunkt (hub)
  tegnes større, med kjerne. Når navnet er skjult, står det en blank etikett i stedet,
  og hele stasjonen bærer data-reveal: første klikk avslører navnet, neste velger den.
  Klikk fanges av MapCanvas via data-kind/data-id og data-reveal.

  På innerste zoomnivå står navnet over strukturformelen i stedet (MapStructure.svelte).
  Da skjules etiketten her av map.css, for stasjoner som har en strukturformel.
-->
<svelte:options namespace="svg" />

<script lang="ts" module>
  import { granuleArt } from './granule'
  // Figuren er lik for alle korn og regnes ut én gang.
  const GRANULE_ART = granuleArt()
</script>

<script lang="ts">
  import { GLYPH, GRANULE } from '../derive/layout'
  import { app } from '../store/app.svelte'
  import { FIXED_BLANK } from './mask'
  import { blankAria, UI } from './nb'
  import type { StationView } from './view'

  interface Props {
    view: StationView
    selected: boolean
    nameHidden: boolean
    /**
     * «Spør meg først» venter på svaret, og stasjonen er det trinnet danner: navnet står
     * blankt, men er ingen avsløringsknapp (svaret vises i reiseloggen).
     */
    blank?: boolean
    /** Utenfor ukevalget («Moduluke»): tones ned, men kan fortsatt velges. */
    dimmed?: boolean
  }

  let { view, selected, nameHidden, blank = false, dimmed = false }: Props = $props()

  /** Navnet står blankt: skjult med «Skjul navn», eller holdt tilbake av spørsmålet. */
  const empty = $derived(nameHidden || blank)

  const node = $derived(view.node)
  // Et korn (glykogen) tegnes som en figur. Den er lik for alle korn og regnes ut én gang.
  const granule = $derived(node.glyph === 'granule' && !view.ghost ? GRANULE_ART : null)
  const place = $derived(view.placement)
  // Der forkortelsen står ved stasjonen, er også den blanke etiketten kort. Med `short: mid`
  // står forkortelsen bare i nivået «vei»: der er etiketten kort, lenger inne full.
  // Med fast lengde (øktmasken) har alle blanke stoffnavn samme bredde: at forkortelsen står
  // ved stasjonen, ville ellers røpe noe om navnet.
  const fixed = $derived(app.fixedBlanks)
  const hiddenWidth = $derived(
    fixed ? FIXED_BLANK.station : node.short === true ? GLYPH.hiddenShortWidth : GLYPH.hiddenWidth,
  )
  const hiddenX = (width: number) =>
    place.anchor === 'start'
      ? place.dx
      : place.anchor === 'end'
        ? place.dx - width
        : place.dx - width / 2
</script>

<g
  class="mk-station lod-mid"
  class:mk-hub={node.hub}
  class:mk-granule={granule !== null}
  class:mk-ghost={view.ghost}
  class:mk-has-structure={view.structure !== null}
  class:mk-selected={selected}
  class:mk-week-dim={dimmed}
  style:transform="translate({node.x}px, {node.y}px)"
  data-kind="metabolite"
  data-id={view.metabolite.id}
  data-node={view.ghost ? undefined : node.key}
  data-reveal={nameHidden ? view.metabolite.id : undefined}
  data-reveal-group="metabolites"
  role="button"
  tabindex="0"
  aria-label={nameHidden
    ? blankAria(UI.hiddenMetabolite, app.clickReveals)
    : blank
      ? UI.hiddenStep
      : view.name}
  aria-pressed={selected}
>
  {#if granule}
    <!--
      Glykogenkornet, i verdensenheter: det vokser med kartet. Kjeder av glukoseenheter
      forgrener seg ut fra proteinet i midten. De ytterste enhetene (sekskantene) er
      endene, der enzymene setter på og spalter av.
    -->
    <circle class="mk-station-halo" r={GRANULE.radius + 6} />
    <circle class="mk-station-hit" r={GRANULE.radius} />
    <circle class="mk-station-dot" r={GRANULE.radius} />
    <g class="mk-granule-art" aria-hidden="true">
      <path class="mk-granule-bonds" d={granule.bonds} />
      {#each granule.units as unit, i (i)}
        <circle class="mk-granule-unit" cx={unit.x} cy={unit.y} r={granule.unit} />
      {/each}
      {#each granule.branches as branch, i (i)}
        <circle class="mk-granule-branch" cx={branch.x} cy={branch.y} r={granule.unit * 1.35} />
      {/each}
      <path class="mk-granule-ends" d={granule.ends} />
      <circle class="mk-granule-core" r={granule.core} />
    </g>
  {:else}
    <g style:transform="scale(var(--ls))">
      <circle class="mk-station-halo" r={view.radius + 7} />
      <circle class="mk-station-hit" r="17" />
      <circle class="mk-station-dot" r={view.radius} />
      {#if node.hub}
        <circle class="mk-station-core" r={view.radius - 5} />
      {/if}
    </g>
  {/if}
  <g
    class="mk-station-label"
    style:transform="translate({place.wx ?? 0}px, {place.wy ?? 0}px) scale(var(--ls))"
  >
    {#if empty}
      <rect
        class="mk-hidden-pill"
        class:lod-near={view.midName !== null && !fixed}
        x={hiddenX(hiddenWidth)}
        y={place.dy - GLYPH.hiddenHeight / 2}
        width={hiddenWidth}
        height={GLYPH.hiddenHeight}
        rx={GLYPH.hiddenHeight / 2}
      />
      {#if view.midName !== null && !fixed}
        <rect
          class="mk-hidden-pill lod-mid-only"
          x={hiddenX(GLYPH.hiddenShortWidth)}
          y={place.dy - GLYPH.hiddenHeight / 2}
          width={GLYPH.hiddenShortWidth}
          height={GLYPH.hiddenHeight}
          rx={GLYPH.hiddenHeight / 2}
        />
      {/if}
    {:else}
      <text
        class="mk-station-name"
        class:lod-near={view.midName !== null}
        x={place.dx}
        y={place.dy}
        text-anchor={place.anchor}
        dominant-baseline="central"
      >
        {view.name}{#if view.abbr}<tspan class="mk-abbr lod-near" dx="6">{view.abbr}</tspan>{/if}
      </text>
      {#if view.midName !== null}
        <!-- Nivået «vei»: forkortelsen alene (`short: mid`). -->
        <text
          class="mk-station-name lod-mid-only"
          x={place.dx}
          y={place.dy}
          text-anchor={place.anchor}
          dominant-baseline="central"
        >
          {view.midName}
        </text>
      {/if}
    {/if}
  </g>
</g>
