<!--
  Kontrollstatus og kilder for én innføring i kinetikkinnholdet: «Utkast» eller «Sjekket»,
  og hvor påstandene kan kontrolleres. Kildene vises med kortnavn og sted.
-->
<script lang="ts">
  import type { z } from 'zod'
  import type { Review, Source, SourceRef } from '../../model/schema'

  interface Props {
    sources: ReadonlyMap<string, Source>
    refs: readonly z.infer<typeof SourceRef>[]
    status: Review['status']
    note?: string
  }

  let { sources, refs, status, note }: Props = $props()

  function nameOf(id: string): string {
    const source = sources.get(id)
    return (source?.short ?? source?.citation ?? id).trim().replace(/[.\s]+$/, '')
  }

  // Én linje per kilde, med alle stedene samlet: «…, uke 12, s. 10–11, 18–21».
  const cites = $derived.by(() => {
    const groups: { id: string; locs: string[] }[] = []
    for (const ref of refs) {
      let group = groups.find((candidate) => candidate.id === ref.source)
      if (!group) {
        group = { id: ref.source, locs: [] }
        groups.push(group)
      }
      const loc = ref.loc?.replace(/[.\s]+$/, '')
      if (loc && !group.locs.includes(loc)) group.locs.push(loc)
    }
    return groups.map(({ id, locs }) => {
      if (locs.length === 0) return nameOf(id)
      const [first, ...rest] = locs
      return [nameOf(id), first, ...rest.map((loc) => loc.replace(/^s\.\s*/, ''))].join(', ')
    })
  })
</script>

<p class="source-line">
  {#if status === 'checked'}
    <span class="badge badge-checked">Sjekket</span>
  {:else}
    <span class="badge badge-draft" title="Ikke kontrollert mot kilde ennå.">Utkast</span>
  {/if}
  {#if cites.length > 0}
    <span class="cites">Kilde: {cites.join(' · ')}</span>
  {:else}
    <span class="cites">Ingen forelesningskilde.</span>
  {/if}
</p>
{#if note}
  <p class="source-note">{note}</p>
{/if}

<style>
  .source-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.3rem 0.6rem;
    margin: 0;
    font-size: 0.82rem;
    color: var(--text-muted);
  }

  .source-note {
    margin: 0.3rem 0 0;
    font-size: 0.82rem;
    color: var(--text-muted);
  }
</style>
