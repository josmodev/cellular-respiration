<!--
  De faglige merkene for et trinn (design/SPEC.md 3.2): hva slags trinn det er (irreversibel,
  reversibel, transport, drevet av en gradient), hastighetsbegrensende og de andre flaggene
  fra innholdet. reactionTags() lager listen; hodet i informasjonspanelet viser de to første
  og «+N», reisekortet viser alle. Selve merket er TagBadge, så begge ser like ut.

  Er reversibiliteten ikke fra forelesningene (`reversibleInLecture: false`), får merket et
  tillegg («Ikke fra forelesning»). Transportører og ATP-syntasen får ikke «irreversibel»
  (INTEGRATION.md 7.4).

  Komponenten skriver ett <li> per merke, til en liste som eieren lager.
-->
<script lang="ts" module>
  import type { Graph } from '../../model/graph'
  import { shortName } from '../../model/names'
  import type { Reaction } from '../../model/schema'
  import { FLAG_LABELS, reactionKind, UI } from '../nb'
  import type { HeaderTag } from './PanelHeader.svelte'

  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

  /** «hastighetsbegrensende (rate-limiting)» → teksten og fagtermen hver for seg. */
  function labelParts(label: string): { text: string; term?: string } {
    const m = /^(.*?) \((.+)\)$/.exec(label)
    return m ? { text: cap(m[1]), term: m[2] } : { text: cap(label) }
  }

  /** Merkene for et trinn, i fast rekkefølge: slag, hastighetsbegrensende, andre flagg. */
  export function reactionTags(graph: Graph, reaction: Reaction): HeaderTag[] {
    const kind = reactionKind(reaction)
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
    } else if (kind === 'process') {
      out.push({ key: 'kind', text: cap(UI.processTag), tone: 'neutral' })
    } else if (kind === 'transport') {
      out.push({ key: 'kind', text: cap(UI.transportTag), tone: 'neutral' })
    } else {
      // Stoffet gradienten er av («H⁺»), fra drivenBy i innholdet.
      const id = reaction.drivenBy[0]?.m
      const metabolite = id ? graph.metabolites.get(id) : undefined
      const driver = metabolite ? shortName(metabolite.name) : (id ?? '')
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
    // Transport og prosess står allerede i merket for hva slags trinn det er.
    for (const flag of reaction.flags) {
      if (flag === 'rate-limiting' || flag === 'transport' || flag === 'process') continue
      out.push({ key: flag, ...labelParts(FLAG_LABELS[flag]), tone: 'neutral' })
    }
    return out
  }
</script>

<script lang="ts">
  import TagBadge from './TagBadge.svelte'

  interface Props {
    graph: Graph
    reaction: Reaction
  }

  let { graph, reaction }: Props = $props()

  const tags = $derived(reactionTags(graph, reaction))
</script>

{#each tags as tag (tag.key)}
  <li><TagBadge {tag} /></li>
{/each}
