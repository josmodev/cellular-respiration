<!--
  Fanene i informasjonspanelet (design/SPEC.md 3.2): Oversikt · Regulering (antall) · Kilder
  (antall). En fane uten innhold sendes ikke inn. Fanelinjen står fast under den kompakte
  linjen. Alle fanepanelene står i siden (de andre med `hidden`), så innholdet er det samme
  som før, bare gruppert.

  - `role="tablist"`/`tab`/`tabpanel` med `aria-controls`, `id` og `aria-labelledby`.
  - Piltastene, Home og End flytter mellom fanene (roving tabindex).
  - Navnet skjermlesere leser, er «Regulering, 7» (`aria-label`), ikke «Regulering7».
  - Bytte til en annen fane enn Oversikt ruller panelet så hodet blir kompakt med en gang;
    bytte til Oversikt ruller til toppen.

  Props
    tabs     fanene som har innhold
    active   bindbar: fanen som vises
    label    navnet på fanelinjen (skjermlesere)
    panel    tegner innholdet i én fane
-->
<script lang="ts" generics="T extends string">
  import type { Snippet } from 'svelte'
  import { tick } from 'svelte'

  interface Props {
    tabs: readonly { id: T; label: string; count?: number }[]
    active: T
    label: string
    panel: Snippet<[T]>
  }

  let { tabs, active = $bindable(), label, panel }: Props = $props()

  const uid = $props.id()
  let listEl = $state<HTMLElement>()

  /** Ruller panelet: til toppen for den første fanen, ellers så hodet blir kompakt. */
  function settle(id: T): void {
    const scroller = listEl?.closest<HTMLElement>('.ip-scroll')
    if (!scroller) return
    if (id === tabs[0]?.id) {
      scroller.scrollTop = 0
      return
    }
    const head = scroller.querySelector<HTMLElement>('.ip-head')
    const compact = scroller.querySelector<HTMLElement>('.ip-compact')
    if (!head) return
    const target = head.offsetTop + head.offsetHeight - (compact?.offsetHeight ?? 0)
    scroller.scrollTop = Math.max(scroller.scrollTop >= target ? scroller.scrollTop : 0, target)
  }

  export function choose(id: T): void {
    if (id !== active) active = id
    void tick().then(() => settle(id))
  }

  function onkeydown(event: KeyboardEvent): void {
    const index = tabs.findIndex((tab) => tab.id === active)
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    if (!(event.key in moves)) return
    event.preventDefault()
    const target = tabs[moves[event.key]]
    if (!target) return
    choose(target.id)
    void tick().then(() => listEl?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
  }
</script>

<div class="ip-tabs" role="tablist" aria-label={label} tabindex="-1" bind:this={listEl} {onkeydown}>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      class="ip-tab"
      role="tab"
      id="{uid}-tab-{tab.id}"
      aria-controls="{uid}-panel-{tab.id}"
      aria-selected={active === tab.id}
      tabindex={active === tab.id ? 0 : -1}
      data-tab={tab.id}
      aria-label={tab.count ? `${tab.label}, ${tab.count}` : undefined}
      onclick={() => choose(tab.id)}
    >
      {tab.label}{#if tab.count}<span class="ip-tab-count">{tab.count}</span>{/if}
    </button>
  {/each}
</div>

<div class="ip-body">
  {#each tabs as tab (tab.id)}
    <div
      class="ip-pane"
      role="tabpanel"
      id="{uid}-panel-{tab.id}"
      aria-labelledby="{uid}-tab-{tab.id}"
      tabindex="0"
      hidden={active !== tab.id}
    >
      {@render panel(tab.id)}
    </div>
  {/each}
</div>
