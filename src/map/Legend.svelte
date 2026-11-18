<!--
  Tegnforklaring: de samme tegnene som på kartet, tegnet i liten målestokk. Forklarer
  bare tegnspråket, ingen biokjemi.
-->
<script lang="ts">
  import {
    BADGE,
    CHIP_GLYPH,
    COFACTOR_HEAD,
    diamondPath,
    PORT_CHEVRON,
    TIMES_PILL,
  } from '../derive/arrows'
  import { cofactorArc } from '../derive/layout'
  import MapArrow from './MapArrow.svelte'
  import { UI } from './nb'
  import { beadPaths, keyArrow } from './view'

  interface Props {
    open: boolean
    ontoggle: (open: boolean) => void
  }

  let { open, ontoggle }: Props = $props()

  /**
   * Tegnene i forklaringen er de samme som på kartet (MapArrow og tallene i
   * src/derive/arrows.ts), tegnet i mindre målestokk: KEY er etikettskalaen (--ls).
   */
  const KEY = 0.7
  const W = 84
  const MID = 13
  const STEP = 'near'

  const reversible = keyArrow(3, W - 3, MID)
  const irreversible = keyArrow(3, W - 3, MID, { irreversible: true })
  const double = keyArrow(3, W - 3, MID, { multiple: true })
  const doubleIrreversible = keyArrow(3, W - 3, MID, { irreversible: true, multiple: true })
  const stepOpen = keyArrow(2, 40, MID)
  const stepFilled = keyArrow(44, W - 2, MID, { irreversible: true })
  const selectedBeads = beadPaths(reversible, STEP, KEY)

  // Kofaktorbuen henger under et kort stykke skaft. To buer: energi og redoks.
  const ARC = 0.52
  const arc = cofactorArc({ mid: { x: 0, y: 0, angle: 0 }, normal: { x: 0, y: -1 } }, 0)

  // Kontrollstripen: de samme pilene over hver kompartmentfarge.
  const STRIP = 0.5
  const SWATCHES = [
    { token: 'cytosol', name: 'cytosol' },
    { token: 'ims', name: 'intermembranrom' },
    { token: 'matrix', name: 'matriks' },
    { token: 'membrane', name: 'membran' },
    { token: 'extracellular', name: 'utenfor cellen' },
  ]
  const stripIrreversible = keyArrow(4, 44, 9, { irreversible: true })
  const stripReversible = keyArrow(4, 44, 24)
  const stripDouble = keyArrow(4, 44, 40, { multiple: true })

  // Sporet bak et stasjonsmerke: bare skaftet, uten hoder.
  const stationLine = { ...keyArrow(2, W - 2, MID), heads: [] }

  const CHIPS = [
    { effect: 'activates', indirect: false, text: 'Aktivator (+)' },
    { effect: 'inhibits', indirect: false, text: 'Hemmer (⊣)' },
    {
      effect: 'activates',
      indirect: true,
      text: 'Indirekte, via en annen regulator: stiplet og hul',
    },
  ] as const
</script>

