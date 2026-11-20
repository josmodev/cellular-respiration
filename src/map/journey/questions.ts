// Spørsmålene «Spør meg først» stiller ved et reaksjonstrinn (INTEGRATION.md §7.6). Hvilke
// som stilles, følger av feltene i reaksjonen, ikke av en liste i koden:
//
//   - en transport (`flags: [transport]`) spør om transportøren og hva som fraktes, ikke om
//     enzymet og hva som forbrukes;
//   - om reversibilitet spørres det bare der kortet viser et merke for det: ikke ved en
//     transport, ikke ved et trinn som drives av en gradient (`drivenBy`), og ikke der
//     innholdet sier at det ikke står i forelesningene (`reversibleInLecture: false`).
import type { Reaction } from '../../model/schema'
import { reactionKind } from '../nb'
import { JOURNEY_UI } from './text'

export function recallQuestionsFor(
  reaction: Pick<Reaction, 'flags' | 'drivenBy' | 'reversible' | 'reversibleInLecture'>,
): string[] {
  const q = JOURNEY_UI.recallQuestions
  const kind = reactionKind(reaction)
  const transport = kind === 'transport'
  const out: string[] = [
    q.what,
    transport ? q.transporter : q.enzyme,
    transport ? q.moved : q.change,
  ]
  if (
    (kind === 'reversible' || kind === 'irreversible') &&
    reaction.reversibleInLecture !== false
  ) {
    out.push(q.reversible)
  }
  return out
}
