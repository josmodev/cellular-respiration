<!--
  Substrat og produkt som strukturformler i detaljpanelet for et trinn, med det trinnet
  endrer uthevet (structureChange i content/reactions). Samme utheving og samme
  karbonnumre (numbering) som på kartets innerste zoomnivå, men lesbar også når kartet er
  dekket av panelet på smal skjerm.

  Tegningene står på linje som «før og etter»: atomene som er de samme før og etter
  trinnet (structureChange.align), ligger i samme høyde, så det som er felles står stille
  og bare det som endres flytter seg. Store molekyler (acetyl-CoA) tegnes som på kartet,
  forkortet til den delen som reagerer. En bryter tegner dem helt ut.

  Vises bare når minst ett av hovedstoffene har en tegning. Panelet er allerede låst når
  navn er skjult, så tegningene røper ingenting. Er «Strukturer» skjult, holdes de tilbake.
-->
<script lang="ts">
  import type { Graph } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Participant, Reaction } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import {
    alignFigures,
    getStructure,
    Structure,
    type StructureData,
    structureLevels,
    type StructureRenderOptions,
  } from '../../structure'
  import { formatCoefficient, UI } from '../nb'
  import { mapStructureForm } from '../view'

  interface Props {
    graph: Graph
    reaction: Reaction
    mainIn: readonly Participant[]
    mainOut: readonly Participant[]
    /** Uten egen overskrift: står i seksjonen «Strukturformler» i informasjonspanelet. */
    bare?: boolean
  }

  let { graph, reaction, mainIn, mainOut, bare = false }: Props = $props()

  const change = $derived(reaction.structureChange)
  // Med numbering: origin er heksosens karbonnumre poenget med trinnet, og forklaringen
  // under viser til dem. Da står numrene på tegningene her også, litt større så de kan leses.
  const originNumbers = $derived(change?.numbering === 'origin')
  const size = $derived(originNumbers ? 24 : 22)

  // Store molekyler tegnes forkortet til bryteren slås på. Den vises bare når noe er forkortet.
  let whole = $state(false)
  const abbreviated = $derived(
    [...mainIn, ...mainOut].some((p) => {
      const structure = getStructure(p.m)
      return structure !== undefined && structureLevels(structure) > 0
    }),
  )

  function optionsFor(structure: StructureData, metaboliteId: string): StructureRenderOptions {
    return {
      scale: size,
      showNumbers: originNumbers,
      numbering: originNumbers ? 'origin' : 'own',
      highlightTags: change?.highlight[metaboliteId] ?? [],
      ...(whole ? {} : mapStructureForm(structure)),
    }
  }

  // Alle tegningene i trinnet får utsnitt med samme høyde, med atomene fra `align` på
  // samme linje (alignFigures). Uten `align` midtstilles tegningen. Tegnes molekylene helt
  // ut, får de ikke plass på én rad, og da har linjen ingen mening: hver tegning står i
  // sin egen boks (ingen `frame`), midtstilt.
  const figures = $derived.by(() => {
    const all = [...mainIn, ...mainOut].flatMap((p) => {
      const structure = getStructure(p.m)
      return structure ? [{ p, structure, options: optionsFor(structure, p.m) }] : []
    })
    const aligned = whole
      ? null
      : alignFigures(
          all.map(({ p, structure, options }) => ({
            structure,
            options,
            alignAtom: change?.align[p.m],
          })),
        )
    return {
      extent: aligned?.extent ?? null,
      of: new Map(all.map((item, i) => [item.p, { ...item, frame: aligned?.frames[i] }])),
    }
  })

  const drawn = (list: readonly Participant[]) =>
    list.map((p) => ({ p, figure: figures.of.get(p), metabolite: graph.metabolites.get(p.m) }))
  const substrates = $derived(drawn(mainIn))
  const products = $derived(drawn(mainOut))
  const any = $derived(figures.of.size > 0)
  // Et rent transporttrinn har de samme hovedstoffene før og etter (ATP ut gjennom
  // ADP/ATP-translokasen, pyruvat inn i matriks). «ATP → ATP» sier ingenting og kan leses
  // som en feil, så molekylet tegnes én gang, med en linje om at det ikke endres.
  const unchanged = $derived(
    mainIn.length > 0 &&
      mainIn.length === mainOut.length &&
      mainIn.every((p) => mainOut.some((q) => q.m === p.m)),
  )
  const hidden = $derived(
    [...substrates, ...products].some(
      (item) => item.figure && app.isHidden('structures', item.p.m),
    ),
  )

  function reveal(): void {
    for (const item of [...substrates, ...products]) app.reveal('structures', item.p.m)
  }
