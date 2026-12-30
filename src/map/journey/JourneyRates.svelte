<!--
  Omregningstallene reisen gjør bærerne om til ATP med (rates i reisefilen), slik de står i
  content/facts.yaml: hva tallet er, tallet, og kilden med sidetall. Står ved ATP-syntasen
  og i sluttregnskapet.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import type { Journey } from '../../model/journey'

  interface Props {
    graph: Graph
    journey: Journey
  }

  let { graph, journey }: Props = $props()

  const rates = $derived(
    Object.values(journey.rates)
      .map((id) => graph.facts.get(id))
      .filter((fact) => fact !== undefined)
      .map((fact) => ({
        id: fact.id,
        text: `${fact.about}: ${fact.value}`,
        sources: fact.review.sources.map((ref) => {
          const source = graph.sources.get(ref.source)
          const name = source?.short ?? source?.citation ?? ref.source
          return ref.loc ? `${name}, ${ref.loc}` : name
        }),
      })),
  )
</script>

<ul class="jl-rates">
  {#each rates as rate (rate.id)}
    <li>
      {rate.text}
      {#if rate.sources.length > 0}<span class="jl-muted">({rate.sources.join('; ')})</span>{/if}
    </li>
  {/each}
</ul>
