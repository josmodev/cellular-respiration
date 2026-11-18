<!--
  Det dobbelte lipidlaget på innerste zoomnivå: ett <g> med tre <path> per flis som er i
  synsfeltet (haler, hodekant, hodefyll). Monteres bare mens nivået er «atom».

  Lipidene regnes ut én gang og huskes så lenge tegningen lever: i en ledig stund etter
  at kartet er lastet (warmLipids), ellers første gang laget vises. Flisene i DOM-en
  skifter bare når synsfeltet krysser en flisgrense, ikke for hvert bilde.
-->
<script lang="ts" module>
  import { type BilayerIndex, indexBilayer, type MembraneSpec, TileCache } from '../cell/bilayer'
  import type { Membrane } from '../cell/build'

  interface Layer {
    index: BilayerIndex
    cache: TileCache
  }

  const layers = new WeakMap<readonly Membrane[], Layer>()

  function layerFor(membranes: readonly Membrane[], spec: MembraneSpec): Layer {
    let layer = layers.get(membranes)
    if (!layer) {
      const index = indexBilayer(membranes, spec)
      layer = { index, cache: new TileCache(index) }
      layers.set(membranes, layer)
    }
    return layer
  }

  /**
   * Regn ut lipidene på forhånd, så det ikke skjer i bildet der man zoomer inn på innerste
   * nivå. Kalles av kartet i en ledig stund etter lasting.
   */
  export function warmLipids(membranes: readonly Membrane[], spec: MembraneSpec): void {
    layerFor(membranes, spec)
  }
</script>

<script lang="ts">
  import { tileRange, tilesIn } from '../cell/bilayer'

  interface Props {
    membranes: readonly Membrane[]
    spec: MembraneSpec
    /** Synsfeltet i verdensenheter: [x0, y0, x1, y1]. */
    view: readonly [number, number, number, number]
  }

  let { membranes, spec, view }: Props = $props()

  const layer = $derived(layerFor(membranes, spec))
  // En tekst, slik at flisene bare regnes ut på nytt når synsfeltet krysser en flisgrense.
  const range = $derived(tileRange(spec, view).join(' '))
  const tiles = $derived.by(() => {
    const [c0, r0, c1, r1] = range.split(' ').map(Number)
    return layer.cache.show(tilesIn(layer.index, [c0, r0, c1, r1]))
  })
</script>

<g class="mk-lipids">
  {#each tiles as tile (tile.key)}
    <g data-lipids={tile.lipids}>
      <path class="mk-lipid-tail" d={tile.tails} />
      <path class="mk-lipid-head-edge" d={tile.heads} />
      <path class="mk-lipid-head" d={tile.heads} />
    </g>
  {/each}
</g>
