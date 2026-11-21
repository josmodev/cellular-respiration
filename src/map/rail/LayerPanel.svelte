<!--
  Panelet «Lag» i skinnen (INTEGRATION.md §6.1):
    - Fremhev tema: fire familieknapper, én om gangen. Et nytt klikk på den som er valgt,
      slår temaet av. Veiene i familien fremheves med samme mekanisme som moduluken (bånd
      under linjen i familiens farge, resten tonet ned), og temaet står i adressen
      (?tema=lipid). Familiene er en redaksjonell gruppering: det står under knappene.
    - Vis på kartet: bryterne «Planlagte veier» (antydningene og navnene deres i nivået
      «celle») og «Navn i cellen» (organellene og rommene i celletegningen). Huskes i
      nettleseren.
    - Strukturformlene: knappen som zoomer inn til dem (og ut igjen).
    - Øverst: bryteren «Farg veiene etter mestring» (SPEC.md §5.7), lagret i fremdriften
      (`settings.masteryOnMap`), som på Øv-siden. Under en øvingsøkt er fargen av. Den står
      først så den er synlig uten rulling i arket på en lav telefon.
  På smal skjerm står fargetemaet også her.

  Props
    families        familiene fra layout/world.yaml (navn, bokstav og form)
    hasStructures   minst én stasjon har en strukturformel
    atAtom          kartet står på innerste nivå, der strukturformlene er
    narrow          smal skjerm: vis fargetemaet
    onstructures    knappen til strukturformlene
    onlegend        knappen «Tegnforklaring», som bare står på telefon (der «Tegn» ikke står
                    i linjen nederst)
    mastery         «Farg veiene etter mestring» er på
    masteryBlocked  en øvingsmaske står på kartet: fargen er av så lenge
    onmastery       bryteren
-->
<script lang="ts">
  import type { WorldLayout } from '../../model/schema'
  import { app } from '../../store/app.svelte'
  import { MASTERY_UI } from '../../quiz/practiceText'
  import { FAMILY_CHOICES } from '../../store/route'
  import { theme } from '../../store/theme.svelte'
  import { THEME_CHOICES, THEME_LABELS } from '../../store/theme'
  import FamilyGlyph from '../FamilyGlyph.svelte'
  import RailSwitch from './RailSwitch.svelte'
  import { RAIL_UI } from './text'

  interface Props {
    families: WorldLayout['families']
    hasStructures: boolean
    atAtom: boolean
    narrow: boolean
    onstructures: () => void
    onlegend?: () => void
    mastery?: boolean
    masteryBlocked?: boolean
    onmastery?: (on: boolean) => void
  }

  let {
    families,
    hasStructures,
    atAtom,
    narrow,
    onstructures,
    onlegend,
    mastery = false,
    masteryBlocked = false,
    onmastery,
  }: Props = $props()

  /** Familiene som kan fremheves, i fast rekkefølge, bare de som står i world.yaml. */
  const choices = $derived(
    FAMILY_CHOICES.flatMap((id) => {
      const info = families?.[id]
      return info ? [{ id, info }] : []
    }),
  )
</script>

