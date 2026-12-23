<!--
  Én reaksjon på kartet: pilen mellom stasjonene (MapArrow), trinnummer, «×n»-merke,
  kofaktorbue og enzymnavn med reguleringsmerker.

  Hva pilen sier, sies aldri med farge alene:
    irreversibelt   ett stort hode, tykkere skaft som sveller inn i hodet, fylt trinnummer
    reversibelt     hode i begge ender (det store viser veiens retning), åpent trinnummer
    flere ganger    dobbeltspor med ett felles hode, og «×n» der det begynner
    valgt           glorie og perler som vandrer i veiens retning
    nedtonet        samme form, men hul: bare omrisset står igjen

  Et enzym som sitter i en membran (`protein` i layouten), tegnes på membranen: kroppen
  ligger over sporet, så linjen går inn i enzymet og kommer ut igjen, og det som fraktes
  tvers gjennom (H⁺ i en protonpumpe), tegnes som en egen pil med antall i hver ende. Der
  tegnet står i stedet for trinnummeret (kompleks I–IV), er det tegnet man velger. Pilene
  tvers gjennom vises fra nivået «vei», tallene ved dem fra nivået «reaksjon».

  Klikk fanges av MapCanvas, som leser data-kind/data-id (og data-reveal for en blank
  etikett). Derfor har denne komponenten ingen egne hendelser.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import {
    type ArrowStep,
    BADGE,
    CHIP_GLYPH,
    COFACTOR_HEAD,
    diamondPath,
    STEP_SCALE,
    TIMES_PILL,
  } from '../derive/arrows'
  import { FLOW, GLYPH } from '../derive/layout'
  import { MASTERY_UI } from '../quiz/practiceText'
  import { app } from '../store/app.svelte'
  import MapArrow from './MapArrow.svelte'
  import { subscriptParts } from './labels'
  import { EFFECT_LABELS, blankAria, UI } from './nb'
  import {
    badgeStyleOf,
    beadPaths,
    type ChipView,
    type CofactorPartView,
    type EdgeView,
    PENDANT,
  } from './view'

  interface Props {
    view: EdgeView
    selected: boolean
    enzymeSelected: boolean
    /** Enzymnavnet er skjult («Skjul navn») og ikke avslørt. */
    nameHidden: boolean
    /** Størrelsestrinnet pilene tegnes i (src/map/lod.ts). */
    step: ArrowStep
    /**
     * Etikettskalaen akkurat nå, eller 0. Settes bare for et valgt trinn: perlene som
     * vandrer langs det, er det eneste i pilen som regnes ut på nytt mens man zoomer.
     */
    beadScale?: number
    /**
     * Trinnet man står på i en reise («Følg et molekyl»): enzymnavnet og kofaktorbuen vises
     * uansett zoom (map/journey/journeyMap.css).
     */
    now?: boolean
    /**
     * «Spør meg først» venter på svaret for dette trinnet: enzymnavnet står blankt og
     * kofaktorbuen er borte. Ikke en avsløringsknapp som ved «Skjul navn»: svaret vises i
     * reiseloggen.
     */
    blank?: boolean
    /**
     * En reise pågår og følger ett molekyl, mens veiens «×n» gjelder per enhet av veien
     * (timesHiddenOn i src/derive/journeyMap.ts): merket står ikke.
     */
    hideTimes?: boolean
    /**
     * Mestringsfargen er på, og oppgavene om trinnet er svake (SPEC 5.7). Ringen står i et
     * eget lag uten treff (MapCanvas); her står det samme i etiketten til trinnummeret.
     */
    weak?: boolean
  }

  let {
    view,
    selected,
    enzymeSelected,
    nameHidden,
    step,
    beadScale = 0,
    now = false,
    blank = false,
    hideTimes = false,
    weak = false,
  }: Props = $props()

  const edge = $derived(view.edge)
  const glyph = (x: number, y: number) => `translate(${x}px, ${y}px) scale(var(--ls))`

  // Alle løpene i én path, så det bare er ett element som beveger seg.
  const beads = $derived(beadScale > 0 ? [beadPaths(view, step, beadScale).join(' ')] : [])

  // Trinnummeret står i edge.mid. På de to trinnene i nivået «vei» flyttes det i CSS ut for
  // midten av det synlige skaftet: mellom pilhodene, eller mellom stasjonen og hodet der
  // det bare er ett hode. Der står det i tillegg ved siden av sporet, på enzymnavnets side
  // (--nx/--ny), så pilhodene får plassen mellom stasjonene (badgeStyleOf i view.ts).
  const badgeStyle = $derived(badgeStyleOf(view, step))

  // Kofaktorbuen: hel bue, eller bare den halvdelen som har tekst.
  const arcShape = $derived.by(() => {
    const arc = view.arc
    if (!arc) return null
    const hasIn = view.inText.length > 0
    const hasOut = view.outText.length > 0
    return {
      d: hasIn && hasOut ? arc.d.both : hasOut ? arc.d.out : arc.d.in,
      // Det som dannes, går ut ved pilspissen. Uten noe ut ender buen ved trinnummeret.
      head: hasOut ? arc.head.out : arc.head.in,
      headScale: hasOut ? 1 : arc.head.inScale,
      tail: hasIn ? arc.start : null,
    }
  })

  /*
   * Det en øktmaske skjuler ved trinnet (src/quiz/mask.ts). Uten maske er alle usanne:
   * «Skjul navn» skjuler bare navn. Irreversibel-fargen og romben er tatt bort allerede i
   * `view` (maskEdgeStates i src/map/mask.ts).
   */
  const id = $derived(view.reaction.id)
  const regulationHidden = $derived(app.isHidden('regulation', id))
  const arcHidden = $derived(app.isHidden('cofactors', id))
  const numberHidden = $derived(app.isHidden('step-numbers', id))
  const neutral = $derived(app.isHidden('neutral', id))

  // Mens navn er skjult, ville reaksjonsnavnet i etiketten røpe dem. Under en maske: når
  // reaksjonsnavnet nevner et skjult navn, og uten trinnummer når det er skjult.
  const plainBadgeLabel = $derived(
    app.mask
      ? numberHidden
        ? UI.maskedStep
        : blank || app.mentionsHidden(view.ariaLabel)
          ? view.stepLabel
          : view.ariaLabel
      : blank || app.hidden.enzymes || app.hidden.metabolites
        ? view.stepLabel
        : view.ariaLabel,
  )
  const badgeLabel = $derived(
    weak ? MASTERY_UI.withNote(plainBadgeLabel, MASTERY_UI.weakStep) : plainBadgeLabel,
  )

  /**
   * Et reguleringsmerke for et stoff som også er en stasjon, skjules sammen med
   * stasjonsnavnet. Under en maske skjules det når regulatornavnet er skjult, uansett.
   */
  const chipHidden = (chip: ChipView) =>
    (chip.station || app.mask !== null) && app.isHidden('metabolites', chip.by)

  /**
   * Det samme gjelder et sidestoff ved kofaktorbuen. Stoffet som utfører et trinn uten
   * enzym (en bærer), skjules sammen med enzymnavnene.
   */
  const partHiddenIn = (part: CofactorPartView): 'enzymes' | 'metabolites' | null =>
    part.actor && app.isHidden('enzymes', part.id)
      ? 'enzymes'
      : (part.station || app.mask !== null) && app.isHidden('metabolites', part.id)
        ? 'metabolites'
        : null

  /** Tegnet mellom to sidestoffer. Mellomrommene hører med, så det står som en konstant. */
  const PLUS = ' + '

  /** Pilhodet på en pil tvers gjennom et membranprotein, med spissen i origo. */
  const FLOW_HEAD = `M0 0L${-FLOW.headLength} ${FLOW.headHalf}L${-FLOW.headLength} ${-FLOW.headHalf}Z`

  const hiddenX = $derived.by(() => {
    const block = view.block
    if (!block) return 0
    if (block.anchor === 'start') return block.x
    if (block.anchor === 'end') return block.x + block.w - GLYPH.hiddenWidth
    return block.x + (block.w - GLYPH.hiddenWidth) / 2
  })
