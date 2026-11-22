<!--
  Lekeplass: Michaelis–Menten-kurven og Lineweaver–Burk-plottet side om side, styrt med
  glidebrytere. Viser hva en hemmer eller aktivator gjør med begge grafene, og hvordan et
  allosterisk enzym (sigmoid kurve) skiller seg fra Michaelis–Menten-kinetikk.

  Regningen ligger i src/kinetics/math.ts. Forklaringene hentes fra innholdet:
  content/kinetics/modifiers.yaml og begrepskortene i content/concepts/. Her står bare
  navn på brytere og akser.

  Michaelis–Menten-grafen har faste akser, slik at kurven flytter seg når en bryter
  flyttes. Lineweaver–Burk-plottet må skalere seg selv, fordi skjæringspunktene ellers
  havner utenfor.

  Tallene for Vmax, Km og skjæringspunktene står på en linje over hver graf og i
  tabellen under. Inne i grafen står bare navnene, så tekst og kurver ikke kolliderer.

  Smal skjerm: grafene står øverst og blir stående mens man drar i bryterne under. Det
  vises én graf om gangen, med en velger for Michaelis–Menten eller Lineweaver–Burk.
-->
<script lang="ts">
  import { fullName } from '../../model/names'
  import type { Source } from '../../model/schema'
  import { capitalize, formatNumber, roundTo } from '../format'
  import type { KineticsContent } from '../load'
  import {
    apparentParams,
    effectOf,
    hillRate,
    lineweaverBurk,
    mmRate,
    type MmParams,
  } from '../math'
  import {
    type Axis,
    clippedLine,
    clipToAxis,
    type Guide,
    type PlotSpec,
    sampleCurve,
    type Series,
  } from '../plot'
  import type { Effect } from '../schema'
  import Plot from './Plot.svelte'
  import SourceLine from './SourceLine.svelte'

  interface Props {
    content: KineticsContent
    sources: ReadonlyMap<string, Source>
  }

  let { content, sources }: Props = $props()

  const CONC_UNIT = 'mM'
  const RATE_UNIT = 'µM/min'
  /** Substratkonsentrasjonene «målepunktene» tegnes ved. */
  const SAMPLE_S = [2.5, 5, 10, 20, 30, 40, 50, 60]
  /** Færre punkter i Lineweaver–Burk-plottet, der høye konsentrasjoner klumper seg ved null. */
  const LB_SAMPLE_S = [2.5, 5, 10, 20, 60]

  let mode = $state<'modifier' | 'allosteric'>('modifier')
  /** Grafen som vises på smal skjerm, der det bare er plass til én om gangen. */
  let shownPlot = $state<'mm' | 'lb'>('mm')
  /** Smal skjerm: grafene tegnes lavere. Samme grense som i stilen under. */
  let narrow = $state(false)

  $effect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 47.99rem)')
    const update = (): void => {
      narrow = query.matches
    }
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  })

  let vmax = $state(120)
  let km = $state(5)
  let modifierId = $state('none')
  /** Hvor mye hemmer eller aktivator: [I]/Ki. 0 = ingen. */
  let strength = $state(2)

  let k05 = $state(10)
  let hill = $state(2.5)

  const modifier = $derived(content.modifiers.find((candidate) => candidate.id === modifierId))
  const base: MmParams = $derived({ vmax, km })
  const apparent: MmParams = $derived(
    modifier ? apparentParams(base, modifier.model, 1 + strength) : base,
  )
  const active = $derived(modifier !== undefined && strength > 0)

  /* ----- akser ----- */

  /** Minste «pene» trinn (1, 2 eller 5 ganger en tierpotens) som gir høyst `maxSteps` ruter. */
  function niceStep(extent: number, maxSteps: number): number {
    const raw = extent / maxSteps
    const power = Math.pow(10, Math.floor(Math.log10(raw)))
    const candidate = [1, 2, 5, 10].find((multiple) => multiple * power >= raw - 1e-12) ?? 10
    return roundTo(candidate * power, 9)
  }

  const mmX: Axis = { label: '[S]', unit: CONC_UNIT, min: 0, max: 60, major: 10, subdivisions: 2 }
  const mmY: Axis = { label: 'v₀', unit: RATE_UNIT, min: 0, max: 200, major: 50, subdivisions: 5 }

  function lbAxes(lines: readonly MmParams[], reference: MmParams): { x: Axis; y: Axis } {
    const negative = Math.max(...lines.map((line) => 1 / line.km)) * 1.25
    const positive = 2 / reference.km
    const stepX = niceStep(negative + positive, 8)
    const x: Axis = {
      label: '1/[S]',
      unit: `${CONC_UNIT}⁻¹`,
      min: roundTo(-Math.ceil(negative / stepX - 1e-9) * stepX, 9),
      max: roundTo(Math.ceil(positive / stepX - 1e-9) * stepX, 9),
      major: stepX,
      subdivisions: 2,
    }
    const top = Math.max(
      ...lines.map((line) => {
        const { slope, yIntercept } = lineweaverBurk(line)
        return slope * x.max + yIntercept
      }),
    )
    const stepY = niceStep(top, 6)
    const y: Axis = {
      label: '1/v₀',
      unit: 'min/µM',
      min: 0,
      max: roundTo(Math.ceil(top / stepY - 1e-9) * stepY, 9),
      major: stepY,
      subdivisions: 2,
    }
    return { x, y }
  }

  /* ----- hemmer eller aktivator ----- */

  const modifiedLabel = $derived(modifier ? `Med ${modifier.name.nb}` : '')

  function mmSeries(id: string, label: string, color: 1 | 2, params: MmParams): Series {
    return {
      id,
      label,
      color,
      marker: color === 1 ? 'circle' : 'square',
      dashed: false,
      path: sampleCurve((s) => mmRate(params, s), 0, mmX.max),
      points: SAMPLE_S.map((s) => ({ x: s, y: mmRate(params, s) })),
    }
  }

  function lbSeries(
    id: string,
    label: string,
    color: 1 | 2,
    params: MmParams,
    axes: { x: Axis; y: Axis },
  ): Series {
    const { slope, yIntercept } = lineweaverBurk(params)
    return {
      id,
      label,
      color,
      marker: color === 1 ? 'circle' : 'square',
      dashed: false,
      path: clippedLine(slope, yIntercept, axes.x, axes.y),
      points: LB_SAMPLE_S.map((s) => ({ x: 1 / s, y: slope / s + yIntercept })).filter(
        (point) => point.x <= axes.x.max && point.y <= axes.y.max,
      ),
    }
  }

  const mmPlot: PlotSpec = $derived.by(() => {
    const shown = active ? apparent : base
    const guides: Guide[] = [
      { kind: 'horizontal', y: shown.vmax, label: 'Vmax' },
      { kind: 'vertical', x: shown.km, label: 'Km' },
    ]
    return {
      kind: 'michaelis-menten',
      description: 'Michaelis–Menten-kurve: starthastighet mot substratkonsentrasjon.',
      x: mmX,
      y: mmY,
      series: active
        ? [mmSeries('base', 'Uten', 1, base), mmSeries('modified', modifiedLabel, 2, apparent)]
        : [mmSeries('base', 'Uten hemmer eller aktivator', 1, base)],
      guides: guides.filter((guide) => (guide.y ?? 0) <= mmY.max && (guide.x ?? 0) <= mmX.max),
      references: [],
    }
  })

  const lbPlot: PlotSpec = $derived.by(() => {
    const lines = active ? [base, apparent] : [base]
    const axes = lbAxes(lines, base)
    const shown = active ? apparent : base
    const { xIntercept, yIntercept } = lineweaverBurk(shown)
    return {
      kind: 'lineweaver-burk',
      description: 'Lineweaver–Burk-plott: 1/v₀ mot 1/[S].',
      x: axes.x,
      y: axes.y,
      series: active
        ? [
            lbSeries('base', 'Uten', 1, base, axes),
            lbSeries('modified', modifiedLabel, 2, apparent, axes),
          ]
        : [lbSeries('base', 'Uten hemmer eller aktivator', 1, base, axes)],
      guides: [
        { kind: 'point', x: 0, y: yIntercept, label: '1/Vmax' },
        { kind: 'point', x: xIntercept, y: 0, label: '−1/Km' },
      ],
      references: [],
    }
  })

  /** Tallene som hører til hjelpelinjene i grafene, for kurven som er merket. */
  const mmValues = $derived.by(() => {
    const shown = active ? apparent : base
    return [
      `Vmax = ${formatNumber(shown.vmax)} ${RATE_UNIT}`,
      `Km = ${formatNumber(shown.km)} ${CONC_UNIT}`,
    ]
  })
  const lbValues = $derived.by(() => {
    const { xIntercept, yIntercept } = lineweaverBurk(active ? apparent : base)
    return [
      `1/Vmax = ${formatNumber(yIntercept)} min/µM`,
      `−1/Km = ${formatNumber(xIntercept)} ${CONC_UNIT}⁻¹`,
    ]
  })
  const valuesFor = $derived(active && modifier ? `Med ${modifier.name.nb}: ` : '')

  const EFFECT_TEXT: Record<Effect, string> = {
    increases: 'øker',
    decreases: 'synker',
    unchanged: 'uendret',
  }

  /** Skjæringspunktene beskrives etter hvor de ligger, ikke som tall som øker eller synker. */
  const Y_INTERCEPT_TEXT: Record<Effect, string> = {
    increases: 'høyere opp',
    decreases: 'lavere',
    unchanged: 'uendret',
  }
  const X_INTERCEPT_TEXT: Record<Effect, string> = {
    increases: 'lenger fra null',
    decreases: 'nærmere null',
    unchanged: 'uendret',
  }
  const SLOPE_TEXT: Record<Effect, string> = {
    increases: 'brattere',
    decreases: 'slakere',
    unchanged: 'uendret',
  }

  const rows = $derived.by(() => {
    const lb0 = lineweaverBurk(base)
    const lb1 = lineweaverBurk(apparent)
    return [
      { label: 'Km', unit: CONC_UNIT, before: base.km, after: apparent.km, words: EFFECT_TEXT },
      {
        label: 'Vmax',
        unit: RATE_UNIT,
        before: base.vmax,
        after: apparent.vmax,
        words: EFFECT_TEXT,
      },
      {
        label: 'Skjæring med y-aksen (1/Vmax)',
        unit: 'min/µM',
        before: lb0.yIntercept,
        after: lb1.yIntercept,
        words: Y_INTERCEPT_TEXT,
      },
      {
        label: 'Skjæring med x-aksen (−1/Km)',
        unit: `${CONC_UNIT}⁻¹`,
        before: lb0.xIntercept,
        after: lb1.xIntercept,
        words: X_INTERCEPT_TEXT,
      },
      {
        label: 'Stigningstall (Km/Vmax)',
        unit: '',
        before: lb0.slope,
        after: lb1.slope,
        words: SLOPE_TEXT,
      },
    ].map((row) => {
      const effect = effectOf(Math.abs(row.before), Math.abs(row.after))
      return { ...row, effect, text: row.words[effect] }
    })
  })

  /* ----- allosterisk enzym ----- */

  const cooperativity = $derived(hill > 1.001 ? 'positive' : hill < 0.999 ? 'negative' : 'none')

  const concept = (id: string) => content.concepts.find((candidate) => candidate.id === id)
  const allostericConcepts = $derived(
    [
      concept('concept-sigmoid-kinetics'),
      concept('concept-k05'),
      cooperativity === 'positive' ? concept('concept-positive-cooperativity') : undefined,
      cooperativity === 'negative' ? concept('concept-negative-cooperativity') : undefined,
    ].filter((entry) => entry !== undefined),
  )

  const hillLabel = $derived(`Allosterisk enzym (n = ${formatNumber(hill, 2)})`)

  const sigmoidPlot: PlotSpec = $derived.by(() => {
    const hyperbola: MmParams = { vmax, km: k05 }
    return {
      kind: 'michaelis-menten',
      description: 'Sigmoid kurve for et allosterisk enzym sammen med en Michaelis–Menten-kurve.',
      x: mmX,
      y: mmY,
      series: [
        {
          id: 'hyperbola',
          label: 'Michaelis–Menten (n = 1)',
          color: 1,
          marker: 'none',
          dashed: true,
          path: sampleCurve((s) => mmRate(hyperbola, s), 0, mmX.max),
          points: [],
        },
        {
          id: 'sigmoid',
          label: hillLabel,
          color: 2,
          marker: 'none',
          dashed: false,
          path: sampleCurve((s) => hillRate({ vmax, k05, n: hill }, s), 0, mmX.max, 240),
          points: [],
        },
      ],
      guides: [
        { kind: 'horizontal', y: vmax / 2, label: '½ Vmax' },
        { kind: 'vertical', x: k05, label: 'K₀,₅' },
      ],
      references: [],
    }
  })

  const sigmoidLbPlot: PlotSpec = $derived.by(() => {
    const hyperbola: MmParams = { vmax, km: k05 }
    const xMax = 2 / k05
    const stepX = niceStep(xMax, 6)
    const x: Axis = {
      label: '1/[S]',
      unit: `${CONC_UNIT}⁻¹`,
      min: 0,
      max: roundTo(Math.ceil(xMax / stepX - 1e-9) * stepX, 9),
      major: stepX,
      subdivisions: 2,
    }
    const { slope, yIntercept } = lineweaverBurk(hyperbola)
    const top = (slope * x.max + yIntercept) * 1.6
    const stepY = niceStep(top, 6)
    const y: Axis = {
      label: '1/v₀',
      unit: 'min/µM',
      min: 0,
      max: roundTo(Math.ceil(top / stepY - 1e-9) * stepY, 9),
      major: stepY,
      subdivisions: 2,
    }
    const inverse = (inverseS: number): number =>
      inverseS <= 0 ? 1 / vmax : 1 / hillRate({ vmax, k05, n: hill }, 1 / inverseS)
    return {
      kind: 'lineweaver-burk',
      description:
        'Lineweaver–Burk-plott for et allosterisk enzym. Kurven er krum, ikke en rett linje.',
      x,
      y,
      series: [
        {
          id: 'hyperbola',
          label: 'Michaelis–Menten (n = 1)',
          color: 1,
          marker: 'none',
          dashed: true,
          path: clippedLine(slope, yIntercept, x, y),
          points: [],
        },
        {
          id: 'sigmoid',
          label: hillLabel,
          color: 2,
          marker: 'none',
          dashed: false,
          path: clipToAxis(
            Array.from({ length: 161 }, (_, i) => {
              const inverseS = (x.max * i) / 160
              return { x: inverseS, y: inverse(inverseS) }
            }),
            y,
          ),
          points: [],
        },
      ],
      guides: [],
      references: [],
    }
  })
