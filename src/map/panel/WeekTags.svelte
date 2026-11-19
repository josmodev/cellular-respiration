<!--
  Modulukene en vei eller et trinn hører til, som merker i hodet på detaljpanelet:
  «moduluke 14» og «også moduluke 15». Et merke er en knapp som markerer uken på kartet
  (samme valg som «Moduluke» over kartet), og et nytt trykk fjerner markeringen.

  Tegner bare <li>-elementer, og står derfor inne i listen med de andre merkene (dp-tags).

  Et trinn kan dessuten være markert av en støtteuke uten å høre til den (PFK-1 i moduluke
  12). Mens den uken er valgt, står «markert i moduluke 12» ved siden av: ellers ville
  trinnet stått fremhevet på kartet med bare en annen uke i hodet på panelet.

  Props
    weeks: Weeks        regnet ut i src/derive/moduleWeeks.ts
    support: number[]   støtteukene som markerer et trinn uten at det er forelest der
-->
<script lang="ts">
  import type { Weeks } from '../../derive/moduleWeeks'
  import { app } from '../../store/app.svelte'
  import { WEEK_UI } from '../nb'
  import { weeksLabel } from '../week'

  interface Props {
    weeks: Weeks
    support?: readonly number[]
  }

  let { weeks, support = [] }: Props = $props()

  /** Støtteuken som er valgt nå, når det er den som markerer trinnet. */
  const marking = $derived(app.week && support.includes(app.week.week) ? app.week.week : null)

  const items = $derived([
    ...(weeks.primary === null ? [] : [{ week: weeks.primary, also: false }]),
    ...weeks.also.map((week) => ({ week, also: true })),
  ])

  function toggle(week: number): void {
    app.setWeek(app.week?.week === week ? null : { week, mode: app.week?.mode ?? 'only' })
  }
</script>

{#each items as item (item.week)}
  {@const active = app.week?.week === item.week}
  <li>
    <button
      type="button"
      class="dp-tag dp-tag-week"
      class:dp-tag-week-also={item.also}
      aria-pressed={active}
      title={active ? WEEK_UI.unmark : WEEK_UI.mark(item.week)}
      onclick={() => toggle(item.week)}
    >
      {item.also ? WEEK_UI.also(weeksLabel([item.week])) : weeksLabel([item.week])}
    </button>
  </li>
{/each}
{#if marking !== null}
  <li>
    <button
      type="button"
      class="dp-tag dp-tag-week dp-tag-week-also"
      aria-pressed="true"
      title="{WEEK_UI.support(weeksLabel([marking]))} {WEEK_UI.unmark}."
      onclick={() => toggle(marking)}
    >
      {WEEK_UI.markedIn(weeksLabel([marking]))}
    </button>
  </li>
{/if}
