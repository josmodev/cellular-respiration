<!--
  Fokus øverst i detaljpanelet: én knapp per vei det valgte står i («Fokus: glykolysen ·
  glukoneogenesen»). For en vei er det knappen «Fokuser på veien», og når fokus er på
  veien, knappene som slår det av og utvider det til hele området (src/derive/focus.ts).

  Props
    graph     innholdet (navnene på veiene)
    kind      hva som er valgt
    choices   veiene fokus kan slås på for (focusChoices), i innholdsrekkefølge
    focus     veiene i fokus nå, eller null
-->
<script lang="ts">
  import type { FocusScope } from '../../derive/focus'
  import type { Graph } from '../../model/graph'
  import { app, type SelectableKind } from '../../store/app.svelte'
  import { FOCUS_UI } from '../nb'

  interface Props {
    graph: Graph
    kind: SelectableKind
    choices: readonly string[]
    focus: FocusScope | null
  }

  let { graph, kind, choices, focus }: Props = $props()

  const nameOf = (id: string) => graph.pathways.get(id)?.name.nb ?? id
  /** Sant når fokus står på akkurat denne veien (ikke utvidet). */
  const onlyThis = (id: string) => focus !== null && focus.anchor === id && !focus.wide

  function toggle(id: string): void {
    app.setFocus(onlyThis(id) ? null : { pathway: id, area: false })
  }
</script>

{#if choices.length > 0}
  <div class="dp-focus">
    {#if kind === 'pathway'}
      {@const id = choices[0]}
      {#if focus && focus.anchor === id}
        <span class="dp-focus-state">
          <span class="dp-focus-ring" aria-hidden="true"></span>
          {FOCUS_UI.focused}
          {focus.wide && focus.area ? FOCUS_UI.areaName(focus.area.name) : nameOf(id)}
        </span>
        <button type="button" class="dp-focus-button" onclick={() => app.setFocus(null)}>
          {FOCUS_UI.focusOff}
        </button>
        {#if focus.area}
          <button
            type="button"
            class="dp-focus-button dp-focus-quiet"
            title={focus.wide
              ? FOCUS_UI.narrowTitle(nameOf(id))
              : FOCUS_UI.widenTitle(focus.area.name, focus.area.pathways.length)}
            onclick={() => app.setFocus({ pathway: id, area: !focus.wide })}
          >
            {focus.wide ? FOCUS_UI.narrow(nameOf(id)) : FOCUS_UI.widen}
          </button>
        {/if}
      {:else}
        <button
          type="button"
          class="dp-focus-button"
          title={FOCUS_UI.focusOnTitle}
          onclick={() => app.setFocus({ pathway: id, area: false })}
        >
          <span class="dp-focus-ring" aria-hidden="true"></span>
          {FOCUS_UI.focusOn}
        </button>
      {/if}
    {:else}
      <span class="dp-focus-label">
        <span class="dp-focus-ring" aria-hidden="true"></span>
        {FOCUS_UI.focusRow}:
      </span>
      {#each choices as id (id)}
        <button
          type="button"
          class="dp-focus-button"
          aria-pressed={onlyThis(id)}
          title={onlyThis(id) ? FOCUS_UI.focusOff : FOCUS_UI.focusOnNamed(nameOf(id))}
          onclick={() => toggle(id)}
        >
          {nameOf(id)}
        </button>
      {/each}
    {/if}
  </div>
{/if}

<style>
  .dp-focus {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem 0.4rem;
    padding: 0.75rem 3rem 0 1.1rem;
    font-size: 0.8rem;
    color: var(--text-muted);
  }

  .dp-focus-label,
  .dp-focus-state {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .dp-focus-state {
    color: var(--text);
    font-weight: 600;
  }

  /* Ringen er samme tegn som merket «Fokus» i statuslinjen. */
  .dp-focus-ring {
    width: 7px;
    height: 7px;
    border: 1.5px solid currentColor;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--surface);
    background: currentColor;
  }

  .dp-focus-button {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 26px;
    padding: 0.1rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .dp-focus-button:hover {
    border-color: var(--ink);
  }

  .dp-focus-button[aria-pressed='true'] {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--surface);
  }

  .dp-focus-quiet {
    border-style: dashed;
    color: var(--text-muted);
    font-weight: 500;
  }
</style>
