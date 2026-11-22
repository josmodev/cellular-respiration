<!--
  Tekst som kuttes etter hel setning, aldri midt i (design/SPEC.md 3.3, student 10). Det som
  får plass innen `max` tegn vises, og resten ligger bak «Les mer» (eller «mer»). Knappen
  vises bare når noe faktisk er skjult. Resten står i siden (skjult), så den er en del av
  panelet og leses opp når den åpnes.

  Props
    text    teksten fra innholdet
    max     omtrent hvor mange tegn som vises først (minst én hel setning)
    label   knappeteksten: «Les mer» (standard) eller «mer»
    class   klassen på avsnittet
    after   noe som hører til resten (reguleringens «Slik virker det»), vises med den
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { PANEL_UI } from '../nb'
  import { splitLead } from './info'

  interface Props {
    text: string
    max?: number
    label?: string
    class?: string
    after?: Snippet
  }

  let { text, max = 200, label = PANEL_UI.readMore, class: cls = '', after }: Props = $props()

  const uid = $props.id()
  const parts = $derived(splitLead(text, max))
  const cut = $derived(parts.rest !== '' || after !== undefined)
  let open = $state(false)
  // Mellomrom som verdi: malen ville ellers fjernet det mellom to tagger.
  const SPACE = ' '
</script>

{#if !cut}
  <p class={cls}>{text}</p>
{:else}
  <p class={cls}>
    {parts.head}<span class="ip-rest" id="{uid}-rest" hidden={!open}>
      {#if parts.rest}{SPACE}{parts.rest}{/if}{#if after}{SPACE}{@render after()}{/if}
    </span>{SPACE}<button
      type="button"
      class="ip-more"
      aria-expanded={open}
      aria-controls="{uid}-rest"
      onclick={() => (open = !open)}
    >
      {open ? (label === PANEL_UI.readMore ? PANEL_UI.readLess : PANEL_UI.less) : label}
    </button>
  </p>
{/if}
