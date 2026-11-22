<!--
  Ett faglig merke (design/SPEC.md 3.2): tonet flate med mikroikon, teksten, fagtermen for
  skjermlesere og i verktøytipset, og et tillegg («Ikke fra forelesning») når merket gjelder
  noe som ikke er fra forelesningene. Brukt i hodet på informasjonspanelet og i reisekortet.
-->
<script lang="ts">
  import Icon from '../../ui/Icon.svelte'
  import type { HeaderTag } from './PanelHeader.svelte'

  let { tag }: { tag: HeaderTag } = $props()
</script>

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
