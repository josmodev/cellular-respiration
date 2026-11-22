<!--
  Sammenleggbar seksjon i informasjonspanelet (design/SPEC.md 3.3): ikon i en tonet rute,
  tittel, et utdrag regnet ut fra innholdet og statusmerker med tekst. Ingenting fjernes:
  det som ikke vises først, ligger her og åpnes med ett trykk.

  - `h3 > button[aria-expanded][aria-controls]`, så skjermlesere og tastatur får en vanlig
    knapp i overskriftsstrukturen.
  - Tekstseksjoner står i siden med `hidden="until-found"`: Ctrl+F finner teksten og åpner
    seksjonen. Figurer og 3D (`lazy`) tegnes først når seksjonen åpnes.
  - Åpen eller lukket huskes per seksjonstype (`type`), se sections.svelte.ts.

  Props
    type      seksjonstypen («structures», «explanation», …): nøkkelen valget huskes under
    icon      ikonet i ruten
    title     overskriften
    summary   utdraget under overskriften (regnet ut, aldri skrevet for hånd)
    draft     merket «utkast» (bare når seksjonens status avviker fra hodets)
    checked   merket «kontrollert» (Kilder: status per enhet)
    addition  merket «tillegg» (seksjonen har noe som ikke er fra forelesningene)
    lazy      innholdet tegnes først når seksjonen åpnes
    open      bindbar: åpen nå
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from '../../ui/Icon.svelte'
  import type { IconName } from '../../ui/icons'
  import { PANEL_UI } from '../nb'
  import { sectionOpen, setSectionOpen } from './sections.svelte'

  interface Props {
    type: string
    icon: IconName
    title: string
    summary?: string
    draft?: boolean
    checked?: boolean
    addition?: boolean
    lazy?: boolean
    open?: boolean
    children: Snippet
  }

  let {
    type,
    icon,
    title,
    summary = '',
    draft = false,
    checked = false,
    addition = false,
    lazy = false,
    open = $bindable(sectionOpen(type)),
    children,
  }: Props = $props()

  const uid = $props.id()
  const bodyId = `${uid}-body`
  /** Innholdet er tegnet: alltid for tekst, for figurer fra første gang seksjonen åpnes. */
  let opened = $state(false)
  const rendered = $derived(!lazy || open || opened)

  function toggle(): void {
    open = !open
    if (open) opened = true
    setSectionOpen(type, open)
  }

  // Ctrl+F fant teksten i en lukket seksjon: nettleseren viser den, og seksjonen åpnes.
  let bodyEl = $state<HTMLElement>()
  $effect(() => {
    const el = bodyEl
    if (!el) return
    const found = () => {
      open = true
      setSectionOpen(type, true)
    }
    el.addEventListener('beforematch', found)
    return () => el.removeEventListener('beforematch', found)
  })
</script>

<section class="ip-sec" class:ip-sec-open={open} data-section={type}>
  <h3 class="ip-sec-head">
    <button
      type="button"
      class="ip-sec-button"
      aria-expanded={open}
      aria-controls={bodyId}
      onclick={toggle}
    >
      <span class="ip-sec-icon"><Icon name={icon} /></span>
      <span class="ip-sec-text">
        <span class="ip-sec-title">{title}</span>
        {#if summary}<span class="ip-sec-summary">{summary}</span>{/if}
      </span>
      <span class="ip-sec-flags">
        {#if draft}
          <span class="ip-flag tone-amber"><Icon micro="draft" />{PANEL_UI.draft}</span>
        {/if}
        {#if checked}
          <span class="ip-flag tone-green"><Icon micro="checked" />{PANEL_UI.checked}</span>
        {/if}
        {#if addition}
          <span class="ip-flag tone-violet"><Icon micro="addition" />{PANEL_UI.addition}</span>
        {/if}
      </span>
      <span class="ip-sec-chevron"><Icon name="chevron-down" /></span>
    </button>
  </h3>
  <div
    class="ip-sec-body"
    id={bodyId}
    role="region"
    aria-label={title}
    hidden={open ? undefined : lazy ? true : 'until-found'}
    bind:this={bodyEl}
  >
    {#if rendered}{@render children()}{/if}
  </div>
</section>
