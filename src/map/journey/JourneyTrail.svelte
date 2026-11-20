<!--
  Sporet under linjene mens en reise pågår (INTEGRATION.md §7.5): tilbakelagt rute som et
  gult bånd, steget man står på bredere, og resten av ruten prikket gult. Ved et veivalg
  står alternativene som stiplede gule bånd (forhåndsvisningen). Banene er kantene og
  etappene fra layouten (src/derive/journeyMap.ts), så sporet ligger på linjene.

  Bredden er skjermpiksler: --jk er verdensenheter per piksel (settes på laget i MapCanvas).
  I nivået «celle» er resten av ruten skjult og båndet smalere (journeyMap.css).
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import type { ChoiceSign, Trail } from '../../derive/journeyMap'

  interface Props {
    trail: Trail
    signs: readonly ChoiceSign[]
  }

  let { trail, signs }: Props = $props()
</script>

<g class="mk-trail" aria-hidden="true">
  {#if trail.done}<path class="mk-trail-done" d={trail.done} />{/if}
  {#if trail.doneFar}<path class="mk-trail-done mk-trail-far" d={trail.doneFar} />{/if}
  {#each signs as sign (sign.option)}
    {#if sign.preview}<path class="mk-trail-preview" d={sign.preview} />{/if}
  {/each}
  {#if trail.now}<path class="mk-trail-now" d={trail.now} />{/if}
  {#if trail.next}<path class="mk-trail-next" d={trail.next} />{/if}
</g>
