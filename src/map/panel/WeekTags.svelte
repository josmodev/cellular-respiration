<!--
  Modulukene en vei eller et trinn hører til, som merker i hodet på detaljpanelet:
  «moduluke 14» og «også moduluke 15». Et merke er en knapp som markerer uken på kartet
  (samme valg som «Moduluke» over kartet), og et nytt trykk fjerner markeringen.

  Tegner bare <li>-elementer, og står derfor inne i listen med de andre merkene (dp-tags).

  Props
    weeks: Weeks   regnet ut i src/derive/moduleWeeks.ts
-->
<script lang="ts">
  import type { Weeks } from '../../derive/moduleWeeks'
  import { app } from '../../store/app.svelte'
  import { WEEK_UI } from '../nb'
  import { weeksLabel } from '../week'

  interface Props {
    weeks: Weeks
  }

  let { weeks }: Props = $props()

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
