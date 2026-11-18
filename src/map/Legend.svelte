<!--
  Tegnforklaring: de samme tegnene som på kartet, tegnet i liten målestokk. Forklarer
  bare tegnspråket, ingen biokjemi.
-->
<script lang="ts">
  import { UI } from './nb'

  interface Props {
    open: boolean
    ontoggle: (open: boolean) => void
  }

  let { open, ontoggle }: Props = $props()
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
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line" x1="2" y1="11" x2="42" y2="11" />
          <circle class="dot" cx="22" cy="11" r="5.5" />
        </svg>
        Metabolitt
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line" x1="2" y1="11" x2="42" y2="11" />
          <circle class="dot hub" cx="22" cy="11" r="7.5" />
          <circle class="core" cx="22" cy="11" r="3" />
        </svg>
        Knutepunkt mellom veier
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line" x1="9" y1="11" x2="35" y2="11" />
          <path class="head" d="M 42 11 L 33 6.5 L 33 15.5 Z" />
          <path class="head" d="M 2 11 L 11 6.5 L 11 15.5 Z" />
        </svg>
        Reversibelt: pil begge veier
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line irreversible" x1="2" y1="11" x2="33" y2="11" />
          <path class="head irreversible" d="M 42 11 L 31 5.5 L 31 16.5 Z" />
        </svg>
        Irreversibelt: pil én vei
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line" x1="2" y1="11" x2="42" y2="11" />
          <circle class="badge" cx="22" cy="11" r="8" />
          <text x="22" y="11.5" text-anchor="middle" dominant-baseline="central">4</text>
        </svg>
        Trinn i veien
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line irreversible" x1="2" y1="11" x2="42" y2="11" />
          <path class="rate" d="M 22 0.5 L 32.5 11 L 22 21.5 L 11.5 11 Z" />
          <text class="on-rate" x="22" y="11.5" text-anchor="middle" dominant-baseline="central">
            3
          </text>
        </svg>
        Hastighetsbegrensende trinn
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line double" x1="2" y1="11" x2="42" y2="11" />
          <line class="gap" x1="2" y1="11" x2="42" y2="11" />
        </svg>
        Dobbeltspor: går to ganger
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line" x1="8" y1="1" x2="8" y2="21" />
          <path class="arc" d="M 30 2 Q 4 11 30 20" />
          <path class="arc-head" d="M 33 21 L 26 20.6 L 29 15.6 Z" />
        </svg>
        Kofaktor: brukes og dannes
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <rect class="chip activates" x="6" y="3" width="32" height="16" rx="8" />
          <path class="glyph activates" d="M 12 11 H 20 M 16 7 V 15" />
          <path class="glyph activates" d="M 25 11 H 32" opacity="0.35" />
        </svg>
        Aktivator
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <rect class="chip inhibits" x="6" y="3" width="32" height="16" rx="8" />
          <path class="glyph inhibits" d="M 12 11 H 20 M 20 6.8 V 15.2" />
          <path class="glyph inhibits" d="M 25 11 H 32" opacity="0.35" />
        </svg>
        Hemmer
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <rect class="chip activates indirect" x="6" y="3" width="32" height="16" rx="8" />
          <path class="glyph activates" d="M 12 11 H 20 M 16 7 V 15" />
          <path class="glyph activates" d="M 25 11 H 32" opacity="0.35" />
        </svg>
        Indirekte: via en annen regulator
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="line irreversible" x1="1" y1="11" x2="43" y2="11" />
          <rect class="complex" x="5" y="4" width="34" height="14" rx="7" />
          <path class="complex-divider" d="M 16.5 6.5 V 15.5 M 27.5 6.5 V 15.5" />
        </svg>
        Multienzymkompleks: delenzymene
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <line class="port" x1="3" y1="11" x2="34" y2="11" />
          <circle class="port-end" cx="38" cy="11" r="3" />
        </svg>
        Til en vei som ikke er bygget
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <rect class="zone" x="5" y="3" width="34" height="16" rx="4" />
        </svg>
        Planlagt vei
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
          <path class="bond" d="M 14 4 H 26 L 31 11 L 26 18 H 14 L 9 11 Z" />
          <path class="bond" d="M 31 11 H 36" />
          <text class="atom" x="40" y="11.5" text-anchor="middle" dominant-baseline="central">
            O
          </text>
        </svg>
        Strukturformel: zoom helt inn
      </li>
      <li>
        <svg viewBox="0 0 44 22" aria-hidden="true">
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
    </ul>
  {/if}
</div>

<style>
  .legend {
    display: flex;
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: 0.4rem;
    max-width: min(17.5rem, calc(100vw - 5.5rem));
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
    gap: 0.2rem;
    /* Listen får gå opp til knapperaden øverst på kartet, og ruller først når vinduet er lavere. */
    max-height: min(30rem, calc(100vh - 12rem));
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
    grid-template-columns: 40px 1fr;
    align-items: center;
    gap: 0.55rem;
  }

  li svg {
    width: 40px;
    height: 20px;
    overflow: visible;
  }

  li .badge {
    justify-self: center;
    font-size: 0.68rem;
    padding: 0 0.4em;
  }

  .line {
    stroke: var(--line);
    stroke-width: 3;
    stroke-linecap: round;
  }

  .line.irreversible {
    stroke: var(--irreversible);
  }

  .line.double {
    stroke-width: 7;
    stroke-linecap: butt;
  }

  .gap {
    stroke: var(--surface);
    stroke-width: 2.4;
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

  .head {
    fill: var(--line);
  }

  .head.irreversible {
    fill: var(--irreversible);
  }

  .badge {
    fill: var(--surface);
    stroke: var(--line);
    stroke-width: 1.5;
  }

  text {
    font-size: 9.5px;
    font-weight: 700;
    fill: var(--line);
  }

  .rate {
    fill: var(--rate-limiting);
    stroke: var(--surface);
    stroke-width: 1.2;
  }

  text.on-rate {
    fill: var(--accent-contrast);
  }

  .arc {
    fill: none;
    stroke: var(--cofactor);
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  .arc-head {
    fill: var(--cofactor);
  }

  .chip {
    fill: var(--surface);
    stroke-width: 1.2;
  }

  .chip.indirect {
    stroke-dasharray: 3 2.5;
  }

  .complex {
    fill: color-mix(in srgb, var(--enzyme) 14%, var(--surface));
    stroke: var(--enzyme);
    stroke-width: 1.5;
  }

  .complex-divider {
    fill: none;
    stroke: var(--enzyme);
    stroke-width: 1;
    stroke-opacity: 0.55;
  }

  .glyph {
    fill: none;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .activates {
    stroke: var(--activator);
  }

  .inhibits {
    stroke: var(--inhibitor);
  }

  .port {
    stroke: var(--port);
    stroke-width: 2;
    stroke-dasharray: 1 5;
    stroke-linecap: round;
  }

  .port-end {
    fill: var(--surface);
    stroke: var(--port);
    stroke-width: 1.5;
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
