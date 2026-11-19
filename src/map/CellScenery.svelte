<!--
  Celletegningen: cellen, mitokondriet og organellene som kulisser bak veiene. Alt her er
  pynt uten egen betydning for skjermlesere, og ingenting kan klikkes eller få fokus.

  Formene er regnet ut på forhånd (src/cell/build.ts). Hvert membranomriss skrives én gang
  i <defs> og brukes om igjen med <use> til fyll, membranbånd og lys kjerne. Mens man
  zoomer, endres bare variablene --mw og --mc på <svg> (båndets og kjernens bredde), og
  på innerste nivå flisene i lipidlaget.
-->
<script lang="ts">
  import type { MembraneSpec } from '../cell/bilayer'
  import { type CellArt, GLYPHS, MEMBRANE_GROUPS } from '../cell/build'
  import type { MembraneGroup } from '../model/schema'
  import LipidLayer from './LipidLayer.svelte'

  interface Props {
    art: CellArt
    spec: MembraneSpec
    /** Verdens størrelse [bredde, høyde]. */
    size: readonly [number, number]
    /** Synsfeltet i verdensenheter mens lipidene tegnes, ellers null (lipidlaget tegnes ikke). */
    view: readonly [number, number, number, number] | null
    /**
     * Membrangruppene ukevalget markerer («Moduluke»): de får en bred strek i ukefargen
     * bak membranbåndet, så membranen selv tegnes som før.
     */
    marked?: readonly MembraneGroup[]
  }

  let { art, spec, size, view, marked = [] }: Props = $props()

  /**
   * Proteinene i fire bunker: faste eller plassholdere, og nivået de tegnes fra (lod i
   * layout/cell.yaml). Tomme bunker tegnes ikke.
   */
  const proteinGroups = $derived(
    [
      { placeholder: false, lod: 'near' },
      { placeholder: false, lod: 'mid' },
      { placeholder: true, lod: 'mid' },
      { placeholder: true, lod: 'near' },
    ]
      .map((group) => ({
        ...group,
        proteins: art.proteins.filter(
          (p) => p.placeholder === group.placeholder && p.lod === group.lod,
        ),
      }))
      .filter((group) => group.proteins.length > 0),
  )
  const CENTRIOLE = { x: -22, y: -54, width: 44, height: 108, rx: 8 }
</script>

