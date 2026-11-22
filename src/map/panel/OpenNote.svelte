<!--
  Merknaden (`review.note`) åpent i et panel uten faner (kompartment, planlagt vei), slik det
  gamle panelet viste den. Et forbehold («Ikke fra forelesning …») gir merket «tillegg».
  Holdes tilbake under selvtest som annen fritekst.

  Props
    note  merknaden fra innholdet
-->
<script lang="ts">
  import Icon from '../../ui/Icon.svelte'
  import { PANEL_UI, UI } from '../nb'
  import HeldText from './HeldText.svelte'
  import { hasAddition } from './info'

  interface Props {
    note: string
  }

  let { note }: Props = $props()
</script>

<div class="ip-note">
  <p class="ip-note-key">
    {UI.note}{#if hasAddition([note])}
      <span class="ip-flag tone-violet"><Icon micro="addition" />{PANEL_UI.addition}</span>
    {/if}
  </p>
  <HeldText text={note}><p>{note}</p></HeldText>
</div>
