<!--
  En runde på et sted: trinn i veien (velg enzymet, eller finn det i cellen), alarmer og «hva
  skjer når», og til slutt eksamensoppgavene. Det man bommer på, kommer én gang til i runden.
  Bare det første svaret lagres.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import type { MapLayout } from '../../derive/layout'
  import { randomSeed, type Rng } from '../../kinetics/rng'
  import type { Graph } from '../../model/graph'
  import type { GeneticCode } from '../../exam/schema'
  import { shuffle } from '../../exam/session'
  import ExamTaskPanel from '../../exam/ui/ExamTaskPanel.svelte'
  import {
    conditionHeadline,
    EFFECT_WORDS,
    explanationLines,
    scoresOf,
    tissuesText,
  } from '../../quiz/regTask'
  import { type Expected, scoreRow } from '../../quiz/regulation'
  import { CLEAR_SCORE, type LightItem, type PlaceLight } from '../light'
  import { enzymeOptions, questionScore, questionTask } from '../round'
  import {
    alarmMarks,
    drawnReactions,
    type EdgeIndex,
    EMPTY_SCENE,
    frameOf,
    type Scene,
  } from '../scene'
  import type { Change } from '../schema'
  import { CHANGE_WORDS, LIGHT_UI } from '../text'
  import Choices from './Choices.svelte'
  import Predict from './Predict.svelte'

  interface Props {
    graph: Graph
    map: MapLayout
    edges: EdgeIndex
    place: PlaceLight
    items: readonly LightItem[]
    rng: Rng
    code: GeneticCode
    scene: Scene | null
    onscore: (scores: Record<string, number>) => void
    onfinish: () => void
  }

  let {
    graph,
    map,
    edges,
    place,
    items,
    rng,
    code,
    scene = $bindable(),
    onscore,
    onfinish,
  }: Props = $props()

  // svelte-ignore state_referenced_locally
  let queue = $state.raw<{ item: LightItem; again: boolean }[]>(
    items.map((item) => ({ item, again: false })),
  )
  let at = $state(0)
  let done = $state(false)
  let verdict = $state<string | null>(null)
  let button = $state<HTMLButtonElement>()

  const entry = $derived(queue[at])
  const item = $derived(entry.item)
  // svelte-ignore state_referenced_locally
  const context = drawnReactions(graph, edges, place.place.routes)
  // svelte-ignore state_referenced_locally
  const home = frameOf(edges, context) ?? {
    x: place.place.at[0] - 1500,
    y: place.place.at[1] - 1000,
    w: 3000,
    h: 2000,
  }

  const nameOf = (id: string) => graph.metabolites.get(id.split('@')[0])?.name.nb ?? id
  const enzymeName = (reaction: string) => {
    const id = graph.reactions.get(reaction)?.enzyme
    return (id ? graph.enzymes.get(id)?.name.nb : undefined) ?? ''
  }

  interface StepTask {
    kind: 'choice' | 'pins'
    key: string
    from: string
    to: string
    enzyme: string
    options: { text: string; correct: boolean }[]
    pins: string[]
  }

  /** Annethvert trinn spørres i cellen, når det er nok trinn rundt å velge mellom. */
  const task = $derived.by((): StepTask | null => {
    if (item.kind !== 'step') return null
    const { reaction, keys } = item
    return untrack(() => {
      const edge = edges.get(reaction)
      const data = graph.reactions.get(reaction)
      const side = (which: 'in' | 'out') =>
        LIGHT_UI.and(
          (data?.participants ?? [])
            .filter((part) => part.side === which && part.role === 'main')
            .map((part) => nameOf(part.m)),
        )
      const forward = edge?.dir !== 'reverse'
      const near = place.items.flatMap((other) =>
        other.kind === 'step' &&
        other.reaction !== reaction &&
        edges.has(other.reaction) &&
        enzymeName(other.reaction) !== enzymeName(reaction)
          ? [other.reaction]
          : [],
      )
      const away = (id: string) => {
        const other = edges.get(id)
        return edge && other ? Math.hypot(edge.mid.x - other.mid.x, edge.mid.y - other.mid.y) : 1e9
      }
      const closest = near.sort((a, b) => away(a) - away(b)).slice(0, 3)
      const usePins = edge !== undefined && closest.length >= 2 && at % 2 === 1
      const wanted = usePins ? 'card:reaction-of:' : 'card:enzyme-of:'
      return {
        kind: usePins ? 'pins' : 'choice',
        key: keys.find((key) => key.startsWith(wanted)) ?? keys[0],
        from: side(forward ? 'in' : 'out'),
        to: side(forward ? 'out' : 'in'),
        enzyme: enzymeName(reaction),
        options: enzymeOptions(graph, reaction, place, rng).map((option) => ({
          text: graph.enzymes.get(option.id)?.name.nb ?? option.id,
          correct: option.correct,
        })),
        pins: usePins ? shuffle([reaction, ...closest], rng) : [],
      }
    })
  })

  const seed = $derived.by(() => {
    void at
    return randomSeed()
  })
  const examTask = $derived(
    item.kind === 'exam'
      ? item.task
      : item.kind === 'question'
        ? questionTask(item.question)
        : null,
  )

  /* ---------- scenen ---------- */

  $effect(() => {
    const current = item
    const step = task
    untrack(() => {
      const base: Scene = { ...EMPTY_SCENE, reactions: context, frame: home }
      if (current.kind === 'step' && step && edges.has(current.reaction)) {
        const reactions = context.includes(current.reaction)
          ? context
          : [...context, current.reaction]
        scene =
          step.kind === 'pins'
            ? {
                ...base,
                reactions: [...new Set([...reactions, ...step.pins])],
                pins: step.pins.map((reaction, i) => ({
                  reaction,
                  letter: 'ABCD'[i],
                  state: 'idle',
                })),
                frame: frameOf(edges, step.pins),
              }
            : {
                ...base,
                reactions,
                target: current.reaction,
                frame: frameOf(edges, [current.reaction]),
              }
      } else if (current.kind === 'signal') {
        const drawn = current.item.rows.map((row) => row.reaction.id).filter((id) => edges.has(id))
        scene = {
          ...base,
          reactions: [...new Set([...context, ...drawn])],
          marks: rowMarks(current.item.rows, false),
          frame: frameOf(edges, drawn) ?? home,
        }
      } else if (current.kind === 'alarm') {
        const near = [
          ...new Set([...context, ...drawnReactions(graph, edges, current.alarm.stops)]),
        ]
        const marks = alarmMarks(map, graph, current.alarm, near)
        scene = {
          ...base,
          reactions: near,
          marks: marks.flatMap((mark) =>
            mark.at ? [{ ...mark.at, name: mark.name, change: null }] : [],
          ),
          frame:
            frameOf(
              edges,
              [],
              marks.flatMap((mark) => (mark.at ? [mark.at] : [])),
              [2200, 1500],
              350,
            ) ?? home,
        }
      } else scene = base
    })
  })

  type Rows = Extract<LightItem, { kind: 'signal' }>['item']['rows']
  const SIGN: Record<Expected, Change> = { activates: 'up', inhibits: 'down', none: 'same' }

  function rowMarks(rows: Rows, shown: boolean): Scene['marks'] {
    return rows.flatMap((row) => {
      const edge = edges.get(row.reaction.id)
      return edge
        ? [
            {
              x: edge.mid.x,
              y: edge.mid.y,
              name: row.label,
              change: shown ? SIGN[row.expected] : null,
            },
          ]
        : []
    })
  }

  /* ---------- svarene ---------- */

  async function settle(scores: Record<string, number>, score: number, text: string | null) {
    if (done) return
    done = true
    verdict = text
    if (!entry.again) {
      onscore(scores)
      if (score < CLEAR_SCORE) queue = [...queue, { item, again: true }]
    }
    await tick()
    button?.focus({ preventScroll: true })
  }

  function answerStep(correct: boolean): void {
    if (!task) return
    const text = correct
      ? LIGHT_UI.right
      : task.kind === 'choice'
        ? `${LIGHT_UI.wrong} ${LIGHT_UI.wrongIs(task.enzyme)}`
        : LIGHT_UI.wrong
    void settle({ [task.key]: correct ? 1 : 0 }, correct ? 1 : 0, text)
  }

  export function pin(reaction: string): void {
    if (done || item.kind !== 'step' || !scene) return
    const right = item.reaction
    scene = {
      ...scene,
      pins: scene.pins.map((entry) => ({
        ...entry,
        state: entry.reaction === right ? 'right' : entry.reaction === reaction ? 'wrong' : 'idle',
      })),
    }
    answerStep(reaction === right)
  }

  function answerAlarm(results: { id: string; right: boolean }[]): void {
    if (item.kind !== 'alarm') return
    const { alarm } = item
    if (scene) {
      scene = {
        ...scene,
        stopped: drawnReactions(graph, edges, alarm.stops),
        marks: scene.marks.map((mark) => ({
          ...mark,
          change: alarm.outcomes.find((outcome) => outcome.name === mark.name)?.change ?? null,
        })),
      }
    }
    const score = results.filter((result) => result.right).length / results.length
    void settle({ [item.key]: score }, score, null)
  }

  function answerSignal(results: { id: string; right: boolean }[]): void {
    if (item.kind !== 'signal') return
    if (scene) scene = { ...scene, marks: rowMarks(item.item.rows, true) }
    const ok = new Map(results.map((result) => [result.id, result.right]))
    const rows = item.item.rows.map((row) => ({
      row,
      given: null,
      ok: ok.get(row.key) ?? false,
      accepted: false,
    }))
    const score = rows.filter((row) => row.ok).length / rows.length
    void settle(scoresOf(item.item, { rows, score } as Parameters<typeof scoresOf>[1]), score, null)
  }

  function answerExam(score: number): void {
    if (item.kind === 'exam') void settle({ [item.key]: score }, score, null)
    else if (item.kind === 'question') {
      const value = questionScore(item.question, score)
      void settle({ [item.key]: value }, value, null)
    }
  }

  function onward(): void {
    if (at + 1 >= queue.length) {
      onfinish()
      return
    }
    done = false
    verdict = null
    at += 1
  }

  const alarmWords = $derived(
    item.kind === 'alarm' && item.alarm.outcomes.some((outcome) => outcome.change === 'same')
      ? (['up', 'down', 'same'] as const)
      : (['up', 'down'] as const),
  )
