<!--
  Navnet på en bygget vei på selve kartet (src/map/pathwayNames.ts). I nivået «vei» står
  navnet der, så man ser hvilken vei et trinnummer hører til. En syklus har i tillegg en
  liten rundpil som viser hvilken vei den går. Rundpilen blir stående på nivåene lenger
  inne, mens teksten viker for enzymnavnene.

  Et klikk velger veien og slår fokus på den (fanges av MapCanvas via data-kind/data-id).
  Med veinavnene skjult («Skjul navn» → Veinavn) er navnet en strek i navnets bredde, og et
  klikk avslører det (data-reveal).
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { textWidth } from '../derive/layout'
  import { app } from '../store/app.svelte'
  import { FIXED_BLANK } from './mask'
  import { FOCUS_UI, blankAria, UI } from './nb'
  import './pathwayName.css'
  import { PATHWAY_NAME, type PathwayNameView, spinCentreY, spinPaths } from './pathwayNames'

  interface Props {
    name: PathwayNameView
    selected: boolean
    /** Fargen på rommet navnet står i (bak teksten). */
    halo: string
    /** Utenfor ukevalget («Moduluke»): tones ned, men kan fortsatt velges. */
    dimmed?: boolean
    /** Veien er i fokus: navnet får en strek under. */
    focused?: boolean
    /** Navnet er skjult for selvtest: en strek står på plassen. */
    blank?: boolean
    /**
     * «Spør meg først» holder navnet tilbake til svaret er vist: streken står, men et klikk
     * avslører ingenting (svaret vises i reiseloggen).
     */
    held?: boolean
    /** Et klikk slår på fokus (av under en økt og en reise): etiketten sier det bare da. */
    focusable?: boolean
  }

  let {
    name,
    selected,
    halo,
    dimmed = false,
    focused = false,
    blank = false,
    held = false,
    focusable = true,
  }: Props = $props()

  const empty = $derived(blank || held)

  // Med fast lengde (øktmasken) er streken like lang for alle veinavn.
  const half = $derived(
    empty && app.fixedBlanks
      ? FIXED_BLANK.pathwayName / 2
      : textWidth(name.text, PATHWAY_NAME.font) / 2,
  )

  const spin = $derived(name.spin ? spinPaths(name.spin.clockwise) : null)
</script>

<g
  class="mk-pathway-name"
  class:mk-selected={selected}
  class:mk-week-dim={dimmed}
  class:mk-focused={focused}
  style:--mk-halo={halo}
  style:transform="translate({name.x}px, {name.y}px) scale(var(--ls))"
  data-kind="pathway"
  data-id={name.pathway}
  data-reveal={blank ? name.pathway : undefined}
  data-reveal-group={blank ? 'routes' : undefined}
  role="button"
  tabindex="0"
  aria-label={blank
    ? blankAria(UI.hiddenRoute, app.clickReveals)
    : held
      ? UI.hiddenStep
      : focusable
        ? FOCUS_UI.nameLabel(name.text)
        : FOCUS_UI.namePlain(name.text)}
  aria-current={focused ? 'true' : undefined}
>
  {#if spin}
    <g class="mk-pathway-spin" transform="translate(0 {spinCentreY()})" aria-hidden="true">
      <path class="mk-pathway-spin-arc" d={spin.arc} />
      <path class="mk-pathway-spin-head" d={spin.head} />
    </g>
  {/if}
  {#if empty}
    <rect
      class="mk-pathway-name-hit"
      x={-half - 4}
      y={-PATHWAY_NAME.line / 2}
      width={2 * half + 8}
      height={PATHWAY_NAME.line}
    />
    <line class="mk-pathway-name-blank" x1={-half} y1="0" x2={half} y2="0" />
  {:else}
    <text
      class="mk-pathway-name-text"
      font-size={PATHWAY_NAME.font}
      text-anchor="middle"
      dominant-baseline="central"
    >
      {name.text}
    </text>
  {/if}
</g>
