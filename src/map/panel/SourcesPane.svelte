<!--
  Fanen «Kilder» i informasjonspanelet (design/SPEC.md 3.3): moduluken øverst (WeekInfo),
  så én sammenleggbar seksjon per enhet panelet viser (reaksjonen, enzymet, uthevingen i
  strukturformlene). Hver seksjon har utdraget «N kilder · N merknader» og statusmerket.

  Hver kilde vises med det korte navnet (`short ?? citation`), typen som ikon og tekst
  («Forelesning», «Lærebok»), moduluken og stedet i kilden (`loc`) ordrett. Fritekst tolkes
  ikke. Merknaden (`review.note`) er fritekst og holdes tilbake under selvtest.

  Brukes også som seksjon nederst i paneler uten faner (`flat`).

  Props
    graph      kildene (content/sources.yaml) og temaet for uken
    units      enhetene med kontrollstatus og kilder
    weeks      modulukene (src/derive/moduleWeeks.ts), eller utelatt
    support    støtteukene som markerer et trinn
    inherited  et trinn: «også»-ukene kommer fra veien
-->
<script lang="ts">
  import type { Weeks } from '../../derive/moduleWeeks'
  import type { Graph } from '../../model/graph'
  import type { Review, Source } from '../../model/schema'
  import Icon from '../../ui/Icon.svelte'
  import type { IconName } from '../../ui/icons'
  import { PANEL_UI, UI } from '../nb'
  import Disclosure from './Disclosure.svelte'
  import HeldText from './HeldText.svelte'
  import WeekInfo from './WeekInfo.svelte'

  interface Props {
    graph: Graph
    units: readonly { key: string; label: string; review: Review }[]
    weeks?: Weeks
    support?: readonly number[]
    inherited?: boolean
    /** Uten egne seksjoner per enhet: står selv i en seksjon (paneler uten faner). */
    flat?: boolean
  }

  let { graph, units, weeks, support = [], inherited = false, flat = false }: Props = $props()

  const KIND_ICON: Record<Source['kind'], IconName> = {
    lecture: 'presentation',
    textbook: 'book-open',
    article: 'scroll-text',
    guideline: 'list-checks',
    database: 'network',
  }

  function summary(review: Review): string {
    const parts: string[] = []
    if (review.sources.length > 0) parts.push(PANEL_UI.sourceCount(review.sources.length))
    if (review.note) parts.push(PANEL_UI.noteCount(1))
    return parts.join(' · ')
  }

  /** «Forelesning «Glykolyse», moduluke 13», uten punktum til slutt. */
  function nameOf(source: Source): string {
    return (source.short ?? source.citation).trim().replace(/[.\s]+$/, '')
  }
</script>

{#if weeks}<WeekInfo {graph} {weeks} {support} {inherited} />{/if}

{#snippet unitBody(unit: Props['units'][number])}
  <p class="ip-src-status">
    {#if unit.review.status === 'checked'}
      <span class="ip-flag tone-green"><Icon micro="checked" />{PANEL_UI.checked}</span>
      <span>{UI.checkedHint}{unit.review.checkedOn ? ` ${unit.review.checkedOn}` : ''}.</span>
    {:else}
      <span class="ip-flag tone-amber"><Icon micro="draft" />{PANEL_UI.draft}</span>
      <span>{UI.draftHint}</span>
    {/if}
  </p>
  {#if unit.review.sources.length > 0}
    <ul class="ip-src-list" aria-label={UI.sources}>
      {#each unit.review.sources as ref, i (i)}
        {@const source = graph.sources.get(ref.source)}
        <li>
          {#if source}
            <Icon name={KIND_ICON[source.kind]} />
            <div>
              <p class="ip-src-name" title={source.citation}>{nameOf(source)}</p>
              <p class="ip-src-kind">
                {PANEL_UI.sourceKind[source.kind]}{#if source.moduleWeek !== undefined}
                  · {PANEL_UI.moduleWeek(source.moduleWeek)}{/if}
              </p>
              {#if ref.loc}<p class="ip-src-loc">{ref.loc}</p>{/if}
            </div>
          {:else}
            <Icon name="book-open" />
            <div>
              <p class="ip-src-name">{ref.source}</p>
              {#if ref.loc}<p class="ip-src-loc">{ref.loc}</p>{/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="ip-muted">{PANEL_UI.noSources}</p>
  {/if}
  {#if unit.review.note}
    <div class="ip-note">
      <p class="ip-note-key">{UI.note}</p>
      <HeldText text={unit.review.note}>
        <p>{unit.review.note}</p>
      </HeldText>
    </div>
  {/if}
{/snippet}

{#if flat}
  {#each units as unit (unit.key)}
    <section class="ip-block">
      <h4 class="ip-label">{unit.label}</h4>
      {@render unitBody(unit)}
    </section>
  {/each}
{:else}
  <div class="ip-secs">
    {#each units as unit (unit.key)}
      <Disclosure
        type="src-{unit.key}"
        icon="book-open"
        title={unit.label}
        summary={summary(unit.review)}
        draft={unit.review.status !== 'checked'}
        checked={unit.review.status === 'checked'}
      >
        {@render unitBody(unit)}
      </Disclosure>
    {/each}
  </div>
{/if}
