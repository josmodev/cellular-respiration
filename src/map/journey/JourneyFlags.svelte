<!--
  Skiltene ved et veivalg (INTEGRATION.md §7.5): «A Med oksygen» og «B Uten oksygen» der
  veiene skilles (`signAt` i reisefilen). Det valgte alternativet har tykkere kant. Et klikk
  (eller Enter) velger alternativet, som knappene i reiseloggen: data-journey fanges av
  MapCanvas. Bokstaven og teksten gjør at valget aldri bare vises med farge.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { type ChoiceSign, journeyActionValue } from '../../derive/journeyMap'
  import { textWidth } from '../../derive/layout'
  import { JOURNEY_MAP_UI } from './text'

  interface Props {
    signs: readonly ChoiceSign[]
  }

  let { signs }: Props = $props()

  /** Skiltets tekst i piksler (11 px, halvfet), med plass til bokstaven og luft. */
  const FONT = 11
  const widthOf = (sign: ChoiceSign) =>
    Math.ceil(textWidth(`${sign.key}  ${sign.label}`, FONT) + 18)
</script>

<g class="mk-signs">
  {#each signs as sign (sign.option)}
    {@const w = widthOf(sign)}
    <g
      class="mk-sign"
      class:mk-sign-chosen={sign.chosen}
      class:mk-sign-current={sign.current}
      style:transform="translate({sign.x}px, {sign.y}px) scale(var(--jk))"
      data-journey={journeyActionValue({
        kind: 'choose',
        choice: sign.choice,
        option: sign.option,
      })}
      role="button"
      tabindex="0"
      aria-label={JOURNEY_MAP_UI.sign(sign.key, sign.label, sign.chosen)}
      aria-pressed={sign.current}
    >
      <line class="mk-sign-post" x1="0" y1="0" x2="0" y2={sign.below ? 28 : -28} />
      <rect class="mk-sign-board" x="0" y={sign.below ? 28 : -48} width={w} height="20" rx="3" />
      <text x="7" y={sign.below ? 38.5 : -37.5} dominant-baseline="central">
        <tspan class="mk-sign-key">{sign.key}</tspan>
        {sign.label}
      </text>
    </g>
  {/each}
</g>
