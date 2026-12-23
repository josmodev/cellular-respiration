<!--
  Familietegnet: en bokstav i en form, 13 px (INTEGRATION.md §1.2). Står ved navnet på
  sideveier og planlagte veier i nivået «celle», i tegnforklaringen og på temaknappene i
  panelet «Lag». Bokstaven, formen og navnet kommer fra `families` i layout/world.yaml, fargen
  fra --fam-<familie> (app.css). Betydningen bæres aldri av fargen alene: bokstav og form
  skiller familiene også i gråtoner.

  Tegnet står med midten i (x, y), i enhetene til forelderen. En familie uten form (`none`)
  tegnes ikke.
-->
<svelte:options namespace="svg" />

<script lang="ts" module>
  import type { FamilyInfo } from '../model/schema'

  /** Formene, 13 px brede, med midten i origo. */
  export const FAMILY_SHAPES: Record<Exclude<FamilyInfo['shape'], 'none'>, string> = {
    hex: 'M -6.5 0 L -3.25 -5.6 H 3.25 L 6.5 0 L 3.25 5.6 H -3.25 Z',
    circle: 'M -6 0 A 6 6 0 1 0 6 0 A 6 6 0 1 0 -6 0 Z',
    square: 'M -5.4 -5.4 H 5.4 V 5.4 H -5.4 Z',
    triangle: 'M 0 -7.6 L 7.6 5.6 H -7.6 Z',
    diamond: 'M 0 -6.8 L 6.8 0 L 0 6.8 L -6.8 0 Z',
  }
</script>

<script lang="ts">
  interface Props {
    /** Familie-id (carb, energy, lipid, nitrogen, gene): fargen --fam-<id>. */
    family: string
    info: FamilyInfo
    x?: number
    y?: number
  }

  let { family, info, x = 0, y = 0 }: Props = $props()
</script>

{#if info.shape !== 'none'}
  <g
    class="mk-fam-glyph"
    style:--fam="var(--fam-{family})"
    transform="translate({x} {y})"
    aria-hidden="true"
  >
    <path d={FAMILY_SHAPES[info.shape]} />
    <text y="0.4" text-anchor="middle" dominant-baseline="central">{info.letter}</text>
  </g>
{/if}