</script>

{#snippet sign(text: string, arrow = false)}
  <span
    class="rs-sign"
    class:rs-arrow={arrow}
    style:height={figures.extent === null ? undefined : `${figures.extent}px`}
    aria-hidden="true"
  >
    {text}
  </span>
{/snippet}

{#snippet molecules(list: typeof substrates)}
  {#each list as item, i (i)}
    {#if i > 0}{@render sign('+')}{/if}
    <figure>
      {#if item.figure}
        <Structure
          structure={item.figure.structure}
          {size}
          showNumbers={item.figure.options.showNumbers}
          numbering={item.figure.options.numbering}
          abbreviation={item.figure.options.abbreviation}
          compactCarboxylate={item.figure.options.compactCarboxylate}
          highlightTags={item.figure.options.highlightTags}
          frame={item.figure.frame}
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
            ? item.figure
              ? shortName(item.metabolite.name)
              : item.metabolite.name.nb
            : item.p.m}
        </button>
        {#if !item.figure}
          <span class="rs-missing">{UI.structureMissing}</span>
        {/if}
      </figcaption>
    </figure>
  {/each}
{/snippet}

{#if any}
  {#if !bare}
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
  {/if}
  {#if hidden}
    <p class="dp-muted">{UI.structureGuard}</p>
    <p>
      <button type="button" class="dp-button" onclick={reveal}>{UI.showStructure}</button>
    </p>
  {:else}
    <div class="rs" class:rs-whole={whole}>
      {@render molecules(substrates)}
      {#if !unchanged}
        {@render sign(reaction.reversible ? '⇌' : '→', true)}
        {@render molecules(products)}
      {/if}
    </div>
    {#if unchanged}
      <p class="rs-note">{UI.structureUnchanged}</p>
    {/if}
    {#if abbreviated}
      <label class="rs-toggle" title={UI.abbreviatedHint}>
        <input type="checkbox" bind:checked={whole} />
        {UI.wholeMolecules}
      </label>
    {/if}
    {#if change?.note}
      <p class="rs-note"><span class="rs-swatch" aria-hidden="true"></span>{change.note}</p>
    {/if}
  {/if}
{/if}

<style>
  h3 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  h3 .badge {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    letter-spacing: 0;
    text-transform: none;
  }

  .rs {
    display: flex;
    flex-wrap: wrap;
    /* Utsnittene er like høye og står på linje i toppen: da ligger atomene på linje. */
    align-items: flex-start;
    justify-content: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3) var(--space-2) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
  }

  figure {
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    min-width: 0;
    margin: 0;
  }

  figcaption {
    display: grid;
    justify-items: center;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .rs-missing {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  /* Hele molekyler brytes over flere rader: da midtstilles hver rad i stedet. */
  .rs-whole {
    align-items: center;
  }

  /* Tegnene mellom molekylene står midt i høyden på tegningene. */
  .rs-sign {
    display: grid;
    place-items: center;
    font-size: var(--fs-lg);
    line-height: var(--lh-lg);
    color: var(--text-muted);
  }

  .rs-toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    margin-top: var(--space-2);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    cursor: pointer;
  }

  .rs-arrow {
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
  }

  .rs-note {
    margin: var(--space-2) 0 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    color: var(--text-muted);
  }

  .rs-swatch {
    display: inline-block;
    width: 0.75em;
    height: 0.75em;
    margin-right: 0.4em;
    border-radius: var(--radius-full);
    background: var(--structure-highlight);
    opacity: 0.6;
  }
</style>
