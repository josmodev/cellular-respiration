<!--
  Ett navn i nivået «celle» på én plassering (src/derive/far.ts, FarNamePlace): linjene,
  undertittelen og ukeflagget, alt vannrett og med glorie i fargen til rommet bak. Brukes av
  veinavnene (RouteName) og landemerkene (MapLandmark).

  Gruppen står i punktet navnet henger i og er skalert med --nk (verdensenheter per piksel,
  i trinn), så alle mål inni er skjermpiksler. Klassene mk-p-t0 … sier hvilke trinn
  plasseringen gjelder for. map.css viser bare den som gjelder trinnet kartet står på.

  Et skjult navn («Skjul navn») er en strek på navnets plass, i navnets bredde. Er
  stoffnavnene skjult, utelates undertittelen, som nevner stoffene.

  Mestringsmerket («2/4», «4/4 ✓», SPEC.md §5.7) står på ukeflaggets plass, som er
  kontrollert mot linjene og de andre navnene (far.ts, flagBox). Når et navn har begge,
  står merket: båndet under linjen viser fortsatt uken. Tallet har klassens farge, og
  klokken en varm farge, så «0/4 ◷» ikke ser ut som «4/4». I kortformen (« · 00» etter
  navnet) er det bare plass til tallene; haken og klokken står i etiketten.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import type { FamilyInfo } from '../model/schema'
  import { BADGE_CLOCK, badgeLineText, badgeText, type MasteryBadge } from '../quiz/mapMastery'
  import { app } from '../store/app.svelte'
  import { FIXED_BLANK } from './mask'
  import FamilyGlyph from './FamilyGlyph.svelte'
  import { type FarPlaceView, tierClasses } from './farView'
  import { FAR_UI } from './nb'

  interface Props {
    view: FarPlaceView
    /** Moduluken i ukeflagget etter navnet («· uke 13»), eller null uten flagg. */
    flag?: number | null
    /** Navnet er skjult: en strek står på plassen. */
    blank?: boolean
    /**
     * Undertittelen (nettoligningen under en hovedvei) nevner stoffene, så den utelates når
     * stoffnavnene er skjult («Skjul navn», kartquizen).
     */
    noSub?: boolean
    /**
     * Familietegnet ved navnet (sideveier og planlagte veier), der plasseringen har plass
     * til det (FarNamePlace.glyph). Skjules sammen med navnet.
     */
    family?: { id: string; info: FamilyInfo } | null
    /** Mestringsmerket på ukeflaggets plass, eller null (mestringsfargen av, eller intet merke). */
    badge?: MasteryBadge | null
  }

  let {
    view,
    flag = null,
    blank = false,
    noSub = false,
    family = null,
    badge = null,
  }: Props = $props()

  const p = $derived(view.place)
  /** Klokken i mestringsmerket, litt større enn tallene (tegnet er lite i de fleste skrifter). */
  const CLOCK_TEXT = ` ${BADGE_CLOCK}`
  /**
   * Ukeflagget står alltid når veien har et: et navn uten flagg leses som den valgte uken.
   * Plassene er kontrollert med flagget (FarNamePlace.flagRoom, se testene i far.test.ts).
   */
  const week = $derived(flag)
  /** Streken for et skjult navn: fra ankeret og ut over teksten, midt i linjene. */
  const line = $derived.by(() => {
    const x0 = p.box.x
    const x1 = p.box.x + p.box.w
    const y = p.dy + ((p.lines.length - 1) * p.lineHeight) / 2
    // Med fast lengde (øktmasken) er streken like lang for alle navn, uansett linjer.
    if (app.fixedBlanks) {
      const w = FIXED_BLANK.far
      if (p.anchor === 'start') return { x1: p.dx, x2: p.dx + w, y }
      if (p.anchor === 'end') return { x1: p.dx - w, x2: p.dx, y }
      return { x1: p.dx - w / 2, x2: p.dx + w / 2, y }
    }
    if (p.anchor === 'start') return { x1: p.dx, x2: x1, y }
    if (p.anchor === 'end') return { x1: x0, x2: p.dx, y }
    return { x1: x0, x2: x1, y }
  })
</script>

<g
  class="mk-far-place {tierClasses(view.tiers, 'mk-p-t')}"
  class:mk-p-lit={view.lit}
  class:mk-p-caps={p.caps}
  style:--mk-halo={view.halo}
  style:transform="translate({p.at.x}px, {p.at.y}px) scale(var(--nk))"
>
  <rect
    class="mk-far-hit"
    x={p.box.x - 4}
    y={p.box.y - 4}
    width={p.box.w + 8}
    height={p.box.h + 8}
  />
  {#if blank}
    <line class="mk-far-blank" x1={line.x1} y1={line.y} x2={line.x2} y2={line.y} />
  {:else}
    {#if family && p.glyph}
      <FamilyGlyph family={family.id} info={family.info} x={p.glyph.dx} y={p.glyph.dy} />
    {/if}
    {#each p.lines as text, i (i)}
      <text
        class="mk-far-text"
        x={p.dx}
        y={p.dy + i * p.lineHeight}
        font-size={p.font}
        text-anchor={p.anchor}
        dominant-baseline="central"
        style:letter-spacing={p.caps ? `${p.spacing}em` : null}
      >
        {text}{#if badge && p.flag.on === 'name' && i === p.lines.length - 1}<tspan
            class="mk-far-badge mk-far-badge-c{badge.cls}"
            class:mk-far-badge-done={badge.check}
          >
            {badgeText(
              { ...badge, clock: false },
              p.flag.short,
            )}{#if badge.clock && !p.flag.short}<tspan class="mk-far-clock">
                {CLOCK_TEXT}
              </tspan>{/if}
          </tspan>{:else if week !== null && p.flag.on === 'name' && i === p.lines.length - 1}<tspan
            class="mk-far-flag"
          >
            {p.flag.short ? FAR_UI.flagShort(week) : FAR_UI.flag(week)}
          </tspan>{/if}
      </text>
    {/each}
    {#if badge && p.flag.on === 'line'}
      <text
        class="mk-far-badge mk-far-badge-line mk-far-badge-c{badge.cls}"
        class:mk-far-badge-done={badge.check}
        x={p.dx}
        y={p.flag.dy}
        font-size={p.sub?.font ?? 10.5}
        text-anchor={p.anchor}
        dominant-baseline="central"
      >
        {badgeLineText({ ...badge, clock: false })}{#if badge.clock}<tspan class="mk-far-clock">
            {CLOCK_TEXT}
          </tspan>{/if}
      </text>
    {:else if week !== null && p.flag.on === 'line'}
      <text
        class="mk-far-flag mk-far-flag-line"
        x={p.dx}
        y={p.flag.dy}
        font-size={p.sub?.font ?? 10.5}
        text-anchor={p.anchor}
        dominant-baseline="central"
      >
        {FAR_UI.flagLine(week)}
      </text>
    {:else if p.sub && !noSub}
      <text
        class="mk-far-sub"
        x={p.dx}
        y={p.sub.dy}
        font-size={p.sub.font}
        text-anchor={p.anchor}
        dominant-baseline="central"
      >
        {p.sub.text}
      </text>
    {/if}
  {/if}
</g>
