<!--
  Substrat og produkt som strukturformler i detaljpanelet for et trinn, med det trinnet
  endrer uthevet (structureChange i content/reactions). Samme utheving og samme
  karbonnumre (numbering) som på kartets innerste zoomnivå, men lesbar også når kartet er
  dekket av panelet på smal skjerm.

  Vises bare når minst ett av hovedstoffene har en tegning. Panelet er allerede låst når
  navn er skjult, så tegningene røper ingenting. Er «Strukturer» skjult, holdes de tilbake.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Participant, Reaction } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { getStructure, Structure } from '../../structure'
  import { formatCoefficient, UI } from '../nb'

  interface Props {
    graph: Graph
    reaction: Reaction
    mainIn: readonly Participant[]
    mainOut: readonly Participant[]
  }

  let { graph, reaction, mainIn, mainOut }: Props = $props()

  const change = $derived(reaction.structureChange)
  // Med numbering: origin er heksosens karbonnumre poenget med trinnet, og forklaringen
  // under viser til dem. Da står numrene på tegningene her også, litt større så de kan leses.
  const originNumbers = $derived(change?.numbering === 'origin')
  const drawn = (list: readonly Participant[]) =>
    list.map((p) => ({ p, structure: getStructure(p.m), metabolite: graph.metabolites.get(p.m) }))
  const substrates = $derived(drawn(mainIn))
  const products = $derived(drawn(mainOut))
  const any = $derived([...substrates, ...products].some((item) => item.structure))
  const hidden = $derived(
    [...substrates, ...products].some(
      (item) => item.structure && app.isHidden('structures', item.p.m),
    ),
  )

  function reveal(): void {
    for (const item of [...substrates, ...products]) app.reveal('structures', item.p.m)
  }
</script>

{#snippet molecules(list: typeof substrates)}
  {#each list as item, i (i)}
    {#if i > 0}<span class="rs-sign" aria-hidden="true">+</span>{/if}
    <figure>
      {#if item.structure}
        <Structure
          structure={item.structure}
          size={originNumbers ? 24 : 22}
          showNumbers={originNumbers}
          numbering={originNumbers ? 'origin' : 'own'}
          highlightTags={change?.highlight[item.p.m] ?? []}
          title="{UI.structureOf} {item.metabolite?.name.nb ?? item.p.m}"
        />
      {/if}
      <figcaption>
        <button
          type="button"
          class="dp-link"
          onclick={() => app.select({ kind: 'metabolite', id: item.p.m })}
        >
          <!-- Uten tegning er navnet alt som står der: da skrives det fullt ut. -->
          {formatCoefficient(item.p.n)}{item.metabolite
            ? item.structure
              ? shortName(item.metabolite.name)
              : item.metabolite.name.nb
            : item.p.m}
        </button>
        {#if !item.structure}
          <span class="rs-missing">{UI.structureMissing}</span>
        {/if}
      </figcaption>
    </figure>
  {/each}
{/snippet}

{#if any}
  <h3>
    {UI.structures}
    {#if change}
      {#if change.review.status === 'checked'}
        <span class="badge badge-checked">{UI.checked}</span>
      {:else}
        <span class="badge badge-draft" title={UI.draftHint}>{UI.draft}</span>
      {/if}
    {/if}
  </h3>
  {#if hidden}
    <p class="dp-muted">{UI.structureGuard}</p>
    <p>
      <button type="button" class="dp-button" onclick={reveal}>{UI.showStructure}</button>
    </p>
  {:else}
    <div class="rs">
      {@render molecules(substrates)}
      <span class="rs-sign rs-arrow" aria-hidden="true">{reaction.reversible ? '⇌' : '→'}</span>
      {@render molecules(products)}
    </div>
    {#if change?.note}
      <p class="rs-note"><span class="rs-swatch" aria-hidden="true"></span>{change.note}</p>
    {/if}
  {/if}
{/if}

<style>
  h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  h3 .badge {
    font-size: 0.72rem;
    letter-spacing: 0;
    text-transform: none;
  }

  .rs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.6rem 0.7rem;
    padding: 0.8rem 0.6rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }

  figure {
    display: grid;
    justify-items: center;
    gap: 0.3rem;
    min-width: 0;
    margin: 0;
  }

  figcaption {
    display: grid;
    justify-items: center;
    font-size: 0.8rem;
  }

  .rs-missing {
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .rs-sign {
    font-size: 1.1rem;
    color: var(--text-muted);
  }

  .rs-arrow {
    font-size: 1.3rem;
  }

  .rs-note {
    margin: 0.5rem 0 0;
    font-size: 0.86rem;
    line-height: 1.45;
    color: var(--text-muted);
  }

  .rs-swatch {
    display: inline-block;
    width: 0.75em;
    height: 0.75em;
    margin-right: 0.4em;
    border-radius: 50%;
    background: var(--structure-highlight);
    opacity: 0.6;
  }
</style>
