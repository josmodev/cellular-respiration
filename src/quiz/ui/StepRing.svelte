<!--
  Én ring i trappen (SPEC.md §2.6): tall i tom ring (ikke begynt), ring som fylles (i gang; på
  0 % et merke øverst),
  fylt ring (klar for neste), fylt med ✓ (bestått), ✓ med klokke (trenger repetisjon), strek
  (for få oppgaver eller ikke tegnet). Farge er aldri eneste signal: tallet, haken, klokken og
  streken sier det samme.

  Props
    step   trinnet (tallet i ringen)
    state  tilstanden (stair.ts)
    value  trinnverdien 0–1 (hvor mye av ringen som er fylt)
    size   bredde og høyde i piksler
-->
<script lang="ts">
  import type { StepNo, StepState } from '../stair'

  interface Props {
    step: StepNo
    state: StepState
    value: number
    size?: number
  }

  let { step, state, value, size = 24 }: Props = $props()

  const R = 10
  const C = 2 * Math.PI * R
  const arc = $derived(state === 'ready' ? 1 : Math.max(0, Math.min(1, value)))
</script>

<svg class="ring {state}" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  <circle class="bg" cx="12" cy="12" r={R} />
  {#if state === 'passed' || state === 'rep'}
    <path class="chk" d="M7.5 12.3l3 3 6-6.3" />
    {#if state === 'rep'}<circle class="clk" cx="20" cy="4" r="4" />{/if}
  {:else if state === 'na'}
    <path class="dash" d="M8 12H16" />
  {:else}
    {#if arc > 0}
      <circle
        class="arc"
        cx="12"
        cy="12"
        r={R}
        stroke-dasharray="{(C * arc).toFixed(1)} {C.toFixed(1)}"
        transform="rotate(-90 12 12)"
      />
    {:else if state === 'ongoing'}
      <!-- I gang, men ennå 0 %: et merke øverst, så ringen ikke ser ut som «ikke begynt». -->
      <circle class="started" cx="12" cy="2" r="2" />
    {/if}
    <text x="12" y="15.8">{step}</text>
  {/if}
</svg>

<style>
  .ring {
    flex: none;
  }

  .bg {
    fill: var(--paper-solid);
    stroke: var(--paper-edge);
    stroke-width: 1.6;
  }

  .na .bg {
    stroke-dasharray: 2 2;
  }

  .arc {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
  }

  .started {
    fill: var(--ink);
  }

  text {
    fill: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
    text-anchor: middle;
  }

  .passed .bg,
  .rep .bg {
    fill: var(--ink);
    stroke: var(--ink);
  }

  .chk {
    fill: none;
    stroke: var(--paper-solid);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .clk {
    fill: var(--paper-solid);
    stroke: var(--ink);
    stroke-width: 1.2;
  }

  .dash {
    stroke: var(--text-muted);
    stroke-width: 1.6;
  }
</style>
