<!--
  Statuslinjen nederst på kartet: zoomnivået («celle › vei › reaksjon › atom») og det som
  er slått på, som merker som fjernes med ett klikk («Moduluke 14 ×», «Navn skjult:
  enzymer ×»). På smal skjerm står merkene øverst til venstre, uten zoomnivået, og linjen
  er borte når ingenting er slått på.

  Props
    lod      gjeldende zoomnivå
    chips    merkene (StatusChip i ./chips.ts): tekst, farge og hva × gjør. Et merke kan ha en knapp ved siden av seg
             (`action`), for eksempel «hele området» ved fokus, og et «gå»-merke en egen ×
             (`dismiss`), for eksempel «Fortsett reisen · steg n →  ×».
    hint     en kort, stille tekst etter merkene (for eksempel «Zoom inn for å se navnene»)
-->
<script lang="ts">
  import type { Lod } from '../lod'
  import type { StatusChip } from './chips'
  import { RAIL_UI } from './text'

  interface Props {
    lod: Lod
    chips: readonly StatusChip[]
    hint?: string | null
  }

  let { lod, chips, hint = null }: Props = $props()

  const LEVELS: readonly Lod[] = ['far', 'mid', 'near', 'atom']
</script>

<div
  class="status"
  class:idle={chips.length === 0 && !hint}
  class:has-hint={hint !== null}
  aria-label={RAIL_UI.status}
  role="group"
>
  <ol class="levels" aria-label={RAIL_UI.lodLabel}>
    {#each LEVELS as level (level)}
      <li class:on={level === lod} aria-current={level === lod ? 'step' : undefined}>
        {RAIL_UI.lod[level]}
      </li>
    {/each}
  </ol>
  {#if chips.length > 0}
    <ul class="chips" aria-label={RAIL_UI.chips}>
      {#each chips as chip (chip.id)}
        <li class:pair={chip.action !== undefined || chip.dismiss !== undefined}>
          {#if chip.info}
            <span class="chip info" data-chip={chip.id} title={chip.title}>{chip.label}</span>
          {:else}
            <button
              type="button"
              class="chip {chip.tone ?? 'plain'}"
              data-chip={chip.id}
              aria-label={chip.ariaLabel ?? (chip.go ? chip.label : RAIL_UI.remove(chip.label))}
              title={chip.title ?? RAIL_UI.remove(chip.label)}
              onclick={chip.onremove}
            >
              {chip.label}
              {#if !chip.go}<span class="x" aria-hidden="true">×</span>{/if}
            </button>
          {/if}
          {#if chip.dismiss}
            <button
              type="button"
              class="chip close {chip.tone ?? 'plain'}"
              data-chip-dismiss={chip.id}
              aria-label={chip.dismiss.label}
              title={chip.dismiss.title}
              onclick={chip.dismiss.onclick}
            >
              <span class="x" aria-hidden="true">×</span>
            </button>
          {/if}
          {#if chip.action}
            <button
              type="button"
              class="chip extra"
              title={chip.action.title}
              onclick={chip.action.onclick}
            >
              {chip.action.label}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if hint}<span class="hint" role="status">{hint}</span>{/if}
</div>

<style>
  .status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    padding: var(--space-1) var(--space-1-5) var(--space-1) var(--space-3);
    background: var(--paper);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--ink);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    box-shadow: var(--shadow-1);
  }

  .status.idle {
    padding-right: var(--space-3);
  }

  ol,
  ul {
    display: flex;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .levels {
    color: var(--text-muted);
  }

  .levels li + li::before {
    content: '›';
    margin: 0 var(--space-1-5);
    opacity: 0.6;
  }

  .levels .on {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .chips {
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-0-5) var(--space-2);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-lg);
    background: var(--paper-solid);
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
    cursor: pointer;
  }

  .chip:hover {
    border-color: var(--ink);
  }

  .chip.week {
    border-color: var(--week);
    background: var(--week);
    color: var(--week-contrast);
  }

  .chip.week:hover {
    filter: brightness(1.08);
  }

  /* En reise som er forlatt: gult merke som tar en tilbake. */
  .chip.journey {
    border-color: var(--trail-ink);
    background: var(--trail);
    color: var(--trail-on);
  }

  /* Øvingen: blekk på papir, med en liten trapp foran teksten. */
  .chip.practice {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--paper-solid);
  }

  .chip.practice:hover {
    filter: brightness(1.15);
  }

  /* Bare til opplysning («utkast»): stiplet, uten knapp. */
  .chip.info {
    border-style: dashed;
    background: var(--draft-bg);
    border-color: var(--draft-border);
    color: var(--draft-text);
    font-weight: var(--weight-regular);
    cursor: default;
  }

  /* Fokus: blekkfarget ramme og en ring foran teksten. */
  .chip.focus {
    border-color: var(--ink);
  }

  .chip.focus::before {
    content: '';
    width: 7px;
    height: 7px;
    border: 1.5px solid currentColor;
    border-radius: var(--radius-full);
    box-shadow: inset 0 0 0 1.5px var(--paper-solid);
    background: currentColor;
  }

  .pair {
    display: inline-flex;
    gap: var(--space-1);
  }

  /* Knappen ved merket: stille, med stiplet ramme, så den ikke leses som et eget merke. */
  .chip.extra {
    border-style: dashed;
    background: var(--paper);
    color: var(--text-muted);
    font-weight: var(--weight-regular);
  }

  .chip.extra:hover {
    color: var(--ink);
  }

  .x {
    font-size: var(--fs-sm);
    line-height: 1;
  }

  /* × ved et «gå»-merke: samme farge som merket, bare tegnet. */
  .chip.close {
    justify-content: center;
    padding-inline: var(--space-1-5);
  }

  /* Berøringsskjerm: × er et eget treffmål, minst 44 × 44 px. */
  @media (pointer: coarse) {
    .chip.close {
      min-width: 44px;
      min-height: 44px;
    }
  }

  .hint {
    color: var(--text-muted);
  }

  @media (max-width: 720px) {
    .status {
      padding: var(--space-1) var(--space-1);
      border-radius: var(--radius-lg);
    }

    .status.idle,
    .levels {
      display: none;
    }

    /* Bare merker: ingen ramme rundt dem, så de dekker så lite av kartet som mulig. */
    .status:not(.has-hint) {
      padding: 0;
      border: 0;
      background: none;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }

    .status:not(.has-hint) .chip {
      box-shadow: var(--shadow-1);
    }

    .chip {
      min-height: 44px;
      padding: var(--space-0-5) var(--space-3);
      font-size: var(--fs-sm);
      line-height: var(--lh-sm);
    }

    .chip.close {
      min-width: 44px;
      padding-inline: var(--space-2);
    }

    .hint {
      padding: 0 var(--space-1-5);
    }
  }

  @media print {
    .status {
      display: none;
    }
  }
</style>
