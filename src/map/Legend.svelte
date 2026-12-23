<!--
  Tegnforklaring: de samme tegnene som på kartet, tegnet i liten målestokk.

  Teksten som står i denne filen, forklarer bare tegnspråket (hva en strek, en farge eller
  en stiplet ramme betyr). Alt som er fagstoff i delen om cellen, kommer fra
  content/facts.yaml gjennom `facts` (hvilke fakta som vises hvor, står i layout/cell.yaml):
  linjen om at celletegningen er et tillegg, forklaringene ved membranen, ribosomet og
  kjerneporen, avsnittene under tegnene og listen «Virkelige størrelser». De vises med
  merkene «Ikke fra forelesning» og «utkast» fra innholdet.

  Ved hele cellen (nivået «celle») står delen om cellen øverst. Ellers står pilene øverst.

  Med `embedded` står bare innholdet, uten egen knapp og ramme: panelet «Tegn» i skinnen
  (src/map/rail) har knappen, rammen og rullingen.

  Med `mastery` (bryteren «Farg veiene etter mestring» er på, SPEC.md §5.7) står delen om
  mestringsfargen øverst: skalaen, merket, klokken, haken, stiplingen, tykkelsen og ringen
  ved svake trinn. Den forklarer bare tegnspråket, ikke fagstoff.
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
  import { cofactorArc, FLOW } from '../derive/layout'
  import type { Fact, WorldLayout } from '../model/schema'
  import { FAMILY_CHOICES } from '../store/route'
  import { CASCADE } from './cascade'
  import FamilyGlyph from './FamilyGlyph.svelte'
  import { granuleArt } from './granule'
  import type { Lod } from './lod'
  import MapArrow from './MapArrow.svelte'
  import { UI } from './nb'
  import { beadPaths, keyArrow, type LegendFacts } from './view'

  interface Props {
    open: boolean
    ontoggle?: (open: boolean) => void
    /** Bare innholdet, uten knapp og ramme (inne i panelet «Tegn» i skinnen). */
    embedded?: boolean
    /** Gjeldende zoomnivå: raden for det merkes i delen om cellen. */
    lod?: Lod
    /** Vis delen om celletegningen (kartet har layout/cell.yaml). */
    cell?: boolean
    /** Tilleggsfakta fra content/facts.yaml som delen om cellen viser. */
    facts?: LegendFacts
    /** Familiene fra layout/world.yaml: radene for familietegnene. */
    families?: WorldLayout['families']
    /** Mestringsfargen er på: delen som forklarer den, står øverst. */
    mastery?: boolean
  }

  const NO_FACTS: LegendFacts = {
    intro: undefined,
    levels: { near: undefined, atom: undefined },
    keys: { ribosome: undefined, pore: undefined },
    notes: [],
    sizes: [],
  }

  let {
    open,
    ontoggle,
    embedded = false,
    lod = 'mid',
    cell = false,
    facts = NO_FACTS,
    families = undefined,
    mastery = false,
  }: Props = $props()

  /** Familietegnene i tegnforklaringen, i samme rekkefølge som temaknappene i panelet «Lag». */
  const familyRows = $derived(
    FAMILY_CHOICES.flatMap((id) => {
      const info = families?.[id]
      return info && info.shape !== 'none' ? [{ id, info }] : []
    }),
  )

  /**
   * Slik tegnes en membran på hvert zoomnivå. Navnene er de samme som i zoomknappene.
   * De to ytterste er rent tegnspråk. De to innerste sier noe om hva en membran er, og
   * kommer derfor fra innholdet (facts.levels).
   */
  const membraneSteps = $derived<{ lod: Lod; name: string; text?: string; fact?: Fact }[]>([
    { lod: 'far', name: 'celle', text: 'Én strek.' },
    { lod: 'mid', name: 'vei', text: 'Et bånd som blir tykkere jo lenger inn du zoomer.' },
    { lod: 'near', name: 'reaksjon', fact: facts.levels.near },
    { lod: 'atom', name: 'atom', fact: facts.levels.atom },
  ])

  // Ved hele cellen står delen om cellen øverst. Når rekkefølgen snur, rulles listen til
  // toppen: ellers ville man blitt stående midt i en annen del enn den man leste.
  const cellFirst = $derived(cell && lod === 'far')
  let sheet = $state<HTMLDivElement>()
  let wasCellFirst: boolean | null = null
  $effect(() => {
    const first = cellFirst
    if (wasCellFirst !== null && first !== wasCellFirst && sheet) sheet.scrollTop = 0
    wasCellFirst = first
  })

  /**
   * Merkene til et faktum: «f» = ikke fra forelesning, «u» = utkast, «s» = sjekket.
   * Linjen øverst (facts.intro) bærer merkene for hele delen. Et faktum lenger ned får
   * egne merker bare når det avviker fra den, så delen ikke blir full av like merker.
   */
  const marksOf = (fact: Fact) =>
    (fact.lecture ? '' : 'f') + (fact.review.status === 'draft' ? 'u' : 's')
  const sectionMarks = $derived(facts.intro ? marksOf(facts.intro) : null)
  const ownMarks = (fact: Fact) => marksOf(fact) !== sectionMarks
  /** Har alle størrelsene samme merker, står de én gang i overskriften over listen. */
  const sizesAlike = $derived(
    facts.sizes.every((fact) => marksOf(fact) === marksOf(facts.sizes[0])),
  )

  /** Fosfolipidene i nøkkelen for innerste nivå: x-posisjoner for fem lipider i hvert blad. */
  const LIPID_X = [9.5, 18.5, 27.5, 36.5, 45.5]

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
  // Et enzym i en membran: sporet går inn i tegnet og ut igjen, og en pil går tvers gjennom.
  const throughProtein = keyArrow(3, W - 3, MID, { irreversible: true })
  const FLOW_HEAD = `M0 0L${-FLOW.headLength} ${FLOW.headHalf}L${-FLOW.headLength} ${-FLOW.headHalf}Z`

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

  // Signalkaskaden: et ledd med en pil som slår på, og formmerkene på sporet.
  const CASCADE_HEAD = `M 0 0 L ${-CASCADE.head} ${CASCADE.headHalf} L ${-CASCADE.head} ${-CASCADE.headHalf} Z`
  const CASCADE_BAR = `M 0 ${-CASCADE.bar} V ${CASCADE.bar}`
  const TOKEN = 0.8

  // Kornet i liten målestokk: samme figur som på kartet.
  const GRANULE_KEY = granuleArt(11)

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

