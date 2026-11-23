<!--
  Panelet «Søk» i skinnen: et tekstfelt og treffene under (src/derive/search.ts). Feltet er
  en combobox som styrer listen (aria-activedescendant). Tilstanden og tastene står i
  ./searchCombo.svelte.ts: første treff er markert når listen endres, pil opp og ned flytter
  markeringen, Enter velger det markerte treffet og Esc lukker panelet (ingenting under en
  IME-sammensetning). Statuslinjen sier hvor mange treff det er. Et klikk på et treff velger
  det. MapView lukker panelet, flyr kartet dit og velger tingen (app.flyTo), som en dyplenke,
  og flytter fokus til overskriften i informasjonspanelet.

  Props
    index    indeksen over det som er tegnet (buildSearchIndex)
    onpick   et treff er valgt
    onclose  Esc i feltet
-->
<script lang="ts">
  import { matchedAlso, type SearchEntry, type SearchHit } from '../../derive/search'
  import { SearchCombo } from './searchCombo.svelte'
  import { RAIL_UI } from './text'

  interface Props {
    index: readonly SearchEntry[]
    onpick: (hit: SearchHit) => void
    onclose: () => void
  }

  let { index, onpick, onclose }: Props = $props()

  const combo = new SearchCombo(() => index)
  let input = $state<HTMLInputElement>()
  let list = $state<HTMLUListElement>()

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

  function onkeydown(event: KeyboardEvent): void {
    const result = combo.key(event)
    if (!result) return
    event.preventDefault()
    if (result.kind === 'pick') onpick(result.hit)
    else if (result.kind === 'close') onclose()
    else
      list
        ?.querySelector(`#mk-search-${result.to}`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
</script>

<input
  bind:this={input}
  value={combo.query}
  class="field"
  type="search"
  role="combobox"
  aria-label={RAIL_UI.searchLabel}
  aria-expanded={combo.hits.length > 0}
  aria-controls="mk-search-list"
  aria-autocomplete="list"
  aria-activedescendant={combo.hits[combo.active] ? `mk-search-${combo.active}` : undefined}
  placeholder={RAIL_UI.searchPlaceholder}
  autocomplete="off"
  autocapitalize="off"
  spellcheck="false"
  enterkeyhint="search"
  oninput={(event) => combo.setQuery(event.currentTarget.value)}
  {onkeydown}
/>

<ul
  bind:this={list}
  id="mk-search-list"
  class="hits"
  role="listbox"
  aria-label={RAIL_UI.searchResults}
>
  {#each combo.hits as hit, i (`${hit.entry.kind}:${hit.entry.id}:${hit.entry.node ?? ''}`)}
    {@const also = matchedAlso(hit)}
    {@const sub = subOf(hit)}
    <li
      id="mk-search-{i}"
      class="hit"
      role="option"
      tabindex="-1"
      aria-selected={i === combo.active}
      onclick={() => onpick(hit)}
      onkeydown={(event) => event.key === 'Enter' && onpick(hit)}
      onpointermove={() => combo.point(i)}
    >
      <span class="name">
        {hit.entry.name.nb}{#if also}<span class="also">{` (${also})`}</span>{/if}
      </span>
      <span class="kind">{RAIL_UI.searchKinds[hit.entry.kind]}</span>
      {#if sub}<span class="sub">{sub}</span>{/if}
    </li>
  {/each}
</ul>

<p class="rl-p rl-muted rl-small count" role="status">{combo.status}</p>
{#if combo.hits.length > 0}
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

  .count {
    margin-top: var(--space-2);
  }

  .count:empty {
    display: none;
  }

  .keys {
    margin-top: var(--space-1);
  }

  /* Berøringsskjerm uten tastatur: hintet om piltastene sier ingenting. */
  @media (hover: none) {
    .keys {
      display: none;
    }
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
