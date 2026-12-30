<!--
  «Reisen»: man er molekylet som går gjennom veien. Trinnene eksamen spør om, er porter som åpner
  når man vet hva enzymet heter. De andre glir man rett gjennom. Regnskapet regnes ut fra
  støkiometrien for hvert trinn (src/light/round.ts).
-->
<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { pathWalker, type Point } from '../../derive/layout'
  import type { Graph } from '../../model/graph'
  import { formatNumber } from '../../kinetics/format'
  import type { Rng } from '../../kinetics/rng'
  import type { PlaceLight } from '../light'
  import { enzymeOptions, tripLedger, type TripStop } from '../round'
  import {
    drawnReactions,
    type EdgeIndex,
    EMPTY_SCENE,
    frameOf,
    type Scene,
    tripPath,
  } from '../scene'
  import { LIGHT_UI } from '../text'
  import Choices from './Choices.svelte'

  interface Props {
    graph: Graph
    edges: EdgeIndex
    place: PlaceLight
    stops: readonly TripStop[]
    shown: readonly string[]
    rng: Rng
    scene: Scene | null
    onscore: (key: string, score: number) => void
    onfinish: () => void
  }

  let {
    graph,
    edges,
    place,
    stops,
    shown,
    rng,
    scene = $bindable(),
    onscore,
    onfinish,
  }: Props = $props()

  // svelte-ignore state_referenced_locally
  const gates = stops.filter((stop) => stop.gate !== null)
  let at = $state(-1)
  let passed = $state(0)
  let asking = $state(false)
  let answered = $state<boolean | null>(null)
  let ended = $state(false)
  let where: Point = { x: 0, y: 0 }
  let alive = true
  let frame = 0
  let button = $state<HTMLButtonElement>()

  const stop = $derived(at >= 0 ? stops[at] : null)
  const ledger = $derived(tripLedger(stops, passed, shown))
  const gateNumber = $derived(stop?.gate ? gates.indexOf(stop) + 1 : 0)
  const options = $derived(
    stop?.gate
      ? enzymeOptions(graph, stop.step.reaction.id, place, rng).map((option) => ({
          text: graph.enzymes.get(option.id)?.name.nb ?? option.id,
          correct: option.correct,
        }))
      : [],
  )
  const nameOf = (id: string | undefined) =>
    (id ? graph.metabolites.get(id)?.name.nb : undefined) ?? ''
  // svelte-ignore state_referenced_locally
  const first = nameOf(stops[0]?.step.substrates[0]?.m)
  const enzymeName = $derived(stop?.step.enzyme?.name.nb ?? '')
  /** Trinnet der alt begynner å skje to ganger, sies én gang. */
  const doubles = $derived(
    at > 0 && stops[at].step.step.times > 1 && stops[at - 1].step.step.times === 1,
  )

  function show(focus: string | null): void {
    const pathway = stops[Math.max(at, 0)].pathway
    scene = {
      ...EMPTY_SCENE,
      reactions: drawnReactions(graph, edges, [pathway]),
      target: focus,
      gates: gates
        .filter((gate) => gate.pathway === pathway)
        .map((gate) => ({
          reaction: gate.step.reaction.id,
          open: stops.indexOf(gate) < passed || (gate === stop && answered !== null),
          now: gate === stop && answered === null,
        })),
      traveller: { ...where, count: stops[Math.max(at, 0)].step.step.times },
      frame: focus ? frameOf(edges, [focus], [], [1200, 800]) : (scene?.frame ?? null),
    }
  }

  function move(d: string, from: number, to: number, ms: number): Promise<void> {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const walker = pathWalker(d)
    if (d === '' || walker.length === 0) return Promise.resolve()
    return new Promise((done) => {
      const began = performance.now()
      const step = (now: number) => {
        if (!alive) return
        const t = still ? 1 : Math.min(1, Math.max(0, (now - began) / ms))
        const eased = t * t * (3 - 2 * t)
        const point = walker.at((from + (to - from) * eased) * walker.length)
        where = { x: point.x, y: point.y }
        if (scene?.traveller) {
          scene = { ...scene, traveller: { ...scene.traveller, ...where } }
        }
        if (t < 1) frame = requestAnimationFrame(step)
        else done()
      }
      frame = requestAnimationFrame(step)
    })
  }

  const GATE_AT = 0.32
  const pathOf = (entry: TripStop) => tripPath(edges, entry.step.reaction.id, entry.step.step.dir)

  /** Går videre til neste port, gjennom trinnene uten port. */
  async function onward(): Promise<void> {
    asking = false
    if (at >= 0) {
      passed = at + 1
      show(stops[at].step.reaction.id)
      await move(pathOf(stops[at]), GATE_AT, 1, 700)
    }
    for (;;) {
      if (!alive) return
      if (at + 1 >= stops.length) {
        ended = true
        await tick()
        button?.focus({ preventScroll: true })
        return
      }
      at += 1
      answered = null
      const entry = stops[at]
      const start = pathOf(entry)
      if (start) {
        const from = pathWalker(start).at(0)
        // Neste trinn begynner et annet sted (en ny vei, en grein): gli dit først.
        if (Math.hypot(from.x - where.x, from.y - where.y) > 5) {
          show(entry.step.reaction.id)
          if (where.x !== 0 || where.y !== 0) {
            await move(`M ${where.x} ${where.y} L ${from.x} ${from.y}`, 0, 1, 700)
          }
          where = { x: from.x, y: from.y }
        }
      }
      show(entry.step.reaction.id)
      if (entry.gate) {
        await move(start, 0, GATE_AT, 650)
        if (alive) asking = true
        return
      }
      await move(start, 0, 1, 750)
      passed = at + 1
    }
  }

  async function answer(correct: boolean): Promise<void> {
    if (stop?.gate) onscore(stop.gate.key, correct ? 1 : 0)
    answered = correct
    passed = at + 1
    show(stops[at].step.reaction.id)
    await tick()
    button?.focus({ preventScroll: true })
  }

  onMount(() => {
    const entry = stops[0]
    const path = pathOf(entry)
    if (path) where = pathWalker(path).at(0)
    show(entry.step.reaction.id)
    button?.focus({ preventScroll: true })
    return () => {
      alive = false
      cancelAnimationFrame(frame)
    }
  })
