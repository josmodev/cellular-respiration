<!--
  Strukturformel som frittstående <svg>. Samme tegning som StructureG.svelte (som brukes
  inne i kartets SVG); se der for CSS-variablene.

  <svg>-elementet får nøyaktig den størrelsen tegningen trenger ved valgt `size`
  (piksler per bindingslengde), slik at flere molekyler ved siden av hverandre har
  samme målestokk.
-->
<script lang="ts">
  import { layoutStructure, type AbbreviationLevel } from './geometry'
  import type { Structure } from './schema'
  import StructureG from './StructureG.svelte'

  interface Props {
    structure: Structure
    /** Piksler per bindingslengde. */
    size?: number
    showNumbers?: boolean
    /** `own`: molekylets egne karbonnumre. `origin`: nummeret i heksosen (se geometry.ts). */
    numbering?: 'own' | 'origin'
    compactPhosphate?: boolean
    phosphateStyle?: 'text' | 'symbol'
    /** Skriv karboksylat som «COO⁻». */
    compactCarboxylate?: boolean
    /** Forkortingsnivå for store molekyler: 0 = alt, 1 og 2 = deler slått sammen til bokser. */
    abbreviation?: AbbreviationLevel
    highlightTags?: readonly string[]
    /** Fargelegg O, P, N og S. */
    colorAtoms?: boolean
    /** Navn for skjermlesere, f.eks. «Strukturformel for glukose». */
    title?: string
  }

  let {
    structure,
    size = 28,
    showNumbers = false,
    numbering = 'own',
    compactPhosphate = false,
    phosphateStyle = 'text',
    compactCarboxylate = false,
    abbreviation = 0,
    highlightTags = [],
    colorAtoms = true,
    title,
  }: Props = $props()

  const geometry = $derived(
    layoutStructure(structure, {
      scale: size,
      showNumbers,
      numbering,
      compactPhosphate,
      phosphateStyle,
      compactCarboxylate,
      abbreviation,
      highlightTags,
    }),
  )
  const box = $derived(geometry.box)
</script>

<svg
  class="structure-svg"
  width={box.width}
  height={box.height}
  viewBox="{box.x} {box.y} {box.width} {box.height}"
  role="img"
  aria-label={title ?? structure.drawnAs}
>
  <StructureG {structure} {geometry} {colorAtoms} anchor="origin" />
</svg>

<style>
  .structure-svg {
    display: block;
    max-width: 100%;
    height: auto;
    overflow: visible;
  }
</style>
