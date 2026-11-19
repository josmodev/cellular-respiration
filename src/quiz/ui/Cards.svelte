<!--
  Kort: «Dagens økt» med spredt repetisjon. Økten er kortene som har forfalt, pluss et
  begrenset antall nye. Studenten vurderer seg selv etter hvert kort (Igjen, Vanskelig,
  Bra, Lett), og planleggeren bestemmer når kortet kommer igjen.

  Bare «Igjen» og «Vanskelig» tar kortet på nytt i samme økt. «Bra» og «Lett» lar kortet
  hvile til det forfaller, så en økt med ti nye kort er ti svar, ikke tjue.

  Tastatur: mellomrom eller Enter viser svaret, 1–4 vurderer.

  Props
    graph    det lastede innholdet
    catalog  alt som kan øves på
    chips    vis «Utkast» på hvert kort. Av når alt i Øv er utkast: da står det øverst.

  Kortene lages av innholdet (src/quiz/cards.ts). Planleggeren er FSRS (src/quiz/scheduler.ts).
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import type { Graph } from '../../model/graph'
  import { formatRoute } from '../../store/route'
  import { type Card, cardBack, CARD_KIND_LABELS } from '../cards'
  import { type Catalog, inScope, isDraftCard } from '../catalog'
  import { dayKey } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import {
    createFsrsScheduler,
    formatInterval,
    type Grade,
    GRADE_LABELS,
    GRADES,
    planSession,
    repeatsThisSession,
    SAME_SESSION_GRADES,
    SAME_SESSION_MINUTES,
    upcoming,
  } from '../scheduler'
  import { bringIntoView } from './keys'
  import { todayLine } from './today'

  interface Props {
    graph: Graph
    catalog: Catalog
    chips: boolean
  }

  let { graph, catalog, chips }: Props = $props()

  const scheduler = createFsrsScheduler()
  /** Så mange nye kort legges til når man ber om flere etter at økten er ferdig. */
  const EXTRA_NEW = 10

  const settings = $derived(quizProgress.settings)
  const pool = $derived(
    catalog.cards.filter((card) => inScope(settings, card.week, [card.area.id])),
  )

  let queue = $state<Card[]>([])
  let at = $state(0)
  let revealed = $state(false)
  let reviewed = $state(0)
  /** Kortene som er vurdert i økten. Et kort som kom tilbake, telles én gang. */
  const seen = new SvelteSet<string>()
  let plan = $state({ due: 0, fresh: 0, waiting: 0 })
  let now = $state(new Date())

  let grades = $state<HTMLElement>()
  let front = $state<HTMLElement>()

  function introducedToday(): number {
    return quizProgress.current.days[dayKey(new Date())]?.newCards ?? 0
  }

  function start(extraNew = 0): void {
    now = new Date()
    const progress = quizProgress.current
    // «Flere nye kort» er et uttrykkelig valg og går utenom dagsgrensen.
    const session = planSession(
      pool,
      progress.cards,
      now,
      extraNew > 0 ? extraNew : progress.settings.newPerDay,
      extraNew > 0 ? 0 : introducedToday(),
    )
    queue = [...session.due, ...session.fresh]
    plan = { due: session.due.length, fresh: session.fresh.length, waiting: session.waiting }
    at = 0
    revealed = false
    reviewed = 0
    seen.clear()
  }

  // Økten legges når utvalget eller grensen for nye kort endres, ikke etter hvert svar.
  $effect(() => {
    void pool
    void settings.newPerDay
    untrack(() => start())
  })

  const card = $derived(queue[at])
  const srs = $derived(card ? quizProgress.current.cards[card.id] : undefined)
  const preview = $derived(card && revealed ? scheduler.preview(srs, now) : null)

  async function reveal(): Promise<void> {
    now = new Date()
    revealed = true
    await tick()
    // Vurderingsknappene står ofte under kanten av vinduet på en telefon.
    bringIntoView(grades)
  }

  async function grade(value: Grade): Promise<void> {
    if (!card) return
    const moment = new Date()
    // Tilstanden regnes ut fra det som er lagret, som kan være endret i en annen fane.
    const next = quizProgress.card(
      card.id,
      (previous) => scheduler.grade(previous, value, moment),
      value,
      moment,
    )
    reviewed += 1
    seen.add(card.id)
    if (repeatsThisSession(value, next, moment)) queue.push(card)
    at += 1
    revealed = false
    now = moment
    await tick()
    bringIntoView(front)
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, button, a, summary')) return
    if (!card) return
    if (!revealed && (event.key === ' ' || event.key === 'Enter')) {
      event.preventDefault()
      void reveal()
    } else if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
      event.preventDefault()
      void grade(GRADES[Number(event.key) - 1])
    }
  }

  /** Teksten under vurderingen: når kortet kommer tilbake. */
  function whenText(value: Grade, due: Date): string {
    const soon = due.getTime() - now.getTime() <= SAME_SESSION_MINUTES * 60_000
    return SAME_SESSION_GRADES.has(value) && soon ? 'i økten' : formatInterval(now, due)
  }

  const link = $derived.by(() => {
    if (!card) return null
    if (card.reactionId && card.onMap) {
      return {
        href: formatRoute({ view: 'map', reaction: card.reactionId }),
        label: 'Vis på kartet',
      }
    }
    const pathway = card.pathwayId ? graph.pathways.get(card.pathwayId) : undefined
    return pathway
      ? {
          href: formatRoute({ view: 'sheet', pathway: pathway.id }),
          label: `Vis i banearket (${pathway.name.nb})`,
        }
      : null
  })

  const remaining = $derived(Math.max(0, queue.length - at))

  /** Hva som venter av kortene i utvalget når økten er ferdig. */
  const waiting = $derived(
    upcoming(
      pool.map((entry) => entry.id),
      quizProgress.current.cards,
      now,
    ),
  )
