<!--
  Forbeholdene fra merknadene (`review.note`) i Oversikt: setningene som begynner med «Ikke fra
  forelesning», med merket «tillegg». Selve merknadene står i fanen Kilder, men forbeholdet
  skal ikke ligge to trykk unna (CLAUDE.md: ikke presenter noe som forelesningsstoff når det
  ikke står i forelesningene). Holdes tilbake under selvtest som annen fritekst.

  Props
    parts      setningene (additionParts i info.ts)
    onsources  åpner fanen Kilder, eller utelatt (paneler uten faner)
-->
<script lang="ts">
  import Icon from '../../ui/Icon.svelte'
  import { PANEL_UI } from '../nb'
  import HeldText from './HeldText.svelte'

  interface Props {
    parts: readonly string[]
    onsources?: () => void
  }

  let { parts, onsources }: Props = $props()
  const uid = $props.id()
</script>

{#if parts.length > 0}
  <section class="ip-addition" aria-labelledby="{uid}-h">
    <h3 class="ip-label" id="{uid}-h">
      <span class="ip-flag tone-violet"><Icon micro="addition" />{PANEL_UI.addition}</span>
      {PANEL_UI.additionHeading}
    </h3>
    <HeldText text={parts.join(' ')}>
      <ul class="ip-addition-list">
        {#each parts as part, i (i)}<li>{part}</li>{/each}
      </ul>
    </HeldText>
    {#if onsources}
      <button type="button" class="ip-textlink" onclick={onsources}>
        {PANEL_UI.additionSee}<Icon name="chevron-right" />
      </button>
    {/if}
  </section>
{/if}
