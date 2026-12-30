<!--
  Tegningen med bilder av ekte snitt ved siden av. Der det er smalt, står bildet under tegningen.
  Et trykk på bildet viser det stort. Finnes ingen bilder (de ligger bare lokalt), vises
  tegningen alene.

  Props
    figure    tegningen bildene hører til (content/micrographs/)
    revealed  usant mens man blir spurt: bilder som røper svaret, holdes tilbake, og
              titlene, fasiten til bokstavene og kilden vises ikke
    seed      satt i en oppgave: ett bilde trekkes, og resten kommer først med svaret
    children  tegningen
-->
<script lang="ts">
  import { type Snippet, untrack } from 'svelte'
  import Icon from '../../ui/Icon.svelte'
  import { photosOf, photosShown, photoUrl } from '../load'
  import { missingPhotos } from '../missing.svelte'
  import type { DrawingName } from '../schema'
  import { MICROGRAPH_UI } from '../text'

  interface Props {
    figure: DrawingName
    revealed?: boolean
    seed?: number
    children: Snippet
  }

  let { figure, revealed = true, seed, children }: Props = $props()

  const available = (all: boolean) =>
    photosShown() ? photosOf(figure, all).filter((photo) => !missingPhotos.has(photo.id)) : []
  const photos = $derived(available(revealed))
  const first = untrack(() => {
    const open = available(revealed)
    return open.length > 0 ? open[(seed ?? 0) % open.length].id : null
  })
  let chosen = $state<string | null>(first)
  const photo = $derived(photos.find((candidate) => candidate.id === chosen) ?? photos.at(0))
  const alt = $derived(photo && revealed ? MICROGRAPH_UI.photo(photo.title) : MICROGRAPH_UI.asked)
  const switchable = $derived(photos.length > 1 && (revealed || seed === undefined))
  let dialog = $state<HTMLDialogElement>()
</script>

<div class="micrographs">
  <div class="pair" class:alone={!photo}>
    <div class="drawing">{@render children()}</div>
    {#if photo}
      <div class="real">
        <button
          type="button"
          class="photo"
          aria-label={MICROGRAPH_UI.enlarge(alt)}
          onclick={() => dialog?.showModal()}
        >
          <img src={photoUrl(photo.id)} {alt} onerror={() => missingPhotos.add(photo.id)} />
        </button>
        {#if switchable}
          <ul class="thumbs" aria-label={MICROGRAPH_UI.choose}>
            {#each photos as option, i (option.id)}
              <li>
                <button
                  type="button"
                  aria-pressed={option.id === photo.id}
                  aria-label={revealed
                    ? `${MICROGRAPH_UI.pick(i + 1, photos.length)}: ${option.title}`
                    : MICROGRAPH_UI.pick(i + 1, photos.length)}
                  onclick={() => (chosen = option.id)}
                >
                  <img
                    src={photoUrl(option.id)}
                    alt=""
                    loading="lazy"
                    onerror={() => missingPhotos.add(option.id)}
                  />
                </button>
              </li>
            {/each}
          </ul>
        {/if}
        {#if revealed}{@render caption()}{/if}
      </div>
    {/if}
  </div>

  {#if photo}
    <!-- Et trykk utenfor innholdet treffer selve dialogen og lukker den. Esc virker også. -->
    <dialog
      bind:this={dialog}
      aria-label={MICROGRAPH_UI.dialog}
      onclick={(event) => {
        if (event.target === dialog) dialog?.close()
      }}
    >
      <div class="large">
        <button
          type="button"
          class="close"
          aria-label={MICROGRAPH_UI.close}
          onclick={() => dialog?.close()}
        >
          <Icon name="x" size={20} />
        </button>
        <img src={photoUrl(photo.id)} {alt} loading="lazy" />
        {#if revealed}{@render caption()}{/if}
      </div>
    </dialog>
  {/if}
</div>

{#snippet caption()}
  {#if photo}
    <div class="caption">
      <p><strong>{photo.title}.</strong> {photo.text ?? ''}</p>
      {#if photo.marks.length > 0}
        <ul class="marks">
          {#each photo.marks as mark (mark.at)}
            <li><b>{mark.at}</b> {mark.name}</li>
          {/each}
        </ul>
      {/if}
      <p class="credit">{MICROGRAPH_UI.source} {photo.credit}.</p>
    </div>
  {/if}
{/snippet}

<style>
  .micrographs {
    container-type: inline-size;
    width: 100%;
  }

  .pair {
    display: grid;
    gap: var(--space-3);
    align-items: start;
  }

  @container (min-width: 30rem) {
    .pair:not(.alone) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .alone .drawing {
    max-width: 32rem;
  }

  .real {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
  }

  /* Samme format som tegningene (320 × 220). Hele bildet vises, så ingen bokstaver kuttes. */
  .photo {
    display: block;
    width: 100%;
    aspect-ratio: 320 / 220;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    cursor: zoom-in;
  }

  .photo:hover {
    border-color: var(--accent);
  }

  .photo img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .thumbs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .thumbs button {
    display: block;
    width: 56px;
    height: 44px;
    padding: 0;
    overflow: hidden;
    border: 2px solid transparent;
    border-radius: var(--radius-md);
    background: var(--surface-2);
    cursor: pointer;
  }

  .thumbs button:hover {
    border-color: var(--border);
  }

  .thumbs button[aria-pressed='true'] {
    border-color: var(--accent);
  }

  .thumbs img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .caption {
    display: grid;
    gap: var(--space-1);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .caption p {
    margin: 0;
  }

  .marks {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
  }

  .credit {
    color: var(--text-muted);
  }

  dialog {
    max-width: min(96vw, 80rem);
    max-height: 96dvh;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
  }

  dialog::backdrop {
    background: var(--scrim);
  }

  .large {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-3);
  }

  .large img {
    display: block;
    max-width: 100%;
    max-height: 74dvh;
    margin: 0 auto;
    border-radius: var(--radius-md);
  }

  .close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    justify-self: end;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--text);
    cursor: pointer;
  }

  .close:hover {
    background: var(--surface-2);
  }
</style>
