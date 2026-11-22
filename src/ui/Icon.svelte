<!--
  Felles ikon (design/SPEC.md 1.4). Tegningene ligger i src/assets/icons/ (se icons.ts).

  - `name`: Lucide eller eget fagtegn i 24-rute, vist i 16, 20 eller 24 px med strek 1,75.
    Lucide krympes aldri under 16 px; mindre tekst bruker et mikrotegn.
  - `micro`: eget mikrotegn i 12-rute, vist i 12 px med strek 1,5.

  Ikonet er pynt (aria-hidden) med mindre `label` er satt. Et ikon uten synlig tekst skal
  bare stå der en tekstetikett står rett ved, og får da `label`. Statusikoner står aldri
  alene: «utkast» og «tillegg» vises alltid med tekst.
-->
<script lang="ts">
  import { ICONS, MICRO, type IconName, type MicroIconName } from './icons'

  type Common = { label?: string; class?: string }
  type Props =
    | (Common & { name: IconName; size?: 16 | 20 | 24; micro?: never })
    | (Common & { micro: MicroIconName; name?: never; size?: never })

  const props: Props = $props()

  const drawing = $derived(props.micro ? MICRO[props.micro] : ICONS[props.name!])
  const px = $derived(props.micro ? 12 : (props.size ?? 16))
  const stroke = $derived(drawing.grid === 12 ? 1.5 : 1.75)
</script>

<svg
  class={['icon', `icon-${px}`, props.class]}
  width={px}
  height={px}
  viewBox="0 0 {drawing.grid} {drawing.grid}"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  focusable="false"
  role={props.label ? 'img' : undefined}
  aria-label={props.label}
  aria-hidden={props.label ? undefined : 'true'}
>
  {#each drawing.nodes as node, i (i)}
    {#if node.tag === 'path'}
      <path {...node.attrs} />
    {:else if node.tag === 'circle'}
      <circle {...node.attrs} />
    {:else if node.tag === 'rect'}
      <rect {...node.attrs} />
    {:else if node.tag === 'line'}
      <line {...node.attrs} />
    {:else if node.tag === 'polyline'}
      <polyline {...node.attrs} />
    {:else if node.tag === 'polygon'}
      <polygon {...node.attrs} />
    {:else}
      <ellipse {...node.attrs} />
    {/if}
  {/each}
</svg>

<style>
  .icon {
    display: inline-block;
    flex: none;
  }

  /* Ikonet står på grunnlinjen til teksten ved siden av. */
  .icon-12 {
    vertical-align: -1px;
  }

  .icon-16 {
    vertical-align: -3px;
  }

  .icon-20 {
    vertical-align: -4px;
  }

  .icon-24 {
    vertical-align: -5px;
  }
</style>
