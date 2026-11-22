<!--
  Fritekst som holdes tilbake under selvtest (textHeld i selftest.ts): sammendrag, merknader
  og forklaringer kan nevne navn som er skjult. Da står en linje med «Vis teksten likevel»
  i stedet, og teksten vises først når man ber om den. Ellers vises innholdet som det er.

  Props
    text      teksten som avgjør om noe holdes tilbake (det `children` viser)
    children  innholdet
    force     holdes tilbake under all selvtest, også når teksten ikke nevner et skjult navn
              (aliaser, der en forkortelse kan røpe svaret uten å være et navn masken kjenner)
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { UI } from '../nb'
  import { selftestActive, textHeld } from './selftest'

  interface Props {
    text: string
    children: Snippet
    force?: boolean
  }

  let { text, children, force = false }: Props = $props()

  let shown = $state(false)
  const held = $derived(!shown && (textHeld(text) || (force && selftestActive())))
</script>

{#if held}
  <p class="ip-held">
    {UI.hiddenSummary}
    <button type="button" class="ip-more" onclick={() => (shown = true)}>{UI.showAnyway}</button>
  </p>
{:else}
  {@render children()}
{/if}
