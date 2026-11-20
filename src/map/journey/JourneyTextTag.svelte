<!--
  Merket ved tekst som står i reisefilen (content/journeys) og ikke kommer fra reaksjonene:
  «reisens tekst · utkast», og «Ikke fra forelesning» når reisefilen sier det
  (`lecture: false`). Uten feltet er det ikke avgjort, og bare utkastmerket står.
-->
<script lang="ts">
  import { JOURNEY_UI } from './text'

  interface Props {
    lecture?: boolean
  }

  let { lecture }: Props = $props()
</script>

<span class="jr-src">{JOURNEY_UI.journeyText}</span>
{#if lecture === false}<span class="jr-src jr-not-lecture">{JOURNEY_UI.notLecture}</span>{/if}
