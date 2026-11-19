<!--
  Kartquiz: en liten rute over kartet mens quizen er i gang. To retninger:

    find  ruten viser et navn, og studenten klikker på stasjonen eller enzymet på kartet
    name  kartet flyr til en markert stasjon eller et markert trinn, og studenten sier navnet

  Ruten endrer ikke kartet. Den bruker bare den felles tilstanden i `app`:

    - navnene skjules med «Skjul navn» (app.setHidden)
    - et klikk på en blank etikett avslører navnet (det gjør kartet selv), og ruten leser
      hva som ble avslørt (app.isRevealed) for å vite hva studenten klikket på
    - i retningen `name` velges målet med app.flyTo, som markerer det og flyr dit

  MapView skjuler detaljpanelet mens quizen er i gang, ellers ville panelet vist svaret.

  Plassering: på bred skjerm står ruten øverst til høyre, og MapView lar knapperaden slutte
  til venstre for den. På smalere skjerm (DOCK) fyller knapperaden hele bredden, og ruten
  står nederst som et bunnark. Da melder den høyden sin i `inset`, så kartet holder det
  markerte over ruten og hjørneknappene flytter seg.

  Props
    graph  det lastede innholdet, til navnene
    inset  (bindes) hvor mye av kartets nedre kant ruten dekker, i piksler. 0 når ruten
           står øverst eller quizen ikke er i gang.
