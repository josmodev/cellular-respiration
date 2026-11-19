<!--
  En signalkaskade på kartet (src/map/cascade.ts): leddene som merker, pilene mellom dem og
  pilene inn til enzymene. Står i verdensenheter og vises fra nivået «reaksjon».

  Hva en pil sier, sies aldri med farge alene, og med samme tegn som reguleringsmerkene:
    aktiverer   pilspiss i enden, og skiven midt på pilen med +
    hemmer      tverrstrek i enden, og skiven med ⊣
  Ved enzymet står formen enzymet ender i: «a» eller «b», med hel ring for den aktive
  formen og stiplet ring for den inaktive, og et lite P-merke når formen er fosforylert.

  Et ledd kan velges (data-kind/data-id, fanges av MapCanvas) og åpner stoffet i panelet.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { CHIP_GLYPH } from '../derive/arrows'
  import { app } from '../store/app.svelte'
  import { CASCADE, type CascadeArrowView, type CascadeView } from './cascade'
  import { UI } from './nb'

  interface Props {
    view: CascadeView
    /** Utenfor ukevalget, eller ikke en del av den valgte veien: tones ned. */
    dimmed?: boolean
  }

  let { view, dimmed = false }: Props = $props()

  const line = (a: CascadeArrowView) => a.points.map((p) => `${p.x},${p.y}`).join(' ')
  const end = (a: CascadeArrowView) => a.points[a.points.length - 1]
  const HEAD = `M 0 0 L ${-CASCADE.head} ${CASCADE.headHalf} L ${-CASCADE.head} ${-CASCADE.headHalf} Z`
  const BAR = `M 0 ${-CASCADE.bar} V ${CASCADE.bar}`

  // Skiven med tegnet er tegnet for et merke med sentrum i (9,5, 9,5) og radius 6,6.
  const discScale = CASCADE.disc / 6.6
  const disc = (at: { x: number; y: number }) =>
    `translate(${at.x - 9.5 * discScale}px, ${at.y - 9.5 * discScale}px) scale(${discScale})`
</script>

{#snippet arrow(a: CascadeArrowView)}
  <g class="mk-cascade-arrow mk-{a.effect}" aria-hidden="true">
    <polyline class="mk-cascade-under" points={line(a)} />
    <polyline class="mk-cascade-line" points={line(a)} />
    {#if a.effect === 'activates'}
      <path
        class="mk-cascade-head"
        d={HEAD}
        style:transform="translate({end(a).x}px, {end(a).y}px) rotate({a.angle}deg)"
      />
    {:else}
      <path
        class="mk-cascade-bar"
        d={BAR}
        style:transform="translate({end(a).x}px, {end(a).y}px) rotate({a.angle}deg)"
      />
    {/if}
    {#if a.disc}
      <g style:transform={disc(a.disc)}>
        <circle class="mk-cascade-disc" cx="9.5" cy="9.5" r="6.6" />
        <path class="mk-cascade-glyph" d={CHIP_GLYPH[a.effect]} />
      </g>
    {/if}
  </g>
{/snippet}

<g
  class="mk-cascade lod-near"
  class:mk-week-dim={dimmed}
  role="group"
  aria-label={UI.cascade}
  style:--mk-halo="var(--compartment-cytosol)"
>
  {#each view.links as link (`${link.from}>${link.to}`)}
    {@render arrow(link)}
  {/each}
  {#each view.targets as target (`${target.from}>${target.reaction}`)}
    {@render arrow(target)}
  {/each}
  <!-- Formen enzymet ender i: hel ring = aktiv, stiplet = inaktiv, P-merke = fosforylert. -->
  {#each view.targets as target (`${target.from}>${target.reaction}`)}
    {#if target.token}
      {@const t = target.token}
      <g
        class="mk-cascade-token"
        class:mk-active={t.active}
        role="img"
        aria-label={t.full}
        style:transform="translate({t.x}px, {t.y}px)"
      >
        <circle r={CASCADE.token} />
        <text y="0.5" text-anchor="middle" dominant-baseline="central">{t.label}</text>
        {#if t.phosphorylated}
          <g
            class="mk-cascade-phospho"
            style:transform="translate({CASCADE.token * 0.82}px, {-CASCADE.token * 0.82}px)"
          >
            <circle r={CASCADE.phospho} />
            <text y="0.4" text-anchor="middle" dominant-baseline="central">P</text>
          </g>
        {/if}
      </g>
    {/if}
  {/each}
  {#each view.nodes as node (node.id)}
    {@const selected = app.isSelected('metabolite', node.id)}
    <g
      class="mk-cascade-node"
      class:mk-selected={selected}
      style:transform="translate({node.x}px, {node.y}px)"
      data-kind="metabolite"
      data-id={node.id}
      role="button"
      tabindex="0"
      aria-label="{node.full}{node.tissues ? ` (${node.tissues})` : ''}"
      aria-pressed={selected}
    >
      <rect x={-node.w / 2} y={-node.h / 2} width={node.w} height={node.h} rx={node.h / 2} />
      <text y="0.5" text-anchor="middle" dominant-baseline="central">{node.label}</text>
      {#if node.tissues}<title>{node.full} ({node.tissues})</title>{/if}
    </g>
  {/each}
</g>
