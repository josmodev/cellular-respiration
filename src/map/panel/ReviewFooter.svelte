<!--
  Kontrollstatus og kilder nederst i detaljpanelet. Tar én eller flere innføringer
  (for et trinn: reaksjonen og enzymet), hver med sin egen status.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import type { Review, SourceRef } from '../../model/schema'
  import { UI } from '../nb'

  interface Props {
    graph: Graph
    items: readonly { label?: string; review: Review }[]
  }

  let { graph, items }: Props = $props()

  /** «Forelesning «Glykolyse» …, høsten 2026, s. 8»: uten punktum midt i, med ett til slutt. */
  function cite(ref: SourceRef): string {
    const citation = (graph.sources.get(ref.source)?.citation ?? ref.source)
      .trim()
      .replace(/[.\s]+$/, '')
    return ref.loc ? `${citation}, ${ref.loc.replace(/[.\s]+$/, '')}.` : `${citation}.`
  }
</script>

<footer class="dp-review">
  {#each items as item, i (i)}
    <div class="dp-review-block">
      <p class="dp-review-head">
        {#if item.label}<strong>{item.label}</strong>{/if}
        {#if item.review.status === 'checked'}
          <span class="badge badge-checked">{UI.checked}</span>
          <span>{UI.checkedHint}{item.review.checkedOn ? ` ${item.review.checkedOn}` : ''}.</span>
        {:else}
          <span class="badge badge-draft">{UI.draft}</span>
          <span>{UI.draftHint}</span>
        {/if}
      </p>
      {#if item.review.sources.length > 0}
        <ul aria-label={UI.sources}>
          {#each item.review.sources as ref, j (j)}
            <li>{cite(ref)}</li>
          {/each}
        </ul>
      {/if}
      {#if item.review.note}
        <p><strong>{UI.note}:</strong> {item.review.note}</p>
      {/if}
    </div>
  {/each}
</footer>
