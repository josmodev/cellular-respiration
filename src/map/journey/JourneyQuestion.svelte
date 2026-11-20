<!--
  «Spør meg først» (INTEGRATION.md §7.6): før et reaksjonstrinn viser kortet bare
  spørsmålene, ikke enzymet, ligningen eller regnskapet. «Vis svaret» (eller Enter) viser
  kortet for trinnet. Kickeren sier bare hvor i veien man er («Trinn 3 av 10»): veiens
  navn og bæreren i kjeden («fortalt for ett FADH₂») ville røpe deler av svaret. Trinnets
  egen `ask` står merket som reisens tekst.

  Spørsmålene er grensesnittets egne (text.ts), valgt etter feltene i reaksjonen
  (questions.ts); `ask` kommer fra reisefilen.

  Props
    kicker     plassen i veien («Trinn 3 av 10»), eller tom
    questions  spørsmålene for trinnet; det første er overskriften
    ask        trinnets eget spørsmål, eller null
    lecture    om reisens tekst er fra forelesning
    waiting    avspillingen går og venter på svaret
    headingId  id til overskriften (fokus flyttes dit ved nytt steg)
    onreveal   vis svaret
-->
<script lang="ts">
  import JourneyTextTag from './JourneyTextTag.svelte'
  import { JOURNEY_UI } from './text'

  interface Props {
    kicker: string
    questions: readonly string[]
    ask?: string | null
    lecture?: boolean
    waiting?: boolean
    headingId: string
    onreveal: () => void
  }

  let {
    kicker,
    questions,
    ask = null,
    lecture,
    waiting = false,
    headingId,
    onreveal,
  }: Props = $props()

  const first = $derived(questions[0] ?? '')
  const rest = $derived(questions.slice(1))
</script>

<header class="jr-head">
  <p class="jr-kicker">
    <span class="jq-tag">{JOURNEY_UI.recallKicker}</span>
    {kicker}
  </p>
  <h2 id={headingId} tabindex="-1">{first}</h2>
</header>
<div class="jr-body jq">
  <ul class="jq-list">
    {#each rest as question (question)}
      <li>{question}</li>
    {/each}
  </ul>
  {#if ask}
    <p class="jq-own">
      <b>{JOURNEY_UI.recallOwn}</b>
      {ask}
      <JourneyTextTag {lecture} />
    </p>
  {/if}
  <p class="jq-act">
    <button
      type="button"
      class="jr-btn primary jq-reveal"
      title={JOURNEY_UI.revealTitle}
      onclick={onreveal}
    >
      {JOURNEY_UI.reveal}
      <kbd aria-hidden="true">Enter</kbd>
    </button>
  </p>
  {#if waiting}<p class="jr-help">{JOURNEY_UI.playWaits}</p>{/if}
</div>