-->
<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte'
  import type { Graph } from '../../model/graph'
  import { fullName } from '../../model/names'
  import { app, type EntityRef, type NameGroup } from '../../store/app.svelte'
  import { formatRoute } from '../../store/route'
  import { inPensum } from '../areas'
  import { loadCatalog } from '../catalog'
  import { mapQuiz } from '../mapQuiz.svelte'
  import { type MapPrompt, mapRound, matchesName } from '../mapquiz'
  import { quizProgress } from '../progress.svelte'
  import { sameSelection } from '../weekLink'

  interface Props {
    graph: Graph
    inset?: number
  }

  let { graph, inset = $bindable(0) }: Props = $props()

  /** Under denne bredden står ruten nederst. Samme grense som i stilarket under. */
  const DOCK = '(max-width: 1000px)'
  /** Avstanden fra ruten til kanten av kartet (0.75rem). */
  const MARGIN = 12

  let docked = $state(false)
  let height = $state(0)

  onMount(() => {
    const query = window.matchMedia(DOCK)
    const onChange = (): void => void (docked = query.matches)
    onChange()
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  })

  $effect(() => {
    inset = mapQuiz.active && docked && height > 0 ? height + MARGIN : 0
  })

  const catalog = loadCatalog()
  const ROUND_LENGTH = 15

  const prompt = $derived(mapQuiz.prompt)

  let typed = $state('')
  /** `name`: svaret er vist uten at det som ble skrevet, stemte. Studenten avgjør selv. */
  let undecided = $state(false)

  /** Hva som var skjult før quizen startet, så det kan settes tilbake. */
  let before: { enzymes: boolean; metabolites: boolean; routes: boolean } | null = null

  function groupOf(target: MapPrompt['target']): NameGroup {
    return target === 'enzyme' ? 'enzymes' : 'metabolites'
  }

  function refOf(target: MapPrompt): EntityRef {
    return target.target === 'enzyme' && target.reactionId
      ? { kind: 'reaction', id: target.reactionId }
      : { kind: 'metabolite', id: target.id }
  }

  function hideFor(target: MapPrompt | null): void {
    before ??= {
      enzymes: app.hidden.enzymes,
      metabolites: app.hidden.metabolites,
      routes: app.hidden.routes,
    }
    // Enzymnavn røper stoffene, så de skjules alltid. Stoffnavn står fremme når det er et
    // enzym det spørres om: da er de til hjelp for å finne frem. Veinavn kan gjenta svaret
    // (et veinavn kan være navnet på et enzym eller et stoff), så de skjules alltid. Et klikk
    // avslører et veinavn, så det kan fortsatt brukes til å finne frem.
    app.setHidden('enzymes', true)
    app.setHidden('metabolites', target?.target !== 'enzyme')
    app.setHidden('routes', true)
    app.resetRevealed('enzymes')
    app.resetRevealed('metabolites')
    app.resetRevealed('routes')
  }

  function restore(): void {
    if (!before) return
    app.setHidden('enzymes', before.enzymes)
    app.setHidden('metabolites', before.metabolites)
    app.setHidden('routes', before.routes)
    app.resetRevealed('enzymes')
    app.resetRevealed('metabolites')
    app.resetRevealed('routes')
    before = null
  }

  // Ny oppgave: skjul navnene på nytt, og fly til målet når det er det som skal navngis.
  $effect(() => {
    const active = mapQuiz.active
    const current = mapQuiz.prompt
    untrack(() => {
      typed = ''
      undecided = false
      if (!active) {
        restore()
        return
      }
      hideFor(current)
      if (current?.mode === 'name') app.flyTo(refOf(current))
      else app.select(null)
    })
  })

  onDestroy(restore)

  // `find`: et klikk på en blank etikett avslører den. Det første som avsløres i riktig
  // gruppe, er svaret.
  $effect(() => {
    void app.revealedCount
    const current = mapQuiz.prompt
    if (!current || current.mode !== 'find' || mapQuiz.answer !== null) return
    const group = groupOf(current.target)
    const clicked = catalog.mapPrompts.find(
      (candidate) =>
        candidate.mode === 'find' &&
        candidate.target === current.target &&
        app.isRevealed(group, candidate.id),
    )
    if (!clicked) return
    untrack(() => settle(clicked.id === current.id, fullName(clicked.name)))
  })

  function settle(correct: boolean, given: string | null): void {
    const current = mapQuiz.prompt
    if (!current || mapQuiz.answer !== null) return
    mapQuiz.settle(correct ? 'correct' : 'wrong', given)
    quizProgress.answer({ [current.key]: correct ? 1 : 0 })
    undecided = false
    // Navnet står fremme etter svaret, så man ser hva som var riktig.
    app.reveal(groupOf(current.target), current.id)
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault()
    const current = mapQuiz.prompt
    if (!current || mapQuiz.answer !== null) return
    if (matchesName(typed, current.name)) settle(true, typed)
    else {
      undecided = true
      app.reveal(groupOf(current.target), current.id)
    }
  }

  function showWhere(): void {
    const current = mapQuiz.prompt
    if (current) app.flyTo(refOf(current))
  }

  function restart(): void {
    const mode = mapQuiz.mode
    const settings = quizProgress.settings
    const pool = catalog.mapPrompts.filter(
      (candidate) =>
        candidate.mode === mode &&
        (candidate.week === undefined || inPensum(candidate.week, settings.uptoWeek)),
    )
    mapQuiz.start(mode, mapRound(pool, Date.now()).slice(0, ROUND_LENGTH))
  }

  function stop(): void {
    mapQuiz.stop()
    app.select(null)
  }

  const kindWord = $derived(prompt?.target === 'enzyme' ? 'enzymet' : 'stoffet')
  const graphName = $derived(
    prompt
      ? prompt.target === 'enzyme'
        ? graph.enzymes.get(prompt.id)?.name
        : graph.metabolites.get(prompt.id)?.name
      : undefined,
  )
  const answerName = $derived(graphName ? fullName(graphName) : '')

  // Oppgavene følger pensumvalget i Øv, ikke ukevalget på kartet. Viser kartet en annen
  // moduluke, kan det som spørres om, stå grått der. Da sier ruten hvorfor.
  const pensum = $derived(quizProgress.settings.uptoWeek)
  const weekDiffers = $derived(app.week !== null && !sameSelection(app.week, pensum))
  const pensumText = $derived(
    pensum === null ? 'alt som er lagt inn' : `til og med moduluke ${pensum}`,
  )
