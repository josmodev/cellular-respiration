// Formen på en ferdig oppgave. Generatorene i generate.ts lager slike fra en mal
// (content/kinetics/exercises.yaml) og et frø. Grensesnittet viser dem og retter svarene.
import type { z } from 'zod'
import type { SourceRef } from '../model/schema'
import type { PlotSpec } from './plot'
import type { ExerciseType } from './schema'
import type { ExpectedQuantity } from './units'

/** Et svar med tall og enhet. */
export interface QuantityPart {
  kind: 'quantity'
  id: string
  label: string
  expected: ExpectedQuantity
  /** Fasiten slik den vises, f.eks. «2,5 mM». */
  answerText: string
}

/** Et svar som velges blant alternativer. */
export interface ChoicePart {
  kind: 'choice'
  id: string
  label: string
  options: { id: string; label: string }[]
  answer: string
}

export type Part = QuantityPart | ChoicePart

export interface TableFigure {
  caption: string
  columns: string[]
  rows: string[][]
}

export interface Problem {
  type: ExerciseType
  /** Id-en til malen i content/kinetics/exercises.yaml. */
  exerciseId: string
  seed: number
  title: string
  /** Moduluke. */
  week: number
  prompt: string
  plot: PlotSpec | null
  table: TableFigure | null
  /** Linjer som hører til oppgaveteksten: reaksjonene som er koblet, med ΔG for hver. */
  list: { text: string; value: string }[]
  parts: Part[]
  /** Løsningsstikkord i sensorveiledning-stil. */
  solution: string[]
  /** Merknad om konvensjoner og avvik, eller null. */
  convention: string | null
  sources: z.infer<typeof SourceRef>[]
  /** De sanne tallene oppgaven er laget fra, i oppgavens enheter. Til tester og fasit. */
  truth: Record<string, number>
}
