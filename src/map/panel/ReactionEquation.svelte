<!--
  Reaksjonsligningen for ett trinn: hovedstoffene på første linje, sidestoffene under, og
  det som driver reaksjonen uten å stå i ligningen (drivenBy, H⁺ gjennom ATP-syntasen).
  Brukes av detaljpanelet og av kortene i reisen. Alt kommer fra innholdet.

  - Ved transport står samme stoff på begge sider: kompartmentet står da ved hvert stoff.
  - Halve koeffisienter står som brøk («½ oksygen»).
  - En transportør og et enzym som drives av en gradient får en nøytral pil, ikke den røde
    pilen for et irreversibelt trinn.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { productsOf, substratesOf } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Participant, Reaction } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { formatCoefficient, reactionKind, UI } from '../nb'
  import { metaboliteHidden } from './selftest'

  interface Props {
    graph: Graph
    reaction: Reaction
  }

  let { graph, reaction }: Props = $props()

  const sides = $derived({
    mainIn: substratesOf(reaction, 'forward', 'main'),
    mainOut: productsOf(reaction, 'forward', 'main'),
    coIn: substratesOf(reaction, 'forward', 'co'),
    coOut: productsOf(reaction, 'forward', 'co'),
  })
  const kind = $derived(reactionKind(reaction))

  function nameOf(p: Participant): string {
    const metabolite = graph.metabolites.get(p.m)
    if (!metabolite) return p.m
    return p.role === 'main' ? metabolite.name.nb : shortName(metabolite.name)
  }

  function roomName(id: string): string {
    return graph.compartments.get(id)?.name.nb ?? id
  }
</script>

{#snippet participants(list: Participant[])}
  {#each list as p, i (i)}
    {#if i > 0}<span aria-hidden="true">+</span>{/if}
    {#if p.role === 'main' && metaboliteHidden(graph, p.m)}
      <span>
        {formatCoefficient(p.n)}<button
          type="button"
          class="dp-blank"
          onclick={() => app.reveal('metabolites', p.m)}
          aria-label={UI.hiddenName}
        >
          ?
        </button>
      </span>
    {:else}
      <button
        type="button"
        class="dp-link"
        onclick={() => app.select({ kind: 'metabolite', id: p.m })}
      >
        {formatCoefficient(p.n)}{nameOf(p)}
      </button>
    {/if}
    <!-- Ved transport står samme stoff på begge sider. Da sier kompartmentet hvor det er. -->
    {#if p.at && graph.compartments.get(p.at)}
      <span class="dp-where">{graph.compartments.get(p.at)?.name.nb}</span>
    {/if}
  {/each}
{/snippet}

{#snippet arrow()}
  <span
    class="dp-arrow"
    class:dp-arrow-irreversible={kind === 'irreversible'}
    title={kind === 'reversible'
      ? UI.reversible
      : kind === 'irreversible'
        ? UI.irreversible
        : undefined}
  >
    {kind === 'reversible' ? '⇌' : '→'}
  </span>
{/snippet}

<div class="dp-equation" aria-label={UI.equation}>
  <p class="dp-equation-row">
    {@render participants(sides.mainIn)}
    {@render arrow()}
    {@render participants(sides.mainOut)}
  </p>
  {#if sides.coIn.length + sides.coOut.length > 0}
    <!--
      Brukes et sidestoff uten at noe sidestoff dannes (vann i fumarase), står det som
      «+ H₂O». En pil uten noe etter seg ville sett ut som en mangel.
    -->
    <p class="dp-equation-row">
      {#if sides.coOut.length === 0}
        <span aria-hidden="true">+</span>
        {@render participants(sides.coIn)}
        <span class="dp-muted dp-small">({UI.cofactorUsedOnly})</span>
      {:else}
        {@render participants(sides.coIn)}
        {@render arrow()}
        {@render participants(sides.coOut)}
      {/if}
    </p>
  {/if}
  <!--
    Det som driver reaksjonen uten å stå i ligningen: H⁺ som strømmer gjennom
    ATP-syntasen, i et antall kilden ikke oppgir.
  -->
  {#each reaction.drivenBy as flow, i (i)}
    <p class="dp-equation-row">
      <span class="dp-muted dp-small">{UI.drivenBy}</span>
      <button
        type="button"
        class="dp-link"
        onclick={() => app.select({ kind: 'metabolite', id: flow.m })}
      >
        {nameOf({ m: flow.m, side: 'in', role: 'co', n: 1 })}
      </button>
      <span class="dp-muted dp-small">
        {UI.drivenByFlow(roomName(flow.from), roomName(flow.to))}
        {UI.drivenByNoCount}
      </span>
    </p>
  {/each}
</div>