{#if onmastery}
  <!-- Øverst, så bryteren står over bretten også i arket på en lav telefon. -->
  <div class="toggles">
    <RailSwitch
      on={mastery}
      label={MASTERY_UI.toggle}
      sub={MASTERY_UI.toggleSub}
      title={MASTERY_UI.toggleTitle}
      onchange={onmastery}
    />
  </div>
  {#if mastery && masteryBlocked}
    <p class="rl-p rl-muted rl-small">{MASTERY_UI.offInSession}</p>
  {/if}
{/if}

{#if choices.length > 0}
  <h3 class="rl-h first">{RAIL_UI.familyHeading}</h3>
  <div class="fams" role="group" aria-label={RAIL_UI.familyHeading}>
    {#each choices as { id, info } (id)}
      <button
        type="button"
        class="fam"
        style:--fam="var(--fam-{id})"
        aria-pressed={app.family === id}
        title={app.family === id ? RAIL_UI.familyOff(info.name) : RAIL_UI.familyOn(info.name)}
        onclick={() => app.setFamily(app.family === id ? null : id)}
      >
        <svg viewBox="-8 -8 16 16" width="16" height="16" aria-hidden="true">
          <FamilyGlyph family={id} {info} />
        </svg>
        {info.name}
      </button>
    {/each}
  </div>
  <p class="rl-p rl-muted rl-small note">{RAIL_UI.familyNote}</p>
  {#if app.week}
    <p class="rl-p rl-muted rl-small">{RAIL_UI.familyWithWeek}</p>
  {/if}
  {#if app.focus}
    <p class="rl-p rl-muted rl-small">{RAIL_UI.familyWithFocus}</p>
  {/if}
{/if}

<h3 class="rl-h">{RAIL_UI.showHeading}</h3>
<div class="toggles">
  <RailSwitch
    on={app.layerOn('planned')}
    label={RAIL_UI.planned}
    sub={RAIL_UI.plannedSub}
    title={RAIL_UI.plannedTitle}
    onchange={(on) => app.setLayer('planned', on)}
  />
  <RailSwitch
    on={app.layerOn('cellnames')}
    label={RAIL_UI.cellNames}
    sub={RAIL_UI.cellNamesSub}
    title={RAIL_UI.cellNamesTitle}
    onchange={(on) => app.setLayer('cellnames', on)}
  />
</div>

<h3 class="rl-h">{RAIL_UI.structuresHeading}</h3>
{#if hasStructures}
  <p class="rl-p">
    <button type="button" class="rl-btn" aria-pressed={atAtom} onclick={onstructures}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M 8 1.6 L 13.6 4.8 V 11.2 L 8 14.4 L 2.4 11.2 V 4.8 Z" />
      </svg>
      {atAtom ? RAIL_UI.fromStructures : RAIL_UI.toStructures}
    </button>
  </p>
  <p class="rl-p rl-muted rl-small">{RAIL_UI.structuresText}</p>
{:else}
  <p class="rl-p rl-muted">{RAIL_UI.noStructures}</p>
{/if}

{#if onlegend}
  <p class="rl-p phone-only">
    <button type="button" class="rl-btn" onclick={onlegend}>{RAIL_UI.legendOpen}</button>
  </p>
{/if}

{#if narrow}
  <h3 class="rl-h">{RAIL_UI.theme}</h3>
  <div class="rl-seg" role="group" aria-label={RAIL_UI.theme}>
    {#each THEME_CHOICES as choice (choice)}
      <button
        type="button"
        aria-pressed={theme.choice === choice}
        onclick={() => theme.set(choice)}
      >
        {THEME_LABELS[choice]}
      </button>
    {/each}
  </div>
{/if}

<style>
  .first {
    margin-top: 4px;
  }

  .fams {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .fam {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px 2px 5px;
    border: 1px solid var(--paper-edge);
    border-radius: 12px;
    background: var(--paper-solid);
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }

  .fam:hover {
    border-color: var(--fam);
  }

  .fam[aria-pressed='true'] {
    border-color: var(--fam);
    box-shadow: inset 0 0 0 1.5px var(--fam);
  }

  .fam svg {
    overflow: visible;
    --mk-halo: var(--paper-solid);
  }

  .note {
    margin-top: 7px;
  }

  .toggles {
    margin: 0 -8px;
  }

  .rl-btn svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }

  .rl-btn[aria-pressed='true'] {
    border-color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--ink);
  }

  /* «Tegn» står ikke i linjen nederst på telefon (MapRail): tegnforklaringen åpnes her. */
  .phone-only {
    display: none;
  }

  @media (max-width: 560px) {
    .phone-only {
      display: block;
      margin-top: 12px;
    }
  }

  @media (max-width: 720px), (pointer: coarse) {
    .fam {
      min-height: 36px;
    }
  }
</style>
