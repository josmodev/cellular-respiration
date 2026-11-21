<!--
  Tidslinjen i reiseloggen: etappene som nummererte felt med ett merke per steg. Veivalg
  har runde merker, og etapper som avhenger av et valg som ikke er tatt, er stiplet. Et
  klikk på etappens tall eller på et merke går dit. For skjermlesere speiles linjen av et
  skjult glidebryter-felt (range), som også kan styres med piltastene.

  Med finger (eller penn) tar hele stripen imot trykk og dra og går til steget nærmest:
  merkene er for små å treffe (journey.css gjør stripen minst 44 px høy på telefon).

  Med «Spør meg først» får stegene du har svart «Kunne det» eller «Kunne det ikke» på, en
  liten strek under merket: hel for «kunne det», åpen for «kunne det ikke» (SPEC 3.3).

  Props
    answers  svarene per steg-id, eller null når «Spør meg først» er av
-->
<script lang="ts">
  import { journey } from '../../store/journey.svelte'
  import type { JourneyEntry } from '../../quiz/progress'
  import { JOURNEY_UI } from './text'

  interface Props {
    answers?: ReadonlyMap<string, JourneyEntry> | null
  }

  let { answers = null }: Props = $props()

  const route = $derived(journey.route)
  const index = $derived(journey.index)
  const segments = $derived(journey.segments)

  function symbol(segment: (typeof segments)[number]): string {
    if (segment.kind === 'choice') return JOURNEY_UI.choiceSymbol
    if (segment.kind === 'summary') return JOURNEY_UI.summarySymbol
    return String(segment.number ?? '')
  }

  let lineEl = $state<HTMLDivElement>()

  /** Steget med merket nærmest punktet (vannrett). */
  function nearest(x: number): number | null {
    const ticks = lineEl ? [...lineEl.querySelectorAll<HTMLElement>('.jt-tick')] : []
    let best: number | null = null
    let gap = Infinity
    ticks.forEach((tick, i) => {
      const rect = tick.getBoundingClientRect()
      const d = Math.abs(rect.left + rect.width / 2 - x)
      if (d < gap) {
        gap = d
        best = i
      }
    })
    return best
  }

  let dragging: number | null = null

  function onpointerdown(event: PointerEvent): void {
    // Med mus treffer man knappene selv. Med finger tar hele stripen imot.
    if (event.pointerType === 'mouse') return
    const at = nearest(event.clientX)
    if (at === null) return
    dragging = event.pointerId
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    if (at !== index) journey.go(at)
  }

  function onpointermove(event: PointerEvent): void {
    if (dragging !== event.pointerId) return
    const at = nearest(event.clientX)
    if (at !== null && at !== index) journey.go(at)
  }

  function onpointerup(event: PointerEvent): void {
    if (dragging === event.pointerId) dragging = null
  }

  // Trykk og dra med finger på hele stripen. Lytterne settes her og ikke som attributter: stripen
  // er ingen kontroll i seg selv (knappene og glidebryteren er det), bare en større flate å
  // treffe for fingeren.
  let stripEl = $state<HTMLDivElement>()
  $effect(() => {
    const el = stripEl
    if (!el) return
    el.addEventListener('pointerdown', onpointerdown)
    el.addEventListener('pointermove', onpointermove)
    el.addEventListener('pointerup', onpointerup)
    el.addEventListener('pointercancel', onpointerup)
    return () => {
      el.removeEventListener('pointerdown', onpointerdown)
      el.removeEventListener('pointermove', onpointermove)
      el.removeEventListener('pointerup', onpointerup)
      el.removeEventListener('pointercancel', onpointerup)
    }
  })

  function isChoice(i: number): boolean {
    const step = route[i]?.step
    return !!step && 'kind' in step && step.kind === 'choice'
  }
</script>

<div class="jt" bind:this={stripEl}>
  <div class="jt-line" aria-hidden="true" bind:this={lineEl}>
    {#each segments as segment (segment.stage.id)}
      {@const current = index >= segment.start && index < segment.start + segment.count}
      {@const done = index >= segment.start + segment.count}
      <div
        class="jt-seg"
        class:current
        class:done
        class:provisional={segment.provisional}
        style:flex-grow={segment.count}
      >
        <button
          type="button"
          class="jt-n"
          tabindex="-1"
          title={segment.stage.title}
          onclick={() => journey.go(segment.start)}
        >
          {symbol(segment)}
        </button>
        <span class="jt-ticks">
          {#each Array.from({ length: segment.count }, (_, k) => segment.start + k) as i (i)}
            {@const answer = answers?.get(route[i]?.id ?? '')}
            <button
              type="button"
              class="jt-tick"
              class:d={i < index}
              class:c={i === index}
              class:ch={isChoice(i)}
              class:ok={answer?.ok === true}
              class:no={answer?.ok === false}
              tabindex="-1"
              title={JOURNEY_UI.tick(i + 1, segment.stage.title) +
                (answer ? JOURNEY_UI.tickKnew(answer.ok) : '')}
              onclick={() => journey.go(i)}
            ></button>
          {/each}
        </span>
      </div>
    {/each}
  </div>
  <input
    class="jt-scrub"
    type="range"
    min="0"
    max={Math.max(route.length - 1, 0)}
    value={index}
    aria-label={JOURNEY_UI.scrub}
    aria-valuetext={JOURNEY_UI.scrubText(index + 1, route.length, route[index]?.stage.title ?? '')}
    oninput={(event) => journey.go(Number(event.currentTarget.value))}
  />
</div>