<div class="legend" class:open>
  <button
    type="button"
    class="toggle"
    aria-expanded={open}
    aria-controls="mk-legend-list"
    onclick={() => ontoggle(!open)}
  >
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="3" cy="3.5" r="1.6" fill="currentColor" />
      <circle cx="3" cy="10.5" r="1.6" fill="currentColor" />
      <path d="M 7 3.5 H 13 M 7 10.5 H 13" stroke="currentColor" stroke-width="1.6" />
    </svg>
    {UI.legend}
  </button>

  {#if open}
    <ul id="mk-legend-list">
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge"><MapArrow {...stationLine} step={STEP} /></g>
          <circle class="dot" cx={W / 2} cy={MID} r="5.5" />
        </svg>
        <span>Metabolitt</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge"><MapArrow {...stationLine} step={STEP} /></g>
          <circle class="dot hub" cx={W / 2} cy={MID} r="7.5" />
          <circle class="core" cx={W / 2} cy={MID} r="3" />
        </svg>
        <span>Knutepunkt mellom veier</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge mk-irreversible"><MapArrow {...irreversible} step={STEP} /></g>
        </svg>
        <span>Irreversibelt: én stor pilspiss og tykkere strek</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge"><MapArrow {...reversible} step={STEP} /></g>
        </svg>
        <span>
          <span class="sign" aria-hidden="true">⇌</span>
          Reversibelt: pil begge veier. Det store hodet viser veiens retning, ikke likevektens posisjon.
        </span>
      </li>
      <li>
        <svg
          class="mk-key"
          viewBox="0 0 {W} 26"
          style:--ls={KEY}
          style:--bs="0.82"
          aria-hidden="true"
        >
          <g class="mk-edge mk-irreversible">
            <MapArrow {...irreversible} step={STEP} />
            <g class="mk-badge mk-rate-limiting" style="--x:{W / 2 - 8};--y:{MID}">
              <path class="mk-badge-ring" d={diamondPath(BADGE.rateRing)} />
              <path class="mk-badge-shape" d={diamondPath(BADGE.rate)} />
              <text y="0.5" text-anchor="middle" dominant-baseline="central">3</text>
            </g>
          </g>
        </svg>
        <span>Hastighetsbegrensende trinn: rombe med ring</span>
      </li>
      <li>
        <svg
          class="mk-key"
          viewBox="0 0 {W} 26"
          style:--ls={KEY}
          style:--hs="0.7"
          aria-hidden="true"
        >
          <g class="mk-edge">
            <MapArrow {...stepOpen} step={STEP} />
            <g class="mk-badge" style="--x:19;--y:{MID}">
              <circle class="mk-badge-shape" r={BADGE.radius} />
              <text y="0.5" text-anchor="middle" dominant-baseline="central">2</text>
            </g>
          </g>
          <g class="mk-edge mk-irreversible">
            <MapArrow {...stepFilled} step={STEP} />
            <g class="mk-badge" style="--x:60;--y:{MID}">
              <circle class="mk-badge-shape" r={BADGE.radius} />
              <text y="0.5" text-anchor="middle" dominant-baseline="central">1</text>
            </g>
          </g>
        </svg>
        <span>
          Trinn i veien. Åpent merke: reversibelt. Fylt: irreversibelt. Zoomet ut står nummeret ved
          siden av pilen.
        </span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge mk-double">
            <MapArrow {...double} multiple step={STEP} />
            <g class="mk-times" style:transform="translate(30px, {MID}px) scale({KEY})">
              <rect
                x={-TIMES_PILL.width / 2}
                y={-TIMES_PILL.height / 2}
                width={TIMES_PILL.width}
                height={TIMES_PILL.height}
                rx={TIMES_PILL.height / 2}
              />
              <text y="0.5" text-anchor="middle" dominant-baseline="central">×2</text>
            </g>
          </g>
        </svg>
        <span>Dobbeltspor: trinnet går to ganger</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge mk-double mk-irreversible">
            <MapArrow {...doubleIrreversible} multiple step={STEP} />
          </g>
        </svg>
        <span>Dobbeltspor, irreversibelt</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={ARC} aria-hidden="true">
          <g class="mk-edge">
            <path class="mk-edge-casing" d="M 1 3 H {W - 1}" />
            <path class="mk-edge-line" d="M 1 3 H {W - 1}" />
            {#each [{ x: 21, kind: 'energy' }, { x: 63, kind: 'redox' }] as key (key.kind)}
              <g
                class="mk-cofactor mk-cofactor-{key.kind}"
                style:transform="translate({key.x}px, 3px) scale({ARC})"
              >
                <path class="mk-cofactor-under" d={arc.d.both} />
                <path class="mk-cofactor-arc" d={arc.d.both} />
                <circle class="mk-cofactor-tail" cx={arc.start.x} cy={arc.start.y} r="2.4" />
                <path
                  class="mk-cofactor-head"
                  transform="translate({arc.head.out.x} {arc.head.out.y}) rotate({arc.head.out
                    .angle})"
                  d={COFACTOR_HEAD}
                />
              </g>
            {/each}
          </g>
        </svg>
        <span>
          Kofaktor: brukes ved prikken, dannes ved pilspissen. Oransje: energi. Fiolett: redoks.
        </span>
      </li>
      {#each CHIPS as chip (chip.text)}
        <li>
          <svg class="mk-key" viewBox="0 0 {W} 26" aria-hidden="true">
            <g
              class="mk-chip mk-{chip.effect}"
              class:mk-indirect={chip.indirect}
              transform="translate(14 3.5)"
            >
              <rect width="56" height="19" rx="9.5" />
              <circle class="mk-chip-disc" cx="9.5" cy="9.5" r="6.6" />
              <path class="mk-chip-glyph" d={CHIP_GLYPH[chip.effect]} />
              <path class="name" d="M 21 9.5 H 46" />
            </g>
          </svg>
          <span>{chip.text}</span>
        </li>
      {/each}
      <li>
        <svg class="mk-key mk-port" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <line class="mk-port-dots" x1={W - 8} y1={MID} x2="4" y2={MID} style:--skip="14.2" />
          <path
            class="mk-port-chevron"
            style:transform="translate({W - 8}px, {MID}px) scale({KEY})"
            d={PORT_CHEVRON}
          />
        </svg>
        <span>Fører videre til en vei som ikke er bygget</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge mk-selected">
            <MapArrow {...reversible} beads={selectedBeads} step={STEP} />
          </g>
        </svg>
        <span>Valgt trinn: glorie, og perler som vandrer i veiens retning</span>
      </li>
      <li>
        <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
          <g class="mk-edge mk-dimmed"><MapArrow {...reversible} step={STEP} /></g>
        </svg>
        <span>Inaktivt trinn: bare omrisset står igjen</span>
      </li>
      <li>
        <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
          <rect class="zone" x="5" y="3" width="34" height="16" rx="4" />
        </svg>
        Planlagt vei
      </li>
      <li>
        <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
          <path class="bond" d="M 14 4 H 26 L 31 11 L 26 18 H 14 L 9 11 Z" />
          <path class="bond" d="M 31 11 H 36" />
          <text class="atom" x="40" y="11.5" text-anchor="middle" dominant-baseline="central">
            O
          </text>
        </svg>
        Strukturformel: zoom helt inn
      </li>
      <li>
        <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
          <circle class="lit" cx="30" cy="11" r="8" />
          <path class="bond" d="M 6 11 H 21" />
          <text class="atom" x="30" y="11.5" text-anchor="middle" dominant-baseline="central">
            OH
          </text>
        </svg>
        Uthevet: det valgte trinnet endrer dette
      </li>
      <li>
        <span class="badge badge-draft">{UI.draft}</span>
        Ikke kontrollert mot kilde
      </li>
      <li class="strip">
        <div class="swatches" aria-hidden="true">
          {#each SWATCHES as swatch (swatch.token)}
            <svg
              class="mk-key"
              class:mk-on-membrane={swatch.token === 'membrane'}
              viewBox="0 0 48 50"
              style:--ls={STRIP}
              style:--mk-halo="var(--compartment-{swatch.token})"
              style:background="var(--compartment-{swatch.token})"
            >
              <title>{swatch.name}</title>
              <g class="mk-edge mk-irreversible">
                <MapArrow {...stripIrreversible} step={STEP} />
              </g>
              <g class="mk-edge"><MapArrow {...stripReversible} step={STEP} /></g>
              <g class="mk-edge mk-double"><MapArrow {...stripDouble} multiple step={STEP} /></g>
            </svg>
          {/each}
        </div>
        <span>Kontrollstripe: de samme pilene på hver bakgrunnsfarge i cellen</span>
      </li>
    </ul>
  {/if}
</div>

<style>
  .legend {
    display: flex;
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: 0.4rem;
    max-width: min(19.5rem, calc(100vw - 5.5rem));
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.35rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  .toggle:hover {
    background: var(--surface-2);
  }

  ul {
    display: grid;
    gap: 0.25rem;
    max-height: min(30rem, 62vh);
    margin: 0;
    padding: 0.6rem 0.75rem;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    list-style: none;
    font-size: 0.78rem;
    line-height: 1.25;
  }

  li {
    display: grid;
    grid-template-columns: 84px 1fr;
    align-items: center;
    gap: 0.6rem;
  }

  /*
   * Tegnene fra kartet (map.css) i liten målestokk. Variablene som kartet setter på
   * <svg>, settes her til faste verdier. Bakgrunnen er panelets, så «kompartmentfargen»
   * bak buer og hule piler er den samme.
   */
  li svg.mk-key {
    --hs: 1;
    --ws: 1;
    --bs: 1;
    --ls: 1;
    --mk-halo: var(--surface);
    width: 84px;
    height: 26px;
    overflow: visible;
    pointer-events: none;
  }

  li svg.small {
    justify-self: center;
    width: 40px;
    height: 20px;
    overflow: visible;
  }

  li .badge {
    justify-self: center;
    font-size: 0.68rem;
    padding: 0 0.4em;
  }

  /* Perlene står stille her: bare det valgte trinnet på kartet beveger seg. */
  li svg.mk-key :global(.mk-edge-beads) {
    animation: none;
  }

  .sign {
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1;
    color: var(--line);
  }

  .strip {
    grid-template-columns: 1fr;
    gap: 0.3rem;
    margin-top: 0.3rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
  }

  .swatches {
    display: flex;
    gap: 4px;
  }

  .swatches svg.mk-key {
    width: 48px;
    height: 50px;
    border: 1px solid var(--border);
    border-radius: 4px;
    overflow: hidden;
  }

  .dot {
    fill: var(--station-fill);
    stroke: var(--station-stroke);
    stroke-width: 2.2;
  }

  .dot.hub {
    fill: var(--station-hub-fill);
  }

  .core {
    fill: var(--station-stroke);
  }

  /* Plassholder for navnet i et reguleringsmerke. */
  .name {
    fill: none;
    stroke: var(--k);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.35;
  }

  .bond {
    fill: none;
    stroke: var(--station-text);
    stroke-width: 1.5;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  text.atom {
    font-size: 9px;
    font-weight: 700;
    fill: var(--structure-o);
  }

  .lit {
    fill: var(--structure-highlight);
    opacity: 0.38;
  }

  .zone {
    fill: var(--compartment-label);
    fill-opacity: 0.06;
    stroke: var(--compartment-label);
    stroke-opacity: 0.6;
    stroke-dasharray: 3 2.5;
  }
</style>
