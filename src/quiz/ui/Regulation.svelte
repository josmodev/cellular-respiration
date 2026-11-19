<!--
  Hva skjer når …: gitt et hormon, et forhold eller et stoff, avgjør for hvert enzym om
  det aktiveres, hemmes eller ikke påvirkes. Etter sjekk vises mekanisme, vev og
  begrunnelse fra innholdet.

  Der kildene er uenige om en rad (content/questions/areas.yaml, `contested`), godtas
  også «påvirkes ikke», og notatet om uenigheten vises sammen med fasiten.

  Tastatur: Tab går mellom enzymene, piltastene velger, Enter sjekker og går videre.

  Props
    catalog  alt som kan øves på
    chips    vis «Utkast» på hver oppgave. Av når alt i Øv er utkast: da står det øverst.

  Oppgavene lages av `regulation`-innføringene i content/reactions (src/quiz/regulation.ts).
-->
<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { MECHANISM_LABELS, tissueLabel } from '../../map/nb'
  import { reactionOnMap } from '../../model/graph'
  import { loadGraph } from '../../model/load'
  import { formatRoute } from '../../store/route'
  import { type Catalog, inScope, isDraftRegulation, practiceOrder } from '../catalog'
  import { quizProgress } from '../progress.svelte'
  import {
    CONDITION_LABELS,
    conditionText,
    type Expected,
    type RegulationItem,
    type RegulationRow,
    regulationItemUpTo,
    scoreRow,
  } from '../regulation'
  import { capitalize, joinList } from '../text'
  import { bringIntoView, hasModifier, isActivatable, isTyping } from './keys'
  import { todayLine } from './today'

  interface Props {
    catalog: Catalog
    chips: boolean
  }

  let { catalog, chips }: Props = $props()

  const { graph } = loadGraph()

  const CHOICES: { value: Expected; label: string }[] = [
    { value: 'activates', label: 'aktiveres' },
    { value: 'inhibits', label: 'hemmes' },
    { value: 'none', label: 'påvirkes ikke' },
  ]
  const EXPECTED_LABELS: Record<Expected, string> = {
    activates: 'aktiveres',
    inhibits: 'hemmes',
    none: 'påvirkes ikke',
  }

  const settings = $derived(quizProgress.settings)
  // Med pensumfilter stilles bare radene som er forelest til og med den moduluken.
  const pool = $derived(
    catalog.regulation
      .filter((item) => inScope(settings, item.week, [item.area.id]))
      .map((item) => regulationItemUpTo(item, settings.uptoWeek))
      .filter((item) => item !== null),
  )

  /** Resultatet for en hel oppgave: prøvd når alle radene er prøvd, og da snittet av dem. */
  function itemResults(
    items: readonly RegulationItem[],
  ): Record<string, { history: { d: string; s: number }[] }> {
    const results = quizProgress.current.results
    const out: Record<string, { history: { d: string; s: number }[] }> = {}
    for (const item of items) {
      const lasts = item.rows.map((row) => results[row.key]?.history.at(-1))
      if (lasts.some((last) => last === undefined)) continue
      const known = lasts.filter((last) => last !== undefined)
      const s = known.reduce((sum, last) => sum + last.s, 0) / known.length
      const d = known.map((last) => last.d).sort()[0]
      out[item.id] = { history: [{ d, s }] }
    }
    return out
  }

  let queue = $state<RegulationItem[]>([])
  let at = $state(0)

  function rebuild(): void {
    queue = practiceOrder(
      pool,
      (item) => item.id,
      untrack(() => itemResults(pool)),
    )
    at = 0
  }

  $effect(() => {
    void pool
    untrack(rebuild)
  })

  const item = $derived(queue[at])
  const answers = new SvelteMap<string, Expected>()
  let checked = $state(false)
  /** Kvitteringen etter «Sjekk»: at svaret er lagret, og hvor dagsmålet står. */
  let saved = $state<string | null>(null)

  let cardBox = $state<HTMLElement>()
  let nextButton = $state<HTMLButtonElement>()

  $effect(() => {
    void item?.id
    untrack(() => {
      answers.clear()
      checked = false
      saved = null
    })
  })

  const complete = $derived(item ? item.rows.every((row) => answers.has(row.key)) : false)
  const right = $derived(
    item ? item.rows.reduce((sum, row) => sum + scoreRow(row, answers.get(row.key)), 0) : 0,
  )

  async function check(): Promise<void> {
    if (!item || !complete || checked) return
    checked = true
    const scores: Record<string, number> = {}
    for (const row of item.rows) scores[row.key] = scoreRow(row, answers.get(row.key))
    // Oppgaven som helhet får også sitt resultat og sin repetisjonstilstand (SPEC 5.2).
    scores[item.id] = right / item.rows.length
    quizProgress.answer(scores)
    saved = `Lagret. ${todayLine()}`
    await tick()
    nextButton?.focus({ preventScroll: true })
  }

  async function advance(): Promise<void> {
    if (at + 1 < queue.length) at += 1
    else rebuild()
    await tick()
    cardBox?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus({ preventScroll: true })
    bringIntoView(cardBox)
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || !item || event.key !== 'Enter') return
    if (hasModifier(event) || isTyping(event.target) || isActivatable(event.target)) return
    event.preventDefault()
    if (checked) void advance()
    else void check()
  }

  function tissuesText(row: RegulationRow): string {
    return row.tissues.length > 0 ? `i ${joinList(row.tissues.map(tissueLabel))}` : ''
  }

  /** Linjene som forklarer fasiten for én rad, hentet fra innføringene i innholdet. */
  function explanation(row: RegulationRow): { head: string; via?: string; note: string }[] {
    return row.entries.map((entry) => {
      const where =
        entry.tissues && entry.tissues.length > 0
          ? `, ${joinList(entry.tissues.map(tissueLabel))}`
          : ''
      const label = MECHANISM_LABELS[entry.mechanism]
      // Begynner notatet med navnet på mekanismen, står det ikke to ganger.
      const repeats = entry.note.toLocaleLowerCase('nb').startsWith(label.toLocaleLowerCase('nb'))
      return {
        head: repeats && !where ? '' : `${capitalize(label)}${where}`,
        ...(entry.via ? { via: entry.via } : {}),
        note: entry.note,
      }
    })
  }

  /**
   * Sant når notatet på raden sier at fasiten ikke står i forelesningen. Da er ikke
   * kildene uenige: forelesningen sier bare ingenting om det.
   */
  function notLectured(row: RegulationRow): boolean {
    return row.contested?.startsWith('Ikke fra forelesning') ?? false
  }

  /** «Riktig: aktiveres.», eller forklaringen når «påvirkes ikke» er godtatt som riktig. */
  function verdict(row: RegulationRow, given: Expected | undefined): string {
    const correct = scoreRow(row, given) === 1
    if (correct && given !== row.expected) {
      const why = notLectured(row) ? 'fasiten står ikke i forelesningen' : 'kildene er uenige'
      return `Godtatt: ${why}. Innholdet sier «${EXPECTED_LABELS[row.expected]}».`
    }
    return `${correct ? 'Riktig' : 'Feil'}: ${EXPECTED_LABELS[row.expected]}.`
  }
