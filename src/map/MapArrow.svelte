<!--
  Selve pilen for ett trinn: glorie, mørk kontur, skaft (med kanal i et dobbeltspor),
  treffflate, vandrende perler og pilhoder. Brukes av MapEdge på kartet og av
  tegnforklaringen, slik at de to alltid tegner likt.

  Fargene kommer fra gruppen rundt (.mk-edge med mk-irreversible, mk-double, mk-dimmed
  og mk-selected, se map.css). Størrelsene følger --ls, --hs og --ws på <svg>.

  Skaftene beholder hele banen fra stasjon til stasjon. Det som ligger under stasjonen og
  pilhodet, kuttes bort i CSS med stroke-dasharray, regnet ut fra variablene som settes
  her: --len (verdensenheter), --ra/--rb (etikettenheter) og --ha/--hb (hodeenheter, for
  gjeldende trinn). Dermed endres bare CSS-variabler mens man zoomer.
-->
<svelte:options namespace="svg" />

<script lang="ts">
  import { type ArrowStep, headPath, headStroke, trimHead } from '../derive/arrows'
  import type { HeadView, ShaftView } from './view'

  interface Props {
    shafts: readonly ShaftView[]
    heads: readonly HeadView[]
    /** Alle banene i ett, til glorie og treffflate. */
    outline: string
    step: ArrowStep
    /** Dobbeltspor: kanalen mellom de to sporene tegnes. */
    multiple?: boolean
    /** Perlene på et valgt trinn, som ferdige baner (se beadPaths i view.ts). */
    beads?: readonly string[]
    /** Usynlig, bred strek som fanger klikk. */
    hit?: boolean
  }

  let { shafts, heads, outline, step, multiple = false, beads = [], hit = false }: Props = $props()

  // Hodets rekkevidde følger trinnet (noen hoder er kortere helt ute), så den settes herfra.
  const trim = (s: ShaftView) =>
    `--len:${s.length};--ra:${s.start.r};--ha:${trimHead(s.start, step)};` +
    `--rb:${s.end.r};--hb:${trimHead(s.end, step)}` +
    (s.start.w || s.end.w ? `;--wa:${s.start.w};--wb:${s.end.w}` : '')

  // Pilspissen står `offset` etikettenheter fra stasjonens midtpunkt, og hodet skaleres
  // med hodeskalaen (og en fast faktor der hodene står trangt).
  // Står hodet ved en stasjon som er en figur som vokser med kartet (glykogenkornet),
  // flyttes det i tillegg `lift` verdensenheter ut.
  const place = (h: HeadView) =>
    `translate(${h.x}px, ${h.y}px) rotate(${h.angle[step]}deg) ` +
    (h.lift ? `translate(${-h.lift}px, 0) ` : '') +
    `scale(var(--ls)) translate(${-h.offset}px, 0) scale(calc(var(--hs) * ${h.factor}))`
</script>

<path class="mk-edge-halo lod-mid" d={outline} />
{#each shafts as shaft, i (i)}
  <path class="mk-edge-casing mk-trim" d={shaft.d} style={trim(shaft)} />
{/each}
{#each shafts as shaft, i (i)}
  <path class="mk-edge-line mk-trim" d={shaft.d} style={trim(shaft)} />
{/each}
{#if multiple}
  {#each shafts as shaft, i (i)}
    <path class="mk-edge-gap mk-trim lod-mid" d={shaft.d} style={trim(shaft)} />
  {/each}
{/if}
{#if hit}
  <path class="mk-edge-hit" d={outline} />
{/if}
{#each beads as d, i (i)}
  <path class="mk-edge-beads lod-mid" {d} />
{/each}
<g class="lod-mid">
  {#each heads as head, i (i)}
    <path
      class="mk-head"
      class:mk-head-faint={head.faint}
      d={headPath(head.kind, step, head.factor)}
      style:transform={place(head)}
      style:stroke-width={headStroke(step, head.factor)}
    />
  {/each}
</g>
