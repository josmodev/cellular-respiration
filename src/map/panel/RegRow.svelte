<!--
  Én regulering i fanen Regulering (design/SPEC.md 3.3): tegnet i en tonet sirkel (pluss
  eller minus, i farge og form), navnet, mekanismen som nøytralt merke, isoenzym og vev,
  og notatet kuttet etter første setning med «mer». «Slik virker det» (`via`) ligger bak den
  samme «mer».

  Under selvtest kan navnet stå blankt (`onreveal`). Notatet og isoenzymet vises da ikke,
  fordi de nevner det som er skjult.

  Props
    regulation  reguleringen fra innholdet
    title       navnet som vises: regulatoren, eller trinnet som reguleres
    isozyme     isoenzymet reguleringen gjelder, eller null
    onopen      åpner regulatoren eller trinnet
    masked      navnet er skjult for selvtest
    onreveal    gitt når navnet kan avsløres her: da står en blank rute i stedet for navnet
-->
<script lang="ts">
  import type { Regulation } from '../../model/schema'
  import Icon from '../../ui/Icon.svelte'
  import { EFFECT_LABELS, MECHANISM_LABELS, PANEL_UI, tissueLabel, UI } from '../nb'
  import MoreText from './MoreText.svelte'

  interface Props {
    regulation: Regulation
    title: string
    isozyme: string | null
    onopen: () => void
    masked?: boolean
    onreveal?: () => void
  }

  let { regulation, title, isozyme, onopen, masked = false, onreveal }: Props = $props()

  const qualifiers = $derived(
    [masked ? null : isozyme, ...(regulation.tissues ?? []).map(tissueLabel)].filter(
      (s): s is string => !!s,
    ),
  )
  const tone = $derived(regulation.effect === 'activates' ? 'green' : 'red')
</script>

{#snippet via()}
  <span class="ip-reg-via"><strong>{PANEL_UI.howItWorks}:</strong> {regulation.via}</span>
{/snippet}

<li class="ip-reg">
  <span class="ip-circle tone-{tone}">
    <Icon
      name={regulation.effect === 'activates' ? 'plus' : 'minus'}
      label={EFFECT_LABELS[regulation.effect]}
    />
  </span>
  <div class="ip-reg-main">
    <div class="ip-reg-top">
      {#if masked && onreveal}
        <button type="button" class="dp-blank" onclick={onreveal} aria-label={UI.hiddenName}>
          ?
        </button>
      {:else}
        <button type="button" class="ip-reg-name" onclick={onopen}>{title}</button>
      {/if}
      <span class="ip-mech">{MECHANISM_LABELS[regulation.mechanism]}</span>
    </div>
    {#if qualifiers.length > 0}
      <p class="ip-reg-meta">{UI.appliesTo} {qualifiers.join(' · ')}</p>
    {/if}
    {#if !masked}
      <MoreText
        text={regulation.note}
        max={0}
        label={PANEL_UI.more}
        class="ip-reg-note"
        after={regulation.via ? via : undefined}
      />
    {/if}
  </div>
</li>
