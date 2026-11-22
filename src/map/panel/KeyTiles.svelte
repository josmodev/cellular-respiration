<!--
  Nøkkeltall som fliser (design/SPEC.md 3.3): tallet i tidsskriftserifen, en kort etikett
  under. Bare tall med fortegn i et energiregnskap får farge (grønt for dannet, rødt for
  brukt), og alltid sammen med fortegnet. Tallene regnes ut av panelet som bruker flisene
  (src/derive/energy.ts), aldri skrevet inn for hånd.

  Under flisene står «Vis regnestykket» (`calc`) når det finnes: hele regnskapet, med
  gangene trinnet går i hver vei.

  Props
    tiles   flisene som vises
    calc    regnestykket bak «Vis regnestykket», eller utelatt
    more    hvor mange tall som bare står i regnestykket
-->
<script lang="ts" module>
  export interface Tile {
    key: string
    value: string
    unit?: string
    label: string
    tone?: 'gain' | 'cost' | null
    /** Over to kolonner (et langt tall, ΔG°′ med enhet), så det aldri kuttes. */
    wide?: boolean
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from '../../ui/Icon.svelte'
  import { PANEL_UI } from '../nb'

  interface Props {
    tiles: readonly Tile[]
    calc?: Snippet
    more?: number
  }

  let { tiles, calc, more = 0 }: Props = $props()

  const uid = $props.id()
  let open = $state(false)
  /** Plassene flisene tar (en bred flis tar to): tre kolonner når det går opp. */
  const slots = $derived(tiles.reduce((n, tile) => n + (tile.wide ? 2 : 1), 0))
</script>

<div class="ip-block">
  {#if tiles.length > 0}
    <ul class="ip-tiles" class:ip-tiles-3={slots % 3 === 0 || slots > 4}>
      {#each tiles as tile (tile.key)}
        <li
          class="ip-tile"
          class:ip-gain={tile.tone === 'gain'}
          class:ip-cost={tile.tone === 'cost'}
          class:ip-tile-wide={tile.wide}
        >
          <span class="ip-tile-num">
            {tile.value}{#if tile.unit}<span class="ip-tile-unit">{tile.unit}</span>{/if}
          </span>
          <span class="ip-tile-label">{tile.label}</span>
        </li>
      {/each}
    </ul>
  {/if}
  {#if calc}
    <button
      type="button"
      class="ip-calc-toggle"
      aria-expanded={open}
      aria-controls="{uid}-calc"
      onclick={() => (open = !open)}
    >
      {open ? PANEL_UI.hideCalc : PANEL_UI.showCalc}{#if more > 0 && !open}<span class="ip-q">
          · {PANEL_UI.calcMore(more)}
        </span>{/if}
      <Icon name="chevron-down" />
    </button>
    <div class="ip-calc" id="{uid}-calc" hidden={!open}>
      {@render calc()}
    </div>
  {/if}
</div>
