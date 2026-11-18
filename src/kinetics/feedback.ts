// Tilbakemelding på et svar, i klartekst. Rene funksjoner.
import type { ChoicePart, Part, QuantityPart } from './problem'
import { checkQuantity, type QuantityResult } from './units'

export interface PartFeedback {
  correct: boolean
  /** Én setning om hva som er galt eller riktig. */
  message: string
}

function quantityMessage(part: QuantityPart, result: QuantityResult): string {
  switch (result.code) {
    case 'correct':
      return result.corrected
        ? `Riktig. Skriv enheten som ${result.corrected}: store og små bokstaver betyr forskjellige ting.`
        : 'Riktig.'
    case 'empty':
      return 'Mangler svar.'
    case 'not-a-number':
      return 'Svaret må begynne med et tall, for eksempel 2,5.'
    case 'missing-unit':
      return 'Tallet mangler enhet. Uten enhet gir svaret ikke uttelling.'
    case 'unknown-unit':
      // Fasitens enhet nevnes ikke her: å velge riktig enhet er en del av svaret.
      return part.expected.unit
        ? 'Enheten ble ikke gjenkjent. Skriv for eksempel mM, µM/min eller kJ/mol.'
        : 'Svaret skal være et tall uten enhet, eller i prosent.'
    case 'wrong-dimension': {
      const kind = result.answeredKind ?? 'en annen type størrelse'
      if (result.hint === 'celsius') {
        return 'Svaret står i grader celsius. Regn om til kelvin slik oppgaven viser.'
      }
      if (result.hint === 'inverse') {
        return (
          part.expected.inverseMessage ??
          `Feil type enhet: du har oppgitt ${kind}, som er den inverse av enheten svaret skal ha.`
        )
      }
      return `Feil type enhet: du har oppgitt ${kind}. Se på enhetene på aksene eller i oppgaven.`
    }
    case 'wrong-value':
      if ((result.hint === 'trap' || result.hint === 'limit') && result.trapMessage) {
        return result.trapMessage
      }
      if (result.hint === 'sign') return 'Tallet stemmer, men fortegnet er feil.'
      if (result.hint === 'prefix') {
        return 'Tallet er riktig bortsett fra en faktor 1000. Sjekk prefikset i enheten (m, µ, k).'
      }
      if (part.source === 'figure') {
        return 'Verdien er utenfor det som kan leses av figuren. Les av en gang til.'
      }
      if (part.source === 'table') {
        return 'Verdien stemmer ikke med tabellen. Les av en gang til.'
      }
      return 'Verdien stemmer ikke. Regn en gang til.'
  }
}

/** Sjekker ett svar. `answer` er teksten i feltet, eller id-en til valgt alternativ. */
export function checkPart(part: Part, answer: string): PartFeedback {
  if (part.kind === 'choice') return checkChoice(part, answer)
  const result = checkQuantity(answer, part.expected)
  return { correct: result.correct, message: quantityMessage(part, result) }
}

function checkChoice(part: ChoicePart, answer: string): PartFeedback {
  if (answer === '') return { correct: false, message: 'Mangler svar.' }
  return answer === part.answer
    ? { correct: true, message: 'Riktig.' }
    : {
        correct: false,
        message: `Ikke riktig. ${part.hints?.[answer] ?? part.hint ?? 'Se løsningen for begrunnelsen.'}`,
      }
}

/** Fasiten for én del, slik den vises i løsningen. */
export function answerOf(part: Part): string {
  if (part.kind === 'quantity') return part.answerText
  return part.options.find((option) => option.id === part.answer)?.label ?? part.answer
}
