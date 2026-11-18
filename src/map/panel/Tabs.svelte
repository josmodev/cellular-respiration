<!--
  Fanelinjen i detaljpanelet. `active` bindes av forelderen. En fane uten innhold kan
  slås av med `disabled`. Piltastene flytter mellom fanene (roving tabindex), og et
  fanebytte ruller panelet til toppen.
-->
<script lang="ts" generics="T extends string">
  import { tick } from 'svelte'

  interface Props {
    tabs: readonly { id: T; label: string; count?: number; disabled?: boolean }[]
    active: T
    label: string
  }

  let { tabs, active = $bindable(), label }: Props = $props()

  let listEl: HTMLDivElement

  function choose(id: T): void {
    if (id === active) return
    active = id
    const scroller = listEl.closest('.dp-scroll')
    if (scroller) scroller.scrollTop = 0
  }

  function onkeydown(event: KeyboardEvent): void {
    const enabled = tabs.filter((tab) => !tab.disabled)
    const index = enabled.findIndex((tab) => tab.id === active)
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % enabled.length,
      ArrowLeft: (index - 1 + enabled.length) % enabled.length,
      Home: 0,
      End: enabled.length - 1,
    }
    if (!(event.key in moves)) return
    const next = moves[event.key]
    event.preventDefault()
    const target = enabled[next]
    if (!target) return
    choose(target.id)
    void tick().then(() => listEl.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="dp-tabs" role="tablist" aria-label={label} bind:this={listEl} {onkeydown}>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      class="dp-tab"
      role="tab"
      aria-selected={active === tab.id}
      tabindex={active === tab.id ? 0 : -1}
      disabled={tab.disabled}
      onclick={() => choose(tab.id)}
    >
      {tab.label}{#if tab.count}<span class="dp-count">{tab.count}</span>{/if}
    </button>
  {/each}
</div>
