<!--
  Strukturformel som <g>, til bruk inne i en annen <svg> (kartet).

  Størrelsen styres av `size` = piksler (brukerenheter) per bindingslengde, slik at alle
  molekyler tegnes i samme målestokk og kan sammenlignes. Boksen tegningen opptar fås fra
  structureBox() i geometry.ts med samme valg, flyttet med structureOffset().

  Plassering: `anchor="center"` (standard) midtstiller hver tegning på sin egen boks. Det
  passer for én tegning alene, men to tegninger av et par (ATP og ADP) får da ikke de felles
  atomene på samme sted. For par: bruk `alignAtom` (et atom som finnes i begge, f.eks.
  `C1R`) eller `anchor="origin"` der origo er felles. structureDetail() i geometry.ts sier hvor
  mye som er lesbart ved en gitt størrelse på skjermen (size ganget med kartets zoom).

  Farger: strek og tekst bruker currentColor. Alt kan overstyres med CSS-variabler på et
  element utenfor:
    --structure-bond, --structure-text      strek og tekst (standard currentColor)
    --structure-o, --structure-p, --structure-n, --structure-s   heteroatomer
    --structure-number                      karbonnumre
    --structure-highlight                   bakgrunnen bak det som er uthevet
    --structure-group, --structure-group-fill   omriss og fyll i boksen til en forkortet del
    --structure-font, --structure-font-weight
  Uten farger (colorAtoms = false) er tegningen fortsatt entydig: grunnstoffene står
  som bokstaver, og utheving vises også med fetere strek og skrift.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import {
    layoutStructure,
    structureOffset,
    type AbbreviationLevel,
    type StructureGeometry,
  } from './geometry'
  import type { Structure } from './schema'

  interface Props {
    structure: Structure
    /** Piksler per bindingslengde. */
    size?: number
    /** Hvor i den ytre SVG-en tegningen plasseres. */
    x?: number
    y?: number
    /** `center`: midten av tegningen ligger i (x, y). `origin`: strukturens eget origo. */
    anchor?: 'center' | 'origin'
    /**
     * Atom-id som skal ligge nøyaktig i (x, y); går foran `anchor`. For par som skal ligge
     * oppå hverandre (ATP/ADP, NAD⁺/NADH, naboer i syklusen): gi begge samme (x, y) og
     * atomene som svarer til hverandre, så står alt som er felles stille.
     */
    alignAtom?: string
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
    /** Ferdig utregnet geometri (da brukes ikke valgene over). */
    geometry?: StructureGeometry
  }

  let {
    structure,
    size = 28,
    x = 0,
    y = 0,
    anchor = 'center',
    alignAtom,
    showNumbers = false,
    numbering = 'own',
    compactPhosphate = false,
    phosphateStyle = 'text',
    compactCarboxylate = false,
    abbreviation = 0,
    highlightTags = [],
    colorAtoms = true,
    geometry,
  }: Props = $props()

  const drawn = $derived(
    geometry ??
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
  const offset = $derived(
    structureOffset(structure, drawn.box, { x, y, anchor, alignAtom, scale: size }),
  )
</script>

<g
  class="structure"
  class:plain={!colorAtoms}
  data-structure={structure.id}
  transform="translate({offset.x} {offset.y})"
>
  {#if drawn.halos.length > 0}
    <g class="halo">
      {#each drawn.halos as halo, i (i)}
        {#if halo.x1 === halo.x2 && halo.y1 === halo.y2}
          <circle cx={halo.x1} cy={halo.y1} r={halo.width / 2} />
        {:else}
          <line
            x1={halo.x1}
            y1={halo.y1}
            x2={halo.x2}
            y2={halo.y2}
            stroke-width={halo.width}
            stroke-linecap="round"
          />
        {/if}
      {/each}
    </g>
  {/if}
  {#each drawn.lines as line, i (i)}
    <line
      class="bond"
      x1={line.x1}
      y1={line.y1}
      x2={line.x2}
      y2={line.y2}
      stroke-width={line.highlight ? line.width * 1.35 : line.width}
      stroke-linecap="round"
    />
  {/each}
  {#each drawn.polygons as polygon, i (i)}
    <polygon class="wedge" points={polygon.points} />
  {/each}
  {#each drawn.circles as circle, i (i)}
    <circle
      class="symbol"
      cx={circle.cx}
      cy={circle.cy}
      r={circle.r}
      stroke-width={circle.highlight ? circle.width * 1.35 : circle.width}
    />
  {/each}
  {#each drawn.boxes as box (box.id)}
    <rect
      class="group-box"
      class:lit={box.highlight}
      data-group={box.id}
      x={box.x}
      y={box.y}
      width={box.width}
      height={box.height}
      rx={box.radius}
      stroke-width={box.highlight ? box.strokeWidth * 1.35 : box.strokeWidth}
    />
  {/each}
  {#each drawn.texts as text, i (i)}
    <text
      class="{text.kind} el-{text.element ?? 'none'}"
      class:lit={text.highlight}
      x={text.x}
      y={text.y}
      font-size={text.size}
      textLength={text.length}
      lengthAdjust={text.length ? 'spacingAndGlyphs' : undefined}
    >
      {text.text}
    </text>
  {/each}
</g>

<style>
  .structure {
    font-family: var(
      --structure-font,
      var(--font-structure, 'Helvetica Neue', Helvetica, Arial, sans-serif)
    );
    font-weight: var(--structure-font-weight, 500);
    font-style: normal;
    letter-spacing: 0;
  }

  .bond {
    stroke: var(--structure-bond, currentColor);
    fill: none;
  }

  .wedge {
    fill: var(--structure-bond, currentColor);
    stroke: none;
  }

  .symbol {
    fill: none;
    stroke: var(--structure-p, #c2610c);
  }

  /* Felles gjennomsiktighet for hele laget, så overlappende flekker ikke blir mørkere. */
  .halo {
    opacity: 0.48;
  }

  .halo circle {
    fill: var(--structure-highlight, #f2a900);
  }

  .halo line {
    stroke: var(--structure-highlight, #f2a900);
  }

  text {
    fill: var(--structure-text, currentColor);
    stroke: none;
    text-anchor: middle;
    user-select: none;
  }

  text.el-O {
    fill: var(--structure-o, #e03131);
  }

  text.el-P {
    fill: var(--structure-p, #c2610c);
  }

  text.el-N {
    fill: var(--structure-n, #3b6fe0);
  }

  text.el-S {
    fill: var(--structure-s, #a37b00);
  }

  text.number {
    fill: var(--structure-number, currentColor);
    font-weight: 400;
    opacity: 0.72;
  }

  text.lit {
    font-weight: 700;
  }

  .group-box {
    fill: var(--structure-group-fill, color-mix(in srgb, currentColor 7%, transparent));
    stroke: var(--structure-group, currentColor);
    stroke-opacity: 0.6;
  }

  text.group {
    font-weight: 500;
  }

  .plain text,
  .plain .symbol {
    fill: var(--structure-text, currentColor);
  }

  .plain .symbol {
    fill: none;
    stroke: var(--structure-bond, currentColor);
  }
</style>
