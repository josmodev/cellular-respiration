<!--
  En bryter i et panel: ledetekst, en linje under, og bryteren til venstre. Er en knapp
  med aria-pressed, så den leses som av eller på.
-->
<script lang="ts">
  interface Props {
    on: boolean
    label: string
    sub?: string
    title?: string
    onchange: (on: boolean) => void
  }

  let { on, label, sub, title, onchange }: Props = $props()
</script>

<button type="button" class="switch" aria-pressed={on} {title} onclick={() => onchange(!on)}>
  <i class="sw" aria-hidden="true"></i>
  <span class="label">{label}</span>
  {#if sub}<span class="sub">{sub}</span>{/if}
</button>

<style>
  .switch {
    display: grid;
    grid-template-columns: 34px 1fr;
    column-gap: 9px;
    width: 100%;
    padding: 6px 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }

  @media (hover: hover) {
    .switch:hover {
      background: color-mix(in oklab, var(--ink) 7%, transparent);
    }
  }

  .label {
    grid-column: 2;
    font-size: 14px;
    font-weight: 600;
  }

  .sub {
    grid-column: 2;
    font-size: 12px;
    color: var(--text-muted);
  }

  .sw {
    position: relative;
    grid-row: span 2;
    align-self: center;
    width: 30px;
    height: 17px;
    border: 1.5px solid var(--ink-soft);
    border-radius: 9px;
  }

  .sw::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--ink-soft);
    transition: left 0.12s;
  }

  [aria-pressed='true'] > .sw {
    border-color: var(--ink);
    background: var(--ink);
  }

  [aria-pressed='true'] > .sw::after {
    left: 15px;
    background: var(--paper-solid);
  }

  @media (prefers-reduced-motion: reduce) {
    .sw::after {
      transition: none;
    }
  }

  @media (max-width: 720px), (pointer: coarse) {
    .switch {
      min-height: 48px;
    }
  }
</style>
