<!--
  Én regulering i fanen Regulering (design/SPEC.md 3.3): tegnet i en tonet sirkel (pluss
  eller minus, i farge og form), navnet, mekanismen som nøytralt merke, isoenzym og vev,
  og hele notatet. Notatet kuttes ikke: et forbehold («Ikke fra forelesning») står ofte i en
  senere setning og må alltid synes. Bare «Slik virker det» (`via`) ligger bak «mer».

  Under selvtest kan navnet stå blankt (`onreveal`). Notatet og isoenzymet vises da ikke,
  fordi de nevner det som er skjult. Ellers holdes notatet tilbake som annen fritekst
  (HeldText), siden det kan nevne andre skjulte navn.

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
  import HeldText from './HeldText.svelte'
  import { hasAddition } from './info'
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
      {#if !masked && hasAddition([regulation.note])}
        <span class="ip-flag tone-violet"><Icon micro="addition" />{PANEL_UI.addition}</span>
      {/if}
    </div>
    {#if qualifiers.length > 0}
      <p class="ip-reg-meta">{UI.appliesTo} {qualifiers.join(' · ')}</p>
    {/if}
    {#if !masked}
      <HeldText text={[regulation.note, regulation.via ?? ''].join(' ')}>
        {#if regulation.via}
          <MoreText
            text={regulation.note}
            max={Infinity}
            label={PANEL_UI.more}
            class="ip-reg-note"
            after={via}
          />
        {:else}
          <p class="ip-reg-note">{regulation.note}</p>
        {/if}
      </HeldText>
    {/if}
  </div>
</li>
