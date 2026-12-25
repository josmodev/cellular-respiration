<!--
  Sluttkortet i en reise uten regnskap (`ledger: []` i reisefilen, fra gen til protein):
  etappene i ruten med hvor de går og hva de ender med, hovedpoengene fra reisefilen, og
  knappene for å begynne på nytt eller gå tilbake til veivalget.

  Etappene leses fra reaksjonene (recapOf i src/derive/journey.ts). Et stoff som er skjult med
  «Skjul navn», røpes ikke.

  Props
    graph      innholdet
    title      kortets overskrift
    points     hovedpoengene (`points` på trinnet)
    lecture    om hovedpoengene står i forelesningene
    headingId  id til overskriften
-->
<script lang="ts">
  import { recapOf } from '../../derive/journey'
  import type { Graph } from '../../model/graph'
  import { choicesOf } from '../../model/journey'
  import { app } from '../../store/app.svelte'
  import { journey } from '../../store/journey.svelte'
  import JourneyTextTag from './JourneyTextTag.svelte'
  import { JOURNEY_UI } from './text'

  interface Props {
    graph: Graph
    title: string
    points: readonly string[]
    lecture?: boolean
    headingId: string
  }

  let { graph, title, points, lecture, headingId }: Props = $props()

  const rows = $derived(recapOf(graph, journey.route))
  const choices = $derived(
    journey.def
      ? choicesOf(journey.def).filter((c) => journey.route.some((entry) => entry.id === c.id))
      : [],
  )

  const place = (id: string) => graph.compartments.get(id)?.name.nb ?? id
  const product = (id: string) =>
    app.isHidden('metabolites', id)
      ? JOURNEY_UI.recapHidden
      : (graph.metabolites.get(id)?.name.nb ?? id)
</script>

<header class="jr-head">
  <p class="jr-kicker">{JOURNEY_UI.recap}</p>
  <h2 id={headingId} tabindex="-1">{title}</h2>
</header>

<div class="jr-body">
  <h3>{JOURNEY_UI.recapStages}</h3>
  <table class="js-table">
    <thead class="visually-hidden">
      <tr>
        <th scope="col">{JOURNEY_UI.recapStage}</th>
        <th scope="col">{JOURNEY_UI.recapProduct}</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.stage.id)}
        <tr>
          <td>
            {row.stage.title}
            <small>{row.compartments.map(place).join(', ')}</small>
          </td>
          <td>{product(row.product)}</td>
        </tr>
      {/each}
    </tbody>
  </table>

  {#if points.length > 0}
    <h3>{JOURNEY_UI.recapPoints}</h3>
    <ul>
      {#each points as point, i (i)}<li>{point}</li>{/each}
    </ul>
    <p class="jr-help"><JourneyTextTag {lecture} /></p>
  {/if}

  <p class="js-end">
    <button type="button" class="jr-btn" onclick={() => journey.go(0)}>
      {JOURNEY_UI.restart}
    </button>
    {#each choices as choice (choice.id)}
      <button type="button" class="jr-btn" onclick={() => journey.goTo(choice.id)}>
        {JOURNEY_UI.toChoice(choice.title)}
      </button>
    {/each}
  </p>
</div>
