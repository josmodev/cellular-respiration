<!--
  Informasjonspanelet for ett trinn: reaksjonen og enzymet som katalyserer den (design/
  SPEC.md 3.3). Vises både når reaksjonen og når enzymet er valgt. All tekst kommer fra
  innholdet (content/), og alle tall regnes ut fra støkiometrien (src/derive/energy.ts).

  Tre faner:
    Oversikt    ingress, likning, nøkkeltall, regulering i kort form, «Må kunne»,
                huskeregel og seksjonene Strukturformler · Forklaring · Kofaktorer ·
                Delenzymer · 3D-struktur
    Regulering  aktivatorer og hemmere, og isoenzymene
    Kilder      moduluken og kildene for hver enhet (reaksjonen, enzymet, uthevingen)

  Det som før stod i panelet, står fortsatt her: det er bare prioritert og gruppert.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { onMount, tick } from 'svelte'
  import type { FocusScope } from '../../derive/focus'
  import { ledgerEntries, reactionLedger, type LedgerEntry } from '../../derive/energy'
  import { weekIndex } from '../../derive/moduleWeeks'
  import { type Graph, pathwaysOfReaction, productsOf, substratesOf } from '../../model/graph'
  import { fullName, nameTerm, shortName } from '../../model/names'
  import type { Reaction, Regulation } from '../../model/schema'
  import { app, type SelectableKind } from '../../store/app.svelte'
  import { getStructure, pairOf } from '../../structure'
  import Icon from '../../ui/Icon.svelte'
  import { SHOW_SUBUNITS_EVENT } from '../complex'
  import { chipLabel } from '../labels'
  import {
    COFACTOR_ROLE_LABELS,
    FLAG_LABELS,
    formatNumber,
    formatSigned,
    PANEL_UI,
    reactionKind,
    tissueLabel,
    UI,
  } from '../nb'
  import CofactorStructures from './CofactorStructures.svelte'
  import Disclosure from './Disclosure.svelte'
  import HeldText from './HeldText.svelte'
  import AdditionNote from './AdditionNote.svelte'
  import {
    additionParts,
    firstSentence,
    hasAddition,
    panelStatus,
    reactionFamily,
    sectionFlags,
  } from './info'
  import KeyTiles, { type Tile } from './KeyTiles.svelte'
  import MoreText from './MoreText.svelte'
  import MustKnow from './MustKnow.svelte'
  import PanelEquation from './PanelEquation.svelte'
  import PanelHeader, { type HeaderTag } from './PanelHeader.svelte'
  import PanelTabs from './PanelTabs.svelte'
  import ProteinSection from './ProteinSection.svelte'
  import ReactionStructures from './ReactionStructures.svelte'
  import RegRow from './RegRow.svelte'
  import RegSummary from './RegSummary.svelte'
  import { sectionOpen } from './sections.svelte'
  import { metaboliteHidden, stepEyebrowParts, textHeld } from './selftest'
  import SourcesPane from './SourcesPane.svelte'
  import SubunitList from './SubunitList.svelte'

  interface Props {
    graph: Graph
    reaction: Reaction
    /** «Fokuser» i hodet: veiene det valgte står i. */
    focus?: { kind: SelectableKind; choices: readonly string[]; focus: FocusScope | null }
    /** Bytte mellom trinnene et enzym katalyserer, under hodet. */
    switcher?: Snippet
  }

  let { graph, reaction, focus, switcher }: Props = $props()

  type TabId = 'overview' | 'regulation' | 'sources'
  let tab = $state<TabId>('overview')
  let tabsEl = $state<PanelTabs<TabId>>()

  // Et klikk på tegnet for komplekset på kartet (E1, E2, E3) åpner «Delenzymer» og ruller
  // dit, og raden blinker kort så man ser hvor man havnet.
  let subunitsOpen = $state(sectionOpen('subunits'))
  // Kofaktorene står som tekst i siden (Ctrl+F finner dem); strukturformlene tegnes når
  // seksjonen er åpen.
  let cofactorsOpen = $state(sectionOpen('cofactors'))
  let subunitsFlash = $state(false)
  onMount(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const show = () => {
      tab = 'overview'
      subunitsOpen = true
      void tick().then(() => {
        const el = document.querySelector<HTMLElement>('.ip-panel [data-section="subunits"]')
        if (!el) return
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
        subunitsFlash = true
        clearTimeout(timer)
        timer = setTimeout(() => (subunitsFlash = false), 1800)
      })
    }
    window.addEventListener(SHOW_SUBUNITS_EVENT, show)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(SHOW_SUBUNITS_EVENT, show)
    }
  })

  const enzyme = $derived(reaction.enzyme ? (graph.enzymes.get(reaction.enzyme) ?? null) : null)
  /** Modulukene trinnet hører til, og støtteukene som markerer det (src/derive/moduleWeeks.ts). */
  const weeks = $derived(weekIndex(graph).reactions.get(reaction.id))
  const supportWeeks = $derived(weekIndex(graph).support.get(reaction.id) ?? [])
  const hits = $derived(
    pathwaysOfReaction(graph, reaction.id).filter((h) => h.pathway.status === 'active'),
  )

  const sides = $derived({
    mainIn: substratesOf(reaction, 'forward', 'main'),
    mainOut: productsOf(reaction, 'forward', 'main'),
  })

  /** Regnskapet uten hovedstoffene: det trinnet koster og gir i kofaktorer. */
  function coLedger(times: number, dir: 'forward' | 'reverse' = 'forward'): LedgerEntry[] {
    return ledgerEntries(graph, reactionLedger(reaction, dir, times)).filter(
      (e) => e.metabolite?.kind !== 'main',
    )
  }

  const perPass = $derived(coLedger(1))
  const perPathway = $derived(
    hits
      .filter((h) => h.step.times !== 1)
      .map((h) => {
        // Under selvtest: et skjult veinavn eller stoff (`per`) står ikke i regnestykket.
        const per =
          h.pathway.per && !metaboliteHidden(graph, h.pathway.per)
            ? graph.metabolites.get(h.pathway.per)?.name.nb
            : undefined
        const name = app.isHidden('routes', h.pathway.id) ? UI.hiddenStep : h.pathway.name.nb
        return {
          id: `${h.pathway.id}:${h.index}`,
          label: `${name}: ×${formatNumber(h.step.times)}${per ? ` per ${per}` : ''}`,
          entries: coLedger(h.step.times, h.step.dir),
        }
      })
      .filter((row) => row.entries.length > 0),
  )

  const entryName = (entry: LedgerEntry) =>
    metaboliteHidden(graph, entry.id)
      ? '?'
      : entry.metabolite
        ? shortName(entry.metabolite.name)
        : entry.id

  /**
   * Fortegnet farges bare for bærere som finnes i to former (ATP og ADP, NAD⁺ og NADH):
   * paret står i strukturfilene (`pair`), ikke i koden.
   */
  function carrier(id: string): boolean {
    const structure = getStructure(id)
    return structure !== undefined && pairOf(structure) !== undefined
  }

  /** Høyst fire tall fra regnskapet som fliser; resten står i regnestykket. */
  const TILE_LIMIT = 4
  const tiles = $derived.by((): Tile[] => {
    const out: Tile[] = perPass.slice(0, TILE_LIMIT).map((entry) => ({
      key: entry.id,
      value: formatSigned(entry.amount),
      unit: entryName(entry),
      label: entry.amount < 0 ? PANEL_UI.used : PANEL_UI.made,
      tone: carrier(entry.id) ? (entry.amount > 0 ? 'gain' : 'cost') : null,
    }))
    if (reaction.deltaG0 !== undefined) {
      out.push({
        key: 'delta-g',
        value: formatSigned(reaction.deltaG0),
        unit: PANEL_UI.kjPerMol,
        label: PANEL_UI.deltaG,
        wide: true,
      })
    }
    return out
  })

  function isozymeName(regulation: Regulation): string | null {
    if (!regulation.isozyme) return null
    const isozyme = enzyme?.isozymes.find((i) => i.id === regulation.isozyme)
    return isozyme ? isozyme.name.nb : regulation.isozyme
  }

  function regulatorName(regulation: Regulation): string {
    const metabolite = graph.metabolites.get(regulation.by)
    return metabolite ? fullName(metabolite.name) : regulation.by
  }

  const activators = $derived(reaction.regulation.filter((r) => r.effect === 'activates'))
  const inhibitors = $derived(reaction.regulation.filter((r) => r.effect === 'inhibits'))
  const summaryItems = $derived(
    reaction.regulation.map((r) => ({
      effect: r.effect,
      name: chipLabel(graph, r),
      indirect: r.mechanism === 'indirect',
      hidden: metaboliteHidden(graph, r.by),
    })),
  )

  /* ---------- hodet ---------- */

  const kind = $derived(reactionKind(reaction))
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
  /** «hastighetsbegrensende (rate-limiting)» → teksten og fagtermen hver for seg. */
  function labelParts(label: string): { text: string; term?: string } {
    const m = /^(.*?) \((.+)\)$/.exec(label)
    return m ? { text: cap(m[1]), term: m[2] } : { text: cap(label) }
  }
  /** Stoffet gradienten er av («H⁺»), fra drivenBy i innholdet. */
  const driver = $derived.by(() => {
    const id = reaction.drivenBy[0]?.m
    const metabolite = id ? graph.metabolites.get(id) : undefined
    return metabolite ? shortName(metabolite.name) : (id ?? '')
  })
  const tags = $derived.by((): HeaderTag[] => {
    const addition = reaction.reversibleInLecture === false ? UI.notFromLecture : undefined
    const out: HeaderTag[] = []
    if (kind === 'irreversible') {
      out.push({
        key: 'kind',
        text: cap(UI.irreversible),
        tone: 'red',
        micro: 'irreversible',
        addition,
      })
    } else if (kind === 'reversible') {
      out.push({ key: 'kind', text: cap(UI.reversible), tone: 'neutral', addition })
    } else if (kind === 'transport') {
      out.push({ key: 'kind', text: cap(UI.transportTag), tone: 'neutral' })
    } else {
      out.push({ key: 'kind', text: cap(UI.drivenTag(driver)), tone: 'neutral' })
    }
    if (reaction.flags.includes('rate-limiting')) {
      out.push({
        key: 'rate-limiting',
        ...labelParts(FLAG_LABELS['rate-limiting']),
        tone: 'amber',
        micro: 'rate-limiting',
      })
    }
    // Transport står allerede i merket for hva slags trinn det er.
    for (const flag of reaction.flags) {
      if (flag === 'rate-limiting' || flag === 'transport') continue
      out.push({ key: flag, ...labelParts(FLAG_LABELS[flag]), tone: 'neutral' })
    }
    return out
  })

  const reviews = $derived([
    { key: 'reaction', label: UI.theReaction, review: reaction.review },
    ...(enzyme ? [{ key: 'enzyme', label: UI.theEnzyme, review: enzyme.review }] : []),
    ...(reaction.structureChange
      ? [
          {
            key: 'structure-change',
            label: UI.structureChange,
            review: reaction.structureChange.review,
          },
        ]
      : []),
  ])
  const status = $derived(panelStatus(reviews.map((r) => r.review)))
  const title = $derived(enzyme ? enzyme.name.nb : reaction.name.nb)
  const term = $derived(nameTerm(enzyme ? enzyme.name : reaction.name))
  const place = $derived(graph.compartments.get(reaction.compartment)?.name.nb)

  /* ---------- seksjonene ---------- */

  const hasStructures = $derived(
    [...sides.mainIn, ...sides.mainOut].some((p) => getStructure(p.m) !== undefined),
  )
  const structuresSummary = $derived(
    [sides.mainIn, sides.mainOut]
      .map((list) =>
        list
          .map((p) => {
            const m = graph.metabolites.get(p.m)
            if (metaboliteHidden(graph, p.m)) return '?'
            return m ? shortName(m.name) : p.m
          })
          .join(' + '),
      )
      .join(' → '),
  )
  const explanationText = $derived(
    [reaction.explanation, enzyme?.note].filter((t): t is string => !!t).join(' '),
  )
  const cofactorSummary = $derived(
    (enzyme?.cofactors ?? []).map((c) => shortName(c.name)).join(' · '),
  )
  const subunitSummary = $derived(
    (enzyme?.subunits ?? []).map((s) => s.name.abbr ?? s.name.nb).join(' · '),
  )
  const structureFlags = $derived(
    reaction.structureChange
      ? sectionFlags(reaction.structureChange.review.status, status)
      : { draft: false, checked: false },
  )
  /** Forbeholdene i merknadene (Kilder), vist i Oversikt med merket «tillegg». */
  const additions = $derived(additionParts(reviews.map((r) => r.review.note)))

  const tabs = $derived([
    { id: 'overview' as const, label: PANEL_UI.overview },
    ...(reaction.regulation.length > 0 || (enzyme?.isozymes.length ?? 0) > 0
      ? [
          {
            id: 'regulation' as const,
            label: PANEL_UI.regulation,
            count: reaction.regulation.length,
          },
        ]
      : []),
    {
      id: 'sources' as const,
      label: PANEL_UI.sources,
      count: reviews.reduce((n, r) => n + r.review.sources.length, 0),
    },
  ])

  function open(id: TabId): void {
    tabsEl?.choose(id)
  }
