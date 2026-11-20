<!--
  Strukturformelen ved en stasjon, på innerste zoomnivå: tegningen (StructureG) i kartets
  egen SVG, med navnet rett over. Tegningen står i verdensenheter og vokser med kartet.
  Navnet holder samme størrelse på skjermen som de andre tekstene (skalert med --ls).

  Selvtest:
    navn skjult          tegningen står, navnet er en blank etikett («hvilket molekyl?»).
                         Ingenting her røper navnet: tegningen er skjult for skjermlesere,
                         og stasjonen ved siden av bærer den nøytrale etiketten.
    strukturer skjult    tegningen er en blank rute som avsløres med et klikk
                         («tegn molekylet selv»).
    holdt tilbake        «Spør meg først» venter (`blank`): både navnet og tegningen er
                         blanke, uten avsløringsknapp. Tegningen ville røpe svaret.

  Klikk fanges av MapCanvas via data-kind/data-id og data-reveal.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { CAPTION_HEIGHT, GLYPH, STRUCTURE } from '../derive/layout'
  import { StructureG } from '../structure'
  import { app } from '../store/app.svelte'
  import { blankAria, UI } from './nb'
  import type { StationStructure, StationView } from './view'

  interface Props {
    view: StationView
    structure: StationStructure
    selected: boolean
    /** Navnet er skjult («Skjul navn») og ikke avslørt. */
    nameHidden: boolean
    /** Tegningen er skjult («Strukturer») og ikke avslørt. */
    structureHidden: boolean
    compactPhosphate: boolean
    showNumbers: boolean
    numbering: 'own' | 'origin'
    /** Taggene den valgte reaksjonen uthever i denne tegningen. */
    highlightTags: readonly string[]
    /** Utenfor ukevalget («Moduluke»): tones ned, men kan fortsatt velges. */
    dimmed?: boolean
    /**
     * Holdt tilbake av spørsmålet i «Spør meg først»: navn og tegning står blanke, men er
     * ingen avsløringsknapp (svaret vises i reiseloggen).
     */
    blank?: boolean
  }

  let {
    view,
    structure,
    selected,
    nameHidden,
    structureHidden,
    compactPhosphate,
    showNumbers,
    numbering,
    highlightTags,
    dimmed = false,
    blank = false,
  }: Props = $props()

  const place = $derived(structure.placement)
  const box = $derived(place.box)
  const pillX = $derived(
    place.captionAnchor === 'start'
      ? 0
      : place.captionAnchor === 'end'
        ? -GLYPH.hiddenWidth
        : -GLYPH.hiddenWidth / 2,
  )
</script>

<g
  class="mk-structure"
  class:mk-selected={selected}
  class:mk-week-dim={dimmed}
  class:mk-lit={highlightTags.length > 0 && !structureHidden}
  data-kind="metabolite"
  data-id={view.metabolite.id}
  data-node={view.ghost ? undefined : view.node.key}
>
  <rect class="mk-structure-hit" x={box.x} y={box.y} width={box.w} height={box.h} rx="6" />
  {#if blank}
    <g class="mk-structure-blank mk-structure-held" aria-hidden="true">
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="6" />
    </g>
  {:else if structureHidden}
    <g
      class="mk-structure-blank"
      data-reveal={view.metabolite.id}
      data-reveal-group="structures"
      role="button"
      tabindex="0"
      aria-label={blankAria(UI.hiddenStructure, app.clickReveals)}
    >
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="6" />
      <text
        x={box.x + box.w / 2}
        y={box.y + box.h / 2}
        font-size={STRUCTURE.bond * 1.1}
        text-anchor="middle"
        dominant-baseline="central"
      >
        ?
      </text>
    </g>
  {:else}
    <g aria-hidden="true">
      <StructureG
        structure={structure.data}
        size={STRUCTURE.bond}
        x={structure.origin.x}
        y={structure.origin.y}
        anchor="origin"
        abbreviation={structure.form.abbreviation}
        compactCarboxylate={structure.form.compactCarboxylate}
        {compactPhosphate}
        {showNumbers}
        {numbering}
        {highlightTags}
      />
    </g>
  {/if}

  <!-- Navnet står over tegningen. Stasjonen ved siden av er den som har fokus og etikett. -->
  <g
    class="mk-structure-caption"
    style:transform="translate({place.caption.x}px, {place.caption.y}px) scale(var(--ls))"
    aria-hidden="true"
  >
    {#if blank}
      <rect
        class="mk-hidden-pill"
        x={pillX}
        y={-GLYPH.hiddenHeight}
        width={GLYPH.hiddenWidth}
        height={GLYPH.hiddenHeight}
        rx={GLYPH.hiddenHeight / 2}
      />
    {:else if nameHidden}
      <rect
        class="mk-hidden-pill"
        data-reveal={view.metabolite.id}
        data-reveal-group="metabolites"
        x={pillX}
        y={-GLYPH.hiddenHeight}
        width={GLYPH.hiddenWidth}
        height={GLYPH.hiddenHeight}
        rx={GLYPH.hiddenHeight / 2}
      />
    {:else}
      <text
        class="mk-station-name"
        y={-CAPTION_HEIGHT / 2}
        text-anchor={place.captionAnchor}
        dominant-baseline="central"
      >
        {view.name}{#if view.abbr}<tspan class="mk-abbr" dx="6">{view.abbr}</tspan>{/if}
      </text>
    {/if}
  </g>
</g>
