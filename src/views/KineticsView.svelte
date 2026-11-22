<!--
  Kinetikk: øving på enzymkinetikk og de små termodynamikkregnestykkene fra moduluke 12,
  utenfor kartet. Tre faner:

    Øvelser    oppgaver i eksamensformat med nye tall hver gang
    Lekeplass  Michaelis–Menten og Lineweaver–Burk med glidebrytere
    Begreper   definisjonskort for selvtest

  Props
    graph  det lastede innholdet. Brukes bare til å slå opp kilder.
    tab    fanen som vises, fra adressen (#/kinetikk/<fane>)

  Innholdet kommer fra content/concepts/ og content/kinetics/ og leses i
  src/kinetics/load.ts. Alt er utkast til det er kontrollert mot kilde.
-->
<script lang="ts">
  import Concepts from '../kinetics/ui/Concepts.svelte'
  import Playground from '../kinetics/ui/Playground.svelte'
  import Practice from '../kinetics/ui/Practice.svelte'
  import { loadKinetics } from '../kinetics/load'
  import type { Graph } from '../model/graph'
  import { formatProblem } from '../model/problem'
  import { formatRoute, KINETICS_TABS, type KineticsTab } from '../store/route'

  interface Props {
    graph: Graph
    tab: KineticsTab
  }

  let { graph, tab }: Props = $props()

  const { content, problems } = loadKinetics()

  const TAB_LABELS: Record<KineticsTab, string> = {
    ovelser: 'Øvelser',
    lekeplass: 'Lekeplass',
    begreper: 'Begreper',
  }

  const reviewed = [
    ...content.concepts.map((entry) => entry.review),
    ...content.modifiers.map((entry) => entry.review),
    ...content.exercises.map((entry) => entry.review),
  ]
  const draftCount = reviewed.filter((review) => review.status === 'draft').length
  const checkedCount = reviewed.length - draftCount
</script>

<div class="kinetics">
  <header class="head">
    <div class="title">
      <h1>Kinetikk</h1>
      <p>
        Enzymkinetikk og termodynamikk fra moduluke 12, slik det spørres på eksamen.
        <span
          class="status"
          title="Kontrollstatus for innholdet i Kinetikk. Utkast er ikke kontrollert mot kilde ennå."
        >
          <span class="badge badge-draft">Utkast {draftCount}</span>
          <span class="badge badge-checked">Sjekket {checkedCount}</span>
        </span>
      </p>
    </div>
    <nav class="tabs" aria-label="Deler av Kinetikk">
      {#each KINETICS_TABS as candidate (candidate)}
        <a
          href={formatRoute({ view: 'kinetics', tab: candidate })}
          aria-current={candidate === tab ? 'page' : undefined}
        >
          {TAB_LABELS[candidate]}
        </a>
      {/each}
    </nav>
  </header>

  {#if problems.length > 0}
    <details class="problems">
      <summary>{problems.length} feil i innholdet til Kinetikk</summary>
      <ul>
        {#each problems as problem, i (i)}
          <li>{formatProblem(problem)}</li>
        {/each}
      </ul>
    </details>
  {/if}

  {#if tab === 'lekeplass'}
    <Playground {content} sources={graph.sources} />
  {:else if tab === 'begreper'}
    <Concepts concepts={content.concepts} sources={graph.sources} />
  {:else}
    <Practice {content} sources={graph.sources} />
  {/if}
</div>

<style>
  .kinetics {
    display: grid;
    gap: var(--space-4);
    max-width: 78rem;
    margin: 0 auto;
    padding: var(--space-4) 1.25rem var(--space-12);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-2) var(--space-6);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border);
  }

  /* Visningstittelen i tittelskriften, som «Øv» og panelene. */
  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-tight);
  }

  .title p {
    margin: var(--space-0-5) 0 0;
    color: var(--text-muted);
  }

  .status {
    display: inline-flex;
    gap: var(--space-1);
    margin-left: var(--space-1-5);
    vertical-align: middle;
  }

  .tabs {
    display: flex;
    gap: var(--space-1);
  }

  .tabs a {
    padding: var(--space-1-5) var(--space-3);
    border-radius: var(--radius-md);
    color: var(--text-muted);
    text-decoration: none;
    font-weight: var(--weight-semibold);
  }

  .tabs a:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .tabs a[aria-current='page'] {
    background: var(--surface-2);
    color: var(--text);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  .problems {
    padding: var(--space-1-5) var(--space-3);
    background: var(--problem-bg);
    color: var(--problem-text);
    border: 1px solid var(--problem-border);
    border-radius: var(--radius-md);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .problems summary {
    cursor: pointer;
    font-weight: var(--weight-semibold);
  }

  .problems ul {
    margin: var(--space-1-5) 0 var(--space-1);
    padding-left: 1.2rem;
    font-family: var(--font-code);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  /* Fingervennlige faner på berøringsskjerm og smal skjerm. */
  @media (max-width: 40rem), (pointer: coarse) {
    .tabs a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
  }

  @media (max-width: 40rem) {
    .kinetics {
      padding: var(--space-3) var(--space-3) 2.5rem;
    }

    h1 {
      font-size: var(--fs-xl);
      line-height: var(--lh-xl);
    }

    .tabs a {
      padding: var(--space-1-5) var(--space-3);
    }
  }
</style>
