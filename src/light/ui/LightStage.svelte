<!--
  Cellen i «Lyset»: den samme tegningen som kartet (CellScenery), med naboceller, veiene som
  tennes, og stedene som knapper. Mens man øver (`scene`), tegnes veiene på stedet trinn for
  trinn, med merkene, pilene og reisemolekylet oppå.

  Alt som skal ha fast størrelse på skjermen, står i grupper skalert med --u (verdensenheter per
  piksel) eller har vector-effect: non-scaling-stroke.
-->
<script lang="ts">
  import { interpolateZoom } from 'd3-interpolate'
  import { select } from 'd3-selection'
  import { type D3ZoomEvent, zoom, zoomIdentity } from 'd3-zoom'
  import { onMount, untrack } from 'svelte'
  import '../../map/map.css'
  import { cellArtFor } from '../../cell/build'
  import { farLayout } from '../../derive/far'
  import type { Box, MapLayout } from '../../derive/layout'
  import CellScenery from '../../map/CellScenery.svelte'
  import { membraneCore, membraneWidth } from '../../map/lod'
  import type { Graph } from '../../model/graph'
  import type { PlaceLight } from '../light'
  import { edgeIndex, type LabelInput, placeLabels, type Scene } from '../scene'
  import { CHANGE_SIGNS, LIGHT_UI } from '../text'
  import Neighbours from './Neighbours.svelte'

  interface Props {
    graph: Graph
    map: MapLayout
    places: readonly PlaceLight[]
    /** Stedet som bør øves nå. */
    next: string | null
    selected: string | null
    scene: Scene | null
    /** Utsnittet når ingen scene gjelder: hele cellen, eller stedet som er valgt. */
    frame: Box
    /** Plassen kortet og tidslinjen tar, i piksler. */
    inset: { left: number; right: number; top: number; bottom: number }
    onpick: (place: string) => void
    onpin: (reaction: string) => void
  }

  let { graph, map, places, next, selected, scene, frame, inset, onpick, onpin }: Props = $props()

  let svg: SVGSVGElement
  let size = $state({ w: 0, h: 0 })
  let view = $state({ x: 0, y: 0, k: 0.08 })
  let flying = $state(false)
  let arrived = $state(false)

  const u = $derived(1 / view.k)
  const art = $derived(cellArtFor(graph)?.art ?? null)
  const spec = $derived(map.cell?.membrane)
  const edges = $derived(edgeIndex(map))
  const routes = $derived(farLayout(graph, map).routes.filter((route) => route.d !== ''))
  const placeOf = $derived(
    new Map(places.flatMap((place) => place.place.routes.map((route) => [route, place] as const))),
  )
  const awake = $derived(
    new Set(places.filter((place) => !place.opensOn).map((place) => place.place.id)),
  )

  /* ---------- kameraet ---------- */

  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const behavior = zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.02, 2.4])
    .on('start', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      if (event.sourceEvent) stop()
    })
    .on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      view = { x: event.transform.x, y: event.transform.y, k: event.transform.k }
    })
  let running = 0

  function stop(): void {
    cancelAnimationFrame(running)
    flying = false
  }

  function put(x: number, y: number, k: number): void {
    select(svg).call(behavior.transform, zoomIdentity.translate(x, y).scale(k))
  }

  /** Flyr til utsnittet, midt i den delen av flaten kortet ikke dekker. */
  function fly(box: Box, instant = false): void {
    stop()
    const free = {
      w: Math.max(80, size.w - inset.left - inset.right),
      h: Math.max(80, size.h - inset.top - inset.bottom),
    }
    const k = Math.min(free.w / box.w, free.h / box.h)
    const cx = inset.left + free.w / 2
    const cy = inset.top + free.h / 2
    const to: [number, number, number] = [box.x + box.w / 2, box.y + box.h / 2, size.w / k]
    const show = ([x, y, w]: readonly number[]) => {
      const scale = size.w / w
      put(cx - x * scale, cy - y * scale, scale)
    }
    if (instant || still()) {
      show(to)
      return
    }
    const from: [number, number, number] = [
      (cx - view.x) / view.k,
      (cy - view.y) / view.k,
      size.w / view.k,
    ]
    const curve = interpolateZoom(from, to)
    const ms = Math.min(1700, Math.max(450, curve.duration * 0.7))
    const began = performance.now()
    flying = true
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / ms))
      show(curve(t * t * (3 - 2 * t)))
      if (t < 1) running = requestAnimationFrame(tick)
      else flying = false
    }
    running = requestAnimationFrame(tick)
  }

  onMount(() => {
    select(svg).call(behavior).on('dblclick.zoom', null)
    const observer = new ResizeObserver(([entry]) => {
      size = { w: entry.contentRect.width, h: entry.contentRect.height }
    })
    observer.observe(svg)
    return () => {
      stop()
      observer.disconnect()
    }
  })

  // Nytt utsnitt: fly dit. Første gang, og når vinduet endrer størrelse, hopper kameraet.
  let lastSize = ''
  $effect(() => {
    const box = scene?.frame ?? frame
    const key = `${size.w}x${size.h}`
    void [inset.left, inset.right, inset.top, inset.bottom]
    if (size.w === 0) return
    untrack(() => {
      fly(box, key !== lastSize)
      lastSize = key
      arrived = true
    })
  })

  /* ---------- navnene ---------- */

  const px = (x: number, y: number) => ({ x: x * view.k + view.x, y: y * view.k + view.y })
  const blocked = $derived([
    ...(inset.left > 0 ? [{ x0: 0, y0: 0, x1: inset.left, y1: size.h }] : []),
    { x0: 0, y0: size.h - inset.bottom, x1: size.w, y1: size.h },
    // Poengene: nederst til høyre, eller øverst på smale skjermer.
    ...(scene
      ? []
      : inset.left > 100
        ? [{ x0: size.w - 250, y0: size.h - 250, x1: size.w, y1: size.h }]
        : [{ x0: size.w - 220, y0: 0, x1: size.w, y1: 100 }]),
  ])

  const placeInputs = $derived(
    scene
      ? []
      : places.map((place): LabelInput => {
          const first = place.place.id === next || place.place.id === selected
          return {
            id: place.place.id,
            ...px(...place.place.at),
            text: place.place.name,
            size: first ? 19 : 15,
            priority: (first ? 100 : 0) + (place.opensOn ? 0 : 20) + place.points,
          }
        }),
  )

  /** Stasjonene på trinnene som er tegnet. */
  const stations = $derived.by(() => {
    if (!scene) return []
    const keys = new Set(
      scene.reactions.flatMap((id) => {
        const edge = edges.get(id)
        return edge ? [edge.from, edge.to, ...edge.nodes] : []
      }),
    )
    const target = scene.target ? edges.get(scene.target) : undefined
    return [...keys].flatMap((key) => {
      const node = map.nodes.get(key)
      const name = node ? graph.metabolites.get(node.metabolite)?.name : undefined
      if (!node || !name) return []
      const text = name.nb.length > 24 && name.abbr ? name.abbr : name.nb
      return [{ key, x: node.x, y: node.y, text, near: key === target?.from || key === target?.to }]
    })
  })

  const markInputs = $derived(
    (scene?.marks ?? []).map((mark, i): LabelInput => ({
      id: `mark:${i}`,
      ...px(mark.x, mark.y),
      text: `${mark.name} ↑`,
      size: 17,
      priority: 200,
      radius: 16,
    })),
  )
  const labels = $derived(
    placeLabels(
      [
        ...placeInputs,
        ...markInputs,
        ...stations.map((node): LabelInput => ({
          id: node.key,
          ...px(node.x, node.y),
          text: node.text,
          size: node.near ? 17 : 15,
          priority: node.near ? 90 : 10,
        })),
      ],
      size.w,
      size.h,
      blocked,
    ),
  )

  function key(event: KeyboardEvent, act: () => void): void {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    act()
  }
