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
    column-gap: var(--space-2);
    width: 100%;
    padding: var(--space-1-5) var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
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
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
  }

  .sub {
    grid-column: 2;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    color: var(--text-muted);
  }

  .sw {
    position: relative;
    grid-row: span 2;
    align-self: center;
    width: 30px;
    height: 17px;
    border: 1.5px solid var(--ink-soft);
    border-radius: var(--radius-md);
  }

  .sw::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 10px;
    height: 10px;
    border-radius: var(--radius-full);
    background: var(--ink-soft);
    transition: left 0.12s;
  }

  [aria-pressed='true'] > .sw {
    border-color: var(--c-action);
    background: var(--c-action);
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
