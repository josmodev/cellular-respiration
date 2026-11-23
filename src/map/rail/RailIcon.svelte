<!-- Ikonene i skinnen: 20 × 20, strek i tekstfargen. Bare til pynt (aria-hidden). -->
<script lang="ts">
  import type { RailTool } from './text'

  interface Props {
    name: RailTool | 'plus' | 'minus' | 'fit' | 'cell'
  }

  let { name }: Props = $props()
</script>

<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
  {#if name === 'follow'}
    <circle cx="5" cy="15.5" r="1.8" />
    <circle cx="15" cy="4.5" r="1.8" />
    <path d="M6.8 15.5H12a3 3 0 0 0 0-6H8a2.5 2.5 0 0 1 0-5h5.2" />
  {:else if name === 'practice'}
    <path d="M3 16.5H7V12.5H11V8.5H15V4.5H17.5" />
    <path d="M3 16.5H17.5" opacity="0.45" />
  {:else if name === 'week'}
    <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
    <path d="M3 8.5H17M7 2.8V6M13 2.8V6" />
  {:else if name === 'focus'}
    <circle cx="10" cy="10" r="6.5" />
    <circle cx="10" cy="10" r="2.2" fill="currentColor" />
    <path d="M10 1.5V3.5M10 16.5V18.5M1.5 10H3.5M16.5 10H18.5" />
  {:else if name === 'hide'}
    <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z" />
    <circle cx="10" cy="10" r="2.3" />
    <path d="M4 16.5L16 3.5" />
  {:else if name === 'layers'}
    <path d="M10 3L17.5 7 10 11 2.5 7Z" />
    <path d="M3.5 10.5L10 14l6.5-3.5M3.5 13.5L10 17l6.5-3.5" />
  {:else if name === 'legend'}
    <path d="M3 5.5H8M3 10H8M3 14.5H8" />
    <circle cx="13.5" cy="5.5" r="1.6" />
    <path d="M11 10H17M11 14.5H17" stroke-dasharray="1.2 2.2" />
  {:else if name === 'search'}
    <circle cx="8.5" cy="8.5" r="5.5" />
    <path d="M12.6 12.6L17 17" />
  {:else if name === 'plus'}
    <path d="M10 4.5V15.5M4.5 10H15.5" />
  {:else if name === 'minus'}
    <path d="M4.5 10H15.5" />
  {:else if name === 'fit'}
    <path d="M3.5 7.5V3.5H7.5M12.5 3.5H16.5V7.5M16.5 12.5V16.5H12.5M7.5 16.5H3.5V12.5" />
  {:else}
    <path d="M4 5.5C7 3 13.5 3 16 5.5S18 14 15.5 16 6 17.5 4 15.5 1.8 7.6 4 5.5Z" />
    <circle cx="8.2" cy="11.5" r="2.2" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    flex-shrink: 0;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
