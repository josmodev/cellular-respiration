<!-- Tegningen til en oppgave, uansett hvilken figurfil den ligger i. -->
<script lang="ts">
  import SectionFigure, { SECTION_MARKS } from '../../map/panel/SectionFigure.svelte'
  import type { SectionFigureName } from '../../model/schema'
  import type { TissueFigureName } from '../../tissue/schema'
  import TissueFigure from '../../tissue/ui/TissueFigure.svelte'
  import type { ExamFigureName, FigureName } from '../schema'
  import ExamFigure, { EXAM_MARKS } from './ExamFigure.svelte'

  interface Props {
    figure: FigureName
    label: string
    marks: boolean
  }

  let { figure, label, marks }: Props = $props()
</script>

{#if figure in EXAM_MARKS}
  <ExamFigure figure={figure as ExamFigureName} {label} {marks} />
{:else if figure in SECTION_MARKS}
  <SectionFigure figure={figure as SectionFigureName} {label} {marks} />
{:else}
  <TissueFigure figure={figure as TissueFigureName} {label} {marks} />
{/if}
