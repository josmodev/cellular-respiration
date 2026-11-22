<!--
  «Fokuser» i hodet på informasjonspanelet (design/SPEC.md 3.2): én spøkelsesknapp i
  overlinjen. Står det valgte i én vei, slår knappen fokus på eller av for den veien. Står
  det i flere, eller kan fokus utvides til området, åpner knappen en liten meny med ett
  valg per vei (src/derive/focus.ts). Samme valg som raden «Fokus: …» hadde før.

  Props
    graph     innholdet (navnene på veiene)
    kind      hva som er valgt
    choices   veiene fokus kan slås på for (focusChoices), i innholdsrekkefølge
    focus     veiene i fokus nå, eller null
-->
<script lang="ts">
  import type { FocusScope } from '../../derive/focus'
  import type { Graph } from '../../model/graph'
  import { app, type SelectableKind } from '../../store/app.svelte'
  import Icon from '../../ui/Icon.svelte'
  import { FOCUS_UI, PANEL_UI } from '../nb'

  interface Props {
    graph: Graph
    kind: SelectableKind
    choices: readonly string[]
    focus: FocusScope | null
  }

  let { graph, kind, choices, focus }: Props = $props()

  const uid = $props.id()
  let open = $state(false)
  let rootEl = $state<HTMLElement>()

  const nameOf = (id: string) => graph.pathways.get(id)?.name.nb ?? id
  /** Sant når fokus står på akkurat denne veien (ikke utvidet). */
  const onlyThis = (id: string) => focus !== null && focus.anchor === id && !focus.wide

  interface Option {
    key: string
    label: string
    title: string
    pressed: boolean
    run: () => void
  }

  const options = $derived.by((): Option[] => {
    if (choices.length === 0) return []
    if (kind === 'pathway') {
      const id = choices[0]
      if (!(focus && focus.anchor === id)) {
        return [
          {
            key: 'on',
            label: FOCUS_UI.focusOn,
            title: FOCUS_UI.focusOnTitle,
            pressed: false,
            run: () => app.setFocus({ pathway: id, area: false }),
          },
        ]
      }
      const out: Option[] = [
        {
          key: 'off',
          label: `${FOCUS_UI.focused} ${focus.wide && focus.area ? FOCUS_UI.areaName(focus.area.name) : nameOf(id)}`,
          title: FOCUS_UI.focusOff,
          pressed: true,
          run: () => app.setFocus(null),
        },
      ]
      const area = focus.area
      if (area) {
        out.push({
          key: 'area',
          label: focus.wide ? FOCUS_UI.narrow(nameOf(id)) : FOCUS_UI.widen,
          title: focus.wide
            ? FOCUS_UI.narrowTitle(nameOf(id))
            : FOCUS_UI.widenTitle(area.name, area.pathways.length),
          pressed: false,
          run: () => app.setFocus({ pathway: id, area: !focus.wide }),
        })
      }
      return out
    }
    return choices.map((id) => ({
      key: id,
      label: nameOf(id),
      title: onlyThis(id) ? FOCUS_UI.focusOff : FOCUS_UI.focusOnNamed(nameOf(id)),
      pressed: onlyThis(id),
      run: () => app.setFocus(onlyThis(id) ? null : { pathway: id, area: false }),
    }))
  })

  const active = $derived(options.some((option) => option.pressed))
  const single = $derived(options.length === 1 ? options[0] : null)

  function choose(option: Option): void {
    option.run()
    open = false
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    open = false
    rootEl?.querySelector<HTMLElement>('.ip-focus')?.focus()
  }

  function onfocusout(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null
    if (open && next && !rootEl?.contains(next)) open = false
  }
</script>

{#if options.length > 0}
  <div class="ip-focus-wrap" bind:this={rootEl} {onkeydown} {onfocusout} role="presentation">
    {#if single}
      <button
        type="button"
        class="ip-ghost ip-focus"
        class:ip-on={single.pressed}
        aria-pressed={single.pressed}
        title={single.title}
        onclick={() => single.run()}
      >
        <Icon name="focus" />
        <span class="ip-ghost-label">{single.pressed ? PANEL_UI.focused : PANEL_UI.focus}</span>
        {#if single.pressed}<span class="ip-ghost-check"><Icon name="check" /></span>{/if}
        <span class="ip-sr">{single.label}</span>
      </button>
    {:else}
      <button
        type="button"
        class="ip-ghost ip-focus"
        class:ip-on={active}
        aria-expanded={open}
        aria-controls="{uid}-menu"
        aria-label={active ? PANEL_UI.focusMenuOn : PANEL_UI.focusMenu}
        title={active ? PANEL_UI.focusMenuOn : PANEL_UI.focusMenu}
        onclick={() => (open = !open)}
      >
        <Icon name="focus" />
        <span class="ip-ghost-label">{active ? PANEL_UI.focused : PANEL_UI.focus}</span>
        {#if active}<span class="ip-ghost-check"><Icon name="check" /></span>{/if}
        <span class="ip-ghost-chevron"><Icon name="chevron-down" /></span>
      </button>
      <ul class="ip-focus-menu" id="{uid}-menu" hidden={!open} aria-label={PANEL_UI.focusMenu}>
        {#each options as option (option.key)}
          <li>
            <button
              type="button"
              aria-pressed={option.pressed}
              title={option.title}
              onclick={() => choose(option)}
            >
              <span class="ip-focus-check">
                {#if option.pressed}<Icon name="check" />{/if}
              </span>
              {option.label}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}
