// `reversibleInLecture: false` mot forelesningene. Regelen står i skjemakommentaren til
// feltet (src/model/schema.ts):
//
//   Feltet mangler bare når forelesningen sier med ord om trinnet er reversibelt eller
//   irreversibelt (i teksten på lysbildet, eller med ord i en figur). Er `reversible` satt
//   ut fra piler i en figur, ΔG i en tabell, resten av veien eller lærebøker, er feltet false.
//
// Listen SAID_IN_LECTURE under er de trinnene der forelesningen sier det med ord, med
// stedet. Alle andre reaksjoner skal ha feltet. Listen leses ikke ut av notatene, så et
// notat som er formulert annerledes, slipper ikke gjennom: en ny reaksjon må enten få
// feltet eller føres opp her med sidetall.
//
// I tillegg kontrolleres notatene mot feltet i den ene retningen der ordlyden er entydig:
// sier notatet at forelesningen ikke oppgir reversibiliteten, skal feltet være satt.
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { buildAreaIndex } from '../src/quiz/areas'
import { generateCards } from '../src/quiz/cards'
import { loadQuiz } from '../src/quiz/load'

const { graph } = loadGraph()

/** Trinnene der forelesningen sier med ord om trinnet er reversibelt, og hvor. */
const SAID_IN_LECTURE: Record<string, string> = {
  // Glykolyse: teksten for hvert trinn (s. 11–25), og glukoneogenese s. 8 («All the other
  // are reversal reactions from Glycolysis») for trinn 8 og 9.
  hexokinase: 'glykolyse s. 11: «Irreversible»',
  'phosphoglucose-isomerase': 'glykolyse s. 15: «Reversible»',
  pfk1: 'glykolyse s. 16: «Irreversible»',
  aldolase: 'glykolyse s. 18: «Reversible aldol reaction»',
  'triose-phosphate-isomerase': 'glykolyse s. 20: «Reversible»',
  gapdh: 'glykolyse s. 23: «Reversible»',
  'phosphoglycerate-kinase': 'glykolyse s. 24: «Reversible»',
  'phosphoglycerate-mutase': 'glukoneogenese s. 8: de andre trinnene er reverseringer',
  enolase: 'glukoneogenese s. 8: de andre trinnene er reverseringer',
  'pyruvate-kinase': 'glykolyse s. 25: «Last reaction is irreversible»',
  // Pyruvat og sitronsyresyklusen.
  'pyruvate-dehydrogenase': 'sitronsyresyklusen s. 10 og 30: «Irreversible»',
  'pyruvate-carboxylase': 'glykolyse s. 28: «An irreversible reaction» i figuren',
  'alpha-ketoglutarate-dehydrogenase': 'sitronsyresyklusen s. 23: «Irreversible»',
  // Malat-aspartat-skyttelen: «Reversible» om hele skyttelen (elektrontransportkjeden s. 33).
  'malate-dehydrogenase': 'elektrontransportkjeden s. 33: skyttelen «Reversible»',
  'malate-dehydrogenase-cytosolic': 'elektrontransportkjeden s. 33: skyttelen «Reversible»',
  'malate-alpha-ketoglutarate-antiporter': 'elektrontransportkjeden s. 33: skyttelen «Reversible»',
  'aspartate-aminotransferase-mitochondrial':
    'elektrontransportkjeden s. 33: skyttelen «Reversible»',
  'glutamate-aspartate-antiporter': 'elektrontransportkjeden s. 33: skyttelen «Reversible»',
  'aspartate-aminotransferase-cytosolic': 'elektrontransportkjeden s. 33: skyttelen «Reversible»',
  // Pentosefosfatveien: fase 1 «Irreversible», fase 2 «Reversible» (s. 8).
  'glucose-6-phosphate-dehydrogenase': 'pentosefosfatveien s. 8, 10 og 11: «irreversible»',
  lactonase: 'pentosefosfatveien s. 8: fase 1 «Irreversible»',
  '6-phosphogluconate-dehydrogenase': 'pentosefosfatveien s. 8: fase 1 «Irreversible»',
  'ribose-5-phosphate-isomerase': 'pentosefosfatveien s. 8: fase 2 «Reversible»',
  'ribulose-5-phosphate-epimerase': 'pentosefosfatveien s. 8: fase 2 «Reversible»',
  'transketolase-1': 'pentosefosfatveien s. 8: fase 2 «Reversible»',
  transaldolase: 'pentosefosfatveien s. 8: fase 2 «Reversible»',
  'transketolase-2': 'pentosefosfatveien s. 8: fase 2 «Reversible»',
  // Glykogen.
  'glycogen-synthase': 'glykogen s. 13: «Irreversible reaction»',
  'glycogen-phosphorylase': 'glykogen s. 17: «Irreversible»',
  // HMG-CoA (kolesterol s. 9: «Pathway common to ketogenesis», begge syntasene).
  'hmg-coa-synthase': 'kolesterol s. 9: «HMG-CoA synthase reaction: Irreversible»',
  'hmg-coa-synthase-cytosolic': 'kolesterol s. 9: «HMG-CoA synthase reaction: Irreversible»',
  'hmg-coa-reductase': 'kolesterol s. 11: «Irreversible and regulated»',
}