</script>

<dl class="ledger" aria-label={LIGHT_UI.tripNet}>
  {#each shown as id (id)}
    {@const amount = ledger.find((entry) => entry.id === id)?.amount ?? 0}
    {#if amount !== 0 || id === shown[0]}
      <div>
        <dt>{graph.metabolites.get(id)?.name.abbr ?? nameOf(id)}</dt>
        <dd>{amount > 0 ? '+' : amount < 0 ? '−' : ''}{formatNumber(Math.abs(amount), 3)}</dd>
      </div>
    {/if}
  {/each}
</dl>

{#if at < 0}
  <h2>{LIGHT_UI.tripIntro(first)}</h2>
  <p>{LIGHT_UI.tripBody}</p>
  <button class="light-go" bind:this={button} onclick={() => void onward()}>
    {LIGHT_UI.tripGo}
  </button>
{:else if ended}
  <h2>{LIGHT_UI.tripEnd}</h2>
  {#if ledger.length > 0}
    <p>
      {LIGHT_UI.tripNet}
      {LIGHT_UI.and(
        ledger.map(
          (entry) =>
            `${entry.amount > 0 ? '+' : '−'}${formatNumber(Math.abs(entry.amount), 3)} ${graph.metabolites.get(entry.id)?.name.abbr ?? nameOf(entry.id)}`,
        ),
      )}.
    </p>
  {:else}
    <p>{LIGHT_UI.tripNothing}</p>
  {/if}
  <button class="light-go" bind:this={button} onclick={onfinish}>{LIGHT_UI.finish}</button>
{:else if stop?.gate && asking}
  <p class="light-small">
    {LIGHT_UI.tripGate(gateNumber, gates.length)}{#if doubles}. {LIGHT_UI.twice}{/if}
  </p>
  {#key at}
    <h2>
      {LIGHT_UI.whichEnzyme(
        LIGHT_UI.and(stop.step.substrates.map((part) => nameOf(part.m))),
        LIGHT_UI.and(stop.step.products.map((part) => nameOf(part.m))),
      )}
    </h2>
    <Choices {options} onanswer={(correct) => void answer(correct)} />
  {/key}
  {#if answered !== null}
    <p class="light-verdict" role="status">
      {answered ? LIGHT_UI.right : `${LIGHT_UI.wrong} ${LIGHT_UI.wrongIs(enzymeName)}`}
    </p>
    <button class="light-go" bind:this={button} onclick={() => void onward()}>
      {LIGHT_UI.onward}
    </button>
  {/if}
{:else}
  {#if place.place.trip.length > 1}
    <p class="light-small">{graph.pathways.get(stop?.pathway ?? '')?.name.nb}</p>
  {/if}
  <h2>{LIGHT_UI.tripFree(enzymeName || (stop?.step.reaction.name?.nb ?? ''))}</h2>
{/if}

<style>
  .ledger {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    margin: 0 0 var(--space-4);
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--trip-body);
    color: var(--trip-face);
    width: fit-content;
    max-width: 100%;
  }

  .ledger div {
    display: flex;
    align-items: baseline;
    gap: var(--space-1-5);
  }

  dt {
    order: 2;
    font-weight: var(--weight-semibold);
  }

  dd {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-variant-numeric: tabular-nums;
  }
</style>