</script>

<svelte:window {onkeydown} />

<section class="ov-task" aria-label="Kort">
  <div class="tools">
    <p class="summary">
      <strong>Dagens økt</strong>
      <span class="ov-muted">
        {plan.due} til repetisjon · {plan.fresh} nye
        {#if plan.waiting > 0}· {plan.waiting} nye venter{/if}
      </span>
    </p>
    {#if card}
      <span class="ov-muted ov-small">{remaining} igjen</span>
    {/if}
  </div>
  <p class="ov-muted ov-small rule">
    Kort du svarer Igjen eller Vanskelig på, kommer tilbake sist i økten. De andre hviler til de
    forfaller.
  </p>

  {#if card}
    <article class="ov-panel card">
      <p class="ov-meta" bind:this={front}>
        <span>{CARD_KIND_LABELS[card.kind]}</span>
        <span class="sep" aria-hidden="true">·</span>
        <span>{card.area.name.nb}</span>
        <span class="sep" aria-hidden="true">·</span>
        <span>Moduluke {card.week}</span>
        {#if srs === undefined}<span class="ov-chip">Nytt</span>{/if}
        {#if chips && isDraftCard(graph, card)}
          <span class="badge badge-draft" title="Laget av innhold som ikke er kontrollert ennå.">
            Utkast
          </span>
        {/if}
      </p>
      <p class="ov-prompt front">{card.front}</p>
      {#if card.context}<p class="context ov-muted">{card.context}</p>{/if}

      {#if !revealed}
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" onclick={reveal}>Vis svar</button>
          <span class="ov-muted ov-small hint">Si svaret høyt eller for deg selv først.</span>
        </div>
        <p class="ov-keys">Taster: mellomrom viser svaret · 1–4 vurderer</p>
      {:else}
        <div class="back">
          <ul>
            {#each cardBack(card, settings.uptoWeek) as line, i (i)}
              <li>{line}</li>
            {/each}
          </ul>
          {#if link}
            <a class="ov-small" href={link.href}>{link.label}</a>
          {/if}
        </div>
        <div class="grades" role="group" aria-label="Hvor godt husket du det?" bind:this={grades}>
          {#each GRADES as value, index (value)}
            <button type="button" class="ov-btn grade {value}" onclick={() => grade(value)}>
              <span class="grade-label">{GRADE_LABELS[value]}</span>
              {#if preview}
                <span class="grade-when">{whenText(value, preview[value])}</span>
              {/if}
              <kbd aria-hidden="true">{index + 1}</kbd>
            </button>
          {/each}
        </div>
        <p class="ov-muted ov-small scale">
          Igjen = husket ikke. Vanskelig = husket med strev. Bra = husket. Lett = husket uten å
          nøle. Under står det når kortet kommer tilbake.
        </p>
      {/if}
    </article>
  {:else if pool.length === 0}
    <p class="ov-panel ov-empty">
      Ingen kort i dette utvalget. Velg et annet område eller en senere moduluke over.
    </p>
  {:else}
    <div class="ov-panel done">
      <h2 class="ov-h2">
        {reviewed > 0 ? 'Økten er ferdig' : 'Ingen kort å ta akkurat nå'}
      </h2>
      {#if reviewed > 0}
        <p>
          Du vurderte {seen.size} kort{reviewed > seen.size
            ? `, og ${reviewed - seen.size} av svarene var kort som kom tilbake i økten`
            : ''}. {todayLine()}
        </p>
      {/if}
      <p>
        <strong>Neste repetisjon:</strong>
        {#if waiting.due > 0}
          {waiting.due} kort har forfalt og kan tas nå.
        {/if}
        {#if waiting.today > 0 && waiting.first}
          {waiting.today} kort forfaller senere i dag, det første om {formatInterval(
            now,
            waiting.first,
          )}.
        {/if}
        {#if waiting.tomorrow > 0}
          {waiting.tomorrow} kort forfaller i morgen.
        {/if}
        {#if waiting.due + waiting.today + waiting.tomorrow === 0}
          {#if waiting.first}
            Ingen kort forfaller i dag eller i morgen. Det første kommer om {formatInterval(
              now,
              waiting.first,
            )}.
          {:else}
            Ingen kort er planlagt ennå.
          {/if}
        {/if}
      </p>
      <p class="ov-muted ov-small">
        Et nytt kort regnes som lært når du har svart Bra to ganger, eller Lett én gang.
        {#if plan.waiting > 0}
          {plan.waiting} nye kort venter. Grensen er {settings.newPerDay} nye per dag, og den kan endres
          i oversikten.
        {:else}
          Alle kortene i utvalget er sett.
        {/if}
      </p>
      <div class="ov-actions">
        {#if waiting.due > 0}
          <button type="button" class="ov-btn primary" onclick={() => start()}>
            Ta de {waiting.due} som har forfalt
          </button>
        {:else if waiting.today > 0}
          <button type="button" class="ov-btn" onclick={() => start()}>
            Se etter forfalte kort
          </button>
        {/if}
        {#if plan.waiting > 0}
          <button type="button" class="ov-btn" onclick={() => start(EXTRA_NEW)}>
            Ta {Math.min(EXTRA_NEW, plan.waiting)} nye kort til
          </button>
        {/if}
        <a class="ov-btn quiet" href={formatRoute({ view: 'quiz', tab: 'forklar' })}>
          Ta et spørsmål i eksamensform
        </a>
        <a class="ov-btn quiet" href={formatRoute({ view: 'quiz', tab: 'oversikt' })}>
          Til oversikten
        </a>
      </div>
    </div>
  {/if}
</section>

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.3rem 1rem;
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 0.6rem;
    margin: 0;
  }

  .rule {
    margin: -0.5rem 0 0;
  }

  .card {
    display: grid;
    gap: 0.7rem;
    min-height: 15rem;
    align-content: start;
  }

  .front {
    font-size: 1.2rem;
    font-weight: 600;
  }

  .context {
    margin: 0;
  }

  .hint {
    flex: 1 1 12rem;
  }

  .back {
    display: grid;
    gap: 0.5rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border);
  }

  .back ul {
    display: grid;
    gap: 0.3rem;
    margin: 0;
    padding-left: 1.1rem;
    font-size: 1.05rem;
  }

  .grades {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .grade {
    display: grid;
    gap: 0.05rem;
    justify-items: center;
    padding: 0.45rem 0.3rem;
    position: relative;
  }

  .grade-when {
    font-size: 0.8rem;
    font-weight: 400;
    color: var(--text-muted);
  }

  .grade.again {
    border-bottom: 3px solid var(--inhibitor);
  }

  .grade.hard {
    border-bottom: 3px solid var(--rate-limiting);
  }

  .grade.good {
    border-bottom: 3px solid var(--activator);
  }

  .grade.easy {
    border-bottom: 3px solid var(--accent);
  }

  kbd {
    position: absolute;
    top: 0.2rem;
    right: 0.35rem;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    color: var(--text-muted);
  }

  .scale {
    margin: 0;
  }

  .done p {
    margin: 0 0 0.75rem;
  }

  /*
   * Telefon: vurderingsknappene følger nedre kant av vinduet mens kortet er lengre enn
   * skjermen, så de alltid er innen rekkevidde.
   */
  @media (max-width: 40rem) {
    .grades {
      position: sticky;
      bottom: 0;
      z-index: 1;
      margin: 0 -0.6rem;
      padding: 0.5rem 0.6rem;
      background: var(--surface);
      border-top: 1px solid var(--border);
    }

    /* Tallet ville ligget oppå «Vanskelig» når knappene er smale. */
    kbd {
      display: none;
    }
  }

  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
</style>