</script>

<!--
  Teksten ved kofaktorbuen: hvert stoff er sitt eget navn som kan velges (klikk eller
  Enter), og åpner stoffet med strukturformelen i detaljpanelet. Et stoff som også er en
  stasjon med skjult navn, står som «?» til det avsløres, som reguleringsmerkene.
-->
{#snippet cofactors(
  parts: readonly CofactorPartView[],
  place: { dx: number; dy: number; anchor: string },
  role: string,
)}
  <text x={place.dx} y={place.dy} text-anchor={place.anchor} dominant-baseline="central">
    {#each parts as part, i (i)}
      {@const group = partHiddenIn(part)}
      {@const masked = group !== null}
      {#if i > 0}<tspan class="mk-cofactor-plus" aria-hidden="true">{PLUS}</tspan>{/if}
      <tspan
        class="mk-cofactor-name"
        class:mk-selected={app.isSelected('metabolite', part.id)}
        data-kind="metabolite"
        data-id={part.id}
        data-reveal={masked ? part.id : undefined}
        data-reveal-group={group ?? 'metabolites'}
        role="button"
        tabindex="0"
        aria-label="{role}: {masked ? blankAria(UI.hiddenName, app.clickReveals) : part.full}"
      >
        {masked ? '?' : part.text}
      </tspan>
    {/each}
  </text>
{/snippet}

<g
  class="mk-edge"
  class:mk-irreversible={view.irreversible}
  class:mk-process={view.irreversible && view.reaction.flags.includes('process')}
  class:mk-double={view.multiple}
  class:mk-selected={selected || enzymeSelected}
  class:mk-dimmed={view.dimmed}
  class:mk-now={now}
  class:mk-flow-reverse={view.flow === 'reverse'}
  class:mk-flow-none={view.flow === 'none'}
  class:mk-on-membrane={view.onMembrane}
  class:mk-neutral={neutral}
  style:--mk-halo={view.halo}
  data-kind="reaction"
  data-id={view.reaction.id}
>
  <MapArrow
    shafts={view.shafts}
    heads={view.heads}
    outline={view.outline}
    {step}
    multiple={view.multiple}
    {beads}
    hit
  />

  <!--
    Enzymet i membranen. Kroppen dekker sporet der det går gjennom, og pilene for det som
    fraktes tvers gjennom, ligger oppå kroppen.
  -->
  {#if view.protein}
    {@const protein = view.protein.placed}
    {#snippet body()}
      <g transform={protein.transform}>
        {#each view.protein?.shapes ?? [] as shape, i (i)}
          <path class:mk-arm={shape.cls === 'arm'} d={shape.d} />
        {/each}
      </g>
      {#if protein.mark && !nameHidden && !blank}
        <text
          class="mk-mprotein-mark"
          x={protein.mark.x}
          y={protein.mark.y}
          font-size={protein.mark.size}
          text-anchor="middle"
          dominant-baseline="central"
        >
          {protein.mark.text}
        </text>
      {/if}
    {/snippet}
    {#if view.showBadge}
      <g class="mk-mprotein lod-mid" aria-hidden="true">{@render body()}</g>
    {:else}
      <g
        class="mk-mprotein mk-mprotein-button lod-mid"
        role="button"
        tabindex="0"
        aria-label={badgeLabel}
        aria-pressed={selected}
      >
        {@render body()}
      </g>
    {/if}
    <!-- Også mens «Spør meg først» venter (blank): antallet H⁺ er en del av svaret. -->
    <!-- Under en maske er pilene tvers gjennom en del av kofaktorbuen (borte i nøytral strek). -->
    {#each neutral ? [] : view.protein.flows as f, i (i)}
      <!-- Under en maske blankes stoffet også når det ikke er en stasjon (en regulator som ADP
           ved translokasen), og når teksten nevner noe masken skjuler. -->
      {@const masked =
        blank ||
        arcHidden ||
        ((f.station || app.mask !== null) && app.isHidden('metabolites', f.flow.metabolite)) ||
        app.mentionsHidden(f.label)}
      <g
        class="mk-flow lod-mid"
        role="img"
        aria-label={masked ? blankAria(UI.hiddenName, app.clickReveals) : f.label}
      >
        <line
          class="mk-flow-under"
          x1={f.flow.tail.x}
          y1={f.flow.tail.y}
          x2={f.flow.head.x}
          y2={f.flow.head.y}
          style="--len:{f.length}"
        />
        <line
          class="mk-flow-line"
          x1={f.flow.tail.x}
          y1={f.flow.tail.y}
          x2={f.flow.head.x}
          y2={f.flow.head.y}
          style="--len:{f.length}"
        />
        <path
          class="mk-flow-head"
          d={FLOW_HEAD}
          style:transform="translate({f.flow.head.x}px, {f.flow.head.y}px) rotate({f.flow.angle}deg)
          scale(var(--ls))"
        />
        {#if f.tailText}
          <text
            class="lod-near"
            style:transform={glyph(f.flow.tail.x, f.flow.tail.y)}
            x={f.tailAt.dx}
            y={f.tailAt.dy}
            text-anchor={f.tailAt.anchor}
            dominant-baseline="central"
          >
            {masked ? '?' : f.tailText}
          </text>
        {/if}
        {#if f.headText}
          <text
            class="lod-near"
            style:transform={glyph(f.flow.head.x, f.flow.head.y)}
            x={f.headAt.dx}
            y={f.headAt.dy}
            text-anchor={f.headAt.anchor}
            dominant-baseline="central"
          >
            {masked ? '?' : f.headText}
          </text>
        {/if}
      </g>
    {/each}
  {/if}

  <!-- «×n»: her begynner trinnene som går flere ganger. Fra tre ganger (rundene i
       β-oksidasjonen) står merket også i nivået «vei»: dobbeltsporet sier bare «flere». -->
  {#if edge.showTimes && !neutral && !hideTimes}
    <g
      class="mk-times {edge.times >= 3 ? 'lod-mid' : 'lod-near'}"
      style:transform={glyph(edge.timesAt.x, edge.timesAt.y)}
      aria-hidden="true"
    >
      <rect
        x={-TIMES_PILL.width / 2}
        y={-TIMES_PILL.height / 2}
        width={TIMES_PILL.width}
        height={TIMES_PILL.height}
        rx={TIMES_PILL.height / 2}
      />
      <text y="0.5" text-anchor="middle" dominant-baseline="central">×{edge.times}</text>
    </g>
  {/if}

  <!-- kofaktorbue: inn ved prikken, ut ved pilspissen -->
  {#if view.arc && arcShape && !blank && !arcHidden}
    <g
      class="mk-cofactor mk-cofactor-{view.arcKind} lod-near"
      style:transform={glyph(view.arcAnchor.x, view.arcAnchor.y)}
    >
      <path class="mk-cofactor-under" d={arcShape.d} />
      <path class="mk-cofactor-arc" d={arcShape.d} />
      {#if arcShape.tail}
        <circle class="mk-cofactor-tail" cx={arcShape.tail.x} cy={arcShape.tail.y} r="2.4" />
      {/if}
      <path
        class="mk-cofactor-head"
        transform="translate({arcShape.head.x} {arcShape.head.y}) rotate({arcShape.head
          .angle}) scale({arcShape.headScale})"
        d={COFACTOR_HEAD}
      />
      {#if view.inParts.length > 0}
        {@render cofactors(view.inParts, view.arc.inLabel, UI.cofactorUsed)}
      {/if}
      {#if view.outParts.length > 0}
        {@render cofactors(view.outParts, view.arc.outLabel, UI.cofactorMade)}
      {/if}
    </g>
  {/if}

  <!--
    Trinn som henger på kofaktorbuen (pyrofosfatase under PPᵢ): trinnummeret, resten av
    reaksjonen og enzymnavnet under teksten for det buen danner. Hele vedhenget velger trinnet.
  -->
  {#each arcHidden ? [] : view.pendants as p (p.reaction.id)}
    {@const chosen = app.isSelected('reaction', p.reaction.id)}
    {@const hidden = p.enzyme ? app.isHidden('enzymes', p.enzyme.id) : false}
    {@const pendantNumber = !app.isHidden('step-numbers', p.reaction.id)}
    <g
      class="mk-pendant mk-cofactor-{view.arcKind} lod-near"
      class:mk-selected={chosen}
      style:transform={glyph(view.arcAnchor.x, view.arcAnchor.y)}
      data-kind="reaction"
      data-id={p.reaction.id}
      role="button"
      tabindex="0"
      aria-label={app.mask
        ? !pendantNumber
          ? UI.maskedStep
          : app.mentionsHidden(p.ariaLabel)
            ? p.stepLabel
            : p.ariaLabel
        : app.hidden.enzymes || app.hidden.metabolites
          ? p.stepLabel
          : p.ariaLabel}
      aria-pressed={chosen}
    >
      <rect class="mk-pendant-hit" x={p.box.x} y={p.box.y} width={p.box.w} height={p.box.h} />
      <circle class="mk-pendant-badge" cx={p.badge.x} cy={p.badge.y} r={PENDANT.badgeRadius} />
      <text
        class="mk-pendant-number"
        x={p.badge.x}
        y={p.badge.y + 0.5}
        text-anchor="middle"
        dominant-baseline="central"
      >
        {pendantNumber ? p.pendant.number : ''}
      </text>
      <text
        class="mk-pendant-text"
        x={p.textX}
        y={p.lineY}
        text-anchor={p.anchor}
        dominant-baseline="central"
      >
        {app.mentionsHidden(p.text) ? '?' : p.text}
      </text>
      {#if p.name && p.enzyme}
        {#if hidden}
          <rect
            class="mk-hidden-pill"
            data-reveal={p.enzyme.id}
            data-reveal-group="enzymes"
            x={p.name.x}
            y={p.name.y - (GLYPH.hiddenHeight - 2) / 2}
            width={GLYPH.hiddenShortWidth}
            height={GLYPH.hiddenHeight - 2}
            rx={(GLYPH.hiddenHeight - 2) / 2}
          />
        {:else}
          <text class="mk-pendant-name" x={p.name.x} y={p.name.y} dominant-baseline="central">
            {p.name.text}
          </text>
        {/if}
      {/if}
    </g>
  {/each}

  <!--
    Trinnummer: åpen sirkel på et reversibelt trinn, fylt på et irreversibelt, og rombe med
    ring på det hastighetsbegrensende. I nivået «vei» står vanlige trinnummer ved siden av
    sporet (map.css), og romben står uten ring (og er mindre på det mest utzoomede trinnet).
  -->
  {#if view.showBadge}
    <g
      class="mk-badge lod-mid"
      class:mk-rate-limiting={view.rateLimiting}
      class:mk-badge-aside={view.badgeAside}
      class:mk-badge-centre={view.centreBadge}
      style={badgeStyle}
      role="button"
      tabindex="0"
      aria-label={badgeLabel}
      aria-pressed={selected}
    >
      <circle class="mk-badge-hit" r="14" />
      {#if view.rateLimiting}
        <path class="mk-badge-ring" d={diamondPath(BADGE.rateRing)} />
        <path class="mk-badge-shape mk-badge-full" d={diamondPath(BADGE.rate)} />
        <path
          class="mk-badge-shape mk-badge-small"
          d={diamondPath(BADGE.rateCompact / STEP_SCALE.compact.bs)}
        />
      {:else}
        <circle class="mk-badge-shape" r={BADGE.radius} />
      {/if}
      <text y="0.5" text-anchor="middle" dominant-baseline="central">
        {numberHidden ? '' : edge.number}
      </text>
    </g>
  {/if}

  <!-- enzymnavn og reguleringsmerker -->
  {#if view.enzyme && view.block}
    <g class="lod-near" style:transform={glyph(view.blockAt.x, view.blockAt.y)}>
      {#if blank && !nameHidden}
        <rect
          class="mk-hidden-pill mk-recall-pill"
          aria-hidden="true"
          x={hiddenX}
          y={view.block.lineY[0] - 1.5}
          width={GLYPH.hiddenWidth}
          height={GLYPH.hiddenHeight}
          rx={GLYPH.hiddenHeight / 2}
        />
      {:else if nameHidden}
        <rect
          class="mk-hidden-pill"
          data-reveal={view.enzyme.id}
          data-reveal-group="enzymes"
          role="button"
          tabindex="0"
          aria-label={blankAria(UI.hiddenName, app.clickReveals)}
          x={hiddenX}
          y={view.block.lineY[0] - 1.5}
          width={GLYPH.hiddenWidth}
          height={GLYPH.hiddenHeight}
          rx={GLYPH.hiddenHeight / 2}
        />
      {:else}
        <g
          class="mk-enzyme"
          class:mk-selected={enzymeSelected}
          data-kind="enzyme"
          data-id={view.enzyme.id}
          role="button"
          tabindex="0"
          aria-label={view.enzyme.name.nb}
          aria-pressed={enzymeSelected}
        >
          <!-- Treffflate bak teksten, så man ikke må treffe selve bokstavene. -->
          <rect
            class="mk-enzyme-hit"
            x={view.block.x}
            y={view.block.lineY[0]}
            width={view.block.w}
            height={view.block.lineHeight.reduce((sum, h) => sum + h, 0)}
          />
          {#each view.lines as line, i (i)}
            <text
              class={i < view.nameLines ? 'mk-enzyme-name' : 'mk-enzyme-sub'}
              x={view.block.textX}
              y={view.block.lineY[i] + view.block.lineHeight[i] / 2}
              text-anchor={view.block.anchor}
              dominant-baseline="central"
            >
              {#if i >= view.nameLines && /[₀-₉]/.test(line)}
                <!-- Karbonregnskapet (C₅ + C₅ ⇌ C₃ + C₇): tallene i senket skrift som kan leses. -->
                {#each subscriptParts(line) as part, j (j)}{#if part.sub}<tspan
                      class="mk-enzyme-subscript"
                      dy="0.3em"
                    >
                      {part.text}
                    </tspan>{:else}<tspan dy={j > 0 ? '-0.3em' : undefined}>
                      {part.text}
                    </tspan>{/if}{/each}
              {:else}
                {line}
              {/if}
            </text>
          {/each}
        </g>
      {/if}
      <!-- Reguleringen er en del av svaret mens «Spør meg først» venter. -->
      {#each blank || regulationHidden ? [] : view.chips as chip, i (i)}
        {@const masked = chipHidden(chip)}
        <g
          class="mk-chip mk-{chip.effect}"
          class:mk-indirect={chip.indirect}
          class:mk-chip-hidden={masked}
          transform="translate({chip.x} {chip.y})"
          data-kind="metabolite"
          data-id={chip.by}
          data-reveal={masked ? chip.by : undefined}
          data-reveal-group="metabolites"
          role="button"
          tabindex="0"
          aria-label="{EFFECT_LABELS[chip.effect]}: {masked
            ? blankAria(UI.hiddenName, app.clickReveals)
            : chip.full}"
        >
          <rect width={chip.w} height={GLYPH.chipHeight} rx={GLYPH.chipHeight / 2} />
          <circle class="mk-chip-disc" cx="9.5" cy="9.5" r="6.6" />
          <path class="mk-chip-glyph" d={CHIP_GLYPH[chip.effect]} />
          <text x={GLYPH.chipTextX} y={GLYPH.chipHeight / 2 + 0.5} dominant-baseline="central">
            {masked ? '?' : chip.label}
          </text>
        </g>
      {/each}
    </g>
  {/if}
</g>
