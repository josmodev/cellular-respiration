<!--
  Skinnen: alle kontrollene til kartet på ett sted. På bred skjerm en smal stripe langs
  venstre kant, på smal skjerm (≤ 720 px, samme grense som bunnarket for detaljpanelet) en
  linje nederst. Øverst verktøyene som åpner hvert sitt panel (RailFlyout), under dem zoom,
  «Tilpass» og «Cellen».

  Props
    open      verktøyet som har panelet sitt åpent, eller null
    badges    merker på verktøyene: valgt moduluke, antall skjulte grupper
    muted     verktøy som er der, men ikke i bruk ennå
    live      verktøy med noe gående (Følg mens en reise pågår): gul ring
    disabled  verktøy som er slått av en stund, med grunnen som tittel («Skjul navn» i
              en økt). Knappen kan fortsatt få fokus, så skjermleseren leser grunnen.
    ontool    et verktøy er trykket (MapView åpner eller lukker panelet)
    onzoom    + og −: faktoren
    onfit     «Tilpass»
    oncell    «Cellen» (hele cellen)
    onblocked trykk på et verktøy som er slått av: MapView viser grunnen som beskjed

  Hvert verktøy har aria-expanded og aria-controls mot panelet. focusTool() setter fokus
  tilbake på knappen når panelet lukkes med Esc.

  «Søk» står øverst, før verktøyene i RAIL_TOOLS. På smal skjerm (≤ 720 px) står den ikke i
  linjen nederst (navnene på knappene ville gått i hverandre, og ved 320 px er det ikke
  plass til en knapp til): søket åpnes fra panelet «Lag», som tegnforklaringen på telefon.
-->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import RailIcon from './RailIcon.svelte'
  import { RAIL_TOOLS, RAIL_UI, type RailTool } from './text'

  interface Props {
    open: RailTool | null
    badges?: Partial<Record<RailTool, { text: string; label: string; tone?: 'week' | 'ink' }>>
    muted?: readonly RailTool[]
    live?: readonly RailTool[]
    disabled?: Partial<Record<RailTool, string>>
    ontool: (tool: RailTool) => void
    onzoom: (factor: number) => void
    onfit: () => void
    oncell: () => void
    /** Trykk på et verktøy som er slått av: grunnen vises som beskjed (title synes ikke på touch). */
    onblocked?: (tool: RailTool, reason: string) => void
  }

  let {
    open,
    badges = {},
    muted = [],
    live = [],
    disabled = {},
    ontool,
    onzoom,
    onfit,
    oncell,
    onblocked,
  }: Props = $props()

  const buttons = $state<Partial<Record<RailTool, HTMLButtonElement>>>({})

  /** På telefon står «Tegn» ikke i linjen (samme grense som `.wide-only` under). */
  const legendInLayers = new MediaQuery('max-width: 560px')
  /** På smal skjerm står «Søk» ikke i linjen (samme grense som `.in-layers` under). */
  const searchInLayers = new MediaQuery('max-width: 720px')

  /**
   * Knappen som hører til et panel. Tegnforklaringen og søket åpnes fra «Lag» på telefon: da
   * står «Lag» som åpen, og et trykk på den lukker panelet.
   */
  const owner = (tool: RailTool): RailTool =>
    tool === 'layers' && open === 'legend' && legendInLayers.current
      ? 'legend'
      : tool === 'layers' && open === 'search' && searchInLayers.current
        ? 'search'
        : tool

  /** Verktøyene i linjen: «Søk» først, så RAIL_TOOLS. */
  const tools: readonly RailTool[] = ['search', ...RAIL_TOOLS]

  /**
   * Sett fokus på knappen til et verktøy. På telefon står «Tegn» og «Søk» ikke i linjen (de
   * åpnes fra panelet «Lag»): da går fokus til «Lag».
   */
  export function focusTool(tool: RailTool): void {
    const button = buttons[tool]
    if (button && button.getClientRects().length > 0) button.focus()
    else if (tool === 'legend' || tool === 'search') buttons.layers?.focus()
  }
</script>

