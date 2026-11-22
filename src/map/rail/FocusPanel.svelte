<!--
  Panelet «Fokus» i skinnen: veiene på kartet som fokus kan slås på for, gruppert etter
  områdene i «Øv» (focusMenu i src/derive/focus.ts). Et valg slår på fokus for veien, og
  MapView flytter kartet dit bare når det meste av veien ikke er i bildet (focusCamera). «Ingen» slår av. Valget står
  i `app.focus` og i adressen (?fokus=<vei>).

  Props
    groups   veiene gruppert (focusMenu). Navnene kommer fra innholdet.
    nameOf   navnet på en vei
    current  veien fokus står på nå, eller null
    wide     fokus er utvidet til hele området veien står i
    masked   navnet på veien i fokus er skjult («Skjul navn → Veinavn»). Da merkes ingen rad,
             så listen ikke røper hvilken vei det er; en linje sier at valget er skjult.
    onpick   en vei er valgt (eller null for «Ingen»)
-->
<script lang="ts">
  import type { FocusMenuGroup } from '../../derive/focus'
  import { FOCUS_UI } from '../nb'
  import { RAIL_UI } from './text'

  interface Props {
    groups: readonly FocusMenuGroup[]
    nameOf: (id: string) => string
    current: string | null
    wide?: boolean
    masked?: boolean
    onpick: (pathway: string | null) => void
  }

  let { groups, nameOf, current, wide = false, masked = false, onpick }: Props = $props()

  /** Veien som merkes i listen: ingen når navnet på veien i fokus er skjult. */
  const marked = $derived(masked ? null : current)
</script>

<p class="rl-p rl-muted">{RAIL_UI.focusIntro}</p>
{#if masked && current !== null}
  <p class="rl-p rl-small hidden-pick">{RAIL_UI.focusHiddenPick}</p>
{/if}

<div class="list" role="group" aria-label={RAIL_UI.focusList}>
  <button
    type="button"
    class="pick none"
    aria-pressed={current === null && !masked}
    title={RAIL_UI.focusNoneTitle}
    onclick={() => onpick(null)}
  >
    <span class="ring" aria-hidden="true"></span>
    {RAIL_UI.focusNone}
  </button>
  {#each groups as group (group.area ?? '')}
    <h3 class="rl-h">{group.name ?? RAIL_UI.focusOther}</h3>
    {#each group.pathways as id (id)}
      {@const on = marked === id}
      <button type="button" class="pick" aria-pressed={on} onclick={() => onpick(id)}>
        <span class="ring" aria-hidden="true"></span>
        <span class="name">{nameOf(id)}</span>
        {#if on && wide}<span class="wide">{FOCUS_UI.widen}</span>{/if}
      </button>
    {/each}
  {/each}
</div>

<p class="rl-p rl-muted rl-small keys">{RAIL_UI.focusCamera}</p>
<p class="rl-p rl-muted rl-small">{RAIL_UI.focusKeys}</p>
<!-- Listen er lang og ruller: en toning nederst viser at den fortsetter. Når man har rullet
     til bunns, står toningen under teksten og dekker ingenting. -->
<div class="more" aria-hidden="true"></div>

<style>
  .list {
    display: grid;
    gap: var(--space-0-5);
  }

  .list .rl-h {
    margin: var(--space-3) 0 var(--space-0-5);
  }

  .pick {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    padding: var(--space-1) var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    text-align: left;
    cursor: pointer;
  }

  @media (hover: hover) {
    .pick:hover {
      background: color-mix(in oklab, var(--ink) 7%, transparent);
    }
  }

  /* Ringen er tom, og fylt for veien i fokus (som merket «Fokus: …» i statuslinjen). */
  .ring {
    flex-shrink: 0;
    width: 9px;
    height: 9px;
    border: 1.5px solid var(--text-muted);
    border-radius: var(--radius-full);
  }

  .pick[aria-pressed='true'] {
    background: var(--c-action);
    color: var(--c-action-text);
    font-weight: var(--weight-semibold);
  }

  .pick[aria-pressed='true'] .ring {
    border-color: currentColor;
    box-shadow: inset 0 0 0 1.5px var(--ink);
    background: currentColor;
  }

  .none {
    color: var(--text-muted);
  }

  .wide {
    margin-left: auto;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-regular);
    opacity: 0.85;
  }

  .keys {
    margin-top: var(--space-3);
  }

  .hidden-pick {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .more {
    position: sticky;
    bottom: -14px;
    height: 28px;
    margin: 0 -14px -14px;
    background: linear-gradient(to bottom, transparent, var(--paper-solid) 85%);
    pointer-events: none;
  }

  @media (max-width: 720px), (pointer: coarse) {
    .pick {
      min-height: 44px;
    }
  }
</style>