<!--
  Merkene til et faktum fra innholdet. Uten `always` vises de bare når faktumet avviker fra
  linjen øverst i delen (se ownMarks).
-->
{#snippet marks(fact: Fact, always = false)}
  {#if always || ownMarks(fact)}
    {#if !fact.lecture}
      <span class="badge badge-addition" title={UI.notFromLecture}>
        {always ? UI.notFromLecture : UI.addition}
      </span>
    {/if}
    {#if fact.review.status === 'draft'}
      <span class="badge badge-draft" title={UI.draftHint}>{UI.draft}</span>
    {:else}
      <span class="badge badge-checked" title={UI.checkedHint}>{UI.checked}</span>
    {/if}
  {/if}
{/snippet}

<div class="legend" class:open class:embedded>
  {#if !embedded}
    <button
      type="button"
      class="toggle"
      aria-expanded={open}
      aria-controls="mk-legend-list"
      onclick={() => ontoggle?.(!open)}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <circle cx="3" cy="3.5" r="1.6" fill="currentColor" />
        <circle cx="3" cy="10.5" r="1.6" fill="currentColor" />
        <path d="M 7 3.5 H 13 M 7 10.5 H 13" stroke="currentColor" stroke-width="1.6" />
      </svg>
      {UI.legend}
    </button>
  {/if}

  {#if open || embedded}
    <div id="mk-legend-list" class="sheet" class:cell-first={cellFirst} bind:this={sheet}>
      {#if mastery}
        <!-- Mestringsfargen (SPEC.md §5.7): bare tegnspråket. -->
        <div class="part mastery-part">
          <h3>Farget etter mestring</h3>
          <ul>
            <li>
              <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
                {#each [1, 2, 3, 4] as cls, i (cls)}
                  <path
                    class="m-line"
                    style:stroke="var(--mastery-{cls})"
                    d="M {4 + i * 9.5} 11 h 8"
                  />
                {/each}
              </svg>
              Hele cellen: veiene i et tema farges etter høyeste trinn som er bestått, fra lys (trinn
              1) til mørk (trinn 4). Et trinn som trenger repetisjon, senker fargen.
            </li>
            <li>
              <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
                <path class="m-line m-none" d="M 4 11 H 40" />
              </svg>
              Grå med lange streker: ingen trinn bestått akkurat nå (står ◷ ved navnet, trenger de beståtte
              trinnene repetisjon)
            </li>
            <li>
              <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
                <path class="m-line m-done" d="M 4 11 H 40" />
              </svg>
              Mørkest og tykkere: alle trinn bestått
            </li>
            <li>
              <span class="m-badge"><b style:color="var(--mastery-2)">2/4</b></span>
              Merket ved navnet: trinn bestått av trinnene i temaet. Fargen følger det høyeste beståtte
              trinnet som ikke trenger repetisjon, så fargen kan være mørkere enn tallet.
            </li>
            <li>
              <span class="m-badge"><b style:color="var(--mastery-4)">4/4 ✓</b></span>
              Alle trinn bestått, ingen trenger repetisjon
            </li>
            <li>
              <span class="m-badge">
                <b style:color="var(--mastery-1)">1/4</b>
                <b class="m-clock">◷</b>
              </span>
              Et bestått trinn trenger repetisjon. Der bare tallet får plass, står klokken og haken ikke.
            </li>
            <li>
              <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
                <circle class="m-ring" cx="22" cy="11" r="8" />
                <circle class="m-step" cx="22" cy="11" r="5" />
              </svg>
              Nivået «vei» og innover: stiplet ring rundt trinnummeret = oppgavene om trinnet er svake
            </li>
            <li>
              <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
                <path class="far-line m-loose" d="M 4 11 H 40" />
              </svg>
              Vei uten tema: vanlig farge, dempet. Temafargene er av så lenge mestringsfargen er på.
            </li>
          </ul>
        </div>
      {/if}
      <div class="part">
        {#if cell}<h3>Tegn på kartet</h3>{/if}
        <ul>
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
              <g class="mk-edge mk-irreversible mk-process">
                <MapArrow {...irreversible} step={STEP} />
              </g>
            </svg>
            <span>Prosess (transkripsjon, translasjon): én vei, uten balansert ligning</span>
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
              Trinn i veien. Åpent merke: reversibelt. Fylt: irreversibelt. Zoomet ut står nummeret
              ved siden av pilen.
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
            <span>Dobbeltspor: trinnet går flere ganger. Merket sier hvor mange (×2, ×7).</span>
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
            <svg class="mk-key" viewBox="0 0 {W} 26" aria-hidden="true">
              <g class="mk-cascade-node"><rect x="2" y="4" width="26" height="18" rx="9" /></g>
              <path class="name" d="M 8 13 H 22" />
              <g class="mk-cascade-arrow mk-activates">
                <path class="mk-cascade-line" d="M 30 9 H 49" />
                <path class="mk-cascade-head" d={CASCADE_HEAD} transform="translate(56 9)" />
              </g>
              <g class="mk-cascade-arrow mk-inhibits">
                <path class="mk-cascade-line" d="M 30 18 H 54" />
                <path
                  class="mk-cascade-bar"
                  d={CASCADE_BAR}
                  transform="translate(55 18) scale(0.7)"
                />
              </g>
              <g class="mk-cascade-node"><rect x="60" y="4" width="22" height="18" rx="9" /></g>
            </svg>
            <span>
              Signalkaskade: hvert ledd slår det neste på (pilspiss og +) eller av (tverrstrek og ⊣)
            </span>
          </li>
          <li>
            <svg class="mk-key" viewBox="0 0 {W} 26" aria-hidden="true">
              <path class="mk-key-track" d="M 2 {MID} H {W - 2}" />
              {#each [{ x: 24, label: 'a', active: true, p: true }, { x: 60, label: 'b', active: false, p: false }] as t (t.label)}
                <g
                  class="mk-cascade-token"
                  class:mk-active={t.active}
                  transform="translate({t.x} {MID}) scale({TOKEN})"
                >
                  <circle r={CASCADE.token} />
                  <text y="0.5" text-anchor="middle" dominant-baseline="central">{t.label}</text>
                  {#if t.p}
                    <g
                      class="mk-cascade-phospho"
                      transform="translate({CASCADE.token * 0.82} {-CASCADE.token * 0.82})"
                    >
                      <circle r={CASCADE.phospho} />
                      <text y="0.4" text-anchor="middle" dominant-baseline="central">P</text>
                    </g>
                  {/if}
                </g>
              {/each}
            </svg>
            <span>
              Formen enzymet får fra kaskaden (a eller b). Hel ring: aktiv. Stiplet: inaktiv. Lite
              P: fosforylert.
            </span>
          </li>
          <li>
            <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
              <g class="mk-edge mk-irreversible"><MapArrow {...irreversible} step={STEP} /></g>
              <rect class="complex" x="14" y={MID - 7} width="42" height="14" rx="7" />
              <path
                class="complex-divider"
                d="M 28 {MID - 4.5} V {MID + 4.5} M 42 {MID - 4.5} V {MID + 4.5}"
              />
            </svg>
            <span>Multienzymkompleks: delenzymene side om side på sporet</span>
          </li>
          <li>
            <svg class="mk-key mk-port" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
              <line class="mk-port-dots" x1={W - 8} y1={MID} x2="4" y2={MID} style:--skip="14.2" />
              <path
                class="mk-port-chevron"
                style:transform="translate({W - 8}px, {MID}px) scale({KEY})"
                d={PORT_CHEVRON}
              />
            </svg>
            <span>
              Fører videre til en annen vei. Mellom to stiplede stasjoner: trinnet er tegnet i en
              annen vei. Med et stoffnavn på: dit går stoffet videre.
            </span>
          </li>
          <li>
            <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
              <g class="mk-edge"><MapArrow {...stationLine} step={STEP} /></g>
              <circle class="dot ghost" cx={W / 2} cy={MID} r="5.5" />
            </svg>
            <span>
              Stiplet stasjon: kopi av en stasjon som står et annet sted. Klikk for å gå dit.
            </span>
          </li>
          <li>
            <svg class="mk-key" viewBox="0 0 {W} 26" aria-hidden="true">
              <g class="mk-station mk-granule" transform="translate({W / 2} {MID})">
                <circle class="mk-station-dot" r="11" />
                <g class="mk-granule-art">
                  <path class="mk-granule-bonds" d={GRANULE_KEY.bonds} />
                  <path class="mk-granule-ends" d={GRANULE_KEY.ends} />
                  <circle class="mk-granule-core" r={GRANULE_KEY.core} />
                </g>
              </g>
            </svg>
            <span>
              Glykogenkorn: forgrenede kjeder av glukoseenheter. Sekskantene er endene, der enzymene
              setter på og spalter av.
            </span>
          </li>
          <li>
            <svg class="mk-key" viewBox="0 0 {W} 26" style:--ls={KEY} aria-hidden="true">
              <path class="membrane-key" d="M 2 {MID} H {W - 2}" />
              <g class="mk-edge mk-irreversible"><MapArrow {...throughProtein} step={STEP} /></g>
              <g class="mk-edge">
                <g class="mk-mprotein">
                  <!-- En path, ikke rect: map.css gir fargen til path-ene i tegnet. -->
                  <path
                    d="M 34 {MID - 10} H 50 a 6 6 0 0 1 6 6 V {MID + 4} a 6 6 0 0 1 -6 6 H 34
                    a 6 6 0 0 1 -6 -6 V {MID - 4} a 6 6 0 0 1 6 -6 Z"
                  />
                </g>
                <g class="mk-flow">
                  <line
                    class="mk-flow-line"
                    x1="42"
                    y1={MID + 12}
                    x2="42"
                    y2={MID - 12}
                    style="--len:24"
                  />
                  <path
                    class="mk-flow-head"
                    d={FLOW_HEAD}
                    style:transform="translate(42px, {MID - 12}px) rotate(-90deg) scale({KEY})"
                  />
                </g>
              </g>
            </svg>
            <span>
              Enzym i en membran: sporet går gjennom det. Fiolett pil: det som fraktes tvers gjennom
              (H⁺ i en protonpumpe), med antall fra nivået «reaksjon». Tallet ved halen er det som
              tas opp på den siden, tallet ved spissen det som slippes ut på den andre. De to kan
              være ulike: se trinnet.
            </span>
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
            <span>
              Nedtonet trinn, utenfor moduluken eller veien som er valgt: bare omrisset står igjen.
              Veiens egne trinn peker den veien veien går.
            </span>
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
                  <g class="mk-edge mk-double">
                    <MapArrow {...stripDouble} multiple step={STEP} />
                  </g>
                </svg>
              {/each}
            </div>
            <span>Kontrollstripe: de samme pilene på hver bakgrunnsfarge i cellen</span>
          </li>
        </ul>
      </div>
      <!--
        Hele cellen: veiene, etappene og fremhevingen (moduluke, tema). Står øverst når hele
        cellen vises (som i prototypen), ellers etter tegnene for nivået «vei» og innover.
      -->
      <div class="part far-part">
        <h3>Hele cellen: veiene</h3>
        <ul>
          <li>
            <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
              <path class="far-casing main" d="M 4 11 H 26" />
              <path class="far-line main" d="M 4 11 H 26" />
              <circle class="far-landmark" cx="34" cy="11" r="5" />
              <circle class="far-landmark-core" cx="34" cy="11" r="1.8" />
            </svg>
            Hele cellen: hver vei er én linje, og hovedlinjen er tykkest. Ringene er knutepunkter.
          </li>
          <li>
            <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
              <path class="far-hint" d="M 4 11 H 40" />
            </svg>
            Tynn, prikket strek: vei som ikke er tegnet ennå
          </li>
          <li>
            <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
              <path class="far-link-casing" d="M 5 11 H 39" />
              <path class="far-link" d="M 5 11 H 39" />
            </svg>
            Tykk, prikket strek i hovedlinjen: en etappe som ikke er en reaksjon (en transport, eller
            en ledestrek som viser hvor stoffet går)
          </li>
          <li>
            <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
              <path class="far-band" d="M 6 11 H 38" />
              <path class="far-line" d="M 6 11 H 38" />
            </svg>
            Hører til moduluken som er valgt: bånd under linjen, resten nedtonet. Med «til og med» står
            uken etter navnet når veien er fra en tidligere uke («· uke 13»).
          </li>
          {#if familyRows.length > 0}
            <li>
              <svg class="small" viewBox="0 0 44 22" aria-hidden="true">
                <path class="far-band family" d="M 6 11 H 38" />
                <path class="far-line" d="M 6 11 H 38" />
              </svg>
              Fremhevet tema (panelet «Lag»): samme bånd i temaets farge
            </li>
            <li class="families">
              <span class="families-head">Tegnet ved navnet på en sidevei sier temaet:</span>
              <ul class="family-key">
                {#each familyRows as { id, info } (id)}
                  <li>
                    <svg viewBox="-8 -8 16 16" width="18" height="18" aria-hidden="true">
                      <FamilyGlyph family={id} {info} />
                    </svg>
                    {info.name}
                  </li>
                {/each}
              </ul>
              <span class="families-note">
                Inndelingen i tema er for oversiktens skyld, ikke fra forelesningene.
              </span>
            </li>
          {/if}
        </ul>
      </div>
      {#if cell}
        <div class="part cell-part">
          <h3>Cellen: membranen på hvert zoomnivå</h3>
          {#if facts.intro}
            <p class="intro">
              <b>{facts.intro.about}.</b>
              {facts.intro.text ?? facts.intro.value}
              {@render marks(facts.intro, true)}
            </p>
          {/if}
          <ul class="cell">
            {#each membraneSteps as step (step.lod)}
              <li
                class:here={step.lod === lod}
                aria-current={step.lod === lod ? 'true' : undefined}
              >
                <svg class="cell-key" viewBox="0 0 54 22" aria-hidden="true">
                  {#if step.lod === 'far'}
                    <path class="band" d="M2 11H52" stroke-width="2.4" />
                  {:else if step.lod === 'mid'}
                    <path class="band" d="M2 11H52" stroke-width="5" />
                  {:else if step.lod === 'near'}
                    <path class="band" d="M2 11H52" stroke-width="11" />
                    <path class="core" d="M2 11H52" stroke-width="7.2" />
                  {:else}
                    <path class="core" d="M2 11H52" stroke-width="18" />
                    {#each LIPID_X as x (x)}
                      <path
                        class="tail"
                        d="M{x - 1.5} 5V10M{x + 1.5} 5L{x + 2.5} 8L{x + 1.5} 10M{x - 1.5} 17V12M{x +
                          1.5} 17L{x + 2.5} 14L{x + 1.5} 12"
                      />
                      <circle class="head" cx={x} cy="4" r="2.6" />
                      <circle class="head" cx={x} cy="18" r="2.6" />
                    {/each}
                  {/if}
                </svg>
                <span>
                  <b>{step.name}</b>
                  {#if step.lod === lod}<span class="here-mark">· du er her</span>{/if}
                  {#if step.fact}
                    <br />
                    {step.fact.text ?? step.fact.value}
                    {@render marks(step.fact)}
                  {:else if step.text}
                    <br />
                    {step.text}
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
          <h3>Cellen: les av</h3>
          <ul class="cell">
            <li>
              <svg class="cell-key" viewBox="0 0 54 22" aria-hidden="true">
                <path class="core" d="M2 11H52" stroke-width="12" />
                <rect class="protein" x="8" y="2" width="6" height="18" rx="3" />
                <rect class="protein" x="16" y="2" width="6" height="18" rx="3" />
                <rect class="protein placeholder" x="33" y="2.5" width="13" height="17" rx="5" />
              </svg>
              <span>
                Membranprotein, skjematisk. Stiplet: plassholder for noe en vei skal tegne selv.
              </span>
            </li>
            {#if facts.keys.ribosome}
              <li>
                <svg class="cell-key" viewBox="0 0 54 22" aria-hidden="true">
                  <path class="band" d="M4 18H50" stroke-width="4" />
                  {#each [16, 38] as x (x)}
                    <circle class="ribo-big" cx={x} cy="11.5" r="4.6" />
                    <circle class="ribo-small" cx={x} cy="5.4" r="3" />
                  {/each}
                </svg>
                <span>
                  {facts.keys.ribosome.text ?? facts.keys.ribosome.value}
                  {@render marks(facts.keys.ribosome)}
                </span>
              </li>
            {/if}
            {#if facts.keys.pore}
              <li>
                <svg class="cell-key" viewBox="0 0 54 22" aria-hidden="true">
                  <path class="band" d="M2 7H17M37 7H52M2 15H17M37 15H52" stroke-width="3" />
                  <path
                    class="band"
                    d="M17 7A4 4 0 0 1 17 15M37 7A4 4 0 0 0 37 15"
                    stroke-width="3"
                  />
                  <rect class="pore" x="19.5" y="3.5" width="4" height="15" rx="2" />
                  <rect class="pore" x="30.5" y="3.5" width="4" height="15" rx="2" />
                </svg>
                <span>
                  {facts.keys.pore.text ?? facts.keys.pore.value}
                  {@render marks(facts.keys.pore)}
                </span>
              </li>
            {/if}
            <li>
              <svg class="cell-key" viewBox="0 0 54 22" aria-hidden="true">
                <circle class="lysosome" cx="14" cy="11" r="8.5" />
                <ellipse class="inclusion" cx="11" cy="9" rx="3" ry="2" />
                <ellipse class="inclusion" cx="16.5" cy="13" rx="2.4" ry="1.7" />
                <ellipse class="inclusion" cx="13" cy="15" rx="1.4" ry="1" />
                <circle class="peroxisome" cx="40" cy="11" r="8.5" />
                {#each [[36, 9], [40, 7], [44, 10], [38, 13], [42, 14], [40.5, 10.5], [35.5, 12.5], [44, 13.5]] as [x, y] (`${x} ${y}`)}
                  <circle class="grain" cx={x} cy={y} r="0.8" />
                {/each}
              </svg>
              <span>
                Lysosom: tegnet med grove, tette klumper. Peroksisom: tegnet med fint, jevnt korn.
                Begge har navn på kartet.
              </span>
            </li>
          </ul>
          {#if facts.notes.length > 0 || facts.sizes.length > 0}
            <div class="notes">
              {#each facts.notes as fact (fact.id)}
                <p>
                  <b>{fact.about}.</b>
                  {fact.text ?? fact.value}
                  <!-- som størrelsene: hvert avsnitt viser selv om det er forelest -->
                  {@render marks(fact, true)}
                </p>
              {/each}
              {#if facts.sizes.length > 0}
                <div class="facts">
                  <p>
                    Virkelige størrelser
                    {#if sizesAlike}{@render marks(facts.sizes[0], true)}{/if}
                  </p>
                  <dl>
                    {#each facts.sizes as fact (fact.id)}
                      <dt>
                        {fact.about}
                        {#if !sizesAlike}{@render marks(fact, true)}{/if}
                      </dt>
                      <dd>{fact.value ?? fact.text}</dd>
                    {/each}
                  </dl>
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .legend {
    display: flex;
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: var(--space-1-5);
    max-width: min(19.5rem, calc(100vw - 5.5rem));
  }

  /* Inne i panelet «Tegn»: panelet har rammen og rullingen. */
  .legend.embedded {
    max-width: none;
  }

  .embedded .sheet {
    max-height: none;
    padding: 0;
    overflow: visible;
    border: 0;
    background: none;
    box-shadow: none;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .embedded li svg.mk-key {
    --mk-halo: var(--paper-solid);
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1-5) var(--space-3);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-2);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .toggle:hover {
    background: var(--surface-2);
  }

  .sheet {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    /* --legend-room: høyden som er fri under knapperaden øverst (settes av MapView). */
    max-height: min(30rem, 62vh, var(--legend-room, 100vh));
    padding: var(--space-2) var(--space-3);
    overflow-y: auto;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    /*
     * Listen er lengre enn ruten på en lav skjerm og rulles. En skygge langs kanten viser
     * at det står mer over eller under: de to første lagene følger innholdet og dekker
     * skyggen når man har rullet helt til enden.
     */
    background:
      linear-gradient(var(--surface) 40%, transparent) top / 100% 1.6rem no-repeat local,
      linear-gradient(transparent, var(--surface) 60%) bottom / 100% 1.6rem no-repeat local,
      linear-gradient(var(--c-scroll-shade), transparent) top / 100% 0.6rem no-repeat scroll,
      linear-gradient(transparent, var(--c-scroll-shade)) bottom / 100% 0.6rem no-repeat scroll,
      var(--surface);
    box-shadow: var(--shadow-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  ul {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  h3 {
    margin: var(--space-3) 0 var(--space-1-5);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .part > h3:first-child {
    margin-top: 0;
  }

  /*
   * Ved hele cellen er det cellen man ser på: da står veiene i hele cellen øverst, så
   * delen om membranen og cellen, og tegnene for de indre nivåene til slutt.
   */
  .sheet.cell-first .far-part {
    order: -2;
  }

  .sheet.cell-first .cell-part {
    order: -1;
  }

  .intro {
    margin: 0 0 var(--space-2);
    color: var(--text-muted);
  }

  .intro b {
    color: var(--text);
    font-weight: var(--weight-semibold);
  }

  .sheet .badge {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    padding: 0 0.4em;
    vertical-align: 0.05em;
  }

  /* ---------- delen om celletegningen ---------- */

  .sheet ul.cell > li {
    grid-template-columns: 54px 1fr;
    padding: var(--space-0-5) var(--space-1);
    border-radius: var(--radius-sm);
  }

  .sheet ul.cell > li.here {
    background: var(--surface-2);
  }

  .here-mark {
    color: var(--accent);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  svg.cell-key {
    display: block;
    width: 54px;
    height: 22px;
  }

  .cell-key .band {
    fill: none;
    stroke: var(--compartment-membrane);
  }

  .cell-key .core {
    fill: none;
    stroke: var(--membrane-core);
  }

  .cell-key .tail {
    fill: none;
    stroke: var(--lipid-tail);
    stroke-width: 0.7;
  }

  .cell-key .head {
    fill: var(--lipid-head);
    stroke: var(--lipid-head-edge);
    stroke-width: 0.8;
  }

  .cell-key .protein {
    fill: var(--membrane-protein);
    stroke: var(--membrane-protein-stroke);
  }

  .cell-key .protein.placeholder {
    fill-opacity: 0.45;
    stroke-dasharray: 3 2;
  }

  .cell-key .ribo-big {
    fill: var(--cell-ribosome);
  }

  .cell-key .ribo-small {
    fill: var(--cell-ribosome-small);
  }

  .cell-key .pore {
    fill: var(--cell-pore);
  }

  .cell-key .lysosome {
    fill: var(--compartment-lysosome);
    stroke: var(--compartment-membrane);
    stroke-width: 1.6;
  }

  .cell-key .peroxisome {
    fill: var(--compartment-peroxisome);
    stroke: var(--compartment-membrane);
    stroke-width: 1.6;
  }

  .cell-key .inclusion {
    fill: var(--cell-inclusion);
  }

  .cell-key .grain {
    fill: var(--cell-grain);
  }

  .membrane-key {
    fill: none;
    stroke: var(--compartment-membrane);
    stroke-width: 7;
    stroke-linecap: round;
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

  .notes {
    margin-top: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border);
    color: var(--text-muted);
  }

  .notes p {
    margin: 0 0 var(--space-1-5);
  }

  .notes > p:last-child {
    margin: 0;
  }

  .notes b {
    color: var(--text);
    font-weight: var(--weight-semibold);
  }

  .facts {
    margin: 0 0 var(--space-1-5);
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--c-surface-sunken);
  }

  .facts p {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    margin: 0 0 var(--space-1);
    color: var(--text);
    font-weight: var(--weight-semibold);
  }

  .facts dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--space-0-5) var(--space-2);
    margin: 0;
  }

  .facts dd {
    margin: 0;
    color: var(--text);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  li {
    display: grid;
    grid-template-columns: 84px 1fr;
    align-items: center;
    gap: var(--space-2);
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
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    padding: 0 0.4em;
  }

  /* Perlene står stille her: bare det valgte trinnet på kartet beveger seg. */
  li svg.mk-key :global(.mk-edge-beads) {
    animation: none;
  }

  .sign {
    font-size: var(--fs-base);
    font-weight: var(--weight-semibold);
    line-height: 1;
    color: var(--line);
  }

  .strip {
    grid-template-columns: 1fr;
    gap: var(--space-1);
    margin-top: var(--space-1);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border);
    color: var(--text-muted);
  }

  .swatches {
    display: flex;
    gap: var(--space-1);
  }

  .swatches svg.mk-key {
    width: 48px;
    height: 50px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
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

  .dot.ghost {
    fill: var(--surface);
    stroke: var(--ghost);
    stroke-dasharray: 3 2.5;
  }

  .mk-key-track {
    fill: none;
    stroke: var(--line);
    stroke-width: 3;
    opacity: 0.35;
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
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    fill: var(--structure-o);
  }

  .lit {
    fill: var(--structure-highlight);
    opacity: 0.38;
  }

  /* Mestringsfargen (far.css og map.css): først i listen når den er på. */
  .mastery-part {
    order: -3;
  }

  .m-line {
    fill: none;
    stroke-width: 3;
  }

  .m-none {
    stroke: var(--mastery-0);
    stroke-dasharray: 8 4.7;
  }

  .m-done {
    stroke: var(--mastery-4);
    stroke-width: 5.2;
    stroke-linecap: round;
  }

  .m-loose {
    stroke-opacity: 0.45;
  }

  .m-badge {
    justify-self: center;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .m-clock {
    color: var(--mastery-due);
  }

  .m-ring {
    fill: none;
    stroke: var(--mastery-due);
    stroke-width: 1.6;
    stroke-dasharray: 2.4 2;
  }

  .m-step {
    fill: var(--irreversible);
  }

  /* Nivået «celle» (far.css): linjen, kanten, antydningen, båndet og landemerket. */
  .far-line,
  .far-casing,
  .far-hint,
  .far-band,
  .far-link,
  .far-link-casing {
    fill: none;
    stroke-linecap: round;
  }

  .far-line {
    stroke: var(--ink);
    stroke-width: 2.1;
  }

  .far-line.main {
    stroke-width: 4.4;
  }

  .far-casing.main {
    stroke: var(--route-casing);
    stroke-width: 8;
  }

  .far-hint {
    /* Litt kraftigere enn på kartet (1,6 px), så prikkene synes i den lille nøkkelen. */
    stroke: var(--ink-soft);
    stroke-width: 2.4;
    stroke-dasharray: 0.1 4.6;
  }

  .far-link {
    stroke: var(--ink);
    stroke-width: 3.4;
    stroke-dasharray: 0.1 7;
  }

  .far-link-casing {
    stroke: var(--route-casing);
    stroke-width: 7;
  }

  .far-band {
    stroke: var(--week);
    stroke-opacity: 0.26;
    stroke-width: 13;
  }

  .far-band.family {
    stroke: var(--fam-lipid);
    stroke-opacity: 0.3;
  }

  .families {
    display: block;
  }

  .family-key {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-1) var(--space-3);
    margin: var(--space-1) 0;
    padding: 0;
    list-style: none;
  }

  .family-key li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .family-key svg {
    flex: none;
    overflow: visible;
    --mk-halo: var(--paper-solid);
  }

  .families-note {
    display: block;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .far-landmark {
    fill: var(--station-fill);
    stroke: var(--station-stroke);
    stroke-width: 2.2;
  }

  .far-landmark-core {
    fill: var(--station-stroke);
  }
</style>