<nav class="rail" aria-label={RAIL_UI.rail}>
  <div class="tools">
    {#each tools as tool (tool)}
      {@const badge = badges[tool]}
      {@const off = disabled[tool]}
      <button
        type="button"
        class="tool"
        class:muted={muted.includes(tool)}
        class:live={live.includes(tool)}
        class:wide-only={tool === 'legend'}
        class:in-layers={tool === 'search'}
        aria-expanded={open === owner(tool)}
        aria-controls="mk-rail-{owner(tool)}"
        aria-disabled={off ? 'true' : undefined}
        title={off ?? RAIL_UI.tools[tool].title}
        bind:this={buttons[tool]}
        onclick={() => {
          if (!off) ontool(owner(tool))
          else onblocked?.(tool, off)
        }}
      >
        <RailIcon name={tool} />
        <span class="label">{RAIL_UI.tools[tool].label}</span>
        {#if badge}
          <i class="badge {badge.tone ?? 'week'}" aria-hidden="true">{badge.text}</i>
          <span class="visually-hidden">({badge.label})</span>
        {/if}
      </button>
    {/each}
  </div>
  <div class="zoom">
    <button
      type="button"
      class="tool small extra"
      title={RAIL_UI.zoomInTitle}
      aria-label={RAIL_UI.zoomIn}
      onclick={() => onzoom(1.4)}
    >
      <RailIcon name="plus" />
    </button>
    <button
      type="button"
      class="tool small extra"
      title={RAIL_UI.zoomOutTitle}
      aria-label={RAIL_UI.zoomOut}
      onclick={() => onzoom(1 / 1.4)}
    >
      <RailIcon name="minus" />
    </button>
    <button type="button" class="tool" title={RAIL_UI.fitTitle} onclick={onfit}>
      <RailIcon name="fit" />
      <span class="label">{RAIL_UI.fit}</span>
    </button>
    <button type="button" class="tool" title={RAIL_UI.cellTitle} onclick={oncell}>
      <RailIcon name="cell" />
      <span class="label">{RAIL_UI.cell}</span>
    </button>
  </div>
</nav>

<style>
  .rail {
    display: flex;
    flex-direction: column;
    width: 62px;
    max-height: 100%;
    overflow-y: auto;
    scrollbar-width: none;
    background: var(--paper);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    box-shadow: var(--shadow-2);
  }

  .tools,
  .zoom {
    display: flex;
    flex-direction: column;
    gap: var(--space-0-5);
    padding: var(--space-1);
  }

  .zoom {
    border-top: 1px solid var(--paper-rule);
  }

  .tool {
    position: relative;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-height: 46px;
    padding: var(--space-1) 0 var(--space-1);
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
  }

  .tool.small {
    min-height: 34px;
  }

  @media (hover: hover) {
    .tool:hover {
      background: color-mix(in oklab, var(--ink) 9%, transparent);
    }
  }

  .tool[aria-expanded='true'] {
    background: var(--c-action);
    color: var(--c-action-text);
  }

  .tool[aria-disabled='true'] {
    color: var(--ink-soft);
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (hover: hover) {
    .tool[aria-disabled='true']:hover {
      background: transparent;
    }
  }

  /* Verktøy som er der, men ikke i bruk ennå: svakere, og panelet sier «kommer snart». */
  .tool.muted:not([aria-expanded='true']) {
    color: var(--ink-soft);
  }

  /* Noe går (en reise): gul ring rundt verktøyet. */
  .tool.live {
    box-shadow:
      inset 0 0 0 2px var(--trail),
      inset 0 0 0 3px var(--trail-ink);
  }

  .label {
    font-size: var(--fs-xs);
    font-weight: var(--weight-semibold);
    line-height: 1;
    white-space: nowrap;
  }

  .badge {
    position: absolute;
    top: 3px;
    right: 4px;
    min-width: 15px;
    height: 15px;
    padding: 0 var(--space-1);
    border-radius: var(--radius-md);
    background: var(--week);
    color: var(--week-contrast);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
    font-style: normal;
    text-align: center;
  }

  .badge.ink {
    background: var(--ink);
    color: var(--paper-solid);
  }

  .tool[aria-expanded='true'] .badge {
    outline: 1.5px solid var(--paper-solid);
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Smal skjerm: en linje nederst. Zoom er med to fingre, så bare «Cellen» står igjen.
     «Søk» åpnes fra panelet «Lag». */
  @media (max-width: 720px) {
    .in-layers {
      display: none;
    }

    .rail {
      flex-direction: row;
      width: auto;
      max-height: none;
      overflow: visible;
      border-radius: var(--radius-lg);
    }

    .tools,
    .zoom {
      flex-direction: row;
    }

    .tools {
      flex: 1;
    }

    .tools .tool {
      flex: 1;
      min-width: 0;
    }

    .zoom {
      border-top: 0;
      border-left: 1px solid var(--paper-rule);
    }

    .tool,
    .tool.small {
      min-height: 48px;
    }

    .zoom .tool {
      width: 52px;
    }

    .label {
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
    }
  }

  /* Telefon: + og − viker for fingrene (knip for å zoome). «Tilpass» blir stående, den
     har ingen annen vei uten tastatur. «Tegn» viker for at knappene skal være minst 44 px
     brede: tegnforklaringen åpnes fra panelet «Lag». */
  @media (max-width: 560px) {
    .extra,
    .wide-only {
      display: none;
    }

    /* Med «Øv» i linjen er det ikke plass til navnene på «Tilpass» og «Cellen»: de står
       som ikoner (navnet er der for skjermlesere og som tittel). */
    .zoom .tool {
      width: 40px;
    }

    .zoom .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  /*
   * Smal telefon (320–440 px): like brede knapper gir for lite plass til «Moduluke» og
   * «Skjul navn». Hver knapp får bredden til navnet sitt, og det som er til overs, deles
   * likt. Mellomrommene er knappe, så alle åtte står i linjen også ved 320 px (302 px
   * innenfor kanten).
   */
  @media (max-width: 440px) {
    .tools,
    .zoom {
      gap: 0;
      padding: var(--space-0-5);
    }

    .tools .tool {
      flex: 1 1 auto;
      padding-inline: var(--space-0-5);
    }

    .zoom .tool {
      width: 36px;
    }
  }

  @media (max-width: 400px) {
    .label {
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
      letter-spacing: var(--tracking-narrow);
    }
  }

  /* Telefon fra 390 px: hver knapp er minst 44 px bred (trykkflate). Under det er det ikke
     plass til alle åtte (med «Øv»), og knappene deler bredden som før. */
  @media (min-width: 390px) and (max-width: 560px) {
    .tools .tool {
      min-width: 44px;
    }
  }

  @media (max-width: 340px) {
    .label {
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
      letter-spacing: var(--tracking-narrower);
    }
  }

  @media print {
    .rail {
      display: none;
    }
  }
</style>