</script>

{#snippet slider(
  id: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  shown: string,
  set: (value: number) => void,
)}
  <div class="slider">
    <label for={id}>{label}</label>
    <output for={id}>{shown}</output>
    <input
      {id}
      type="range"
      {min}
      {max}
      {step}
      {value}
      oninput={(event) => set(Number(event.currentTarget.value))}
    />
  </div>
{/snippet}

<!-- Smal skjerm viser én graf om gangen. Velgeren står i stedet for overskriftene. -->
{#snippet plotSwitch(first: string)}
  <div class="plot-switch" role="group" aria-label="Graf som vises">
    <button type="button" aria-pressed={shownPlot === 'mm'} onclick={() => (shownPlot = 'mm')}>
      {first}
    </button>
    <button type="button" aria-pressed={shownPlot === 'lb'} onclick={() => (shownPlot = 'lb')}>
      Lineweaver–Burk
    </button>
  </div>
{/snippet}

<section class="playground" aria-label="Lekeplass">
  <div class="mode" role="radiogroup" aria-label="Hva lekeplassen viser">
    <label class="mode-option">
      <input type="radio" name="playground-mode" value="modifier" bind:group={mode} />
      <span>Hemmer og aktivator</span>
    </label>
    <label class="mode-option">
      <input type="radio" name="playground-mode" value="allosteric" bind:group={mode} />
      <span>Allosterisk enzym (sigmoid)</span>
    </label>
  </div>

  {#if mode === 'modifier'}
    <div class="panel">
      <div class="controls">
        {@render slider(
          'pg-vmax',
          'Vmax',
          vmax,
          20,
          200,
          10,
          `${formatNumber(vmax)} ${RATE_UNIT}`,
          (value) => (vmax = value),
        )}
        {@render slider(
          'pg-km',
          'Km',
          km,
          1,
          20,
          0.5,
          `${formatNumber(km)} ${CONC_UNIT}`,
          (value) => (km = value),
        )}

        <fieldset class="choices">
          <legend>Hemmer eller aktivator</legend>
          <label class="choice">
            <input type="radio" name="pg-modifier" value="none" bind:group={modifierId} />
            <span>Ingen</span>
          </label>
          {#each content.modifiers as candidate (candidate.id)}
            <label class="choice">
              <input type="radio" name="pg-modifier" value={candidate.id} bind:group={modifierId} />
              <span>
                {capitalize(candidate.name.nb)}
                {#if candidate.origin === 'extra'}
                  <span class="badge badge-addition">Ikke fra forelesning</span>
                {/if}
              </span>
            </label>
          {/each}
        </fieldset>

        {#if modifier}
          {@render slider(
            'pg-strength',
            modifier.role === 'activator' ? 'Mengde aktivator' : 'Mengde hemmer',
            strength,
            0,
            5,
            0.25,
            modifier.role === 'activator'
              ? `[A] = ${formatNumber(strength)} · Ka`
              : `[I] = ${formatNumber(strength)} · Ki`,
            (value) => (strength = value),
          )}
          <p class="fineprint">
            Konsentrasjonen er oppgitt i forhold til stoffets bindingskonstant ({modifier.role ===
            'activator'
              ? 'Ka'
              : 'Ki'}). Bindingskonstanten er ikke fra forelesningen.
          </p>
        {/if}
      </div>

      <div class="plots" class:show-lb={shownPlot === 'lb'}>
        {@render plotSwitch('Michaelis–Menten')}
        <div class="plot-block mm">
          <h3>Michaelis–Menten</h3>
          <p class="values">{valuesFor}{mmValues.join(' · ')}</p>
          <Plot spec={mmPlot} showGuides readout compact={narrow} />
        </div>
        <div class="plot-block lb">
          <h3>Lineweaver–Burk</h3>
          <p class="values">{valuesFor}{lbValues.join(' · ')}</p>
          <Plot spec={lbPlot} showGuides compact={narrow} />
        </div>
      </div>
    </div>

    <div class="below">
      <div class="table-wrap">
        <table class="readouts">
          <caption>Avlesninger</caption>
          <thead>
            <tr>
              <th scope="col">Størrelse</th>
              <th scope="col">Uten</th>
              {#if active}
                <th scope="col">Med</th>
                <th scope="col">Endring</th>
              {/if}
            </tr>
          </thead>
          <tbody>
            {#each rows as row (row.label)}
              <tr>
                <th scope="row">{row.label}</th>
                <td>{formatNumber(row.before)} {row.unit}</td>
                {#if active}
                  <td>{formatNumber(row.after)} {row.unit}</td>
                  <td class="effect effect-{row.effect}">{row.text}</td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      {#if modifier}
        <div class="explain">
          <h3>{capitalize(fullName(modifier.name))}</h3>
          <dl>
            <dt>Binder</dt>
            <dd>{modifier.bindingSite}</dd>
            <dt>Km og Vmax</dt>
            <dd>Km {EFFECT_TEXT[modifier.km]}, Vmax {EFFECT_TEXT[modifier.vmax]}.</dd>
            <dt>I Lineweaver–Burk</dt>
            <dd>{modifier.plotSignature}</dd>
          </dl>
          <SourceLine
            {sources}
            refs={modifier.review.sources}
            status={modifier.review.status}
            note={modifier.review.note}
          />
        </div>
      {:else}
        <div class="explain">
          <h3>Uten hemmer eller aktivator</h3>
          <p>
            Velg en type til venstre for å se hvordan begge grafene endrer seg. Flytt Vmax og Km for
            å se hva de to størrelsene gjør med kurven og med skjæringspunktene.
          </p>
        </div>
      {/if}
    </div>
  {:else}
    <div class="panel">
      <div class="controls">
        {@render slider(
          'pg-avmax',
          'Vmax',
          vmax,
          20,
          200,
          10,
          `${formatNumber(vmax)} ${RATE_UNIT}`,
          (value) => (vmax = value),
        )}
        {@render slider(
          'pg-k05',
          'K₀,₅',
          k05,
          1,
          20,
          0.5,
          `${formatNumber(k05)} ${CONC_UNIT}`,
          (value) => (k05 = value),
        )}
        {@render slider(
          'pg-hill',
          'Hill-koeffisient (n)',
          hill,
          0.5,
          4,
          0.1,
          formatNumber(hill, 2),
          (value) => (hill = value),
        )}
        <p class="fineprint">
          {#if cooperativity === 'positive'}
            n over 1: positiv kooperativitet, S-formet kurve.
          {:else if cooperativity === 'negative'}
            n under 1: negativ kooperativitet.
          {:else}
            n = 1: ingen kooperativitet. Kurven er en hyperbel, som ved Michaelis–Menten.
          {/if}
          Hill-koeffisienten er ikke fra forelesningen. Her styrer den bare hvor S-formet kurven er.
        </p>
      </div>

      <div class="plots" class:show-lb={shownPlot === 'lb'}>
        {@render plotSwitch('Hastighet mot [S]')}
        <div class="plot-block mm">
          <h3>Hastighet mot substratkonsentrasjon</h3>
          <p class="values">
            ½ Vmax = {formatNumber(vmax / 2)}
            {RATE_UNIT} · K₀,₅ = {formatNumber(k05)}
            {CONC_UNIT}
          </p>
          <Plot spec={sigmoidPlot} showGuides readout compact={narrow} />
        </div>
        <div class="plot-block lb">
          <h3>Lineweaver–Burk</h3>
          <Plot spec={sigmoidLbPlot} compact={narrow} />
          <p class="fineprint">
            For et allosterisk enzym blir plottet en krum kurve. Skjæringspunktene kan da ikke
            brukes til å finne en Km.
          </p>
        </div>
      </div>
    </div>

    <div class="below concepts">
      {#each allostericConcepts as entry (entry.id)}
        <div class="explain">
          <h3>{capitalize(fullName(entry.term))}</h3>
          <p>{entry.definition}</p>
          {#if entry.lectureNote}
            <p class="note">{entry.lectureNote}</p>
          {/if}
          <SourceLine {sources} refs={entry.review.sources} status={entry.review.status} />
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .playground {
    display: grid;
    gap: var(--space-4);
  }

  h3 {
    margin: 0 0 var(--space-1-5);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  /* ---------- modusvelger ---------- */

  .mode {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--space-1-5);
  }

  .mode-option {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    padding: var(--space-1-5) var(--space-3);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .mode-option:has(input:checked) {
    border-color: var(--accent);
    box-shadow: inset 0 -3px 0 var(--accent);
  }

  /* ---------- brytere og grafer ---------- */

  .panel {
    display: grid;
    gap: var(--space-4);
    align-items: start;
    /* Grafene måler bredden sin selv. Uten dette kunne de presse siden bredere enn skjermen. */
    min-width: 0;
  }

  @media (min-width: 64rem) {
    .panel {
      grid-template-columns: 16.5rem minmax(0, 1fr);
    }
  }

  .controls {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-4);
    background: var(--c-surface);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-1);
  }

  .slider {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--space-0-5) var(--space-2);
    align-items: baseline;
  }

  .slider label {
    font-weight: var(--weight-semibold);
  }

  .slider output {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .slider input {
    grid-column: 1 / -1;
    width: 100%;
    margin: 0;
    accent-color: var(--accent);
  }

  .choices {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .choices legend {
    padding: 0;
    margin-bottom: var(--space-1);
    font-weight: var(--weight-semibold);
  }

  .choice {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    cursor: pointer;
  }

  .choice .badge {
    margin-left: var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .fineprint {
    margin: 0;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  .plot-block .fineprint {
    margin-top: var(--space-1-5);
  }

  .plots {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
  }

  @media (min-width: 48rem) {
    .plots {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .plot-block {
    min-width: 0;
  }

  /* Tallene som hører til hjelpelinjene i grafen. */
  .values {
    margin: 0 0 var(--space-1-5);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }

  .plot-switch {
    display: none;
  }

  /*
   * Smal skjerm: grafene først, én om gangen. Uten rutenett, for et element i et
   * rutenett kan ikke stå fast utenfor sin egen rute.
   */
  @media (max-width: 47.99rem) {
    .panel {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .plots {
      order: -1;
      gap: var(--space-1-5);
    }

    .plot-switch {
      display: flex;
      gap: var(--space-1);
    }

    .plot-switch button {
      flex: 1;
      min-height: 40px;
      padding: var(--space-1) var(--space-2);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      font-weight: var(--weight-semibold);
      cursor: pointer;
    }

    .plot-switch button[aria-pressed='true'] {
      border-color: var(--accent);
      box-shadow: inset 0 -3px 0 var(--accent);
    }

    .plot-block h3 {
      display: none;
    }

    .plots:not(.show-lb) .plot-block.lb,
    .plots.show-lb .plot-block.mm {
      display: none;
    }

    .values {
      margin-bottom: var(--space-1);
    }
  }

  /* Høy nok til at bryterne får plass under: grafen blir stående mens man drar i dem. */
  @media (max-width: 47.99rem) and (min-height: 36rem) {
    .plots {
      position: sticky;
      top: 0;
      z-index: 2;
      padding: var(--space-1-5) 0 var(--space-0-5);
      background: var(--bg);
      border-bottom: 1px solid var(--border);
    }
  }

  /* ---------- avlesninger og forklaring ---------- */

  .below {
    display: grid;
    gap: var(--space-4);
    align-items: start;
  }

  @media (min-width: 56rem) {
    .below {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  /* Tabellen får aldri gjøre siden bredere enn skjermen. Blir den for bred, ruller den selv. */
  .table-wrap {
    min-width: 0;
    overflow-x: auto;
  }

  .readouts {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .readouts caption {
    padding-bottom: var(--space-1-5);
    text-align: left;
    font-weight: var(--weight-semibold);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  .readouts th,
  .readouts td {
    padding: var(--space-1-5) var(--space-2);
    border: 0;
    border-bottom: 1px solid var(--c-rule);
    text-align: right;
  }

  /* Skillelinjer bare mellom rader; kolonnenavnene nedtonet (som etikettene i panelet). */
  .readouts thead th {
    color: var(--c-text-2);
  }

  @media (max-width: 40rem) {
    .readouts th,
    .readouts td {
      padding: var(--space-1) var(--space-1-5);
    }
  }

  .readouts th[scope='row'],
  .readouts thead th:first-child {
    text-align: left;
    font-weight: var(--weight-semibold);
  }

  .effect {
    white-space: nowrap;
    font-weight: var(--weight-semibold);
  }

  .effect-unchanged {
    color: var(--text-muted);
    font-weight: var(--weight-regular);
  }

  .explain {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4) var(--space-4);
    background: var(--c-surface);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-1);
  }

  .explain h3 {
    margin: 0;
  }

  .explain p {
    margin: 0;
  }

  .explain .note {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    color: var(--text-muted);
  }

  dl {
    display: grid;
    gap: var(--space-0-5);
    margin: 0;
  }

  dt {
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    color: var(--text-muted);
  }

  dd {
    margin: 0 0 var(--space-1-5);
  }
</style>
