<!--
  Det felles hodet i informasjonspanelet (design/SPEC.md 3.2), brukt av alle paneltypene:
  trinn, enzym, stoff, vei, planlagt vei, kompartment og «skjult for selvtest».

  Fire linjer:
    1. overlinje: typeikon, hvor elementet står («Trinn 3 · glykolysen», «+N» for flere
       veier), «Fokuser» og Lukk
    2. tittel i serif (lange navn mindre), høyst tre linjer, `tabindex="-1"` så fokus kan
       flyttes hit etter navigasjon
    3. undertittel: det norske tilleggsnavnet og den engelske termen med forkortelse
    4. merker og meta i én gruppe: kontrollstatus først (alltid med tekst), høyst to faglige
       merker og «+N», moduluke (bryter) og sted

  Når hodet har rullet bort, legges en kompakt linje over (typeikon, tittel, status og
  Lukk). Den vises bare med opasitet og flytting, så ingenting i flyten endrer høyde.

  Alt som vises her er allerede silt for selvtest av panelet som bruker hodet.
-->
<script lang="ts" module>
  import type { MicroIconName } from '../../ui/icons'

  /** Et faglig merke i hodet («Irreversibel», «Hastighetsbegrensende»). */
  export interface HeaderTag {
    key: string
    text: string
    /** Fargetone (green, red, amber, violet, neutral …). */
    tone: string
    micro?: MicroIconName
    /** Merket gjelder noe som ikke er fra forelesningene («Ikke fra forelesning»). */
    addition?: string
    /**
     * Fagtermen i parentes («rate-limiting»): står i verktøytipset og for skjermlesere, så
     * merket holder seg kort i hodet (design/SPEC.md 3.2: hodet høyst 210 px).
     */
    term?: string
    title?: string
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte'
  import type { Weeks } from '../../derive/moduleWeeks'
  import type { FocusScope } from '../../derive/focus'
  import type { Graph } from '../../model/graph'
  import type { RouteFamily } from '../../model/schema'
  import { app, type SelectableKind } from '../../store/app.svelte'
  import Icon from '../../ui/Icon.svelte'
  import type { IconName } from '../../ui/icons'
  import { PANEL_UI } from '../nb'
  import FocusButton from './FocusButton.svelte'
  import type { PanelStatus } from './info'
  import WeekTags from './WeekTags.svelte'

  interface Props {
    icon: IconName
    /** Overlinjen i deler: den første vises, resten bak «+N». */
    over?: readonly string[]
    title: string
    /** Norsk tilleggsnavn (reaksjonen ved enzymet, alias). */
    sub?: string
    /** Engelsk eller latinsk term og forkortelse, i tertiær farge. */
    term?: string
    status?: PanelStatus | null
    /** Trykk på statusmerket: åpner Kilder. */
    onstatus?: () => void
    tags?: readonly HeaderTag[]
    weeks?: Weeks
    support?: readonly number[]
    place?: string
    family?: RouteFamily | null
    focus?: {
      graph: Graph
      kind: SelectableKind
      choices: readonly string[]
      focus: FocusScope | null
    }
  }

  let {
    icon,
    over = [],
    title,
    sub,
    term,
    status = null,
    onstatus,
    tags = [],
    weeks,
    support = [],
    place,
    family = null,
    focus,
  }: Props = $props()

  const SEP = ' · '
  /** Høyst to faglige merker vises først (design/SPEC.md 3.2). */
  const KEY_TAGS = 2
  const uid = $props.id()

  let allTags = $state(false)
  let allOver = $state(false)
  const shownTags = $derived(allTags ? tags : tags.slice(0, KEY_TAGS))
  /** Merkene utover de to første. «+N» er en bryter som står, så fokus blir der den er. */
  const extraTags = $derived(Math.max(0, tags.length - KEY_TAGS))
  const long = $derived(title.length > 28)

  const statusText = $derived(
    status === 'checked'
      ? PANEL_UI.statusChecked
      : status === 'partial'
        ? PANEL_UI.statusPartial
        : PANEL_UI.statusDraft,
  )
  const statusTitle = $derived(
    status === 'checked'
      ? PANEL_UI.statusCheckedTitle
      : status === 'partial'
        ? PANEL_UI.statusPartialTitle
        : PANEL_UI.statusDraftTitle,
  )
  const statusTone = $derived(status === 'checked' ? 'green' : 'amber')
  const statusIcon = $derived<MicroIconName>(status === 'checked' ? 'checked' : 'draft')

  // Den kompakte linjen: synlig når hodet har rullet bort under den.
  let headEl = $state<HTMLElement>()
  let compactEl = $state<HTMLElement>()
  let compact = $state(false)
  onMount(() => {
    const scroller = headEl?.closest('.ip-scroll')
    if (!scroller || !headEl) return
    const update = () => {
      if (!headEl || !compactEl) return
      const bottom = headEl.offsetTop + headEl.offsetHeight
      compact = scroller.scrollTop > 0 && scroller.scrollTop >= bottom - compactEl.offsetHeight - 1
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    return () => scroller.removeEventListener('scroll', update)
  })
</script>

{#snippet statusBadge(compactLine: boolean)}
  {#if status}
    {#if onstatus}
      <button
        type="button"
        class="ip-badge tone-{statusTone}"
        title={statusTitle}
        tabindex={compactLine ? -1 : undefined}
        onclick={onstatus}
      >
        <Icon micro={statusIcon} />{statusText}
      </button>
    {:else}
      <span class="ip-badge tone-{statusTone}" title={statusTitle}>
        <Icon micro={statusIcon} />{statusText}
      </span>
    {/if}
  {/if}
{/snippet}

<div class="ip-compact-dock">
  <div class="ip-compact" class:ip-compact-on={compact} aria-hidden="true" bind:this={compactEl}>
    <Icon name={icon} />
    <span class="ip-compact-title">{title}</span>
    {@render statusBadge(true)}
    <button type="button" class="ip-icon-button" tabindex="-1" onclick={() => app.select(null)}>
      <Icon name="x" size={20} />
    </button>
  </div>
</div>

<header
  class="ip-head"
  bind:this={headEl}
  style:--ip-stripe={family ? `var(--fam-${family})` : 'var(--c-rule)'}
>
  <span class="ip-stripe" aria-hidden="true"></span>
  <svg class="ip-pattern" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="{uid}-hex" width="42" height="24.249" patternUnits="userSpaceOnUse">
        <path
          d="M0 12.12L7 0H21L28 12.12L21 24.25H7ZM28 12.12H42"
          fill="none"
          stroke="currentColor"
          stroke-width="1"
        />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#{uid}-hex)" />
  </svg>

  <div class="ip-row1">
    <span class="ip-type-icon"><Icon name={icon} /></span>
    <p class="ip-over">
      {#if over.length > 0}
        {allOver ? over.join(' · ') : over[0]}
        {#if over.length > 1}
          <button
            type="button"
            class="ip-over-more"
            aria-label={allOver ? PANEL_UI.fewerOver : PANEL_UI.moreOver(over.length - 1)}
            aria-expanded={allOver}
            onclick={() => (allOver = !allOver)}
          >
            {allOver ? '−' : `+${over.length - 1}`}
          </button>
        {/if}
      {/if}
    </p>
    {#if focus}
      <FocusButton
        graph={focus.graph}
        kind={focus.kind}
        choices={focus.choices}
        focus={focus.focus}
      />
    {/if}
    <button
      type="button"
      class="ip-icon-button ip-close"
      aria-label={PANEL_UI.close}
      title={PANEL_UI.close}
      onclick={() => app.select(null)}
    >
      <Icon name="x" size={20} />
    </button>
  </div>

  <h2 class="ip-title" class:ip-title-long={long} tabindex="-1">{title}</h2>
  {#if sub || term}
    <p class="ip-sub">
      {#if sub}{sub}{/if}{#if sub && term}{SEP}{/if}{#if term}<span class="ip-term">
          {term}
        </span>{/if}
    </p>
  {/if}

  <ul class="ip-tags" id="{uid}-tags">
    {#if status}<li>{@render statusBadge(false)}</li>{/if}
    {#each shownTags as tag (tag.key)}
      <li>
        <span
          class="ip-badge tone-{tag.tone}"
          title={tag.title ?? (tag.term ? `${tag.text} (${tag.term})` : undefined)}
        >
          {#if tag.micro}<Icon micro={tag.micro} />{/if}{tag.text}{#if tag.term}<span class="ip-sr">
              {` (${tag.term})`}
            </span>{/if}{#if tag.addition}<span class="ip-badge-add">
              <Icon micro="addition" />{tag.addition}
            </span>{/if}
        </span>
      </li>
    {/each}
    {#if extraTags > 0}
      <li>
        <button
          type="button"
          class="ip-badge ip-badge-more"
          aria-label={allTags ? PANEL_UI.fewerTags : PANEL_UI.moreTags(extraTags)}
          aria-controls="{uid}-tags"
          aria-expanded={allTags}
          onclick={() => (allTags = !allTags)}
        >
          {allTags ? '−' : `+${extraTags}`}
        </button>
      </li>
    {/if}
    {#if weeks}<WeekTags {weeks} {support} />{/if}
    {#if place}
      <li><span class="ip-meta"><Icon micro="place" />{place}</span></li>
    {/if}
  </ul>
</header>