</script>

<PanelHeader
  icon="reaction"
  over={stepEyebrowParts(graph, reaction)}
  {title}
  sub={enzyme ? reaction.name.nb : undefined}
  {term}
  {status}
  onstatus={() => open('sources')}
  {tags}
  {weeks}
  support={supportWeeks}
  {place}
  family={reactionFamily(graph, reaction)}
  focus={focus ? { graph, ...focus } : undefined}
/>

{#if switcher}{@render switcher()}{/if}

<PanelTabs bind:this={tabsEl} bind:active={tab} label={PANEL_UI.tabs(title)} {tabs}>
  {#snippet panel(id)}
    {#if id === 'overview'}
      <MoreText text={reaction.core.oneLiner} class="ip-lead" />

      <PanelEquation
        {graph}
        {reaction}
        caption={enzyme && nameTerm(reaction.name) ? nameTerm(reaction.name) : undefined}
      />

      <div class="ip-block">
        <p class="ip-label">{UI.ledger}</p>
        {#if perPass.length === 0 && tiles.length === 0}
          <p class="ip-muted">{UI.noCofactors}</p>
        {:else}
          <KeyTiles {tiles} more={Math.max(0, perPass.length - TILE_LIMIT)}>
            {#snippet calc()}
              <table class="ip-calc-table">
                <tbody>
                  <tr><th colspan="2">{UI.perPass}</th></tr>
                  {#each perPass as entry (entry.id)}
                    <tr>
                      <td>{entryName(entry)}</td>
                      <td>{formatSigned(entry.amount)}</td>
                    </tr>
                  {:else}
                    <tr><td colspan="2">{UI.noCofactors}</td></tr>
                  {/each}
                  {#each perPathway as row (row.id)}
                    <tr><th colspan="2">{row.label}</th></tr>
                    {#each row.entries as entry (entry.id)}
                      <tr>
                        <td>{entryName(entry)}</td>
                        <td>{formatSigned(entry.amount)}</td>
                      </tr>
                    {/each}
                  {/each}
                </tbody>
              </table>
              <p class="ip-calc-note"><Icon name="calculator" />{UI.ledgerHint}</p>
            {/snippet}
          </KeyTiles>
        {/if}
      </div>

      {#if reaction.regulation.length > 0}
        <RegSummary
          label={PANEL_UI.regulation}
          items={summaryItems}
          onopen={() => open('regulation')}
        />
      {/if}

      <MustKnow points={reaction.core.mustKnow} />

      {#if reaction.core.mnemonic}
        <div class="ip-mnemonic">
          <span class="ip-circle tone-amber"><Icon name="lightbulb" /></span>
          <div>
            <p class="ip-label">{UI.mnemonic}</p>
            <p>{reaction.core.mnemonic}</p>
          </div>
        </div>
      {/if}

      <AdditionNote parts={additions} onsources={() => open('sources')} />

      <div class="ip-secs">
        {#if hasStructures}
          <Disclosure
            type="structures"
            icon="hexagon"
            title={PANEL_UI.structures}
            summary={structuresSummary}
            draft={structureFlags.draft}
            checked={structureFlags.checked}
            addition={hasAddition([reaction.structureChange?.review.note])}
            lazy
          >
            <ReactionStructures
              {graph}
              {reaction}
              mainIn={sides.mainIn}
              mainOut={sides.mainOut}
              bare
            />
          </Disclosure>
        {/if}

        {#if explanationText}
          <Disclosure
            type="explanation"
            icon="book-open"
            title={UI.explanation}
            summary={textHeld(explanationText)
              ? PANEL_UI.textHidden
              : firstSentence(reaction.explanation ?? enzyme?.note ?? '')}
            addition={hasAddition([reaction.explanation, enzyme?.note])}
          >
            <HeldText text={explanationText}>
              {#if reaction.explanation}<p>{reaction.explanation}</p>{/if}
              {#if enzyme?.note}
                {#if reaction.explanation}<p class="ip-label">{PANEL_UI.aboutEnzyme}</p>{/if}
                <p>{enzyme.note}</p>
              {/if}
            </HeldText>
          </Disclosure>
        {/if}

        {#if enzyme && enzyme.cofactors.length > 0}
          <Disclosure
            type="cofactors"
            icon="zap"
            title={UI.cofactors}
            summary={cofactorSummary}
            addition={hasAddition(enzyme.cofactors.map((c) => c.note))}
            bind:open={cofactorsOpen}
          >
            <ul class="ip-cofactors">
              {#each enzyme.cofactors as cofactor, i (i)}
                <li class="ip-item">
                  <p class="ip-item-head">{fullName(cofactor.name)}</p>
                  <p class="ip-item-meta">
                    {COFACTOR_ROLE_LABELS[cofactor.role]}{cofactor.vitamin
                      ? `, ${UI.vitamin} ${cofactor.vitamin}`
                      : ''}
                  </p>
                  {#if cofactor.note}<p>{cofactor.note}</p>{/if}
                  {#if cofactorsOpen}<CofactorStructures {graph} {cofactor} />{/if}
                </li>
              {/each}
            </ul>
          </Disclosure>
        {/if}

        {#if enzyme && enzyme.subunits.length > 0}
          <div class="ip-flashable" class:ip-flash={subunitsFlash}>
            <Disclosure
              type="subunits"
              icon="network"
              title={UI.subunits}
              summary={subunitSummary}
              addition={hasAddition(
                enzyme.subunits.flatMap((u) => [u.note, ...u.cofactors.map((c) => c.note)]),
              )}
              bind:open={subunitsOpen}
            >
              <SubunitList {graph} {enzyme} figures={subunitsOpen} />
            </Disclosure>
          </div>
        {/if}

        {#if enzyme}<ProteinSection {graph} enzymeId={enzyme.id} />{/if}
      </div>
    {:else if id === 'regulation'}
      {#if reaction.regulation.length === 0}
        <p class="ip-muted">{UI.noRegulation}</p>
      {/if}
      {#each [{ label: PANEL_UI.activators, list: activators }, { label: PANEL_UI.inhibitors, list: inhibitors }] as group (group.label)}
        {#if group.list.length > 0}
          <section class="ip-reg-group">
            <h3 class="ip-label">
              {group.label} <span class="ip-label-n">({group.list.length})</span>
            </h3>
            <ul>
              {#each group.list as regulation, i (i)}
                <RegRow
                  {regulation}
                  title={regulatorName(regulation)}
                  isozyme={isozymeName(regulation)}
                  onopen={() => app.select({ kind: 'metabolite', id: regulation.by })}
                  masked={metaboliteHidden(graph, regulation.by)}
                  onreveal={() => app.reveal('metabolites', regulation.by)}
                />
              {/each}
            </ul>
          </section>
        {/if}
      {/each}

      {#if enzyme && enzyme.isozymes.length > 0}
        <section class="ip-reg-group">
          <h3 class="ip-label">
            {UI.isozymes} <span class="ip-label-n">({enzyme.isozymes.length})</span>
          </h3>
          <ul>
            {#each enzyme.isozymes as isozyme (isozyme.id)}
              <li class="ip-item">
                <p class="ip-item-head">{fullName(isozyme.name)}</p>
                {#if isozyme.tissues.length > 0}
                  <p class="ip-item-meta">{isozyme.tissues.map(tissueLabel).join(', ')}</p>
                {/if}
                <p class="ip-text">{isozyme.properties}</p>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    {:else}
      <SourcesPane {graph} units={reviews} {weeks} support={supportWeeks} inherited />
    {/if}
  {/snippet}
</PanelTabs>

<style>
  /* Delenzymene, som et klikk på komplekset på kartet åpner og lar blinke kort. */
  .ip-flashable {
    border-radius: var(--radius-md);
    outline: 2px solid transparent;
    outline-offset: 2px;
    transition: outline-color 600ms ease-out;
  }

  .ip-flashable.ip-flash {
    outline-color: var(--selection);
    transition: none;
  }

  .ip-cofactors {
    display: grid;
    gap: var(--space-4);
  }
</style>
