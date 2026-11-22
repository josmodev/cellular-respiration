<!--
  Likningen for ett trinn i informasjonspanelet (design/SPEC.md 3.3), i en brønn:
  hovedstoffene på første linje i 16/600 med pilikon (rødt for irreversibel, likevektspil for
  reversibel) og sidestoffene under i 14/400. Det som driver reaksjonen uten å stå i
  likningen (drivenBy), står under brønnen. Pil og produkt brytes aldri fra hverandre. Alt
  kommer fra innholdet.

  Samme regler som ReactionEquation (reisekortet):
  - Ved transport står samme stoff på begge sider: kompartmentet står da ved hvert stoff, og
    hver side av likningen får sin egen linje (pilen først på produktlinjen).
  - Et stoff og kompartmentet det står i, brytes aldri fra hverandre.
  - Halve koeffisienter står som brøk («½ oksygen»).
  - En transportør og et enzym som drives av en gradient får en nøytral pil.
  - Et sidestoff som bare brukes, står som «+ H₂O (brukes)».
  - Under selvtest står en blank rute for et skjult hovedstoff.

  Props
    graph      innholdet
    reaction   trinnet
    caption    en linje under likningen (det engelske navnet på reaksjonen), eller utelatt
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { productsOf, substratesOf } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Participant, Reaction } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import Icon from '../../ui/Icon.svelte'
  import { formatCoefficient, reactionKind, UI } from '../nb'
  import { metaboliteHidden } from './selftest'

  interface Props {
    graph: Graph
    reaction: Reaction
    caption?: string
  }

  let { graph, reaction, caption }: Props = $props()

  const sides = $derived({
    mainIn: substratesOf(reaction, 'forward', 'main'),
    mainOut: productsOf(reaction, 'forward', 'main'),
    coIn: substratesOf(reaction, 'forward', 'co'),
    coOut: productsOf(reaction, 'forward', 'co'),
  })
  const kind = $derived(reactionKind(reaction))
  /** Kompartmentmerker ved stoffene: én linje per side, så pilen tydelig skiller dem. */
  const stacked = $derived(
    [...sides.mainIn, ...sides.mainOut].some((p) => p.at && graph.compartments.get(p.at)),
  )

  function nameOf(p: Participant): string {
    const metabolite = graph.metabolites.get(p.m)
    if (!metabolite) return p.m
    return p.role === 'main' ? metabolite.name.nb : shortName(metabolite.name)
  }

  function roomName(id: string): string {
    return graph.compartments.get(id)?.name.nb ?? id
  }
</script>

{#snippet one(p: Participant)}
  <span class="ip-eq-unit">{@render term(p)}</span>
{/snippet}

{#snippet term(p: Participant)}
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
      class="ip-name"
      onclick={() => app.select({ kind: 'metabolite', id: p.m })}
    >
      {formatCoefficient(p.n)}{nameOf(p)}
    </button>
  {/if}
  <!-- Ved transport står samme stoff på begge sider. Da sier kompartmentet hvor det er. -->
  {#if p.at && graph.compartments.get(p.at)}
    <span class="ip-where">{roomName(p.at)}</span>
  {/if}
{/snippet}

{#snippet participants(list: Participant[])}
  {#each list as p, i (i)}
    {#if i > 0}<span aria-hidden="true">+</span>{/if}
    {@render one(p)}
  {/each}
{/snippet}

{#snippet arrow(main: boolean)}
  <span
    class="ip-arrow"
    class:ip-arrow-irreversible={main && kind === 'irreversible'}
    title={kind === 'reversible'
      ? UI.reversible
      : kind === 'irreversible'
        ? UI.irreversible
        : undefined}
  >
    {#if kind === 'reversible'}
      <Icon name="equilibrium" size={main ? 20 : 16} label={UI.reversible} />
    {:else if kind === 'irreversible' && main}
      <Icon name="irreversible" size={20} label={UI.irreversible} />
    {:else}
      <Icon name="arrow-right" size={main ? 20 : 16} /><span class="ip-sr">→</span>
    {/if}
  </span>
{/snippet}

{#snippet side(list: Participant[], main: boolean)}
  <!-- Pilen og det første stoffet etter den holdes sammen. -->
  <span class="ip-eq-keep">
    {@render arrow(main)}
    {#if list[0]}{@render one(list[0])}{/if}
  </span>
  {#each list.slice(1) as p, i (i)}
    <span aria-hidden="true">+</span>
    {@render one(p)}
  {/each}
{/snippet}

<div class="ip-eq" class:ip-eq-stacked={stacked} role="group" aria-label={UI.equation}>
  <p class="ip-eq-main">
    <span class="ip-eq-side">{@render participants(sides.mainIn)}</span>
    <span class="ip-eq-side">{@render side(sides.mainOut, true)}</span>
  </p>
  {#if sides.coIn.length + sides.coOut.length > 0}
    <!--
      Brukes et sidestoff uten at noe sidestoff dannes (vann i fumarase), står det som
      «+ H₂O». En pil uten noe etter seg ville sett ut som en mangel.
    -->
    <p class="ip-eq-co">
      {#if sides.coOut.length === 0}
        <span aria-hidden="true">+</span>
        {@render participants(sides.coIn)}
        <span class="ip-q">({UI.cofactorUsedOnly})</span>
      {:else}
        {@render participants(sides.coIn)}
        {@render side(sides.coOut, false)}
      {/if}
    </p>
  {/if}
  {#if caption}<p class="ip-eq-caption">{caption}</p>{/if}
</div>
<!--
    Det som driver reaksjonen uten å stå i likningen: H⁺ som strømmer gjennom
    ATP-syntasen, i et antall kilden ikke oppgir.
  -->
{#each reaction.drivenBy as flow, i (i)}
  <p class="ip-eq-driven">
    <span>{UI.drivenBy}</span>
    <button
      type="button"
      class="ip-name"
      onclick={() => app.select({ kind: 'metabolite', id: flow.m })}
    >
      {nameOf({ m: flow.m, side: 'in', role: 'co', n: 1 })}
    </button>
    <span>
      {UI.drivenByFlow(roomName(flow.from), roomName(flow.to))}
      {UI.drivenByNoCount}
    </span>
  </p>
{/each}