</script>

{#if mapQuiz.active}
  <section class="mq" aria-label="Kartquiz" bind:offsetHeight={height}>
    <header>
      <strong>Kartquiz</strong>
      {#if prompt}
        <span class="count">{mapQuiz.at + 1} av {mapQuiz.round.length}</span>
      {/if}
      <span class="right">{mapQuiz.correct} riktige</span>
      <a class="back" href={formatRoute({ view: 'quiz', tab: 'oversikt' })} onclick={stop}>
        Tilbake til Øv
      </a>
      <button type="button" class="close" onclick={stop}>Avslutt</button>
    </header>

    {#if weekDiffers && !mapQuiz.finished && prompt}
      <p class="week-note">
        Oppgavene følger pensum i Øv ({pensumText}), ikke ukevalget på kartet.
        <button type="button" class="link" onclick={() => app.setWeek(null)}>
          Vis alle moduluker på kartet
        </button>
      </p>
    {/if}

    {#if mapQuiz.finished || !prompt}
      <p class="task">
        {#if mapQuiz.round.length === 0}
          Det er ingenting på kartet å spørre om i dette utvalget.
        {:else}
          Runden er ferdig: <strong>{mapQuiz.correct} av {mapQuiz.answered}</strong> riktige.
        {/if}
      </p>
      <p class="hint">Kartquizen teller mot dagsmålet, men ikke i «Hvor står jeg?».</p>
      <div class="actions">
        {#if mapQuiz.round.length > 0}
          <button type="button" class="main" onclick={restart}>Ny runde</button>
        {/if}
        <a href={formatRoute({ view: 'quiz', tab: 'oversikt' })} onclick={stop}>Tilbake til Øv</a>
      </div>
    {:else if prompt.mode === 'find'}
      <p class="task">
        Klikk på {kindWord}
        <strong>{answerName}</strong>
      </p>
      {#if mapQuiz.answer === null}
        <p class="hint">
          {prompt.target === 'enzyme'
            ? 'Enzymnavnene er skjult. Zoom inn til de blanke etikettene vises, og klikk på den riktige.'
            : 'Navnene er skjult. Klikk på den blanke etiketten du mener er riktig.'}
        </p>
        <div class="actions">
          <button type="button" onclick={() => settle(false, null)}>Vet ikke</button>
        </div>
      {:else}
        <p class="verdict" class:ok={mapQuiz.answer === 'correct'} role="status">
          {#if mapQuiz.answer === 'correct'}
            ✓ Riktig.
          {:else if mapQuiz.given}
            ✗ Du klikket på {mapQuiz.given}.
          {:else}
            ✗ Ikke besvart.
          {/if}
        </p>
        <div class="actions">
          <button type="button" class="main" onclick={() => mapQuiz.next()}>Neste</button>
          {#if mapQuiz.answer === 'wrong'}
            <button type="button" onclick={showWhere}>Vis hvor det er</button>
          {/if}
        </div>
      {/if}
    {:else}
      <p class="task">
        {prompt.target === 'enzyme'
          ? 'Hvilket enzym katalyserer det markerte trinnet?'
          : 'Hva heter det markerte stoffet?'}
      </p>
      {#if mapQuiz.answer === null && !undecided}
        <form onsubmit={submit}>
          <input
            type="text"
            bind:value={typed}
            aria-label="Navnet"
            placeholder="Skriv navnet (norsk, engelsk eller forkortelse)"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
          />
          <div class="actions">
            <button type="submit" class="main">Sjekk</button>
            <button type="button" onclick={() => settle(false, null)}>Vet ikke</button>
          </div>
        </form>
      {:else if undecided}
        <p class="verdict" role="status">
          Svaret er <strong>{answerName}</strong>. Du skrev «{typed}».
        </p>
        <div class="actions">
          <button type="button" onclick={() => settle(true, typed)}>Jeg hadde riktig</button>
          <button type="button" class="main" onclick={() => settle(false, typed)}>
            Jeg tok feil
          </button>
        </div>
      {:else}
        <p class="verdict" class:ok={mapQuiz.answer === 'correct'} role="status">
          {mapQuiz.answer === 'correct' ? '✓ Riktig:' : '✗ Riktig svar:'}
          <strong>{answerName}</strong>
        </p>
        <div class="actions">
          <button type="button" class="main" onclick={() => mapQuiz.next()}>Neste</button>
        </div>
      {/if}
    {/if}
  </section>
{/if}

<style>
  /*
   * Øverst til høyre på kartflaten. Knapperaden til kartet slutter til venstre for ruten
   * mens quizen er i gang (MapView, `.toolbar.beside-quiz`), og bruker bredden her.
   */
  .mq {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    z-index: 3;
    display: grid;
    gap: 0.45rem;
    width: 22rem;
    max-width: calc(100% - 1.5rem);
    padding: 0.6rem 0.7rem 0.7rem;
    background: var(--surface);
    border: 1px solid var(--accent);
    border-radius: calc(var(--radius) + 3px);
    box-shadow: var(--shadow);
    font-size: 0.9rem;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem 0.6rem;
  }

  .count,
  .right {
    color: var(--text-muted);
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .back {
    margin-left: auto;
    font-size: 0.86rem;
    white-space: nowrap;
  }

  p {
    margin: 0;
  }

  .task {
    font-size: 1rem;
    line-height: 1.4;
  }

  .hint {
    color: var(--text-muted);
    font-size: 0.82rem;
  }

  .week-note {
    padding: 0.3rem 0.5rem;
    background: var(--draft-bg);
    border: 1px solid var(--draft-border);
    border-radius: var(--radius);
    color: var(--draft-text);
    font-size: 0.82rem;
  }

  button.link {
    min-height: 0;
    padding: 0;
    background: none;
    border: 0;
    color: inherit;
    font-size: inherit;
    font-weight: 600;
    text-decoration: underline;
  }

  .verdict {
    color: var(--inhibitor);
    font-weight: 600;
  }

  .verdict.ok {
    color: var(--activator);
  }

  .verdict strong {
    color: var(--text);
  }

  form {
    display: grid;
    gap: 0.45rem;
  }

  input {
    width: 100%;
    padding: 0.4rem 0.55rem;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.6rem;
  }

  button {
    padding: 0.3rem 0.7rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    border-color: var(--accent);
  }

  button.main {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-contrast);
  }

  /*
   * Smalere skjerm: knapperaden og ukevalget fyller hele bredden øverst, så ruten står
   * nederst, som et bunnark. Kartets hjørneknapper viker (MapView leser `inset`).
   */
  @media (max-width: 1000px) {
    .mq {
      top: auto;
      right: 0.75rem;
      bottom: 0.75rem;
      left: 0.75rem;
      width: auto;
      max-width: 26rem;
      margin-inline: auto;
    }

    /* «Avslutt» står igjen. Lenken tilbake til Øv står i menyen og når runden er ferdig. */
    header .back {
      display: none;
    }

    .close {
      margin-left: auto;
    }
  }

  /*
   * Telefon: ruten skal være lav, så det er kart igjen mellom knapperaden og ruten.
   * Hintet om å zoome står alt under knapperaden til kartet.
   */
  @media (max-width: 40rem) {
    .mq {
      gap: 0.35rem;
      padding: 0.5rem 0.6rem 0.6rem;
    }

    .hint {
      display: none;
    }

    .week-note {
      padding: 0.25rem 0.45rem;
      font-size: 0.78rem;
    }
  }

  @media (max-width: 40rem), (pointer: coarse) {
    button:not(.link),
    input {
      min-height: 40px;
    }
  }
</style>
