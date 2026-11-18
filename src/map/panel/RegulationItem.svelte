<!--
  Én regulering i en liste: tegnet (pluss eller T-strek), hvem eller hva det gjelder,
  virkning og mekanisme, og teksten fra innholdet. Brukes både på et trinn (hvem
  regulerer det) og på en metabolitt (hva den regulerer).

  Under selvtest kan navnet stå blankt (`onreveal`), og teksten holdes da tilbake,
  fordi den nevner det som er skjult.
-->
<script lang="ts">
  import type { Regulation } from '../../model/schema'
  import { EFFECT_LABELS, MECHANISM_LABELS, tissueLabel, UI } from '../nb'

  interface Props {
    regulation: Regulation
    /** Navnet som vises som lenke: regulatoren, eller trinnet som reguleres. */
    title: string
    /** Navnet på isoenzymet reguleringen gjelder, når den bare gjelder ett. */
    isozyme: string | null
    onopen: () => void
    /** Navnet er skjult for selvtest. Teksten og isoenzymet vises ikke. */
    masked?: boolean
    /** Gitt når navnet kan avsløres her: da står det en blank rute i stedet for lenken. */
    onreveal?: () => void
  }

  let { regulation, title, isozyme, onopen, masked = false, onreveal }: Props = $props()

  const qualifiers = $derived(
    [masked ? null : isozyme, ...(regulation.tissues ?? []).map(tissueLabel)].filter(
      (s): s is string => !!s,
    ),
  )
</script>

<li class="dp-reg">
  <span class="dp-effect dp-{regulation.effect}" aria-hidden="true">
    <svg width="12" height="12" viewBox="0 0 12 12">
      <path
        d={regulation.effect === 'activates' ? 'M 2 6 H 10 M 6 2 V 10' : 'M 2 6 H 9 M 9 2.2 V 9.8'}
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
      />
    </svg>
  </span>
  <div>
    <p class="dp-item-head">
      {#if masked && onreveal}
        <button type="button" class="dp-blank" onclick={onreveal} aria-label={UI.hiddenName}>
          ?
        </button>
      {:else}
        <button type="button" class="dp-link" onclick={onopen}>{title}</button>
      {/if}
    </p>
    <p class="dp-reg-meta">
      <strong class="dp-{regulation.effect}">{EFFECT_LABELS[regulation.effect]}</strong>
      · {MECHANISM_LABELS[regulation.mechanism]}
    </p>
    {#if qualifiers.length > 0}
      <p class="dp-qualifier">{UI.appliesTo} {qualifiers.join(' · ')}</p>
    {/if}
    {#if !masked}
      <p>{regulation.note}</p>
      {#if regulation.via}<p class="dp-muted">{regulation.via}</p>{/if}
    {/if}
  </div>
</li>
