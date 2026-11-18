// Oppgaven som står på skjermen i «Øvelser», og det som er skrevet i den (Svelte 5
// runes). Tilstanden ligger her og ikke i komponenten, slik at den overlever et besøk på
// «Lekeplass» eller «Begreper» og tilbake. Ved ny innlasting hentes type og frø fra
// adressen (se session.ts). Svarene gjelder bare til siden lukkes.
import type { PartFeedback } from './feedback'
import type { ExerciseType } from './schema'

class PracticeSession {
  /** Null til «Øvelser» er åpnet første gang. */
  type = $state<ExerciseType | null>(null)
  seed = $state(0)
  /** Det som står i hvert svarfelt, med id-en til delen som nøkkel. */
  answers = $state<Record<string, string>>({})
  /** Tilbakemeldingen fra siste sjekk. En del mangler når svaret er endret etterpå. */
  feedback = $state<Record<string, PartFeedback>>({})
  solutionShown = $state(false)

  /** Bytt oppgave. Svar og tilbakemelding hører til den gamle og fjernes. */
  start(type: ExerciseType, seed: number): void {
    this.type = type
    this.seed = seed
    this.answers = {}
    this.feedback = {}
    this.solutionShown = false
  }

  /** Svaret på en del er endret: tilbakemeldingen på den gjelder ikke lenger. */
  clearFeedback(partId: string): void {
    if (!(partId in this.feedback)) return
    this.feedback = Object.fromEntries(
      Object.entries(this.feedback).filter(([id]) => id !== partId),
    )
  }
}

export const session = new PracticeSession()
