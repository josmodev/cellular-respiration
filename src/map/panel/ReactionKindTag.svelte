<!--
  Merket for hva slags trinn en reaksjon er: reversibel (⇌), irreversibel (→, rødt),
  transport over membranen, eller drevet av en gradient (ATP-syntasen). Transportører og
  ATP-syntasen får ikke «irreversibel» (INTEGRATION.md 7.4). Står det i innholdet at
  reversibiliteten ikke er fra forelesningene (`reversibleInLecture: false`), merkes det.
  Et listeelement i .dp-tags.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Reaction } from '../../model/schema'
  import { reactionKind, UI } from '../nb'

  interface Props {
    graph: Graph
    reaction: Reaction
  }

  let { graph, reaction }: Props = $props()

  const kind = $derived(reactionKind(reaction))
  /** Stoffet gradienten er av («H⁺»), fra drivenBy i innholdet. */
  const driver = $derived.by(() => {
    const id = reaction.drivenBy[0]?.m
    const metabolite = id ? graph.metabolites.get(id) : undefined
    return metabolite ? shortName(metabolite.name) : (id ?? '')
  })
</script>

<li class="dp-tag" class:dp-tag-irreversible={kind === 'irreversible'}>
  {#if kind === 'reversible' || kind === 'irreversible'}
    <span aria-hidden="true">{kind === 'reversible' ? '⇌' : '→'}</span>
    {kind === 'reversible' ? UI.reversible : UI.irreversible}
    {#if reaction.reversibleInLecture === false}
      <span class="badge badge-addition">{UI.notFromLecture}</span>
    {/if}
  {:else if kind === 'transport'}
    {UI.transportTag}
  {:else}
    {UI.drivenTag(driver)}
  {/if}
</li>