</script>

<svg
  bind:this={svg}
  class="stage mk-svg"
  class:arrived
  class:flying
  class:playing={scene !== null}
  data-lod="far"
  data-tier="2"
  role="group"
  aria-label={LIGHT_UI.cell}
  style:--u={u}
  style:--mw="{membraneWidth(view.k, spec).toFixed(2)}px"
  style:--mc="{membraneCore(view.k, spec).toFixed(2)}px"
  style:--mt={spec ? `${spec.thickness}px` : null}
  style:--rr={map.cell?.ribosomes ? `${2 * map.cell.ribosomes.r}px` : null}
>
  <defs>
    <radialGradient id="light-pool">
      <stop class="pool-in" offset="0" />
      <stop class="pool-mid" offset="0.45" />
      <stop class="pool-out" offset="1" />
    </radialGradient>
  </defs>
  <g transform="translate({view.x} {view.y}) scale({view.k})">
    <Neighbours {awake} />
    {#if art && spec}
      <g class="scenery">
        <CellScenery
          {art}
          {spec}
          size={map.size}
          origin={map.origin}
          view={null}
          vessel={graph.layout.world?.blood?.vessel ?? null}
        />
      </g>
    {/if}

    <g class="pools" aria-hidden="true">
      {#each places as place (place.place.id)}
        <circle
          cx={place.place.at[0]}
          cy={place.place.at[1]}
          r={1000 + place.points * 120}
          style:opacity={Math.sqrt(place.light) * 0.9}
        />
      {/each}
    </g>

    <g class="routes" aria-hidden="true">
      {#each routes as route (route.pathway)}
        {@const light = placeOf.get(route.pathway)?.light ?? 0}
        <g
          class="route"
          class:glows={light > 0}
          class:side={!placeOf.has(route.pathway)}
          style:--l="{Math.round(light * 100)}%"
        >
          <path class="halo" d={route.d} />
          <path class="core" d={route.d} />
          {#if light > 0}<path class="flow" d={route.d} />{/if}
        </g>
      {/each}
    </g>

    {#if scene}
      {@const stopped = new Set(scene.stopped)}
      <g class="detail">
        {#each scene.reactions as id (id)}
          {@const edge = edges.get(id)}
          {#if edge}
            <g class="step" class:target={id === scene.target} class:stopped={stopped.has(id)}>
              <path class="casing" d={edge.d} />
              <path class="line" d={edge.d} />
              {#each edge.branches as branch, i (i)}<path class="line" d={branch.d} />{/each}
            </g>
          {/if}
        {/each}
        {#each stations as node (node.key)}
          {@const label = labels.get(node.key)}
          <g class="station" transform="translate({node.x} {node.y})">
            <g class="fixed">
              <circle r="6" />
              {#if label}
                <text class:near={node.near} x={label.dx} y={label.dy} text-anchor={label.anchor}>
                  {node.text}
                </text>
              {/if}
            </g>
          </g>
        {/each}
        {#each scene.gates as gate (gate.reaction)}
          {@const edge = edges.get(gate.reaction)}
          {#if edge}
            <g transform="translate({edge.mid.x} {edge.mid.y}) rotate({edge.mid.angle})">
              <g class="fixed gate" class:open={gate.open} class:now={gate.now}>
                <rect class="upper" x="-5" y="-40" width="10" height="38" rx="5" />
                <rect class="lower" x="-5" y="2" width="10" height="38" rx="5" />
              </g>
            </g>
          {/if}
        {/each}
        {#each scene.marks as mark, i (i)}
          {@const label = labels.get(`mark:${i}`)}
          <g class="mark mark-{mark.change ?? 'open'}" transform="translate({mark.x} {mark.y})">
            <g class="fixed">
              <circle r="10" />
              {#if label}
                <text x={label.dx} y={label.dy} text-anchor={label.anchor}>
                  {mark.name}{mark.change ? ` ${CHANGE_SIGNS[mark.change]}` : ''}
                </text>
              {/if}
            </g>
          </g>
        {/each}
        {#each scene.pins as pin (pin.reaction)}
          {@const edge = edges.get(pin.reaction)}
          {#if edge}
            {@const from = graph.metabolites.get(edge.from.split('@')[0])?.name.nb ?? ''}
            {@const to = graph.metabolites.get(edge.to.split('@')[0])?.name.nb ?? ''}
            <g transform="translate({edge.mid.x} {edge.mid.y})">
              <g
                class="fixed pin pin-{pin.state}"
                role="button"
                tabindex="0"
                aria-label={LIGHT_UI.pin(pin.letter, from, to)}
                onclick={() => onpin(pin.reaction)}
                onkeydown={(event) => key(event, () => onpin(pin.reaction))}
              >
                <circle class="hit" r="26" />
                <circle class="face" r="18" />
                <text y="6" text-anchor="middle">{pin.letter}</text>
              </g>
            </g>
          {/if}
        {/each}
        {#if scene.traveller}
          {@const t = scene.traveller}
          <g class="traveller" transform="translate({t.x} {t.y})" aria-hidden="true">
            <g class="fixed">
              {#each t.count > 1 ? [-19, 19] : [0] as x (x)}
                <g transform="translate({x} 0) scale({t.count > 1 ? 0.24 : 0.33})">
                  <path class="body" d="M0 -78L68 -39V39L0 78L-68 39V-39Z" />
                  <circle cx="-22" cy="-8" r="10" /><circle cx="22" cy="-8" r="10" />
                  <path class="mouth" d="M-20 20Q0 40 20 20" />
                </g>
              {/each}
            </g>
          </g>
        {/if}
      </g>
    {:else}
      <g class="places">
        {#each places as place (place.place.id)}
          {@const id = place.place.id}
          {@const label = labels.get(id)}
          {@const first = id === next || id === selected}
          <g transform="translate({place.place.at[0]} {place.place.at[1]})">
            <g
              class="fixed place place-{place.state}"
              class:next={id === next}
              class:selected={id === selected}
              class:fading={place.fading}
              style:--l="{Math.round(place.light * 100)}%"
              role="button"
              tabindex="0"
              aria-label={LIGHT_UI.place(place.place.name, place.light, place.opensOn)}
              onclick={() => onpick(id)}
              onkeydown={(event) => key(event, () => onpick(id))}
            >
              <circle class="hit" r="22" />
              {#if id === next}<circle class="pulse" r="11" />{/if}
              <circle class="dot" r={first ? 10 : 6.5} />
              {#if label}
                <text x={label.dx} y={label.dy} text-anchor={label.anchor}>{place.place.name}</text>
              {/if}
            </g>
          </g>
        {/each}
      </g>
    {/if}
  </g>
</svg>

<style>
  .stage {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background: var(--map-bg);
    touch-action: none;
    cursor: grab;
    opacity: 0;
    transition: opacity 0.6s;
  }

  .stage.arrived {
    opacity: 1;
  }

  .fixed {
    transform: scale(var(--u));
  }

  .stage :is(path, circle, rect) {
    vector-effect: non-scaling-stroke;
  }

  /* Tegningen av cellen har strekbredder i verdensenheter. */
  .scenery :global(:is(path, circle, rect, use, line)) {
    vector-effect: none;
  }

  text {
    font-family: var(--font-ui);
    font-size: var(--fs-base);
    line-height: 1;
    fill: var(--light-ink);
    paint-order: stroke;
    stroke: var(--compartment-cytosol);
    stroke-width: 4px;
    stroke-linejoin: round;
    transition: opacity 0.25s;
    pointer-events: none;
  }

  .flying text {
    opacity: 0;
  }

  /* ---------- lyset ---------- */

  .pool-in {
    stop-color: var(--light-pool);
    stop-opacity: 0.55;
  }

  .pool-mid {
    stop-color: var(--light-pool-edge);
    stop-opacity: 0.2;
  }

  .pool-out {
    stop-color: var(--light-pool-edge);
    stop-opacity: 0;
  }

  .pools circle {
    fill: url(#light-pool);
    pointer-events: none;
    transition: opacity 1.6s;
  }

  .playing .pools {
    opacity: 0.25;
  }

  .route path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition:
      stroke 1.4s,
      stroke-opacity 1.4s;
  }

  .route .core {
    stroke: color-mix(in oklab, var(--light-glow) var(--l), var(--light-off));
    stroke-width: 2.2px;
  }

  .route.side .core {
    stroke-width: 1.2px;
  }

  .route .halo {
    stroke: var(--light-aura);
    stroke-width: 15px;
    stroke-opacity: 0;
  }

  .route.glows .halo {
    stroke-opacity: calc(8% + var(--l) * 0.26);
  }

  .route.glows .core {
    stroke-width: 3.2px;
  }

  .route .flow {
    stroke: var(--light-glow);
    stroke-width: 6px;
    stroke-dasharray: 0.1px 79.9px;
    animation: flow 3.6s linear infinite;
  }

  .playing .routes {
    opacity: 0.22;
  }

  .playing .flow {
    display: none;
  }

  @keyframes flow {
    to {
      stroke-dashoffset: -80px;
    }
  }

  /* ---------- stedene ---------- */

  .place {
    cursor: pointer;
    outline: none;
  }

  .hit {
    fill: transparent;
  }

  .place:focus-visible .hit,
  .pin:focus-visible .hit {
    stroke: var(--light-on);
    stroke-width: 3px;
  }

  .dot {
    fill: color-mix(in oklab, var(--light-glow) var(--l), var(--compartment-cytosol));
    stroke: var(--light-muted);
    stroke-width: 2px;
    transition: fill 1.4s;
  }

  .place:hover .dot {
    stroke: var(--light-ink);
  }

  .place-lit .dot {
    fill: var(--light-glow);
    stroke: var(--light-glow);
  }

  .place-locked .dot {
    stroke-dasharray: 3px 3px;
  }

  .place-locked text,
  .place-dark:not(.next, .selected) text {
    fill: var(--light-muted);
  }

  .fading .dot {
    stroke: var(--light-halo);
    stroke-dasharray: 6px 3px;
  }

  .next .dot {
    fill: var(--light-halo);
    stroke: var(--light-ink);
  }

  .selected .dot {
    stroke: var(--light-ink);
    stroke-width: 3px;
  }

  .next text,
  .selected text {
    font-size: var(--fs-xl);
    line-height: 1;
    font-weight: var(--weight-bold);
  }

  .pulse {
    fill: var(--light-halo);
    animation: pulse 2.4s ease-out infinite;
    pointer-events: none;
  }

  @keyframes pulse {
    from {
      scale: 1;
      opacity: 0.6;
    }
    to {
      scale: 2.8;
      opacity: 0;
    }
  }

  /* ---------- trinnene mens man øver ---------- */

  .step path {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke 0.5s;
  }

  .step .casing {
    stroke: var(--compartment-cytosol);
    stroke-width: 9px;
  }

  .step .line {
    stroke: var(--light-muted);
    stroke-width: 3px;
  }

  .step.target .line {
    stroke: var(--light-halo);
    stroke-width: 6px;
  }

  .step.stopped .line {
    stroke: var(--light-wrong);
    stroke-width: 5px;
    stroke-dasharray: 2px 10px;
  }

  .station circle {
    fill: var(--compartment-cytosol);
    stroke: var(--light-ink);
    stroke-width: 2.4px;
  }

  .station .near {
    font-size: var(--fs-lg);
    line-height: 1;
    font-weight: var(--weight-bold);
  }

  .gate rect {
    fill: var(--light-muted);
    transition: transform 0.45s;
  }

  .gate.now rect {
    fill: var(--trip-mark);
  }

  .gate.open .upper {
    transform: translateY(-20px);
  }

  .gate.open .lower {
    transform: translateY(20px);
  }

  .gate.open rect {
    fill: var(--light-off);
  }

  .mark circle {
    fill: var(--compartment-cytosol);
    stroke: var(--trip-mark);
    stroke-width: 3px;
  }

  .mark text {
    font-size: var(--fs-lg);
    line-height: 1;
    font-weight: var(--weight-bold);
  }

  .mark-up circle {
    fill: var(--trip-mark);
    scale: 1.5;
    transition: scale 0.6s;
  }

  .mark-down circle {
    scale: 0.55;
    transition: scale 0.6s;
  }

  .pin {
    cursor: pointer;
    outline: none;
  }

  .face {
    fill: var(--light-on);
  }

  .pin text {
    fill: var(--light-on-text);
    stroke: none;
    font-size: var(--fs-lg);
    line-height: 1;
    font-weight: var(--weight-bold);
  }

  .pin:hover .face {
    fill: var(--light-ink);
  }

  .pin-right .face {
    fill: var(--light-right);
  }

  .pin-wrong .face {
    fill: var(--light-wrong);
  }

  .traveller .body {
    fill: var(--trip-body);
    stroke: var(--trip-face);
    stroke-width: 3px;
    stroke-linejoin: round;
  }

  .traveller circle {
    fill: var(--trip-face);
  }

  .traveller .mouth {
    fill: none;
    stroke: var(--trip-face);
    stroke-width: 2.5px;
    stroke-linecap: round;
  }

  @media (prefers-reduced-motion: reduce) {
    .stage,
    .stage :is(path, circle, rect, text, g) {
      animation: none;
      transition: none;
    }

    .flow {
      display: none;
    }
  }
</style>
