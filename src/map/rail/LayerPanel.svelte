<!--
  Panelet «Lag» i skinnen (INTEGRATION.md §6.1):
    - Fremhev tema: fire familieknapper, én om gangen. Et nytt klikk på den som er valgt,
      slår temaet av. Veiene i familien fremheves med samme mekanisme som moduluken (bånd
      under linjen i familiens farge, resten tonet ned), og temaet står i adressen
      (?tema=lipid). Familiene er en redaksjonell gruppering: det står under knappene.
    - Fremhev vev: veiene som går i et vev fremheves på samme måte (?vev=erythrocyte), og
      innføringen om vevet åpnes. Temaet og vevet utelukker hverandre.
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
    onsearch        knappen «Søk i kartet», øverst og bare på smal skjerm (der «Søk» ikke står
                    i linjen nederst)
    searchOff       søket er slått av: grunnen (knappen står, men er av, med grunnen under)
    mastery         «Farg veiene etter mestring» er på
    masteryBlocked  en øvingsmaske står på kartet: fargen er av så lenge
    onmastery       bryteren
-->
<script lang="ts">
  import type { WorldLayout } from '../../model/schema'
  import Icon from '../../ui/Icon.svelte'
  import { app } from '../../store/app.svelte'
  import { MASTERY_UI } from '../../quiz/practiceText'
  import { FAMILY_CHOICES, TISSUE_CHOICES } from '../../store/route'
  import { loadActivity } from '../../tissue/activity'
  import { theme } from '../../store/theme.svelte'
  import { THEME_CHOICES, THEME_LABELS } from '../../store/theme'
  import FamilyGlyph from '../FamilyGlyph.svelte'
  import RailSwitch from './RailSwitch.svelte'
  import RailIcon from './RailIcon.svelte'
  import { RAIL_UI } from './text'

  interface Props {
    families: WorldLayout['families']
    hasStructures: boolean
    atAtom: boolean
    narrow: boolean
    onstructures: () => void
    onlegend?: () => void
    onsearch?: () => void
    searchOff?: string | null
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
    onsearch,
    searchOff = null,
    mastery = false,
    masteryBlocked = false,
    onmastery,
  }: Props = $props()

  /** Vevene som kan fremheves, med navnet og innføringen fra content/tissue-activity/. */
  const tissues = TISSUE_CHOICES.flatMap((choice) => {
    const tissue = loadActivity().activity.tissues.find((t) => t.id === choice)
    return tissue ? [{ choice, name: tissue.name, entry: tissue.entry }] : []
  })

  /** Familiene som kan fremheves, i fast rekkefølge, bare de som står i world.yaml. */
  const choices = $derived(
    FAMILY_CHOICES.flatMap((id) => {
      const info = families?.[id]
      return info ? [{ id, info }] : []
    }),
  )
</script>

{#if onsearch && narrow}
  <!-- Smal skjerm: «Søk» står ikke i linjen nederst. Første rad, så den synes uten rulling. -->
  <div class="search">
    <button
      type="button"
      class="rl-btn"
      aria-disabled={searchOff ? 'true' : undefined}
      aria-describedby={searchOff ? 'mk-layers-search-off' : undefined}
      title={searchOff ?? RAIL_UI.tools.search.title}
      onclick={() => !searchOff && onsearch()}
    >
      <RailIcon name="search" />
      {RAIL_UI.searchOpen}
    </button>
    {#if searchOff}
      <p class="rl-p rl-muted rl-small" id="mk-layers-search-off">{searchOff}</p>
    {/if}
  </div>
{/if}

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

<h3 class="rl-h">{RAIL_UI.tissueHeading}</h3>
<div class="fams" role="group" aria-label={RAIL_UI.tissueHeading}>
  {#each tissues as { choice, name, entry } (choice)}
    {@const on = app.tissue === choice}
    <button
      type="button"
      class="fam tissue"
      aria-pressed={on}
      title={on ? RAIL_UI.tissueOff(name) : RAIL_UI.tissueOn(name)}
      onclick={() => app.toggleTissue(choice, entry)}
    >
      {name}
    </button>
  {/each}
</div>
<p class="rl-p rl-muted rl-small note">{RAIL_UI.tissueNote}</p>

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
      <Icon name="hexagon" />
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
    margin-top: var(--space-1);
  }

  .fams {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }

  .fam {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-0-5) var(--space-3) var(--space-0-5) var(--space-1);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-lg);
    background: var(--paper-solid);
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .fam:hover {
    border-color: var(--fam);
  }

  .fam[aria-pressed='true'] {
    border-color: var(--fam);
    box-shadow: inset 0 0 0 1.5px var(--fam);
  }

  .tissue {
    --fam: var(--c-action);
    padding-left: var(--space-3);
  }

  .fam svg {
    overflow: visible;
    --mk-halo: var(--paper-solid);
  }

  .note {
    margin-top: var(--space-2);
  }

  .toggles {
    margin: 0 -8px;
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
      margin-top: var(--space-3);
    }
  }

  .search {
    margin: var(--space-1) 0 var(--space-2);
  }

  .search .rl-btn {
    width: 100%;
    justify-content: flex-start;
  }

  .search .rl-btn[aria-disabled='true'] {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .search .rl-p {
    margin-top: var(--space-1);
  }

  @media (max-width: 720px), (pointer: coarse) {
    .fam {
      min-height: 36px;
    }

    /* Treffmålet på berøringsskjerm. */
    .search .rl-btn {
      min-height: 44px;
    }
  }
</style>
