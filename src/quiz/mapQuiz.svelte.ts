// Tilstanden til kartquizen. Selve kartet vet ingenting om quizen: MapQuizBar.svelte
// leser og skriver bare den felles tilstanden i `app` (skjul navn, avslør, valgt), og
// MapView skjuler detaljpanelet mens quizen er i gang.
import type { MapMode, MapPrompt } from './mapquiz'

export type MapAnswer = 'correct' | 'wrong'

class MapQuizState {
  /** Sant mens quizen står på kartet. */
  active = $state(false)
  mode = $state<MapMode>('find')
  /** Oppgavene i runden, i rekkefølge. */
  round = $state<MapPrompt[]>([])
  /** Plassen i runden. */
  at = $state(0)
  /** Utfallet av oppgaven som står nå, eller null før den er besvart. */
  answer = $state<MapAnswer | null>(null)
  /** Det studenten klikket på eller skrev, til tilbakemeldingen. */
  given = $state<string | null>(null)
  correct = $state(0)
  answered = $state(0)

  get prompt(): MapPrompt | null {
    return this.active ? (this.round[this.at] ?? null) : null
  }

  get finished(): boolean {
    return this.active && this.at >= this.round.length
  }

  start(mode: MapMode, round: MapPrompt[]): void {
    this.active = true
    this.mode = mode
    this.round = round
    this.at = 0
    this.answer = null
    this.given = null
    this.correct = 0
    this.answered = 0
  }

  settle(answer: MapAnswer, given: string | null): void {
    if (this.answer !== null) return
    this.answer = answer
    this.given = given
    this.answered += 1
    if (answer === 'correct') this.correct += 1
  }

  next(): void {
    this.at += 1
    this.answer = null
    this.given = null
  }

  stop(): void {
    this.active = false
    this.round = []
    this.at = 0
    this.answer = null
    this.given = null
  }
}

export const mapQuiz = new MapQuizState()
