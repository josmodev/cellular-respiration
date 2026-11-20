<!--
  Statuslinjen nederst på kartet: zoomnivået («celle › vei › reaksjon › atom») og det som
  er slått på, som merker som fjernes med ett klikk («Moduluke 14 ×», «Navn skjult:
  enzymer ×»). På smal skjerm står merkene øverst til venstre, uten zoomnivået, og linjen
  er borte når ingenting er slått på.

  Props
    lod      gjeldende zoomnivå
    chips    merkene (StatusChip i ./chips.ts): tekst, farge og hva × gjør. Et merke kan ha en knapp ved siden av seg
             (`action`), for eksempel «hele området» ved fokus.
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
        <li class:pair={chip.action !== undefined}>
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
    gap: 4px 10px;
    padding: 4px 6px 4px 12px;
    background: var(--paper);
    border: 1px solid var(--paper-edge);
    border-radius: 15px;
    font-size: 12px;
    color: var(--ink);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }

  .status.idle {
    padding-right: 12px;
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
    margin: 0 6px;
    opacity: 0.6;
  }

  .levels .on {
    color: var(--ink);
    font-weight: 700;
  }

  .chips {
    flex-wrap: wrap;
    gap: 5px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 1px 9px;
    border: 1px solid var(--paper-edge);
    border-radius: 11px;
    background: var(--paper-solid);
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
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
    color: #2b1d00;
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
    font-weight: 500;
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
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--paper-solid);
    background: currentColor;
  }

  .pair {
    display: inline-flex;
    gap: 3px;
  }

  /* Knappen ved merket: stille, med stiplet ramme, så den ikke leses som et eget merke. */
  .chip.extra {
    border-style: dashed;
    background: var(--paper);
    color: var(--text-muted);
    font-weight: 500;
  }

  .chip.extra:hover {
    color: var(--ink);
  }

  .x {
    font-size: 14px;
    line-height: 1;
  }

  .hint {
    color: var(--text-muted);
  }

  @media (max-width: 720px) {
    .status {
      padding: 3px 5px;
      border-radius: 14px;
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
      box-shadow: 0 1px 4px rgb(0 0 0 / 14%);
    }

    .chip {
      min-height: 32px;
      padding: 2px 11px;
      font-size: 13px;
    }

    .hint {
      padding: 0 6px;
    }
  }

  @media print {
    .status {
      display: none;
    }
  }
</style>
