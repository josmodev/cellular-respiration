<!--
  Panelet «Søk» i skinnen: et tekstfelt og treffene under (src/derive/search.ts). Feltet er
  en combobox som styrer listen (aria-activedescendant): pil opp og ned flytter markeringen,
  Enter velger det markerte treffet (eller det første), Esc lukker panelet. Et klikk på et
  treff velger det. MapView lukker panelet, flyr kartet dit og velger tingen (app.flyTo),
  som en dyplenke.

  Props
    index    indeksen over det som er tegnet (buildSearchIndex)
    onpick   et treff er valgt
    onclose  Esc i feltet
-->
<script lang="ts">
  import { matchedAlso, search, type SearchEntry, type SearchHit } from '../../derive/search'
  import { RAIL_UI } from './text'

  interface Props {
    index: readonly SearchEntry[]
    onpick: (hit: SearchHit) => void
    onclose: () => void
  }

  let { index, onpick, onclose }: Props = $props()

  let query = $state('')
  /** Det markerte treffet (piltastene), eller -1 før piltastene er brukt. */
  let active = $state(-1)
  let input = $state<HTMLInputElement>()
  let list = $state<HTMLUListElement>()

  const hits = $derived(search(index, query))
  const empty = $derived(query.trim() !== '' && hits.length === 0)

  export function focusInput(): void {
    input?.focus({ preventScroll: true })
  }

  function subOf(hit: SearchHit): string {
    const { entry } = hit
    if (entry.kind === 'reaction' && entry.pathwayName && entry.number !== undefined)
      return RAIL_UI.searchStep(entry.pathwayName, entry.number)
    if (entry.pathwayName) return entry.pathwayName
    if (entry.steps) return RAIL_UI.searchSideArc(entry.steps)
    return ''
  }

  function move(to: number): void {
    if (hits.length === 0) return
    active = (to + hits.length) % hits.length
    list
      ?.querySelector(`#mk-search-${active}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function onkeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
        move(active + 1)
        break
      case 'ArrowUp':
        move(active < 0 ? hits.length - 1 : active - 1)
        break
      case 'Enter': {
        const hit = hits[active] ?? hits[0]
        if (!hit) return
        onpick(hit)
        break
      }
      case 'Escape':
        onclose()
        break
      default:
        return
    }
    event.preventDefault()
  }
</script>

<input
  bind:this={input}
  bind:value={query}
  class="field"
  type="search"
  role="combobox"
  aria-label={RAIL_UI.searchLabel}
  aria-expanded={hits.length > 0}
  aria-controls="mk-search-list"
  aria-autocomplete="list"
  aria-activedescendant={active >= 0 && hits[active] ? `mk-search-${active}` : undefined}
  placeholder={RAIL_UI.searchPlaceholder}
  autocomplete="off"
  autocapitalize="off"
  spellcheck="false"
  enterkeyhint="search"
  oninput={() => (active = -1)}
  {onkeydown}
/>

<ul
  bind:this={list}
  id="mk-search-list"
  class="hits"
  role="listbox"
  aria-label={RAIL_UI.searchResults}
>
  {#each hits as hit, i (`${hit.entry.kind}:${hit.entry.id}:${hit.entry.node ?? ''}`)}
    {@const also = matchedAlso(hit)}
    {@const sub = subOf(hit)}
    <li
      id="mk-search-{i}"
      class="hit"
      role="option"
      tabindex="-1"
      aria-selected={i === active}
      onclick={() => onpick(hit)}
      onkeydown={(event) => event.key === 'Enter' && onpick(hit)}
      onpointermove={() => (active = i)}
    >
      <span class="name">
        {hit.entry.name.nb}{#if also}<span class="also">{` (${also})`}</span>{/if}
      </span>
      <span class="kind">{RAIL_UI.searchKinds[hit.entry.kind]}</span>
      {#if sub}<span class="sub">{sub}</span>{/if}
    </li>
  {/each}
</ul>

<p class="rl-p rl-muted none" role="status">{empty ? RAIL_UI.searchNone : ''}</p>
{#if hits.length > 0}
  <p class="rl-p rl-muted rl-small keys">{RAIL_UI.searchKeys}</p>
{/if}

<style>
  .field {
    box-sizing: border-box;
    width: 100%;
    min-height: 36px;
    margin: var(--space-1) 0 var(--space-2);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    background: var(--paper-solid);
    color: var(--ink);
    font: inherit;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .field::placeholder {
    color: var(--text-muted);
  }

  .hits {
    display: grid;
    gap: var(--space-0-5);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hit {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: var(--space-2);
    align-items: baseline;
    min-height: 32px;
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-md);
    color: var(--ink);
    cursor: pointer;
  }

  .hit[aria-selected='true'] {
    background: color-mix(in oklab, var(--ink) 9%, transparent);
  }

  .name {
    min-width: 0;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    overflow-wrap: anywhere;
  }

  .also {
    font-weight: var(--weight-regular);
    color: var(--text-muted);
  }

  .kind {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  .sub {
    grid-column: 1 / -1;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  .none:empty {
    display: none;
  }

  .keys {
    margin-top: var(--space-3);
  }

  @media (max-width: 720px), (pointer: coarse) {
    .field {
      min-height: 44px;
      /* 16 px: iOS zoomer ikke inn på feltet. */
      font-size: var(--fs-base);
      line-height: var(--lh-base);
    }

    .hit {
      min-height: 44px;
      align-content: center;
    }
  }
</style>