<g class="mk-cell" aria-hidden="true">
  <defs>
    {#each MEMBRANE_GROUPS as group (group)}
      <path id="mk-m-{group}" d={art.groupPath[group]} />
    {/each}
    <radialGradient
      id="mk-g-nucleus"
      gradientUnits="userSpaceOnUse"
      cx={art.nucleus.gradient.cx}
      cy={art.nucleus.gradient.cy}
      r={art.nucleus.gradient.r}
    >
      <stop offset="0" style="stop-color: var(--compartment-nucleus-glow)" />
      <stop offset="0.75" style="stop-color: var(--compartment-nucleus)" />
    </radialGradient>
  </defs>

  <rect class="mk-cell-extracellular" x="0" y="0" width={size[0]} height={size[1]} />
  <use href="#mk-m-plasma" class="mk-cell-cytosol" />

  <!-- cytoskjelett og frie ribosomer -->
  {#if art.centrosome}
    <path class="mk-cell-microtubule" d={art.centrosome.microtubules} />
    <circle
      class="mk-cell-pcm"
      cx={art.centrosome.c[0]}
      cy={art.centrosome.c[1]}
      r={art.centrosome.halo}
    />
    <g class="mk-cell-centriole">
      {#each art.centrosome.centrioles as transform (transform)}
        <g {transform}>
          <rect {...CENTRIOLE} />
          <path d="M-7 -46V46M7 -46V46" />
        </g>
      {/each}
    </g>
  {/if}
  <path class="mk-cell-mrna lod-mid" d={art.free.mrna} />
  <path class="mk-ribo-small mk-free lod-mid" d={art.free.small} />
  <path class="mk-ribo-big mk-free lod-mid" d={art.free.big} />

  <!-- cellekjernen -->
  <path d={art.nucleus.d} fill="url(#mk-g-nucleus)" />
  <path class="mk-cell-chromatin" d={art.nucleus.chromatin} />
  <path class="mk-cell-chromatin mk-clump lod-mid" d={art.nucleus.clumps} />
  <path class="mk-cell-chromatin-thread lod-mid" d={art.nucleus.threads} />
  <path class="mk-cell-nucleolus" d={art.nucleus.nucleolus} />
  <path class="mk-cell-nucleolus-spot lod-mid" d={art.nucleus.nucleolusSpots} />

  <!-- lumen: ER og kjernehylster (samme rom), Golgi, vesikler, lysosomer, peroksisomer -->
  <use href="#mk-m-envelope" class="mk-cell-er" />
  <use href="#mk-m-er" class="mk-cell-er" />
  <use href="#mk-m-golgi" class="mk-cell-golgi" />
  <use href="#mk-m-vesicle" class="mk-cell-vesicle" />
  <use href="#mk-m-lysosome" class="mk-cell-lysosome" />
  <path class="mk-cell-inclusion" d={art.grains.lysosome} />
  <use href="#mk-m-peroxisome" class="mk-cell-peroxisome" />
  <path class="mk-cell-grain" d={art.grains.peroxisome} />

  <!-- mitokondriene: intermembranrom, matriks, mtDNA -->
  <use href="#mk-m-mito-outer" class="mk-cell-ims" />
  <use href="#mk-m-mito-inner" class="mk-cell-matrix" />
  <path class="mk-cell-mtdna lod-mid" d={art.mtDNA} />

  <!-- en membran ukevalget markerer: bred strek bak båndet -->
  {#each marked as group (group)}
    <use href="#mk-m-{group}" class="mk-week-membrane" />
  {/each}

  <!-- membranene: bånd (alle nivåer), lys kjerne (fra «vei»), ribosomer, proteiner -->
  {#each MEMBRANE_GROUPS as group (group)}
    <use href="#mk-m-{group}" class="mk-mb" />
  {/each}
  <g class="lod-mid">
    {#each MEMBRANE_GROUPS as group (group)}
      <use href="#mk-m-{group}" class="mk-mc" />
    {/each}
  </g>
  <path class="mk-ribo-small" d={art.ribosomes.small} />
  <path class="mk-ribo-big" d={art.ribosomes.big} />

  {#snippet glyphs(proteins: typeof art.proteins)}
    {#each proteins as protein, i (i)}
      <g transform={protein.transform}>
        {#each GLYPHS[protein.kind].shapes as shape, j (j)}
          <path
            class:mk-site={shape.cls === 'site'}
            class:mk-arm={shape.cls === 'arm'}
            d={shape.d}
          />
        {/each}
      </g>
    {/each}
  {/snippet}
  <!--
    Plassholdere (GLUT, kompleks I–IV, ATP-syntase): stiplet, til veien som eier dem
    tegner dem selv. De fjernes fra layout/cell.yaml når membrantransport og oksidativ
    fosforylering bygges. GLUT tegnes først fra «reaksjon»: lenger ute står merket
    «fra blodet» oppå den.
  -->
  {#each proteinGroups as group (`${group.placeholder} ${group.lod}`)}
    <g class="mk-protein lod-{group.lod}" class:mk-placeholder={group.placeholder}>
      {@render glyphs(group.proteins)}
    </g>
  {/each}

  {#if view}
    <LipidLayer membranes={art.membranes} {spec} {view} />
  {/if}

  <!--
    Kjerneporene tegnes etter lipidlaget: ringen dekker hoderaden i enden av sekken, så
    poren leses som protein som sitter i membranen.
  -->
  <g class="mk-pore-ring lod-mid">
    {#each art.pores as pore, i (i)}
      <g transform={pore.transform}>
        {#each art.poreShape.rings as ring, j (j)}
          <rect {...ring} rx="9" />
        {/each}
      </g>
    {/each}
  </g>
  <g class="mk-pore-extra lod-near">
    {#each art.pores as pore, i (i)}
      <g transform={pore.transform}>
        <path d={art.poreShape.basket} />
        <ellipse cx="0" {...art.poreShape.basketRing} />
        <path d={art.poreShape.filaments} />
      </g>
    {/each}
  </g>
  <g class="lod-atom">
    {#each art.scaleMarks as mark, i (i)}
      <path class="mk-scale-mark" transform={mark.transform} d={mark.d} />
    {/each}
  </g>
</g>
