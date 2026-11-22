<!--
  Reguleringen i kort form på fanen Oversikt (design/SPEC.md 3.3): en linje med pluss for
  det som aktiverer og en med minus for det som hemmer. Pluss og minus har både farge og
  form. Navnene settes som på kartets merker (chipLabel, vev i parentes), og «indirekte»
  står der mekanismen er indirekte. Hele flaten er en knapp som åpner fanen Regulering.

  Under selvtest står antallet i stedet for navnene på en linje der noe er skjult.

  Props
    label    overskriften («Regulering», «Regulerer»)
    items    én per regulering: virkning, navnet og om det er indirekte eller skjult
    onopen   åpner fanen Regulering
-->
<script lang="ts">
  import Icon from '../../ui/Icon.svelte'
  import { PANEL_UI } from '../nb'

  interface Item {
    effect: 'activates' | 'inhibits'
    name: string
    indirect: boolean
    hidden: boolean
  }

  interface Props {
    label: string
    items: readonly Item[]
    onopen: () => void
  }

  let { label, items, onopen }: Props = $props()

  const SEP = ' · '
  const INDIRECT = ` (${PANEL_UI.indirect})`

  const lines = $derived(
    (['activates', 'inhibits'] as const)
      .map((effect) => {
        const list = items.filter((item) => item.effect === effect)
        // Samme navn kan stå flere ganger (ulike vev eller isoenzymer): én gang er nok her.
        const unique = list.filter(
          (item, i) =>
            list.findIndex((o) => o.name === item.name && o.indirect === item.indirect) === i,
        )
        return {
          effect,
          list: unique,
          hidden: list.some((item) => item.hidden),
          count: list.length,
        }
      })
      .filter((line) => line.count > 0),
  )
</script>

{#if items.length > 0}
  <div class="ip-block">
    <p class="ip-label">{label} <span class="ip-label-n">({items.length})</span></p>
    <button type="button" class="ip-regstrip" title={PANEL_UI.openRegulation} onclick={onopen}>
      <span class="ip-regstrip-lines">
        {#each lines as line (line.effect)}
          <span class="ip-regstrip-line ip-{line.effect}">
            <Icon
              name={line.effect === 'activates' ? 'plus' : 'minus'}
              label={line.effect === 'activates' ? PANEL_UI.activators : PANEL_UI.inhibitors}
            />
            <span>
              {#if line.hidden}
                {PANEL_UI.namesHidden(line.count)}
              {:else}
                {#each line.list as item, i (i)}
                  {#if i > 0}{SEP}{/if}{item.name}{#if item.indirect}<span class="ip-q">
                      {INDIRECT}
                    </span>{/if}
                {/each}
              {/if}
            </span>
          </span>
        {/each}
      </span>
      <Icon name="chevron-right" />
    </button>
  </div>
{/if}
