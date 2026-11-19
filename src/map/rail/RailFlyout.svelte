<!--
  Panelet til et verktøy i skinnen: ett om gangen, ved siden av skinnen på bred skjerm og
  som et ark over linjen nederst på smal skjerm. Esc eller krysset lukker (MapView setter
  fokus tilbake på verktøyet). Overskriften tar fokus når panelet åpnes, så en skjermleser
  leser den, og Tab går videre inn i panelet.

  Props
    tool      verktøyet panelet hører til (id-en skinnen peker på med aria-controls)
    title     overskriften
    key       tegnforklaringen: innfelt nøkkel med dobbel ramme, som på et atlasblad
    onclose   krysset
    children  innholdet
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { RAIL_UI, type RailTool } from './text'

  interface Props {
    tool: RailTool
    title: string
    key?: boolean
    onclose: () => void
    children: Snippet
  }

  let { tool, title, key = false, onclose, children }: Props = $props()

  let heading = $state<HTMLHeadingElement>()

  export function focusHeading(): void {
    heading?.focus({ preventScroll: true })
  }
</script>

<section
  id="mk-rail-{tool}"
  class="flyout"
  class:key
  aria-labelledby="mk-rail-{tool}-title"
  data-tool={tool}
>
  <header>
    <h2 id="mk-rail-{tool}-title" tabindex="-1" bind:this={heading}>{title}</h2>
    <button
      type="button"
      class="close"
      aria-label={RAIL_UI.close}
      title={RAIL_UI.closeTitle}
      onclick={onclose}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" />
      </svg>
    </button>
  </header>
  <div class="body">
    {@render children()}
  </div>
</section>

<style>
  .flyout {
    display: flex;
    flex-direction: column;
    width: 304px;
    max-height: 100%;
    min-height: 0;
    background: var(--paper);
    border: 1px solid var(--paper-edge);
    border-radius: 13px;
    box-shadow: var(--paper-shadow);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: var(--text);
  }

  /* Tegnforklaringen: en innfelt nøkkel med dobbel ramme. */
  .flyout.key {
    outline: 1px solid var(--paper-edge);
    outline-offset: -5px;
  }

  header {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 10px 10px 4px 14px;
  }

  .key header {
    padding: 14px 14px 4px 18px;
  }

  h2 {
    margin: 0;
    font: 600 17px/1.2 var(--font-atlas);
    color: var(--ink);
  }

  h2:focus {
    outline: none;
  }

  h2:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
    border-radius: 3px;
  }

  .close {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  @media (hover: hover) {
    .close:hover {
      background: color-mix(in oklab, var(--ink) 9%, transparent);
      color: var(--ink);
    }
  }

  .close svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }

  .body {
    min-height: 0;
    padding: 2px 14px 14px;
    overflow-y: auto;
    font-size: 13px;
  }

  .key .body {
    padding: 2px 18px 18px;
  }

  @media (max-width: 720px) {
    .flyout {
      width: auto;
      border-radius: 15px;
    }

    .close {
      width: 40px;
      height: 40px;
    }
  }
</style>
