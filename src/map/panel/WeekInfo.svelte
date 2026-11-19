<!--
  «Moduluke» i detaljpanelet for en vei eller et trinn: hvilken moduluke det hører til,
  hvilken forelesning det er regnet ut fra, og forbeholdene som følger med (notatet fra en
  overstyring, kryssreferanser til andre uker, støtteuker).

  Moduluke er ukenummeret i blokken. Kalenderuker vises aldri.

  Props
    graph: Graph            til temaet for uken (content/module-weeks.yaml)
    weeks: Weeks            regnet ut i src/derive/moduleWeeks.ts
    support: number[]       støtteukene som markerer et trinn uten at det er forelest der
    inherited: boolean      et trinn: «også»-ukene kommer fra veien trinnet står i
-->
<script lang="ts">
  import type { Weeks } from '../../derive/moduleWeeks'
  import type { Graph } from '../../model/graph'
  import { WEEK_UI } from '../nb'
  import { weeksLabel } from '../week'

  interface Props {
    graph: Graph
    weeks: Weeks
    support?: readonly number[]
    inherited?: boolean
  }

  let { graph, weeks, support = [], inherited = false }: Props = $props()

  const theme = $derived(
    weeks.primary === null ? undefined : graph.moduleWeeks.get(weeks.primary)?.title,
  )
  /** Forelesningene fra hoveduken: det er dem uken er regnet ut fra. */
  const sources = $derived(weeks.sources.filter((source) => source.moduleWeek === weeks.primary))
  const basis = $derived(
    weeks.basis === 'steps'
      ? WEEK_UI.basisSteps
      : weeks.basis === 'enzyme'
        ? WEEK_UI.basisEnzyme
        : weeks.basis === 'override'
          ? inherited
            ? WEEK_UI.basisInherited
            : WEEK_UI.basisOverride
          : null,
  )

  /** Kryssreferansene som ikke markeres: en støtteuke trinnet viser til, markeres og står for seg. */
  const crossReferences = $derived(weeks.cited.filter((week) => !support.includes(week)))

  // Vanlig mellomrom som verdi: malen ville ellers fjernet det mellom to tagger.
  const SPACE = ' '

  /** «Forelesning «Glykolyse», moduluke 13»: det korte navnet, uten punktum til slutt. */
  function nameOf(source: (typeof sources)[number]): string {
    return (source.short ?? source.citation).trim().replace(/[.\s]+$/, '')
  }
</script>

<section class="dp-week" aria-label={WEEK_UI.heading}>
  <h3>{WEEK_UI.heading}</h3>
  {#if weeks.primary === null}
    <p class="dp-muted">{WEEK_UI.unknown}</p>
  {:else}
    <p>
      <strong>{WEEK_UI.week(weeks.primary)}</strong>{#if theme}<span class="dp-muted">
          {SPACE}· {theme}
        </span>{/if}{#if weeks.also.length > 0}<span>
          , {WEEK_UI.also(weeksLabel(weeks.also))}
        </span>{/if}
    </p>
    {#if sources.length > 0}
      <p class="dp-small dp-muted">
        {sources.length === 1 ? WEEK_UI.source : WEEK_UI.sourcesPlural}:
        {sources.map(nameOf).join('; ')}.
      </p>
    {/if}
    {#if basis}<p class="dp-small dp-muted">{basis}</p>{/if}
    {#if weeks.note}<p class="dp-small">{weeks.note}</p>{/if}
    {#if crossReferences.length > 0}
      <p class="dp-small dp-muted">{WEEK_UI.cited(weeksLabel(crossReferences))}</p>
    {/if}
    {#if support.length > 0}
      <p class="dp-small dp-muted">{WEEK_UI.support(weeksLabel(support))}</p>
    {/if}
  {/if}
</section>