</script>

<svelte:window {onkeydown} />

<section class="ov-task" aria-label="Hva skjer når">
  <div class="tools ov-muted ov-small">
    <span>Laget av reguleringen som står i innholdet. Velg for hvert enzym.</span>
    {#if queue.length > 0}<span>Oppgave {at + 1} av {queue.length}</span>{/if}
  </div>

  {#if !item}
    <p class="ov-panel ov-empty">
      Ingen reguleringsoppgaver i dette utvalget. Velg et annet område eller en senere moduluke.
    </p>
  {:else}
    <article class="ov-panel card" bind:this={cardBox}>
      <p class="ov-meta">
        <span>{item.area.name.nb}</span>
        <span class="sep" aria-hidden="true">·</span>
        <span>Moduluke {item.week}</span>
        {#if chips && isDraftRegulation(item)}
          <span class="badge badge-draft" title="Laget av innhold som ikke er kontrollert ennå.">
            Utkast
          </span>
        {/if}
      </p>
      <p class="ov-topic">{CONDITION_LABELS[item.condition]}</p>
      <p class="ov-prompt condition">{capitalize(conditionText(item))}</p>
      <p class="lead">Hva skjer med hvert av disse enzymene?</p>

      <ul class="rows">
        {#each item.rows as row (row.key)}
          {@const given = answers.get(row.key)}
          {@const ok = checked && scoreRow(row, given) === 1}
          <li class="row" class:right={checked && ok} class:wrong={checked && !ok}>
            <div class="name">
              <span class="enzyme">{row.label}</span>
              {#if row.sublabel}<span class="ov-muted ov-small">{row.sublabel}</span>{/if}
              {#if row.tissues.length > 0}
                <span class="ov-muted ov-small">{tissuesText(row)}</span>
              {/if}
            </div>
            <div class="choices" role="radiogroup" aria-label={row.label}>
              {#each CHOICES as choice (choice.value)}
                <label class="choice" class:picked={given === choice.value}>
                  <input
                    type="radio"
                    name={row.key}
                    value={choice.value}
                    checked={given === choice.value}
                    disabled={checked}
                    onchange={() => answers.set(row.key, choice.value)}
                  />
                  {choice.label}
                </label>
              {/each}
            </div>
            {#if checked}
              <div class="feedback">
                <p class="verdict">
                  <span class="mark" aria-hidden="true">{ok ? '✓' : '✗'}</span>
                  {verdict(row, given)}
                </p>
                {#if row.contested}
                  <p class="contested ov-small">
                    {#if !notLectured(row)}<strong>Kildene er uenige.</strong>{/if}
                    {row.contested} Her regnes også «påvirkes ikke» som riktig.
                  </p>
                {/if}
                {#if row.entries.length === 0}
                  <p class="ov-muted ov-small">
                    Innholdet har ingen regulering av dette enzymet med {conditionText(item)}.
                  </p>
                {:else}
                  {#each explanation(row) as line, i (i)}
                    <p class="why">
                      {#if line.head}<strong>{line.head}.</strong>{/if}
                      {line.note}
                      {#if line.via}<span class="via">{line.via}</span>{/if}
                    </p>
                  {/each}
                {/if}
                {#if reactionOnMap(graph, row.reaction.id)}
                  <a
                    class="ov-small"
                    href={formatRoute({ view: 'map', reaction: row.reaction.id })}
                  >
                    Vis på kartet
                  </a>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>

      {#if !checked}
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" disabled={!complete} onclick={check}>
            Sjekk
          </button>
          <button type="button" class="ov-btn quiet" onclick={advance}>Hopp over</button>
          {#if !complete}
            <span class="ov-muted ov-small">Velg for alle enzymene først.</span>
          {/if}
        </div>
        <p class="ov-keys">Taster: Tab mellom enzymene · piltaster velger · Enter sjekker</p>
      {:else}
        <p class="ov-score" aria-live="polite">
          <strong>{right} av {item.rows.length}</strong> riktige.
          <span class="ov-muted ov-small">{saved ?? ''}</span>
        </p>
        <div class="ov-actions">
          <button type="button" class="ov-btn primary" bind:this={nextButton} onclick={advance}>
            Neste
          </button>
          <span class="ov-keys">Enter går videre</span>
        </div>
      {/if}
    </article>
  {/if}
</section>

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.3rem 1rem;
  }

  .card {
    display: grid;
    gap: 0.6rem;
  }

  .condition {
    font-size: 1.35rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .lead {
    margin: 0;
  }

  .rows {
    display: grid;
    gap: 0.5rem;
    margin: 0.25rem 0 0.25rem;
    padding: 0;
    list-style: none;
  }

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem 1rem;
    padding: 0.6rem 0.7rem;
    border: 1px solid var(--border);
    border-left-width: 3px;
    border-radius: var(--radius);
  }

  .row.right {
    border-left-color: var(--activator);
  }

  .row.wrong {
    border-left-color: var(--inhibitor);
  }

  .name {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .enzyme {
    font-weight: 600;
  }

  .choices {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .choice {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.6rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 0.92rem;
    cursor: pointer;
    white-space: nowrap;
  }

  .choice.picked {
    background: var(--surface);
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 600;
  }

  .choice input {
    margin: 0;
    accent-color: var(--accent);
  }

  .feedback {
    grid-column: 1 / -1;
    display: grid;
    gap: 0.3rem;
    padding-top: 0.5rem;
    border-top: 1px dashed var(--border);
  }

  .feedback p {
    margin: 0;
  }

  .verdict {
    font-weight: 600;
  }

  .right .mark {
    color: var(--activator);
  }

  .wrong .mark {
    color: var(--inhibitor);
  }

  .why {
    font-size: 0.92rem;
  }

  .contested {
    padding: 0.35rem 0.6rem;
    background: var(--surface-2);
    border-left: 3px solid var(--draft-border);
    border-radius: 0 var(--radius) var(--radius) 0;
  }

  .via {
    display: block;
    margin-top: 0.15rem;
    color: var(--text-muted);
  }

  @media (max-width: 40rem) {
    .row {
      grid-template-columns: minmax(0, 1fr);
    }

    /* Tre like brede valg på én linje. */
    .choices {
      display: grid;
      grid-template-columns: 1fr 1fr 1.35fr;
    }

    .choice {
      justify-content: center;
      padding: 0.3rem 0.35rem;
    }
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .choice {
      min-height: 44px;
    }
  }

  /* Smaleste telefoner: «påvirkes ikke» får brytes over to linjer i stedet for å stikke ut. */
  @media (max-width: 23rem) {
    .choices {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.3fr);
      gap: 0.2rem;
    }

    .choice {
      gap: 0.25rem;
      padding: 0.25rem 0.2rem;
      font-size: 0.86rem;
      line-height: 1.15;
      white-space: normal;
    }
  }
</style>
