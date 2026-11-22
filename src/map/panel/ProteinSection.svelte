<!--
  «3D-struktur» i informasjonspanelet, som sammenleggbar seksjon: proteinstrukturene (proteins/*.yaml) som hører til et
  enzym eller en metabolitt (hormon). Tegner ingenting når det ikke finnes noen.

  Oppslagene og visningskortet (src/protein/) hentes først når et panel trenger dem, så de
  ikke er med i appens første nedlasting. Selve 3D-biblioteket hentes enda senere, når
  brukeren trykker «Vis 3D-struktur».
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { PANEL_UI } from '../nb'
  import Disclosure from './Disclosure.svelte'

  interface Props {
    graph: Graph
    enzymeId?: string
    metaboliteId?: string
  }

  let { graph, enzymeId, metaboliteId }: Props = $props()

  let proteins = $state<typeof import('../../protein') | null>(null)

  $effect(() => {
    let cancelled = false
    import('../../protein')
      .then((module) => {
        if (!cancelled) proteins = module
      })
      .catch(() => {
        // Uten nett kan delen ikke hentes. Panelet vises da uten 3D-struktur.
      })
    return () => {
      cancelled = true
    }
  })

  const entries = $derived.by(() => {
    if (!proteins) return []
    const index = proteins.proteinIndex(graph)
    if (enzymeId !== undefined) return index.byEnzyme.get(enzymeId) ?? []
    if (metaboliteId !== undefined) return index.byMetabolite.get(metaboliteId) ?? []
    return []
  })
</script>

{#if proteins && entries.length > 0}
  {@const ProteinViewer = proteins.ProteinViewer}
  <!-- Visningskortene tegnes først når seksjonen åpnes (design/SPEC.md 3.3). -->
  <Disclosure
    type="protein"
    icon="box"
    title={PANEL_UI.protein}
    summary={entries.map((entry) => entry.name.nb).join(' · ')}
    lazy
  >
    <div class="dp-proteins">
      {#each entries as entry (entry.id)}
        <ProteinViewer {entry} height={300} />
      {/each}
    </div>
  </Disclosure>
{/if}

<style>
  .dp-proteins {
    display: grid;
    gap: var(--space-4);
  }
</style>