/** Notatet sier, i samme leddsetning, at forelesningen ikke oppgir reversibiliteten. */
const SILENT = [
  /\b(?:sier|oppgir|nevner) (?:ikke|ingenting)(?: uttrykkelig| med ord)? (?:om|at) (?:trinnet|trinnene|reaksjonen|transporten|enzymet|det|de|den)\b[^.;:,]*?\b(?:ir)?reversib/iu,
  /\bsier ingenting om (?:ir)?reversibilitet/iu,
  /\breversibilitet(?:en)? står ikke\b/iu,
]
/** Reversibiliteten er merket «Ikke fra forelesning». */
const NOT_LECTURE = [
  /\bIkke fra forelesning: (?:at )?(?:trinnet|trinnene|reaksjonen|transporten) er (?:ir)?reversib/u,
  /\bIkke fra forelesning: (?:ir)?reversibilitet/u,
]

function noteSaysNotInLecture(note: string): boolean {
  const text = note.replace(/\s+/g, ' ')
  return [...SILENT, ...NOT_LECTURE].some((pattern) => pattern.test(text))
}

describe('reversibleInLecture følger forelesningen', () => {
  const reactions = [...graph.reactions.values()]

  test('hver reaksjon har feltet, eller står i listen over trinn forelesningen sier det om', () => {
    const wrong = reactions
      .filter(
        (reaction) => (reaction.reversibleInLecture === false) === reaction.id in SAID_IN_LECTURE,
      )
      .map(
        (reaction) =>
          `${reaction.id}: ${reaction.reversibleInLecture === false ? 'feltet og i listen' : 'mangler feltet og står ikke i listen'}`,
      )
    expect(wrong).toEqual([])
  })

  test('listen peker bare på reaksjoner som finnes, og hver linje har et sted', () => {
    for (const [id, where] of Object.entries(SAID_IN_LECTURE)) {
      expect(graph.reactions.has(id), id).toBe(true)
      expect(where, id).toMatch(/s\. \d/u)
    }
  })

  test('notatet til en reaksjon med feltet sier hva retningen bygger på', () => {
    const silent = reactions
      .filter((reaction) => reaction.reversibleInLecture === false)
      .filter((reaction) => !/reversib|énveis|enveis/iu.test(reaction.review.note ?? ''))
      .map((reaction) => reaction.id)
    expect(silent).toEqual([])
  })

  test('sier notatet at forelesningen ikke oppgir det, er feltet satt', () => {
    const wrong = reactions
      .filter((reaction) => noteSaysNotInLecture(reaction.review.note ?? ''))
      .filter((reaction) => reaction.reversibleInLecture !== false)
      .map((reaction) => reaction.id)
    expect(wrong).toEqual([])
  })

  test('Øv: kortet om irreversible trinn merker trinn forelesningen ikke kaller irreversible', () => {
    const { content } = loadQuiz()
    const cards = generateCards(graph, buildAreaIndex(graph, content.areas))
    const card = cards.find((c) => c.id === 'card:irreversible:tca-cycle')!
    const line = (abbr: RegExp) => card.back.find((text) => abbr.test(text)) ?? ''
    // Sitratsyntase og isocitratdehydrogenase: bare ΔG i tabellen. α-KGDH: «Irreversible» (s. 23).
    expect(line(/^sitratsyntase/iu)).toMatch(/\(ikke fra forelesning\)$/u)
    expect(line(/^isositratdehydrogenase/iu)).toMatch(/\(ikke fra forelesning\)$/u)
    expect(line(/^α-ketoglutaratdehydrogenase/iu)).not.toMatch(/ikke fra forelesning/u)
  })

  test('mønstrene: formuleringer som teller, og leddsetninger som ikke gjør det', () => {
    for (const note of [
      'Forelesningen sier ikke om trinnet er reversibelt.',
      'Forelesningen sier ikke med ord om trinnet er reversibelt.',
      'Den sier ikke at det er irreversibelt, men tegner pil.',
      'Forelesningen oppgir ikke om reaksjonen er reversibel.',
      'Forelesningen sier ikke uttrykkelig at trinnet er irreversibelt.',
      'Forelesningen nevner ikke om trinnet er reversibelt.',
      'Forelesningen sier ingenting om reversibiliteten.',
      'Forelesningen sier ikke om enzymet er reversibelt.',
      'Reversibiliteten står ikke i forelesningen.',
      'Ikke fra forelesning: reversibiliteten.',
      'Ikke fra forelesning: at trinnet er irreversibelt.',
    ]) {
      expect(noteSaysNotInLecture(note), note).toBe(true)
    }
    for (const note of [
      'Teksten på s. 17 sier at reaksjonen er irreversibel.',
      'Forelesningen tegner trinnet med dobbeltpil (s. 10).',
      'Ikke fra forelesning: begrunnelsen (pyruvatdehydrogenase er irreversibel).',
      // To leddsetninger: det forelesningen ikke sier, gjelder noe annet.
      'Forelesningen sier ikke at det er ATP som brukes, men teksten på s. 5 kaller trinnet irreversibelt.',
      'Forelesningen oppgir ikke om reaksjonen er regulert, men sier at den er irreversibel (s. 4).',
    ]) {
      expect(noteSaysNotInLecture(note), note).toBe(false)
    }
  })
})
