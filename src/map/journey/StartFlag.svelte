<!--
  Flagget «Følg glukosen» ved landemerket reisen starter fra (`flag` i reisefilen). Et
  klikk (eller Enter) starter reisen: data-journey fanges av MapCanvas. Vises ikke mens en
  reise pågår eller kartquizen går (MapView sender da ingen flagg), og ikke lenger inne
  enn nivået «vei» (journeyMap.css).
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { journeyActionValue, type StartFlag } from '../../derive/journeyMap'
  import { textWidth } from '../../derive/layout'
  import { JOURNEY_MAP_UI } from './text'

  interface Props {
    flags: readonly StartFlag[]
    /** Smal skjerm: et flagg med `align: left` står til høyre fra stasjonen. */
    narrow?: boolean
  }

  let { flags, narrow = false }: Props = $props()

  const FONT = 11.5
  /**
   * Luft fra landemerket til flagget, og fra kanten til teksten (piksler). Flagget står
   * midt over landemerket: til høyre dekket det veinavnet og navnet på blodet, og i den
   * utzoomede cellen overskriften over oksidativ fosforylering.
   */
  const GAP = 12
  const HEIGHT = 25
  const TEXT_X = 26
  /** Med `align: start` står trekanten over landemerket, og flagget går til høyre. */
  const START_X = 15
  /**
   * Med `align: right` begynner flagget så langt til høyre for landemerket (piksler). Målt i
   * den utzoomede cellen fra 1280 × 720 til 1920 × 1080: veinavnet «pyruvatoksidasjon» står
   * der under pyruvat og slutter omtrent 50 piksler til høyre for alanin.
   */
  const RIGHT_X = -55
  /**
   * textWidth() regnet om til kartets font (Source Sans 3, SPEC trinn 8a): målt gir 0,98
   * samme luft til høyre for teksten som systemfonten gav med 1,06.
   */
  const TEXT_SCALE = 0.98
</script>

<g class="mk-start-flags">
  {#each flags as flag (flag.journey)}
    {@const w = Math.ceil(TEXT_X + textWidth(flag.text, FONT) * TEXT_SCALE + 12)}
    <g
      class="mk-start-flag"
      style:transform="translate({flag.x}px, {flag.y}px) scale(var(--jk))"
      data-journey={journeyActionValue({ kind: 'start', journey: flag.journey })}
      role="button"
      tabindex="0"
      aria-label={JOURNEY_MAP_UI.startFlag(flag.text)}
    >
      <g
        transform="translate({flag.align === 'right'
          ? -RIGHT_X
          : flag.align === 'start' || (flag.align === 'left' && narrow)
            ? -START_X
            : flag.align === 'left'
              ? START_X - w
              : -w / 2} {-GAP - HEIGHT / 2})"
      >
        <rect
          class="mk-start-pill"
          x="0"
          y={-HEIGHT / 2}
          width={w}
          height={HEIGHT}
          rx={HEIGHT / 2}
        />
        <path class="mk-start-play" d="M11 -5.2V5.2L19.5 0Z" />
        <text x={TEXT_X} y="0.5" dominant-baseline="central">{flag.text}</text>
      </g>
    </g>
  {/each}
</g>