</script>

<div
  class="bar"
  role="progressbar"
  aria-valuemin="0"
  aria-valuemax={queue.length}
  aria-valuenow={at}
  aria-label={LIGHT_UI.progress(at + 1, queue.length)}
>
  {#each queue.keys() as i (i)}<i class:done={i < at || (i === at && done)}></i>{/each}
</div>

{#key at}
  {#if entry.again}<p class="light-small">{LIGHT_UI.onceMore}</p>{/if}
  {#if task}
    {#if task.kind === 'choice'}
      <h2>{LIGHT_UI.whichEnzyme(task.from, task.to)}</h2>
      <Choices options={task.options} onanswer={answerStep} />
    {:else}
      <h2>{LIGHT_UI.where(task.enzyme)}</h2>
      <p>{LIGHT_UI.pickOnMap}</p>
    {/if}
  {:else if item.kind === 'alarm'}
    <h2>{item.alarm.title}</h2>
    <p>{item.alarm.prompt}</p>
    <Predict
      rows={item.alarm.outcomes.map((outcome) => ({
        id: outcome.name,
        name: outcome.name,
        right: [outcome.change],
        why: [outcome.why],
      }))}
      words={alarmWords.map((id) => ({ id, text: CHANGE_WORDS[id] }))}
      onanswer={answerAlarm}
    />
    {#if done && item.alarm.review.note}
      <p class="light-small">{item.alarm.review.note}</p>
    {/if}
  {:else if item.kind === 'signal'}
    <h2>{conditionHeadline(item.item)}</h2>
    <p>{LIGHT_UI.signal}</p>
    <Predict
      rows={item.item.rows.map((row) => ({
        id: row.key,
        name: row.label,
        note: tissuesText(row),
        right: [
          row.expected,
          ...(['activates', 'inhibits', 'none'] as const).filter(
            (sign) => sign !== row.expected && scoreRow(row, sign) === 1,
          ),
        ],
        why: explanationLines(row).map((line) =>
          line.head ? `${line.head}: ${line.note}` : line.note,
        ),
      }))}
      words={(['activates', 'inhibits', 'none'] as const).map((id) => ({
        id,
        text: EFFECT_WORDS[id],
      }))}
      onanswer={answerSignal}
    />
  {:else if examTask}
    <ExamTaskPanel task={examTask} {seed} {code} onanswer={answerExam} />
  {/if}
{/key}

{#if done}
  {#if verdict}<p class="light-verdict" role="status">{verdict}</p>{/if}
  <button class="light-go" bind:this={button} onclick={onward}>
    {at + 1 >= queue.length ? LIGHT_UI.finish : LIGHT_UI.onward}
  </button>
{/if}

<style>
  .bar {
    display: flex;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
  }

  .bar i {
    flex: 1;
    height: 5px;
    border-radius: var(--radius-full);
    background: var(--light-near-deep);
    transition: background 0.4s;
  }

  .bar .done {
    background: var(--light-on);
  }
</style>
