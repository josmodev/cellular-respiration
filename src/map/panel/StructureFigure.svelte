<!--
  Strukturformelen i detaljpanelet: stor tegning, hva som er tegnet (drawnAs), bryter for
  karbonnumre, merknaden til tegnevalget (anomer, nummerering) og kontrollstatus.

  Selvtest:
    anonymous             navnet er skjult. Da vises bare tegningen, uten undertekst og
                          merknad, og med en nøytral etikett for skjermlesere.
    «Strukturer» skjult   tegningen holdes tilbake til man ber om den.
-->
<script lang="ts">
  import { app } from '../../store/app.svelte'
  import { Structure, type StructureData } from '../../structure'
  import { UI } from '../nb'

  interface Props {
    structure: StructureData
    /** Metabolittens norske navn, til skjermlesere. */
    name: string
    /** Navnet er skjult for selvtest. */
    anonymous?: boolean
    /**
     * Uten egen overskrift og status: står i seksjonen «Strukturformel» i
     * informasjonspanelet, der statusen og merknaden står under Kilder.
     */
    bare?: boolean
  }

  let { structure, name, anonymous = false, bare = false }: Props = $props()

  let numbers = $state(true)
  const hidden = $derived(app.isHidden('structures', structure.id))
</script>

<section class="sf" class:sf-bare={bare} aria-label={UI.structure}>
  {#if !bare}
    <h3>
      {UI.structure}
      {#if structure.review.status === 'checked'}
        <span class="badge badge-checked">{UI.checked}</span>
      {:else}
        <span class="badge badge-draft" title={UI.draftHint}>{UI.draft}</span>
      {/if}
    </h3>
  {/if}

  {#if hidden}
    <p class="dp-muted">{UI.structureGuard}</p>
    <p>
      <button
        type="button"
        class="dp-button"
        onclick={() => app.reveal('structures', structure.id)}
      >
        {UI.showStructure}
      </button>
    </p>
  {:else}
    <div class="sf-figure">
      <Structure
        {structure}
        size={30}
        showNumbers={numbers}
        title={anonymous ? UI.structureAnonymous : `${UI.structureOf} ${name}`}
      />
    </div>
    {#if !anonymous}
      <p class="sf-drawn">{structure.drawnAs}</p>
    {/if}
    <label class="sf-toggle">
      <input type="checkbox" bind:checked={numbers} />
      {UI.carbonNumbers}
    </label>
    {#if !anonymous}
      {#if structure.note}
        <p class="sf-note">{structure.note}</p>
      {/if}
      {#if structure.review.note && !bare}
        <p class="sf-note"><strong>{UI.note}:</strong> {structure.review.note}</p>
      {/if}
    {/if}
  {/if}
</section>

<style>
  .sf {
    margin-bottom: 1.1rem;
  }

  .sf.sf-bare {
    margin-bottom: 0;
  }

  .sf-bare .sf-figure {
    border: 0;
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0;
  }

  h3 .badge {
    font-size: 0.72rem;
    letter-spacing: 0;
    text-transform: none;
  }

  .sf-figure {
    display: grid;
    place-items: center;
    padding: 0.9rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
  }

  .sf-drawn {
    margin: 0.5rem 0 0.35rem;
    font-size: 0.86rem;
    color: var(--text-muted);
  }

  .sf-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.5rem;
    font-size: 0.86rem;
    cursor: pointer;
  }

  .sf-note {
    margin: 0 0 0.5rem;
    padding: 0.5rem 0.65rem;
    border-left: 3px solid var(--draft-border);
    border-radius: 0 var(--radius) var(--radius) 0;
    background: var(--surface-2);
    font-size: 0.86rem;
    line-height: 1.45;
  }
</style>
